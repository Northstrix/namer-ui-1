"use client";

import React, { useState } from "react";
import KineticFanLoop, { type KineticFanItem } from "./KineticFanLoop";
import { useTranslation } from "@/context/app-context";
import useIsRTL from "@/hooks/useIsRTL";
import { useToast } from "@/hooks/use-toast";
import { Pause, Play } from "lucide-react";

const AXIOMS_ITEMS: KineticFanItem[] = [
  { id: "ax-1", eyebrow: "Q01 · Architecture", label: "Should we abstract early?", detail: "It depends." },
  { id: "ax-2", eyebrow: "Q02 · Motion", label: "Does every button need springs?", detail: "It depends." },
  { id: "ax-3", eyebrow: "Q03 · Shaders", label: "Canvas2D or full WebGL2?", detail: "It depends." },
  { id: "ax-4", eyebrow: "Q04 · Layout", label: "Fixed grid or fluid masonry?", detail: "It depends." },
  { id: "ax-5", eyebrow: "Q05 · Contrast", label: "Pure obsidian or tint?", detail: "Equal R=G=B." },
  { id: "ax-6", eyebrow: "Q06 · State", label: "Server state or local hooks?", detail: "It depends." },
];

const TIMELINE_ITEMS: KineticFanItem[] = [
  { id: "tl-1", eyebrow: "Step 01", label: "Sculpted 3D Hero & Footer", detail: "Three.js" },
  { id: "tl-2", eyebrow: "Step 02", label: "Matrix Pages Card Shader", detail: "WebGL2" },
  { id: "tl-3", eyebrow: "Step 03", label: "Kinetic CRT Glitch Bezel", detail: "RGB Tear" },
  { id: "tl-4", eyebrow: "Step 04", label: "Boolean Algebraic Matrix", detail: "XOR/AND" },
  { id: "tl-5", eyebrow: "Step 05", label: "Cylindrical Vertical Fan", detail: "CSS 3D" },
  { id: "tl-6", eyebrow: "Step 06", label: "Verified Unit & Live UX", detail: "100%" },
];

export default function KineticFanLoopFullPageDemo() {
  const t = useTranslation();
  const isRTL = useIsRTL();
  const { toast } = useToast();

  const [dataset, setDataset] = useState<"axioms" | "timeline">("axioms");
  const [fanSpreadDeg, setFanSpreadDeg] = useState(16);
  const [autoPlay, setAutoPlay] = useState(true);
  const [activeLabel, setActiveLabel] = useState(AXIOMS_ITEMS[0].label);

  const activeItems = dataset === "axioms" ? AXIOMS_ITEMS : TIMELINE_ITEMS;

  return (
    <div
      className="flex w-full flex-col gap-5 rounded-xl border border-border bg-surface-void p-4 sm:p-6"
      data-testid="kinetic-fan-demo"
    >
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface-recessed px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDataset("axioms");
              setActiveLabel(AXIOMS_ITEMS[0].label);
            }}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              dataset === "axioms"
                ? "border-accent bg-surface-elevated text-foreground"
                : "border-border bg-surface-base text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("kinetic_fan_preset_axioms")}
          </button>
          <button
            type="button"
            onClick={() => {
              setDataset("timeline");
              setActiveLabel(TIMELINE_ITEMS[0].label);
            }}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              dataset === "timeline"
                ? "border-accent bg-surface-elevated text-foreground"
                : "border-border bg-surface-base text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("kinetic_fan_preset_timeline")}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{t("kinetic_fan_spread_label")}:</span>
            <input
              type="range"
              min={10}
              max={24}
              value={fanSpreadDeg}
              onChange={(e) => setFanSpreadDeg(Number(e.target.value))}
              className="h-1.5 w-24 accent-[hsl(var(--accent))]"
            />
            <span className="font-mono text-foreground">{fanSpreadDeg}°</span>
          </label>

          <button
            type="button"
            onClick={() => setAutoPlay((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-base px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
          >
            {autoPlay ? (
              <>
                <Pause className="h-3.5 w-3.5 text-accent" />
                {t("kinetic_fan_autoplay_on")}
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 text-accent" />
                {t("kinetic_fan_autoplay_off")}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Stage */}
      <KineticFanLoop
        items={activeItems}
        fanSpreadDeg={fanSpreadDeg}
        radiusPx={220}
        autoPlay={autoPlay}
        intervalMs={2300}
        accentColor="#39bdff"
        backgroundColor="#0a0a0a"
        isRTL={isRTL}
        height="340px"
        onActiveChange={(_idx, item) => setActiveLabel(item.label)}
        onItemSelect={(_idx, item) =>
          toast({
            title: item.label,
            description: item.detail || item.eyebrow,
          })
        }
      />

      {/* Footer readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{t("kinetic_fan_hint")}</span>
        <span className="font-mono text-foreground">{activeLabel}</span>
      </div>
    </div>
  );
}
