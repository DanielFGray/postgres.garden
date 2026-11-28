import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { DateTime, Effect, Schema } from "effect";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { ApiCaller } from "../../../../httpapi-client";
import { SectionBoundary, SectionError, SectionHeader } from "./boundary";
import { LoadAccounts } from "../queries";

export const LinkedAccountsMessage = UiSchema.TaggedEnum({
  UnlinkRequested: { accountId: Schema.String },
  Unlinked: {},
  Failed: { message: Schema.String },
  Retried: {},
});

/** Exported for the panel's layer wiring. */
export class UnlinkAccount extends Command.Service<UnlinkAccount>()("account/UnlinkAccount", {
  args: { accountId: Schema.String },
  group: ["accountId"],
  success: LinkedAccountsMessage,
  invalidates: () => [LoadAccounts],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ accountId }) =>
        api
          .call("account.linked_accounts.unlink", (client) =>
            client.users.deleteMeAuthentication({ params: { id: accountId } }),
          )
          .pipe(
            Effect.map(() => LinkedAccountsMessage.Unlinked()),
            Effect.catch((error) =>
              Effect.succeed(LinkedAccountsMessage.Failed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Retrying a failed load invalidates the section's query. */
/** Exported for the panel's layer wiring. */
export class ReloadAccounts extends Command.Service<ReloadAccounts>()("account/ReloadAccounts", {
  invalidates: () => [LoadAccounts],
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

const serviceIcon = (service: string) =>
  service.toLowerCase() === "github" ? "codicon-github" : "codicon-link";

export const LinkedAccountsSection = Html.component({
  name: "LinkedAccountsSection",
  model: Schema.Struct({ mutationError: Schema.NullOr(Schema.String) }),
  message: LinkedAccountsMessage,
  queries: { accounts: { query: LoadAccounts, args: () => ({}) } },
}).make({
  init: () => ({ mutationError: null }),
  update: ($, message) =>
    LinkedAccountsMessage.match(message, {
      UnlinkRequested: ({ accountId }) => $.run(UnlinkAccount.make({ accountId })),
      Unlinked: () => $.evolve({ mutationError: null }),
      Failed: ({ message }) => $.evolve({ mutationError: message }),
      Retried: () => $.run(ReloadAccounts.make()),
    }),
  view: (h, model) =>
    SectionBoundary(h, {
      result: h.queries.accounts,
      loading: "Loading linked accounts...",
      retry: LinkedAccountsMessage.Retried(),
      render: () =>
        AsyncResult.match(h.queries.accounts, {
          onInitial: () => [],
          onFailure: () => [],
          onSuccess: ({ value: accounts }) => [
            h.div.class("linked-accounts-section").children(
              SectionHeader(h, { title: "Linked Accounts" }),
              ...(model.mutationError === null
                ? []
                : [SectionError(h, { pw: "linked-accounts-error", message: model.mutationError })]),
              h.div.class("linked-accounts-list").children(
                accounts.length === 0
                  ? h.div
                      .class("field")
                      .children(
                        h.div
                          .class("field-value")
                          .children(
                            h.span
                              .class("field-empty")
                              .children("No linked accounts. Connect a service below."),
                          ),
                      )
                  : accounts.map((account) =>
                      h.div.class("linked-account-card").children(
                        h.div
                          .class("linked-account-icon")
                          .children(h.i.class(`codicon ${serviceIcon(account.service)}`)),
                        h.div
                          .class("linked-account-details")
                          .children(
                            h.div
                              .class("linked-account-service")
                              .children(capitalize(account.service)),
                            h.div
                              .class("linked-account-meta")
                              .children(
                                h.span
                                  .class("linked-account-identifier")
                                  .children(account.identifier),
                                h.span
                                  .class("linked-account-date")
                                  .children(`Connected ${formatDate(account.created_at)}`),
                              ),
                          ),
                        h.button
                          .class("button")
                          .attrs({
                            type: "button",
                            disabled: h.isRunning(UnlinkAccount, { accountId: account.id })
                              ? ""
                              : undefined,
                          })
                          .on(
                            "click",
                            LinkedAccountsMessage.UnlinkRequested({ accountId: account.id }),
                          )
                          .children(
                            h.isRunning(UnlinkAccount, { accountId: account.id })
                              ? "Unlinking..."
                              : "Unlink",
                          ),
                      ),
                    ),
              ),
              h.div
                .class("linked-accounts-connect")
                .children(
                  h.div
                    .class("field")
                    .children(
                      h.label.children("Connect a Service"),
                      h.div
                        .class("linked-accounts-connect-row")
                        .children(
                          h.button
                            .class("button")
                            .attrs({ type: "button", disabled: "" })
                            .children(h.i.class("codicon codicon-github"), " Connect GitHub"),
                          h.span
                            .class("linked-accounts-connect-hint")
                            .children(
                              "To connect GitHub, use the sign-in flow from the main interface.",
                            ),
                        ),
                    ),
                ),
            ),
          ],
        }),
    }),
});

const capitalize = (str: string) => str.charAt(0).toUpperCase() + str.slice(1);

const formatDate = (date: Date) =>
  DateTime.formatLocal(DateTime.fromDateUnsafe(date), {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

export const LinkedAccountsSectionLayers = [UnlinkAccount.layer, ReloadAccounts.layer];
