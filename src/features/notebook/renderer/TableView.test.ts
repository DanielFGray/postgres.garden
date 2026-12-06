import { Locator } from "effect/ui/testing";
import { HtmlScene } from "effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { ResizeDrag, TableView } from "./TableView";

const JSONB = 3802;

const jsonbResult = {
  fields: [{ name: "doc", dataTypeID: JSONB }],
  rows: [{ doc: { name: "fern", tags: ["shade", null] } }],
};

it.effect("a JSON cell starts collapsed and expands to its values on click", () =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TableView, { data: jsonbResult });
    s.mounted(ResizeDrag)
      .expect(Locator.text("▶ {2}", { exact: true }))
      .toExist()
      .expect(Locator.className("json-cell-entry"))
      .toHaveCount(0)
      .click(Locator.text("▶ {2}", { exact: true }))
      .expect(Locator.text('"fern"', { exact: true }))
      .toExist()
      .click(Locator.text("▶ [2]", { exact: true }))
      .expect(Locator.text('"shade"', { exact: true }))
      .toExist()
      .expect(Locator.className("json-null"))
      .toHaveText("null")
      .click(Locator.text("▼ {2}", { exact: true }))
      .expect(Locator.className("json-cell-entry"))
      .toHaveCount(0);
  }),
);
