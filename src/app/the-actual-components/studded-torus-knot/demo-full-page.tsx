"use client";

import React, { useState } from "react";
import StuddedTorusKnot from "./StuddedTorusKnot";
import { useTranslation } from "@/context/app-context";
import type { TranslationKey } from "@/lib/translations";

interface FinishPreset {
  id: string;
  labelKey: TranslationKey;
  knotColor: string;
  studColor: string;
  starColor: string;
  metalness: number;
  roughness: number;
}

const FINISH_PRESETS: FinishPreset[] = [
  {
    id: "obsidian-iris",
    labelKey: "studded_torus_finish_obsidian",
    knotColor: "#181818",
    studColor: "#a19fe5",
    starColor: "#ffffff",
    metalness: 0.88,
    roughness: 0.42,
  },
  {
    id: "cobalt-steel",
    labelKey: "studded_torus_finish_cobalt",
    knotColor: "#4f4f4f",
    studColor: "#00a2fa",
    starColor: "#9ee2ff",
    metalness: 0.9,
    roughness: 0.36,
  },
  {
    id: "lime-graphite",
    labelKey: "studded_torus_finish_lime",
    knotColor: "#161616",
    studColor: "#6cc606",
    starColor: "#d9ff9e",
    metalness: 0.85,
    roughness: 0.48,
  },
];

const WINDING_PRESETS: Array<{ p: number; q: number; label: string }> = [
  { p: 2, q: 3, label: "(2, 3)" },
  { p: 3, q: 4, label: "(3, 4)" },
  { p: 3, q: 5, label: "(3, 5)" },
  { p: 4, q: 7, label: "(4, 7)" },
];

export default function StuddedTorusKnotFullPageDemo() {
  const t = useTranslation();
  const [winding, setWinding] = useState({ p: 2, q: 3 });
  const [finishId, setFinishId] = useState("obsidian-iris");
  const [studRows, setStudRows] = useState(44);
  const [studHeight, setStudHeight] = useState(0.24);
  const [showStars, setShowStars] = useState(true);

  const finish =
    FINISH_PRESETS.find((f) => f.id === finishId) ?? FINISH_PRESETS[0];

  return (
    <div className="flex w-full flex-col gap-5 rounded-xl border border-border bg-surface-void p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {WINDING_PRESETS.map((preset) => {
            const active = winding.p === preset.p && winding.q === preset.q;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => setWinding({ p: preset.p, q: preset.q })}
                className={`rounded-md border px-3 py-1.5 font-mono text-xs transition-colors ${
                  active
                    ? "border-accent bg-accent/15 text-foreground"
                    : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {FINISH_PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFinishId(item.id)}
              className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                finishId === item.id
                  ? "border-accent bg-accent/15 text-foreground"
                  : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
              }`}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm border border-white/25"
                style={{ backgroundColor: item.studColor }}
              />
              {t(item.labelKey)}
            </button>
          ))}

          <button
            type="button"
            data-testid="studded-torus-toggle-stars"
            onClick={() => setShowStars((v) => !v)}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showStars
                ? "border-accent/60 bg-accent/15 text-foreground"
                : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
            }`}
          >
            {showStars
              ? t("studded_torus_stars_on")
              : t("studded_torus_stars_off")}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6 text-xs text-muted-foreground">
        <label className="flex items-center gap-2.5">
          <span>{t("studded_torus_rows_label")}:</span>
          <input
            type="range"
            min={20}
            max={72}
            step={2}
            value={studRows}
            onChange={(e) => setStudRows(Number(e.target.value))}
            className="w-28 accent-[#00a2fa]"
          />
          <span className="font-mono tabular-nums text-foreground">{studRows}</span>
        </label>

        <label className="flex items-center gap-2.5">
          <span>{t("studded_torus_height_label")}:</span>
          <input
            type="range"
            min={0.1}
            max={0.44}
            step={0.02}
            value={studHeight}
            onChange={(e) => setStudHeight(Number(e.target.value))}
            className="w-28 accent-[#00a2fa]"
          />
          <span className="font-mono tabular-nums text-foreground">
            {studHeight.toFixed(2)}
          </span>
        </label>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-border/70 bg-surface-trench">
        <StuddedTorusKnot
          p={winding.p}
          q={winding.q}
          studRows={studRows}
          studHeight={studHeight}
          knotColor={finish.knotColor}
          studColor={finish.studColor}
          starColor={finish.starColor}
          showStars={showStars}
          metalness={finish.metalness}
          roughness={finish.roughness}
          backgroundColor="#080808"
          height="380px"
        />
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {t("studded_torus_hint")}
      </p>
    </div>
  );
}
