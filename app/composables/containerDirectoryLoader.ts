import { ref, shallowRef, type ComputedRef } from "vue";
import type { FileBrowserFolderEntry, FileBrowserObjectEntry } from "~/utils/fileBrowserTypes";
import type { NodeJobFileMount, NodeJobFiles, NodeJobFilesListResult } from "@nosana/api";
import {
  classifyContainerFileError,
  mapContainerEntries,
  normalizePosixPath,
  type MappedContainerListing,
  type ContainerFileErrorKind,
} from "~/utils/containerFilePaths";
import { isAbortError } from "~/utils/s3Error";

export type ContainerListingState = ReturnType<typeof createListingState>;

export function createListingState() {
  return {
    initialized: ref(false),
    currentPath: ref("/"),
    workingDir: ref("/"),
    user: ref(""),
    mounts: ref<NodeJobFileMount[]>([]),
    search: ref(""),
    folders: shallowRef<FileBrowserFolderEntry[]>([]),
    objects: shallowRef<FileBrowserObjectEntry[]>([]),
    truncated: ref(false),
    loading: ref(false),
    errorMessage: ref(""),
    errorKind: ref<ContainerFileErrorKind | null>(null),
    actionError: ref(""),
    selectedObject: ref<FileBrowserObjectEntry | null>(null),
    confirmDeleteKey: ref(""),
  };
}

export function resetListingState(state: ContainerListingState) {
  state.initialized.value = false;
  state.currentPath.value = "/";
  state.workingDir.value = "/";
  state.user.value = "";
  state.mounts.value = [];
  state.search.value = "";
  state.folders.value = [];
  state.objects.value = [];
  state.truncated.value = false;
  state.errorMessage.value = "";
  state.errorKind.value = null;
  state.actionError.value = "";
  state.selectedObject.value = null;
  state.confirmDeleteKey.value = "";
}

const MAX_FOLDERS = 16;
const MAX_AGE_MS = 15_000;

type Folder = MappedContainerListing & {
  truncated: boolean;
  expiresAt: number;
};
type LoadReason = "initial" | "navigate" | "refresh" | "mutation";
type BrowserApi = Pick<NodeJobFiles, "list" | "info">;

/** One browser session. Only navigation can show old rows while a request runs. */
export function createDirectoryLoader(
  resolveFilesApi: () => Promise<BrowserApi>,
  effectiveOp: ComputedRef<string | undefined>,
  state: ContainerListingState,
) {
  const folders = new Map<string, Folder>();
  let controller: AbortController | undefined;

  const cancel = () => {
    controller?.abort();
    folders.clear();
    state.loading.value = false;
  };

  async function load(reason: LoadReason) {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const op = effectiveOp.value;
    const path = state.currentPath.value;
    if (reason !== "navigate") folders.clear();
    state.loading.value = !restoreFolder(state, folders.get(path));
    state.confirmDeleteKey.value = "";
    state.errorMessage.value = "";
    state.errorKind.value = null;

    try {
      const api = await resolveFilesApi();
      if (signal.aborted) return;
      const result = await requestFolder(api, state, { op, path, signal, reason });
      if (!result || signal.aborted) return;
      rememberFolder(folders, result, state);
    } catch (err: unknown) {
      if (signal.aborted || isAbortError(err)) return;
      folders.clear();
      state.folders.value = [];
      state.objects.value = [];
      state.truncated.value = false;
      const error = classifyContainerFileError(err, "Failed to load container directory.");
      state.errorKind.value = error.kind;
      state.errorMessage.value = error.message;
    } finally {
      if (!signal.aborted) state.loading.value = false;
    }
  }

  return {
    initContainer: () => load("initial"),
    navigate: () => load("navigate"),
    refresh: () => load("refresh"),
    afterMutation: () => load("mutation"),
    invalidate: () => folders.clear(),
    cancel,
  };
}

async function requestFolder(
  api: BrowserApi,
  state: ContainerListingState,
  request: { op?: string; path: string; signal: AbortSignal; reason: LoadReason },
) {
  const { op, signal, path, reason } = request;
  const list = (path: string) => api.list({ op, path, changes: true, signal });
  const initial = !state.initialized.value || reason === "initial";
  if (!initial && reason !== "refresh") return list(path);

  const [info, listing] = await Promise.all([
    api.info({ op, signal }),
    initial ? undefined : list(path),
  ]);
  if (signal.aborted) return;
  state.workingDir.value = normalizePosixPath(info.workingDir || "/");
  state.user.value = info.user || "";
  state.mounts.value = info.mounts;
  state.initialized.value = true;
  if (listing) return listing;
  state.currentPath.value = state.workingDir.value;
  return list(state.currentPath.value);
}

function rememberFolder(
  folders: Map<string, Folder>,
  result: NodeJobFilesListResult,
  state: ContainerListingState,
) {
  const path = normalizePosixPath(result.path);
  const folder = {
    ...mapContainerEntries(result.entries, state.mounts.value),
    truncated: result.truncated,
    expiresAt: Date.now() + MAX_AGE_MS,
  };
  folders.delete(path);
  folders.set(path, folder);
  if (folders.size > MAX_FOLDERS) {
    const oldest = folders.keys().next();
    if (!oldest.done) folders.delete(oldest.value);
  }
  state.currentPath.value = path;
  showFolder(state, folder);
}

function restoreFolder(state: ContainerListingState, cached: Folder | undefined) {
  if (!cached || cached.expiresAt <= Date.now()) return false;
  showFolder(state, cached);
  return true;
}

function showFolder(state: ContainerListingState, folder: Folder) {
  state.folders.value = folder.folders;
  state.objects.value = folder.objects;
  state.truncated.value = folder.truncated;
}
