"use client";

import {
  Suspense,
  useState,
  useEffect,
  useRef,
  type CSSProperties,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import clsx from "clsx";

import TruncatingNavbar from "@/components/CustomizedTruncatingNavbar";
import LimitedWidthWrapper from "@/components/landing-page/limited-width-wrapper";
import UnifiedHeroLayout from "@/components/landing-page/hero-section/two-column-layout";
import UnblurringWrapper from "@/components/landing-page/hero-section/unblurringWrapper";
import CapabilitiesShowcaseSection from "@/components/landing-page/capabilities-showcase-section/CapabilitiesShowcaseSection";
import Footer from "@/components/landing-page/footer/Footer";

import { useTranslation, useApp } from "@/context/app-context";
import useIsRTL from "@/hooks/useIsRTL";

export default function LandingPage() {
  const t = useTranslation();
  const { lang } = useApp();
  const isRTL = useIsRTL();

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const [isSearchOpen, setIsSearchOpen] = useState(false);

  useEffect(() => {
    // Preserve the existing styles so they can be restored on unmount.
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;

    // Use the page's scroll container instead of native document scrolling.
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
    };
  }, []);

  const getLinkWithLang = (href: string) =>
    lang === "en" ? href : `${href}?lang=${lang}`;

  const scrollContainerStyle: CSSProperties = {
    height: "100vh",
    width: "100vw",
    overflowY: "auto",
    overflowX: "hidden",
    direction: isRTL ? "rtl" : "ltr",
    display: "flex",
    flexDirection: "column",
    scrollbarGutter: "stable",
  };

  const innerContentStyle: CSSProperties = {
    direction: isRTL ? "rtl" : "ltr",
    flexGrow: 1,
    width: "100%",
  };

  return (
    <Suspense fallback={null}>
      <UnblurringWrapper delay={0} duration={0.2}>
        <div style={scrollContainerStyle} ref={scrollContainerRef}>
          {/* Sticky header */}
          <div
            style={{
              position: "sticky",
              top: 0,
              zIndex: 20,
              width: "100%",
            }}
          >
            <LimitedWidthWrapper expandToFull={isSearchOpen}>
              <TruncatingNavbar
                icon="/logo.png"
                appName={t("namer_ui")}
                routes={[
                  {
                    name: t("components"),
                    link: getLinkWithLang("/components"),
                  },
                  {
                    name: t("vue-components"),
                    link: "https://namer-ui-for-vue.netlify.app/",
                    external: true,
                  },
                  {
                    name: t("showcase"),
                    link: getLinkWithLang("/showcase"),
                  },
                  {
                    name: t("attribution"),
                    link: getLinkWithLang("/attribution"),
                  },
                ]}
                homeRoute={getLinkWithLang("/")}
                scrolledBg="var(--surface-well)"
                mobileBg="var(--surface-recessed)"
                outlineColor="hsl(var(--border))"
                navbarHoverOutline="var(--hovered-border)"
                placeholderText={t("search_placeholder_text")}
                shortcutKey="K"
                onSearchStateChange={setIsSearchOpen}
                scrollContainerRef={scrollContainerRef}
                buttonBg="var(--surface-base)"
                buttonOutline="hsl(var(--border))"
                buttonHoverBg="hsl(var(--accent))"
                keyAreaBg="var(--surface-card)"
                keyAreaOutline="hsl(var(--border))"
                keyAreaHoverOutline="var(--hovered-border)"
                keyAreaHoverBg="var(--surface-elevated)"
                buttonIconGap={28}
                buttonHoverOutline="hsl(var(--accent))"
              />
            </LimitedWidthWrapper>
          </div>

          {/* Main content */}
          <div
            style={innerContentStyle}
            className={clsx(isRTL && "rtl-content")}
          >
            <AnimatePresence>
              {isSearchOpen && (
                <motion.div
                  key="blur-overlay"
                  initial={{
                    backdropFilter: "blur(0px)",
                    opacity: 0,
                  }}
                  animate={{
                    backdropFilter: "blur(6px)",
                    opacity: 1,
                  }}
                  exit={{
                    backdropFilter: "blur(0px)",
                    opacity: 0,
                  }}
                  transition={{
                    duration: 0.35,
                    ease: "easeInOut",
                  }}
                  className="fixed inset-0 z-10 bg-black/40"
                />
              )}
            </AnimatePresence>

            <div className="w-full bg-surface-void border-b border-[var(--border-hairline)]">
              <UnifiedHeroLayout scrollContainerRef={scrollContainerRef} />
            </div>

            <CapabilitiesShowcaseSection />
            <Footer />
          </div>
        </div>
      </UnblurringWrapper>
    </Suspense>
  );
}
