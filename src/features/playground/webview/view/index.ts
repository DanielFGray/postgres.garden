// @entrypoint: vite builds this as playground-view.js and the view provider
// loads it into the webview's #root.
import { BrowserHost } from "@effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer } from "effect";
import { vsCodeChannel, webviewApiCaller } from "../../../webview/relayTransport";
import {
  DeletePlayground,
  ForkPlayground,
  ListBridgeLive,
  LoadPlaygrounds,
  OpenPlaygroundCmd,
  PlaygroundListView,
  ReloadPlaygrounds,
  ToggleStar,
} from "./PlaygroundListView";
import "./styles.css";

const channel = vsCodeChannel();

const program = Effect.gen(function* () {
  const previousCleanup = import.meta.hot?.data.pluginCleanup as Promise<void> | undefined;
  if (previousCleanup) {
    yield* Effect.promise(() => previousCleanup);
  }

  const root = document.getElementById("root");
  if (!root) return yield* Effect.die(new Error("Missing #root element"));

  return yield* Layer.launch(
    BrowserHost.mount(PlaygroundListView, {}, root).pipe(
      Layer.provide(
        Layer.mergeAll(
          OpenPlaygroundCmd.layer,
          LoadPlaygrounds.layer,
          ForkPlayground.layer,
          DeletePlayground.layer,
          ToggleStar.layer,
          ReloadPlaygrounds.layer,
        ).pipe(
          Layer.provide(
            Layer.mergeAll(
              webviewApiCaller({ feature: "playground-list-webview", channel }),
              ListBridgeLive(channel),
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
    Effect.tapCause((cause) => Console.error("[playground-view] Fatal:", Cause.pretty(cause))),
  ),
);

if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose((data) => {
    data.pluginCleanup = Effect.runPromise(Fiber.interrupt(bootFiber));
  });
}
