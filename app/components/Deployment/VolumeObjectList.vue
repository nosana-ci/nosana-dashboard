<template>
  <div class="vp-list-card" :class="{ 'has-extra-acts': allowRename }">
    <div class="vp-list-head">
      <nav v-if="rootPath" class="vp-head-crumbs" aria-label="Current path">
        <button
          type="button"
          class="vp-head-crumb is-family-monospace"
          :class="{ 'is-current': !breadcrumbs?.length }"
          @click="emit('navigate', rootPath)"
        >
          {{ rootPath }}
        </button>
        <template v-for="(crumb, idx) in breadcrumbs ?? []" :key="crumb.prefix">
          <span v-if="idx > 0 || rootPath !== '/'" class="vp-head-sep" aria-hidden="true">/</span>
          <button
            type="button"
            class="vp-head-crumb is-family-monospace"
            :class="{ 'is-current': idx === (breadcrumbs?.length ?? 0) - 1 }"
            @click="emit('navigate', crumb.prefix)"
          >
            {{ crumb.label }}
          </button>
        </template>
      </nav>
      <span v-else aria-hidden="true">Name</span>
      <span class="is-right" aria-hidden="true">Size</span>
      <span class="is-right" aria-hidden="true">Updated</span>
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
          <span class="vp-row-label">
            <span class="vp-row-name is-family-monospace">{{ folder.name }}/</span>
            <span v-if="folder.symlinkTarget" class="vp-row-link is-family-monospace">
              → {{ folder.symlinkTarget }}
            </span>
            <span v-if="folder.mountLabel" class="vp-row-badge is-mount">
              {{ folder.mountLabel }}
            </span>
            <span
              v-if="folder.badge"
              class="vp-row-badge"
              :class="`is-${folder.badge}`"
            >
              {{ folder.badge === "added" ? "Added" : "Modified" }}
            </span>
          </span>
        </button>
        <span class="vp-row-size">—</span>
        <span
          class="vp-row-time"
          :title="folder.lastModified ? formatDate(folder.lastModified) : undefined"
        >
          {{ folder.lastModified ? formatTimeAgo(folder.lastModified) : "—" }}
        </span>
        <VolumeRowActions
          v-if="folderActions"
          :downloading="downloadingKey === folder.prefix"
          :deleting="deletingKey === folder.prefix"
          :confirming-delete="confirmDeleteKey === folder.prefix"
          :can-rename="Boolean(allowRename && !folder.readonly && !folder.isMountRoot)"
          :can-delete="!folder.readonly && !folder.isMountRoot"
          download-title="Download folder (.tar.gz)"
          rename-title="Rename folder"
          delete-title="Delete folder"
          @download="emit('download-folder', folder)"
          @rename="emit('rename', { path: folder.prefix, name: folder.name, isFolder: true })"
          @confirm-delete="emit('confirm-delete', folder.prefix)"
          @delete="emit('delete-folder', folder)"
        />
        <span v-else></span>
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
          <span class="vp-row-label">
            <span class="vp-row-name is-family-monospace">{{ obj.name }}</span>
            <span
              v-if="obj.symlinkTarget"
              class="vp-row-link is-family-monospace"
              :class="{ 'is-broken': obj.brokenSymlink }"
            >
              → {{ obj.symlinkTarget }}
            </span>
            <span v-if="obj.mountLabel" class="vp-row-badge is-mount">
              {{ obj.mountLabel }}
            </span>
            <span
              v-if="obj.badge"
              class="vp-row-badge"
              :class="`is-${obj.badge}`"
            >
              {{ obj.badge === "added" ? "Added" : "Modified" }}
            </span>
          </span>
        </button>

        <span class="vp-row-size">{{ formatFileSize(obj.size) }}</span>
        <span
          class="vp-row-time"
          :title="obj.lastModified ? formatDate(obj.lastModified) : undefined"
        >
          {{ obj.lastModified ? formatTimeAgo(obj.lastModified) : "—" }}
        </span>

        <VolumeRowActions
          :downloading="downloadingKey === obj.key"
          :deleting="deletingKey === obj.key"
          :confirming-delete="confirmDeleteKey === obj.key"
          :can-rename="Boolean(allowRename && !obj.readonly && !obj.isMountRoot)"
          :can-delete="!obj.readonly && !obj.isMountRoot"
          download-title="Download file"
          rename-title="Rename file"
          delete-title="Delete file"
          @download="emit('download', obj)"
          @rename="emit('rename', { path: obj.key, name: obj.name, isFolder: false })"
          @confirm-delete="emit('confirm-delete', obj.key)"
          @delete="emit('delete', obj)"
        />
      </li>
    </ul>

    <div v-if="truncated" class="vp-more">
      <button
        v-if="canLoadMore !== false"
        type="button"
        class="vp-more-btn"
        :disabled="loading"
        @click="emit('load-more')"
      >
        {{ loading ? "Loading…" : "Load more" }}
      </button>
      <span v-else class="vp-more-note">
        Showing first {{ folders.length + objects.length }} items — filter or
        open a subfolder to narrow results.
      </span>
    </div>
  </div>
