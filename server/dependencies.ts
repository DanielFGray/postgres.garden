import { ApiPool, OwnerPool } from "@danielfgray/stompbox/visitor";
import { Duration, Effect, Layer, Schedule, Schema as S } from "effect";
import { Redis } from "effect/persistence/Redis";

/** A service the server cannot work without did not answer. */
export class DependencyUnavailable extends S.TaggedError<
  DependencyUnavailable,
  { readonly brand: unique symbol }
>()("DependencyUnavailable", {
  dependency: S.String,
  cause: S.Defect(),
}) {
  override get message() {
    return `${this.dependency} did not answer`;
  }
}

/**
 * Retries `effect` until `dependency` answers, for about 78 s, and then fails
 * with DependencyUnavailable. Every hard dependency (both Postgres pools in
 * server/database.ts, and Valkey here) waits this way while its layer is built. The
 * server builds them before its listener and its worker (`ServerLive` in
 * server/runtime.ts), so while one is down the port stays closed, the deploy's
 * health check fails, and the platform keeps the old release.
 */
export const waitFor =
  (dependency: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapError(() => Effect.logInfo(`Waiting for ${dependency}`)),
      Effect.retry(retrySchedule()),
      Effect.mapError((cause) => new DependencyUnavailable({ dependency, cause })),
    );

/**
 * Builds once both Postgres pools answer a query (`waitFor`): the owner pool
 * (`DATABASE_URL`) and the API login (`AUTH_DATABASE_URL`). The pools open no
 * connection until their first query, so this is what keeps the port closed
 * while Postgres is down.
 */
export const OwnerPoolReady = Layer.effectDiscard(
  OwnerPool.use((sql) => sql`select 1`).pipe(
    waitFor("postgres (DATABASE_URL)"),
    Effect.withTracerEnabled(false),
  ),
);

export const ApiPoolReady = Layer.effectDiscard(
  ApiPool.use((sql) => sql`select 1`).pipe(
    waitFor("postgres (AUTH_DATABASE_URL)"),
    Effect.withTracerEnabled(false),
  ),
);

export const PostgresReady = Layer.mergeAll(OwnerPoolReady, ApiPoolReady);

/**
 * Builds once Valkey answers a PING (`waitFor`).
 *
 * The retries go to one client. Bun's client opens its connection on first
 * use, and with its offline queue off that first command fails while the
 * connection opens; the PING here is that command, so no request meets it.
 */
export const ValkeyReady = Layer.effectDiscard(
  Redis.use((redis) => redis.send("PING")).pipe(
    waitFor("valkey"),
    Effect.andThen(Effect.log("Valkey is ready")),
    Effect.withSpan("server.waitForValkey"),
  ),
);

/** Exponential backoff from 100 ms, capped at 5 s between attempts, 20 retries. */
function retrySchedule() {
  return Schedule.max([
    Schedule.min([
      Schedule.exponential(Duration.millis(100)),
      Schedule.spaced(Duration.seconds(5)),
    ]),
    Schedule.recurs(20),
  ]);
}
