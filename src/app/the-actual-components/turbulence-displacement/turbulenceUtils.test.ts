import test from "node:test";
import assert from "node:assert/strict";
import {
  buildContrastColorMatrix,
  buildDuotoneColorMatrix,
  resolveColorMatrixInstruction,
  sanitizeTurbulenceConfig,
} from "./turbulenceUtils";

test("sanitizeTurbulenceConfig clamps frequencies, octaves, seed, and scales safely", () => {
  const cfg = sanitizeTurbulenceConfig({
    baseFrequencyX: 2.5,
    baseFrequencyY: -1,
    numOctaves: 25,
    seed: -4,
    restScale: -10,
    activeScale: 400,
  });

  assert.equal(cfg.baseFrequencyX, 0.25);
  assert.equal(cfg.baseFrequencyY, 0.001);
  assert.equal(cfg.numOctaves, 8);
  assert.equal(cfg.seed, 0);
  assert.equal(cfg.restScale, 0);
  assert.equal(cfg.activeScale, 140);
});

test("buildContrastColorMatrix produces 20 entries and leaves alpha untouched", () => {
  const matrix = buildContrastColorMatrix(2.0).split(/\s+/);
  assert.equal(matrix.length, 20);
  assert.equal(matrix[0], "2.0000");
  assert.equal(matrix[4], "-0.5000");
  assert.deepEqual(matrix.slice(15), ["0", "0", "0", "1", "0"]);
});

test("buildDuotoneColorMatrix maps black shadow and highlight offsets cleanly", () => {
  const matrix = buildDuotoneColorMatrix("#000000", "#ff0000").split(/\s+/);
  assert.equal(matrix.length, 20);
  // Red row coefficients should follow Rec.709 luminance weights, zero offset
  assert.equal(matrix[0], "0.2126");
  assert.equal(matrix[1], "0.7152");
  assert.equal(matrix[2], "0.0722");
  assert.equal(matrix[4], "0.0000");
  assert.deepEqual(matrix.slice(15), ["0", "0", "0", "1", "0"]);
});

test("resolveColorMatrixInstruction switches cleanly across presets", () => {
  assert.equal(resolveColorMatrixInstruction("none").enabled, false);
  const hue = resolveColorMatrixInstruction("hueRotate", 1.5);
  assert.equal(hue.enabled, true);
  assert.equal(hue.type, "hueRotate");
  assert.equal(hue.values, "135.0");
});
