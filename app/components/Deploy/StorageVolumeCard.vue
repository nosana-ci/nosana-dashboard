<template>
  <article class="vol-card" :class="{ 'is-collapsed': !open }">
    <header class="vol-head">
      <span
        class="vol-icon"
        :class="volume.kind === 's3' ? 'is-s3' : 'is-local'"
        aria-hidden="true"
      >
        <svg
          v-if="volume.kind === 's3'"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
        </svg>
        <DeployCategoryIcon v-else icon="storage" />
      </span>

      <div class="vol-head-meta">
        <div class="vol-head-title">
          <strong>{{ volume.name || "Untitled volume" }}</strong>
          <span class="vol-kind-pill" :class="`is-${volume.kind}`">
            {{ volume.kind === "s3" ? "S3 bucket" : "Local volume" }}
          </span>
        </div>
        <span class="vol-head-sub">{{ headerSummary }}</span>
      </div>

      <div class="vol-head-actions">
        <button
          type="button"
          class="vol-icon-btn"
          :aria-expanded="open"
          :aria-label="open ? 'Collapse volume' : 'Expand volume'"
          @click="open = !open"
        >
          <svg
            class="vol-chev"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <button
          type="button"
          class="vol-icon-btn is-danger"
          aria-label="Remove volume"
          @click="emit('remove')"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"
            />
          </svg>
        </button>
      </div>
    </header>

    <div v-show="open" class="vol-body">
      <div class="vol-field">
        <label class="label is-size-7" :for="`${fieldPrefix}-name`">
          Volume name
        </label>
        <input
          :id="`${fieldPrefix}-name`"
          :value="volume.name"
          class="input is-family-monospace"
          :class="{ 'is-danger': Boolean(errors?.name) }"
          type="text"
          spellcheck="false"
          placeholder="e.g. checkpoints"
          @input="updateName(($event.target as HTMLInputElement).value)"
        />
        <p v-if="errors?.name" class="help is-danger">{{ errors.name }}</p>
      </div>

      <DeployStorageS3Fields
        v-if="volume.kind === 's3'"
        :model-value="volume.s3"
        :field-prefix="fieldPrefix"
        :errors="errors"
        @update:model-value="updateS3"
      />

      <DeployStorageMountFields
        :model-value="volume.mounts"
        :container-ops="containerOps"
        :kind="volume.kind"
        :field-prefix="fieldPrefix"
        :mount-errors="errors?.mounts ?? {}"
        @update:model-value="updateMounts"
      />
    </div>
  </article>
</template>

<script setup lang="ts">
import type {
  ContainerOpRef,
  DeployVolume,
  S3VolumeForm,
  VolumeMount,
} from "~/utils/deployVolumes";
import type { VolumeFieldErrors } from "~/utils/deployVolumeValidation";

const props = defineProps<{
  volume: DeployVolume;
  containerOps: ContainerOpRef[];
  errors?: VolumeFieldErrors;
}>();

const emit = defineEmits<{
  update: [volume: DeployVolume];
  remove: [];
}>();

const open = ref(true);

const fieldPrefix = computed(
  () => `vol-${props.volume.id.replace(/[^a-zA-Z0-9_-]/g, "")}`,
);

const headerSummary = computed(() => {
  const paths = props.volume.mounts.map((m) => m.dest).filter(Boolean);
  const pathText = paths.length ? paths.join(", ") : "Not mounted";
  if (props.volume.kind === "s3" && props.volume.s3.bucket) {
    return `${props.volume.s3.bucket} → ${pathText}`;
  }
  return pathText;
});

const updateName = (name: string) => emit("update", { ...props.volume, name });
const updateS3 = (s3: S3VolumeForm) => emit("update", { ...props.volume, s3 });
const updateMounts = (mounts: VolumeMount[]) =>
  emit("update", { ...props.volume, mounts });
</script>

<style scoped lang="scss">
.vol-card {
  border: 1px solid $border-soft;
  border-radius: 12px;
  background: $white;
  overflow: hidden;
}

.vol-head {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.85rem 1rem;
}

.vol-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;

  svg {
    width: 18px;
    height: 18px;
  }

  &.is-s3 {
    color: $secondary-text;
    background: rgba($secondary, 0.12);
  }

  &.is-local {
    color: $text-muted;
    background: $surface-sunken;
  }
}

.vol-head-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.vol-head-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;

  strong {
    font-size: 0.92rem;
    color: $text;
  }
}

.vol-kind-pill {
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;

  &.is-s3 {
    background: rgba($secondary, 0.12);
    color: $secondary-text;
  }

  &.is-local {
    background: $surface-sunken;
    color: $text-muted;
  }
}

.vol-head-sub {
  font-family: $family-monospace;
  font-size: 0.75rem;
  color: $text-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vol-head-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.vol-icon-btn {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: $text-muted;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover {
    background: $surface-hover;
    color: $text;
  }

  &.is-danger:hover {
    background: rgba($danger, 0.1);
    color: $danger;
  }
}

.vol-chev {
  transition: transform 0.18s ease;
}

.vol-card.is-collapsed .vol-chev {
  transform: rotate(-90deg);
}

.vol-body {
  padding: 1rem;
  border-top: 1px solid $border-soft;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.vol-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;

  .label {
    margin: 0;
    color: $text;
    font-weight: 600;
  }

  .help {
    margin: 0;
    color: $text-muted;

    &.is-danger {
      color: $danger;
    }
  }
}

.input {
  border: 1px solid $border-soft;
  border-radius: $input-radius;
  background: $white;
  color: $text;
  box-shadow: none;
  font-size: 0.875rem;

  &:focus {
    border-color: $secondary;
    box-shadow: 0 0 0 3px rgba($secondary, 0.18);
  }

  &.is-danger {
    border-color: $danger;
  }
}

html.dark-mode {
  .vol-card {
    background: rgba($white, 0.03);
    border-color: rgba($white, 0.12);
  }

  .vol-body {
    border-top-color: rgba($white, 0.08);
  }

  .vol-head-title strong,
  .vol-field .label {
    color: $white;
  }

  .vol-icon.is-s3,
  .vol-kind-pill.is-s3 {
    color: $secondary;
    background: rgba($secondary, 0.14);
  }

  .vol-icon.is-local,
  .vol-kind-pill.is-local {
    color: #b5c0b5;
    background: rgba($white, 0.08);
  }

  .vol-head-sub,
  .vol-field .help:not(.is-danger) {
    color: #8a948a;
  }

  .vol-icon-btn:hover {
    color: $white;
  }

  .input {
    background: rgba($white, 0.05);
    border-color: rgba($white, 0.12);
    color: $white;

    &::placeholder {
      color: #6f7a6e;
    }

    &.is-danger {
      border-color: $danger;
    }
  }
}
</style>
