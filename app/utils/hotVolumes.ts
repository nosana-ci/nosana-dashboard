import type {
  DeploymentAttachVolumeBody,
  DeploymentVolume,
  DeploymentVolumeJobResult,
} from "@nosana/api";
import type { JobDefinition } from "@nosana/kit";
import {
  inferS3Provider,
  type DeployVolume,
  type S3VolumeForm,
  type VolumeMount,
} from "./deployVolumes";
import {
  validateS3VolumeForm,
  type S3FieldErrors,
} from "./deployVolumeValidation";

/** Container root where dynamically mounted volumes appear (`ro,rslave` staging). */
export const CONTAINER_VOLUMES_ROOT = "/mnt/nosana/volumes";
/** Maximum concurrently hot-mounted volumes per job (matches node runtime cap). */
export const MAX_HOT_VOLUMES = 10;
export const HOT_VOLUME_NAME_MAX_LENGTH = 63;
export const HOT_VOLUME_TARGET_MAX_LENGTH = 128;

const HOT_VOLUME_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

export interface HotVolumeEligibleOp {
  id: string;
  image: string;
  eligible: boolean;
  reason?: string;
}

export interface HotVolumeOpDraft {
  id: string;
  enabled: boolean;
  target: string;
  readonly: boolean;
}

export interface HotVolumeDraft {
  name: string;
  s3: S3VolumeForm;
  ops: HotVolumeOpDraft[];
}

export interface HotVolumeDraftErrors extends S3FieldErrors {
  name?: string;
  ops?: string;
  targets: Record<string, string>;
}

export interface ResolvedVolumeOp {
  id: string;
  target: string;
  readonly: boolean;
}

interface RawOp {
  id?: unknown;
  type?: unknown;
  args?: {
    image?: unknown;
    volumes?: Array<{ dest?: unknown }>;
  };
}

/** True when an op's explicit volume `dest` occupies or nests under `/mnt/nosana/volumes`. */
export function isStagingPathConflict(dest: string): boolean {
  const normalized = dest.replace(/\/+$/, "");
  return (
    normalized === CONTAINER_VOLUMES_ROOT ||
    normalized.startsWith(`${CONTAINER_VOLUMES_ROOT}/`)
  );
}

/** Lists every `container/run` op from a job definition with hot-mount eligibility. */
export function collectHotVolumeOps(
  definition: JobDefinition | null | undefined,
): HotVolumeEligibleOp[] {
  const ops = (definition?.ops ?? []) as unknown as RawOp[];
  const result: HotVolumeEligibleOp[] = [];
  for (const op of ops) {
    if (op?.type !== "container/run" || typeof op.id !== "string" || !op.id) {
      continue;
    }
    const image = typeof op.args?.image === "string" ? op.args.image : "";
    const conflicts = (op.args?.volumes ?? []).some(
      (vol) => typeof vol?.dest === "string" && isStagingPathConflict(vol.dest),
    );
    result.push({
      id: op.id,
      image,
      eligible: !conflicts,
      reason: conflicts
        ? `Explicitly mounts ${CONTAINER_VOLUMES_ROOT} in the job definition.`
        : undefined,
    });
  }
  return result;
}

/** Validates a volume name (1-63 chars, alphanumeric start, letters/digits/`_`/`.`/`-`). */
export function isValidHotVolumeName(value: string): boolean {
  return (
    value.length >= 1 &&
    value.length <= HOT_VOLUME_NAME_MAX_LENGTH &&
    HOT_VOLUME_NAME_PATTERN.test(value)
  );
}

/** Validates a relative target subpath under `/mnt/nosana/volumes`. */
export function isValidHotVolumeTarget(value: string): boolean {
  if (
    !value ||
    value.length > HOT_VOLUME_TARGET_MAX_LENGTH ||
    value.startsWith("/") ||
    value.endsWith("/")
  ) {
    return false;
  }
  return value.split("/").every((segment) => isValidHotVolumeName(segment));
}

