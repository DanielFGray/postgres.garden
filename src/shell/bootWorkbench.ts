import { Component, Mount } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Cause, Console, Effect, Layer, Schema } from "effect";
import { AuthFeatureLive } from "../features/auth";
import { FeedbackFeatureLive } from "../features/feedback/feature";
import { AiFeatureLive } from "../features/ai";
import { AgentChat } from "../features/ai/agentLoop";
import { LoadedWorkspace } from "../features/loadedWorkspace";
import { LspFeatureLive } from "../features/lsp";
import { NetworkFeatureLive } from "../features/network";
import { PGlite } from "../features/pglite";
import { PlaygroundExtensionLive } from "../features/playground/extension";
import { PostgresFeatureLive } from "../features/postgres";
import { RouterFeatureLive } from "../features/router";
import { ServerSyncFeatureLive } from "../features/serverSync/feature";
import { PlaygroundSaver } from "../features/serverSync/playgroundSaver";
import { ServerSync } from "../features/serverSync/service";
import { WorkspaceSwitcher } from "../features/workspaceSwitcher";
import { VSCode } from "../vscode/service";
import { Workbench, WorkbenchContainer } from "../workbench";
import { InitialPage, PageStateSchema } from "./pageState";
import { WorkbenchElement, WorkbenchHost } from "./workbenchHost";

/**
 * Starts VS Code in the element and registers every plugin, for as long as
 * the element lives.
 *
 * The plugins are built in the mount's Scope, which closes when the element
 * goes, so each registration's finalizer runs then. VS Code itself starts
 * once per page and cannot be disposed: `Workbench` keeps its element for the
 * next mount. The page state is read once, at boot; after that the plugins
 * own the route. The API client comes from the page, which shares it with the
 * page-state query.
 */
const BootWorkbench = Mount.make(
  "BootWorkbench",
  { args: { page: PageStateSchema } },
  (node: HTMLDivElement, { page }) =>
    Layer.build(
      pluginLayers.pipe(
        Layer.provide(Layer.succeed(WorkbenchContainer, node)),
        Layer.provide(Layer.succeed(InitialPage, page)),
      ),
    ).pipe(
      // A mount cannot fail: a plugin that does not start leaves the rest of
      // the page usable, so the cause is reported and the mount ends.
      Effect.catchCause((cause) =>
        Console.error("[Plugins] Activation failed:", Cause.pretty(cause)),
      ),
      Effect.as(Component.noop),
    ),
);

/** The browser's workbench: the server's container, with VS Code booted into it. */
const BrowserWorkbench = Html.component({
  name: "BrowserWorkbench",
  props: WorkbenchHost.props,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => WorkbenchElement(h).onMount(BootWorkbench({ page: h.props.page })),
});

export const WorkbenchHostBrowser = WorkbenchHost.toLayer(BrowserWorkbench);

// Every layer here is an extension or plugin registration.
const pluginLayers = Layer.mergeAll(
  ServerSyncFeatureLive,
  PostgresFeatureLive,
  RouterFeatureLive,
  LspFeatureLive,
  NetworkFeatureLive,
  AuthFeatureLive,
  PlaygroundExtensionLive,
  AiFeatureLive,
  FeedbackFeatureLive,
).pipe(
  Layer.provide(ServerSync.layer),
  Layer.provide(PlaygroundSaver.layer),
  Layer.provide(WorkspaceSwitcher.layer),
  Layer.provide(VSCode.layer),
  Layer.provide(PGlite.layer),
  Layer.provide(LoadedWorkspace.layer),
  Layer.provide(AgentChat.layer),
  Layer.provide(Workbench.layer),
);
