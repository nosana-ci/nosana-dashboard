import type { JobDefinition } from "@nosana/kit";
import { computed, ref, watch, type Ref } from "vue";
import { categoryOfKey, type Requirements } from "./useNodeRequirements";

/** Apply a job's host settings as editable defaults in the deployment form. */
export function useJobRequirements(definition: Ref<JobDefinition | null>) {
  const defaults = computed(() =>
    hostRequirements(definition.value?.meta?.system_requirements),
  );
  const requirements = ref<Requirements>({ ...defaults.value });
  const changed = computed(
    () => changedKeys(defaults.value, requirements.value).length > 0,
  );

  // Apply changes before a restored draft assigns its explicit choices.
  // Replacing the job for unrelated edits must preserve those choices.
  watch(
    defaults,
    (next, previous) => {
      const keys = changedKeys(previous, next);
      if (!keys.length) return;
      const updated = { ...requirements.value };
      for (const key of keys) {
        if (next[key] === undefined) delete updated[key];
        else updated[key] = next[key];
      }
      requirements.value = updated;
    },
    { flush: "sync" },
  );

  function reset() {
    requirements.value = { ...defaults.value };
  }

  return { requirements, defaults, changed, reset };
}

function hostRequirements(input: unknown): Requirements {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const requirements: Requirements = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!categoryOfKey(key)) continue;
    const value = metricValue(key, raw);
    if (value !== undefined) requirements[key] = value;
  }
  return requirements;
}

function metricValue(key: string, value: unknown): string | number | undefined {
  if (key === "country") {
    return typeof value === "string" && /^[a-z]{2}$/i.test(value)
      ? value.toUpperCase()
      : undefined;
  }
  if (key === "cuda_driver_version") return cudaDriverVersion(value);
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function cudaDriverVersion(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return;
  const version = String(value);
  return /^\d+\.\d+$/.test(version) ? version : undefined;
}

function changedKeys(before: Requirements, after: Requirements): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((key) => before[key] !== after[key]);
}
