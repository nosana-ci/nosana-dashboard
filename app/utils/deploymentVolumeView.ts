import type { S3Provider } from "./deployVolumes";

const S3_PROVIDER_LABELS: Record<S3Provider, string> = {
  aws: "AWS S3",
  r2: "Cloudflare R2",
  custom: "S3-compatible",
};

/** Human-readable label for an S3-backed volume's provider. */
export function s3ProviderLabel(provider: S3Provider): string {
  return S3_PROVIDER_LABELS[provider];
}

/** Masks an S3 access key or secret so credentials stay hidden by default. */
export function maskCredential(value: string): string {
  if (!value) return "Not set";
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}
