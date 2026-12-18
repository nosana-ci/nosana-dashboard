<template>
  <article class="vol-card">
    <header class="vol-card-head">
      <span class="vol-icon is-s3" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
        </svg>
      </span>

      <div class="vol-title-block">
        <div class="vol-title-row">
          <h3 class="vol-name is-family-monospace">{{ volume.name }}</h3>
          <span class="vol-badge is-s3">Persistent · S3</span>
          <span v-if="volume.s3" class="vol-provider">
            {{ s3ProviderLabel(volume.s3.provider) }}
          </span>
        </div>
        <p class="vol-sub">
          Persists across restarts and syncs across replicas.
        </p>
      </div>

      <button
        v-if="canBrowse"
        type="button"
        class="vol-browse-btn"
        :disabled="unmounting"
        @click="emit('browse')"
      >
        Browse files
      </button>
    </header>

    <div v-if="volume.s3" class="vol-meta">
      <dl class="vol-meta-row">
        <div class="vol-meta-item">
          <dt>Bucket</dt>
          <dd class="is-family-monospace">{{ volume.s3.bucket || "—" }}</dd>
        </div>

        <div v-if="volume.s3.url" class="vol-meta-item">
          <dt>Endpoint</dt>
          <dd class="is-family-monospace">{{ volume.s3.url }}</dd>
        </div>

        <div v-if="volume.s3.region" class="vol-meta-item is-compact">
          <dt>Region</dt>
          <dd class="is-family-monospace">{{ volume.s3.region }}</dd>
        </div>
      </dl>

      <dl v-if="hasCredentials" class="vol-meta-row is-creds">
        <div class="vol-meta-item">
          <dt>Access Key ID</dt>
          <dd class="is-family-monospace">
            {{
              revealed
                ? volume.s3.accessKeyId || "Not set"
                : maskCredential(volume.s3.accessKeyId)
            }}
          </dd>
        </div>

        <div class="vol-meta-item">
          <dt>Secret Access Key</dt>
          <dd class="is-family-monospace">
            <span>{{
              revealed
                ? volume.s3.secretAccessKey || "Not set"
                : volume.s3.secretAccessKey
                  ? "••••••••••••"
                  : "Not set"
            }}</span>
            <button
              type="button"
              class="vol-inline-btn"
              @click="revealed = !revealed"
            >
              {{ revealed ? "Hide" : "Reveal" }}
            </button>
          </dd>
        </div>
      </dl>
    </div>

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
          <span class="vol-mount-mode" :class="{ 'is-ro': mount.readonly }">
            {{ mount.readonly ? "Read-only" : "Read / write" }}
          </span>

          <div
            v-if="canUnmount && unmountableOps?.includes(mount.opId)"
            class="vol-mount-actions ml-auto"
          >
            <button
              v-if="confirmMountKey !== mountKey(mount, idx)"
              type="button"
              class="vol-unmount-btn"
              :disabled="unmounting"
              @click="confirmMountKey = mountKey(mount, idx)"
            >
              Unmount
            </button>
            <template v-else>
              <button
                type="button"
                class="vol-unmount-btn is-confirm"
                :disabled="unmounting"
                @click="emit('unmount', mount)"
              >
                {{ unmounting ? "Unmounting…" : "Confirm" }}
              </button>
              <button
                type="button"
                class="vol-inline-btn"
                :disabled="unmounting"
                @click="confirmMountKey = ''"
              >
                Cancel
              </button>
            </template>
          </div>
        </li>
      </ul>
      <div v-else class="vol-mounts-empty">
        <p>Not mounted by any container of the active revision.</p>
        <div v-if="canUnmount" class="vol-mount-actions">
          <button
            v-if="!confirmDetach"
            type="button"
            class="vol-unmount-btn"
            :disabled="unmounting"
            @click="confirmDetach = true"
          >
            Detach
          </button>
          <template v-else>
            <button
              type="button"
              class="vol-unmount-btn is-confirm"
              :disabled="unmounting"
              @click="emit('detach')"
            >
              {{ unmounting ? "Detaching…" : "Confirm" }}
            </button>
            <button
              type="button"
              class="vol-inline-btn"
              :disabled="unmounting"
              @click="confirmDetach = false"
            >
              Cancel
            </button>
          </template>
        </div>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { S3VolumeForm, VolumeMount } from "~/utils/deployVolumes";
import { maskCredential, s3ProviderLabel } from "~/utils/deploymentVolumeView";

export interface VolumeCardData {
  id: string;
  name: string;
  s3?: S3VolumeForm;
  mounts: VolumeMount[];
}

const props = defineProps<{
  volume: VolumeCardData;
  canBrowse?: boolean;
  canUnmount?: boolean;
  /** Ops whose mount can be undone here: those the volume was attached to, not the job definition's own. */
  unmountableOps?: readonly string[];
  unmounting?: boolean;
}>();

const emit = defineEmits<{
  browse: [];
  unmount: [mount: VolumeMount];
  detach: [];
}>();

