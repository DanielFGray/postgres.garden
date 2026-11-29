import type { View } from "@effect/ui";
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { DateTime, Effect, Option, Schema, Schema as S } from "effect";
import type { SQLResult, SqlValue } from "./types";

const TableViewMessage = UiSchema.TaggedEnum({
  Noop: {},
  ResizeStarted: { field: Schema.String, startX: Schema.Finite, startWidth: Schema.Finite },
  ResizeMoved: { x: Schema.Finite },
  ResizeEnded: {},
});
type TableViewMessage = typeof TableViewMessage.Type;

/** Encode a SQL cell value as JSON. */
function stringifyCell(v: SqlValue): string {
  return S.encodeSync(S.fromJsonString(S.Unknown))(v);
}

// Inline JSON tree for table cells
function JSONCell(
  h: Html.H<TableViewMessage>,
  options: { readonly value: SqlValue },
): View.Content<TableViewMessage, never> {
  const value = options.value;
  const entries: ReadonlyArray<{ key: string; label: string; child: SqlValue }> =
    value === null || Object(value) !== value
      ? []
      : (Array.isArray(value) ? value.map((_, i) => String(i)) : Object.keys(value)).map((key) => ({
          key,
          label: Array.isArray(value) ? `[${key}]` : `"${key}"`,
          child: (value as Record<string, SqlValue>)[key]!,
        }));
  const preview = Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`;
  return h.span
    .class("json-cell-tree")
    .children(
      h.span.class("json-toggle").children(`▶ ${preview}`),
      h.div
        .class("json-cell-children")
        .children(
          ...entries.map((entry) =>
            h.div
              .class("json-cell-entry")
              .children(
                h.span.class("json-key").children(`${entry.label}:`),
                JSONCell(h, { value: entry.child }),
              ),
          ),
        ),
    );
}

// PostgreSQL type OID mapping
const PG_TYPES = {
  16: "boolean",
  20: "bigint",
  21: "smallint",
  23: "integer",
  700: "float4",
  701: "float8",
  1043: "varchar",
  1082: "date",
  1114: "timestamp",
  1184: "timestamptz",
  114: "json",
  3802: "jsonb",
  25: "text",
  1700: "numeric",
} satisfies { readonly [oid: number]: string };

function cellContent(
  h: Html.H<TableViewMessage>,
  value: SqlValue,
  typeId: number | undefined,
): View.Content<TableViewMessage, never> {
  if (value === null) {
    return h.i.class("null").children("null");
  }
  const typeName =
    typeId === undefined
      ? null
      : (Object.entries(PG_TYPES).find(([oid]) => Number(oid) === typeId)?.[1] ?? null);
  switch (typeName) {
    case "boolean":
      return h.span.class("boolean").children(value ? "true" : "false");
    case "date":
    case "timestamp":
    case "timestamptz":
      return h.span.class("date").children(
        DateTime.make(value as string | number).pipe(
          Option.match({
            onNone: () => stringifyCell(value),
            onSome: (dt) => DateTime.toDate(dt).toLocaleString(),
          }),
        ),
      );
    case "json":
    case "jsonb":
      return Option.match(
        S.is(S.String)(value)
          ? (S.decodeOption(S.fromJsonString(S.Unknown))(value) as Option.Option<SqlValue>)
          : Option.some(value),
        {
          onNone: () => h.span.children(stringifyCell(value)),
          onSome: (parsed) => JSONCell(h, { value: parsed }),
        },
      );
    case "integer":
    case "bigint":
    case "smallint":
    case "float4":
    case "float8":
    case "numeric":
      return h.span.class("number").children(stringifyCell(value));
    default:
      return h.span.children(stringifyCell(value));
  }
}

/**
 * Drags one column's edge: it owns the document-level move and up listeners
 * for as long as the element lives, and writes the width to the column's
 * inline style. Those writes survive a re-render, and leaving the Scope
 * removes the listeners.
 */
const ResizeDrag = Mount.make(
  "ResizeDrag",
  { args: S.Struct({ field: S.String, startWidth: S.Finite }) },
  (el: HTMLDivElement, args) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const column = el.closest("th");
        const startX = { x: 0, width: args.startWidth };
        const onDown = (e: MouseEvent) => {
          e.preventDefault();
          startX.x = e.pageX;
          startX.width = column?.offsetWidth ?? args.startWidth;
          const onMove = (move: MouseEvent) => {
            const width = Math.max(50, startX.width + move.pageX - startX.x);
            column?.setAttribute("style", `width: ${String(width)}px`);
          };
          const onUp = () => {
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", onUp);
          };
          document.addEventListener("mousemove", onMove);
          document.addEventListener("mouseup", onUp);
        };
        el.addEventListener("mousedown", onDown);
        return { el, onDown };
      }),
      ({ el, onDown }) => Effect.sync(() => el.removeEventListener("mousedown", onDown)),
    ).pipe(Effect.as(Component.noop)),
);

export const TableView = Html.component({
  name: "TableView",
  props: S.Struct({ data: S.Any, mime: S.optional(S.String) }),
  model: S.Struct({}),
  message: TableViewMessage,
}).make({
  init: () => ({}),
  update: ($) => $,
  view: (h, model) => {
    const data = h.props.data as SQLResult;
    void model;
    return h.div
      .class("table-container")
      .children(
        h.table
          .class("sql-table")
          .children(
            h.thead.children(
              h.tr.children(
                ...data.fields.map((field) =>
                  h.th.children(
                    field.name,
                    h.div
                      .class("resize-handle")
                      .onMount(ResizeDrag({ field: field.name, startWidth: 150 })),
                  ),
                ),
              ),
            ),
            h.tbody.children(
              data.rows.length === 0
                ? h.tr.children(
                    h.td
                      .attrs({ colspan: String(data.fields.length), class: "empty" })
                      .children("No results"),
                  )
                : data.rows.map((row) =>
                    h.tr.children(
                      ...data.fields.map((field) =>
                        h.td.children(
                          h.div
                            .class("cell-content")
                            .children(cellContent(h, row[field.name] ?? null, field.dataTypeID)),
                        ),
                      ),
                    ),
                  ),
            ),
          ),
      );
  },
});
