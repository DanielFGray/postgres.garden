import * as S from "effect/Schema";

/**
 * Webview → extension host: the webview is listening, so the host may send its
 * first message. `listenToHost` sends it once its listener is attached, and
 * each feature's webview message union includes it for the host to decode.
 */
export class WebviewInitialized extends S.Class<
  WebviewInitialized,
  { readonly brand: unique symbol }
>("WebviewInitialized")({ type: S.Literal("initialized") }) {}
