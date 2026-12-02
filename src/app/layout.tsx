import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getLocale } from "@/i18n/server";
import { dirOf } from "@/i18n/config";
import { appEnv, testingToolsEnabled } from "@/server/env";
import TestLabMount from "@/components/testlab/TestLabMount";

// Every page is rendered on each request (they read the session, the language and the settings).
// Without this, `next build` tries to pre-render some pages and needs the database, which the
// Railway build step does not have.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "HomeBite", template: "%s · HomeBite" },
  description: "Home-cooked food from home cooks near you",
  icons: { icon: "/img/brand/homebite-logo-green.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#A7D3A6",
  // The page reaches the iPhone edges (the bars add the safe area themselves),
  // and the on-screen keyboard shrinks the page instead of covering fixed inputs at the bottom
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={dirOf(locale)} data-scroll-behavior="smooth">
      <body>
        {children}
        {/* The Test Lab launcher, development and test only (nothing in production) */}
        {testingToolsEnabled() ? <TestLabMount env={appEnv()} /> : null}
      </body>
    </html>
  );
}
