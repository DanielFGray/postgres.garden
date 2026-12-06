import { expect, it, suite } from "@effect/vitest";
import { PgClient } from "@effect/sql-pg";
import {
  type Config,
  ConfigProvider,
  type Context,
  Deferred,
  Effect,
  Fiber,
  Layer,
  Redacted,
  Schema,
  Tracer,
} from "effect";
import * as Reactivity from "effect/reactivity/Reactivity";
import { HttpClientRequest } from "effect/http";
import { Redis, RedisError, make as makeRedis } from "effect/persistence/Redis";
import type { SqlClient } from "effect/sql/SqlClient";

import { Worker } from "../worker/worker.js";
import { ApiPool, OwnerPool } from "@danielfgray/stompbox/visitor";
import { DatabaseLive } from "./database.js";
import { PostgresReady } from "./dependencies.js";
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

/** Records the name of every span created under `spans`. */
const recordingTracer = (spans: Array<string>) =>
  Tracer.make({
    span(options) {
      spans.push(options.name);
      return Tracer.nativeTracer.span(options);
    },
  });

/**
 * Two connections per pool: `DatabaseLive` warms one, the test holds it, and
 * the probe must open the second. Pinning the size keeps the test independent
 * of the shell's pool settings.
 */
const PoolConfig = ConfigProvider.fromEnv({
  env: { ...process.env, DATABASE_POOL_SIZE: "2", AUTH_DATABASE_POOL_SIZE: "2" },
});

/** A Postgres pool's client: the Kysely tag calls plus transaction control. */
type TransactionSql = PgClient.PgClient & SqlClient;

/** Holds one connection in an open transaction until `release`. */
const heldTransaction = (
  sql: TransactionSql,
  acquired: Deferred.Deferred<void>,
  release: Deferred.Deferred<void>,
) =>
  sql.withTransaction(
    Effect.gen(function* () {
      yield* sql`select 1`;
      yield* Deferred.succeed(acquired, undefined);
      yield* Deferred.await(release);
    }),
  );

/** Holds one pool's warmed connection in a transaction until `release`. */
const holdConnection = Effect.fnUntraced(function* <A>(
  pool: Context.Service<A, TransactionSql>,
  context: Context.Context<ApiPool | OwnerPool>,
  release: Deferred.Deferred<void>,
) {
  const acquired = yield* Deferred.make<void>();
  const fiber = yield* pool
    .use((sql) => heldTransaction(sql, acquired, release))
    .pipe(Effect.provide(context), Effect.forkChild);
  yield* Deferred.await(acquired);
  return fiber;
});

/**
 * Holds each pool's warmed connection in a transaction until `release`, so the
 * probe has to open a fresh one. `DatabaseLive` opens one connection per pool
 * in its readiness check; the pool's other slots let the probe open another.
 */
const holdConnections = Effect.fnUntraced(function* (
  context: Context.Context<ApiPool | OwnerPool>,
  release: Deferred.Deferred<void>,
) {
  const owner = yield* holdConnection(OwnerPool, context, release);
  const api = yield* holdConnection(ApiPool, context, release);
  return [owner, api];
});

const getHealth = Effect.fn(function* ({
  worker,
  database = DatabaseLive,
  valkey = TestValkeyLive,
  freshConnections = false,
}: {
  readonly worker: Layer.Layer<Worker>;
  readonly database?: Layer.Layer<ApiPool | OwnerPool, Layer.Error<typeof DatabaseLive>>;
  readonly valkey?: Layer.Layer<Redis, Config.ConfigError | RedisError>;
  readonly freshConnections?: boolean;
}) {
  // A Postgres pool traces a connection it opens later under the tracer state
  // captured when the pool was built, so building it under this recorder makes
  // a traced connection visible here even though the probe itself is untraced.
  const recorded: Array<string> = [];
  const context = yield* Layer.build(
    database.pipe(
      Layer.provide(ConfigProvider.layer(PoolConfig)),
      Layer.provide(Layer.succeed(Tracer.Tracer, recordingTracer(recorded))),
    ),
  );

  const release = yield* Deferred.make<void>();
  const held = freshConnections ? yield* holdConnections(context, release) : [];
  const beforeRequest = recorded.length;

  const { status, body, lines, spans } = yield* requestProbe(
    HealthLive.pipe(
      Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ GIT_COMMIT: "abc123" }))),
      Layer.provide(Layer.mergeAll(worker, valkey)),
    ),
    HttpClientRequest.get("/healthz"),
  ).pipe(Effect.provide(context), Effect.ensuring(Deferred.succeed(release, undefined)));
  yield* Effect.forEach(held, Fiber.join);
  return {
    status,
    body: yield* Schema.decodeEffect(HealthBody)(body),
    lines,
    spans: spans.map(({ name }) => name),
    connectSpans: recorded.filter((name) => name === "sql.connect"),
    spansDuringRequest: recorded.slice(beforeRequest),
  };
}, Effect.scoped);

suite("/healthz", () => {
  it.live("does not trace Postgres readiness queries", () =>
    Effect.gen(function* () {
      const context = yield* Layer.build(DatabaseLive);
      const spans: Array<string> = [];
      yield* Layer.build(
        PostgresReady.pipe(
          Layer.fresh,
          Layer.provide(Layer.succeed(Tracer.Tracer, recordingTracer(spans))),
        ),
      ).pipe(Effect.provide(context));
      expect(spans).toEqual([]);
    }).pipe(Effect.scoped),
  );
  it.live(
    "answers 200 with the commit, and logs and traces nothing, when every dependency answers",
    () =>
      Effect.gen(function* () {
        expect(yield* getHealth({ worker: workerRunning(true), freshConnections: true })).toEqual({
          status: 200,
          body: { status: "ok", commit: "abc123" },
          lines: [],
          spans: [],
          // The readiness check and the connection the probe opens after boot
          // carry no span.
          connectSpans: [],
          spansDuringRequest: [],
        });
      }),
  );

  it.live("answers 503 naming every failed dependency, and logs each cause and the response", () =>
    Effect.gen(function* () {
      const { status, body, lines, spans } = yield* getHealth({
        worker: workerRunning(false),
        database: Layer.mergeAll(OwnerPool.layer, AuthDatabaseDown),
        valkey: ValkeyDown,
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
      // A downed pool reconnects while the probe runs; 4.2 traces that attempt
      // from the pool's own fiber, outside the probe's untraced region. The
      // probe itself still traces nothing.
      expect(spans.filter((name) => name !== "sql.connect")).toEqual([]);
    }),
  );
});
