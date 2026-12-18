import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { validateJobDefinition } from "@nosana/kit";

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const {
  applyDeployVolumes,
  applyS3Volumes,
  createDeployVolume,
  extractDeployVolumes,
  hasS3Volumes,
  listContainerOps,
  mergeOpVolumes,
  reapplyDeployVolumes,
  splitOpVolumes,
  summarizeStorageChips,
  syncLocalTopVolumes,
} = await import("../app/utils/deployVolumes.ts");

const { validateDeployVolumes } = await import(
  "../app/utils/deployVolumeValidation.ts"
);

const singleOpDef = () => ({
  version: "0.1",
  type: "container",
  ops: [
    {
      id: "worker",
      type: "container/run",
      args: { image: "pytorch/pytorch:latest", gpu: true },
    },
  ],
});

const multiOpDef = () => ({
  version: "0.1",
  type: "container",
  ops: [
    { id: "writer", type: "container/run", args: { image: "ubuntu", gpu: true } },
    { id: "reader", type: "container/run", args: { image: "ubuntu", gpu: true } },
  ],
});

test("extractDeployVolumes parses explicit local, implicit local, and S3 bucket/URI volumes", () => {
  const def = {
    version: "0.1",
    type: "container",
    volumes: {
      checkpoints: {
        type: "s3",
        bucket: "my-bucket/checkpoints",
        url: "https://acct.r2.cloudflarestorage.com",
        IAM: {
          REGION: "auto",
          ACCESS_KEY_ID: "key-1",
          SECRET_ACCESS_KEY: "secret-1",
        },
      },
      "aws-uri": {
        type: "s3",
        url: "s3://aws-bucket/models",
        IAM: {
          REGION: "us-east-1",
          ACCESS_KEY_ID: "AKIA123",
          SECRET_ACCESS_KEY: "secret-2",
        },
      },
      cache: { type: "local" },
    },
    ops: [
      {
        id: "writer",
        type: "container/run",
        args: {
          image: "ubuntu",
          volumes: [
            { name: "checkpoints", dest: "/checkpoints" },
            { name: "cache", dest: "/cache" },
            { name: "implicit-scratch", dest: "/scratch", readonly: true },
          ],
        },
      },
    ],
  };

  const volumes = extractDeployVolumes(def);
  assert.equal(volumes.length, 4);

  const [checkpoints, awsUri, cache, implicit] = volumes;
  assert.equal(checkpoints.kind, "s3");
  assert.equal(checkpoints.s3.provider, "r2");
  assert.equal(checkpoints.s3.bucket, "my-bucket/checkpoints");
  assert.equal(checkpoints.s3.url, "https://acct.r2.cloudflarestorage.com");
  assert.equal(checkpoints.s3.region, "auto");
  assert.deepEqual(checkpoints.mounts, [
    { opId: "writer", dest: "/checkpoints", readonly: false },
  ]);

  assert.equal(awsUri.kind, "s3");
  assert.equal(awsUri.s3.provider, "aws");
  assert.equal(awsUri.s3.bucket, "aws-bucket/models");
  assert.equal(awsUri.s3.url, "");
  assert.equal(awsUri.s3.region, "us-east-1");

  assert.equal(cache.kind, "local");
  assert.equal(implicit.kind, "local");
  assert.deepEqual(implicit.mounts, [
    { opId: "writer", dest: "/scratch", readonly: true },
  ]);
});

test("applyDeployVolumes writes clean top-level volumes and op.args.volumes and removes them when empty", () => {
  const base = multiOpDef();
  const s3 = createDeployVolume("s3", [], listContainerOps(base));
  s3.name = "checkpoints";
  s3.mounts = s3.mounts.map((mount) => ({ ...mount, dest: "/storage" }));
  s3.s3 = {
    provider: "aws",
    bucket: "my-bucket/runs",
    url: "",
    region: "us-east-1",
    accessKeyId: "AKIA_KEY",
    secretAccessKey: "super-secret",
  };
  s3.mounts = [{ opId: "writer", dest: "/checkpoints", readonly: false }];

  const local = createDeployVolume("local", [s3], listContainerOps(base));
  local.name = "model-cache";
  local.mounts = [
    { opId: "writer", dest: "/cache", readonly: false },
    { opId: "reader", dest: "/models", readonly: true },
  ];

  const updated = applyDeployVolumes(base, [s3, local]);
  assert.deepEqual(updated.volumes, {
    checkpoints: {
      type: "s3",
      bucket: "my-bucket/runs",
      IAM: {
        REGION: "us-east-1",
        ACCESS_KEY_ID: "AKIA_KEY",
        SECRET_ACCESS_KEY: "super-secret",
      },
    },
    "model-cache": { type: "local" },
  });
  assert.deepEqual(updated.ops[0].args.volumes, [
    { name: "checkpoints", dest: "/checkpoints" },
    { name: "model-cache", dest: "/cache" },
  ]);
  assert.deepEqual(updated.ops[1].args.volumes, [
    { name: "model-cache", dest: "/models", readonly: true },
  ]);
  assert.equal(hasS3Volumes(updated), true);

  // Removing all volumes cleans up both top-level and op-level keys.
  const cleared = applyDeployVolumes(updated, []);
  assert.equal("volumes" in cleared, false);
  assert.equal("volumes" in cleared.ops[0].args, false);
  assert.equal("volumes" in cleared.ops[1].args, false);
  assert.equal(hasS3Volumes(cleared), false);
});

