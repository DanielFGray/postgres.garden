// The renderer's reactive state over one parsed plan. Everything between the
// EXPLAIN text and the structures this store holds lives in ./parse — this
// wrapper only owns the vue reactivity and the current-plan assignment.
import { reactive } from "vue";
import type { IPlan, IPlanStats } from "@parse/interfaces";
import { initStats, parsePlan, type FlattenedPlanNode } from "@parse/plan";

type FlattenedNodeMap = Map<number, FlattenedPlanNode>;

// The optional fields are declared as `| undefined` (not `?`) because the
// parse step assigns possibly-undefined values wholesale.
interface Store {
  plan: IPlan | undefined;
  query: string | undefined;
  stats: IPlanStats;
  parse(source: string, query: string): void;
  flat: FlattenedPlanNode[][];
  nodeById?: FlattenedNodeMap;
}

export const store = reactive<Store>({
  flat: [],
  stats: initStats(),
  nodeById: new Map(),
  plan: undefined,
  query: undefined,
  parse(source: string, query: string) {
    const parsed = parsePlan(source, query);
    store.query = parsed.query;
    store.plan = parsed.plan;
    store.stats = parsed.stats;
    store.flat = parsed.flat;
    store.nodeById = parsed.nodeById;
  },
});
