import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const {
  buildBreadcrumbs,
  buildCorsSnippet,
  parseBucketSpec,
  resolveS3ClientConfig,
  validateFolderName,
} = await import("../app/utils/s3BucketConfig.ts");
const { S3BrowserError, classifyS3Error } = await import(
  "../app/utils/s3Error.ts"
);
const {
  buildAttachmentDisposition,
  decodeS3UrlKey,
  deleteS3Object,
  getS3DownloadUrl,
  listS3Objects,
  uploadS3Object,
} = await import("../app/utils/s3BrowserClient.ts");
const {
  classifyPreviewKind,
  containerPathForKey,
  formatFileSize,
  formatPreviewText,
  safeImageMimeForFile,
  shouldFetchForPreview,
} = await import("../app/utils/s3Preview.ts");

const awsForm = {
  provider: "aws" as const,
  bucket: "examplebucket",
  url: "",
  region: "us-east-1",
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
};

const r2Form = {
  provider: "r2" as const,
  bucket: "my-r2-bucket/checkpoints/v1",
  url: "https://account123.r2.cloudflarestorage.com/",
  region: "",
  accessKeyId: "R2KEY123",
  secretAccessKey: "R2SECRET456",
};

function makeXmlHandler(
  respond: (req: {
    method: string;
    path: string;
    query?: Record<string, string>;
    headers: Record<string, string>;
  }) => { statusCode: number; body?: string; headers?: Record<string, string> },
) {
  return {
    handle: async (
      request: {
        method: string;
        path: string;
        query?: Record<string, string>;
        headers: Record<string, string>;
      },
      options?: { abortSignal?: AbortSignal },
    ) => {
      if (options?.abortSignal?.aborted) {
        const err = new Error("Request aborted");
        err.name = "AbortError";
        throw err;
      }
      const res = respond(request);
      const bytes = new TextEncoder().encode(res.body ?? "");
      return {
        response: {
          statusCode: res.statusCode,
          headers: { "content-type": "application/xml", ...(res.headers ?? {}) },
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(bytes);
              controller.close();
            },
          }),
        },
      };
    },
  };
}

test("parseBucketSpec and resolveS3ClientConfig handle prefixes, dotted AWS buckets, R2 endpoints, and bad URLs", () => {
  assert.deepEqual(parseBucketSpec("my-bucket"), {
    bucket: "my-bucket",
    basePrefix: "",
  });
  assert.deepEqual(parseBucketSpec("/my-bucket/runs/exp-1/"), {
    bucket: "my-bucket",
    basePrefix: "runs/exp-1/",
  });

  const aws = resolveS3ClientConfig(awsForm);
  assert.equal(aws.forcePathStyle, false);
  assert.equal(aws.region, "us-east-1");
  assert.equal(aws.endpoint, undefined);

  const dottedAws = resolveS3ClientConfig({ ...awsForm, bucket: "my.dotted.bucket" });
  assert.equal(dottedAws.forcePathStyle, true);

  const r2 = resolveS3ClientConfig(r2Form);
  assert.equal(r2.endpoint, "https://account123.r2.cloudflarestorage.com");
  assert.equal(r2.region, "auto");
  assert.equal(r2.forcePathStyle, true);
  assert.equal(r2.basePrefix, "checkpoints/v1/");

  const customMinio = resolveS3ClientConfig({
    ...r2Form,
    provider: "custom",
    url: "https://minio.example.com",
    region: "",
  });
  assert.equal(customMinio.region, "us-east-1");
  assert.equal(customMinio.forcePathStyle, true);

  assert.throws(
    () => resolveS3ClientConfig({ ...r2Form, url: "not-a-valid-url" }),
    /Invalid S3 endpoint URL/,
  );
});

test("validateFolderName rejects empty, dot, and parent-traversal folder names", () => {
  assert.deepEqual(validateFolderName("checkpoints"), { ok: true, name: "checkpoints" });
  assert.deepEqual(validateFolderName("/a/b/"), { ok: true, name: "a/b" });
  assert.equal(validateFolderName("   ").ok, false);
  assert.equal(validateFolderName(".").ok, false);
  assert.equal(validateFolderName("..").ok, false);
  assert.equal(validateFolderName("a/../secret").ok, false);
  assert.equal(validateFolderName("a//b").ok, false);
  assert.deepEqual(buildBreadcrumbs("a//b/"), [
    { label: "a", prefix: "a/" },
    { label: "(empty)", prefix: "a//" },
    { label: "b", prefix: "a//b/" },
  ]);
});

