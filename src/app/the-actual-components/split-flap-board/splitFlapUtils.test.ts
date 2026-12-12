import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCellSteps,
  buildTileCycleSchedule,
  computeTileDelayMs,
  parseRowTokens,
  sampleTileAtTime,
} from "./splitFlapUtils";

test("parseRowTokens parses color blocks and pads LTR & RTL accurately", () => {
  const ltr = parseRowTokens("{B}{P} HI", 7, false);
  assert.equal(ltr.length, 7);
  assert.equal(ltr[0].kind, "color");
  assert.equal(ltr[1].kind, "color");
  assert.equal(ltr[2].char, " ");
  assert.equal(ltr[3].char, "H");
  assert.equal(ltr[4].char, "I");
  assert.equal(ltr[5].char, " ");
  assert.equal(ltr[6].char, " ");

  const rtl = parseRowTokens("נמר", 6, true);
  assert.equal(rtl.length, 6);
  assert.equal(rtl[0].char, " ");
  assert.equal(rtl[1].char, " ");
  assert.equal(rtl[2].char, " ");
  assert.equal(rtl[3].char, "נ");
  assert.equal(rtl[4].char, "מ");
  assert.equal(rtl[5].char, "ר");
});

test("computeTileDelayMs produces deterministic wave and center-out stagger", () => {
  const d00 = computeTileDelayMs(0, 0, 3, 6, "wave", 300);
  const d25 = computeTileDelayMs(2, 5, 3, 6, "wave", 300);
  assert.equal(d00, 0);
  assert.equal(d25, 300);

  const center = computeTileDelayMs(1, 2, 3, 5, "center-out", 400);
  const corner = computeTileDelayMs(0, 0, 3, 5, "center-out", 400);
  assert.equal(center, 0);
  assert.equal(corner, 400);
});

test("buildCellSteps starts on fromCell and finishes on exact target character", () => {
  const steps = buildCellSteps(
    { kind: "char", char: "A" },
    { kind: "char", char: "נ" },
    8
  );
  assert.equal(steps[0].char, "A");
  assert.equal(steps[steps.length - 1].char, "נ");
  assert.ok(steps.length >= 3);
});

test("buildTileCycleSchedule + sampleTileAtTime transitions cleanly through mid-flip to settled target", () => {
  const schedule = buildTileCycleSchedule(
    ["AB"],
    ["XY"],
    {
      rows: 1,
      cols: 2,
      staggerMode: "columns",
      spreadMs: 200,
      stepDurationMs: 60,
      maxHops: 6,
    }
  );

  const secondTile = schedule.tiles[1];
  assert.equal(secondTile.startDelayMs, 200);

  const beforeStart = sampleTileAtTime(secondTile, 50);
  assert.equal(beforeStart.isSettled, false);
  assert.equal(beforeStart.upperCell.char, "B");
  assert.equal(beforeStart.lowerCell.char, "B");

  const midFlip = sampleTileAtTime(secondTile, 200 + secondTile.durationMs * 0.5);
  assert.equal(midFlip.isFlipping, true);
  assert.equal(midFlip.isSettled, false);
  assert.ok(midFlip.flipPhase >= 0 && midFlip.flipPhase < 1);

  const settled = sampleTileAtTime(secondTile, schedule.totalDurationMs + 50);
  assert.equal(settled.isSettled, true);
  assert.equal(settled.isFlipping, false);
  assert.equal(settled.upperCell.char, "Y");
  assert.equal(settled.lowerCell.char, "Y");
});
