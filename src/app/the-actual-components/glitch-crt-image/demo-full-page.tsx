"use client";

import React, { useState } from "react";
import GlitchCrtImage from "./GlitchCrtImage";
import { PhosphorPattern } from "./glitchCrtUtils";
import { useTranslation } from "@/context/app-context";
import { useToast } from "@/hooks/use-toast";

export default function GlitchCrtImageFullPageDemo() {
  const t = useTranslation();
  const { toast } = useToast();
  const [trigger, setTrigger] = useState<"hover" | "click" | "always" | "interval">("hover");
  const [intensity, setIntensity] = useState(0.7);
  const [scanlineOpacity, setScanlineOpacity] = useState(0.34);
  const [rgbSplitSpread, setRgbSplitSpread] = useState(1);
  const [vignetteOpacity, setVignetteOpacity] = useState(0.72);
  const [noiseOpacity, setNoiseOpacity] = useState(0.08);
  const [curvature, setCurvature] = useState(0.45);
  const [phosphorPattern, setPhosphorPattern] = useState<PhosphorPattern>("triad");

  return (
    <div className="flex w-full flex-col gap-6 p-4 sm:p-6">
      {/* Interactive Controls */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface-recessed p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-md border border-border bg-surface-base p-1">
            {(["hover", "click", "always", "interval"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                data-testid={`glitch-crt-mode-${mode}`}
                onClick={() => setTrigger(mode)}
                className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                  trigger === mode
                    ? "bg-surface-raised text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t(`glitch_crt_mode_${mode}`)}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-base p-1">
            <span className="px-2 text-xs text-muted-foreground">
              {t("glitch_crt_pattern_label")}:
            </span>
            {(["triad", "grid", "none"] as const).map((pat) => (
              <button
                key={pat}
                type="button"
                data-testid={`glitch-crt-pattern-${pat}`}
                onClick={() => setPhosphorPattern(pat)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  phosphorPattern === pat
                    ? "bg-surface-raised text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t(`glitch_crt_pattern_${pat}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex items-center justify-between gap-3 text-muted-foreground">
            <span className="text-xs font-medium text-foreground">
              {t("glitch_crt_intensity_label")}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={intensity}
                onChange={(e) => setIntensity(Number(e.target.value))}
                style={{ accentColor: "#a19fe5" }}
              />
              <span className="w-10 text-right font-mono text-xs text-foreground">
                {Math.round(intensity * 100)}%
              </span>
            </div>
          </label>

          <label className="flex items-center justify-between gap-3 text-muted-foreground">
            <span className="text-xs font-medium text-foreground">
              {t("glitch_crt_scanline_label")}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={0.75}
                step={0.05}
                value={scanlineOpacity}
                onChange={(e) => setScanlineOpacity(Number(e.target.value))}
                style={{ accentColor: "#a19fe5" }}
              />
              <span className="w-10 text-right font-mono text-xs text-foreground">
                {Math.round(scanlineOpacity * 100)}%
              </span>
            </div>
          </label>

          <label className="flex items-center justify-between gap-3 text-muted-foreground">
            <span className="text-xs font-medium text-foreground">
              {t("glitch_crt_rgb_spread_label")}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={2.4}
                step={0.1}
                value={rgbSplitSpread}
                onChange={(e) => setRgbSplitSpread(Number(e.target.value))}
                style={{ accentColor: "#a19fe5" }}
              />
              <span className="w-10 text-right font-mono text-xs text-foreground">
                {rgbSplitSpread.toFixed(1)}x
              </span>
            </div>
          </label>

          <label className="flex items-center justify-between gap-3 text-muted-foreground">
            <span className="text-xs font-medium text-foreground">
              {t("glitch_crt_vignette_label")}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={0.95}
                step={0.05}
                value={vignetteOpacity}
                onChange={(e) => setVignetteOpacity(Number(e.target.value))}
                style={{ accentColor: "#a19fe5" }}
              />
              <span className="w-10 text-right font-mono text-xs text-foreground">
                {Math.round(vignetteOpacity * 100)}%
              </span>
            </div>
          </label>

          <label className="flex items-center justify-between gap-3 text-muted-foreground">
            <span className="text-xs font-medium text-foreground">
              {t("glitch_crt_noise_label")}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={0.45}
                step={0.05}
                value={noiseOpacity}
                onChange={(e) => setNoiseOpacity(Number(e.target.value))}
                style={{ accentColor: "#a19fe5" }}
              />
              <span className="w-10 text-right font-mono text-xs text-foreground">
                {Math.round(noiseOpacity * 100)}%
              </span>
            </div>
          </label>

          <label className="flex items-center justify-between gap-3 text-muted-foreground">
            <span className="text-xs font-medium text-foreground">
              {t("glitch_crt_curvature_label")}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={curvature}
                onChange={(e) => setCurvature(Number(e.target.value))}
                style={{ accentColor: "#a19fe5" }}
              />
              <span className="w-10 text-right font-mono text-xs text-foreground">
                {Math.round(curvature * 100)}%
              </span>
            </div>
          </label>
        </div>
      </div>

      {/* Monitors */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <GlitchCrtImage
          src="/showcase/merucav.webp"
          alt="Merucav shader workspace"
          trigger={trigger}
          intensity={intensity}
          scanlineOpacity={scanlineOpacity}
          rgbSplitSpread={rgbSplitSpread}
          vignetteOpacity={vignetteOpacity}
          noiseOpacity={noiseOpacity}
          curvature={curvature}
          phosphorPattern={phosphorPattern}
          hoverZoom={1.03}
          aspectRatio="16 / 10"
          caption={t("glitch_crt_caption_1")}
          onGlitchStart={() => {
            if (trigger === "click") {
              toast({
                title: t("glitch_crt_title"),
                description: t("glitch_crt_toast_toggled"),
              });
            }
          }}
        />
        <GlitchCrtImage
          src="/showcase/kerach.webp"
          alt="Kerach shader typography"
          trigger={trigger}
          intensity={intensity}
          scanlineOpacity={scanlineOpacity}
          rgbSplitSpread={rgbSplitSpread}
          vignetteOpacity={vignetteOpacity}
          noiseOpacity={noiseOpacity}
          curvature={curvature}
          phosphorPattern={phosphorPattern}
          tintColor="#7898e6"
          hoverZoom={1.03}
          aspectRatio="16 / 10"
          caption={t("glitch_crt_caption_2")}
          onGlitchStart={() => {
            if (trigger === "click") {
              toast({
                title: t("glitch_crt_title"),
                description: t("glitch_crt_toast_toggled"),
              });
            }
          }}
        />
      </div>
    </div>
  );
}
