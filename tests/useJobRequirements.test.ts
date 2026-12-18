import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { JobDefinition } from "@nosana/kit";
import { nextTick, ref } from "vue";

// Resolve the same app imports as Nuxt when running the composables in Node.
registerHooks({
  resolve(specifier, context, next) {
    if (!context.parentURL?.endsWith(".ts")) return next(specifier, context);
    if (specifier.endsWith(".json")) {
      return {
        ...next(specifier, context),
        importAttributes: { type: "json" },
      };
    }
    if (specifier.startsWith("~/")) {
      const url = new URL(`../app/${specifier.slice(2)}.ts`, import.meta.url);
      return next(url.href, context);
    }
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { keepSupportedRequirements, listRequirementChips, withGpus } =
  await import("../app/composables/useNodeRequirements.ts");
const { useJobRequirements } = await import(
  "../app/composables/useJobRequirements.ts"
);

function job(requirements: unknown): JobDefinition {
  return {
    version: "0.1",
    meta: { system_requirements: requirements },
    ops: [{ id: "worker", type: "container/run", args: { image: "example" } }],
  };
}

test("template disk space reaches the summary and deployment alongside the chosen GPU", () => {
  const definition = ref<JobDefinition | null>(null);
  const { requirements, changed } = useJobRequirements(definition);
  definition.value = job({ disk_gb: 50, vram_total_mb: 8192, name: "other" });
  assert.deepEqual(listRequirementChips(requirements.value), [
    { key: "disk_gb", text: "Disk ≥ 50 GB" },
  ]);
  assert.deepEqual(withGpus(requirements.value, ["GPU"]), {
    disk_gb: 50,
    name: ["GPU"],
  });
  assert.equal(changed.value, false);
});

test("all editable host metrics use the same values as the hardware controls", () => {
  const metrics = {
    disk_gb: 50,
    ram_gb: 16,
    logical_cores: 4,
    cuda_driver_version: "12.8",
    country: "NL",
    download_mbps: 100,
    upload_mbps: 20,
  };
  const { requirements } = useJobRequirements(ref(job(metrics)));
  assert.deepEqual(requirements.value, metrics);
});

test("invalid values, unknown keys and GPU filters stay out of host metrics", () => {
  const definition = ref(job(null));
  const { requirements } = useJobRequirements(definition);
  for (const input of [
    null,
    "disk",
    [50],
    {
      disk: 50,
      disk_gb: -1,
      required_vram: 12,
      ram_gb: Infinity,
      country: ["NL"],
      upload_mbps: true,
      download_mbps: 0,
      cuda_driver_version: "latest",
      logical_cores: {},
    },
  ]) {
    definition.value = job(input);
    assert.deepEqual(requirements.value, {});
  }
});

test("variant changes replace metadata defaults and preserve unrelated settings", () => {
  const definition = ref(job({ disk_gb: 50, ram_gb: 16 }));
  const { requirements, changed, reset } = useJobRequirements(definition);
  requirements.value = { disk_gb: 80, country: "NL" };
  definition.value = { ...job({ ram_gb: 16, disk_gb: 50 }), stay_alive: true };
  assert.deepEqual(requirements.value, { disk_gb: 80, country: "NL" });
  assert.equal(changed.value, true);
  definition.value = job({ disk_gb: 100, logical_cores: 8 });
  assert.deepEqual(requirements.value, {
    disk_gb: 100,
    logical_cores: 8,
    country: "NL",
  });
  reset();
  assert.deepEqual(requirements.value, { disk_gb: 100, logical_cores: 8 });
  assert.equal(changed.value, false);
  definition.value = job(undefined);
  assert.deepEqual(requirements.value, {});
});

test("restoring a draft can override or clear job defaults before the next render", async () => {
  const definition = ref<JobDefinition | null>(null);
  const { requirements, changed, reset } = useJobRequirements(definition);
  definition.value = job({ disk_gb: 50, ram_gb: 16 });
  requirements.value = { disk_gb: 75 };
  await nextTick();
  assert.deepEqual(requirements.value, { disk_gb: 75 });
  assert.equal(changed.value, true);
  reset();
  assert.deepEqual(requirements.value, { disk_gb: 50, ram_gb: 16 });
});

test("a temporarily unavailable metric cannot silently remove a job minimum", () => {
  const { requirements, defaults } = useJobRequirements(
    ref(job({ disk_gb: 50 })),
  );
  const options = { nodes: 0, metrics: [] };
  const draft = { ...requirements.value, ram_gb: 128 };
  assert.deepEqual(keepSupportedRequirements(draft, options, defaults.value), {
    disk_gb: 50,
  });
  assert.deepEqual(keepSupportedRequirements(draft, options), {});
});
