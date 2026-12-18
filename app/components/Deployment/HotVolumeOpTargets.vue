<template>
  <div class="hv-ops">
    <div class="hv-ops-head">
      <span class="hv-ops-label">Container mounts</span>
      <span class="hv-ops-hint">
        Relative paths go under
        <code class="is-family-monospace">{{ CONTAINER_VOLUMES_ROOT }}/</code>;
        start with <code class="is-family-monospace">/</code> to mount anywhere
        else, such as <code class="is-family-monospace">/home/data</code>
      </span>
    </div>

    <p v-if="!eligibleOps.length" class="hv-ops-empty">
      No container operations found in the active revision.
    </p>

    <ul v-else class="hv-ops-list">
      <li
        v-for="op in eligibleOps"
        :key="op.id"
        class="hv-op-row"
        :class="{ 'is-disabled': !op.eligible }"
      >
        <div class="hv-op-top">
          <label class="hv-op-check">
            <input
              type="checkbox"
              :checked="draftFor(op.id)?.enabled"
              :disabled="disabled || !op.eligible"
              @change="toggleOp(op.id, ($event.target as HTMLInputElement).checked)"
            />
            <span class="hv-op-id is-family-monospace">{{ op.id }}</span>
          </label>
          <span v-if="op.image" class="hv-op-image is-family-monospace">
            {{ op.image }}
          </span>
          <span v-if="!op.eligible" class="hv-op-ineligible">
            {{ op.reason }}
          </span>
        </div>

        <div
          v-if="op.eligible && draftFor(op.id)?.enabled"
          class="hv-op-config"
        >
          <div class="hv-target-wrap">
            <span
              v-if="!isAbsoluteHotVolumeTarget(draftFor(op.id)?.target ?? '')"
              class="hv-target-prefix is-family-monospace"
            >
              {{ CONTAINER_VOLUMES_ROOT }}/
            </span>
            <input
              type="text"
              class="hv-target-input is-family-monospace"
              :class="{ 'is-danger': Boolean(targetErrors[op.id]) }"
              :value="draftFor(op.id)?.target ?? ''"
              :placeholder="defaultTarget || 'volume-name'"
              :disabled="disabled"
              :aria-label="`Mount path for ${op.id}`"
              spellcheck="false"
              @input="
                updateTarget(op.id, ($event.target as HTMLInputElement).value)
              "
            />
          </div>

          <button
            type="button"
            class="hv-ro-toggle"
            :class="{ 'is-ro': draftFor(op.id)?.readonly }"
            :disabled="disabled"
            :aria-pressed="Boolean(draftFor(op.id)?.readonly)"
            @click="toggleReadonly(op.id)"
          >
            {{ draftFor(op.id)?.readonly ? "Read-only" : "Read / write" }}
          </button>
        </div>

        <p v-if="targetErrors[op.id]" class="hv-op-err" role="alert">
          {{ targetErrors[op.id] }}
        </p>
      </li>
    </ul>

    <div v-if="eligibleOps.length" class="hv-cover-note" role="note">
      <span class="hv-cover-note-icon" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        </svg>
      </span>
      <div class="hv-cover-note-text">
        <strong>Anything already at the mount path is replaced</strong>
        <span>
          While the volume is mounted, the running container sees the bucket's
          contents there instead of its own files and, unless the mount is
          read-only, anything written there goes to the bucket. The container's
          files are hidden, not deleted, and come back when you unmount.
        </span>
      </div>
    </div>

    <p v-if="opsError" class="hv-op-err mt-2" role="alert">{{ opsError }}</p>
  </div>
</template>

<script setup lang="ts">
import { isAbsoluteHotVolumeTarget } from "@nosana/kit";
import {
  CONTAINER_VOLUMES_ROOT,
  type HotVolumeEligibleOp,
  type HotVolumeOpDraft,
} from "~/utils/hotVolumes";

const props = defineProps<{
  eligibleOps: HotVolumeEligibleOp[];
  modelValue: HotVolumeOpDraft[];
  defaultTarget: string;
  targetErrors: Record<string, string>;
  opsError?: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [ops: HotVolumeOpDraft[]];
  "custom-target": [opId: string];
}>();

const draftFor = (opId: string) =>
  props.modelValue.find((item) => item.id === opId);

const patchOp = (opId: string, patch: Partial<HotVolumeOpDraft>) => {
  emit(
    "update:modelValue",
    props.modelValue.map((item) =>
      item.id === opId ? { ...item, ...patch } : item,
    ),
  );
};

const toggleOp = (opId: string, enabled: boolean) => {
  const existing = draftFor(opId);
  patchOp(opId, {
    enabled,
    target: existing?.target || props.defaultTarget,
  });
};

