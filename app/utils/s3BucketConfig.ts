import type { S3VolumeForm } from "./deployVolumes";

export const DEFAULT_CORS_ORIGIN = "https://deploy.nosana.com";

export interface ParsedBucketSpec {
  bucket: string;
  basePrefix: string;
}

export interface ResolvedS3Config {
  bucket: string;
  basePrefix: string;
  region: string;
  endpoint?: string;
  forcePathStyle: boolean;
}

/** Splits `bucket/optional/prefix` into bucket name and normalized trailing-slash prefix. */
export function parseBucketSpec(rawBucket: string): ParsedBucketSpec {
  const trimmed = rawBucket.trim().replace(/^\/+/, "");
  const slashIdx = trimmed.indexOf("/");
  if (slashIdx === -1) return { bucket: trimmed, basePrefix: "" };
  const bucket = trimmed.slice(0, slashIdx);
  const rest = trimmed.slice(slashIdx + 1).replace(/^\/+|\/+$/g, "");
  return { bucket, basePrefix: rest ? `${rest}/` : "" };
}

/** Validates and resolves bucket, region, endpoint, and path-style mode for an S3 volume. */
export function resolveS3ClientConfig(s3: S3VolumeForm): ResolvedS3Config {
  const { bucket, basePrefix } = parseBucketSpec(s3.bucket);
  if (!bucket) {
    throw new Error("S3 volume is missing a bucket name.");
  }

  const rawEndpoint = s3.url.trim();
  let endpoint: string | undefined;
  if (rawEndpoint) {
    let parsed: URL;
    try {
      parsed = new URL(rawEndpoint);
    } catch {
      throw new Error(`Invalid S3 endpoint URL: "${rawEndpoint}".`);
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("S3 endpoint URL must use http:// or https://.");
    }
    endpoint = parsed.toString().replace(/\/+$/, "");
  }

  const region = s3.region.trim() || (s3.provider === "r2" ? "auto" : "us-east-1");
  // Dotted AWS bucket names break wildcard TLS on virtual-hosted URLs, so use path-style.
  const forcePathStyle = Boolean(endpoint) || bucket.includes(".");

  return { bucket, basePrefix, region, endpoint, forcePathStyle };
}

export type FolderNameValidation =
  | { ok: true; name: string }
  | { ok: false; reason: string };

/** Rejects empty names or dot segments (`.` / `..`) that browsers normalize out of S3 URLs. */
export function validateFolderName(raw: string): FolderNameValidation {
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return { ok: false, reason: "Enter a folder name." };
  const segments = trimmed.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return {
      ok: false,
      reason: 'Folder names cannot contain empty segments, ".", or "..".',
    };
  }
  return { ok: true, name: trimmed };
}

export interface BreadcrumbItem {
  label: string;
  prefix: string;
}

/** Preserves empty segments (e.g. `a//b/`) so breadcrumb navigation matches exact S3 prefixes. */
export function buildBreadcrumbs(prefix: string): BreadcrumbItem[] {
  const trimmed = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  if (!trimmed) return [];
  const parts = trimmed.split("/");
  return parts.map((part, idx) => ({
    label: part || "(empty)",
    prefix: `${parts.slice(0, idx + 1).join("/")}/`,
  }));
}

/** Ready-to-paste CORS policy JSON for AWS S3 and Cloudflare R2 buckets. */
export function buildCorsSnippet(origin: string): string {
  const allowedOrigin = origin || DEFAULT_CORS_ORIGIN;
  return JSON.stringify(
    [
      {
        AllowedOrigins: [allowedOrigin],
        AllowedMethods: ["GET", "PUT", "POST", "DELETE", "HEAD"],
        AllowedHeaders: ["*"],
        ExposeHeaders: ["ETag", "Content-Length", "Content-Type"],
        MaxAgeSeconds: 3600,
      },
    ],
    null,
    2,
  );
}
