import { errorMessage } from "@danielfgray/stompbox/http/client";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Effect, Schema } from "effect";
import { ApiCaller } from "../../../../httpapi-client";
import { ViewId } from "../../types";
import { ErrorBanner, Field, Header, LinkButton, SubmitButton } from "../chrome";

export const ResetPasswordMessage = UiSchema.TaggedEnum({
  EditedToken: { value: Schema.String },
  EditedPassword: { value: Schema.String },
  EditedConfirmPassword: { value: Schema.String },
  Submitted: { token: Schema.String, password: Schema.String, confirmPassword: Schema.String },
  Completed: {},
  Failed: { message: Schema.String },
  Navigated: { view: ViewId },
});

/** What the panel hears from this view. */
export const ResetPasswordEvents = UiSchema.TaggedEnum({
  Navigated: { view: ViewId },
});

/** Exported for the tests that resolve it by hand. */
export class ResetPasswordCmd extends Command.Service<ResetPasswordCmd>()(
  "auth-panel/ResetPassword",
  {
    args: { token: Schema.String, password: Schema.String },
    success: ResetPasswordMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ token, password }) =>
        api
          .call("auth.reset_password.submit", (client) =>
            client.users.resetPassword({ payload: { token, password } }),
          )
          .pipe(
            Effect.map(() => ResetPasswordMessage.Completed()),
            Effect.catch((error) =>
              Effect.succeed(ResetPasswordMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/**
 * The reset token arrives as a prop, set by the host's `init-view` deep link.
 * When it is present the field is replaced by a hidden input carrying it.
 */
export const ResetPasswordView = Html.component({
  name: "ResetPasswordView",
  props: Schema.Struct({ token: Schema.String }),
  model: Schema.Struct({
    token: Schema.String,
    password: Schema.String,
    confirmPassword: Schema.String,
    error: Schema.NullOr(Schema.String),
    success: Schema.Boolean,
  }),
  message: ResetPasswordMessage,
  events: ResetPasswordEvents,
}).make({
  // The deep-linked token seeds the draft; without one the token field is
  // editable, and the hidden input is skipped for the visible field.
  init: ($) => ({
    token: $.props.token,
    password: "",
    confirmPassword: "",
    error: null,
    success: false,
  }),
  update: ($, message) =>
    ResetPasswordMessage.match(message, {
      EditedToken: ({ value }) => $.evolve({ token: value }),
      EditedPassword: ({ value }) => $.evolve({ password: value }),
      EditedConfirmPassword: ({ value }) => $.evolve({ confirmPassword: value }),
      Submitted: ({ token, password, confirmPassword }) => {
        if (password.length < 8) {
          return $.evolve({ error: "Password must be at least 8 characters" });
        }
        if (password !== confirmPassword) {
          return $.evolve({ error: "Passwords do not match" });
        }
        return $.evolve({ error: null }).run(ResetPasswordCmd.make({ token, password }));
      },
      Completed: () => $.evolve({ success: true, error: null }),
      Failed: ({ message }) => $.evolve({ error: message }),
      Navigated: ({ view }) => $.emit(ResetPasswordEvents.Navigated({ view })),
    }),
  view: (h, model) => {
    if (model.success) {
      return h.div
        .class("auth-view")
        .attr("data-pw", "password-reset-success")
        .children(
          Header(h, {
            title: "Password Reset",
            subtitle: "Your password has been reset successfully.",
          }),
          h.button
            .class("button auth-button-primary")
            .on("click", ResetPasswordMessage.Navigated({ view: "login" }))
            .children("Sign In"),
        );
    }
    const token = h.props.token;
    const busy = h.isRunning(ResetPasswordCmd);
    return h.div.class("auth-view").children(
      Header(h, { title: "Reset Password", subtitle: "Enter your new password." }),
      h.form
        .attr("data-pw", "reset-password-form")
        .on("submit", ({ fields }) =>
          ResetPasswordMessage.Submitted({
            token: fields.token ?? "",
            password: fields.password ?? "",
            confirmPassword: fields.confirmPassword ?? "",
          }),
        )
        .children(
          token === ""
            ? Field(h, {
                label: "Reset Token",
                id: "reset-token",
                pw: "reset-token-input",
                input: h.input
                  .attrs({ type: "text", name: "token", class: "setting-input" })
                  .value(model.token)
                  .on("input", ({ value }) => ResetPasswordMessage.EditedToken({ value })),
              })
            : h.input.attrs({ type: "hidden", name: "token" }).value(model.token),
          Field(h, {
            label: "New Password",
            id: "reset-password",
            pw: "reset-password-input",
            input: h.input
              .attrs({
                type: "password",
                name: "password",
                class: "setting-input",
                placeholder: "At least 8 characters",
                autofocus: token === "" ? undefined : "",
              })
              .value(model.password)
              .on("input", ({ value }) => ResetPasswordMessage.EditedPassword({ value })),
          }),
          Field(h, {
            label: "Confirm New Password",
            id: "reset-confirm-password",
            pw: "reset-confirm-password-input",
            input: h.input
              .attrs({
                type: "password",
                name: "confirmPassword",
                class: "setting-input",
              })
              .value(model.confirmPassword)
              .on("input", ({ value }) => ResetPasswordMessage.EditedConfirmPassword({ value })),
          }),
          ...(model.error === null
            ? []
            : [ErrorBanner(h, { pw: "reset-password-error", message: model.error })]),
          SubmitButton(h, {
            pw: "reset-submit-button",
            label: "Reset Password",
            busyLabel: "Resetting...",
            busy,
          }),
        ),
      h.div.class("auth-links").children(
        LinkButton(h, {
          label: "Back to sign in",
          onClick: ResetPasswordMessage.Navigated({ view: "login" }),
        }),
      ),
    );
  },
});

export const ResetPasswordViewLayer = ResetPasswordCmd.layer;
