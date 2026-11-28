// @entrypoint: the webview mounts this component into #root.
import { BrowserStream } from "@effect/platform-browser";
import { Command, Subscription, UiSchema } from "@effect/ui";
import { HtmlSubscription } from "@effect/ui/html";
import { Html } from "@effect/ui/html";
import { Context, Effect, Layer, Match, Option, Schema, Schema as S, Stream } from "effect";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { ApiCaller } from "../../../../httpapi-client";
import {
  OpenPlaygroundMessage,
  PanelInitializedMessage,
  PlaygroundPanelMessage,
} from "../../types";
import { postOverChannel } from "../../../webview/bridge";
import type { RelayChannel } from "../../../webview/relayTransport";

/** What a webview needs from the extension host: a typed `postMessage`. */
export class PlaygroundBridge extends Context.Service<
  PlaygroundBridge,
  {
    readonly postMessage: (message: typeof PlaygroundPanelMessage.Type) => Effect.Effect<void>;
  }
>()("postgres-garden/PlaygroundEditorPanel/PlaygroundBridge") {}

/** Builds the bridge over one relay channel. */
export const PlaygroundBridgeLive = (
  channel: RelayChannel<unknown>,
): Layer.Layer<PlaygroundBridge> =>
  Layer.succeed(PlaygroundBridge, {
    postMessage: postOverChannel({ messages: PlaygroundPanelMessage, channel }),
  });

/** What the host-post commands report, so a test can resolve them. */
export const HostMessage = UiSchema.TaggedEnum({
  SentInitialized: {},
  SentOpenPlayground: { hash: Schema.String },
});

/** Exported for the entry's layer merge. */
export class InitializedCmd extends Command.Service<InitializedCmd>()(
  "playground-panel/Initialized",
  {
    success: HostMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* PlaygroundBridge;
      return () =>
        host
          .postMessage(new PanelInitializedMessage({ type: "initialized" }))
          .pipe(Effect.as(HostMessage.SentInitialized()));
    }),
  );
}

/** Opens the playground in the editor view — a fork's next hop. */
export class OpenPlaygroundCmd extends Command.Service<OpenPlaygroundCmd>()(
  "playground-panel/Open",
  { args: { hash: Schema.String }, success: HostMessage },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* PlaygroundBridge;
      return ({ hash }) =>
        host
          .postMessage(new OpenPlaygroundMessage({ type: "open-playground", hash }))
          .pipe(Effect.as(HostMessage.SentOpenPlayground({ hash })));
    }),
  );
}

/** What the extension host tells this panel to show. */
const HostPlaygroundMessage = S.Union([
  S.Struct({
    type: S.Literal("setPlaygroundId"),
    data: S.Struct({ playgroundId: S.String }),
  }),
  S.Struct({ type: S.Literal("clearPlayground") }),
  S.Struct({ type: S.Literal("triggerSave") }),
]);

const PanelMessage = UiSchema.TaggedEnum({
  LoadRequested: { hash: Schema.String },
  ToggleStarRequested: { hash: Schema.String },
  ForkRequested: { hash: Schema.String },
  Loaded: {
    hash: Schema.String,
    name: Schema.NullOr(Schema.String),
    description: Schema.NullOr(Schema.String),
    privacy: Schema.Literals(["private", "secret", "public"]),
    starred: Schema.Boolean,
    stars: Schema.Number,
    createdAt: Schema.DateFromString,
  },
  Cleared: {},
  EditedName: { value: Schema.String },
  EditedPrivacy: { value: Schema.Literals(["private", "secret", "public"]) },
  EditedDescription: { value: Schema.String },
  SaveTriggered: {},
  Saved: {},
  Status: { message: Schema.String, kind: Schema.Literals(["info", "success", "error"]) },
  StatusExpired: {},
  StarToggled: { starred: Schema.Boolean },
  Forked: { hash: Schema.String },
  LoadFailed: { message: Schema.String },
});

