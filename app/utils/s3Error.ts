export type S3BrowserErrorKind =
  | "cors"
  | "auth"
  | "not-found"
  | "conflict"
  | "other";

export class S3BrowserError extends Error {
  readonly kind: S3BrowserErrorKind;
  readonly code?: string;
  readonly status?: number;

  constructor(
    kind: S3BrowserErrorKind,
    message: string,
    options?: { code?: string; status?: number },
  ) {
    super(message);
    this.name = "S3BrowserError";
    this.kind = kind;
    this.code = options?.code;
    this.status = options?.status;
  }
}

const AUTH_CODES = new Set([
  "AccessDenied",
  "InvalidAccessKeyId",
  "SignatureDoesNotMatch",
]);
const NOT_FOUND_CODES = new Set(["NoSuchBucket", "NoSuchKey", "NotFound"]);
const REDIRECT_CODES = new Set([
  "PermanentRedirect",
  "AuthorizationHeaderMalformed",
]);

interface SdkErrorShape {
  name?: string;
  Code?: string;
  message?: string;
  $metadata?: { httpStatusCode?: number };
}

export function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === "AbortError") return true;
  return err instanceof Error && err.name === "AbortError";
}

function classifyNetworkFailure(
  endpoint?: string,
  pageProtocol?: string,
  online?: boolean,
): S3BrowserError {
  if (online === false) {
    return new S3BrowserError(
      "other",
      "You appear to be offline. Check your network connection and retry.",
    );
  }
  if (pageProtocol === "https:" && endpoint?.startsWith("http://")) {
    return new S3BrowserError(
      "other",
      "This page is served over HTTPS, so the browser blocked an insecure http:// S3 endpoint (mixed content).",
    );
  }
  return new S3BrowserError(
    "cors",
    "The browser could not reach this bucket — CORS is likely not configured for this origin yet.",
  );
}

interface HttpErrorRule {
  kind: S3BrowserErrorKind;
  status: number;
  codes: Set<string>;
  fallback: string;
}

const HTTP_ERROR_RULES: HttpErrorRule[] = [
  {
    kind: "conflict",
    status: 412,
    codes: new Set(["PreconditionFailed"]),
    fallback: "A file with this name already exists in this folder.",
  },
  {
    kind: "auth",
    status: 403,
    codes: AUTH_CODES,
    fallback:
      "Access denied by bucket. Verify the Access Key ID, Secret Access Key, and bucket permissions.",
  },
  {
    kind: "not-found",
    status: 404,
    codes: NOT_FOUND_CODES,
    fallback: "The requested bucket or object was not found.",
  },
  {
    kind: "other",
    status: 301,
    codes: REDIRECT_CODES,
    fallback:
      "Bucket region mismatch (HTTP 301). Specify the bucket's region in the volume configuration.",
  },
];

function classifyHttpStatus(
  status: number,
  code: string | undefined,
  message: string,
): S3BrowserError {
  const rule = HTTP_ERROR_RULES.find(
    (r) => r.status === status || (code ? r.codes.has(code) : false),
  );
  if (rule) {
    const resolvedMessage = rule.kind === "conflict" ? rule.fallback : message || rule.fallback;
    return new S3BrowserError(rule.kind, resolvedMessage, { code, status });
  }
  return new S3BrowserError(
    "other",
    message || `S3 request failed with HTTP ${status}.`,
    { code, status },
  );
}

function extractSdkErrorFields(err: unknown) {
  const shape = (err ?? {}) as SdkErrorShape;
  const status = shape.$metadata?.httpStatusCode;
  const fallbackCode = shape.name !== "Error" ? shape.name : undefined;
  const rawMessage = typeof shape.message === "string" ? shape.message.trim() : "";
  const message = rawMessage.toLowerCase() === "unknownerror" ? "" : rawMessage;
  return {
    status: typeof status === "number" && status > 0 ? status : null,
    code: shape.Code || fallbackCode,
    message,
  };
}

function resolveNetworkContext(context?: {
  endpoint?: string;
  pageProtocol?: string;
  online?: boolean;
}) {
  const defaultProtocol =
    typeof window !== "undefined" ? window.location.protocol : undefined;
  const defaultOnline =
    typeof navigator !== "undefined" ? navigator.onLine : undefined;
  return {
    endpoint: context?.endpoint,
    protocol: context?.pageProtocol ?? defaultProtocol,
    online: context?.online ?? defaultOnline,
  };
}

/** Translates AWS SDK exceptions and network failures into typed S3BrowserError instances. */
export function classifyS3Error(
  err: unknown,
  context?: { endpoint?: string; pageProtocol?: string; online?: boolean },
): S3BrowserError {
  if (err instanceof S3BrowserError) return err;

  const { status, code, message } = extractSdkErrorFields(err);
  if (status !== null) return classifyHttpStatus(status, code, message);

  if (err instanceof TypeError) {
    const net = resolveNetworkContext(context);
    return classifyNetworkFailure(net.endpoint, net.protocol, net.online);
  }
  return new S3BrowserError("other", message || "S3 request failed.", { code });
}
