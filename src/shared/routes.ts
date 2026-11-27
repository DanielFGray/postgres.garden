import { Option } from "effect";
import * as S from "effect/Schema";
import { URLPattern } from "urlpattern-polyfill";

/** A page route: each type carries exactly the path segments its URL names. */
export const RouteInfoSchema = S.Union([
  S.Struct({ type: S.Literal("home") }),
  S.Struct({ type: S.Literal("shared"), data: S.String }),
  S.Struct({ type: S.Literal("playground"), playgroundHash: S.String }),
  S.Struct({ type: S.Literal("commit"), playgroundHash: S.String, commitId: S.String }),
  S.Struct({ type: S.Literal("verify") }),
  S.Struct({ type: S.Literal("reset") }),
  S.Struct({ type: S.Literal("settings") }),
]);

export type RouteInfo = typeof RouteInfoSchema.Type;

const patterns = {
  home: new URLPattern({ pathname: "/" }),
  shared: new URLPattern({ pathname: "/s/:data" }),
  playground: new URLPattern({ pathname: "/playgrounds/:playgroundId" }),
  commit: new URLPattern({
    pathname: "/playgrounds/:playgroundId/commits/:commitId",
  }),
  verify: new URLPattern({ pathname: "/verify" }),
  reset: new URLPattern({ pathname: "/reset" }),
  settings: new URLPattern({ pathname: "/settings" }),
} as const;

// URLPattern types every named group as possibly undefined, so a match goes
// through the schema: a group it left empty makes the URL no route at all.
const toRoute = (candidate: Record<string, string | undefined>): RouteInfo | null =>
  Option.getOrNull(S.decodeUnknownOption(RouteInfoSchema)(candidate));

export const parseRoute = (url: string | URL): RouteInfo | null => {
  const value = typeof url === "string" ? new URL(url, "http://localhost") : url;

  const commit = patterns.commit.exec(value);
  if (commit) {
    return toRoute({
      type: "commit",
      playgroundHash: commit.pathname.groups.playgroundId,
      commitId: commit.pathname.groups.commitId,
    });
  }

  const shared = patterns.shared.exec(value);
  if (shared) return toRoute({ type: "shared", data: shared.pathname.groups.data });

  const playground = patterns.playground.exec(value);
  if (playground) {
    return toRoute({ type: "playground", playgroundHash: playground.pathname.groups.playgroundId });
  }

  if (patterns.verify.test(value)) return { type: "verify" };
  if (patterns.reset.test(value)) return { type: "reset" };
  if (patterns.settings.test(value)) return { type: "settings" };
  if (patterns.home.test(value)) return { type: "home" };
  return null;
};

export const buildPath = (route: RouteInfo): string => {
  switch (route.type) {
    case "home":
      return "/";
    case "shared":
      return `/s/${encodeURIComponent(route.data)}`;
    case "playground":
      return `/playgrounds/${encodeURIComponent(route.playgroundHash)}`;
    case "commit":
      return `/playgrounds/${encodeURIComponent(route.playgroundHash)}/commits/${encodeURIComponent(route.commitId)}`;
    case "verify":
      return "/verify";
    case "reset":
      return "/reset";
    case "settings":
      return "/settings";
  }
};

/** The playground the current URL names, or null on a page that names none. */
export const getCurrentPlaygroundId = (): string | null => {
  const route = parseRoute(window.location.href);
  return route?.type === "playground" || route?.type === "commit" ? route.playgroundHash : null;
};
