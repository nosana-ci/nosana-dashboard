<template>
  <div class="storage-types" role="group" aria-label="Storage options">
    <button
      type="button"
      class="storage-type"
      :class="{ 'is-selected': selected }"
      :aria-pressed="selected"
      @click="emit('select-byob')"
    >
      <span class="storage-type-icon is-s3" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
        </svg>
      </span>
      <span class="storage-type-text">
        <strong>
          Bring your own bucket
          <span class="storage-type-badge is-s3">Persistent</span>
        </strong>
        <span>
          Mount any S3, Cloudflare R2, or any other S3-compatible API bucket to
          your deployment. Files persist across restarts and sync between
          replicas.
        </span>
      </span>
      <span class="storage-type-check" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="m5 12 5 5L20 7" />
        </svg>
      </span>
    </button>

    <div class="storage-type is-teaser" aria-disabled="true">
      <span class="storage-type-icon is-teaser" aria-hidden="true">
        <DeployCategoryIcon icon="storage" />
      </span>
      <span class="storage-type-text">
        <strong>
          Nosana managed storage
          <span class="storage-type-badge is-soon">Coming soon</span>
        </strong>
        <span>
          One-click persistent buckets hosted and managed by Nosana — no
          external S3 account or credentials needed.
        </span>
      </span>
      <span class="storage-type-check is-disabled" aria-hidden="true"></span>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ selected: boolean }>();
const emit = defineEmits<{ "select-byob": [] }>();
</script>

<style scoped lang="scss">
.storage-types {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.75rem;
}

.storage-type {
  display: flex;
  align-items: flex-start;
  gap: 0.85rem;
  width: 100%;
  padding: 0.95rem 1rem;
  text-align: left;
  font-family: inherit;
  color: $text;
  background: $white;
  border: 1px solid $border-soft;
  border-radius: 12px;
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease,
    box-shadow 0.2s ease;

  &:hover:not(.is-teaser) {
    border-color: rgba($secondary, 0.65);
    background: $surface-hover;
  }

  &:focus-visible {
    outline: 2px solid $secondary;
    outline-offset: 2px;
  }

  &.is-selected {
    border-color: $secondary;
    background: rgba($secondary, 0.06);
    box-shadow: 0 0 0 3px rgba($secondary, 0.15);
  }

  &.is-teaser {
    border-style: dashed;
    background: $surface-sunken;
    cursor: default;
    opacity: 0.82;
  }
}

.storage-type-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 10px;

  svg {
    width: 20px;
    height: 20px;
  }

  &.is-s3 {
    color: $secondary-text;
    background: rgba($secondary, 0.12);
  }

  &.is-teaser {
    color: $text-muted;
    background: $surface-track;
  }
}

.storage-type-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;

  strong {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: 0.92rem;
    color: inherit;
  }

  > span {
    font-size: 0.8rem;
    line-height: 1.45;
    color: $text-muted;
  }
}

.storage-type-badge {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;

  &.is-s3 {
    background: rgba($secondary, 0.12);
    color: $secondary-text;
  }

  &.is-soon {
    background: $surface-track;
    color: $text-muted;
  }
}

.storage-type-check {
  flex: none;
  align-self: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid $border-strong;
  color: transparent;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;

  svg {
    width: 12px;
    height: 12px;
  }

  .is-selected & {
    color: #0a0c0a;
    background: $secondary;
    border-color: $secondary;
  }

  &.is-disabled {
    opacity: 0.45;
  }
}

html.dark-mode {
  .storage-type-text > span {
    color: #8a948a;
  }

  .storage-type {
    color: #e8f0e8;
    background: rgba($white, 0.04);
    border-color: rgba($white, 0.12);

    &:hover:not(.is-teaser) {
      border-color: rgba($secondary, 0.6);
      background: rgba($white, 0.06);
    }

    &.is-selected {
      border-color: $secondary;
      background: rgba($secondary, 0.08);
    }

    &.is-teaser {
      background: rgba($white, 0.02);
      border-color: rgba($white, 0.14);
    }
  }

  .storage-type-check {
    border-color: rgba($white, 0.2);
  }

  .is-selected .storage-type-check {
    border-color: $secondary;
  }

  .storage-type-icon.is-teaser,
  .storage-type-badge.is-soon {
    color: #9aa79a;
    background: rgba($white, 0.08);
  }

  .storage-type-icon.is-s3,
  .storage-type-badge.is-s3 {
    color: $secondary;
    background: rgba($secondary, 0.14);
  }
}
</style>
