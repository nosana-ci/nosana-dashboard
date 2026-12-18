<template>
  <form class="av-form" @submit.prevent="handleSubmit">
    <div class="av-form-head">
      <div>
        <h3 class="av-form-title">Mount cloud volume</h3>
        <p class="av-form-sub">
          Attach an S3 bucket to the running containers at any path you choose,
          without restarting them. Containers the deployment starts later have
          it from the start.
        </p>
      </div>
    </div>

    <div class="av-name-field">
      <label class="label is-size-7" for="attach-volume-name">
        Volume name <span class="av-req">required</span>
      </label>
      <input
        id="attach-volume-name"
        ref="nameInput"
        v-model="name"
        type="text"
        class="input is-family-monospace"
        :class="{ 'is-danger': showNameError }"
        placeholder="checkpoints"
        spellcheck="false"
        autocomplete="off"
        :disabled="disabled"
        @blur="nameTouched = true"
        @keydown.esc.prevent="emit('cancel')"
      />
      <p v-if="showNameError" class="help is-danger" role="alert">
        {{ errors.name }}
      </p>
    </div>

    <DeployStorageS3Fields
      v-model="s3"
      field-prefix="attach-vol"
      :errors="s3FieldErrors"
    />

    <VolumeOpTargets
      v-model="opDrafts"
      :container-ops="containerOps"
      :target-errors="shownTargetErrors"
      :ops-error="submitted ? errors.ops : undefined"
      :disabled="disabled"
    />

    <p v-if="submitError" class="av-submit-err" role="alert">
      {{ submitError }}
    </p>

    <div class="av-form-actions">
      <button
        type="submit"
        class="button is-small is-secondary"
        :class="{ 'is-loading': disabled }"
        :disabled="disabled || !hasContainerOp"
      >
        Mount volume
      </button>
      <button
        type="button"
        class="button is-small is-quiet"
        :disabled="disabled"
        @click="emit('cancel')"
      >
        Cancel
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import type { DeploymentAttachVolumeBody, DeploymentVolume } from "@nosana/api";
import DeployStorageS3Fields from "~/components/Deploy/StorageS3Fields.vue";
import VolumeOpTargets from "~/components/Deployment/VolumeOpTargets.vue";
import type { S3VolumeForm } from "~/utils/deployVolumes";
import type { VolumeFieldErrors } from "~/utils/deployVolumeValidation";
import {
  buildAttachVolumeBody,
  createEmptyAttachS3,
  hasAttachVolumeDraftErrors,
  validateAttachVolumeDraft,
  type ContainerOp,
  type AttachVolumeOpDraft,
} from "~/utils/attachedVolumes";

const props = defineProps<{
  containerOps: ContainerOp[];
  existingVolumes: DeploymentVolume[];
  staticVolumeNames: string[];
  disabled?: boolean;
  submitError?: string;
}>();

const emit = defineEmits<{
  submit: [body: DeploymentAttachVolumeBody, s3: S3VolumeForm];
  cancel: [];
}>();

const nameInput = ref<HTMLInputElement | null>(null);
const name = ref("");
const nameTouched = ref(false);
const submitted = ref(false);
const s3 = ref<S3VolumeForm>(createEmptyAttachS3());

/**
 * One draft per container op, keeping any already in `previous`. A lone op
 * starts selected; with several, the user picks the ones that get the volume.
 */
const buildOpDrafts = (
  ops: readonly ContainerOp[],
  previous: readonly AttachVolumeOpDraft[] = [],
): AttachVolumeOpDraft[] =>
  ops.map(
    (op) =>
      previous.find((draft) => draft.id === op.id) ?? {
        id: op.id,
        enabled: ops.length === 1,
        target: "",
        readonly: false,
      },
  );

const opDrafts = ref<AttachVolumeOpDraft[]>(buildOpDrafts(props.containerOps));

watch(
  () => props.containerOps,
  (ops) => {
    opDrafts.value = buildOpDrafts(ops, opDrafts.value);
  },
);

const hasContainerOp = computed(() => props.containerOps.length > 0);

const errors = computed(() =>
  validateAttachVolumeDraft(
    { name: name.value, s3: s3.value, ops: opDrafts.value },
    {
      containerOps: props.containerOps,
      existingVolumes: props.existingVolumes,
      staticVolumeNames: props.staticVolumeNames,
    },
  ),
);

const showNameError = computed(
  () => Boolean(errors.value.name) && (submitted.value || nameTouched.value),
);

const s3FieldErrors = computed<VolumeFieldErrors>(() => ({
  bucket: errors.value.bucket,
  url: errors.value.url,
  region: errors.value.region,
  accessKeyId: errors.value.accessKeyId,
  secretAccessKey: errors.value.secretAccessKey,
  mounts: {},
}));

const shownTargetErrors = computed<Record<string, string>>(() =>
  submitted.value ? errors.value.targets : {},
);

const handleSubmit = () => {
  submitted.value = true;
  if (hasAttachVolumeDraftErrors(errors.value)) return;
  const body = buildAttachVolumeBody({
    name: name.value,
    s3: s3.value,
    ops: opDrafts.value,
  });
  emit("submit", body, { ...s3.value });
};

onMounted(() => nameInput.value?.focus());
</script>

<style scoped lang="scss">
.av-form {
  @include soft-panel;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}
.av-form-title {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 600;
  color: $text;
}
.av-form-sub {
  margin: 0.25rem 0 0;
  font-size: 0.82rem;
  color: $text-muted;
}
.av-name-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  max-width: 340px;
  .label {
    margin: 0;
    color: $text;
    font-weight: 600;
  }
  .help {
    margin: 0;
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
}
.av-req {
  margin-left: 4px;
  font-family: $title-family;
  font-size: 0.62rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: $secondary-text;
}
.av-submit-err {
  margin: 0;
  font-size: 0.82rem;
  color: $danger;
}
.av-form-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
html.dark-mode {
  .av-form-title,
  .av-name-field .label {
    color: $white;
  }
  .av-form-sub {
    color: #8a948a;
  }
  .av-req {
    color: $secondary;
  }
  .av-name-field .input {
    background: rgba($white, 0.05);
    border-color: rgba($white, 0.12);
    color: $white;
  }
}
</style>
