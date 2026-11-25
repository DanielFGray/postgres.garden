import { Context, Effect, Layer } from "effect";
import { FeedbackCategory, sanitizePageUrl } from "../../shared/api/feedback.js";

/**
 * What one accepted feedback submission carries into the log record. Every
 * field is a plain string so every app's feedback record has the same field
 * names, and `""` stands for an optional one left out.
 */
export type FeedbackRecord = {
  readonly message: string;
  readonly category: FeedbackCategory;
  readonly contact: string;
  readonly pageUrl: string;
  readonly appVersion: string;
  /** The signed-in user's id, or `""` for a visitor. */
  readonly userId: string;
};

/**
 * The value of the `event` attribute on the log record, the marker an
 * OpenObserve stream filters on. The attribute is named `event` and the value
 * `feedback` in every app, so one stream serves them all.
 */
export const FEEDBACK_EVENT = "feedback";

/**
 * One accepted feedback submission, as one log record. There is no database
 * behind feedback: the exported record is the storage.
 *
 * `Effect.annotateLogs` puts the fields on the record as attributes, which the
 * OTLP logger in `server/tracing.ts` sends to the collector untouched, so
 * OpenObserve sees each field as a column.
 */
export class Feedback extends Context.Service<Feedback>()("postgres-garden/feedback", {
  make: Effect.succeed({
    /** Emits the one log record; nothing else is written, so one submit is one record. */
    submit: (record: FeedbackRecord) =>
      Effect.logInfo(record.message).pipe(
        Effect.annotateLogs({
          event: FEEDBACK_EVENT,
          message: record.message,
          category: record.category,
          contact: record.contact,
          // The last defense: the URL is stripped here, at the log
          // record, even when a caller sends the query and fragment on.
          page_url: sanitizePageUrl(record.pageUrl),
          app_version: record.appVersion,
          user_id: record.userId,
        }),
      ),
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
