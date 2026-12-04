// The commands that cross the extension-host boundary itself. The auth API
// calls live beside the views that issue them.
import { Command, UiSchema } from "effect/ui";
import { Effect, Schema as S } from "effect";
import { AuthComplete, AuthWebviewMessage, GitHubSignIn, Initialized } from "../types";
import { hostPoster } from "../../webview/bridge";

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
      const post = yield* hostPoster(AuthWebviewMessage);
      return () =>
        post(new Initialized({ type: "initialized" })).pipe(
          Effect.as(HostMessage.SentInitialized()),
        );
    }),
  );
}

export class GitHubSignInCmd extends Command.Service<GitHubSignInCmd>()("auth-panel/GitHubSignIn", {
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const post = yield* hostPoster(AuthWebviewMessage);
      return () =>
        post(new GitHubSignIn({ type: "github-signin" })).pipe(
          Effect.as(HostMessage.SentGitHubSignIn()),
        );
    }),
  );
}

export class AuthCompleteCmd extends Command.Service<AuthCompleteCmd>()("auth-panel/AuthComplete", {
  args: { username: S.String },
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const post = yield* hostPoster(AuthWebviewMessage);
      return ({ username }) =>
        post(new AuthComplete({ type: "auth-complete", username })).pipe(
          Effect.as(HostMessage.SentAuthComplete({ username })),
        );
    }),
  );
}
