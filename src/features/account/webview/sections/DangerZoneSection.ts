import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema } from "effect";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { ApiCaller } from "../../../../httpapi-client";
import { SectionBoundary, SectionError, SectionHeader } from "./boundary";
import { LoadProfile, type Profile } from "../queries";

export const DangerZoneMessage = UiSchema.TaggedEnum({
  SeededUsername: { username: Schema.String },
  DraftsKept: {},
  EditedConfirm: { value: Schema.String },
  ShowConfirm: {},
  Cancelled: {},
  RequestDelete: {},
  Requested: {},
  ConfirmDelete: {},
  Deleted: {},
  Failed: { message: Schema.String },
  Retried: {},
});

/** What the section tells the panel: the account is gone. */
export const DangerZoneEvents = UiSchema.TaggedEnum({
  Deleted: {},
});

/** Exported for the panel's layer wiring. */
export class RequestDelete extends Command.Service<RequestDelete>()("account/RequestDelete", {
  // Without a token the server emails a link that carries one.
  args: { token: Schema.NullOr(Schema.String) },
  success: DangerZoneMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ token }) =>
        api
          .call("account.danger.request_delete", (client) =>
            client.users.deleteMe({ query: token === null ? {} : { token } }),
          )
          .pipe(
            Effect.map(() => DangerZoneMessage.Requested()),
            Effect.catch((error) =>
              Effect.succeed(DangerZoneMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Exported for the panel's layer wiring. */
export class ConfirmDelete extends Command.Service<ConfirmDelete>()("account/ConfirmDelete", {
  args: { token: Schema.String },
  success: DangerZoneMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ token }) =>
        api
          .call("account.danger.confirm_delete", (client) =>
            client.users.deleteMe({ query: { token } }),
          )
          .pipe(
            Effect.map((response) =>
              response.success
                ? DangerZoneMessage.Deleted()
                : DangerZoneMessage.Failed({ message: "Account deletion confirmation failed" }),
            ),
            Effect.catch((error) =>
              Effect.succeed(DangerZoneMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Retrying a failed load invalidates the section's query. */
/** Exported for the panel's layer wiring. */
export class ReloadUsername extends Command.Service<ReloadUsername>()(
  "account/ReloadDangerUsername",
  {
    invalidates: () => [LoadProfile],
  },
) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

export const DangerZoneSection = Html.component({
  name: "DangerZoneSection",
  props: Schema.Struct({ deleteToken: Schema.NullOr(Schema.String) }),
  model: Schema.Struct({
    username: Schema.String,
    confirmInput: Schema.String,
    showConfirm: Schema.Boolean,
    requested: Schema.Boolean,
    deleted: Schema.Boolean,
    mutationError: Schema.NullOr(Schema.String),
  }),
  message: DangerZoneMessage,
  events: DangerZoneEvents,
  queries: {
    profile: {
      query: LoadProfile,
      args: () => ({}),
      onChange: (result) =>
        AsyncResult.match(result, {
          onInitial: () => DangerZoneMessage.SeededUsername({ username: "" }),
          onSuccess: ({ value }: { value: Profile }) =>
            DangerZoneMessage.SeededUsername({ username: value.username }),
          onFailure: () => DangerZoneMessage.DraftsKept(),
        }),
    },
  },
}).make({
  init: () => ({
    username: "",
    confirmInput: "",
    showConfirm: false,
    requested: false,
    deleted: false,
    mutationError: null,
  }),
  update: ($, message) =>
    DangerZoneMessage.match(message, {
      SeededUsername: ({ username }) => $.evolve({ username }),
      DraftsKept: () => $,
      EditedConfirm: ({ value }) => $.evolve({ confirmInput: value }),
      ShowConfirm: () => $.evolve({ showConfirm: true, mutationError: null }),
      Cancelled: () => $.evolve({ showConfirm: false, confirmInput: "", mutationError: null }),
      RequestDelete: () => {
        if ($.model.confirmInput !== $.model.username) return $;
        // The emailed link's token, when the panel opened through one.
        const token = $.props.deleteToken;
        return $.run(RequestDelete.make({ token }));
      },
      Requested: () => $.evolve({ requested: true, showConfirm: false }),
      ConfirmDelete: () => {
        const token = $.props.deleteToken;
        return token === null ? $ : $.run(ConfirmDelete.make({ token }));
      },
      Deleted: () => $.evolve({ deleted: true }).emit(DangerZoneEvents.Deleted()),
      Failed: ({ message }) => $.evolve({ mutationError: message }),
      Retried: () => $.run(ReloadUsername.make()),
    }),
  view: (h, model) => {
    const confirmed = model.confirmInput === model.username && model.username !== "";
    const busy = h.isRunning(RequestDelete) || h.isRunning(ConfirmDelete);
    const error =
      model.mutationError === null
        ? []
        : [SectionError(h, { pw: "account-delete-error", message: model.mutationError })];
    return SectionBoundary(h, {
      result: h.queries.profile,
      loading: "Loading...",
      retry: DangerZoneMessage.Retried(),
      render: () =>
        AsyncResult.match(h.queries.profile, {
          onInitial: () => [],
          onFailure: () => [],
          onSuccess: () => [
            h.div
              .class("danger-zone-section")
              .attr("data-pw", "danger-zone-section")
              .children(
                SectionHeader(h, { title: "Danger Zone" }),
                h.div
                  .class("danger-zone-container")
                  .attr(
                    "style",
                    "border: 1px solid var(--vscode-inputValidation-errorBorder); border-radius: 2px; padding: 16px",
                  )
                  .children(
                    h.p
                      .attr("style", "margin: 0 0 8px; font-weight: 500")
                      .children("Delete Account"),
                    h.p
                      .attr(
                        "style",
                        "margin: 0 0 16px; color: var(--vscode-descriptionForeground); font-size: 12px",
                      )
                      .children(
                        "Permanently delete your account and all associated data. This action cannot be undone.",
                      ),
                    h.ul
                      .attr(
                        "style",
                        "margin: 0 0 16px; padding-left: 20px; font-size: 12px; color: var(--vscode-descriptionForeground)",
                      )
                      .children(
                        h.li.children("All playgrounds"),
                        h.li.children("All comments"),
                        h.li.children("All stars"),
                        h.li.children("All email addresses"),
                        h.li.children("All linked accounts"),
                      ),
                    ...(model.deleted
                      ? [
                          h.p
                            .attr("style", "margin: 0; color: var(--vscode-charts-green)")
                            .attr("data-pw", "account-delete-complete")
                            .children(
                              h.i.class("codicon codicon-check").attr("style", "margin-right: 6px"),
                              "Your account has been deleted.",
                            ),
                        ]
                      : []),
                    ...(!model.deleted && h.props.deleteToken !== null
                      ? [
                          h.div.attr("data-pw", "account-delete-token-confirm").children(
                            h.p
                              .attr("style", "margin: 0 0 12px; font-weight: 500")
                              .children(
                                h.i
                                  .class("codicon codicon-warning")
                                  .attr("style", "margin-right: 6px"),
                                "Confirm account deletion",
                              ),
                            h.p
                              .attr(
                                "style",
                                "margin: 0 0 12px; color: var(--vscode-descriptionForeground); font-size: 12px",
                              )
                              .children(
                                "This email link will permanently delete your account and all associated data.",
                              ),
                            ...error,
                            h.button
                              .class("button")
                              .attrs({
                                type: "button",
                                "data-pw": "account-delete-confirm-button",
                                disabled: busy ? "" : undefined,
                              })
                              .on("click", DangerZoneMessage.ConfirmDelete())
                              .children(busy ? "Deleting..." : "Delete My Account"),
                          ),
                        ]
                      : []),
                    ...(!model.deleted && !model.showConfirm && model.requested
                      ? [
                          h.p
                            .attr("style", "margin: 0; color: var(--vscode-charts-green)")
                            .attr("data-pw", "account-delete-request-sent")
                            .children(
                              h.i.class("codicon codicon-mail").attr("style", "margin-right: 6px"),
                              "A confirmation email has been sent to your primary email address. Click the link in the email to complete the deletion.",
                            ),
                        ]
                      : []),
                    ...(!model.deleted &&
                    !model.showConfirm &&
                    !model.requested &&
                    h.props.deleteToken === null
                      ? [
                          h.button
                            .attr("data-pw", "account-delete-request-button")
                            .attr(
                              "style",
                              "background: var(--vscode-inputValidation-errorBorder); color: #fff; border: none; padding: 6px 12px; cursor: pointer; border-radius: 2px; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size)",
                            )
                            .on("click", DangerZoneMessage.ShowConfirm())
                            .children("Delete Account"),
                        ]
                      : []),
                    ...(!model.deleted && model.showConfirm && !model.requested
                      ? [
                          h.div
                            .attr(
                              "style",
                              "background: var(--vscode-inputValidation-errorBackground); border: 1px solid var(--vscode-inputValidation-errorBorder); border-radius: 2px; padding: 12px",
                            )
                            .children(
                              h.p
                                .attr("style", "margin: 0 0 12px; font-weight: 500")
                                .children(
                                  h.i
                                    .class("codicon codicon-warning")
                                    .attr("style", "margin-right: 6px"),
                                  "This action is irreversible. All your data will be permanently deleted.",
                                ),
                              ...error,
                              h.div
                                .class("field")
                                .attr("style", "margin-bottom: 12px")
                                .children(
                                  h.label.children("Type your username to confirm"),
                                  h.input
                                    .class("setting-input")
                                    .attrs({
                                      type: "text",
                                      placeholder: model.username,
                                      "data-pw": "account-delete-confirm-input",
                                      disabled: busy ? "" : undefined,
                                    })
                                    .value(model.confirmInput)
                                    .on("input", ({ value }) =>
                                      DangerZoneMessage.EditedConfirm({ value }),
                                    ),
                                ),
                              h.div.attr("style", "display: flex; gap: 8px").children(
                                h.button
                                  .attr("data-pw", "account-delete-request-confirm-button")
                                  .attr(
                                    "style",
                                    `background: var(--vscode-inputValidation-errorBorder); color: #fff; border: none; padding: 6px 12px; cursor: ${confirmed && !busy ? "pointer" : "not-allowed"}; border-radius: 2px; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); opacity: ${confirmed && !busy ? 1 : 0.5}`,
                                  )
                                  .attrs({
                                    type: "button",
                                    disabled: !confirmed || busy ? "" : undefined,
                                  })
                                  .on("click", DangerZoneMessage.RequestDelete())
                                  .children(
                                    busy ? "Requesting..." : "I understand, delete my account",
                                  ),
                                h.button
                                  .class("button")
                                  .attrs({ type: "button", disabled: busy ? "" : undefined })
                                  .on("click", DangerZoneMessage.Cancelled())
                                  .children("Cancel"),
                              ),
                            ),
                        ]
                      : []),
                  ),
              ),
          ],
        }),
    });
  },
});

export const DangerZoneSectionLayers = [
  RequestDelete.layer,
  ConfirmDelete.layer,
  ReloadUsername.layer,
];
