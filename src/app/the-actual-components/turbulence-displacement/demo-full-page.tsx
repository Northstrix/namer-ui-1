"use client";

import React, { useState } from "react";
import TurbulenceDisplacement from "./TurbulenceDisplacement";
import { ColorMatrixMode, TurbulenceNoiseType, TurbulenceTrigger } from "./turbulenceUtils";
import { useTranslation } from "@/context/app-context";
import type { TranslationKey } from "@/lib/translations";
import NamerLogoSvg from "@/components/NamerLogoSvg";

const TRIGGER_LABELS: Record<TurbulenceTrigger, TranslationKey> = {
  hover: "turbulence_mode_hover",
  click: "turbulence_mode_click",
  always: "turbulence_mode_always",
};

const MATRIX_LABELS: Record<ColorMatrixMode, TranslationKey> = {
  none: "turbulence_matrix_none",
  contrast: "turbulence_matrix_contrast",
  duotone: "turbulence_matrix_duotone",
  hueRotate: "turbulence_matrix_hueRotate",
};

export default function TurbulenceDisplacementFullPageDemo() {
  const t = useTranslation();
  const [trigger, setTrigger] = useState<TurbulenceTrigger>("hover");
  const [noiseType, setNoiseType] = useState<TurbulenceNoiseType>("fractalNoise");
  const [matrixMode, setMatrixMode] = useState<ColorMatrixMode>("none");
  const [activeScale, setActiveScale] = useState(34);
  const [freqX, setFreqX] = useState(0.018);
  const [animateFlow, setAnimateFlow] = useState(true);

  return (
    <div className="flex w-full flex-col gap-5 rounded-xl border border-border bg-surface-void p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {(["hover", "click", "always"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTrigger(mode)}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                trigger === mode
                  ? "border-accent bg-accent/15 text-foreground"
                  : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(TRIGGER_LABELS[mode])}
            </button>
          ))}

          {(["fractalNoise", "turbulence"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setNoiseType(kind)}
              className={`rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                noiseType === kind
                  ? "border-accent bg-accent/15 text-foreground"
                  : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
              }`}
            >
              {kind}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["none", "contrast", "duotone", "hueRotate"] as const).map((cm) => (
            <button
              key={cm}
              type="button"
              onClick={() => setMatrixMode(cm)}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                matrixMode === cm
                  ? "border-accent bg-accent/15 text-foreground"
                  : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
              }`}
            >
              {t(MATRIX_LABELS[cm])}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setAnimateFlow((v) => !v)}
            className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              animateFlow
                ? "border-accent/60 bg-accent/15 text-foreground"
                : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
            }`}
          >
            {animateFlow ? t("turbulence_flow_on") : t("turbulence_flow_off")}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6 text-xs text-muted-foreground">
        <label className="flex items-center gap-2.5">
          <span>{t("turbulence_scale_label")}:</span>
          <input
            type="range"
            min={6}
            max={72}
            step={2}
            value={activeScale}
            onChange={(e) => setActiveScale(Number(e.target.value))}
            className="w-28 accent-[#00a2fa]"
          />
          <span className="font-mono tabular-nums text-foreground">{activeScale}</span>
        </label>

        <label className="flex items-center gap-2.5">
          <span>{t("turbulence_freq_label")}:</span>
          <input
            type="range"
            min={0.004}
            max={0.06}
            step={0.002}
            value={freqX}
            onChange={(e) => setFreqX(Number(e.target.value))}
            className="w-28 accent-[#00a2fa]"
          />
          <span className="font-mono tabular-nums text-foreground">
            {freqX.toFixed(3)}
          </span>
        </label>
      </div>

      <TurbulenceDisplacement
        trigger={trigger}
        turbulenceType={noiseType}
        baseFrequencyX={freqX}
        baseFrequencyY={Number((freqX * 1.6).toFixed(4))}
        activeScale={activeScale}
        restScale={trigger === "always" ? activeScale : 0}
        colorMatrixMode={matrixMode}
        colorMatrixTarget="graphic"
        duotoneShadowColor="#080808"
        duotoneHighlightColor="#00a2fa"
        animateFlow={animateFlow}
        backgroundColor="#0c0c0c"
        borderColor="#262626"
        activeBorderColor="#00a2fa"
        padding="48px 24px"
        className="w-full"
      >
        <div className="flex flex-col items-center justify-center gap-4 text-center select-none">
          <NamerLogoSvg variant="gradient" width={140} />
          <div className="text-3xl sm:text-5xl font-black tracking-tight text-foreground">
            NAMER OPTICAL FIELD
          </div>
          <p className="max-w-md text-sm text-muted-foreground">
            {t("turbulence_stage_caption")}
          </p>
        </div>
      </TurbulenceDisplacement>
    </div>
  );
}
