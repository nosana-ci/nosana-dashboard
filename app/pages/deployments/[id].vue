<template>
  <div>
    <NuxtPage v-if="$route.params.jobaddress" />
    <template v-else>
      <Loader v-if="loading" />
      <div v-else-if="error" class="box">
        <div class="notification is-danger">
          <p>{{ error }}</p>
        </div>
      </div>

      <div v-else-if="deployment">
        <div class="deployment-detail">
          <!-- Header Section -->
          <DeploymentHeader
            :deployment="deployment"
            :activeTab="activeTab"
            :availableTabs="visibleTabs"
            :actionLoading="actionLoading"
            :canStart="canStart"
            :canStop="canStop"
            :canArchive="canArchive"
            :canDelete="canDelete"
            :canDuplicate="canDuplicate"
            :hasAnyActions="hasAnyActions"
            @switchTab="switchTab"
            @action="switchAction"
            @rename="updateName"
            @navigateBack="router.push('/deployments')"
          />

          <!-- Tab Content -->
          <div class="p-5">
            <!-- Overview Tab. Kept mounted (v-show) rather than v-if so the
                 per-job system-usage stream in Job activity survives tab
                 switches instead of reconnecting each time. -->
            <div v-show="activeTab === 'overview'" class="tab-pane">
              <DeploymentErrorBanner
                :hasErrorInLastEvent="hasErrorInLastEvent"
                @viewEvents="switchTab('events')"
              />
              <div
                v-if="waitingForSpareCapacity"
                class="notification is-info is-light mb-5"
              >
                <strong>Waiting for spare capacity</strong>
                <p class="mt-1">
                  This GPU has no spare capacity right now. Jobs will be posted
                  automatically as soon as capacity frees up.
                </p>
              </div>

              <DeploymentDetails
                :deployment="deployment"
                :hasVault="hasVault && isWalletMode"
                :deploymentVault="deploymentVault"
                :deploymentSchedule="deploymentSchedule"
                :canChangeRequirements="deployment.status !== 'ARCHIVED'"
                @change-requirements="switchAction('update-requirements')"
              />

              <div class="overview-cols">
                <div class="ov-main">
                  <DeploymentEndpoints
                    :endpoints="overviewEndpoints"
                    :activeJobs="deployment.active_jobs ?? 0"
                    @chat="switchTab('chat')"
                  />

                  <DeploymentJobActivity
                    :deploymentId="deployment.id"
                    :deploymentStatus="deployment.status"
                    :jobActivityTab="jobActivityTab"
                    :activeJobs="activeJobsPaged"
                    :activeLoading="activeLoading"
                    :activeHasPrev="activeHasPrev"
                    :activeHasNext="activeHasNext"
                    :historyJobs="historyJobs"
                    :historyLoading="historyLoading"
                    :historyHasPrev="historyHasPrev"
                    :historyHasNext="historyHasNext"
                    :getJobStateNumber="getJobStateNumber"
                    :getJobDuration="getJobDuration"
                    :marketLabel="marketLabel"
                    @update:jobActivityTab="jobActivityTab = $event"
                    @open="openJobPanel($event)"
                    @viewLogs="openJobPanel($event, 'logs')"
                    @openSsh="openJobPanel($event, 'containers', '*')"
                    @openRevision="openRevision($event)"
                    @active:prev="activePrev"
                    @active:next="activeNext"
                    @history:prev="historyPrev"
                    @history:next="historyNext"
                  />
                </div>

                <div class="ov-side">
                  <DeploymentActivitySummary
                    :events="deploymentEvents"
                    :tasks="tasks"
                    @viewAll="switchTab('events')"
                  />
                </div>
              </div>
            </div>

            <!-- Events Tab -->
            <div v-if="activeTab === 'events'" class="tab-pane">
              <DeploymentUpcomingTasks
                :tasks="tasks"
                :tasksLoading="tasksLoading"
                @refresh="loadTasks()"
              />

              <DeploymentEventHistory :events="deploymentEvents" />
            </div>

            <!-- Configuration Tab -->
            <div v-if="activeTab === 'configuration'" class="tab-pane">
              <DeploymentSshKeys :deployment-id="deployment.id" />

              <DeploymentVolumes
                v-if="deploymentVolumes.length"
                :volumes="deploymentVolumes"
                :confidential="Boolean(deployment.confidential)"
                @browse="openVolumePanel($event.name)"
              />

              <DeploymentJobDefinitionEditor
                ref="jobDefEditorComponent"
                :jobDefinitionModel="jobDefinitionModel"
                :loadingJobDefinition="loadingJobDefinition"
                :hasDefinitionChanged="hasDefinitionChanged"
                @update:jobDefinitionModel="jobDefinitionModel = $event"
                @reset="resetDefinition"
                @makeRevision="makeRevision"
              />

              <DeploymentRevisions
                :revisions="sortedRevisions"
                :activeRevision="deployment.active_revision"
                :focusedRevision="focusedRevision"
                :switchingRevision="switchingRevision"
                :actionLoading="actionLoading"
                @switchToRevision="switchToRevision"
                @viewRevision="viewRevisionDefinition"
              />
            </div>

            <!-- Chat with the deployment's endpoint. Kept mounted so the
                 conversation survives switching tabs. -->
            <ModelChat
              v-if="deploymentChat.status.value"
              v-show="activeTab === 'chat'"
              class="deployment-chat"
              scope="deployment"
              :session-key="deployment.id"
              :url="deploymentChat.endpoint.value?.url ?? ''"
              :model="deploymentChat.model.value"
              :headers="deploymentChat.headers.value"
              v-model:api-key="deploymentChatKey"
              :op-id="deploymentChat.candidate.value?.opId ?? ''"
              :port="deploymentChat.candidate.value?.port ?? 0"
              :status="deploymentChat.status.value"
              :error="deploymentChat.error.value"
              @retry="deploymentChat.retry()"
            />
          </div>
        </div>
      </div>

      <!-- One job at a time, on top of the deployment: details, containers
           with per-operation shells, and logs. Replaces the job page. -->
      <DeploymentJobPanel
        v-if="deployment"
        :deployment-id="deployment.id"
        :deployment-jobs="deploymentJobs"
        :market="deployment.market"
        :endpoints="deploymentEndpoints"
        :job="panelJob"
        :view="panelView"
        :auto-connect-op="panelAutoConnect"
        @update:view="setPanelView"
        @close="closeJobPanel"
      />

      <!-- Slide-out S3 volume viewer (?volume=...) -->
      <DeploymentVolumePanel
        v-if="deployment"
        :volume="activePanelVolume"
        @close="closeVolumePanel"
      />

      <!-- Modals -->
      <template v-if="deployment">
        <DeploymentReplicasModal
          v-model="showReplicasModal"
          v-model:replicaCount="newReplicaCount"
          :currentReplicas="deployment.replicas"
          :actionLoading="actionLoading"
          @confirm="updateReplicas()"
        />

        <DeploymentTimeoutModal
          v-model="showTimeoutModal"
          v-model:timeoutHours="newTimeoutHours"
          :currentTimeoutDisplay="
            deployment.timeout != null
              ? `${(deployment.timeout / 60).toFixed(2)}h`
              : 'Runs until Stopped'
          "
          :allowOpenEnded="allowsOpenEndedTimeout(deployment.strategy)"
          :actionLoading="actionLoading"
          @confirm="updateJobTimeout()"
        />

        <DeploymentScheduleModal
          v-model="showScheduleModal"
          v-model:schedule="newSchedule"
          :currentSchedule="deploymentSchedule"
          :actionLoading="actionLoading"
          :isValidCronExpression="isValidCronExpression"
          @confirm="updateSchedule()"
        />

        <DeploymentRequirementsDrawer
          v-if="showRequirementsDrawer"
          :requirements="deployment.requirements ?? {}"
          :market="deployment.market"
          :requiredVramGb="requiredVramGb"
          :actionLoading="actionLoading"
          @save="updateRequirements"
          @close="showRequirementsDrawer = false"
        />

        <DeploymentDuplicateModal
          v-model="showDuplicateModal"
          v-model:name="duplicateName"
          :currentName="deployment.name || ''"
          :actionLoading="actionLoading"
          @confirm="duplicateDeployment()"
          @configure="configureDuplicate"
        />

        <DeploymentRevisionViewModal
          v-model="showRevisionDefinitionModal"
          :revision="viewingRevision"
        />
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { JobDefinition } from "@nosana/kit";
import type { DeploymentEventItem } from "@nosana/api";
import { useWallet } from "@nosana/solana-vue";
import { useSuperTokens } from "~/composables/useSuperTokens";
import { useDeploymentDetail } from "~/composables/useDeploymentDetail";
import { useDeploymentJobs } from "~/composables/useDeploymentJobs";
import { useDeploymentActions } from "~/composables/useDeploymentActions";
import { requiredVramMb } from "~/composables/useTemplates";
import {
  useDeploymentStream,
  type DeploymentStreamEvent,
} from "~/composables/useDeploymentStream";
import { useDeploymentJobDefinition } from "~/composables/useDeploymentJobDefinition";
import type { JobPanelView } from "~/components/Deployment/DeploymentJobPanel.vue";
import { useKit } from "~/composables/useKit";
import { prefetchDeploymentJob } from "~/composables/jobs/useDeploymentJob";
import { acquireJobFeeds } from "~/composables/jobs/useJobFeeds";
import { warmJobHeaders } from "~/utils/kitJobAccess";
import { NULL_ADDRESS } from "~/utils/solana";
import { useLlmEndpoint } from "~/composables/jobs/useLlmEndpoint";
import { chatKeyStorageKey } from "~/utils/llmChat";
import { extractDeployVolumes } from "~/utils/deployVolumes";
import { allowsOpenEndedTimeout } from "~/utils/deploymentStrategy";
import ModelChat from "~/components/Common/ModelChat.vue";

