<template>
  <div class="blv">
    <div v-if="modelValue.length" class="blv-rows">
      <div v-for="(vol, index) in modelValue" :key="index" class="blv-row">
        <input
          :value="vol.name"
          class="blv-input"
          type="text"
          spellcheck="false"
          placeholder="volume name (e.g. model-cache)"
          aria-label="Local volume name"
          @input="patch(index, 'name', readValue($event))"
        />
        <input
          :value="vol.dest"
          class="blv-input"
          type="text"
          spellcheck="false"
          placeholder="mount path (e.g. /cache)"
          aria-label="Container mount path"
          @input="patch(index, 'dest', readValue($event))"
        />
        <UIToggleSwitch
          :model-value="vol.readonly"
          small
          @update:model-value="patch(index, 'readonly', $event)"
        >
          Read-only
        </UIToggleSwitch>
        <button
          type="button"
          class="blv-rm"
          aria-label="Remove local volume"
          @click="remove(index)"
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
    </div>

    <div v-if="shareableNames.length" class="blv-share">
      <span class="blv-share-label">Mount existing:</span>
      <button
        v-for="name in shareableNames"
        :key="name"
        type="button"
        class="blv-pill"
        @click="addMount(name)"
      >
        + {{ name }}
      </button>
    </div>

    <button type="button" class="blv-add" @click="addMount()">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
      Add local volume
    </button>
  </div>
</template>

<script setup lang="ts">
import UIToggleSwitch from "~/components/UI/ToggleSwitch.vue";
import type { LocalVolumeMount } from "~/utils/deployVolumes";

const props = defineProps<{
  modelValue: LocalVolumeMount[];
  /** Local volume names already used on other operations in this job. */
  sharedNames: string[];
}>();

const emit = defineEmits<{
  "update:modelValue": [value: LocalVolumeMount[]];
}>();

const shareableNames = computed(() => {
  const mounted = new Set(props.modelValue.map((m) => m.name));
  return props.sharedNames.filter((name) => name && !mounted.has(name));
});

const readValue = (event: Event): string =>
  (event.target as HTMLInputElement).value;

const nextName = (): string => {
  const used = new Set([
    ...props.sharedNames,
    ...props.modelValue.map((m) => m.name),
  ]);
  if (!used.has("shared-data")) return "shared-data";
  let i = 2;
  while (used.has(`shared-data-${i}`)) i += 1;
  return `shared-data-${i}`;
};

const nextDest = (): string => {
  const used = new Set(props.modelValue.map((m) => m.dest));
  if (!used.has("/shared")) return "/shared";
  let i = 2;
  while (used.has(`/shared-${i}`)) i += 1;
  return `/shared-${i}`;
};

const addMount = (name?: string) => {
  const chosenName = name ?? nextName();
  const dest = name ? `/${name}` : nextDest();
  emit("update:modelValue", [
    ...props.modelValue,
    { name: chosenName, dest, readonly: false },
  ]);
};

const patch = <K extends keyof LocalVolumeMount>(
  index: number,
  key: K,
  value: LocalVolumeMount[K],
) => {
  emit(
    "update:modelValue",
    props.modelValue.map((item, i) =>
      i === index ? { ...item, [key]: value } : item,
    ),
  );
};

const remove = (index: number) => {
  emit(
    "update:modelValue",
    props.modelValue.filter((_, i) => i !== index),
  );
};
</script>

<style scoped lang="scss">
.blv {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.blv-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.blv-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto auto;
  gap: 8px;
  align-items: center;
}

.blv-input {
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 10px;
  border: 1px solid $border-soft;
  border-radius: $input-radius;
  background: $white;
  color: $text;
  font-family: $family-monospace;
  font-size: 0.82rem;
  outline: 0;
  transition: border-color 0.15s, box-shadow 0.15s;

  &:focus {
    border-color: $secondary;
    box-shadow: 0 0 0 3px rgba($secondary, 0.18);
  }
}

.blv-rm {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: $text-muted;
  display: grid;
  place-items: center;
  cursor: pointer;

  svg {
    width: 15px;
    height: 15px;
  }

  &:hover {
    background: rgba($danger, 0.1);
    color: $danger;
  }
}

.blv-share {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.blv-share-label {
  font-size: 0.75rem;
  color: $text-muted;
}

.blv-pill {
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid $border-soft;
  background: $surface-sunken;
  color: $secondary-text;
  font-family: $family-monospace;
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    border-color: $secondary;
  }
}

.blv-add {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px dashed $border-strong;
  background: transparent;
  color: $text;
  font-family: inherit;
  font-size: 0.78rem;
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

@media screen and (max-width: 767px) {
  .blv-row {
    grid-template-columns: minmax(0, 1fr);
  }
}

html.dark-mode {
  .blv-input {
    background: rgba($white, 0.05);
    border-color: rgba($white, 0.12);
    color: $white;

    &::placeholder {
      color: #6f7a6e;
    }
  }

  .blv-pill {
    background: rgba($white, 0.06);
    border-color: rgba($white, 0.14);
    color: $secondary;
  }

  .blv-add {
    border-color: rgba($white, 0.2);
    color: #e8f0e8;

    &:hover {
      border-color: $secondary;
      color: $secondary;
    }
  }
}
</style>
