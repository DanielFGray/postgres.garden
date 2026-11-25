import { Schema as S } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { SuccessResponse } from "../schemas.js";
import { SessionMiddleware } from "../session.js";
import { RateLimitMiddleware } from "./rateLimit.js";

/**
 * The category the sender picks. The same three values every app's feedback
 * form offers, so one OpenObserve stream can filter on the field.
 */
export const FeedbackCategory = S.Literals(["bug", "idea", "other"]);
export type FeedbackCategory = typeof FeedbackCategory.Type;

/**
 * The page URL with its query string and fragment removed. Reset and invite
 * links carry their token in one of the two (the account mail links put it
 * in the fragment), so a page URL may not travel to a log record with them
 * attached. Both the form and the endpoint run their URL through this.
 */
export const sanitizePageUrl = (pageUrl: string): string =>
  pageUrl.split(/[?#]/, 1)[0] ?? "";

/**
 * What the feedback form sends. `page_url` and `app_version` are attached by
 * the page, never asked for; the user id comes from the request's session in
 * the handler, so a caller cannot name someone else.
 */
export const FeedbackPayload = S.Struct({
  message: S.String.check(S.isMinLength(1), S.isMaxLength(4000)),
  category: FeedbackCategory,
  contact: S.optional(S.String),
  /** A person never sees this field; a form-filling bot fills it. */
  honeypot: S.optional(S.String),
  page_url: S.String,
  app_version: S.String,
});

export const FeedbackGroup = HttpApiGroup.make("feedback")
  .add(
    HttpApiEndpoint.post("submit", "/feedback", {
      payload: FeedbackPayload,
      success: SuccessResponse,
    }).middleware(RateLimitMiddleware),
  )
  .middleware(SessionMiddleware)
  .prefix("/api");
