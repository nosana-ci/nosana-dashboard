import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { HOT_VOLUME_RESERVED_ROOTS } from "@nosana/kit";

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const {
  CONTAINER_VOLUMES_ROOT,
  buildAttachVolumeBody,
  collectHotVolumeOps,
  createEmptyHotVolumeS3,
  deploymentVolumeMounts,
  deploymentVolumeS3Form,
  deploymentVolumeToDeployVolume,
  hasHotVolumeDraftErrors,
  isStagingPathConflict,
  isValidHotVolumeName,
  resolveVolumeOps,
  summarizeVolumeJobOutcomes,
  validateHotVolumeDraft,
} = await import("../app/utils/hotVolumes.ts");

const sampleDefinition = {
  version: "0.1",
  type: "container",
  ops: [
    {
      id: "trainer",
      type: "container/run",
      args: { image: "pytorch/pytorch:latest", volumes: [{ name: "data", dest: "/data" }] },
    },
    {
      id: "blocked",
      type: "container/run",
      args: {
        image: "alpine",
        volumes: [{ name: "custom", dest: "/mnt/nosana/volumes/override" }],
      },
    },
    {
      id: "legacy-vol",
      type: "container/create-volume",
      args: { name: "old" },
    },
  ],
} as any;

const validS3 = {
  ...createEmptyHotVolumeS3(),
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
  ops: [{ id: "trainer", target: "models", readonly: false }],
  created_at: "2026-12-17T00:00:00Z",
  updated_at: "2026-12-17T00:00:00Z",
};

test("isStagingPathConflict and collectHotVolumeOps identify eligible vs blocked container/run ops", () => {
  assert.equal(isStagingPathConflict("/mnt/nosana/volumes"), true);
  assert.equal(isStagingPathConflict("/mnt/nosana/volumes/"), true);
  assert.equal(isStagingPathConflict("/mnt/nosana/volumes/sub"), true);
  assert.equal(isStagingPathConflict("/mnt/nosana/volumes2"), false);
  assert.equal(isStagingPathConflict("/workspace"), false);

  const ops = collectHotVolumeOps(sampleDefinition);
  assert.equal(ops.length, 2);
  assert.deepEqual(ops[0], {
    id: "trainer",
    image: "pytorch/pytorch:latest",
    eligible: true,
    reason: undefined,
  });
  assert.equal(ops[1]!.id, "blocked");
  assert.equal(ops[1]!.eligible, false);
  assert.match(ops[1]!.reason ?? "", /\/mnt\/nosana\/volumes/);
});

test("hot volume names match node runtime rules", () => {
  assert.equal(isValidHotVolumeName("checkpoints"), true);
  assert.equal(isValidHotVolumeName("v1.0_test-a"), true);
  assert.equal(isValidHotVolumeName("-bad"), false);
  assert.equal(isValidHotVolumeName("a".repeat(64)), false);
});

const draftTargetError = (target: string, existingVolumes = [existingDeploymentVolume]) =>
  validateHotVolumeDraft(
    {
      name: "checkpoints",
      s3: validS3,
      ops: [{ id: "trainer", enabled: true, target, readonly: false }],
    },
    { eligibleOps: collectHotVolumeOps(sampleDefinition), existingVolumes, staticVolumeNames: [] },
  ).targets.trainer;

test("validateHotVolumeDraft accepts relative and absolute targets the node accepts", () => {
  for (const target of ["checkpoints", "ckpts/run1", "/home/data", "/opt/models-v2"]) {
    assert.equal(draftTargetError(target), undefined, target);
  }
});

