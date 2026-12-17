<template>
  <Teleport to="body">
    <div v-if="volume" class="vp-scrim" @click="emit('close')"></div>
    <aside
      v-if="volume"
      class="vp"
      :class="{ 'is-wide': wide, 'is-dragging': dragging }"
      role="dialog"
      aria-modal="true"
      aria-labelledby="volume-panel-title"
      @dragenter.prevent="handleDragEnter"
      @dragover.prevent="handleDragOver"
      @dragleave="handleDragLeave"
      @drop.prevent="handleDrop"
    >
      <header class="vp-head">
        <div class="vp-heading">
          <div class="vp-title-row">
            <h2 id="volume-panel-title" class="vp-title is-family-monospace">
              {{ volume.name }}
            </h2>
            <span class="vp-badge">Persistent · S3</span>
            <span class="vp-provider">{{
              s3ProviderLabel(volume.s3.provider)
            }}</span>
          </div>
          <p class="vp-meta">
            <span class="is-family-monospace">{{ volume.s3.bucket }}</span>
            <template v-if="primaryMount">
              <span class="vp-sep" aria-hidden="true">·</span>
              <span>
                Mounted at
                <code class="is-family-monospace">{{ primaryMount }}</code>
              </span>
            </template>
          </p>
        </div>

        <div class="vp-actions">
          <button
            type="button"
            class="icon-button"
            :aria-pressed="wide"
            :title="wide ? 'Reduce panel' : 'Expand panel'"
            @click="wide = !wide"
          >
            <svg v-if="wide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
            </svg>
          </button>
          <button
            ref="closeButton"
            type="button"
            class="icon-button"
            aria-label="Close volume viewer"
            title="Close"
            @click="emit('close')"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      </header>

      <div class="vp-body">
        <VolumeFilePreview
          v-if="selectedObject"
          :s3="volume.s3"
          :object="selectedObject"
          :mount-dest="primaryMount"
          :downloading="downloadingKey === selectedObject.key"
          :deleting="deletingKey === selectedObject.key"
          :action-error="actionError"
          @back="selectedObject = null"
          @download="downloadObject"
          @delete="removeObject"
          @dismiss-error="actionError = ''"
        />

        <template v-else>
          <VolumeToolbar
            :bucket-root-label="bucketRootLabel"
            :breadcrumbs="breadcrumbs"
            :search="search"
            :loading="loading"
            :uploading="uploading"
            :creating-folder="creatingFolder"
            :create-folder="createFolder"
            @navigate="navigateTo"
            @update:search="search = $event"
            @refresh="loadFolder(true)"
            @upload="uploadFiles"
          />

          <div v-if="statusMessage" class="vp-status-row" role="status">
            <p class="vp-status">{{ statusMessage }}</p>
            <button
              v-if="uploading"
              type="button"
              class="vp-tool-btn"
              @click="cancelUpload"
            >
              Cancel
            </button>
          </div>

          <div v-if="actionError" class="vp-banner is-error" role="alert">
            <span>{{ actionError }}</span>
            <button type="button" class="vp-tool-btn" @click="actionError = ''">
              Dismiss
            </button>
          </div>

          <div v-if="pendingOverwrite" class="vp-banner is-warn" role="alert">
            <span>
              {{ overwritePromptText }}
            </span>
            <div class="vp-banner-acts">
              <button
                type="button"
                class="vp-tool-btn is-primary"
                @click="confirmOverwrite"
              >
                Replace
              </button>
              <button
                type="button"
                class="vp-tool-btn"
                @click="cancelOverwrite"
              >
                Cancel
              </button>
            </div>
          </div>

          <VolumeCorsNotice
            v-if="errorKind === 'cors'"
            :bucket="volume.s3.bucket"
            :provider="volume.s3.provider"
            @retry="loadFolder(true)"
          />

          <div v-else-if="errorMessage" class="vp-state is-error">
            <p class="mb-3">{{ errorMessage }}</p>
            <button type="button" class="vp-tool-btn" @click="loadFolder(true)">
              Try again
            </button>
          </div>

          <div v-else-if="loading && !hasRows" class="vp-state">
            Loading files…
          </div>

          <div v-else-if="!hasRows" class="vp-state">
            <p class="mb-1 has-text-weight-semibold">
              {{
                search
                  ? "No matching files in loaded pages"
                  : "This folder is empty"
              }}
            </p>
            <p class="is-size-7">
              {{
                truncated
                  ? "More files exist in this folder."
                  : "Drag and drop files here or click Upload to add files."
              }}
            </p>
            <button
              v-if="truncated"
              type="button"
              class="vp-tool-btn mt-3"
              :disabled="loading"
              @click="loadFolder(false)"
            >
              {{ loading ? "Loading…" : "Load more" }}
            </button>
          </div>

          <VolumeObjectList
            v-else
            :folders="filteredFolders"
            :objects="filteredObjects"
            :truncated="truncated"
            :loading="loading"
            :downloading-key="downloadingKey"
            :deleting-key="deletingKey"
            :confirm-delete-key="confirmDeleteKey"
            @open-folder="navigateTo"
            @select-object="selectedObject = $event"
            @download="downloadObject"
            @confirm-delete="confirmDeleteKey = $event"
            @delete="removeObject"
            @load-more="loadFolder(false)"
          />
        </template>
      </div>
    </aside>
  </Teleport>
