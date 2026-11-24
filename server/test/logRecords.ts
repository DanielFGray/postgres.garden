import { Logger, References } from "effect";
import type { ReadonlyRecord } from "effect/Record";

/** One line the app logged, with the annotations the fiber carried. */
export type RecordLine = {
  readonly level: string;
  readonly message: unknown;
  readonly annotations: ReadonlyRecord<string, unknown>;
};

/**
 * Captures every log line a served app writes, with the log's annotations,
 * which are what an OTLP log record carries as its attributes. The layer
 * merges with the existing loggers, so test output still reaches the console.
 */
export const makeRecordLogger = () => {
  const records: Array<RecordLine> = [];
  const layer = Logger.layer(
    [
      Logger.make((options) => {
        records.push({
          level: options.logLevel,
          message: options.message,
          annotations: options.fiber.getRef(References.CurrentLogAnnotations),
        });
      }),
    ],
    { mergeWithExisting: true },
  );
  /** Drops what earlier tests captured, so an assertion counts one action. */
  const clear = () => records.splice(0, records.length);
  return { records, clear, layer };
};
