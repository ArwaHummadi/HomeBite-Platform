// Test Lab clock. Lists every time-based rule that is waiting, with when
// it is due. "Make due now" moves back exactly the one timestamp the rule reads (or, for a date
// rule, the date) and then runs the real worker job once (src/worker/jobs.ts), so the test proves
// the real code path. The system clock is never changed and no global time offset exists: services
// use the database times and new Date() everywhere, and an offset could leak into production.
// Every change writes a testlab.clock.* audit row.
import { prisma } from "@/server/db";
import { getSettings } from "@/server/settings";
import { int } from "@/domain/settings";
import { NAME_SELECT, displayName } from "@/domain/names";
import { addDays, dateOnly, riyadhDateString, riyadhDateTime, riyadhTimeString, toDbDate } from "@/lib/time";
import { ServiceError } from "@/server/services/errors";
import { findJob, WORKER_JOBS, type JobLoop } from "@/worker/jobs";
import { labAudit } from "./audit";
import { LabError } from "./errors";

export type TimerKind =
  | "offer_timeout"
  | "dispatch_cooldown"
  | "cook_response"
  | "pending_prompt"
  | "payment_limit"
  | "logout_grace"
  | "day_before_reminder"
  | "package_expiry"
  | "package_warning"
  | "package_credit"
  | "featured_expiry"
  | "package_cutoff";

export interface TimerRow {
  kind: TimerKind;
  /** the row the timer belongs to (offer, order, payment, driver, purchase, featured subscription) */
  id: number;
  rule: string;
  item: string;
  /** ISO time the rule fires (null when it depends on something else) */
  dueAt: string | null;
  /** the worker job that acts on it (null: the rule is checked when someone acts) */
  job: string | null;
  canMakeDue: boolean;
  /** what "make due now" changes, or why it cannot */
  note: string;
}

export interface JobRow {
  name: string;
  loop: JobLoop;
  schedule: string;
}

const LIST_LIMIT = 40;
const SECOND = 1000;
const MINUTE = 60 * SECOND;

const LOOP_TEXT: Record<JobLoop, string> = { fast: "every 5 s", minute: "every 60 s", daily: "daily 00:10 Riyadh" };

export function jobRows(): JobRow[] {
  return WORKER_JOBS.map((j) => ({ name: j.name, loop: j.loop, schedule: LOOP_TEXT[j.loop] }));
}

/** Runs one worker job once, now (the "Run now" button and the end of every "make due now"). */
export async function runJob(name: string, now: Date = new Date()): Promise<{ job: string; result: string }> {
  const job = findJob(name);
  if (!job) throw new LabError("unknown_job", 404, { name });
  const result = (await job.run(now)) ?? "nothing to do";
  await labAudit("clock.run_job", { type: "job", id: name }, { result });
  return { job: name, result };
}

const iso = (d: Date) => d.toISOString();

