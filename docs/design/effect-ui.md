# The Effect UI shell

The browser app's root is an Effect UI component, `Shell`. The server renders
it into `index.html`; the browser hydrates the server's nodes and boots VS Code
inside them. This file describes how a page is served and booted, and records
what the spike found about Effect UI. Effect UI (`@effect/ui`) is pinned to a
pkg.pr.new build and every API it exports is `@stability experimental`, so
`tsconfig.json` allows it by name (`allowedExperimentalApis`).

## How a page is served

1. `server/pages.ts` answers every non-API GET with `index.html`: from `dist/`
   in production, through Vite's `transformIndexHtml` in development.
2. `PageRender.render` (`server/pageRender.ts`) parses the route from the URL
   path and renders `Shell` with `HtmlServer.renderToHtml`.
3. The shell's one query, `LoadPage` (`src/shell/pageState.ts`), reads the page
   state through the typed API client, `ApiCaller`: `users.me`, and for a
   playground or commit route, `playgroundByHash` and `getCommit`.
4. On the server, `ApiCaller`'s transport is `InProcessApi`
   (`server/inProcessApi.ts`): the HttpApi answered in this process with the
   visitor's cookie and the trusted proxy's address header. A read takes the
   same session check, rate limits and row-level security as the browser's.
5. `HtmlServer.document` fills `<!--app-html-->` and adds the hydration state
   as `<script type="application/json" id="state">`.
6. The status comes from the shell's Model, because `renderToHtml` never fails:

   | Page state read        | Status | Body                         |
   | ---------------------- | ------ | ---------------------------- |
   | succeeded              | 200    | the workbench container      |
   | outlasted the budget   | 200    | the container; browser reads |
   | `NotFound`             | 404    | the error page               |
   | any other API error    | 500    | the error page               |
   | root failed (no Model) | 500    | whatever rendered            |

   A transport failure or an answer that does not decode is a defect, not an
   API error, so it fails the root.

The workbench is a `Feature.Service`, `WorkbenchHost`. The server provides
`WorkbenchHostServer`, which renders only the container `div`; the browser
provides `WorkbenchHostBrowser`, which boots VS Code. So the server's import
graph from `Shell` holds no VS Code or Monaco module.

## How the browser boots

`src/loader.tsx` reads `#state`, decodes its frame with a Schema, removes the
script, and hydrates `Shell` with the same props as the server
(`parseRoute(location.href)`). The props must match, because the query's
key comes from them. `parseRoute` reads only the path, so the server's
path and the browser's full URL give the same route, with or without a query
string or hash. The container carries the `BootWorkbench` Mount
(`src/shell/bootWorkbench.ts`), which builds every plugin Layer in the Mount's
Scope with the page state provided as `InitialPage`.

A hot reload of a plugin module interrupts the boot fiber, waits for it, and
boots again. The state script is gone by then, so the second boot mounts
`Shell` fresh and `LoadPage` reads the page state from the API. VS Code starts
once per page: `Workbench` keeps its element for the next Mount.

## What the spike found

### A Mount may require services and build Layers

A Mount body is `Effect<A, never, R>`, and its requirements join those of the
component that renders it. Its Scope belongs to the element: it closes when the
element goes, not when the body returns. So `Layer.build(pluginLayers)` in the
body keeps every registration alive for the element's life, and closing the
element runs their finalizers. The error channel is `never`: the body reports
a failed plugin and returns `Component.noop`, so the rest of the page stays
usable. Effect UI leaves the children VS Code adds to the element alone.

### A Mount starts after adoption

The server runs no Mount. In the browser, hydration adopts the server's nodes
and then starts the Mount on the adopted node. A probe tagged the
`#workbench-container` node the HTML parser made; after boot, the live
container was that node, and Effect UI logged no mismatch. After a budget miss
the node is new, because the view changes from the loading container to the
workbench feature when the read settles.

### The root survives a hot reload

Interrupting the boot fiber closes the root. `Mount.stop` forks the Scope
close, but the tree owns that fiber, and the root's close awaits every owned
fiber (`awaitOwned` in Effect UI's `internal/runtime.ts`). A probe with a
two-second finalizer saw it end before the next boot started, on each of two
reloads. The marked workbench element survived three reloads with no page
load, and the status bar kept its 11 items.

### The page state fits the budget

The render budget is `PageRenderBudget`, a `Context.Reference` with a 500 ms
default. Warm renders on the dev server took 7–15 ms for a route with no
commit, 10–15 ms for a missing playground, and 25–40 ms for a playground with
its head commit. The production build answered in 15–60 ms. The first
requests after a dev server start took up to 13 s while Vite and the pools
warmed up, so those miss the budget. A budget miss is
a 200 with the loading Model; the browser hydrates it, reads the page state
through the API, and boots with the same files open.

After a hydrated boot, the browser makes no page-state call: it opened the
playground's file with one API call (the commit list), the same as before the
shell.

## Open

- `@effect/ui` is not on npm. The migration waits for it.
- `LoadPage` is one query, not one per value: the status needs one result, and
  the workbench needs the user and the commit together.
