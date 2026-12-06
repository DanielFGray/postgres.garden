import { Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { PgGardenApi } from "../shared/httpApi.js";
import { AuthApiGroupLive } from "./api/auth.js";
import { FeedbackApiGroupLive } from "./api/feedback.js";
import { PlaygroundsApiGroupLive } from "./api/playgrounds.js";
import { UsersApiGroupLive } from "./api/users.js";
import { WebhooksApiGroupLive } from "./api/webhooks.js";
import { FailureBoundaryLive } from "./failureBoundary.js";
import { SessionMiddlewareLive } from "./services/sessionMiddleware.js";

/**
 * The HttpApi's routes with their middleware. The listener serves them
 * (`server/runtime.ts`), and the in-process client answers with them
 * (`server/inProcessApi.ts`). They need the app's services
 * (`AppLayer`) and the `RateLimitMiddleware`.
 */
export const HttpApiLive = HttpApiBuilder.layer(PgGardenApi).pipe(
  Layer.provide(AuthApiGroupLive),
  Layer.provide(UsersApiGroupLive),
  Layer.provide(PlaygroundsApiGroupLive),
  Layer.provide(WebhooksApiGroupLive),
  Layer.provide(FeedbackApiGroupLive),
  Layer.provide(SessionMiddlewareLive),
  Layer.provide(FailureBoundaryLive),
);
