<template>
  <ul class="selected-gpus" aria-label="Selected GPUs">
    <li v-for="name in names" :key="name" class="selected-gpu" :title="name">
      <span>{{ shortGpuName(name) }}</span>
      <button
        type="button"
        class="selected-gpu-remove"
        :aria-label="`Remove ${name}`"
        @click="emit('remove', name)"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { shortGpuName } from "~/composables/useNodeRequirements";

// The chosen GPUs as chips, kept in view while the list is searched, filtered
// or scrolled, so a choice of several is always visible as a whole.
defineProps<{ names: string[] }>();

const emit = defineEmits<{ remove: [name: string] }>();
</script>

<style scoped lang="scss">
.selected-gpus {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.selected-gpu {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 4px 3px 10px;
  border: 1px solid rgba($secondary, 0.55);
  border-radius: 999px;
  background: rgba($secondary, 0.1);
  color: $text;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.selected-gpu-remove {
  display: inline-flex;
  padding: 2px;
  border: 0;
  border-radius: 999px;
  background: none;
  color: $text-muted;
  cursor: pointer;

  svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
    stroke-linecap: round;
  }

  &:hover {
    background: rgba($black, 0.08);
    color: $text;
  }
}

html.dark-mode {
  .selected-gpu {
    color: $white;
  }

  .selected-gpu-remove {
    color: $grey-light;

    &:hover {
      background: rgba($white, 0.12);
      color: $white;
    }
  }
}
</style>
