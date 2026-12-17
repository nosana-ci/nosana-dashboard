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
  deploymentBillingHours,
  formatDeploymentStrategy,
  formatDeploymentTimeout,
} = await import("../app/utils/deploymentStrategy.ts");

test("formatDeploymentStrategy maps INFINITE to Always on and preserves legacy strategies", () => {
  assert.equal(formatDeploymentStrategy("INFINITE"), "Always on");
  assert.equal(formatDeploymentStrategy("infinite"), "Always on");
  assert.equal(formatDeploymentStrategy("SCHEDULED"), "Scheduled");
  assert.equal(formatDeploymentStrategy("SIMPLE-EXTEND"), "Simple extend");
  assert.equal(formatDeploymentStrategy("SIMPLE"), "Run once");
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
