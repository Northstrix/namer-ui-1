"use client";

import React, { useState } from "react";
import SplitFlapBoard from "./SplitFlapBoard";
import { StaggerMode } from "./splitFlapUtils";
import { useApp } from "@/context/app-context";

interface BoardPreset {
  id: string;
  labelEn: string;
  labelHe: string;
  labelEs: string;
  lines: string[];
  isRTL: boolean;
}

const PRESETS: BoardPreset[] = [
  {
    id: "namer",
    labelEn: "Namer Brand",
    labelHe: "מותג נמר",
    labelEs: "Marca Namer",
    lines: ["{B} NAMER UI", "{P} OBSIDIAN", "{G} CRAFTED UI"],
    isRTL: false,
  },
  {
    id: "transit",
    labelEn: "Departures",
    labelHe: "לוח המראות",
    labelEs: "Salidas",
    lines: ["GATE B14  ON TIME", "{G} TLV -> NYC 09:40", "{B} BOARDING NOW"],
    isRTL: false,
  },
  {
    id: "hebrew",
    labelEn: "Hebrew RTL",
    labelHe: "עברית RTL",
    labelEs: "Hebreo RTL",
    lines: ["{B} שלום נמר", "{P} רכיבי ממשק", "{G} עיצוב חי"],
    isRTL: true,
  },
  {
    id: "spanish",
    labelEn: "LATAM Studio",
    labelHe: "ספרדית",
    labelEs: "Estudio Vivo",
    lines: ["{P} DISENO", "{B} INTERACTIVO", "{G} LISTO 100%"],
    isRTL: false,
  },
];

const STAGGER_MODES: { value: StaggerMode; en: string; he: string; es: string }[] = [
  { value: "wave", en: "Wave", he: "גל", es: "Ola" },
  { value: "center-out", en: "Center Out", he: "מהמרכז", es: "Centro" },
  { value: "columns", en: "Columns", he: "עמודות", es: "Columnas" },
  { value: "random", en: "Random", he: "אקראי", es: "Aleatorio" },
];

export default function SplitFlapBoardFullPage() {
  const { lang } = useApp();
  const [presetId, setPresetId] = useState("namer");
  const [textValue, setTextValue] = useState(PRESETS[0].lines.join("\n"));
  const [staggerMode, setStaggerMode] = useState<StaggerMode>("wave");
  const [stepDurationMs, setStepDurationMs] = useState(66);
  const [spreadMs, setSpreadMs] = useState(360);
  const [boardRTL, setBoardRTL] = useState(false);
  const [replayTrigger, setReplayTrigger] = useState(0);

  const labels =
    lang === "he"
      ? {
          presets: "תבניות תצוגה",
          editor: "ערוך שורות (תומך {B} {P} {G} {R} {O})",
          stagger: "סדר פתיחה",
          speed: "מהירות עלה",
          spread: "פיזור תזמון",
          rtlToggle: "יישור לימין (RTL)",
          replay: "הפעל מחדש",
          header: "לוח תצוגה מכני",
        }
      : lang === "es"
        ? {
            presets: "Plantillas de tablero",
            editor: "Editar filas (admite {B} {P} {G} {R} {O})",
            stagger: "Coreografía",
            speed: "Duración por paso",
            spread: "Dispersión",
            rtlToggle: "Alineación RTL",
            replay: "Reproducir",
            header: "TABLERO MECÁNICO",
          }
        : {
            presets: "Board Presets",
            editor: "Edit Board Lines (supports {B} {P} {G} {R} {O})",
            stagger: "Choreography",
            speed: "Flap Step Speed",
            spread: "Launch Spread",
            rtlToggle: "RTL Alignment",
            replay: "Replay",
            header: "MECHANICAL MATRIX",
          };

  const lines = textValue.split("\n").slice(0, 4);
  while (lines.length < 3) lines.push("");

  const selectPreset = (preset: BoardPreset) => {
    setPresetId(preset.id);
    setTextValue(preset.lines.join("\n"));
    setBoardRTL(preset.isRTL);
  };

  return (
    <div
      dir={lang === "he" ? "rtl" : "ltr"}
      className="flex w-full flex-col gap-5 rounded-xl border border-[#242424] bg-[#0e0e0e] p-4 sm:p-6"
    >
      <SplitFlapBoard
        lines={lines}
        rows={lines.length}
        cols={16}
        staggerMode={staggerMode}
        spreadMs={spreadMs}
        stepDurationMs={stepDurationMs}
        isRTL={boardRTL}
        headerLabel={labels.header}
        replayLabel={labels.replay}
        replayTrigger={replayTrigger}
      />

      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#202020] bg-[#121212] p-4 lg:grid-cols-12">
        {/* Left: Presets + Line Editor */}
        <div className="flex flex-col gap-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#a3a3a3]">
              {labels.presets}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => {
                const active = presetId === p.id;
                const name =
                  lang === "he" ? p.labelHe : lang === "es" ? p.labelEs : p.labelEn;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectPreset(p)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-[#4776cb] bg-[#1b1b1b] text-white"
                        : "border-[#262626] bg-[#161616] text-[#a3a3a3] hover:border-[#3a3a3a] hover:text-white"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-[#8e8e8e]">{labels.editor}</span>
            <textarea
              rows={3}
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              dir={boardRTL ? "rtl" : "ltr"}
              className="w-full resize-none rounded-lg border border-[#2a2a2a] bg-[#080808] px-3 py-2 font-mono text-sm text-[#f5f5f5] focus:border-[#4776cb] focus:outline-none"
            />
          </label>
        </div>

        {/* Right: Timing & Stagger Controls */}
        <div className="flex flex-col justify-between gap-3.5 lg:col-span-5">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#a3a3a3]">
              {labels.stagger}
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-2">
              {STAGGER_MODES.map((m) => {
                const active = staggerMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => {
                      setStaggerMode(m.value);
                      setReplayTrigger((n) => n + 1);
                    }}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-[#a19fe5] bg-[#1d1d1d] text-white"
                        : "border-[#262626] bg-[#151515] text-[#9e9e9e] hover:border-[#383838] hover:text-white"
                    }`}
                  >
                    {lang === "he" ? m.he : lang === "es" ? m.es : m.en}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <label className="flex flex-col gap-1">
              <div className="flex justify-between text-xs text-[#9e9e9e]">
                <span>{labels.speed}</span>
                <span className="font-mono tabular-nums text-[#e5e5e5]">
                  {stepDurationMs}ms
                </span>
              </div>
              <input
                type="range"
                min={35}
                max={130}
                value={stepDurationMs}
                onChange={(e) => setStepDurationMs(Number(e.target.value))}
                className="accent-[#4776cb]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <div className="flex justify-between text-xs text-[#9e9e9e]">
                <span>{labels.spread}</span>
                <span className="font-mono tabular-nums text-[#e5e5e5]">
                  {spreadMs}ms
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={800}
                step={20}
                value={spreadMs}
                onChange={(e) => setSpreadMs(Number(e.target.value))}
                className="accent-[#6cc606]"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[#1e1e1e] pt-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#b5b5b5]">
              <input
                type="checkbox"
                checked={boardRTL}
                onChange={(e) => setBoardRTL(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#333333] bg-[#0a0a0a] accent-[#4776cb]"
              />
              <span>{labels.rtlToggle}</span>
            </label>

            <button
              type="button"
              onClick={() => setReplayTrigger((n) => n + 1)}
              className="rounded-md border border-[#323232] bg-[#181818] px-3 py-1 text-xs font-medium text-white transition-colors hover:border-[#4c4c4c] hover:bg-[#222222]"
            >
              {labels.replay}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
