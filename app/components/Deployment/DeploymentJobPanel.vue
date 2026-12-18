<template>
  <Teleport to="body">
    <div v-if="job" class="jp-scrim" @click="emit('close')"></div>
    <aside
      v-if="job"
      class="jp"
      :class="{ 'is-wide': wide }"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="`${panelId}-title`"
    >
      <DeploymentJobPanelHeader
        ref="headerRef"
        :panel-id="panelId"
        :job="job"
        :selected="selected"
        :market-label="marketLabel"
        :wide="wide"
        @toggle-wide="wide = !wide"
        @close="emit('close')"
      />

      <div class="jp-tabs">
        <div class="dep-tabs" role="tablist" aria-label="Job view">
          <button
            v-for="tab in visibleViews"
            :key="tab.id"
            type="button"
            role="tab"
            class="dep-tab"
            :class="{ 'is-active': view === tab.id }"
            :aria-selected="view === tab.id"
            @click="emit('update:view', tab.id)"
          >
            {{ tab.label }}
            <span
              v-if="tab.id === 'chat' && chatDot"
              class="tab-dot"
              title="The model is ready"
            ></span>
          </button>
        </div>
      </div>

      <div class="jp-body">
        <!-- Hosted views stay mounted while the panel is open, so streams,
             shells, files and loaded logs survive switching tabs. -->
        <div v-show="isBodyView">
          <DeploymentJobPanelBody
            :key="job"
            :deployment-id="deploymentId"
            :job-address="job"
            :view="bodyView"
            :job-state="selected?.state"
            :active="isBodyView"
            :auto-connect-op="autoConnectOp"
            :deployment-endpoints="endpoints"
            @chat="onChat"
            @ops="onOps"
            @job-state="bodyJobState = $event"
            @view="onBodyView"
          />
        </div>
        <div v-if="filesVisited && canBrowseFiles" v-show="view === 'files'">
          <DeploymentJobFiles
            :key="job"
            :deployment-id="deploymentId"
            :job-address="job"
            :op-ids="jobOpIds"
            :ready="opsReady"
            :initial-op-request="filesOpRequest"
          />
        </div>
        <div v-if="logsVisited" v-show="view === 'logs'">
          <DeploymentLogCollector
            :key="job"
            :deployment-id="deploymentId"
            :jobs="deploymentJobs"
            :market="market"
            :job-filter="[job]"
            hide-job-select
            hide-level-column
          />
        </div>
      </div>
    </aside>
  </Teleport>
</template>

<script setup lang="ts">
import { useId } from "vue";
import type { DeploymentJobItem } from "@nosana/api";
import DeploymentJobFiles from "~/components/Deployment/DeploymentJobFiles.vue";
import DeploymentJobPanelBody from "~/components/Deployment/DeploymentJobPanelBody.vue";
import DeploymentJobPanelHeader from "~/components/Deployment/DeploymentJobPanelHeader.vue";
import DeploymentLogCollector from "~/components/Deployment/DeploymentLogCollector.vue";
import type { OpSelectRequest } from "~/composables/useContainerFiles";
import { useBodyScrollLock } from "~/composables/useBodyScrollLock";
import type { LlmChatStatus } from "~/composables/jobs/useLlmEndpoint";

export type JobPanelView =
  | "details"
  | "containers"
  | "files"
  | "logs"
  | "chat"
  | "activity";

const VIEWS: Array<{ id: JobPanelView; label: string }> = [
  { id: "details", label: "Details" },
  { id: "containers", label: "Containers" },
  { id: "files", label: "Files" },
  { id: "logs", label: "Logs" },
  { id: "chat", label: "Chat" },
  { id: "activity", label: "Activity" },
];

const props = defineProps<{
  deploymentId: string;
  /** Every job the page knows, for the header line and the log collector. */
  deploymentJobs: DeploymentJobItem[];
  market?: string | null;
  /** The deployment's endpoint status, shown on the container cards. */
  endpoints: Array<{ opId: string; port: number | string; online: boolean }>;
  /** Job on screen, "" when closed. */
  job: string;
  view: JobPanelView;
  /** Operation whose shell opens on its own ("*" = the first). */
  autoConnectOp: string;
}>();
const emit = defineEmits<{
  "update:view": [view: JobPanelView];
  close: [];
}>();

const panelId = `job-panel-${useId()}`;
const wide = ref(false);
const headerRef = ref<{ focusClose: () => void } | null>(null);
const jobOpIds = ref<string[]>([]);
const opsReady = ref(false);
const bodyJobState = ref<number | undefined>(undefined);
const filesOpRequest = ref<OpSelectRequest | null>(null);
let filesOpSeq = 0;

const onOps = (payload: { opIds: string[]; ready: boolean }) => {
  jobOpIds.value = payload.opIds;
  opsReady.value = payload.ready;
};
const onBodyView = (nextView: "logs" | "files", opId?: string) => {
  if (nextView === "files" && opId) {
    filesOpSeq += 1;
    filesOpRequest.value = { op: opId, seq: filesOpSeq };
  }
  emit("update:view", nextView);
};

