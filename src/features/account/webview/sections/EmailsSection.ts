import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema } from "effect";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { ApiCaller } from "../../../../httpapi-client";
import { SectionBoundary, SectionHeader, SectionError } from "./boundary";
import { LoadEmails } from "../queries";

export const EmailsMessage = UiSchema.TaggedEnum({
  EditedDraft: { value: Schema.String },
  SubmittedAdd: {},
  Added: {},
  Failed: { message: Schema.String },
  MakePrimary: { emailId: Schema.String },
  PrimaryMade: {},
  ResendVerification: { emailId: Schema.String },
  VerificationResent: {},
  RemoveRequested: { emailId: Schema.String },
  Removed: {},
  Retried: {},
});

/** Exported for the panel's layer wiring. */
export class AddEmail extends Command.Service<AddEmail>()("account/AddEmail", {
  args: { email: Schema.String },
  success: EmailsMessage,
  invalidates: () => [LoadEmails],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ email }) =>
        api
          .call("account.emails.add", (client) =>
            client.users.createMeEmail({ payload: { email } }),
          )
          .pipe(
            Effect.map(() => EmailsMessage.Added()),
            Effect.catch((error) =>
              Effect.succeed(EmailsMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** The per-address actions group on `emailId`, so a row disables only itself. */
/** Exported for the panel's layer wiring. */
export class MakePrimary extends Command.Service<MakePrimary>()("account/MakePrimary", {
  args: { emailId: Schema.String },
  group: ["emailId"],
  success: EmailsMessage,
  invalidates: () => [LoadEmails],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ emailId }) =>
        api
          .call("account.emails.make_primary", (client) =>
            client.users.makeEmailPrimary({ payload: { emailId } }),
          )
          .pipe(
            Effect.map(() => EmailsMessage.PrimaryMade()),
            Effect.catch((error) =>
              Effect.succeed(EmailsMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Exported for the panel's layer wiring. */
export class ResendVerification extends Command.Service<ResendVerification>()(
  "account/ResendVerification",
  {
    args: { emailId: Schema.String },
    group: ["emailId"],
    success: EmailsMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ emailId }) =>
        api
          .call("account.emails.resend_verification", (client) =>
            client.users.resendEmailVerificationCode({ payload: { emailId } }),
          )
          .pipe(
            Effect.map(() => EmailsMessage.VerificationResent()),
            Effect.catch((error) =>
              Effect.succeed(EmailsMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Exported for the panel's layer wiring. */
export class RemoveEmail extends Command.Service<RemoveEmail>()("account/RemoveEmail", {
  args: { emailId: Schema.String },
  group: ["emailId"],
  success: EmailsMessage,
  invalidates: () => [LoadEmails],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ emailId }) =>
        api
          .call("account.emails.remove", (client) =>
            client.users.deleteMeEmail({ params: { id: emailId } }),
          )
          .pipe(
            Effect.map(() => EmailsMessage.Removed()),
            Effect.catch((error) =>
              Effect.succeed(EmailsMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Retrying a failed load invalidates the section's query. */
/** Exported for the panel's layer wiring. */
export class ReloadEmails extends Command.Service<ReloadEmails>()("account/ReloadEmails", {
  invalidates: () => [LoadEmails],
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

const testId = (email: string) =>
  `email-settings-item-${email
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()}`;

export const EmailsSection = Html.component({
  name: "EmailsSection",
  model: Schema.Struct({ draft: Schema.String, mutationError: Schema.NullOr(Schema.String) }),
  message: EmailsMessage,
  queries: { emails: { query: LoadEmails, args: () => ({}) } },
}).make({
  init: () => ({ draft: "", mutationError: null }),
  update: ($, message) =>
    EmailsMessage.match(message, {
      EditedDraft: ({ value }) => $.evolve({ draft: value }),
      SubmittedAdd: () => {
        const email = $.model.draft.trim();
        return email === "" ? $ : $.run(AddEmail.make({ email }));
      },
      Added: () => $.evolve({ draft: "", mutationError: null }),
      Failed: ({ message }) => $.evolve({ mutationError: message }),
      MakePrimary: ({ emailId }) => $.run(MakePrimary.make({ emailId })),
      PrimaryMade: () => $.evolve({ mutationError: null }),
      ResendVerification: ({ emailId }) => $.run(ResendVerification.make({ emailId })),
      VerificationResent: () => $.evolve({ mutationError: null }),
      RemoveRequested: ({ emailId }) => $.run(RemoveEmail.make({ emailId })),
      Removed: () => $.evolve({ mutationError: null }),
      Retried: () => $.run(ReloadEmails.make()),
    }),
  view: (h, model) =>
    SectionBoundary(h, {
      result: h.queries.emails,
      loading: "Loading emails...",
      retry: EmailsMessage.Retried(),
      render: () =>
        AsyncResult.match(h.queries.emails, {
          onInitial: () => [],
          onFailure: () => [],
          onSuccess: ({ value: emails }) => [
            h.div
              .class("emails-section")
              .attr("data-pw", "emails-section")
              .children(
                SectionHeader(h, { title: "Email Addresses" }),
                ...(model.mutationError === null
                  ? []
                  : [
                      SectionError(h, { pw: "email-settings-error", message: model.mutationError }),
                    ]),
                h.div
                  .class("email-list")
                  .attr("data-pw", "email-settings-list")
                  .children(
                    emails.map((email) =>
                      h.div
                        .class("field")
                        .attr("data-pw", testId(email.email))
                        .children(
                          h.div.class("field-value email-row").children(
                            h.span.class("email-address").children(email.email),
                            h.span
                              .class("email-badges")
                              .children(
                                ...(email.is_primary
                                  ? [
                                      h.span
                                        .class("badge badge-primary")
                                        .attr("data-pw", "email-settings-indicator-primary")
                                        .children("Primary"),
                                    ]
                                  : []),
                                email.is_verified
                                  ? h.span
                                      .class("badge badge-verified")
                                      .children(
                                        h.i.class("codicon codicon-verified-filled"),
                                        " Verified",
                                      )
                                  : h.span
                                      .class("badge badge-unverified")
                                      .attr("data-pw", "email-settings-indicator-unverified")
                                      .children("Unverified"),
                              ),
                            h.span.class("email-actions").children(
                              ...(email.is_verified && !email.is_primary
                                ? [
                                    h.button
                                      .class("button")
                                      .attrs({
                                        type: "button",
                                        "data-pw": "email-settings-button-makeprimary",
                                        disabled: h.isRunning(MakePrimary, { emailId: email.id })
                                          ? ""
                                          : undefined,
                                      })
                                      .on("click", EmailsMessage.MakePrimary({ emailId: email.id }))
                                      .children("Make Primary"),
                                  ]
                                : []),
                              ...(email.is_verified
                                ? []
                                : [
                                    h.button
                                      .class("button")
                                      .attrs({
                                        type: "button",
                                        "data-pw": "email-settings-button-resendverification",
                                        disabled: h.isRunning(ResendVerification, {
                                          emailId: email.id,
                                        })
                                          ? ""
                                          : undefined,
                                      })
                                      .on(
                                        "click",
                                        EmailsMessage.ResendVerification({ emailId: email.id }),
                                      )
                                      .children("Resend Verification"),
                                  ]),
                              ...(email.is_primary
                                ? []
                                : [
                                    h.button
                                      .class("button")
                                      .attrs({
                                        type: "button",
                                        "data-pw": "email-settings-button-delete",
                                        disabled: h.isRunning(RemoveEmail, { emailId: email.id })
                                          ? ""
                                          : undefined,
                                      })
                                      .on(
                                        "click",
                                        EmailsMessage.RemoveRequested({ emailId: email.id }),
                                      )
                                      .children("Remove"),
                                  ]),
                            ),
                          ),
                        ),
                    ),
                  ),
                h.form
                  .class("add-email-form")
                  .attr("data-pw", "settings-email-form")
                  .on("submit", EmailsMessage.SubmittedAdd())
                  .children(
                    h.div.class("field").children(
                      h.label.attr("for", "settings-email-input").children("Add Email Address"),
                      h.div.class("add-email-row").children(
                        h.input
                          .class("email-input")
                          .attrs({
                            type: "email",
                            name: "email",
                            placeholder: "email@example.com",
                            "data-pw": "settings-email-input",
                            disabled: h.isRunning(AddEmail) ? "" : undefined,
                          })
                          .attr("id", "settings-email-input")
                          .value(model.draft)
                          .on("input", ({ value }) => EmailsMessage.EditedDraft({ value })),
                        h.button
                          .class("button")
                          .attrs({
                            type: "submit",
                            "data-pw": "settings-email-submit",
                            disabled: h.isRunning(AddEmail) ? "" : undefined,
                          })
                          .children("Add"),
                      ),
                    ),
                  ),
              ),
          ],
        }),
    }),
});

export const EmailsSectionLayers = [
  AddEmail.layer,
  MakePrimary.layer,
  ResendVerification.layer,
  RemoveEmail.layer,
  ReloadEmails.layer,
];
