"use client";

import React, { useState } from "react";
import LedToggleSwitch from "@/app/the-actual-components/led-toggle-switch/LedToggleSwitch";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/context/app-context";

export default function LedToggleSwitchFullDemo() {
  const { toast } = useToast();
  const t = useTranslation();

  const [ltrState, setLtrState] = useState(true);
  const [rtlState, setRtlState] = useState(false);
  const [esState, setEsState] = useState(true);
  const [wideState, setWideState] = useState(false);

  const notify = (name: string, next: boolean) => {
    toast({
      title: t("namer_ui"),
      description: `${name}: ${next ? "ON" : "OFF"}`,
    });
  };

  return (
    <div className="flex w-full max-w-2xl flex-col gap-5 rounded-xl border border-border bg-surface-base p-6 sm:p-8">
      {/* Default Blue LED Switch */}
      <div className="rounded-lg border border-border/80 bg-surface-recessed px-4 py-3.5">
        <LedToggleSwitch
          label="Shader Telemetry"
          checked={ltrState}
          onChange={(v) => {
            setLtrState(v);
            notify("Shader Telemetry", v);
          }}
          accentColor="#00a2fa"
          ledGlow={true}
        />
      </div>

      {/* Hebrew RTL Switch */}
      <div className="rounded-lg border border-border/80 bg-surface-recessed px-4 py-3.5">
        <LedToggleSwitch
          label="מצב תאורה דינמי"
          checked={rtlState}
          onChange={(v) => {
            setRtlState(v);
            notify("מצב תאורה דינמי", v);
          }}
          isRTL={true}
          onText="כן"
          offText="לא"
          accentColor="#6cc606"
          onTextColor="#050505"
          ledGlow={true}
        />
      </div>

      {/* LATAM Spanish Switch */}
      <div className="rounded-lg border border-border/80 bg-surface-recessed px-4 py-3.5">
        <LedToggleSwitch
          label="Sincronización visual"
          checked={esState}
          onChange={(v) => {
            setEsState(v);
            notify("Sincronización visual", v);
          }}
          onText="SÍ"
          offText="NO"
          accentColor="#a19fe5"
          onTextColor="#050505"
        />
      </div>

      {/* Custom Wider Switch */}
      <div className="rounded-lg border border-border/80 bg-surface-recessed px-4 py-3.5">
        <LedToggleSwitch
          label="Studio Lock"
          checked={wideState}
          onChange={(v) => {
            setWideState(v);
            notify("Studio Lock", v);
          }}
          width={86}
          height={34}
          inset={3}
          onText="LIVE"
          offText="IDLE"
          accentColor="#4776cb"
          onTextColor="#ffffff"
        />
      </div>

      {/* Disabled Reference */}
      <div className="rounded-lg border border-border/80 bg-surface-recessed px-4 py-3.5">
        <LedToggleSwitch
          label="Hardware Bypass (Locked)"
          checked={false}
          disabled={true}
        />
      </div>
    </div>
  );
}
