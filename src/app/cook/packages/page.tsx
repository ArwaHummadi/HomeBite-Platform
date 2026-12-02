// Packages of the cook (D2 I.6): the list with purchases count and active toggle, then the current
// purchases of my packages with the remaining meals and the customer.
import type { Metadata } from "next";
import Link from "next/link";
import ActionToggle from "@/components/cook/ActionToggle";
import { Icon } from "@/components/icons";
import { Chip, Empty, Money } from "@/components/ui";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtDate, fmtDateTime } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import * as packages from "@/server/services/packages";
import { cookBadges } from "@/server/services/cook-views";
import CookShell from "../CookShell";
import { setPackageActiveAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.packages")} · ${t("cook.portal")}` };
}

const PURCHASE_TONE: Record<string, "" | "gr" | "am" | "ye" | "rd" | "bl"> = { active: "gr", completed: "bl", expired: "", cancelled: "rd", pending: "ye" };

export default async function CookPackagesPage() {
  const cook = await requireApprovedCook("/cook/packages");
  const { t, locale } = await getT(cookMessages);
  const [rows, purchases, badges] = await Promise.all([packages.listCookPackages(cook.id), packages.listCookPurchases(cook.id), cookBadges(cook.id)]);
  const activePurchases = purchases.filter((p) => p.status === "active");
  const previous = purchases.filter((p) => p.status !== "active");
  return (
    <CookShell
      cook={cook}
      title={t("cook.nav.packages")}
      intro={t("cook.packages.intro")}
      badges={badges}
      actions={
        // no new package while the account is suspended (existing package holders are still served)
        cook.accountStatus === "suspended" ? undefined : (
          <Link className="btn g lg" href="/cook/packages/new">
            <Icon name="plus" /> {t("cook.packages.addPackage")}
          </Link>
        )
      }
    >
      <div className="glass mb" style={{ padding: "8px 18px" }}>
        {rows.length === 0 ? (
          <Empty icon="box">{t("cook.packages.empty")}</Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("cook.packages.name")}</th>
                  <th>{t("cook.packages.mealsCount")}</th>
                  <th>{t("common.price")}</th>
                  <th>{t("cook.packages.validity")}</th>
                  <th>{t("cook.packages.purchases")}</th>
                  <th style={{ textAlign: "center" }}>{t("cook.packages.active")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} style={p.isActive ? undefined : { opacity: 0.6 }}>
                    <td>
                      <Link href={`/cook/packages/${p.id}`} style={{ textDecoration: "none" }}>
                        <b>{p.name}</b>
                      </Link>
                      <div className="xs muted">{p.meals.map((m) => (m.quantity ? `${m.name} ×${m.quantity}` : m.name)).join("، ")}</div>
                    </td>
                    <td className="n">{p.mealsCount}</td>
                    <td>
                      <Money value={p.price} locale={locale} />
                    </td>
                    <td className="sm">{t("cook.packages.days", { n: p.validityDays })}</td>
                    <td className="sm">
                      <span className="n">{p.purchases}</span> {p.activePurchases ? <Chip tone="gr">{t("cook.packages.activeCount", { n: p.activePurchases })}</Chip> : null}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <ActionToggle on={p.isActive} label={t("cook.packages.active")} action={setPackageActiveAction.bind(null, p.id)} />
                    </td>
                    <td className="r">
                      <Link className="btn l sm" href={`/cook/packages/${p.id}`}>
                        <Icon name="edit" /> {t("common.edit")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="glass" style={{ padding: "14px 18px" }}>
        <div className="card-h">
          <b>{t("cook.packages.currentPurchases")}</b>
          <Chip>{activePurchases.length}</Chip>
        </div>
        {activePurchases.length === 0 ? <div className="empty">{t("cook.packages.noPurchases")}</div> : <PurchasesTable rows={activePurchases} t={t} locale={locale} />}
        {previous.length ? (
          <>
            <div className="sec">{t("cook.packages.previousPurchases")}</div>
            <PurchasesTable rows={previous} t={t} locale={locale} />
          </>
        ) : null}
      </div>
    </CookShell>
  );
}

function PurchasesTable({ rows, t, locale }: { rows: Awaited<ReturnType<typeof packages.listCookPurchases>>; t: (k: string, v?: Record<string, string | number>) => string; locale: "ar" | "en" }) {
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>{t("cook.packages.name")}</th>
            <th>{t("common.customer")}</th>
            <th>{t("common.status")}</th>
            <th>{t("cook.packages.purchasedAt")}</th>
            <th>{t("cook.packages.expiresAt")}</th>
            <th>{t("cook.packages.remaining")}</th>
            <th>{t("cook.packages.paid")}</th>
            <th>{t("cook.packages.credited")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <b>{p.packageName}</b>
              </td>
              <td>{p.customerName}</td>
              <td>
                <Chip tone={PURCHASE_TONE[p.status] ?? ""}>{t(`cook.packages.status.${p.status}`)}</Chip>
              </td>
              <td className="sm">{fmtDateTime(p.purchasedAt, locale)}</td>
              <td className="sm">{fmtDate(p.expiresAt, locale)}</td>
              <td className="n">
                {p.remainingMeals} / {p.totalMeals}
              </td>
              <td>
                <Money value={p.totalPaid} locale={locale} className="" />
              </td>
              <td className="sm">{p.cookCreditedAt ? <Chip tone="gr">{fmtDate(p.cookCreditedAt, locale)}</Chip> : <span className="muted">{t("cook.packages.notCredited")}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
