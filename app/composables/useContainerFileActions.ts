import type { NodeJobFiles } from "@nosana/api";
import {
  classifyContainerFileError,
  isSafeHttpUrl,
  joinPosixPath,
  parentPosixPath,
  validateContainerEntryName,
} from "~/utils/containerFilePaths";
import type {
  FileBrowserFolderEntry,
  FileBrowserObjectEntry,
  FileBrowserPreviewResult,
  RenameTarget,
} from "~/utils/fileBrowserTypes";
import { isAbortError } from "~/utils/s3Error";
import { MAX_PREVIEW_BYTES } from "~/utils/s3Preview";

export interface RenameConflict {
  target: RenameTarget;
  nextName: string;
}

export interface ContainerFileActionsDeps {
  resolveFilesApi: () => Promise<NodeJobFiles>;
  sessionKey: ComputedRef<string>;
  effectiveOp: ComputedRef<string | undefined>;
  currentPath: Ref<string>;
  folders: Ref<FileBrowserFolderEntry[]>;
  objects: Ref<FileBrowserObjectEntry[]>;
  selectedObject: Ref<FileBrowserObjectEntry | null>;
  confirmDeleteKey: Ref<string>;
  actionError: Ref<string>;
  loadDirectory: () => Promise<void>;
}

interface ActionGuard {
  snapshot: () => { session: string; seq: number; signal: AbortSignal };
  isCurrent: (snap: { session: string; seq: number; signal: AbortSignal }) => boolean;
}

