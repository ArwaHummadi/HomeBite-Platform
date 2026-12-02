"use client";
// Shared pieces of the Test Lab pages: the language (Arabic or English, the site's own choice), the
// plain-word names of the states the tools show, and two small layout helpers (the "how to use"
// box and a collapsed "more options" block).
import { createContext, useContext, type ReactNode } from "react";

export type LabLang = "ar" | "en";

const LangCtx = createContext<LabLang>("ar");

export function LabLangProvider({ lang, children }: { lang: LabLang; children: ReactNode }) {
  return <LangCtx.Provider value={lang}>{children}</LangCtx.Provider>;
}

/** `L("نص عربي", "English text")` returns the one for the page language. */
export function useL(): (ar: string, en: string) => string {
  const lang = useContext(LangCtx);
  return (ar, en) => (lang === "ar" ? ar : en);
}

export function useLabLang(): LabLang {
  return useContext(LangCtx);
}

type Pair = [ar: string, en: string];
const pick = (map: Record<string, Pair>, key: string | null | undefined, lang: LabLang): string => {
  const p = key ? map[key] : undefined;
  return p ? p[lang === "ar" ? 0 : 1] : (key ?? "-");
};

const ORDER_STATUS: Record<string, Pair> = {
  pending: ["بانتظار قبول الأسرة", "waiting for the cook"],
  preparing: ["قيد التحضير", "being prepared"],
  ready: ["جاهز", "ready"],
  on_the_way: ["في الطريق", "on the way"],
  delivered: ["تم التسليم", "delivered"],
  picked_up: ["تم الاستلام", "picked up"],
  cancelled: ["ملغى", "cancelled"],
  rejected: ["مرفوض", "rejected"],
  expired: ["انتهت مهلته", "expired"],
};
const ORDER_TYPE: Record<string, Pair> = { instant: ["فوري", "instant"], scheduled: ["مجدول", "scheduled"], package: ["باقة", "package"] };
const FULFILLMENT: Record<string, Pair> = { delivery: ["توصيل", "delivery"], pickup: ["استلام", "pickup"] };
const DISPATCH: Record<string, Pair> = {
  waving: ["يُعرض الآن على السائقين", "being offered to drivers"],
  cooldown: ["استراحة قبل إعادة العرض", "pause before offering again"],
  assigned: ["تم إسناده إلى سائق", "a driver is assigned"],
  stopped: ["متوقف", "stopped"],
};
const DRIVER_STATE: Record<string, Pair> = {
  available: ["متاح ويستقبل العروض", "available, gets offers"],
  unavailable: ["غير متاح", "unavailable"],
  stale: ["موقعه قديم أو غير معروف", "location old or unknown"],
  busy: ["مشغول بأقصى عدد من الطلبات", "busy (max orders)"],
  inactive: ["حسابه غير معتمد أو موقوف", "not approved or suspended"],
};
const OFFER_RESPONSE: Record<string, Pair> = {
  pending: ["بانتظار رد السائق", "waiting for the driver"],
  accepted: ["قبِل", "accepted"],
  rejected: ["رفض", "rejected"],
  expired: ["انتهت المهلة", "timed out"],
};
const PAYMENT_STATUS: Record<string, Pair> = {
  pending: ["بانتظار الدفع", "pending"],
  paid: ["مدفوع", "paid"],
  failed: ["فشل", "failed"],
  refunded: ["مُسترجع", "refunded"],
  partially_refunded: ["مُسترجع جزئياً", "partly refunded"],
  all: ["الكل", "all"],
};
const ACCOUNT_STATUS: Record<string, Pair> = { active: ["نشط", "active"], suspended: ["موقوف", "suspended"] };
const APPROVAL: Record<string, Pair> = { approved: ["معتمد", "approved"], pending: ["بانتظار الاعتماد", "waiting for approval"], rejected: ["مرفوض", "rejected"] };
const PORTAL: Record<string, Pair> = { customer: ["العملاء", "Customers"], cook: ["الأسر المنتجة", "Home cooks"], driver: ["السائقون", "Drivers"], admin: ["الإدارة", "Administrators"] };

/** Plain-word names for the page language. */
export function useNames() {
  const lang = useContext(LangCtx);
  return {
    order: (k: string | null | undefined) => pick(ORDER_STATUS, k, lang),
    orderType: (k: string | null | undefined) => pick(ORDER_TYPE, k, lang),
    fulfillment: (k: string | null | undefined) => pick(FULFILLMENT, k, lang),
    dispatch: (k: string | null | undefined) => (k ? pick(DISPATCH, k, lang) : lang === "ar" ? "لم يبدأ عرضه بعد" : "not offered yet"),
    driver: (k: string | null | undefined) => pick(DRIVER_STATE, k, lang),
    offer: (k: string | null | undefined) => pick(OFFER_RESPONSE, k, lang),
    payment: (k: string | null | undefined) => pick(PAYMENT_STATUS, k, lang),
    account: (k: string | null | undefined) => pick(ACCOUNT_STATUS, k, lang),
    approval: (k: string | null | undefined) => pick(APPROVAL, k, lang),
    portal: (k: string | null | undefined) => pick(PORTAL, k, lang),
  };
}

/** The numbered "how to use this page" box shown at the top of each tool. */
export function Steps({ title, steps, note }: { title?: string; steps: string[]; note?: string }) {
  const L = useL();
  return (
    <div className="tl-steps">
      <b>{title ?? L("طريقة الاستخدام", "How to use it")}</b>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {note ? <p>{note}</p> : null}
    </div>
  );
}

/** Extra controls most testers never need, closed until opened. */
export function More({ label, children }: { label?: string; children: ReactNode }) {
  const L = useL();
  return (
    <details className="tl-more">
      <summary>{label ?? L("خيارات إضافية", "More options")}</summary>
      <div className="tl-more-body">{children}</div>
    </details>
  );
}
