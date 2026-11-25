import { Effect, Layer } from "effect";
import packageJson from "../../../package.json" with { type: "json" };
import { sanitizePageUrl } from "../../../shared/api/feedback.js";
import { ApiCaller } from "../../httpapi-client";
import { FEEDBACK_OPEN } from "../constants";
import { VSCode } from "../../vscode/service";
import { FeedbackPanelProvider, type FeedbackPanelDeps } from "./panel";
import type { FeedbackForm } from "./types";

/**
 * The feedback form the editor shell offers. The status-bar item is the
 * persistent link, and the same command is in the command palette. Both open
 * the one panel, whose submission the host sends: the page URL and the app
 * version are attached here, where they are facts, and the endpoint attaches
 * the user id from the session.
 */
export const FeedbackFeatureLive: Layer.Layer<never, never, ApiCaller | VSCode> =
  Layer.effectDiscard(
    Effect.gen(function* () {
      const vscodeService = yield* VSCode;
      const vscodeApi = vscodeService.api;
      const extensionUri = vscodeService.extensionUri;
      const { call } = yield* ApiCaller;

      const submit = (form: FeedbackForm) =>
        call("feedback.submit", (api) =>
          api.feedback.submit({
            payload: {
              message: form.message,
              category: form.category,
              contact: form.contact,
              honeypot: form.honeypot,
              // The page URL the user is on may carry a reset or invite
              // token in its query or fragment, so the form sends only
              // the path; the endpoint strips again at the log record.
              page_url: sanitizePageUrl(window.location.href),
              app_version: packageJson.version,
            },
          }),
        ).pipe(Effect.asVoid);

      const deps: FeedbackPanelDeps = { submit };

      yield* vscodeService.registerCommand(FEEDBACK_OPEN, () => {
        FeedbackPanelProvider.createOrShow(extensionUri, deps);
      });

      // The persistent link in the status bar, beside the account item.
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const item = vscodeApi.window.createStatusBarItem(vscodeApi.StatusBarAlignment.Right, 90);
          item.text = "$(feedback) Feedback";
          item.tooltip = "Send feedback about postgres.garden";
          item.command = FEEDBACK_OPEN;
          item.show();
          return item;
        }),
        (item) => Effect.sync(() => item.dispose()),
      );
    }).pipe(Effect.withSpan("feature.feedback")),
  );
