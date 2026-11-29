// The renderer-side filters: the pure formatters re-exported from parse/, and
// the property formatter map (ported from upstream's formatProp) keyed by
// NodeProp, which covers the newer parsed props (grouping sets, hash
// buckets, planning memory, memoize, serialization). The two prop types that
// render through Vue apps live here, not in parse/.
import _ from "lodash";
import { createApp } from "vue";
import { EstimateDirection, NodeProp, SortSpaceType } from "@parse/enums";
import type { GroupingSet, JIT, SortGroups } from "@parse/interfaces";
import SortGroup from "@/components/SortGroup.vue";
import JitDetails from "@/components/JitDetails.vue";
import hljs from "highlight.js/lib/core";
import pgsql from "highlight.js/lib/languages/pgsql";
hljs.registerLanguage("pgsql", pgsql);

import json from "highlight.js/lib/languages/json";
hljs.registerLanguage("json", json);

export {
  blocks,
  blocksAsBytes,
  bytes,
  cost,
  duration,
  durationClass,
  factor,
  formatBytes,
  keysToString,
  kilobytes,
  list,
  loops,
  percent,
  rows,
  sortKeys,
  transferRate,
  truncate,
} from "@/parse/formatters";

function formatKilobytes(value: unknown): string {
  return kilobytes(value as number);
}

function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function formatBoolean(value: unknown): string {
  return (value as boolean) ? "yes" : "no";
}

function formatEstimateDirection(value: unknown): string {
  // Unicode arrows: font-awesome isn't loaded in this webview.
  switch (value) {
    case EstimateDirection.over:
      return "▲ over";
    case EstimateDirection.under:
      return "▼ under";
    default:
      return "-";
  }
}

function formatSortSpaceType(value: unknown): string {
  switch (value) {
    case SortSpaceType.memory:
      return "in <b>Memory</b>";
    case SortSpaceType.disk:
      return "on <b>Disk</b>";
    default:
      console.error("Unsupported Sort Space Type");
      return "-";
  }
}

function formatGroupingSets(value: unknown): string {
  const items = (value as GroupingSet[]).map((set) => {
    if (_.has(set, NodeProp.SORT_KEY)) {
      return `<li>Sort Key: ${set[NodeProp.SORT_KEY]}<br>Group Keys: ${set[NodeProp.GROUP_KEYS]}<br></li>`;
    }

    if (_.has(set, NodeProp.HASH_KEYS)) {
      const keys = (set[NodeProp.HASH_KEYS] ?? []).map((key) => key.join(", "));
      return `<li>Hash Keys: ${keys}</li>`;
    }

    if (_.has(set, NodeProp.GROUP_KEYS)) {
      const keys = (set[NodeProp.GROUP_KEYS] ?? [])
        .map((key) => `<li>${key.length ? key.join(", ") : "()"}</li>`)
        .join("");
      return `<li>Group Keys: <ul>${keys}</ul></li>`;
    }

    return "<li></li>";
  });

  return `<ul>${items.join("")}</ul>`;
}

function sortGroups(value: string): string {
  const app = createApp(SortGroup, { sortGroup: value }).mount(document.createElement("div"));
  return app.$el.outerHTML;
}

function jit(value: JIT): string {
  const app = createApp(JitDetails, { jit: value }).mount(document.createElement("div"));
  return app.$el.outerHTML;
}

type Formatter = (value: unknown) => string;

