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
    expect(root[NodeProp.NODE_TYPE]).toBe("Aggregate");
    expect(root[NodeProp.ACTUAL_ROWS]).toBe(1);
    expect(root[NodeProp.PLANS]).toHaveLength(1);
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
});
