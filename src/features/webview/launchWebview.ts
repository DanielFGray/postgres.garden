// @entrypoint: each webview bundle calls launchWebview when its module loads.
import { Cause, Console, Effect, Layer, Schema } from "effect";
import type { ApiCaller } from "../../httpapi-client";
import { HostChannel } from "./bridge";
import { webviewApiCaller } from "./relayTransport";

/**
 * Boots a webview bundle: mounts `page` into `#root` with the host channel
 * and the relayed `ApiCaller` provided, and logs a failed boot.
 *
 * A webview is a `vite build` bundle, not served by the dev server, so it
 * has no hot reload to tear down: a rebuilt bundle reloads the webview.
 */
export const launchWebview = (options: {
  /** Names the webview in the relay's spans and in a boot failure's log. */
  readonly feature: string;
  readonly page: (root: Element) => Layer.Layer<never, never, HostChannel | ApiCaller>;
}): void => {
  const relay = Layer.unwrap(
    Effect.gen(function* () {
      const channel = yield* HostChannel;
      return webviewApiCaller({ feature: options.feature, channel });
    }),
  );
  const program = Effect.gen(function* () {
    const root = document.getElementById("root");
    if (root === null) return yield* new MissingRootElement();
    return yield* Layer.launch(
      options.page(root).pipe(Layer.provide(relay.pipe(Layer.provideMerge(HostChannel.layer)))),
    );
  });
  Effect.runFork(
    program.pipe(
      Effect.tapCause((cause) => Console.error(`[${options.feature}] Fatal:`, Cause.pretty(cause))),
    ),
  );
};

/** The webview's HTML has no `#root` to mount into. */
class MissingRootElement extends Schema.TaggedError<MissingRootElement>()(
  "MissingRootElement",
  {},
) {}
