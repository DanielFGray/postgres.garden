# The Effect UI shell

The browser app's root is an Effect UI component, `Shell`. The server renders
it into `index.html`; the browser hydrates the server's nodes and boots VS Code
inside them. This file describes how a page is served and booted, and records
what the spike found about Effect UI. Effect UI ships inside `effect` (4.2.0)
as `effect/ui`, and every API it exports is `@stability unstable`.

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

## The plan diagram: d3 in a Mount

The EXPLAIN plan diagram is the hardest fit for Effect UI in this app: a
large SVG tree that the visitor pans and zooms. The spike in
`src/spikes/planDiagram/` draws a synthetic 200-node plan. Serve it with
`bun src/spikes/planDiagram/index.html`.

### How it is split

- `view` runs the d3-flextree layout and builds each edge with `d3.path`.
  Both are pure, so they run on every view run.
- The `ZoomViewport` Mount on the `<svg>` attaches `d3.zoom`. d3 writes the
  zoom transform to the viewport `<g>` itself, so a wheel or drag event runs
  neither `update` nor `view`.
- Only discrete camera requests are Messages: "fit" and "center on a node".
  The Model holds the last request with a sequence number, so a second
  request for the same target still moves the camera. `view` gives the Mount
  the layout values the request needs (the tree's extent, the node's
  position), because the layout runs in `view` and not in `update`. The
  Mount's `changes` stream emits only when its args change. Its first value
  places the camera at once, and each later value animates there.

### What it found

Measured in Chromium:

- **A pan does not re-run the view.** A drag of 20 steps and 10 wheel steps
  moved the transform with 0 view runs and 0 `update` calls.
- **A render keeps the camera.** Selecting a node ran `update` and `view`
  once each, and the transform d3 wrote was unchanged. Effect UI patches only
  the attributes the view sets, so the view must never set `transform` on the
  viewport `<g>`.
- **A Mount gives enough control.** The Mount owns the zoom behavior for the
  element's life, and its Scope release removes it. Fit and center worked;
  a centered node ended within 1 px of the svg's center.
- **Removal leaves nothing behind.** The diagram was removed in the middle of
  a camera transition. The removed svg then had no listeners (d3 had added
  `mousedown` and `wheel`), no `__on` and no running transition. The page's
  own window and document listeners were the same as at load.
- **A selection fits in a frame.** A click on a node, with a full layout of
  200 nodes in `view`, reached the next frame in about 16.6 ms, one frame at
  60 Hz.

Two things the code must do by hand:

- The Mount gets only its own node, so it finds the viewport `<g>` with
  `querySelector`. A missing group is a defect.
- `d3.zoom` zooms in on a double click. The diagram uses a double click to
  center a node, so the Mount removes d3's `dblclick.zoom` listener.

## The auth panel

The auth panel is the first webview port, on this branch. Its five Solid
surfaces (the panel and four forms, plus a status view) became Effect UI
components under `src/features/auth-panel/webview/`.

### How it is shaped

- The parent `AuthPanel` owns which view is open and the GitHub error in its
  Model. Each form is a child component; switching views unmounts the child,
  so its form state resets the way the Solid version's did. Children answer
  through `events`; the parent runs the host-post Commands.
- The host's messages arrive through a Subscription whose stream is
  `BrowserStream.fromEventListenerWindow("message")`. Effect UI owns the
  listener for the subscription's life, and the per-request reply listeners of
  the relay transport remove themselves when a reply lands, a call times out,
  or its fiber is interrupted. There is no listener left to a layer's lifetime.
- The deep-link token is parent state from the host's `init-view` message,
  passed down as a prop. The Solid version's module-level `setResetToken` and
  `triggerVerification` flags are gone; a child always mounts with its token.
- The five forms are controlled: drafts live in the Model and each field has
  an `input` handler. This is what the test story wants (below), and it let
  the submit payload read the fields as before.
- `notifyAuthComplete` after a `github-complete` is preserved: the panel
  echoes the username back to the host, which is what the provider acts on.

### What the port found

- **A union Model is a bad fit for several forms in one component.** A union
  Model has no `$.evolve`, and a handler that runs a Command must wrap the
  match in `$.set`. One component per form keeps every Model a struct.
- **`Scene` tests cannot see child DOM.** A parent's scene renders each child
  as a `_tag: "Child"` placeholder, so parent scenes assert on the parent's
  own attributes (`data-pw-view`) and drive children with `childEmit`. The
  child's own DOM is a Play concern: `HtmlPlay` runs a real host where
  children mount fully, and it runs subscriptions too.