// --- Auth setup ---
const route = useRoute();
const router = useRouter();
const { isAuthenticated: superTokensAuth, userData } = useSuperTokens();
const { connected, account } = useWallet();

const isAuthenticated = computed(() => superTokensAuth.value);
const isWalletMode = computed(
  () => connected.value && account.value?.address && !superTokensAuth.value,
);
const hasAnyAuth = computed(() => isAuthenticated.value || isWalletMode.value);

// --- Tab state ---
const DEPLOYMENT_TABS = ["overview", "events", "configuration", "chat"];
const activeTab = ref("overview");

// Initialize activeTab from URL query parameter
const initialTab = route.query.tab?.toString();
if (initialTab && DEPLOYMENT_TABS.includes(initialTab)) {
  activeTab.value = initialTab;
}

// --- Job panel state (?job=…&view=…) ---
const PANEL_VIEWS: JobPanelView[] = [
  "details",
  "containers",
  "logs",
  "chat",
  "activity",
];
const panelJob = ref(route.query.job?.toString() ?? "");
const initialView = route.query.view?.toString() as JobPanelView | undefined;
const panelView = ref<JobPanelView>(
  initialView && PANEL_VIEWS.includes(initialView) ? initialView : "details",
);
// Operation whose shell opens on its own ("*" = first), set by a row's SSH button.
const panelAutoConnect = ref("");
// Volume viewer slide-out drawer (?volume=...), mutually exclusive with ?job.
const panelVolumeName = ref(
  panelJob.value ? "" : (route.query.volume?.toString() ?? ""),
);