const selected = computed(
  () => props.deploymentJobs.find((item) => item.job === props.job) ?? null,
);

const { marketLabel: labelMarket } = useMarketLabel();
const marketLabel = computed(() =>
  props.market ? labelMarket(props.market) : "Job",
);

const jobState = computed(() => {
  const raw = selected.value?.state ?? bodyJobState.value;
  return raw !== undefined ? normalizeStatus(raw) : "UNKNOWN";
});

const isBodyView = computed(
  () => props.view !== "logs" && props.view !== "files",
);
const bodyView = computed<"details" | "containers" | "activity" | "chat">(() =>
  props.view === "logs" || props.view === "files" ? "details" : props.view,
);

// Queued replicas only show Activity. Running jobs show Files; finished jobs
// hide Files because the container filesystem is gone once the job exits.
const chatStatus = ref<LlmChatStatus | null | undefined>(undefined);
const canBrowseFiles = computed(() => jobState.value === "RUNNING");
const visibleViews = computed(() => {
  if (jobState.value === "QUEUED") {
    return VIEWS.filter((tab) => tab.id === "activity");
  }
  return VIEWS.filter((tab) => {
    if (tab.id === "chat") return Boolean(chatStatus.value);
    if (tab.id === "files") return canBrowseFiles.value;
    return true;
  });
});

// A dot on the tab when the model comes up while the reader is elsewhere.
const chatDot = ref(false);
const onChat = (status: LlmChatStatus | null) => {
  if (
    status === "ready" &&
    chatStatus.value === "starting" &&
    props.view !== "chat"
  ) {
    chatDot.value = true;
  }
  chatStatus.value = status;
};
watch(
  () => props.view,
  (view) => {
    if (view === "chat") chatDot.value = false;
  },
);
watch(
  () => props.job,
  () => {
    chatStatus.value = undefined;
    chatDot.value = false;
    jobOpIds.value = [];
    opsReady.value = false;
    bodyJobState.value = undefined;
    filesOpRequest.value = null;
  },
);

watch(
  [() => props.view, visibleViews],
  ([view, views]) => {
    if (views.some((tab) => tab.id === view)) return;
    if (view === "chat" && chatStatus.value === undefined) return;
    if (view === "files" && jobState.value === "UNKNOWN") return;
    emit("update:view", views[0]?.id ?? "details");
  },
  { immediate: true },
);

// Files and log views mount on first visit and stay alive until the panel closes.
const logsVisited = ref(false);
const filesVisited = ref(false);
watch(
  [() => props.job, () => props.view],
  ([job, view], prev) => {
    if (!job) {
      logsVisited.value = false;
      filesVisited.value = false;
      return;
    }
    if (prev && job !== prev[0]) {
      logsVisited.value = view === "logs";
      filesVisited.value = view === "files";
      return;
    }
    if (view === "logs") logsVisited.value = true;
    if (view === "files") filesVisited.value = true;
  },
  { immediate: true },
);

// Open: lock the page behind, focus the close control; Esc closes unless typing in a field.
const isPanelOpen = computed(() => Boolean(props.job));
useBodyScrollLock(isPanelOpen);
let previouslyFocused: HTMLElement | null = null;

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== "Escape") return;
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  emit("close");
};
watch(
  isPanelOpen,
  async (open, wasOpen) => {
    if (open) {
      previouslyFocused =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      document.addEventListener("keydown", onKeydown);
      await nextTick();
      headerRef.value?.focusClose();
    } else if (wasOpen) {
      document.removeEventListener("keydown", onKeydown);
      previouslyFocused?.focus();
      previouslyFocused = null;
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKeydown);
});
</script>

<style scoped lang="scss">
.jp-scrim {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba($black, 0.45);
}

.jp {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
  width: min(68vw, 1080px);
  display: flex;
  flex-direction: column;
  background: $body-background-color;
  color: $text;
  border-left: 1px solid $border-soft;
  box-shadow: -40px 0 80px -30px rgba($black, 0.35);
  transition: width 0.25s ease;

  &.is-wide {
    width: calc(100vw - 250px);
  }
}

.jp-tabs { padding: 0 1.75rem; }
.dep-tab { position: relative; }

.tab-dot {
  position: absolute;
  top: 7px;
  right: 8px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: $secondary;
  box-shadow: 0 0 0 2px $body-background-color;

  html.dark-mode & {
    box-shadow: 0 0 0 2px $body-background-color-dark;
  }
}

.jp-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 1.5rem 1.75rem 1.75rem;

  :deep(.job-detail > .p-5) { padding: 0 !important; }
  :deep(.terminal-surface) { height: 55vh; }
  :deep(.log-collector) { height: calc(100vh - 230px); }
}

html.dark-mode .jp {
  background: $body-background-color-dark;
  color: $white;
  border-left-color: rgba($white, 0.1);
  box-shadow: -40px 0 80px -30px rgba($black, 0.8);
}

@include touch {
  .jp,
  .jp.is-wide { width: 100vw; }
  .jp-tabs,
  .jp-body { padding-left: 1rem; padding-right: 1rem; }
}
</style>