test("listS3Objects decodes EncodingType=url keys without double-decoding, trimming, or dropping control chars", async () => {
  let seenQuery: Record<string, string> | undefined;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>my-r2-bucket</Name>
  <EncodingType>url</EncodingType>
  <IsTruncated>true</IsTruncated>
  <NextContinuationToken>tok+1/2=</NextContinuationToken>
  <CommonPrefixes><Prefix>checkpoints/v1/epoch+1/</Prefix></CommonPrefixes>
  <Contents>
    <Key>checkpoints/v1/</Key>
    <LastModified>2026-12-16T00:00:00.000Z</LastModified>
    <ETag>"empty"</ETag>
    <Size>0</Size>
  </Contents>
  <Contents>
    <Key>checkpoints/v1/a%26lt%3Bb.txt</Key>
    <LastModified>2026-12-16T01:23:45.000Z</LastModified>
    <ETag>"abc123"</ETag>
    <Size>2048</Size>
  </Contents>
  <Contents>
    <Key>checkpoints/v1/+spaced.txt+</Key>
    <LastModified>2026-12-16T02:00:00.000Z</LastModified>
    <ETag>"def456"</ETag>
    <Size>10</Size>
  </Contents>
  <Contents>
    <Key>checkpoints/v1/cr%0D.txt</Key>
    <LastModified>2026-12-16T03:00:00.000Z</LastModified>
    <ETag>"ghi789"</ETag>
    <Size>4</Size>
  </Contents>
</ListBucketResult>`;

  const page = await listS3Objects(r2Form, {
    requestHandler: makeXmlHandler((req) => {
      seenQuery = req.query;
      return { statusCode: 200, body: xml };
    }),
  });

  assert.equal(seenQuery?.["encoding-type"], "url");
  assert.equal(page.truncated, true);
  assert.equal(page.nextCursor, "tok+1/2=");
  assert.deepEqual(page.folders, [
    {
      prefix: "checkpoints/v1/epoch 1/",
      relativePrefix: "epoch 1/",
      name: "epoch 1",
    },
  ]);
  assert.deepEqual(
    page.objects.map((o) => o.name),
    ["a&lt;b.txt", " spaced.txt ", "cr\r.txt"],
  );
  assert.equal(decodeS3UrlKey("a%26lt%3Bb.txt"), "a&lt;b.txt");
});

test("getS3DownloadUrl generates presigned attachment URL with UNSIGNED-PAYLOAD and no checksum params", async () => {
  const url = await getS3DownloadUrl(
    { ...r2Form, bucket: "my.bucket/runs" },
    "runs/model final.safetensors",
    'model "final".safetensors',
  );
  const parsed = new URL(url);
  assert.equal(parsed.origin, "https://account123.r2.cloudflarestorage.com");
  assert.equal(parsed.pathname, "/my.bucket/runs/model%20final.safetensors");
  assert.equal(parsed.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  assert.equal(parsed.searchParams.get("X-Amz-Content-Sha256"), "UNSIGNED-PAYLOAD");
  assert.equal(parsed.searchParams.get("X-Amz-Expires"), "300");
  assert.match(parsed.searchParams.get("X-Amz-Signature") ?? "", /^[0-9a-f]{64}$/);
  assert.equal(
    parsed.searchParams.get("response-content-disposition"),
    buildAttachmentDisposition('model "final".safetensors'),
  );
  assert.equal(
    buildAttachmentDisposition("it's (1)*.txt"),
    'attachment; filename="it\'s (1)*.txt"; filename*=UTF-8\'\'it%27s%20%281%29%2A.txt',
  );
  assert.equal(parsed.searchParams.get("x-amz-checksum-mode"), null);
});

test("uploadS3Object sends If-None-Match when guarded and surfaces HTTP 412 as conflict", async () => {
  let seenIfNoneMatch: string | undefined;
  await assert.rejects(
    () =>
      uploadS3Object(r2Form, "checkpoints/v1/ckpt.pt", "data", {
        ifNoneMatch: true,
        requestHandler: makeXmlHandler((req) => {
          seenIfNoneMatch = req.headers["if-none-match"];
          return {
            statusCode: 412,
            body: "<Error><Code>PreconditionFailed</Code><Message>Exists</Message></Error>",
          };
        }),
      }),
    (err: unknown) => err instanceof S3BrowserError && err.kind === "conflict",
  );
  assert.equal(seenIfNoneMatch, "*");

  let deletedPath = "";
  await deleteS3Object(r2Form, "checkpoints/v1/ckpt.pt", {
    requestHandler: makeXmlHandler((req) => {
      deletedPath = req.path;
      return { statusCode: 204 };
    }),
  });
  assert.equal(deletedPath, "/my-r2-bucket/checkpoints/v1/ckpt.pt");
});

test("classifyS3Error distinguishes CORS, mixed content, offline, region redirect, auth, and conflict", () => {
  const mixed = classifyS3Error(new TypeError("Failed to fetch"), {
    endpoint: "http://minio.local:9000",
    pageProtocol: "https:",
    online: true,
  });
  assert.equal(mixed.kind, "other");
  assert.match(mixed.message, /mixed content/i);

  const offline = classifyS3Error(new TypeError("Failed to fetch"), {
    online: false,
  });
  assert.equal(offline.kind, "other");
  assert.match(offline.message, /offline/i);

  const cors = classifyS3Error(new TypeError("Failed to fetch"), {
    endpoint: "https://acct.r2.cloudflarestorage.com",
    pageProtocol: "https:",
    online: true,
  });
  assert.equal(cors.kind, "cors");

  const redirect = classifyS3Error({
    name: "PermanentRedirect",
    $metadata: { httpStatusCode: 301 },
  });
  assert.equal(redirect.kind, "other");
  assert.match(redirect.message, /region mismatch/i);

  const auth = classifyS3Error({
    Code: "InvalidAccessKeyId",
    message: "Bad key",
    $metadata: { httpStatusCode: 403 },
  });
  assert.equal(auth.kind, "auth");

  const unknownHead403 = classifyS3Error({
    name: "403",
    message: "UnknownError",
    $metadata: { httpStatusCode: 403 },
  });
  assert.equal(unknownHead403.kind, "auth");
  assert.match(unknownHead403.message, /Access denied by bucket/);
});

test("uploadS3Object multipart sends If-None-Match on CompleteMultipartUpload and aborts on 412 conflict", async () => {
  const seenCalls: Array<{ method: string; query?: Record<string, string>; ifNoneMatch?: string }> = [];
  const bigBody = new Uint8Array(10 * 1024 * 1024 + 64);

  await assert.rejects(
    () =>
      uploadS3Object(r2Form, "checkpoints/v1/big.bin", bigBody, {
        ifNoneMatch: true,
        requestHandler: makeXmlHandler((req) => {
          seenCalls.push({
            method: req.method,
            query: req.query,
            ifNoneMatch: req.headers["if-none-match"],
          });
          if (req.method === "POST" && req.query && "uploads" in req.query) {
            return {
              statusCode: 200,
              body: "<InitiateMultipartUploadResult><UploadId>up-1</UploadId></InitiateMultipartUploadResult>",
            };
          }
          if (req.method === "PUT") {
            return { statusCode: 200, headers: { etag: '"part-etag"' } };
          }
          if (req.method === "POST" && req.query?.uploadId === "up-1") {
            return {
              statusCode: 412,
              body: "<Error><Code>PreconditionFailed</Code><Message>Exists</Message></Error>",
            };
          }
          if (req.method === "DELETE" && req.query?.uploadId === "up-1") {
            return { statusCode: 204 };
          }
          return { statusCode: 200 };
        }),
      }),
    (err: unknown) => err instanceof S3BrowserError && err.kind === "conflict",
  );

  const completeCall = seenCalls.find(
    (c) => c.method === "POST" && c.query?.uploadId === "up-1",
  );
  assert.equal(completeCall?.ifNoneMatch, "*");
  assert.ok(
    seenCalls.some((c) => c.method === "DELETE" && c.query?.uploadId === "up-1"),
    "expected AbortMultipartUpload after 412 failure",
  );
});

test("uploadS3Object respects AbortSignal without wrapping AbortError as CORS", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () =>
      uploadS3Object(r2Form, "checkpoints/v1/abort.txt", "hello", {
        signal: controller.signal,
        requestHandler: makeXmlHandler(() => ({ statusCode: 200 })),
      }),
    (err: unknown) => err instanceof Error && err.name === "AbortError",
  );
});

test("preview utilities enforce allow-listed image MIME, extensionless fetch, and safe classification", () => {
  assert.equal(formatFileSize(0), "0 B");
  assert.equal(formatFileSize(1536), "1.5 KB");
  assert.equal(formatFileSize(5 * 1024 * 1024), "5 MB");

  assert.equal(classifyPreviewKind("config.json"), "text");
  assert.equal(classifyPreviewKind(".env"), "text");
  assert.equal(classifyPreviewKind(".gitignore"), "text");
  assert.equal(classifyPreviewKind("chart.png"), "image");
  assert.equal(classifyPreviewKind("icon.svg", "image/svg+xml"), "text");
  assert.equal(classifyPreviewKind("page.html", "text/html"), "text");
  assert.equal(classifyPreviewKind("model.safetensors"), "binary");

  // Server-supplied SVG/HTML MIME on a .png must be forced to image/png (never svg/html).
  assert.equal(safeImageMimeForFile("evil.png", "image/svg+xml"), "image/png");
  assert.equal(safeImageMimeForFile("evil.png", "text/html"), "image/png");
  assert.equal(safeImageMimeForFile("icon.svg", "image/svg+xml"), null);
  assert.equal(safeImageMimeForFile("photo", "image/webp; charset=utf-8"), "image/webp");
  assert.equal(safeImageMimeForFile("photo", "image/svg+xml"), null);

  // Extensionless files can be fetched for MIME inspection; known binaries cannot.
  assert.equal(shouldFetchForPreview("README", 500), true);
  assert.equal(shouldFetchForPreview("Makefile", 1200), true);
  assert.equal(shouldFetchForPreview("model.safetensors", 500), false);
  assert.equal(shouldFetchForPreview("README", 5 * 1024 * 1024), false);

  assert.equal(
    containerPathForKey("epoch-1/weights.pt", "/workspace/checkpoints/"),
    "/workspace/checkpoints/epoch-1/weights.pt",
  );
  assert.equal(containerPathForKey("a.txt", undefined), null);
  assert.equal(
    formatPreviewText('{"a":1}', "config.json"),
    '{\n  "a": 1\n}',
  );
  const corsSnippet = buildCorsSnippet("https://deploy.nosana.com");
  assert.match(corsSnippet, /"ETag"/);
  assert.match(corsSnippet, /"POST"/);
});
