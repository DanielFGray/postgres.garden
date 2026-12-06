import { expect, it } from "@effect/vitest";
import { runnerOn } from "@danielfgray/stompbox/db";
import { ApiPool } from "@danielfgray/stompbox/visitor";
import { DateTime, Effect, Schema } from "effect";
import { type Kysely, sql } from "kysely";

import { CurrentSession, type SessionInfo } from "../shared/session.js";
import { DatabaseLive, type DB } from "./database.js";
import { requestDb, withAuthContext } from "./visitor.js";

const RoleRow = Schema.Struct({ role: Schema.String });

const currentRole = <Tables>(k: Kysely<Tables>) =>
  k.selectNoFrom(sql<string>`current_user`.as("role"));
const roleNames = (rows: ReadonlyArray<typeof RoleRow.Type>) => rows.map((row) => row.role);

const poolRole = ApiPool.use((pool) =>
  runnerOn<DB, never>(Effect.succeed(pool)).all(RoleRow, currentRole).pipe(Effect.map(roleNames)),
);

// The visitor runner has no app_private tables in its type.
export const visitorCannotReachPrivate = requestDb.all(Schema.Struct({}), (k) =>
  // @ts-expect-error app_private is reachable only through OwnerPool
  k.selectFrom("app_private.sessions").selectAll(),
);

it.effect("withAuthContext leaves the pooled connection in its login role", () =>
  Effect.gen(function* () {
    const loginRole = yield* poolRole;
    const visitorRole = yield* withAuthContext(
      requestDb.all(RoleRow, currentRole).pipe(Effect.map(roleNames)),
    );
    expect(visitorRole).not.toEqual(loginRole);
    // The pool hands out the most recently released idle connection, so this
    // query runs on the connection the transaction just used.
    expect(yield* poolRole).toEqual(loginRole);
  }).pipe(
    Effect.provideService(CurrentSession, { user: null, session: null }),
    Effect.provide(DatabaseLive),
  ),
);

const SessionRow = Schema.Struct({ session_id: Schema.NullOr(Schema.String) });

const session: SessionInfo = {
  id: "00000000-0000-4000-8000-000000000001",
  cookie_id: "test-cookie",
  user_id: "00000000-0000-4000-8000-000000000002",
  expires_at: DateTime.toDate(DateTime.nowUnsafe()),
};

it.effect("withAuthContext binds the request's session for row-level security", () =>
  Effect.gen(function* () {
    const [row] = yield* withAuthContext(
      requestDb.all(SessionRow, (k) =>
        k.selectNoFrom(sql<string>`current_setting('my.session_id', true)`.as("session_id")),
      ),
    );
    expect(row?.session_id).toBe(session.id);
  }).pipe(
    Effect.provideService(CurrentSession, { user: null, session }),
    Effect.provide(DatabaseLive),
  ),
);
