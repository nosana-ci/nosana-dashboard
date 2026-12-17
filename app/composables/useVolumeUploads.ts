import type { DeployVolume } from "~/utils/deployVolumes";
import { S3BrowserError, isAbortError } from "~/utils/s3Error";
import { uploadS3Object, type S3ObjectEntry } from "~/utils/s3BrowserClient";

export interface PendingOverwrite {
  volumeId: string;
  fullPrefix: string;
  relativePrefix: string;
  files: File[];
  conflictingNames: string[];
}

export interface UploadBatchResult {
  uploadedCount: number;
  conflictFromIndex: number | null;
}

export interface VolumeUploadsDeps {
  volume: Ref<DeployVolume | null>;
  currentPrefix: Ref<string>;
  objects: Ref<S3ObjectEntry[]>;
  bucketSpec: ComputedRef<{ bucket: string; basePrefix: string }>;
  actionError: Ref<string>;
  loadFolder: (reset: boolean) => Promise<void>;
}

interface UploadTarget {
  volume: DeployVolume;
  fullPrefix: string;
  relativePrefix: string;
}

function findLoadedConflicts(objects: S3ObjectEntry[], files: File[]): string[] {
  const existing = new Set(objects.map((o) => o.name));
  return files.filter((f) => existing.has(f.name)).map((f) => f.name);
}

function uploadErrorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "Upload failed.";
}

function uploadedSummary(count: number): string {
  return `Uploaded ${count} ${count === 1 ? "file" : "files"}.`;
}

/** Uploads a batch sequentially, allowing overwrite only for explicitly confirmed filenames. */
export async function uploadFileBatch(
  volume: DeployVolume,
  prefix: string,
  files: File[],
  options: {
    overwriteNames: ReadonlySet<string>;
    signal?: AbortSignal;
    onStatus: (message: string) => void;
  },
): Promise<UploadBatchResult> {
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]!;
    const baseLabel = `Uploading ${file.name} (${i + 1}/${files.length})`;
    options.onStatus(`${baseLabel}…`);
    try {
      await uploadS3Object(volume.s3, `${prefix}${file.name}`, file, {
        contentType: file.type || "application/octet-stream",
        ifNoneMatch: !options.overwriteNames.has(file.name),
        signal: options.signal,
        onProgress: (loaded, total) => {
          if (total > 0) {
            const pct = Math.min(100, Math.round((loaded / total) * 100));
            options.onStatus(`${baseLabel} · ${pct}%`);
          }
        },
      });
    } catch (err: unknown) {
      if (err instanceof S3BrowserError && err.kind === "conflict") {
        return { uploadedCount: i, conflictFromIndex: i };
      }
      throw err;
    }
  }
  return { uploadedCount: files.length, conflictFromIndex: null };
}

function createPendingFromConflict(
  target: UploadTarget,
  list: File[],
  fromIndex: number,
): PendingOverwrite {
  const remaining = list.slice(fromIndex);
  return {
    volumeId: target.volume.id,
    fullPrefix: target.fullPrefix,
    relativePrefix: target.relativePrefix,
    files: remaining,
    conflictingNames: [remaining[0]!.name],
  };
}

interface FinishUploadContext {
  deps: VolumeUploadsDeps;
  statusMessage: Ref<string>;
  pendingOverwrite: Ref<PendingOverwrite | null>;
  setTransientStatus: (msg: string) => void;
}

async function finishUploadBatch(
  ctx: FinishUploadContext,
  target: UploadTarget,
  list: File[],
  result: UploadBatchResult,
) {
  const sameFolder = ctx.deps.currentPrefix.value === target.relativePrefix;
  if (result.conflictFromIndex === null) {
    ctx.setTransientStatus(uploadedSummary(list.length));
    if (sameFolder) await ctx.deps.loadFolder(true);
    return;
  }
  ctx.statusMessage.value = "";
  if (sameFolder) {
    ctx.pendingOverwrite.value = createPendingFromConflict(
      target,
      list,
      result.conflictFromIndex,
    );
  }
  if (sameFolder && result.uploadedCount > 0) await ctx.deps.loadFolder(true);
}

