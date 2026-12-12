import test from "node:test";
import assert from "node:assert/strict";
import {
  clampPixelGap,
  createPixelParticles,
  stepPixelParticles,
} from "./pixelCanvasUtils";

test("clampPixelGap enforces safe minimum density >= 4", () => {
  assert.equal(clampPixelGap(1), 4);
  assert.equal(clampPixelGap(6), 6);
  assert.equal(clampPixelGap(99), 48);
});

test("pixel grid ripples outward from origin and settles completely on disappear", () => {
  const parts = createPixelParticles({
    width: 120,
    height: 120,
    gap: 10,
    colors: ["#4776cb", "#a19fe5", "#6cc606"],
    speed: 40,
    reducedMotion: false,
    originX: 0,
    originY: 0,
  });

  assert.equal(parts.length, 144);
  assert.ok(parts[0].delayMs < parts[parts.length - 1].delayMs);

  for (let i = 0; i < 60; i++) {
    stepPixelParticles(parts, "appear", 40, false);
  }
  assert.ok(parts[0].size > 0.3, "near-origin pixel should activate smoothly");

  let settled = false;
  for (let i = 0; i < 60; i++) {
    settled = stepPixelParticles(parts, "disappear", 40, false);
    if (settled) break;
  }
  assert.equal(settled, true);
  assert.equal(parts[0].size, 0);
});
