import type {
  ListObjectsV2CommandOutput,
  S3Client,
  S3ClientConfig,
} from "@aws-sdk/client-s3";
import type { S3VolumeForm } from "./deployVolumes";
import { parseBucketSpec, resolveS3ClientConfig } from "./s3BucketConfig";
import {
  S3BrowserError,
  classifyS3Error,
  isAbortError,
} from "./s3Error";

export interface S3FolderEntry {
  /** Full key prefix in bucket (e.g. "base/checkpoints/"). */
  prefix: string;
  /** Relative prefix below volume basePrefix (e.g. "checkpoints/"). */
  relativePrefix: string;
  /** Display folder name without trailing slash. */
  name: string;
}

export interface S3ObjectEntry {
  /** Full key in bucket. */
  key: string;
  /** Key relative to volume basePrefix. */
  relativeKey: string;
  /** Leaf filename. */
  name: string;
  size: number;
  lastModified: string;
  etag: string;
}

export interface S3ListPage {
  folders: S3FolderEntry[];
  objects: S3ObjectEntry[];
  nextCursor: string | null;
  truncated: boolean;
}

export interface UploadS3Options {
  contentType?: string;
  ifNoneMatch?: boolean;
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
  requestHandler?: S3ClientConfig["requestHandler"];
}

const MULTIPART_THRESHOLD_BYTES = 10 * 1024 * 1024;
const PRESIGN_EXPIRY_SECONDS = 300;

type AwsModules = {
  s3: typeof import("@aws-sdk/client-s3");
  presigner: typeof import("@aws-sdk/s3-request-presigner");
  storage: typeof import("@aws-sdk/lib-storage");
};

interface ClientContext {
  client: S3Client;
  bucket: string;
  basePrefix: string;
  endpoint?: string;
}

let sdkPromise: Promise<AwsModules> | null = null;

function loadAwsSdk(): Promise<AwsModules> {
  if (!sdkPromise) {
    sdkPromise = Promise.all([
      import("@aws-sdk/client-s3"),
      import("@aws-sdk/s3-request-presigner"),
      import("@aws-sdk/lib-storage"),
    ])
      .then(([s3, presigner, storage]) => ({ s3, presigner, storage }))
      .catch((err) => {
        sdkPromise = null;
        throw err;
      });
  }
  return sdkPromise;
}

/** Decodes an S3 `encoding-type=url` key/prefix without trimming real whitespace. */
export function decodeS3UrlKey(encoded: string): string {
  try {
    return decodeURIComponent(encoded.replace(/\+/g, " "));
  } catch {
    return encoded;
  }
}

