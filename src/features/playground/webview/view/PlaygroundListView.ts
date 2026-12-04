// @entrypoint: the webview mounts this component into #root.
import { Command, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Context, DateTime, Duration, Effect, Layer, Schema, Schema as S } from "effect";
import { AsyncResult } from "effect/reactivity";
import { errorMessage } from "@danielfgray/stompbox/http/client";
import { parseSearchHint } from "lib/searchDSL.js";
import { boundaryErrors } from "@danielfgray/stompbox/http";
import { refusals } from "../../../../../shared/errors.js";
import { ApiCaller } from "../../../../httpapi-client";
import { OpenPlaygroundMessage, PlaygroundListMessage } from "../../types";
import { postOverChannel } from "../../../webview/bridge";
import { failureMessage } from "../../../webview/failureMessage";
import type { RelayChannel } from "../../../webview/relayTransport";

/** What a webview needs from the extension host: a typed `postMessage`. */
export class ListBridge extends Context.Service<
  ListBridge,
  {
    readonly postMessage: (message: typeof PlaygroundListMessage.Type) => Effect.Effect<void>;
  }
>()("postgres-garden/PlaygroundListView/ListBridge") {}

/** Builds the bridge over one relay channel. */
export const ListBridgeLive = (channel: RelayChannel<unknown>): Layer.Layer<ListBridge> =>
  Layer.succeed(ListBridge, {
    postMessage: postOverChannel({ messages: PlaygroundListMessage, channel }),
  });

/** What the host-post commands report, so a test can resolve them. */
export const HostMessage = UiSchema.TaggedEnum({ SentOpenPlayground: { hash: Schema.String } });

/** Exported for the entry's layer merge. */
export class OpenPlaygroundCmd extends Command.Service<OpenPlaygroundCmd>()(
  "playground-list/Open",
  {
    args: { hash: Schema.String },
    success: HostMessage,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const host = yield* ListBridge;
      return ({ hash }) =>
        host
          .postMessage(new OpenPlaygroundMessage({ type: "open-playground", hash }))
          .pipe(Effect.as(HostMessage.SentOpenPlayground({ hash })));
    }),
  );
}

const ListMessage = UiSchema.TaggedEnum({
  EditedSearch: { value: Schema.String },
  OpenRequested: { hash: Schema.String },
  ForkRequested: { hash: Schema.String },
  Forked: { hash: Schema.String },
  DeleteRequested: { hash: Schema.String },
  ToggleStarRequested: { hash: Schema.String },
  ItemFailed: { message: Schema.NullOr(Schema.String) },
  Retried: {},
});

/** Exported for the entry's layer merge. */
export class ForkPlayground extends Command.Service<ForkPlayground>()("playground-list/Fork", {
  args: { hash: Schema.String },
  group: ["hash"],
  success: ListMessage,
  invalidates: () => [LoadPlaygrounds],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ hash }) =>
        api
          .call("playground.list.fork", (client) =>
            client.apiPlaygrounds.forkPlayground({ params: { hash }, payload: { name: null } }),
          )
          .pipe(
            Effect.map((forked) => ListMessage.Forked({ hash: forked.playground_hash })),
            Effect.catch((error) =>
              Effect.succeed(ListMessage.ItemFailed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Exported for the entry's layer merge. */
export class DeletePlayground extends Command.Service<DeletePlayground>()(
  "playground-list/Delete",
  {
    args: { hash: Schema.String },
    group: ["hash"],
    success: ListMessage,
    invalidates: () => [LoadPlaygrounds],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ hash }) =>
        // The confirm runs here, so the view stays pure and a test resolves the
        // command by hand with the answer it chose.
        Effect.sync(() => globalThis.confirm("Delete this playground?")).pipe(
          Effect.flatMap((confirmed) =>
            confirmed
              ? api
                  .call("playground.list.delete", (client) =>
                    client.apiPlaygrounds.deletePlayground({ params: { hash } }),
                  )
                  .pipe(Effect.as(ListMessage.ItemFailed({ message: null })))
              : Effect.succeed(ListMessage.ItemFailed({ message: null })),
          ),
          Effect.catch((error) =>
            Effect.succeed(ListMessage.ItemFailed({ message: errorMessage(error) })),
          ),
        );
    }),
  );
}

