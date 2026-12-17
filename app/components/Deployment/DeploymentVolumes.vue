<template>
  <section class="dep-volumes" aria-labelledby="dep-volumes-heading">
    <div class="volumes-head">
      <h2 id="dep-volumes-heading" class="title is-5 mb-0">
        Volumes
        <span class="vol-count-chip ml-2">{{ volumes.length }}</span>
      </h2>
    </div>

    <p v-if="hasS3 && confidential" class="volumes-privacy" role="note">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <span>
        <strong>Private delivery active.</strong> S3 credentials are delivered
        directly to nodes and never pinned to IPFS.
      </span>
    </p>

    <div class="volumes-list">
      <article v-for="volume in volumes" :key="volume.id" class="vol-card">
        <header class="vol-card-head">
          <span
            class="vol-icon"
            :class="volume.kind === 's3' ? 'is-s3' : 'is-local'"
            aria-hidden="true"
          >
            <svg
              v-if="volume.kind === 's3'"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"
              />
            </svg>
            <svg
              v-else
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M22 12H2" />
              <path
                d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
              />
              <line x1="6" x2="6.01" y1="16" y2="16" />
              <line x1="10" x2="10.01" y1="16" y2="16" />
            </svg>
          </span>

          <div class="vol-title-block">
            <div class="vol-title-row">
              <h3 class="vol-name is-family-monospace">{{ volume.name }}</h3>
              <span
                class="vol-badge"
                :class="volume.kind === 's3' ? 'is-s3' : 'is-local'"
              >
                {{ volume.kind === "s3" ? "Persistent · S3" : "Local" }}
              </span>
              <span v-if="volume.kind === 's3'" class="vol-provider">
                {{ s3ProviderLabel(volume.s3.provider) }}
              </span>
            </div>
            <p class="vol-sub">
              {{
                volume.kind === "s3"
                  ? "Persists across restarts and syncs across replicas."
                  : "Shared across containers on the same node for the lifetime of a job."
              }}
            </p>
          </div>

          <button
            v-if="volume.kind === 's3'"
            type="button"
            class="vol-browse-btn"
            @click="emit('browse', volume)"
          >
            Browse files
          </button>
        </header>

        <dl v-if="volume.kind === 's3'" class="vol-meta">
          <div class="vol-meta-item">
            <dt>Bucket</dt>
            <dd class="is-family-monospace">
              <span>{{ volume.s3.bucket || "—" }}</span>
              <button
                v-if="volume.s3.bucket"
                type="button"
                class="vol-inline-btn"
                @click="copyValue(`${volume.id}:bucket`, volume.s3.bucket)"
              >
                {{ copiedKey === `${volume.id}:bucket` ? "Copied" : "Copy" }}
              </button>
            </dd>
          </div>

          <div v-if="volume.s3.url" class="vol-meta-item">
            <dt>Endpoint</dt>
            <dd class="is-family-monospace">{{ volume.s3.url }}</dd>
          </div>

          <div v-if="volume.s3.region" class="vol-meta-item">
            <dt>Region</dt>
            <dd class="is-family-monospace">{{ volume.s3.region }}</dd>
          </div>

          <div class="vol-meta-item">
            <dt>Access Key ID</dt>
            <dd class="is-family-monospace">
              {{
                isRevealed(volume.id)
                  ? volume.s3.accessKeyId || "Not set"
                  : maskCredential(volume.s3.accessKeyId)
              }}
            </dd>
          </div>

          <div class="vol-meta-item">
            <dt>Secret Access Key</dt>
            <dd class="is-family-monospace">
              <span>{{
                isRevealed(volume.id)
                  ? volume.s3.secretAccessKey || "Not set"
                  : volume.s3.secretAccessKey
                    ? "••••••••••••"
                    : "Not set"
              }}</span>
              <button
                v-if="volume.s3.accessKeyId || volume.s3.secretAccessKey"
                type="button"
                class="vol-inline-btn"
                @click="toggleReveal(volume.id)"
              >
                {{ isRevealed(volume.id) ? "Hide" : "Reveal" }}
              </button>
            </dd>
          </div>
        </dl>

        <div class="vol-mounts">
          <p class="vol-mounts-heading">Container mounts</p>
          <ul v-if="volume.mounts.length" class="vol-mount-list">
            <li
              v-for="(mount, idx) in volume.mounts"
              :key="`${volume.id}-${mount.opId}-${mount.dest}-${idx}`"
              class="vol-mount-row"
            >
              <span class="vol-mount-op">{{ mount.opId || "Container" }}</span>
              <code class="vol-mount-dest">{{ mount.dest }}</code>
              <span
                class="vol-mount-mode"
                :class="{ 'is-ro': mount.readonly }"
              >
                {{ mount.readonly ? "Read-only" : "Read / write" }}
              </span>
              <button
                type="button"
                class="vol-inline-btn ml-auto"
                @click="copyValue(`${volume.id}:mount:${idx}`, mount.dest)"
              >
                {{
                  copiedKey === `${volume.id}:mount:${idx}` ? "Copied" : "Copy"
                }}
              </button>
            </li>
          </ul>
          <p v-else class="vol-mounts-empty">
            Declared in the job definition, not mounted by any container.
          </p>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { DeployVolume } from "~/utils/deployVolumes";
import {
  maskCredential,
  s3ProviderLabel,
} from "~/utils/deploymentVolumeView";

const props = defineProps<{
  volumes: DeployVolume[];
  confidential: boolean;
}>();

const emit = defineEmits<{
  browse: [volume: DeployVolume];
}>();

const hasS3 = computed(() => props.volumes.some((v) => v.kind === "s3"));