test("new volume mounts require an explicit path on every selected operation", () => {
  const definition = multiOpDef();
  const volume = createDeployVolume("local", [], listContainerOps(definition));
  const errors = validateDeployVolumes([volume], definition);
  assert.ok(errors.blocker);
  for (const mount of volume.mounts) assert.ok(errors.byId[volume.id].mounts[mount.opId]);
});

test("createDeployVolume requires explicit mount paths for every operation and keeps names unique", () => {
  const ops = listContainerOps(multiOpDef());
  const firstLocal = createDeployVolume("local", [], ops);
  assert.equal(firstLocal.name, "local-volume");
  assert.deepEqual(
    firstLocal.mounts.map((m) => [m.opId, m.dest]),
    [
      ["writer", ""],
      ["reader", ""],
    ],
  );

  const secondLocal = createDeployVolume("local", [firstLocal], ops);
  assert.equal(secondLocal.name, "local-volume-2");
  assert.equal(secondLocal.mounts[0].dest, "");

  const firstS3 = createDeployVolume("s3", [firstLocal], ops);
  assert.equal(firstS3.name, "bucket-storage");
  assert.deepEqual(
    firstS3.mounts.map((m) => [m.opId, m.dest]),
    [["writer", ""]],
  );
});

test("reapplyDeployVolumes carries single-container mounts across variant op id changes", () => {
  const base = singleOpDef();
  const vol = createDeployVolume("local", [], listContainerOps(base));
  vol.name = "workspace";
  vol.mounts = [{ opId: "worker", dest: "/workspace", readonly: false }];

  const variantDef = {
    version: "0.1",
    type: "container",
    ops: [{ id: "vllm-14b", type: "container/run", args: { image: "vllm/vllm:latest" } }],
  };

  const reapplied = reapplyDeployVolumes(variantDef, [vol]);
  assert.deepEqual(reapplied.volumes, { workspace: { type: "local" } });
  assert.deepEqual(reapplied.ops[0].args.volumes, [
    { name: "workspace", dest: "/workspace" },
  ]);
});

test("validateDeployVolumes enforces schema rules for names, mounts, S3 fields, and legacy conflicts", () => {
  const validLocal = {
    id: "v1",
    name: "model-cache_1.0",
    kind: "local" as const,
    s3: { provider: "aws" as const, bucket: "", url: "", region: "", accessKeyId: "", secretAccessKey: "" },
    mounts: [{ opId: "worker", dest: "/cache", readonly: false }],
  };
  const validS3 = {
    id: "v2",
    name: "checkpoints",
    kind: "s3" as const,
    s3: {
      provider: "r2" as const,
      bucket: "my-bucket/checkpoints",
      url: "https://acct.r2.cloudflarestorage.com",
      region: "auto",
      accessKeyId: "key-id",
      secretAccessKey: "secret-key",
    },
    mounts: [{ opId: "worker", dest: "/checkpoints", readonly: true }],
  };

  const ok = validateDeployVolumes([validLocal, validS3], singleOpDef());
  assert.equal(ok.blocker, null);

  // R2 and custom providers require an endpoint URL, whereas AWS S3 does not.
  const r2MissingUrl = validateDeployVolumes(
    [{ ...validS3, s3: { ...validS3.s3, url: "" } }],
    singleOpDef(),
  );
  assert.ok(r2MissingUrl.byId.v2.url);

  const awsNoUrl = validateDeployVolumes(
    [{ ...validS3, s3: { ...validS3.s3, provider: "aws", url: "", region: "us-east-1" } }],
    singleOpDef(),
  );
  assert.equal(awsNoUrl.blocker, null);

  // Invalid S3 fields, duplicate names, root mount path, duplicate mount dest
  const badS3 = {
    id: "bad1",
    name: "-invalid",
    kind: "s3" as const,
    s3: {
      provider: "custom" as const,
      bucket: "s3://my-bucket",
      url: "https://user:pass@r2.example.com?q=1",
      region: "us east",
      accessKeyId: " trailing ",
      secretAccessKey: "%%secret%%",
    },
    mounts: [{ opId: "worker", dest: "/", readonly: false }],
  };
  const badResult = validateDeployVolumes([badS3], singleOpDef());
  assert.ok(badResult.blocker);
  assert.ok(badResult.byId.bad1.name);
  assert.ok(badResult.byId.bad1.bucket);
  assert.ok(badResult.byId.bad1.url);
  assert.ok(badResult.byId.bad1.region);
  assert.ok(badResult.byId.bad1.accessKeyId);
  assert.ok(badResult.byId.bad1.secretAccessKey);
  assert.ok(badResult.byId.bad1.mounts.worker);

  // Duplicate mount paths on same container
  const dupDest = validateDeployVolumes(
    [
      validLocal,
      {
        ...validLocal,
        id: "v3",
        name: "other-cache",
        mounts: [{ opId: "worker", dest: "/cache", readonly: false }],
      },
    ],
    singleOpDef(),
  );
  assert.ok(dupDest.blocker);
  assert.ok(dupDest.byId.v1.mounts.worker);
  assert.ok(dupDest.byId.v3.mounts.worker);

  // Conflict between S3 volume and legacy container/create-volume
  const legacyDef = {
    version: "0.1",
    type: "container",
    ops: [
      { id: "cv", type: "container/create-volume", args: { name: "checkpoints" } },
      { id: "worker", type: "container/run", args: { image: "ubuntu" } },
    ],
  };
  const conflict = validateDeployVolumes([validS3], legacyDef);
  assert.ok(conflict.blocker);
  assert.match(conflict.byId.v2.name ?? "", /container\/create-volume/);
});