function triggerBrowserDownload(url: string) {
  if (!isSafeHttpUrl(url)) {
    throw new Error("Refused download URL with unsupported protocol.");
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function createActionGuard(sessionKey: ComputedRef<string>) {
  let controller = new AbortController();
  let seq = 0;

  const cancel = () => {
    seq += 1;
    controller.abort();
    controller = new AbortController();
  };

  const guard: ActionGuard = {
    snapshot: () => ({ session: sessionKey.value, seq, signal: controller.signal }),
    isCurrent: (snap) =>
      snap.seq === seq && !snap.signal.aborted && sessionKey.value === snap.session,
  };

  return { guard, cancel };
}

function handleMoveError(
  deps: ContainerFileActionsDeps,
  renameConflict: Ref<RenameConflict | null>,
  renamingTarget: Ref<RenameTarget | null>,
  ctx: { target: RenameTarget; nextName: string; nextPath: string; overwrite: boolean; err: unknown },
) {
  const classified = classifyContainerFileError(ctx.err, "Rename failed.");
  const hitsFolder = deps.folders.value.some((f) => f.prefix === ctx.nextPath);
  if (classified.kind === "conflict" && !ctx.overwrite && !hitsFolder) {
    if (renamingTarget.value?.path === ctx.target.path) {
      renameConflict.value = { target: ctx.target, nextName: ctx.nextName };
    }
    return;
  }
  deps.actionError.value = hitsFolder
    ? `Cannot replace folder "${ctx.nextName}".`
    : classified.message;
}

function createRenameActions(deps: ContainerFileActionsDeps, guard: ActionGuard) {
  const renamingTarget = ref<RenameTarget | null>(null);
  const renameDraft = ref("");
  const renaming = ref(false);
  const renameConflict = ref<RenameConflict | null>(null);
  watch(renameDraft, () => { renameConflict.value = null; });

  const cancelRename = () => {
    renamingTarget.value = null;
    renameDraft.value = "";
    renameConflict.value = null;
  };
  const startRename = (target: RenameTarget) => {
    deps.confirmDeleteKey.value = "";
    renamingTarget.value = target;
    renameDraft.value = target.name;
    renameConflict.value = null;
    deps.actionError.value = "";
  };

  const runMove = async (target: RenameTarget, nextName: string, overwrite: boolean) => {
    const nextPath = joinPosixPath(parentPosixPath(target.path), nextName);
    if (nextPath === target.path) { cancelRename(); return; }
    const snap = guard.snapshot();
    const op = deps.effectiveOp.value;
    renaming.value = true;
    deps.actionError.value = "";
    renameConflict.value = null;
    try {
      const filesApi = await deps.resolveFilesApi();
      if (!guard.isCurrent(snap)) return;
      await filesApi.move(target.path, nextPath, { op, overwrite, signal: snap.signal });
      if (!guard.isCurrent(snap)) return;
      cancelRename();
      await deps.loadDirectory();
    } catch (err: unknown) {
      if (guard.isCurrent(snap) && !isAbortError(err)) {
        handleMoveError(deps, renameConflict, renamingTarget, {
          target, nextName, nextPath, overwrite, err,
        });
      }
    } finally {
      if (guard.isCurrent(snap)) renaming.value = false;
    }
  };

  const submitRename = () => {
    const target = renamingTarget.value;
    if (!target || renaming.value) return;
    const validation = validateContainerEntryName(renameDraft.value, false);
    if (!validation.ok) { deps.actionError.value = validation.reason; return; }
    void runMove(target, validation.name, false);
  };
  const confirmRenameOverwrite = () => {
    const conflict = renameConflict.value;
    if (!conflict || renaming.value) return;
    void runMove(conflict.target, conflict.nextName, true);
  };

  return {
    renamingTarget, renameDraft, renaming, renameConflict,
    startRename, cancelRename, submitRename, confirmRenameOverwrite,
    dismissRenameConflict: () => { renameConflict.value = null; },
  };
}

function createDownloadAction(deps: ContainerFileActionsDeps, guard: ActionGuard) {
  const downloadingKey = ref("");
  const downloadPath = async (path: string) => {
    const snap = guard.snapshot();
    const op = deps.effectiveOp.value;
    downloadingKey.value = path;
    deps.actionError.value = "";
    try {
      const filesApi = await deps.resolveFilesApi();
      if (!guard.isCurrent(snap)) return;
      const link = await filesApi.createDownloadUrl(path, {
        op, disposition: "attachment", signal: snap.signal,
      });
      if (!guard.isCurrent(snap)) return;
      triggerBrowserDownload(link.url);
    } catch (err: unknown) {
      if (guard.isCurrent(snap) && !isAbortError(err)) {
        deps.actionError.value = classifyContainerFileError(err, "Download failed.").message;
      }
    } finally {
      if (downloadingKey.value === path) downloadingKey.value = "";
    }
  };
  return { downloadingKey, downloadPath };
}

function createFolderAction(deps: ContainerFileActionsDeps, guard: ActionGuard) {
  const creatingFolder = ref(false);
  const createFolder = async (folderName: string): Promise<boolean> => {
    const validation = validateContainerEntryName(folderName, true);
    if (!validation.ok) { deps.actionError.value = validation.reason; return false; }
    const snap = guard.snapshot();
    const targetPath = joinPosixPath(deps.currentPath.value, validation.name);
    const op = deps.effectiveOp.value;
    creatingFolder.value = true;
    deps.actionError.value = "";
    try {
      const filesApi = await deps.resolveFilesApi();
      if (!guard.isCurrent(snap)) return false;
      await filesApi.mkdir(targetPath, { op, recursive: true, signal: snap.signal });
      if (!guard.isCurrent(snap)) return false;
      await deps.loadDirectory();
      return true;
    } catch (err: unknown) {
      if (guard.isCurrent(snap) && !isAbortError(err)) {
        deps.actionError.value = classifyContainerFileError(err, "Failed to create folder.").message;
      }
      return false;
    } finally {
      if (guard.isCurrent(snap)) creatingFolder.value = false;
    }
  };
  return { creatingFolder, createFolder };
}

function createRemoveAction(
  deps: ContainerFileActionsDeps,
  guard: ActionGuard,
  onRemoved: (path: string) => void,
) {
  const deletingKey = ref("");
  const removePath = async (path: string, isFolder: boolean) => {
    const snap = guard.snapshot();
    const op = deps.effectiveOp.value;
    deletingKey.value = path;
    deps.actionError.value = "";
    try {
      const filesApi = await deps.resolveFilesApi();
      if (!guard.isCurrent(snap)) return;
      await filesApi.remove(path, { op, recursive: isFolder, signal: snap.signal });
      if (!guard.isCurrent(snap)) return;
      onRemoved(path);
      if (isFolder) deps.folders.value = deps.folders.value.filter((f) => f.prefix !== path);
      else deps.objects.value = deps.objects.value.filter((o) => o.key !== path);
      deps.confirmDeleteKey.value = "";
      await deps.loadDirectory();
    } catch (err: unknown) {
      if (guard.isCurrent(snap) && !isAbortError(err)) {
        deps.actionError.value = classifyContainerFileError(err, "Delete failed.").message;
      }
    } finally {
      if (deletingKey.value === path) deletingKey.value = "";
    }
  };
  return { deletingKey, removePath };
}

/** Provides download, inline preview, mkdir, remove, and rename actions for container files. */
export function useContainerFileActions(deps: ContainerFileActionsDeps) {
  const { guard, cancel: cancelGuard } = createActionGuard(deps.sessionKey);
  const renameActions = createRenameActions(deps, guard);
  const { downloadingKey, downloadPath } = createDownloadAction(deps, guard);
  const { creatingFolder, createFolder } = createFolderAction(deps, guard);
  const { deletingKey, removePath } = createRemoveAction(deps, guard, (path) => {
    if (deps.selectedObject.value?.key === path) deps.selectedObject.value = null;
    if (renameActions.renamingTarget.value?.path === path) renameActions.cancelRename();
  });

  const loadPreviewContent = async (signal: AbortSignal): Promise<FileBrowserPreviewResult> => {
    const obj = deps.selectedObject.value;
    if (!obj) throw new Error("No file selected.");
    const filesApi = await deps.resolveFilesApi();
    const res = await filesApi.download(obj.key, {
      op: deps.effectiveOp.value, disposition: "inline", maxBytes: MAX_PREVIEW_BYTES, signal,
    });
    const blob = await res.blob();
    return {
      blob, contentType: res.contentType, size: res.size,
      truncated: res.truncated, totalSize: res.totalSize,
    };
  };

  const cancel = () => {
    cancelGuard();
    downloadingKey.value = "";
    deletingKey.value = "";
    creatingFolder.value = false;
    renameActions.renaming.value = false;
    renameActions.cancelRename();
  };

  return {
    downloadingKey, deletingKey, creatingFolder, ...renameActions, cancel,
    downloadPath, loadPreviewContent, createFolder,
    downloadObject: (obj: FileBrowserObjectEntry) => downloadPath(obj.key),
    downloadFolder: (folder: FileBrowserFolderEntry) => downloadPath(folder.prefix),
    removeObject: (obj: FileBrowserObjectEntry) => removePath(obj.key, false),
    removeFolder: (folder: FileBrowserFolderEntry) => removePath(folder.prefix, true),
  };
}
