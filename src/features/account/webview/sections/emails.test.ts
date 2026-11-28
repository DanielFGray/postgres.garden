import { Locator } from "@effect/ui/testing";
import { HtmlScene } from "@effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { AddEmail, EmailsMessage, EmailsSection, MakePrimary, RemoveEmail } from "./EmailsSection";

const emails = [
  { id: "e-1", email: "dana@example.com", is_verified: true, is_primary: true },
  { id: "e-2", email: "work@example.com", is_verified: true, is_primary: false },
  { id: "e-3", email: "old@example.com", is_verified: false, is_primary: false },
];

it.effect("a loaded list renders each address with its badges and actions", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EmailsSection, {});
    s.loaded("emails", emails)
      .expect(Locator.attr("data-pw", "email-settings-list"))
      .toExist()
      .expect(Locator.text("dana@example.com"))
      .toExist()
      .expect(Locator.attr("data-pw", "email-settings-indicator-primary"))
      .toExist()
      .expect(Locator.attr("data-pw", "email-settings-indicator-unverified"))
      .toExist();
  }),
);

it.effect("make primary issues the command for that address and resolves", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EmailsSection, {});
    s.loaded("emails", emails)
      .click(
        Locator.inside(
          Locator.attr("data-pw", "email-settings-item-work-example-com"),
          Locator.attr("data-pw", "email-settings-button-makeprimary"),
        ),
      )
      .expectExact(MakePrimary.make({ emailId: "e-2" }))
      .resolve(MakePrimary, EmailsMessage.PrimaryMade());
  }),
);

it.effect("removing an address issues the remove command", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EmailsSection, {});
    s.loaded("emails", emails)
      .click(
        Locator.inside(
          Locator.attr("data-pw", "email-settings-item-work-example-com"),
          Locator.attr("data-pw", "email-settings-button-delete"),
        ),
      )
      .expectExact(RemoveEmail.make({ emailId: "e-2" }))
      .resolve(RemoveEmail, EmailsMessage.Removed());
  }),
);

it.effect("an empty draft adds nothing; a filled one issues the add command", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EmailsSection, {});
    s.loaded("emails", emails).click(Locator.attr("data-pw", "settings-email-submit")).expectNone();
    const s2 = yield* HtmlScene.make(EmailsSection, {});
    s2.loaded("emails", emails)
      .type(Locator.attr("data-pw", "settings-email-input"), "new@example.com")
      .click(Locator.attr("data-pw", "settings-email-submit"))
      .expectExact(AddEmail.make({ email: "new@example.com" }))
      .resolve(AddEmail, EmailsMessage.Added())
      .expect(Locator.attr("data-pw", "settings-email-input"))
      .toHaveValue("");
  }),
);

it.effect("a failed add shows the relay's message and keeps the draft", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(EmailsSection, {});
    s.loaded("emails", emails)
      .type(Locator.attr("data-pw", "settings-email-input"), "taken@example.com")
      .click(Locator.attr("data-pw", "settings-email-submit"))
      .resolve(AddEmail, EmailsMessage.Failed({ message: "Email taken" }))
      .expect(Locator.attr("data-pw", "email-settings-error"))
      .toHaveText("Email taken")
      .expect(Locator.attr("data-pw", "settings-email-input"))
      .toHaveValue("taken@example.com");
  }),
);
