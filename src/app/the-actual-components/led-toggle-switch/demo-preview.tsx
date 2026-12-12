"use client";

import React, { useState } from "react";
import LedToggleSwitch from "@/app/the-actual-components/led-toggle-switch/LedToggleSwitch";

export default function LedToggleSwitchPreview() {
  const [active, setActive] = useState(true);

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-white p-6">
      <div className="flex items-center gap-4 rounded-xl border border-[#e2e2e2] bg-[#f7f7f7] px-6 py-4">
        <span className="text-sm font-medium text-[#171717]">Power</span>
        <LedToggleSwitch
          checked={active}
          onChange={setActive}
          accentColor="#0088e0"
          trackColor="#dfdfdf"
          trackHoverColor="#cfcfcf"
          knobColor="#ffffff"
          knobActiveColor="#ffffff"
          offTextColor="#404040"
          onTextColor="#ffffff"
          ledGlow={true}
        />
      </div>
    </div>
  );
}
