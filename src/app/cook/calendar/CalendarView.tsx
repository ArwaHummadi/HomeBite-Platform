// Production calendar (D3 11, D2 I.6 "Production calendar"): the coming 14 days as day cards, then
// the selected day with its controls (close / capacity override) and the preparation list grouped by
// delivery window with one line per order under each meal.: the day shows how many
// orders are delivered and how many are picked up, and a package day switched to delivery whose fee
// is not paid yet is marked (it is not offered to drivers before the payment).
import Link from "next/link";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { ConfirmSubmit, SubmitBtn } from "@/components/FormBits";
import CapacityGuard from "@/components/cook/CapacityGuard";
import Expandable from "@/components/cook/Expandable";
import LiveClient from "@/components/LiveClient";
import { Icon } from "@/components/icons";
import { Chip, Empty, Field, Hidden, Input, Prog } from "@/components/ui";
import { DAY_CAPACITY_LIMITS } from "@/domain/limits";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtDate, fmtHhmm, riyadhDateString, WEEKDAYS_SHORT, weekdayOf } from "@/lib/time";
import { getSettings } from "@/server/settings";
import * as accounts from "@/server/services/accounts";
import * as orders from "@/server/services/orders";
import { cookBadges } from "@/server/services/cook-views";
import CookShell, { type CookShellCook } from "../CookShell";
import { fmtWindow, TypeChip } from "../_shared/bits";
import { cookFormTexts } from "../_shared/texts";
import { AcceptReject } from "../orders/OrderRow";
import { setDayCapacityAction, setDayClosedAction } from "./actions";

const DAYS = 14;

