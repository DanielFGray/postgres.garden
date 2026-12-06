import { Effect } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

/**
 * Where an in-process client addresses its requests. The name must be absolute
 * so a `Request` can be built from it; nothing dials it.
 */
export const InProcessOrigin = "https://api.internal";

/**
 * An `HttpClient` that answers each request with `handler` in this process: no
 * socket and no fetch, but the whole request and response round trip, so
 * encoding, middleware and error decoding behave as they do over the wire.
 *
 * `handler` is an app's web handler, such as the one `HttpRouter.toWebHandler`
 * returns.
 */
export const loopbackClient = (handler: (request: Request) => Promise<Response>) =>
  HttpClient.make((request) =>
    Effect.gen(function* () {
      const webRequest = yield* HttpClientRequest.toWeb(request);
      const response = yield* Effect.promise(() => handler(webRequest));
      return HttpClientResponse.fromWeb(request, response);
    }).pipe(Effect.orDie),
  );