/** Exported for the entry's layer merge. */
export class ToggleStar extends Command.Service<ToggleStar>()("playground-list/ToggleStar", {
  args: { hash: Schema.String },
  group: ["hash"],
  success: ListMessage,
  invalidates: () => [LoadPlaygrounds],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ hash }) =>
        api
          .call("playground.list.toggle_star", (client) =>
            client.apiPlaygrounds.togglePlaygroundStar({ params: { hash } }),
          )
          .pipe(
            Effect.as(ListMessage.ItemFailed({ message: null })),
            Effect.catch((error) =>
              Effect.succeed(ListMessage.ItemFailed({ message: errorMessage(error) })),
            ),
          );
    }),
  );
}

/** Every error the API answers with, as the shell's page query declares it. */
const ApiError = S.Union([...boundaryErrors, ...refusals]);

export class LoadPlaygrounds extends Query.Service<LoadPlaygrounds>()("playground-list/Load", {
  args: { q: Schema.NullOr(Schema.String) },
  success: Schema.Array(
    Schema.Struct({
      hash: Schema.String,
      name: Schema.NullOr(Schema.String),
      description: Schema.NullOr(Schema.String),
      created_at: Schema.DateFromString,
      stars: Schema.BigInt,
      username: Schema.NullOr(Schema.String),
    }),
  ),
  error: ApiError,
  staleTime: "5 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ q }: { readonly q: string | null }) =>
        api
          .call("playground.list.search", (client) =>
            // An empty search means "no filter", which the contract spells as no `q`.
            client.apiPlaygrounds.searchPlaygrounds({ query: { q: q === null ? undefined : q } }),
          )
          .pipe(
            Effect.map((items) =>
              items.map((item) => ({
                hash: item.hash,
                name: item.name,
                description: item.description,
                created_at: item.created_at,
                stars: item.stars,
                username: item.user?.username ?? null,
              })),
            ),
            Effect.catchTags({ HttpClientError: Effect.die, SchemaError: Effect.die }),
          );
    }),
  );
}

/** Exported for the entry's layer merge. */
export class ReloadPlaygrounds extends Command.Service<ReloadPlaygrounds>()(
  "playground-list/Reload",
  {
    args: { q: Schema.NullOr(Schema.String) },
    invalidates: () => [LoadPlaygrounds],
  },
) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

const formatDate = (date: Date) => {
  const diffDays = Math.floor(
    Duration.toDays(DateTime.distance(DateTime.fromDateUnsafe(date), DateTime.nowUnsafe())),
  );
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString();
};

const PlaygroundItem = (
  h: Html.H<typeof ListMessage.Type>,
  options: {
    readonly item: {
      readonly hash: string;
      readonly name: string | null;
      readonly description: string | null;
      readonly created_at: Date;
      readonly stars: bigint;
      readonly username: string | null;
    };
  },
) => {
  const hash = options.item.hash;
  return h.div.class("playground-item").children(
    h.div
      .class("playground-header")
      .children(
        h.span.class("playground-name").children(options.item.name || "Untitled"),
        ...(options.item.username === null
          ? []
          : [h.span.class("playground-owner").children(options.item.username)]),
      ),
    ...(options.item.description === null
      ? []
      : [h.div.class("playground-description").children(options.item.description)]),
    h.div.class("playground-footer").children(
      h.span.class("playground-date").children(formatDate(options.item.created_at)),
      h.div.class("playground-actions").children(
        h.button
          .class("icon-button action-star")
          .attrs({ type: "button", title: "Star" })
          .on("click", ListMessage.ToggleStarRequested({ hash }))
          .children(
            h.i.class("codicon codicon-star-empty"),
            options.item.stars > 0n
              ? h.span.class("star-count").children(String(options.item.stars))
              : undefined,
          ),
        h.button
          .class("icon-button action-open")
          .attrs({ type: "button", title: "Open" })
          .on("click", ListMessage.OpenRequested({ hash }))
          .children(h.i.class("codicon codicon-go-to-file")),
        h.button
          .class("icon-button action-fork")
          .attrs({ type: "button", title: "Fork" })
          .on("click", ListMessage.ForkRequested({ hash }))
          .children(h.i.class("codicon codicon-repo-forked")),
        h.button
          .class("icon-button action-delete")
          .attrs({ type: "button", title: "Delete" })
          .on("click", ListMessage.DeleteRequested({ hash }))
          .children(h.i.class("codicon codicon-trash")),
      ),
    ),
  );
};

