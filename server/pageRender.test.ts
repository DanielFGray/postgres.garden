import { NodeServices } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { DateTime, Duration, Effect, Layer } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { PageRender, PageRenderBudget } from "./pageRender.js";
import { RateLimitMiddlewarePassThrough } from "./rateLimit.js";
import { AppLayer } from "./runtime.js";
import { Sessions } from "./services/sessions.js";
import { dropPlayground, insertCommit, setHead, withPlayground } from "./test/playgrounds.js";
import { TestValkeyLive } from "./test/valkey.js";
import { createUser, deleteUser, randomSuffix, withRoot } from "./testSupport.js";

/** The smallest page that has every marker Effect UI fills. */
const template = '<html><head></head><body><div id="root"><!--app-html--></div></body></html>';

/**
 * One fixed instant for every seeded commit, so a test that needs two commits
 * to share a timestamp gets exactly that.
 */
const fixedInstant = DateTime.toDate(DateTime.makeUnsafe("2026-01-01T00:00:00.000Z"));

/** The page served at `pathname`, to the visitor `cookie` names, or to one with no session. */
const visit = (pathname: string, cookie?: string) =>
  PageRender.use(({ render }) => render(template)).pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(
        new Request(`http://localhost${pathname}`, {
          headers: cookie === undefined ? {} : { cookie },
        }),
      ),
    ),
    Effect.flatMap((response) =>
      Effect.promise(() => HttpServerResponse.toWeb(response).text()).pipe(
        Effect.map((html) => ({ status: response.status, html })),
      ),
    ),
  );

