// The commands that cross the extension-host boundary itself. The account API
// calls live beside the sections that issue them.
import { Command, UiSchema } from "@effect/ui";
import { Context, Effect, Layer } from "effect";
import { AccountDeleted, AccountWebviewMessage, Initialized } from "../types";
import { postOverChannel } from "../../webview/bridge";
import type { RelayChannel } from "../../webview/relayTransport";

/** What a webview needs from the extension host: a typed `postMessage`. */
export class AccountBridge extends Context.Service<
  AccountBridge,
  {
    readonly postMessage: (message: typeof AccountWebviewMessage.Type) => Effect.Effect<void>;
  }
>()("postgres-garden/commands/AccountBridge") {}

/** Builds the bridge over one relay channel. */
export const AccountBridgeLive = (channel: RelayChannel<unknown>): Layer.Layer<AccountBridge> =>
  Layer.succeed(AccountBridge, {
    postMessage: postOverChannel({ messages: AccountWebviewMessage, channel }),
  });

/** What the host-post commands report, so a test can resolve them. */
export const HostMessage = UiSchema.TaggedEnum({
  SentInitialized: {},
  SentAccountDeleted: {},
});

export class InitializedCmd extends Command.Service<InitializedCmd>()("account/Initialized", {
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* AccountBridge;
      return () =>
        host
          .postMessage(new Initialized({ type: "initialized" }))
          .pipe(Effect.as(HostMessage.SentInitialized()));
    }),
  );
}

export class AccountDeletedCmd extends Command.Service<AccountDeletedCmd>()(
  "account/AccountDeleted",
  { success: HostMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* AccountBridge;
      return () =>
        host
          .postMessage(new AccountDeleted({ type: "account-deleted" }))
          .pipe(Effect.as(HostMessage.SentAccountDeleted()));
    }),
  );
}
