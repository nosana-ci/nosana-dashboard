export const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

export type FilePreviewKind = "text" | "image" | "binary";

const TEXT_EXTENSIONS = new Set([
  "txt",
  "log",
  "json",
  "jsonl",
  "yaml",
  "yml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "md",
  "markdown",
  "csv",
  "tsv",
  "xml",
  "py",
  "sh",
  "bash",
  "ts",
  "js",
  "mjs",
  "cjs",
  "css",
  "scss",
  "sql",
  "dockerfile",
  "gitignore",
]);

/** Allow-listed raster image MIME types safe for same-origin blob URLs. */
const SAFE_IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  ico: "image/x-icon",
};

const SAFE_IMAGE_MIMES = new Set([
  ...Object.values(SAFE_IMAGE_MIME_BY_EXT),
  "image/vnd.microsoft.icon",
]);

const SAFE_TEXT_MIME_TOKENS = ["json", "yaml", "xml"];
const RAW_TEXT_ONLY_EXTENSIONS = new Set(["svg", "html", "htm"]);

/** Formats byte counts into compact human-readable sizes (B, KB, MB, GB, TB). */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exp = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** exp;
  const decimals = exp === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${Number(value.toFixed(decimals))} ${units[exp]}`;
}

function extractExtension(filename: string): string {
  const lower = filename.toLowerCase();
  const dotIdx = lower.lastIndexOf(".");
  // Handle dotfiles like `.env` and `.gitignore` as well as normal `foo.json`.
  return dotIdx >= 0 ? lower.slice(dotIdx + 1) : "";
}

function normalizedMime(contentType?: string): string {
  return (contentType || "").split(";")[0]!.trim().toLowerCase();
}

function classifyByMime(contentType?: string): FilePreviewKind {
  const mime = normalizedMime(contentType);
  if (SAFE_IMAGE_MIMES.has(mime)) return "image";
  if (
    mime.startsWith("text/") ||
    SAFE_TEXT_MIME_TOKENS.some((token) => mime.includes(token))
  ) {
    return "text";
  }
  return "binary";
}

/** Classifies whether a file can be safely previewed inline as text or an image. */
export function classifyPreviewKind(
  filename: string,
  contentType?: string,
): FilePreviewKind {
  const ext = extractExtension(filename) || filename.toLowerCase();
  // Never render untrusted SVG or HTML inline as images/markup.
  if (RAW_TEXT_ONLY_EXTENSIONS.has(ext) || TEXT_EXTENSIONS.has(ext)) {
    return "text";
  }
  if (Object.hasOwn(SAFE_IMAGE_MIME_BY_EXT, ext)) return "image";
  return classifyByMime(contentType);
}

/**
 * Returns an allow-listed raster MIME type for creating an image blob URL.
 * Never trusts raw server MIME like `image/svg+xml` or `text/html`.
 */
export function safeImageMimeForFile(
  filename: string,
  contentType?: string,
): string | null {
  const ext = extractExtension(filename);
  if (Object.hasOwn(SAFE_IMAGE_MIME_BY_EXT, ext)) {
    return SAFE_IMAGE_MIME_BY_EXT[ext]!;
  }
  const mime = normalizedMime(contentType);
  return SAFE_IMAGE_MIMES.has(mime) ? mime : null;
}

/**
 * Decides whether the previewer should fetch a file to inspect it.
 * Extensionless files (e.g. README, Makefile) are fetched so MIME inspection can run.
 */
export function shouldFetchForPreview(filename: string, size: number): boolean {
  if (size > MAX_PREVIEW_BYTES) return false;
  if (classifyPreviewKind(filename) !== "binary") return true;
  return extractExtension(filename) === "";
}

/** Joins a volume's container mount path with a relative object key. */
export function containerPathForKey(
  relativeKey: string,
  mountDest?: string,
): string | null {
  if (!mountDest) return null;
  const base = mountDest.replace(/\/+$/, "");
  const cleanKey = relativeKey.replace(/^\/+/, "");
  return cleanKey ? `${base}/${cleanKey}` : base || "/";
}

/** Pretty-prints valid JSON strings; returns raw text otherwise. */
export function formatPreviewText(raw: string, filename: string): string {
  if (!filename.toLowerCase().endsWith(".json")) return raw;
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
