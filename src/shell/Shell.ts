import { Html } from "@effect/ui/html";
import { Schema } from "effect";
import { PageStateSchema } from "../shared/dehydrate";
import { BootWorkbench } from "./bootWorkbench";

/**
 * The page around the workbench. It renders the one element VS Code fills,
 * and boots VS Code into it.
 */
export const Shell = Html.component({
  name: "Shell",
  props: Schema.Struct({ page: PageStateSchema }),
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div
      .id("workbench-container")
      .attr("style", "height: 100vh")
      .onMount(BootWorkbench({ page: h.props.page })),
});
