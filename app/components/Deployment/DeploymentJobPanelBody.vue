<template>
  <p v-if="loading" class="section-empty" role="status">Loading job…</p>
  <p v-else-if="!job" class="section-empty">Job not found or delisted.</p>
  <Job
    v-else
    mode="panel"
    :job="job"
    :modal="modal"
    :endpoints="endpoints"
    :nosPrice="nosPrice"
    :isJobPoster="isJobPoster"
    :jobInfo="jobInfo"
    :deploymentId="deploymentId"
    :sshPublicKeys="sshPublicKeys"
    :sshKeysLoading="sshKeysLoading"
    :sshKeysError="sshKeysError"
    :hideFields="{ marketAddress: true, price: true, gpuPoolName: true }"
    :panel-tab="view"
    :panel-active="active"
    :auto-connect-op="autoConnectOp"
    :deployment-endpoints="deploymentEndpoints"
    @chat="emit('chat', $event)"
    @view="(nextView, opId) => emit('view', nextView, opId)"
  />
</template>

<script setup lang="ts">
import Job from "~/components/Job/Job.vue";
import { useDeploymentJobPage } from "~/composables/jobs/useDeploymentJobPage";
import type { LlmChatStatus } from "~/composables/jobs/useLlmEndpoint";

// One replica's data, mounted once and kept while the panel is open so its
// streams and shells survive switching to another replica.
const props = defineProps<{
  deploymentId: string;
  jobAddress: string;
  view: "details" | "containers" | "activity" | "chat";
  active: boolean;
  /** The job's state as the page's live job list holds it, so the record
   *  refreshes when the deployment stream reports the replica changed. */
  jobState?: string | number;
  autoConnectOp: string;
  /** The deployment's endpoint status, shown on the container cards. Named
   *  apart from the job's own `endpoints` map below. */
  deploymentEndpoints: Array<{
    opId: string;
    port: number | string;
    online: boolean;
  }>;
}>();
const emit = defineEmits<{
  chat: [status: LlmChatStatus | null];
  ops: [payload: { opIds: string[]; ready: boolean }];
  jobState: [state: number | undefined];
  view: [view: "logs" | "files", opId?: string];
}>();

const {
  job,
  modal,
  endpoints,
  nosPrice,
  isJobPoster,
  loading,
  jobInfo,
  sshPublicKeys,
  sshKeysLoading,
  sshKeysError,
} = useDeploymentJobPage(
  props.deploymentId,
  props.jobAddress,
  () => props.jobState,
);

watch(
  () => {
    const def = jobInfo.value?.jobDefinition ?? job.value?.jobDefinition;
    const ops = (def?.ops ?? [])
      .filter((op) => {
        const type = (op as { type?: string }).type;
        const image = (op as { args?: { image?: unknown } }).args?.image;
        return !type || type === "container/run" || Boolean(image);
      })
      .map((op) => op.id);
    return { opIds: ops, ready: !loading.value || Boolean(def) };
  },
  (payload) => emit("ops", payload),
  { immediate: true, deep: true },
);

watch(
  () => job.value?.state,
  (state) => emit("jobState", state),
  { immediate: true },
);
</script>
