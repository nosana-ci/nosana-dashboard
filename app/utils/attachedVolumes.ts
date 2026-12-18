import type {
  DeploymentAttachVolumeBody,
  DeploymentVolume,
  DeploymentVolumeJobResult,
} from "@nosana/api";
import {
  defaultVolumeTarget,
  volumeTargetProblem,
  volumeTargetsOverlap,
  type JobDefinition,
} from "@nosana/kit";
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

/** Maximum cloud volumes mounted per job (matches the node and deployment manager cap). */
export const MAX_VOLUMES_PER_JOB = 10;
export const ATTACHED_VOLUME_NAME_MAX_LENGTH = 63;

const ATTACHED_VOLUME_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

/** A volume a `container/run` op mounts itself through `op.args.volumes`. */
export interface OpVolumeMount {
  name: string;
  dest: string;
}

/** A `container/run` op of the active revision, the only kind that takes volumes. */
export interface ContainerOp {
  id: string;
  image: string;
  volumes: OpVolumeMount[];
}

export interface AttachVolumeOpDraft {
  id: string;
  enabled: boolean;
  target: string;
  readonly: boolean;
}

export interface AttachVolumeDraft {
  name: string;
  s3: S3VolumeForm;
  ops: AttachVolumeOpDraft[];
}

export interface AttachVolumeDraftErrors extends S3FieldErrors {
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
    volumes?: Array<{ name?: unknown; dest?: unknown }>;
  };
}

/** Lists every `container/run` op of a job definition with the volumes it mounts itself. */
export function collectContainerOps(
  definition: JobDefinition | null | undefined,
): ContainerOp[] {
  const ops = (definition?.ops ?? []) as unknown as RawOp[];
  const result: ContainerOp[] = [];
  for (const op of ops) {
    if (op?.type !== "container/run" || typeof op.id !== "string" || !op.id) {
      continue;
    }
    result.push({
      id: op.id,
      image: typeof op.args?.image === "string" ? op.args.image : "",
      volumes: (op.args?.volumes ?? []).filter(
        (vol): vol is OpVolumeMount =>
          typeof vol?.name === "string" && typeof vol.dest === "string",
      ),
    });
  }
  return result;
}

/** Validates a volume name (1-63 chars, alphanumeric start, letters/digits/`_`/`.`/`-`). */
export function isValidAttachedVolumeName(value: string): boolean {
  return (
    value.length >= 1 &&
    value.length <= ATTACHED_VOLUME_NAME_MAX_LENGTH &&
    ATTACHED_VOLUME_NAME_PATTERN.test(value)
  );
}

