import type { NodeJobFileMount, NodeJobFiles } from "@nosana/api";
import { useKit } from "~/composables/useKit";
import {
  buildPosixBreadcrumbs,
  classifyContainerFileError,
  isReadOnlyPath,
  mapContainerEntries,
  normalizePosixPath,
  type ContainerFileErrorKind,
} from "~/utils/containerFilePaths";
import type {
  FileBrowserFolderEntry,
  FileBrowserObjectEntry,
} from "~/utils/fileBrowserTypes";
import { getNodeJob } from "~/utils/kitJobAccess";
import { isAbortError } from "~/utils/s3Error";
import { useContainerFileActions } from "./useContainerFileActions";
import { useContainerFileUploads } from "./useContainerFileUploads";

export interface OpSelectRequest {
  op: string;
  seq: number;
}

export interface UseContainerFilesOptions {
  jobAddress: Ref<string>;
  deploymentId: Ref<string | undefined>;
  opIds: Ref<string[]>;
  ready?: Ref<boolean>;
  initialOpRequest?: Ref<OpSelectRequest | null | undefined>;
}

interface ContainerListingState {
  initialized: Ref<boolean>;
  currentPath: Ref<string>;
  workingDir: Ref<string>;
  user: Ref<string>;
  mounts: Ref<NodeJobFileMount[]>;
  search: Ref<string>;
  folders: Ref<FileBrowserFolderEntry[]>;
  objects: Ref<FileBrowserObjectEntry[]>;
  truncated: Ref<boolean>;
  loading: Ref<boolean>;
  errorMessage: Ref<string>;
  errorKind: Ref<ContainerFileErrorKind | null>;
  actionError: Ref<string>;
  selectedObject: Ref<FileBrowserObjectEntry | null>;
  confirmDeleteKey: Ref<string>;
}

function createListingState(): ContainerListingState {
  return {
    initialized: ref(false),
    currentPath: ref("/"),
    workingDir: ref("/"),
    user: ref(""),
    mounts: ref<NodeJobFileMount[]>([]),
    search: ref(""),
    folders: ref<FileBrowserFolderEntry[]>([]),
    objects: ref<FileBrowserObjectEntry[]>([]),
    truncated: ref(false),
    loading: ref(false),
    errorMessage: ref(""),
    errorKind: ref<ContainerFileErrorKind | null>(null),
    actionError: ref(""),
    selectedObject: ref<FileBrowserObjectEntry | null>(null),
    confirmDeleteKey: ref(""),
  };
}

