import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_BADGE_COLORS,
  NAMER_BADGE_GLYPH_PATHS,
  normalizeGradientStops,
  resolveBadgeDirection,
  resolveLogoBoxBackground,
  resolveLogoBoxBorder,
  sanitizeBadgeHref,
} from "./badgeHtmlUtils";

test("resolveBadgeDirection mirrors text alignment, gradient direction, and indicator flip for RTL", () => {
  const ltr = resolveBadgeDirection(false);
  assert.equal(ltr.dir, "ltr");
  assert.equal(ltr.textAlign, "left");
  assert.equal(ltr.gradientX1, "0%");
  assert.equal(ltr.gradientX2, "100%");
  assert.equal(ltr.gradientAngle, 135);
  assert.equal(ltr.arrowScaleX, 1);

  const rtl = resolveBadgeDirection(true);
  assert.equal(rtl.dir, "rtl");
  assert.equal(rtl.textAlign, "right");
  assert.equal(rtl.gradientX1, "100%");
  assert.equal(rtl.gradientX2, "0%");
  assert.equal(rtl.gradientAngle, 225);
  assert.equal(rtl.arrowScaleX, -1);
});

test("sanitizeBadgeHref allows safe HTTP(S) & relative paths while rejecting javascript/data URIs", () => {
  assert.equal(sanitizeBadgeHref("https://namer-ui.netlify.app/"), "https://namer-ui.netlify.app/");
  assert.equal(sanitizeBadgeHref("/components/badge-html"), "/components/badge-html");
  assert.equal(sanitizeBadgeHref("//evil.example"), undefined);
  assert.equal(sanitizeBadgeHref("javascript:alert(1)"), undefined);
  assert.equal(sanitizeBadgeHref("   "), undefined);
});

test("resolveLogoBoxBorder handles zero/none/custom outline widths cleanly", () => {
  assert.equal(resolveLogoBoxBorder("0px", "#ffffff"), "none");
  assert.equal(resolveLogoBoxBorder(0, "#ffffff"), "none");
  assert.equal(resolveLogoBoxBorder("2px", "#4776cb"), "2px solid #4776cb");
  assert.equal(resolveLogoBoxBorder(undefined, "#242424"), "none");
});

test("resolveLogoBoxBackground builds Namer 3-stop gradient by default and supports solid mode", () => {
  assert.equal(
    resolveLogoBoxBackground({
      mode: "gradient",
      solidColor: "#111111",
      angle: 135,
    }),
    "linear-gradient(135deg, #4776cb, #a19fe5, #6cc606)"
  );
  assert.equal(
    resolveLogoBoxBackground({
      mode: "solid",
      solidColor: "#141414",
      angle: 135,
    }),
    "#141414"
  );
});

test("NAMER_BADGE_GLYPH_PATHS encodes 3 Hebrew glyphs and normalizeGradientStops defaults safely", () => {
  assert.equal(NAMER_BADGE_GLYPH_PATHS.length, 3);
  assert.deepEqual(normalizeGradientStops(), DEFAULT_BADGE_COLORS.logoGradientColors);
  assert.deepEqual(normalizeGradientStops(["#111111"]), ["#111111", "#111111", "#111111"]);
  assert.deepEqual(normalizeGradientStops(["#00a2fa", "#6cc606"]), ["#00a2fa", "#00a2fa", "#6cc606"]);
});
