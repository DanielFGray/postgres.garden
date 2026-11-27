import { Effect, Option, Schema as S, Stream } from "effect";
import { Redis } from "effect/persistence/Redis";

/**
 * Every key that matches `pattern`, one SCAN page at a time.
 *
 * KEYS is not an option: an app's Valkey login has the production ACL, which
 * refuses the commands in @dangerous, and KEYS is one of them. A SCAN page can
 * repeat a key that a write moved during the scan, so a caller that counts
 * keys must dedupe; deleting one twice does no harm.
 */
export const scanKeys = (pattern: string) =>
  Stream.paginate("0", (cursor: string) =>
    Redis.use((redis) => redis.send("SCAN", cursor, "MATCH", pattern, "COUNT", "1000")).pipe(
      Effect.flatMap(S.decodeUnknownEffect(ScanReply)),
      Effect.map(
        ([next, keys]) => [keys, next === "0" ? Option.none() : Option.some(next)] as const,
      ),
    ),
  );

/** A SCAN reply: the cursor to send next ("0" when the scan is done), and a page of keys. */
const ScanReply = S.Tuple([S.String, S.Array(S.String)]);