/** Exported for the entry's layer merge. */
export class LoadPlayground extends Command.Service<LoadPlayground>()("playground-panel/Load", {
  args: { hash: Schema.String },
  success: PanelMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ hash }) =>
        api
          .call("playground.panel.load", (client) =>
            client.apiPlaygrounds.playgroundByHash({ params: { hash } }),
          )
          .pipe(
            Effect.map((pg) =>
              PanelMessage.Loaded({
                hash: pg.hash,
                name: pg.name,
                description: pg.description,
                privacy: pg.privacy,
                starred: pg.is_starred,
                stars: Number(pg.stars),
                createdAt: pg.created_at,
              }),
            ),
            Effect.catch(() =>
              Effect.succeed(PanelMessage.Status({ message: "Failed to load", kind: "error" })),
            ),
          );
    }),
  );
}

/** Exported for the entry's layer merge. */
export class SavePlayground extends Command.Service<SavePlayground>()("playground-panel/Save", {
  args: {
    hash: Schema.String,
    name: Schema.NullOr(Schema.String),
    description: Schema.NullOr(Schema.String),
    privacy: Schema.Literals(["private", "secret", "public"]),
  },
  group: ["hash"],
  success: PanelMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ hash, name, description, privacy }) =>
        api
          .call("playground.panel.save", (client) =>
            client.apiPlaygrounds.updatePlayground({
              params: { hash },
              payload: { name: name ?? undefined, description: description ?? undefined, privacy },
            }),
          )
          .pipe(
            // The update answers with the bare row; stars and the fork origin
            // are unchanged by a metadata save, so they stay from the load.
            Effect.map(() => PanelMessage.Saved()),
            Effect.catch((error) =>
              Effect.succeed(
                PanelMessage.Status({
                  message: errorMessage(error) || "Save failed",
                  kind: "error",
                }),
              ),
            ),
          );
    }),
  );
}

/** Exported for the entry's layer merge. */
export class ToggleStar extends Command.Service<ToggleStar>()("playground-panel/ToggleStar", {
  args: { hash: Schema.String },
  group: ["hash"],
  success: PanelMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ hash }) =>
        api
          .call("playground.panel.toggle_star", (client) =>
            client.apiPlaygrounds.togglePlaygroundStar({ params: { hash } }),
          )
          .pipe(
            Effect.map((result) => PanelMessage.StarToggled({ starred: result.starred })),
            Effect.catch((error) =>
              Effect.succeed(
                PanelMessage.Status({
                  message: errorMessage(error) || "Save failed",
                  kind: "error",
                }),
              ),
            ),
          );
    }),
  );
}

/** Exported for the entry's layer merge. */
export class ForkPlayground extends Command.Service<ForkPlayground>()("playground-panel/Fork", {
  args: { hash: Schema.String },
  group: ["hash"],
  success: PanelMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ hash }) =>
        api
          .call("playground.panel.fork", (client) =>
            client.apiPlaygrounds.forkPlayground({ params: { hash }, payload: {} }),
          )
          .pipe(
            Effect.map((forked) => PanelMessage.Forked({ hash: forked.playground_hash })),
            Effect.catch((error) =>
              Effect.succeed(
                PanelMessage.Status({
                  message: errorMessage(error) || "Fork failed",
                  kind: "error",
                }),
              ),
            ),
          );
    }),
  );
}

/** Expires the success status after three seconds, the way the host would. */
/** Exported for the entry's layer merge. */
export class StatusTimer extends Command.Service<StatusTimer>()("playground-panel/StatusTimer", {
  success: PanelMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(() => Effect.sleep("3 seconds").pipe(Effect.as(PanelMessage.StatusExpired()))),
  );
}

const hostToPanel = (message: typeof HostPlaygroundMessage.Type): typeof PanelMessage.Type =>
  Match.value(message).pipe(
    Match.discriminator("type")("setPlaygroundId", ({ data }) =>
      PanelMessage.LoadRequested({ hash: data.playgroundId }),
    ),
    Match.discriminator("type")("clearPlayground", () => PanelMessage.Cleared()),
    Match.discriminator("type")("triggerSave", () => PanelMessage.SaveTriggered()),
    Match.exhaustive,
  );