const revealed = ref(false);
const confirmMountKey = ref("");
const confirmDetach = ref(false);

const mountKey = (mount: VolumeMount, idx: number) =>
  `${mount.opId}:${mount.dest}:${idx}`;

const hasCredentials = computed(() =>
  Boolean(props.volume.s3?.accessKeyId || props.volume.s3?.secretAccessKey),
);

watch(
  () => props.unmounting,
  (active, wasActive) => {
    if (wasActive && !active) {
      confirmMountKey.value = "";
      confirmDetach.value = false;
    }
  },
);
</script>

<style scoped lang="scss">
.vol-card { @include soft-panel; padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; }
.vol-card-head { display: flex; align-items: flex-start; gap: 0.9rem; flex-wrap: wrap; }
.vol-icon {
  flex: none; display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 10px;
  svg { width: 20px; height: 20px; }
  &.is-s3 { color: $secondary-text; background: rgba($secondary, 0.12); }
}
.vol-title-block { min-width: 0; flex: 1; }
.vol-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.vol-name { margin: 0; font-size: 0.98rem; font-weight: 600; color: $text; }
.vol-sub { margin: 4px 0 0; font-size: 0.83rem; color: $text-muted; }
.vol-badge, .vol-provider { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
.vol-badge.is-s3 { background: rgba($secondary, 0.14); color: $secondary-text; }
.vol-provider { background: $surface-track; color: $text-muted; }
.vol-meta { display: flex; flex-direction: column; gap: 0.85rem; padding: 0.9rem 1rem; border-radius: 10px; background: $surface-sunken; }
.vol-meta-row {
  display: flex; flex-wrap: wrap; gap: 0.85rem 1.5rem; margin: 0;
  &.is-creds { padding-top: 0.75rem; border-top: 1px solid $border-soft; }
}
.vol-meta-item {
  flex: 1 1 220px; min-width: 0;
  &.is-compact { flex: 0 1 140px; }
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
.vol-mount-actions { display: flex; align-items: center; gap: 0.35rem; }
.vol-mounts-empty {
  display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; font-size: 0.85rem; color: $text-muted;
  p { margin: 0; }
}
.vol-inline-btn {
  padding: 2px 8px; border-radius: 6px; border: 1px solid $border-soft; background: $white; color: $text-muted;
  font-family: $family-sans-serif; font-size: 11px; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { border-color: $secondary; color: $text; }
}
.vol-unmount-btn {
  padding: 2px 8px; border-radius: 6px; border: 1px solid $border-soft; background: $white;
  color: $text-muted; font-family: $family-sans-serif; font-size: 11px; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { border-color: rgba(214, 69, 69, 0.45); color: #d64545; background: rgba(214, 69, 69, 0.06); }
  &.is-confirm { background: #d64545; border-color: #d64545; color: $white; &:hover:not(:disabled) { background: #be3939; color: $white; } }
  &:disabled { opacity: 0.55; cursor: default; }
}
.vol-browse-btn {
  flex: none; padding: 6px 12px; border-radius: 8px; border: 1px solid rgba($secondary, 0.45);
  background: rgba($secondary, 0.12); color: $secondary-text; font-family: $title-family;
  font-size: 0.8rem; font-weight: 600; cursor: pointer; transition: background-color 0.15s ease, border-color 0.15s ease;
  &:hover:not(:disabled) { background: rgba($secondary, 0.2); border-color: $secondary; }
  &:disabled { opacity: 0.55; cursor: default; }
}
html.dark-mode {
  .vol-name, .vol-mount-op, .vol-meta-item dd { color: $white; }
  .vol-sub, .vol-meta-item dt, .vol-mounts-heading, .vol-mounts-empty { color: #8a948a; }
  .vol-provider, .vol-mount-mode.is-ro { background: rgba($white, 0.08); color: #b4beb4; }
  .vol-icon.is-s3, .vol-badge.is-s3, .vol-mount-mode:not(.is-ro) { background: rgba($secondary, 0.14); color: $secondary; }
  .vol-meta, .vol-mount-row { background: rgba($white, 0.04); }
  .vol-meta-row.is-creds, .vol-mounts { border-top-color: rgba($white, 0.08); }
  .vol-mount-dest, .vol-inline-btn, .vol-unmount-btn { background: rgba($white, 0.06); border-color: rgba($white, 0.12); color: #e8f0e8; }
  .vol-inline-btn:hover:not(:disabled) { border-color: $secondary; color: $white; }
  .vol-unmount-btn { &:hover:not(:disabled) { color: #ff7b7b; border-color: rgba(255, 123, 123, 0.4); background: rgba(255, 123, 123, 0.12); } &.is-confirm { background: #d64545; border-color: #d64545; color: $white; } }
  .vol-browse-btn { background: rgba($secondary, 0.14); border-color: rgba($secondary, 0.4); color: $secondary; &:hover:not(:disabled) { background: rgba($secondary, 0.22); border-color: $secondary; } }
}
</style>
