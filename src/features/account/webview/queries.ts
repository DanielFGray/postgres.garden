// The reads each settings section shows, through the relay as the signed-in
// visitor. A failed transport or an answer that does not decode is a defect,
// not one of these errors.
import { Query } from "@effect/ui";
import { Effect, Schema as S } from "effect";
import { boundaryErrors, Unauthorized } from "@danielfgray/stompbox/http";
import { refusals } from "../../../../shared/errors.js";
import { ApiCaller } from "../../../httpapi-client";

/** Every error the API answers with, as the shell's page query declares it. */
const ApiError = S.Union([...boundaryErrors, ...refusals]);

/** The signed-in visitor's profile; a visitor with no session fails as 401. */
export type Profile = {
  readonly id: string;
  readonly username: string;
  readonly name: string | null;
  readonly avatar_url: string | null;
  readonly bio: string;
  readonly role: string;
  readonly is_verified: boolean;
  readonly created_at: Date;
  readonly updated_at: Date;
};

export class LoadProfile extends Query.Service<LoadProfile>()("account/LoadProfile", {
  success: S.Struct({
    id: S.String,
    username: S.String,
    name: S.NullOr(S.String),
    avatar_url: S.NullOr(S.String),
    bio: S.String,
    role: S.String,
    is_verified: S.Boolean,
    created_at: S.DateFromString,
    updated_at: S.DateFromString,
  }),
  error: ApiError,
  staleTime: "10 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return () =>
        api
          .call("account.profile.load", (client) => client.users.me({}))
          .pipe(
            Effect.flatMap(({ user }) =>
              user === null
                ? Effect.fail(new Unauthorized({ message: "Not signed in" }))
                : Effect.succeed(user),
            ),
            Effect.catchTags({ HttpClientError: Effect.die, SchemaError: Effect.die }),
          );
    }),
  );
}

export class LoadEmails extends Query.Service<LoadEmails>()("account/LoadEmails", {
  success: S.Array(
    S.Struct({
      id: S.String,
      email: S.String,
      is_verified: S.Boolean,
      is_primary: S.Boolean,
    }),
  ),
  error: ApiError,
  staleTime: "10 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return () =>
        api
          .call("account.emails.load", (client) => client.users.meEmails({}))
          .pipe(Effect.catchTags({ HttpClientError: Effect.die, SchemaError: Effect.die }));
    }),
  );
}

export class LoadPasswordStatus extends Query.Service<LoadPasswordStatus>()(
  "account/LoadPasswordStatus",
  { success: S.Struct({ has_password: S.Boolean }), error: ApiError, staleTime: "10 seconds" },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return () =>
        api
          .call("account.security.load_password_status", (client) => client.users.meHasPassword({}))
          .pipe(Effect.catchTags({ HttpClientError: Effect.die, SchemaError: Effect.die }));
    }),
  );
}

export class LoadAccounts extends Query.Service<LoadAccounts>()("account/LoadAccounts", {
  success: S.Array(
    S.Struct({
      id: S.String,
      service: S.String,
      identifier: S.String,
      created_at: S.DateFromString,
    }),
  ),
  error: ApiError,
  staleTime: "10 seconds",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return () =>
        api
          .call("account.linked_accounts.load", (client) => client.users.meAuthentications({}))
          .pipe(Effect.catchTags({ HttpClientError: Effect.die, SchemaError: Effect.die }));
    }),
  );
}
