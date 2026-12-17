<template>
  <div class="cors-card" role="alert">
    <div class="cors-head">
      <div>
        <h3 class="cors-title">Enable CORS on this bucket to browse in-browser</h3>
        <p class="cors-sub">
          Your browser blocked the direct request to
          <code class="is-family-monospace">{{ bucket }}</code>. Add this CORS
          rule in your {{ providerLabel }} bucket settings, then retry.
        </p>
      </div>
      <div class="cors-actions">
        <button type="button" class="button is-small" @click="copySnippet">
          {{ copied ? "Copied JSON" : "Copy CORS JSON" }}
        </button>
        <button
          type="button"
          class="button is-small is-success"
          @click="emit('retry')"
        >
          Retry
        </button>
      </div>
    </div>
    <pre class="cors-code is-family-monospace">{{ snippet }}</pre>
  </div>
</template>

<script setup lang="ts">
import type { S3Provider } from "~/utils/deployVolumes";
import { s3ProviderLabel } from "~/utils/deploymentVolumeView";
import {
  DEFAULT_CORS_ORIGIN,
  buildCorsSnippet,
} from "~/utils/s3BucketConfig";

const props = defineProps<{
  bucket: string;
  provider: S3Provider;
}>();

const emit = defineEmits<{ retry: [] }>();

const origin = computed(() =>
  typeof window !== "undefined" ? window.location.origin : DEFAULT_CORS_ORIGIN,
);
const providerLabel = computed(() => s3ProviderLabel(props.provider));
const snippet = computed(() => buildCorsSnippet(origin.value));

const copied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | null = null;
const copySnippet = async () => {
  if (!navigator.clipboard?.writeText) return;
  try {
    await navigator.clipboard.writeText(snippet.value);
    copied.value = true;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
    }, 1600);
  } catch {
    copied.value = false;
  }
};
onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<style scoped lang="scss">
.cors-card {
  @include soft-panel;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}
.cors-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.cors-title {
  margin: 0;
  font-family: $title-family;
  font-size: 1rem;
  font-weight: 600;
  color: $text;
}
.cors-sub {
  margin: 0.35rem 0 0;
  font-size: 0.85rem;
  line-height: 1.5;
  color: $text-muted;
  code { padding: 1px 6px; border-radius: 5px; background: $surface-sunken; color: $text; font-size: 0.8rem; }
}
.cors-actions {
  display: flex;
  gap: 0.5rem;
  flex: none;
}
.cors-code {
  margin: 0;
  padding: 0.9rem 1rem;
  border-radius: 10px;
  background: $surface-sunken;
  border: 1px solid $border-soft;
  font-size: 0.78rem;
  line-height: 1.5;
  color: $text;
  overflow-x: auto;
}
html.dark-mode {
  .cors-title, .cors-code { color: $white; }
  .cors-sub { color: #8a948a; code { background: rgba($white, 0.08); color: #e8f0e8; } }
  .cors-code {
    background: rgba($white, 0.04);
    border-color: rgba($white, 0.1);
  }
}
</style>
