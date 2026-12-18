import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { VOLUME_TARGET_RESERVED_ROOTS } from "@nosana/kit";

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const {
  buildAttachVolumeBody,
  collectContainerOps,
  createEmptyAttachS3,
  deploymentVolumeMounts,
  deploymentVolumeS3Form,
  deploymentVolumeToDeployVolume,
  hasAttachVolumeDraftErrors,
  isValidAttachedVolumeName,
  resolveVolumeOps,
  summarizeVolumeJobOutcomes,
  validateAttachVolumeDraft,
} = await import("../app/utils/attachedVolumes.ts");

const sampleDefinition = {
  version: "0.1",
  type: "container",
  ops: [
    {
      id: "trainer",
      type: "container/run",
      args: { image: "pytorch/pytorch:latest", volumes: [{ name: "data", dest: "/data", readonly: true }] },
    },
    {
      id: "evaluator",
      type: "container/run",
      args: { image: "alpine" },
    },
    {
      id: "legacy-vol",
      type: "container/create-volume",
      args: { name: "old" },
    },
  ],
} as any;

const validS3 = {
  ...createEmptyAttachS3(),
  provider: "r2" as const,
  bucket: "my-r2-bucket/checkpoints",
  url: "https://acct.r2.cloudflarestorage.com",
  region: "auto",
  accessKeyId: "AKIA123",
  secretAccessKey: "SECRET456",
};

const existingDeploymentVolume = {
  id: "vol-1",
  name: "weights",
  provider: "byo" as const,
  type: "s3" as const,
  bucket: "my-bucket/weights",
  url: "https://acct.r2.cloudflarestorage.com",
  region: "auto",
  ops: [{ id: "trainer", target: "/home/models", readonly: false }],
  created_at: "2026-12-17T00:00:00Z",
  updated_at: "2026-12-17T00:00:00Z",
};

test("collectContainerOps lists container/run ops with the volumes they mount themselves", () => {
  assert.deepEqual(collectContainerOps(sampleDefinition), [
    { id: "trainer", image: "pytorch/pytorch:latest", volumes: [{ name: "data", dest: "/data", readonly: true }] },
    { id: "evaluator", image: "alpine", volumes: [] },
  ]);
});

test("volume names match node runtime rules", () => {
  assert.equal(isValidAttachedVolumeName("checkpoints"), true);
  assert.equal(isValidAttachedVolumeName("v1.0_test-a"), true);
  assert.equal(isValidAttachedVolumeName("-bad"), false);
  assert.equal(isValidAttachedVolumeName("a".repeat(64)), false);
});

const draftTargetError = (target: string, existingVolumes = [existingDeploymentVolume]) =>
  validateAttachVolumeDraft(
    {
      name: "checkpoints",
      s3: validS3,
      ops: [{ id: "trainer", enabled: true, target, readonly: false }],
    },
    { containerOps: collectContainerOps(sampleDefinition), existingVolumes, staticVolumeNames: [] },
  ).targets.trainer;

test("validateAttachVolumeDraft accepts absolute targets the node accepts", () => {
  for (const target of ["/home/checkpoints", "/home/data", "/opt/models-v2", "/srv"]) {
    assert.equal(draftTargetError(target), undefined, target);
  }
});

