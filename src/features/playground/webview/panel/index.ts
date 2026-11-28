// @entrypoint: vite builds this as playground-panel.js and the panel provider
// loads it into the webview's #root.
import { BrowserHost } from "@effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer } from "effect";
import { vsCodeChannel, webviewApiCaller } from "../../../webview/relayTransport";
import {
  InitializedCmd,
  OpenPlaygroundCmd,
  LoadPlayground,
  SavePlayground,
  ToggleStar,
  ForkPlayground,
  StatusTimer,
  PlaygroundBridgeLive,
  PlaygroundEditorPanel,
} from "./PlaygroundEditorPanel";
import "./styles.css";

const channel = vsCodeChannel();

const program = Effect.gen(function* () {
  // Vite disposes a module synchronously. Await the previous scope's
  // interruption here so the new mount cannot race the old root's removal.
  const previousCleanup = import.meta.hot?.data.pluginCleanup as Promise<void> | undefined;
  if (previousCleanup) {
    yield* Effect.promise(() => previousCleanup);
  }

  const root = document.getElementById("root");
  if (!root) return yield* Effect.die(new Error("Missing #root element"));

  return yield* Layer.launch(
    BrowserHost.mount(PlaygroundEditorPanel, {}, root).pipe(
      Layer.provide(
        Layer.mergeAll(
          InitializedCmd.layer,
          OpenPlaygroundCmd.layer,
          LoadPlayground.layer,
          SavePlayground.layer,
          ToggleStar.layer,
          ForkPlayground.layer,
          StatusTimer.layer,
        ).pipe(
          Layer.provide(
            Layer.mergeAll(
              webviewApiCaller({ feature: "playground-panel-webview", channel }),
              PlaygroundBridgeLive(channel),
            ),
          ),
        ),
      ),
    ),
  );
});

const bootFiber = Effect.runFork(
  program.pipe(
    Effect.scoped,
    Effect.tapCause((cause) => Console.error("[playground-panel] Fatal:", Cause.pretty(cause))),
  ),
);

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose((data) => {
    data.pluginCleanup = Effect.runPromise(Fiber.interrupt(bootFiber));
  });
}