function buildUploadTarget(deps: VolumeUploadsDeps, volume: DeployVolume): UploadTarget {
  return {
    volume,
    relativePrefix: deps.currentPrefix.value,
    fullPrefix: `${deps.bucketSpec.value.basePrefix}${deps.currentPrefix.value}`,
  };
}

interface RunnerState {
  uploading: Ref<boolean>;
  statusMessage: Ref<string>;
  pendingOverwrite: Ref<PendingOverwrite | null>;
  setTransientStatus: (msg: string) => void;
}

function createUploadRunner(deps: VolumeUploadsDeps, state: RunnerState) {
  let controller: AbortController | null = null;
  let uploadSeq = 0;

  const executeBatch = async (
    target: UploadTarget,
    list: File[],
    overwriteNames: ReadonlySet<string>,
  ) => {
    const token = ++uploadSeq;
    controller?.abort();
    controller = new AbortController();
    state.uploading.value = true;
    deps.actionError.value = "";
    state.pendingOverwrite.value = null;
    try {
      const result = await uploadFileBatch(target.volume, target.fullPrefix, list, {
        overwriteNames,
        signal: controller.signal,
        onStatus: (msg) => {
          if (token === uploadSeq) state.statusMessage.value = msg;
        },
      });
      if (token !== uploadSeq || deps.volume.value?.id !== target.volume.id) return;
      await finishUploadBatch({ deps, ...state }, target, list, result);
    } catch (err: unknown) {
      if (token !== uploadSeq) return;
      state.statusMessage.value = "";
      if (!isAbortError(err)) deps.actionError.value = uploadErrorMessage(err);
    } finally {
      if (token === uploadSeq) state.uploading.value = false;
    }
  };

  const cancel = () => {
    uploadSeq += 1;
    controller?.abort();
    controller = null;
    state.uploading.value = false;
    state.statusMessage.value = "";
    state.pendingOverwrite.value = null;
  };

  return { executeBatch, cancel };
}

function toPendingOverwrite(
  target: UploadTarget,
  files: File[],
  conflictingNames: string[],
): PendingOverwrite {
  return {
    volumeId: target.volume.id,
    fullPrefix: target.fullPrefix,
    relativePrefix: target.relativePrefix,
    files,
    conflictingNames,
  };
}

/** Manages cancellable file uploads with progress reporting and per-file conflict confirmation. */
export function useVolumeUploads(deps: VolumeUploadsDeps) {
  const uploading = ref(false);
  const statusMessage = ref("");
  const pendingOverwrite = ref<PendingOverwrite | null>(null);
  let statusTimer: ReturnType<typeof setTimeout> | null = null;

  const setTransientStatus = (message: string) => {
    statusMessage.value = message;
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (statusMessage.value = ""), 2500);
  };

  const runner = createUploadRunner(deps, {
    uploading,
    statusMessage,
    pendingOverwrite,
    setTransientStatus,
  });

  const uploadFiles = (files: FileList | File[]) => {
    const vol = deps.volume.value;
    const list = Array.from(files);
    if (!vol || !list.length || uploading.value) return;
    const target = buildUploadTarget(deps, vol);
    const conflicts = findLoadedConflicts(deps.objects.value, list);
    if (conflicts.length) {
      pendingOverwrite.value = toPendingOverwrite(target, list, conflicts);
      return;
    }
    void runner.executeBatch(target, list, new Set());
  };

  const confirmOverwrite = () => {
    const pending = pendingOverwrite.value;
    const vol = deps.volume.value;
    if (!pending || !vol || vol.id !== pending.volumeId || uploading.value) {
      pendingOverwrite.value = null;
      return;
    }
    const target = { volume: vol, fullPrefix: pending.fullPrefix, relativePrefix: pending.relativePrefix };
    void runner.executeBatch(target, pending.files, new Set(pending.conflictingNames));
  };

  const cancelUpload = () => {
    if (statusTimer) clearTimeout(statusTimer);
    runner.cancel();
  };

  return {
    uploading, statusMessage, pendingOverwrite, uploadFiles, confirmOverwrite,
    cancelOverwrite: () => (pendingOverwrite.value = null),
    cancelUpload, reset: cancelUpload,
  };
}