test("summarizeStorageChips formats configured volumes for the summary card", () => {
  const base = singleOpDef();
  const s3 = createDeployVolume("s3", [], listContainerOps(base));
  s3.name = "checkpoints";
  s3.mounts = s3.mounts.map((mount) => ({ ...mount, dest: "/storage" }));
  s3.s3 = {
    provider: "aws",
    bucket: "my-bucket",
    url: "",
    region: "us-east-1",
    accessKeyId: "AKIA",
    secretAccessKey: "SECRET",
  };
  const local = createDeployVolume("local", [s3], listContainerOps(base));
  local.name = "scratch";

  const def = applyDeployVolumes(base, [s3, local]);
  assert.deepEqual(
    summarizeStorageChips(def).map((c) => c.text),
    ["checkpoints · S3", "scratch · Local"],
  );
});

test("applyS3Volumes and builder local-volume helpers never clobber each other", () => {
  const base = multiOpDef();
  const local = createDeployVolume("local", [], listContainerOps(base));
  local.name = "shared-cache";
  local.mounts = local.mounts.map((mount) => ({ ...mount, dest: "/shared" }));
  const withLocal = applyDeployVolumes(base, [local]);

  const s3 = createDeployVolume("s3", [local], listContainerOps(withLocal));
  s3.name = "checkpoints";
  s3.mounts = s3.mounts.map((mount) => ({ ...mount, dest: "/storage" }));
  s3.s3 = {
    provider: "aws",
    bucket: "my-bucket",
    url: "",
    region: "us-east-1",
    accessKeyId: "AKIA",
    secretAccessKey: "SECRET",
  };
  const both = applyS3Volumes(withLocal, [s3]);
  assert.equal(both.volumes?.["shared-cache"]?.type, "local");
  assert.equal(both.volumes?.checkpoints?.type, "s3");

  const split = splitOpVolumes(both.ops[0].args.volumes, both.volumes);
  assert.deepEqual(split.s3Mounts, [{ name: "checkpoints", dest: "/storage" }]);
  assert.deepEqual(split.localMounts, [
    { name: "shared-cache", dest: "/shared", readonly: false },
  ]);

  const merged = mergeOpVolumes(
    [{ name: "shared-cache", dest: "/cache", readonly: true }],
    split.s3Mounts,
  );
  assert.deepEqual(merged, [
    { name: "checkpoints", dest: "/storage" },
    { name: "shared-cache", dest: "/cache", readonly: true },
  ]);

  const topSynced = syncLocalTopVolumes(both.volumes, ["shared-cache", "extra"]);
  assert.deepEqual(Object.keys(topSynced ?? {}).sort(), [
    "checkpoints",
    "extra",
    "shared-cache",
  ]);
  assert.equal(topSynced?.checkpoints?.type, "s3");
  assert.equal(topSynced?.extra?.type, "local");
});

test("job definitions produced by applyDeployVolumes pass @nosana/kit validateJobDefinition", () => {
  const base = multiOpDef();
  const aws = createDeployVolume("s3", [], listContainerOps(base));
  aws.name = "checkpoints";
  aws.s3 = {
    provider: "aws",
    bucket: "my-bucket/checkpoints",
    url: "",
    region: "us-east-1",
    accessKeyId: "AKIA123",
    secretAccessKey: "secret-1",
  };
  aws.mounts = [{ opId: "writer", dest: "/checkpoints", readonly: false }];

  const r2 = createDeployVolume("s3", [aws], listContainerOps(base));
  r2.name = "r2-models";
  r2.s3 = {
    provider: "r2",
    bucket: "models",
    url: "https://acct.r2.cloudflarestorage.com",
    region: "auto",
    accessKeyId: "R2KEY",
    secretAccessKey: "r2-secret",
  };
  r2.mounts = [{ opId: "reader", dest: "/models", readonly: true }];

  const local = createDeployVolume("local", [aws, r2], listContainerOps(base));
  local.name = "shared-cache";
  local.mounts = [
    { opId: "writer", dest: "/cache", readonly: false },
    { opId: "reader", dest: "/cache", readonly: true },
  ];

  const def = applyDeployVolumes(base, [aws, r2, local]);
  const result = validateJobDefinition(def);
  assert.equal(result.success, true, JSON.stringify(result));
});