// --- Composables ---
const detail = useDeploymentDetail({
  hasAnyAuth,
  isWalletMode,
  activeTab,
});

const {
  deployment,
  loading,
  error,
  deploymentJobs,
  deploymentEventsData,
  deploymentRevisions,
  tasks,
  tasksLoading,
  jobStates,
  allJobsData,
  jobStateStringToNumber,
  deploymentStatus,
  hasVault,
  deploymentVault,
  deploymentSchedule,
  loadDeployment,
  loadEvents,
  loadTasks,
} = detail;

const jobs = useDeploymentJobs({
  deployment,
  deploymentJobs,
  deploymentEventsData,
  jobStates,
  allJobsData,
  jobStateStringToNumber,
});

const {
  jobActivityTab,
  getJobDuration,
  getJobStateNumber,
  activeJobs,
  activeJobsPaged,
  activeLoading,
  activeHasPrev,
  activeHasNext,
  activeNext,
  activePrev,
  applyJobFrame,
  applyActiveSet,
  runningJobsCount,
  historyJobs,
  historyLoading,
  historyHasPrev,
  historyHasNext,
  historyNext,
  historyPrev,
  loadHistory,
  deploymentEndpoints,
  deploymentEvents,
  hasErrorInLastEvent,
  waitingForSpareCapacity,
} = jobs;