export const PlaygroundListView = Html.component({
  name: "PlaygroundListView",
  model: Schema.Struct({
    searchInput: Schema.String,
    query: Schema.NullOr(Schema.String),
    mutationError: Schema.NullOr(Schema.String),
  }),
  message: ListMessage,
  queries: {
    playgrounds: {
      query: LoadPlaygrounds,
      // The search commits as the visitor types: the query's own debounce
      // replaces the Solid component's hand-rolled fiber.
      args: ($) => ({ q: $.model.searchInput }),
      debounce: "300 millis",
    },
  },
}).make({
  init: () => ({ searchInput: "", query: null, mutationError: null }),
  update: ($, message) =>
    ListMessage.match(message, {
      EditedSearch: ({ value }) => $.evolve({ searchInput: value }),
      OpenRequested: ({ hash }) => $.run(OpenPlaygroundCmd.make({ hash }).pipe(Command.asNoop)),
      ForkRequested: ({ hash }) => $.run(ForkPlayground.make({ hash })),
      Forked: ({ hash }) => $.run(OpenPlaygroundCmd.make({ hash }).pipe(Command.asNoop)),
      DeleteRequested: ({ hash }) => $.run(DeletePlayground.make({ hash })),
      ToggleStarRequested: ({ hash }) => $.run(ToggleStar.make({ hash })),
      ItemFailed: ({ message }) => $.evolve({ mutationError: message }),
      Retried: () => $.run(ReloadPlaygrounds.make({ q: $.model.query }).pipe(Command.asNoop)),
    }),
  view: (h, model) => {
    const hint = parseSearchHint(model.searchInput);
    return h.div.children(
      ...(model.mutationError === null
        ? []
        : [
            h.div
              .class("auth-error")
              .attr("style", "margin: 0 0 8px")
              .children(h.i.class("codicon codicon-error"), h.span.children(model.mutationError)),
          ]),
      h.div.class("header").children(h.h3.children("Playgrounds")),
      h.div.class("search-container").children(
        h.input
          .attrs({
            type: "text",
            id: "search",
            placeholder: "Search... is:starred by:user sort:created|updated|stars",
          })
          .value(model.searchInput)
          .on("input", ({ value }) => ListMessage.EditedSearch({ value })),
        hint.hasFilters
          ? h.div
              .class("search-hint")
              .children(
                `Showing ${hint.starred ? "starred" : ""}${hint.username ? `${hint.starred ? " " : ""}by ${hint.username}` : hint.starred ? "" : "all"}${hint.sortLabel ? ` · sorted by ${hint.sortLabel}` : ""}`,
              )
          : undefined,
      ),
      AsyncResult.match(h.queries.playgrounds, {
        onInitial: () =>
          h.div.class("playground-list-loading").children(h.p.children("Loading playgrounds...")),
        onFailure: (failure) =>
          h.div
            .class("playground-list-error")
            .children(
              h.i.class("codicon codicon-error"),
              h.span.children(failureMessage(failure)),
              h.button.class("button").on("click", ListMessage.Retried()).children("Retry"),
            ),
        onSuccess: ({ value: playgrounds }) =>
          h.div
            .class("playground-list")
            .children(
              playgrounds.length === 0
                ? h.div.class("empty").children("No playgrounds found")
                : playgrounds.map((item) => PlaygroundItem(h, { item })),
            ),
      }),
    );
  },
});