</template>

<script setup lang="ts">
import type { DeployVolume } from "~/utils/deployVolumes";
import { s3ProviderLabel } from "~/utils/deploymentVolumeView";
import { useVolumeBrowser } from "~/composables/useVolumeBrowser";
import { useBodyScrollLock } from "~/composables/useBodyScrollLock";
import VolumeCorsNotice from "~/components/Deployment/VolumeCorsNotice.vue";
import VolumeFilePreview from "~/components/Deployment/VolumeFilePreview.vue";
import VolumeObjectList from "~/components/Deployment/VolumeObjectList.vue";
import VolumeToolbar from "~/components/Deployment/VolumeToolbar.vue";

const props = defineProps<{ volume: DeployVolume | null }>();
const emit = defineEmits<{ close: [] }>();

const wide = ref(false);
const dragging = ref(false);
let dragDepth = 0;
const closeButton = ref<HTMLButtonElement | null>(null);
let previouslyFocused: HTMLElement | null = null;

const volumeRef = toRef(props, "volume");
const isOpen = computed(() => Boolean(props.volume));
useBodyScrollLock(isOpen);

const primaryMount = computed(() => props.volume?.mounts[0]?.dest);
const {
  search,
  breadcrumbs,
  bucketRootLabel,
  filteredFolders,
  filteredObjects,
  hasRows,
  truncated,
  loading,
  errorMessage,
  errorKind,
  actionError,
  selectedObject,
  uploading,
  creatingFolder,
  statusMessage,
  downloadingKey,
  deletingKey,
  confirmDeleteKey,
  pendingOverwrite,
  loadFolder,
  navigateTo,
  uploadFiles,
  confirmOverwrite,
  cancelOverwrite,
  cancelUpload,
  createFolder,
  downloadObject,
  removeObject,
} = useVolumeBrowser(volumeRef);

const overwritePromptText = computed(() => {
  const names = pendingOverwrite.value?.conflictingNames ?? [];
  if (names.length === 1) {
    return `"${names[0]}" already exists in this folder. Replace it?`;
  }
  return `${names.length} files already exist in this folder (${names.slice(0, 2).join(", ")}${names.length > 2 ? ", …" : ""}). Replace them?`;
});

const canDropFiles = computed(() => !selectedObject.value && !uploading.value);

const handleDragEnter = () => {
  if (!canDropFiles.value) return;
  dragDepth += 1;
  dragging.value = true;
};

const handleDragOver = () => {
  if (!canDropFiles.value) return;
  dragging.value = true;
};

const handleDragLeave = () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragging.value = false;
};

const handleDrop = (event: DragEvent) => {
  dragDepth = 0;
  dragging.value = false;
  if (!canDropFiles.value) return;
  if (event.dataTransfer?.files?.length) {
    void uploadFiles(event.dataTransfer.files);
  }
};

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === "Escape") emit("close");
};

