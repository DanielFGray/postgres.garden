import { Locator } from "effect/ui/testing";
import { HtmlScene } from "effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect, Schema as S } from "effect";
import { User } from "../../../../../shared/schemas.js";
import {
  ConfirmDelete,
  DangerZoneEvents,
  DangerZoneMessage,
  DangerZoneSection,
  RequestDelete,
} from "./DangerZoneSection";
import { type Profile } from "../queries";

// Decoded from the wire shape, as the profile query decodes it.
const loadedProfile: Profile = S.decodeSync(User)({
  id: "01890000-0000-7000-8000-000000000000",
  username: "dana",
  name: null,
  avatar_url: null,
  bio: "",
  role: "user",
  is_verified: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
});

it.effect("the request flow needs the username typed and issues the command", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(DangerZoneSection, { deleteToken: null });
    s.loaded("profile", loadedProfile)
      .click(Locator.attr("data-pw", "account-delete-request-button"))
      .type(Locator.attr("data-pw", "account-delete-confirm-input"), "dana")
      .click(Locator.attr("data-pw", "account-delete-request-confirm-button"))
      .expectExact(RequestDelete.make({ token: null }))
      .resolve(RequestDelete, DangerZoneMessage.Requested())
      .expect(Locator.attr("data-pw", "account-delete-request-sent"))
      .toExist();
  }),
);

it.effect("a wrong or missing confirmation issues nothing", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(DangerZoneSection, { deleteToken: null });
    s.loaded("profile", loadedProfile)
      .click(Locator.attr("data-pw", "account-delete-request-button"))
      .expect(Locator.attr("data-pw", "account-delete-request-confirm-button"))
      .toBeDisabled()
      .expectNone();
    const s2 = yield* HtmlScene.make(DangerZoneSection, { deleteToken: null });
    s2.loaded("profile", loadedProfile)
      .click(Locator.attr("data-pw", "account-delete-request-button"))
      .type(Locator.attr("data-pw", "account-delete-confirm-input"), "someone-else")
      // A wrong username leaves the confirm button disabled, as before.
      .expect(Locator.attr("data-pw", "account-delete-request-confirm-button"))
      .toBeDisabled()
      .expectNone();
  }),
);

it.effect("an emailed token confirms straight from the deep link", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(DangerZoneSection, { deleteToken: "t-1" });
    s.loaded("profile", loadedProfile)
      .expect(Locator.attr("data-pw", "account-delete-token-confirm"))
      .toExist()
      .click(Locator.attr("data-pw", "account-delete-confirm-button"))
      .expectExact(ConfirmDelete.make({ token: "t-1" }))
      .resolve(ConfirmDelete, DangerZoneMessage.Deleted())
      .expect(Locator.attr("data-pw", "account-delete-complete"))
      .toExist()
      .emitted(DangerZoneEvents.Deleted());
  }),
);

it.effect("a failed confirm shows the relay's message", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(DangerZoneSection, { deleteToken: "expired" });
    s.loaded("profile", loadedProfile)
      .click(Locator.attr("data-pw", "account-delete-confirm-button"))
      .resolve(ConfirmDelete, DangerZoneMessage.Failed({ message: "Token expired" }))
      .expect(Locator.attr("data-pw", "account-delete-error"))
      .toHaveText("Token expired");
  }),
);
