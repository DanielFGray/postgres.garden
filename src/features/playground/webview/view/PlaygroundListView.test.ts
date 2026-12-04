import { Command, Query } from "effect/ui";
import { Locator } from "effect/ui/testing";
import { HtmlScene } from "effect/ui/html/testing";
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { Unauthorized } from "@danielfgray/stompbox/http";
import {
  DeletePlayground,
  ForkPlayground,
  HostMessage,
  ListMessage,
  LoadPlaygrounds,
  OpenPlaygroundCmd,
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

it.effect("a click on a row opens its playground, and a row button does only its own action", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(PlaygroundListView, {});
    s.loaded("playgrounds", [
      {
        hash: "abc",
        name: "fern",
        description: null,
        created_at: DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00Z")),
        stars: 0n,
        username: null,
      },
    ])
      .click(Locator.text("fern", { exact: true }))
      .expectExact(OpenPlaygroundCmd.make({ hash: "abc" }).pipe(Command.asNoop))
      .resolve(OpenPlaygroundCmd, HostMessage.SentOpenPlayground({ hash: "abc" }))
      .click(Locator.className("action-fork"))
      .expectExact(ForkPlayground.make({ hash: "abc" }))
      .resolve(ForkPlayground, ListMessage.ItemFailed({ message: null }));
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
