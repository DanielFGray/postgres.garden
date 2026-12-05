import { Query } from "effect/ui";
import { Context, Effect, Struct } from "effect";
import * as S from "effect/Schema";
import { CommitDetail } from "../../shared/api/playgrounds.js";
import { SessionUser } from "../../shared/session.js";
import { ApiCaller } from "../httpapi-client.js";
import { type RouteInfo, RouteInfoSchema } from "../shared/routes.js";
import { ApiError } from "../../shared/api/failureBoundary.js";

export const PageStateSchema = S.Struct({
  user: S.NullOr(SessionUser),
  commit: S.NullOr(CommitDetail),
  route: S.NullOr(RouteInfoSchema),
});

export type PageState = typeof PageStateSchema.Type;

/**
 * The page state the workbench booted with: who is signed in, the route, and
 * its commit.
 *
 * @provided: the `BootWorkbench` mount provides the state it booted from.
 */
export class InitialPage extends Context.Service<InitialPage, PageState>()(
  "postgres-garden/pageState/InitialPage",
) {}

/**
 * The page state for a route, read through the API as the visitor: the same
 * calls, session check and row-level security as any other read.
 *
 * The server renders the page from it, and the browser hydrates the server's
 * result, so the browser fetches it only when it mounts without one (a hot
 * reload, or a render that ran out of time). It never goes stale: the
 * workbench boots from it once and owns the route from then on.
 */
export class LoadPage extends Query.Service<LoadPage>()("postgres-garden/pageState/LoadPage", {
  args: { route: S.NullOr(RouteInfoSchema) },
  success: PageStateSchema,
  error: ApiError,
  staleTime: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiCaller;
      return ({ route }: { readonly route: RouteInfo | null }) =>
        Effect.all({
          user: api
            .call("users.me", (client) => client.users.me({}))
            .pipe(Effect.map(({ user }) => (user === null ? null : sessionUser(user)))),
          commit: routeCommit(api, route),
        }).pipe(
          Effect.map(({ user, commit }) => ({ user, commit, route })),
          Effect.catchTags({ HttpClientError: Effect.die, SchemaError: Effect.die }),
        );
    }),
  );
}

const sessionUser = (user: typeof SessionUser.Type) =>
  Struct.pick(user, ["id", "username", "role", "is_verified"]);

/**
 * The commit the route names, or `null` when it names none. A playground with
 * no commit yet is `null` too; a playground or commit that is not there, or
 * that the visitor may not read, fails with `NotFound`.
 */
const routeCommit = (api: ApiCaller["Service"], route: RouteInfo | null) => {
  if (route?.type === "commit") {
    return api.call("apiPlaygrounds.getCommit", (client) =>
      client.apiPlaygrounds.getCommit({
        params: { hash: route.playgroundHash, commit_id: route.commitId },
      }),
    );
  }
  if (route?.type === "playground") {
    const hash = route.playgroundHash;
    return api
      .call("apiPlaygrounds.playgroundByHash", (client) =>
        client.apiPlaygrounds.playgroundByHash({ params: { hash } }),
      )
      .pipe(
        Effect.flatMap(({ head_commit_id }) =>
          head_commit_id === null
            ? Effect.succeed(null)
            : api.call("apiPlaygrounds.getCommit", (client) =>
                client.apiPlaygrounds.getCommit({ params: { hash, commit_id: head_commit_id } }),
              ),
        ),
      );
  }
  return Effect.succeed(null);
};
