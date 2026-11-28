// @entrypoint: vite builds this as feedback-panel.js and the panel provider
// loads it into the webview's #root.
import { BrowserHost } from "@effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer } from "effect";
import { vsCodeChannel } from "../../webview/relayTransport";
import { FeedbackBridgeLive, FeedbackPanel, InitializedCmd, SubmitCmd } from "./FeedbackPanel";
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
    BrowserHost.mount(FeedbackPanel, {}, root).pipe(
      Layer.provide(
        Layer.mergeAll(InitializedCmd.layer, SubmitCmd.layer).pipe(
          Layer.provide(FeedbackBridgeLive(channel)),
        ),
      ),
    ),
  );
});

const bootFiber = Effect.runFork(
  program.pipe(
    Effect.scoped,
    Effect.tapCause((cause) => Console.error("[feedback-panel] Fatal:", Cause.pretty(cause))),
  ),
);

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose((data) => {
    data.pluginCleanup = Effect.runPromise(Fiber.interrupt(bootFiber));
  });
}
