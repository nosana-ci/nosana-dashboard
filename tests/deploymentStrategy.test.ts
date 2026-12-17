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
  allowsOpenEndedTimeout,
  deploymentBillingHours,
  formatDeploymentStrategy,
  formatDeploymentTimeout,
  resolveTimeoutUpdate,
} = await import("../app/utils/deploymentStrategy.ts");

test("formatDeploymentStrategy maps open-ended INFINITE to Always on and timed INFINITE to Infinite", () => {
  assert.equal(formatDeploymentStrategy("INFINITE"), "Always on");
  assert.equal(formatDeploymentStrategy("INFINITE", null), "Always on");
  assert.equal(formatDeploymentStrategy("infinite", undefined), "Always on");
  assert.equal(formatDeploymentStrategy("INFINITE", 360), "Infinite");
  assert.equal(formatDeploymentStrategy("infinite", 60), "Infinite");
  assert.equal(formatDeploymentStrategy("SCHEDULED", 60), "Scheduled");
  assert.equal(formatDeploymentStrategy("SIMPLE-EXTEND", 60), "Simple extend");
  assert.equal(formatDeploymentStrategy("SIMPLE", 60), "Run once");
  assert.equal(formatDeploymentStrategy(null), "-");
  assert.equal(formatDeploymentStrategy(undefined), "-");
});

test("formatDeploymentTimeout renders Runs until Stopped when unset and hour/minute durations when set", () => {
  assert.equal(formatDeploymentTimeout(null), "Runs until Stopped");
  assert.equal(formatDeploymentTimeout(undefined), "Runs until Stopped");
  assert.equal(formatDeploymentTimeout(45), "45m Timeout");
  assert.equal(formatDeploymentTimeout(60), "1h Timeout");
  assert.equal(formatDeploymentTimeout(90), "1h 30m Timeout");
  assert.equal(formatDeploymentTimeout(360), "6h Timeout");
});

test("deploymentBillingHours uses 12h market window when timeout is null and explicit duration otherwise", () => {
  assert.equal(deploymentBillingHours(null), 12);
  assert.equal(deploymentBillingHours(1), 1);
  assert.equal(deploymentBillingHours(6), 6);
  assert.equal(deploymentBillingHours(0.5), 0.5);
});

test("allowsOpenEndedTimeout allows null timeout only on INFINITE and SIMPLE-EXTEND", () => {
  assert.equal(allowsOpenEndedTimeout("INFINITE"), true);
  assert.equal(allowsOpenEndedTimeout("infinite"), true);
  assert.equal(allowsOpenEndedTimeout("SIMPLE-EXTEND"), true);
  assert.equal(allowsOpenEndedTimeout("SCHEDULED"), false);
  assert.equal(allowsOpenEndedTimeout("SIMPLE"), false);
  assert.equal(allowsOpenEndedTimeout(null), false);
  assert.equal(allowsOpenEndedTimeout(undefined), false);
});

test("resolveTimeoutUpdate allows null for open-ended strategies and validates finite durations", () => {
  assert.deepEqual(resolveTimeoutUpdate(null, "INFINITE"), {
    ok: true,
    minutes: null,
    successMessage: "Deployment updated to run until stopped",
  });
  assert.equal(resolveTimeoutUpdate(null, "SCHEDULED").ok, false);
  assert.equal(resolveTimeoutUpdate(0, "INFINITE").ok, false);
  assert.deepEqual(resolveTimeoutUpdate(2.5, "SCHEDULED"), {
    ok: true,
    minutes: 150,
    successMessage: "Job timeout updated to 2.5 hours",
  });
});
