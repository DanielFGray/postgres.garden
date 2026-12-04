// The webview side of the host bridge. Kept apart from the extension-host side
// of this folder so a webview's tests can import it without vscode. Both
// directions are typed by the feature's own message unions, so the host's
// decode of `initialized` and friends stays in the feature's schema.
import { Context, Effect, Layer, Option, Queue, Schema as S, Stream } from "effect";
import type { RelayChannel } from "./relayTransport";

/**
 * The channel this webview shares with its extension host. The entry provides
 * the one channel a webview has: `acquireVsCodeApi` answers only once.
 */
export class HostChannel extends Context.Service<HostChannel, RelayChannel<unknown>>()(
  "postgres-garden/bridge/HostChannel",
) {
  static readonly layer = (channel: RelayChannel<unknown>) => Layer.succeed(HostChannel, channel);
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
 * else on the channel, such as a relay reply or another feature's message, is
 * dropped. Read through `HostChannel`, so a test drives it with a fake channel.
 */
export const hostMessages = <Message, Encoded>(
  messages: S.Codec<Message, Encoded>,
): Stream.Stream<Message, never, HostChannel> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const channel = yield* HostChannel;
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
        ),
      );
    }),
  );
