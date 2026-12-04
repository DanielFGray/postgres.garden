// Vendored from pev2 (a Vue app, not Effect code): the Effect language
// service's rules about globals do not apply to it.
// @effect-diagnostics globalJson:off
// @effect-diagnostics globalDate:off
// @effect-diagnostics globalConsole:off
import type {
  BufferLocation,
  EstimateDirection,
  HighlightType,
  SortSpaceMemoryProp,
} from "./enums";
import { NodeProp } from "./enums";

export interface IPlan {
  id: string;
  name: string;
  content: IPlanContent;
  query: string;
  createdOn: Date;
  planStats: IPlanStats;
  formattedQuery?: string;
  ctes: Node[];
  isAnalyze: boolean;
  isVerbose: boolean;
}

export interface IPlanContent {
  Plan: Node;
  maxRows?: number;
  maxCost?: number;
  maxTotalCost?: number;
  maxDuration?: number;
  maxBlocks?: IBlocksStats;
  maxIo?: number;
  maxEstimateFactor?: number;
  Triggers?: ITrigger[];
  JIT?: JIT;
  Serialization?: ISerialization;
  Planning?: IPlanning;
  "Query Text"?: string;
  [k: string]:
    | Node
    | number
    | string
    | IBlocksStats
    | ITrigger[]
    | JIT
    | IPlanning
    | ISerialization
    | undefined;
}

export interface ITrigger {
  "Trigger Name": string;
  Relation?: string;
  Time: number;
  Calls: string;
}

export interface IPlanStats {
  executionTime?: number;
  planningTime?: number;
  maxRows: number;
  maxCost: number;
  maxDuration: number;
  maxBlocks: IBlocksStats;
  maxIo: number;
  maxEstimateFactor: number;
  triggers?: ITrigger[];
  jitTime?: number;
  planning?: IPlanning;
  serialization?: ISerialization;
  settings?: Settings;
}

export type IBlocksStats = {
  [key in BufferLocation]: number;
};

export type GroupingSet = {
  [NodeProp.HASH_KEYS]?: string[][];
  [NodeProp.GROUP_KEYS]?: string[][];
  [NodeProp.SORT_KEY]?: string[];
};

const STRATEGY_MAP = {
  Group: "Sorted",
  Hash: "Hashed",
  Mixed: "Mixed",
};

export const REVERSE_STRATEGY_MAP = Object.fromEntries(
  Object.entries(STRATEGY_MAP).map(([raw, mapped]) => [mapped, raw]),
);

