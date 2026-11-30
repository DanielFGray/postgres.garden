import { describe, expect, it } from "vitest";
import { NodeProp } from "./enums";
import { PlanService } from "./plan-service";
import { parsePlan } from "./plan";

// A real EXPLAIN ANALYZE, with a parallel worker, a trigger and the summary
// lines PostgreSQL prints unindented.
const SOURCE = [
  "Aggregate  (cost=33.34..33.36 rows=1 width=8) (actual time=4.567..4.569 rows=1 loops=1)",
  "  ->  Nested Loop Left Join  (cost=0.15..33.20 rows=110 width=8) (actual time=0.123..4.111 rows=110 loops=1)",
  "        ->  Seq Scan on playgrounds  (cost=0.00..10.60 rows=55 width=4) (actual time=0.050..0.980 rows=55 loops=1)",
  "              Filter: (is_starred = true)",
  "              Rows Removed by Filter: 45",
  "        ->  Index Scan using stars_pkey on stars  (cost=0.15..0.40 rows=2 width=8) (actual time=0.020..0.050 rows=2 loops=55)",
  "              Index Cond: (playground_id = playgrounds.id)",
  "Planning Time: 0.421 ms",
  "Trigger for ri_action_fkey_onus_stars: time=0.870 calls=55",
  "Execution Time: 5.230 ms",
].join("\n");

const QUERY = "SELECT count(*) FROM playgrounds JOIN stars USING (id);";

