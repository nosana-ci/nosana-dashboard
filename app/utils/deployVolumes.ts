import type { JobDefinition } from "@nosana/kit";

/**
 * Volume definitions matching the approved `@nosana/types` schema
 * (`feat/shared-volumes` and `feat/s3-volumes`).
 */
export interface S3VolumeAuth {
  REGION: string;
  ACCESS_KEY_ID: string;
  SECRET_ACCESS_KEY: string;
}
export interface LocalVolumeDefinition { type: "local"; }
export interface S3VolumeWithBucket {
  type: "s3";
  bucket: string;
  url?: string;
  IAM: S3VolumeAuth;
}
export interface S3VolumeWithUri { type: "s3"; url: string; IAM: S3VolumeAuth; }
export type S3VolumeDefinition = S3VolumeWithBucket | S3VolumeWithUri;
export type VolumeDefinition = LocalVolumeDefinition | S3VolumeDefinition;
export type VolumeDefinitions = Record<string, VolumeDefinition>;
export interface VolumeMountEntry { name: string; dest: string; readonly?: boolean; }
export type JobDefinitionWithVolumes = JobDefinition & { volumes?: VolumeDefinitions; };
export type VolumeKind = "s3" | "local";
export type S3Provider = "aws" | "r2" | "custom";
export interface VolumeMount { opId: string; dest: string; readonly: boolean; }
export interface LocalVolumeMount { name: string; dest: string; readonly: boolean; }
export interface S3VolumeForm {
  provider: S3Provider;
  bucket: string;
  url: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}
export interface DeployVolume {
  id: string;
  name: string;
  kind: VolumeKind;
  s3: S3VolumeForm;
  mounts: VolumeMount[];
}
export interface ContainerOpRef { id: string; image: string; }
export interface StorageChip { key: string; text: string; kind: VolumeKind; }
interface RawOp { id?: string; type?: string; args?: Record<string, unknown>; }

export function inferS3Provider(url: string): S3Provider {
  if (!url) return "aws";
  if (/\.r2\.cloudflarestorage\.com(?:\/|$)/i.test(url)) return "r2";
  return "custom";
}

const emptyS3Form = (): S3VolumeForm => ({
  provider: "aws",
  bucket: "",
  url: "",
  region: "",
  accessKeyId: "",
  secretAccessKey: "",
});

/** Lists every `container/run` operation in a job definition. */
export function listContainerOps(
  definition: JobDefinition | null | undefined,
): ContainerOpRef[] {
  const ops = (definition?.ops ?? []) as RawOp[];
  return ops
    .filter((op) => op?.type === "container/run")
    .map((op) => ({
      id: typeof op.id === "string" ? op.id : "",
      image: typeof op.args?.image === "string" ? op.args.image : "",
    }));
}

/** Whether the job definition declares any S3-backed cloud volumes. */
export function hasS3Volumes(
  definition: JobDefinition | null | undefined,
): boolean {
  const volumes = (definition as JobDefinitionWithVolumes | null | undefined)
    ?.volumes;
  if (!volumes || typeof volumes !== "object") return false;
  return Object.values(volumes).some((entry) => entry?.type === "s3");
}

const asString = (value: unknown): string =>
  typeof value === "string" ? value : "";

function parseS3Definition(entry: S3VolumeDefinition): S3VolumeForm {
  const iam = entry.IAM;
  const rawUrl = asString(entry.url);
  const rawBucket = "bucket" in entry ? asString(entry.bucket) : "";
  const isS3Uri = !rawBucket && rawUrl.startsWith("s3://");
  const url = isS3Uri ? "" : rawUrl;
  return {
    provider: inferS3Provider(url),
    bucket: isS3Uri ? rawUrl.slice(5) : rawBucket,
    url,
    region: asString(iam?.REGION),
    accessKeyId: asString(iam?.ACCESS_KEY_ID),
    secretAccessKey: asString(iam?.SECRET_ACCESS_KEY),
  };
}

function appendOpMounts(
  op: RawOp,
  byName: Map<string, VolumeMount[]>,
): void {
  if (op?.type !== "container/run" || !Array.isArray(op.args?.volumes)) return;
  const opId = asString(op.id);
  for (const mount of op.args.volumes as VolumeMountEntry[]) {
    if (!mount || typeof mount.name !== "string") continue;
    const list = byName.get(mount.name) ?? [];
    list.push({
      opId,
      dest: asString(mount.dest),
      readonly: mount.readonly === true,
    });
    byName.set(mount.name, list);
  }
}

