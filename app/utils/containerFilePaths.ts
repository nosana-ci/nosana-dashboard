import type {
  NodeJobFileChangeKind,
  NodeJobFileEntry,
  NodeJobFileMount,
} from "@nosana/api";
import type {
  FileBrowserChangeBadge,
  FileBrowserFolderEntry,
  FileBrowserObjectEntry,
} from "./fileBrowserTypes";
import type { BreadcrumbItem, FolderNameValidation } from "./s3BucketConfig";

export type ContainerFileErrorKind =
  | "unavailable"
  | "unsupported"
  | "conflict"
  | "readonly"
  | "not-found"
  | "other";

export interface ClassifiedContainerFileError {
  kind: ContainerFileErrorKind;
  message: string;
}

export interface MappedContainerListing {
  folders: FileBrowserFolderEntry[];
  objects: FileBrowserObjectEntry[];
}

const UNAVAILABLE_MESSAGE =
  "Container file browser is unavailable on this node. The job may still be starting, or the node runtime may not support file browsing yet.";

const STATUS_ERROR_RULES: Readonly<
  Record<number, { kind: ContainerFileErrorKind; fallback: string }>
> = {
  501: {
    kind: "unsupported",
    fallback: "Directory listing is unavailable in this minimal container image.",
  },
  409: {
    kind: "conflict",
    fallback: "A file or folder with that name already exists.",
  },
  403: {
    kind: "readonly",
    fallback: "This path is read-only or cannot be modified.",
  },
  404: {
    kind: "not-found",
    fallback: "That path was not found in the container.",
  },
};

/** Normalizes an absolute POSIX path, collapsing slashes and resolving `.` / `..` segments. */
export function normalizePosixPath(raw: string): string {
  if (!raw) return "/";
  const resolved: string[] = [];
  for (const seg of raw.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  return resolved.length ? `/${resolved.join("/")}` : "/";
}

/** Joins a POSIX directory path and child name into a normalized absolute path. */
export function joinPosixPath(dir: string, name: string): string {
  const base = normalizePosixPath(dir);
  const child = name.replace(/^\/+/, "");
  if (!child) return base;
  return normalizePosixPath(base === "/" ? `/${child}` : `${base}/${child}`);
}

/** Returns the parent directory of an absolute POSIX path (`/` for `/`). */
export function parentPosixPath(path: string): string {
  const norm = normalizePosixPath(path);
  if (norm === "/") return "/";
  const slashIdx = norm.lastIndexOf("/");
  return slashIdx <= 0 ? "/" : norm.slice(0, slashIdx);
}

/** Builds clickable breadcrumb segments for an absolute POSIX path. */
export function buildPosixBreadcrumbs(path: string): BreadcrumbItem[] {
  const norm = normalizePosixPath(path);
  if (norm === "/") return [];
  const parts = norm.slice(1).split("/");
  return parts.map((label, idx) => ({
    label,
    prefix: `/${parts.slice(0, idx + 1).join("/")}`,
  }));
}

/** Validates a new folder, upload filename, or rename target against empty, NUL, and dot segments. */
export function validateContainerEntryName(
  raw: string,
  allowNested = false,
): FolderNameValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, reason: "Enter a name." };
  if (trimmed.includes("\0")) {
    return { ok: false, reason: "Names cannot contain NUL characters." };
  }
  if (!allowNested) {
    if (trimmed.includes("/")) {
      return { ok: false, reason: 'Names cannot contain "/".' };
    }
    if (trimmed === "." || trimmed === "..") {
      return { ok: false, reason: 'Name cannot be "." or "..".' };
    }
    return { ok: true, name: trimmed };
  }
  const stripped = trimmed.replace(/^\/+|\/+$/g, "");
  if (!stripped) return { ok: false, reason: "Enter a folder name." };
  const segments = stripped.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return {
      ok: false,
      reason: 'Folder names cannot contain empty segments, ".", or "..".',
    };
  }
  return { ok: true, name: stripped };
}

/** Validates that a download URL uses an explicit `http:` or `https:` scheme. */
export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/** Finds the most specific container mount covering `path`, if any. */
export function findContainingMount(
  path: string,
  mounts: readonly NodeJobFileMount[],
): NodeJobFileMount | null {
  const norm = normalizePosixPath(path);
  let best: NodeJobFileMount | null = null;
  let bestLen = -1;
  for (const mount of mounts) {
    const dest = normalizePosixPath(mount.destination);
    const matches =
      dest === "/" || norm === dest || norm.startsWith(`${dest}/`);
    if (matches && dest.length > bestLen) {
      best = mount;
      bestLen = dest.length;
    }
  }
  return best;
}

