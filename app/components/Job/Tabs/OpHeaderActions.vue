<template>
  <div v-if="canBrowseFiles || showLifecycle" class="cc-actions" @click.stop>
    <button
      v-if="canBrowseFiles"
      type="button"
      class="button is-small cc-btn"
      title="Browse container files"
      @click="emit('open-files')"
    >
      <span class="icon is-small">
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
      <span>Files</span>
    </button>
    <template v-if="showLifecycle">
      <button
        type="button"
        class="button is-small cc-btn"
        :disabled="!canStop || loading"
        :class="{ 'is-loading': loading }"
        title="Stop operation"
        @click="emit('stop')"
      >
        <span class="icon is-small"><SquareIcon /></span>
        <span>Stop</span>
      </button>
      <button
        type="button"
        class="button is-small cc-btn"
        :disabled="!canRestart || loading"
        :class="{ 'is-loading': loading }"
        title="Restart operation"
        @click="emit('restart')"
      >
        <span class="icon is-small"><RefreshIcon /></span>
        <span>Restart</span>
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import RefreshIcon from "@/assets/img/icons/refresh.svg?component";
import SquareIcon from "@/assets/img/icons/square.svg?component";

defineProps<{
  canBrowseFiles: boolean;
  showLifecycle: boolean;
  canStop: boolean;
  canRestart: boolean;
  loading: boolean;
}>();

const emit = defineEmits<{
  "open-files": [];
  stop: [];
  restart: [];
}>();
</script>

<style lang="scss" scoped>
.cc-actions {
  display: inline-flex;
  gap: 0.4rem;
  flex: none;
}

.cc-btn.button {
  font-family: $title-family;
  font-weight: 500;
  border-radius: 8px;
  border-color: $border-soft;

  &:hover:not([disabled]) {
    background-color: $surface-hover;
    border-color: $border-strong;
  }

  .icon svg {
    width: 14px;
    height: 14px;
  }
}

html.dark-mode .cc-btn.button {
  background-color: rgba($white, 0.06);
  border-color: rgba($white, 0.1);
  color: $white;

  &:hover:not([disabled]) {
    background-color: rgba($white, 0.1);
    border-color: rgba($white, 0.2);
  }
}
</style>
