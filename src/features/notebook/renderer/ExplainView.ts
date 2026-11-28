import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema, Schema as S } from "effect";
import { createApp } from "vue";
import Plan from "./pev2/components/Plan.vue";
import type { SQLResult, SqlValue } from "./types";
import "bootstrap/dist/css/bootstrap.min.css";
import "./pev2/assets/css/tippy-bootstrap.css";

const encodeJson = S.encodeSync(S.fromJsonString(S.Unknown));

const formatValue = (value: SqlValue | undefined): string =>
  typeof value === "object" && value !== null ? encodeJson(value) : String(value ?? "");

const extractPlan = (data: SQLResult): string => {
  if (data.rows.length === 0) return "";
  const first = data.rows[0]!;
  const field: SqlValue | undefined = first["QUERY PLAN"] ?? first["query plan"] ?? first.Plan;
  if (typeof field === "object" && field !== null) return encodeJson(field);
  if (typeof field === "string" && /^[{[]/.test(field.trim())) return field;
  if (field !== undefined) {
    return data.rows
      .map((row) => formatValue(row["QUERY PLAN"] ?? row["query plan"] ?? Object.values(row)[0]))
      .join("\n");
  }
  const value = Object.values(first)[0];
  return typeof value === "object"
    ? encodeJson(value)
    : data.rows.map((row) => formatValue(Object.values(row)[0])).join("\n");
};

/**
 * Mounts the vendored pev2 Vue app on the div for as long as the element
 * lives; leaving the Scope unmounts the app and drops its listeners.
 */
const Pev2Host = Mount.make(
  "Pev2Host",
  { args: S.Struct({ planSource: S.String, planQuery: S.String }) },
  (el: HTMLDivElement, args) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const container = document.createElement("div");
        el.append(container);
        const app = createApp(Plan, {
          planSource: args.planSource,
          planQuery: args.planQuery,
        });
        app.mount(container);
        return app;
      }),
      (app) => Effect.sync(() => app.unmount()),
    ).pipe(Effect.as(Component.noop)),
);

/** The EXPLAIN visualizer, hosting pev2 through its mount. */
export const ExplainView = Html.component({
  name: "ExplainView",
  props: Schema.Struct({ data: Schema.Any, mime: Schema.optional(Schema.String) }),
  model: Schema.Struct({}),
  message: UiSchema.TaggedEnum({ Noop: {} }),
}).make({
  init: () => ({}),
  update: ($) => $,
  view: (h, model) => {
    const data = h.props.data as SQLResult;
    void model;
    return h.div.class("explain-view").children(
      h.div.class("pev2-container").onMount(
        Pev2Host({
          planSource: extractPlan(data),
          planQuery: data.query || "",
        }),
      ),
    );
  },
});