function collectMountsByVolume(
  definition: JobDefinition | null | undefined,
): Map<string, VolumeMount[]> {
  const byName = new Map<string, VolumeMount[]>();
  for (const op of (definition?.ops ?? []) as RawOp[]) {
    appendOpMounts(op, byName);
  }
  return byName;
}

/** Extracts top-level volume declarations and per-op mounts into editable rows. */
export function extractDeployVolumes(
  definition: JobDefinition | null | undefined,
): DeployVolume[] {
  if (!definition) return [];
  const topVolumes =
    ((definition as JobDefinitionWithVolumes).volumes as
      | Record<string, VolumeDefinition>
      | undefined) ?? {};
  const mountsByName = collectMountsByVolume(definition);
  const orderedNames = new Set<string>([
    ...Object.keys(topVolumes),
    ...mountsByName.keys(),
  ]);

  return [...orderedNames].map((name) => {
    const def = topVolumes[name];
    const kind: VolumeKind = def?.type === "s3" ? "s3" : "local";
    return {
      id: `vol:${name}`,
      name,
      kind,
      s3: def?.type === "s3" ? parseS3Definition(def) : emptyS3Form(),
      mounts: (mountsByName.get(name) ?? []).map((mount) => ({ ...mount })),
    };
  });
}

function serializeVolumeDefinition(volume: DeployVolume): VolumeDefinition {
  if (volume.kind === "local") return { type: "local" };
  const includeUrl = volume.s3.provider !== "aws" && Boolean(volume.s3.url);
  const region = volume.s3.provider === "r2" ? "auto" : volume.s3.region;
  return {
    type: "s3",
    bucket: volume.s3.bucket,
    ...(includeUrl ? { url: volume.s3.url } : {}),
    IAM: {
      REGION: region,
      ACCESS_KEY_ID: volume.s3.accessKeyId,
      SECRET_ACCESS_KEY: volume.s3.secretAccessKey,
    },
  };
}

function indexVolumesAndMounts(volumes: DeployVolume[]): {
  topVolumes: VolumeDefinitions;
  mountsByOp: Map<string, VolumeMountEntry[]>;
} {
  const topVolumes: VolumeDefinitions = {};
  const mountsByOp = new Map<string, VolumeMountEntry[]>();
  for (const volume of volumes) {
    if (volume.name) topVolumes[volume.name] = serializeVolumeDefinition(volume);
    for (const mount of volume.mounts) {
      const list = mountsByOp.get(mount.opId) ?? [];
      list.push({
        name: volume.name,
        dest: mount.dest,
        ...(mount.readonly ? { readonly: true } : {}),
      });
      mountsByOp.set(mount.opId, list);
    }
  }
  return { topVolumes, mountsByOp };
}

function applyOpMounts(
  ops: RawOp[],
  mountsByOp: Map<string, VolumeMountEntry[]>,
): void {
  for (const op of ops) {
    if (op?.type !== "container/run" || !op.args) continue;
    const entries = mountsByOp.get(asString(op.id)) ?? [];
    if (entries.length > 0) op.args.volumes = entries;
    else delete op.args.volumes;
  }
}

/** Returns a new job definition with top-level `volumes` and `op.args.volumes` updated. */
export function applyDeployVolumes(
  definition: JobDefinition,
  volumes: DeployVolume[],
): JobDefinitionWithVolumes {
  const next = JSON.parse(JSON.stringify(definition)) as JobDefinitionWithVolumes;
  const { topVolumes, mountsByOp } = indexVolumesAndMounts(volumes);
  if (Object.keys(topVolumes).length > 0) next.volumes = topVolumes;
  else delete next.volumes;
  applyOpMounts((next.ops ?? []) as RawOp[], mountsByOp);
  return next;
}

/** Updates only S3-backed volumes while preserving any local volumes untouched. */
export function applyS3Volumes(
  definition: JobDefinition,
  s3Volumes: DeployVolume[],
): JobDefinitionWithVolumes {
  const locals = extractDeployVolumes(definition).filter(
    (volume) => volume.kind === "local",
  );
  return applyDeployVolumes(definition, [...locals, ...s3Volumes]);
}

