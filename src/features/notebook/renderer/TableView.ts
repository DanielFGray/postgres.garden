import type { View } from "effect/ui";
import { Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { DateTime, Effect, Option, Schema, Schema as S } from "effect";
import type { SQLResult, SqlValue } from "./types";

const TableViewMessage = UiSchema.TaggedEnum({
  JsonToggled: { path: Schema.String },
});
type TableViewMessage = typeof TableViewMessage.Type;

/** Encode a SQL cell value as JSON. */
function stringifyCell(v: SqlValue): string {
  return S.encodeSync(S.fromJsonString(S.Unknown))(v);
}

/**
 * An inline JSON tree for a table cell: a scalar shows its JSON text, and an
 * object or array starts collapsed behind a toggle. `path` names the node
 * within the table, and `expanded` holds the paths the reader opened.
 */
function JSONCell(
  h: Html.H<TableViewMessage>,
  options: {
    readonly value: SqlValue;
    readonly path: string;
    readonly expanded: ReadonlyArray<string>;
  },
): View.Content<TableViewMessage, never> {
  const { value, path, expanded } = options;
  if (value === null) return h.span.class("json-null").children("null");
  if (Object(value) !== value) return h.span.class("json-scalar").children(stringifyCell(value));
  const entries = (Array.isArray(value) ? value.map((_, i) => String(i)) : Object.keys(value)).map(
    (key) => ({
      key,
      label: Array.isArray(value) ? `[${key}]` : `"${key}"`,
      child: (value as Record<string, SqlValue>)[key]!,
    }),
  );
  const preview = Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`;
  const open = expanded.includes(path);
  return h.div.class("json-cell-tree").children(
    h.span
      .class("json-toggle")
      .on("click", TableViewMessage.JsonToggled({ path }))
      .children(`${open ? "▼" : "▶"} ${preview}`),
    open
      ? h.div.class("json-cell-children").children(
          ...entries.map((entry) =>
            h.div.class("json-cell-entry").children(
              h.span.class("json-key").children(`${entry.label}:`),
              " ",
              JSONCell(h, {
                value: entry.child,
                path: `${path}${pathSeparator}${entry.key}`,
                expanded,
              }),
            ),
          ),
        )
      : undefined,
  );
}

/** Joins a JSON node's path; a NUL cannot appear in a column name or key. */
const pathSeparator = "\u0000";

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
  json: { readonly path: string; readonly expanded: ReadonlyArray<string> },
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
          onSome: (parsed) => JSONCell(h, { value: parsed, ...json }),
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
 * Drags one column's edge: each drag adds document-level move and up
 * listeners, and writes the width to the column's inline style. Those writes
 * survive a re-render. Leaving the Scope removes every listener, including a
 * drag's that is still in flight.
 */
export const ResizeDrag = Mount.make(
  "ResizeDrag",
  { args: S.Struct({ field: S.String, startWidth: S.Finite }) },
  (el: HTMLDivElement, args) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const column = el.closest("th");
        // The drag in flight, if any: how to end it. The release ends it too,
        // so an output torn down mid-drag leaves no listener on `document`.
        let endDrag = () => {};
        const onDown = (e: MouseEvent) => {
          e.preventDefault();
          endDrag();
          const startX = e.pageX;
          const startWidth = column?.offsetWidth ?? args.startWidth;
          const onMove = (move: MouseEvent) => {
            const width = Math.max(50, startWidth + move.pageX - startX);
            column?.setAttribute("style", `width: ${String(width)}px`);
          };
          const onUp = () => {
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", onUp);
            endDrag = () => {};
          };
          endDrag = onUp;
          document.addEventListener("mousemove", onMove);
          document.addEventListener("mouseup", onUp);
        };
        el.addEventListener("mousedown", onDown);
        return () => {
          el.removeEventListener("mousedown", onDown);
          endDrag();
        };
      }),
      (release) => Effect.sync(release),
    ).pipe(Effect.as(Component.noop)),
);

export const TableView = Html.component({
  name: "TableView",
  props: S.Struct({ data: S.Any, mime: S.optional(S.String) }),
  model: S.Struct({ expandedJson: S.Array(S.String) }),
  message: TableViewMessage,
}).make({
  init: () => ({ expandedJson: [] }),
  update: ($, message) =>
    TableViewMessage.match(message, {
      JsonToggled: ({ path }) =>
        $.evolve({
          expandedJson: $.model.expandedJson.includes(path)
            ? $.model.expandedJson.filter((open) => open !== path)
            : [...$.model.expandedJson, path],
        }),
    }),
  view: (h, model) => {
    const data = h.props.data as SQLResult;
    return h.div.class("table-container").children(
      h.table.class("sql-table").children(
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
            : data.rows.map((row, rowIndex) =>
                h.tr.children(
                  ...data.fields.map((field) =>
                    h.td.children(
                      h.div.class("cell-content").children(
                        cellContent(h, row[field.name] ?? null, field.dataTypeID, {
                          path: `${String(rowIndex)}${pathSeparator}${field.name}`,
                          expanded: model.expandedJson,
                        }),
                      ),
                    ),
                  ),
                ),
              ),
        ),
      ),
    );
  },
});