const nodePropFormatters: Partial<Record<keyof typeof NodeProp, Formatter>> = {
  [NodeProp.ACTUAL_LOOPS]: loops,
  [NodeProp.ACTUAL_ROWS]: rows,
  [NodeProp.ACTUAL_ROWS_FRACTIONAL]: formatBoolean,
  [NodeProp.ACTUAL_ROWS_REVISED]: rows,
  [NodeProp.ACTUAL_STARTUP_TIME]: duration,
  [NodeProp.ACTUAL_TOTAL_TIME]: duration,
  [NodeProp.AVERAGE_IO_READ_SPEED]: transferRate,
  [NodeProp.AVERAGE_IO_WRITE_SPEED]: transferRate,
  [NodeProp.AVERAGE_LOCAL_IO_READ_SPEED]: transferRate,
  [NodeProp.AVERAGE_LOCAL_IO_WRITE_SPEED]: transferRate,
  [NodeProp.AVERAGE_SHARED_IO_READ_SPEED]: transferRate,
  [NodeProp.AVERAGE_SHARED_IO_WRITE_SPEED]: transferRate,
  [NodeProp.AVERAGE_SUM_IO_READ_SPEED]: transferRate,
  [NodeProp.AVERAGE_SUM_IO_WRITE_SPEED]: transferRate,
  [NodeProp.AVERAGE_TEMP_IO_READ_SPEED]: transferRate,
  [NodeProp.AVERAGE_TEMP_IO_WRITE_SPEED]: transferRate,
  [NodeProp.DISK_USAGE]: formatKilobytes,
  [NodeProp.EXCLUSIVE_AVERAGE_IO_READ_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_AVERAGE_IO_WRITE_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_AVERAGE_LOCAL_IO_READ_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_AVERAGE_LOCAL_IO_WRITE_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_AVERAGE_SHARED_IO_READ_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_AVERAGE_SHARED_IO_WRITE_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_AVERAGE_TEMP_IO_READ_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_AVERAGE_TEMP_IO_WRITE_SPEED]: transferRate,
  [NodeProp.EXCLUSIVE_COST]: cost,
  [NodeProp.EXCLUSIVE_DURATION]: duration,
  [NodeProp.EXCLUSIVE_IO_READ_TIME]: duration,
  [NodeProp.EXCLUSIVE_IO_WRITE_TIME]: duration,
  [NodeProp.EXCLUSIVE_LOCAL_DIRTIED_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_LOCAL_HIT_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_LOCAL_IO_READ_TIME]: duration,
  [NodeProp.EXCLUSIVE_LOCAL_IO_WRITE_TIME]: duration,
  [NodeProp.EXCLUSIVE_LOCAL_READ_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_LOCAL_WRITTEN_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_SHARED_DIRTIED_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_SHARED_HIT_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_SHARED_IO_READ_TIME]: duration,
  [NodeProp.EXCLUSIVE_SHARED_IO_WRITE_TIME]: duration,
  [NodeProp.EXCLUSIVE_SHARED_READ_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_SHARED_WRITTEN_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_TEMP_IO_READ_TIME]: duration,
  [NodeProp.EXCLUSIVE_TEMP_IO_WRITE_TIME]: duration,
  [NodeProp.EXCLUSIVE_TEMP_READ_BLOCKS]: blocks,
  [NodeProp.EXCLUSIVE_TEMP_WRITTEN_BLOCKS]: blocks,
  [NodeProp.FULL_SORT_GROUPS]: sortGroups,
  [NodeProp.GROUPING_SETS]: formatGroupingSets,
  [NodeProp.HASHAGG_BATCHES]: rows,
  [NodeProp.HASH_BATCHES]: rows,
  [NodeProp.HASH_BUCKETS]: rows,
  [NodeProp.IO_READ_TIME]: duration,
  [NodeProp.IO_WRITE_TIME]: duration,
  [NodeProp.JIT]: jit,
  [NodeProp.LOCAL_DIRTIED_BLOCKS]: blocks,
  [NodeProp.LOCAL_HIT_BLOCKS]: blocks,
  [NodeProp.LOCAL_IO_READ_TIME]: duration,
  [NodeProp.LOCAL_IO_WRITE_TIME]: duration,
  [NodeProp.LOCAL_READ_BLOCKS]: blocks,
  [NodeProp.LOCAL_WRITTEN_BLOCKS]: blocks,
  [NodeProp.ORIGINAL_HASH_BATCHES]: rows,
  [NodeProp.ORIGINAL_HASH_BUCKETS]: rows,
  [NodeProp.OUTPUT]: list,
  [NodeProp.PARALLEL_AWARE]: formatBoolean,
  [NodeProp.PEAK_MEMORY_USAGE]: formatKilobytes,
  [NodeProp.PLANNED_PARTITIONS]: rows,
  [NodeProp.PLANNER_ESTIMATE_DIRECTION]: formatEstimateDirection,
  [NodeProp.PLANNER_ESTIMATE_FACTOR]: factor,
  [NodeProp.PLAN_ROWS]: rows,
  [NodeProp.PLAN_ROWS_REVISED]: rows,
  [NodeProp.PLAN_WIDTH]: formatBytes,
  [NodeProp.PRESORTED_KEY]: list,
  [NodeProp.PRE_SORTED_GROUPS]: sortGroups,
  [NodeProp.ROWS_REMOVED_BY_FILTER]: rows,
  [NodeProp.ROWS_REMOVED_BY_FILTER_REVISED]: rows,
  [NodeProp.ROWS_REMOVED_BY_INDEX_RECHECK]: rows,
  [NodeProp.ROWS_REMOVED_BY_INDEX_RECHECK_REVISED]: rows,
  [NodeProp.ROWS_REMOVED_BY_JOIN_FILTER]: rows,
  [NodeProp.ROWS_REMOVED_BY_JOIN_FILTER_REVISED]: rows,
  [NodeProp.SHARED_DIRTIED_BLOCKS]: blocks,
  [NodeProp.SHARED_HIT_BLOCKS]: blocks,
  [NodeProp.SHARED_IO_READ_TIME]: duration,
  [NodeProp.SHARED_IO_WRITE_TIME]: duration,
  [NodeProp.SHARED_READ_BLOCKS]: blocks,
  [NodeProp.SHARED_WRITTEN_BLOCKS]: blocks,
  [NodeProp.SORT_KEY]: list,
  [NodeProp.SORT_SPACE_USED]: formatKilobytes,
  [NodeProp.SORT_SPACE_TYPE]: formatSortSpaceType,
  [NodeProp.STARTUP_COST]: cost,
  [NodeProp.SUM_IO_READ_TIME]: duration,
  [NodeProp.SUM_IO_WRITE_TIME]: duration,
  [NodeProp.TEMP_IO_READ_TIME]: duration,
  [NodeProp.TEMP_IO_WRITE_TIME]: duration,
  [NodeProp.TEMP_READ_BLOCKS]: blocks,
  [NodeProp.TEMP_WRITTEN_BLOCKS]: blocks,
  [NodeProp.TOTAL_COST]: cost,
  [NodeProp.WAL_BYTES]: formatBytes,
  [NodeProp.WAL_FPI]: rows,
  [NodeProp.WAL_RECORDS]: rows,
  [NodeProp.WORKERS]: formatJson,
};

export function formatNodeProp(key: string, value: unknown): string {
  const formatter = nodePropFormatters[key as keyof typeof NodeProp];
  if (formatter) return formatter(value);
  return _.escape(value as unknown as string);
}

export function pgsql_(text: string) {
  return hljs.highlight(text, { language: "pgsql" }).value;
}

export function json_(text: string) {
  return hljs.highlight(text, { language: "json" }).value;
}

export type SortGroupsCompat = SortGroups;
void SortGroupsCompat;
