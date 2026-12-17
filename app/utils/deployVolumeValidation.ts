import type { JobDefinition } from "@nosana/kit";
import type {
  DeployVolume,
  S3Provider,
  S3VolumeForm,
  VolumeKind,
} from "./deployVolumes";

export const VOLUME_NAME_MAX_LENGTH = 64;
const VOLUME_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const VOLUME_DEST_PATTERN = /^\/[^\0]+$/;
const CONTROL_CHARS = /[\r\n\0\t]/;
const WHITESPACE_OR_NULL = /[\s\0]/;

export interface VolumeFieldErrors {
  name?: string;
  bucket?: string;
  url?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  mounts: Record<string, string>;
}

export interface StorageValidationResult {
  byId: Record<string, VolumeFieldErrors>;
  blocker: string | null;
}

interface RawOp {
  type?: string;
  args?: Record<string, unknown>;
}

/** Validates all configured volumes against the `@nosana/kit` job definition schema. */
export function validateDeployVolumes(
  volumes: DeployVolume[],
  definition?: JobDefinition | null,
): StorageValidationResult {
  const nameCounts = new Map<string, number>();
  for (const volume of volumes) {
    if (volume.name) {
      nameCounts.set(volume.name, (nameCounts.get(volume.name) ?? 0) + 1);
    }
  }
  const legacyNames = collectLegacyCreateVolumeNames(definition);
  const destCounts = countMountsPerOpDest(volumes);

  const byId: Record<string, VolumeFieldErrors> = {};
  let hasAnyError = false;
  for (const volume of volumes) {
    const entry = validateSingleVolume(
      volume,
      nameCounts,
      legacyNames,
      destCounts,
    );
    byId[volume.id] = entry;
    if (hasErrors(entry)) hasAnyError = true;
  }

  return {
    byId,
    blocker: hasAnyError ? "Complete storage settings to deploy" : null,
  };
}

function validateVolumeName(
  name: string,
  counts: Map<string, number>,
  legacyNames: Set<string>,
  kind: VolumeKind,
): string | undefined {
  if (!name) return "Give this volume a name.";
  if (name.length > VOLUME_NAME_MAX_LENGTH) {
    return `Name must be at most ${VOLUME_NAME_MAX_LENGTH} characters.`;
  }
  if (!VOLUME_NAME_PATTERN.test(name)) {
    return "Start with a letter or digit; use only letters, digits, _, ., or -.";
  }
  if ((counts.get(name) ?? 0) > 1) return `Duplicate volume name "${name}".`;
  if (kind === "s3" && legacyNames.has(name)) {
    return `Cannot reuse "${name}" from a container/create-volume op for an S3 bucket.`;
  }
  return undefined;
}

function validateS3Bucket(value: string): string | undefined {
  if (!value) return "Enter a bucket name (e.g. my-bucket or my-bucket/prefix).";
  if (value !== value.trim()) return "Remove leading or trailing spaces.";
  if (CONTROL_CHARS.test(value) || value.includes("%%")) {
    return "Bucket cannot contain control characters or %% literals.";
  }
  if (value.startsWith("s3://")) {
    return 'Enter the bucket name without the "s3://" prefix.';
  }
  const stripped = value.replace(/^\/+|\/+$/g, "");
  if (!stripped || stripped.split("/").some((seg) => seg === "..")) {
    return 'Enter a valid bucket[/prefix] without ".." segments.';
  }
  return undefined;
}

function validateParsedEndpointUrl(value: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return "Enter a valid http:// or https:// endpoint URL.";
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return "Endpoint URL cannot include credentials or an empty host.";
  }
  if (parsed.search || parsed.hash) {
    return "Endpoint URL cannot include a query string or fragment.";
  }
  return undefined;
}

function validateS3EndpointUrl(
  value: string,
  provider: S3Provider,
): string | undefined {
  if (provider === "aws") return undefined;
  if (!value) {
    return provider === "r2"
      ? "Enter your Cloudflare R2 endpoint URL."
      : "Enter your S3-compatible endpoint URL.";
  }
  if (value !== value.trim()) return "Remove leading or trailing spaces.";
  if (WHITESPACE_OR_NULL.test(value) || value.includes("%%")) {
    return "Endpoint URL cannot contain spaces or %% literals.";
  }
  if (!/^https?:\/\//.test(value)) {
    return 'Endpoint URL must start with "https://" or "http://".';
  }
  return validateParsedEndpointUrl(value);
}

