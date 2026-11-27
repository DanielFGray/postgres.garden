import * as S from "effect/Schema";
import { SessionUser } from "../../shared/session.js";
import { CommitDetail } from "../../shared/api/playgrounds.js";
import { RouteInfoSchema } from "./routes.js";

export const PageStateSchema = S.Struct({
  user: S.NullOr(SessionUser),
  commit: S.NullOr(CommitDetail),
  route: S.NullOr(RouteInfoSchema),
});

export type PageState = typeof PageStateSchema.Type;

const emptyPageState: PageState = { user: null, commit: null, route: null };

export const readInitialData = (): PageState => {
  const decoded = S.decodeUnknownExit(PageStateSchema)(window.__INITIAL_DATA__);
  return decoded._tag === "Success" ? decoded.value : emptyPageState;
};

declare global {
  interface Window {
    __INITIAL_DATA__?: unknown;
  }
}
