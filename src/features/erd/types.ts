import * as S from "effect/Schema";

/** Extension host → Webview: the schema as Mermaid ER source. */
export class ErdLoaded extends S.Class<ErdLoaded, { readonly brand: unique symbol }>("ErdLoaded")({
  type: S.Literal("load"),
  mermaidCode: S.String,
}) {}

/** Extension host → Webview: the schema could not be read. */
export class ErdFailed extends S.Class<ErdFailed, { readonly brand: unique symbol }>("ErdFailed")({
  type: S.Literal("error"),
  message: S.String,
}) {}

export const ErdHostMessage = S.Union([ErdLoaded, ErdFailed]);
