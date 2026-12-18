export type FileBrowserChangeBadge = "added" | "modified";

/** Target entry being renamed inline in the file browser. */
export interface RenameTarget {
  path: string;
  name: string;
  isFolder: boolean;
}

/** Folder row shared by the persistent volume and container file browsers. */
export interface FileBrowserFolderEntry {
  /** Unique identifier for the folder (full S3 prefix or POSIX path). */
  prefix: string;
  /** Target path emitted when the user opens the folder. */
  relativePrefix: string;
  /** Display folder name without a trailing slash. */
  name: string;
  lastModified?: string;
  badge?: FileBrowserChangeBadge;
  mountLabel?: string;
  readonly?: boolean;
  /** Mount root destinations cannot be renamed or deleted directly. */
  isMountRoot?: boolean;
  symlinkTarget?: string;
}

/** File row shared by the persistent volume and container file browsers. */
export interface FileBrowserObjectEntry {
  /** Unique identifier for the file (full S3 key or POSIX path). */
  key: string;
  /** Path relative to the volume root, or POSIX path for container files. */
  relativeKey: string;
  /** Leaf filename. */
  name: string;
  size: number;
  lastModified: string;
  badge?: FileBrowserChangeBadge;
  mountLabel?: string;
  readonly?: boolean;
  isMountRoot?: boolean;
  symlinkTarget?: string;
  brokenSymlink?: boolean;
  mode?: string;
}

/** Payload returned by a preview loader for inline text or image inspection. */
export interface FileBrowserPreviewResult {
  blob: Blob;
  contentType: string;
  lastModified?: string;
  size?: number;
  truncated?: boolean;
  totalSize?: number;
}
