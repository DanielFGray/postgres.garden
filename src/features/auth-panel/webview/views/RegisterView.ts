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

export const RegisterMessage = UiSchema.TaggedEnum({
  EditedUsername: { value: Schema.String },
  EditedEmail: { value: Schema.String },
  EditedPassword: { value: Schema.String },
  EditedConfirmPassword: { value: Schema.String },
  Submitted: {
    username: Schema.String,
    email: Schema.String,
    password: Schema.String,
    confirmPassword: Schema.String,
  },
  Completed: { username: Schema.String },
  Failed: { message: Schema.String },
  Navigated: { view: ViewId },
  GitHubRequested: {},
});

/** What the panel hears from this view. */
export const RegisterEvents = UiSchema.TaggedEnum({
  Navigated: { view: ViewId },
  GitHubRequested: {},
  Authenticated: { username: Schema.String },
});

/** Exported for the tests that resolve it by hand. */
export class AuthRegister extends Command.Service<AuthRegister>()("auth-panel/Register", {
  args: { username: Schema.String, email: Schema.String, password: Schema.String },
  success: RegisterMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ username, email, password }) =>
        api
          .call("auth.register.submit", (client) =>
            client.auth.register({ payload: { username, email, password } }),
          )
          .pipe(
            Effect.map((user) => RegisterMessage.Completed({ username: user.username })),
            Effect.catch((error) =>
              Effect.succeed(RegisterMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

export const RegisterView = Html.component({
  name: "RegisterView",
  model: Schema.Struct({
    username: Schema.String,
    email: Schema.String,
    password: Schema.String,
    confirmPassword: Schema.String,
    error: Schema.NullOr(Schema.String),
  }),
  message: RegisterMessage,
  events: RegisterEvents,
}).make({
  init: () => ({ username: "", email: "", password: "", confirmPassword: "", error: null }),
  update: ($, message) =>
    RegisterMessage.match(message, {
      EditedUsername: ({ value }) => $.evolve({ username: value }),
      EditedEmail: ({ value }) => $.evolve({ email: value }),
      EditedPassword: ({ value }) => $.evolve({ password: value }),
      EditedConfirmPassword: ({ value }) => $.evolve({ confirmPassword: value }),
      Submitted: ({ username, email, password, confirmPassword }) => {
        if (password.length < 8) {
          return $.evolve({ error: "Password must be at least 8 characters" });
        }
        if (password !== confirmPassword) {
          return $.evolve({ error: "Passwords do not match" });
        }
        return $.evolve({ error: null }).run(AuthRegister.make({ username, email, password }));
      },
      Completed: ({ username }) => $.emit(RegisterEvents.Authenticated({ username })),
      Failed: ({ message }) => $.evolve({ error: message }),
      Navigated: ({ view }) => $.emit(RegisterEvents.Navigated({ view })),
      GitHubRequested: () => $.emit(RegisterEvents.GitHubRequested()),
    }),
  view: (h, model) => {
    const busy = h.isRunning(AuthRegister);
    return h.div.class("auth-view").children(
      Header(h, { title: "Create Account", subtitle: "Join postgres.garden" }),
      h.form
        .attr("data-pw", "register-form")
        .on("submit", ({ fields }) =>
          RegisterMessage.Submitted({
            username: fields.username ?? "",
            email: fields.email ?? "",
            password: fields.password ?? "",
            confirmPassword: fields.confirmPassword ?? "",
          }),
        )
        .children(
          Field(h, {
            label: "Username",
            id: "register-username",
            pw: "register-username-input",
            input: h.input
              .attrs({
                type: "text",
                name: "username",
                class: "setting-input",
                placeholder: "Choose a username",
                autofocus: "",
              })
              .value(model.username)
              .on("input", ({ value }) => RegisterMessage.EditedUsername({ value })),
          }),
          Field(h, {
            label: "Email",
            id: "register-email",
            pw: "register-email-input",
            input: h.input
              .attrs({
                type: "email",
                name: "email",
                class: "setting-input",
                placeholder: "you@example.com",
              })
              .value(model.email)
              .on("input", ({ value }) => RegisterMessage.EditedEmail({ value })),
          }),
          Field(h, {
            label: "Password",
            id: "register-password",
            pw: "register-password-input",
            input: h.input
              .attrs({
                type: "password",
                name: "password",
                class: "setting-input",
                placeholder: "At least 8 characters",
              })
              .value(model.password)
              .on("input", ({ value }) => RegisterMessage.EditedPassword({ value })),
          }),
          Field(h, {
            label: "Confirm Password",
            id: "register-confirm-password",
            pw: "register-confirm-password-input",
            input: h.input
              .attrs({
                type: "password",
                name: "confirmPassword",
                class: "setting-input",
              })
              .value(model.confirmPassword)
              .on("input", ({ value }) => RegisterMessage.EditedConfirmPassword({ value })),
          }),
          ...(model.error === null
            ? []
            : [ErrorBanner(h, { pw: "register-error", message: model.error })]),
          SubmitButton(h, {
            pw: "register-submit-button",
            label: "Create Account",
            busyLabel: "Creating account...",
            busy,
          }),
        ),
      h.div.class("auth-links").children(
        LinkButton(h, {
          pw: "nav-login",
          label: "Already have an account? Sign in",
          onClick: RegisterMessage.Navigated({ view: "login" }),
        }),
      ),
      Divider(h),
      GitHubButton(h, { label: "Sign up with GitHub", onClick: RegisterMessage.GitHubRequested() }),
    );
  },
});

export const RegisterViewLayer = AuthRegister.layer;
