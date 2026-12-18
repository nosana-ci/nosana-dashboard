<template>
  <form class="hv-form" @submit.prevent="handleSubmit">
    <div class="hv-form-head">
      <div>
        <h3 class="hv-form-title">Mount cloud volume</h3>
        <p class="hv-form-sub">
          Attach an S3 bucket live to running containers, under
          <code class="is-family-monospace">{{ CONTAINER_VOLUMES_ROOT }}/</code>
          or at any path you choose, without restarting them.
        </p>
      </div>
    </div>

    <div class="hv-name-field">
      <label class="label is-size-7" for="hot-volume-name">
        Volume name <span class="hv-req">required</span>
      </label>
      <input
        id="hot-volume-name"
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
      field-prefix="hot-vol"
      :errors="s3FieldErrors"
    />

    <HotVolumeOpTargets
      v-model="opDrafts"
      :eligible-ops="eligibleOps"
      :default-target="name.trim()"
      :target-errors="shownTargetErrors"
      :ops-error="submitted ? errors.ops : undefined"
      :disabled="disabled"
      @custom-target="markTargetCustomized"
    />

    <p v-if="submitError" class="hv-submit-err" role="alert">
      {{ submitError }}
    </p>

    <div class="hv-form-actions">
      <button
        type="submit"
        class="button is-small is-secondary"
        :class="{ 'is-loading': disabled }"
        :disabled="disabled || !hasEligibleOp"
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
import type {
  DeploymentAttachVolumeBody,
  DeploymentVolume,
} from "@nosana/api";
import DeployStorageS3Fields from "~/components/Deploy/StorageS3Fields.vue";
import HotVolumeOpTargets from "~/components/Deployment/HotVolumeOpTargets.vue";
import type { S3VolumeForm } from "~/utils/deployVolumes";
import type { VolumeFieldErrors } from "~/utils/deployVolumeValidation";
import {
  CONTAINER_VOLUMES_ROOT,
  buildAttachVolumeBody,
  createEmptyHotVolumeS3,
  hasHotVolumeDraftErrors,
  validateHotVolumeDraft,
  type HotVolumeEligibleOp,
  type HotVolumeOpDraft,
} from "~/utils/hotVolumes";

const props = defineProps<{
  eligibleOps: HotVolumeEligibleOp[];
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
const s3 = ref<S3VolumeForm>(createEmptyHotVolumeS3());
const customizedTargets = ref<Set<string>>(new Set());

const buildInitialOps = (ops: HotVolumeEligibleOp[]): HotVolumeOpDraft[] =>
  ops.map((op) => ({
    id: op.id,
    enabled: op.eligible,
    target: name.value.trim(),
    readonly: false,
  }));

const opDrafts = ref<HotVolumeOpDraft[]>(buildInitialOps(props.eligibleOps));

watch(
  () => props.eligibleOps,
  (ops) => {
    const existing = new Map(opDrafts.value.map((d) => [d.id, d]));
    opDrafts.value = ops.map((op) => {
      const prev = existing.get(op.id);
      if (prev) return { ...prev, enabled: op.eligible ? prev.enabled : false };
      return {
        id: op.id,
        enabled: op.eligible,
        target: name.value.trim(),
        readonly: false,
      };
    });
  },
);

watch(name, (nextName) => {
  const trimmed = nextName.trim();
  opDrafts.value = opDrafts.value.map((op) =>
    customizedTargets.value.has(op.id) ? op : { ...op, target: trimmed },
  );
});

const markTargetCustomized = (opId: string) => {
  customizedTargets.value.add(opId);
};

const hasEligibleOp = computed(() => props.eligibleOps.some((op) => op.eligible));

const errors = computed(() =>
  validateHotVolumeDraft(
    { name: name.value, s3: s3.value, ops: opDrafts.value },
    {
      eligibleOps: props.eligibleOps,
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
  if (hasHotVolumeDraftErrors(errors.value)) return;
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
.hv-form {
  @include soft-panel;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}
.hv-form-title { margin: 0; font-size: 0.98rem; font-weight: 600; color: $text; }
.hv-form-sub {
  margin: 0.25rem 0 0; font-size: 0.82rem; color: $text-muted;
  code { padding: 1px 5px; border-radius: 5px; background: $surface-sunken; color: $text; font-size: 0.78rem; }
}
.hv-name-field {
  display: flex; flex-direction: column; gap: 0.3rem; max-width: 340px;
  .label { margin: 0; color: $text; font-weight: 600; }
  .help { margin: 0; }
  .input {
    border: 1px solid $border-soft; border-radius: $input-radius; background: $white; color: $text; box-shadow: none; font-size: 0.875rem;
    &:focus { border-color: $secondary; box-shadow: 0 0 0 3px rgba($secondary, 0.18); }
    &.is-danger { border-color: $danger; }
  }
}
.hv-req { margin-left: 4px; font-family: $title-family; font-size: 0.62rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; color: $secondary-text; }
.hv-submit-err { margin: 0; font-size: 0.82rem; color: $danger; }
.hv-form-actions { display: flex; align-items: center; gap: 0.5rem; }
html.dark-mode {
  .hv-form-title, .hv-name-field .label { color: $white; }
  .hv-form-sub { color: #8a948a; code { background: rgba($white, 0.08); color: #e8f0e8; } }
  .hv-req { color: $secondary; }
  .hv-name-field .input { background: rgba($white, 0.05); border-color: rgba($white, 0.12); color: $white; }
}
</style>