test("validateHotVolumeDraft refuses targets the node refuses, saying why", () => {
  for (const root of HOT_VOLUME_RESERVED_ROOTS) {
    assert.match(draftTargetError(`${root}/x`) ?? "", new RegExp(`under ${root}\\.$`), root);
  }
  assert.match(draftTargetError("/mnt") ?? "", /under \/mnt\/nosana\/volumes\./);
  assert.match(draftTargetError("/") ?? "", /container's root/);
  assert.match(draftTargetError("/home/../etc") ?? "", /plain path/);
  assert.match(draftTargetError("trailing/") ?? "", /relative target/);
  assert.match(draftTargetError("") ?? "", /required/);
});

test("validateHotVolumeDraft finds overlaps between relative and absolute targets by container path", () => {
  const atModels = { ...existingDeploymentVolume, ops: [{ id: "trainer", target: "models", readonly: false }] };
  assert.match(
    draftTargetError(`${CONTAINER_VOLUMES_ROOT}/models/v2`, [atModels]) ?? "",
    /under \/mnt\/nosana\/volumes\./,
  );
  const atHome = { ...existingDeploymentVolume, ops: [{ id: "trainer", target: "/home", readonly: false }] };
  assert.equal(
    draftTargetError("/home/data", [atHome]),
    'Overlaps mounted volume "weights" at /home.',
  );
  assert.equal(draftTargetError("/homes", [atHome]), undefined);
});

test("deploymentVolumeMounts shows an absolute target as the container path it is", () => {
  const atHome = { ...existingDeploymentVolume, ops: [{ id: "trainer", target: "/home/data", readonly: true }] };
  assert.deepEqual(deploymentVolumeMounts(atHome, collectHotVolumeOps(sampleDefinition)), [
    { opId: "trainer", dest: "/home/data", readonly: true },
  ]);
});

test("validateHotVolumeDraft catches duplicate names, ineligible ops, and nested target overlaps", () => {
  const eligibleOps = collectHotVolumeOps(sampleDefinition);

  const bad = validateHotVolumeDraft(
    {
      name: "weights",
      s3: validS3,
      ops: [
        { id: "trainer", enabled: true, target: "models/v2", readonly: true },
        { id: "blocked", enabled: true, target: "ok", readonly: false },
      ],
    },
    {
      eligibleOps,
      existingVolumes: [existingDeploymentVolume],
      staticVolumeNames: ["data"],
    },
  );
  assert.equal(hasHotVolumeDraftErrors(bad), true);
  assert.match(bad.name ?? "", /already configured/);
  assert.match(bad.targets.trainer ?? "", /Overlaps mounted volume "weights"/);
  assert.match(bad.targets.blocked ?? "", /\/mnt\/nosana\/volumes/);

  const good = validateHotVolumeDraft(
    {
      name: "checkpoints",
      s3: validS3,
      ops: [{ id: "trainer", enabled: true, target: "ckpts", readonly: true }],
    },
    {
      eligibleOps,
      existingVolumes: [existingDeploymentVolume],
      staticVolumeNames: ["data"],
    },
  );
  assert.equal(hasHotVolumeDraftErrors(good), false);
});

test("buildAttachVolumeBody, projection helpers, and job outcome summaries match kit v3.2.0 schema", () => {
  const eligibleOps = collectHotVolumeOps(sampleDefinition);
  const body = buildAttachVolumeBody({
    name: "checkpoints",
    s3: validS3,
    ops: [
      { id: "trainer", enabled: true, target: "ckpts/run1", readonly: true },
      { id: "blocked", enabled: false, target: "ignored", readonly: false },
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
    ops: [{ id: "trainer", target: "ckpts/run1", readonly: true }],
  });

  // Omitted `ops` defaults to every eligible op at `/mnt/nosana/volumes/<name>`.
  const implicitOps = resolveVolumeOps(
    { ...existingDeploymentVolume, ops: undefined },
    eligibleOps,
  );
  assert.deepEqual(implicitOps, [
    { id: "trainer", target: "weights", readonly: false },
  ]);

  const cardS3 = deploymentVolumeS3Form(existingDeploymentVolume);
  assert.equal(cardS3.provider, "r2");
  assert.equal(cardS3.bucket, "my-bucket/weights");
  assert.equal(cardS3.accessKeyId, "");

  const mounts = deploymentVolumeMounts(existingDeploymentVolume, eligibleOps);
  assert.deepEqual(mounts, [
    { opId: "trainer", dest: "/mnt/nosana/volumes/models", readonly: false },
  ]);

  assert.equal(
    deploymentVolumeToDeployVolume(existingDeploymentVolume, eligibleOps),
    null,
  );
  const browsable = deploymentVolumeToDeployVolume(
    existingDeploymentVolume,
    eligibleOps,
    validS3,
  );
  assert.equal(browsable?.name, "weights");
  assert.equal(browsable?.mounts[0]?.dest, "/mnt/nosana/volumes/models");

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
