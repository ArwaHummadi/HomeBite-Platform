// Buy a package (D3 1-14 "buy", D2 I.6 "Buying a package" steps 1-3): package summary, then the
// choice made before paying: «كلها توصيل» to one saved address with the prepaid fees,
// or «كلها استلام» from the kitchen without fees. Totals switch at once in the browser (BuyChoice);
// the server re-quotes the chosen option and the package is paid by card.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import { customerFormTexts } from "@/components/customer/errors";
import { Icon } from "@/components/icons";
import { Money } from "@/components/ui";
import { getT } from "@/i18n/server";
import { customerMessages } from "@/i18n/messages/customer";
import { fmtDate, WEEKDAYS } from "@/lib/time";
import { requireCustomer } from "@/server/auth";
import { activePurchaseOfPackage } from "@/server/services/customer-views";
import { isServiceError } from "@/server/services/errors";
import { packageBuyOptions, type PackageBuyOptions } from "@/server/services/packages";
import { buyPackageAction } from "./actions";
import BuyChoice from "./BuyChoice";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(customerMessages);
  return { title: t("cust.buy.title") };
}

export default async function BuyPackagePage({ params, searchParams }: { params: Promise<{ packageId: string }>; searchParams: Promise<{ address?: string }> }) {
  const [{ packageId: raw }, sp] = await Promise.all([params, searchParams]);
  const packageId = Number(raw);
  if (!Number.isInteger(packageId) || packageId <= 0) notFound();
  const me = await requireCustomer(`/packages/buy/${packageId}`);
  const { t, locale } = await getT(customerMessages);

  let opts: PackageBuyOptions;
  try {
    opts = await packageBuyOptions(me.id, packageId);
  } catch (e) {
    if (isServiceError(e) && e.code === "not_found") notFound();
    throw e;
  }
  const q = opts.quote;
  const mine = (await activePurchaseOfPackage(me.id, [packageId])).get(packageId);
  const self = `/packages/buy/${packageId}`;
  const weekdayList = (days: number[]) => days.map((d) => WEEKDAYS[locale][d]).join(locale === "ar" ? " و" : ", ");

  // first choice: ?address=<id> or ?address=pickup (e.g. coming back from "add an address"), else the
  // default address inside the delivery range, else pickup when no address can be delivered to
  const fromParam = sp.address && sp.address !== "pickup" ? Number(sp.address) : NaN;
  const usable = opts.addresses.filter((a) => !a.outOfRadius);
  const initialAddress = opts.addresses.find((a) => a.id === fromParam) ?? usable[0] ?? opts.addresses[0] ?? null;
  const initialMethod: "delivery" | "pickup" = sp.address === "pickup" || (!Number.isInteger(fromParam) && usable.length === 0) ? "pickup" : "delivery";

  return (
    <PhoneShell back={`/cooks/${q.cook.slug}?tab=packages`} title={t("cust.buy.title")} desk="mid">
      <div className="glass" style={{ padding: "14px 16px", background: "linear-gradient(120deg,#F7EED6,#E8D8AE)", border: 0, borderRadius: 22 }} data-package={q.package.name}>
        <div className="row">
          <div className="sp" style={{ minWidth: 0 }}>
            <b style={{ fontSize: 20 }}>{q.package.name}</b>
            <div className="xs" style={{ color: "#5A4D2C" }}>
              {q.cook.kitchenName} · {q.cook.district}
            </div>
          </div>
          <b style={{ fontSize: 18 }}>
            <Money value={q.package.price} locale={locale} className="" />
          </b>
        </div>
        {q.package.description ? (
          <div className="sm" style={{ marginTop: 6, color: "#2C3A2F" }}>
            {q.package.description}
          </div>
        ) : null}
        <div className="sm" style={{ marginTop: 6, fontWeight: 600 }}>
          {t("cust.cook.packageTerms", { meals: q.package.mealsCount, days: q.package.validityDays })}
        </div>
      </div>

      <div className="sec">{t("cust.buy.meals")}</div>
      <div className="glass list">
        {q.package.meals.map((m) => (
          <div key={m.mealId} className="li">
            <Icon name="box" />
            <span className="sp">
              {m.name}
              {m.quantity ? (
                <>
                  {" "}
                  × <span className="n">{m.quantity}</span>
                </>
              ) : null}
            </span>
            {m.weekdays.length ? <span className="xs muted">{t("cust.cal.onlyDays", { days: weekdayList(m.weekdays) })}</span> : null}
          </div>
        ))}
      </div>

      {mine ? (
        <div className="alert gr" style={{ marginTop: 10, flexWrap: "wrap" }}>
          <Icon name="info" />
          <span className="sp">{t("cust.buy.alreadyActive", { n: mine.remainingMeals })}</span>
          <Link href={`/packages/${mine.purchaseId}`} className="btn l sm">
            {t("cust.pkg.openCalendar")}
          </Link>
        </div>
      ) : null}

      <BuyChoice
        packageId={packageId}
        mealsAmount={q.mealsAmount}
        mealsCount={q.package.mealsCount}
        cookName={q.cook.kitchenName}
        kitchen={{ place: `${q.cook.district}، ${opts.kitchen.cityName[locale]}`, mapsHref: `https://www.google.com/maps?q=${opts.kitchen.latitude},${opts.kitchen.longitude}` }}
        addresses={opts.addresses.map((a) => ({ id: a.id, label: a.label, line: `${a.district}، ${a.cityName[locale]} · ${a.streetDetails}`, distanceKm: a.distanceKm, feePerDelivery: a.feePerDelivery, deliveryAmountPrepaid: a.deliveryAmountPrepaid, total: a.total, outOfRadius: a.outOfRadius }))}
        initialMethod={initialMethod}
        initialAddressId={initialAddress?.id ?? null}
        cutoffHours={opts.cutoffHours}
        addAddressHref={`/account/addresses/new?next=${encodeURIComponent(self)}`}
        validUntilText={t("cust.buy.validUntil", { date: fmtDate(q.expiresAt, locale, { day: "numeric", month: "long", year: "numeric" }) })}
        texts={customerFormTexts(t)}
        action={buyPackageAction}
      />
    </PhoneShell>
  );
}