layer(
  PageRender.layer.pipe(
    Layer.provide(RateLimitMiddlewarePassThrough),
    Layer.provideMerge(AppLayer),
    Layer.provideMerge(TestValkeyLive),
    Layer.provideMerge(NodeServices.layer),
  ),
  { excludeTestServices: true, timeout: "30 seconds" },
)("the page a visitor is served", (it) => {
  it.effect("starts from the commit the playground names as head, not the newest by clock", () =>
    withPlayground((hash) =>
      Effect.gen(function* () {
        // One timestamp for both commits: ordering by the clock cannot tell
        // them apart, which is why the head is a column and not a maximum.
        const first = yield* withRoot((db) =>
          insertCommit(db, hash, {
            message: "first",
            data: { files: [{ path: "a.sql", content: "select 1" }] },
            createdAt: fixedInstant,
          }),
        );
        const second = yield* withRoot((db) =>
          insertCommit(db, hash, {
            message: "second",
            data: { files: [{ path: "b.sql", content: "select 2" }] },
            createdAt: fixedInstant,
            parentId: first.id,
          }),
        );
        yield* withRoot((db) => setHead(db, hash, second.id));

        const { status, html } = yield* visit(`/playgrounds/${hash}`);

        expect(status).toBe(200);
        expect(html).toContain('id="workbench-container"');
        // The head names its parent, so the first commit's id is in the page
        // too; its files are what must not be.
        expect(html).toContain(second.id);
        expect(html).toContain("select 2");
        expect(html).not.toContain("select 1");
      }),
    ),
  );

  it.effect("starts empty for a playground with no head commit", () =>
    withPlayground((hash) =>
      Effect.gen(function* () {
        yield* withRoot((db) =>
          insertCommit(db, hash, {
            message: "orphan",
            data: { files: [] },
            createdAt: fixedInstant,
          }),
        );

        const { status, html } = yield* visit(`/playgrounds/${hash}`);

        // The playground has a commit, but names none as its head, so there is
        // nothing for the workbench to start from. That is not an error.
        expect(status).toBe(200);
        expect(html).toContain('"commit":null');
      }),
    ),
  );

  it.effect(
    "serves the loading shell for the browser to finish when the read outlasts the budget",
    () =>
      withPlayground((hash) =>
        Effect.gen(function* () {
          const { status, html } = yield* visit(`/playgrounds/${hash}`).pipe(
            Effect.provideService(PageRenderBudget, Duration.zero),
          );

          // Not an error: the browser starts the read the server gave up on.
          expect(status).toBe(200);
          expect(html).toContain('id="workbench-container"');
          expect(html).toContain('"status":"loading"');
          expect(html).not.toContain('"commit":');
        }),
      ),
  );

  it.effect("keeps visitor-written text that would end the state script inside the state", () =>
    withPlayground((hash) =>
      Effect.gen(function* () {
        // `$&` and `$$` are replacement patterns, should the page be filled by
        // String.replace; `</script>` and `<!--` would end the script early.
        const content = "</script><script>alert(1)</script> $& $$ <!--";
        const head = yield* withRoot((db) =>
          insertCommit(db, hash, {
            message: "hostile",
            data: { files: [{ path: "a.sql", content }] },
            createdAt: fixedInstant,
          }),
        );
        yield* withRoot((db) => setHead(db, hash, head.id));

        const { status, html } = yield* visit(`/playgrounds/${hash}`);

        expect(status).toBe(200);
        expect(html).not.toContain(content);
        expect(html).toContain(content.replaceAll("<", "\\u003c"));
        expect(html.match(/<\/script>/g)).toHaveLength(1);
      }),
    ),
  );

  it.effect("reads as the visitor the session cookie names", () =>
    Effect.gen(function* () {
      const suffix = yield* randomSuffix;
      const user = yield* withRoot((db) => createUser(db, `page_${suffix}`));
      const hash = `pgprivate${suffix}`;
      yield* Effect.gen(function* () {
        // Only a sponsor may own a private playground.
        yield* withRoot((db) =>
          db.exec((k) =>
            k.updateTable("app_public.users").set({ role: "sponsor" }).where("id", "=", user.id),
          ),
        );
        yield* withRoot((db) =>
          db.exec((k) =>
            k
              .insertInto("app_public.playgrounds")
              .values({ hash, privacy: "private", user_id: user.id }),
          ),
        );
        const { token } = yield* Sessions.use((sessions) => sessions.createSession(user.id));

        const owner = yield* visit(`/playgrounds/${hash}`, `session=${token}`);
        const stranger = yield* visit(`/playgrounds/${hash}`);

        // The owner's page names them, and RLS lets them read their own
        // private playground; the same page without the cookie is a stranger's.
        expect(owner.status).toBe(200);
        expect(owner.html).toContain(`page_${suffix}`);
        expect(stranger.status).toBe(404);
        expect(stranger.html).not.toContain(`page_${suffix}`);
      }).pipe(
        Effect.ensuring(
          withRoot((db) =>
            dropPlayground(db, hash).pipe(Effect.andThen(deleteUser(db, user.id))),
          ).pipe(Effect.orDie),
        ),
      );
    }),
  );

  it.effect("answers 404 with the error page for a hash no playground has", () =>
    Effect.gen(function* () {
      const suffix = yield* randomSuffix;
      const { status, html } = yield* visit(`/playgrounds/absent${suffix}`);

      expect(status).toBe(404);
      expect(html).toContain('role="alert"');
      expect(html).not.toContain('id="workbench-container"');
    }),
  );

  it.effect("answers 500 rather than an empty workspace when the head commit is broken", () =>
    withPlayground((hash) =>
      Effect.gen(function* () {
        const head = yield* withRoot((db) =>
          insertCommit(db, hash, {
            message: "malformed",
            data: { files: "not-an-array" },
            createdAt: fixedInstant,
          }),
        );
        yield* withRoot((db) => setHead(db, hash, head.id));

        const { status, html } = yield* visit(`/playgrounds/${hash}`);

        // A commit whose jsonb does not describe a file list is a broken commit,
        // not an empty one, so the page says so instead of booting empty.
        expect(status).toBe(500);
        expect(html).toContain('role="alert"');
      }),
    ),
  );
});
