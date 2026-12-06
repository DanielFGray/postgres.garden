import { BunServices } from "@effect/platform-bun";
import { Features } from "@danielfgray/stompbox/delivery";
import { ApiPool, ownerDb, OwnerPool, Visitor } from "@danielfgray/stompbox/visitor";
import { Effect, Layer } from "effect";

import { PostgresReady } from "./dependencies.js";
import type { DB } from "../generated/db.js";

export type {
  DB,
  AppPublicUsers as User,
  AppPublicOrganizations as Organization,
  AppPublicPlaygrounds as Playground,
  AppPublicPlaygroundCommits as Commit,
} from "../generated/db.js";

/** The tables the visitor role reaches: `app_public` only. */
export type PublicDB = Pick<DB, Extract<keyof DB, `app_public.${string}`>>;

/**
 * The unbound owner-role runner. Its methods require `OwnerPool`, so it suits
 * a caller that already carries the pool (tests). A service binds the pool in
 * `make` with stompbox `runnerOn` instead, and its methods require no pool.
 */
export type Queries<Tables> = ReturnType<typeof ownerDb<Tables>>;

/**
 * Builds `layer` with tracing off for its whole construction. A Postgres pool
 * captures the tracer context of the fiber that builds it, and every connection
 * it opens later creates its root `sql.connect` span under that context. A pool
 * built under the server's tracer would therefore trace a fresh connection
 * opened while serving `/healthz`, which must not be traced. Disabling tracing
 * on the build covers connections opened during readiness and later requests.
 *
 * `fromBuildMemo` keeps the layer in the caller's memoization map, so a service
 * that provides the same pool layer by name shares this instance rather than
 * opening a second pool.
 */
const untraced = <A, E, R>(layer: Layer.Layer<A, E, R>): Layer.Layer<A, E, R> =>
  Layer.fromBuildMemo((memoMap, scope) =>
    Layer.buildWithMemoMap(layer, memoMap, scope).pipe(Effect.withTracerEnabled(false)),
  );

/**
 * Both Postgres pools, the request runner, and nothing else. Building it waits
 * for Postgres and checks the role contract (Visitor.layer), so a server whose
 * pool URL or roles are wrong does not start.
 *
 * The app migrates with graphile-migrate, so it declares no stompbox delivery
 * features; the startup version check has nothing to compare.
 */
export const DatabaseLive = Visitor.layer.pipe(
  Layer.provideMerge(
    PostgresReady.pipe(
      Layer.provideMerge(Layer.mergeAll(untraced(ApiPool.layer), untraced(OwnerPool.layer))),
    ),
  ),
  Layer.provide(Layer.succeed(Features, [])),
  // `Visitor.layer`'s feature-version check can read migration files, so its
  // type requires FileSystem and Path. The app declares no stompbox features
  // (it migrates with graphile-migrate), but the layer still needs them to build.
  Layer.provide(BunServices.layer),
);