</template>

<script
  setup
  lang="ts"
  generic="
    TFolder extends FileBrowserFolderEntry = FileBrowserFolderEntry,
    TObject extends FileBrowserObjectEntry = FileBrowserObjectEntry
  "
>
import VolumeRowActions from "~/components/Deployment/VolumeRowActions.vue";
import type {
  FileBrowserFolderEntry,
  FileBrowserObjectEntry,
  RenameTarget,
} from "~/utils/fileBrowserTypes";
import type { BreadcrumbItem } from "~/utils/s3BucketConfig";
import { formatFileSize } from "~/utils/s3Preview";
import { formatDate } from "~/utils/formatDate";
import { formatTimeAgo } from "~/utils/relativeTime";

defineProps<{
  folders: TFolder[];
  objects: TObject[];
  rootPath?: string;
  breadcrumbs?: BreadcrumbItem[];
  truncated: boolean;
  canLoadMore?: boolean;
  folderActions?: boolean;
  allowRename?: boolean;
  loading: boolean;
  downloadingKey: string;
  deletingKey: string;
  confirmDeleteKey: string;
}>();

const emit = defineEmits<{
  navigate: [path: string];
  "open-folder": [relativePrefix: string];
  "select-object": [object: TObject];
  download: [object: TObject];
  "download-folder": [folder: TFolder];
  "confirm-delete": [key: string];
  delete: [object: TObject];
  "delete-folder": [folder: TFolder];
  rename: [target: RenameTarget];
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
.vp-list-card.has-extra-acts {
  .vp-list-head,
  .vp-row { grid-template-columns: minmax(0, 1fr) 86px 96px 104px; }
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
  .vp-head-crumbs {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 1px;
    min-width: 0;
    text-transform: none;
    letter-spacing: 0;
  }
  .vp-head-crumb {
    border: 0;
    background: transparent;
    padding: 2px 5px;
    border-radius: 5px;
    color: $text-muted;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    &.is-current { color: $text; }
    &:hover { background: $surface-hover; color: $text; }
  }
  .vp-head-sep { color: $text-muted; opacity: 0.55; font-size: 0.76rem; }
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
.vp-row-label {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.vp-row-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: $text;
}
.vp-row-link {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.74rem;
  color: $text-muted;
  &.is-broken { color: #d64545; }
}
.vp-row-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.01em;
  &.is-added { background: rgba($secondary, 0.14); color: $secondary-text; }
  &.is-modified { background: rgba(214, 158, 46, 0.16); color: #9c6b08; }
  &.is-mount { background: $surface-track; color: $text-muted; }
}
.vp-row-size, .vp-row-time {
  text-align: right;
  font-size: 0.78rem;
  color: $text-muted;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.vp-more { padding: 0.75rem; text-align: center; border-top: 1px solid $border-soft; }
.vp-more-note { font-size: 0.76rem; color: $text-muted; }
.vp-more-btn {
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid $border-soft;
  background: $white;
  color: $text;
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  &:disabled { opacity: 0.5; cursor: default; }
  &:hover:not(:disabled) { border-color: $secondary; }
}
html.dark-mode {
  .vp-list-head, .vp-row, .vp-more { border-color: rgba($white, 0.07); }
  .vp-row-name, .vp-head-crumb.is-current { color: $white; }
  .vp-head-crumb:hover { background: rgba($white, 0.06); color: $white; }
  .vp-list-head, .vp-row-size, .vp-row-time, .vp-row-link, .vp-more-note { color: #8a948a; }
  .vp-row-link.is-broken { color: #ff7b7b; }
  .vp-row-badge.is-added { color: $secondary; }
  .vp-row-badge.is-modified { background: rgba(246, 196, 83, 0.16); color: #f6c453; }
  .vp-row-badge.is-mount { background: rgba($white, 0.08); color: #b4beb4; }
  .vp-row-icon.is-folder { color: $secondary; }
  .vp-more-btn { background: rgba($white, 0.06); border-color: rgba($white, 0.12); color: $white; }
  .vp-row:hover { background: rgba($white, 0.03); }
}
@media screen and (max-width: 680px) {
  .vp-list-head, .vp-row,
  .vp-list-card.has-extra-acts .vp-list-head,
  .vp-list-card.has-extra-acts .vp-row { grid-template-columns: minmax(0, 1fr) 72px auto; }
  .vp-list-head > span:nth-child(3), .vp-row-time { display: none; }
}
</style>
