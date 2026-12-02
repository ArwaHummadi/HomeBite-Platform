// Test Lab quick scenario: builds one test situation through the real
// services, step by step, and reports each step for the lab console:
//   1. choose a customer, a cook and an available driver
//   2. place an instant delivery order for one meal (placeOrder)
//   3. pay it with the mock card (completeMockPayment, which confirms the order)
//   4. the cook accepts (acceptOrder; skipped when the kitchen accepted it by itself)
//   5. start dispatch (startDispatch; it may already have started at acceptance)
// A step that fails stops the scenario and is reported; the earlier steps stay done.
import { prisma } from "@/server/db";
import { displayName } from "@/domain/names";
import { toNumber } from "@/lib/money";
import { acceptOrder, placeOrder } from "@/server/services/orders";
import { quoteOrder, type QuoteInput } from "@/server/services/quotes";
import { completeMockPayment } from "@/server/services/payments";
import { startDispatch } from "@/server/services/dispatch";
import { isServiceError } from "@/server/services/errors";
import { LabError } from "./errors";
import { labAudit } from "./audit";
import { placeDriver } from "./drivers";

export interface ScenarioStep {
  n: number;
  ok: boolean;
  text: string;
}

export interface ScenarioResult {
  steps: ScenarioStep[];
  failed: boolean;
  orderId: number | null;
  links: { customerOrder: string; cookOrder: string; map: string } | null;
}

export interface ScenarioOptions {
  customerId?: number;
  cookId?: number;
}

const TRIES = 40;
const CARD = { number: "4111111111111111", name: "Lab Test", expiry: "12/99", cvc: "123" };

/** The customers (with a default address) and the cooks the scenario can use, for the pickers. */
export async function scenarioChoices() {
  const [customers, cooks, drivers] = await Promise.all([
    prisma.customer.findMany({ where: { accountStatus: "active", addresses: { some: { isDeleted: false } } }, orderBy: { id: "asc" }, take: 50, select: { id: true, firstName: true, lastName: true } }),
    prisma.homeCook.findMany({ where: { accountStatus: "active", approvalStatus: "approved", meals: { some: { isActive: true } } }, orderBy: { id: "asc" }, take: 50, select: { id: true, kitchenName: true } }),
    prisma.driver.count({ where: { accountStatus: "active", approvalStatus: "approved", isAvailable: true } }),
  ]);
  return { customers: customers.map((c) => ({ id: c.id, name: displayName(c) })), cooks: cooks.map((c) => ({ id: c.id, name: c.kitchenName })), availableDrivers: drivers };
}

/** Finds a customer, cook and meal for which the real quote has no problem right now. */
async function pickCombo(o: ScenarioOptions): Promise<{ input: QuoteInput; customer: string; cook: string; meal: string; tried: number; sample: string[] }> {
  const customers = await prisma.customer.findMany({
    where: { accountStatus: "active", ...(o.customerId ? { id: o.customerId } : {}), addresses: { some: { isDeleted: false } } },
    orderBy: { id: "asc" },
    take: 10,
    select: { id: true, firstName: true, lastName: true, addresses: { where: { isDeleted: false }, orderBy: [{ isDefault: "desc" }, { id: "asc" }], take: 1, select: { id: true } } },
  });
  const cooks = await prisma.homeCook.findMany({
    where: { accountStatus: "active", approvalStatus: "approved", ...(o.cookId ? { id: o.cookId } : {}) },
    orderBy: { id: "asc" },
    take: 10,
    select: { id: true, kitchenName: true, meals: { where: { isActive: true, isAvailableToday: true }, orderBy: { id: "asc" }, take: 5, select: { id: true, name: true } } },
  });
  let tried = 0;
  const sample: string[] = [];
  for (const cu of customers) {
    const addressId = cu.addresses[0]?.id;
    if (!addressId) continue;
    for (const ck of cooks) {
      for (const meal of ck.meals) {
        if (tried >= TRIES) break;
        tried++;
        const input: QuoteInput = { customerId: cu.id, cookId: ck.id, items: [{ mealId: meal.id, quantity: 1 }], fulfillmentType: "delivery", addressId, orderType: "instant" };
        try {
          const q = await quoteOrder(input);
          if (!q.problems.length) return { input, customer: displayName(cu), cook: ck.kitchenName, meal: meal.name, tried, sample };
          if (sample.length < 4) sample.push(`${ck.kitchenName} / ${meal.name}: ${q.problems.join(", ")}`);
        } catch (err) {
          if (sample.length < 4) sample.push(`${ck.kitchenName} / ${meal.name}: ${isServiceError(err) ? err.code : "error"}`);
        }
      }
    }
  }
  throw new LabError("no_orderable_combination", 409, { tried, sample, hint: "no customer, kitchen and meal can place an instant delivery order right now (open hours, daily quantity, distance, capacity)" });
}

