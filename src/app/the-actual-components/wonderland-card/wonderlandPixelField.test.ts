import test from "node:test";
import assert from "node:assert/strict";
import {
  WONDERLAND_DEFAULT_PIXEL_COLORS,
  createWonderlandPixelField,
  stepWonderlandPixelField,
} from "./wonderlandPixelField";

test("createWonderlandPixelField generates staggered <pixel-canvas> cells with radial origin delays", () => {
  const particles = createWonderlandPixelField({
    width: 320,
    height: 420,
    gap: 8,
    speed: 42,
    colors: [...WONDERLAND_DEFAULT_PIXEL_COLORS],
    reducedMotion: false,
    originX: 160,
    originY: 210,
  });

  assert.ok(particles.length > 1000);
  const centerCell = particles.reduce((best, p) =>
    p.delayMs < best.delayMs ? p : best
  );
  const cornerCell = particles[0];
  assert.ok(centerCell.delayMs < cornerCell.delayMs);
});

test("stepWonderlandPixelField blooms pixels near pointer and settles when idle", () => {
  const particles = createWonderlandPixelField({
    width: 240,
    height: 320,
    gap: 10,
    speed: 45,
    colors: [...WONDERLAND_DEFAULT_PIXEL_COLORS],
    reducedMotion: false,
  });

  for (let i = 0; i < 40; i++) {
    stepWonderlandPixelField({
      particles,
      hovered: true,
      shimmerOnIdle: true,
      speed: 45,
      reducedMotion: false,
      pointerX: 120,
      pointerY: 160,
      width: 240,
      height: 320,
    });
  }

  const grownCount = particles.filter((p) => p.size > 0.5).length;
  assert.ok(grownCount > 50);

  let settled = false;
  for (let i = 0; i < 60; i++) {
    settled = stepWonderlandPixelField({
      particles,
      hovered: false,
      shimmerOnIdle: false,
      speed: 45,
      reducedMotion: false,
      width: 240,
      height: 320,
    });
  }
  assert.equal(settled, true);
});
