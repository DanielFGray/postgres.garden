import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema } from "effect";
import type { SQLResult } from "./types";
import { TableView } from "./TableView";

// pev2 drags in Vue and bootstrap, so defer evaluating it until a plan is
// actually rendered. The renderer bundle inlines dynamic imports, so this
// defers module execution rather than producing a separate chunk.
const ExplainViewLazy = Component.lazy("ExplainView", () =>
  import("./ExplainView").then((module) => module.ExplainView),
);

function isExplainResult(rows: SQLResult["rows"]): boolean {
  if (rows.length === 0) return false;
  const firstRow = rows[0]!;
  // PostgreSQL EXPLAIN output has "QUERY PLAN" column
  return "QUERY PLAN" in firstRow || "query plan" in firstRow || "Plan" in firstRow;
}

const RendererMessage = UiSchema.TaggedEnum({ Noop: {} });

export const SQLResultRenderer = Html.component({
  name: "SQLResultRenderer",
  props: Schema.Struct({
    data: Schema.Any,
    mime: Schema.String,
  }),
  model: Schema.Struct({}),
  message: RendererMessage,
}).make({
  init: () => ({}),
  update: ($) => $,
  view: (h, model) => {
    const data = h.props.data as SQLResult;
    void model;
    return h.div
      .class("sql-result-renderer")
      .children(
        h.div
          .class("content")
          .children(
            isExplainResult(data.rows)
              ? ExplainViewLazy(h, { key: "explain", props: { data } })
              : TableView(h, { key: "table", props: { data } }),
          ),
      );
  },
});