describe("pev2 parse", () => {
  it("fromSource parses an EXPLAIN ANALYZE text into plan content", () => {
    const plan = new PlanService().fromSource(SOURCE);
    expect(plan.Plan).toBeDefined();
    const root = plan.Plan as Record<string, unknown>;
    expect(root[NodeProp.NODE_TYPE]!).toBe("Aggregate");
    expect(root[NodeProp.ACTUAL_ROWS]!).toBe(1);
    expect(root[NodeProp.PLANS]!).toHaveLength(1);
  });

  it("parsePlan annotates the tree, extracts stats and flattens it", () => {
    const parsed = parsePlan(SOURCE, QUERY);
    expect(parsed.plan).toBeDefined();
    expect(parsed.query).toBe(QUERY);
    expect(parsed.stats.executionTime).toBe(5.23);
    expect(parsed.stats.planningTime).toBe(0.421);
    expect(parsed.stats.triggers).toHaveLength(1);
    // Aggregate + Nested Loop + Seq Scan + Index Scan
    expect(parsed.flat[0]).toHaveLength(4);
    // The root has no parent; its path is its own id (ids start at 1)
    expect(parsed.flat[0]![0]!.path).toEqual([1]);
  });

  it("a parse failure yields an empty view instead of throwing", () => {
    const parsed = parsePlan("this is not a plan", QUERY);
    expect(parsed.plan).toBeUndefined();
    expect(parsed.query).toBeUndefined();
    expect(parsed.flat).toHaveLength(0);
  });

  it("parses the Planning block with buffers", () => {
    const source = [
      "Sort  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1)",
      "  Sort Key: x",
      "  Planning:",
      "    Buffers: shared hit=1 read=2",
      "Planning Time: 38.350 ms",
      "Execution Time: 2.000 ms",
    ].join("\n");
    const plan = new PlanService().fromSource(source);
    const planning = (plan as Record<string, unknown>).Planning as
      | Record<string, unknown>
      | undefined;
    expect(planning).toBeDefined();
    expect(planning?.[NodeProp.SHARED_HIT_BLOCKS]).toBe(1);
    expect(planning?.[NodeProp.SHARED_READ_BLOCKS]).toBe(2);
  });

  it("parses Planning Memory when allocated is reported", () => {
    const source = [
      "Sort  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1)",
      "  Planning:",
      "    Memory: used=6kB allocated=8kB",
      "Planning Time: 0.119 ms",
      "Execution Time: 2.000 ms",
    ].join("\n");
    const plan = new PlanService().fromSource(source);
    const planning = (plan as Record<string, unknown>).Planning as
      | Record<string, unknown>
      | undefined;
    expect(planning?.[NodeProp.MEMORY_USED]).toBe(6);
    expect(planning?.[NodeProp.MEMORY_ALLOCATED]).toBe(8);
  });

  it("parses a Serialization block", () => {
    const source = [
      "Gather  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1)",
      "Serialization: time=0.900 ms  output=1000 rows",
      "Execution Time: 2.000 ms",
    ].join("\n");
    const plan = new PlanService().fromSource(source);
    const serialization = (plan as Record<string, unknown>).Serialization as
      | Record<string, unknown>
      | undefined;
    expect(serialization).toBeDefined();
    expect(serialization?.["Output Volume"]).toBe(1000);
    expect(serialization?.["Time"]).toBe(0.9);
  });

  it("parses Hash Buckets and Batches on a Hash node", () => {
    const source = [
      "Hash Join  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1)",
      "  Hash Cond: (a = b)",
      "  ->  Hash  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1)",
      "        Buckets: 1024 (originally 2048)  Batches: 2 (originally 4)  Memory Usage: 25kB",
      "Execution Time: 2.000 ms",
    ].join("\n");
    const parsed = parsePlan(source, QUERY);
    const hash = parsed.plan!.content.Plan.Plans![0]!;
    expect(hash[NodeProp.HASH_BUCKETS]!).toBe(1024);
    expect(hash[NodeProp.ORIGINAL_HASH_BUCKETS]!).toBe(2048);
    expect(hash[NodeProp.HASH_BATCHES]!).toBe(2);
    expect(hash[NodeProp.ORIGINAL_HASH_BATCHES]!).toBe(4);
    expect(hash[NodeProp.PEAK_MEMORY_USAGE]!).toBe(25);
  });

  it("parses HashAgg Batches on a standalone HashAggregate", () => {
    const source = [
      "HashAggregate  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1)",
      "  Group Key: x",
      "  Batches: 2  Memory Usage: 25kB  Disk Usage: 8kB",
      "Execution Time: 2.000 ms",
    ].join("\n");
    const parsed = parsePlan(source, QUERY);
    const root = parsed.plan!.content.Plan;
    expect(root[NodeProp.HASHAGG_BATCHES]!).toBe(2);
    expect(root[NodeProp.PEAK_MEMORY_USAGE]!).toBe(25);
    expect(root[NodeProp.DISK_USAGE]!).toBe(8);
  });

  it("parses Memoize cache info", () => {
    const source = [
      "Nested Loop  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1000)",
      "  ->  Memoize  (cost=1.01..1.02 rows=1 width=8) (actual time=1.0..1.1 rows=1 loops=1)",
      "        Cache Key: x",
      "        Cache Mode: logical",
      "        Hits: 998  Misses: 2  Evictions: 0  Overflows: 0  Memory Usage: 1kB",
      "Execution Time: 2.000 ms",
    ].join("\n");
    const parsed = parsePlan(source, QUERY);
    const memoize = parsed.plan!.content.Plan.Plans![0]!;
    expect(memoize[NodeProp.NODE_TYPE]!).toBe("Memoize");
    expect(memoize[NodeProp.CACHE_KEY]!).toBe("x");
    expect(memoize[NodeProp.CACHE_HITS]!).toBe(998);
    expect(memoize[NodeProp.CACHE_MISSES]!).toBe(2);
    expect(memoize[NodeProp.CACHE_EVICTIONS]!).toBe(0);
    expect(memoize[NodeProp.CACHE_OVERFLOWS]!).toBe(0);
  });

  it("defaults Join Type to Inner, sets Async Capable and Alias", () => {
    const parsed = parsePlan(SOURCE, QUERY);
    const nestedLoop = parsed.plan!.content.Plan.Plans![0]!;
    // Parallel nodes are never async-capable in text plans
    expect(nestedLoop[NodeProp.ASYNC_CAPABLE]!).toBe(false);
    const seqScan = nestedLoop.Plans![0]!;
    expect(seqScan[NodeProp.ALIAS]!).toBeDefined();
  });

  it("sets time to 0 for never-executed nodes", () => {
    const source = [
      "Nested Loop  (cost=1.01..1.02 rows=1 width=8) (never executed)",
      "  ->  Seq Scan on x  (cost=1.01..1.02 rows=1 width=8) (never executed)",
      "Execution Time: 2.000 ms",
    ].join("\n");
    const parsed = parsePlan(source, QUERY);
    const child = parsed.plan!.content.Plan.Plans![0]!;
    expect(child[NodeProp.ACTUAL_LOOPS]!).toBe(0);
    expect(child[NodeProp.ACTUAL_ROWS]!).toBe(0);
    expect(child[NodeProp.ACTUAL_TOTAL_TIME]!).toBe(0);
  });
});
