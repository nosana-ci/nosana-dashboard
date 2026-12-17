<template>
  <div class="jrow-actions">
    <button
      v-if="canAccess"
      type="button"
      class="button is-small is-quiet"
      :title="`Open SSH access for job ${jobId}`"
      :aria-label="`Open SSH access for job ${jobId}`"
      @click="emit('openSsh')"
    >
      <span class="icon is-small"><TerminalIcon aria-hidden="true" /></span>
      <span class="is-hidden-mobile">SSH</span>
    </button>
    <button
      v-if="canAccess"
      type="button"
      class="button is-small is-quiet"
      :title="`Browse container files for job ${jobId}`"
      :aria-label="`Browse container files for job ${jobId}`"
      @click="emit('openFiles')"
    >
      <span class="icon is-small">
        <!-- stroke-width 2 to match terminal.svg -->
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path
            d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"
          />
        </svg>
      </span>
      <span class="is-hidden-mobile">Files</span>
    </button>
    <!-- A queued job has produced no logs yet -->
    <button
      v-if="canViewLogs"
      type="button"
      class="button is-small is-quiet"
      :title="`Show logs for job ${jobId}`"
      :aria-label="`Show logs for job ${jobId}`"
      @click="emit('viewLogs')"
    >
      <span class="icon is-small">
        <!-- stroke-width 2 to match terminal.svg; a thinner stroke
             anti-aliases to a paler green at this size. -->
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 6h16M4 12h10M4 18h13" />
        </svg>
      </span>
      <span class="is-hidden-mobile">Logs</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import TerminalIcon from "@/assets/img/icons/terminal.svg?component";

defineProps<{
  jobId: string;
  canAccess: boolean;
  canViewLogs: boolean;
}>();

const emit = defineEmits<{
  openSsh: [];
  openFiles: [];
  viewLogs: [];
}>();
</script>

<style lang="scss" scoped>
/* Only the buttons lift above the stretched link; the duration, the wait note
   and the chevron stay part of the row's own click target. */
.jrow-actions {
  position: relative;
  z-index: 1;
  display: flex;
  gap: 0.4rem;

  /* A queued job has no actions; don't leave its gap behind. */
  &:empty {
    display: none;
  }
}

/* Row actions: matched quiet pills until hovered so they don't compete with
   the job id in a dense table. */
.jrow-actions .button.is-quiet {
  height: 28px;
  padding: 0 0.65rem;
  border-radius: 999px;
  border-color: $grey-lightest;
  color: $grey-dark;
  font-size: 0.72rem;
  font-weight: 600;

  /* Green at rest: the icon carries the colour in an otherwise monochrome row,
     and hover shifts the pill around it. */
  .icon {
    color: $secondary;
    /* Bulma pulls the leading icon outward; a pill wants it inset. */
    margin-inline: 0 0.3rem;

    svg {
      width: 13px;
      height: 13px;
    }
  }

  &:hover,
  &:focus-visible {
    border-color: rgba($secondary, 0.55);
    background: rgba($secondary, 0.08);
    color: $text;
  }
}

html.dark-mode .jrow-actions .button.is-quiet {
  border-color: rgba($white, 0.12);
  color: $grey-light;

  &:hover,
  &:focus-visible {
    border-color: rgba($secondary, 0.45);
    background: rgba($secondary, 0.12);
    color: $white;
  }
}
</style>
