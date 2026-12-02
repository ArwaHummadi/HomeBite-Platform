// Test Lab section. The guard is on the server: in production (testing tools
// off) every page here answers 404 before anything is rendered. The lab's own stylesheet and
// Leaflet's stylesheet are imported here only, so no app page loads them. The lab is always English
// and left to right, whatever the app language.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import "leaflet/dist/leaflet.css";
import "./testlab.css";
import { testingToolsEnabled } from "@/server/env";
import { getLocale } from "@/i18n/server";
import { dirOf } from "@/i18n/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مختبر الاختبار · Test Lab",
  robots: { index: false, follow: false },
};

export default async function TestLabLayout({ children }: { children: ReactNode }) {
  if (!testingToolsEnabled()) notFound();
  const locale = await getLocale();
  return (
    <div className="hb-lab" dir={dirOf(locale)} lang={locale}>
      {children}
    </div>
  );
}
