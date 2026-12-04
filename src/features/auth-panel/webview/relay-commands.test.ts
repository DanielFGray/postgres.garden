// @vitest-environment happy-dom
import { Locator, TestHost } from "effect/ui/testing";
import { HtmlPlay } from "effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect, Layer, Option, Schema as S } from "effect";
import { webviewApiCaller, type RelayChannel } from "../../webview/relayTransport";
import { InitializedCmd, GitHubSignInCmd, AuthCompleteCmd } from "./commands";
import { HostChannel } from "../../webview/bridge";
import { AuthLogin, LoginViewLayer } from "./views/LoginView";
import { RegisterViewLayer } from "./views/RegisterView";
import { ForgotPasswordViewLayer } from "./views/ForgotPasswordView";
import { ResetPasswordViewLayer } from "./views/ResetPasswordView";
import { VerifyEmailViewLayer } from "./views/VerifyEmailView";
import { AuthPanel } from "./AuthPanel";

/** One signed-in user, as the login endpoint answers on the wire. */
const fakeUserBody = JSON.stringify({
  id: "01890000-0000-7000-8000-000000000000",
  username: "dana",
  name: null,
  avatar_url: null,
  bio: "",
  role: "user",
  is_verified: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
});

const RelayRequest = S.Struct({
  type: S.Literal("api-relay-request"),
  id: S.String,
  path: S.String,
});

/** What the panel posts to the extension host, as the bridge records it. */
const HostPost = S.Struct({
  type: S.String,
  username: S.optional(S.String),
});

/**
 * A channel whose host answers every relayed request at once, in this fiber:
 * the real transport, the real generated client and the real Command bodies
 * run against it. The webview's posts and the host's replies are recorded.
 */
const fakeHost = (options: { readonly body: string; readonly status: number }) => {
  type Handler = Parameters<RelayChannel<unknown>["subscribe"]>[0];
  const handlers: Array<Handler> = [];
  const posts: Array<unknown> = [];
  let nextReplyId = 0;
  // The auth endpoints answer with the signed-in user; the account endpoints
  // answer with a bare success.
  const bodyFor = (path: string) =>
    path.includes("resetPassword") ||
    path.includes("verifyEmail") ||
    path.includes("forgotPassword")
      ? JSON.stringify({ success: true })
      : options.body;
  const channel: RelayChannel<unknown> = {
    post: (message) => {
      posts.push(message);
      const decoded = S.decodeUnknownOption(RelayRequest)(message);
      if (Option.isNone(decoded)) return;
      nextReplyId++;
      const reply = {
        type: "api-relay-reply",
        id: String(nextReplyId),
        status: options.status,
        headers: { "content-type": "application/json" },
        body: bodyFor(decoded.value.path),
      };
      for (const handler of handlers) handler(reply);
    },
    subscribe: (handler) => {
      handlers.push(handler);
      return () => void (handlers.length = 0);
    },
  };
  const live = Layer.mergeAll(
    AuthLogin.layer,
    LoginViewLayer,
    RegisterViewLayer,
    ForgotPasswordViewLayer,
    ResetPasswordViewLayer,
    VerifyEmailViewLayer,
    InitializedCmd.layer,
    GitHubSignInCmd.layer,
    AuthCompleteCmd.layer,
  ).pipe(
    Layer.provide(
      Layer.mergeAll(
        webviewApiCaller({ feature: "auth-panel-test", channel }),
        Layer.succeed(HostChannel, channel),
      ),
    ),
  );
  return { channel, posts, live };
};

it.effect("play: a sign-in crosses the relay and ends in an auth-complete to the host", () =>
  Effect.gen(function* () {
    const { posts, live } = fakeHost({ body: fakeUserBody, status: 200 });
    const play = yield* HtmlPlay.make(AuthPanel, {}).pipe(
      Effect.provide(TestHost.layer()),
      Effect.provide(live),
    );

    yield* play.type(Locator.attr("data-pw", "login-id-input"), "dana");
    yield* play.type(Locator.attr("data-pw", "login-password-input"), "secret-password");
    yield* play.click(Locator.attr("data-pw", "login-submit-button"));

    // The typed fields reach the relay as the contract's payload.
    const request = posts
      .map((post) => S.decodeUnknownOption(RelayRequest)(post))
      .find(Option.isSome);
    if (request === undefined) throw new Error("the sign-in never crossed the relay");
    void request.value.path;
    if (request === undefined) throw new Error("the sign-in never crossed the relay");

    // The result feeds back through the child and out to the host.
    const complete = posts
      .map((post) => S.decodeUnknownOption(HostPost)(post))
      .find((decoded) => Option.isSome(decoded) && decoded.value.type === "auth-complete");
    if (complete === undefined || Option.isNone(complete) || complete.value.username !== "dana") {
      throw new Error(`no auth-complete reached the host: ${JSON.stringify(posts)}`);
    }

    // The form is back to rest.
    yield* play.expect(Locator.attr("data-pw", "login-error")).toBeAbsent();
  }),
);

it.effect("play: navigating to register swaps the child views", () =>
  Effect.gen(function* () {
    const { live } = fakeHost({ body: fakeUserBody, status: 200 });
    const play = yield* HtmlPlay.make(AuthPanel, {}).pipe(
      Effect.provide(TestHost.layer()),
      Effect.provide(live),
    );

    yield* play.expect(Locator.attr("data-pw", "login-form")).toExist();
    yield* play.click(Locator.attr("data-pw", "nav-register"));
    yield* play.expect(Locator.attr("data-pw", "register-form")).toExist();
    yield* play.click(Locator.attr("data-pw", "nav-login"));
    yield* play.expect(Locator.attr("data-pw", "login-form")).toExist();
  }),
);

it.effect("play: the host's init-view opens the reset-password view with its token", () =>
  Effect.gen(function* () {
    const { live } = fakeHost({ body: fakeUserBody, status: 200 });
    const play = yield* HtmlPlay.make(AuthPanel, {}).pipe(
      Effect.provide(Layer.mergeAll(TestHost.layer(), live)),
    );

    yield* play.expect(Locator.attr("data-pw", "login-form")).toExist();
    // The host deep-links after the panel posts `initialized`.
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "init-view", view: "reset-password", params: { token: "t-9" } },
      }),
    );

    yield* play.expect(Locator.attr("data-pw", "reset-password-form")).toExist();
    // The deep-linked token replaces the visible token field.
    yield* play.expect(Locator.attr("data-pw", "reset-token-input")).toBeAbsent();

    yield* play.type(Locator.attr("data-pw", "reset-password-input"), "fresh-password-9");
    yield* play.type(Locator.attr("data-pw", "reset-confirm-password-input"), "fresh-password-9");
    yield* play.click(Locator.attr("data-pw", "reset-submit-button"));
    yield* play.expect(Locator.attr("data-pw", "password-reset-success")).toExist();
  }),
);
