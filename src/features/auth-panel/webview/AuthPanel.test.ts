import { Locator } from "@effect/ui/testing";
import { HtmlScene } from "@effect/ui/html/testing";
import { Story } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { Command } from "@effect/ui";
import { LoginEvents, LoginView } from "./views/LoginView";
import { RegisterEvents, RegisterView } from "./views/RegisterView";
import { HostMessage, AuthCompleteCmd, GitHubSignInCmd, InitializedCmd } from "./commands";
import { AuthPanel, PanelMessage } from "./AuthPanel";

const assertModel = (
  actual: {
    readonly view: string;
    readonly resetToken: string | null;
    readonly verifyToken: string | null;
    readonly githubError: string | null;
  },
  expected: { readonly view: string; readonly token: string | null },
  what: string,
) => {
  const token = actual.view === "reset-password" ? actual.resetToken : actual.verifyToken;
  if (actual.view !== expected.view || token !== expected.token) {
    throw new Error(`${what}: got view=${actual.view} token=${token}`);
  }
};

it.effect("story: an init-view deep link opens its view with the token", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(AuthPanel, {});
    s.resolve(InitializedCmd, InitializedMsgSent);
    s.send(PanelMessage.HostInitView({ view: "reset-password", params: { token: "t-1" } }));
    assertModel(
      s.model,
      { view: "reset-password", token: "t-1" },
      "deep link did not open reset-password",
    );
    s.send(PanelMessage.HostInitView({ view: "verify-email", params: { token: "t-2" } }));
    assertModel(
      s.model,
      { view: "verify-email", token: "t-2" },
      "deep link did not open verify-email",
    );
  }),
);

it.effect("story: a GitHub completion posts auth-complete to the host", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(AuthPanel, {});
    s.resolve(InitializedCmd, InitializedMsgSent);
    s.send(PanelMessage.GitHubComplete({ username: "dana" }))
      .expectExact(AuthCompleteCmd.make({ username: "dana" }).pipe(Command.asNoop))
      .resolve(AuthCompleteCmd, AuthCompleteMsgSent);
    s.send(PanelMessage.GitHubError({ message: "Popup blocked" }));
    if (s.model.githubError !== "Popup blocked") {
      throw new Error(`github error not shown: ${String(s.model.githubError)}`);
    }
  }),
);

it.effect("story: a navigation clears the GitHub error", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(AuthPanel, {});
    s.resolve(InitializedCmd, InitializedMsgSent);
    s.send(PanelMessage.GitHubError({ message: "Popup blocked" }));
    s.send(PanelMessage.Navigated({ view: "register" }));
    if (s.model.view !== "register" || s.model.githubError !== null) {
      throw new Error(
        `navigation did not clear the error: view=${String(s.model.view)} error=${String(s.model.githubError)}`,
      );
    }
  }),
);

it.effect("scene: the panel opens on the login view and switches on a child's navigation", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AuthPanel, {});
    s.resolve(InitializedCmd, InitializedMsgSent)
      .expect(Locator.attr("data-pw", "auth-panel"))
      .toHaveAttribute("data-pw-view", "login")
      // Children appear in a scene's view as placeholders; the form DOM is a
      // Play concern. Navigation arrives through the child's event.
      .childEmit(LoginView, "login", LoginEvents.Navigated({ view: "register" }))
      .expect(Locator.attr("data-pw", "auth-panel"))
      .toHaveAttribute("data-pw-view", "register")
      .childEmit(RegisterView, "register", RegisterEvents.Navigated({ view: "login" }))
      .expect(Locator.attr("data-pw", "auth-panel"))
      .toHaveAttribute("data-pw-view", "login");
  }),
);

it.effect("scene: a GitHub request from a child issues the sign-in Command", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AuthPanel, {});
    s.resolve(InitializedCmd, InitializedMsgSent)
      // The button lives in the child's view; its event reaches the parent.
      .childEmit(LoginView, "login", LoginEvents.GitHubRequested())
      .expectExact(GitHubSignInCmd.make().pipe(Command.asNoop))
      .resolve(GitHubSignInCmd, GitHubSignInMsgSent);
  }),
);

const InitializedMsgSent = HostMessage.SentInitialized();
const AuthCompleteMsgSent = HostMessage.SentAuthComplete({ username: "dana" });
const GitHubSignInMsgSent = HostMessage.SentGitHubSignIn();
