import type { DeployVolume } from "~/utils/deployVolumes";
import {
  buildBreadcrumbs,
  parseBucketSpec,
  validateFolderName,
} from "~/utils/s3BucketConfig";
import {
  S3BrowserError,
  isAbortError,
  type S3BrowserErrorKind,
} from "~/utils/s3Error";
import {
  deleteS3Object,
  getS3DownloadUrl,
  listS3Objects,
  uploadS3Object,
  type S3FolderEntry,
  type S3ObjectEntry,
} from "~/utils/s3BrowserClient";
import { useVolumeUploads } from "./useVolumeUploads";

interface ListingState {
  currentPrefix: Ref<string>;
  search: Ref<string>;
  folders: Ref<S3FolderEntry[]>;
  objects: Ref<S3ObjectEntry[]>;
  nextCursor: Ref<string | null>;
  truncated: Ref<boolean>;
  loading: Ref<boolean>;
  errorMessage: Ref<string>;
  errorKind: Ref<S3BrowserErrorKind | null>;
  actionError: Ref<string>;
  selectedObject: Ref<S3ObjectEntry | null>;
  confirmDeleteKey: Ref<string>;
}

function createListingState(): ListingState {
  return {
    currentPrefix: ref(""),
    search: ref(""),
    folders: ref<S3FolderEntry[]>([]),
    objects: ref<S3ObjectEntry[]>([]),
    nextCursor: ref<string | null>(null),
    truncated: ref(false),
    loading: ref(false),
    errorMessage: ref(""),
    errorKind: ref<S3BrowserErrorKind | null>(null),
    actionError: ref(""),
    selectedObject: ref<S3ObjectEntry | null>(null),
    confirmDeleteKey: ref(""),
  };
}

