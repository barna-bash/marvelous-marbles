#!/usr/bin/env node
import { traceMarblePhysics, V_RELEASE } from "../src/physics.js";

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error("✗", msg);
    failed++;
  }
}

const afterSlide = traceMarblePhysics([
  { def: { name: "Short slide", drop: 1, len: 2, exit: [2, 0, 0] } },
  { def: { name: "Short track", drop: 0, len: 2, exit: [2, 0, 0] } },
]).endSpeed;
assert(afterSlide > V_RELEASE, "slide should accelerate the marble");

const stall = traceMarblePhysics([
  { def: { name: "Short slide", drop: 1, len: 2, exit: [2, 0, 0] } },
  { def: { name: "Short track", drop: 0, len: 2, exit: [2, 0, 0] } },
  { def: { name: "Long track", drop: 0, len: 28, exit: [8, 0, 0] } },
  { def: { name: "Short track", drop: 0, len: 2, exit: [2, 0, 0] } },
]);
assert(!stall.ok, "long flat after a single slide should stall before the finish");

const curve = traceMarblePhysics([
  { def: { name: "U-turn", drop: 0, len: 9, exit: [0, 6, 2] } },
]);
assert(curve.issues.some((x) => x.type === "slow_entry"), "U-turn from release only should be too slow");

if (failed) {
  console.error(`\n${failed} physics test(s) failed`);
  process.exit(1);
}
console.log("✓ physics model self-test passed");