import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as d3 from "d3";
import { type FlexLink, type FlexNode, flextree } from "d3-flextree";
import { Effect, Option, Schema as S, Stream } from "effect";
import { PlanNode } from "./syntheticPlan";

const nodeWidth = 160;
const nodeHeight = 48;
const gap = 24;
const minScale = 0.2;
const maxScale = 3;

/**
 * Spike instrumentation: how many times the diagram's view ran. The spike
 * reads it to prove a pan does not re-run the view.
 */
export const viewRuns = { count: 0 };

const DiagramMessage = UiSchema.TaggedEnum({
  ClickedFit: {},
  ClickedNode: { id: S.Finite },
  DoubleClickedNode: { id: S.Finite },
});

/**
 * Where the camera was last asked to go. `seq` grows with each request, so
 * asking for the same target twice still moves the camera; `center` is the
 * node to center on, or none to fit the whole tree.
 */
const CameraRequest = S.Struct({ seq: S.Finite, center: S.OptionFromNullOr(S.Finite) });

/**
 * The EXPLAIN plan diagram. The layout (d3-flextree) and the edges (d3.path)
 * are pure, and run in `view`. Pan and zoom are d3.zoom's, in the
 * `ZoomViewport` mount: it writes the transform to the DOM itself, so a wheel
 * or drag event runs neither `update` nor `view`. Only discrete camera
 * requests (fit, center on a node) are Messages.
 */
export const PlanDiagram = Html.component({
  name: "PlanDiagram",
  props: S.Struct({ plan: PlanNode }),
  model: S.Struct({ selected: S.OptionFromNullOr(S.Finite), camera: CameraRequest }),
  message: DiagramMessage,
}).make({
  init: () => ({ selected: Option.none(), camera: { seq: 0, center: Option.none() } }),
  update: ($, message) =>
    DiagramMessage.match(message, {
      ClickedFit: () =>
        $.evolve({ camera: { seq: $.model.camera.seq + 1, center: Option.none() } }),
      ClickedNode: ({ id }) => $.evolve({ selected: Option.some(id) }),
      DoubleClickedNode: ({ id }) =>
        $.evolve({
          selected: Option.some(id),
          camera: { seq: $.model.camera.seq + 1, center: Option.some(id) },
        }),
    }),
  view: (h, model) => {
    viewRuns.count += 1;
    const root = layout(layout.hierarchy(h.props.plan, (node) => node.children));
    const nodes = root.descendants();
    const focus = Option.flatMap(model.camera.center, (id) =>
      Option.fromNullishOr(nodes.find((node) => node.data.id === id)),
    );
    return h.div.class("plan").children(
      h.div.class("toolbar").children(
        h.button.attr("data-pw", "fit").on("click", DiagramMessage.ClickedFit()).children("Fit"),
        h.span.attr("data-pw", "selected").children(
          Option.match(model.selected, {
            onNone: () => "No node selected",
            onSome: (id) => `Node ${id}`,
          }),
        ),
      ),
      h.svg
        .attrs({ "data-pw": "plan-svg", width: "100%", height: "600" })
        .onMount(
          ZoomViewport({
            seq: model.camera.seq,
            extent: extentOf(nodes),
            focus: Option.map(focus, (node) => ({ x: node.x, y: node.y })),
          }),
        )
        .children(
          // The transform of this group belongs to d3.zoom: the view never
          // sets it, so a render leaves the camera where the visitor put it.
          h.g
            .class("viewport")
            .children(
              ...root
                .links()
                .map((link) =>
                  h.path
                    .key(`${link.source.data.id}-${link.target.data.id}`)
                    .attrs({ d: edgePath(link), fill: "none", stroke: "#8a8a8a" }),
                ),
              ...nodes.map((node) =>
                PlanNodeCard(h, node, Option.contains(model.selected, node.data.id)),
              ),
            ),
        ),
    );
  },
});

