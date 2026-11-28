import { Locator } from "@effect/ui/testing";
import { HtmlScene } from "@effect/ui/html/testing";
import { Story } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Command } from "@effect/ui";
import { Effect } from "effect";
import { AccountDeletedCmd, HostMessage, InitializedCmd } from "./commands";
import { AccountSettings, DangerZoneEvents, PanelMessage } from "./AccountSettings";
import { DangerZoneSection } from "./sections/DangerZoneSection";

it.effect("story: an init-state deep link opens its section with the deletion token", () =>
  Effect.gen(function* () {
    const s = yield* Story.make(AccountSettings, {});
    s.resolve(InitializedCmd, HostMessage.SentInitialized());
    s.send(PanelMessage.InitState({ section: "danger-zone", deleteToken: "t-1" }));
    if (s.model.section !== "danger-zone" || s.model.deleteToken !== "t-1") {
      throw new Error(
        `deep link did not open danger-zone with a token: ${String(s.model.section)}`,
      );
    }
  }),
);

it.effect("scene: the nav switches sections without touching the children", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AccountSettings, {});
    s.resolve(InitializedCmd, HostMessage.SentInitialized())
      .expect(Locator.attr("data-pw", "account-settings-root"))
      .toHaveAttribute("data-pw-section", "profile")
      .click(Locator.attr("data-pw", "account-nav-emails"))
      .expect(Locator.attr("data-pw", "account-settings-root"))
      .toHaveAttribute("data-pw-section", "emails")
      .click(Locator.attr("data-pw", "account-nav-security"))
      .expect(Locator.attr("data-pw", "account-settings-root"))
      .toHaveAttribute("data-pw-section", "security")
      .click(Locator.attr("data-pw", "account-nav-profile"))
      .expect(Locator.attr("data-pw", "account-settings-root"))
      .toHaveAttribute("data-pw-section", "profile");
  }),
);

it.effect("scene: a section's deleted event posts account-deleted to the host", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(AccountSettings, {});
    s.resolve(InitializedCmd, HostMessage.SentInitialized())
      .click(Locator.attr("data-pw", "account-nav-danger-zone"))
      .childEmit(DangerZoneSection, "danger-zone", DangerZoneEvents.Deleted())
      .expectExact(AccountDeletedCmd.make().pipe(Command.asNoop))
      .resolve(AccountDeletedCmd, HostMessage.SentAccountDeleted());
  }),
);
