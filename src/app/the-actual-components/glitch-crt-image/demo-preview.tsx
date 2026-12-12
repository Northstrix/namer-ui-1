"use client";

import React from "react";
import GlitchCrtImage from "./GlitchCrtImage";

export default function GlitchCrtImagePreviewDemo() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-white p-4">
      <div className="w-full max-w-[340px]">
        <GlitchCrtImage
          src="/showcase/merucav.webp"
          alt="Glitch CRT preview"
          trigger="always"
          intensity={0.55}
          speed={0.95}
          scanlineOpacity={0.22}
          vignetteOpacity={0.32}
          curvature={0.35}
          backgroundColor="#f3f3f3"
          borderColor="#d4d4d4"
          aspectRatio="16 / 10"
        />
      </div>
    </div>
  );
}
