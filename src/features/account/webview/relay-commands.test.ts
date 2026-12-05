// @vitest-environment happy-dom
import { Locator, TestHost } from "effect/ui/testing";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { it } from "@effect/vitest";
import { Effect, Layer, Option, Schema as S } from "effect";
import { webviewApiCaller, type RelayChannel } from "../../webview/relayTransport";
import { HostChannel } from "../../webview/bridge";
import { AccountCommandLayers, AccountQueryLayers, AccountSettings } from "./AccountSettings";
import type { InitState } from "../types";

/** A fake API body: a JSON value as the wire carries it. */
const encodeJson = S.encodeSync(S.fromJsonString(S.Json));

const PatchBody = S.Struct({
  bio: S.optional(S.String),
  username: S.optional(S.String),
  name: S.optional(S.NullOr(S.String)),
  avatar_url: S.optional(S.NullOr(S.String)),
});

const RelayRequest = S.Struct({
  type: S.Literal("api-relay-request"),
  id: S.String,
  method: S.String,
  path: S.String,
  body: S.optional(S.NullOr(S.String)),
});

const user = (bio: string) => ({
  id: "01890000-0000-7000-8000-000000000000",
  username: "dana",
  name: "Dana Gray",
  avatar_url: null,
  bio,
  role: "user",
  is_verified: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
});

/**
 * A channel whose host is a tiny stand-in for `PgGardenApi`: it keeps the
 * profile's bio, answers every read from it, and applies the writes. The real
 * transport, generated client, queries and Command bodies run against it.
 */
const fakeApi = () => {
  let bio = "gardener";
  const handlers: Array<Parameters<RelayChannel<unknown>["subscribe"]>[0]> = [];
  const posts: Array<unknown> = [];
  let nextReplyId = 0;
  const bodyFor = (method: string, path: string, request: string | null | undefined) => {
    if (path === "/api/me" && method === "PATCH") {
      const patch = S.decodeOption(S.fromJsonString(S.Unknown))(request ?? "{}");
      const fields = Option.map(patch, (parsed) => S.decodeUnknownOption(PatchBody)(parsed));

      if (
        Option.isSome(fields) &&
        Option.isSome(fields.value) &&
        typeof fields.value.value.bio === "string"
      ) {
        bio = fields.value.value.bio;
      }
      return { status: 200, body: encodeJson({ user: user(bio) }) };
    }
    if (path === "/api/me") return { status: 200, body: encodeJson({ user: user(bio) }) };
    if (path === "/api/me/emails") return { status: 200, body: "[]" };
    if (path === "/api/me/has-password")
      return { status: 200, body: encodeJson({ has_password: false }) };
    if (path === "/api/me/authentications") return { status: 200, body: "[]" };
    if (path.endsWith("/emails") && method === "POST")
      return { status: 200, body: encodeJson({ success: true }) };
    return { status: 200, body: encodeJson({ success: true }) };
  };
  const channel: RelayChannel<unknown> = {
    post: (message) => {
      posts.push(message);
      const decoded = S.decodeUnknownOption(RelayRequest)(message);
      if (Option.isNone(decoded)) {
        return;
      }
      nextReplyId++;
      const { status, body } = bodyFor(
        decoded.value.method,
        decoded.value.path,
        decoded.value.body,
      );
      for (const handler of handlers) {
        handler({
          type: "api-relay-reply",
          id: String(nextReplyId),
          status,
          headers: { "content-type": "application/json" },
          body,
        });
      }
    },
    subscribe: (handler) => {
      handlers.push(handler);
      return () => void handlers.splice(handlers.indexOf(handler), 1);
    },
  };
  const live = AccountCommandLayers.pipe(
    Layer.provideMerge(AccountQueryLayers),
    Layer.provideMerge(
      Layer.mergeAll(
        webviewApiCaller({ feature: "account-settings-test", channel }),
        Layer.succeed(HostChannel, channel),
      ),
    ),
  );
  /** Sends the webview a message from the host, as the extension host would. */
  const fromHost = (message: typeof InitState.Encoded) => {
    for (const handler of [...handlers]) handler(message);
  };
  return { posts, live, fromHost };
};

it.effect(
  "play: the profile loads through the relay, seeds the form, and a save round-trips",
  () => {
    const { live } = fakeApi();
    return Effect.gen(function* () {
      const play = yield* HtmlPlay.make(AccountSettings, {});

      yield* play.expect(Locator.attr("data-pw", "account-settings-root")).toExist();
      // The section's query fetches through the relay on its own fiber; a settle
      // drains it before the assertion.
      yield* TestHost.settle;
      yield* play.expect(Locator.attr("id", "profile-bio")).toHaveValue("gardener");

      yield* play.type(Locator.attr("id", "profile-bio"), "gardener of postgres");
      yield* play.click(HtmlLocator.role("button", { name: "Save Changes" }));

      // The write crossed the relay, the refetch re-read the server's truth, and
      // the fields carry it.
      yield* play.expect(Locator.attr("id", "profile-bio")).toHaveValue("gardener of postgres");
      yield* play.expect(HtmlLocator.role("button", { name: "Save Changes" })).toExist();
    }).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), live)));
  },
);

it.effect("play: the host's init-state deep link opens a section with its token", () => {
  const { live, fromHost } = fakeApi();
  return Effect.gen(function* () {
    const play = yield* HtmlPlay.make(AccountSettings, {});

    yield* play.expect(Locator.attr("data-pw", "account-nav-emails")).toExist();
    // The host sends a token only when the panel opened through one.
    fromHost({ type: "init-state", section: "security" });
    yield* play
      .expect(Locator.attr("data-pw", "account-settings-root"))
      .toHaveAttribute("data-pw-section", "security");
    // The section's own query fetches through the relay before it renders.
    yield* TestHost.settle;
    yield* play.expect(Locator.attr("data-pw", "security-section")).toExist();
  }).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), live)));
});