// Class to create nodes when parsing text
export class Node {
  nodeId!: number;
  size!: [number, number];
  ["Options"]?: Options;
  ["Timing"]?: Timing;
  ["Settings"]?: Settings;
  [NodeProp.ACTUAL_LOOPS]!: number;
  [NodeProp.ACTUAL_ROWS]!: number;
  [NodeProp.ACTUAL_ROWS_REVISED]!: number;
  [NodeProp.ACTUAL_STARTUP_TIME]?: number;
  [NodeProp.ACTUAL_STARTUP_TIME_REVISED]?: number;
  [NodeProp.ACTUAL_TOTAL_TIME]?: number;
  [NodeProp.ACTUAL_TOTAL_TIME_REVISED]?: number;
  [NodeProp.ASYNC_CAPABLE]: boolean = false;
  [NodeProp.EXCLUSIVE_COST]!: number;
  [NodeProp.EXCLUSIVE_DURATION]!: number;
  [NodeProp.EXCLUSIVE_LOCAL_DIRTIED_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_LOCAL_HIT_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_LOCAL_READ_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_LOCAL_WRITTEN_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_SHARED_DIRTIED_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_SHARED_HIT_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_SHARED_READ_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_SHARED_WRITTEN_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_READ_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_WRITTEN_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_TEMP_READ_BLOCKS]!: number;
  [NodeProp.EXCLUSIVE_TEMP_WRITTEN_BLOCKS]!: number;
  [NodeProp.FILTER]!: string;
  [NodeProp.HASH_KEY]!: string[];
  [NodeProp.GROUPING_SETS]!: GroupingSet[];
  [NodeProp.GROUP_KEY]!: string[];
  [NodeProp.PLANNED_PARTITIONS]?: number;
  [NodeProp.PLANNER_ESTIMATE_DIRECTION]?: EstimateDirection;
  [NodeProp.PLANNER_ESTIMATE_FACTOR]?: number;
  [NodeProp.INDEX_NAME]?: string;
  [NodeProp.NODE_TYPE]!: string;
  [NodeProp.PARALLEL_AWARE]: boolean = false;
  [NodeProp.PLANS]!: Node[];
  [NodeProp.PLAN_ROWS]!: number;
  [NodeProp.PLAN_ROWS_REVISED]?: number;
  [NodeProp.SUBPLAN_NAME]?: string;
  [NodeProp.TOTAL_COST]!: number;
  [NodeProp.WORKERS]?: Worker[];
  [NodeProp.WORKERS_LAUNCHED]?: number;
  [NodeProp.WORKERS_PLANNED]?: number;
  [NodeProp.WORKERS_LAUNCHED_BY_GATHER]?: number;
  [NodeProp.WORKERS_PLANNED_BY_GATHER]?: number;
  [NodeProp.EXCLUSIVE_IO_READ_TIME]!: number;
  [NodeProp.EXCLUSIVE_IO_WRITE_TIME]!: number;
  [NodeProp.EXCLUSIVE_SHARED_IO_READ_TIME]!: number;
  [NodeProp.EXCLUSIVE_SHARED_IO_WRITE_TIME]!: number;
  [NodeProp.EXCLUSIVE_LOCAL_IO_READ_TIME]!: number;
  [NodeProp.EXCLUSIVE_LOCAL_IO_WRITE_TIME]!: number;
  [NodeProp.EXCLUSIVE_TEMP_IO_READ_TIME]!: number;
  [NodeProp.EXCLUSIVE_TEMP_IO_WRITE_TIME]!: number;
  [NodeProp.EXCLUSIVE_SUM_IO_READ_TIME]!: number;
  [NodeProp.EXCLUSIVE_SUM_IO_WRITE_TIME]!: number;
  [NodeProp.AVERAGE_IO_READ_SPEED]!: number;
  [NodeProp.AVERAGE_IO_WRITE_SPEED]!: number;
  [NodeProp.AVERAGE_SHARED_IO_READ_SPEED]!: number;
  [NodeProp.AVERAGE_SHARED_IO_WRITE_SPEED]!: number;
  [NodeProp.AVERAGE_LOCAL_IO_READ_SPEED]!: number;
  [NodeProp.AVERAGE_LOCAL_IO_WRITE_SPEED]!: number;
  [NodeProp.AVERAGE_TEMP_IO_READ_SPEED]!: number;
  [NodeProp.AVERAGE_TEMP_IO_WRITE_SPEED]!: number;
  [NodeProp.AVERAGE_SUM_IO_READ_SPEED]!: number;
  [NodeProp.AVERAGE_SUM_IO_WRITE_SPEED]!: number;
  [NodeProp.EXCLUSIVE_AVERAGE_SUM_IO_READ_SPEED]!: number;
  [NodeProp.EXCLUSIVE_AVERAGE_SUM_IO_WRITE_SPEED]!: number;
  [NodeProp.IO_READ_TIME]!: number;
  [NodeProp.IO_WRITE_TIME]!: number;
  [NodeProp.SHARED_IO_READ_TIME]!: number;
  [NodeProp.SHARED_IO_WRITE_TIME]!: number;
  [NodeProp.LOCAL_IO_READ_TIME]!: number;
  [NodeProp.LOCAL_IO_WRITE_TIME]!: number;
  [NodeProp.TEMP_IO_READ_TIME]!: number;
  [NodeProp.TEMP_IO_WRITE_TIME]!: number;
  [NodeProp.SUM_IO_READ_TIME]!: number;
  [NodeProp.SUM_IO_WRITE_TIME]!: number;
  [NodeProp.PARTIAL_MODE]!: string;
  [NodeProp.SCAN_DIRECTION]!: string;
  [NodeProp.DISABLED]: boolean = false;
  [k: string]:
    | Node[]
    | Options
    | SortGroups
    | Timing
    | Worker[]
    | GroupingSet[]
    | boolean
    | number
    | string
    | string[]
    | undefined
    | [number, number];
  constructor(type?: string) {
    if (!type) {
      return;
    }
    this[NodeProp.NODE_TYPE] = type;

    enum ScanAndOperationMatch {
      NodeType = 1,
      AsyncCapable,
      RelationName,
      Alias,
    }
    // tslint:disable-next-line:max-line-length
    const scanAndOperationsRegex =
      /^((?:Parallel\s+)?(?:Seq|Tid.*|Bitmap\s+Heap|WorkTable|(Async\s+)?Foreign)\s+Scan|Update|Insert|Delete|Merge)\son\s(\S+)(?:\s+(\S+))?$/.exec(
        type,
      );

    enum BitmapMatch {
      NodeType = 1,
      IndexName,
    }
    const bitmapRegex = /^(Bitmap\s+Index\s+Scan)\son\s(\S+)$/.exec(type);
    enum IndexMatch {
      NodeType = 1,
      ScanDirection,
      IndexName,
      RelationName,
      Alias,
    }
    // tslint:disable-next-line:max-line-length
    const indexRegex =
      /^((?:Parallel\s+)?Index(?:\sOnly)?\sScan)(\sBackward)?\susing\s(\S+)\son\s(\S+)(?:\s+(\S+))?$/.exec(
        type,
      );

    enum CteMatch {
      NodeType = 1,
      CteName,
      Alias,
    }
    const cteRegex = /^(CTE\sScan)\son\s(\S+)(?:\s+(\S+))?$/.exec(type);

    enum FunctionMatch {
      NodeType = 1,
      FunctionName,
      Alias,
    }
    const functionRegex = /^(Function\sScan)\son\s(\S+)(?:\s+(\S+))?$/.exec(type);
    enum SubqueryMatch {
      NodeType = 1,
      Alias,
    }
    const subqueryRegex = /^(Subquery\sScan)\son\s(.+)$/.exec(type);

    enum AggregateMatch {
      PartialMode = 1,
      Strategy = 2,
    }
    const aggregateRegex = /^(Partial|Finalize)*\s*(Group|Hash|Mixed|[A-z]*)*Aggregate$/.exec(type);

    if (scanAndOperationsRegex) {
      this[NodeProp.NODE_TYPE] = scanAndOperationsRegex[ScanAndOperationMatch.NodeType]!;
      this[NodeProp.RELATION_NAME] = scanAndOperationsRegex[ScanAndOperationMatch.RelationName]!;
      this[NodeProp.ALIAS] =
        scanAndOperationsRegex[ScanAndOperationMatch.Alias]! || this[NodeProp.RELATION_NAME];
      if (scanAndOperationsRegex[ScanAndOperationMatch.AsyncCapable]!) {
        this[NodeProp.ASYNC_CAPABLE] = true;
        this[NodeProp.NODE_TYPE] = this[NodeProp.NODE_TYPE].replace(/Async\s+/, "");
      }
    } else if (bitmapRegex) {
      this[NodeProp.NODE_TYPE] = bitmapRegex[BitmapMatch.NodeType]!;
      this[NodeProp.INDEX_NAME] = bitmapRegex[BitmapMatch.IndexName]!;
    } else if (indexRegex) {
      this[NodeProp.NODE_TYPE] = indexRegex[IndexMatch.NodeType]!;
      this[NodeProp.INDEX_NAME] = indexRegex[IndexMatch.IndexName]!;
      this[NodeProp.SCAN_DIRECTION] = indexRegex[IndexMatch.ScanDirection]!
        ? "Backward"
        : "Forward";
      this[NodeProp.RELATION_NAME] = indexRegex[IndexMatch.RelationName]!;
      if (indexRegex[IndexMatch.Alias]!) {
        this[NodeProp.ALIAS] = indexRegex[IndexMatch.Alias]!;
      }
    } else if (cteRegex) {
      this[NodeProp.NODE_TYPE] = cteRegex[CteMatch.NodeType]!;
      this[NodeProp.CTE_NAME] = cteRegex[CteMatch.CteName]!;
      if (cteRegex[CteMatch.Alias]!) {
        this[NodeProp.ALIAS] = cteRegex[CteMatch.Alias]!;
      }
    } else if (functionRegex) {
      this[NodeProp.NODE_TYPE] = functionRegex[FunctionMatch.NodeType]!;
      this[NodeProp.FUNCTION_NAME] = functionRegex[FunctionMatch.FunctionName]!;
      if (functionRegex[FunctionMatch.Alias]!) {
        this[NodeProp.ALIAS] = functionRegex[FunctionMatch.Alias]!;
      }
    } else if (subqueryRegex) {
      this[NodeProp.NODE_TYPE] = subqueryRegex[SubqueryMatch.NodeType]!;
      this[NodeProp.ALIAS] = subqueryRegex[SubqueryMatch.Alias]!;
    } else if (aggregateRegex) {
      this[NodeProp.NODE_TYPE] = "Aggregate";
      this[NodeProp.PARTIAL_MODE] = aggregateRegex[AggregateMatch.PartialMode]! || "Simple";

      const rawStrategy = aggregateRegex[AggregateMatch.Strategy]!;
      let strategy;
      if (rawStrategy === undefined) {
        strategy = "Plain";
      } else if (rawStrategy in STRATEGY_MAP) {
        strategy = STRATEGY_MAP[rawStrategy as keyof typeof STRATEGY_MAP];
      } else {
        strategy = rawStrategy;
        console.error(`Unsupported Aggregate node strategy: ${rawStrategy}`);
      }

      if (["Hash", "Mixed"].includes(rawStrategy ?? "")) {
        this[NodeProp.PLANNED_PARTITIONS] = this[NodeProp.PLANNED_PARTITIONS] || 0;
      }
      this[NodeProp.STRATEGY] = strategy;
    }
    enum ParallelMatch {
      NodeType = 2,
    }
    const parallelRegex = /^(Parallel\s+)(.*)/.exec(<string>this[NodeProp.NODE_TYPE]);
    if (parallelRegex) {
      this[NodeProp.NODE_TYPE] = parallelRegex[ParallelMatch.NodeType]!;
      this[NodeProp.PARALLEL_AWARE] = true;
    }

    enum AsyncMatch {
      NodeType = 2,
    }
    const asyncRegex = /^(Async\s+)(.*)/.exec(<string>this[NodeProp.NODE_TYPE]);
    if (asyncRegex) {
      this[NodeProp.NODE_TYPE] = asyncRegex[AsyncMatch.NodeType]!;
      this[NodeProp.ASYNC_CAPABLE] = true;
    }

    enum JoinMatch {
      NodeType = 1,
      JoinType,
    }
    const joinRegex =
      /^(Nested Loop|Hash|Merge)(?:\s+(Right Semi|Right Anti|Left|Right|Full|Semi|Anti))?\s+Join$/.exec(
        <string>this[NodeProp.NODE_TYPE],
      );
    if (joinRegex) {
      this[NodeProp.NODE_TYPE] = joinRegex[JoinMatch.NodeType]!;
      this[NodeProp.JOIN_TYPE] = joinRegex[JoinMatch.JoinType]! || "Inner";
      // Re-add "Join" suffix to nodes with type != "Nested Loop"
      this[NodeProp.NODE_TYPE] += this[NodeProp.NODE_TYPE] == "Nested Loop" ? "" : " Join";
    }
  }
}

