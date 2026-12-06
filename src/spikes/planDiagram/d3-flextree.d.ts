// d3-flextree ships no types. This covers the part the plan diagram calls.
declare module "d3-flextree" {
  import type { HierarchyPointLink, HierarchyPointNode } from "d3";

  export interface FlexNode<Datum> extends HierarchyPointNode<Datum> {
    readonly xSize: number;
    readonly ySize: number;
    descendants(): Array<FlexNode<Datum>>;
    links(): Array<FlexLink<Datum>>;
  }

  export interface FlexLink<Datum> extends HierarchyPointLink<Datum> {
    readonly source: FlexNode<Datum>;
    readonly target: FlexNode<Datum>;
  }

  /** An unlaid hierarchy: the layout call gives every node its x and y. */
  export interface FlexHierarchy<Datum> {
    readonly "~flexHierarchy": Datum;
  }

  export interface FlexTreeLayout<Datum> {
    (root: FlexHierarchy<Datum>): FlexNode<Datum>;
    hierarchy(
      data: Datum,
      children?: (datum: Datum) => Iterable<Datum> | null | undefined,
    ): FlexHierarchy<Datum>;
  }

  export function flextree<Datum>(options: {
    readonly nodeSize?: (node: FlexNode<Datum>) => readonly [number, number];
    readonly spacing?: number | ((a: FlexNode<Datum>, b: FlexNode<Datum>) => number);
  }): FlexTreeLayout<Datum>;
}
