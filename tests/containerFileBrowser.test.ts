import { computed } from "vue";
import type { NodeJobFiles, NodeJobFilesListResult } from "@nosana/api";
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../app");

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("~/")) {
      const target = resolve(appDir, specifier.slice(2));
      const withExt = /\.\w+$/.test(target) ? target : `${target}.ts`;
      return next(pathToFileURL(withExt).href, context);
    }
    if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const {
  buildPosixBreadcrumbs,
  classifyContainerFileError,
  findContainingMount,
  isMountRootPath,
  isReadOnlyPath,
  isSafeHttpUrl,
  joinPosixPath,
  mapContainerEntries,
  normalizePosixPath,
  parentPosixPath,
  validateContainerEntryName,
} = await import("../app/utils/containerFilePaths.ts");

const { classifyPreviewKind, safeImageMimeForFile } = await import(
  "../app/utils/s3Preview.ts"
);

const { uploadContainerFileBatch } = await import(
  "../app/composables/useContainerFileUploads.ts"
);

test("POSIX path normalization, joining, parent resolution, and breadcrumbs", () => {
  assert.equal(normalizePosixPath(""), "/");
  assert.equal(normalizePosixPath("/"), "/");
  assert.equal(normalizePosixPath("app/src/"), "/app/src");
  assert.equal(normalizePosixPath("//app///logs//"), "/app/logs");
  assert.equal(normalizePosixPath("/app/../etc/./config"), "/etc/config");
  assert.equal(normalizePosixPath("/../../../etc"), "/etc");

  assert.equal(joinPosixPath("/", "app"), "/app");
  assert.equal(joinPosixPath("/app", "model.bin"), "/app/model.bin");
  assert.equal(joinPosixPath("/app/", "/nested/file.txt/"), "/app/nested/file.txt");

  assert.equal(parentPosixPath("/"), "/");
  assert.equal(parentPosixPath("/app"), "/");
  assert.equal(parentPosixPath("/app/src/main.py"), "/app/src");

  assert.deepEqual(buildPosixBreadcrumbs("/"), []);
  assert.deepEqual(buildPosixBreadcrumbs("/app/models/v1"), [
    { label: "app", prefix: "/app" },
    { label: "models", prefix: "/app/models" },
    { label: "v1", prefix: "/app/models/v1" },
  ]);
});

test("validateContainerEntryName enforces single-segment vs nested mkdir rules", () => {
  assert.deepEqual(validateContainerEntryName("  output.log  "), {
    ok: true,
    name: "output.log",
  });
  assert.equal(validateContainerEntryName("").ok, false);
  assert.equal(validateContainerEntryName(".").ok, false);
  assert.equal(validateContainerEntryName("..").ok, false);
  assert.equal(validateContainerEntryName("a/b").ok, false);
  assert.equal(validateContainerEntryName("bad\0name").ok, false);

  assert.deepEqual(validateContainerEntryName("/runs/exp-1/", true), {
    ok: true,
    name: "runs/exp-1",
  });
  assert.equal(validateContainerEntryName("runs/../etc", true).ok, false);
  assert.equal(validateContainerEntryName("runs//exp-1", true).ok, false);
});

test("findContainingMount and isReadOnlyPath pick the most specific mount", () => {
  const mounts = [
    { destination: "/data", type: "volume", readonly: false },
    { destination: "/data/weights", type: "bind", readonly: true },
    { destination: "/etc/config", type: "bind", readonly: true },
  ];

  assert.equal(findContainingMount("/app", mounts), null);
  assert.equal(isReadOnlyPath("/data/output.json", mounts), false);
  assert.equal(findContainingMount("/data/weights", mounts)?.readonly, true);
  assert.equal(isReadOnlyPath("/data/weights/model.safetensors", mounts), true);
  // Prefix boundary check: /data-other must not match /data.
  assert.equal(findContainingMount("/data-other/file.txt", mounts), null);
});

