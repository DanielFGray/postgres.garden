/**
 * The session as the contract sees it: the cookie that carries it, the
 * identity a request resolves to, and the middleware that resolves it. The
 * middleware's implementation lives in `server/services/sessionMiddleware.ts`.
 */
import { Context, Struct } from "effect";
import { HttpApiMiddleware, HttpApiSecurity } from "effect/http-api";
import { User } from "./schemas.js";

export const sessionCookie = HttpApiSecurity.apiKey({ in: "cookie", key: "session" });

/** The signed-in user a session resolves to, as the page's initial state carries it. */
export const SessionUser = User.mapFields(Struct.pick(["id", "username", "role", "is_verified"]));

export type SessionInfo = {
  readonly id: string;
  readonly cookie_id: string;
  readonly user_id: string;
  readonly expires_at: Date;
};

/**
 * Session state rehydrated from the Valkey cache. `validateSessionToken`
 * decodes the cached hash against a schema, so a session either carries the
 * fields a user row has or there is no session at all.
 */
export type SessionData = {
  readonly user: typeof SessionUser.Type | null;
  readonly session: SessionInfo | null;
};

/** @provided: `SessionMiddleware` provides it for each request. */
export class CurrentSession extends Context.Service<CurrentSession, SessionData>()(
  "postgres-garden/session/CurrentSession",
) {}

export class SessionMiddleware extends HttpApiMiddleware.Service<
  SessionMiddleware,
  {
    provides: CurrentSession;
  }
>()("SessionMiddleware", {
  security: { session: sessionCookie },
}) {}
