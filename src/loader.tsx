// @entrypoint: Vite loads this browser module to start the workbench.
// Patch VS Code's Delayer before any of it is constructed.
import "./suppressCancellationErrors";
import { BrowserHost, HtmlHydrate } from "@effect/ui/html";
import { Cause, Console, Effect, Fiber, Layer, Option, Schema } from "effect";
import { TelemetryLive } from "./telemetry";
import { ApiCaller } from "./httpapi-client";
import { parseRoute } from "./shared/routes";
import { WorkbenchHostBrowser } from "./shell/bootWorkbench";
import { Shell } from "./shell/Shell";
import "./style.css";

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register("/sw.js");
}

import "@codingame/monaco-vscode-configuration-editing-default-extension";
import "@codingame/monaco-vscode-ipynb-default-extension";
import "@codingame/monaco-vscode-json-default-extension";
import "@codingame/monaco-vscode-markdown-basics-default-extension";
import "@codingame/monaco-vscode-markdown-language-features-default-extension";
import "@codingame/monaco-vscode-markdown-math-default-extension";
import "@codingame/monaco-vscode-npm-default-extension";
import "@codingame/monaco-vscode-references-view-default-extension";
import "@codingame/monaco-vscode-search-result-default-extension";
import "@codingame/monaco-vscode-simple-browser-default-extension";
import "@codingame/monaco-vscode-theme-defaults-default-extension";
import "@codingame/monaco-vscode-theme-seti-default-extension";

const locale = new URLSearchParams(window.location.search).get("locale");
type LocaleLoaders = Partial<Record<string, () => Promise<void>>>;

class LocaleLoadError extends Schema.TaggedError<
  LocaleLoadError,
  { readonly brand: unique symbol }
>()("LocaleLoadError", {
  cause: Schema.Unknown,
}) {}

const localeLoader: LocaleLoaders = {
  cs: () => import("@codingame/monaco-vscode-language-pack-cs").then(() => undefined),
  de: () => import("@codingame/monaco-vscode-language-pack-de").then(() => undefined),
  es: () => import("@codingame/monaco-vscode-language-pack-es").then(() => undefined),
  fr: () => import("@codingame/monaco-vscode-language-pack-fr").then(() => undefined),
  it: () => import("@codingame/monaco-vscode-language-pack-it").then(() => undefined),
  ja: () => import("@codingame/monaco-vscode-language-pack-ja").then(() => undefined),
  ko: () => import("@codingame/monaco-vscode-language-pack-ko").then(() => undefined),
  pl: () => import("@codingame/monaco-vscode-language-pack-pl").then(() => undefined),
  "pt-br": () => import("@codingame/monaco-vscode-language-pack-pt-br").then(() => undefined),
  "qps-ploc": () => import("@codingame/monaco-vscode-language-pack-qps-ploc").then(() => undefined),
  ru: () => import("@codingame/monaco-vscode-language-pack-ru").then(() => undefined),
  tr: () => import("@codingame/monaco-vscode-language-pack-tr").then(() => undefined),
  "zh-hans": () => import("@codingame/monaco-vscode-language-pack-zh-hans").then(() => undefined),
  "zh-hant": () => import("@codingame/monaco-vscode-language-pack-zh-hant").then(() => undefined),
};

const loadLocale = Effect.suspend(() => {
  if (!locale) return Effect.void;
  const load = localeLoader[locale];
  return load
    ? Effect.tryPromise({ try: load, catch: (cause) => new LocaleLoadError({ cause }) })
    : Console.error(`Unknown locale ${locale}`);
});

const program = Effect.gen(function* () {
  // Vite disposes a module synchronously. Await the previous scope's
  // interruption here so registrations with the same VS Code ids cannot race
  // their replacements.
  const previousCleanup = import.meta.hot?.data.pluginCleanup as Promise<void> | undefined;
  if (previousCleanup) {
    yield* Effect.promise(() => previousCleanup);
  }
  (
    globalThis as typeof globalThis & { __postgresGardenHmrReloading?: boolean }
  ).__postgresGardenHmrReloading = false;

  yield* loadLocale;
  const root = document.getElementById("root");
  if (!root) return yield* Effect.die(new Error("Missing #root element"));

  const props = { route: parseRoute(window.location.href) };
  const page = Option.match(yield* takeServerState, {
    // A hot reload: the first boot took the server's state, and its nodes are gone.
    onNone: () => BrowserHost.mount(Shell, props, root),
    onSome: (state) => HtmlHydrate.hydrate(Shell, props, root, state),
  });
  return yield* Layer.launch(
    page.pipe(Layer.provide(WorkbenchHostBrowser), Layer.provide(ApiCaller.layer)),
  );
});

/**
 * The state `HtmlServer.document` embedded for the shell. Effect UI decodes
 * each entry with the components' own Schemas; this checks only its frame.
 */
const ServerState = Schema.fromJsonString(
  Schema.StructWithRest(
    Schema.Struct({
      "~deferred": Schema.optional(Schema.Array(Schema.String)),
      "~query": Schema.optional(Schema.Unknown),
      "~reported": Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
      "~static": Schema.optional(Schema.Boolean),
      "~key": Schema.optional(Schema.String),
    }),
    [Schema.Record(Schema.String, Schema.Unknown)],
  ),
);

/**
 * Reads the server's state and removes its script, so it is adopted once: it
 * describes the server's nodes, which the first boot replaces. A state that
 * does not decode is logged, and the shell mounts fresh.
 */
const takeServerState = Effect.suspend(() => {
  const script = document.getElementById("state");
  if (script === null) return Effect.succeedNone;
  script.remove();
  return Schema.decodeUnknownEffect(ServerState)(script.textContent).pipe(
    Effect.map(Option.some),
    Effect.catchTag("SchemaError", (error) =>
      Console.error("[Boot] The server's state did not decode:", error.message).pipe(
        Effect.as(Option.none()),
      ),
    ),
  );
});

const bootFiber = Effect.runFork(
  program.pipe(
    Effect.provide(TelemetryLive),
    Effect.scoped,
    Effect.tapCause((cause) => Console.error("[Boot] Fatal:", Cause.pretty(cause))),
  ),
);

if (import.meta.hot) {
  // Make this a boundary for the Vite plugin below. The next instance waits for
  // this promise before it creates any replacement registrations.
  import.meta.hot.accept();
  import.meta.hot.dispose((data) => {
    (
      globalThis as typeof globalThis & { __postgresGardenHmrReloading?: boolean }
    ).__postgresGardenHmrReloading = true;
    data.pluginCleanup = Effect.runPromise(Fiber.interrupt(bootFiber));
  });
}