/** Splits an op's `args.volumes` into editable local mounts and preserved S3 mounts. */
export function splitOpVolumes(
  rawVolumes: unknown,
  topVolumes: Record<string, VolumeDefinition> | undefined,
): { localMounts: LocalVolumeMount[]; s3Mounts: VolumeMountEntry[] } {
  const localMounts: LocalVolumeMount[] = [];
  const s3Mounts: VolumeMountEntry[] = [];
  if (!Array.isArray(rawVolumes)) return { localMounts, s3Mounts };
  for (const item of rawVolumes as VolumeMountEntry[]) {
    if (!item || typeof item.name !== "string") continue;
    if (topVolumes?.[item.name]?.type === "s3") {
      s3Mounts.push({ ...item });
    } else {
      localMounts.push({
        name: item.name,
        dest: asString(item.dest),
        readonly: item.readonly === true,
      });
    }
  }
  return { localMounts, s3Mounts };
}

/** Merges editable local mounts back with preserved S3 mounts for `op.args.volumes`. */
export function mergeOpVolumes(
  localMounts: LocalVolumeMount[],
  s3Mounts: VolumeMountEntry[],
): VolumeMountEntry[] {
  const locals = localMounts
    .filter((m) => m.name || m.dest)
    .map((m) => ({
      name: m.name,
      dest: m.dest,
      ...(m.readonly ? { readonly: true } : {}),
    }));
  return [...s3Mounts, ...locals];
}

/** Keeps all S3 definitions and ensures every referenced local volume is declared. */
export function syncLocalTopVolumes(
  existing: Record<string, VolumeDefinition> | undefined,
  localNames: string[],
): VolumeDefinitions | undefined {
  const next: VolumeDefinitions = {};
  for (const [name, def] of Object.entries(existing ?? {})) {
    if (def?.type === "s3") next[name] = def;
  }
  for (const name of localNames) {
    if (name && !next[name]) next[name] = { type: "local" };
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * Re-attaches configured volumes onto another job definition (for example when
 * switching template variants), remapping single-container mounts when the
 * container op id changes.
 */
export function reapplyDeployVolumes(
  target: JobDefinition,
  volumes: DeployVolume[],
): JobDefinitionWithVolumes {
  if (!volumes.length) return target;
  const targetOps = listContainerOps(target);
  const targetIds = new Set(targetOps.map((op) => op.id));
  const remapped = volumes.map((volume) => ({
    ...volume,
    mounts: volume.mounts
      .map((mount) => {
        if (targetIds.has(mount.opId)) return mount;
        if (targetOps.length === 1 && targetOps[0]) {
          return { ...mount, opId: targetOps[0].id };
        }
        return null;
      })
      .filter((mount): mount is VolumeMount => mount !== null),
  }));
  return applyDeployVolumes(target, remapped);
}

/** Generates a unique default volume name for a newly added storage entry. */
export function nextVolumeName(
  existing: DeployVolume[],
  kind: VolumeKind,
): string {
  const used = new Set(existing.map((v) => v.name));
  const base = kind === "s3" ? "bucket-storage" : "local-volume";
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

/** Generates a unique default container mount path for a newly added volume. */
export function defaultMountPath(
  kind: VolumeKind,
  existingDests: string[],
): string {
  const used = new Set(existingDests);
  const base = kind === "s3" ? "/storage" : "/shared";
  if (!used.has(base)) return base;
  let index = 2;
  while (used.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

/** Creates a new editable volume with sensible default name and mount(s). */
export function createDeployVolume(
  kind: VolumeKind,
  existing: DeployVolume[],
  containerOps: ContainerOpRef[],
): DeployVolume {
  const name = nextVolumeName(existing, kind);
  const existingDests = existing.flatMap((v) => v.mounts.map((m) => m.dest));
  const dest = defaultMountPath(kind, existingDests);
  const targetOps =
    kind === "local" && containerOps.length > 1
      ? containerOps
      : containerOps.slice(0, 1);

  return {
    id: `vol:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    kind,
    s3: emptyS3Form(),
    mounts: targetOps.map((op) => ({ opId: op.id, dest, readonly: false })),
  };
}

/** Summary chips shown in the deploy summary card when storage is configured. */
export function summarizeStorageChips(
  definition: JobDefinition | null | undefined,
): StorageChip[] {
  return extractDeployVolumes(definition).map((volume) => ({
    key: volume.id,
    text: `${volume.name} · ${volume.kind === "s3" ? "S3" : "Local"}`,
    kind: volume.kind,
  }));
}
