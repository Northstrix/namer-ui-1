import test from "node:test";
import assert from "node:assert/strict";
import {
  NAMER_GLYPH_VECTORS,
  NAMER_SVG_HEIGHT,
  NAMER_SVG_VIEWBOX,
  NAMER_SVG_WIDTH,
  getNamerSvgPaths,
} from "./namerMarkVectors";

test("Namer vector mark preserves 3 distinct Hebrew glyphs matching Namer emblem", () => {
  assert.equal(NAMER_SVG_VIEWBOX, "0 0 400 160");
  assert.equal(NAMER_SVG_WIDTH, 400);
  assert.equal(NAMER_SVG_HEIGHT, 160);
  assert.equal(NAMER_GLYPH_VECTORS.length, 3);
  assert.deepEqual(
    NAMER_GLYPH_VECTORS.map((g) => g.id),
    ["resh", "mem", "nun"]
  );
});

test("getNamerSvgPaths emits valid closed SVG cubic-Bezier paths with finite coordinates", () => {
  const paths = getNamerSvgPaths();
  assert.equal(paths.length, 3);
  for (const glyph of paths) {
    assert.ok(glyph.d.startsWith("M "), `expected M command on ${glyph.id}`);
    assert.ok(glyph.d.includes(" C "), `expected cubic Bezier C command on ${glyph.id}`);
    assert.ok(glyph.d.endsWith(" Z"), `expected closed path Z on ${glyph.id}`);
    assert.ok(!glyph.d.includes("NaN") && !glyph.d.includes("Infinity"));
  }
});
