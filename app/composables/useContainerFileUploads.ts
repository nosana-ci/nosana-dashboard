import type { NodeJobFiles } from "@nosana/api";
import {
  classifyContainerFileError,
  joinPosixPath,
  validateContainerEntryName,
} from "~/utils/containerFilePaths";
import type {
  FileBrowserFolderEntry,
  FileBrowserObjectEntry,
} from "~/utils/fileBrowserTypes";
import { isAbortError } from "~/utils/s3Error";

export interface ContainerPendingOverwrite {
  sessionKey: string;
  targetDir: string;
  op?: string;
  files: File[];
  conflictingNames: string[];
  confirmedOverwriteNames: string[];
}

export interface ContainerUploadBatchResult {
  uploadedCount: number;
  conflictFromIndex: number | null;
}

export interface ContainerUploadsDeps {
  resolveFilesApi: () => Promise<NodeJobFiles>;
  sessionKey: ComputedRef<string>;
  currentPath: Ref<string>;
  effectiveOp: ComputedRef<string | undefined>;
  folders: Ref<FileBrowserFolderEntry[]>;
  objects: Ref<FileBrowserObjectEntry[]>;
  actionError: Ref<string>;
  loadDirectory: () => Promise<void>;
  invalidateListings: () => void;
}

interface UploadTarget {
  sessionKey: string;
  targetDir: string;
  op?: string;
}

interface RunnerState {
  uploading: Ref<boolean>;
  statusMessage: Ref<string>;
  pendingOverwrite: Ref<ContainerPendingOverwrite | null>;
  clearStatusTimer: () => void;
  setTransientStatus: (msg: string) => void;
}

function findNameCollisions(names: readonly string[], files: File[]): string[] {
  const existing = new Set(names);
  return files.filter((file) => existing.has(file.name)).map((file) => file.name);
}

function validateUploadFiles(files: File[]): string | null {
  for (const file of files) {
    const check = validateContainerEntryName(file.name, false);
    if (!check.ok) return `Invalid filename "${file.name}": ${check.reason}`;
  }
  return null;
}

function uploadedSummary(count: number): string {
  return `Uploaded ${count} ${count === 1 ? "file" : "files"}.`;
}

