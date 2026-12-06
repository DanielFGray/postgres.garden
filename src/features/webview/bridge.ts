// The webview side of the host bridge. Kept apart from the extension-host side
// of this folder so a webview's tests can import it without vscode. Both
// directions are typed by the feature's own message unions, so the host's
// decode stays in the feature's schema.
import { Context, Effect, Layer, Option, Queue, Schema as S, Stream } from "effect";
import type { RelayChannel } from "./relayTransport";
import { WebviewInitialized } from "./webviewProtocol";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

/**
 * The channel this webview shares with its extension host: the VS Code API
 * paired with `window` message events. A webview has one, because
 * `acquireVsCodeApi` answers only once; a test provides a fake.
 */
export class HostChannel extends Context.Service<HostChannel, RelayChannel<unknown>>()(
  "postgres-garden/bridge/HostChannel",
  {
    make: Effect.sync((): RelayChannel<unknown> => {
      const vscode = acquireVsCodeApi();
      return {
        post: (message) => vscode.postMessage(message),
        subscribe: (handler) => {
          const listener = (event: MessageEvent) => handler(event.data);
          window.addEventListener("message", listener);
          return () => window.removeEventListener("message", listener);
        },
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}

/**
 * A `post` for one feature's messages: encode with the feature's message
 * union, then post on the host channel. Encoding our own typed messages cannot
 * fail, so a failure is a defect.
 */
export const hostPoster = <Message, Encoded>(messages: S.Codec<Message, Encoded>) =>
  Effect.gen(function* () {
    const channel = yield* HostChannel;
    return (message: Message): Effect.Effect<void> =>
      S.encodeEffect(messages)(message).pipe(
        Effect.orDie,
        Effect.tap((encoded) => Effect.sync(() => channel.post(encoded))),
        Effect.asVoid,
      );
  });

/**
 * The host's messages to this webview that decode as `messages`. Anything
 * else on the channel, such as a relay reply, is dropped.
 *
 * Once its listener is attached it sends `WebviewInitialized`, so a host that
 * answers at once still reaches the webview. Each start announces again, so a
 * webview listens with one of these for its whole life.
 */
export const listenToHost = <Message, Encoded>(
  messages: S.Codec<Message, Encoded>,
): Stream.Stream<Message, never, HostChannel> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const channel = yield* HostChannel;
      const post = yield* hostPoster(WebviewInitialized);
      return Stream.callback<Message>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() =>
            channel.subscribe((message) =>
              Option.map(S.decodeUnknownOption(messages)(message), (decoded) =>
                Queue.offerUnsafe(queue, decoded),
              ),
            ),
          ),
          (unsubscribe) => Effect.sync(unsubscribe),
        ).pipe(Effect.andThen(post(new WebviewInitialized({ type: "initialized" })))),
      );
    }),
  );