const updateTarget = (opId: string, target: string) => {
  emit("custom-target", opId);
  patchOp(opId, { target });
};

const toggleReadonly = (opId: string) => {
  const existing = draftFor(opId);
  patchOp(opId, { readonly: !existing?.readonly });
};
</script>

<style scoped lang="scss">
.hv-ops { display: flex; flex-direction: column; gap: 0.55rem; }
.hv-ops-head { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; }
.hv-ops-label { font-size: 0.78rem; font-weight: 600; color: $text; }
.hv-ops-hint {
  font-size: 0.75rem; color: $text-muted;
  code { padding: 1px 5px; border-radius: 5px; background: $surface-sunken; color: $text; font-size: 0.74rem; }
}
.hv-ops-empty { margin: 0; font-size: 0.82rem; color: $text-muted; }
.hv-ops-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
.hv-op-row {
  display: flex; flex-direction: column; gap: 0.55rem; padding: 0.65rem 0.8rem;
  border-radius: 10px; border: 1px solid $border-soft; background: $surface-sunken;
  &.is-disabled { opacity: 0.65; }
}
.hv-op-top { display: flex; align-items: center; flex-wrap: wrap; gap: 0.5rem; }
.hv-op-check { display: inline-flex; align-items: center; gap: 0.45rem; cursor: pointer; font-weight: 600; font-size: 0.83rem; color: $text; }
.hv-op-image { font-size: 0.74rem; color: $text-muted; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.hv-op-ineligible { font-size: 0.74rem; color: #b7791f; }
.hv-op-config { display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap; }
.hv-target-wrap {
  flex: 1; min-width: 220px; display: flex; align-items: stretch;
  border: 1px solid $border-soft; border-radius: $input-radius; background: $white; overflow: hidden;
  &:focus-within { border-color: $secondary; box-shadow: 0 0 0 3px rgba($secondary, 0.16); }
}
.hv-target-prefix {
  display: inline-flex; align-items: center; padding: 0 0.55rem;
  background: $surface-sunken; border-right: 1px solid $border-soft; font-size: 0.76rem; color: $text-muted; white-space: nowrap;
}
.hv-target-input {
  flex: 1; min-width: 90px; border: 0; outline: 0; padding: 0.42rem 0.6rem;
  background: transparent; color: $text; font-size: 0.82rem;
  &.is-danger { color: $danger; }
}
.hv-ro-toggle {
  flex: none; padding: 5px 10px; border-radius: 8px; border: 1px solid rgba($secondary, 0.4);
  background: rgba($secondary, 0.12); color: $secondary-text; font-family: inherit;
  font-size: 0.76rem; font-weight: 600; cursor: pointer;
  &.is-ro { border-color: $border-soft; background: $white; color: $text-muted; }
  &:disabled { opacity: 0.55; cursor: default; }
}
.hv-op-err { margin: 0; font-size: 0.76rem; color: $danger; }
.hv-cover-note {
  display: flex; align-items: flex-start; gap: 0.65rem; padding: 0.65rem 0.8rem;
  border-radius: 10px; border: 1px solid rgba(#ffb547, 0.5);
  background: linear-gradient(90deg, rgba(#ffb547, 0.14), rgba(#ffb547, 0.04) 60%);
}
.hv-cover-note-icon {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; border-radius: 50%; color: #b7791f; background: rgba(#ffb547, 0.18);
  svg { width: 15px; height: 15px; }
}
.hv-cover-note-text {
  display: flex; flex-direction: column; gap: 0.15rem; min-width: 0;
  strong { font-size: 0.8rem; color: $text; }
  span { font-size: 0.75rem; color: $text-muted; }
}
html.dark-mode {
  .hv-ops-label, .hv-op-check { color: $white; }
  .hv-ops-hint { color: #8a948a; code { background: rgba($white, 0.08); color: #e8f0e8; } }
  .hv-op-row { background: rgba($white, 0.04); border-color: rgba($white, 0.1); }
  .hv-op-image { color: #8a948a; }
  .hv-op-ineligible { color: #f6c453; }
  .hv-cover-note-icon { color: #f6c453; }
  .hv-cover-note-text { strong { color: $white; } span { color: #b4beb4; } }
  .hv-target-wrap { background: rgba($white, 0.05); border-color: rgba($white, 0.12); }
  .hv-target-prefix { background: rgba($white, 0.05); border-color: rgba($white, 0.1); color: #8a948a; }
  .hv-target-input { color: $white; }
  .hv-ro-toggle { background: rgba($secondary, 0.16); color: $secondary; &.is-ro { background: rgba($white, 0.06); border-color: rgba($white, 0.12); color: #b4beb4; } }
}
</style>
