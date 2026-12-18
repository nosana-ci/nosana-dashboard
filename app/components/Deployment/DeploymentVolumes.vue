<template>
  <section
    class="dep-volumes"
    aria-labelledby="dep-volumes-heading"
    :aria-busy="loading || mounting || Boolean(unmountingName)"
  >
    <div class="volumes-head">
      <h2 id="dep-volumes-heading" class="title is-5 mb-0">
        Volumes
        <span class="vol-count-chip ml-2">{{ totalCount }}</span>
      </h2>
      <button
        v-if="canManageHotVolumes && hasSessionAuth"
        ref="mountButton"
        type="button"
        class="button is-small is-quiet"
        :disabled="mountDisabled"
        :aria-expanded="addingVolume"
        aria-controls="hot-volume-form"
        @click="openMountForm"
      >
        Mount volume
      </button>
    </div>

    <p v-if="totalCount > 0 && confidential" class="volumes-privacy" role="note">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <span>
        <strong>Private delivery active.</strong> S3 credentials are delivered
        directly to nodes and never pinned to IPFS.
      </span>
    </p>

    <div v-if="error" class="vol-notice is-error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="button is-small is-quiet" @click="reload">
        Try again
      </button>
    </div>

    <div v-if="actionError && !addingVolume" class="vol-notice is-error" role="alert">
      <span>{{ actionError }}</span>
      <button type="button" class="button is-small is-quiet" @click="clearNotices">
        Dismiss
      </button>
    </div>

    <div v-if="flushWarning" class="vol-notice is-warn" role="status">
      <span>{{ flushWarning }}</span>
      <button type="button" class="button is-small is-quiet" @click="clearNotices">
        Dismiss
      </button>
    </div>

    <HotVolumeForm
      v-if="addingVolume"
      id="hot-volume-form"
      :eligible-ops="eligibleOps"
      :existing-volumes="attachedVolumes"
      :static-volume-names="staticVolumeNames"
      :disabled="mounting"
      :submit-error="actionError"
      @submit="handleMountSubmit"
      @cancel="closeMountForm"
    />

    <div v-if="loading && !totalCount && !addingVolume" class="vol-empty" role="status">
      Loading volumes…
    </div>

    <div v-else-if="!totalCount && !addingVolume" class="vol-empty">
      <p class="vol-empty-title">No volumes mounted</p>
      <p class="vol-empty-sub">
        Mount an S3 bucket live into running containers, under
        <code class="is-family-monospace">{{ CONTAINER_VOLUMES_ROOT }}/</code>
        or at any path you choose, without restarting the deployment.
      </p>
    </div>

    <div v-if="totalCount" class="volumes-list">
      <VolumeCard
        v-for="vol in attachedVolumes"
        :key="vol.id"
        :volume="toAttachedCardData(vol)"
        :can-browse="Boolean(credentialsFor(vol.name))"
        :can-unmount="canManageHotVolumes && hasSessionAuth"
        :unmounting="unmountingName === vol.name"
        @browse="browseAttachedVolume(vol)"
        @unmount="handleUnmount(vol, $event.opId)"
      />

      <VolumeCard
        v-for="volume in revisionOnlyVolumes"
        :key="volume.id"
        :volume="volume"
        can-browse
        @browse="emit('browse', volume)"
      />
    </div>

    <p
      v-if="failedJobs.length && !mounting && !unmountingName"
      class="notification is-warning is-light mb-0"
      role="status"
    >
      Volume changes could not be applied to {{ failedJobs.length }} running
      {{ failedJobs.length === 1 ? "job" : "jobs" }}.
    </p>
  </section>
</template>

<script setup lang="ts">
import type {
  DeploymentAttachVolumeBody,
  DeploymentVolume,
} from "@nosana/api";
import type { JobDefinition } from "@nosana/kit";
import { useWallet } from "@nosana/solana-vue";
import type { DeployVolume, S3VolumeForm } from "~/utils/deployVolumes";
import {
  CONTAINER_VOLUMES_ROOT,
  MAX_HOT_VOLUMES,
  collectHotVolumeOps,
  deploymentVolumeMounts,
  deploymentVolumeS3Form,
  deploymentVolumeToDeployVolume,
} from "~/utils/hotVolumes";
import { useDeploymentVolumes } from "~/composables/useDeploymentVolumes";
import HotVolumeForm from "~/components/Deployment/HotVolumeForm.vue";
import VolumeCard, {
  type VolumeCardData,
} from "~/components/Deployment/VolumeCard.vue";

const props = defineProps<{
  deploymentId: string;
  definition: JobDefinition | null;
  volumes: DeployVolume[];
  confidential: boolean;
  canManageHotVolumes: boolean;
}>();

const emit = defineEmits<{
  browse: [volume: DeployVolume];
  unmounted: [volumeName: string];
}>();

const { connected } = useWallet();
const { isAuthenticated: superTokensAuth } = useSuperTokens();
const hasSessionAuth = computed(() => connected.value || superTokensAuth.value);

const addingVolume = ref(false);
const mountButton = ref<HTMLButtonElement | null>(null);