test("mapContainerEntries separates folders, directory symlinks, broken symlinks, badges, and mounts", () => {
  const mounts = [
    { destination: "/data", type: "volume", readonly: false },
    { destination: "/readonly", type: "bind", readonly: true },
  ];

  const mapped = mapContainerEntries(
    [
      {
        name: "z-file.txt",
        path: "/z-file.txt",
        type: "file",
        size: 120,
        mode: "0644",
        mtime: "2026-01-01T00:00:00.000Z",
        change: "added",
      },
      {
        name: "a-link",
        path: "/a-link",
        type: "symlink",
        size: 0,
        mode: "0777",
        mtime: null,
        symlinkTarget: "/var/log",
        symlinkTargetType: "directory",
      },
      {
        name: "data",
        path: "/data",
        type: "directory",
        size: 4096,
        mode: "0755",
        mtime: "2026-01-02T00:00:00.000Z",
      },
      {
        name: "readonly",
        path: "/readonly",
        type: "directory",
        size: 4096,
        mode: "0555",
        mtime: null,
      },
      {
        name: "dangling",
        path: "/dangling",
        type: "symlink",
        size: 0,
        mode: "0777",
        mtime: null,
        symlinkTarget: "/missing",
        symlinkTargetType: "broken",
        change: "modified",
      },
      {
        name: "deleted-marker",
        path: "/deleted-marker",
        type: "file",
        size: 0,
        mode: "0644",
        mtime: null,
        change: "deleted",
      },
    ],
    mounts,
  );

  assert.deepEqual(
    mapped.folders.map((f) => f.name),
    ["a-link", "data", "readonly"],
  );
  assert.equal(mapped.folders[0]?.symlinkTarget, "/var/log");
  assert.equal(mapped.folders[1]?.mountLabel, "Mounted");
  assert.equal(mapped.folders[1]?.readonly, false);
  assert.equal(mapped.folders[1]?.isMountRoot, true);
  assert.equal(mapped.folders[2]?.mountLabel, "Read-only mount");
  assert.equal(mapped.folders[2]?.readonly, true);
  assert.equal(mapped.folders[2]?.isMountRoot, true);
  assert.equal(isMountRootPath("/data/sub", mounts), false);

  assert.deepEqual(
    mapped.objects.map((o) => o.name),
    ["dangling", "deleted-marker", "z-file.txt"],
  );
  assert.equal(mapped.objects[0]?.brokenSymlink, true);
  assert.equal(mapped.objects[0]?.badge, "modified");
  assert.equal(mapped.objects[1]?.badge, undefined);
  assert.equal(mapped.objects[2]?.badge, "added");
});

test("classifyContainerFileError maps SDK error codes and statuses accurately", () => {
  assert.equal(
    classifyContainerFileError({ code: "JOB_RUNTIME_UNAVAILABLE", statusCode: 503 }).kind,
    "unavailable",
  );
  assert.equal(classifyContainerFileError({ statusCode: 501 }).kind, "unsupported");
  assert.equal(classifyContainerFileError({ statusCode: 409, message: "Exists" }).kind, "conflict");
  assert.equal(classifyContainerFileError({ statusCode: 403 }).kind, "readonly");
  assert.equal(classifyContainerFileError({ statusCode: 404 }).kind, "not-found");
  assert.deepEqual(classifyContainerFileError(new Error("boom"), "fallback"), {
    kind: "other",
    message: "boom",
  });
});

test("uploadContainerFileBatch streams sequentially, reports progress, and pauses on 409 conflicts", async () => {
  const calls: Array<{ path: string; overwrite?: boolean; op?: string }> = [];
  const statuses: string[] = [];

  const filesApi = {
    upload: async (
      path: string,
      _content: unknown,
      options?: {
        op?: string;
        overwrite?: boolean;
        onProgress?: (p: { loaded: number; total?: number }) => void;
      },
    ) => {
      calls.push({ path, overwrite: options?.overwrite, op: options?.op });
      options?.onProgress?.({ loaded: 50, total: 100 });
      if (path === "/app/second.txt" && !options?.overwrite) {
        const err = new Error("Destination already exists") as Error & {
          statusCode: number;
        };
        err.statusCode = 409;
        throw err;
      }
      return { uploaded: true as const, path, bytesWritten: 100 };
    },
  };

  const first = new File(["hello"], "first.txt", { type: "text/plain" });
  const second = new File(["world"], "second.txt", { type: "text/plain" });

  const result = await uploadContainerFileBatch(
    filesApi as Parameters<typeof uploadContainerFileBatch>[0],
    "/app",
    [first, second],
    {
      op: "worker",
      overwriteNames: new Set(),
      onStatus: (msg) => statuses.push(msg),
    },
  );

  assert.deepEqual(result, { uploadedCount: 1, conflictFromIndex: 1 });
  assert.deepEqual(calls, [
    { path: "/app/first.txt", overwrite: false, op: "worker" },
    { path: "/app/second.txt", overwrite: false, op: "worker" },
  ]);
  assert.ok(statuses.some((s) => s.includes("50%")));

  const retryResult = await uploadContainerFileBatch(
    filesApi as Parameters<typeof uploadContainerFileBatch>[0],
    "/app",
    [second],
    {
      op: "worker",
      overwriteNames: new Set(["second.txt"]),
      onStatus: () => {},
    },
  );
  assert.deepEqual(retryResult, { uploadedCount: 1, conflictFromIndex: null });
});

