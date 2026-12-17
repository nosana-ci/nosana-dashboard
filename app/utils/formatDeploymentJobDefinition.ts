import { withSshPublicKeys, type JobDefinition } from "@nosana/kit";

const MANAGED_META_TRIGGER = "deployment-manager";

// Canonical display order for top-level keys on the deployment config page.
// `ops` is always placed last so global settings stay visible above it.
const LEADING_KEYS = [
  "version",
  "type",
  "logistics",
  "meta",
  "global",
  "stay_alive",
  "volumes",
] as const;

/**
 * Prepares a deployment job definition for display and editing on the
 * deployment configuration page: strips deployment-managed fields (`ssh`,
 * `deployment_id`, and `meta.trigger === "deployment-manager"` — dropping
 * `meta` entirely if nothing else remains) and orders top-level keys with
 * `global` above `ops` and `ops` at the bottom.
 */
export function formatDeploymentJobDefinition(
  definition: JobDefinition,
): JobDefinition {
  const withoutSsh = withSshPublicKeys(definition, []);
  const { deployment_id: _deploymentId, meta, ...rest } = withoutSsh;
  const cleanedMeta = cleanManagedMeta(meta);

  const cleaned: Record<string, unknown> =
    cleanedMeta !== undefined ? { ...rest, meta: cleanedMeta } : { ...rest };

  return orderTopLevelKeys(cleaned) as JobDefinition;
}

function cleanManagedMeta(
  meta: JobDefinition["meta"],
): JobDefinition["meta"] | undefined {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
    return meta;
  }
  if (meta.trigger !== MANAGED_META_TRIGGER) {
    return meta;
  }

  const { trigger: _trigger, ...remaining } = meta;
  const hasRemaining = Object.values(remaining).some(
    (value) => value !== undefined,
  );
  return hasRemaining ? remaining : undefined;
}

function orderTopLevelKeys(
  source: Record<string, unknown>,
): Record<string, unknown> {
  const ordered: Record<string, unknown> = {};

  for (const key of LEADING_KEYS) {
    if (key in source && source[key] !== undefined) {
      ordered[key] = source[key];
    }
  }

  for (const [key, value] of Object.entries(source)) {
    if (key === "ops" || key in ordered || value === undefined) continue;
    ordered[key] = value;
  }

  if ("ops" in source && source.ops !== undefined) {
    ordered.ops = source.ops;
  }

  return ordered;
}
