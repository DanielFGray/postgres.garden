<script lang="ts" setup>
import { inject } from "vue";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { Tippy } from "vue-tippy";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";

import type { Node, ViewOptions } from "@/parse/interfaces";
import useNode from "@/node";
import { ViewOptionsKey } from "@/symbols";

const viewOptions = inject(ViewOptionsKey) as ViewOptions;

interface Props {
  node: Node;
}
const props = defineProps<Props>();

const { approximativeTooltip, isApproximative } = useNode(props.node, viewOptions);
</script>

<template>
  <Tippy allowHTML :content="approximativeTooltip" v-if="isApproximative">
    <FontAwesomeIcon :icon="faTriangleExclamation" class="text-muted" />
  </Tippy>
</template>
