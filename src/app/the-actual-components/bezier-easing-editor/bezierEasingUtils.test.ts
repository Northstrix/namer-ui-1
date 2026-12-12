import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateCubicBezierAtX,
  findMatchingPresetId,
  formatCubicBezierCss,
  parseBezierString,
} from "./bezierEasingUtils";

test("evaluateCubicBezierAtX honors endpoints, linear identity, and overshoot peaks", () => {
  assert.equal(evaluateCubicBezierAtX(0, [0.42, 0, 0.58, 1]), 0);
  assert.equal(evaluateCubicBezierAtX(1, [0.42, 0, 0.58, 1]), 1);

  for (const x of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    assert.ok(Math.abs(evaluateCubicBezierAtX(x, [0, 0, 1, 1]) - x) < 1e-5);
  }

  // Overshoot curve rises above 1.0 before settling at 1.0
  const overshootMid = evaluateCubicBezierAtX(0.65, [0.34, 1.56, 0.64, 1]);
  assert.ok(overshootMid > 1.04, `Expected overshoot > 1.04, got ${overshootMid}`);

  // Anticipate curve dips below 0.0 initially
  const anticipateDip = evaluateCubicBezierAtX(0.18, [0.36, -0.45, 0.66, 1]);
  assert.ok(anticipateDip < 0, `Expected negative dip, got ${anticipateDip}`);
});

test("parseBezierString parses CSS syntax, raw tuples, and preset names with validation", () => {
  const fromCss = parseBezierString("cubic-bezier(0.22, 1, 0.36, 1)");
  assert.equal(fromCss.ok, true);
  if (fromCss.ok) {
    assert.deepEqual(fromCss.points, [0.22, 1, 0.36, 1]);
  }

  const fromKeyword = parseBezierString("ease-in-out");
  assert.equal(fromKeyword.ok, true);
  if (fromKeyword.ok) {
    assert.deepEqual(fromKeyword.points, [0.42, 0, 0.58, 1]);
  }

  const badX = parseBezierString("cubic-bezier(1.4, 0, 0.5, 1)");
  assert.equal(badX.ok, false);

  const malformed = parseBezierString("cubic-bezier(0.2, abc)");
  assert.equal(malformed.ok, false);
});

test("formatCubicBezierCss and findMatchingPresetId match cleanly", () => {
  const formatted = formatCubicBezierCss([0.34, 1.56, 0.64, 1]);
  assert.equal(formatted, "cubic-bezier(0.34, 1.56, 0.64, 1)");
  assert.equal(findMatchingPresetId([0.34, 1.56, 0.64, 1]), "back-out");
  assert.equal(findMatchingPresetId([0.19, 0.87, 0.44, 0.99]), null);
});