/** Every waiting timer, soonest first. */
export async function dueList(now: Date = new Date()): Promise<TimerRow[]> {
  const s = await getSettings();
  const offerTimeout = int(s, "offer_timeout_seconds") * SECOND;
  const response = int(s, "order_response_timeout_minutes") * MINUTE;
  const prompt = int(s, "order_pending_prompt_minutes") * MINUTE;
  const unpaid = int(s, "unpaid_order_timeout_minutes") * MINUTE;
  const grace = int(s, "logout_grace_minutes") * MINUTE;
  const warnDays = int(s, "package_expiry_warning_days");
  const creditDays = int(s, "package_unbooked_credit_days");
  const cutoffDefault = int(s, "package_change_cutoff_default_hours");
  const today = riyadhDateString(now);
  const tomorrow = addDays(today, 1);
  const rows: TimerRow[] = [];

  const [offers, cooling, pendingOrders, payments, drivers, reminders, purchases, featured, bookings] = await Promise.all([
    prisma.deliveryOffer.findMany({ where: { response: "pending", expiresAt: { gt: now } }, select: { id: true, orderId: true, expiresAt: true, waveNumber: true, cycle: true, driver: { select: NAME_SELECT } }, orderBy: { expiresAt: "asc" }, take: LIST_LIMIT }),
    prisma.order.findMany({ where: { dispatchState: "cooldown", driverId: null }, select: { id: true, noDriverNotifiedAt: true, dispatchCycles: true }, take: LIST_LIMIT }),
    prisma.order.findMany({ where: { status: "pending" }, select: { id: true, orderType: true, placedAt: true, payment: { select: { method: true, status: true, paidAt: true } } }, orderBy: { placedAt: "asc" }, take: LIST_LIMIT }),
    prisma.payment.findMany({ where: { status: "pending", method: "card" }, select: { id: true, createdAt: true, amount: true, orderId: true, purchaseId: true, featured: { select: { id: true } } }, orderBy: { createdAt: "asc" }, take: LIST_LIMIT }),
    prisma.driver.findMany({ where: { isAvailable: true, loggedOutAt: { not: null } }, select: { id: true, loggedOutAt: true, ...NAME_SELECT }, take: LIST_LIMIT }),
    prisma.order.findMany({ where: { orderType: { in: ["scheduled", "package"] }, status: { in: ["pending", "preparing"] }, reminderSentAt: null, scheduledDate: { gte: toDbDate(tomorrow), lte: toDbDate(addDays(today, 14)) } }, select: { id: true, scheduledDate: true, windowStart: true }, orderBy: { scheduledDate: "asc" }, take: LIST_LIMIT }),
    prisma.packagePurchase.findMany({ where: { status: "active" }, select: { id: true, expiresAt: true, purchasedAt: true, remainingMeals: true, expiryWarnedAt: true, cookCreditedAt: true, _count: { select: { orders: true } }, package: { select: { name: true } } }, orderBy: { expiresAt: "asc" }, take: LIST_LIMIT }),
    prisma.featuredSubscription.findMany({ where: { status: "active" }, select: { id: true, endDate: true, cook: { select: { kitchenName: true } } }, orderBy: { endDate: "asc" }, take: LIST_LIMIT }),
    prisma.order.findMany({ where: { orderType: "package", status: { in: ["pending", "preparing"] }, scheduledDate: { gte: toDbDate(today) } }, select: { id: true, scheduledDate: true, windowStart: true, cook: { select: { packageChangeHours: true } } }, orderBy: { scheduledDate: "asc" }, take: LIST_LIMIT }),
  ]);

  for (const o of offers) rows.push({ kind: "offer_timeout", id: o.id, rule: "offer timeout", item: `offer #${o.id} · order #${o.orderId} · ${displayName(o.driver)} · cycle ${o.cycle} wave ${o.waveNumber}`, dueAt: iso(o.expiresAt), job: "dispatch.tick", canMakeDue: true, note: "expires the offer, then the next wave starts" });

  for (const o of cooling) {
    const due = new Date((o.noDriverNotifiedAt?.getTime() ?? now.getTime()) + offerTimeout);
    rows.push({ kind: "dispatch_cooldown", id: o.id, rule: "no-driver cooldown", item: `order #${o.id} · cycle ${o.dispatchCycles}`, dueAt: iso(due), job: "dispatch.tick", canMakeDue: true, note: "ends the cooldown, then a new cycle of waves starts" });
  }

  for (const o of pendingOrders) {
    // the cook's answer time starts at placement (cash, package) or once a card payment is paid
    const card = o.payment?.method === "card" && o.orderType !== "package";
    const base = card ? (o.payment?.status === "paid" ? o.payment.paidAt : null) : o.placedAt;
    if (!base) continue; // a card order waiting for its payment: see the payment time limit
    rows.push({ kind: "cook_response", id: o.id, rule: "cook response timeout", item: `order #${o.id} (${card ? "card, paid" : o.orderType === "package" ? "package" : "cash"})`, dueAt: iso(new Date(base.getTime() + response)), job: "orders.expirePending", canMakeDue: true, note: card ? "moves the payment's paid time back" : "moves the order's placed time back" });
    const promptDue = new Date(base.getTime() + prompt);
    if (promptDue.getTime() > now.getTime()) rows.push({ kind: "pending_prompt", id: o.id, rule: "customer «wait or cancel» prompt", item: `order #${o.id}`, dueAt: iso(promptDue), job: null, canMakeDue: prompt < response, note: prompt < response ? "moves the start time back; the customer's order page shows the prompt on its next refresh" : "the prompt time is not shorter than the response timeout" });
  }

  for (const p of payments) {
    const target = p.orderId ? `order #${p.orderId}` : p.purchaseId ? `package purchase #${p.purchaseId}` : p.featured ? `featured #${p.featured.id}` : "no target";
    rows.push({ kind: "payment_limit", id: p.id, rule: "payment time limit", item: `payment #${p.id} · ${target} · ${String(p.amount)} SAR`, dueAt: iso(new Date(p.createdAt.getTime() + unpaid)), job: "payments.expireUnpaid", canMakeDue: true, note: "moves the payment's created time back; it becomes failed and its target is cancelled" });
  }

  for (const d of drivers) rows.push({ kind: "logout_grace", id: d.id, rule: "logout grace time", item: `driver ${displayName(d)} (#${d.id}) logged out`, dueAt: iso(new Date(d.loggedOutAt!.getTime() + grace)), job: "drivers.logoutGrace", canMakeDue: true, note: "moves the logout time back; the driver becomes unavailable" });

  for (const o of reminders) {
    const date = dateOnly(o.scheduledDate);
    const due = riyadhDateTime(addDays(date, -1), "09:00");
    const isTomorrow = date === tomorrow;
    rows.push({ kind: "day_before_reminder", id: o.id, rule: "day-before reminder", item: `order #${o.id} on ${date} ${o.windowStart ?? ""}`.trim(), dueAt: iso(due), job: "orders.reminders", canMakeDue: isTomorrow, note: isTomorrow ? "runs the reminder job as at 09:00 Riyadh today (if it is earlier now)" : "only for orders of tomorrow; the date itself is not changed" });
  }

  for (const p of purchases) {
    const exp = dateOnly(p.expiresAt);
    const label = `purchase #${p.id} · ${p.package.name}`;
    rows.push({ kind: "package_expiry", id: p.id, rule: "package expiry", item: `${label} · valid to ${exp}`, dueAt: iso(riyadhDateTime(addDays(exp, 1), "00:10")), job: "packages.expire", canMakeDue: true, note: "sets the expiry date to yesterday" });
    if (!p.expiryWarnedAt && p.remainingMeals > 0) rows.push({ kind: "package_warning", id: p.id, rule: "package expiry warning", item: `${label} · ${p.remainingMeals} meal(s) left`, dueAt: iso(riyadhDateTime(addDays(exp, -warnDays), "00:10")), job: "packages.warnExpiring", canMakeDue: true, note: `moves the expiry date to ${warnDays} day(s) from today if it is later` });
    if (!p.cookCreditedAt && p._count.orders === 0) rows.push({ kind: "package_credit", id: p.id, rule: "cook credit for an unbooked package", item: label, dueAt: iso(new Date(p.purchasedAt.getTime() + creditDays * 86_400_000)), job: "packages.creditUnbooked", canMakeDue: true, note: "moves the purchase time back" });
  }

  for (const f of featured) {
    const end = dateOnly(f.endDate);
    rows.push({ kind: "featured_expiry", id: f.id, rule: "featured ad end", item: `featured #${f.id} · ${f.cook.kitchenName} · to ${end}`, dueAt: iso(riyadhDateTime(addDays(end, 1), "00:00")), job: "featured.expire", canMakeDue: true, note: "sets the end date to yesterday" });
  }

  for (const b of bookings) {
    if (!b.scheduledDate) continue;
    const hours = b.cook.packageChangeHours ?? cutoffDefault;
    const due = new Date(riyadhDateTime(dateOnly(b.scheduledDate), b.windowStart ?? "00:00").getTime() - hours * 3_600_000);
    if (due.getTime() <= now.getTime()) continue;
    rows.push({ kind: "package_cutoff", id: b.id, rule: "package change cut-off", item: `order #${b.id} on ${dateOnly(b.scheduledDate)} ${b.windowStart ?? ""} (${hours} h before)`, dueAt: iso(due), job: null, canMakeDue: false, note: "checked when the customer changes or cancels the booking; there is no job, and the booking time is not moved" });
  }

  return rows.sort((a, b) => (a.dueAt ?? "9").localeCompare(b.dueAt ?? "9"));
}

