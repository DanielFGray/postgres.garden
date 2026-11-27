import { HtmlServer } from "@effect/ui/html";
import { Context, Duration, Effect, Layer, Match, Schema as S } from "effect";
import { HttpClient, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ApiCaller } from "../src/httpapi-client.js";
import { parseRoute } from "../src/shared/routes.js";
import { Shell } from "../src/shell/Shell.js";
import { WorkbenchHostServer } from "../src/shell/workbenchHost.js";
import { InProcessApi } from "./inProcessApi.js";
import { InProcessOrigin } from "./loopback.js";

/**
 * Renders the browser app's shell for the request in progress. The shell
 * reads the page state through the in-process API as the visitor, so the
 * render sees what the visitor's browser would.
 *
 * The response status is how that read ended: a route that names no readable
 * playground is a 404, and any other failure a 500, each with the error page
 * the shell rendered. A read that outlasts the render's budget is served as
 * the loading shell with a 200, and the browser finishes it.
 */
export class PageRender extends Context.Service<PageRender>()("postgres-garden/pageRender", {
  make: Effect.gen(function* () {
    const inProcess = yield* InProcessApi;

    /** `template` (an `index.html` with Effect UI's markers) with the shell rendered in. */
    const render = Effect.fn("PageRender.render")(function* (template: string) {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const rendered = yield* HtmlServer.renderToHtml(
        Shell,
        { route: parseRoute(pathnameOf(request)) },
        { budget: yield* PageRenderBudget },
      ).pipe(
        Effect.provide([
          WorkbenchHostServer,
          ApiCaller.layerTransport({
            baseUrl: InProcessOrigin,
            feature: "page",
            transport: Layer.succeed(HttpClient.HttpClient, inProcess.asVisitor(request)),
          }),
        ]),
      );
      const html = yield* Effect.try({
        try: () => HtmlServer.document(template, rendered),
        catch: (cause) => new PageError({ message: String(cause) }),
      });
      return HttpServerResponse.html(html).pipe(
        HttpServerResponse.setStatus(statusOf(rendered.model?.status)),
      );
    });

    return { render };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(InProcessApi.layer));
}

/**
 * How long a render waits for the page state before it serves the loading
 * shell. A warm read takes tens of milliseconds, so the default leaves room
 * for a cold pool or a slow query.
 */
export class PageRenderBudget extends Context.Reference<Duration.Duration>(
  "postgres-garden/pageRender/PageRenderBudget",
  { defaultValue: () => Duration.millis(500) },
) {}

export class PageError extends S.TaggedError<PageError, { readonly brand: unique symbol }>()(
  "PageError",
  { message: S.String },
) {}

export const pathnameOf = (request: HttpServerRequest.HttpServerRequest) =>
  new URL(request.url, "http://localhost").pathname;

/** A root that failed to render has no Model, and is a 500 too. */
const statusOf = Match.type<"loading" | "ready" | "notFound" | "failed" | undefined>().pipe(
  Match.when("notFound", () => 404),
  Match.whenOr("failed", undefined, () => 500),
  Match.orElse(() => 200),
);
