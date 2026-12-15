<template>
  <div class="storage-section">
    <DeployStorageSourcePicker
      :selected="buckets.length > 0"
      @select-byob="selectByob"
    />

    <div v-if="buckets.length" class="storage-list">
      <DeployStorageVolumeCard
        v-for="(bucket, index) in buckets"
        :key="bucket.id"
        :volume="bucket"
        :container-ops="containerOps"
        :errors="validation.byId[bucket.id]"
        @update="updateBucket(index, $event)"
        @remove="removeBucket(index)"
      />

      <div class="storage-config-foot">
        <button type="button" class="storage-add-more" @click="addBucket">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add another bucket
        </button>
      </div>

      <p class="storage-privacy" role="note">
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
          <strong>Private delivery enabled.</strong> Deployments with S3 buckets
          are sent directly to your node so bucket credentials are never
          published to IPFS.
        </span>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { JobDefinition } from "@nosana/kit";
import {
  applyS3Volumes,
  createDeployVolume,
  extractDeployVolumes,
  listContainerOps,
  type DeployVolume,
} from "~/utils/deployVolumes";
import { validateDeployVolumes } from "~/utils/deployVolumeValidation";

const props = defineProps<{
  jobDefinition: JobDefinition | null;
}>();

const emit = defineEmits<{
  "update:jobDefinition": [value: JobDefinition];
  /** Non-empty while any configured volume (S3 or local) is incomplete or invalid. */
  "storage-error": [message: string];
}>();

const extractS3 = (definition: JobDefinition | null): DeployVolume[] =>
  extractDeployVolumes(definition).filter((v) => v.kind === "s3");

const bucketSignature = (list: DeployVolume[]): string =>
  JSON.stringify(
    list.map(({ name, kind, s3, mounts }) => ({ name, kind, s3, mounts })),
  );

const buckets = ref<DeployVolume[]>(extractS3(props.jobDefinition));
let lastEmittedBuckets = bucketSignature(buckets.value);

const containerOps = computed(() => listContainerOps(props.jobDefinition));
const localVolumes = computed(() =>
  extractDeployVolumes(props.jobDefinition).filter((v) => v.kind === "local"),
);
const validation = computed(() =>
  validateDeployVolumes(
    [...localVolumes.value, ...buckets.value],
    props.jobDefinition,
  ),
);

watch(
  () => validation.value.blocker ?? "",
  (message) => emit("storage-error", message),
  { immediate: true },
);

const syncToJobDefinition = (nextBuckets: DeployVolume[]) => {
  buckets.value = nextBuckets;
  if (!props.jobDefinition) return;
  const updated = applyS3Volumes(props.jobDefinition, nextBuckets);
  lastEmittedBuckets = bucketSignature(extractS3(updated));
  emit("update:jobDefinition", updated);
};

watch(
  () => props.jobDefinition,
  (definition) => {
    if (!definition) {
      buckets.value = [];
      lastEmittedBuckets = "[]";
      return;
    }
    const incoming = extractS3(definition);
    const signature = bucketSignature(incoming);
    if (signature === lastEmittedBuckets) return;
    lastEmittedBuckets = signature;
    buckets.value = incoming;
  },
  { deep: true },
);

const selectByob = () => {
  if (!buckets.value.length) addBucket();
};

const addBucket = () => {
  const existing = [...localVolumes.value, ...buckets.value];
  const created = createDeployVolume("s3", existing, containerOps.value);
  syncToJobDefinition([...buckets.value, created]);
};

const updateBucket = (index: number, updated: DeployVolume) => {
  const next = buckets.value.map((item, i) => (i === index ? updated : item));
  syncToJobDefinition(next);
};

const removeBucket = (index: number) => {
  syncToJobDefinition(buckets.value.filter((_, i) => i !== index));
};
</script>

<style scoped lang="scss">
.storage-section {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.storage-config-foot {
  display: flex;
}

.storage-list {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.storage-add-more {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  border-radius: 9px;
  border: 1px dashed $border-strong;
  background: transparent;
  color: $text;
  font-family: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;

  svg {
    width: 13px;
    height: 13px;
  }

  &:hover {
    border-color: $secondary;
    color: $secondary-text;
  }
}

.storage-privacy {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  margin: 0;
  padding: 0.75rem 0.95rem;
  border-radius: 10px;
  border: 1px solid rgba($secondary, 0.35);
  background: rgba($secondary, 0.06);
  font-size: 0.82rem;
  line-height: 1.5;
  color: $text;

  svg {
    flex: none;
    width: 16px;
    height: 16px;
    margin-top: 2px;
    color: $secondary-text;
  }
}

html.dark-mode {
  .storage-add-more {
    border-color: rgba($white, 0.2);
    color: #e8f0e8;

    &:hover {
      border-color: $secondary;
      color: $secondary;
    }
  }

  .storage-privacy {
    color: #d7e0d7;
    background: rgba($secondary, 0.08);
    border-color: rgba($secondary, 0.3);

    svg {
      color: $secondary;
    }
  }
}
</style>
