"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import clsx from "clsx";
import { useApp, useTranslation } from "@/context/app-context";
import useIsRTL from "@/hooks/useIsRTL";
import NamerLogoSvg from "@/components/NamerLogoSvg";
import {
  AnimatedGithubIcon,
  AnimatedLanguagesIcon,
} from "@/components/animated-icons";

const LazyMossy3DText = dynamic(
  () => import("@/app/the-actual-components/mossy-3d-text/Mossy3DText"),
  {
    ssr: false,
    loading: () => (
      <div
        className="w-full bg-surface-abyss"
        style={{ height: "clamp(230px, 30vw, 350px)" }}
      />
    ),
  }
);

function normalizeFooterPointer(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
  const relX = (clientX - rect.left) / rect.width;
  const relY = (clientY - rect.top) / rect.height;
  return {
    x: Math.max(-1, Math.min(1, relX * 2 - 1)),
    y: Math.max(-1, Math.min(1, relY * 2 - 1)),
  };
}

export default function Footer() {
  const { lang, setLang } = useApp();
  const t = useTranslation();
  const isRTL = useIsRTL();

  const footerRef = useRef<HTMLElement>(null);
  const pointerTargetRef = useRef({ x: 0, y: 0, active: false });
  const [isFooterHovered, setIsFooterHovered] = useState(false);
  const [shouldLoadScene, setShouldLoadScene] = useState(false);
  const [mossEnabled, setMossEnabled] = useState(true);
  const [ropesEnabled, setRopesEnabled] = useState(true);

  useEffect(() => {
    const el = footerRef.current;
    if (!el || shouldLoadScene) return;
    if (typeof IntersectionObserver === "undefined") {
      setShouldLoadScene(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoadScene(true);
          observer.disconnect();
        }
      },
      { rootMargin: "320px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldLoadScene]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const footerEl = footerRef.current;
    if (!footerEl) return;
    const rect = footerEl.getBoundingClientRect();
    const { x, y } = normalizeFooterPointer(e.clientX, e.clientY, rect);
    pointerTargetRef.current = { x, y, active: true };
    if (!isFooterHovered) setIsFooterHovered(true);
  };

  const handlePointerEnter = () => {
    setIsFooterHovered(true);
  };

  const handlePointerLeave = () => {
    setIsFooterHovered(false);
    pointerTargetRef.current = { x: 0, y: 0, active: false };
  };

  const getLinkWithLang = (href: string) =>
    lang === "en" ? href : `${href}?lang=${lang}`;

  const NameLink = (
    <Link
      href="https://maxim-bortnikov.netlify.app/"
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent hover:underline"
    >
      {lang === "he" ? "מקסים בורטניקוב" : "Maxim Bortnikov"}
    </Link>
  );

  const NextLink = (
    <Link
      href="https://nextjs.org/"
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent hover:underline"
    >
      Next.js
    </Link>
  );

  const PerplexityLink = (
    <Link
      href="https://www.perplexity.ai"
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent hover:underline"
    >
      Perplexity
    </Link>
  );

  const FirebaseLink = (
    <Link
      href="https://firebase.studio/"
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent hover:underline"
    >
      Firebase Studio
    </Link>
  );

  const GoogleAiStudioLink = (
    <Link
      href="https://aistudio.google.com/"
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent hover:underline"
    >
      Google AI Studio
    </Link>
  );

  let inscription: React.ReactNode;
  if (lang === "he") {
    inscription = (
      <span dir="rtl">
        נבנה על ידי {NameLink} בעזרת {FirebaseLink}, {PerplexityLink}, {NextLink}{" "}
        ו‑{GoogleAiStudioLink}
      </span>
    );
  } else if (lang === "es") {
    inscription = (
      <span dir="ltr">
        Desarrollado por {NameLink} usando {NextLink}, {PerplexityLink},{" "}
        {FirebaseLink} y {GoogleAiStudioLink}
      </span>
    );
  } else {
    inscription = (
      <span dir="ltr">
        Built by {NameLink} using {NextLink}, {PerplexityLink}, {FirebaseLink},
        and {GoogleAiStudioLink}
      </span>
    );
  }

  return (
    <footer
      ref={footerRef}
      data-testid="namer-footer"
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      dir={isRTL ? "rtl" : "ltr"}
      className={clsx(
        "relative w-full overflow-hidden border-t border-[var(--border-subtle)]",
        "bg-surface-obsidian text-foreground",
        "px-5 sm:px-8 pt-12 pb-8"
      )}
      style={{ touchAction: "pan-y" }}
    >
      <div className="mx-auto flex w-full max-w-[1440px] flex-col">
        {/* Top Multi-Column Obsidian Footer Grid */}
        <div className="grid grid-cols-1 gap-8 rounded-xl border border-[var(--border-hairline)] bg-surface-trench p-6 sm:p-8 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand & attribution */}
          <div className="flex flex-col gap-3 lg:col-span-4">
            <Link
              href={getLinkWithLang("/")}
              className="inline-flex w-fit items-center gap-3 text-xl font-bold tracking-tight text-foreground transition-colors hover:text-accent"
            >
              <NamerLogoSvg variant="gradient" width={46} />
              <span>{t("namer_ui")}</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              {t("footer_tagline")}
            </p>
            <p
              className="mt-1 text-xs leading-relaxed text-muted-foreground/90"
              style={{ wordBreak: "break-word" }}
            >
              {inscription}
            </p>
          </div>

          {/* Explore column */}
          <div className="flex flex-col gap-3 lg:col-span-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/85">
              {t("footer_col_explore")}
            </h3>
            <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
              <li>
                <Link
                  href={getLinkWithLang("/components")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("components")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/showcase")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("showcase")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/attribution")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("attribution")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/")}
                  className="capitalize transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("home")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Featured components column */}
          <div className="flex flex-col gap-3 lg:col-span-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/85">
              {t("footer_col_featured")}
            </h3>
            <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
              <li>
                <Link
                  href={getLinkWithLang("/components/wonderland-card")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("wonderland_card_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/mossy-3d-text")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("mossy_3d_text_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/pixel-canvas")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("pixel_canvas_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/glitch-crt-image")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("glitch_crt_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/boolean-mosaic")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("boolean_mosaic_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/kinetic-fan-loop")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("kinetic_fan_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/split-flap-board")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("split_flap_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/bezier-easing-editor")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("bezier_easing_title")}
                </Link>
              </li>
              <li>
                <Link
                  href={getLinkWithLang("/components/led-toggle-switch")}
                  className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                >
                  {t("led_toggle_switch_title")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Ecosystem + Language switcher column */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-3">
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground/85">
                {t("footer_col_ecosystem")}
              </h3>
              <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
                <li>
                  <Link
                    href="https://namer-ui-for-vue.netlify.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                  >
                    {t("vue-components")}
                  </Link>
                </li>
                <li>
                  <Link
                    href="https://github.com/Northstrix/namer-ui"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gh-icon-btn inline-flex items-center gap-2 transition-colors hover:text-foreground hover:underline underline-offset-4"
                  >
                    <AnimatedGithubIcon size={16} />
                    <span>GitHub</span>
                  </Link>
                </li>
                <li>
                  <Link
                    href="https://21st.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-foreground hover:underline underline-offset-4"
                  >
                    21st.dev
                  </Link>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-2">
              <span className="lang-icon-btn inline-flex w-fit items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground/85">
                <AnimatedLanguagesIcon size={15} />
                <span>{t("footer_col_language")}</span>
              </span>
              <div className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-surface-well p-1">
                {(
                  [
                    { code: "en", label: "EN" },
                    { code: "he", label: "עב" },
                    { code: "es", label: "ES" },
                  ] as const
                ).map((item) => {
                  const active = lang === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => setLang(item.code)}
                      className={clsx(
                        "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                        active
                          ? "bg-surface-hover text-foreground shadow-sm border border-[var(--border-elevated)]"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Centerpiece: Real Extruded 3D "נמר" Sculpture + Wrapping Retro Grid + Localized App-Gradient Moss + Falling PBD Ropes */}
        <div
          className="relative my-6 rounded-xl border border-[var(--border-subtle)] bg-surface-abyss overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
          style={{ minHeight: "clamp(230px, 30vw, 350px)" }}
        >
          {/* Overlaid Moss & Thread Toggles on top of Mossy3DText */}
          <div
            data-testid="footer-mossy-controls"
            className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-center sm:justify-end gap-2"
          >
            <div
              className="pointer-events-auto inline-flex items-center gap-1 rounded-lg border border-[var(--border-elevated)] bg-[#0f0f0f]/90 backdrop-blur-md p-1 shadow-[0_8px_24px_rgba(0,0,0,0.72)]"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                data-testid="footer-toggle-moss"
                aria-pressed={mossEnabled}
                onClick={() => setMossEnabled((v) => !v)}
                className={clsx(
                  "inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium border transition-colors",
                  mossEnabled
                    ? "bg-surface-elevated border-[var(--border-elevated)] text-foreground"
                    : "bg-surface-recessed border-transparent text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                )}
              >
                <span
                  className={clsx(
                    "h-2 w-2 rounded-[2px] transition-colors",
                    mossEnabled ? "bg-[#6cc606]" : "bg-[#454545]"
                  )}
                  aria-hidden="true"
                />
                <span>
                  {mossEnabled ? t("mossy_3d_moss_on") : t("mossy_3d_moss_off")}
                </span>
              </button>

              <button
                type="button"
                data-testid="footer-toggle-threads"
                aria-pressed={ropesEnabled}
                onClick={() => setRopesEnabled((v) => !v)}
                className={clsx(
                  "inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium border transition-colors",
                  ropesEnabled
                    ? "bg-surface-elevated border-[var(--border-elevated)] text-foreground"
                    : "bg-surface-recessed border-transparent text-muted-foreground hover:text-foreground hover:bg-surface-hover"
                )}
              >
                <span
                  className={clsx(
                    "h-2 w-2 rounded-[2px] transition-colors",
                    ropesEnabled ? "bg-[#00a2fa]" : "bg-[#454545]"
                  )}
                  aria-hidden="true"
                />
                <span>
                  {ropesEnabled
                    ? t("mossy_3d_ropes_on")
                    : t("mossy_3d_ropes_off")}
                </span>
              </button>
            </div>
          </div>

          {shouldLoadScene ? (
            <LazyMossy3DText
              text="נמר"
              gradientColors={["#4776cb", "#a19fe5", "#6cc606"]}
              neutralColor="#737373"
              gridNeutralColor="#484848"
              ropeCount={7}
              mossDensity={440}
              mossEnabled={mossEnabled}
              ropesEnabled={ropesEnabled}
              showRetroGrid={true}
              height="clamp(230px, 30vw, 350px)"
              externalPointerRef={pointerTargetRef}
              isContainerHovered={isFooterHovered}
            />
          ) : (
            <div
              className="w-full bg-surface-abyss"
              style={{ height: "clamp(230px, 30vw, 350px)" }}
            />
          )}
        </div>

        {/* Bottom metadata line */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-surface-void px-4 py-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>{t("namer_ui")}</span>
            <span className="h-3 w-px bg-border" aria-hidden="true" />
            <span>{t("footer_mit_notice")}</span>
            <span className="h-3 w-px bg-border" aria-hidden="true" />
            <span>Northstrix</span>
          </div>
          <span>{t("footer_hover_hint")}</span>
        </div>
      </div>
    </footer>
  );
}