- **`HtmlPlay` needs a DOM.** `TestHost` is structural, but the component's
  subscriptions run in a Play, and ours reads the window. The Play test file
  opts into `happy-dom` with a per-file environment; no other test needs it.
  `HtmlScene` needs no DOM at all.
- **Scenes do not run subscriptions.** The host-message handling
  (`init-view`, GitHub results) is Story-tested by sending the same messages
  `update` receives from the subscription. The deep-link flow through a real
  window event is a Play test instead.
- **Labels need association.** The Solid markup had bare `<label>`s;
  `HtmlLocator.label` requires `for`/`id` (or `aria-label`). The port adds
  proper label association, which the role-based locators need.
- **`data-pw` hooks carry over unchanged** through `.attr("data-pw", ...)`,
  and `Locator.attr` finds them; all 63 selectors in the Playwright suite
  work as they were.
- **Command success is per-consumer.** A Command's `success` must be the
  consuming component's message type, so each API call Command lives beside
  its form and maps the typed failure into a `Failed` message. Commands whose
  result no component consumes (the posts to the host) are silent and issued
  through `Command.asNoop`.
- **`h.isRunning(command)` replaces the `submitting` flag.** The button's
  disabled state and busy label read the instance's own run; no Model field
  holds it.

### Bundle size

The auth panel's bundle, minified with esbuild and gzipped, on this branch:

|           | minified | gzip   |
| --------- | -------- | ------ |
| Solid     | 12.7 kB  | 3.3 kB |
| Effect UI | 136 kB   | 47 kB  |

The Effect UI runtime costs about 14× gzipped for a small panel. A webview
loads it once per panel.

### Could Scene tests replace any Playwright auth test?

The five form scenes cover what the Playwright auth tests assert inside the
panel: the view a form opens on, the error text per failure, the busy state,
and each Command's arguments. What a Scene cannot reach is the wiring: that a
click in the browser sends the event, that the relay carries the session
cookie through the host, and the status item outside the panel. The one Play
test with a fake channel reaches the relay end to end and could replace the
Playwright register/login/reset tests if a browser were never involved, but
it cannot assert VS Code's frame (the panel in an iframe, the status bar). So:
the form-level Playwright tests could shrink to one smoke test that opens the
panel and signs in; the rest of the auth coverage moves into Scene and Play
tests that run in seconds.

### Open

- Webviews have no OpenTelemetry exporter, so the Commands' spans
  (`Effect.withSpan` in `ApiCaller.call`, carried on the relayed request as
  `traceparent`) go nowhere yet. Wiring a webview telemetry bootstrap is its
  own task after adoption.

### The account settings

The second webview port, on this branch. Its parent and five sections
(profile, emails, security, linked accounts, danger zone) are Effect UI
components. Every webview boots through `launchWebview`
(`src/features/webview/launchWebview.ts`), which provides one `HostChannel`
service and the relayed `ApiCaller`. A command that posts to the host builds
its `post` with `hostPoster(<feature's message union>)` from
`src/features/webview/bridge.ts`, so the encode stays typed by the feature's
own messages without a bridge service per feature. A panel receives the
host's messages the same way: its Subscription reads `listenToHost(<the
feature's host message union>)`, which decodes what arrives on `HostChannel`
and drops the rest, so a test sends host messages through a fake channel.

A webview tells its host it is ready only once it listens: `listenToHost`
attaches its listener, then posts the shared `WebviewInitialized`
(`src/features/webview/webviewProtocol.ts`). A host sends its first message
in answer to that, so the answer cannot arrive before the listener does. A
webview listens with one `listenToHost` for its whole life, because each
start announces again.

What the port added to the auth panel's findings:

- **Queries replace the Solid resource.** Each section declares its read
  (`LoadProfile`, `LoadEmails`, `LoadPasswordStatus`, `LoadAccounts`) in the
  component's `queries`, and the view matches the `AsyncResult`: loading copy,
  the failure with a Retry, the section. A Retry issues a silent Command whose
  `invalidates` names the query — there is no view-level refetch.
- **A form's Model holds only the visitor's edits.** Each field shows its
  edit, or the loaded value when it has none, so no refetch can overwrite
  what the visitor typed. Copying a read into the Model through the query's
  `onChange` does overwrite it: a refetch first emits its cached Success with
  `waiting: true`, and `onChange` fires on that.