function validateS3Region(value: string): string | undefined {
  if (!value) return 'Enter a region (e.g. "us-east-1" or "auto").';
  if (WHITESPACE_OR_NULL.test(value) || value.includes("%%")) {
    return "Region cannot contain spaces or %% literals.";
  }
  return undefined;
}

function validateS3Credential(value: string, label: string): string | undefined {
  if (!value) return `Enter your ${label}.`;
  if (value !== value.trim()) return "Remove leading or trailing spaces.";
  if (CONTROL_CHARS.test(value) || value.includes("%%")) {
    return `${label} cannot contain control characters or %% literals.`;
  }
  return undefined;
}

function validateMountDest(
  dest: string,
  destCountsForOp: Map<string, number>,
): string | undefined {
  if (!dest) return "Enter a container mount path (e.g. /storage).";
  if (!VOLUME_DEST_PATTERN.test(dest)) {
    return 'Mount path must be a non-root absolute path starting with "/".';
  }
  if ((destCountsForOp.get(dest) ?? 0) > 1) {
    return `Mount path "${dest}" is already used in this container.`;
  }
  return undefined;
}

function collectLegacyCreateVolumeNames(
  definition: JobDefinition | null | undefined,
): Set<string> {
  const names = new Set<string>();
  const ops = (definition?.ops ?? []) as unknown as RawOp[];
  for (const op of ops) {
    if (
      op?.type === "container/create-volume" &&
      typeof op.args?.name === "string"
    ) {
      names.add(op.args.name);
    }
  }
  return names;
}

function countMountsPerOpDest(
  volumes: DeployVolume[],
): Map<string, Map<string, number>> {
  const counts = new Map<string, Map<string, number>>();
  for (const volume of volumes) {
    for (const mount of volume.mounts) {
      const opMap = counts.get(mount.opId) ?? new Map<string, number>();
      if (mount.dest) opMap.set(mount.dest, (opMap.get(mount.dest) ?? 0) + 1);
      counts.set(mount.opId, opMap);
    }
  }
  return counts;
}

export interface S3FieldErrors {
  bucket?: string;
  url?: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
}

/** Validates S3 volume fields against the shared `@nosana/kit` and node rclone rules. */
export function validateS3VolumeForm(s3: S3VolumeForm): S3FieldErrors {
  return {
    bucket: validateS3Bucket(s3.bucket),
    url: validateS3EndpointUrl(s3.url, s3.provider),
    region: s3.provider === "r2" ? undefined : validateS3Region(s3.region),
    accessKeyId: validateS3Credential(s3.accessKeyId, "Access Key ID"),
    secretAccessKey: validateS3Credential(
      s3.secretAccessKey,
      "Secret Access Key",
    ),
  };
}

function validateSingleVolume(
  volume: DeployVolume,
  nameCounts: Map<string, number>,
  legacyNames: Set<string>,
  destCounts: Map<string, Map<string, number>>,
): VolumeFieldErrors {
  const mounts: Record<string, string> = {};
  for (const mount of volume.mounts) {
    const err = validateMountDest(
      mount.dest,
      destCounts.get(mount.opId) ?? new Map<string, number>(),
    );
    if (err) mounts[mount.opId] = err;
  }

  const errors: VolumeFieldErrors = {
    name: validateVolumeName(volume.name, nameCounts, legacyNames, volume.kind),
    mounts,
  };

  if (volume.kind === "s3") {
    Object.assign(errors, validateS3VolumeForm(volume.s3));
  }

  return errors;
}

function hasErrors(entry: VolumeFieldErrors): boolean {
  return Boolean(
    entry.name ||
      entry.bucket ||
      entry.url ||
      entry.region ||
      entry.accessKeyId ||
      entry.secretAccessKey ||
      Object.keys(entry.mounts).length > 0,
  );
}