/** Formats RFC 5987 Content-Disposition header for presigned attachment downloads. */
export function buildAttachmentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function stripPrefix(value: string, prefix: string): string {
  return prefix && value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

function leafName(path: string): string {
  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  const idx = trimmed.lastIndexOf("/");
  return idx === -1 ? trimmed : trimmed.slice(idx + 1);
}

function decodeIfUrlEncoded(value: string, encodingType?: string): string {
  return encodingType === "url" ? decodeS3UrlKey(value) : value;
}

function mapListOutput(
  out: ListObjectsV2CommandOutput,
  basePrefix: string,
  fullPrefix: string,
): S3ListPage {
  const enc = out.EncodingType;
  const folders: S3FolderEntry[] = (out.CommonPrefixes ?? [])
    .map((item) => decodeIfUrlEncoded(item.Prefix ?? "", enc))
    .filter((prefix) => Boolean(prefix) && prefix !== fullPrefix)
    .map((prefix) => ({
      prefix,
      relativePrefix: stripPrefix(prefix, basePrefix),
      name: leafName(prefix),
    }));

  const objects: S3ObjectEntry[] = (out.Contents ?? [])
    .map((item) => {
      const key = decodeIfUrlEncoded(item.Key ?? "", enc);
      return {
        key,
        relativeKey: stripPrefix(key, basePrefix),
        name: leafName(key),
        size: item.Size ?? 0,
        lastModified: item.LastModified ? item.LastModified.toISOString() : "",
        etag: (item.ETag ?? "").replace(/^"|"$/g, ""),
      };
    })
    .filter((obj) => Boolean(obj.key) && obj.key !== fullPrefix);

  return {
    folders,
    objects,
    nextCursor: out.NextContinuationToken ?? null,
    truncated: Boolean(out.IsTruncated),
  };
}

async function openClientContext(
  s3: S3VolumeForm,
  requestHandler?: S3ClientConfig["requestHandler"],
): Promise<{ sdk: AwsModules; ctx: ClientContext }> {
  let resolved;
  try {
    resolved = resolveS3ClientConfig(s3);
  } catch (err) {
    throw new S3BrowserError(
      "other",
      err instanceof Error ? err.message : "Invalid S3 volume configuration.",
    );
  }
  const sdk = await loadAwsSdk();
  const client = new sdk.s3.S3Client({
    region: resolved.region,
    endpoint: resolved.endpoint,
    forcePathStyle: resolved.forcePathStyle,
    // Avoid unsolicited CRC32 headers that break Cloudflare R2 / MinIO CORS preflights.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: s3.accessKeyId.trim(),
      secretAccessKey: s3.secretAccessKey.trim(),
    },
    ...(requestHandler ? { requestHandler } : {}),
  });
  return {
    sdk,
    ctx: {
      client,
      bucket: resolved.bucket,
      basePrefix: resolved.basePrefix,
      endpoint: resolved.endpoint,
    },
  };
}

/** Lists folders and files under a relative prefix inside an S3 volume. */
export async function listS3Objects(
  s3: S3VolumeForm,
  options: {
    relativePrefix?: string;
    cursor?: string | null;
    maxKeys?: number;
    signal?: AbortSignal;
    requestHandler?: S3ClientConfig["requestHandler"];
  } = {},
): Promise<S3ListPage> {
  const { sdk, ctx } = await openClientContext(s3, options.requestHandler);
  const fullPrefix = `${ctx.basePrefix}${options.relativePrefix ?? ""}`;
  try {
    const out = await ctx.client.send(
      new sdk.s3.ListObjectsV2Command({
        Bucket: ctx.bucket,
        Delimiter: "/",
        EncodingType: "url",
        MaxKeys: options.maxKeys ?? 100,
        ...(fullPrefix ? { Prefix: fullPrefix } : {}),
        ...(options.cursor ? { ContinuationToken: options.cursor } : {}),
      }),
      { abortSignal: options.signal },
    );
    return mapListOutput(out, ctx.basePrefix, fullPrefix);
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw classifyS3Error(err, { endpoint: ctx.endpoint });
  } finally {
    ctx.client.destroy();
  }
}

/** Generates a short-lived presigned GET URL that streams downloads via the browser. */
export async function getS3DownloadUrl(
  s3: S3VolumeForm,
  fullKey: string,
  filename: string,
): Promise<string> {
  const { sdk, ctx } = await openClientContext(s3);
  try {
    const command = new sdk.s3.GetObjectCommand({
      Bucket: ctx.bucket,
      Key: fullKey,
      ResponseContentDisposition: buildAttachmentDisposition(filename),
    });
    return await sdk.presigner.getSignedUrl(ctx.client, command, {
      expiresIn: PRESIGN_EXPIRY_SECONDS,
    });
  } catch (err) {
    throw classifyS3Error(err, { endpoint: ctx.endpoint });
  } finally {
    ctx.client.destroy();
  }
}

