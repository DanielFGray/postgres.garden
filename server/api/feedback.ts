import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { PgGardenApi } from "../../shared/httpApi.js";
import { SpamRefused } from "../../shared/errors.js";
import { CurrentSession } from "../../shared/session.js";
import { Feedback } from "../services/feedback.js";

/**
 * The feedback endpoint. A submission that fills the honeypot is refused with
 * 400 `SpamRefused` and logs nothing, and an accepted one becomes one log
 * record with the user id of the sender's session attached.
 */
export const FeedbackApiGroupLive = HttpApiBuilder.group(PgGardenApi, "feedback", (handlers) =>
  handlers.handleAll({
    submit: ({ payload }) =>
      Effect.gen(function* () {
        if (payload.honeypot) {
          return yield* new SpamRefused({ message: "This submission cannot be accepted." });
        }
        const { user } = yield* CurrentSession;
        const feedback = yield* Feedback;
        yield* feedback.submit({
          message: payload.message,
          category: payload.category,
          contact: payload.contact ?? "",
          pageUrl: payload.page_url,
          appVersion: payload.app_version,
          userId: user?.id ?? "",
        });
        return { success: true as const };
      }),
  }),
);
