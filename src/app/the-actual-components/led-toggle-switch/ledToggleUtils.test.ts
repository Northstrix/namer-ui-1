import assert from "node:assert/strict";
import test from "node:test";
import { computeToggleWordFit } from "./ledToggleUtils";

test("computeToggleWordFit scales down longer words and centers vertically", () => {
  const onFit = computeToggleWordFit("ON", undefined, 2);
  const offFit = computeToggleWordFit("OFF", undefined, 2);
  const longFit = computeToggleWordFit("ACTIVATED", undefined, 2);

  assert.equal(onFit.fontSize, 11.5);
  assert.equal(offFit.fontSize, 10.5);
  assert.ok(longFit.fontSize < offFit.fontSize);
  assert.ok(longFit.fontSize >= 6.5);
  assert.ok(onFit.y > 15 && onFit.y < 22);
});

test("computeToggleWordFit handles Hebrew RTL labels cleanly without letter-spacing inflation", () => {
  const heOn = computeToggleWordFit("כן", undefined, 1);
  const heOff = computeToggleWordFit("לא", undefined, 1);
  assert.equal(heOn.letterSpacing, 0);
  assert.equal(heOff.letterSpacing, 0);
  assert.equal(heOn.fontSize, 11.5);
});