watch(
  isOpen,
  async (open, wasOpen) => {
    dragDepth = 0;
    dragging.value = false;
    if (open) {
      previouslyFocused =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      document.addEventListener("keydown", onKeydown);
      await nextTick();
      closeButton.value?.focus();
    } else if (wasOpen) {
      document.removeEventListener("keydown", onKeydown);
      previouslyFocused?.focus();
      previouslyFocused = null;
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKeydown);
});
</script>

<style scoped lang="scss">
.vp-scrim { position: fixed; inset: 0; z-index: 1000; background: rgba($black, 0.45); }
.vp {
  position: fixed; top: 0; right: 0; bottom: 0; z-index: 1000;
  width: min(68vw, 1080px); display: flex; flex-direction: column;
  background: $body-background-color; color: $text;
  border-left: 1px solid $border-soft;
  box-shadow: -40px 0 80px -30px rgba($black, 0.35);
  transition: width 0.25s ease;
  &.is-wide { width: calc(100vw - 250px); }
  &.is-dragging { outline: 2px dashed $secondary; outline-offset: -8px; }
}
.vp-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1.5rem; padding: 1.4rem 1.75rem 0.5rem; }
.vp-heading { min-width: 0; flex: 1; }
.vp-title-row { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; }
.vp-title { margin: 0; font-size: 1.35rem; font-weight: 600; color: $text; }
.vp-badge, .vp-provider { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
.vp-badge { background: rgba($secondary, 0.14); color: $secondary-text; }
.vp-provider { background: $surface-track; color: $text-muted; }
.vp-meta {
  margin: 0.4rem 0 0; font-size: 0.8rem; color: $text-muted; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem;
  code { padding: 1px 6px; border-radius: 5px; background: $surface-sunken; color: $text; font-size: 0.78rem; }
}
.vp-sep { opacity: 0.5; }
.vp-actions { display: flex; gap: 0.4rem; flex: none; }
.vp-body { flex: 1; min-height: 0; overflow: auto; padding: 0.75rem 1.75rem 1.75rem; display: flex; flex-direction: column; gap: 0.9rem; }
.vp-tool-btn {
  height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid $border-soft; background: transparent; color: $text;
  font-family: inherit; font-size: 0.78rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { border-color: $secondary; }
  &:disabled { opacity: 0.55; cursor: default; }
  &.is-primary { background: rgba($secondary, 0.14); border-color: rgba($secondary, 0.45); color: $secondary-text; }
}
.vp-status-row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
.vp-status { margin: 0; font-size: 0.82rem; color: $secondary-text; }
.vp-banner { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; padding: 0.65rem 0.9rem; border-radius: 10px; font-size: 0.82rem; }
.vp-banner.is-error { border: 1px solid rgba(214, 69, 69, 0.35); background: rgba(214, 69, 69, 0.08); color: #d64545; }
.vp-banner.is-warn { border: 1px solid rgba(214, 158, 46, 0.45); background: rgba(214, 158, 46, 0.1); color: $text; }
.vp-banner-acts { display: flex; align-items: center; gap: 0.4rem; }
.vp-state { @include soft-panel; padding: 2.25rem 1.5rem; text-align: center; color: $text-muted; &.is-error { color: #d64545; } }
html.dark-mode {
  .vp { background: $body-background-color-dark; color: $white; border-left-color: rgba($white, 0.1); box-shadow: -40px 0 80px -30px rgba($black, 0.8); }
  .vp-title { color: $white; }
  .vp-meta { color: #8a948a; code { background: rgba($white, 0.08); color: #e8f0e8; } }
  .vp-badge, .vp-status { color: $secondary; }
  .vp-provider { background: rgba($white, 0.08); color: #b4beb4; }
  .vp-tool-btn { background: rgba($white, 0.04); border-color: rgba($white, 0.12); color: #e8f0e8; }
  .vp-tool-btn.is-primary { background: rgba($secondary, 0.16); border-color: rgba($secondary, 0.4); color: $secondary; }
  .vp-banner.is-warn { color: #f6e0b5; }
}
@include touch {
  .vp, .vp.is-wide { width: 100vw; }
  .vp-head, .vp-body { padding-left: 1rem; padding-right: 1rem; }
}
</style>