const revealedIds = ref<Record<string, boolean>>({});
const isRevealed = (id: string) => Boolean(revealedIds.value[id]);
const toggleReveal = (id: string) => {
  revealedIds.value = {
    ...revealedIds.value,
    [id]: !revealedIds.value[id],
  };
};

const copiedKey = ref("");
let copyTimer: ReturnType<typeof setTimeout> | null = null;
const copyValue = async (key: string, value: string) => {
  if (!navigator.clipboard?.writeText) return;
  try {
    await navigator.clipboard.writeText(value);
    copiedKey.value = key;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = "";
    }, 1500);
  } catch {
    copiedKey.value = "";
  }
};

onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<style lang="scss" scoped>
.dep-volumes { display: flex; flex-direction: column; gap: 1rem; }
.volumes-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.vol-count-chip { display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; background: $surface-track; color: $text-muted; }
.volumes-privacy {
  display: flex; align-items: flex-start; gap: 0.65rem; margin: 0; padding: 0.75rem 0.95rem;
  border-radius: 10px; border: 1px solid rgba($secondary, 0.35); background: rgba($secondary, 0.06);
  font-size: 0.85rem; line-height: 1.5; color: $text;
  svg { flex: none; width: 16px; height: 16px; margin-top: 2px; color: $secondary-text; }
}
.volumes-list { display: flex; flex-direction: column; gap: 1rem; }
.vol-card { @include soft-panel; padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; }
.vol-card-head { display: flex; align-items: flex-start; gap: 0.9rem; }
.vol-icon {
  flex: none; display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 10px;
  svg { width: 20px; height: 20px; }
  &.is-s3 { color: $secondary-text; background: rgba($secondary, 0.12); }
  &.is-local { color: $text-muted; background: $surface-track; }
}
.vol-title-block { min-width: 0; flex: 1; }
.vol-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.vol-name { margin: 0; font-size: 0.98rem; font-weight: 600; color: $text; }
.vol-sub { margin: 4px 0 0; font-size: 0.83rem; color: $text-muted; }
.vol-badge, .vol-provider { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
.vol-badge.is-s3 { background: rgba($secondary, 0.14); color: $secondary-text; }
.vol-badge.is-local, .vol-provider { background: $surface-track; color: $text-muted; }
.vol-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem 1.25rem; margin: 0; padding: 0.9rem 1rem; border-radius: 10px; background: $surface-sunken; }
.vol-meta-item {
  min-width: 0;
  dt { font-size: 11.5px; color: $text-muted; margin-bottom: 3px; }
  dd { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 0.85rem; color: $text; word-break: break-all; }
}
.vol-mounts { border-top: 1px solid $border-soft; padding-top: 0.9rem; }
.vol-mounts-heading { margin: 0 0 0.55rem; font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: $text-muted; }
.vol-mount-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.45rem; }
.vol-mount-row { display: flex; align-items: center; flex-wrap: wrap; gap: 0.6rem; padding: 0.5rem 0.75rem; border-radius: 8px; background: $surface-sunken; font-size: 0.85rem; }
.vol-mount-op { font-weight: 600; color: $text; }
.vol-mount-dest { padding: 2px 7px; border-radius: 6px; background: $white; border: 1px solid $border-soft; font-size: 0.82rem; color: $text; }
.vol-mount-mode { padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; background: rgba($secondary, 0.12); color: $secondary-text; &.is-ro { background: $surface-track; color: $text-muted; } }
.vol-mounts-empty { margin: 0; font-size: 0.85rem; color: $text-muted; }
.vol-inline-btn {
  padding: 2px 8px; border-radius: 6px; border: 1px solid $border-soft; background: $white; color: $text-muted;
  font-family: $family-sans-serif; font-size: 11px; font-weight: 600; cursor: pointer;
  &:hover { border-color: $secondary; color: $text; }
}
.vol-browse-btn {
  flex: none; padding: 6px 12px; border-radius: 8px; border: 1px solid rgba($secondary, 0.45);
  background: rgba($secondary, 0.12); color: $secondary-text; font-family: $title-family;
  font-size: 0.8rem; font-weight: 600; cursor: pointer; transition: background-color 0.15s ease, border-color 0.15s ease;
  &:hover { background: rgba($secondary, 0.2); border-color: $secondary; }
}
html.dark-mode {
  .vol-name, .vol-mount-op, .vol-meta-item dd { color: $white; }
  .vol-sub, .vol-meta-item dt, .vol-mounts-heading, .vol-mounts-empty { color: #8a948a; }
  .vol-count-chip, .vol-icon.is-local, .vol-badge.is-local, .vol-provider, .vol-mount-mode.is-ro {
    background: rgba($white, 0.08);
    color: #b4beb4;
  }
  .vol-icon.is-s3, .vol-badge.is-s3, .vol-mount-mode:not(.is-ro) {
    background: rgba($secondary, 0.14);
    color: $secondary;
  }
  .volumes-privacy {
    color: #d7e0d7;
    background: rgba($secondary, 0.08);
    border-color: rgba($secondary, 0.3);
    svg { color: $secondary; }
  }
  .vol-meta, .vol-mount-row { background: rgba($white, 0.04); }
  .vol-mounts { border-top-color: rgba($white, 0.08); }
  .vol-mount-dest, .vol-inline-btn {
    background: rgba($white, 0.06);
    border-color: rgba($white, 0.12);
    color: #e8f0e8;
  }
  .vol-inline-btn:hover { border-color: $secondary; color: $white; }
  .vol-browse-btn {
    background: rgba($secondary, 0.14);
    border-color: rgba($secondary, 0.4);
    color: $secondary;
    &:hover { background: rgba($secondary, 0.22); border-color: $secondary; }
  }
}
</style>
