import { describe, expect, layer } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Random, Schema as S } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { TooManyRequests } from "../../shared/errors.js";
import { FEEDBACK_EVENT } from "../services/feedback.js";
import { RateLimitMiddlewareLive } from "../rateLimit.js";
import { randomSuffix, withRoot } from "../testSupport.js";
import { RateLimiterMemory } from "../services/rateLimiter.js";
import { makeRecordLogger } from "../test/logRecords.js";
import { makeTestApi } from "../test/apiHarness.js";

const { records, clear, layer: recordLogger } = makeRecordLogger();

const post = Effect.fnUntraced(function* (
  body: Record<string, string | undefined>,
  ip?: string,
  cookie = "",
) {
  const client = yield* HttpClient.HttpClient;
  const address = ip ?? `203.0.113.${yield* Random.nextIntBetween(1, 254)}`;
  return yield* client.execute(
    yield* HttpClientRequest.post("/api/feedback").pipe(
      HttpClientRequest.setHeaders({ "x-real-ip": address, cookie }),
      HttpClientRequest.bodyJson(body),
    ),
  );
});

const valid = {
  message: "The results table clips long identifiers",
  category: "bug",
  page_url: "http://localhost:3000/",
  app_version: "0.0.0",
};

const success = S.fromJsonString(S.Struct({ success: S.Boolean }));

/** The id of the user `username`, as `app_public.users` keeps it. */
const userIdOf = (username: string) =>
  withRoot((db) =>
    db.one(S.Struct({ id: S.String }), (k) =>
      k.selectFrom("app_public.users").select("id").where("username", "=", username),
    ),
  );

/** A signed-in visitor's session cookie, through the testing routes. */
const signIn = Effect.fnUntraced(function* (username: string) {
  const client = yield* HttpClient.HttpClient;
  const response = yield* client.execute(
    HttpClientRequest.get("/api/testing/login", {
      urlParams: { username, verified: "true" },
    }),
  );
  return response.headers["set-cookie"]?.split(";")[0] ?? "";
});

const deleteUser = (usernames: ReadonlyArray<string>) =>
  withRoot((db) =>
    db.exec((k) => k.deleteFrom("app_public.users").where("username", "in", usernames)),
  ).pipe(Effect.ignore);

/** The endpoint with its limits passing every request. */
const openApi = makeTestApi({ overrides: recordLogger });

/** The endpoint with enforcing limits, keyed by `x-real-ip` as the server is. */
const limitedApi = makeTestApi({
  rateLimit: RateLimitMiddlewareLive.pipe(
    Layer.provide(RateLimiterMemory),
    Layer.provide(
      ConfigProvider.layer(ConfigProvider.fromUnknown({ TRUSTED_PROXY_HEADER: "x-real-ip" })),
    ),
  ),
  overrides: recordLogger,
});

describe("feedback endpoint validation", () => {
  layer(openApi, { excludeTestServices: true })("validation", (it) => {
    it.effect("refuses a payload without a message, and logs nothing", () =>
      Effect.gen(function* () {
        clear();
        const refused = yield* post({ ...valid, message: "" });
        expect(refused.status).toBe(400);
        expect(yield* refused.text).toContain("InvalidOperation");
        expect(records).toHaveLength(0);
      }),
    );

    it.effect("refuses a category the contract does not name", () =>
      Effect.gen(function* () {
        const refused = yield* post({ ...valid, category: "praise" });
        expect(refused.status).toBe(400);
      }),
    );

    it.effect("refuses a submission that filled the honeypot, and logs nothing", () =>
      Effect.gen(function* () {
        clear();
        const refused = yield* post({
          ...valid,
          honeypot: "http://cheap-followers.example",
        });
        expect(refused.status).toBe(400);
        expect(yield* refused.text).toContain("SpamRefused");
        expect(records).toHaveLength(0);
      }),
    );

    it.effect("answers an accepted submission with one record naming every field", () =>
      Effect.gen(function* () {
        clear();
        const accepted = yield* post({ ...valid, contact: "you@example.com" });
        expect(accepted.status).toBe(200);
        expect(yield* S.decodeEffect(success)(yield* accepted.text)).toEqual({ success: true });

        expect(records).toHaveLength(1);
        expect(records[0]?.level).toBe("Info");
        expect(records[0]?.annotations).toMatchObject({
          event: FEEDBACK_EVENT,
          message: valid.message,
          category: "bug",
          contact: "you@example.com",
          page_url: valid.page_url,
          app_version: valid.app_version,
          user_id: "",
        });
      }),
    );

    it.effect("logs a page URL sent with a token without the query or fragment", () =>
      Effect.gen(function* () {
        clear();
        const accepted = yield* post({
          ...valid,
          page_url: "https://postgres.garden/reset?token=query-token#token=fragment-token",
        });
        expect(accepted.status).toBe(200);

        expect(records).toHaveLength(1);
        expect(records[0]?.annotations).toMatchObject({
          page_url: "https://postgres.garden/reset",
        });
      }),
    );

    it.effect("attaches the signed-in caller's user id", () =>
      Effect.gen(function* () {
        clear();
        const username = `test_feedback_${yield* randomSuffix}`;
        yield* Effect.addFinalizer(() => deleteUser([username]));
        const cookie = yield* signIn(username);
        const { id } = yield* userIdOf(username);

        const accepted = yield* post(valid, "203.0.113.100", cookie);
        expect(accepted.status).toBe(200);

        expect(records).toHaveLength(1);
        expect(records[0]?.annotations).toMatchObject({ event: FEEDBACK_EVENT, user_id: id });
      }).pipe(Effect.scoped),
    );
  });

  layer(limitedApi, { excludeTestServices: true, timeout: "30 seconds" })("rate limit", (it) => {
    it.effect("answers 429 after the address limit", () =>
      Effect.gen(function* () {
        const ip = `198.51.100.${yield* Random.nextIntBetween(1, 254)}`;
        const limit = 10;

        for (let i = 0; i < limit; i++) {
          const accepted = yield* post(valid, ip);
          expect(accepted.status).toBe(200);
        }

        const blocked = yield* post(valid, ip);
        expect(blocked.status).toBe(429);
        const parsed = yield* HttpClientResponse.schemaBodyJson(TooManyRequests)(blocked);
        expect(parsed.retryAfterSeconds).toBeGreaterThanOrEqual(1);
      }),
    );
  });
});
