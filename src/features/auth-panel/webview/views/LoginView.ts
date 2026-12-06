import { errorMessage } from "@danielfgray/stompbox/http/client";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Effect, Schema } from "effect";
import { ApiCaller } from "../../../../httpapi-client";
import { ViewId } from "../../types";
import {
  Divider,
  ErrorBanner,
  Field,
  GitHubButton,
  Header,
  LinkButton,
  SubmitButton,
} from "../chrome";

export const LoginMessage = UiSchema.TaggedEnum({
  EditedId: { value: Schema.String },
  EditedPassword: { value: Schema.String },
  Submitted: { id: Schema.String, password: Schema.String },
  Completed: { username: Schema.String },
  Failed: { message: Schema.String },
  Navigated: { view: ViewId },
  GitHubRequested: {},
});

/** What the panel hears from this view. */
export const LoginEvents = UiSchema.TaggedEnum({
  Navigated: { view: ViewId },
  GitHubRequested: {},
  Authenticated: { username: Schema.String },
});

/** The sign-in call. Exported for the tests that resolve it by hand. */
export class AuthLogin extends Command.Service<AuthLogin>()("auth-panel/Login", {
  args: { id: Schema.String, password: Schema.String },
  success: LoginMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ id, password }) =>
        api
          .call("auth.login.submit", (client) => client.auth.login({ payload: { id, password } }))
          .pipe(
            Effect.map((user) => LoginMessage.Completed({ username: user.username })),
            Effect.catch((error) =>
              Effect.succeed(LoginMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

export const LoginView = Html.component({
  name: "LoginView",
  model: Schema.Struct({
    id: Schema.String,
    password: Schema.String,
    error: Schema.NullOr(Schema.String),
  }),
  message: LoginMessage,
  events: LoginEvents,
}).make({
  init: () => ({ id: "", password: "", error: null }),
  update: ($, message) =>
    LoginMessage.match(message, {
      EditedId: ({ value }) => $.evolve({ id: value }),
      EditedPassword: ({ value }) => $.evolve({ password: value }),
      Submitted: ({ id, password }) =>
        $.evolve({ error: null }).run(AuthLogin.make({ id, password })),
      Completed: ({ username }) => $.emit(LoginEvents.Authenticated({ username })),
      Failed: ({ message }) => $.evolve({ error: message }),
      Navigated: ({ view }) => $.emit(LoginEvents.Navigated({ view })),
      GitHubRequested: () => $.emit(LoginEvents.GitHubRequested()),
    }),
  view: (h, model) => {
    const busy = h.isRunning(AuthLogin);
    const children = [
      Header(h, { title: "Sign In", subtitle: "Sign in to your postgres.garden account" }),
      h.form
        .attr("data-pw", "login-form")
        .on("submit", ({ fields }) =>
          LoginMessage.Submitted({ id: fields.id ?? "", password: fields.password ?? "" }),
        )
        .children(
          Field(h, {
            label: "Email or Username",
            id: "login-id",
            pw: "login-id-input",
            input: h.input
              .attrs({
                type: "text",
                name: "id",
                class: "setting-input",
                placeholder: "you@example.com",
                autofocus: "",
              })
              .value(model.id)
              .on("input", ({ value }) => LoginMessage.EditedId({ value })),
          }),
          Field(h, {
            label: "Password",
            id: "login-password",
            pw: "login-password-input",
            input: h.input
              .attrs({ type: "password", name: "password", class: "setting-input" })
              .value(model.password)
              .on("input", ({ value }) => LoginMessage.EditedPassword({ value })),
          }),
          ...(model.error === null
            ? []
            : [ErrorBanner(h, { pw: "login-error", message: model.error })]),
          SubmitButton(h, {
            pw: "login-submit-button",
            label: "Sign In",
            busyLabel: "Signing in...",
            busy,
          }),
        ),
      h.div.class("auth-links").children(
        LinkButton(h, {
          pw: "forgot-password-link",
          label: "Forgot password?",
          onClick: LoginMessage.Navigated({ view: "forgot-password" }),
        }),
        h.span.class("auth-link-separator").children("·"),
        LinkButton(h, {
          pw: "nav-register",
          label: "Create an account",
          onClick: LoginMessage.Navigated({ view: "register" }),
        }),
      ),
      Divider(h),
      GitHubButton(h, { label: "Sign in with GitHub", onClick: LoginMessage.GitHubRequested() }),
    ];
    return h.div.class("auth-view").children(...children);
  },
});

export const LoginViewLayer = AuthLogin.layer;
