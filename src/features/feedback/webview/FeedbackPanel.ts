// @entrypoint: the webview mounts this component into #root.
import { BrowserStream } from "@effect/platform-browser";
import { Command, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Context, Effect, Layer, Match, Option, Schema, Stream } from "effect";
import { FeedbackCategory } from "../../../../shared/api/feedback.js";
import { FeedbackHostMessage, FeedbackSubmit, FeedbackWebviewMessage, Initialized } from "../types";
import { postOverChannel } from "../../webview/bridge";
import type { RelayChannel } from "../../webview/relayTransport";

/** What a webview needs from the extension host: a typed `postMessage`. */
export class FeedbackBridge extends Context.Service<
  FeedbackBridge,
  {
    readonly postMessage: (message: typeof FeedbackWebviewMessage.Type) => Effect.Effect<void>;
  }
>()("postgres-garden/FeedbackPanel/FeedbackBridge") {}

/** Builds the bridge over one relay channel. */
export const FeedbackBridgeLive = (channel: RelayChannel<unknown>): Layer.Layer<FeedbackBridge> =>
  Layer.succeed(FeedbackBridge, {
    postMessage: postOverChannel({ messages: FeedbackWebviewMessage, channel }),
  });

/** What the host-post commands report, so a test can resolve them. */
export const HostMessage = UiSchema.TaggedEnum({ SentInitialized: {}, SentSubmit: {} });

/** Exported for the entry's layer merge. */
export class InitializedCmd extends Command.Service<InitializedCmd>()("feedback/Initialized", {
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* FeedbackBridge;
      return () =>
        host
          .postMessage(new Initialized({ type: "initialized" }))
          .pipe(Effect.as(HostMessage.SentInitialized()));
    }),
  );
}

/** Exported for the entry's layer merge. */
export class SubmitCmd extends Command.Service<SubmitCmd>()("feedback/Submit", {
  args: Schema.Struct({
    message: Schema.String,
    category: FeedbackCategory,
    contact: Schema.optional(Schema.String),
    honeypot: Schema.optional(Schema.String),
  }),
  success: HostMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* FeedbackBridge;
      return ({ message, category, contact, honeypot }) =>
        host
          .postMessage(
            new FeedbackSubmit({
              type: "feedback-submit",
              message,
              category,
              contact: contact ?? undefined,
              honeypot: honeypot ?? undefined,
            }),
          )
          .pipe(Effect.as(HostMessage.SentSubmit()));
    }),
  );
}

const FeedbackMessage = UiSchema.TaggedEnum({
  Accepted: {},
  Refused: { message: Schema.String },
  EditedMessage: { value: Schema.String },
  EditedCategory: { value: FeedbackCategory },
  EditedContact: { value: Schema.String },
  EditedHoneypot: { value: Schema.String },
  Submitted: {},
});

/** Maps one host answer to a panel message; anything undecodable is dropped. */
const hostToPanel = (message: typeof FeedbackHostMessage.Type): typeof FeedbackMessage.Type =>
  Match.value(message).pipe(
    Match.discriminator("type")("submit-accepted", () => FeedbackMessage.Accepted()),
    Match.discriminator("type")("submit-refused", ({ message }) =>
      FeedbackMessage.Refused({ message }),
    ),
    Match.exhaustive,
  );

// Built lazily: `fromEventListenerWindow` reads `window` at construction, and
// the module is imported by tests that run outside a browser.
const hostMessages: Stream.Stream<typeof FeedbackMessage.Type> = Stream.suspend(() =>
  BrowserStream.fromEventListenerWindow("message").pipe(
    Stream.map((event) =>
      Option.map(Schema.decodeUnknownOption(FeedbackHostMessage)(event.data), hostToPanel),
    ),
    Stream.filter(Option.isSome),
    Stream.map((some) => some.value),
  ),
);

const categories: ReadonlyArray<{
  readonly id: typeof FeedbackCategory.Type;
  readonly label: string;
}> = [
  { id: "bug", label: "Something is broken" },
  { id: "idea", label: "An idea" },
  { id: "other", label: "Something else" },
];

