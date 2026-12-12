import test from "node:test";
import assert from "node:assert/strict";
import {
  computeFanItemPose,
  shortestSignedOffset,
  wrapCircularPhase,
} from "./kineticFanUtils";

test("wrapCircularPhase handles negative and overflow phases seamlessly", () => {
  assert.equal(wrapCircularPhase(0, 6), 0);
  assert.equal(wrapCircularPhase(7.5, 6), 1.5);
  assert.equal(wrapCircularPhase(-1, 6), 5);
  assert.equal(wrapCircularPhase(2, 0), 0);
});

test("shortestSignedOffset picks shortest signed wrap direction around ring", () => {
  // On a 6-item ring focused at 0, item 5 should be at -1 (immediately above), not +5
  assert.equal(shortestSignedOffset(5, 0, 6), -1);
  // Focused at 5, item 0 should be at +1 (immediately below)
  assert.equal(shortestSignedOffset(0, 5, 6), 1);
  // Exact match
  assert.equal(shortestSignedOffset(2, 2, 6), 0);
});

test("computeFanItemPose centers active item cleanly and fades distant items", () => {
  const center = computeFanItemPose(0);
  assert.equal(center.isActive, true);
  assert.equal(center.isVisible, true);
  assert.equal(center.translateY, 0);
  assert.equal(center.translateZ, 0);
  assert.equal(center.scale, 1);
  assert.equal(center.opacity, 1);

  const neighbor = computeFanItemPose(1);
  assert.equal(neighbor.isActive, false);
  assert.equal(neighbor.isVisible, true);
  assert.ok(neighbor.translateY > 0);
  assert.ok(neighbor.translateZ < 0);
  assert.ok(neighbor.scale < 1);
  assert.ok(neighbor.opacity < 1);
  assert.ok(neighbor.zIndex < center.zIndex);

  const far = computeFanItemPose(4.5, { visibleRange: 3.6 });
  assert.equal(far.isVisible, false);
  assert.equal(far.opacity, 0);
});