/** "Make due now": moves the one timestamp the rule reads, then runs the job that acts on it. */
export async function makeDue(kind: TimerKind, id: number, now: Date = new Date()): Promise<{ changed: string; job: string | null; result: string | null }> {
  const s = await getSettings();
  const past = (ms: number) => new Date(now.getTime() - ms - SECOND);
  const today = riyadhDateString(now);
  const yesterday = toDbDate(addDays(today, -1));
  let changed: string;
  let job: string | null;
  let jobNow = now;

  switch (kind) {
    case "offer_timeout": {
      const r = await prisma.deliveryOffer.updateMany({ where: { id, response: "pending" }, data: { expiresAt: past(0) } });
      if (!r.count) throw new LabError("not_waiting", 409);
      changed = `offer #${id} expires_at -> now`;
      job = "dispatch.tick";
      break;
    }
    case "dispatch_cooldown": {
      const r = await prisma.order.updateMany({ where: { id, dispatchState: "cooldown" }, data: { noDriverNotifiedAt: past(int(s, "offer_timeout_seconds") * SECOND) } });
      if (!r.count) throw new LabError("not_waiting", 409);
      changed = `order #${id} no_driver_notified_at moved back by the offer timeout`;
      job = "dispatch.tick";
      break;
    }
    case "cook_response":
    case "pending_prompt": {
      const o = await prisma.order.findUnique({ where: { id }, select: { status: true, orderType: true, placedAt: true, payment: { select: { id: true, method: true, status: true } } } });
      if (!o || o.status !== "pending") throw new LabError("not_waiting", 409);
      const ms = int(s, kind === "cook_response" ? "order_response_timeout_minutes" : "order_pending_prompt_minutes") * MINUTE;
      const at = past(ms);
      const card = o.payment?.method === "card" && o.orderType !== "package";
      if (card) {
        if (o.payment?.status !== "paid") throw new LabError("payment_not_paid", 409);
        await prisma.payment.update({ where: { id: o.payment.id }, data: { paidAt: at } });
        changed = `payment #${o.payment.id} paid_at -> ${iso(at)}`;
      } else {
        await prisma.order.update({ where: { id }, data: { placedAt: at } });
        changed = `order #${id} placed_at -> ${iso(at)}`;
      }
      job = kind === "cook_response" ? "orders.expirePending" : null;
      break;
    }
    case "payment_limit": {
      const r = await prisma.payment.updateMany({ where: { id, status: "pending", method: "card" }, data: { createdAt: past(int(s, "unpaid_order_timeout_minutes") * MINUTE) } });
      if (!r.count) throw new LabError("not_waiting", 409);
      changed = `payment #${id} created_at moved back by the payment time limit`;
      job = "payments.expireUnpaid";
      break;
    }
    case "logout_grace": {
      const r = await prisma.driver.updateMany({ where: { id, loggedOutAt: { not: null } }, data: { loggedOutAt: past(int(s, "logout_grace_minutes") * MINUTE) } });
      if (!r.count) throw new LabError("not_waiting", 409);
      changed = `driver #${id} logged_out_at moved back by the logout grace time`;
      job = "drivers.logoutGrace";
      break;
    }
    case "day_before_reminder": {
      const o = await prisma.order.findUnique({ where: { id }, select: { scheduledDate: true, reminderSentAt: true } });
      if (!o || o.reminderSentAt || dateOnly(o.scheduledDate) !== addDays(today, 1)) throw new LabError("not_due_tomorrow", 409);
      if (riyadhTimeString(now) < "09:00") jobNow = riyadhDateTime(today, "09:00");
      changed = "nothing changed; the reminder job runs as at 09:00 Riyadh or later";
      job = "orders.reminders";
      break;
    }
    case "package_expiry": {
      const r = await prisma.packagePurchase.updateMany({ where: { id, status: "active" }, data: { expiresAt: yesterday } });
      if (!r.count) throw new LabError("not_waiting", 409);
      changed = `purchase #${id} expires_at -> ${addDays(today, -1)}`;
      job = "packages.expire";
      break;
    }
    case "package_warning": {
      const p = await prisma.packagePurchase.findUnique({ where: { id }, select: { status: true, expiresAt: true } });
      if (!p || p.status !== "active") throw new LabError("not_waiting", 409);
      const target = addDays(today, int(s, "package_expiry_warning_days"));
      if (dateOnly(p.expiresAt) > target) {
        await prisma.packagePurchase.update({ where: { id }, data: { expiresAt: toDbDate(target) } });
        changed = `purchase #${id} expires_at -> ${target}`;
      } else changed = "nothing changed; the expiry is already inside the warning days";
      job = "packages.warnExpiring";
      break;
    }
    case "package_credit": {
      const r = await prisma.packagePurchase.updateMany({ where: { id, status: "active", cookCreditedAt: null }, data: { purchasedAt: past(int(s, "package_unbooked_credit_days") * 86_400_000) } });
      if (!r.count) throw new LabError("not_waiting", 409);
      changed = `purchase #${id} purchased_at moved back by the credit days`;
      job = "packages.creditUnbooked";
      break;
    }
    case "featured_expiry": {
      const f = await prisma.featuredSubscription.findUnique({ where: { id }, select: { status: true, startDate: true } });
      if (!f || f.status !== "active") throw new LabError("not_waiting", 409);
      const data: { endDate: Date; startDate?: Date } = { endDate: yesterday };
      if (f.startDate.getTime() > yesterday.getTime()) data.startDate = yesterday;
      await prisma.featuredSubscription.update({ where: { id }, data });
      changed = `featured #${id} end_date -> ${addDays(today, -1)}`;
      job = "featured.expire";
      break;
    }
    case "package_cutoff":
      throw new LabError("no_job", 409, { hint: "the change cut-off is checked when the customer acts; nothing can be made due" });
    default:
      throw new ServiceError("validation", { field: "kind" });
  }

  let result: string | null = null;
  if (job) result = (await findJob(job)!.run(jobNow)) ?? "nothing to do";
  await labAudit("clock.make_due", { type: kind, id }, { changed, job, result });
  return { changed, job, result };
}
