import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { validateJobDefinition, type JobDefinition } from "@nosana/kit";

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { formatDeploymentJobDefinition } = await import(
  "../app/utils/formatDeploymentJobDefinition.ts"
);

const sampleOp = {
  type: "container/run" as const,
  id: "app",
  args: {
    image: "alpine:latest",
    gpu: true,
  },
};

test("hides deployment_id, ssh, and managed-only meta, and places global above ops with ops last", () => {
  const raw: JobDefinition = {
    ops: [
      {
        ...sampleOp,
        args: { ...sampleOp.args, volumes: [{ name: "data", dest: "/data" }] },
      },
    ],
    deployment_id: "dep-123",
    ssh: { public_keys: ["ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITest user@host"] },
    meta: { trigger: "deployment-manager" },
    global: { variables: { MODEL: "llama3" } },
    volumes: { data: { type: "local" } },
    type: "container",
    version: "0.1",
  };

  const formatted = formatDeploymentJobDefinition(raw);

  assert.deepEqual(Object.keys(formatted), [
    "version",
    "type",
    "global",
    "volumes",
    "ops",
  ]);
  assert.equal("deployment_id" in formatted, false);
  assert.equal("ssh" in formatted, false);
  assert.equal("meta" in formatted, false);
  assert.ok(
    Object.keys(formatted).indexOf("global") <
      Object.keys(formatted).indexOf("ops"),
  );
  assert.equal(Object.keys(formatted).at(-1), "ops");
  assert.equal(validateJobDefinition(formatted).success, true);
});

test("strips meta.trigger when deployment-manager but keeps remaining meta properties", () => {
  const raw: JobDefinition = {
    ops: [sampleOp],
    version: "0.1",
    type: "container",
    deployment_id: "dep-456",
    meta: {
      trigger: "deployment-manager",
      system_resources: { vram_total_mb: 8192 },
    },
    global: { gpu: true },
  };

  const formatted = formatDeploymentJobDefinition(raw);

  assert.deepEqual(Object.keys(formatted), [
    "version",
    "type",
    "meta",
    "global",
    "ops",
  ]);
  assert.deepEqual(formatted.meta, {
    system_resources: { vram_total_mb: 8192 },
  });
  assert.equal(validateJobDefinition(formatted).success, true);
});

test("preserves meta.trigger when it is not deployment-manager", () => {
  const raw: JobDefinition = {
    ops: [sampleOp],
    version: "0.1",
    meta: { trigger: "dashboard" },
  };

  const formatted = formatDeploymentJobDefinition(raw);

  assert.deepEqual(Object.keys(formatted), ["version", "meta", "ops"]);
  assert.deepEqual(formatted.meta, { trigger: "dashboard" });
  assert.equal(validateJobDefinition(formatted).success, true);
});

test("does not mutate the input job definition or its meta object", () => {
  const rawMeta = {
    trigger: "deployment-manager",
    system_resources: { vram_total_mb: 16384 },
  };
  const raw: JobDefinition = {
    ops: [sampleOp],
    version: "0.1",
    deployment_id: "dep-789",
    meta: rawMeta,
  };

  const formatted = formatDeploymentJobDefinition(raw);

  assert.equal(raw.deployment_id, "dep-789");
  assert.equal(rawMeta.trigger, "deployment-manager");
  assert.notEqual(formatted, raw);
  assert.notEqual(formatted.meta, rawMeta);
});