/** Uploads files sequentially into a container directory, pausing on HTTP 409 conflicts. */
export async function uploadContainerFileBatch(
  filesApi: NodeJobFiles,
  targetDir: string,
  files: File[],
  options: {
    op?: string;
    overwriteNames: ReadonlySet<string>;
    signal?: AbortSignal;
    onStatus: (message: string) => void;
  },
): Promise<ContainerUploadBatchResult> {
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i]!;
    const check = validateContainerEntryName(file.name, false);
    if (!check.ok) throw new Error(`Invalid filename "${file.name}": ${check.reason}`);
    const baseLabel = `Uploading ${file.name} (${i + 1}/${files.length})`;
    options.onStatus(`${baseLabel}…`);
    try {
      await filesApi.upload(joinPosixPath(targetDir, check.name), file, {
        op: options.op,
        overwrite: options.overwriteNames.has(file.name),
        contentType: file.type || "application/octet-stream",
        signal: options.signal,
        onProgress: ({ loaded, total }) => {
          if (total && total > 0) {
            const pct = Math.min(100, Math.round((loaded / total) * 100));
            options.onStatus(`${baseLabel} · ${pct}%`);
          }
        },
      });
    } catch (err: unknown) {
      if (classifyContainerFileError(err).kind === "conflict") {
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
  priorOverwrites: ReadonlySet<string>,
): ContainerPendingOverwrite {
  const remaining = list.slice(fromIndex);
  const conflictName = remaining[0]!.name;
  return {
    sessionKey: target.sessionKey,
    targetDir: target.targetDir,
    op: target.op,
    files: remaining,
    conflictingNames: [conflictName],
    confirmedOverwriteNames: Array.from(new Set([...priorOverwrites, conflictName])),
  };
}

async function finishUploadBatch(
  deps: ContainerUploadsDeps,
  state: RunnerState,
  target: UploadTarget,
  batch: { list: File[]; overwriteNames: ReadonlySet<string>; result: ContainerUploadBatchResult },
) {
  const sameDir = deps.currentPath.value === target.targetDir;
  if (batch.result.conflictFromIndex === null) {
    state.setTransientStatus(uploadedSummary(batch.list.length));
    if (sameDir) await deps.loadDirectory();
    return;
  }
  state.statusMessage.value = "";
  const conflictFile = batch.list[batch.result.conflictFromIndex]!;
  if (sameDir) {
    state.pendingOverwrite.value = createPendingFromConflict(
      target, batch.list, batch.result.conflictFromIndex, batch.overwriteNames,
    );
  } else {
    deps.actionError.value = `Upload paused: "${conflictFile.name}" already exists in ${target.targetDir}.`;
  }
  if (sameDir && batch.result.uploadedCount > 0) await deps.loadDirectory();
}

function createUploadRunner(deps: ContainerUploadsDeps, state: RunnerState) {
  let controller: AbortController | null = null;
  let uploadSeq = 0;

  const isActive = (token: number, signal: AbortSignal, session: string) =>
    token === uploadSeq && !signal.aborted && deps.sessionKey.value === session;

  const executeBatch = async (
    target: UploadTarget,
    list: File[],
    overwriteNames: ReadonlySet<string>,
  ) => {
    const token = ++uploadSeq;
    controller?.abort();
    const localController = new AbortController();
    controller = localController;
    state.clearStatusTimer();
    state.uploading.value = true;
    deps.actionError.value = "";
    state.pendingOverwrite.value = null;
    try {
      const filesApi = await deps.resolveFilesApi();
      if (!isActive(token, localController.signal, target.sessionKey)) return;
      const result = await uploadContainerFileBatch(filesApi, target.targetDir, list, {
        op: target.op,
        overwriteNames,
        signal: localController.signal,
        onStatus: (msg) => {
          if (token === uploadSeq) state.statusMessage.value = msg;
        },
      });
      if (!isActive(token, localController.signal, target.sessionKey)) return;
      deps.invalidateListings();
      await finishUploadBatch(deps, state, target, { list, overwriteNames, result });
    } catch (err: unknown) {
      if (token !== uploadSeq || deps.sessionKey.value !== target.sessionKey) return;
      deps.invalidateListings();
      state.statusMessage.value = "";
      if (!isAbortError(err)) {
        deps.actionError.value = classifyContainerFileError(err, "Upload failed.").message;
      }
    } finally {
      if (token === uploadSeq) state.uploading.value = false;
    }
  };

  const cancel = () => {
    uploadSeq += 1;
    state.clearStatusTimer();
    controller?.abort();
    controller = null;
    state.uploading.value = false;
    state.statusMessage.value = "";
    state.pendingOverwrite.value = null;
  };

  return { executeBatch, cancel };
}

type PreflightOutcome =
  | { kind: "error"; message: string }
  | { kind: "conflict"; pending: ContainerPendingOverwrite }
  | { kind: "ready"; target: UploadTarget };

function checkUploadPreflight(deps: ContainerUploadsDeps, list: File[]): PreflightOutcome {
  const invalidReason = validateUploadFiles(list);
  if (invalidReason) return { kind: "error", message: invalidReason };
  const folderConflicts = findNameCollisions(deps.folders.value.map((f) => f.name), list);
  if (folderConflicts.length) {
    return {
      kind: "error",
      message: `Cannot upload "${folderConflicts[0]}" because a folder with that name already exists.`,
    };
  }
  const target: UploadTarget = {
    sessionKey: deps.sessionKey.value,
    targetDir: deps.currentPath.value,
    op: deps.effectiveOp.value,
  };
  const fileConflicts = findNameCollisions(deps.objects.value.map((o) => o.name), list);
  if (fileConflicts.length) {
    return {
      kind: "conflict",
      pending: { ...target, files: list, conflictingNames: fileConflicts, confirmedOverwriteNames: fileConflicts },
    };
  }
  return { kind: "ready", target };
}

/** Manages cancellable container file uploads with progress reporting and overwrite confirmation. */
export function useContainerFileUploads(deps: ContainerUploadsDeps) {
  const uploading = ref(false);
  const statusMessage = ref("");
  const pendingOverwrite = ref<ContainerPendingOverwrite | null>(null);
  let statusTimer: ReturnType<typeof setTimeout> | null = null;

  const clearStatusTimer = () => {
    if (!statusTimer) return;
    clearTimeout(statusTimer);
    statusTimer = null;
  };
  const setTransientStatus = (message: string) => {
    clearStatusTimer();
    statusMessage.value = message;
    statusTimer = setTimeout(() => {
      statusMessage.value = "";
      statusTimer = null;
    }, 2500);
  };

  const runner = createUploadRunner(deps, {
    uploading, statusMessage, pendingOverwrite, clearStatusTimer, setTransientStatus,
  });

  const uploadFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length || uploading.value) return;
    const preflight = checkUploadPreflight(deps, list);
    if (preflight.kind === "error") {
      deps.actionError.value = preflight.message;
      return;
    }
    if (preflight.kind === "conflict") {
      pendingOverwrite.value = preflight.pending;
      return;
    }
    void runner.executeBatch(preflight.target, list, new Set());
  };

  const confirmOverwrite = () => {
    const pending = pendingOverwrite.value;
    if (!pending || pending.sessionKey !== deps.sessionKey.value || uploading.value) {
      pendingOverwrite.value = null;
      return;
    }
    const target: UploadTarget = {
      sessionKey: pending.sessionKey, targetDir: pending.targetDir, op: pending.op,
    };
    void runner.executeBatch(target, pending.files, new Set(pending.confirmedOverwriteNames));
  };

  return {
    uploading, statusMessage, pendingOverwrite, uploadFiles, confirmOverwrite,
    cancelOverwrite: () => { pendingOverwrite.value = null; },
    cancelUpload: runner.cancel, reset: runner.cancel,
  };
}