/** Returns true when `path` is itself a container mount point destination. */
export function isMountRootPath(
  path: string,
  mounts: readonly NodeJobFileMount[],
): boolean {
  const norm = normalizePosixPath(path);
  return mounts.some((mount) => normalizePosixPath(mount.destination) === norm);
}

/** Returns true when `path` lies inside a read-only container mount. */
export function isReadOnlyPath(
  path: string,
  mounts: readonly NodeJobFileMount[],
): boolean {
  return Boolean(findContainingMount(path, mounts)?.readonly);
}

/** Maps sidecar `list()` entries into sorted folder and file rows for the shared browser list. */
export function mapContainerEntries(
  entries: readonly NodeJobFileEntry[],
  mounts: readonly NodeJobFileMount[],
): MappedContainerListing {
  const folders: FileBrowserFolderEntry[] = [];
  const objects: FileBrowserObjectEntry[] = [];

  for (const entry of entries) {
    if (isNavigableDirectory(entry)) {
      folders.push(toFolderEntry(entry, mounts));
    } else {
      objects.push(toObjectEntry(entry, mounts));
    }
  }

  folders.sort((a, b) => compareNames(a.name, b.name));
  objects.sort((a, b) => compareNames(a.name, b.name));
  return { folders, objects };
}

/** Classifies SDK errors from `job.files.*` into UI-friendly error buckets. */
export function classifyContainerFileError(
  err: unknown,
  fallback = "Container file request failed.",
): ClassifiedContainerFileError {
  const shape = extractErrorShape(err);
  if (shape.code === "JOB_RUNTIME_UNAVAILABLE" || shape.status === 503) {
    return { kind: "unavailable", message: UNAVAILABLE_MESSAGE };
  }
  const rule = shape.status ? STATUS_ERROR_RULES[shape.status] : undefined;
  if (rule) {
    return { kind: rule.kind, message: shape.message || rule.fallback };
  }
  return { kind: "other", message: shape.message || fallback };
}

function isNavigableDirectory(entry: NodeJobFileEntry): boolean {
  return (
    entry.type === "directory" ||
    (entry.type === "symlink" && entry.symlinkTargetType === "directory")
  );
}

function toChangeBadge(
  change?: NodeJobFileChangeKind,
): FileBrowserChangeBadge | undefined {
  return change === "added" || change === "modified" ? change : undefined;
}

function mountLabelForPath(
  path: string,
  mounts: readonly NodeJobFileMount[],
): string | undefined {
  const mount = findContainingMount(path, mounts);
  if (!mount) return undefined;
  const norm = normalizePosixPath(path);
  const dest = normalizePosixPath(mount.destination);
  if (norm === dest) return mount.readonly ? "Read-only mount" : "Mounted";
  return mount.readonly ? "Read-only" : undefined;
}

function toFolderEntry(
  entry: NodeJobFileEntry,
  mounts: readonly NodeJobFileMount[],
): FileBrowserFolderEntry {
  const normPath = normalizePosixPath(entry.path);
  return {
    prefix: normPath,
    relativePrefix: normPath,
    name: entry.name,
    lastModified: entry.mtime ?? undefined,
    badge: toChangeBadge(entry.change),
    mountLabel: mountLabelForPath(normPath, mounts),
    readonly: isReadOnlyPath(normPath, mounts),
    isMountRoot: isMountRootPath(normPath, mounts),
    symlinkTarget: entry.symlinkTarget,
  };
}

function toObjectEntry(
  entry: NodeJobFileEntry,
  mounts: readonly NodeJobFileMount[],
): FileBrowserObjectEntry {
  const normPath = normalizePosixPath(entry.path);
  return {
    key: normPath,
    relativeKey: normPath,
    name: entry.name,
    size: entry.size,
    lastModified: entry.mtime ?? "",
    badge: toChangeBadge(entry.change),
    mountLabel: mountLabelForPath(normPath, mounts),
    readonly: isReadOnlyPath(normPath, mounts),
    isMountRoot: isMountRootPath(normPath, mounts),
    symlinkTarget: entry.symlinkTarget,
    brokenSymlink:
      entry.type === "symlink" && entry.symlinkTargetType === "broken",
    mode: entry.mode,
  };
}

function compareNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function extractErrorShape(err: unknown): {
  status?: number;
  code?: string;
  message: string;
} {
  if (!err || typeof err !== "object") {
    return { message: typeof err === "string" ? err : "" };
  }
  const rec = err as {
    statusCode?: unknown;
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };
  const status =
    typeof rec.statusCode === "number"
      ? rec.statusCode
      : typeof rec.status === "number"
        ? rec.status
        : undefined;
  const code = typeof rec.code === "string" ? rec.code : undefined;
  const message = typeof rec.message === "string" ? rec.message.trim() : "";
  return { status, code, message };
}
