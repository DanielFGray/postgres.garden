import { expect, it } from "@effect/vitest";
import { type Context, Effect, Layer } from "effect";
import { OwnerPool } from "@danielfgray/stompbox/visitor";

import { DatabaseLive } from "./database.js";

/**
 * A service that names `OwnerPool.layer` must get the pool `DatabaseLive`
 * built, not a second pool: the second would bypass the readiness check and the
 * tracing configuration, and the app would open twice the connections.
 *
 * The app graph builds `DatabaseLive` first (`AppLayer` provides it with
 * `provideMerge`), then builds each service that provides its own dependencies,
 * so the test does the same.
 */
it.live("a service's OwnerPool.layer is the pool DatabaseLive builds", () =>
  Effect.gen(function* () {
    const captured: Array<Context.Service.Shape<typeof OwnerPool>> = [];
    const probe = Layer.effectDiscard(
      OwnerPool.use((pool) => Effect.sync(() => captured.push(pool))),
    ).pipe(Layer.provide(OwnerPool.layer));

    const context = yield* Layer.build(probe.pipe(Layer.provideMerge(DatabaseLive)));
    const used = yield* OwnerPool.use((pool) => Effect.sync(() => pool)).pipe(
      Effect.provide(context),
    );
    expect(captured[0]).toBe(used);
  }).pipe(Effect.scoped),
);
