<template>
  <div class="vp-toolbar">
    <slot name="leading">
      <nav class="vp-crumbs" aria-label="Folder path">
        <button
          type="button"
          class="vp-crumb"
          @click="emit('navigate', rootPath ?? '')"
        >
          {{ bucketRootLabel }}
        </button>
        <template v-for="(crumb, idx) in breadcrumbs" :key="crumb.prefix">
          <span
            v-if="idx > 0 || bucketRootLabel !== '/'"
            class="vp-crumb-sep"
            aria-hidden="true"
          >/</span>
          <button
            type="button"
            class="vp-crumb"
            @click="emit('navigate', crumb.prefix)"
          >
            {{ crumb.label }}
          </button>
        </template>
      </nav>
    </slot>

    <div class="vp-tools">
      <input
        :value="search"
        type="search"
        class="vp-search"
        placeholder="Filter files…"
        aria-label="Filter files in current folder"
        @input="emit('update:search', ($event.target as HTMLInputElement).value)"
      />
      <button
        type="button"
        class="vp-tool-btn"
        :disabled="loading"
        @click="emit('refresh')"
      >
        Refresh
      </button>
      <button
        type="button"
        class="vp-tool-btn"
        :disabled="readOnly"
        :title="readOnly ? 'Read-only mount' : undefined"
        @click="showNewFolder = !showNewFolder"
      >
        New folder
      </button>
      <button
        type="button"
        class="vp-tool-btn is-primary"
        :disabled="uploading || readOnly"
        :title="readOnly ? 'Read-only mount' : undefined"
        @click="fileInput?.click()"
      >
        {{ uploading ? "Uploading…" : "Upload" }}
      </button>
      <input
        ref="fileInput"
        type="file"
        multiple
        class="is-hidden"
        @change="handleFileInput"
      />
    </div>
  </div>

  <form
    v-if="showNewFolder && !readOnly"
    class="vp-new-folder"
    @submit.prevent="submitNewFolder"
  >
    <input
      v-model="newFolderName"
      type="text"
      class="vp-search is-grow"
      placeholder="Folder name (e.g. checkpoints)"
      aria-label="New folder name"
      @keydown.esc.stop="showNewFolder = false"
    />
    <button
      type="submit"
      class="vp-tool-btn is-primary"
      :disabled="!newFolderName.trim() || creatingFolder"
    >
      {{ creatingFolder ? "Creating…" : "Create" }}
    </button>
    <button
      type="button"
      class="vp-tool-btn"
      @click="showNewFolder = false"
    >
      Cancel
    </button>
  </form>
</template>

<script setup lang="ts">
import type { BreadcrumbItem } from "~/utils/s3BucketConfig";

const props = defineProps<{
  bucketRootLabel: string;
  rootPath?: string;
  resetKey?: string;
  breadcrumbs: BreadcrumbItem[];
  search: string;
  loading: boolean;
  uploading: boolean;
  creatingFolder: boolean;
  readOnly?: boolean;
  createFolder: (name: string) => Promise<boolean>;
}>();

const emit = defineEmits<{
  navigate: [prefix: string];
  "update:search": [value: string];
  refresh: [];
  upload: [files: File[]];
}>();

const showNewFolder = ref(false);
const newFolderName = ref("");
const fileInput = ref<HTMLInputElement | null>(null);

const handleFileInput = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = "";
  if (files.length) emit("upload", files);
};

const submitNewFolder = async () => {
  if (await props.createFolder(newFolderName.value)) {
    newFolderName.value = "";
    showNewFolder.value = false;
  }
};

watch(
  () => [props.bucketRootLabel, props.resetKey],
  () => {
    showNewFolder.value = false;
    newFolderName.value = "";
  },
);
</script>

<style scoped lang="scss">
.vp-toolbar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.65rem; }
.vp-crumbs { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; font-size: 0.82rem; }
.vp-crumb { border: 0; background: transparent; padding: 3px 6px; border-radius: 6px; color: $text-muted; font-family: $family-monospace; font-weight: 600; cursor: pointer; &:last-child { color: $text; } &:hover { background: $surface-hover; color: $text; } }
.vp-crumb-sep { color: $text-muted; opacity: 0.6; }
.vp-tools { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
.vp-search { height: 30px; padding: 0 0.65rem; border-radius: 8px; border: 1px solid $border-soft; background: transparent; color: $text; font-size: 0.8rem; &.is-grow { flex: 1; min-width: 180px; } }
.vp-tool-btn {
  height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid $border-soft; background: transparent; color: $text;
  font-family: inherit; font-size: 0.78rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { border-color: $secondary; }
  &:disabled { opacity: 0.55; cursor: default; }
  &.is-primary { background: rgba($secondary, 0.14); border-color: rgba($secondary, 0.45); color: $secondary-text; }
}
.vp-new-folder { display: flex; align-items: center; gap: 0.5rem; }
html.dark-mode {
  .vp-crumb { color: #8a948a; &:last-child { color: $white; } &:hover { background: rgba($white, 0.05); color: $white; } }
  .vp-search, .vp-tool-btn { background: rgba($white, 0.04); border-color: rgba($white, 0.12); color: #e8f0e8; }
  .vp-tool-btn.is-primary { background: rgba($secondary, 0.16); border-color: rgba($secondary, 0.4); color: $secondary; }
}
</style>
