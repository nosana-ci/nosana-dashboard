<template>
  <div v-if="opIds.length > 1" class="cf-select-wrap">
    <svg
      class="cf-select-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path
        d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"
      />
      <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
    </svg>
    <select
      :value="selectedOp"
      aria-label="Select container"
      class="cf-select is-family-monospace"
      @change="
        emit('update:selectedOp', ($event.target as HTMLSelectElement).value)
      "
    >
      <option v-for="op in opIds" :key="op" :value="op">{{ op }}</option>
    </select>
    <svg
      class="cf-select-chev"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  opIds: string[];
  selectedOp: string;
}>();

const emit = defineEmits<{
  "update:selectedOp": [op: string];
}>();
</script>

<style scoped lang="scss">
.cf-select-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  max-width: 240px;
}

.cf-select-icon,
.cf-select-chev {
  position: absolute;
  width: 13px;
  height: 13px;
  pointer-events: none;
  color: $text-muted;
}

.cf-select-icon {
  left: 9px;
  color: $secondary;
}

.cf-select-chev {
  right: 8px;
}

.cf-select {
  appearance: none;
  width: 100%;
  height: 30px;
  padding: 0 26px 0 28px;
  border-radius: 9px;
  border: 1px solid $border-soft;
  background: $surface-sunken;
  color: $text;
  font-size: 0.76rem;
  font-weight: 600;
  text-overflow: ellipsis;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    border-color: $secondary;
    outline: none;
  }
}

html.dark-mode .cf-select {
  color-scheme: dark;
  background: rgba($white, 0.05);
  border-color: rgba($white, 0.12);
  color: $white;
}
</style>
