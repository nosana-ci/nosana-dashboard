<template>
  <div class="settings-step">
    <div class="settings-card">
      <div class="settings-top-row">
        <div class="settings-top-col">
          <h3 class="settings-heading">Replicas</h3>
          <div class="settings-field">
            <div class="stepper">
              <button
                type="button"
                class="stepper-button"
                aria-label="Fewer replicas"
                :disabled="replicas <= MIN_REPLICAS"
                @click="setReplicas(replicas - 1)"
              >
                −
              </button>
              <input
                id="settings-replicas"
                v-model="replicasInput"
                class="stepper-input"
                type="number"
                inputmode="numeric"
                aria-label="Replicas"
                :min="MIN_REPLICAS"
                :max="MAX_REPLICAS"
                @input="handleReplicasInput"
                @blur="replicasInput = String(replicas)"
              />
              <button
                type="button"
                class="stepper-button"
                aria-label="More replicas"
                :disabled="replicas >= MAX_REPLICAS"
                @click="setReplicas(replicas + 1)"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div class="settings-top-col">
          <h3 class="settings-heading">
            Schedule <span class="settings-heading-note">(optional)</span>
          </h3>
          <div class="schedule-card" :class="{ 'is-picked': isScheduled }">
            <button
              type="button"
              class="schedule-toggle"
              role="switch"
              aria-label="Run on a schedule"
              :aria-checked="isScheduled"
              @click="toggleScheduled"
            >
              <span class="schedule-toggle-label">
                {{
                  isScheduled
                    ? "Runs on the cron schedule below."
                    : "Off by default. Deployments stay always on and run until stopped."
                }}
              </span>
              <span
                class="schedule-switch"
                :class="{ 'is-on': isScheduled }"
                aria-hidden="true"
              >
                <span class="schedule-switch-thumb" />
              </span>
            </button>

            <div v-if="isScheduled" class="schedule-fields">
              <div class="settings-field">
                <label class="label is-size-7" for="settings-schedule">
                  Cron expression
                </label>
                <input
                  id="settings-schedule"
                  v-model="scheduleModel"
                  class="input is-family-monospace"
                  type="text"
                  placeholder="0 0 * * *"
                />
                <p v-if="schedule" class="help">
                  {{ parseCronExpression(schedule) }}
                </p>
                <div class="schedule-examples" aria-label="Example schedules">
                  <button
                    v-for="example in SCHEDULE_EXAMPLES"
                    :key="example.cron"
                    type="button"
                    class="schedule-example"
                    :class="{ 'is-active': schedule === example.cron }"
                    @click="emit('update:schedule', example.cron)"
                  >
                    {{ example.label }}
                  </button>
                </div>
              </div>

              <div class="settings-field duration-field">
                <label class="label is-size-7" for="settings-duration">
                  Run duration
                </label>
                <div class="field has-addons mb-0">
                  <div class="control is-expanded">
                    <input
                      id="settings-duration"
                      v-model="durationInput"
                      class="input"
                      type="number"
                      step="any"
                      :min="MIN_TIMEOUT_HOURS"
                      :max="MAX_TIMEOUT_HOURS"
                      @input="handleDurationInput"
                      @blur="handleDurationBlur"
                    />
                  </div>
                  <div class="control">
                    <span class="button is-static duration-unit">hours</span>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="hasLegacyRuntime" class="legacy-runtime-note">
              <span>
                Inherited from clone:
                <strong>{{ legacyRuntimeSummary }}</strong>
              </span>
              <button
                type="button"
                class="legacy-runtime-reset"
                @click="switchToAlwaysOn"
              >
                Switch to always on
              </button>
            </div>
          </div>
        </div>
      </div>

      <h3 class="settings-heading">
        Persistent storage <span class="settings-heading-note">(optional)</span>
      </h3>
      <DeployStorageStep
        :job-definition="jobDefinition"
        @update:job-definition="emit('update:jobDefinition', $event)"
        @storage-error="emit('storage-error', $event)"
      />

      <h3 class="settings-heading">
        SSH access <span class="settings-heading-note">(optional)</span>
      </h3>
      <DeploySSHAccessConfiguration
        :model-value="sshPublicKeys"
        @update:model-value="emit('update:sshPublicKeys', $event)"
        @update:error="emit('ssh-error', $event)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { JobDefinition } from "@nosana/kit";
import {
  MAX_TIMEOUT_HOURS,
  MIN_TIMEOUT_HOURS,
} from "~/composables/useTimeoutConstants";
import { parseCronExpression } from "~/utils/parseCronExpression";
import {
  formatDeploymentStrategy,
  formatDeploymentTimeout,
} from "~/utils/deploymentStrategy";

const props = defineProps<{
  jobDefinition: JobDefinition | null;
  replicas: number;
  /** Hours, or null when running until stopped. */
  timeout: number | null;
  strategy: string;
  schedule: string;
  sshPublicKeys: string[];
}>();

