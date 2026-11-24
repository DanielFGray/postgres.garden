// @entrypoint: the webview calls this module's message bridge.
import { Effect } from "effect";
import * as S from "effect/Schema";
import { FeedbackSubmit, FeedbackWebviewMessage, Initialized, type FeedbackForm } from "../types";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

const vscode = acquireVsCodeApi();

const post = (message: typeof FeedbackWebviewMessage.Type) =>
  S.encodeEffect(FeedbackWebviewMessage)(message).pipe(
    Effect.flatMap((encoded) => Effect.sync(() => vscode.postMessage(encoded))),
    Effect.catchCause(Effect.logError),
  );

export function sendInitialized() {
  Effect.runFork(post(new Initialized({ type: "initialized" })));
}

export function sendForm(form: FeedbackForm) {
  Effect.runFork(
    post(
      new FeedbackSubmit({
        type: "feedback-submit",
        message: form.message,
        category: form.category,
        contact: form.contact,
        honeypot: form.honeypot,
      }),
    ),
  );
}
