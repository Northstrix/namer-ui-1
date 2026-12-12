"use client";
import React, { useState } from "react";
import ColorPicker, {
  type ColorPickerPreset,
} from "@/app/the-actual-components/color-picker/ColorPicker";
import { useToast } from "@/hooks/use-toast";

const BRAND_PRESETS: ColorPickerPreset[] = [
  { id: "obsidian", hex: "#0A0A0A", name: "Obsidian" },
  { id: "cobalt", hex: "#4776CB", name: "Cobalt" },
  { id: "lavender", hex: "#A19FE5", name: "Iris" },
  { id: "lime", hex: "#6CC606", name: "Lime" },
];

export default function ColorPickerDemo() {
  const { toast } = useToast();

  const [color1, setColor1] = useState("#00A2FA");
  const [color2, setColor2] = useState("#7B24D2");
  const [color3, setColor3] = useState("#EF4006");
  const [color4, setColor4] = useState("#24EF23");
  const [color5, setColor5] = useState("#B406EF");
  const [color6, setColor6] = useState("#4287f5");
  const [color7, setColor7] = useState("#D6001C");

  // Studio demo state
  const [studioColor, setStudioColor] = useState("#4776CB");
  const [studioAlpha, setStudioAlpha] = useState(0.85);
  const [selectedPreset, setSelectedPreset] = useState<string | null>(null);

  const labelStyle: React.CSSProperties = {
    margin: 0,
    fontWeight: 500,
    color: "hsl(var(--muted-foreground))",
  };
  const colorValueStyle = (color: string): React.CSSProperties => ({
    color,
    fontWeight: 600,
    display: "block",
    marginTop: "4px",
  });

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "32px",
        justifyContent: "center",
        padding: "32px",
      }}
    >
      {/* 1. Default (All 7 Modes + Kvish Variations + Dual Contrast + Magnifier Eyedropper) */}
      <div
        style={{
          width: "min(100%, 366px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>1. Kvish Obsidian Default</h4>
          <span style={colorValueStyle(color1)}>{color1}</span>
        </div>
        <ColorPicker
          value={color1}
          onValueChange={setColor1}
          showAlpha={false}
          showContrast={true}
          contrastMode="dual"
          showPalette={true}
          showEyedropper={true}
          showCopyButton={true}
          onCopy={(val) =>
            toast({ title: "Copied color", description: val })
          }
        />
      </div>

      {/* 2. Studio (Alpha, Bar Eyedropper, Harmonies + Presets & Use Action) */}
      <div
        style={{
          width: "min(100%, 372px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>2. Customizable Studio</h4>
          <span style={colorValueStyle(studioColor)}>
            {studioColor} ({Math.round(studioAlpha * 100)}%)
          </span>
        </div>
        <ColorPicker
          value={studioColor}
          onValueChange={(next) => {
            setSelectedPreset(null);
            setStudioColor(next);
          }}
          enabledModes={["hex", "oklch", "oklab", "rgb", "hsl", "hsv", "cmyk"]}
          defaultFormat="oklch"
          showAlpha={true}
          alpha={studioAlpha}
          onAlphaChange={setStudioAlpha}
          alphaLabel="Alpha"
          disableColorWhenZeroAlpha={true}
          showContrast={true}
          contrastMode="dual"
          showPalette={true}
          showHarmonies={true}
          paletteLabel="Variations & Harmonies"
          showEyedropper={true}
          eyedropperLabel="Eyedropper"
          showCopyButton={true}
          presets={BRAND_PRESETS}
          presetLabel="Brand Slots"
          selectedPresetId={selectedPreset}
          onPresetSelect={(preset) => {
            setSelectedPreset(preset.id);
            setStudioColor(preset.hex);
          }}
          onCopy={(val) =>
            toast({ title: "Copied to clipboard", description: val })
          }
          onUse={(val, a) =>
            toast({
              title: "Applied color",
              description: `${val} at ${Math.round(a * 100)}% opacity`,
            })
          }
          useButtonLabel="Apply Swatch"
          floatingLabelFocusBorderColor="#4776CB"
        />
      </div>

      {/* 3. Hebrew RTL */}
      <div
        style={{
          width: "min(100%, 372px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>3. Hebrew RTL Demo</h4>
          <span style={colorValueStyle(color2)}>{color2}</span>
        </div>
        <ColorPicker
          value={color2}
          onValueChange={setColor2}
          isRTL={true}
          showAlpha={false}
          showContrast={true}
          contrastMode="dual"
          onWhiteLabel="על לבן"
          onBlackLabel="על שחור"
          showPalette={true}
          paletteLabel="גוונים והתאמות"
          hexLabel="הקס"
          rgbLabel="ארג׳יבי"
          hslLabel="האסאל"
          hsvLabel="האסוי"
          oklchLabel="אוקיי־אלסי"
          oklabLabel="אוקיי־לאב"
          cmykLabel="סי־אם־וואי־קיי"
          modeLabel="מצב"
          contrastLabel="ניגודיות"
          rLabel="א"
          gLabel="י"
          bLabel="כ"
          hLabel="ג"
          sLabel="ר"
          lLabel="ב"
          vLabel="ע"
          floatingLabelFocusBorderColor="#ffffff"
          floatingLabelActiveTextColor={color2}
          modeDropdownWidth="136px"
        />
      </div>

      {/* 4. Italian (Single-Background Contrast Mode + Sharp Geometry) */}
      <div
        style={{
          width: "min(100%, 364px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>4. Italian Demo</h4>
          <span style={colorValueStyle(color3)}>{color3}</span>
        </div>
        <ColorPicker
          value={color3}
          onValueChange={setColor3}
          enabledModes={["hex", "rgb", "hsl", "cmyk"]}
          saturationHeight={210}
          saturationRadius={0}
          saturationThumbRadius={0}
          defaultFormat="rgb"
          containerRadius="0px"
          inputRadius={0}
          previewRadius={0}
          showContrast={true}
          contrastMode="single"
          contrastBgLuminance={0}
          showPalette={false}
          showEyedropper={false}
          hexLabel="ESA"
          rgbLabel="RGB"
          hslLabel="TNL"
          modeLabel="Modo"
          contrastLabel="Rapporto di contrasto"
          rLabel="Rosso"
          gLabel="Verde"
          bLabel="Blu"
          hLabel="Ton"
          sLabel="Sat"
          lLabel="Lum"
          badgeBorderRadius="0px"
          contrastFormat="value"
          hueTrackHeight={14}
          hueTrackRadius="0px"
          hueTrackBorderColor="#242424"
          hueThumbSize={20}
          hueThumbRadius="none"
          modeDropdownWidth="120px"
          dropdownMenuRadius={0}
          contrastAreaTopMargin="8px"
        />
      </div>

      {/* 5. Light Mode */}
      <div
        style={{
          width: "min(100%, 380px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>5. Light Mode Demo</h4>
          <span style={colorValueStyle(color4)}>{color4}</span>
        </div>
        <ColorPicker
          value={color4}
          onValueChange={setColor4}
          enabledModes={["hsl", "rgb", "oklch"]}
          defaultFormat="hsl"
          containerBg="#fafafa"
          containerBorderColor="#e0e0e0"
          inputBg="#ffffff"
          inputBorderColor="#d4d4d4"
          inputTextColor="#111111"
          floatingLabelTextColor="#0059B8"
          floatingLabelActiveTextColor="#0E82FF"
          floatingLabelFocusBorderColor="#333333"
          floatingLabelBorderColor="#333333"
          floatingLabelBorderWidth={1}
          contrastLabel="Contrast"
          onWhiteLabel="On white"
          onBlackLabel="On black"
          contrastChipBg="#ffffff"
          contrastChipBorderColor="#d4d4d4"
          tooltipBg="#181818"
          tooltipTextColor="#ffffff"
          rLabel="Red"
          gLabel="Green"
          bLabel="Blue"
          hLabel="Hue"
          sLabel="Sat"
          lLabel="Lum"
          showContrast={true}
          contrastMode="dual"
          contrastValueColor="#000000"
          dropdownMenuBg="#ffffff"
          dropdownMenuBorderColor="#e0e0e0"
          dropdownMenuTextColor="#333333"
          dropdownMenuActiveTextColor="#000000"
          dropdownMenuHoverBg="rgba(0,0,0,0.05)"
          dropdownMenuActiveBg="rgba(0,0,0,0.10)"
          modeDropdownWidth="96px"
          hueTrackHeight={14}
          hueTrackBorderColor="#333333"
          hueTrackBorderWidth={1}
          hueThumbSize={20}
          hueThumbBgDefault="#333333"
          hueThumbBgHover="#444444"
          hueThumbBgActive="#555555"
          hueThumbBorderDefault="#666666"
          hueThumbBorderHover="#777777"
          hueThumbBorderActive="#888888"
          saturationBorderColor="#333333"
          saturationBorderWidth={1}
          showPalette={true}
          paletteLabel="Variations & Presets"
          paletteLabelColor="#444444"
          paletteSwatchBorderColor="#d4d4d4"
          variationOutlineColor="#d4d4d4"
        />
      </div>

      {/* 6. Cantonese */}
      <div
        style={{
          width: "min(100%, 300px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>6. Cantonese Demo</h4>
          <span style={colorValueStyle(color5)}>{color5}</span>
        </div>
        <ColorPicker
          value={color5}
          onValueChange={setColor5}
          enabledModes={["rgb"]}
          defaultFormat="rgb"
          containerRadius="24px"
          rgbLabel="紅綠藍"
          rLabel="紅"
          gLabel="綠"
          bLabel="藍"
          contrastLabel="對比度"
          modeLabel="模式"
          contrastMode="single"
          contrastBgLuminance={0}
          showPalette={false}
          badgeBgPass="rgba(255, 215, 0, 0.15)"
          badgeBgFail="rgba(128, 128, 128, 0.15)"
          badgeBorderPass="rgba(255, 215, 0, 0.5)"
          badgeBorderFail="rgba(128, 128, 128, 0.5)"
          badgeTextPass="#FFD700"
          badgeTextFail="#808080"
          floatingLabelFocusBorderColor="#FFD700"
          floatingLabelActiveTextColor="#FF6B35"
          contrastFormat="value"
        />
      </div>

      {/* 7. French */}
      <div
        style={{
          width: "min(100%, 360px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>7. French Demo</h4>
          <span style={colorValueStyle(color6)}>{color6}</span>
        </div>
        <ColorPicker
          value={color6}
          onValueChange={setColor6}
          enabledModes={["hex", "rgb", "hsv"]}
          containerRadius="4px"
          hueTrackRadius="4px"
          hueThumbRadius="4px"
          inputRadius={4}
          previewRadius={4}
          saturationRadius={4}
          saturationThumbRadius={4}
          dropdownRadius={4}
          dropdownMenuRadius={4}
          badgeBorderRadius="4px"
          hexLabel="HEX"
          rgbLabel="RVB"
          hsvLabel="TSV"
          modeLabel="Mode"
          rLabel="R"
          gLabel="V"
          bLabel="B"
          showContrast={false}
          showPalette={true}
          showPresetColors={false}
        />
      </div>

      {/* 8. Japanese */}
      <div
        style={{
          width: "min(100%, 386px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "16px",
        }}
      >
        <div dir="ltr" style={{ textAlign: "center" }}>
          <h4 style={labelStyle}>8. Japanese Demo</h4>
          <span style={colorValueStyle(color7)}>{color7}</span>
        </div>
        <ColorPicker
          value={color7}
          onValueChange={setColor7}
          containerBg="#0C0C0C"
          containerBorderColor="#242424"
          containerRadius="12px"
          containerPadding="24px"
          enabledModes={["hex", "rgb", "oklch", "cmyk"]}
          inputBg="#121212"
          inputBorderColor="#2E2E2E"
          inputBorderWidth={1}
          inputRadius={8}
          inputTextColor="#F5F5F5"
          inputErrorOutlineColor="#8CE300"
          saturationHeight={160}
          saturationRadius={8}
          saturationBorderColor="#2E2E2E"
          saturationBorderWidth={1}
          saturationThumbWidth={16}
          saturationThumbHeight={16}
          saturationThumbRadius={50}
          saturationThumbBorderStyle="solid"
          saturationThumbBorderWidth={1}
          saturationThumbBorderColor="#F5F5F5"
          hueTrackHeight={12}
          hueTrackRadius="6px"
          hueTrackBorderWidth={1}
          hueTrackBorderColor="#2E2E2E"
          hueThumbSize={20}
          hueThumbRadius="50%"
          hueThumbBorderWidth={1}
          hueThumbBgDefault="#1A1A1A"
          hueThumbBgHover="#262626"
          hueThumbBgActive="#333333"
          hueThumbBorderDefault="#F5F5F5"
          hueThumbBorderHover="#FFFFFF"
          hueThumbBorderActive="#FFFFFF"
          hexLabel="十六進数"
          rgbLabel="赤緑青"
          hslLabel="色相・彩度・明度"
          oklchLabel="OKLCH"
          cmykLabel="CMYK"
          modeLabel="表示モード"
          contrastLabel="コントラスト比"
          onWhiteLabel="白背景"
          onBlackLabel="黒背景"
          rLabel="赤"
          gLabel="緑"
          bLabel="青"
          hLabel="色相"
          sLabel="彩度"
          lLabel="明度"
          previewBgFallback="#121212"
          previewBorderColor="#2E2E2E"
          previewBorderWidth={1}
          previewRadius={8}
          previewFontSize={20}
          previewFontWeight={500}
          previewTextColor="#F5F5F5"
          floatingLabelBg="#0C0C0C"
          floatingLabelTextColor="#9A9A9A"
          floatingLabelActiveTextColor="#E13535"
          floatingLabelFocusBorderColor="#E13535"
          floatingLabelRadius={6}
          floatingLabelBorderColor="#2E2E2E"
          floatingLabelBorderWidth={1}
          dropdownHeight={48}
          dropdownBg="#121212"
          dropdownBorderColor="#2E2E2E"
          dropdownBorderWidth={1}
          dropdownRadius={8}
          dropdownTextColor="#F5F5F5"
          dropdownFocusBorderColor="#E13535"
          dropdownChevronColor="#9A9A9A"
          dropdownMenuBg="#0C0C0C"
          dropdownMenuBorderColor="#2E2E2E"
          dropdownMenuBorderWidth={1}
          dropdownMenuRadius={8}
          dropdownMenuTextColor="#E0E0E0"
          dropdownMenuActiveTextColor="#E13535"
          dropdownMenuHoverBg="rgba(225,53,53,0.1)"
          dropdownMenuActiveBg="rgba(225,53,53,0.15)"
          modeDropdownWidth="120px"
          badgeBgPass="rgba(227,53,53,0.18)"
          badgeBgFail="rgba(64,64,64,0.28)"
          badgeBorderPass="rgba(227,53,53,0.5)"
          badgeBorderFail="rgba(64,64,64,0.5)"
          badgeTextPass="#E13535"
          badgeTextFail="#808080"
          badgeBorderRadius="100px"
          badgeFontWeight={500}
          showPalette={true}
          paletteLabel="配色バリエーション"
        />
      </div>
    </div>
  );
}
