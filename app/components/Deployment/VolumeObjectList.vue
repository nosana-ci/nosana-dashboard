<template>
  <div class="vp-list-card">
    <div class="vp-list-head" aria-hidden="true">
      <span>Name</span>
      <span class="is-right">Size</span>
      <span class="is-right">Updated</span>
      <span></span>
    </div>

    <ul class="vp-list">
      <li
        v-for="folder in folders"
        :key="folder.prefix"
        class="vp-row is-folder"
      >
        <button
          type="button"
          class="vp-row-main"
          @click="emit('open-folder', folder.relativePrefix)"
        >
          <span class="vp-row-icon is-folder" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          </span>
          <span class="vp-row-name is-family-monospace">{{ folder.name }}/</span>
        </button>
        <span class="vp-row-size">—</span>
        <span class="vp-row-time">—</span>
        <span class="vp-row-acts"></span>
      </li>

      <li v-for="obj in objects" :key="obj.key" class="vp-row">
        <button
          type="button"
          class="vp-row-main"
          @click="emit('select-object', obj)"
        >
          <span class="vp-row-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
          </span>
          <span class="vp-row-name is-family-monospace">{{ obj.name }}</span>
        </button>

        <span class="vp-row-size">{{ formatFileSize(obj.size) }}</span>
        <span
          class="vp-row-time"
          :title="obj.lastModified ? formatDate(obj.lastModified) : undefined"
        >
          {{ obj.lastModified ? formatTimeAgo(obj.lastModified) : "—" }}
        </span>

        <div class="vp-row-acts">
          <button
            type="button"
            class="vp-icon-btn"
            title="Download"
            aria-label="Download file"
            :disabled="downloadingKey === obj.key"
            @click.stop="emit('download', obj)"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </svg>
          </button>
          <button
            v-if="confirmDeleteKey !== obj.key"
            type="button"
            class="vp-icon-btn is-danger"
            title="Delete"
            aria-label="Delete file"
            @click.stop="emit('confirm-delete', obj.key)"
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
            :disabled="deletingKey === obj.key"
            @click.stop="emit('delete', obj)"
          >
            {{ deletingKey === obj.key ? "…" : "Delete?" }}
          </button>
        </div>
      </li>
    </ul>

    <div v-if="truncated" class="vp-more">
      <button
        type="button"
        class="vp-more-btn"
        :disabled="loading"
        @click="emit('load-more')"
      >
        {{ loading ? "Loading…" : "Load more" }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { S3FolderEntry, S3ObjectEntry } from "~/utils/s3BrowserClient";
import { formatFileSize } from "~/utils/s3Preview";
import { formatDate } from "~/utils/formatDate";
import { formatTimeAgo } from "~/utils/relativeTime";

defineProps<{
  folders: S3FolderEntry[];
  objects: S3ObjectEntry[];
  truncated: boolean;
  loading: boolean;
  downloadingKey: string;
  deletingKey: string;
  confirmDeleteKey: string;
}>();

const emit = defineEmits<{
  "open-folder": [relativePrefix: string];
  "select-object": [object: S3ObjectEntry];
  download: [object: S3ObjectEntry];
  "confirm-delete": [key: string];
  delete: [object: S3ObjectEntry];
  "load-more": [];
}>();
</script>

<style scoped lang="scss">
.vp-list-card { @include soft-panel; overflow: hidden; }
.vp-list-head,
.vp-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 86px 96px 76px;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 1rem;
}
.vp-list-head {
  padding-top: 0.55rem;
  padding-bottom: 0.55rem;
  border-bottom: 1px solid $border-soft;
  font-family: $title-family;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: $text-muted;
  .is-right { text-align: right; }
}
.vp-list { list-style: none; margin: 0; padding: 0; }
.vp-row {
  border-bottom: 1px solid $border-soft;
  font-size: 0.84rem;
  transition: background-color 0.12s ease;
  &:last-child { border-bottom: 0; }
  &:hover { background: $surface-hover; }
  &.is-folder { cursor: pointer; }
}
.vp-row-main {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  border: 0;
  background: transparent;
  padding: 0;
  text-align: left;
  color: inherit;
  cursor: pointer;
}
.vp-row-icon {
  flex: none;
  display: inline-flex;
  color: $text-muted;
  svg { width: 15px; height: 15px; }
  &.is-folder { color: $secondary-text; }
}
.vp-row-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: $text; }
.vp-row-size, .vp-row-time {
  text-align: right;
  font-size: 0.78rem;
  color: $text-muted;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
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
.vp-confirm-btn, .vp-more-btn {
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid $border-soft;
  background: $white;
  color: $text;
  font-family: inherit;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  &:disabled { opacity: 0.5; cursor: default; }
}
.vp-confirm-btn { background: #d64545; border-color: #d64545; color: $white; }
.vp-more { padding: 0.75rem; text-align: center; border-top: 1px solid $border-soft; }
.vp-more-btn { padding: 5px 12px; font-size: 0.78rem; border-radius: 8px; &:hover:not(:disabled) { border-color: $secondary; } }
html.dark-mode {
  .vp-list-head, .vp-row, .vp-more { border-color: rgba($white, 0.07); }
  .vp-row-name { color: $white; }
  .vp-list-head, .vp-row-size, .vp-row-time, .vp-icon-btn { color: #8a948a; }
  .vp-row-icon.is-folder { color: $secondary; }
  .vp-icon-btn:hover:not(:disabled), .vp-more-btn { background: rgba($white, 0.06); border-color: rgba($white, 0.12); color: $white; }
  .vp-icon-btn.is-danger:hover:not(:disabled) { color: #ff7b7b; border-color: rgba(255, 123, 123, 0.35); background: rgba(255, 123, 123, 0.1); }
  .vp-row:hover { background: rgba($white, 0.03); }
}
@media screen and (max-width: 680px) {
  .vp-list-head, .vp-row { grid-template-columns: minmax(0, 1fr) 72px auto; }
  .vp-list-head span:nth-child(3), .vp-row-time { display: none; }
}
</style>
