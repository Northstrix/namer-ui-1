"use client";

import React, { useState } from "react";
import BooleanMosaic from "./BooleanMosaic";
import type { BooleanOperator } from "./booleanMosaicUtils";
import { useTranslation } from "@/context/app-context";
import { useToast } from "@/hooks/use-toast";
import { Pause, Play } from "lucide-react";

const OPERATORS: BooleanOperator[] = ["XOR", "AND", "OR", "NAND", "XNOR"];

const PALETTE_PRESETS: Array<{
  id: string;
  labelKey: string;
  colors: string[];
}> = [
  {
    id: "namer",
    labelKey: "boolean_mosaic_palette_namer",
    colors: ["#4776cb", "#a19fe5", "#6cc606", "#39bdff"],
  },
  {
    id: "obsidian",
    labelKey: "boolean_mosaic_palette_mono",
    colors: ["#f5f5f5", "#c4c4c4", "#8a8a8a", "#525252"],
  },
  {
    id: "signal",
    labelKey: "boolean_mosaic_palette_signal",
    colors: ["#f2ea41", "#f48b3d", "#f24079", "#8740f2"],
  },
];

export default function BooleanMosaicFullPageDemo() {
  const t = useTranslation();
  const { toast } = useToast();
  const [operator, setOperator] = useState<BooleanOperator>("XOR");
  const [cellSize, setCellSize] = useState(18);
  const [speed, setSpeed] = useState(1);
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const activePreset = PALETTE_PRESETS[paletteIdx];

  return (
    <div
      className="flex w-full flex-col gap-5 rounded-xl border border-border bg-surface-void p-4 sm:p-6"
      data-testid="boolean-mosaic-demo"
    >
      {/* Interactive Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface-recessed px-4 py-3">
        {/* Operator selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          {OPERATORS.map((op) => {
            const active = operator === op;
            return (
              <button
                key={op}
                type="button"
                onClick={() => setOperator(op)}
                className={`rounded-md border px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                  active
                    ? "border-accent bg-surface-elevated text-foreground"
                    : "border-border bg-surface-base text-muted-foreground hover:text-foreground"
                }`}
              >
                {op}
              </button>
            );
          })}
        </div>

        {/* Sliders & Play/Pause */}
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{t("boolean_mosaic_cell_label")}:</span>
            <input
              type="range"
              min={10}
              max={34}
              value={cellSize}
              onChange={(e) => setCellSize(Number(e.target.value))}
              className="h-1.5 w-24 accent-[hsl(var(--accent))]"
            />
            <span className="font-mono text-foreground">{cellSize}px</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{t("boolean_mosaic_speed_label")}:</span>
            <input
              type="range"
              min={0.2}
              max={2.4}
              step={0.2}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="h-1.5 w-20 accent-[hsl(var(--accent))]"
            />
            <span className="font-mono text-foreground">{speed.toFixed(1)}x</span>
          </label>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-base px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
          >
            {paused ? (
              <>
                <Play className="h-3.5 w-3.5 text-accent" />
                {t("boolean_mosaic_resume")}
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 text-accent" />
                {t("boolean_mosaic_pause")}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Palette strip */}
      <div className="flex flex-wrap items-center gap-2">
        {PALETTE_PRESETS.map((preset, idx) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => setPaletteIdx(idx)}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              paletteIdx === idx
                ? "border-accent bg-surface-elevated text-foreground"
                : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
            }`}
          >
            <span className="flex items-center gap-1">
              {preset.colors.slice(0, 3).map((hex) => (
                <span
                  key={hex}
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
            <span>{t(preset.labelKey)}</span>
          </button>
        ))}
      </div>

      {/* Interactive Surface */}
      <BooleanMosaic
        operator={operator}
        cellSize={cellSize}
        cellGap={2}
        speed={speed}
        modulus={9}
        palette={activePreset.colors}
        paused={paused}
        interactive
        className="h-[340px] w-full"
        onCellClick={(op) =>
          toast({
            title: t("boolean_mosaic_title"),
            description: `${t("boolean_mosaic_toast_gate")}: ${op}`,
          })
        }
      >
        <div className="pointer-events-none rounded-xl border border-white/15 bg-[#0a0a0a]/85 px-5 py-3 text-center backdrop-blur-md">
          <div className="font-mono text-sm font-semibold text-zinc-100">
            {operator} MATRIX FIELD
          </div>
          <div className="mt-0.5 text-xs text-zinc-400">
            {t("boolean_mosaic_hint")}
          </div>
        </div>
      </BooleanMosaic>
    </div>
  );
}