const emit = defineEmits<{
  "update:jobDefinition": [JobDefinition];
  "update:replicas": [number];
  /** Hours, or null when running until stopped. */
  "update:timeout": [number | null];
  "update:strategy": [string];
  "update:schedule": [string];
  "update:sshPublicKeys": [string[]];
  "storage-error": [string];
  "ssh-error": [string];
}>();

const MIN_REPLICAS = 1;
const MAX_REPLICAS = 100;
const DEFAULT_SCHEDULED_HOURS = 1;

const SCHEDULE_EXAMPLES = [
  { label: "Every hour", cron: "0 * * * *" },
  { label: "Daily at midnight", cron: "0 0 * * *" },
  { label: "Weekdays at 09:00", cron: "0 9 * * 1-5" },
  { label: "Mondays at 08:00", cron: "0 8 * * 1" },
];

const isScheduled = computed(() => props.strategy === "SCHEDULED");
const hasLegacyRuntime = computed(
  () =>
    !isScheduled.value &&
    (props.strategy !== "INFINITE" || props.timeout !== null),
);
const legacyRuntimeSummary = computed(() => {
  const strategyLabel = formatDeploymentStrategy(props.strategy, props.timeout);
  if (props.timeout === null) return strategyLabel;
  const timeoutLabel = formatDeploymentTimeout(Math.round(props.timeout * 60));
  return `${strategyLabel} · ${timeoutLabel}`;
});

const switchToAlwaysOn = () => {
  emit("update:strategy", "INFINITE");
  emit("update:timeout", null);
};

const toggleScheduled = () => {
  if (isScheduled.value) {
    switchToAlwaysOn();
    return;
  }
  emit("update:strategy", "SCHEDULED");
  emit("update:timeout", props.timeout ?? DEFAULT_SCHEDULED_HOURS);
};

const scheduleModel = computed({
  get: () => props.schedule,
  set: (value: string) => emit("update:schedule", value),
});

const replicasInput = ref(String(props.replicas));
watch(
  () => props.replicas,
  (count) => {
    if (Number(replicasInput.value) !== count) {
      replicasInput.value = String(count);
    }
  },
);

const setReplicas = (count: number) => {
  const clamped = Math.min(
    MAX_REPLICAS,
    Math.max(MIN_REPLICAS, Math.round(count)),
  );
  emit("update:replicas", clamped);
};

const handleReplicasInput = () => {
  const entered = Number(replicasInput.value);
  if (replicasInput.value !== "" && !Number.isNaN(entered)) {
    setReplicas(entered);
  }
};

const roundHours = (hours: number) => Math.round(hours * 1000) / 1000;
const durationInput = ref(
  String(roundHours(props.timeout ?? DEFAULT_SCHEDULED_HOURS)),
);

watch(
  () => props.timeout,
  (hours) => {
    if (hours === null) return;
    const shown = roundHours(hours);
    if (Number(durationInput.value) !== shown) {
      durationInput.value = String(shown);
    }
  },
);

const handleDurationInput = () => {
  const entered = Number(durationInput.value);
  if (durationInput.value === "" || Number.isNaN(entered) || entered <= 0) {
    return;
  }
  emit("update:timeout", roundHours(entered));
};

const handleDurationBlur = () => {
  const entered = Number(durationInput.value);
  const hours =
    durationInput.value === "" || Number.isNaN(entered) || entered <= 0
      ? MIN_TIMEOUT_HOURS
      : Math.min(
          MAX_TIMEOUT_HOURS,
          Math.max(MIN_TIMEOUT_HOURS, roundHours(entered)),
        );
  durationInput.value = String(hours);
  emit("update:timeout", hours);
};
</script>

<style lang="scss" scoped>
.settings-step { display: flex; flex-direction: column; gap: 1.25rem; }
.settings-card { margin: 0; }
.settings-field { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
.settings-top-row {
  display: grid;
  grid-template-columns: minmax(0, 220px) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}
.settings-top-col { min-width: 0; }
.settings-top-col > .settings-heading { margin-top: 0; }
@media screen and (max-width: 767px) {
  .settings-top-row { grid-template-columns: minmax(0, 1fr); }
}
.duration-field { max-width: 240px; }

.settings-card .input,
.stepper {
  border: 1px solid $border-soft;
  border-radius: $input-radius;
  background: $white;
  color: $text;
  box-shadow: none;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
  &:hover { border-color: $border-strong; }
}

.settings-card .input:focus,
.stepper:focus-within {
  border-color: $secondary;
  box-shadow: 0 0 0 3px rgba($secondary, 0.18);
}

.settings-card .input::placeholder { color: $text-muted; }

.stepper {
  display: flex;
  align-items: stretch;
  height: $input-control-height;
  font-size: 1rem;
  overflow: hidden;
}

.duration-unit {
  height: 2.75rem;
  border: 1px solid $border-soft;
  border-radius: $input-radius;
  background: $surface-sunken;
  color: $text-muted;
  font-size: 0.85rem;
  pointer-events: none;
}

.stepper-button {
  flex: none;
  width: 3rem;
  border: 0;
  background: transparent;
  color: $text;
  font-family: inherit;
  font-size: 1.1rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease;
  &:hover:not(:disabled) { background: $surface-hover; }
  &:focus-visible { outline: 2px solid $secondary; outline-offset: -2px; }
  &:disabled { color: $text-muted; cursor: default; }
}

.stepper-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: $text;
  font-family: inherit;
  font-size: 1rem;
  font-weight: 500;
  text-align: center;
  -moz-appearance: textfield;
  appearance: textfield;
  &::-webkit-outer-spin-button,
  &::-webkit-inner-spin-button { appearance: none; margin: 0; }
  &:focus { outline: none; }
}

