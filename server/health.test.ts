import { expect, it, suite } from "@effect/vitest";
import { PgClient } from "@effect/sql-pg";
import { type Config, ConfigProvider, Effect, Layer, Redacted, Schema } from "effect";
import * as Reactivity from "effect/reactivity/Reactivity";
import { HttpClientRequest } from "effect/http";
import { Redis, RedisError, make as makeRedis } from "effect/persistence/Redis";
import type { SqlError } from "effect/sql/SqlError";

import { Worker } from "../worker/worker.js";
import { ApiPool, OwnerPool } from "@danielfgray/stompbox/visitor";
import type { DependencyUnavailable } from "./dependencies.js";
import { HealthLive } from "./health.js";
import { TestValkeyLive } from "./test/valkey.js";
import { requestProbe } from "./test/probeServer.js";

const workerRunning = (isRunning: boolean) =>
  Layer.succeed(Worker, Worker.of({ isRunning: Effect.succeed(isRunning) }));

/** An auth pool aimed at a port nothing listens on, so every query fails. */
const AuthDatabaseDown = Layer.effect(
  ApiPool,
  // A new session emits a root `sql.connect` span under the tracer state
  // captured at build. This pool must not open one while the probe is served,
  // so it is built untraced like the server's readiness check.
  PgClient.make({ url: Redacted.make("postgres://nobody@127.0.0.1:1/none") }).pipe(
    Effect.orDie,
    Effect.withTracerEnabled(false),
  ),
).pipe(Layer.provide(Reactivity.layer));

/** A Valkey whose every command fails, as it does while Valkey is down. */
const ValkeyDown = Layer.effect(
  Redis,
  makeRedis({
    send: () => Effect.fail(new RedisError({ cause: "connection refused" })),
    subscribe: () => Effect.die("not used"),
    connect: Effect.die("not used"),
  }),
);

/** The /healthz body, as the platform health contract reads it. */
const HealthBody = Schema.fromJsonString(
  Schema.Struct({
    status: Schema.Literals(["ok", "error"]),
    commit: Schema.String,
    failed: Schema.optionalKey(Schema.Array(Schema.Literals(["database", "valkey", "worker"]))),
  }),
);

const getHealth = Effect.fn(function* ({
  worker,
  authDatabase = ApiPool.layer,
  valkey = TestValkeyLive,
  warmAuth = true,
}: {
  readonly worker: Layer.Layer<Worker>;
  readonly authDatabase?: Layer.Layer<
    ApiPool,
    Config.ConfigError | SqlError | DependencyUnavailable
  >;
  readonly valkey?: Layer.Layer<Redis, Config.ConfigError | RedisError>;
  readonly warmAuth?: boolean;
}) {
  // The server's readiness layer opens each pool's first connection before
  // serving, so the health probe itself starts no `sql.connect` span. The
  // test builds the pools the same way.
  const pools = yield* Layer.build(Layer.mergeAll(OwnerPool.layer, authDatabase));
  yield* OwnerPool.use((sql) => sql`select 1`).pipe(Effect.provide(pools));
  if (warmAuth) yield* ApiPool.use((sql) => sql`select 1`).pipe(Effect.provide(pools));

  const { status, body, lines, spans } = yield* requestProbe(
    HealthLive.pipe(
      Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ GIT_COMMIT: "abc123" }))),
      Layer.provide(Layer.mergeAll(worker, valkey)),
    ),
    HttpClientRequest.get("/healthz"),
  ).pipe(Effect.provide(pools));
  return {
    status,
    body: yield* Schema.decodeEffect(HealthBody)(body),
    lines,
    spans: spans.map(({ name }) => name),
  };
}, Effect.scoped);

suite("/healthz", () => {
  it.live(
    "answers 200 with the commit, and logs and traces nothing, when every dependency answers",
    () =>
      Effect.gen(function* () {
        expect(yield* getHealth({ worker: workerRunning(true) })).toEqual({
          status: 200,
          body: { status: "ok", commit: "abc123" },
          lines: [],
          spans: [],
        });
      }),
  );

  it.live("answers 503 naming every failed dependency, and logs each cause and the response", () =>
    Effect.gen(function* () {
      const { status, body, lines, spans } = yield* getHealth({
        worker: workerRunning(false),
        authDatabase: AuthDatabaseDown,
        valkey: ValkeyDown,
        warmAuth: false,
      });
      expect({ status, body }).toEqual({
        status: 503,
        body: { status: "error", commit: "abc123", failed: ["database", "valkey", "worker"] },
      });
      // The probes run concurrently, so their Error lines come in either order.
      const [first, second, response] = lines.map(({ level, message }) => [level, message]);
      expect([first, second]).toEqual(
        expect.arrayContaining([
          [
            "Error",
            [
              "Health check: database unavailable",
              expect.objectContaining({ _tag: "DatabaseError" }),
            ],
          ],
          [
            "Error",
            ["Health check: valkey unavailable", expect.objectContaining({ _tag: "RedisError" })],
          ],
        ]),
      );
      expect(response).toEqual(["Info", ["Sent HTTP response"]]);
      expect(lines).toHaveLength(3);
      expect(spans).toEqual([]);
    }),
  );
});