// Built lazily: `fromEventListenerWindow` reads `window` at construction, and
// the module is imported by tests that run outside a browser.
const hostMessages: Stream.Stream<typeof PanelMessage.Type> = Stream.suspend(() =>
  BrowserStream.fromEventListenerWindow("message").pipe(
    Stream.map((event) =>
      Option.map(Schema.decodeUnknownOption(HostPlaygroundMessage)(event.data), hostToPanel),
    ),
    Stream.filter(Option.isSome),
    Stream.map((some) => some.value),
  ),
);

export const PlaygroundEditorPanel = Html.component({
  name: "PlaygroundEditorPanel",
  model: Schema.Struct({
    pg: Schema.NullOr(
      Schema.Struct({
        hash: Schema.String,
        name: Schema.NullOr(Schema.String),
        description: Schema.NullOr(Schema.String),
        privacy: Schema.Literals(["private", "secret", "public"]),
        createdAt: Schema.DateFromString,
      }),
    ),
    starred: Schema.Boolean,
    stars: Schema.Number,
    dirty: Schema.Boolean,
    status: Schema.NullOr(
      Schema.Struct({
        message: Schema.String,
        kind: Schema.Literals(["info", "success", "error"]),
      }),
    ),
  }),
  message: PanelMessage,
}).make({
  init: ($) =>
    $.set({ pg: null, starred: false, stars: 0, dirty: false, status: null }).run(
      InitializedCmd.make().pipe(Command.asNoop),
    ),
  update: ($, message) =>
    PanelMessage.match(message, {
      LoadRequested: ({ hash }) => $.run(LoadPlayground.make({ hash })),
      Loaded: ({ hash, name, description, privacy, starred, stars, createdAt }) =>
        $.set({
          pg: { hash, name, description, privacy, createdAt },
          starred,
          stars,
          dirty: false,
          status: null,
        }),
      Cleared: () => $.set({ pg: null, starred: false, stars: 0, dirty: false, status: null }),
      EditedName: ({ value }) =>
        $.model.pg === null ? $ : $.evolve({ pg: { ...$.model.pg, name: value }, dirty: true }),
      EditedPrivacy: ({ value }) =>
        $.model.pg === null ? $ : $.evolve({ pg: { ...$.model.pg, privacy: value }, dirty: true }),
      EditedDescription: ({ value }) =>
        $.model.pg === null
          ? $
          : $.evolve({ pg: { ...$.model.pg, description: value }, dirty: true }),
      SaveTriggered: () =>
        $.model.pg === null || !$.model.dirty
          ? $
          : $.evolve({ status: { message: "Saving...", kind: "info" } }).run(
              SavePlayground.make({
                hash: $.model.pg.hash,
                name: $.model.pg.name,
                description: $.model.pg.description,
                privacy: $.model.pg.privacy,
              }),
            ),
      Saved: () =>
        $.evolve({ dirty: false, status: { message: "Saved", kind: "success" } }).run(
          StatusTimer.make().pipe(Command.asNoop),
        ),
      Status: ({ message, kind }) => $.evolve({ status: { message, kind } }),
      StatusExpired: () =>
        $.model.status !== null && $.model.status.kind === "success"
          ? $.evolve({ status: null })
          : $,
      ToggleStarRequested: ({ hash }) => $.run(ToggleStar.make({ hash })),
      // The server's answer reconciles the flip; the count moves with it, so
      // no separate counter state is needed.
      StarToggled: ({ starred }) =>
        $.evolve({ starred, stars: starred ? $.model.stars + 1 : $.model.stars - 1 }),
      ForkRequested: ({ hash }) => $.run(ForkPlayground.make({ hash })),
      Forked: ({ hash }) => $.run(OpenPlaygroundCmd.make({ hash }).pipe(Command.asNoop)),
      LoadFailed: ({ message }) => $.evolve({ status: { message, kind: "error" } }),
    }),
  subscriptions: () => [
    Subscription.make("playground-panel/host", hostMessages),
    HtmlSubscription.onDocument("keydown", (event) => {
      if ((event.ctrl || event.meta) && event.key === "s") return PanelMessage.SaveTriggered();
      return undefined;
    }),
  ],
  view: (h, model) => {
    const pg = model.pg;
    if (pg === null) {
      return h.div.class("loading").children("No playground loaded");
    }
    const starBusy = h.isRunning(ToggleStar, { hash: pg.hash });
    const panel = h.div.class("metadata-panel").children(
      h.div.class("form-group").children(
        h.label.attr("for", "name").children("Name"),
        h.input
          .attrs({ type: "text", id: "name", placeholder: "Playground name" })
          .value(pg.name ?? "")
          .on("input", ({ value }) => PanelMessage.EditedName({ value })),
      ),
      h.div.class("form-group").children(
        h.label.attr("for", "privacy").children("Privacy"),
        h.select
          .attrs({ id: "privacy" })
          .value(pg.privacy)
          .on("change", ({ value }) =>
            Option.getOrUndefined(
              Option.map(
                Schema.decodeUnknownOption(S.Literals(["private", "secret", "public"]))(value),
                (privacy) => PanelMessage.EditedPrivacy({ value: privacy }),
              ),
            ),
          )
          .children(
            h.option
              .attrs({ value: "private", selected: pg.privacy === "private" ? "" : undefined })
              .children("Private"),
            h.option
              .attrs({ value: "public", selected: pg.privacy === "public" ? "" : undefined })
              .children("Public"),
            h.option
              .attrs({ value: "secret", selected: pg.privacy === "secret" ? "" : undefined })
              .children("Secret"),
          ),
      ),
      h.div.class("form-group").children(
        h.label.attr("for", "description").children("Description"),
        h.textarea
          .attrs({ id: "description", placeholder: "Add a description..." })
          .value(pg.description ?? "")
          .on("input", ({ value }) => PanelMessage.EditedDescription({ value })),
      ),
      h.div.class("action-row").children(
        h.button
          .class(`action-pill ${model.starred ? "action-pill--starred" : ""}`)
          .attrs({
            type: "button",
            title: model.starred ? "Unstar" : "Star",
            disabled: starBusy ? "" : undefined,
          })
          .on("click", PanelMessage.ToggleStarRequested({ hash: pg.hash }))
          .children(
            h.i.class(`codicon ${model.starred ? "codicon-star-full" : "codicon-star-empty"}`),
            h.span.class("action-pill__label").children(model.starred ? "Starred" : "Star"),
            model.stars > 0
              ? h.span.class("action-pill__count").children(String(model.stars))
              : undefined,
          ),
        h.button
          .class("action-pill")
          .attrs({
            type: "button",
            title: "Fork this playground",
            disabled: h.isRunning(ForkPlayground, { hash: pg.hash }) ? "" : undefined,
          })
          .on("click", PanelMessage.ForkRequested({ hash: pg.hash }))
          .children(
            h.i.class("codicon codicon-repo-forked"),
            h.span.class("action-pill__label").children("Fork"),
          ),
      ),
      h.div
        .class("form-group")
        .children(
          h.span.class("meta-text").children(`Created ${pg.createdAt.toLocaleDateString()}`),
        ),
      model.dirty
        ? h.div
            .class("dirty-indicator")
            .children(h.i.class("codicon codicon-circle-filled"), " Unsaved changes (Ctrl+S)")
        : undefined,
    );
    if (model.status !== null) {
      return h.div.children(
        h.div.class(`save-status save-status-${model.status.kind}`).children(model.status.message),
        panel,
      );
    }
    return h.div.children(panel);
  },
});
