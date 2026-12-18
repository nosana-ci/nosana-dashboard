import { toValue, type MaybeRefOrGetter } from "vue";
import type {
  DeploymentAttachVolumeBody,
  DeploymentVolume,
  DeploymentVolumes,
} from "@nosana/api";
import { useLatestRequest } from "./useLatestRequest";
import { getDeployment } from "~/utils/kitJobAccess";
import type { S3VolumeForm } from "~/utils/deployVolumes";
import {
  summarizeVolumeJobOutcomes,
  type ResolvedVolumeOp,
} from "~/utils/attachedVolumes";

function messageFromError(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function upsertVolume(
  list: DeploymentVolume[],
  incoming: DeploymentVolume,
): DeploymentVolume[] {
  const idx = list.findIndex((v) => v.name === incoming.name);
  return idx === -1
    ? [...list, incoming]
    : list.map((v, i) => (i === idx ? incoming : v));
}

function createVolumeState() {
  return {
    volumes: ref<DeploymentVolume[]>([]),
    loading: ref(false),
    error: ref(""),
    mounting: ref(false),
    unmountingName: ref(""),
    actionError: ref(""),
    flushWarning: ref(""),
    failedJobs: ref<string[]>([]),
  };
}

type VolumeState = ReturnType<typeof createVolumeState>;

function clearNotices(state: VolumeState) {
  state.actionError.value = "";
  state.flushWarning.value = "";
  state.failedJobs.value = [];
}

function applyJobOutcomes(
  state: VolumeState,
  jobs: Parameters<typeof summarizeVolumeJobOutcomes>[0],
  volumeName: string,
) {
  const summary = summarizeVolumeJobOutcomes(jobs, volumeName);
  state.failedJobs.value = summary.failedJobs;
  state.flushWarning.value = summary.flushWarning;
}

function createAddVolumeAction(
  getVolumesApi: () => Promise<DeploymentVolumes>,
  state: VolumeState,
  sessionCredentials: Ref<Record<string, S3VolumeForm>>,
) {
  return async (
    body: DeploymentAttachVolumeBody,
    s3Form?: S3VolumeForm,
  ): Promise<boolean> => {
    if (state.mounting.value) return false;
    state.mounting.value = true;
    clearNotices(state);
    try {
      const api = await getVolumesApi();
      const result = await api.add(body);
      if (s3Form) {
        sessionCredentials.value = {
          ...sessionCredentials.value,
          [result.volume.name]: { ...s3Form },
        };
      }
      state.volumes.value = upsertVolume(state.volumes.value, result.volume);
      applyJobOutcomes(state, result.jobs, result.volume.name);
      return true;
    } catch (err) {
      state.actionError.value = messageFromError(err, "Could not mount cloud volume.");
      return false;
    } finally {
      state.mounting.value = false;
    }
  };
}

/**
 * Keeps `volume` mounted only in `keptOps`: it is updated to those ops, or
 * detached from the deployment when none are left. Resolves true when it
 * was detached.
 */
function createKeepVolumeOpsAction(
  getVolumesApi: () => Promise<DeploymentVolumes>,
  state: VolumeState,
  sessionCredentials: Ref<Record<string, S3VolumeForm>>,
) {
  return async (
    volume: DeploymentVolume,
    keptOps: readonly ResolvedVolumeOp[],
  ): Promise<boolean> => {
    if (state.unmountingName.value) return false;
    state.unmountingName.value = volume.name;
    clearNotices(state);
    try {
      const api = await getVolumesApi();
      if (keptOps.length > 0) {
        const result = await api.update(volume.name, { ops: [...keptOps] });
        state.volumes.value = upsertVolume(state.volumes.value, result.volume);
        applyJobOutcomes(state, result.jobs, volume.name);
        return false;
      }
      const result = await api.remove(volume.name);
      const { [volume.name]: _, ...restCreds } = sessionCredentials.value;
      sessionCredentials.value = restCreds;
      state.volumes.value = state.volumes.value.filter(
        (v) => v.name !== volume.name,
      );
      applyJobOutcomes(state, result.jobs, volume.name);
      return true;
    } catch (err) {
      state.actionError.value = messageFromError(err, "Could not unmount cloud volume.");
      return false;
    } finally {
      state.unmountingName.value = "";
    }
  };
}

/** Manages persistent deployment volumes directly through `@nosana/kit`'s `deployment.volumes` API. */
export function useDeploymentVolumes(
  deploymentId: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const { nosana } = useKit();
  const loads = useLatestRequest();
  const state = createVolumeState();
  const sessionCredentials = ref<Record<string, S3VolumeForm>>({});
  let volumesApi: DeploymentVolumes | null = null;
  let apiForId = "";

  const getVolumesApi = async (): Promise<DeploymentVolumes> => {
    const id = toValue(deploymentId);
    if (!volumesApi || apiForId !== id) {
      const deployment = await getDeployment(nosana.value.api, id);
      volumesApi = deployment.volumes;
      apiForId = id;
    }
    return volumesApi;
  };

  const reload = async () => {
    const id = toValue(deploymentId);
    if (!id || !toValue(enabled)) {
      state.volumes.value = [];
      return;
    }
    const token = loads.begin();
    state.loading.value = true;
    state.error.value = "";
    try {
      const api = await getVolumesApi();
      const list = await api.list();
      if (loads.isCurrent(token)) state.volumes.value = list;
    } catch (err) {
      if (loads.isCurrent(token)) {
        state.error.value = messageFromError(err, "Could not load deployment volumes.");
      }
    } finally {
      if (loads.isCurrent(token)) state.loading.value = false;
    }
  };

  const addVolume = createAddVolumeAction(
    getVolumesApi,
    state,
    sessionCredentials,
  );
  const keepVolumeOps = createKeepVolumeOpsAction(
    getVolumesApi,
    state,
    sessionCredentials,
  );

  watch(
    [() => toValue(deploymentId), () => toValue(enabled)],
    () => {
      volumesApi = null;
      apiForId = "";
      sessionCredentials.value = {};
      clearNotices(state);
      void reload();
    },
    { immediate: true },
  );

  return {
    ...state,
    sessionCredentials,
    reload,
    addVolume,
    keepVolumeOps,
    clearNotices: () => clearNotices(state),
  };
}