.settings-heading-note { font-family: $family-sans-serif; font-size: 0.85rem; font-weight: 400; color: $text-muted; }
.settings-heading {
  margin: 1.75rem 0 0.75rem;
  font-family: $title-family;
  font-size: 1.15rem;
  font-weight: 600;
  color: $text;
  &:first-child { margin-top: 0; }
}

.schedule-card {
  border: 1px solid $border-soft;
  border-radius: $input-radius;
  background: $white;
  transition: border-color 0.2s ease, background-color 0.2s ease;
  &:hover { border-color: $border-strong; }
  &.is-picked { border-color: $secondary; background: rgba($secondary, 0.06); }
}

.schedule-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: 100%;
  min-height: calc(#{$input-control-height} - 2px);
  padding: 0 0.95rem;
  border: 0;
  background: transparent;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
}

.schedule-toggle-label {
  font-size: 0.85rem;
  font-weight: 500;
  line-height: 1.35;
  color: $text-muted;
  .schedule-card.is-picked & { color: $text; }
}

.schedule-switch {
  flex: none;
  display: inline-flex;
  align-items: center;
  width: 40px;
  height: 22px;
  padding: 2px;
  border-radius: 999px;
  background: $surface-track;
  transition: background-color 0.2s ease;
  &.is-on { background: $secondary; }
}

.schedule-switch-thumb {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: $white;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  transition: transform 0.2s ease;
  .schedule-switch.is-on & { transform: translateX(18px); }
}

.schedule-fields {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 0.25rem 0.95rem 0.95rem;
  .help { margin: 0; color: $text-muted; }
}

.schedule-examples { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 0.25rem; }
.schedule-example {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid $border-soft;
  background: $white;
  color: $text-muted;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.2s ease, color 0.2s ease;
  &:hover { border-color: $secondary; color: $text; }
  &.is-active { border-color: $secondary; background: rgba($secondary, 0.1); color: $secondary-text; }
}

.legacy-runtime-note {
  display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;
  padding: 0.55rem 0.95rem; border-top: 1px solid $border-soft; font-size: 0.78rem; color: $text-muted;
  strong { color: $text; }
}
.legacy-runtime-reset {
  border: 1px solid $border-soft; border-radius: 6px; background: $white; color: $text;
  padding: 2px 8px; font-family: inherit; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { border-color: $secondary; }
}

html.dark-mode {
  .stepper-button, .stepper-input, .settings-heading, .schedule-card.is-picked .schedule-toggle-label { color: $white; }
  .schedule-toggle-label, .schedule-fields .help { color: #8a948a; }
  .settings-card .input, .stepper {
    background: rgba($white, 0.05);
    border-color: rgba($white, 0.12);
    color: $white;
    color-scheme: dark;
  }
  .settings-card .input::placeholder { color: #6f7a6e; }
  .duration-unit { background: rgba($white, 0.08); border-color: rgba($white, 0.12); color: #8a948a; }
  .settings-card .input:focus, .stepper:focus-within {
    border-color: $secondary;
    box-shadow: 0 0 0 3px rgba($secondary, 0.18);
  }
  .stepper-button {
    &:hover:not(:disabled) { background: rgba($white, 0.08); }
    &:disabled { color: #8a948a; }
  }
  .schedule-card {
    border-color: rgba($white, 0.12);
    background: rgba($white, 0.03);
    &:hover { border-color: rgba($white, 0.24); }
    &.is-picked { border-color: $secondary; background: rgba($secondary, 0.1); }
  }
  .schedule-switch:not(.is-on) { background: rgba($white, 0.16); }
  .schedule-example {
    background: rgba($white, 0.04);
    border-color: rgba($white, 0.14);
    color: #d7e0d7;
    &:hover { border-color: $secondary; color: $white; }
    &.is-active { background: rgba($secondary, 0.12); border-color: $secondary; color: $secondary; }
  }
  .legacy-runtime-note { border-top-color: rgba($white, 0.1); color: #8a948a; strong { color: $white; } }
  .legacy-runtime-reset { background: rgba($white, 0.06); border-color: rgba($white, 0.14); color: $white; }
}
</style>
