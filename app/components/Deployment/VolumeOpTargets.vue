<template>
  <div class="av-ops">
    <div class="av-ops-head">
      <span class="av-ops-label">Container mounts</span>
      <span class="av-ops-hint">
        Any absolute path in the container, such as
        <code class="is-family-monospace">/home/data</code>
      </span>
    </div>

    <p v-if="!containerOps.length" class="av-ops-empty">
      No container operations found in the active revision.
    </p>

    <ul v-else class="av-ops-list">
      <li v-for="op in containerOps" :key="op.id" class="av-op-row">
        <div class="av-op-top">
          <label class="av-op-check">
            <input
              type="checkbox"
              :checked="draftFor(op.id)?.enabled"
              :disabled="disabled"
              @change="
                toggleOp(op.id, ($event.target as HTMLInputElement).checked)
              "
            />
            <span class="av-op-id is-family-monospace">{{ op.id }}</span>
          </label>
          <span v-if="op.image" class="av-op-image is-family-monospace">
            {{ op.image }}
          </span>
        </div>

        <div v-if="draftFor(op.id)?.enabled" class="av-op-config">
          <div class="av-target-wrap">
            <input
              type="text"
              class="av-target-input is-family-monospace"
              :class="{ 'is-danger': Boolean(targetErrors[op.id]) }"
              :value="draftFor(op.id)?.target ?? ''"
              placeholder="Required absolute path, e.g. /data"
              required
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
            class="av-ro-toggle"
            :class="{ 'is-ro': draftFor(op.id)?.readonly }"
            :disabled="disabled"
            :aria-pressed="Boolean(draftFor(op.id)?.readonly)"
            @click="toggleReadonly(op.id)"
          >
            {{ draftFor(op.id)?.readonly ? "Read-only" : "Read / write" }}
          </button>
        </div>

        <p v-if="targetErrors[op.id]" class="av-op-err" role="alert">
          {{ targetErrors[op.id] }}
        </p>
      </li>
    </ul>

    <div v-if="containerOps.length" class="av-cover-note" role="note">
      <span class="av-cover-note-icon" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
          />
        </svg>
      </span>
      <div class="av-cover-note-text">
        <strong>Anything already at the mount path is replaced</strong>
        <span>
          While the volume is mounted, the running container sees the bucket's
          contents there instead of its own files and, unless the mount is
          read-only, anything written there goes to the bucket. The container's
          files are hidden, not deleted, and come back when you unmount.
        </span>
      </div>
    </div>

    <p v-if="opsError" class="av-op-err mt-2" role="alert">{{ opsError }}</p>
  </div>
</template>

<script setup lang="ts">
import {
  type ContainerOp,
  type AttachVolumeOpDraft,
} from "~/utils/attachedVolumes";

const props = defineProps<{
  containerOps: ContainerOp[];
  modelValue: AttachVolumeOpDraft[];
  targetErrors: Record<string, string>;
  opsError?: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [ops: AttachVolumeOpDraft[]];
}>();

const draftFor = (opId: string) =>
  props.modelValue.find((item) => item.id === opId);

const patchOp = (opId: string, patch: Partial<AttachVolumeOpDraft>) => {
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
    target: existing?.target ?? "",
  });
};

const updateTarget = (opId: string, target: string) => {
  patchOp(opId, { target });
};

const toggleReadonly = (opId: string) => {
  const existing = draftFor(opId);
  patchOp(opId, { readonly: !existing?.readonly });
};
</script>

<style scoped lang="scss">
.av-ops {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
.av-ops-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.av-ops-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: $text;
}
.av-ops-hint {
  font-size: 0.75rem;
  color: $text-muted;
  code {
    padding: 1px 5px;
    border-radius: 5px;
    background: $surface-sunken;
    color: $text;
    font-size: 0.74rem;
  }
}
.av-ops-empty {
  margin: 0;
  font-size: 0.82rem;
  color: $text-muted;
}
.av-ops-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.av-op-row {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.65rem 0.8rem;
  border-radius: 10px;
  border: 1px solid $border-soft;
  background: $surface-sunken;
}
.av-op-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.av-op-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
  font-weight: 600;
  font-size: 0.83rem;
  color: $text;
}
.av-op-image {
  font-size: 0.74rem;
  color: $text-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.av-op-config {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}
.av-target-wrap {
  flex: 1;
  min-width: 220px;
  display: flex;
  align-items: stretch;
  border: 1px solid $border-soft;
  border-radius: $input-radius;
  background: $white;
  overflow: hidden;
  &:focus-within {
    border-color: $secondary;
    box-shadow: 0 0 0 3px rgba($secondary, 0.16);
  }
}
.av-target-input {
  flex: 1;
  min-width: 90px;
  border: 0;
  outline: 0;
  padding: 0.42rem 0.6rem;
  background: transparent;
  color: $text;
  font-size: 0.82rem;
  &.is-danger {
    color: $danger;
  }
}
.av-ro-toggle {
  flex: none;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba($secondary, 0.4);
  background: rgba($secondary, 0.12);
  color: $secondary-text;
  font-family: inherit;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  &.is-ro {
    border-color: $border-soft;
    background: $white;
    color: $text-muted;
  }
  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
}
.av-op-err {
  margin: 0;
  font-size: 0.76rem;
  color: $danger;
}
.av-cover-note {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.65rem 0.8rem;
  border-radius: 10px;
  border: 1px solid rgba(#ffb547, 0.5);
  background: linear-gradient(
    90deg,
    rgba(#ffb547, 0.14),
    rgba(#ffb547, 0.04) 60%
  );
}
.av-cover-note-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: #b7791f;
  background: rgba(#ffb547, 0.18);
  svg {
    width: 15px;
    height: 15px;
  }
}
.av-cover-note-text {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  strong {
    font-size: 0.8rem;
    color: $text;
  }
  span {
    font-size: 0.75rem;
    color: $text-muted;
  }
}
html.dark-mode {
  .av-ops-label,
  .av-op-check {
    color: $white;
  }
  .av-ops-hint {
    color: #8a948a;
    code {
      background: rgba($white, 0.08);
      color: #e8f0e8;
    }
  }
  .av-op-row {
    background: rgba($white, 0.04);
    border-color: rgba($white, 0.1);
  }
  .av-op-image {
    color: #8a948a;
  }
  .av-cover-note-icon {
    color: #f6c453;
  }
  .av-cover-note-text {
    strong {
      color: $white;
    }
    span {
      color: #b4beb4;
    }
  }
  .av-target-wrap {
    background: rgba($white, 0.05);
    border-color: rgba($white, 0.12);
  }
  .av-target-input {
    color: $white;
  }
  .av-ro-toggle {
    background: rgba($secondary, 0.16);
    color: $secondary;
    &.is-ro {
      background: rgba($white, 0.06);
      border-color: rgba($white, 0.12);
      color: #b4beb4;
    }
  }
}
</style>
