import { Locator } from "@effect/ui/testing";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { ChangePassword, SecurityMessage, SecuritySection } from "./SecuritySection";

it.effect("a GitHub-only account shows the set-password form", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(SecuritySection, {});
    s.loaded("status", { has_password: false })
      .expect(Locator.text("You signed up with GitHub. Set a password to also log in with email."))
      .toExist()
      .expect(HtmlLocator.label("Current Password"))
      .toBeAbsent()
      .expect(Locator.attr("data-pw", "settings-change-password-submit"))
      .toHaveText("Set Password");
  }),
);

it.effect("validation runs before any command is issued", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(SecuritySection, {});
    s.loaded("status", { has_password: true })
      .type(HtmlLocator.label("New Password"), "short")
      .type(HtmlLocator.label("Confirm New Password"), "short")
      .click(Locator.attr("data-pw", "settings-change-password-submit"))
      .expect(Locator.attr("data-pw", "settings-change-password-error"))
      .toHaveText("New password must be at least 8 characters")
      .expectNone();
    const s2 = yield* HtmlScene.make(SecuritySection, {});
    s2.loaded("status", { has_password: true })
      .type(HtmlLocator.label("New Password"), "long-enough-password")
      .type(HtmlLocator.label("Confirm New Password"), "different-password")
      .click(Locator.attr("data-pw", "settings-change-password-submit"))
      .expect(Locator.attr("data-pw", "settings-change-password-error"))
      .toHaveText("Passwords do not match")
      .expectNone();
  }),
);

it.effect("a valid change carries the current password and resolves", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(SecuritySection, {});
    s.loaded("status", { has_password: true })
      .type(HtmlLocator.label("Current Password"), "old-secret")
      .type(HtmlLocator.label("New Password"), "new-secret-password")
      .type(HtmlLocator.label("Confirm New Password"), "new-secret-password")
      .click(Locator.attr("data-pw", "settings-change-password-submit"))
      .expectExact(
        ChangePassword.make({ oldPassword: "old-secret", newPassword: "new-secret-password" }),
      )
      .resolve(ChangePassword, SecurityMessage.Saved({ note: "Password changed successfully" }))
      .expect(Locator.attr("data-pw", "settings-change-password-success"))
      .toHaveText("Password changed successfully");
  }),
);