export const FeedbackPanel = Html.component({
  name: "FeedbackPanel",
  model: Schema.Struct({
    message: Schema.String,
    category: FeedbackCategory,
    contact: Schema.String,
    honeypot: Schema.String,
    sent: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: FeedbackMessage,
}).make({
  init: ($) =>
    $.set({
      message: "",
      category: "bug",
      contact: "",
      honeypot: "",
      sent: false,
      error: null,
    }).run(InitializedCmd.make().pipe(Command.asNoop)),
  update: ($, message) =>
    FeedbackMessage.match(message, {
      Accepted: () => $.evolve({ sent: true, error: null }),
      Refused: ({ message }) => $.evolve({ error: message }),
      EditedMessage: ({ value }) => $.evolve({ message: value }),
      EditedCategory: ({ value }) => $.evolve({ category: value }),
      EditedContact: ({ value }) => $.evolve({ contact: value }),
      EditedHoneypot: ({ value }) => $.evolve({ honeypot: value }),
      // The honeypot rides along for the endpoint to refuse; a person never
      // fills it. A blank message submits nothing.
      Submitted: () => {
        const text = $.model.message.trim();
        if (text === "") return $;
        const contact = $.model.contact.trim();
        const honeypot = $.model.honeypot.trim();
        return $.run(
          SubmitCmd.make({
            message: text,
            category: $.model.category,
            contact: contact === "" ? undefined : contact,
            honeypot: honeypot === "" ? undefined : honeypot,
          }).pipe(Command.asNoop),
        );
      },
    }),
  subscriptions: () => [Subscription.make("feedback/host", hostMessages)],
  view: (h, model) => {
    if (model.sent) {
      return h.div
        .class("feedback-container")
        .attr("data-pw", "feedback-panel")
        .children(
          h.div
            .class("feedback-thanks")
            .attr("data-pw", "feedback-thanks")
            .children(
              h.i.class("codicon codicon-check"),
              h.p.children("Thank you. Your feedback is in."),
            ),
        );
    }
    return h.div
      .class("feedback-container")
      .attr("data-pw", "feedback-panel")
      .children(
        h.form
          .class("feedback-form")
          .attr("data-pw", "feedback-form")
          .on("submit", FeedbackMessage.Submitted())
          .children(
            h.label.attr("for", "feedback-message").children("What do you want to tell us?"),
            h.textarea
              .attrs({
                id: "feedback-message",
                "data-pw": "feedback-message-input",
                placeholder: "What worked, what broke, what you wish it did",
                rows: "6",
              })
              .value(model.message)
              .on("input", ({ value }) => FeedbackMessage.EditedMessage({ value })),
            h.label.attr("for", "feedback-category").children("Kind of feedback"),
            h.select
              .attrs({ id: "feedback-category", "data-pw": "feedback-category-select" })
              .value(model.category)
              .on("change", ({ value }) =>
                Option.getOrUndefined(
                  Option.map(Schema.decodeUnknownOption(FeedbackCategory)(value), (value) =>
                    FeedbackMessage.EditedCategory({ value }),
                  ),
                ),
              )
              .children(
                ...categories.map((item) =>
                  h.option
                    .attrs({
                      value: item.id,
                      selected: model.category === item.id ? "" : undefined,
                    })
                    .children(item.label),
                ),
              ),
            h.label
              .attr("for", "feedback-contact")
              .children(
                "How can we reach you? ",
                h.span.class("feedback-optional").children("optional"),
              ),
            h.input
              .attrs({
                id: "feedback-contact",
                type: "text",
                "data-pw": "feedback-contact-input",
                placeholder: "@you on GitHub, or you@example.com",
              })
              .value(model.contact)
              .on("input", ({ value }) => FeedbackMessage.EditedContact({ value })),
            // The honeypot: a field a person never sees and a form-filling bot
            // fills. The endpoint refuses any submission that carries text in
            // it. It stays out of the tab order and off screen readers.
            h.div
              .class("feedback-honeypot")
              .attr("aria-hidden", "true")
              .children(
                h.label.attr("for", "feedback-website").children("Website"),
                h.input
                  .attrs({
                    id: "feedback-website",
                    type: "text",
                    name: "website",
                    "data-pw": "feedback-honeypot-input",
                    tabindex: "-1",
                    autocomplete: "off",
                  })
                  .value(model.honeypot)
                  .on("input", ({ value }) => FeedbackMessage.EditedHoneypot({ value })),
              ),
            ...(model.error === null
              ? []
              : [
                  h.p
                    .class("feedback-error")
                    .attrs({ "data-pw": "feedback-error", role: "alert" })
                    .children(model.error),
                ]),
            h.button
              .attrs({ type: "submit", "data-pw": "feedback-submit-button" })
              .children("Send"),
          ),
      );
  },
});
