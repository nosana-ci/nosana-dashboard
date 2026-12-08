<template>
  <div class="field">
    <template v-if="isCheckboxField(field)">
      <label class="checkbox">
        <input
          :id="inputId"
          v-model="checked"
          type="checkbox"
          :required="field.required"
          class="mr-2"
        />
        {{ field.label }}
      </label>
      <a
        v-if="field.linkUrl"
        :href="field.linkUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="ml-1"
        >(view)</a
      >
    </template>

    <template v-else>
      <label class="label" :for="inputId">
        {{ field.label }}
        <span
          v-if="!field.required"
          class="has-text-grey has-text-weight-normal"
          >(optional)</span
        >
      </label>
      <div class="control">
        <textarea
          v-if="field.type === 'textarea'"
          :id="inputId"
          v-model="text"
          class="textarea"
          rows="3"
          maxlength="5000"
          :placeholder="field.placeholder"
          :required="field.required"
        />
        <input
          v-else
          :id="inputId"
          v-model="text"
          class="input"
          :type="field.type === 'url' ? 'url' : 'text'"
          :maxlength="field.type === 'url' ? 512 : 256"
          :placeholder="placeholder"
          :required="field.required"
        />
      </div>
    </template>

    <p v-if="field.helpText" class="help">{{ field.helpText }}</p>
  </div>
</template>

<script setup lang="ts">
import { isCheckboxField, type CampaignField } from "~/composables/useCampaign";

const props = defineProps<{ field: CampaignField }>();
const value = defineModel<string | boolean>({ required: true });

const inputId = computed(() => `campaign-field-${props.field.key}`);
const placeholder = computed(
  () =>
    props.field.placeholder ??
    (props.field.type === "superteam_earn"
      ? "Username or profile URL"
      : props.field.type === "url"
        ? "https://"
        : undefined),
);

// Typed views of the model, one per kind of input.
const checked = computed({
  get: () => value.value === true,
  set: (next: boolean) => (value.value = next),
});
const text = computed({
  get: () => (typeof value.value === "string" ? value.value : ""),
  set: (next: string) => (value.value = next),
});
</script>
