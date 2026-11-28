import { errorMessage } from "@danielfgray/stompbox/http/client";
import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema } from "effect";
import { ApiCaller } from "../../../../httpapi-client";
import { ViewId } from "../../types";
import { ErrorBanner, Header, LinkButton } from "../chrome";

export const VerifyEmailMessage = UiSchema.TaggedEnum({
  Completed: {},
  Failed: { message: Schema.String },
  Navigated: { view: ViewId },
});

/** What the panel hears from this view. */
export const VerifyEmailEvents = UiSchema.TaggedEnum({
  Navigated: { view: ViewId },
});

/** Exported for the tests that resolve it by hand. */
export class VerifyEmailCmd extends Command.Service<VerifyEmailCmd>()("auth-panel/VerifyEmail", {
  args: { token: Schema.String },
  success: VerifyEmailMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ token }) =>
        api
          .call("auth.verify_email.auto", (client) =>
            client.users.verifyEmail({ payload: { token } }),
          )
          .pipe(
            Effect.map(() => VerifyEmailMessage.Completed()),
            Effect.catch((error) =>
              Effect.succeed(VerifyEmailMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/**
 * With a token from the deep link the view verifies once, on mount: `init`
 * runs once per instance, which replaces the module-level "attempted" flag
 * the Solid version needed. Without one it shows the check-your-inbox copy.
 */
export const VerifyEmailView = Html.component({
  name: "VerifyEmailView",
  props: Schema.Struct({ token: Schema.String }),
  model: Schema.Struct({
    status: Schema.Literals(["idle", "verifying", "success", "failed"]),
    error: Schema.NullOr(Schema.String),
  }),
  message: VerifyEmailMessage,
  events: VerifyEmailEvents,
}).make({
  init: ($) => {
    const base = $.set({ status: $.props.token === "" ? "idle" : "verifying", error: null });
    return $.props.token === "" ? base : base.run(VerifyEmailCmd.make({ token: $.props.token }));
  },
  update: ($, message) =>
    VerifyEmailMessage.match(message, {
      Completed: () => $.evolve({ status: "success", error: null }),
      Failed: ({ message }) => $.evolve({ status: "failed", error: message }),
      Navigated: ({ view }) => $.emit(VerifyEmailEvents.Navigated({ view })),
    }),
  view: (h, model) => {
    if (model.status === "verifying") {
      return h.div
        .class("auth-view")
        .children(Header(h, { title: "Verifying Email", subtitle: "Please wait..." }));
    }
    if (model.status === "success") {
      return h.div
        .class("auth-view")
        .attr("data-pw", "email-verified")
        .children(
          Header(h, {
            title: "Email Verified",
            subtitle: "Your email address has been verified successfully.",
          }),
          h.button
            .class("button auth-button-primary")
            .on("click", VerifyEmailMessage.Navigated({ view: "login" }))
            .children("Continue"),
        );
    }
    if (model.status === "failed") {
      return h.div.class("auth-view").children(
        Header(h, { title: "Verification Failed", subtitle: "" }),
        ErrorBanner(h, { pw: "email-verification-failed", message: model.error ?? "" }),
        h.div.class("auth-links").children(
          LinkButton(h, {
            label: "Back to sign in",
            onClick: VerifyEmailMessage.Navigated({ view: "login" }),
          }),
        ),
      );
    }
    return h.div.class("auth-view").children(
      Header(h, { title: "Verify Email", subtitle: "Check your inbox for a verification link." }),
      h.div.class("auth-links").children(
        LinkButton(h, {
          label: "Back to sign in",
          onClick: VerifyEmailMessage.Navigated({ view: "login" }),
        }),
      ),
    );
  },
});

export const VerifyEmailViewLayer = VerifyEmailCmd.layer;
