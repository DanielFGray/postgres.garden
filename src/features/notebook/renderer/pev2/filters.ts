// The renderer-side filters: the pure formatters re-exported from ./parse,
// plus the two prop types that render through Vue apps. Everything a .vue
// component imports stays on `@/filters`, so the vendored components keep
// their imports while the pure half lives in parse/.
import _ from "lodash";
import { createApp } from "vue";
import { EstimateDirection, nodePropTypes, PropType } from "@parse/enums";
import type { JIT } from "@parse/interfaces";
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
} from "@parse/formatters";

function sortGroups(value: string): string {
  const app = createApp(SortGroup, { sortGroup: value }).mount(document.createElement("div"));
  return app.$el.outerHTML;
}

function jit(value: JIT): string {
  const app = createApp(JitDetails, { jit: value }).mount(document.createElement("div"));
  return app.$el.outerHTML;
}

export function formatNodeProp(key: string, value: unknown): string {
  if (_.has(nodePropTypes, key)) {
    if (nodePropTypes[key] === PropType.duration) {
      return duration(value as number);
    } else if (nodePropTypes[key] === PropType.boolean) {
      return value ? "yes" : "no";
    } else if (nodePropTypes[key] === PropType.cost) {
      return cost(value as number);
    } else if (nodePropTypes[key] === PropType.rows) {
      return rows(value as number);
    } else if (nodePropTypes[key] === PropType.loops) {
      return loops(value as number);
    } else if (nodePropTypes[key] === PropType.factor) {
      return factor(value as number);
    } else if (nodePropTypes[key] === PropType.estimateDirection) {
      switch (value) {
        case EstimateDirection.over:
          return '<i class="fa fa-arrow-up"></i> over';
        case EstimateDirection.under:
          return '<i class="fa fa-arrow-down"></i> under';
        default:
          return "-";
      }
    } else if (nodePropTypes[key] === PropType.json) {
      return JSON.stringify(value, null, 2);
    } else if (nodePropTypes[key] === PropType.bytes) {
      return bytes(value as number);
    } else if (nodePropTypes[key] === PropType.kilobytes) {
      return kilobytes(value as number);
    } else if (nodePropTypes[key] === PropType.blocks) {
      return blocks(value as number, true);
    } else if (nodePropTypes[key] === PropType.list) {
      return list(value as string[]);
    } else if (nodePropTypes[key] === PropType.sortGroups) {
      return sortGroups(value as string);
    } else if (nodePropTypes[key] === PropType.transferRate) {
      return transferRate(value as number);
    } else if (nodePropTypes[key] === PropType.jit) {
      return jit(value as JIT);
    }
  }
  return _.escape(value as unknown as string);
}

export function pgsql_(text: string) {
  return hljs.highlight(text, { language: "pgsql" }).value;
}

export function json_(text: string) {
  return hljs.highlight(text, { language: "json" }).value;
}
