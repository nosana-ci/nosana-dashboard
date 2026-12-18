<template>
  <div class="vfp">
    <div class="vfp-bar">
      <button type="button" class="vfp-back" @click="emit('back')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
        Back
      </button>

      <div class="vfp-title-wrap">
        <span class="vfp-name is-family-monospace">{{ object.name }}</span>
        <span class="vfp-meta">
          {{ formatFileSize(displaySize) }}
          <template v-if="displayLastModified">
            · Updated
            <span :title="formatDate(displayLastModified)">
              {{ formatTimeAgo(displayLastModified) }}
            </span>
            <span class="vfp-date-full">
              ({{ formatDate(displayLastModified) }})
            </span>
          </template>
        </span>
      </div>

      <div class="vfp-actions">
        <button
          type="button"
          class="vfp-btn"
          :disabled="loading"
          title="Refresh file"
          @click="loadPreview"
        >
          {{ loading ? "Refreshing…" : "Refresh" }}
        </button>
        <button
          v-if="!object.brokenSymlink"
          type="button"
          class="vfp-icon-btn is-primary"
          title="Download"
          aria-label="Download file"
          :disabled="downloading"
          @click="emit('download', object)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" x2="12" y1="15" y2="3" />
          </svg>
        </button>
        <template v-if="canDelete !== false">
          <button
            v-if="!confirmDelete"
            type="button"
            class="vfp-icon-btn is-danger"
            title="Delete"
            aria-label="Delete file"
            @click="confirmDelete = true"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
          <template v-else>
            <button
              type="button"
              class="vfp-btn is-danger-solid"
              :disabled="deleting"
              @click="emit('delete', object)"
            >
              {{ deleting ? "Deleting…" : "Confirm" }}
            </button>
            <button type="button" class="vfp-btn" @click="confirmDelete = false">
              Cancel
            </button>
          </template>
        </template>
      </div>
    </div>

    <div v-if="actionError" class="vfp-action-err" role="alert">
      <span>{{ actionError }}</span>
      <button type="button" class="vfp-btn" @click="emit('dismiss-error')">
        Dismiss
      </button>
    </div>

    <div v-if="object.brokenSymlink" class="vfp-binary">
      <p class="vfp-binary-title">
        Broken symbolic link — target does not exist.
      </p>
      <p v-if="object.symlinkTarget" class="vfp-binary-path is-family-monospace">
        Target: {{ object.symlinkTarget }}
      </p>
    </div>

    <div v-else-if="loading && textContent === null && !imageUrl" class="vfp-state">
      Loading preview…
    </div>
    <div v-else-if="error" class="vfp-state is-error">{{ error }}</div>

    <div
      v-else-if="previewKind === 'text' && textContent !== null"
      class="vfp-text-wrap"
    >
      <div class="vfp-text-head">
        <span class="vfp-mime">
          {{ contentType || "text/plain" }}
          <span v-if="previewTruncated" class="vfp-trunc">
            · Showing first {{ formatFileSize(previewLoadedSize) }}
            <template v-if="displaySize > previewLoadedSize">
              of {{ formatFileSize(displaySize) }}
            </template>
            — download for full file
          </span>
        </span>
        <button
          type="button"
          class="vfp-btn"
          @click="copyText('body', textContent)"
        >
          {{ copiedKey === "body" ? "Copied" : "Copy content" }}
        </button>
      </div>
      <pre class="vfp-pre is-family-monospace">{{ textContent }}</pre>
    </div>

    <div v-else-if="previewKind === 'image' && imageUrl" class="vfp-image-wrap">
      <img :src="imageUrl" :alt="object.name" class="vfp-image" />
    </div>

    <div v-else class="vfp-binary">
      <p class="vfp-binary-title">
        {{
          tooLarge
            ? `File is too large for inline preview (${formatFileSize(displaySize)}).`
            : "Binary file — download to inspect locally."
        }}
      </p>
      <p v-if="containerPath" class="vfp-binary-path is-family-monospace">
        Container path: {{ containerPath }}
      </p>
      <button
        type="button"
        class="button is-small is-success mt-2"
        :disabled="downloading"
        @click="emit('download', object)"
      >
        {{ downloading ? "Downloading…" : "Download file" }}
      </button>
    </div>
  </div>
</template>

<script
  setup
  lang="ts"
  generic="TObject extends FileBrowserObjectEntry = FileBrowserObjectEntry"
