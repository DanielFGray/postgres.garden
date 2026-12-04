import { Query } from "effect/ui";
import { Locator } from "effect/ui/testing";
import { HtmlScene } from "effect/ui/html/testing";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Unauthorized } from "@danielfgray/stompbox/http";
import {
  DeletePlayground,
  ForkPlayground,
  LoadPlaygrounds,
  PlaygroundListView,
  ToggleStar,
} from "./PlaygroundListView";

it.effect("a failed load shows the API's message", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PlaygroundListView, {});
    s.loadFailed("playgrounds", new Unauthorized({ message: "Not signed in" }))
      .expect(Locator.text("Not signed in", { exact: true }))
      .toExist();
  }),
);

describe("a change to a playground refreshes the list", () => {
  const changes = {
    fork: ForkPlayground.make({ hash: "abc" }),
    delete: DeletePlayground.make({ hash: "abc" }),
    star: ToggleStar.make({ hash: "abc" }),
  };
  for (const [name, command] of Object.entries(changes)) {
    it(name, () => {
      expect(Query.invalidatesEntry(command, LoadPlaygrounds, { q: "garden" })).toBe(true);
    });
  }
});
