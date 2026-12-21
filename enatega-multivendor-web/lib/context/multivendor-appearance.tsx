"use client";

import { getModeEnvironment, useAppMode } from "@/lib/mode";
import { createContext, useContext, useEffect, useState } from "react";

type FooterSection = { title: string; links: { label: string; url: string }[] };
type Appearance = { name: string; logo: string; footerSections: FooterSection[] | null };

const AppearanceContext = createContext<Appearance | null>(null);

export function MultiVendorAppearanceProvider({ children }: { children: React.ReactNode }) {
  const { mode, isSingleVendor } = useAppMode();
  const [appearance, setAppearance] = useState<Appearance | null>(null);
  useEffect(() => {
    if (isSingleVendor) {
      setAppearance(null);
      return;
    }
    const base = getModeEnvironment(mode).restUrl.replace(/\/graphql\/?$/, "").replace(/\/+$/, "");
    const controller = new AbortController();
    fetch(`${base}/api/multivendor/appearance`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<{ appearance: Appearance | null }>;
      })
      .then((result) => setAppearance(result.appearance))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.error("Could not load multivendor appearance:", error);
      });
    return () => controller.abort();
  }, [mode, isSingleVendor]);
  return <AppearanceContext.Provider value={isSingleVendor ? null : appearance}>{children}</AppearanceContext.Provider>;
}

export const useMultiVendorAppearance = () => useContext(AppearanceContext);
