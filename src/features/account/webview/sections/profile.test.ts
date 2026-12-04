import { Locator } from "effect/ui/testing";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { Unauthorized } from "@danielfgray/stompbox/http";
import { type Profile } from "../queries";
import { ProfileMessage, ReloadProfile, SaveProfile, ProfileSection } from "./ProfileSection";

const loadedProfile: Profile = {
  id: "01890000-0000-7000-8000-000000000000",
  username: "dana",
  name: "Dana Gray",
  avatar_url: null,
  bio: "gardener",
  role: "user",
  is_verified: true,
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  updated_at: new Date("2026-01-01T00:00:00.000Z"),
};

it.effect("a loaded profile seeds the fields and a save round-trips", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProfileSection, {});
    s.loaded("profile", loadedProfile)
      .expect(HtmlLocator.label("Username"))
      .toHaveValue("dana")
      .expect(HtmlLocator.label("Bio"))
      .toHaveValue("gardener");
    s.type(HtmlLocator.label("Bio"), "new bio")
      .click(HtmlLocator.role("button", { name: "Save Changes" }))
      .expectExact(
        SaveProfile.make({
          username: "dana",
          name: "Dana Gray",
          bio: "new bio",
          avatar_url: null,
        }),
      )
      .resolve(SaveProfile, ProfileMessage.Saved({ username: "dana" }))
      .expect(HtmlLocator.role("button", { name: "Save Changes" }))
      .toExist();
  }),
);

it.effect("a failed save shows the relay's message", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProfileSection, {});
    s.loaded("profile", loadedProfile)
      .type(HtmlLocator.label("Bio"), "x")
      .click(HtmlLocator.role("button", { name: "Save Changes" }))
      .resolve(SaveProfile, ProfileMessage.Failed({ message: "Username taken" }))
      .expect(Locator.attr("data-pw", "profile-save-error"))
      .toHaveText("Username taken");
  }),
);

it.effect("a failed load offers a retry that invalidates the query", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProfileSection, {});
    s.loadFailed("profile", new Unauthorized({ message: "Not signed in" }))
      .expect(Locator.text("Not signed in", { exact: true }))
      .toExist()
      .expect(Locator.text("Retry"))
      .toExist()
      .click(Locator.text("Retry"))
      .expectExact(ReloadProfile.make())
      .resolve(ReloadProfile, undefined as never);
  }),
);