test("security helpers guard URL schemes, prototype extensions, and invalid upload filenames", async () => {
  assert.equal(isSafeHttpUrl("https://job.node.nos.ci/files/download?token=abc"), true);
  assert.equal(isSafeHttpUrl("http://127.0.0.1:8080/files/download?token=abc"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("data:text/html,<h1>x</h1>"), false);
  assert.equal(isSafeHttpUrl("not a url"), false);

  assert.equal(classifyPreviewKind("payload.constructor"), "binary");
  assert.equal(safeImageMimeForFile("payload.constructor"), null);
  assert.equal(safeImageMimeForFile("payload.__proto__"), null);

  const badFile = new File(["x"], "..", { type: "text/plain" });
  const filesApi = {
    upload: async () => {
      throw new Error("should not be called");
    },
  };
  await assert.rejects(
    () =>
      uploadContainerFileBatch(
        filesApi as Parameters<typeof uploadContainerFileBatch>[0],
        "/app",
        [badFile],
        { overwriteNames: new Set(), onStatus: () => {} },
      ),
    /Invalid filename/,
  );
});

const { createDirectoryLoader, createListingState } = await import(
  "../app/composables/containerDirectoryLoader.ts"
);

function folder(path: string, name: string): NodeJobFilesListResult {
  return {
    path,
    truncated: false,
    entries: [
      { path: joinPosixPath(path, name), name, size: 1, type: "file", mode: "0644", mtime: null },
    ],
  };
}

function browser(list: NodeJobFiles["list"]) {
  const state = createListingState();
  const loader = createDirectoryLoader(
    async () => ({
      list,
      info: async () => ({ workingDir: "/app", user: "worker", mounts: [] }),
    }),
    computed(() => "worker"),
    state,
  );
  const navigate = (path: string) => {
    state.currentPath.value = path;
    state.objects.value = [];
    return loader.navigate();
  };
  return { loader, state, navigate };
}

test("a revisit shows cached rows synchronously and replaces them when the request finishes", async () => {
  const pending = Promise.withResolvers<NodeJobFilesListResult>();
  let visits = 0;
  const { loader, state, navigate } = browser(async ({ path = "/" } = {}) => {
    if (path === "/app" && visits++ > 0) return pending.promise;
    return folder(path, "old");
  });
  await loader.initContainer();
  await navigate("/etc");
  const revisit = navigate("/app");
  assert.equal(state.loading.value, false);
  assert.equal(state.objects.value[0]?.name, "old");
  pending.resolve(folder("/app", "new"));
  await revisit;
  assert.equal(state.objects.value[0]?.name, "new");
});

test("late responses cannot replace a newer folder or repopulate a canceled session", async () => {
  const pending = Promise.withResolvers<NodeJobFilesListResult>();
  const { loader, state, navigate } = browser(async ({ path = "/" } = {}) =>
    path === "/slow" ? pending.promise : folder(path, "current"),
  );
  await loader.initContainer();
  const slow = navigate("/slow");
  await Promise.resolve();
  await navigate("/fast");
  pending.resolve(folder("/slow", "late"));
  await slow;
  assert.equal(state.currentPath.value, "/fast");
  assert.equal(state.objects.value[0]?.name, "current");
  loader.cancel();
  const next = navigate("/app");
  assert.equal(state.loading.value, true);
  assert.equal(state.objects.value.length, 0);
  await next;
});

test("mutations, refresh, expiry and failed requests discard stale folders", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  let failed = false;
  const { loader, state, navigate } = browser(async ({ path = "/" } = {}) => {
    if (failed) throw new Error("offline");
    return folder(path, "file");
  });
  await loader.initContainer();
  for (const invalidate of [loader.refresh, loader.afterMutation, loader.invalidate, () => t.mock.timers.tick(16000)]) {
    await navigate("/etc");
    await invalidate();
    const revisit = navigate("/app");
    assert.equal(state.loading.value, true);
    assert.equal(state.objects.value.length, 0);
    await revisit;
  }
  failed = true;
  await navigate("/app");
  assert.equal(state.objects.value.length, 0);
  assert.ok(state.errorMessage.value);
  failed = false;
  await navigate("/app");
  assert.equal(state.errorMessage.value, "");
  assert.equal(state.objects.value[0]?.name, "file");
});
