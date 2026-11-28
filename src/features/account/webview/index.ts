// @entrypoint: vite builds this as account-settings.js and the panel provider
// loads it into the webview's #root.
import { BrowserHost } from "@effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer } from "effect";
import { vsCodeChannel, webviewApiCaller } from "../../webview/relayTransport";
import { AccountBridgeLive } from "./commands";
import { AccountCommandLayers, AccountQueryLayers, AccountSettings } from "./AccountSettings";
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

  // provideMerge: the mount's components also read the query services, so the
  // queries stay in the context beside the commands that invalidate them.
  const commandLayers = AccountCommandLayers.pipe(Layer.provideMerge(AccountQueryLayers));
  return yield* Layer.launch(
    BrowserHost.mount(AccountSettings, {}, root).pipe(
      Layer.provide(
        commandLayers.pipe(
          Layer.provide(
            Layer.mergeAll(
              webviewApiCaller({ feature: "account-settings-webview", channel }),
              AccountBridgeLive(channel),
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
    Effect.tapCause((cause) => Console.error("[account-settings] Fatal:", Cause.pretty(cause))),
  ),
);

if (import.meta.hot) {
  // Make this a boundary for the Vite plugin below. The next instance waits
  // for this promise before it mounts into the same #root.
  import.meta.hot.accept();
  import.meta.hot.dispose((data) => {
    data.pluginCleanup = Effect.runPromise(Fiber.interrupt(bootFiber));
  });
}
