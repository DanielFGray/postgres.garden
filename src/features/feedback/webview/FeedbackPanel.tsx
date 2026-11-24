import { createSignal, For, onCleanup } from "solid-js";
import * as S from "effect/Schema";
import { Option } from "effect";
import type { FeedbackCategory as Category } from "../../../../shared/api/feedback.js";
import { FeedbackHostMessage } from "../types";
import { sendForm, sendInitialized } from "./api";

const categories: ReadonlyArray<{ id: Category; label: string }> = [
  { id: "bug", label: "Something is broken" },
  { id: "idea", label: "An idea" },
  { id: "other", label: "Something else" },
];

export const FeedbackPanel = () => {
  const [message, setMessage] = createSignal("");
  const [category, setCategory] = createSignal<Category>("bug");
  const [contact, setContact] = createSignal("");
  const [honeypot, setHoneypot] = createSignal("");
  const [sent, setSent] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();

  const handleMessage = (event: MessageEvent) => {
    Option.map(S.decodeUnknownOption(FeedbackHostMessage)(event.data), (result) => {
      if (result.type === "submit-accepted") {
        setSent(true);
      } else {
        setError(result.message);
      }
    });
  };

  window.addEventListener("message", handleMessage);
  sendInitialized();
  onCleanup(() => window.removeEventListener("message", handleMessage));

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    setError(undefined);
    if (message().trim().length === 0) return;
    sendForm({
      message: message(),
      category: category(),
      contact: contact().trim().length > 0 ? contact().trim() : undefined,
      honeypot: honeypot().trim().length > 0 ? honeypot() : undefined,
    });
  };

  return (
    <div class="feedback-container" data-pw="feedback-panel">
      {sent() ? (
        <div class="feedback-thanks" data-pw="feedback-thanks">
          <i class="codicon codicon-check" />
          <p>Thank you. Your feedback is in.</p>
        </div>
      ) : (
        <form class="feedback-form" onSubmit={submit} data-pw="feedback-form">
          <label for="feedback-message">What do you want to tell us?</label>
          <textarea
            id="feedback-message"
            data-pw="feedback-message-input"
            value={message()}
            onInput={(event) => setMessage(event.currentTarget.value)}
            placeholder="What worked, what broke, what you wish it did"
            rows={6}
            required
          />
          <label for="feedback-category">Kind of feedback</label>
          <select
            id="feedback-category"
            data-pw="feedback-category-select"
            value={category()}
            onChange={(event) => setCategory(event.currentTarget.value as Category)}
          >
            <For each={categories}>
              {(item) => <option value={item.id}>{item.label}</option>}
            </For>
          </select>
          <label for="feedback-contact">
            How can we reach you? <span class="feedback-optional">optional</span>
          </label>
          <input
            id="feedback-contact"
            type="text"
            data-pw="feedback-contact-input"
            value={contact()}
            onInput={(event) => setContact(event.currentTarget.value)}
            placeholder="@you on GitHub, or you@example.com"
          />
          {/* The honeypot: a field a person never sees and a form-filling bot
              fills. The endpoint refuses any submission that carries text in
              it. It must stay out of the tab order and off screen readers. */}
          <div class="feedback-honeypot" aria-hidden="true">
            <label for="feedback-website">Website</label>
            <input
              id="feedback-website"
              type="text"
              name="website"
              data-pw="feedback-honeypot-input"
              value={honeypot()}
              onInput={(event) => setHoneypot(event.currentTarget.value)}
              tabindex={-1}
              autocomplete="off"
            />          </div>
          {error() && (
            <p class="feedback-error" data-pw="feedback-error" role="alert">
              {error()}
            </p>
          )}
          <button type="submit" data-pw="feedback-submit-button">
            Send
          </button>
        </form>
      )}
    </div>
  );
};