export async function runScenario(o: ScenarioOptions): Promise<ScenarioResult> {
  const steps: ScenarioStep[] = [];
  let orderId: number | null = null;
  const step = (ok: boolean, text: string) => steps.push({ n: steps.length + 1, ok, text });
  const done = (failed: boolean): ScenarioResult => ({
    steps,
    failed,
    orderId,
    links: orderId ? { customerOrder: `/orders/${orderId}`, cookOrder: `/cook/orders/${orderId}`, map: `/testlab?tab=map&order=${orderId}` } : null,
  });

  try {
    // 1. choose
    const combo = await pickCombo(o);
    const drivers = await prisma.driver.findMany({ where: { accountStatus: "active", approvalStatus: "approved", isAvailable: true }, orderBy: { id: "asc" }, take: 5, select: { id: true, firstName: true, lastName: true } });
    if (!drivers.length) throw new LabError("no_available_driver", 409, { hint: "no approved driver is available; switch one on in the MAP tab" });
    const driver = drivers[0];
    const cook = await prisma.homeCook.findUniqueOrThrow({ where: { id: combo.input.cookId }, select: { latitude: true, longitude: true } });
    // a fresh point near the kitchen, through the real location path, so the first wave can reach this driver
    await placeDriver(driver.id, toNumber(cook.latitude) + 0.003, toNumber(cook.longitude) + 0.003);
    step(true, `chose customer ${combo.customer}, cook ${combo.cook}, meal "${combo.meal}", driver ${displayName(driver)} (placed 300 m from the kitchen); tried ${combo.tried} combination(s)`);

    // 2. place
    const placed = await placeOrder(combo.input.customerId!, combo.input, { paymentMethod: "card" });
    orderId = placed.orderId;
    step(true, `placed instant delivery order #${placed.orderId} (card payment #${placed.paymentId} pending)`);

    // 3. pay
    const paid = await completeMockPayment(placed.paymentId, CARD);
    if (!paid.ok) throw new LabError(`payment_${paid.error}`, 409);
    step(true, `paid payment #${placed.paymentId} with the mock card; the order is confirmed`);

    // 4. cook accepts
    const now = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId }, select: { status: true } });
    if (now.status === "pending") {
      await acceptOrder(combo.input.cookId, placed.orderId);
      step(true, `cook ${combo.cook} accepted order #${placed.orderId}`);
    } else step(true, `no accept needed: the kitchen accepts by itself (order is now ${now.status})`);

    // 5. dispatch
    await startDispatch(placed.orderId);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: placed.orderId }, select: { dispatchState: true, driverId: true, _count: { select: { offers: { where: { response: "pending" } } } } } });
    step(true, `dispatch is ${after.dispatchState ?? "not started"}; ${after._count.offers} offer(s) waiting${after.driverId ? "; a driver is assigned" : ""}`);

    await labAudit("scenario.run", { type: "order", id: placed.orderId }, { customerId: combo.input.customerId, cookId: combo.input.cookId, driverId: driver.id });
    return done(false);
  } catch (err) {
    const text = err instanceof LabError ? `${err.code}${err.detail ? ` ${JSON.stringify(err.detail)}` : ""}` : isServiceError(err) ? `${err.code}${err.detail ? ` ${JSON.stringify(err.detail)}` : ""}` : err instanceof Error ? err.message : String(err);
    step(false, `stopped: ${text}`);
    await labAudit("scenario.failed", orderId ? { type: "order", id: orderId } : undefined, { text, steps: steps.length });
    return done(true);
  }
}
