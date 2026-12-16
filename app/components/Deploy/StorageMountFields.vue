<template>
  <div class="mount-section">
    <p v-if="!containerOps.length" class="help">
      Add a container operation to choose where this volume is mounted.
    </p>

    <div v-else-if="singleOp" class="mount-single">
      <div class="mount-field">
        <label class="label is-size-7" :for="`${fieldPrefix}-dest`">
          Mount path inside container
        </label>
        <input
          :id="`${fieldPrefix}-dest`"
          :value="singleMount?.dest ?? ''"
          class="input is-family-monospace"
          :class="{ 'is-danger': Boolean(mountErrors[singleOp.id]) }"
          type="text"
          spellcheck="false"
          :placeholder="defaultPlaceholder"
          @input="setMountDest(singleOp.id, readValue($event))"
        />
        <p v-if="mountErrors[singleOp.id]" class="help is-danger">
          {{ mountErrors[singleOp.id] }}
        </p>
      </div>

      <div class="mount-readonly">
        <UIToggleSwitch
          :model-value="singleMount?.readonly ?? false"
          small
          :disabled="!singleMount"
          @update:model-value="setMountReadonly(singleOp.id, $event)"
        >
          Read-only
        </UIToggleSwitch>
      </div>
    </div>

    <div v-else class="mount-multi">
      <span class="label is-size-7 mb-1">Mount in containers</span>
      <div v-for="op in containerOps" :key="op.id" class="mount-op-row">
        <label class="mount-op-check">
          <input
            type="checkbox"
            :checked="Boolean(mountFor(op.id))"
            @change="
              toggleOpMount(op.id, ($event.target as HTMLInputElement).checked)
            "
          />
          <span class="is-family-monospace">{{ op.id || "unnamed" }}</span>
        </label>
        <template v-if="mountFor(op.id)">
          <div class="mount-op-dest">
            <input
              :value="mountFor(op.id)?.dest ?? ''"
              class="input is-family-monospace"
              :class="{ 'is-danger': Boolean(mountErrors[op.id]) }"
              type="text"
              spellcheck="false"
              :placeholder="defaultPlaceholder"
              :aria-label="`Mount path for ${op.id}`"
              @input="setMountDest(op.id, readValue($event))"
            />
            <p v-if="mountErrors[op.id]" class="help is-danger">
              {{ mountErrors[op.id] }}
            </p>
          </div>
          <UIToggleSwitch
            :model-value="mountFor(op.id)?.readonly ?? false"
            small
            @update:model-value="setMountReadonly(op.id, $event)"
          >
            Read-only
          </UIToggleSwitch>
        </template>
      </div>
      <p v-if="!modelValue.length" class="help">
        Select at least one container to mount this volume.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import UIToggleSwitch from "~/components/UI/ToggleSwitch.vue";
import type {
  ContainerOpRef,
  VolumeKind,
  VolumeMount,
} from "~/utils/deployVolumes";

const props = defineProps<{
  modelValue: VolumeMount[];
  containerOps: ContainerOpRef[];
  kind: VolumeKind;
  fieldPrefix: string;
  mountErrors: Record<string, string>;
}>();

const emit = defineEmits<{
  "update:modelValue": [mounts: VolumeMount[]];
}>();

const defaultPlaceholder = computed(() =>
  props.kind === "s3" ? "/storage" : "/shared",
);

const singleOp = computed(() =>
  props.containerOps.length === 1 ? props.containerOps[0] : null,
);

const mountFor = (opId: string): VolumeMount | undefined =>
  props.modelValue.find((mount) => mount.opId === opId);

const singleMount = computed(() =>
  singleOp.value ? mountFor(singleOp.value.id) : undefined,
);

const readValue = (event: Event): string =>
  (event.target as HTMLInputElement).value;

const setMountDest = (opId: string, dest: string) => {
  const existing = mountFor(opId);
  const next = existing
    ? props.modelValue.map((m) => (m.opId === opId ? { ...m, dest } : m))
    : [...props.modelValue, { opId, dest, readonly: false }];
  emit("update:modelValue", next);
};

const setMountReadonly = (opId: string, readonly: boolean) => {
  emit(
    "update:modelValue",
    props.modelValue.map((m) => (m.opId === opId ? { ...m, readonly } : m)),
  );
};

const toggleOpMount = (opId: string, enabled: boolean) => {
  if (!enabled) {
    emit(
      "update:modelValue",
      props.modelValue.filter((m) => m.opId !== opId),
    );
    return;
  }
  const dest = props.modelValue[0]?.dest || defaultPlaceholder.value;
  emit("update:modelValue", [
    ...props.modelValue,
    { opId, dest, readonly: false },
  ]);
};
</script>

<style scoped lang="scss">
.mount-section {
  padding-top: 0.85rem;
  border-top: 1px solid $border-soft;
}

.mount-single {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.75rem 1rem;
  align-items: start;
}

.mount-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

.mount-readonly {
  padding-top: 1.9rem;
}

.mount-multi {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.mount-op-row {
  display: grid;
  grid-template-columns: minmax(120px, 160px) minmax(0, 1fr) auto;
  gap: 0.75rem;
  align-items: start;
}

.mount-op-check {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
  font-size: 0.85rem;
  color: $text;
  cursor: pointer;

  input {
    accent-color: $secondary;
  }
}

.mount-op-dest {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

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

@media screen and (max-width: 767px) {
  .mount-single,
  .mount-op-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .mount-readonly {
    padding-top: 0;
  }
}

html.dark-mode {
  .mount-section {
    border-top-color: rgba($white, 0.08);
  }

  .label,
  .mount-op-check {
    color: $white;
  }

  .help:not(.is-danger) {
    color: #8a948a;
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
