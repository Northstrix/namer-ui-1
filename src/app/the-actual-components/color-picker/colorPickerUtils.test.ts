import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_COLOR_MODES,
  KV_PRESET_COLORS,
  KV_VAR_N,
  cmykToHsva,
  formatContrastValue,
  formatHsva,
  generateKvVariations,
  generatePaletteSwatches,
  getBlendedContrastRatio,
  getContrastRatio,
  getRelativeLuminance,
  getWcagGrade,
  hsvaToCmyk,
  hsvaToOklab,
  hsvaToOklch,
  isValidHexInput,
  normalizeHex,
  oklabToHsva,
  oklchToHsva,
  parseColorToHsva,
} from "./colorPickerUtils.ts";
import { hsvaToRgba } from "@uiw/color-convert";

test("isValidHexInput accepts 3-char and 6-char hex with or without #", () => {
  assert.equal(isValidHexInput("#06B5EF"), true);
  assert.equal(isValidHexInput("06b5ef"), true);
  assert.equal(isValidHexInput("#fff"), true);
  assert.equal(isValidHexInput("abc"), true);
  assert.equal(isValidHexInput("#12"), false);
  assert.equal(isValidHexInput("#zzzzzz"), false);
});

test("normalizeHex expands shorthand and uppercases hex", () => {
  assert.equal(normalizeHex("abc"), "#AABBCC");
  assert.equal(normalizeHex("#06b5ef"), "#06B5EF");
  assert.equal(normalizeHex("invalid"), "#000000");
});

test("parseColorToHsva preserves hue on achromatic colors and parses all 7 formats", () => {
  const parsed = parseColorToHsva("#000000", 210, 80);
  assert.equal(parsed.h, 210);
  assert.equal(parsed.s, 80);
  assert.equal(parsed.v, 0);

  const fromHsv = parseColorToHsva("hsv(120, 100%, 50%)");
  assert.equal(Math.round(fromHsv.h), 120);
  assert.equal(Math.round(fromHsv.s), 100);
  assert.equal(Math.round(fromHsv.v), 50);

  const fromOklch = parseColorToHsva("oklch(68.4% 0.148 228)");
  const rgbOklch = hsvaToRgba(fromOklch);
  assert.ok(rgbOklch.b > rgbOklch.r);

  const fromOklab = parseColorToHsva("oklab(68.4% -0.098 -0.111)");
  const rgbOklab = hsvaToRgba(fromOklab);
  assert.ok(rgbOklab.b > rgbOklab.r);

  const fromCmyk = parseColorToHsva("cmyk(100%, 0%, 0%, 0%)");
  const rgbCmyk = hsvaToRgba(fromCmyk);
  assert.equal(Math.round(rgbCmyk.r), 0);
  assert.equal(Math.round(rgbCmyk.g), 255);
  assert.equal(Math.round(rgbCmyk.b), 255);
});

test("formatHsva supports all 7 modes including HSV, OKLCH, OKLab, and CMYK", () => {
  const red = { h: 0, s: 100, v: 100, a: 1 };
  assert.equal(ALL_COLOR_MODES.length, 7);
  assert.equal(formatHsva(red, "hex"), "#FF0000");
  assert.equal(formatHsva(red, "rgb"), "rgb(255, 0, 0)");
  assert.equal(formatHsva(red, "hsl"), "hsl(0, 100%, 50%)");
  assert.equal(formatHsva(red, "hsv"), "hsv(0, 100%, 100%)");
  assert.match(formatHsva(red, "oklch"), /^oklch\(\d+\.\d+% 0\.\d+ \d+\)$/);
  assert.match(formatHsva(red, "oklab"), /^oklab\(\d+\.\d+% -?\d+\.\d+ -?\d+\.\d+\)$/);
  assert.equal(formatHsva(red, "cmyk"), "cmyk(0%, 100%, 100%, 0%)");
});