/** True when two relative targets in the same op collide or nest. */
export function targetsOverlap(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/** Resolves the container path inside an op for a relative hot-volume target. */
export function hotVolumePath(target: string): string {
  return `${CONTAINER_VOLUMES_ROOT}/${target}`;
}

export function createEmptyHotVolumeS3(): S3VolumeForm {
  return {
    provider: "aws",
    bucket: "",
    url: "",
    region: "",
    accessKeyId: "",
    secretAccessKey: "",
  };
}

/**
 * Resolves effective per-op targets for a `DeploymentVolume`.
 * When `ops` is omitted by the API, the volume mounts into every eligible op at `volume.name`.
 */
export function resolveVolumeOps(
  volume: DeploymentVolume,
  eligibleOps: readonly HotVolumeEligibleOp[],
): ResolvedVolumeOp[] {
  if (volume.ops?.length) {
    return volume.ops.map((op) => ({
      id: op.id,
      target: op.target || volume.name,
      readonly: Boolean(op.readonly),
    }));
  }
  return eligibleOps
    .filter((op) => op.eligible)
    .map((op) => ({ id: op.id, target: volume.name, readonly: false }));
}

function findTargetConflict(
  opId: string,
  target: string,
  existingVolumes: readonly DeploymentVolume[],
  eligibleOps: readonly HotVolumeEligibleOp[],
): string | undefined {
  for (const vol of existingVolumes) {
    for (const op of resolveVolumeOps(vol, eligibleOps)) {
      if (op.id === opId && targetsOverlap(op.target, target)) {
        return `Overlaps mounted volume "${vol.name}" at "${op.target}".`;
      }
    }
  }
  return undefined;
}

function validateHotVolumeNameField(
  name: string,
  takenNames: ReadonlySet<string>,
): string | undefined {
  if (!name) return "Enter a volume name (e.g. checkpoints).";
  if (!isValidHotVolumeName(name)) {
    return "Use 1-63 chars starting with a letter or digit (letters, digits, _, ., or -).";
  }
  if (takenNames.has(name)) return `Volume "${name}" is already configured.`;
  return undefined;
}

function validateOpTargetDraft(
  op: HotVolumeOpDraft,
  eligibleOps: readonly HotVolumeEligibleOp[],
  existingVolumes: readonly DeploymentVolume[],
): string | undefined {
  const info = eligibleOps.find((item) => item.id === op.id);
  if (!info || !info.eligible) {
    return info?.reason || `Operation "${op.id}" cannot receive hot volumes.`;
  }
  const target = op.target.trim();
  if (!isValidHotVolumeTarget(target)) {
    return "Use a relative subpath (e.g. checkpoints or models/v2) without leading or trailing slashes.";
  }
  return findTargetConflict(op.id, target, existingVolumes, eligibleOps);
}

/** Validates a hot-volume mount form against node & deployment-manager rules. */
export function validateHotVolumeDraft(
  draft: HotVolumeDraft,
  context: {
    eligibleOps: readonly HotVolumeEligibleOp[];
    existingVolumes: readonly DeploymentVolume[];
    staticVolumeNames: readonly string[];
  },
): HotVolumeDraftErrors {
  const takenNames = new Set([
    ...context.staticVolumeNames,
    ...context.existingVolumes.map((v) => v.name),
  ]);
  const targets: Record<string, string> = {};
  const selected = draft.ops.filter((op) => op.enabled);

  for (const op of selected) {
    const err = validateOpTargetDraft(
      op,
      context.eligibleOps,
      context.existingVolumes,
    );
    if (err) targets[op.id] = err;
  }

  return {
    name: validateHotVolumeNameField(draft.name.trim(), takenNames),
    ...validateS3VolumeForm(draft.s3),
    ops:
      selected.length === 0
        ? "Select at least one container to mount into."
        : undefined,
    targets,
  };
}

export function hasHotVolumeDraftErrors(errors: HotVolumeDraftErrors): boolean {
  return Boolean(
    errors.name ||
      errors.bucket ||
      errors.url ||
      errors.region ||
      errors.accessKeyId ||
      errors.secretAccessKey ||
      errors.ops ||
      Object.keys(errors.targets).length > 0,
  );
}

/** Builds the `deployment.volumes.add` request body from a validated draft. */
export function buildAttachVolumeBody(
  draft: HotVolumeDraft,
): DeploymentAttachVolumeBody {
  const name = draft.name.trim();
  const s3 = draft.s3;
  const region = s3.provider === "r2" ? "auto" : s3.region.trim();
  const url = s3.provider === "aws" ? undefined : s3.url.trim() || undefined;
  const ops = draft.ops
    .filter((op) => op.enabled)
    .map((op) => ({
      id: op.id,
      target: op.target.trim() || name,
      readonly: op.readonly,
    }));
  return {
    name,
    volume: {
      type: "s3",
      bucket: s3.bucket.trim(),
      ...(url ? { url } : {}),
      IAM: {
        REGION: region,
        ACCESS_KEY_ID: s3.accessKeyId.trim(),
        SECRET_ACCESS_KEY: s3.secretAccessKey.trim(),
      },
    },
    ops,
  };
}

/** Projects a `DeploymentVolume` from `@nosana/api` into `S3VolumeForm` metadata for display. */
export function deploymentVolumeS3Form(
  volume: DeploymentVolume,
  credentials?: S3VolumeForm,
): S3VolumeForm {
  const url = volume.url ?? credentials?.url ?? "";
  return {
    provider: credentials?.provider ?? inferS3Provider(url),
    bucket: volume.bucket ?? credentials?.bucket ?? "",
    url,
    region: volume.region || credentials?.region || "",
    accessKeyId: credentials?.accessKeyId ?? "",
    secretAccessKey: credentials?.secretAccessKey ?? "",
  };
}

/** Converts a `DeploymentVolume` into container mount rows for `VolumeCard`. */
export function deploymentVolumeMounts(
  volume: DeploymentVolume,
  eligibleOps: readonly HotVolumeEligibleOp[],
): VolumeMount[] {
  return resolveVolumeOps(volume, eligibleOps).map((op) => ({
    opId: op.id,
    dest: hotVolumePath(op.target),
    readonly: op.readonly,
  }));
}

/** Projects a `DeploymentVolume` with known credentials into a `DeployVolume` for the file viewer. */
export function deploymentVolumeToDeployVolume(
  volume: DeploymentVolume,
  eligibleOps: readonly HotVolumeEligibleOp[],
  credentials?: S3VolumeForm,
): DeployVolume | null {
  if (!credentials?.accessKeyId || !credentials?.secretAccessKey) return null;
  return {
    id: volume.id,
    name: volume.name,
    kind: "s3",
    s3: deploymentVolumeS3Form(volume, credentials),
    mounts: deploymentVolumeMounts(volume, eligibleOps),
  };
}

/** Extracts failed job IDs and any cache flush warning from per-job volume mutation results. */
export function summarizeVolumeJobOutcomes(
  jobs: readonly DeploymentVolumeJobResult[],
  volumeName: string,
): { failedJobs: string[]; flushWarning: string } {
  const failedJobs = jobs
    .filter((entry) => entry.status === "failed")
    .map((entry) => entry.job);
  const unFlushed = jobs.find(
    (entry) => entry.flushed === false || Boolean(entry.flushError),
  );
  const flushWarning = unFlushed
    ? unFlushed.flushError ||
      `Volume "${volumeName}" was unmounted, but cached writes could not be fully flushed to S3.`
    : "";
  return { failedJobs, flushWarning };
}
