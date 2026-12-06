// @entrypoint: the notebook result renderer, activated by VS Code's notebook
// API. Each output mounts an Effect UI component into its shadow root, and its
// boot fiber owns the mount's Scope, so a discarded output tears down cleanly.
import { BrowserHost } from "effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer, Schema as S } from "effect";
import type { ActivationFunction } from "vscode-notebook-renderer";
import { SQLResultRenderer } from "./SQLResultRenderer";
import { SqlResult } from "./types";
import cssText from "virtual:renderer-css";
import "./styles.css";

/** Each output's boot fiber. Interrupting one closes its mount's Scope. */
const boots = new Map<string, Fiber.Fiber<never, Cause.UnknownError | S.SchemaError>>();

/** Removes an output's boot fiber from the map and returns it, if any. */
const takeBoot = (id: string) => {
  const fiber = boots.get(id);
  boots.delete(id);
  return fiber;
};

export const activate: ActivationFunction = () => ({
  renderOutputItem(outputItem, element) {
    const root = outputRoot(element);
    const previous = takeBoot(outputItem.id);
    const program = Effect.gen(function* () {
      // A re-render mounts into the same root, so the old mount's teardown
      // finishes first and cannot clear the new one's nodes.
      if (previous !== undefined) yield* Fiber.interrupt(previous);
      const data = yield* Effect.try(() => outputItem.json()).pipe(
        Effect.flatMap(S.decodeUnknownEffect(SqlResult)),
      );
      return yield* Layer.launch(
        BrowserHost.mount(SQLResultRenderer, { data, mime: outputItem.mime }, root),
      );
    }).pipe(
      Effect.tapCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.void
          : Console.error("[notebook-renderer] Fatal:", Cause.pretty(cause)).pipe(
              Effect.andThen(Effect.sync(() => showFailure(root))),
            ),
      ),
    );
    boots.set(outputItem.id, Effect.runFork(program));
  },

  disposeOutputItem(id) {
    const ids = id === undefined ? [...boots.keys()] : [id];
    for (const each of ids) {
      const fiber = takeBoot(each);
      if (fiber !== undefined) void Effect.runPromise(Fiber.interrupt(fiber));
    }
  },
});

/**
 * The `#root` inside the output's shadow root, made on first render. The
 * renderer CSS goes into the shadow root, so styles stay isolated from the
 * outer VS Code UI.
 */
const outputRoot = (element: HTMLElement): HTMLElement => {
  const existing = element.shadowRoot?.querySelector<HTMLElement>("#root");
  if (existing) return existing;
  const shadow = element.shadowRoot ?? element.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = cssText;
  const root = document.createElement("div");
  root.id = "root";
  shadow.append(style, root);
  return root;
};

/** Replaces the output with a notice, so a failed render is not a blank cell. */
const showFailure = (root: HTMLElement) => {
  const notice = document.createElement("div");
  notice.className = "renderer-error";
  notice.textContent = "This result could not be shown. The developer console has the details.";
  root.replaceChildren(notice);
};
