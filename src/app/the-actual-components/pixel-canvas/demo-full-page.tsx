"use client";

import React, { useState } from "react";
import PixelCanvas from "./PixelCanvas";
import { useTranslation } from "@/context/app-context";
import { useToast } from "@/hooks/use-toast";
import { Layers, Sparkles, Cpu } from "lucide-react";

export default function PixelCanvasFullPageDemo() {
  const t = useTranslation();
  const { toast } = useToast();
  const [gap, setGap] = useState(6);
  const [speed, setSpeed] = useState(40);
  const [lockedActive, setLockedActive] = useState(false);

  const cards = [
    {
      id: "namer",
      title: t("pixel_canvas_card_1_title"),
      subtitle: t("pixel_canvas_card_1_sub"),
      colors: ["#4776cb", "#a19fe5", "#6cc606"],
      icon: Sparkles,
      accent: "#a19fe5",
    },
    {
      id: "cyber",
      title: t("pixel_canvas_card_2_title"),
      subtitle: t("pixel_canvas_card_2_sub"),
      colors: ["#e0f2fe", "#7dd3fc", "#0284c7"],
      icon: Cpu,
      accent: "#7dd3fc",
    },
    {
      id: "amber",
      title: t("pixel_canvas_card_3_title"),
      subtitle: t("pixel_canvas_card_3_sub"),
      colors: ["#fef08a", "#fde047", "#eab308"],
      icon: Layers,
      accent: "#fde047",
    },
  ];

  return (
    <div className="flex w-full flex-col gap-6 p-4 sm:p-6">
      {/* Live controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-surface-recessed p-4 text-sm">
        <div className="flex flex-wrap items-center gap-6">
          <label className="flex items-center gap-2.5 text-muted-foreground">
            <span className="font-medium text-foreground">{t("pixel_canvas_gap_label")}</span>
            <input
              type="range"
              min={4}
              max={14}
              value={gap}
              onChange={(e) => setGap(Number(e.target.value))}
              style={{ accentColor: "#a19fe5" }}
            />
            <span className="w-8 text-right font-mono text-xs text-foreground">
              {gap}px
            </span>
          </label>

          <label className="flex items-center gap-2.5 text-muted-foreground">
            <span className="font-medium text-foreground">{t("pixel_canvas_speed_label")}</span>
            <input
              type="range"
              min={10}
              max={90}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              style={{ accentColor: "#a19fe5" }}
            />
            <span className="w-8 text-right font-mono text-xs text-foreground">
              {speed}
            </span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => setLockedActive((v) => !v)}
          className="rounded-md border border-border bg-surface-base px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-[var(--hovered-border)] hover:bg-surface-elevated"
        >
          {lockedActive
            ? t("pixel_canvas_always_on")
            : t("pixel_canvas_hover_mode")}
        </button>
      </div>

      {/* Interactive cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {cards.map((card) => {
          const IconComp = card.icon;
          return (
            <PixelCanvas
              key={card.id}
              colors={card.colors}
              gap={gap}
              speed={speed}
              active={lockedActive}
              activeBorderColor={`${card.accent}88`}
              className="min-h-[250px] p-6"
              onClick={() =>
                toast({
                  title: card.title,
                  description: t("pixel_canvas_toast_clicked"),
                })
              }
            >
              <div className="flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#0a0a0a]/85 px-5 py-4 text-center backdrop-blur-sm">
                <IconComp
                  className="h-7 w-7 transition-transform duration-300"
                  style={{ color: card.accent }}
                />
                <div className="space-y-1">
                  <div className="text-base font-semibold text-white">
                    {card.title}
                  </div>
                  <div className="text-xs text-zinc-400">{card.subtitle}</div>
                </div>
              </div>
            </PixelCanvas>
          );
        })}
      </div>
    </div>
  );
}
