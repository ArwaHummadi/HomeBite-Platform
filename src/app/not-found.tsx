// 404 page in the D3 style for unknown addresses; language from the hb_lang cookie (getT falls back
// to the default). "Home" goes to the home of the portal the address belongs to.
import HomeLink from "@/components/HomeLink";
import { defineMessages } from "@/i18n/config";
import { getT } from "@/i18n/server";

const messages = defineMessages({
  "nf.title": { ar: "الصفحة غير موجودة", en: "Page not found" },
  "nf.text": { ar: "الرابط غير صحيح أو لم تعد الصفحة متاحة.", en: "The link is wrong or the page is no longer available." },
  "nf.home": { ar: "الرئيسية", en: "Home" },
  "nf.dashboard": { ar: "لوحة التحكم", en: "Dashboard" },
});

export default async function NotFound() {
  const { t } = await getT(messages);
  return (
    <div className="login-wrap">
      <div className="card center" style={{ width: "100%", maxWidth: 440, padding: "36px 28px" }}>
        <img src="/img/brand/homebite-logo-charcoal.png" alt="" style={{ height: 56, margin: "0 auto 14px" }} />
        <div className="n" style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.1 }}>
          404
        </div>
        <b className="errt" style={{ marginTop: 6 }}>
          {t("nf.title")}
        </b>
        <p className="errm">{t("nf.text")}</p>
        <HomeLink home={t("nf.home")} dashboard={t("nf.dashboard")} />
      </div>
    </div>
  );
}
