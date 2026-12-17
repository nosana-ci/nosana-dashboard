<template>
  <div class="modal" :class="{ 'is-active': modelValue }">
    <div class="modal-background" @click="close"></div>
    <div class="modal-card is-app-modal is-small">
      <header class="modal-card-head">
        <div
          class="is-flex is-align-items-center is-gap-2 is-flex-grow-1"
          style="min-width: 0"
        >
          <span class="app-modal-icon">
            <ClockIcon />
          </span>
          <div style="min-width: 0">
            <p class="modal-card-title title is-5 mb-0">Update Timeout</p>
            <p class="has-text-grey is-size-7">
              Currently
              <span class="has-text-weight-semibold">{{
                currentTimeoutDisplay
              }}</span>
            </p>
          </div>
        </div>
        <button class="delete" aria-label="close" @click="close"></button>
      </header>

      <section class="modal-card-body">
        <div v-if="allowOpenEnded" class="field">
          <label class="checkbox is-flex is-align-items-center is-gap-2">
            <input
              type="checkbox"
              :checked="isOpenEnded"
              @change="toggleOpenEnded(($event.target as HTMLInputElement).checked)"
            />
            <span class="is-size-7 has-text-weight-semibold">
              Run until stopped
            </span>
          </label>
          <p class="help">
            Jobs extend automatically until you stop the deployment.
          </p>
        </div>

        <div v-if="!isOpenEnded" class="field mb-0">
          <label class="label is-size-7">Timeout (hours)</label>
          <div class="control">
            <input
              v-model="hoursInput"
              type="number"
              class="input"
              min="0.0167"
              step="0.1"
              placeholder="1"
              @input="handleHoursInput"
            />
          </div>
          <p class="help">Maximum runtime before the deployment shuts itself down.</p>
        </div>
      </section>

      <footer class="modal-card-foot">
        <p class="has-text-grey is-size-7 modal-foot-summary">{{ summary }}</p>
        <div class="buttons mb-0">
          <button class="button" @click="close">Cancel</button>
          <button
            class="button is-success"
            :class="{ 'is-loading': actionLoading }"
            :disabled="!canSubmit"
            @click="submit"
          >
            Update
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import ClockIcon from "@/assets/img/icons/clock.svg?component";

const MIN_HOURS = 0.0167;

const props = defineProps<{
  modelValue: boolean;
  timeoutHours: number | null;
  currentTimeoutDisplay: string;
  allowOpenEnded?: boolean;
  actionLoading: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  "update:timeoutHours": [value: number | null];
  confirm: [];
}>();

const lastFiniteHours = ref(1);
const hoursInput = ref("");

watch(
  () => props.timeoutHours,
  (val) => {
    if (typeof val === "number" && val >= MIN_HOURS) {
      lastFiniteHours.value = val;
      if (Number(hoursInput.value) !== val) hoursInput.value = String(val);
    } else if (val === null) {
      hoursInput.value = "";
    }
  },
  { immediate: true },
);

const isOpenEnded = computed(
  () => Boolean(props.allowOpenEnded) && props.timeoutHours === null,
);

const toggleOpenEnded = (checked: boolean) => {
  if (checked) {
    emit("update:timeoutHours", null);
    return;
  }
  hoursInput.value = String(lastFiniteHours.value);
  emit("update:timeoutHours", lastFiniteHours.value);
};

const handleHoursInput = () => {
  if (hoursInput.value === "") {
    emit("update:timeoutHours", 0);
    return;
  }
  const parsed = Number(hoursInput.value);
  emit("update:timeoutHours", Number.isFinite(parsed) ? parsed : 0);
};

const canSubmit = computed(() => {
  if (props.actionLoading) return false;
  if (isOpenEnded.value) return true;
  return typeof props.timeoutHours === "number" && props.timeoutHours >= MIN_HOURS;
});

const summary = computed(() => {
  if (isOpenEnded.value) return "Runs until stopped";
  const next = props.timeoutHours;
  if (typeof next !== "number" || next < MIN_HOURS) return "Enter a new timeout";
  return `Runs for up to ${next}h`;
});

const close = () => emit("update:modelValue", false);

const submit = () => {
  emit("confirm");
  close();
};
</script>
