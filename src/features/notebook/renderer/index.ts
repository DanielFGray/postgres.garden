// @entrypoint: the notebook result renderer, activated by VS Code's notebook
// API. Each output mounts an Effect UI component into its shadow root, and its
// boot fiber owns the mount's Scope, so a discarded output tears down cleanly.
import { BrowserHost } from "@effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer } from "effect";
import type { ActivationFunction } from "vscode-notebook-renderer";
import errorOverlay from "vscode-notebook-error-overlay";
import { SQLResultRenderer } from "./SQLResultRenderer";
import type { SQLResult } from "./types";
import cssText from "virtual:renderer-css";
import "./styles.css";

const boots = new Map<string, Fiber.Fiber<void, never>>();

const disposeOutput = (id: string) => {
  const fiber = boots.get(id);
  if (fiber === undefined) return;
  boots.delete(id);
  // The interrupt closes the mount's Scope: listeners, the pev2 Vue app and
  // every registration the component built go with it.
  void Effect.runPromise(Fiber.interrupt(fiber));
};

export const activate: ActivationFunction = () => ({
  renderOutputItem(outputItem, element) {
    let shadow = element.shadowRoot;
    if (!shadow) {
      shadow = element.attachShadow({ mode: "open" });

      // Inject all renderer CSS into the shadow root so styles are
      // self-contained and isolated from the outer VS Code UI.
      const style = document.createElement("style");
      style.textContent = cssText;
      shadow.append(style);

      const root = document.createElement("div");
      root.id = "root";
      shadow.append(root);
    }

    const root = shadow.querySelector<HTMLElement>("#root")!;
    errorOverlay.wrap(root, () => {
      disposeOutput(outputItem.id);
      const data = outputItem.json() as SQLResult;
      const fiber = Effect.runFork(
        Layer.launch(
          BrowserHost.mount(SQLResultRenderer, { data, mime: outputItem.mime }, root),
        ).pipe(
          Effect.scoped,
          Effect.tapCause((cause) =>
            Console.error("[notebook-renderer] Fatal:", Cause.pretty(cause)),
          ),
        ),
      );
      boots.set(outputItem.id, fiber);
    });
  },

  disposeOutputItem(id) {
    if (id === undefined) {
      for (const fiber of boots.values()) void Effect.runPromise(Fiber.interrupt(fiber));
      boots.clear();
    } else {
      disposeOutput(id);
    }
  },
});
