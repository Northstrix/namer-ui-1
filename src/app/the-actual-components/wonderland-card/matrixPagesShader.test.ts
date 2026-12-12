import test from "node:test";
import assert from "node:assert/strict";
import {
  ENPIXELMENT_CELL_FLOATS,
  ENPIXELMENT_DEFAULT_PALETTE,
  ENPIXELMENT_PALETTE_SIZE,
  ENPIXELMENT_UNIFORM_FLOATS,
  MATRIX_PAGES_FRAG,
  MATRIX_PAGES_VERT,
  computeMatrixGridFit,
  createMatrixFlipSim,
  hexToNormalizedRgba,
  stepHoloSpringTilt,
  writePaletteUniforms,
} from "./matrixPagesShader";

const EXPECTED_20_PALETTE = [
  "#8740F2",
  "#493FF3",
  "#CE40F4",
  "#F24079",
  "#A6F43E",
  "#3FF358",
  "#41F2DE",
  "#40A4F3",
  "#F2EA41",
  "#F48B3D",
  "#BC40F2",
  "#7F3FF3",
  "#F440E4",
  "#F24044",
  "#6FF43E",
  "#3FF38E",
  "#41D1F2",
  "#406EF3",
  "#C5F241",
  "#F4C23D",
];

test("matrix pages flip simulation populates tiles and steps cleanly", () => {
  const sim = createMatrixFlipSim(14, 18, 42, 0.4);
  assert.ok(sim.getOccupiedCount() > 10);

  for (let i = 0; i < 40; i++) {
    sim.step(0.05, { density: 0.4, rate: 0.9, duration: 0.5, recolor: 0.6 });
  }

  const buffer = new Float32Array(sim.cells * ENPIXELMENT_CELL_FLOATS);
  sim.write(buffer);
  let hasActive = false;
  for (let i = 0; i < buffer.length; i += ENPIXELMENT_CELL_FLOATS) {
    if (buffer[i] >= 1) {
      hasActive = true;
      break;
    }
  }
  assert.equal(hasActive, true);
});

test("ENPIXELMENT_DEFAULT_PALETTE contains exact 20 hex colors and packs into UBO floats", () => {
  assert.equal(ENPIXELMENT_PALETTE_SIZE, 20);
  assert.deepEqual([...ENPIXELMENT_DEFAULT_PALETTE], EXPECTED_20_PALETTE);

  const rgbaFirst = hexToNormalizedRgba("#8740F2");
  assert.ok(Math.abs(rgbaFirst[0] - 0x87 / 255) < 1e-4);
  assert.ok(Math.abs(rgbaFirst[1] - 0x40 / 255) < 1e-4);
  assert.ok(Math.abs(rgbaFirst[2] - 0xf2 / 255) < 1e-4);
  assert.equal(rgbaFirst[3], 1);

  const ubo = new Float32Array(ENPIXELMENT_UNIFORM_FLOATS);
  writePaletteUniforms(undefined, ubo, 16);
  assert.ok(Math.abs(ubo[16] - 0x87 / 255) < 1e-4);
  assert.ok(Math.abs(ubo[16 + 19 * 4] - 0xf4 / 255) < 1e-4);
});

test("computeMatrixGridFit fits whole square tiles centered in viewport", () => {
  const fit = computeMatrixGridFit(480, 640, 24);
  assert.equal(fit.rows, 32);
  assert.equal(fit.cell, 20);
  assert.equal(fit.ox, 0);
  assert.equal(fit.oy, 0);
});

test("holospot spring tilt converges smoothly on hover and relaxes when unhovered", () => {
  let state = {
    rx: 0,
    ry: 0,
    vx: 0,
    vy: 0,
    pointerU: 0.5,
    pointerV: 0.5,
    holoAngle: 115,
    glareStrength: 0,
  };

  for (let i = 0; i < 30; i++) {
    state = stepHoloSpringTilt(state, 0.8, -0.6, true, 14, 1 / 60);
  }
  assert.ok(state.ry > 4);
  assert.ok(state.rx > 3);
  assert.ok(state.glareStrength > 0.3);

  for (let i = 0; i < 60; i++) {
    state = stepHoloSpringTilt(state, 0, 0, false, 14, 1 / 60);
  }
  assert.ok(Math.abs(state.ry) < 0.2);
  assert.ok(Math.abs(state.rx) < 0.2);
});

test("Matrix Pages GLSL ES 3.00 shaders include vec4 palette[20] and texelFetch interface", () => {
  assert.ok(MATRIX_PAGES_VERT.includes("#version 300 es"));
  assert.ok(MATRIX_PAGES_FRAG.includes("vec4 palette[20]"));
  assert.ok(MATRIX_PAGES_FRAG.includes("algo_flip"));
  assert.ok(MATRIX_PAGES_FRAG.includes("texelFetch(_group_0_binding_1_fs"));
});
