<template>
  <div class="vp-row-acts">
    <button
      type="button"
      class="vp-icon-btn"
      :title="downloadTitle"
      :aria-label="downloadTitle"
      :disabled="downloading"
      @click.stop="emit('download')"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" x2="12" y1="15" y2="3" />
      </svg>
    </button>
    <button
      v-if="canRename"
      type="button"
      class="vp-icon-btn"
      :title="renameTitle"
      :aria-label="renameTitle"
      @click.stop="emit('rename')"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    </button>
    <template v-if="canDelete">
      <button
        v-if="!confirmingDelete"
        type="button"
        class="vp-icon-btn is-danger"
        :title="deleteTitle"
        :aria-label="deleteTitle"
        @click.stop="emit('confirm-delete')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <path d="M10 11v6M14 11v6" />
          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
        </svg>
      </button>
      <button
        v-else
        type="button"
        class="vp-confirm-btn"
        :disabled="deleting"
        @click.stop="emit('delete')"
      >
        {{ deleting ? "…" : "Delete?" }}
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  downloading: boolean;
  deleting: boolean;
  confirmingDelete: boolean;
  canRename: boolean;
  canDelete: boolean;
  downloadTitle: string;
  renameTitle: string;
  deleteTitle: string;
}>();

const emit = defineEmits<{
  download: [];
  rename: [];
  "confirm-delete": [];
  delete: [];
}>();
</script>

<style scoped lang="scss">
.vp-row-acts { display: flex; align-items: center; justify-content: flex-end; gap: 0.25rem; }
.vp-icon-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: $text-muted;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
  svg { width: 15px; height: 15px; }
  &:hover:not(:disabled) { background: $surface-sunken; border-color: $border-soft; color: $text; }
  &:disabled { opacity: 0.45; cursor: default; }
  &.is-danger:hover:not(:disabled) { color: #d64545; border-color: rgba(214, 69, 69, 0.35); background: rgba(214, 69, 69, 0.08); }
}
.vp-confirm-btn {
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid #d64545;
  background: #d64545;
  color: $white;
  font-family: inherit;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  &:disabled { opacity: 0.5; cursor: default; }
}
html.dark-mode {
  .vp-icon-btn { color: #8a948a; }
  .vp-icon-btn:hover:not(:disabled) { background: rgba($white, 0.06); border-color: rgba($white, 0.12); color: $white; }
  .vp-icon-btn.is-danger:hover:not(:disabled) { color: #ff7b7b; border-color: rgba(255, 123, 123, 0.35); background: rgba(255, 123, 123, 0.1); }
}
</style>