export interface Worker {
  [NodeProp.WORKER_NUMBER]: number;
  [k: string]: string | number | object;
}

export type Options = {
  [k: string]: string;
};

export type Timing = {
  [k: string]: number;
};

export type Settings = {
  [k: string]: string;
};

export type SortGroups = {
  [NodeProp.SORT_METHODS_USED]: string[];
  [NodeProp.SORT_SPACE_MEMORY]: SortSpaceMemory;
  [key: string]: number | string | string[] | SortSpaceMemory;
};

export type SortSpaceMemory = {
  [key in SortSpaceMemoryProp]: number;
};

export type StatsTableItemType = {
  name: string;
  count: number;
  time: number;
  timePercent: number;
  nodes: Node[];
};

export type ViewOptions = {
  showHighlightBar: boolean;
  showPlanStats: boolean;
  highlightType: HighlightType;
  diagramWidth: number;
};

export interface JIT {
  ["Timing"]: Timing;
  [key: string]: number | Timing;
}

export interface IOBuffers {
  [NodeProp.LOCAL_DIRTIED_BLOCKS]: number;
  [NodeProp.LOCAL_HIT_BLOCKS]: number;
  [NodeProp.LOCAL_READ_BLOCKS]: number;
  [NodeProp.LOCAL_WRITTEN_BLOCKS]: number;
  [NodeProp.SHARED_DIRTIED_BLOCKS]: number;
  [NodeProp.SHARED_HIT_BLOCKS]: number;
  [NodeProp.SHARED_READ_BLOCKS]: number;
  [NodeProp.SHARED_WRITTEN_BLOCKS]: number;
  [NodeProp.TEMP_READ_BLOCKS]: number;
  [NodeProp.TEMP_WRITTEN_BLOCKS]: number;
  [NodeProp.READ_BLOCKS]: number;
  [NodeProp.WRITTEN_BLOCKS]: number;
  [NodeProp.IO_READ_TIME]: number;
  [NodeProp.IO_WRITE_TIME]: number;
  [NodeProp.SHARED_IO_READ_TIME]: number;
  [NodeProp.SHARED_IO_WRITE_TIME]: number;
  [NodeProp.TEMP_IO_READ_TIME]: number;
  [NodeProp.TEMP_IO_WRITE_TIME]: number;
  [NodeProp.AVERAGE_IO_READ_SPEED]: number;
  [NodeProp.AVERAGE_IO_WRITE_SPEED]: number;
}

export interface IPlanning extends IOBuffers {
  ["Memory Used"]: number;
  ["Memory Allocated"]: number;
}

export interface ISerialization {
  Time: number;
  "Output Volume": number;
  [NodeProp.LOCAL_DIRTIED_BLOCKS]: number;
  [NodeProp.LOCAL_HIT_BLOCKS]: number;
  [NodeProp.LOCAL_READ_BLOCKS]: number;
  [NodeProp.LOCAL_WRITTEN_BLOCKS]: number;
  [NodeProp.SHARED_DIRTIED_BLOCKS]: number;
  [NodeProp.SHARED_HIT_BLOCKS]: number;
  [NodeProp.SHARED_READ_BLOCKS]: number;
  [NodeProp.SHARED_WRITTEN_BLOCKS]: number;
  [NodeProp.TEMP_READ_BLOCKS]: number;
  [NodeProp.TEMP_WRITTEN_BLOCKS]: number;
}

// A plan node with id, node, isLastSibling, branches
export type Row = [number, Node, boolean, number[]];
