import { Feature } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Schema } from "effect";
import { PageStateSchema } from "./pageState";

const WorkbenchHostProps = Schema.Struct({ page: PageStateSchema });

/**
 * Where the workbench lives in the page. The shell renders it by contract, so
 * the server can render the shell without loading VS Code: the server
 * provides `WorkbenchHostServer`, and the browser provides the
 * implementation that boots VS Code (`./bootWorkbench.ts`).
 */
export class WorkbenchHost extends Feature.Service<WorkbenchHost>()("WorkbenchHost", {
  props: WorkbenchHostProps,
}) {}

/** The element VS Code fills. Both implementations render it the same way, so the browser adopts the server's node. */
export const WorkbenchElement = <M>(h: Html.H<M>) =>
  h.div.id("workbench-container").attr("style", "height: 100vh");

/** The server's workbench: its empty container. */
const ServerWorkbench = Html.component({
  name: "ServerWorkbench",
  props: WorkbenchHostProps,
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => WorkbenchElement(h),
});

export const WorkbenchHostServer = WorkbenchHost.toLayer(ServerWorkbench);
