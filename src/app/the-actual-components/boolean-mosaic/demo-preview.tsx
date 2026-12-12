"use client";

import React from "react";
import BooleanMosaic from "./BooleanMosaic";

export default function BooleanMosaicPreviewDemo() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-white p-4">
      <BooleanMosaic
        operator="XOR"
        cellSize={14}
        cellGap={2}
        speed={1}
        modulus={8}
        backgroundColor="#f5f5f5"
        idleCellRange={[224, 240]}
        borderColor="#d4d4d4"
        hoverBorderColor="#a3a3a3"
        palette={["#4776cb", "#a19fe5", "#6cc606", "#39bdff"]}
        className="h-full w-full min-h-[200px]"
      >
        <div className="rounded-xl border border-[#d4d4d4] bg-white/90 px-4 py-2.5 text-center backdrop-blur-sm">
          <span className="font-mono text-xs font-semibold tracking-wider text-[#171717]">
            A ^ B · BOOLEAN GRID
          </span>
        </div>
      </BooleanMosaic>
    </div>
  );
}
