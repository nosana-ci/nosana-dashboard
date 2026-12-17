<template>
  <form
    v-if="target"
    class="cf-rename-bar"
    @submit.prevent="emit('submit')"
  >
    <span class="cf-rename-label">
      Rename
      <code class="is-family-monospace">{{ target.name }}</code>
      to
    </span>
    <input
      :value="draft"
      type="text"
      class="cf-input is-grow"
      aria-label="New name"
      :disabled="renaming"
      @input="emit('update:draft', ($event.target as HTMLInputElement).value)"
      @keydown.esc.stop="emit('cancel')"
    />
    <button
      type="submit"
      class="cf-btn is-primary"
      :disabled="!draft.trim() || renaming"
    >
      {{ renaming ? "Saving…" : "Save" }}
    </button>
    <button type="button" class="cf-btn" @click="emit('cancel')">
      Cancel
    </button>
  </form>

  <div v-if="conflict" class="cf-banner is-warn" role="alert">
    <span>
      "{{ conflict.nextName }}" already exists in this folder. Replace it?
    </span>
    <div class="cf-banner-acts">
      <button
        type="button"
        class="cf-btn is-primary"
        :disabled="renaming"
        @click="emit('confirm-overwrite')"
      >
        Replace
      </button>
      <button
        type="button"
        class="cf-btn"
        @click="emit('dismiss-conflict')"
      >
        Cancel
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RenameConflict } from "~/composables/useContainerFileActions";
import type { RenameTarget } from "~/utils/fileBrowserTypes";

defineProps<{
  target: RenameTarget | null;
  draft: string;
  renaming: boolean;
  conflict: RenameConflict | null;
}>();

const emit = defineEmits<{
  "update:draft": [value: string];
  submit: [];
  cancel: [];
  "confirm-overwrite": [];
  "dismiss-conflict": [];
}>();
</script>

<style scoped lang="scss">
.cf-rename-bar { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.cf-rename-label { font-size: 0.8rem; color: $text-muted; }
.cf-input {
  height: 30px; padding: 0 0.65rem; border-radius: 8px; border: 1px solid $border-soft;
  background: transparent; color: $text; font-size: 0.8rem;
  &.is-grow { flex: 1; min-width: 180px; }
}
.cf-btn {
  height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid $border-soft;
  background: transparent; color: $text; font-family: inherit; font-size: 0.78rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { border-color: $secondary; }
  &:disabled { opacity: 0.55; cursor: default; }
  &.is-primary { background: rgba($secondary, 0.14); border-color: rgba($secondary, 0.45); color: $secondary-text; }
}
.cf-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
  flex-wrap: wrap; padding: 0.65rem 0.9rem; border-radius: 10px; font-size: 0.82rem;
  &.is-warn { border: 1px solid rgba(214, 158, 46, 0.45); background: rgba(214, 158, 46, 0.1); color: $text; }
}
.cf-banner-acts { display: flex; align-items: center; gap: 0.4rem; }
html.dark-mode {
  .cf-input, .cf-btn { background: rgba($white, 0.04); border-color: rgba($white, 0.12); color: #e8f0e8; }
  .cf-btn.is-primary { background: rgba($secondary, 0.16); border-color: rgba($secondary, 0.4); color: $secondary; }
  .cf-banner.is-warn { color: #f6e0b5; }
}
</style>
