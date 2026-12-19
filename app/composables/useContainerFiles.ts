import type { NodeJobFiles } from "@nosana/api";
import { useKit } from "~/composables/useKit";
import {
  buildPosixBreadcrumbs,
  isReadOnlyPath,
  normalizePosixPath,
} from "~/utils/containerFilePaths";
import type { FileBrowserObjectEntry } from "~/utils/fileBrowserTypes";
import { getNodeJob } from "~/utils/kitJobAccess";
import {
  createDirectoryLoader,
  createListingState,
  resetListingState,
  type ContainerListingState,
} from "./containerDirectoryLoader";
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
  const sessionKey = computed(() => JSON.stringify([
    options.deploymentId.value, options.jobAddress.value, effectiveOp.value, selectedOp.value,
  ]));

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
    loadDirectory: loader.afterMutation,
    invalidateListings: loader.invalidate,
  });
  const actions = useContainerFileActions({
    resolveFilesApi, sessionKey, effectiveOp, currentPath: state.currentPath,
    folders: state.folders, objects: state.objects, selectedObject: state.selectedObject,
    confirmDeleteKey: state.confirmDeleteKey, actionError: state.actionError,
    loadDirectory: loader.afterMutation,
  });
  const nav = createNavigationHelpers(state, loader.navigate, () => {
    uploads.cancelOverwrite();
    actions.cancelRename();
  });

  const cancel = () => {
    loader.cancel();
    uploads.reset();
    actions.cancel();
  };
  watch(
    [sessionKey, isReady, () => nosana.value.api],
    ([, ready]) => {
      cancel();
      resetListingState(state);
      if (ready && options.jobAddress.value) void loader.initContainer();
    },
    { immediate: true },
  );
  onBeforeUnmount(cancel);

  return {
    ...state, ...computedViews, ...uploads, ...actions, ...nav, selectedOp,
    initContainer: loader.initContainer, loadDirectory: loader.refresh,
  };
}
