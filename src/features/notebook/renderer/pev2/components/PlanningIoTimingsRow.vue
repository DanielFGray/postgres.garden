<script lang="ts" setup>
import * as _ from "lodash";

import { Scope, toProperty } from "@/parse/enums";
import { blocksAsBytes, formatNodeProp } from "@/filters";
import type { IPlanning } from "@/parse/interfaces";

interface Props {
  object: IPlanning;
  scope?: Scope;
}
const props = defineProps<Props>();

const object = props.object;
const scope = props.scope ? `${props.scope}_`.toUpperCase() : "";
const name = props.scope ? _.capitalize(props.scope) : "Shared/Local";

const readTimeProp = toProperty(scope + "IO_READ_TIME") as keyof IPlanning;
const readSpeedProp = toProperty("AVERAGE_" + scope + "IO_READ_SPEED") as keyof IPlanning;
const readBlocksProp = toProperty(scope + "READ_BLOCKS") as keyof IPlanning;
const writeTimeProp = toProperty(scope + "IO_WRITE_TIME") as keyof IPlanning;
const writeSpeedProp = toProperty("AVERAGE_" + scope + "IO_WRITE_SPEED") as keyof IPlanning;
const writtenBlocksProp = toProperty(scope + "WRITTEN_BLOCKS") as keyof IPlanning;
</script>

<template>
  <tr v-if="object[readTimeProp] || object[writeTimeProp]">
    <td>{{ name }}</td>
    <td class="text-end" v-if="object[readTimeProp]">
      {{ formatNodeProp(readTimeProp, object[readTimeProp]) }}
      <br />
      <small>{{ blocksAsBytesPure(object[readBlocksProp] as number) }}</small>
      <br />
      <small>~{{ formatNodeProp(readSpeedProp, object[readSpeedProp]) }}</small>
    </td>
    <td class="text-end" v-else>-</td>
    <td class="text-end" v-if="object[writeTimeProp]">
      {{ formatNodeProp(writeTimeProp, object[writeTimeProp]) }}
      <br />
      <small>{{ blocksAsBytesPure(object[writtenBlocksProp] as number) }}</small>
      <br />
      <small>~{{ formatNodeProp(writeSpeedProp, object[writeSpeedProp]) }}</small>
    </td>
    <td class="text-end" v-else>-</td>
  </tr>
</template>