>
import type { S3VolumeForm } from "~/utils/deployVolumes";
import type { FileBrowserObjectEntry, FileBrowserPreviewResult } from "~/utils/fileBrowserTypes";
import { fetchS3Object } from "~/utils/s3BrowserClient";
import { isAbortError } from "~/utils/s3Error";
import {
  MAX_PREVIEW_BYTES, classifyPreviewKind, containerPathForKey,
  formatFileSize, formatPreviewText, safeImageMimeForFile, shouldFetchForPreview,
} from "~/utils/s3Preview";
import { formatDate } from "~/utils/formatDate";
import { formatTimeAgo } from "~/utils/relativeTime";

const props = defineProps<{
  s3?: S3VolumeForm;
  loadContent?: (signal: AbortSignal) => Promise<FileBrowserPreviewResult>;
  object: TObject;
  mountDest?: string;
  displayPath?: string;
  allowTruncatedPreview?: boolean;
  canDelete?: boolean;
  downloading: boolean;
  deleting: boolean;
  actionError?: string;
}>();

const emit = defineEmits<{
  back: [];
  download: [object: TObject];
  delete: [object: TObject];
  "dismiss-error": [];
}>();

const loading = ref(false);
const error = ref("");
const textContent = ref<string | null>(null);
const imageUrl = ref("");
const contentType = ref("");
const refreshedSize = ref<number | undefined>(undefined);
const refreshedLastModified = ref<string | undefined>(undefined);
const previewTruncated = ref(false);
const previewLoadedSize = ref(0);
const confirmDelete = ref(false);

const displaySize = computed(() => refreshedSize.value ?? props.object.size);
const displayLastModified = computed(
  () => refreshedLastModified.value || props.object.lastModified,
);
const tooLarge = computed(() => displaySize.value > MAX_PREVIEW_BYTES);
const previewKind = computed(() =>
  classifyPreviewKind(props.object.name, contentType.value),
);
const containerPath = computed(
  () => props.displayPath || containerPathForKey(props.object.relativeKey, props.mountDest),
);

const copiedKey = ref("");
let copyTimer: ReturnType<typeof setTimeout> | null = null;
const copyText = async (key: string, value: string) => {
  if (!navigator.clipboard?.writeText) return;
  try {
    await navigator.clipboard.writeText(value);
    copiedKey.value = key;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = "";
    }, 1500);
  } catch {
    copiedKey.value = "";
  }
};

const revokeImage = () => {
  if (imageUrl.value) {
    URL.revokeObjectURL(imageUrl.value);
    imageUrl.value = "";
  }
};

let controller: AbortController | null = null;
let previewSeq = 0;

function resolvePreviewSize(result: FileBrowserPreviewResult): number | undefined {
  if (result.totalSize !== undefined) return result.totalSize;
  return result.truncated ? undefined : (result.size ?? result.blob.size);
}

const applyPreviewResult = async (result: FileBrowserPreviewResult, token: number) => {
  contentType.value = result.contentType;
  const nextSize = resolvePreviewSize(result);
  if (nextSize !== undefined) refreshedSize.value = nextSize;
  previewTruncated.value = Boolean(result.truncated);
  previewLoadedSize.value = result.blob.size;
  if (result.lastModified) refreshedLastModified.value = result.lastModified;

  const resolvedKind = classifyPreviewKind(props.object.name, result.contentType);
  if (resolvedKind === "image") {
    if (result.truncated) return;
    const safeMime = safeImageMimeForFile(props.object.name, result.contentType);
    if (!safeMime) return;
    revokeImage();
    // Re-wrap with an allow-listed raster MIME so opening the blob URL in a new
    // tab can never execute server-supplied SVG/HTML in the dashboard origin.
    imageUrl.value = URL.createObjectURL(new Blob([result.blob], { type: safeMime }));
    return;
  }
  if (resolvedKind === "text") {
    const raw = await result.blob.text();
    if (token !== previewSeq) return;
    textContent.value = result.truncated ? raw : formatPreviewText(raw, props.object.name);
  }
};

const canFetchPreview = () => {
  if (props.object.brokenSymlink) return false;
  if (shouldFetchForPreview(props.object.name, displaySize.value)) return true;
  if (!props.allowTruncatedPreview) return false;
  const kind = classifyPreviewKind(props.object.name);
  return kind === "text" || !props.object.name.includes(".");
};

const loadPreview = async () => {
  controller?.abort();
  const token = ++previewSeq;
  error.value = "";
  confirmDelete.value = false;

  if (!canFetchPreview()) {
    loading.value = false;
    return;
  }

  const localController = new AbortController();
  controller = localController;
  loading.value = true;
  try {
    const result = props.loadContent
      ? await props.loadContent(localController.signal)
      : props.s3
        ? await fetchS3Object(props.s3, props.object.key, {
            signal: localController.signal,
          })
        : null;
    if (!result || token !== previewSeq) return;
    await applyPreviewResult(result, token);
  } catch (err: unknown) {
    if (token !== previewSeq) return;
    if (isAbortError(err)) return;
    error.value = err instanceof Error ? err.message : "Failed to load file preview.";
  } finally {
    if (token === previewSeq) loading.value = false;
  }
};