const streamUserId = computed(() =>
  superTokensAuth.value
    ? userData.value?.generatedAddress
    : account.value?.address,
);

type EndpointRec = {
  opId: string;
  port: number | string;
  url: string;
  online: boolean;
};

const applyStreamEvent = (event: DeploymentStreamEvent) => {
  if (event.type === "deployment") {
    if (deployment.value) {
      Object.assign(deployment.value, {
        status: event.status,
        replicas: event.replicas,
        active_revision: event.active_revision,
      });
    }
    return;
  }

  if (event.type === "job") {
    // Updates the live job list in place; new jobs render straight from the
    // frame, which carries revision/created_at. Everything reading a job —
    // the activity table, the panel's tabs, the open job's own record — hangs
    // off that list, so there is nothing else to notify.
    applyJobFrame(event);
    return;
  }

  // Authoritative active-jobs snapshot, sent once on (re)connect ahead of the
  // per-job frames: prune anything we still show that's no longer active.
  if (event.type === "jobs") {
    applyActiveSet(event.jobs);
    return;
  }

  // Endpoint up/down: the frame carries the full endpoint (opId/port/url/online),
  // so apply it to the record instead of reading the record back.
  if (event.type === "endpoint") {
    if (!deployment.value) return;
    const dep = deployment.value as { endpoints?: EndpointRec[] };
    const list = [...(dep.endpoints ?? [])];
    const idx = list.findIndex(
      (e) => e.opId === event.opId && String(e.port) === String(event.port),
    );
    const next: EndpointRec = {
      opId: event.opId,
      port: event.port,
      url: event.url,
      online: event.online,
    };
    if (idx >= 0) list[idx] = { ...list[idx], ...next };
    else list.push(next);
    dep.endpoints = list;
    return;
  }

  // New event: the frame is the whole record (the list names the event `type`,
  // the frame names it `event`). Prepend it — the list is newest-first — but
  // skip any we already hold, since the stream replays existing events on open.
  if (event.type === "event") {
    if (!deployment.value) return;
    const item = {
      category: event.category,
      deploymentId: deployment.value.id,
      type: event.event,
      message: event.message,
      tx: event.tx ?? undefined,
      created_at: event.created_at,
    } as DeploymentEventItem;
    const exists = deploymentEventsData.value.some((e) =>
      item.tx
        ? (e as { tx?: string }).tx === item.tx
        : e.created_at === item.created_at &&
          e.type === item.type &&
          e.message === item.message,
    );
    if (!exists) {
      deploymentEventsData.value = [item, ...deploymentEventsData.value];
    }
    return;
  }

  // Scheduled task: upsert by id while pending/processing, drop it when done.
  if (event.type === "task") {
    const list = [...((tasks.value ?? []) as Array<{ id?: string; task?: string }>)];
    // getTasks() returns tasks with no `id` (and stream frames carry no
    // `created_at`), so matching purely on `id` never reconciles a fetched task
    // with its live frame and the frame gets appended as a duplicate. Match by
    // `id` when both sides have one, otherwise by task type — a scheduled
    // deployment has a single pending task per type (LIST / EXTEND / STOP).
    const idx = list.findIndex((t) =>
      t.id != null && event.id != null ? t.id === event.id : t.task === event.task,
    );
    if (event.status === "DONE") {
      if (idx >= 0) list.splice(idx, 1);
    } else {
      const item = {
        ...(idx >= 0 ? list[idx] : {}),
        id: event.id,
        task: event.task,
        status: event.status,
        attempts: event.attempts,
        due_at: event.due_at,
        job: event.job,
      };
      if (idx >= 0) list[idx] = item;
      else list.push(item);
    }
    tasks.value = list as typeof tasks.value;
    return;
  }
};

// `active_jobs` (the "up" replica count) is just the number of running jobs —
// keep the record's field synced to that derived count for the replicas display.
watch(runningJobsCount, (n) => {
  if (deployment.value) {
    (deployment.value as { active_jobs?: number }).active_jobs = n;
  }
});

