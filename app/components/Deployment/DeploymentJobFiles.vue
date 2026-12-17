<template>
  <div
    class="cf"
    :class="{ 'is-dragging': dragging }"
    @dragenter.prevent="handleDragEnter"
    @dragover.prevent="handleDragOver"
    @dragleave="handleDragLeave"
    @drop.prevent="handleDrop"
  >
    <VolumeFilePreview
      v-if="selectedObject"
      :object="selectedObject"
      :load-content="loadPreviewContent"
      :display-path="selectedObject.key"
      :allow-truncated-preview="true"
      :can-delete="!selectedObject.readonly && !selectedObject.isMountRoot"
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
        bucket-root-label="/"
        root-path="/"
        :reset-key="selectedOp"
        :breadcrumbs="breadcrumbs"
        :search="search"
        :loading="loading"
        :uploading="uploading"
        :creating-folder="creatingFolder"
        :read-only="writesDisabled"
        :create-folder="createFolder"
        @navigate="navigateTo"
        @update:search="search = $event"
        @refresh="loadDirectory"
        @upload="uploadFiles"
      >
        <template #leading>
          <ContainerFileContextBar
            :op-ids="opIds"
            :selected-op="selectedOp"
            @update:selected-op="selectedOp = $event"
          />
        </template>
      </VolumeToolbar>

      <ContainerFileRenameBar
        :target="renamingTarget"
        :draft="renameDraft"
        :renaming="renaming"
        :conflict="renameConflict"
        @update:draft="renameDraft = $event"
        @submit="submitRename"
        @cancel="cancelRename"
        @confirm-overwrite="confirmRenameOverwrite"
        @dismiss-conflict="dismissRenameConflict"
      />

      <div v-if="statusMessage" class="cf-status-row" role="status">
        <p class="cf-status">{{ statusMessage }}</p>
        <button
          v-if="uploading"
          type="button"
          class="cf-btn"
          @click="cancelUpload"
        >
          Cancel
        </button>
      </div>

      <div v-if="actionError" class="cf-banner is-error" role="alert">
        <span>{{ actionError }}</span>
        <button type="button" class="cf-btn" @click="actionError = ''">
          Dismiss
        </button>
      </div>

      <div v-if="pendingOverwrite" class="cf-banner is-warn" role="alert">
        <span>{{ overwritePromptText }}</span>
        <div class="cf-banner-acts">
          <button
            type="button"
            class="cf-btn is-primary"
            @click="confirmOverwrite"
          >
            Replace
          </button>
          <button type="button" class="cf-btn" @click="cancelOverwrite">
            Cancel
          </button>
        </div>
      </div>

      <nav
        v-if="!hasRows && errorKind !== 'unavailable' && errorKind !== 'unsupported'"
        class="cf-path-bar"
        aria-label="Current path"
      >
        <button
          type="button"
          class="cf-path-crumb is-family-monospace"
          :class="{ 'is-current': !breadcrumbs.length }"
          @click="navigateTo('/')"
        >
          /
        </button>
        <template v-for="(crumb, idx) in breadcrumbs" :key="crumb.prefix">
          <span v-if="idx > 0" class="cf-path-sep" aria-hidden="true">/</span>
          <button
            type="button"
            class="cf-path-crumb is-family-monospace"
            :class="{ 'is-current': idx === breadcrumbs.length - 1 }"
            @click="navigateTo(crumb.prefix)"
          >
            {{ crumb.label }}
          </button>
        </template>
      </nav>

      <div v-if="errorKind === 'unavailable'" class="cf-state">
        <p class="mb-2 has-text-weight-semibold">
          Container files unavailable
        </p>
        <p class="mb-3 is-size-7">{{ errorMessage }}</p>
        <button type="button" class="cf-btn" @click="initContainer">
          Try again
        </button>
      </div>

      <div v-else-if="errorKind === 'unsupported'" class="cf-state">
        <p class="mb-2 has-text-weight-semibold">
          Directory listing not supported in this image
        </p>
        <p class="mb-3 is-size-7">
          {{ errorMessage }} You can still download a known file or directory
          path directly.
        </p>
        <form class="cf-direct-form" @submit.prevent="downloadDirect">
          <input
            v-model="directPath"
            type="text"
            class="cf-input is-grow is-family-monospace"
            placeholder="/app/output.log"
            aria-label="Absolute container file path"
          />
          <button
            type="submit"
            class="cf-btn is-primary"
            :disabled="!directPath.trim() || Boolean(downloadingKey)"
          >
            Download path
          </button>
        </form>
      </div>

      <div v-else-if="errorMessage" class="cf-state is-error">
        <p class="mb-3">{{ errorMessage }}</p>
        <button type="button" class="cf-btn" @click="loadDirectory">
          Try again
        </button>
      </div>

      <div v-else-if="!ready || (loading && !hasRows)" class="cf-state">
        Loading container files…
      </div>

      <div v-else-if="!hasRows" class="cf-state">
        <p class="mb-1 has-text-weight-semibold">
          {{ search ? "No matching files in this folder" : "This folder is empty" }}
        </p>
        <p class="is-size-7">
          {{
            currentPathReadOnly
              ? "This path is inside a read-only mount."
              : "Drag and drop files here or click Upload to add files."
          }}
        </p>
      </div>

      <VolumeObjectList
        v-else
        :folders="filteredFolders"
        :objects="filteredObjects"
        root-path="/"
        :breadcrumbs="breadcrumbs"
        :truncated="truncated"
        :can-load-more="false"
        :folder-actions="true"
        :allow-rename="true"
        :loading="loading"
        :downloading-key="downloadingKey"
        :deleting-key="deletingKey"
        :confirm-delete-key="confirmDeleteKey"
        @navigate="navigateTo"
        @open-folder="navigateTo"
        @select-object="selectObject"
        @download="downloadObject"
        @download-folder="downloadFolder"
        @confirm-delete="confirmDeleteKey = $event"
        @delete="removeObject"
        @delete-folder="removeFolder"
        @rename="startRename"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import ContainerFileContextBar from "~/components/Deployment/ContainerFileContextBar.vue";
