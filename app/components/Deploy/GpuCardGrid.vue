<template>
  <div class="gpu-grid" role="group" aria-label="Available GPUs">
    <button
      v-for="row in rows"
      :key="row.listing.name"
      type="button"
      class="gpu-card"
      :class="{ 'is-selected': row.selected, 'is-dim': row.dim }"
      :aria-pressed="row.selected"
      :disabled="row.dim && !row.selected"
      @mousedown="onMouseDown"
      @click="onClick(row, $event)"
    >
      <div class="gpu-card-top">
        <span class="gpu-card-logo" aria-hidden="true">
          <NvidiaIcon />
        </span>
        <span class="gpu-card-name">
          <strong>{{ shortName(row.listing.name) }}</strong>
          <small>{{ row.listing.vramGb }} GB VRAM</small>
        </span>
        <span class="gpu-card-corner">
          <span
            v-if="row.listing.name === recommendedGpu"
            class="gpu-card-rec"
          >
            Recommended
          </span>
          <span class="gpu-card-check" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="m5 12 5 5L20 7" />
            </svg>
          </span>
        </span>
      </div>

      <div class="gpu-card-foot">
        <span class="gpu-card-hosts">
          <span
            class="gpu-card-dot"
            :class="{ 'is-live': row.listing.available > 0 }"
            aria-hidden="true"
          ></span>
          {{ row.listing.available }} free
          <template v-if="row.listing.working">
            · {{ row.listing.working }} busy
          </template>
        </span>
        <span class="gpu-card-price">
          <template v-if="row.listing.usd">
            {{ formatPriceRange(row.listing.usd) }}<small>/h</small>
          </template>
          <template v-else>—</template>
        </span>
      </div>
    </button>
  </div>
</template>

<script setup lang="ts">
import NvidiaIcon from "@/assets/img/icons/nvidia.svg?component";
import {
  formatPriceRange,
  shortGpuName,
  type GpuListing,
} from "~/composables/useNodeRequirements";

export interface GpuGridRow {
  listing: GpuListing;
  selected: boolean;
  dim: boolean;
  subline: string;
}

defineProps<{
  rows: GpuGridRow[];
  recommendedGpu?: string | null;
}>();

const emit = defineEmits<{
  toggle: [row: GpuGridRow];
  range: [row: GpuGridRow, event: MouseEvent];
}>();

const shortName = (name: string) => shortGpuName(name);

const onMouseDown = (event: MouseEvent) => {
  if (event.shiftKey) event.preventDefault();
};

const onClick = (row: GpuGridRow, event: MouseEvent) => {
  if (event.shiftKey) {
    emit("range", row, event);
    return;
  }
  emit("toggle", row);
};
</script>

<style scoped lang="scss">
.gpu-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(225px, 1fr));
  gap: 10px;
  padding: 14px 16px;
  max-height: 360px;
  overflow-y: auto;
}

.gpu-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid $border-soft;
  background: $white;
  color: $text;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.14s ease;

  &:hover:not(:disabled) {
    border-color: rgba($secondary, 0.65);
    transform: translateY(-1px);
  }

  &.is-selected {
    border-color: $secondary;
    background: rgba($secondary, 0.06);
    box-shadow: 0 0 0 2px rgba($secondary, 0.16);
  }

  &.is-dim {
    opacity: 0.48;
    cursor: default;
  }
}

.gpu-card-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.gpu-card-logo {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: $surface-sunken;
  color: $secondary-text;

  svg {
    width: 18px;
    height: 18px;
  }
}

.gpu-card-name {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;

  strong {
    font-family: $title-family;
    font-size: 0.92rem;
    font-weight: 600;
    color: $text;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  small {
    font-family: $family-monospace;
    font-size: 0.72rem;
    color: $text-muted;
    white-space: nowrap;
  }
}

.gpu-card-corner {
  flex: none;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.gpu-card-check {
  flex: none;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  border: 1.5px solid $border-strong;
  display: grid;
  place-items: center;
  color: transparent;

  svg {
    width: 11px;
    height: 11px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .is-selected & {
    background: $secondary;
    border-color: $secondary;
    color: #05230a;
  }
}

.gpu-card-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.gpu-card-hosts {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.76rem;
  color: $text-muted;
}

.gpu-card-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $text-muted;

  &.is-live {
    background: $secondary;
  }
}

.gpu-card-price {
  font-family: $title-family;
  font-size: 0.95rem;
  font-weight: 700;
  color: $text;

  small {
    font-family: $family-sans-serif;
    font-size: 0.72rem;
    font-weight: 400;
    color: $text-muted;
  }
}

.gpu-card-rec {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba($secondary, 0.14);
  color: $secondary-text;
  font-size: 0.64rem;
  font-weight: 700;
  line-height: 1.35;
  white-space: nowrap;
}

html.dark-mode {
  .gpu-card {
    background: rgba($white, 0.03);
    border-color: rgba($white, 0.1);
    color: $white;

    &.is-selected {
      border-color: $secondary;
      background: rgba($secondary, 0.09);
    }
  }

  .gpu-card-logo {
    background: rgba($white, 0.06);
    color: $secondary;
  }

  .gpu-card-name strong,
  .gpu-card-price {
    color: $white;
  }

  .gpu-card-name small,
  .gpu-card-hosts {
    color: #8a948a;
  }

  .gpu-card-check {
    border-color: rgba($white, 0.22);
  }

  .gpu-card-rec {
    color: $secondary;
  }
}
</style>
