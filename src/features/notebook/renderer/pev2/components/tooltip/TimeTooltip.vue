<script lang="ts" setup>
import type { Node } from "@/parse/interfaces";
import { NodeProp } from "@/parse/enums";
import { duration } from "@/parse/formatters";
interface Props {
  node: Node;
}
defineProps<Props>();
</script>

<template>
  Duration:
  <br />Exclusive: {{ duration(node[NodeProp.EXCLUSIVE_DURATION]) }}, Total:
  {{ duration(node[NodeProp.ACTUAL_TOTAL_TIME]) }}
</template>