export function createEmptyAttachS3(): S3VolumeForm {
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
 * Where each op sees a `DeploymentVolume`, by the deployment manager's rule:
 * its explicit `ops` that name a container op, at the default target unless
 * one is given, or, when it has none, every container op at the default
 * target, unless an op mounts the volume itself in the job definition.
 */
export function resolveVolumeOps(
  volume: Pick<DeploymentVolume, "name" | "ops">,
  containerOps: readonly ContainerOp[],
): ResolvedVolumeOp[] {
  const target = defaultVolumeTarget(volume.name);
  if (volume.ops?.length) {
    return volume.ops
      .filter((op) => containerOps.some((item) => item.id === op.id))
      .map((op) => ({
        id: op.id,
        target: op.target || target,
        readonly: Boolean(op.readonly),
      }));
  }
  const mountedByDefinition = containerOps.some((op) =>
    op.volumes.some((vol) => vol.name === volume.name),
  );
  if (mountedByDefinition) return [];
  return containerOps.map((op) => ({ id: op.id, target, readonly: false }));
}

/** The other volumes an op sees: its own from the job definition and the deployment's. */
function otherMountsOf(
  op: ContainerOp,
  existingVolumes: readonly DeploymentVolume[],
  containerOps: readonly ContainerOp[],
): OpVolumeMount[] {
  const attached = existingVolumes.flatMap((vol) =>
    resolveVolumeOps(vol, containerOps)
      .filter((resolved) => resolved.id === op.id)
      .map((resolved) => ({ name: vol.name, dest: resolved.target })),
  );
  return [...op.volumes, ...attached];
}

function findTargetConflict(
  op: ContainerOp,
  target: string,
  existingVolumes: readonly DeploymentVolume[],
  containerOps: readonly ContainerOp[],
): string | undefined {
  const other = otherMountsOf(op, existingVolumes, containerOps).find((mount) =>
    volumeTargetsOverlap(mount.dest, target),
  );
  return other
    ? `Overlaps volume "${other.name}" mounted at ${other.dest}.`
    : undefined;
}

function validateVolumeNameField(
  name: string,
  takenNames: ReadonlySet<string>,
): string | undefined {
  if (!name) return "Enter a volume name (e.g. checkpoints).";
  if (!isValidAttachedVolumeName(name)) {
    return "Use 1-63 chars starting with a letter or digit (letters, digits, _, ., or -).";
  }
  if (takenNames.has(name)) return `Volume "${name}" is already configured.`;
  return undefined;
}

/** The target an op draft asks for: an empty field means the placeholder's default. */
function draftTarget(draft: AttachVolumeOpDraft, volumeName: string): string {
  return draft.target.trim() || defaultVolumeTarget(volumeName);
}

function validateOpTargetDraft(
  draft: AttachVolumeOpDraft,
  volumeName: string,
  context: {
    containerOps: readonly ContainerOp[];
    existingVolumes: readonly DeploymentVolume[];
  },
): string | undefined {
  const { containerOps, existingVolumes } = context;
  const op = containerOps.find((item) => item.id === draft.id);
  if (!op) return `Operation "${draft.id}" is not in the active revision.`;
  const target = draftTarget(draft, volumeName);
  const problem = volumeTargetProblem(target);
  if (problem) return problem;
  return findTargetConflict(op, target, existingVolumes, containerOps);
}

/** Validates the attach-volume form with the node's and deployment manager's rules. */
export function validateAttachVolumeDraft(
  draft: AttachVolumeDraft,
  context: {
    containerOps: readonly ContainerOp[];
    existingVolumes: readonly DeploymentVolume[];
    staticVolumeNames: readonly string[];
  },
): AttachVolumeDraftErrors {
  const takenNames = new Set([
    ...context.staticVolumeNames,
    ...context.existingVolumes.map((v) => v.name),
  ]);
  const targets: Record<string, string> = {};
  const selected = draft.ops.filter((op) => op.enabled);

  for (const op of selected) {
    const err = validateOpTargetDraft(op, draft.name.trim(), context);
    if (err) targets[op.id] = err;
  }

  return {
    name: validateVolumeNameField(draft.name.trim(), takenNames),
    ...validateS3VolumeForm(draft.s3),
    ops:
      selected.length === 0
        ? "Select at least one container to mount into."
        : undefined,
    targets,
  };
}

export function hasAttachVolumeDraftErrors(errors: AttachVolumeDraftErrors): boolean {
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
  draft: AttachVolumeDraft,
): DeploymentAttachVolumeBody {
  const name = draft.name.trim();
  const s3 = draft.s3;
  const region = s3.provider === "r2" ? "auto" : s3.region.trim();
  const url = s3.provider === "aws" ? undefined : s3.url.trim() || undefined;
  const ops = draft.ops
    .filter((op) => op.enabled)
    .map((op) => ({
      id: op.id,
      target: draftTarget(op, name),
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
  containerOps: readonly ContainerOp[],
): VolumeMount[] {
  return resolveVolumeOps(volume, containerOps).map((op) => ({
    opId: op.id,
    dest: op.target,
    readonly: op.readonly,
  }));
}

/** Projects a `DeploymentVolume` with known credentials into a `DeployVolume` for the file viewer. */
export function deploymentVolumeToDeployVolume(
  volume: DeploymentVolume,
  containerOps: readonly ContainerOp[],
  credentials?: S3VolumeForm,
): DeployVolume | null {
  if (!credentials?.accessKeyId || !credentials?.secretAccessKey) return null;
  return {
    id: volume.id,
    name: volume.name,
    kind: "s3",
    s3: deploymentVolumeS3Form(volume, credentials),
    mounts: deploymentVolumeMounts(volume, containerOps),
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
