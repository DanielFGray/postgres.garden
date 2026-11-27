import { Config, Context, Effect, Layer, Option } from "effect";
import {
  Headers,
  HttpClient,
  HttpClientRequest,
  HttpRouter,
  HttpServer,
  type HttpServerRequest,
} from "effect/http";
import type { RateLimitMiddleware } from "../shared/api/rateLimit.js";
import { HttpApiLive } from "./httpApiLive.js";
import { loopbackClient } from "./loopback.js";
import type { AppLayer } from "./runtime.js";

/**
 * The API, answered in this process, for server code that reads it as the
 * visitor of the request it serves: a page render. A request still takes the
 * real path (encoding, session cookie, the visitor-role switch, rate limits,
 * error decoding); only the socket is skipped.
 *
 * It is a service of its own, not the `HttpClient` tag, because other server
 * code uses `HttpClient` to reach the outside world (GitHub).
 *
 * The handler takes the app's services from the context this layer is built
 * in, so a request and its in-process calls read the same Postgres pools.
 */
export class InProcessApi extends Context.Service<InProcessApi>()("postgres-garden/inProcessApi", {
  make: Effect.gen(function* () {
    // toWebHandler builds the handler layer in its own runtime, which would
    // read configuration from the process environment. The caller's context,
    // its ConfigProvider included, makes the handler read what the services do.
    const context = yield* Effect.context<Layer.Success<typeof AppLayer> | RateLimitMiddleware>();
    // HttpServer.layerServices answers the router's own needs without a listener.
    const web = HttpRouter.toWebHandler(
      HttpApiLive.pipe(
        // Merged, not only provided: a route's per-request requirements are met
        // only by services the handler layer outputs.
        Layer.provideMerge(Layer.succeedContext(context)),
        Layer.provide(HttpServer.layerServices),
      ),
      { disableLogger: true },
    );
    yield* Effect.addFinalizer(() => Effect.promise(() => web.dispose()));
    const client = loopbackClient(web.handler);
    // A loopback request has no socket, so the rate limits would count every
    // visitor as one caller unless the proxy's address header goes along.
    const trustedHeader = yield* Config.option(Config.String("TRUSTED_PROXY_HEADER"));
    const forwarded = ["cookie", ...Option.toArray(trustedHeader)];

    /**
     * A client whose calls carry the visitor's session cookie and address. The
     * page reads the API and never signs in or out, so the API sets no cookie
     * that would have to reach the browser.
     */
    const asVisitor = (request: HttpServerRequest.HttpServerRequest) => {
      const headers = Headers.fromInput(
        forwarded.flatMap((name) =>
          Option.toArray(
            Option.map(Headers.get(request.headers, name), (value) => [name, value] as const),
          ),
        ),
      );
      return HttpClient.mapRequest(client, HttpClientRequest.setHeaders(headers));
    };

    return { asVisitor };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
