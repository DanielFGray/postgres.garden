import { RequestSession, Visitor, visitorDb } from "@danielfgray/stompbox/visitor";
import { Effect, Option } from "effect";

import { CurrentSession } from "../shared/session.js";
import type { PublicDB } from "./database.js";

/**
 * Queries typed by the tables the visitor role can reach, run on the request's
 * transaction. A query on an `app_private` table does not compile.
 */
export const requestDb = visitorDb<PublicDB>();

/**
 * Runs `effect` as the visitor role through stompbox `Visitor.run`: one
 * transaction on the API pool, with the role and the request's session bound
 * transaction-local. The session comes from `CurrentSession`, which
 * `SessionMiddleware` resolves from the cookie before the handler runs.
 */
export const withAuthContext = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { session } = yield* CurrentSession;
    const visitor = yield* Visitor;
    return yield* visitor.run(effect).pipe(
      Effect.provideService(RequestSession, Option.fromNullishOr(session?.id)),
    );
  });