export default async function CalendarView({ cook, date }: { cook: CookShellCook & { id: number }; date: string }) {
  const { t, locale } = await getT(cookMessages);
  const today = riyadhDateString();
  const [days, day, ops, badges, settings] = await Promise.all([orders.cookCalendar(cook.id, today, DAYS), orders.cookDay(cook.id, date), accounts.getCookOperations(cook.id), cookBadges(cook.id), getSettings()]);
  const exception = ops.dayExceptions.find((d) => d.date === date) ?? null;
  const texts = cookFormTexts(t);
  const ctx = { t, locale, texts, pinLength: int(settings, "pin_length") };
  const pendingToday = day.windows.flatMap((w) => w.orders).filter((o) => o.status === "pending");
  const images = new Map<number, string | null>();
  for (const w of day.windows) for (const o of w.orders) for (const it of o.items) if (!images.has(it.mealId)) images.set(it.mealId, it.imageUrl);
  const dayTitle = fmtDate(date, locale, { weekday: "long", day: "numeric", month: "long" });
  const dayOrders = day.windows.flatMap((w) => w.orders);
  const deliveryCount = dayOrders.filter((o) => o.fulfillmentType === "delivery").length;

  return (
    <CookShell cook={cook} title={t("cook.nav.calendar")} intro={t("cook.calendar.intro")} badges={badges}>
      <LiveClient rooms={[`cook:${cook.id}`]} types={["order", "notification"]} pollSeconds={15} />
      <div className="row" style={{ gap: 10, alignItems: "stretch", overflowX: "auto", paddingBottom: 4 }}>
        {days.map((d) => {
          const cls = ["daycard", d.date === date ? "on" : "", d.capacity.isClosed ? "off" : ""].filter(Boolean).join(" ");
          const special = !d.capacity.isClosed && d.capacity.limit !== ops.dailyCapacity;
          return (
            <Link key={d.date} href={`/cook/calendar/${d.date}`} className={cls} style={{ textDecoration: "none", minWidth: 104 }}>
              <small>
                {WEEKDAYS_SHORT[locale][weekdayOf(d.date)]} {Number(d.date.slice(8, 10))}
                {d.date === today ? ` · ${t("common.today")}` : ""}
              </small>
              {d.capacity.isClosed ? (
                <b style={{ color: "var(--muted)", fontSize: 18 }}>{t("cook.calendar.closed")}</b>
              ) : (
                <>
                  <b>
                    <span className="n">{d.orders}</span>
                    <em>/{d.capacity.limit}</em>
                  </b>
                  <Prog used={d.orders} total={d.capacity.limit} />
                  {d.capacity.isFull ? <div className="xs" style={{ color: "#B26D12" }}>{t("cook.calendar.full")}</div> : special ? <div className="xs muted">{t("cook.calendar.specialCapacity")}</div> : null}
                </>
              )}
            </Link>
          );
        })}
      </div>

      {pendingToday.map((o) => (
        <div key={o.id} className="glass row" style={{ margin: "14px 0 0", padding: "12px 14px 12px 18px", background: "linear-gradient(120deg,#FFF6C4,#F4E784)", border: 0, borderRadius: 999, flexWrap: "wrap" }}>
          <Chip tone="wh">{t("cook.calendar.newPending")}</Chip>
          <b>
            <Link className="n" href={`/cook/orders/${o.id}`}>
              #{o.id}
            </Link>{" "}
            · {o.customer.fullName}
          </b>
          <span className="sm">
            {o.items.map((it) => `${it.name} × ${it.quantity}`).join("، ")} · {t(o.displayType === "instant" ? "common.instant" : "common.scheduled")}
            {o.windowStart ? ` · ${fmtWindow(o.windowStart, o.windowEnd, locale)}` : ""}
          </span>
          <span className="sp" />
          <AcceptReject o={o} ctx={ctx} />
        </div>
      ))}

      <div className="glass" style={{ padding: "18px 20px", marginTop: 14 }}>
        <div className="card-h" style={{ flexWrap: "wrap" }}>
          <b style={{ fontSize: 21 }}>
            {t("cook.calendar.prepList")} · {dayTitle}
          </b>
          <Chip>{t("cook.calendar.ordersCount", { n: day.totalOrders })}</Chip>
          {day.totalOrders ? <Chip icon="car">{t("cook.day.methodCounts", { d: deliveryCount, p: dayOrders.length - deliveryCount })}</Chip> : null}
          {day.capacity.isClosed ? <Chip tone="rd">{t("cook.calendar.closed")}</Chip> : <Chip tone={day.capacity.isFull ? "am" : "gr"}>{t("cook.calendar.capacityUsed", { used: day.capacity.used, limit: day.capacity.limit })}</Chip>}
          <span className="sp" />
          <ActionForm action={setDayClosedAction} texts={texts}>
            <Hidden name="date" value={date} />
            <Hidden name="closed" value={day.capacity.isClosed ? "0" : "1"} />
            {day.capacity.isClosed ? (
              <SubmitBtn className="btn sm" pendingText={t("common.loading")}>
                {t("cook.calendar.reopenDay")}
              </SubmitBtn>
            ) : (
              <ConfirmSubmit sheet={false} className="btn soft sm" confirmClassName="btn red sm" label={t("cook.calendar.closeDay")} confirmLabel={t("cook.calendar.closeDayConfirm")} cancelLabel={t("common.cancel")} message={t("cook.calendar.closeDayWarning")} />
            )}
          </ActionForm>
        </div>
        <div className="row mb" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <ActionForm action={setDayCapacityAction} texts={texts} className="row" style={{ gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <Hidden name="date" value={date} />
            <Field label={t("cook.calendar.capacityOverride")} hint={t("cook.calendar.capacityOverrideHint", { n: ops.dailyCapacity })} className="mb">
              <Input name="capacity" type="number" min={DAY_CAPACITY_LIMITS.min} max={DAY_CAPACITY_LIMITS.max} step={1} inputMode="numeric" defaultValue={exception?.capacityOverride ?? ""} style={{ width: 160 }} />
              <FieldErr name="capacity" />
            </Field>
            <CapacityGuard field="capacity" booked={day.capacity.used} label={t("common.save")} title={t("cook.hours.lowTitle")} message={t("cook.hours.lowMessage")} confirmLabel={t("cook.hours.lowConfirm")} cancelLabel={t("common.cancel")} className="btn l sm mb" />
          </ActionForm>
          {day.capacity.isClosed ? (
            <div className="alert rdw mb" style={{ flex: 1, minWidth: 260 }}>
              <Icon name="alert" />
              <span>{t("cook.calendar.closedWarning")}</span>
            </div>
          ) : (
            <div className="xs muted mb">{t("cook.calendar.prepHint")}</div>
          )}
        </div>

        {day.windows.length === 0 ? <Empty icon="cal">{t("cook.calendar.emptyDay")}</Empty> : null}
        {day.windows.map((w) => (
          <div key={`${w.windowStart}|${w.windowEnd}`}>
            <div className="slot">
              <span className="slot-t">
                <Icon name="clock" /> {w.windowStart ? t("cook.calendar.readyAt", { time: fmtHhmm(w.windowStart, locale) }) : t("cook.calendar.instantGroup")}
              </span>
              <span className="slot-l" />
              <span className="sm muted">{w.windowStart ? `${t("common.window")} ${fmtWindow(w.windowStart, w.windowEnd, locale)}` : t("cook.calendar.instantHint")}</span>
              <Chip>{t("cook.calendar.ordersCount", { n: w.orders.length })}</Chip>
            </div>
            {w.preparation.map((p) => {
              const img = images.get(p.mealId);
              const lines = w.orders.map((o) => ({ o, it: o.items.find((x) => x.mealId === p.mealId) })).filter((x): x is { o: orders.OrderView; it: orders.OrderItemView } => !!x.it);
              return (
                <Expandable
                  key={p.mealId}
                  kind="pi"
                  head={
                    <>
                      {img ? <img className="ph" src={img} width={46} height={46} alt="" style={{ borderRadius: 12 }} /> : <span className="ph" style={{ width: 46, height: 46, display: "inline-block" }} />}
                      <b className="sp" style={{ fontSize: 16.5 }}>
                        {p.name}
                      </b>
                      <b className="qx n">×{p.quantity}</b>
                      <span className="sm muted" style={{ width: 90 }}>
                        {t("cook.calendar.customersCount", { n: p.customers })}
                      </span>
                    </>
                  }
                >
                  <div className="r h">
                    <span>{t("cook.calendar.customerAndOrder")}</span>
                    <span>{t("cook.orders.type")}</span>
                    <span>{t("common.delivery")}</span>
                    <span>{t("common.notes")}</span>
                    <span>{t("common.quantity")}</span>
                  </div>
                  {lines.map(({ o, it }) => (
                    <div className="r" key={o.id}>
                      <span>
                        <b>{o.customer.fullName}</b>{" "}
                        <Link className="xs link n" href={`/cook/orders/${o.id}`}>
                          #{o.id}
                        </Link>
                        {o.status === "pending" ? (
                          <>
                            {" "}
                            <Chip tone="ye">{t("status.pending")}</Chip>
                          </>
                        ) : null}
                      </span>
                      <span>
                        <TypeChip order={o} t={t} /> {o.purchase ? <span className="xs muted">{t("cook.calendar.fromPackage")}</span> : null}
                      </span>
                      <span className="sm">
                        {o.fulfillmentType === "pickup" ? (
                          t("common.pickup")
                        ) : o.deliveryFeeDue ? (
                          <>
                            {o.address?.district ?? ""} ·{" "}
                            <span title={t("cook.day.feeDueHint")}>
                              <Chip tone="am">{t("cook.day.feeDue")}</Chip>
                            </span>
                          </>
                        ) : (
                          `${o.address?.district ?? ""} · ${o.driver ? t("cook.calendar.driverName", { name: o.driver.fullName }) : t("cook.calendar.noDriver")}`
                        )}
                      </span>
                      <span className="sm muted">{o.customerNotes || "—"}</span>
                      <b className="n">×{it.quantity}</b>
                    </div>
                  ))}
                </Expandable>
              );
            })}
          </div>
        ))}
      </div>
    </CookShell>
  );
}