function resetListingState(state: ContainerListingState) {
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

function createComputedViews(state: ContainerListingState) {
  const breadcrumbs = computed(() => buildPosixBreadcrumbs(state.currentPath.value));
  const currentPathReadOnly = computed(() =>
    isReadOnlyPath(state.currentPath.value, state.mounts.value),
  );
  const needle = computed(() => state.search.value.trim().toLowerCase());
  const filteredFolders = computed(() =>
    needle.value
      ? state.folders.value.filter((f) => f.name.toLowerCase().includes(needle.value))
      : state.folders.value,
  );
  const filteredObjects = computed(() =>
    needle.value
      ? state.objects.value.filter((o) => o.name.toLowerCase().includes(needle.value))
      : state.objects.value,
  );
  const hasRows = computed(
    () => filteredFolders.value.length > 0 || filteredObjects.value.length > 0,
  );
  return { breadcrumbs, currentPathReadOnly, filteredFolders, filteredObjects, hasRows };
}

function applyListingError(state: ContainerListingState, err: unknown, fallback: string) {
  const classified = classifyContainerFileError(err, fallback);
  state.errorKind.value = classified.kind;
  state.errorMessage.value = classified.message;
}

async function applyDirectoryList(
  filesApi: NodeJobFiles,
  state: ContainerListingState,
  opts: { op?: string; path: string; signal: AbortSignal; isCurrent: () => boolean },
) {
  const res = await filesApi.list({
    op: opts.op, path: opts.path, changes: true, signal: opts.signal,
  });
  if (!opts.isCurrent()) return;
  const mapped = mapContainerEntries(res.entries, state.mounts.value);
  state.currentPath.value = normalizePosixPath(res.path);
  state.folders.value = mapped.folders;
  state.objects.value = mapped.objects;
  state.truncated.value = res.truncated;
}

function createDirectoryLoader(
  resolveFilesApi: () => Promise<NodeJobFiles>,
  effectiveOp: ComputedRef<string | undefined>,
  state: ContainerListingState,
) {
  let controller: AbortController | null = null;
  let requestSeq = 0;

  const beginRequest = () => {
    controller?.abort();
    const token = ++requestSeq;
    const localController = new AbortController();
    controller = localController;
    state.loading.value = true;
    state.errorMessage.value = "";
    state.errorKind.value = null;
    const isCurrent = () => token === requestSeq && !localController.signal.aborted;
    return { token, signal: localController.signal, isCurrent };
  };

  const initContainer = async () => {
    const req = beginRequest();
    const op = effectiveOp.value;
    try {
      const filesApi = await resolveFilesApi();
      if (!req.isCurrent()) return;
      const info = await filesApi.info({ op, signal: req.signal });
      if (!req.isCurrent()) return;
      state.workingDir.value = normalizePosixPath(info.workingDir || "/");
      state.user.value = info.user || "";
      state.mounts.value = info.mounts ?? [];
      state.initialized.value = true;
      state.currentPath.value = state.workingDir.value;
      await applyDirectoryList(filesApi, state, {
        op, path: state.currentPath.value, signal: req.signal, isCurrent: req.isCurrent,
      });
    } catch (err: unknown) {
      if (req.token === requestSeq && !isAbortError(err)) {
        applyListingError(state, err, "Failed to load container filesystem.");
      }
    } finally {
      if (req.token === requestSeq) state.loading.value = false;
    }
  };

  const loadDirectory = async () => {
    if (!state.initialized.value) { await initContainer(); return; }
    const req = beginRequest();
    state.confirmDeleteKey.value = "";
    try {
      const filesApi = await resolveFilesApi();
      if (!req.isCurrent()) return;
      await applyDirectoryList(filesApi, state, {
        op: effectiveOp.value, path: state.currentPath.value,
        signal: req.signal, isCurrent: req.isCurrent,
      });
    } catch (err: unknown) {
      if (req.token === requestSeq && !isAbortError(err)) {
        applyListingError(state, err, "Failed to list container directory.");
      }
    } finally {
      if (req.token === requestSeq) state.loading.value = false;
    }
  };

  const cancel = () => {
    requestSeq += 1;
    controller?.abort();
    controller = null;
    state.loading.value = false;
  };

  return { initContainer, loadDirectory, cancel };
}

function useSelectedContainerOp(
  opIds: Ref<string[]>,
  initialOpRequest?: Ref<OpSelectRequest | null | undefined>,
) {
  const selectedOp = ref(initialOpRequest?.value?.op || opIds.value[0] || "");
  const effectiveOp = computed(() =>
    opIds.value.length > 1 ? selectedOp.value || opIds.value[0] : undefined,
  );
  watch(
    () => initialOpRequest?.value,
    (req) => { if (req?.op) selectedOp.value = req.op; },
  );
  watch(
    () => opIds.value,
    (ops) => {
      if (ops.length && !ops.includes(selectedOp.value)) selectedOp.value = ops[0]!;
    },
    { immediate: true },
  );
  return { selectedOp, effectiveOp };
}

function createNavigationHelpers(
  state: ContainerListingState,
  loadDirectory: () => Promise<void>,
  resetTransient: () => void,
) {
  const navigateTo = (path: string) => {
    const nextPath = normalizePosixPath(path);
    const changed = nextPath !== state.currentPath.value;
    state.selectedObject.value = null;
    state.search.value = "";
    state.actionError.value = "";
    state.confirmDeleteKey.value = "";
    resetTransient();
    if (changed) {
      state.folders.value = [];
      state.objects.value = [];
      state.truncated.value = false;
    }
    state.currentPath.value = nextPath;
    void loadDirectory();
  };

  const selectObject = (obj: FileBrowserObjectEntry) => {
    state.actionError.value = "";
    state.confirmDeleteKey.value = "";
    resetTransient();
    state.selectedObject.value = obj;
  };

  return { navigateTo, selectObject };
}

/** Manages container filesystem browsing, previews, downloads, uploads, mkdir, rename, and delete. */
export function useContainerFiles(options: UseContainerFilesOptions) {
  const { nosana } = useKit();
  const state = createListingState();
  const computedViews = createComputedViews(state);
  const { selectedOp, effectiveOp } = useSelectedContainerOp(
    options.opIds,
    options.initialOpRequest,
  );
  const isReady = computed(() => options.ready?.value ?? true);
  const sessionKey = computed(() => `${options.jobAddress.value}:${effectiveOp.value ?? ""}`);

  const resolveFilesApi = async (): Promise<NodeJobFiles> => {
    const nodeJob = await getNodeJob(
      nosana.value.api, options.jobAddress.value, options.deploymentId.value,
    );
    return nodeJob.files;
  };

  const loader = createDirectoryLoader(resolveFilesApi, effectiveOp, state);
  const uploads = useContainerFileUploads({
    resolveFilesApi, sessionKey, currentPath: state.currentPath, effectiveOp,
    folders: state.folders, objects: state.objects, actionError: state.actionError,
    loadDirectory: loader.loadDirectory,
  });
  const actions = useContainerFileActions({
    resolveFilesApi, sessionKey, effectiveOp, currentPath: state.currentPath,
    folders: state.folders, objects: state.objects, selectedObject: state.selectedObject,
    confirmDeleteKey: state.confirmDeleteKey, actionError: state.actionError,
    loadDirectory: loader.loadDirectory,
  });
  const nav = createNavigationHelpers(state, loader.loadDirectory, () => {
    uploads.cancelOverwrite();
    actions.cancelRename();
  });

  watch(
    [sessionKey, isReady],
    ([, ready]) => {
      loader.cancel();
      uploads.reset();
      actions.cancel();
      resetListingState(state);
      if (ready && options.jobAddress.value) void loader.initContainer();
    },
    { immediate: true },
  );

  onBeforeUnmount(() => {
    loader.cancel();
    uploads.reset();
    actions.cancel();
  });

  return {
    ...state, ...computedViews, ...uploads, ...actions, ...nav, selectedOp,
    initContainer: loader.initContainer, loadDirectory: loader.loadDirectory,
  };
}
