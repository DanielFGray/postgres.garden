// Vendored from pev2 (a Vue app, not Effect code): the Effect language
// service's rules about globals do not apply to it.
// @effect-diagnostics globalJson:off
// @effect-diagnostics globalDate:off
// @effect-diagnostics globalConsole:off
// Composable for PlanNode and PlanNodeDetail components
import _ from "lodash";
import { computed, onBeforeMount, ref, watch } from "vue";
import type { Node, Worker, ViewOptions } from "@parse/interfaces";
import { BufferLocation, NodeProp, EstimateDirection, HighlightType } from "@parse/enums";
import { blocks, cost, duration, factor, rows } from "@parse/formatters";
import { REVERSE_STRATEGY_MAP } from "@parse/interfaces";
import { formatNodeProp } from "@/filters";
import { numberToColorHsl } from "@parse/color-service";
import { store } from "@/store";

export default function useNode(node: Node, viewOptions: ViewOptions) {
  const executionTimePercent = ref<number>(NaN);
  // UI flags
  // calculated properties
  const costPercent = ref<number>(NaN);
  const barWidth = ref<number>(0);
  const highlightValue = ref<string | null>(null);
  const plannerRowEstimateValue = ref<number>();
  const plannerRowEstimateDirection = ref<EstimateDirection>();
  const rowsRemoved = ref<number>(NaN);
  const rowsRemovedPercent = ref<number>(NaN);
  const rowsRemovedPercentString = ref<string>();

  onBeforeMount(() => {
    calculateBar();
    calculateDuration();
    calculateCost();
    calculateRowsRemoved();
    plannerRowEstimateDirection.value = node[NodeProp.PLANNER_ESTIMATE_DIRECTION];
    plannerRowEstimateValue.value = node[NodeProp.PLANNER_ESTIMATE_FACTOR];
  });

  watch(() => viewOptions.highlightType, calculateBar);

  function calculateBar(): void {
    let value: number | undefined;
    switch (viewOptions.highlightType) {
      case HighlightType.DURATION:
        value = node[NodeProp.EXCLUSIVE_DURATION];
        if (value === undefined) {
          highlightValue.value = null;
          break;
        }
        barWidth.value = Math.round((value / store.stats.maxDuration) * 100);
        highlightValue.value = duration(value);
        break;
      case HighlightType.ROWS:
        value = node[NodeProp.ACTUAL_ROWS_REVISED];
        if (value === undefined) {
          highlightValue.value = null;
          break;
        }
        barWidth.value = Math.round((value / store.stats.maxRows) * 100) || 0;
        highlightValue.value = rows(value);
        break;
      case HighlightType.COST:
        value = node[NodeProp.EXCLUSIVE_COST];
        if (value === undefined) {
          highlightValue.value = null;
          break;
        }
        barWidth.value = Math.round((value / store.stats.maxCost) * 100);
        highlightValue.value = cost(value);
        break;
    }
  }

  const barColor = computed((): string => {
    return numberToColorHsl(barWidth.value);
  });

  const nodeName = computed((): string => {
    let nodeName = isParallelAware.value ? "Parallel " : "";
    nodeName += node[NodeProp.ASYNC_CAPABLE] ? "Async " : "";
    nodeName += node[NodeProp.NODE_TYPE];
    if (node[NodeProp.STRATEGY]) {
      // Hashed/Sorted/Mixed, the reverse of the raw strategy names
      nodeName =
        (REVERSE_STRATEGY_MAP[node[NodeProp.STRATEGY] as keyof typeof REVERSE_STRATEGY_MAP] || "") +
        nodeName;
    }
    if (node[NodeProp.PARTIAL_MODE] && node[NodeProp.PARTIAL_MODE] != "Simple") {
      nodeName = `${node[NodeProp.PARTIAL_MODE]} ${nodeName}`;
    }
    if (node[NodeProp.SCAN_DIRECTION] && node[NodeProp.SCAN_DIRECTION] !== "Forward") {
      nodeName += " " + node[NodeProp.SCAN_DIRECTION];
    }
    if (node[NodeProp.JOIN_TYPE] && node[NodeProp.JOIN_TYPE] != "Inner") {
      // Add the join type to the node name before the "Join" suffix
      // Note: in the case of a Nested Loop, "Join" isn't part of the node type
      // (hence the regexp)
      nodeName = nodeName.replace(/(\s+Join)*$/, ` ${node[NodeProp.JOIN_TYPE]} Join`);
    }
    if (node[NodeProp.ASYNC_CAPABLE]) {
      nodeName = `Async ${nodeName}`;
    }
    return nodeName;
  });

  function calculateDuration() {
    // use the first node total time if plan execution time is not available
    const executionTime =
      store.stats.executionTime ||
      (store.plan?.content?.Plan?.[NodeProp.ACTUAL_TOTAL_TIME] as number);
    const duration = node[NodeProp.EXCLUSIVE_DURATION] as number;
    executionTimePercent.value = _.round((duration / executionTime) * 100);
  }

  function calculateCost() {
    const maxTotalCost = store.plan?.content.maxTotalCost as number;
    const cost = node[NodeProp.EXCLUSIVE_COST] as number;
    costPercent.value = _.round((cost / maxTotalCost) * 100);
  }

  type NodePropStrings = keyof typeof NodeProp;
  const nodeKey = Object.keys(node).find(
    (key) =>
      key === NodeProp.ROWS_REMOVED_BY_FILTER_REVISED ||
      key === NodeProp.ROWS_REMOVED_BY_JOIN_FILTER_REVISED ||
      key === NodeProp.ROWS_REMOVED_BY_INDEX_RECHECK_REVISED,
  );
  const rowsRemovedProp: NodePropStrings = Object.keys(NodeProp).find(
    (prop) => NodeProp[prop as NodePropStrings] === nodeKey,
  ) as NodePropStrings;

  function calculateRowsRemoved() {
    if (rowsRemovedProp) {
      const removed = node[NodeProp[rowsRemovedProp]] as number;
      rowsRemoved.value = removed;
      const actual = node[NodeProp.ACTUAL_ROWS_REVISED];
      rowsRemovedPercent.value = _.floor((removed / (removed + actual)) * 100);
      if (rowsRemovedPercent.value === 100) {
        rowsRemovedPercentString.value = ">99";
      } else if (rowsRemovedPercent.value === 0) {
        rowsRemovedPercentString.value = "<1";
      } else {
        rowsRemovedPercentString.value = rowsRemovedPercent.value.toString();
      }
    }
  }

  const durationClass = computed(() => {
    let c;
    const i = executionTimePercent.value;
    if (i > 90) {
      c = 4;
    } else if (i > 40) {
      c = 3;
    } else if (i > 10) {
      c = 2;
    }
    if (c) {
      return "c-" + c;
    }
    return false;
  });

  const estimationClass = computed(() => {
    let c;
    const i = node[NodeProp.PLANNER_ESTIMATE_FACTOR] as number;
    if (i > 1000) {
      c = 4;
    } else if (i > 100) {
      c = 3;
    } else if (i > 10) {
      c = 2;
    }
    if (c) {
      return "c-" + c;
    }
    return false;
  });

  const costClass = computed(() => {
    let c;
    const i = costPercent.value;
    if (i > 90) {
      c = 4;
    } else if (i > 40) {
      c = 3;
    } else if (i > 10) {
      c = 2;
    }
    if (c) {
      return "c-" + c;
    }
    return false;
  });

  const rowsRemovedClass = computed(() => {
    let c;
    const i = rowsRemovedPercent.value;
    if (i > 90) {
      c = 4;
    } else if (i > 50) {
      c = 3;
    }
    if (c) {
      return "c-" + c;
    }
    return false;
  });

  const heapFetchesClass = computed(() => {
    let c;
    const i =
      ((node[NodeProp.HEAP_FETCHES] as number) /
        ((node[NodeProp.ACTUAL_ROWS] as number) +
          ((node[NodeProp.ROWS_REMOVED_BY_FILTER] as number) || 0) +
          ((node[NodeProp.ROWS_REMOVED_BY_JOIN_FILTER] as number) || 0))) *
      100;
    if (i > 90) {
      c = 4;
    } else if (i > 40) {
      c = 3;
    } else if (i > 0) {
      c = 2;
    }
    if (c) {
      return "c-" + c;
    }
    return false;
  });

  const filterTooltip = computed((): string => {
    return rowsRemovedPercentString.value + "% of rows removed by filter";
  });

  const filterDetailTooltip = computed((): string => {
    return `Filter used:<br><pre class="mb-0" style="white-space: pre-wrap;"><code>${
      node[NodeProp.FILTER]
    }</code></pre>`;
  });

  const indexRecheckTooltip = computed((): string => {
    return `Recheck condition:<br><pre class="mb-0" style="white-space: pre-wrap;"><code>${
      node[NodeProp.RECHECK_COND]
    }</code></pre>`;
  });

  const isNeverExecuted = computed((): boolean => {
    return !!store.stats.executionTime && !node[NodeProp.ACTUAL_LOOPS];
  });

  const isParallelAware = computed((): boolean => {
    return node[NodeProp.PARALLEL_AWARE];
  });

  const bucketsBatchesClass = computed(() => {
    let c;
    const i = node[NodeProp.HASH_BATCHES] as number;
    if (i > 1) {
      c = 3;
    }
    if (c) {
      return "c-" + c;
    }
    return false;
  });

  const workersLaunchedCount = computed((): number => {
    console.warn("Make sure it works for workers that are not array");
    if (node[NodeProp.WORKERS_LAUNCHED]) {
      return node[NodeProp.WORKERS_LAUNCHED] as number;
    }
    if (node[NodeProp.WORKERS_LAUNCHED_BY_GATHER]) {
      return node[NodeProp.WORKERS_LAUNCHED_BY_GATHER] as number;
    }
    const workers = node[NodeProp.WORKERS] as Worker[];
    return workers ? workers.length : NaN;
  });

  const workersPlannedCount = computed((): number => {
    return (
      (node[NodeProp.WORKERS_LAUNCHED] as number) ||
      (node[NodeProp.WORKERS_PLANNED_BY_GATHER] as number)
    );
  });

  const workersPlannedCountReversed = computed((): number[] => {
    const workersPlanned = node[NodeProp.WORKERS_PLANNED_BY_GATHER];
    return [...Array(workersPlanned).keys()].slice().reverse();
  });

  const estimateFactorPercent = computed((): number => {
    switch (node[NodeProp.PLANNER_ESTIMATE_FACTOR]) {
      case Infinity:
        return 100;
      case 1:
        return 0;
      default:
        return (
          ((node[NodeProp.PLANNER_ESTIMATE_FACTOR] || 0) / store.stats.maxEstimateFactor) * 100
        );
    }
  });

  const sharedHitPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_SHARED_HIT_BLOCKS] /
        store.stats.maxBlocks?.[BufferLocation.shared]) *
      100
    );
  });

  const sharedReadPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_SHARED_READ_BLOCKS] /
        store.stats.maxBlocks?.[BufferLocation.shared]) *
      100
    );
  });

  const sharedDirtiedPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_SHARED_DIRTIED_BLOCKS] /
        store.stats.maxBlocks?.[BufferLocation.shared]) *
      100
    );
  });

  const sharedWrittenPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_SHARED_WRITTEN_BLOCKS] /
        store.stats.maxBlocks?.[BufferLocation.shared]) *
      100
    );
  });

  const tempReadPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_TEMP_READ_BLOCKS] / store.stats.maxBlocks?.[BufferLocation.temp]) *
      100
    );
  });

  const tempWrittenPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_TEMP_WRITTEN_BLOCKS] /
        store.stats.maxBlocks?.[BufferLocation.temp]) *
      100
    );
  });

  const localHitPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_LOCAL_HIT_BLOCKS] / store.stats.maxBlocks?.[BufferLocation.local]) *
      100
    );
  });

  const localReadPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_LOCAL_READ_BLOCKS] / store.stats.maxBlocks?.[BufferLocation.local]) *
      100
    );
  });

  const localDirtiedPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_LOCAL_DIRTIED_BLOCKS] /
        store.stats.maxBlocks?.[BufferLocation.local]) *
      100
    );
  });

  const localWrittenPercent = computed((): number => {
    return (
      (node[NodeProp.EXCLUSIVE_LOCAL_WRITTEN_BLOCKS] /
        store.stats.maxBlocks?.[BufferLocation.local]) *
      100
    );
  });

  const rowsTooltip = computed((): string => {
    return ["Rows: ", rows(node[NodeProp.ACTUAL_ROWS_REVISED] as number)].join("");
  });

  const estimateFactorTooltip = computed((): string => {
    const estimateFactor = node[NodeProp.PLANNER_ESTIMATE_FACTOR];
    const estimateDirection = node[NodeProp.PLANNER_ESTIMATE_DIRECTION];
    let text = "";
    if (estimateFactor === undefined || estimateDirection === undefined) {
      return "N/A";
    }
    switch (estimateDirection) {
      case EstimateDirection.over:
        text += "Over";
        break;
      case EstimateDirection.under:
        text += "Under";
        break;
      default:
        text += "Correctly";
    }
    text += " estimated";
    text += estimateFactor !== 1 ? " by <b>" + factor(estimateFactor) + "</b>" : "";
    text += "<br>";
    text += `Rows: ${rows(node[NodeProp.ACTUAL_ROWS_REVISED])} `;
    text += `(${rows(node[NodeProp.PLAN_ROWS_REVISED] as number)} planned)`;
    return text;
  });

  const costTooltip = computed((): string => {
    return ["Cost: ", rows(node[NodeProp.EXCLUSIVE_COST] as number)].join("");
  });

  const rowsRemovedTooltip = computed((): string => {
    return `${NodeProp[rowsRemovedProp]}: ${tilde.value}${rows(rowsRemoved.value)}`;
  });

  const rowsIsFractional = computed((): boolean => {
    return !!node[NodeProp.ACTUAL_ROWS_FRACTIONAL];
  });

  const hasSeveralLoops = computed((): boolean => {
    return (node[NodeProp.ACTUAL_LOOPS] as number) > 1;
  });

  const tilde = computed((): string => {
    return !rowsIsFractional.value && hasSeveralLoops.value ? "~" : "";
  });

  const approximativeTooltip = `<b>Value may not be accurate.</b><br />It couldn't be computed precisely because there are several loops and rows count is an average value.`;

  const isApproximative = !rowsIsFractional.value && hasSeveralLoops.value;

  const buffersByLocationTooltip = computed(() => (location: BufferLocation): string => {
    let text = "";
    let hit;
    let read;
    let written;
    let dirtied;
    switch (location) {
      case BufferLocation.shared:
        hit = node[NodeProp.EXCLUSIVE_SHARED_HIT_BLOCKS];
        read = node[NodeProp.EXCLUSIVE_SHARED_READ_BLOCKS];
        dirtied = node[NodeProp.EXCLUSIVE_SHARED_DIRTIED_BLOCKS];
        written = node[NodeProp.EXCLUSIVE_SHARED_WRITTEN_BLOCKS];
        break;
      case BufferLocation.temp:
        read = node[NodeProp.EXCLUSIVE_TEMP_READ_BLOCKS];
        written = node[NodeProp.EXCLUSIVE_TEMP_WRITTEN_BLOCKS];
        break;
      case BufferLocation.local:
        hit = node[NodeProp.EXCLUSIVE_LOCAL_HIT_BLOCKS];
        read = node[NodeProp.EXCLUSIVE_LOCAL_READ_BLOCKS];
        dirtied = node[NodeProp.EXCLUSIVE_LOCAL_DIRTIED_BLOCKS];
        written = node[NodeProp.EXCLUSIVE_LOCAL_WRITTEN_BLOCKS];
        break;
    }
    text += '<table class="table table-sm table-borderless mb-0">';
    text += hit ? '<tr><td>Hit:</td><td class="text-end">' + blocks(hit, true) + "</td></tr>" : "";
    text += read
      ? '<tr><td>Read:</td><td class="text-end">' + blocks(read, true) + "</td></tr>"
      : "";
    text += dirtied
      ? '<tr><td>Dirtied:</td><td class="text-end">' + blocks(dirtied, true) + "</td></tr>"
      : "";
    text += written
      ? '<tr><td>Written:</td><td class="text-end">' + blocks(written, true) + "</td></tr>"
      : "";
    text += "</table>";

    if (!hit && !read && !dirtied && !written) {
      text = " N/A";
    }

    switch (location) {
      case BufferLocation.shared:
        text = "Shared Blocks:" + text;
        break;
      case BufferLocation.temp:
        text = "Temp Blocks:" + text;
        break;
      case BufferLocation.local:
        text = "Local Blocks:" + text;
        break;
    }
    return text;
  });

  const buffersByMetricTooltip = computed(() => (metric: NodeProp): string => {
    let text = '<table class="table table-sm table-borderless mb-0">';
    text += `<tr><td>${metric}:</td><td class="text-end">`;
    if (node[metric]) {
      text += `${blocks(node[metric] as number, true)}</td></tr>`;
    }
    return text;
  });

  const heapFetchesTooltip = computed((): string => {
    return `Heap Fetches: ${node[NodeProp.HEAP_FETCHES]?.toLocaleString()}`;
  });

  // returns the formatted prop
  function formattedProp(propName: keyof typeof NodeProp) {
    const property = NodeProp[propName];
    const value = node[property];
    return formatNodeProp(property, value);
  }

  return {
    approximativeTooltip,
    barColor,
    barWidth,
    bucketsBatchesClass,
    buffersByLocationTooltip,
    buffersByMetricTooltip,
    costClass,
    costTooltip,
    durationClass,
    estimateFactorPercent,
    estimateFactorTooltip,
    estimationClass,
    executionTimePercent,
    filterTooltip,
    filterDetailTooltip,
    formattedProp,
    heapFetchesClass,
    heapFetchesTooltip,
    highlightValue,
    indexRecheckTooltip,
    isApproximative,
    isNeverExecuted,
    isParallelAware,
    localDirtiedPercent,
    localHitPercent,
    localReadPercent,
    localWrittenPercent,
    nodeName,
    plannerRowEstimateDirection,
    plannerRowEstimateValue,
    rowsRemoved,
    rowsRemovedClass,
    rowsRemovedPercent,
    rowsRemovedPercentString,
    rowsRemovedProp,
    rowsRemovedTooltip,
    rowsTooltip,
    sharedDirtiedPercent,
    sharedHitPercent,
    sharedReadPercent,
    sharedWrittenPercent,
    tempReadPercent,
    tempWrittenPercent,
    tilde,
    workersLaunchedCount,
    workersPlannedCount,
    workersPlannedCountReversed,
  };
}
