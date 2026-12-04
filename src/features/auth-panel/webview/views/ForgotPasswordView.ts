import { errorMessage } from "@danielfgray/stompbox/http/client";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Effect, Schema } from "effect";
import { ApiCaller } from "../../../../httpapi-client";
import { ViewId } from "../../types";
import { ErrorBanner, Field, Header, LinkButton, SubmitButton } from "../chrome";

export const ForgotPasswordMessage = UiSchema.TaggedEnum({
  EditedEmail: { value: Schema.String },
  Submitted: { email: Schema.String },
  Completed: {},
  Failed: { message: Schema.String },
  Navigated: { view: ViewId },
});

/** What the panel hears from this view. */
export const ForgotPasswordEvents = UiSchema.TaggedEnum({
  Navigated: { view: ViewId },
});

/** Exported for the tests that resolve it by hand. */
export class ForgotPasswordCmd extends Command.Service<ForgotPasswordCmd>()(
  "auth-panel/ForgotPassword",
  {
    args: { email: Schema.String },
    success: ForgotPasswordMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ email }) =>
        api
          .call("auth.forgot_password.submit", (client) =>
            client.users.forgotPassword({ payload: { email } }),
          )
          .pipe(
            Effect.map(() => ForgotPasswordMessage.Completed()),
            Effect.catch((error) =>
              Effect.succeed(ForgotPasswordMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

export const ForgotPasswordView = Html.component({
  name: "ForgotPasswordView",
  model: Schema.Struct({
    email: Schema.String,
    error: Schema.NullOr(Schema.String),
    sent: Schema.Boolean,
  }),
  message: ForgotPasswordMessage,
  events: ForgotPasswordEvents,
}).make({
  init: () => ({ email: "", error: null, sent: false }),
  update: ($, message) =>
    ForgotPasswordMessage.match(message, {
      EditedEmail: ({ value }) => $.evolve({ email: value }),
      Submitted: ({ email }) => $.evolve({ error: null }).run(ForgotPasswordCmd.make({ email })),
      Completed: () => $.evolve({ sent: true, error: null }),
      Failed: ({ message }) => $.evolve({ error: message }),
      Navigated: ({ view }) => $.emit(ForgotPasswordEvents.Navigated({ view })),
    }),
  view: (h, model) => {
    if (model.sent) {
      return h.div
        .class("auth-view")
        .attr("data-pw", "forgot-password-sent")
        .children(
          Header(h, {
            title: "Check Your Email",
            subtitle:
              "If an account exists with that email, we've sent password reset instructions.",
          }),
          h.div.class("auth-links").children(
            LinkButton(h, {
              label: "Back to sign in",
              onClick: ForgotPasswordMessage.Navigated({ view: "login" }),
            }),
          ),
        );
    }
    const busy = h.isRunning(ForgotPasswordCmd);
    return h.div.class("auth-view").children(
      Header(h, {
        title: "Forgot Password",
        subtitle: "Enter your email and we'll send you a link to reset your password.",
      }),
      h.form
        .attr("data-pw", "forgot-password-form")
        .on("submit", ({ fields }) =>
          ForgotPasswordMessage.Submitted({ email: fields.email ?? "" }),
        )
        .children(
          Field(h, {
            label: "Email",
            id: "forgot-email",
            pw: "forgot-email-input",
            input: h.input
              .attrs({
                type: "email",
                name: "email",
                class: "setting-input",
                placeholder: "you@example.com",
                autofocus: "",
              })
              .value(model.email)
              .on("input", ({ value }) => ForgotPasswordMessage.EditedEmail({ value })),
          }),
          ...(model.error === null
            ? []
            : [ErrorBanner(h, { pw: "forgot-password-error", message: model.error })]),
          SubmitButton(h, {
            pw: "forgot-submit-button",
            label: "Send Reset Link",
            busyLabel: "Sending...",
            busy,
          }),
        ),
      h.div.class("auth-links").children(
        LinkButton(h, {
          label: "Back to sign in",
          onClick: ForgotPasswordMessage.Navigated({ view: "login" }),
        }),
      ),
    );
  },
});

export const ForgotPasswordViewLayer = ForgotPasswordCmd.layer;
