// The framework-free half of pev2's plan model: everything between an
// EXPLAIN text and the structures the renderer draws. No vue, no DOM — the
// renderer's reactive store delegates here.
import _ from "lodash";
import type { IBlocksStats, IPlan, IPlanContent, IPlanStats, Node, Settings } from "./interfaces";
import { PlanService } from "./plan-service";

export type FlattenedPlanNode = {
  node: Node;

  /** Ancestry path */
  path: number[];

  /** Branch continuation flags per depth */
  branches: boolean[];

  level: number;
};

export function initStats(): IPlanStats {
  return {
    executionTime: NaN,
    planningTime: NaN,
    maxRows: NaN,
    maxCost: NaN,
    maxDuration: NaN,
    maxBlocks: {} as IBlocksStats,
    maxIo: NaN,
    maxEstimateFactor: NaN,
    triggers: [],
    jitTime: NaN,
    settings: {} as Settings,
  };
}

function flattenPlan(root: Node, nodeById: Map<number, FlattenedPlanNode>): FlattenedPlanNode[] {
  const result: FlattenedPlanNode[] = [];

  const visit = (node: Node, path: number[], branches: boolean[], level: number): void => {
    const currentPath = [...path, node.nodeId];

    const flattenedNode = {
      node,
      path: currentPath,
      branches,
      level,
    };
    result.push(flattenedNode);
    nodeById.set(node.nodeId, flattenedNode);

    const children = node.Plans ?? [];
    children.forEach((child, index) => {
      const childIsLast = index === children.length - 1;

      visit(
        child,
        currentPath,
        [
          ...branches,
          !childIsLast, // ← pipe continues if not last
        ],
        level + 1,
      );
    });
  };

  visit(root, [], [], 0);
  return result;
}

/** What one parse produces, before any view state takes it. */
export interface ParsedPlan {
  plan: IPlan | undefined;
  query: string | undefined;
  stats: IPlanStats;
  flat: FlattenedPlanNode[][];
  nodeById: Map<number, FlattenedPlanNode>;
}

export function parsePlan(source: string, query: string): ParsedPlan {
  const planService = new PlanService();
  const nodeById = new Map<number, FlattenedPlanNode>();
  let plan: IPlan | undefined;
  let content: IPlanContent;
  try {
    content = planService.fromSource(source) as IPlanContent;
  } catch {
    return { plan: undefined, query: undefined, stats: initStats(), flat: [], nodeById };
  }
  // The plan's own "Query Text" wins over the caller's, and the plan is
  // annotated with that resolved text.
  const resolvedQuery = content["Query Text"] || query;
  plan = planService.createPlan("", content, resolvedQuery);

  const stats: IPlanStats = {
    ...initStats(),
    executionTime:
      (plan.content["Execution Time"] as number) ||
      (plan.content["Total Runtime"] as number) ||
      NaN,
    planningTime: (plan.content["Planning Time"] as number) || NaN,
    maxRows: plan.content.maxRows || NaN,
    maxCost: plan.content.maxCost || NaN,
    maxDuration: plan.content.maxDuration || NaN,
    maxBlocks: plan.content.maxBlocks || ({} as IBlocksStats),
    maxIo: plan.content.maxIo || NaN,
    maxEstimateFactor: plan.content.maxEstimateFactor || NaN,
    triggers: plan.content.Triggers || [],
    jitTime: (plan.content.JIT && plan.content.JIT.Timing && plan.content.JIT.Timing.Total) || NaN,
    settings: plan.content.Settings as Settings,
  };

  const flatPlans: FlattenedPlanNode[][] = [];
  flatPlans.push(flattenPlan(plan.content.Plan, nodeById));
  _.each(plan.ctes, (cte) => {
    flatPlans.push(flattenPlan(cte, nodeById));
  });

  return { plan, query: resolvedQuery, stats, flat: flatPlans, nodeById };
}
