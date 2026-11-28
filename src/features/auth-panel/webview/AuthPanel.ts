// @entrypoint: the webview mounts this component into #root.
import { BrowserStream } from "@effect/platform-browser";
import { Subscription, UiSchema, Command } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Match, Option, Schema, Stream } from "effect";
import { AuthHostMessage, ViewId } from "../types";
import { AuthCompleteCmd, GitHubSignInCmd, InitializedCmd } from "./commands";
import { ErrorBanner } from "./chrome";
import { ForgotPasswordView } from "./views/ForgotPasswordView";
import { LoginView } from "./views/LoginView";
import { RegisterView } from "./views/RegisterView";
import { ResetPasswordView } from "./views/ResetPasswordView";
import { VerifyEmailView } from "./views/VerifyEmailView";

export const PanelMessage = UiSchema.TaggedEnum({
  Navigated: { view: ViewId },
  GitHubRequested: {},
  Authenticated: { username: Schema.String },
  HostInitView: {
    view: ViewId,
    params: Schema.NullOr(Schema.Record(Schema.String, Schema.String)),
  },
  GitHubComplete: { username: Schema.String },
  GitHubError: { message: Schema.String },
});

/**
 * Maps one decoded host message to a panel message.
 */
const hostToPanel = (message: typeof AuthHostMessage.Type): typeof PanelMessage.Type =>
  Match.value(message).pipe(
    Match.discriminator("type")("github-complete", ({ username }) =>
      PanelMessage.GitHubComplete({ username }),
    ),
    Match.discriminator("type")("github-error", ({ message }) =>
      PanelMessage.GitHubError({ message }),
    ),
    Match.discriminator("type")("init-view", ({ view, params }) =>
      PanelMessage.HostInitView({
        view: view ?? "login",
        params: params ?? null,
      }),
    ),
    Match.exhaustive,
  );

// Built lazily: `fromEventListenerWindow` reads `window` at construction, and
// the module is imported by tests that run outside a browser.
const hostMessages: Stream.Stream<typeof PanelMessage.Type> = Stream.suspend(() =>
  BrowserStream.fromEventListenerWindow("message").pipe(
    // The boundary decode: anything the host sends that does not decode is dropped.
    Stream.map((event) =>
      Option.map(Schema.decodeUnknownOption(AuthHostMessage)(event.data), hostToPanel),
    ),
    Stream.filter(Option.isSome),
    Stream.map((some) => some.value),
  ),
);

/**
 * The auth panel: it owns which view is open, relays the host's deep links and
 * GitHub results, and posts auth completions back. Each view is a child that
 * unmounts on a switch, so its form state resets the way the Solid version's
 * did.
 */
export const AuthPanel = Html.component({
  name: "AuthPanel",
  model: Schema.Struct({
    view: ViewId,
    githubError: Schema.NullOr(Schema.String),
    resetToken: Schema.NullOr(Schema.String),
    verifyToken: Schema.NullOr(Schema.String),
  }),
  message: PanelMessage,
}).make({
  init: ($) =>
    $.set({ view: "login", githubError: null, resetToken: null, verifyToken: null }).run(
      InitializedCmd.make().pipe(Command.asNoop),
    ),
  update: ($, message) =>
    PanelMessage.match(message, {
      Navigated: ({ view }) => $.evolve({ view, githubError: null }),
      GitHubRequested: () => $.run(GitHubSignInCmd.make().pipe(Command.asNoop)),
      Authenticated: ({ username }) =>
        $.run(AuthCompleteCmd.make({ username }).pipe(Command.asNoop)),
      GitHubComplete: ({ username }) =>
        $.run(AuthCompleteCmd.make({ username }).pipe(Command.asNoop)),
      GitHubError: ({ message }) => $.evolve({ githubError: message }),
      HostInitView: ({ view, params }) => {
        const token = params?.token ?? null;
        return $.evolve({
          view,
          resetToken: view === "reset-password" ? token : null,
          verifyToken: view === "verify-email" ? token : null,
        });
      },
    }),
  subscriptions: () => [Subscription.make("auth-panel/host", hostMessages)],
  view: (h, model) => {
    let panel = h.div
      .class("auth-container")
      .attr("data-pw", "auth-panel")
      .attr("data-pw-view", model.view);
    if (model.githubError !== null) {
      panel = panel.children(
        ErrorBanner(h, { pw: "github-auth-error", message: model.githubError }),
      );
    }
    switch (model.view) {
      case "login":
        return panel.children(
          LoginView(h, {
            key: "login",
            onEmit: {
              Navigated: ({ view }) => PanelMessage.Navigated({ view }),
              GitHubRequested: () => PanelMessage.GitHubRequested(),
              Authenticated: ({ username }) => PanelMessage.Authenticated({ username }),
            },
          }),
        );
      case "register":
        return panel.children(
          RegisterView(h, {
            key: "register",
            onEmit: {
              Navigated: ({ view }) => PanelMessage.Navigated({ view }),
              GitHubRequested: () => PanelMessage.GitHubRequested(),
              Authenticated: ({ username }) => PanelMessage.Authenticated({ username }),
            },
          }),
        );
      case "forgot-password":
        return panel.children(
          ForgotPasswordView(h, {
            key: "forgot-password",
            onEmit: { Navigated: ({ view }) => PanelMessage.Navigated({ view }) },
          }),
        );
      case "reset-password":
        return panel.children(
          ResetPasswordView(h, {
            key: "reset-password",
            props: { token: model.resetToken ?? "" },
            onEmit: { Navigated: ({ view }) => PanelMessage.Navigated({ view }) },
          }),
        );
      case "verify-email":
        return panel.children(
          VerifyEmailView(h, {
            key: "verify-email",
            props: { token: model.verifyToken ?? "" },
            onEmit: { Navigated: ({ view }) => PanelMessage.Navigated({ view }) },
          }),
        );
    }
  },
});
