// The webview side of the host bridge: the wiring a webview's own bridge
// service is built from. Kept apart from the extension-host side of this
// folder so a webview's tests can import it without vscode. Each webview
// declares its bridge service typed by its own message union, so the host's
// decode of `initialized` and friends stays in the feature's schema, and the
// silent commands that post through it are the webview's own.
import { Effect, Schema as S } from "effect";
import type { RelayChannel } from "./relayTransport";

/**
 * The `postMessage` a webview's bridge service carries: encode with the
 * feature's message union, then post on the channel. Encoding our own typed
 * messages cannot fail, so a failure is a defect.
 */
export const postOverChannel =
  <Message, Encoded>(options: {
    readonly messages: S.Codec<Message, Encoded>;
    readonly channel: RelayChannel<Encoded>;
  }) =>
  (message: Message): Effect.Effect<void> =>
    S.encodeEffect(options.messages)(message).pipe(
      Effect.orDie,
      Effect.tap((encoded) => Effect.sync(() => options.channel.post(encoded))),
      Effect.asVoid,
    );
