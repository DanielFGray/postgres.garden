// The commands that cross the extension-host boundary itself. The account API
// calls live beside the sections that issue them.
import { Command, UiSchema } from "effect/ui";
import { Effect } from "effect";
import { AccountDeleted, AccountWebviewMessage } from "../types";
import { hostPoster } from "../../webview/bridge";

/** What the host-post commands report, so a test can resolve them. */
export const HostMessage = UiSchema.TaggedEnum({ SentAccountDeleted: {} });

export class AccountDeletedCmd extends Command.Service<AccountDeletedCmd>()(
  "account/AccountDeleted",
  { success: HostMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const post = yield* hostPoster(AccountWebviewMessage);
      return () =>
        post(new AccountDeleted({ type: "account-deleted" })).pipe(
          Effect.as(HostMessage.SentAccountDeleted()),
        );
    }),
  );
}