- **A mutation Command declares `invalidates: () => [Query]`**, which replaces
  the Solid `refresh(emails)` calls. Invalidation applies on every exit of the
  run, failures included. When the endpoint answers with the new value, as
  the profile save does, the Command `writes` it into the query instead
  (`LoadProfile.set({}, profile)`), and its success clears the edits.
- **Per-row busy state groups on the row's id**: a Command declares
  `group: ["emailId"]` and the view asks `h.isRunning(MakePrimary, { emailId })`,
  so one row's run disables only that row.
- **Scenes settle queries with `.loaded` / `.loadFailed`**, which also drives
  the query's `onChange`. `.loaded(name, value, { waiting: true })` is a
  refetch in flight. A scene does not apply a Command's `writes`; a test
  follows the `resolve` with the `.loaded` the runtime would store.
- **`TestHost.settle` drains the runtime in a Play test.** After a window
  event or a relay round-trip, a settle flushes the subscription's decode, the
  child's mount, the query fetch and the re-render; yields do not.
- **Effect v4 `Schema` rejects excess keys on unknown decode.** A test fake
  decoding a relayed request body must name every field or decode through
  `Schema.fromJsonString(S.Unknown)` first.

The e2e suite passes unchanged; the account's `data-pw` hooks carried over.

### Solid is gone

The 2026-11-28 adoption decision removed Solid from the app. Every webview
(panels, views, the notebook result renderer) is an Effect UI component, the
loader boots an Effect UI shell, and the Solid runtime is out of
`package.json` and every Vite config. The ERD viewer, which never had a
framework, is an Effect UI component too; pev2 stays Vue inside its Effect UI
host.

What the last four ports added:

- **A query's own `debounce` replaces hand-rolled fibers.** The playground
  list's search commits as the visitor types: `args` reads the live input and
  `debounce: "300 millis"` owns the timing. The Solid version kept a debounce
  fiber and a committed-query signal by hand.
- **A Mount owns imperative libraries** (the d3 spike's pattern). The
  notebook's pev2 Vue app and the table's column-resize drag each live in a
  Mount: acquire-release for the element's life, Scope release unmounts the
  app and drops the listeners. A Mount's inline-style writes survive
  re-renders, which is what lets the resize drag write widths without the
  Model owning them.
- **A state that swaps an element must key it.** The ERD viewer shows a
  loading line, the diagram or an error, each a `div`. Unkeyed, the patcher
  reused the diagram's `div` for the error and kept the svg its Mount had put
  in it, so the error text landed under the diagram. Keys make each state its
  own element, and removing the diagram's element stops its Mount.
- **`Component.lazy` keeps code-splitting.** pev2 loads when a plan first
  renders, as the Solid `lazy` did.
- **Each output of the notebook renderer mounts into its own Scope.** The
  activation function keeps one boot fiber per output id and interrupts it on
  `disposeOutputItem`, so a discarded output tears down its component, its
  subscriptions and its Vue app.
- **`<select>` renders its `<option>` children** — options placed as siblings
  render nothing, which the feedback e2e caught.

### pev2 is at upstream-master parity

The vendored pev2 (dalibo/pev2 fork, pointer `b293d4d`) is now semantically at
upstream master 1.25.0 for both halves of the split. The parser
(`pev2/parse/`) parses the Planning block (buffers, memory, I/O), the
Serialization block, hash buckets/batches (Hash-node and standalone HashAgg
shapes), Memoize cache info, grouping sets, disabled nodes, and the parser
defaults (never-executed time=0, Async Capable, Alias, Parallel Aware). The
renderer (`pev2/components/`) gained the upstream UI: BuffersDetail,
BucketsDetail, SortDetail, DisabledBadge, Approximative, IoTable over
PlanningIoTimingsRow, the planning-details dropdown and Serialization section
in PlanStats, the unaccounted-time warning, upstream node naming (strategy /
Async / Partial Mode / Nested-Loop join type), and the replaced-plan
zoom-fit fix. `_.template` is gone (it compiled via `new Function` and threw
under the webview CSP), `list()` escapes its items, and the estimate arrows
are unicode because font-awesome never loads in the webview. Porting rule:
port upstream fixes onto the fork; the fork is not a pristine checkout (tippy
`appendTo: "parent"` keeps tooltips inside the shadow root, plan version reads
`1.20.1-pev2-pg`).

## Open

- `LoadPage` is one query, not one per value: the status needs one result, and
  the workbench needs the user and the commit together.
