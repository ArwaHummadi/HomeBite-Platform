"use client";
// Featured ad purchase: 1 to 4 weeks at the weekly price from the settings. Before the
// payment page, a summary sheet shows the dates, the days, the price and, when an ad is already
// running, that the new one starts after it. The amount is computed again on the server by
// featured.buyFeatured.
import { useState } from "react";
import { ConfirmSubmit } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Field, Money, Select } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { addDays, fmtDate } from "@/lib/time";
import { fmtAmount } from "@/lib/money";

export default function FeaturedBuy({ pricePerWeek, start, runningUntil }: { pricePerWeek: number; start: string; runningUntil: string | null }) {
  const t = useT();
  const locale = useLocale();
  const [weeks, setWeeks] = useState(1);
  const days = weeks * 7;
  const end = addDays(start, days - 1);
  const message = [
    t("cook.featured.summary", { from: fmtDate(start, locale), to: fmtDate(end, locale), days, amount: fmtAmount(pricePerWeek * weeks) }),
    runningUntil ? t("cook.featured.summaryAfter", { until: fmtDate(runningUntil, locale) }) : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <div className="row" style={{ gap: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
        <Field label={t("cook.featured.weeks")} className="mb">
          <Select name="weeks" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} style={{ width: 160 }}>
            {[1, 2, 3, 4].map((w) => (
              <option key={w} value={w}>
                {t(`cook.featured.week.${w}`)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="field mb">
          <label>{t("common.amount")}</label>
          <div className="in" style={{ fontWeight: 700 }}>
            <Money value={pricePerWeek * weeks} locale={locale} className="" />
          </div>
        </div>
      </div>
      <ConfirmSubmit
        label={
          <>
            <Icon name="card" /> {t("cook.featured.payNow")}
          </>
        }
        title={t("cook.featured.summaryTitle")}
        message={message}
        confirmLabel={t("cook.featured.summaryConfirm")}
        cancelLabel={t("common.cancel")}
        className="btn g lg"
        confirmClassName="btn g w"
      />
    </>
  );
}
