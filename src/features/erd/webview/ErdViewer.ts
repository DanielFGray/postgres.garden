// @entrypoint: the webview mounts this component into #root.
import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Cause, Effect, Match, Option, Schema, Stream } from "effect";
import mermaid from "mermaid";
import svgPanZoom from "svg-pan-zoom";
import { ErdHostMessage, ErdInitialized } from "../types";
import { hostMessages, hostPoster } from "../../webview/bridge";

/** What the host-post command reports, so a test can resolve it. */
export const HostMessage = UiSchema.TaggedEnum({ SentInitialized: {} });

/** Tells the host the viewer is listening. Exported for the entry's layer. */
export class InitializedCmd extends Command.Service<InitializedCmd>()("erd/Initialized", {
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const post = yield* hostPoster(ErdInitialized);
      return () =>
        post(new ErdInitialized({ type: "initialized" })).pipe(
          Effect.as(HostMessage.SentInitialized()),
        );
    }),
  );
}

export const ErdMessage = UiSchema.TaggedEnum({
  Loaded: { mermaidCode: Schema.String },
  Failed: { message: Schema.String },
});

const fromHost = hostMessages(ErdHostMessage).pipe(
  Stream.map((message) =>
    Match.value(message).pipe(
      Match.discriminator("type")("load", ({ mermaidCode }) => ErdMessage.Loaded({ mermaidCode })),
      Match.discriminator("type")("error", ({ message }) => ErdMessage.Failed({ message })),
      Match.exhaustive,
    ),
  ),
);

/**
 * Draws the Mermaid source into the div and makes it pannable, again for each
 * new source. A source Mermaid cannot render ends as its error text, which the
 * view shows.
 */
export const MermaidDiagram = Mount.makeStream(
  "MermaidDiagram",
  { args: { code: Schema.String } },
  (container: HTMLDivElement, _args, changes) =>
    // Each source's pan-zoom lives in its own Scope. The next source, or the
    // element's removal, closes it before anything else draws.
    Stream.switchMap(changes, ({ code }) =>
      Stream.scoped(Stream.concat(Stream.fromEffect(draw(container, code)), Stream.never)),
    ),
);

/** Renders `code` into the container and binds pan-zoom to the svg until the Scope closes. */
const draw = (container: HTMLDivElement, code: string) =>
  Effect.gen(function* () {
    initMermaidTheme();
    const { svg } = yield* Effect.tryPromise({
      try: () => mermaid.render("erd-diagram", code),
      catch: (error) => (error instanceof Error ? error.message : String(error)),
    });
    // Mermaid hands back markup; the view gives this div no children, so its
    // patches leave the svg alone.
    container.innerHTML = svg;
    const svgEl = container.querySelector("svg");
    if (svgEl === null) return Option.none<string>();
    svgEl.style.width = "100%";
    svgEl.style.height = "100%";
    svgEl.style.maxWidth = "none";
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        svgPanZoom(svgEl, {
          zoomEnabled: true,
          controlIconsEnabled: true,
          fit: true,
          center: true,
          minZoom: 0.1,
          maxZoom: 10,
        }),
      ),
      (panZoom) => Effect.sync(() => panZoom.destroy()),
    );
    return Option.none<string>();
  }).pipe(
    // Mermaid's parse message is what the reader needs; a defect has no such
    // message, so it shows whole.
    Effect.catchCause((cause) =>
      Effect.logError("Mermaid render error:", cause).pipe(
        Effect.as(
          Option.some(
            `Failed to render diagram: ${Option.getOrElse(Cause.findErrorOption(cause), () => Cause.pretty(cause))}`,
          ),
        ),
      ),
    ),
  );

/** The schema's entity relationship diagram, as the host last sent it. */
export const ErdViewer = Html.component({
  name: "ErdViewer",
  model: Schema.Struct({
    mermaidCode: Schema.NullOr(Schema.String),
    error: Schema.NullOr(Schema.String),
  }),
  message: ErdMessage,
}).make({
  init: ($) =>
    $.set({ mermaidCode: null, error: null }).run(InitializedCmd.make().pipe(Command.asNoop)),
  update: ($, message) =>
    ErdMessage.match(message, {
      Loaded: ({ mermaidCode }) => $.evolve({ mermaidCode, error: null }),
      Failed: ({ message }) => $.evolve({ error: message }),
    }),
  subscriptions: () => [Subscription.make("erd/host", fromHost)],
  // Each state is its own keyed element. Unkeyed, the patcher would reuse the
  // diagram's div for the error and keep the svg the mount put in it.
  view: (h, model) =>
    h.div.class("erd-viewer").children(
      model.error !== null
        ? h.div.key("error").class("error").attr("data-pw", "erd-error").children(model.error)
        : model.mermaidCode === null
          ? h.div.key("loading").class("loading").children("Loading schema...")
          : h.div
              .key("diagram")
              .class("mermaid-container")
              .onMount(
                MermaidDiagram({ code: model.mermaidCode }).pipe(
                  Mount.map(
                    Option.match({
                      onNone: () => Component.noop,
                      onSome: (message) => ErdMessage.Failed({ message }),
                    }),
                  ),
                ),
              ),
    ),
});

/** Lighten a dark color or darken a light color by `amount` (0-255) */
function nudgeColor(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  if (!m) return hex;
  const [r, g, b] = [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
  const dir = (r + g + b) / 3 < 128 ? amount : -amount;
  const clamp = (v: number) => Math.max(0, Math.min(255, v + dir));
  return `#${clamp(r).toString(16).padStart(2, "0")}${clamp(g).toString(16).padStart(2, "0")}${clamp(b).toString(16).padStart(2, "0")}`;
}

/** Read a CSS custom property from :root, resolved to an actual value */
function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Re-initialize mermaid with the current VS Code theme colors */
function initMermaidTheme() {
  const bg = cssVar("--vscode-editor-background", "#1e1e1e");
  const fg = cssVar("--vscode-editor-foreground", "#cccccc");
  const border = cssVar("--vscode-editorWidget-border", "#454545");
  const altBg = nudgeColor(bg, 12);
  const lineColor = cssVar("--vscode-editorLineNumber-foreground", "#858585");
  const font = cssVar("--vscode-font-family", "monospace");

  mermaid.initialize({
    startOnLoad: false,
    // The viewer shows the error itself. Mermaid's own error picture would go
    // into <body>, outside the viewer.
    suppressErrorRendering: true,
    securityLevel: "loose",
    // Mermaid 12 defaults to the ELK layout and the "neo" look. The themeCSS
    // below styles the classes of the dagre layout and the classic look.
    layout: "dagre",
    look: "classic",
    theme: "base",
    themeVariables: {
      background: bg,
      primaryColor: bg,
      primaryTextColor: fg,
      primaryBorderColor: border,
      lineColor,
      textColor: fg,
      mainBkg: bg,
      nodeBorder: border,
      fontFamily: font,
    },
    themeCSS: `
      .er.entityBox { fill: ${bg}; stroke: ${border}; }
      .row-rect-even path { fill: ${bg}; }
      .row-rect-odd path { fill: ${altBg}; }
      .er.relationshipLine { stroke: ${lineColor}; }
      .er.relationshipLabel { fill: ${fg}; }
      text { fill: ${fg}; font-family: ${font}; }
      marker { fill: ${lineColor}; }
    `,
  });
}
