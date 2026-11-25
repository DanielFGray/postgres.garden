import { expect, it, layer } from "@effect/vitest";
import { Context, Effect, Exit, Layer, Ref, Scope, Schema as S } from "effect";
import * as OtlpLogger from "effect/observability/OtlpLogger";
import * as OtlpExporter from "effect/observability/OtlpExporter";
import * as OtlpSerialization from "effect/observability/OtlpSerialization";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { Feedback, FEEDBACK_EVENT } from "./feedback.js";
import { makeRecordLogger } from "../test/logRecords.js";
import { TestServer } from "../test/apiHarness.js";

const { records, clear, layer: recordLogger } = makeRecordLogger();

layer(Layer.mergeAll(Feedback.layer, recordLogger), { excludeTestServices: true })(
  "feedback record",
  (it) => {
    it.effect("one record carries every field as an attribute and the marker", () =>
      Effect.gen(function* () {
        clear();
        const feedback = yield* Feedback;
        yield* feedback.submit({
          message: "The results table clips long identifiers",
          category: "bug",
          contact: "you@example.com",
          pageUrl: "https://postgres.garden/",
          appVersion: "0.0.0",
          userId: "u_123",
        });

        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({
          level: "Info",
          message: ["The results table clips long identifiers"],
          annotations: {
            event: FEEDBACK_EVENT,
            message: "The results table clips long identifiers",
            category: "bug",
            contact: "you@example.com",
            page_url: "https://postgres.garden/",
            app_version: "0.0.0",
            user_id: "u_123",
          },
        });
      }),
    );

    it.effect("a page URL carrying tokens logs neither the query nor the fragment", () =>
      Effect.gen(function* () {
        clear();
        const feedback = yield* Feedback;
        yield* feedback.submit({
          message: "The reset link landed on a blank editor",
          category: "bug",
          contact: "",
          pageUrl: "https://postgres.garden/reset?token=query-token#token=fragment-token",
          appVersion: "0.0.0",
          userId: "u_123",
        });

        expect(records).toHaveLength(1);
        expect(records[0]?.annotations).toMatchObject({
          page_url: "https://postgres.garden/reset",
        });
      }),
    );

    it.effect("an optional field the sender left out is an empty string", () =>
      Effect.gen(function* () {
        clear();
        const feedback = yield* Feedback;
        yield* feedback.submit({
          message: "Add a dark theme",
          category: "idea",
          contact: "",
          pageUrl: "https://postgres.garden/",
          appVersion: "0.0.0",
          userId: "",
        });

        expect(records).toHaveLength(1);
        expect(records[0]?.annotations).toMatchObject({ contact: "", user_id: "" });
      }),
    );
  },
);

/**
 * A collector that keeps the body of each logs export it receives, so the
 * record's shape on the OTLP wire can be asserted.
 */
const logsCollector = Effect.gen(function* () {
  const bodies = yield* Ref.make<Array<string>>([]);
  const served = yield* Layer.build(
    HttpRouter.serve(
      HttpRouter.add(
        "POST",
        "/v1/logs",
        HttpServerRequest.HttpServerRequest.use((request) => request.text).pipe(
          Effect.flatMap((body) => Ref.update(bodies, (all) => [...all, body])),
          Effect.as(HttpServerResponse.jsonUnsafe({})),
        ),
      ),
      { disableLogger: true, disableListenLog: true },
    ).pipe(Layer.provideMerge(TestServer)),
  );
  const url = yield* HttpServer.addressFormattedWith(Effect.succeed).pipe(Effect.provide(served));
  return { url, read: Ref.get(bodies) };
});

it.live("exports the submission as one OTLP log record with the fields as attributes", () =>
  Effect.gen(function* () {
    const { url, read } = yield* logsCollector;
    const scope = yield* Scope.make();
    const otlp = yield* Layer.buildWithScope(
      OtlpLogger.layer({
        url: `${url}/v1/logs`,
        resource: { serviceName: "postgres-garden", serviceVersion: "test" },
      }).pipe(Layer.provide(OtlpSerialization.layerJson), Layer.provide(FetchHttpClient.layer)),
      scope,
    );
    clear();
    yield* Effect.gen(function* () {
      const feedback = yield* Feedback;
      yield* feedback.submit({
        message: "The results table clips long identifiers",
        category: "bug",
        contact: "",
        pageUrl: "https://postgres.garden/",
        appVersion: "0.0.0",
        userId: "u_123",
      });
    }).pipe(Effect.provide(otlp), Effect.provide(Feedback.layer));
    // The exporter buffers on an interval; one flush sends what is buffered,
    // and closing the scope releases it.
    yield* Context.get(otlp, OtlpExporter.Flusher).flush;
    yield* Scope.close(scope, Exit.void);

    const decoded = yield* S.decodeEffect(
      S.fromJsonString(
        S.Struct({
          resourceLogs: S.Array(
            S.Struct({
              scopeLogs: S.Array(
                S.Struct({
                  logRecords: S.Array(
                    S.Struct({
                      attributes: S.Array(S.Struct({ key: S.String, value: S.Unknown })),
                    }),
                  ),
                }),
              ),
            }),
          ),
        }),
      ),
    )((yield* read).join("\n"));

    const attributesOf = (record: {
      readonly attributes: ReadonlyArray<{ key: string; value: unknown }>;
    }) =>
      Object.fromEntries(
        record.attributes.map(({ key, value }) => [
          key,
          typeof value === "object" && value !== null && "stringValue" in value
            ? value.stringValue
            : value,
        ]),
      );

    const feedbackRecords = decoded.resourceLogs
      .flatMap((resource) => resource.scopeLogs.flatMap((scopeLogs) => scopeLogs.logRecords))
      .filter((record) => attributesOf(record).event === FEEDBACK_EVENT);
    expect(feedbackRecords).toHaveLength(1);
    // `effect.fiberId` is added to every record by the logger itself.
    const { "effect.fiberId": _fiberId, ...fields } = attributesOf(feedbackRecords[0]!);
    expect(fields).toEqual({
      event: FEEDBACK_EVENT,
      message: "The results table clips long identifiers",
      category: "bug",
      contact: "",
      page_url: "https://postgres.garden/",
      app_version: "0.0.0",
      user_id: "u_123",
    });
  }).pipe(Effect.scoped),
);