const deploymentStream = useDeploymentStream({
  applyEvent: applyStreamEvent,
  refresh: {
    // The active list is fully stream-driven now (the jobs snapshot prunes and
    // job frames add/update in place), so it's no longer read back. Only two
    // things still need a reconnect refresh: the History tab (server-paginated)
    // and the open job subpage, whose own polling is disabled under the parent.
    jobs: async () => {
      const requests: Promise<unknown>[] = [];
      if (jobActivityTab.value === "history") requests.push(loadHistory());
      const openJob = route.params.jobaddress as string | undefined;
      if (openJob) requests.push(refreshNuxtData(`job-${openJob}`));
      if (requests.length) await Promise.all(requests);
    },
  },
});

const actions = useDeploymentActions({
  deployment,
  hasAnyAuth,
  isWalletMode,
  isAuthenticated,
  deploymentStatus,
  loadDeployment,
});

const {
  actionLoading,
  showReplicasModal,
  showTimeoutModal,
  showScheduleModal,
  showRevisionDefinitionModal,
  showRequirementsDrawer,
  showDuplicateModal,
  newReplicaCount,
  newTimeoutHours,
  newSchedule,
  duplicateName,
  switchingRevision,
  viewingRevision,
  canStart,
  canStop,
  canArchive,
  canDelete,
  canDuplicate,
  hasAnyActions,
  startDeployment,
  stopDeployment,
  archiveDeployment,
  deleteDeployment,
  updateName,
  updateReplicas,
  updateJobTimeout,
  updateRequirements,
  duplicateDeployment,
  updateSchedule,
  switchToRevision,
  viewRevisionDefinition,
  isValidCronExpression,
} = actions;

const jobDef = useDeploymentJobDefinition({
  deployment,
  deploymentRevisions,
  actionLoading,
  loadDeployment,
});

const {
  jobDefinitionModel,
  originalDefinition,
  loadingJobDefinition,
  loadJobDefinition,
  hasDefinitionChanged,
  resetDefinition,
  makeRevision,
} = jobDef;

// The GPU memory the job asks for: the requirements drawer hides GPUs below it.
const requiredVramGb = computed(() => {
  const vramMb = requiredVramMb(jobDefinitionModel.value);
  return vramMb === null ? null : Math.ceil(vramMb / 1024);
});

// Wire up the circular dependency: loadDeployment needs loadJobDefinition
detail.setLoadJobDefinition(loadJobDefinition);

// --- Remaining page-level state ---
const { marketLabel: labelMarket } = useMarketLabel();

// Stands in for a job's GPU until its node reports one: the GPU the catalogue
// lists the deployment's pinned market under.
const marketLabel = computed(() => labelMarket(deployment.value?.market));

// Component refs for editor validation wiring
const jobDefEditorComponent = ref<any>(null);

// Wire editor refs from child components to job definition composable
watch(
  () => jobDefEditorComponent.value?.editorRef,
  (editorRef: any) => {
    if (editorRef) {
      jobDef.currentJobDefEditor.value = editorRef;
    }
  },
);

// Available actions for URL-based modal opening
const availableActions = [
  "create-revision",
  "update-replicas",
  "update-timeout",
  "update-schedule",
  "update-requirements",
  "duplicate",
];

// Initialize action from URL query parameter
const initialAction = route.query.action?.toString();
if (initialAction && availableActions.includes(initialAction)) {
  if (initialAction === "create-revision") activeTab.value = "configuration";
  else if (initialAction === "update-replicas") showReplicasModal.value = true;
  else if (initialAction === "update-timeout") showTimeoutModal.value = true;
  else if (initialAction === "update-schedule") showScheduleModal.value = true;
  else if (initialAction === "update-requirements")
    showRequirementsDrawer.value = true;
  else if (initialAction === "duplicate") showDuplicateModal.value = true;
}

// --- Formatters ---
const sortedRevisions = computed(() => {
  return deploymentRevisions.value || [];
});

// --- Auto-start DRAFT deployments ---
const autostartTriggered = ref(false);
watch(
  () => deployment.value?.status,
  async (status) => {
    if (
      status === "DRAFT" &&
      !autostartTriggered.value &&
      hasAnyAuth.value &&
      !actionLoading.value &&
      !isWalletMode.value
    ) {
      autostartTriggered.value = true;
      try {
        await startDeployment();
      } catch (e) {
        // ignore; actions already handle toasts
      }
    }
  },
  { immediate: true },
);

