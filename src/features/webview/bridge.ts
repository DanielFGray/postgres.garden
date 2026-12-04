// The webview side of the host bridge. Kept apart from the extension-host side
// of this folder so a webview's tests can import it without vscode. A command
// that posts to the host encodes with its feature's own message union, so the
// host's decode of `initialized` and friends stays in the feature's schema.
import { Context, Effect, Layer, Schema as S } from "effect";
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
