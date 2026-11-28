// The commands that cross the extension-host boundary itself, plus the service
// they post through. The auth API calls live beside the views that issue them.
import { Command, UiSchema } from "@effect/ui";
import { Context, Effect, Layer, Schema as S } from "effect";
import { AuthComplete, AuthWebviewMessage, GitHubSignIn, Initialized } from "../types";
import type { RelayChannel } from "../../webview/relayTransport";

/** What a webview needs from the extension host: a typed `postMessage`. */
export class HostBridge extends Context.Service<
  HostBridge,
  {
    readonly postMessage: (message: typeof AuthWebviewMessage.Type) => Effect.Effect<void>;
  }
>()("postgres-garden/commands/HostBridge") {}

/** Builds the bridge over one relay channel, encoding every message first. */
export const HostBridgeLive = (channel: RelayChannel<unknown>): Layer.Layer<HostBridge> =>
  Layer.succeed(HostBridge, {
    postMessage: (message) =>
      S.encodeEffect(AuthWebviewMessage)(message).pipe(
        Effect.orDie,
        Effect.tap((encoded) => Effect.sync(() => channel.post(encoded))),
        Effect.asVoid,
      ),
  });

/** What the host-post commands report, so a test can resolve them. */
export const HostMessage = UiSchema.TaggedEnum({
  SentInitialized: {},
  SentGitHubSignIn: {},
  SentAuthComplete: { username: S.String },
});

export class InitializedCmd extends Command.Service<InitializedCmd>()("auth-panel/Initialized", {
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* HostBridge;
      return () =>
        host
          .postMessage(new Initialized({ type: "initialized" }))
          .pipe(Effect.as(HostMessage.SentInitialized()));
    }),
  );
}

export class GitHubSignInCmd extends Command.Service<GitHubSignInCmd>()("auth-panel/GitHubSignIn", {
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* HostBridge;
      return () =>
        host
          .postMessage(new GitHubSignIn({ type: "github-signin" }))
          .pipe(Effect.as(HostMessage.SentGitHubSignIn()));
    }),
  );
}

export class AuthCompleteCmd extends Command.Service<AuthCompleteCmd>()("auth-panel/AuthComplete", {
  args: { username: S.String },
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* HostBridge;
      return ({ username }) =>
        host
          .postMessage(new AuthComplete({ type: "auth-complete", username }))
          .pipe(Effect.as(HostMessage.SentAuthComplete({ username })));
    }),
  );
}