function triggerPresignedDownload(url: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function errorMessageFrom(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function setListingError(state: ListingState, err: unknown, fallback: string) {
  if (err instanceof S3BrowserError) {
    state.errorKind.value = err.kind;
    state.errorMessage.value = err.message;
    return;
  }
  state.errorKind.value = "other";
  state.errorMessage.value = errorMessageFrom(err, fallback);
}

function clearListingError(state: ListingState) {
  state.errorMessage.value = "";
  state.errorKind.value = null;
}

function clearFolderEntries(state: ListingState) {
  state.folders.value = [];
  state.objects.value = [];
  state.nextCursor.value = null;
  state.truncated.value = false;
}

function applyLoadedPage(
  state: ListingState,
  page: {
    folders: S3FolderEntry[];
    objects: S3ObjectEntry[];
    nextCursor: string | null;
    truncated: boolean;
  },
  reset: boolean,
) {
  state.folders.value = reset
    ? page.folders
    : [...state.folders.value, ...page.folders];
  state.objects.value = reset
    ? page.objects
    : [...state.objects.value, ...page.objects];
  state.nextCursor.value = page.nextCursor;
  state.truncated.value = page.truncated;
}

function createListingComputed(
  volume: Ref<DeployVolume | null>,
  state: ListingState,
) {
  const bucketSpec = computed(() =>
    volume.value
      ? parseBucketSpec(volume.value.s3.bucket)
      : { bucket: "", basePrefix: "" },
  );
  const bucketRootLabel = computed(() => bucketSpec.value.bucket || "root");
  const breadcrumbs = computed(() => buildBreadcrumbs(state.currentPrefix.value));
  const needle = computed(() => state.search.value.trim().toLowerCase());
  const filteredFolders = computed(() =>
    needle.value
      ? state.folders.value.filter((f) =>
          f.name.toLowerCase().includes(needle.value),
        )
      : state.folders.value,
  );
  const filteredObjects = computed(() =>
    needle.value
      ? state.objects.value.filter((o) =>
          o.name.toLowerCase().includes(needle.value),
        )
      : state.objects.value,
  );
  const hasRows = computed(
    () => filteredFolders.value.length > 0 || filteredObjects.value.length > 0,
  );
  return {
    bucketSpec,
    bucketRootLabel,
    breadcrumbs,
    filteredFolders,
    filteredObjects,
    hasRows,
  };
}

function createFolderLoader(
  volume: Ref<DeployVolume | null>,
  state: ListingState,
) {
  let controller: AbortController | null = null;
  let requestSeq = 0;

  const cancel = () => {
    requestSeq += 1;
    controller?.abort();
    controller = null;
    state.loading.value = false;
  };

  const loadFolder = async (reset: boolean) => {
    if (!volume.value) return;
    controller?.abort();
    const token = ++requestSeq;
    controller = new AbortController();
    const cursor = reset ? null : state.nextCursor.value;
    if (reset) clearFolderEntries(state);
    state.loading.value = true;
    clearListingError(state);
    state.confirmDeleteKey.value = "";

    try {
      const page = await listS3Objects(volume.value.s3, {
        relativePrefix: state.currentPrefix.value,
        cursor,
        signal: controller.signal,
      });
      if (token === requestSeq) applyLoadedPage(state, page, reset);
    } catch (err: unknown) {
      if (token === requestSeq && !isAbortError(err)) {
        setListingError(state, err, "Failed to list bucket objects.");
      }
    } finally {
      if (token === requestSeq) state.loading.value = false;
    }
  };

  return { loadFolder, cancel };
}

function createFolderAction(
  volume: Ref<DeployVolume | null>,
  state: ListingState,
  bucketSpec: ComputedRef<{ bucket: string; basePrefix: string }>,
  loadFolder: (reset: boolean) => Promise<void>,
) {
  const creatingFolder = ref(false);
  const createFolder = async (folderName: string): Promise<boolean> => {
    const validation = validateFolderName(folderName);
    if (!validation.ok) {
      state.actionError.value = validation.reason;
      return false;
    }
    if (!volume.value) return false;
    creatingFolder.value = true;
    state.actionError.value = "";
    try {
      const key = `${bucketSpec.value.basePrefix}${state.currentPrefix.value}${validation.name}/`;
      await uploadS3Object(volume.value.s3, key, new Uint8Array(0), {
        contentType: "application/x-directory",
      });
      await loadFolder(true);
      return true;
    } catch (err: unknown) {
      state.actionError.value = errorMessageFrom(err, "Failed to create folder.");
      return false;
    } finally {
      creatingFolder.value = false;
    }
  };
  return { creatingFolder, createFolder };
}

function createObjectActions(
  volume: Ref<DeployVolume | null>,
  state: ListingState,
) {
  const downloadingKey = ref("");
  const deletingKey = ref("");

  const downloadObject = async (obj: S3ObjectEntry) => {
    if (!volume.value) return;
    downloadingKey.value = obj.key;
    state.actionError.value = "";
    try {
      const url = await getS3DownloadUrl(volume.value.s3, obj.key, obj.name);
      triggerPresignedDownload(url);
    } catch (err: unknown) {
      state.actionError.value = errorMessageFrom(err, "Download failed.");
    } finally {
      downloadingKey.value = "";
    }
  };

  const removeObject = async (obj: S3ObjectEntry) => {
    if (!volume.value) return;
    deletingKey.value = obj.key;
    state.actionError.value = "";
    try {
      await deleteS3Object(volume.value.s3, obj.key);
      if (state.selectedObject.value?.key === obj.key) {
        state.selectedObject.value = null;
      }
      state.objects.value = state.objects.value.filter(
        (item) => item.key !== obj.key,
      );
      state.confirmDeleteKey.value = "";
    } catch (err: unknown) {
      state.actionError.value = errorMessageFrom(err, "Delete failed.");
    } finally {
      deletingKey.value = "";
    }
  };

  return { downloadingKey, deletingKey, downloadObject, removeObject };
}

function resetListingState(state: ListingState) {
  state.currentPrefix.value = "";
  state.search.value = "";
  state.selectedObject.value = null;
  clearFolderEntries(state);
  state.confirmDeleteKey.value = "";
  state.actionError.value = "";
  clearListingError(state);
}

export function useVolumeBrowser(volume: Ref<DeployVolume | null>) {
  const state = createListingState();
  const computedState = createListingComputed(volume, state);
  const { loadFolder, cancel } = createFolderLoader(volume, state);
  const uploads = useVolumeUploads({
    volume,
    currentPrefix: state.currentPrefix,
    objects: state.objects,
    bucketSpec: computedState.bucketSpec,
    actionError: state.actionError,
    loadFolder,
  });
  const folderAction = createFolderAction(
    volume,
    state,
    computedState.bucketSpec,
    loadFolder,
  );
  const objectActions = createObjectActions(volume, state);

  const navigateTo = (relativePrefix: string) => {
    state.selectedObject.value = null;
    state.search.value = "";
    state.actionError.value = "";
    uploads.cancelOverwrite();
    state.currentPrefix.value = relativePrefix;
    void loadFolder(true);
  };

  watch(
    () => volume.value?.id,
    (id) => {
      cancel();
      uploads.reset();
      resetListingState(state);
      if (id) void loadFolder(true);
    },
    { immediate: true },
  );

  onBeforeUnmount(() => {
    cancel();
    uploads.reset();
  });

  return {
    ...state,
    ...computedState,
    ...uploads,
    ...folderAction,
    ...objectActions,
    loadFolder,
    navigateTo,
  };
}
