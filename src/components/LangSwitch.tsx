// Language switch. Server part: reads the current language and path; the client button
// (LangSwitchButton) switches in place. The link's address is the no-JavaScript fallback.
import { headers } from "next/headers";
import { getLocale } from "@/i18n/server";
import { safeLocalPath } from "@/lib/url";
import LangSwitchButton from "./LangSwitchButton";

export default async function LangSwitch({ className = "lang" }: { className?: string }) {
  const locale = await getLocale();
  const other = locale === "ar" ? "en" : "ar";
  const h = await headers();
  const current = safeLocalPath(h.get("x-pathname") ?? h.get("referer")?.replace(/^https?:\/\/[^/]+/, ""), "/");
  return <LangSwitchButton className={className} to={other} label={other === "en" ? "English" : "العربية"} fallbackHref={`/api/locale?locale=${other}&next=${encodeURIComponent(current)}`} />;
}
