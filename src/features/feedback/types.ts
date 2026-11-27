import { Struct } from "effect";
import * as S from "effect/Schema";
import { FeedbackCategory } from "../../../shared/api/feedback.js";

/** Webview → Extension host messages */
export class Initialized extends S.Class<Initialized, { readonly brand: unique symbol }>(
  "Initialized",
)({ type: S.Literal("initialized") }) {}

/**
 * One filled-in form, as the webview sends it. The page URL, the app version
 * and the signed-in user's id are not on it: the host and the endpoint attach
 * those, so the form cannot claim them.
 */
export class FeedbackSubmit extends S.Class<FeedbackSubmit, { readonly brand: unique symbol }>(
  "FeedbackSubmit",
)({
  type: S.Literal("feedback-submit"),
  message: S.String,
  category: FeedbackCategory,
  contact: S.optional(S.String),
  honeypot: S.optional(S.String),
}) {}

export const FeedbackWebviewMessage = S.Union([Initialized, FeedbackSubmit]);

/** Extension host → Webview messages */
export class SubmitAccepted extends S.Class<SubmitAccepted, { readonly brand: unique symbol }>(
  "SubmitAccepted",
)({ type: S.Literal("submit-accepted") }) {}

export class SubmitRefused extends S.Class<SubmitRefused, { readonly brand: unique symbol }>(
  "SubmitRefused",
)({ type: S.Literal("submit-refused"), message: S.String }) {}

export const FeedbackHostMessage = S.Union([SubmitAccepted, SubmitRefused]);

/** The form values between the panel and the caller the feature supplies. */
export const FeedbackForm = S.Struct(FeedbackSubmit.fields).mapFields(Struct.omit(["type"]));
export type FeedbackForm = typeof FeedbackForm.Type;
