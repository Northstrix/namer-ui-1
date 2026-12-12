export interface InkMetrics {
  w: number;
  up: number;
  down: number;
}

export interface WordFitResult {
  fontSize: number;
  letterSpacing: number;
  y: number;
}

/**
 * Pure Kvish SVG ink-fit math for LED toggle track labels:
 * Scales font size conservatively by grapheme length and actual canvas ink metrics
 * so localized labels ("ON", "OFF", "כן", "לא", "SÍ", "NO") center cleanly inside the track.
 */
export function computeToggleWordFit(
  word: string,
  metrics?: InkMetrics,
  dpr = 1,
  zoneW = 33,
  zoneH = 30,
  innerW = 29
): WordFitResult {
  const safeWord = String(word || "");
  const chars = [...safeWord];
  const n = Math.max(1, chars.length);
  const base = n >= 4 ? 9.5 : n === 3 ? 10.5 : 11.5;
  const ls = /^[\u0000-\u024f\s]+$/.test(safeWord) ? 0.04 : 0;
  const m: InkMetrics = metrics ?? { w: 0.62 * n, up: 72, down: 0 };

  const rawFs = Math.min(base, innerW / Math.max(0.25, m.w + ls * (n - 1)));
  const fs = Math.floor(Math.max(6.5, rawFs) * 4) / 4;
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const y =
    Math.round(((zoneH / 2 + ((m.up - m.down) / 100) * (fs / 2)) * safeDpr)) /
    safeDpr;

  void zoneW;
  return {
    fontSize: fs,
    letterSpacing: ls * fs,
    y,
  };
}
