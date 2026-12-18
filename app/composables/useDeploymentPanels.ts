import type { JobDefinition } from "@nosana/kit";
import type { JobPanelView } from "~/components/Deployment/DeploymentJobPanel.vue";
import type { DeployVolume } from "~/utils/deployVolumes";

const PANEL_VIEWS: JobPanelView[] = [
  "details",
  "containers",
  "files",
  "logs",
  "chat",
  "activity",
];

interface PanelState {
  panelJob: Ref<string>;
  panelView: Ref<JobPanelView>;
  panelAutoConnect: Ref<string>;
  panelVolumeName: Ref<string>;
  attachedPanelVolume: Ref<DeployVolume | null>;
}

function createPanelState(
  query: Record<string, unknown>,
): PanelState {
  const panelJob = ref(query.job?.toString() ?? "");
  const initialView = query.view?.toString() as JobPanelView | undefined;
  const panelView = ref<JobPanelView>(
    initialView && PANEL_VIEWS.includes(initialView) ? initialView : "details",
  );
  return {
    panelJob,
    panelView,
    panelAutoConnect: ref(""),
    panelVolumeName: ref(panelJob.value ? "" : (query.volume?.toString() ?? "")),
    attachedPanelVolume: ref<DeployVolume | null>(null),
  };
}

function createPanelActions(
  state: PanelState,
  deploymentVolumes: ComputedRef<DeployVolume[]>,
  syncQuery: () => void,
) {
  const openJobPanel = (
    jobId: string,
    view: JobPanelView = "details",
    autoConnectOp = "",
  ) => {
    state.panelVolumeName.value = "";
    state.attachedPanelVolume.value = null;
    state.panelJob.value = jobId;
    state.panelView.value = view;
    state.panelAutoConnect.value = autoConnectOp;
    syncQuery();
  };

  const closeJobPanel = () => {
    state.panelJob.value = "";
    state.panelAutoConnect.value = "";
    syncQuery();
  };

  const openVolumePanel = (volume: DeployVolume) => {
    state.panelJob.value = "";
    state.panelAutoConnect.value = "";
    const isStatic = deploymentVolumes.value.some((v) => v.name === volume.name);
    state.attachedPanelVolume.value = isStatic ? null : volume;
    state.panelVolumeName.value = volume.name;
    syncQuery();
  };

  const closeVolumePanel = () => {
    state.panelVolumeName.value = "";
    state.attachedPanelVolume.value = null;
    syncQuery();
  };

  const handleAttachedVolumeUnmounted = (volumeName: string) => {
    if (state.attachedPanelVolume.value?.name === volumeName) closeVolumePanel();
  };

  const setPanelView = (view: JobPanelView) => {
    state.panelView.value = view;
    syncQuery();
  };

  return {
    openJobPanel,
    closeJobPanel,
    openVolumePanel,
    closeVolumePanel,
    handleAttachedVolumeUnmounted,
    setPanelView,
  };
}

/** Manages mutually exclusive job & volume slide-out drawers synced to URL query params. */
export function useDeploymentPanels(deps: {
  deploymentVolumes: ComputedRef<DeployVolume[]>;
  originalDefinition: Ref<JobDefinition | null>;
}) {
  const route = useRoute();
  const router = useRouter();
  const state = createPanelState(route.query);

  const syncPanelQuery = () => {
    router.replace({
      query: {
        ...route.query,
        job: state.panelJob.value || undefined,
        view: state.panelJob.value ? state.panelView.value : undefined,
        volume: state.panelVolumeName.value || undefined,
      },
    });
  };

  const activePanelVolume = computed(
    () =>
      deps.deploymentVolumes.value.find(
        (volume) =>
          volume.kind === "s3" && volume.name === state.panelVolumeName.value,
      ) ??
      (state.attachedPanelVolume.value?.name === state.panelVolumeName.value
        ? state.attachedPanelVolume.value
        : null),
  );

  const actions = createPanelActions(state, deps.deploymentVolumes, syncPanelQuery);

  watch(
    () =>
      [
        route.query.job?.toString(),
        route.query.view?.toString() as JobPanelView | undefined,
        route.query.volume?.toString(),
      ] as const,
    ([job, view, volume]) => {
      state.panelJob.value = job ?? "";
      if (view && PANEL_VIEWS.includes(view)) state.panelView.value = view;
      if (!state.panelJob.value) state.panelAutoConnect.value = "";
      state.panelVolumeName.value = state.panelJob.value ? "" : (volume ?? "");
    },
  );

  watch(
    [deps.originalDefinition, state.panelVolumeName],
    ([definition, volumeName]) => {
      if (definition && volumeName && !activePanelVolume.value) {
        state.panelVolumeName.value = "";
        syncPanelQuery();
      }
    },
  );

  return {
    panelJob: state.panelJob,
    panelView: state.panelView,
    panelAutoConnect: state.panelAutoConnect,
    activePanelVolume,
    ...actions,
  };
}