test("OKLab, OKLCH, and CMYK round-trip sRGB primary colors faithfully", () => {
  const cyan = { h: 180, s: 100, v: 100, a: 1 };
  const lab = hsvaToOklab(cyan);
  const labBack = hsvaToRgba(oklabToHsva(lab));
  assert.ok(Math.abs(labBack.r - 0) <= 2);
  assert.ok(Math.abs(labBack.g - 255) <= 2);
  assert.ok(Math.abs(labBack.b - 255) <= 2);

  const lch = hsvaToOklch(cyan);
  const lchBack = hsvaToRgba(oklchToHsva(lch));
  assert.ok(Math.abs(lchBack.r - 0) <= 2);
  assert.ok(Math.abs(lchBack.g - 255) <= 2);
  assert.ok(Math.abs(lchBack.b - 255) <= 2);

  const cmyk = hsvaToCmyk({ h: 240, s: 100, v: 100, a: 1 });
  assert.deepEqual(
    {
      c: Math.round(cmyk.c),
      m: Math.round(cmyk.m),
      y: Math.round(cmyk.y),
      k: Math.round(cmyk.k),
    },
    { c: 100, m: 100, y: 0, k: 0 }
  );
  const blueBack = hsvaToRgba(cmykToHsva(cmyk));
  assert.equal(Math.round(blueBack.r), 0);
  assert.equal(Math.round(blueBack.g), 0);
  assert.equal(Math.round(blueBack.b), 255);
});

test("WCAG luminance, contrast ratio, and AA/AAA/XX grades match thresholds", () => {
  const whiteLum = getRelativeLuminance("#FFFFFF");
  const blackLum = getRelativeLuminance("#000000");
  assert.ok(whiteLum > 0.99);
  assert.ok(blackLum < 0.001);
  assert.equal(Math.round(getContrastRatio(whiteLum, blackLum)), 21);
  assert.equal(getBlendedContrastRatio("#FFFFFF", 0, 0), 1);
  assert.equal(formatContrastValue(4.567, "value:1"), "4.57:1");
  assert.equal(formatContrastValue(4.567, "1:value"), "1:4.57");
  assert.equal(formatContrastValue(4.567, "value"), "4.57");
  assert.equal(getWcagGrade(7.0), "AAA");
  assert.equal(getWcagGrade(4.5), "AA");
  assert.equal(getWcagGrade(4.49), "XX");
});

test("generateKvVariations produces 15 distinct shades and handles near-black/white", () => {
  assert.equal(KV_PRESET_COLORS.length, 10);

  const mid = generateKvVariations("#00A2FA", KV_VAR_N);
  assert.equal(mid.length, KV_VAR_N);
  assert.equal(mid[7], "#00A2FA");
  assert.equal(new Set(mid).size, KV_VAR_N);

  const nearBlack = generateKvVariations("#080808", KV_VAR_N);
  assert.equal(nearBlack.length, KV_VAR_N);
  assert.equal(new Set(nearBlack).size, KV_VAR_N);
  assert.equal(nearBlack[nearBlack.length - 1] !== "#080808", true);

  const nearWhite = generateKvVariations("#F8F8F8", KV_VAR_N);
  assert.equal(nearWhite.length, KV_VAR_N);
  assert.equal(new Set(nearWhite).size, KV_VAR_N);
  assert.equal(nearWhite[0] !== "#F8F8F8", true);
});

test("generatePaletteSwatches yields 5 variations + 3 harmonies in 'all' mode", () => {
  const swatches = generatePaletteSwatches({ h: 195, s: 95, v: 94, a: 1 }, "all");
  assert.equal(swatches.length, 8);
  assert.ok(swatches.every((s) => /^#[0-9A-F]{6}$/.test(s.hex)));
  assert.equal(
    swatches.filter((s) => s.kind === "tint").length,
    2
  );
  assert.equal(
    swatches.filter((s) => s.kind === "harmony").length,
    3
  );
});