const {
  volumes: attachedVolumes,
  sessionCredentials,
  loading,
  error,
  mounting,
  unmountingName,
  actionError,
  flushWarning,
  failedJobs,
  reload,
  addVolume,
  unmountVolumeOp,
  clearNotices,
} = useDeploymentVolumes(() => props.deploymentId, hasSessionAuth);

const eligibleOps = computed(() => collectHotVolumeOps(props.definition));
const hasEligibleOp = computed(() => eligibleOps.value.some((op) => op.eligible));
const persistentRevisionVolumes = computed(() =>
  props.volumes.filter((v) => v.kind === "s3"),
);
const attachedNames = computed(
  () => new Set(attachedVolumes.value.map((v) => v.name)),
);
const revisionOnlyVolumes = computed(() =>
  persistentRevisionVolumes.value.filter((v) => !attachedNames.value.has(v.name)),
);
const staticVolumeNames = computed(() =>
  props.volumes
    .filter((v) => !attachedNames.value.has(v.name))
    .map((v) => v.name),
);
const totalCount = computed(
  () => attachedVolumes.value.length + revisionOnlyVolumes.value.length,
);
const mountDisabled = computed(
  () =>
    loading.value ||
    mounting.value ||
    addingVolume.value ||
    !hasEligibleOp.value ||
    attachedVolumes.value.length >= MAX_HOT_VOLUMES,
);

const credentialsFor = (name: string): S3VolumeForm | undefined => {
  const fromSession = sessionCredentials.value[name];
  if (fromSession) return fromSession;
  const fromRevision = persistentRevisionVolumes.value.find(
    (v) => v.name === name,
  );
  return fromRevision?.s3;
};

const toAttachedCardData = (volume: DeploymentVolume): VolumeCardData => ({
  id: volume.id,
  name: volume.name,
  s3: deploymentVolumeS3Form(volume, credentialsFor(volume.name)),
  mounts: deploymentVolumeMounts(volume, eligibleOps.value),
});

const openMountForm = () => {
  clearNotices();
  addingVolume.value = true;
};

const closeMountForm = async () => {
  addingVolume.value = false;
  clearNotices();
  await nextTick();
  mountButton.value?.focus();
};

const handleMountSubmit = async (
  body: DeploymentAttachVolumeBody,
  s3: S3VolumeForm,
) => {
  if (await addVolume(body, s3)) {
    addingVolume.value = false;
    await nextTick();
    mountButton.value?.focus();
  }
};

const handleUnmount = async (volume: DeploymentVolume, opId: string) => {
  const fullyRemoved = await unmountVolumeOp(volume, opId, eligibleOps.value);
  if (fullyRemoved) emit("unmounted", volume.name);
};

const browseAttachedVolume = (volume: DeploymentVolume) => {
  const mapped = deploymentVolumeToDeployVolume(
    volume,
    eligibleOps.value,
    credentialsFor(volume.name),
  );
  if (mapped) emit("browse", mapped);
};

watch(
  () => props.deploymentId,
  () => {
    addingVolume.value = false;
  },
);
</script>

<style lang="scss" scoped>
.dep-volumes { display: flex; flex-direction: column; gap: 1rem; }
.volumes-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.vol-count-chip { display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; background: $surface-track; color: $text-muted; }
.volumes-privacy {
  display: flex; align-items: flex-start; gap: 0.65rem; margin: 0; padding: 0.75rem 0.95rem;
  border-radius: 10px; border: 1px solid rgba($secondary, 0.35); background: rgba($secondary, 0.06);
  font-size: 0.85rem; line-height: 1.5; color: $text;
  svg { flex: none; width: 16px; height: 16px; margin-top: 2px; color: $secondary-text; }
}
.vol-notice {
  display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;
  padding: 0.65rem 0.95rem; border-radius: 10px; font-size: 0.84rem;
  &.is-error { border: 1px solid rgba(214, 69, 69, 0.35); background: rgba(214, 69, 69, 0.08); color: #d64545; }
  &.is-warn { border: 1px solid rgba(214, 158, 46, 0.45); background: rgba(214, 158, 46, 0.1); color: $text; }
}
.vol-empty { @include soft-panel; padding: 1.5rem 1.25rem; text-align: center; color: $text-muted; }
.vol-empty-title { margin: 0 0 0.25rem; font-weight: 600; color: $text; font-size: 0.9rem; }
.vol-empty-sub {
  margin: 0; font-size: 0.83rem;
  code { padding: 1px 5px; border-radius: 5px; background: $surface-sunken; color: $text; font-size: 0.78rem; }
}
.volumes-list { display: flex; flex-direction: column; gap: 1rem; }
html.dark-mode {
  .vol-empty-title { color: $white; }
  .vol-empty-sub { color: #8a948a; code { background: rgba($white, 0.08); color: #e8f0e8; } }
  .vol-count-chip { background: rgba($white, 0.08); color: #b4beb4; }
  .volumes-privacy {
    color: #d7e0d7; background: rgba($secondary, 0.08); border-color: rgba($secondary, 0.3);
    svg { color: $secondary; }
  }
  .vol-notice.is-warn { color: #f6e0b5; }
}
</style>
