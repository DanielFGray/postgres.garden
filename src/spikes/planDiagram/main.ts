// @entrypoint: the spike page loads this module.
// The plan diagram on a page of its own, served by Bun's HTML
// dev server (`bun src/spikes/planDiagram/index.html`). A probe reads
// `window.planSpike` to count view runs and log entries around a pan.
import { MessageLog, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Cause, Console, Effect, Layer, Schema as S } from "effect";
import { PlanDiagram, viewRuns } from "./PlanDiagram";
import { syntheticPlan } from "./syntheticPlan";

const plan = syntheticPlan(200);

const PageMessage = UiSchema.TaggedEnum({ ToggledDiagram: {} });

/** The diagram, and a button that removes it, so a probe can check what removal leaves behind. */
const PlanPage = Html.component({
  name: "PlanPage",
  model: S.Struct({ shown: S.Boolean }),
  message: PageMessage,
}).make({
  init: () => ({ shown: true }),
  update: ($) => $.evolve({ shown: !$.model.shown }),
  view: (h, model) =>
    h.main.children(
      h.button
        .attr("data-pw", "toggle")
        .on("click", PageMessage.ToggledDiagram())
        .children(model.shown ? "Remove diagram" : "Show diagram"),
      model.shown
        ? PlanDiagram(h, { key: "plan", props: { plan } })
        : h.p.attr("data-pw", "removed").children("The diagram is removed."),
    ),
});

/** Log entries by tag: an `Update` is one message through `update`. */
const entries: Record<string, number> = {};
const CountingLog = Layer.succeed(MessageLog.MessageLog, {
  enabled: true,
  record: (entry) => {
    entries[entry._tag] = (entries[entry._tag] ?? 0) + 1;
  },
});

declare global {
  interface Window {
    planSpike: { readonly viewRuns: typeof viewRuns; readonly entries: typeof entries };
  }
}
window.planSpike = { viewRuns, entries };

Effect.runFork(
  Effect.suspend(() => {
    const root = document.getElementById("app");
    return root === null
      ? Effect.die(new Error("Missing #app element"))
      : Layer.launch(BrowserHost.mount(PlanPage, {}, root).pipe(Layer.provide(CountingLog)));
  }).pipe(Effect.tapCause((cause) => Console.error("[PlanSpike]", Cause.pretty(cause)))),
);
