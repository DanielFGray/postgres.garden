import { Locator } from "effect/ui/testing";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { Unauthorized } from "@danielfgray/stompbox/http";
import { User } from "../../../../../shared/schemas.js";
import { ProfileMessage, ReloadProfile, SaveProfile, ProfileSection } from "./ProfileSection";

const loadedProfile: typeof User.Type = {
  id: "01890000-0000-7000-8000-000000000000",
  username: "dana",
  name: "Dana Gray",
  avatar_url: null,
  bio: "gardener",
  role: "user",
  is_verified: true,
  created_at: DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00.000Z")),
  updated_at: DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00.000Z")),
};

it.effect("a save shows the profile the server saved", () =>
  Effect.gen(function* () {
    const savedProfile = { ...loadedProfile, bio: "new bio, as saved" };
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
      .resolve(SaveProfile, ProfileMessage.Saved({ profile: savedProfile }))
      // A scene does not apply a Command's `writes`; the runtime stores this.
      .loaded("profile", savedProfile)
      .expect(HtmlLocator.label("Bio"))
      .toHaveValue("new bio, as saved");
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

it.effect("a refetch after a failed save keeps what the visitor typed", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProfileSection, {});
    s.loaded("profile", loadedProfile)
      .type(HtmlLocator.label("Bio"), "half-written bio")
      .click(HtmlLocator.role("button", { name: "Save Changes" }))
      .resolve(SaveProfile, ProfileMessage.Failed({ message: "Username taken" }))
      .loaded("profile", loadedProfile, { waiting: true })
      .loaded("profile", loadedProfile)
      .expect(HtmlLocator.label("Bio"))
      .toHaveValue("half-written bio");
  }),
);

it.effect("a refetch shows the server's value in a field the visitor did not edit", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ProfileSection, {});
    s.loaded("profile", loadedProfile)
      .loaded("profile", { ...loadedProfile, name: "Dana G." })
      .expect(HtmlLocator.label("Display Name"))
      .toHaveValue("Dana G.");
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
