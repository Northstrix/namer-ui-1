import test from "node:test";
import assert from "node:assert/strict";
import {
  clampCellSize,
  computeCursorWaveBoost,
  evaluateBooleanCell,
  pickMosaicColor,
  type BooleanOperator,
} from "./booleanMosaicUtils";

test("clampCellSize restricts cell dimensions to safe visible bounds", () => {
  assert.equal(clampCellSize(2), 8);
  assert.equal(clampCellSize(20.6), 21);
  assert.equal(clampCellSize(120), 48);
  assert.equal(clampCellSize(Number.NaN), 16);
});

test("computeCursorWaveBoost peaks at pointer center and drops to 0 outside radius", () => {
  assert.equal(computeCursorWaveBoost(0, 0, 120, false), 0);
  assert.equal(computeCursorWaveBoost(0, 0, 120, true), 1);
  assert.equal(computeCursorWaveBoost(120, 0, 120, true), 0);
  assert.equal(computeCursorWaveBoost(160, 40, 120, true), 0);
  const mid = computeCursorWaveBoost(60, 0, 120, true);
  assert.ok(mid > 0.2 && mid < 0.3);
});

test("evaluateBooleanCell produces deterministic intensities across all operators", () => {
  const ops: BooleanOperator[] = ["XOR", "AND", "OR", "NAND", "XNOR"];
  for (const op of ops) {
    const resA = evaluateBooleanCell({ ix: 8, iy: 8, tick: 4, operator: op });
    const resB = evaluateBooleanCell({ ix: 8, iy: 8, tick: 4, operator: op });
    assert.deepEqual(resA, resB);
    assert.ok(resA.intensity >= 0 && resA.intensity <= 1);
  }
  // Self-XOR at zero phase yields 0 => lit true
  const originXor = evaluateBooleanCell({ ix: 4, iy: 4, tick: 0, operator: "XOR" });
  assert.equal(originXor.lit, true);
});

test("pickMosaicColor safely wraps around arbitrary palette lengths", () => {
  const pal = ["#4776cb", "#a19fe5", "#6cc606"];
  assert.equal(pickMosaicColor(pal, 0), "#4776cb");
  assert.equal(pickMosaicColor(pal, 3), "#4776cb");
  assert.equal(pickMosaicColor(pal, 4), "#a19fe5");
  assert.equal(pickMosaicColor([], 2), "#4776cb");
});