// Re-load the parent deployment when returning from a job subroute.
// loadDeployment() intentionally early-returns while on a job subroute, so
// navigating back to the deployment overview (browser back or the in-app back
// button) can leave `deployment` null with loading=false -> blank screen.
// Refetch when the subroute is exited and we don't already have the deployment.
watch(
  () => route.params.jobaddress,
  (jobaddress, prevJobaddress) => {
    if (
      !jobaddress &&
      prevJobaddress &&
      hasAnyAuth.value &&
      !deployment.value
    ) {
      loadDeployment();
    }
  },
);

// --- Auth timeout cleanup ---
let authTimeout: NodeJS.Timeout | null = null;

onUnmounted(() => {
  if (authTimeout) {
    clearTimeout(authTimeout);
    authTimeout = null;
  }
  deploymentStream.stop();
});

onBeforeRouteLeave(() => {
  deploymentStream.stop();
});

// --- Watchers ---

// Debounced authentication watcher
watch(
  hasAnyAuth,
  (authed) => {
    if (authTimeout) {
      clearTimeout(authTimeout);
    }

    if (authed) {
      if (
        error.value === "Please log in or connect wallet to view deployments"
      ) {
        error.value = null;
      }
      if (!deployment.value) {
        loadDeployment();
      }
      return;
    }

    authTimeout = setTimeout(() => {
      if (!hasAnyAuth.value) {
        if (!deployment.value) {
          error.value = "Please log in or connect wallet to view deployments";
        }
      }
    }, 2000);
  },
  { immediate: true },
);

watch(
  [() => deployment.value?.id, streamUserId],
  ([deploymentId, userId]) => {
    if (deploymentId && userId && deployment.value) {
      deploymentStream.start(deployment.value);
    } else {
      deploymentStream.stop();
    }
  },
  { immediate: true },
);

// --- Tab & action URL sync ---
const switchTab = (tab: string) => {
  activeTab.value = tab;
  if (tab === "events") {
    loadEvents(true);
    loadTasks(true);
  }
  router.replace({
    query: {
      ...route.query,
      tab: tab === "overview" ? undefined : tab,
    },
  });
};