import ContainerFileRenameBar from "~/components/Deployment/ContainerFileRenameBar.vue";
import VolumeFilePreview from "~/components/Deployment/VolumeFilePreview.vue";
import VolumeObjectList from "~/components/Deployment/VolumeObjectList.vue";
import VolumeToolbar from "~/components/Deployment/VolumeToolbar.vue";
import {
  useContainerFiles,
  type OpSelectRequest,
} from "~/composables/useContainerFiles";
import { normalizePosixPath } from "~/utils/containerFilePaths";

const props = withDefaults(
  defineProps<{
    deploymentId?: string;
    jobAddress: string;
    opIds: string[];
    ready?: boolean;
    initialOpRequest?: OpSelectRequest | null;
  }>(),
  { ready: true },
);

const {
  search,
  breadcrumbs,
  currentPathReadOnly,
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
  renamingTarget,
  renameDraft,
  renaming,
  renameConflict,
  selectedOp,
  initContainer,
  loadDirectory,
  navigateTo,
  selectObject,
  uploadFiles,
  confirmOverwrite,
  cancelOverwrite,
  cancelUpload,
  createFolder,
  downloadPath,
  downloadObject,
  downloadFolder,
  loadPreviewContent,
  removeObject,
  removeFolder,
  startRename,
  cancelRename,
  submitRename,
  confirmRenameOverwrite,
  dismissRenameConflict,
} = useContainerFiles({
  jobAddress: toRef(props, "jobAddress"),
  deploymentId: toRef(props, "deploymentId"),
  opIds: toRef(props, "opIds"),
  ready: toRef(props, "ready"),
  initialOpRequest: toRef(props, "initialOpRequest"),
});

const writesDisabled = computed(
  () =>
    !props.ready ||
    currentPathReadOnly.value ||
    errorKind.value === "unavailable" ||
    errorKind.value === "unsupported",
);

const directPath = ref("");
const downloadDirect = () => {
  const cleaned = directPath.value.trim();
  if (!cleaned) return;
  void downloadPath(normalizePosixPath(cleaned));
};

const overwritePromptText = computed(() => {
  const names = pendingOverwrite.value?.conflictingNames ?? [];
  if (names.length === 1) {
    return `"${names[0]}" already exists in this folder. Replace it?`;
  }
  return `${names.length} files already exist in this folder (${names.slice(0, 2).join(", ")}${names.length > 2 ? ", …" : ""}). Replace them?`;
});

const dragging = ref(false);
let dragDepth = 0;
const canDropFiles = computed(
  () => !selectedObject.value && !uploading.value && !writesDisabled.value && !errorKind.value,
);

const handleDragEnter = () => { if (canDropFiles.value) { dragDepth += 1; dragging.value = true; } };
const handleDragOver = () => { if (canDropFiles.value) dragging.value = true; };
const handleDragLeave = () => { dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) dragging.value = false; };
const handleDrop = (event: DragEvent) => {
  dragDepth = 0;
  dragging.value = false;
  if (canDropFiles.value && event.dataTransfer?.files?.length) {
    uploadFiles(event.dataTransfer.files);
  }
};
</script>

<style scoped lang="scss">
.cf {
  display: flex; flex-direction: column; gap: 0.9rem; min-height: 280px; border-radius: 10px;
  &.is-dragging { outline: 2px dashed $secondary; outline-offset: 6px; }
}
.cf-direct-form { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; max-width: 440px; margin: 0 auto; }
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
.cf-path-bar { @include soft-panel; display: flex; align-items: center; flex-wrap: wrap; gap: 1px; padding: 0.45rem 0.85rem; }
.cf-path-crumb {
  border: 0; background: transparent; padding: 2px 5px; border-radius: 5px; color: $text-muted; font-size: 0.78rem; font-weight: 600; cursor: pointer;
  &.is-current { color: $text; }
  &:hover { background: $surface-hover; color: $text; }
}
.cf-path-sep { color: $text-muted; opacity: 0.55; font-size: 0.76rem; }
.cf-status-row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
.cf-status { margin: 0; font-size: 0.82rem; color: $secondary-text; }
.cf-banner { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; padding: 0.65rem 0.9rem; border-radius: 10px; font-size: 0.82rem; }
.cf-banner.is-error { border: 1px solid rgba(214, 69, 69, 0.35); background: rgba(214, 69, 69, 0.08); color: #d64545; }
.cf-banner.is-warn { border: 1px solid rgba(214, 158, 46, 0.45); background: rgba(214, 158, 46, 0.1); color: $text; }
.cf-banner-acts { display: flex; align-items: center; gap: 0.4rem; }
.cf-state { @include soft-panel; padding: 2.25rem 1.5rem; text-align: center; color: $text-muted; &.is-error { color: #d64545; } }
html.dark-mode {
  .cf-input, .cf-btn { background: rgba($white, 0.04); border-color: rgba($white, 0.12); color: #e8f0e8; }
  .cf-btn.is-primary { background: rgba($secondary, 0.16); border-color: rgba($secondary, 0.4); color: $secondary; }
  .cf-path-crumb.is-current { color: $white; }
  .cf-path-crumb:hover { background: rgba($white, 0.06); color: $white; }
  .cf-status { color: $secondary; }
  .cf-banner.is-warn { color: #f6e0b5; }
}
</style>
