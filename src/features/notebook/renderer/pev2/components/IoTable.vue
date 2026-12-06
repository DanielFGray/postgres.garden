<script lang="ts" setup>
import { NodeProp, Scope } from "@/parse/enums";
import type { IPlanning, Node } from "@/parse/interfaces";
import IoTimingsRow from "@/components/IoTimingsRow.vue";
import PlanningIoTimingsRow from "@/components/PlanningIoTimingsRow.vue";

interface Props {
  object: Node | IPlanning;
  exclusive?: boolean;
}
const props = withDefaults(defineProps<Props>(), {
  exclusive: () => false,
});

const object = props.object;
const exclusive = props.exclusive;

// Note: IPlanning doesn't have exclusive properties
const shouldShow = exclusive
  ? (object as Node)[NodeProp.EXCLUSIVE_IO_READ_TIME] ||
    (object as Node)[NodeProp.EXCLUSIVE_IO_WRITE_TIME] ||
    (object as Node)[NodeProp.EXCLUSIVE_SHARED_IO_READ_TIME] ||
    (object as Node)[NodeProp.EXCLUSIVE_SHARED_IO_WRITE_TIME] ||
    (object as Node)[NodeProp.EXCLUSIVE_LOCAL_IO_READ_TIME] ||
    (object as Node)[NodeProp.EXCLUSIVE_LOCAL_IO_WRITE_TIME] ||
    (object as Node)[NodeProp.EXCLUSIVE_TEMP_IO_READ_TIME] ||
    (object as Node)[NodeProp.EXCLUSIVE_TEMP_IO_WRITE_TIME]
  : object[NodeProp.IO_READ_TIME] ||
    object[NodeProp.IO_WRITE_TIME] ||
    object[NodeProp.SHARED_IO_READ_TIME] ||
    object[NodeProp.SHARED_IO_WRITE_TIME] ||
    (object as Node)[NodeProp.LOCAL_IO_READ_TIME] ||
    (object as Node)[NodeProp.LOCAL_IO_WRITE_TIME] ||
    object[NodeProp.TEMP_IO_READ_TIME] ||
    object[NodeProp.TEMP_IO_WRITE_TIME];

function isNode(obj: Node | IPlanning): obj is Node {
  return NodeProp.EXCLUSIVE_IO_READ_TIME in obj;
}
</script>

<template>
  <table class="table table-sm" v-if="shouldShow">
    <thead>
      <tr>
        <th class="text-nowrap">I/O Timings</th>
        <td class="text-end" width="50%">Read</td>
        <td class="text-end" width="50%">Write</td>
      </tr>
    </thead>
    <tbody>
      <!-- No temp IO: only one line for all IOs is needed -->
      <IoTimingsRow :node="object as Node" :exclusive="exclusive" v-if="isNode(object)" />
      <PlanningIoTimingsRow :object="object as IPlanning" v-else />
      <IoTimingsRow
        :node="object as Node"
        :scope="Scope.SHARED"
        :exclusive="exclusive"
        v-if="isNode(object)"
      />
      <PlanningIoTimingsRow :object="object as IPlanning" :scope="Scope.SHARED" v-else />
      <IoTimingsRow
        :node="object as Node"
        :scope="Scope.LOCAL"
        :exclusive="exclusive"
        v-if="isNode(object)"
      />
      <PlanningIoTimingsRow :object="object as IPlanning" :scope="Scope.LOCAL" v-else />
      <IoTimingsRow
        :node="object as Node"
        :scope="Scope.TEMP"
        :exclusive="exclusive"
        v-if="isNode(object)"
      />
      <PlanningIoTimingsRow :object="object as IPlanning" :scope="Scope.TEMP" v-else />
    </tbody>
  </table>
</template>
