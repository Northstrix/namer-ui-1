"use client";

import React, { useEffect, useState } from "react";
import BezierEasingEditor from "./BezierEasingEditor";
import {
  ControlPoints,
  clamp,
  evaluateCubicBezierAtX,
  formatCubicBezierCss,
} from "./bezierEasingUtils";
import { useApp } from "@/context/app-context";

export default function BezierEasingEditorFullPage() {
  const { lang } = useApp();
  const [points, setPoints] = useState<ControlPoints>([0.34, 1.56, 0.64, 1]);
  const [durationMs, setDurationMs] = useState(1100);
  const [playTick, setPlayTick] = useState(1);
  const [progress, setProgress] = useState(1);

  const isRTL = lang === "he";

  const copy =
    lang === "he"
      ? {
          stageTitle: "בדיקת תנועה בזמן אמת",
          stageDesc: "העקומה שולטת ישירות בהעתקה, בסיבוב ובסקאלה של רכיב הדגמה.",
          duration: "משך האנימציה",
          trigger: "הרץ מעבר",
          cssLabel: "פונקציית מעבר פעילה",
          play: "נגן",
          copyBtn: "העתק CSS",
          editorTitle: "עורך עקומת בזייה",
        }
      : lang === "es"
        ? {
            stageTitle: "Escenario de movimiento en vivo",
            stageDesc: "La curva controla directamente la traslación, escala y rotación del espécimen.",
            duration: "Duración",
            trigger: "Ejecutar transición",
            cssLabel: "Expresión CSS activa",
            play: "Reproducir",
            copyBtn: "Copiar CSS",
            editorTitle: "CURVA DE TIEMPO",
          }
        : {
            stageTitle: "Live Motion Stage",
            stageDesc: "The curve drives translation, scale, and tilt on the specimen block in real time.",
            duration: "Duration",
            trigger: "Run Transition",
            cssLabel: "Active CSS Timing Function",
            play: "Play",
            copyBtn: "Copy CSS",
            editorTitle: "TIMING CURVE",
          };

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) {
      setProgress(1);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = clamp((now - start) / durationMs, 0, 1);
      setProgress(t);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playTick, durationMs]);

  const eased = evaluateCubicBezierAtX(progress, points);
  const cssVal = formatCubicBezierCss(points);

  return (
    <div
      dir={isRTL ? "rtl" : "ltr"}
      className="grid w-full grid-cols-1 gap-5 rounded-xl border border-[#242424] bg-[#0e0e0e] p-4 sm:p-6 lg:grid-cols-12"
    >
      {/* Left: Editor */}
      <div className="lg:col-span-5">
        <BezierEasingEditor
          value={points}
          onChange={(next) => {
            setPoints(next);
            setPlayTick((c) => c + 1);
          }}
          previewDurationMs={durationMs}
          title={copy.editorTitle}
          playLabel={copy.play}
          copyLabel={copy.copyBtn}
          isRTL={isRTL}
        />
      </div>

      {/* Right: Specimen Motion Stage */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#222222] bg-[#121212] p-5 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">
              {copy.stageTitle}
            </h3>
            <p className="mt-1 text-xs text-[#9e9e9e]">{copy.stageDesc}</p>
          </div>
          <button
            type="button"
            onClick={() => setPlayTick((c) => c + 1)}
            className="rounded-md border border-[#343434] bg-[#1c1c1c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[#4d4d4d] hover:bg-[#262626]"
          >
            {copy.trigger}
          </button>
        </div>

        {/* Translation + Scale + Rotation Track */}
        <div
          dir="ltr"
          className="relative flex h-44 w-full items-center overflow-hidden rounded-xl border border-[#1f1f1f] bg-[#050505] px-8"
        >
          {/* Baseline ticks */}
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-px -translate-y-1/2 bg-[#1c1c1c]" />
          <div className="pointer-events-none absolute left-8 top-5 bottom-5 w-px bg-[#222222]" />
          <div className="pointer-events-none absolute right-8 top-5 bottom-5 w-px bg-[#222222]" />

          <div
            className="relative z-10 flex h-16 w-16 items-center justify-center rounded-xl border border-white/25 text-xs font-bold tracking-wider text-white shadow-[0_14px_30px_rgba(0,0,0,0.7)]"
            style={{
              background: "linear-gradient(135deg, #4776cb, #a19fe5, #6cc606)",
              left: `${eased * 82}%`,
              transform: `scale(${0.86 + eased * 0.2}) rotate(${(eased - 0.5) * 18}deg)`,
            }}
          >
            נמר
          </div>
        </div>

        {/* Duration + Readout Footer */}
        <div className="grid grid-cols-1 gap-4 border-t border-[#1e1e1e] pt-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs text-[#9e9e9e]">
              <span>{copy.duration}</span>
              <span className="font-mono tabular-nums text-[#f0f0f0]">
                {durationMs}ms
              </span>
            </div>
            <input
              type="range"
              min={350}
              max={2400}
              step={50}
              value={durationMs}
              onChange={(e) => {
                setDurationMs(Number(e.target.value));
                setPlayTick((c) => c + 1);
              }}
              className="accent-[#4776cb]"
            />
          </label>

          <div className="flex flex-col justify-center gap-1 rounded-lg border border-[#222222] bg-[#0a0a0a] px-3 py-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#808080]">
              {copy.cssLabel}
            </span>
            <code
              dir="ltr"
              className="truncate font-mono text-xs tabular-nums text-[#a19fe5]"
            >
              transition-timing-function: {cssVal};
            </code>
          </div>
        </div>
      </div>
    </div>
  );
}
