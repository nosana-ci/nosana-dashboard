<template>
  <span
    ref="anchor"
    :class="{ 'has-tip': text }"
    @mouseenter="show"
    @mouseleave="open = false"
  >
    <slot />
    <Teleport to="body">
      <div v-if="open && text" class="hover-tip" :style="style" role="tooltip">
        {{ text }}
      </div>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import { useEventListener } from "@vueuse/core";

/**
 * Text with a tooltip on hover. The tip is teleported to <body>, so a parent's
 * `overflow: hidden` (cards, table containers) can't clip it. Newlines in
 * `text` break lines. Without `text` it renders the slot only.
 */
defineProps<{ text?: string }>();

const anchor = ref<HTMLElement | null>(null);
const open = ref(false);
const style = ref<Record<string, string>>({});

function show() {
  const rect = anchor.value?.getBoundingClientRect();
  if (!rect) return;
  style.value = { left: `${rect.left}px`, top: `${rect.bottom + 6}px` };
  open.value = true;
}

// Fixed to the window: hide rather than chase the anchor on scroll.
useEventListener(window, "scroll", () => (open.value = false), {
  capture: true,
  passive: true,
});
</script>

<style lang="scss" scoped>
.has-tip {
  text-decoration: underline dotted;
  text-underline-offset: 3px;
  cursor: help;
}

.hover-tip {
  position: fixed;
  z-index: 1002;
  max-width: 360px;
  padding: 0.5rem 0.75rem;
  border-radius: $radius-large;
  background: rgba($grey-dark, 0.9);
  color: $white;
  font-size: $size-7;
  font-weight: $weight-normal;
  line-height: 1.4;
  white-space: pre-line;
  pointer-events: none;
  box-shadow: $panel-shadow;
}
</style>
