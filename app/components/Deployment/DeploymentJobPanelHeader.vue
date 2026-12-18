<template>
  <header class="jp-head">
    <div class="jp-heading">
      <div class="jp-title-row">
        <!-- The GPU names the job: it is what the reader is here about,
             and it is the one thing the address cannot tell them. -->
        <h2 :id="`${panelId}-title`" class="jp-title">
          <JobGpuName :node="selected?.node" :fallback="marketLabel" />
        </h2>
        <DeploymentStatusPill v-if="selected" :status="selected.state" />
      </div>
      <p class="jp-meta">
        <span class="is-family-monospace">{{
          truncateMiddle(job, 8, 6)
        }}</span>
        <button
          type="button"
          class="copy-btn"
          :class="{ 'is-copied': jobCopied }"
          title="Copy job address"
          @click="copyJob"
        >
          <svg
            v-if="jobCopied"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <svg
            v-else
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path
              d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
            />
          </svg>
        </button>
        <template v-if="selected">
          <span class="jp-sep" aria-hidden="true">·</span>
          <span>Revision {{ selected.revision ?? "-" }}</span>
          <span class="jp-sep" aria-hidden="true">·</span>
          <span>started {{ formatTimeAgo(selected.created_at) }}</span>
        </template>
        <span class="jp-sep" aria-hidden="true">·</span>
        <a
          :href="`https://explore.nosana.com/jobs/${job}`"
          target="_blank"
          rel="noopener"
          class="jp-link"
          >Explorer ›</a
        >
      </p>
    </div>
    <div class="jp-actions">
      <button
        type="button"
        class="icon-button"
        :aria-pressed="wide"
        :title="wide ? 'Reduce panel' : 'Expand panel'"
        @click="emit('toggle-wide')"
      >
        <svg
          v-if="wide"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
        </svg>
        <svg
          v-else
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
        </svg>
      </button>
      <button
        ref="closeButton"
        type="button"
        class="icon-button"
        title="Close and disconnect"
        aria-label="Close job panel"
        @click="emit('close')"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import type { DeploymentJobItem } from "@nosana/api";
import DeploymentStatusPill from "~/components/Deployment/DeploymentStatusPill.vue";
import JobGpuName from "~/components/Deployment/JobGpuName.vue";
import { formatTimeAgo } from "~/utils/relativeTime";
import { truncateMiddle } from "~/utils/solana";

const props = defineProps<{
  panelId: string;
  job: string;
  selected: DeploymentJobItem | null;
  marketLabel: string;
  wide: boolean;
}>();

const emit = defineEmits<{
  "toggle-wide": [];
  close: [];
}>();

const closeButton = ref<HTMLButtonElement | null>(null);
const jobCopied = ref(false);
const copyJob = () => {
  navigator.clipboard?.writeText(props.job);
  jobCopied.value = true;
  setTimeout(() => (jobCopied.value = false), 1400);
};

defineExpose({
  focusClose: () => closeButton.value?.focus(),
});
</script>

<style scoped lang="scss">
.jp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1.5rem;
  padding: 1.5rem 1.75rem 0;
}
.jp-heading { min-width: 0; flex: 1; }
.jp-title-row { display: flex; align-items: center; gap: 0.9rem; flex-wrap: wrap; }
.jp-title {
  margin: 0; font-size: 1.5rem; font-weight: 600; letter-spacing: -0.02em;
  line-height: 1.1; color: $text;
}
.jp-meta {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem;
  margin: 0.5rem 0 0; font-size: 0.78rem; color: $text-muted;
  .is-family-monospace { word-break: break-all; }
}
.jp-sep { color: $text-muted; }
.copy-btn {
  display: inline-grid; place-items: center; width: 22px; height: 22px;
  border-radius: 6px; border: 0; background: transparent; color: $text-muted;
  cursor: pointer; transition: background 0.15s ease, color 0.15s ease;
  svg { width: 12px; height: 12px; }
  &:hover { background: $surface-hover; color: $text; }
  &.is-copied { color: $secondary; }
}
.jp-link { font-weight: 500; text-decoration: none; &:hover { text-decoration: underline; } }
.jp-actions { flex: none; display: flex; gap: 0.4rem; }
html.dark-mode {
  .jp-title { color: $white; }
  .jp-meta { color: $grey-light; }
  .jp-sep { color: rgba($white, 0.25); }
  .copy-btn:hover { background: rgba($white, 0.08); color: $white; }
}
@include touch {
  .jp-head { padding: 1rem 1rem 0; }
  .jp-title { font-size: 1.25rem; }
}
</style>
