import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { RouteInfoSchema } from "../shared/routes";
import { LoadPage } from "./pageState";
import { WorkbenchElement, WorkbenchHost } from "./workbenchHost";

/**
 * How the page's load ended. The server reads it from the Model to pick the
 * response status, since `renderToHtml` itself never fails.
 */
const PageStatus = Schema.Literals(["loading", "ready", "notFound", "failed"]);

const ShellMessage = UiSchema.TaggedEnum({ Settled: { status: PageStatus } });

/**
 * The page around the workbench: it loads the page state for the route, then
 * renders the workbench with it, or an error page when the load fails. The
 * workbench is a feature, so the server renders this without loading VS Code.
 */
const ShellNoDeps = Html.component({
  name: "Shell",
  props: Schema.Struct({ route: Schema.NullOr(RouteInfoSchema) }),
  model: Schema.Struct({ status: PageStatus }),
  message: ShellMessage,
  queries: {
    page: {
      query: LoadPage,
      args: ({ props }) => ({ route: props.route }),
      onChange: (result) =>
        ShellMessage.Settled({
          status: AsyncResult.match(result, {
            onInitial: () => "loading",
            onSuccess: () => "ready",
            onFailure: (failure) =>
              Option.exists(AsyncResult.error(failure), (error) => error._tag === "NotFound")
                ? "notFound"
                : "failed",
          }),
        }),
    },
  },
}).make({
  init: () => ({ status: "loading" }),
  update: ($, message) =>
    ShellMessage.match(message, { Settled: ({ status }) => $.evolve({ status }) }),
  view: (h, model) =>
    AsyncResult.match(h.queries.page, {
      // The container holds the place while the page loads, so the layout
      // does not move when the workbench arrives.
      onInitial: () => WorkbenchElement(h),
      onSuccess: ({ value: page }) =>
        WorkbenchHost.render(h, { props: { page }, fallback: () => WorkbenchElement(h) }),
      onFailure: () =>
        h.main
          .attr("role", "alert")
          .children(
            h.h1(model.status === "notFound" ? "Not found" : "Something went wrong"),
            h.p(
              model.status === "notFound"
                ? "This playground does not exist, or you may not open it."
                : "The page could not load. Try again in a moment.",
            ),
            h.a.attr("href", "/").children("Open a new playground"),
          ),
    }),
});

export const Shell = ShellNoDeps.pipe(Component.provide(LoadPage.layer));