const PlanNodeCard = (
  h: Html.H<typeof DiagramMessage.Type>,
  node: FlexNode<PlanNode>,
  selected: boolean,
) =>
  h.g
    .key(String(node.data.id))
    .class(selected ? "node selected" : "node")
    .attrs({
      transform: `translate(${node.x - nodeWidth / 2},${node.y})`,
      "data-node": String(node.data.id),
    })
    .on("click", DiagramMessage.ClickedNode({ id: node.data.id }))
    .on("dblclick", DiagramMessage.DoubleClickedNode({ id: node.data.id }))
    .children(
      h.rect.attrs({ width: String(nodeWidth), height: String(nodeHeight), rx: "4" }),
      h.svgText.attrs({ x: "8", y: "20" }).children(`${node.data.id} ${node.data.label}`),
      h.svgText.attrs({ x: "8", y: "38" }).children(`${node.data.rows} rows`),
    );

const Extent = S.Struct({ x0: S.Finite, x1: S.Finite, y0: S.Finite, y1: S.Finite });
const Point = S.Struct({ x: S.Finite, y: S.Finite });

/**
 * Attaches d3.zoom to the svg for as long as the element lives, and moves the
 * camera on each new request. d3 writes the zoom transform to the viewport
 * group directly. Leaving the Scope stops a running transition and removes
 * every listener d3 added.
 */
const ZoomViewport = Mount.make(
  "ZoomViewport",
  { args: { seq: S.Finite, extent: Extent, focus: S.OptionFromNullOr(Point) } },
  (svg: SVGSVGElement, _args, changes) =>
    Effect.gen(function* () {
      const viewport = yield* Effect.fromNullishOr(svg.querySelector("g.viewport")).pipe(
        Effect.orDie,
      );
      const target = d3.select(svg);
      const zoom = d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([minScale, maxScale])
        .on("zoom", (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
          viewport.setAttribute("transform", event.transform.toString());
        });
      yield* Effect.acquireRelease(
        // d3.zoom zooms in on a double click; here a double click centers.
        Effect.sync(() => target.call(zoom).on("dblclick.zoom", null)),
        () =>
          Effect.sync(() => {
            target.interrupt();
            target.on(".zoom", null);
          }),
      );
      // `changes` starts with the current args: the first places the camera
      // at once, and each later request animates to its target.
      yield* Stream.runForEach(Stream.zipWithIndex(changes), ([args, index]) =>
        Effect.sync(() => {
          const transform = cameraTransform(args, svg, d3.zoomTransform(svg).k);
          if (index === 0) zoom.transform(target, transform);
          else zoom.transform(target.transition().duration(300), transform);
        }),
      );
      return Component.noop;
    }),
);

const layout = flextree<PlanNode>({
  nodeSize: () => [nodeWidth + gap, nodeHeight + gap * 2],
  spacing: 0,
});

const extentOf = (nodes: ReadonlyArray<FlexNode<PlanNode>>) => ({
  x0: Math.min(...nodes.map((node) => node.x - nodeWidth / 2)),
  x1: Math.max(...nodes.map((node) => node.x + nodeWidth / 2)),
  y0: Math.min(...nodes.map((node) => node.y)),
  y1: Math.max(...nodes.map((node) => node.y + nodeHeight)),
});

/** A vertical edge from the bottom of the parent's card to the top of the child's. */
const edgePath = ({ source, target }: FlexLink<PlanNode>) => {
  const start = source.y + nodeHeight;
  const bend = (target.y - start) / 2;
  const path = d3.path();
  path.moveTo(source.x, start);
  path.bezierCurveTo(source.x, start + bend, target.x, target.y - bend, target.x, target.y);
  return path.toString();
};

/** Fits the extent in the svg, or centers the focus node at the current scale. */
const cameraTransform = (
  {
    extent,
    focus,
  }: {
    readonly extent: typeof Extent.Type;
    readonly focus: Option.Option<typeof Point.Type>;
  },
  svg: SVGSVGElement,
  scale: number,
) => {
  const { width, height } = svg.getBoundingClientRect();
  return Option.match(focus, {
    onSome: ({ x, y }) =>
      d3.zoomIdentity
        .translate(width / 2 - x * scale, height / 2 - (y + nodeHeight / 2) * scale)
        .scale(scale),
    onNone: () => {
      const fit = Math.min(
        1,
        Math.max(
          minScale,
          0.9 / Math.max((extent.x1 - extent.x0) / width, (extent.y1 - extent.y0) / height),
        ),
      );
      return d3.zoomIdentity
        .translate(width / 2 - ((extent.x0 + extent.x1) / 2) * fit, gap - extent.y0 * fit)
        .scale(fit);
    },
  });
};
