import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCrtScanlineGradient,
  buildPhosphorOverlayPattern,
  computeRgbOffsets,
  generateGlitchSlices,
  isIntervalBurstActive,
} from "./glitchCrtUtils";

test("generateGlitchSlices keeps inset percentage bounds valid [0..100]", () => {
  const slices = generateGlitchSlices(19, 5, 6, 0.75);
  assert.equal(slices.length, 6);
  for (const s of slices) {
    assert.ok(s.topPct >= 0 && s.topPct <= 100);
    assert.ok(s.bottomPct >= 0 && s.bottomPct <= 100);
    assert.ok(s.topPct + s.bottomPct <= 100.1);
    assert.ok(Number.isFinite(s.offsetX) && Number.isFinite(s.offsetY));
  }
});

test("computeRgbOffsets differentiates subtle resting chromatic shift from active glitch shift and respects spread", () => {
  const rest = computeRgbOffsets(1, 0.7, false);
  const active = computeRgbOffsets(2, 0.7, true);
  const wideSpread = computeRgbOffsets(2, 0.7, true, 2);
  assert.equal(rest.rx, -rest.bx);
  assert.ok(Math.abs(active.rx) >= Math.abs(rest.rx));
  assert.ok(Math.abs(wideSpread.rx) >= Math.abs(active.rx));
});

test("buildCrtScanlineGradient formats valid CSS repeating-linear-gradient", () => {
  const grad = buildCrtScanlineGradient(0.35, 3);
  assert.ok(grad.startsWith("repeating-linear-gradient(to bottom"));
  assert.ok(grad.includes("0.350"));
});

test("buildPhosphorOverlayPattern handles triad, grid, and none modes cleanly", () => {
  const scanline = buildCrtScanlineGradient(0.34, 3);
  const triad = buildPhosphorOverlayPattern("triad", scanline);
  const grid = buildPhosphorOverlayPattern("grid", scanline);
  const none = buildPhosphorOverlayPattern("none", scanline);

  assert.ok(triad.includes("rgba(71,118,203,0.06)"));
  assert.ok(grid.includes("rgba(255,255,255,0.045)"));
  assert.equal(none, scanline);
});

test("isIntervalBurstActive triggers within the active duty cycle of an interval window", () => {
  assert.equal(isIntervalBurstActive(100, 2600), true);
  assert.equal(isIntervalBurstActive(1800, 2600), false);
});
