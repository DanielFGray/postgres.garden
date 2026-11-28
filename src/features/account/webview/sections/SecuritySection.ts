import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema } from "effect";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { ApiCaller } from "../../../../httpapi-client";
import { PasswordField, SectionBoundary, SectionError, SectionHeader } from "./boundary";
import { LoadPasswordStatus } from "../queries";

export const SecurityMessage = UiSchema.TaggedEnum({
  SeededHasPassword: { hasPassword: Schema.Boolean },
  DraftsKept: {},
  EditedOldPassword: { value: Schema.String },
  EditedNewPassword: { value: Schema.String },
  EditedConfirmPassword: { value: Schema.String },
  Submitted: {},
  Saved: { note: Schema.String },
  Failed: { message: Schema.String },
  Retried: {},
});

/** Exported for the panel's layer wiring. */
export class ChangePassword extends Command.Service<ChangePassword>()("account/ChangePassword", {
  args: { oldPassword: Schema.String, newPassword: Schema.String },
  success: SecurityMessage,
  invalidates: () => [LoadPasswordStatus],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ oldPassword, newPassword }) =>
        api
          .call("account.security.change_password", (client) =>
            client.users.changePassword({ payload: { oldPassword, newPassword } }),
          )
          .pipe(
            Effect.map(() => SecurityMessage.Saved({ note: "Password changed successfully" })),
            Effect.catch((error) =>
              Effect.succeed(SecurityMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Retrying a failed load invalidates the section's query. */
/** Exported for the panel's layer wiring. */
export class ReloadStatus extends Command.Service<ReloadStatus>()("account/ReloadPasswordStatus", {
  invalidates: () => [LoadPasswordStatus],
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

export const SecuritySection = Html.component({
  name: "SecuritySection",
  model: Schema.Struct({
    hasPassword: Schema.Boolean,
    oldPassword: Schema.String,
    newPassword: Schema.String,
    confirmPassword: Schema.String,
    mutationError: Schema.NullOr(Schema.String),
    successNote: Schema.NullOr(Schema.String),
  }),
  message: SecurityMessage,
  queries: {
    status: {
      query: LoadPasswordStatus,
      args: () => ({}),
      onChange: (result) =>
        AsyncResult.match(result, {
          onInitial: () => SecurityMessage.SeededHasPassword({ hasPassword: false }),
          onSuccess: ({ value }: { value: { readonly has_password: boolean } }) =>
            SecurityMessage.SeededHasPassword({ hasPassword: value.has_password }),
          onFailure: () => SecurityMessage.DraftsKept(),
        }),
    },
  },
}).make({
  init: () => ({
    hasPassword: false,
    oldPassword: "",
    newPassword: "",
    confirmPassword: "",
    mutationError: null,
    successNote: null,
  }),
  update: ($, message) =>
    SecurityMessage.match(message, {
      SeededHasPassword: ({ hasPassword }) => $.evolve({ hasPassword }),
      DraftsKept: () => $,
      EditedOldPassword: ({ value }) => $.evolve({ oldPassword: value }),
      EditedNewPassword: ({ value }) => $.evolve({ newPassword: value }),
      EditedConfirmPassword: ({ value }) => $.evolve({ confirmPassword: value }),
      Submitted: () => {
        if ($.model.newPassword.length < 8) {
          return $.evolve({
            mutationError: "New password must be at least 8 characters",
            successNote: null,
          });
        }
        if ($.model.newPassword !== $.model.confirmPassword) {
          return $.evolve({ mutationError: "Passwords do not match", successNote: null });
        }
        return $.run(
          ChangePassword.make({
            oldPassword: $.model.hasPassword ? $.model.oldPassword : "",
            newPassword: $.model.newPassword,
          }),
        );
      },
      // The refetch the change invalidates re-seeds `hasPassword`, and the
      // note names a set when there was none before.
      Saved: () =>
        $.evolve({
          mutationError: null,
          successNote: $.model.hasPassword
            ? "Password changed successfully"
            : "Password set successfully",
          oldPassword: "",
          newPassword: "",
          confirmPassword: "",
        }),
      Failed: ({ message }) => $.evolve({ mutationError: message, successNote: null }),
      Retried: () => $.run(ReloadStatus.make()),
    }),
  view: (h, model) => {
    const busy = h.isRunning(ChangePassword);
    return SectionBoundary(h, {
      result: h.queries.status,
      loading: "Loading security settings...",
      retry: SecurityMessage.Retried(),
      render: () =>
        AsyncResult.match(h.queries.status, {
          onInitial: () => [],
          onFailure: () => [],
          onSuccess: ({ value: status }) => [
            h.div
              .class("security-section")
              .attr("data-pw", "security-section")
              .children(
                SectionHeader(h, {
                  title: status.has_password ? "Change Password" : "Set Password",
                }),
                ...(status.has_password
                  ? []
                  : [
                      h.p
                        .attr(
                          "style",
                          "color: var(--vscode-descriptionForeground); font-style: italic; margin: 0 0 12px",
                        )
                        .children(
                          "You signed up with GitHub. Set a password to also log in with email.",
                        ),
                    ]),
                h.form
                  .attr("data-pw", "change-password-form")
                  .on("submit", SecurityMessage.Submitted())
                  .children(
                    ...(status.has_password
                      ? [
                          PasswordField(h, {
                            label: "Current Password",
                            id: "settings-oldPassword",
                            name: "oldPassword",
                            pw: "settings-oldPassword-input",
                            value: model.oldPassword,
                            onInput: (value) => SecurityMessage.EditedOldPassword({ value }),
                          }),
                        ]
                      : []),
                    PasswordField(h, {
                      label: "New Password",
                      id: "settings-password",
                      name: "newPassword",
                      pw: "settings-password-input",
                      value: model.newPassword,
                      onInput: (value) => SecurityMessage.EditedNewPassword({ value }),
                    }),
                    PasswordField(h, {
                      label: "Confirm New Password",
                      id: "settings-confirmPassword",
                      name: "confirmPassword",
                      pw: "settings-confirmPassword-input",
                      value: model.confirmPassword,
                      onInput: (value) => SecurityMessage.EditedConfirmPassword({ value }),
                    }),
                    ...(model.mutationError === null
                      ? []
                      : [
                          SectionError(h, {
                            pw: "settings-change-password-error",
                            message: model.mutationError,
                          }),
                        ]),
                    ...(model.successNote === null
                      ? []
                      : [
                          h.div
                            .attr("style", "color: var(--vscode-charts-green); margin: 8px 0")
                            .attr("data-pw", "settings-change-password-success")
                            .children(h.i.class("codicon codicon-check"), ` ${model.successNote}`),
                        ]),
                    h.button
                      .class("button")
                      .attrs({
                        type: "submit",
                        "data-pw": "settings-change-password-submit",
                        disabled: busy ? "" : undefined,
                      })
                      .children(
                        busy
                          ? "Saving..."
                          : status.has_password
                            ? "Change Password"
                            : "Set Password",
                      ),
                  ),
              ),
          ],
        }),
    });
  },
});

export const SecuritySectionLayers = [ChangePassword.layer, ReloadStatus.layer];
