"use client";

import React, { useState } from "react";
import Mossy3DText from "./Mossy3DText";
import { useTranslation } from "@/context/app-context";
import { RotateCcw, Sparkles } from "lucide-react";

export default function Mossy3DTextFullPageDemo() {
  const t = useTranslation();
  const [text, setText] = useState("נמר");
  const [ropeCount, setRopeCount] = useState(7);
  const [mossEnabled, setMossEnabled] = useState(true);
  const [ropesEnabled, setRopesEnabled] = useState(true);
  const [showRetroGrid, setShowRetroGrid] = useState(true);
  const [dropTrigger, setDropTrigger] = useState(0);

  return (
    <div className="flex w-full flex-col gap-5 rounded-xl border border-border bg-surface-void p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {(["נמר", "NAMER", "2026"] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setText(preset)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                text === preset
                  ? "border-accent bg-accent/15 text-foreground"
                  : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="mossy-toggle-moss"
            onClick={() => setMossEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              mossEnabled
                ? "border-accent/60 bg-accent/15 text-foreground"
                : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-accent" />
            {mossEnabled ? t("mossy_3d_moss_on") : t("mossy_3d_moss_off")}
          </button>

          <button
            type="button"
            data-testid="mossy-toggle-ropes"
            onClick={() => setRopesEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              ropesEnabled
                ? "border-accent/60 bg-accent/15 text-foreground"
                : "border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
            }`}
          >
            {ropesEnabled ? t("mossy_3d_ropes_on") : t("mossy_3d_ropes_off")}
          </button>

          <button
            type="button"
            onClick={() => setShowRetroGrid((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-recessed px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
          >
            {showRetroGrid ? t("mossy_3d_grid_on") : t("mossy_3d_grid_off")}
          </button>

          {ropesEnabled && (
            <>
              <button
                type="button"
                onClick={() => setRopeCount((c) => (c >= 9 ? 4 : c + 1))}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-recessed px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
              >
                {t("mossy_3d_ropes_label")}: {ropeCount}
              </button>

              <button
                type="button"
                onClick={() => setDropTrigger((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-md border border-accent/60 bg-accent/15 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t("mossy_3d_drop_ropes")}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-lg border border-border/60 bg-surface-recessed">
        <Mossy3DText
          text={text}
          ropeCount={ropeCount}
          ropesEnabled={ropesEnabled}
          mossEnabled={mossEnabled}
          showRetroGrid={showRetroGrid}
          dropTrigger={dropTrigger}
          height="360px"
        />
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {t("mossy_3d_text_hint")}
      </p>
    </div>
  );
}