// A job row's revision chip jumps to that revision under Configuration.
const focusedRevision = ref<number | null>(null);
const openRevision = (revision: number) => {
  switchTab("configuration");
  focusedRevision.value = revision;
  nextTick(() => {
    document
      .getElementById(`revision-${revision}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  setTimeout(() => {
    if (focusedRevision.value === revision) focusedRevision.value = null;
  }, 2500);
};

// A link elsewhere on the page can change ?tab / ?job without remounting the
// page (the Direct SSH empty state points at Configuration), so follow the URL.
watch(
  () =>
    [
      route.query.tab?.toString(),
      route.query.job?.toString(),
      route.query.volume?.toString(),
    ] as const,
  ([tab, job, volume]) => {
    activeTab.value = tab && DEPLOYMENT_TABS.includes(tab) ? tab : "overview";
    panelJob.value = job ?? "";
    if (!panelJob.value) panelAutoConnect.value = "";
    panelVolumeName.value = panelJob.value ? "" : (volume ?? "");
  },
);

// --- Job & volume panels ---
const syncPanelQuery = () => {
  router.replace({
    query: {
      ...route.query,
      job: panelJob.value || undefined,
      view: panelJob.value ? panelView.value : undefined,
      volume: panelVolumeName.value || undefined,
    },
  });
};

const openJobPanel = (
  jobId: string,
  view: JobPanelView = "details",
  autoConnectOp = "",
) => {
  panelVolumeName.value = "";
  panelJob.value = jobId;
  panelView.value = view;
  panelAutoConnect.value = autoConnectOp;
  syncPanelQuery();
};

const closeJobPanel = () => {
  panelJob.value = "";
  panelAutoConnect.value = "";
  syncPanelQuery();
};

const openVolumePanel = (volumeName: string) => {
  panelJob.value = "";
  panelAutoConnect.value = "";
  panelVolumeName.value = volumeName;
  syncPanelQuery();
};

const closeVolumePanel = () => {
  panelVolumeName.value = "";
  syncPanelQuery();
};

const setPanelView = (view: JobPanelView) => {
  panelView.value = view;
  syncPanelQuery();
};

// --- Chat, with the deployment's own endpoint ---
// One URL whichever replica is up, so there is no replica to pick. The job
// panel has its own Chat for testing a single replica.
// Shared with the job panel's Chat for this deployment's replicas.
const deploymentChatKey = useSessionStorage(
  chatKeyStorageKey(String(route.params.id)),
  "",
);
const deploymentChat = useLlmEndpoint({
  apiKey: () => deploymentChatKey.value,
  definition: () => jobDefinitionModel.value,
  endpoints: () => deploymentEndpoints.value,
  running: () => (deployment.value?.active_jobs ?? 0) > 0,
});

// Opening the tab looks again if the model wasn't up yet; nothing polls.
watch(
  activeTab,
  (tab) => tab === "chat" && deploymentChat.recheck(),
  { immediate: true },
);

// Configured volumes on the saved active revision, shown under Configuration.
const deploymentVolumes = computed(() =>
  extractDeployVolumes(originalDefinition.value),
);
const activePanelVolume = computed(
  () =>
    deploymentVolumes.value.find(
      (volume) =>
        volume.kind === "s3" && volume.name === panelVolumeName.value,
    ) ?? null,
);
// Drop an unknown ?volume= query parameter once the saved revision has loaded.
watch([originalDefinition, panelVolumeName], ([definition, volumeName]) => {
  if (definition && volumeName && !activePanelVolume.value) {
    panelVolumeName.value = "";
    syncPanelQuery();
  }
});

// The Chat tab is there only when the definition serves a chat model.
const visibleTabs = computed(() =>
  deploymentChat.candidate.value
    ? DEPLOYMENT_TABS
    : DEPLOYMENT_TABS.filter((tab) => tab !== "chat"),
);
// Opened on ?tab=chat: once the definition is in and has no chat, go back.
watch(
  [jobDefinitionModel, activeTab],
  ([definition, tab]) => {
    if (tab === "chat" && definition && !deploymentChat.candidate.value) {
      switchTab("overview");
    }
  },
  { immediate: true },
);

// That endpoint's row gets a Chat button, which opens the Chat tab.
const overviewEndpoints = computed(() => {
  const chat = deploymentChat.candidate.value;
  return deploymentEndpoints.value.map((endpoint) => ({
    ...endpoint,
    chat:
      !!chat &&
      chat.opId === endpoint.opId &&
      chat.port === Number(endpoint.port),
  }));
});

// Warm the panel for the jobs on screen, so opening one shows at once.
const { nosana } = useKit();
watch(
  () => activeJobs.value.map((job) => job.job),
  (jobIds) => {
    const id = deployment.value?.id;
    if (!id) return;
    for (const jobId of jobIds) {
      void prefetchDeploymentJob(nosana.value.api, id, jobId);
    }
  },
  { immediate: true },
);

// Keep each running job's live feeds (usage stats, node info) open while the
// page is, so the row strip and the panel share one connection. A job that
// stops running leaves the set and its feeds close. Newly running jobs get
// their node headers signed in one bulk request before their feeds connect,
// and the headers are re-signed before they expire while the page is open.
const HEADER_REFRESH_MS = 4 * 60_000;
const runningJobIds = computed(() =>
  activeJobs.value
    .filter(
      (job) =>
        getJobStateNumber(job) === 1 && !!job.node && job.node !== NULL_ADDRESS,
    )
    .map((job) => job.job),
);
const heldFeeds = new Map<string, () => void>();
let pageClosed = false;
const warmHeaders = (id: string) =>
  warmJobHeaders(nosana.value.api, id).catch(() => {
    // Each job then signs its own header on first use.
  });
watch(
  runningJobIds,
  async (runningIds) => {
    const id = deployment.value?.id;
    for (const [jobId, release] of heldFeeds) {
      if (!runningIds.includes(jobId)) {
        release();
        heldFeeds.delete(jobId);
      }
    }
    if (!id) return;
    if (!runningIds.some((jobId) => !heldFeeds.has(jobId))) return;

    await warmHeaders(id);
    // The page or the job set may have moved on while the headers were signed.
    if (pageClosed) return;
    for (const jobId of runningJobIds.value) {
      if (!heldFeeds.has(jobId)) {
        heldFeeds.set(jobId, acquireJobFeeds(nosana.value.api, jobId, id).release);
      }
    }
  },
  { immediate: true },
);
const headerRefresh = setInterval(() => {
  const id = deployment.value?.id;
  if (id && runningJobIds.value.length > 0) void warmHeaders(id);
}, HEADER_REFRESH_MS);
onBeforeUnmount(() => {
  pageClosed = true;
  clearInterval(headerRefresh);
  for (const release of heldFeeds.values()) release();
  heldFeeds.clear();
});

const switchAction = (action: string) => {
  if (action === "start") {
    startDeployment();
    return;
  }
  if (action === "stop") {
    stopDeployment();
    return;
  }
  if (action === "archive") {
    archiveDeployment();
    return;
  }
  if (action === "delete") {
    deleteDeployment();
    return;
  }
  if (action === "create-revision") {
    // Revisions are now created inline on the Configuration tab (edit the job
    // definition, then Save), so this action just takes the user there.
    switchTab("configuration");
    return;
  }
  if (action === "update-replicas") showReplicasModal.value = true;
  else if (action === "update-timeout") showTimeoutModal.value = true;
  else if (action === "update-schedule") showScheduleModal.value = true;
  else if (action === "update-requirements")
    showRequirementsDrawer.value = true;
  else if (action === "duplicate") showDuplicateModal.value = true;

  router.replace({
    query: {
      ...route.query,
      action,
    },
  });
};

const clearAction = () => {
  if (route.query.action) {
    const { action, ...query } = route.query;
    router.replace({ query });
  }
};

// --- Modal watchers ---
watch(showReplicasModal, (isOpen) => {
  if (!isOpen && route.query.action === "update-replicas") clearAction();
});

watch(showTimeoutModal, (isOpen) => {
  if (isOpen && deployment.value) {
    newTimeoutHours.value =
      deployment.value.timeout != null
        ? Number((deployment.value.timeout / 60).toFixed(2))
        : null;
  }
  if (!isOpen && route.query.action === "update-timeout") clearAction();
});

watch(showScheduleModal, (isOpen) => {
  if (!isOpen && route.query.action === "update-schedule") clearAction();
});

watch(showRequirementsDrawer, (isOpen) => {
  if (!isOpen && route.query.action === "update-requirements") clearAction();
});

watch(showDuplicateModal, (isOpen) => {
  if (!isOpen && route.query.action === "duplicate") clearAction();
});

// "Configure" hands the copy to the create page instead of deploying it now,
// carrying over whatever was already filled in here.
const configureDuplicate = async () => {
  if (!deployment.value) return;
  // The dialog stays open until this lands: closing it first would clear
  // ?action=duplicate from this route, and that replace cancels the push.
  const failure = await router.push({
    path: "/deployments/create",
    query: {
      clone: deployment.value.id,
      name: duplicateName.value.trim() || undefined,
    },
  });
  if (failure) showDuplicateModal.value = false;
};

// Head
useHead({
  title: computed(() =>
    deployment.value
      ? `${deployment.value.name} - Deployment`
      : "Loading Deployment",
  ),
});
</script>

<style lang="scss" scoped>
/* The chat sizes itself for the job panel; on the page, a tall fixed box.
   Nested so it outranks the chat's own rule. */
.deployment-detail .deployment-chat {
  height: 70vh;
}

/* Even, generous spacing between the section cards (overrides the components'
   own bottom margins so gap is the single source of spacing). */
.tab-pane {
  display: flex;
  flex-direction: column;
  gap: 2.25rem;
}

.tab-pane > * {
  margin-bottom: 0 !important;
}

/* Overview: endpoints + jobs on the left, the Activity panel alongside. */
.overview-cols {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 1.75rem;
  align-items: start;
}

.ov-main,
.ov-side {
  min-width: 0;
}

/* Sections inside each column space themselves with their own bottom margins;
   drop the trailing one so each column ends flush. */
.ov-main > :deep(:last-child),
.ov-side > :deep(:last-child) {
  margin-bottom: 0 !important;
}

/* Two columns only on wider desktops where the left column stays roomy enough
   for the job rows and usage strip; small desktops and laptops stack so job
   activity gets the full width and Activity drops below it. */
@media screen and (max-width: 1365px) {
  .overview-cols {
    grid-template-columns: 1fr;
    gap: 2.25rem;
  }
}
</style>
