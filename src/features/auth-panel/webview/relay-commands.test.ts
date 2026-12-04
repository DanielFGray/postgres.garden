// @vitest-environment happy-dom
import { Locator, TestHost } from "effect/ui/testing";
import { HtmlPlay } from "effect/ui/html/testing";
import { expect, it } from "@effect/vitest";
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
import type { AuthHostMessage } from "../types";

/** A fake API body: a JSON value as the wire carries it. */
const encodeJson = S.encodeSync(S.fromJsonString(S.Json));

/** One signed-in user, as the login endpoint answers on the wire. */
const fakeUserBody = encodeJson({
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
  body: S.optional(S.NullOr(S.String)),
});

/** The login payload the contract declares, read back out of a relayed body. */
const LoginBody = S.fromJsonString(S.Struct({ id: S.String, password: S.String }));

/** The reset-password payload the contract declares. */
const ResetBody = S.fromJsonString(S.Struct({ token: S.String, password: S.String }));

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
      ? encodeJson({ success: true })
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
      return () => void handlers.splice(handlers.indexOf(handler), 1);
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
    Layer.provideMerge(
      Layer.mergeAll(
        webviewApiCaller({ feature: "auth-panel-test", channel }),
        HostChannel.layer(channel),
      ),
    ),
  );
  /** Sends the webview a message from the host, as the extension host would. */
  const fromHost = (message: typeof AuthHostMessage.Encoded) => {
    for (const handler of [...handlers]) handler(message);
  };
  return { posts, live, fromHost };
};

it.effect("play: a sign-in crosses the relay and ends in an auth-complete to the host", () =>
  Effect.gen(function* () {
    const { posts, live } = fakeHost({ body: fakeUserBody, status: 200 });
    const play = yield* HtmlPlay.make(AuthPanel, {}).pipe(
      Effect.provide(Layer.mergeAll(TestHost.layer(), live)),
    );

    yield* play.type(Locator.attr("data-pw", "login-id-input"), "dana");
    yield* play.type(Locator.attr("data-pw", "login-password-input"), "secret-password");
    yield* play.click(Locator.attr("data-pw", "login-submit-button"));

    // The typed fields reach the relay as the contract's payload.
    const request = posts
      .map((post) => S.decodeUnknownOption(RelayRequest)(post))
      .find(Option.isSome);
    if (request === undefined || Option.isNone(request)) {
      throw new Error("the sign-in never crossed the relay");
    }
    expect(request.value.path).toBe("/api/auth/login");
    expect(S.decodeUnknownOption(LoginBody)(request.value.body)).toStrictEqual(
      Option.some({ id: "dana", password: "secret-password" }),
    );

    // The result feeds back through the child and out to the host.
    const complete = posts
      .map((post) => S.decodeUnknownOption(HostPost)(post))
      .find((decoded) => Option.isSome(decoded) && decoded.value.type === "auth-complete");
    if (complete === undefined || Option.isNone(complete) || complete.value.username !== "dana") {
      throw new Error(`no auth-complete reached the host: ${String(posts.length)} posts`);
    }

    // The form is back to rest.
    yield* play.expect(Locator.attr("data-pw", "login-error")).toBeAbsent();
  }),
);

it.effect("play: navigating to register swaps the child views", () =>
  Effect.gen(function* () {
    const { live } = fakeHost({ body: fakeUserBody, status: 200 });
    const play = yield* HtmlPlay.make(AuthPanel, {}).pipe(
      Effect.provide(Layer.mergeAll(TestHost.layer(), live)),
    );

    yield* play.expect(Locator.attr("data-pw", "login-form")).toExist();
    yield* play.click(Locator.attr("data-pw", "nav-register"));
    yield* play.expect(Locator.attr("data-pw", "register-form")).toExist();
    yield* play.click(Locator.attr("data-pw", "nav-login"));
    yield* play.expect(Locator.attr("data-pw", "login-form")).toExist();
  }),
);

it.effect("play: the host's latest init-view decides the reset-password token", () =>
  Effect.gen(function* () {
    const { live, posts, fromHost } = fakeHost({ body: fakeUserBody, status: 200 });
    const play = yield* HtmlPlay.make(AuthPanel, {}).pipe(
      Effect.provide(Layer.mergeAll(TestHost.layer(), live)),
    );

    yield* play.expect(Locator.attr("data-pw", "login-form")).toExist();
    // The host deep-links after the panel posts `initialized`. A second link
    // into the open panel replaces the first one's token.
    fromHost({ type: "init-view", view: "reset-password", params: { token: "t-1" } });
    yield* play.expect(Locator.attr("data-pw", "reset-password-form")).toExist();
    fromHost({ type: "init-view", view: "reset-password", params: { token: "t-2" } });

    // The deep-linked token replaces the visible token field.
    yield* play.expect(Locator.attr("data-pw", "reset-token-input")).toBeAbsent();

    yield* play.type(Locator.attr("data-pw", "reset-password-input"), "fresh-password-9");
    yield* play.type(Locator.attr("data-pw", "reset-confirm-password-input"), "fresh-password-9");
    yield* play.click(Locator.attr("data-pw", "reset-submit-button"));
    yield* play.expect(Locator.attr("data-pw", "password-reset-success")).toExist();

    const reset = posts
      .map((post) => S.decodeUnknownOption(RelayRequest)(post))
      .find((decoded) => Option.isSome(decoded) && decoded.value.path.endsWith("/resetPassword"));
    expect(
      Option.flatMap(reset ?? Option.none(), (request) =>
        S.decodeUnknownOption(ResetBody)(request.body),
      ),
    ).toStrictEqual(Option.some({ token: "t-2", password: "fresh-password-9" }));
  }),
);
