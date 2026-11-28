// @entrypoint: the webview mounts this component into #root.
import { BrowserStream } from "@effect/platform-browser";
import { Subscription, UiSchema, Command } from "@effect/ui";
import { Layer } from "effect";
import { Html } from "@effect/ui/html";
import { Option, Schema, Stream } from "effect";
import { InitState, SectionId } from "../types";
import { AccountDeletedCmd, InitializedCmd } from "./commands";
import { LoadAccounts, LoadEmails, LoadPasswordStatus, LoadProfile } from "./queries";
import {
  AddEmail,
  EmailsSection,
  MakePrimary,
  RemoveEmail,
  ReloadEmails,
  ResendVerification,
} from "./sections/EmailsSection";
import {
  ConfirmDelete,
  DangerZoneEvents,
  DangerZoneSection,
  ReloadUsername,
  RequestDelete,
} from "./sections/DangerZoneSection";
import {
  LinkedAccountsSection,
  ReloadAccounts,
  UnlinkAccount,
} from "./sections/LinkedAccountsSection";
import { ProfileSection, ReloadProfile, SaveProfile } from "./sections/ProfileSection";
import { ChangePassword, ReloadStatus, SecuritySection } from "./sections/SecuritySection";

export const PanelMessage = UiSchema.TaggedEnum({
  SectionChanged: { section: SectionId },
  InitState: { section: Schema.NullOr(SectionId), deleteToken: Schema.NullOr(Schema.String) },
  AccountDeleted: {},
});

/**
 * Maps one host message to a panel message. Anything the host sends that does
 * not decode is dropped.
 */
const hostToPanel = (message: typeof InitState.Type): typeof PanelMessage.Type =>
  PanelMessage.InitState({
    section: Option.getOrNull(message.section),
    deleteToken: Option.getOrNull(message.deleteToken),
  });

// Built lazily: `fromEventListenerWindow` reads `window` at construction, and
// the module is imported by tests that run outside a browser.
const hostMessages: Stream.Stream<typeof PanelMessage.Type> = Stream.suspend(() =>
  BrowserStream.fromEventListenerWindow("message").pipe(
    Stream.map((event) =>
      Option.map(Schema.decodeUnknownOption(InitState)(event.data), hostToPanel),
    ),
    Stream.filter(Option.isSome),
    Stream.map((some) => some.value),
  ),
);

const sectionNav: ReadonlyArray<{
  readonly id: SectionId;
  readonly label: string;
  readonly icon: string;
}> = [
  { id: "profile", label: "Profile", icon: "codicon-account" },
  { id: "emails", label: "Emails", icon: "codicon-mail" },
  { id: "security", label: "Security", icon: "codicon-lock" },
  { id: "linked-accounts", label: "Linked Accounts", icon: "codicon-link" },
  { id: "danger-zone", label: "Danger Zone", icon: "codicon-warning" },
];

/**
 * The account settings panel: it owns which section is open and the deletion
 * token from an emailed link, and relays the host's `init-state` deep link.
 * Each section is a child that unmounts on a switch.
 */
export const AccountSettings = Html.component({
  name: "AccountSettings",
  model: Schema.Struct({
    section: SectionId,
    deleteToken: Schema.NullOr(Schema.String),
  }),
  message: PanelMessage,
}).make({
  init: ($) =>
    $.set({ section: "profile", deleteToken: null }).run(
      InitializedCmd.make().pipe(Command.asNoop),
    ),
  update: ($, message) =>
    PanelMessage.match(message, {
      SectionChanged: ({ section }) => $.evolve({ section }),
      InitState: ({ section, deleteToken }) =>
        $.evolve({ section: section ?? "profile", deleteToken }),
      AccountDeleted: () => $.run(AccountDeletedCmd.make().pipe(Command.asNoop)),
    }),
  subscriptions: () => [Subscription.make("account/host", hostMessages)],
  view: (h, model) => {
    let panel = h.div
      .class("settings-container")
      .attr("data-pw", "account-settings-root")
      .attr("data-pw-section", model.section);
    panel = panel.children(
      h.nav.class("settings-nav").children(
        h.div.class("nav-header").children("Account Settings"),
        ...sectionNav.map((section) =>
          h.button
            .class(`nav-item ${model.section === section.id ? "nav-item-active" : ""}`)
            .attrs({ type: "button", "data-pw": `account-nav-${section.id}` })
            .on("click", PanelMessage.SectionChanged({ section: section.id }))
            .children(h.i.class(`codicon ${section.icon}`), h.span.children(section.label)),
        ),
      ),
    );
    switch (model.section) {
      case "profile":
        return panel.children(ProfileSection(h, { key: "profile" }));
      case "emails":
        return panel.children(EmailsSection(h, { key: "emails" }));
      case "security":
        return panel.children(SecuritySection(h, { key: "security" }));
      case "linked-accounts":
        return panel.children(LinkedAccountsSection(h, { key: "linked-accounts" }));
      case "danger-zone":
        return panel.children(
          DangerZoneSection(h, {
            key: "danger-zone",
            props: { deleteToken: model.deleteToken },
            onEmit: { Deleted: () => PanelMessage.AccountDeleted() },
          }),
        );
    }
  },
});

export const AccountCommandLayers = Layer.mergeAll(
  AddEmail.layer,
  MakePrimary.layer,
  ResendVerification.layer,
  RemoveEmail.layer,
  ReloadEmails.layer,
  ChangePassword.layer,
  ReloadStatus.layer,
  UnlinkAccount.layer,
  ReloadAccounts.layer,
  RequestDelete.layer,
  ConfirmDelete.layer,
  ReloadUsername.layer,
  SaveProfile.layer,
  ReloadProfile.layer,
  InitializedCmd.layer,
  AccountDeletedCmd.layer,
);

export const AccountQueryLayers = Layer.mergeAll(
  LoadProfile.layer,
  LoadEmails.layer,
  LoadPasswordStatus.layer,
  LoadAccounts.layer,
);

// Re-exported for the tests.
export { DangerZoneEvents };
