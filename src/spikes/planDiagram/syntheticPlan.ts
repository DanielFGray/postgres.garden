import { Array as Arr } from "effect";
import * as S from "effect/Schema";

/** A plan node as the diagram needs it: no Postgres fields, only what it draws. */
export interface PlanNode {
  readonly id: number;
  readonly label: string;
  readonly rows: number;
  readonly children: ReadonlyArray<PlanNode>;
}

export const PlanNode: S.Codec<PlanNode> = S.Struct({
  id: S.Finite,
  label: S.String,
  rows: S.Finite,
  children: S.Array(S.suspend((): S.Codec<PlanNode> => PlanNode)),
});

const operations = [
  "Seq Scan",
  "Index Scan",
  "Hash Join",
  "Nested Loop",
  "Sort",
  "Aggregate",
  "Hash",
  "Materialize",
];

/**
 * A plan tree of `count` nodes, the same tree for the same count. Node `i`
 * hangs under an earlier node that a fixed multiplicative hash picks, biased
 * toward recent nodes, so the tree is irregular and deeper than it is wide,
 * as real plans are.
 */
export const syntheticPlan = (count: number): PlanNode => {
  const fraction = (i: number) => ((i * 2654435761) % 4294967296) / 4294967296;
  const parents = Arr.makeBy(count, (i) => (i === 0 ? -1 : Math.floor(fraction(i) ** 0.35 * i)));
  const build = (id: number): PlanNode => ({
    id,
    label: operations[id % operations.length] ?? "Result",
    rows: Math.round(fraction(id + count) * 100_000),
    children: parents.flatMap((parent, child) => (parent === id ? [build(child)] : [])),
  });
  return build(0);
};