/** Fetches a small object's bytes and metadata for inline preview. */
export async function fetchS3Object(
  s3: S3VolumeForm,
  fullKey: string,
  options: {
    signal?: AbortSignal;
    requestHandler?: S3ClientConfig["requestHandler"];
  } = {},
): Promise<{
  blob: Blob;
  contentType: string;
  lastModified?: string;
  size?: number;
}> {
  const { sdk, ctx } = await openClientContext(s3, options.requestHandler);
  try {
    const out = await ctx.client.send(
      new sdk.s3.GetObjectCommand({ Bucket: ctx.bucket, Key: fullKey }),
      { abortSignal: options.signal },
    );
    const bytes = out.Body ? await out.Body.transformToByteArray() : new Uint8Array();
    const contentType = out.ContentType || "application/octet-stream";
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: contentType }),
      contentType,
      lastModified: out.LastModified?.toISOString(),
      size: typeof out.ContentLength === "number" ? out.ContentLength : bytes.byteLength,
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw classifyS3Error(err, { endpoint: ctx.endpoint });
  } finally {
    ctx.client.destroy();
  }
}

function bodyByteLength(body: File | Blob | Uint8Array | string): number {
  if (body instanceof Blob) return body.size;
  if (typeof body === "string") return new TextEncoder().encode(body).byteLength;
  return body.byteLength;
}

async function runMultipartUpload(
  sdk: AwsModules,
  ctx: ClientContext,
  params: { key: string; body: File | Blob | Uint8Array | string; contentType: string; totalSize: number },
  options: UploadS3Options,
): Promise<void> {
  const upload = new sdk.storage.Upload({
    client: ctx.client,
    params: {
      Bucket: ctx.bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType,
      ...(options.ifNoneMatch ? { IfNoneMatch: "*" } : {}),
    },
  });
  let abortCleanup: Promise<void> | null = null;
  const onAbort = () => {
    abortCleanup = upload.abort().catch(() => {});
  };
  if (options.signal) {
    if (options.signal.aborted) onAbort();
    else options.signal.addEventListener("abort", onAbort, { once: true });
  }
  if (options.onProgress) {
    upload.on("httpUploadProgress", (p) => {
      options.onProgress?.(p.loaded ?? 0, p.total ?? params.totalSize);
    });
  }
  try {
    await upload.done();
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
    if (abortCleanup) await abortCleanup;
  }
}

/** Uploads a File, Blob, Uint8Array, or string; uses multipart upload for large files. */
export async function uploadS3Object(
  s3: S3VolumeForm,
  fullKey: string,
  body: File | Blob | Uint8Array | string,
  options: UploadS3Options = {},
): Promise<void> {
  const { sdk, ctx } = await openClientContext(s3, options.requestHandler);
  const contentType = options.contentType || "application/octet-stream";
  const totalSize = bodyByteLength(body);

  try {
    if (totalSize > MULTIPART_THRESHOLD_BYTES) {
      await runMultipartUpload(sdk, ctx, { key: fullKey, body, contentType, totalSize }, options);
      return;
    }
    await ctx.client.send(
      new sdk.s3.PutObjectCommand({
        Bucket: ctx.bucket,
        Key: fullKey,
        Body: body,
        ContentType: contentType,
        ...(options.ifNoneMatch ? { IfNoneMatch: "*" } : {}),
      }),
      { abortSignal: options.signal },
    );
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw classifyS3Error(err, { endpoint: ctx.endpoint });
  } finally {
    ctx.client.destroy();
  }
}

/** Deletes a single object from the S3 volume. */
export async function deleteS3Object(
  s3: S3VolumeForm,
  fullKey: string,
  options: {
    signal?: AbortSignal;
    requestHandler?: S3ClientConfig["requestHandler"];
  } = {},
): Promise<void> {
  const { sdk, ctx } = await openClientContext(s3, options.requestHandler);
  try {
    await ctx.client.send(
      new sdk.s3.DeleteObjectCommand({ Bucket: ctx.bucket, Key: fullKey }),
      { abortSignal: options.signal },
    );
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw classifyS3Error(err, { endpoint: ctx.endpoint });
  } finally {
    ctx.client.destroy();
  }
}