test("validateAttachVolumeDraft refuses targets the node refuses, saying why", () => {
  for (const root of VOLUME_TARGET_RESERVED_ROOTS) {
    assert.match(draftTargetError(`${root}/x`) ?? "", new RegExp(`under ${root}\\.$`), root);
  }
  assert.match(draftTargetError("/") ?? "", /container's root/);
  assert.match(draftTargetError("/home/../etc") ?? "", /plain path/);
  assert.match(draftTargetError("checkpoints") ?? "", /absolute path/);
  assert.equal(draftTargetError(""), "A target is required.", "an empty target is rejected");
});

test("validateAttachVolumeDraft refuses a target on, over or under another volume of the op", () => {
  const atHome = { ...existingDeploymentVolume, ops: [{ id: "trainer", target: "/home", readonly: false }] };
  assert.equal(draftTargetError("/home/data", [atHome]), 'Overlaps volume "weights" mounted at /home.');
  assert.equal(draftTargetError("/homes", [atHome]), undefined);
  assert.equal(draftTargetError("/data/cache", []), 'Overlaps volume "data" mounted at /data.');
});

test("deploymentVolumeMounts shows each target as the container path it is", () => {
  const atHome = { ...existingDeploymentVolume, ops: [{ id: "trainer", target: "/home/data", readonly: true }] };
  assert.deepEqual(deploymentVolumeMounts(atHome, collectContainerOps(sampleDefinition)), [
    { opId: "trainer", dest: "/home/data", readonly: true },
  ]);
});

test("deploymentVolumeMounts also shows where the job definition mounts the volume", () => {
  const declared = { ...existingDeploymentVolume, name: "data", ops: [{ id: "evaluator", target: "/srv/data", readonly: false }] };
  assert.deepEqual(deploymentVolumeMounts(declared, collectContainerOps(sampleDefinition)), [
    { opId: "trainer", dest: "/data", readonly: true },
    { opId: "evaluator", dest: "/srv/data", readonly: false },
  ]);
  assert.deepEqual(deploymentVolumeMounts({ ...declared, ops: undefined }, collectContainerOps(sampleDefinition)), [
    { opId: "trainer", dest: "/data", readonly: true },
  ]);
});

test("validateAttachVolumeDraft ignores the path of an op that is not selected", () => {
  const errors = validateAttachVolumeDraft(
    {
      name: "checkpoints",
      s3: validS3,
      ops: [
        { id: "trainer", enabled: true, target: "/home/ckpts", readonly: false },
        { id: "evaluator", enabled: false, target: "", readonly: false },
      ],
    },
    { containerOps: collectContainerOps(sampleDefinition), existingVolumes: [], staticVolumeNames: [] },
  );
  assert.deepEqual(errors.targets, {});
  assert.equal(hasAttachVolumeDraftErrors(errors), false);
});

test("validateAttachVolumeDraft catches duplicate names, unknown ops, and nested target overlaps", () => {
  const containerOps = collectContainerOps(sampleDefinition);

  const bad = validateAttachVolumeDraft(
    {
      name: "weights",
      s3: validS3,
      ops: [
        { id: "trainer", enabled: true, target: "/home/models/v2", readonly: true },
        { id: "gone", enabled: true, target: "/srv", readonly: false },
      ],
    },
    {
      containerOps,
      existingVolumes: [existingDeploymentVolume],
      staticVolumeNames: ["data"],
    },
  );
  assert.equal(hasAttachVolumeDraftErrors(bad), true);
  assert.match(bad.name ?? "", /already configured/);
  assert.match(bad.targets.trainer ?? "", /Overlaps volume "weights"/);
  assert.match(bad.targets.gone ?? "", /not in the active revision/);

  const good = validateAttachVolumeDraft(
    {
      name: "checkpoints",
      s3: validS3,
      ops: [{ id: "trainer", enabled: true, target: "/home/ckpts", readonly: true }],
    },
    {
      containerOps,
      existingVolumes: [existingDeploymentVolume],
      staticVolumeNames: ["data"],
    },
  );
  assert.equal(hasAttachVolumeDraftErrors(good), false);
});

test("resolveVolumeOps follows the deployment manager's rule", () => {
  const containerOps = collectContainerOps(sampleDefinition);
  assert.deepEqual(resolveVolumeOps({ ops: undefined }, containerOps), []);
  assert.deepEqual(
    resolveVolumeOps(
      { ops: [{ id: "evaluator", target: "/weights" }, { id: "gone", target: "/x" }] },
      containerOps,
    ),
    [{ id: "evaluator", target: "/weights", readonly: false }],
  );
});

test("buildAttachVolumeBody, projection helpers, and job outcome summaries match the kit schema", () => {
  const containerOps = collectContainerOps(sampleDefinition);
  const body = buildAttachVolumeBody({
    name: "checkpoints",
    s3: validS3,
    ops: [
      { id: "trainer", enabled: true, target: "/home/ckpts", readonly: true },
      { id: "evaluator", enabled: true, target: " /checkpoints ", readonly: false },
      { id: "other", enabled: false, target: "/ignored", readonly: false },
    ],
  });
  assert.deepEqual(body, {
    name: "checkpoints",
    volume: {
      type: "s3",
      bucket: "my-r2-bucket/checkpoints",
      url: "https://acct.r2.cloudflarestorage.com",
      IAM: {
        REGION: "auto",
        ACCESS_KEY_ID: "AKIA123",
        SECRET_ACCESS_KEY: "SECRET456",
      },
    },
    ops: [
      { id: "trainer", target: "/home/ckpts", readonly: true },
      { id: "evaluator", target: "/checkpoints", readonly: false },
    ],
  });

  const cardS3 = deploymentVolumeS3Form(existingDeploymentVolume);
  assert.equal(cardS3.provider, "r2");
  assert.equal(cardS3.bucket, "my-bucket/weights");
  assert.equal(cardS3.accessKeyId, "");

  const mounts = deploymentVolumeMounts(existingDeploymentVolume, containerOps);
  assert.deepEqual(mounts, [
    { opId: "trainer", dest: "/home/models", readonly: false },
  ]);

  assert.equal(
    deploymentVolumeToDeployVolume(existingDeploymentVolume, containerOps),
    null,
  );
  const browsable = deploymentVolumeToDeployVolume(
    existingDeploymentVolume,
    containerOps,
    validS3,
  );
  assert.equal(browsable?.name, "weights");
  assert.equal(browsable?.mounts[0]?.dest, "/home/models");

  const summary = summarizeVolumeJobOutcomes(
    [
      { job: "job-1", node: "n1", status: "unmounted", flushed: false, flushError: "flush timed out" },
      { job: "job-2", node: "n2", status: "failed", error: "timeout" },
    ],
    "weights",
  );
  assert.deepEqual(summary.failedJobs, ["job-2"]);
  assert.equal(summary.flushWarning, "flush timed out");
});