watch(
  () => props.object.key,
  () => {
    revokeImage();
    textContent.value = null;
    contentType.value = "";
    refreshedSize.value = undefined;
    refreshedLastModified.value = undefined;
    previewTruncated.value = false;
    previewLoadedSize.value = 0;
    void loadPreview();
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  controller?.abort();
  revokeImage();
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<style scoped lang="scss">
.vfp { display: flex; flex-direction: column; gap: 0.9rem; }
.vfp-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 0.75rem; }
.vfp-back {
  display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px;
  border-radius: 8px; border: 1px solid $border-soft; background: transparent;
  color: $text; font-family: inherit; font-size: 0.8rem; font-weight: 600; cursor: pointer;
  svg { width: 14px; height: 14px; }
  &:hover { border-color: $secondary; }
}
.vfp-title-wrap { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.vfp-name { font-size: 0.92rem; font-weight: 600; color: $text; word-break: break-all; }
.vfp-meta { font-size: 0.76rem; color: $text-muted; margin-top: 1px; }
.vfp-date-full { opacity: 0.75; }
.vfp-actions { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.vfp-btn {
  height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid $border-soft; background: transparent;
  color: $text; font-family: inherit; font-size: 0.78rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { border-color: $secondary; }
  &:disabled { opacity: 0.55; cursor: default; }
  &.is-danger-solid { background: #d64545; border-color: #d64545; color: $white; }
}
.vfp-icon-btn {
  display: inline-grid; place-items: center; width: 30px; height: 30px; padding: 0;
  border-radius: 8px; border: 1px solid $border-soft; background: transparent; color: $text; cursor: pointer;
  svg { width: 15px; height: 15px; }
  &:hover:not(:disabled) { border-color: $secondary; }
  &:disabled { opacity: 0.5; cursor: default; }
  &.is-primary { background: rgba($secondary, 0.14); border-color: rgba($secondary, 0.45); color: $secondary-text; }
  &.is-danger { color: #d64545; border-color: rgba(214, 69, 69, 0.35); }
}
.vfp-state { @include soft-panel; padding: 2rem; text-align: center; color: $text-muted; &.is-error { color: #d64545; } }
.vfp-action-err { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.65rem 0.9rem; border-radius: 10px; border: 1px solid rgba(214, 69, 69, 0.35); background: rgba(214, 69, 69, 0.08); color: #d64545; font-size: 0.82rem; }
.vfp-text-wrap { @include soft-panel; overflow: hidden; display: flex; flex-direction: column; }
.vfp-text-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.55rem 0.9rem; border-bottom: 1px solid $border-soft; font-size: 0.75rem; color: $text-muted; }
.vfp-trunc { color: #9c6b08; font-weight: 500; }
.vfp-pre { margin: 0; padding: 1rem; max-height: 64vh; overflow: auto; font-size: 0.8rem; line-height: 1.55; background: transparent; color: $text; white-space: pre; }
.vfp-image-wrap { @include soft-panel; padding: 1.25rem; display: flex; justify-content: center; align-items: center; background: $surface-sunken; }
.vfp-image { max-width: 100%; max-height: 64vh; border-radius: 8px; object-fit: contain; }
.vfp-binary { @include soft-panel; padding: 2rem 1.5rem; text-align: center; }
.vfp-binary-title { margin: 0 0 0.4rem; font-weight: 600; color: $text; }
.vfp-binary-path { margin: 0 0 0.75rem; font-size: 0.8rem; color: $text-muted; word-break: break-all; }
html.dark-mode {
  .vfp-text-head { border-color: rgba($white, 0.08); }
  .vfp-back, .vfp-name, .vfp-pre, .vfp-binary-title { color: $white; }
  .vfp-back, .vfp-btn, .vfp-icon-btn { background: rgba($white, 0.04); border-color: rgba($white, 0.12); color: #e8f0e8; }
  .vfp-icon-btn.is-primary { background: rgba($secondary, 0.16); border-color: rgba($secondary, 0.4); color: $secondary; }
  .vfp-icon-btn.is-danger { color: #ff7b7b; border-color: rgba(255, 123, 123, 0.35); }
  .vfp-btn.is-danger-solid { background: #d64545; border-color: #d64545; color: $white; }
  .vfp-meta, .vfp-binary-path, .vfp-text-head { color: #8a948a; }
  .vfp-trunc { color: #f6c453; }
  .vfp-image-wrap { background: rgba($white, 0.03); }
}
@media screen and (max-width: 680px) {
  .vfp-date-full { display: none; }
}
</style>
