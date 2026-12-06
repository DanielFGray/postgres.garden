import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { errorMessage } from "@danielfgray/stompbox/http/client";

/**
 * The text a webview shows for a failed query: the API error's own message.
 * A defect carries no typed error, so it gets errorMessage's fixed fallback.
 */
export const failureMessage = (
  failure: AsyncResult.Failure<unknown, { readonly message: string }>,
): string => errorMessage(Option.getOrUndefined(AsyncResult.error(failure)));
