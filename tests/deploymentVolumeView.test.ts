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

const { maskCredential, s3ProviderLabel } = await import(
  "../app/utils/deploymentVolumeView.ts"
);

test("s3ProviderLabel returns friendly provider names", () => {
  assert.equal(s3ProviderLabel("aws"), "AWS S3");
  assert.equal(s3ProviderLabel("r2"), "Cloudflare R2");
  assert.equal(s3ProviderLabel("custom"), "S3-compatible");
});

test("maskCredential hides empty and short values and masks middle characters of longer keys", () => {
  assert.equal(maskCredential(""), "Not set");
  assert.equal(maskCredential("short"), "••••••••");
  assert.equal(maskCredential("12345678"), "••••••••");
  assert.equal(maskCredential("AKIAIOSFODNN7EXAMPLE"), "AKIA••••MPLE");
});
