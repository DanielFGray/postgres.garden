import { Schema as S } from "effect";

/**
 * One cell of a result row. The controller writes the output with
 * `NotebookCellOutputItem.json`, so a value reaches the renderer as JSON: a
 * timestamp is its string, never a `Date`.
 */
export type SqlValue = S.Json;

/** A query's result as the notebook controller writes it to a cell output. */
export const SqlResult = S.Struct({
  fields: S.Array(S.Struct({ name: S.String, dataTypeID: S.optional(S.Number) })),
  rows: S.Array(S.Record(S.String, S.Json)),
  query: S.optional(S.String),
});
export type SqlResult = typeof SqlResult.Type;
