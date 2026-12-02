// Cook dashboard: today's numbers, capacity, the new orders waiting for an answer, today's delivery
// windows and the open-now quick toggle (D2 I.4, I.5; ARCHITECTURE cook routes).
import type { Metadata } from "next";
import Link from "next/link";
import ActionForm from "@/components/auth/ActionForm";
import ActionToggle from "@/components/cook/ActionToggle";
import { SubmitBtn } from "@/components/FormBits";
import LiveClient from "@/components/LiveClient";
import { Icon } from "@/components/icons";
import { Chip, Empty, Kpi, Money, Prog, Stars } from "@/components/ui";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtAmount, toNumber } from "@/lib/money";
import { fmtDate, fmtHhmm } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import * as orders from "@/server/services/orders";
import { cookBadges, cookOpenState } from "@/server/services/cook-views";
import CookShell from "./CookShell";
import { fmtWindow } from "./_shared/bits";
import { cookFormTexts } from "./_shared/texts";
import OrderRow from "./orders/OrderRow";
import { clearOpenOverrideAction, setOpenNowAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.dashboard")} · ${t("cook.portal")}` };
}

export default async function CookDashboardPage() {
  const cook = await requireApprovedCook("/cook");
  const { t, locale } = await getT(cookMessages);
  const [dash, open, badges, settings] = await Promise.all([orders.cookDashboard(cook.id), cookOpenState(cook.id), cookBadges(cook.id), getSettings()]);
  const day = await orders.cookDay(cook.id, dash.today);
  const ctx = { t, locale, texts: cookFormTexts(t), pinLength: int(settings, "pin_length") };
  const rating = toNumber(cook.avgRating);
  const activeNow = dash.preparing + dash.ready + dash.onTheWay;

  return (
    <CookShell
      cook={cook}
      title={t("cook.dash.title", { name: cook.kitchenName })}
      intro={fmtDate(dash.today, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      badges={badges}
      actions={
        <div className="glass row" style={{ padding: "10px 16px", borderRadius: 999, gap: 10 }}>
          <span className="sm" style={{ fontWeight: 600 }}>
            {open.open ? t("common.openNow") : t("common.closedNow")}
          </span>
          <ActionToggle on={open.open} label={t("cook.hours.openNow")} action={setOpenNowAction} />
          <span style={{ width: 1, height: 24, background: "var(--line)" }} />
          <Link className="link sm" href="/cook/hours">
            {t("cook.nav.hours")}
          </Link>
        </div>
      }
    >
      <LiveClient rooms={[`cook:${cook.id}`]} types={["order", "notification"]} pollSeconds={15} />
      {open.overrideToday ? (
        <div className="alert ye mb">
          <Icon name="info" />
          <span style={{ flex: 1 }}>{t(open.open ? "cook.hours.overrideOpenNote" : "cook.hours.overrideClosedNote")}</span>
          <ActionForm action={clearOpenOverrideAction} texts={cookFormTexts(t)} feedback="toast">
            <SubmitBtn className="linkbtn sm" pendingText={t("common.loading")}>
              {t("cook.hours.followHours")}
            </SubmitBtn>
          </ActionForm>
        </div>
      ) : null}
      <div className="kpi-row mb">
        <Kpi tone="g" label={t("cook.dash.ordersToday")} value={dash.capacity.used} />
        <div className="kpi">
          <small>{t("cook.dash.capacityToday")}</small>
          <b>
            <span className="n">{dash.capacity.isClosed ? t("cook.calendar.closed") : dash.capacity.used}</span>
            {!dash.capacity.isClosed ? <em>/ {dash.capacity.limit}</em> : null}
          </b>
          <div className="mt">
            <Prog used={dash.capacity.used} total={dash.capacity.limit} />
          </div>
          {dash.capacity.isFull && !dash.capacity.isClosed ? <small style={{ color: "#B26D12", marginTop: 4 }}>{t("cook.calendar.full")}</small> : null}
        </div>
        <Kpi label={t("cook.dash.salesToday")} value={fmtAmount(dash.salesToday)} unit={t("common.sar")} />
        <Kpi tone={dash.pending ? "y" : ""} label={t("cook.dash.pending")} value={dash.pending} />
        <div className="kpi">
          <small>{t("common.rating")}</small>
          <b>
            <span className="n">{rating ? rating.toFixed(1) : "—"}</span>
          </b>
          {rating ? <Stars value={rating} /> : <small className="muted">{t("common.noRatings")}</small>}
        </div>
      </div>
      <div className="row mb" style={{ gap: 8, flexWrap: "wrap" }}>
        <Chip tone="am">
          {t("status.preparing")} · {dash.preparing}
        </Chip>
        <Chip tone="bl">
          {t("status.ready")} · {dash.ready}
        </Chip>
        <Chip tone="bl">
          {t("status.on_the_way")} · {dash.onTheWay}
        </Chip>
        <Chip tone="gr">
          {t("cook.dash.deliveredToday")} · {dash.deliveredToday}
        </Chip>
        {activeNow === 0 && dash.pending === 0 ? <span className="muted sm">{t("cook.dash.quiet")}</span> : null}
      </div>

      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "2 1 520px", padding: "12px 16px 16px" }}>
          <div className="card-h">
            <b>{t("cook.dash.newOrders")}</b>
            {dash.pending ? <Chip tone="ye">{dash.pending}</Chip> : null}
            <span className="sp" />
            <Link className="link sm" href="/cook/orders">
              {t("cook.dash.allOrders")}
            </Link>
          </div>
          {dash.newOrders.length === 0 ? <Empty icon="receipt">{t("cook.dash.noNewOrders")}</Empty> : dash.newOrders.map((o) => <OrderRow key={o.id} o={o} ctx={ctx} />)}
        </div>
        <div className="glass" style={{ flex: "1 1 300px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("cook.dash.todayWindows")}</b>
            <span className="sp" />
            <Link className="link sm" href={`/cook/calendar/${dash.today}`}>
              {t("cook.dash.openCalendar")}
            </Link>
          </div>
          {day.windows.length === 0 ? (
            <div className="empty">{t("cook.dash.noWindows")}</div>
          ) : (
            <div className="list" style={{ padding: 0 }}>
              {day.windows.map((w) => (
                <Link key={`${w.windowStart}|${w.windowEnd}`} href={`/cook/calendar/${dash.today}`} className="li" style={{ textDecoration: "none" }}>
                  <span className="nic">
                    <Icon name="clock" />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>{w.windowStart ? fmtWindow(w.windowStart, w.windowEnd, locale) : t("cook.calendar.instantGroup")}</b>
                    <div className="xs muted">
                      {w.windowStart ? `${t("cook.calendar.readyAt", { time: fmtHhmm(w.windowStart, locale) })} · ` : ""}
                      {w.preparation.map((p) => `${p.name} ×${p.quantity}`).join("، ")}
                    </div>
                  </div>
                  <Chip>{t("cook.calendar.ordersCount", { n: w.orders.length })}</Chip>
                </Link>
              ))}
            </div>
          )}
          <div className="sec">{t("cook.dash.quickLinks")}</div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <Link className="btn l sm" href="/cook/menu">
              <Icon name="list" /> {t("cook.nav.menu")}
            </Link>
            <Link className="btn l sm" href="/cook/hours">
              <Icon name="clock" /> {t("cook.nav.hours")}
            </Link>
            <Link className="btn l sm" href="/cook/wallet">
              <Icon name="wallet" /> {t("cook.nav.wallet")}
            </Link>
            <Link className="btn l sm" href="/cook/notifications">
              <Icon name="bell" /> {t("common.notifications")}
            </Link>
          </div>
          <div className="sec">{t("cook.dash.salesToday")}</div>
          <Money value={dash.salesToday} locale={locale} />
        </div>
      </div>
    </CookShell>
  );
}
