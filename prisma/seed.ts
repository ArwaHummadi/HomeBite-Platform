// HomeBite demo seed (docs/ARCHITECTURE.md, section "Seed").
// Idempotent: truncates every table, then inserts a complete Jubail demo whose dates are relative
// to now. Amounts are frozen with the same domain functions the services use (fee, commission,
// wallet transactions), so the demo data obeys the business rules. Run: npx tsx prisma/seed.ts
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { appEnv } from "@/server/env";
import bcrypt from "bcryptjs";
import { SETTING_DEFS, settingDefaults, num, windows as settingWindows, type DeliveryWindow } from "@/domain/settings";
import { deliveryFeeFromSettings } from "@/domain/fee";
import { transactionsForDelivery, packageCreditAmount } from "@/domain/wallet";
import { selectWave, offerExpiry } from "@/domain/waves";
import { expiryDate } from "@/domain/packages";
import { haversineKm, mapsLink } from "@/lib/geo";
import { pct, round2 } from "@/lib/money";
import { toDbDate, weekdayOf } from "@/lib/time";
import { ADMIN, CITIES, COOKS, COOK_THREAD, CUSTOMERS, DELIVERED, DRIVERS, DRIVER_THREAD, PASSWORD, PENDING_COOK, type RatingSeed } from "./seed/data";
import { TODAY, at, atDate, copyAsset, uploadSeedAssets, dayFromNow, dayStr, daysAgo, demoPin, hoursAgo, lastWeekday, minutesAgo, nextWeekday, plusMinutes, secondsFromNow, shiftHhmm } from "./seed/util";

const prisma = new PrismaClient();
const settings = settingDefaults();
const COMMISSION_RATE = num(settings, "platform_commission_rate");
const DRIVER_SHARE_RATE = num(settings, "driver_platform_share_rate");
const WINDOWS: DeliveryWindow[] = settingWindows(settings);
const OFFER_TIMEOUT_S = num(settings, "offer_timeout_seconds");
const WAVE_SIZE = num(settings, "offer_wave_size");

// Table names in dependency-free truncate order (CASCADE handles the references anyway).
const TABLES = [
  "platform_setting", "message", "rating", "delivery_offer", "featured_subscription", "wallet_transaction",
  "refund", "payment", "order_item", "\"order\"", "package_purchase", "package_meal", "package", "meal_day", "meal", "address",
  "driver_location", "driver", "cook_day", "cook_working_hours", "home_cook", "city", "admin", "customer",
];

// ---------------------------------------------------------------- lookups filled while seeding

interface CookRef { id: number; slug: string; lat: number; lng: number; autoAccept: boolean; closedWeekdays: number[]; meals: Map<string, { id: number; price: number }> }
interface AddressRef { id: number; lat: number; lng: number }
interface CustomerRef { id: number; addresses: Map<string, AddressRef>; defaultAddress: AddressRef }

const cooks = new Map<string, CookRef>();
const customers = new Map<string, CustomerRef>();
const drivers = new Map<string, { id: number; lat: number; lng: number; isAvailable: boolean }>();
let adminId = 0;

function cook(slug: string): CookRef {
  const c = cooks.get(slug);
  if (!c) throw new Error(`unknown cook ${slug}`);
  return c;
}
function customer(key: string): CustomerRef {
  const c = customers.get(key);
  if (!c) throw new Error(`unknown customer ${key}`);
  return c;
}
function driver(key: string): number {
  const d = drivers.get(key);
  if (!d) throw new Error(`unknown driver ${key}`);
  return d.id;
}
function meal(slug: string, name: string): { id: number; price: number } {
  const m = cook(slug).meals.get(name);
  if (!m) throw new Error(`unknown meal ${name} of ${slug}`);
  return m;
}

// ---------------------------------------------------------------- order factory

type OrderStatus = "pending" | "preparing" | "ready" | "on_the_way" | "delivered" | "rejected" | "cancelled";

interface OrderSpec {
  customer: string;
  /** address label; omitted = default address (ignored for pickup) */
  addressLabel?: string;
  cook: string;
  type: "instant" | "scheduled" | "package";
  fulfillment: "delivery" | "pickup";
  items: [string, number][];
  pay?: "card" | "cash";
  card?: [string, string];
  status: OrderStatus;
  placedAt: Date;
  acceptedAt?: Date;
  readyAt?: Date;
  pickedUpAt?: Date;
  deliveredAt?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  driver?: string;
  scheduledDate?: string;
  window?: DeliveryWindow;
  notes?: string;
  pin?: string;
  purchaseId?: number;
  /** delivery fee frozen in the purchase for package orders */
  packageFee?: number;
  dispatchState?: string;
  dispatchCycles?: number;
  pendingPromptAt?: Date;
  rating?: RatingSeed;
}

let orderCounter = 0;

async function createOrder(s: OrderSpec) {
  orderCounter++;
  const c = customer(s.customer);
  const k = cook(s.cook);
  const address = s.fulfillment === "delivery" ? (s.addressLabel ? c.addresses.get(s.addressLabel)! : c.defaultAddress) : null;
  const items = s.items.map(([name, qty]) => {
    const m = meal(s.cook, name);
    return { mealId: m.id, quantity: qty, unitPrice: m.price, lineTotal: round2(m.price * qty) };
  });
  const subtotal = round2(items.reduce((sum, i) => sum + i.lineTotal, 0));
  const distanceKm = address ? round2(haversineKm({ lat: address.lat, lng: address.lng }, { lat: k.lat, lng: k.lng })) : null;
  // Package orders are prepaid: the fee frozen in the purchase, no commission of their own.
  const deliveryFee = s.fulfillment === "pickup" ? 0 : s.type === "package" ? (s.packageFee ?? 0) : deliveryFeeFromSettings(distanceKm ?? 0, settings);
  const commissionAmount = s.type === "package" ? 0 : pct(subtotal, COMMISSION_RATE);
  const totalAmount = round2(subtotal + deliveryFee);
  const delivered = s.status === "delivered";
  const cashCollected = delivered && s.pay === "cash" ? totalAmount : null;

  const order = await prisma.order.create({
    data: {
      customerId: c.id,
      cookId: k.id,
      orderType: s.type,
      purchaseId: s.purchaseId ?? null,
      fulfillmentType: s.fulfillment,
      addressId: address?.id ?? null,
      scheduledDate: s.scheduledDate ? toDbDate(s.scheduledDate) : null,
      windowStart: s.window?.start ?? null,
      windowEnd: s.window?.end ?? null,
      status: s.status,
      subtotal,
      deliveryFee,
      commissionRate: COMMISSION_RATE,
      commissionAmount,
      totalAmount,
      distanceKm,
      deliveryPin: s.pin ?? demoPin(orderCounter),
      cashCollected,
      driverId: s.driver ? driver(s.driver) : null,
      customerNotes: s.notes ?? null,
      placedAt: s.placedAt,
      acceptedAt: s.acceptedAt ?? null,
      readyAt: s.readyAt ?? null,
      pickedUpAt: s.pickedUpAt ?? null,
      deliveredAt: s.deliveredAt ?? null,
      cancelledAt: s.cancelledAt ?? null,
      cancelReason: s.cancelReason ?? null,
      dispatchState: s.dispatchState ?? null,
      dispatchCycles: s.dispatchCycles ?? 0,
      pendingPromptAt: s.pendingPromptAt ?? null,
      items: { create: items },
    },
  });

  // One payment per instant/scheduled order; package orders are covered by the purchase payment.
  let paymentId: number | null = null;
  if (s.type !== "package" && s.pay) {
    const paid = s.pay === "card" || delivered;
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        amount: totalAmount,
        method: s.pay,
        cardType: s.pay === "card" ? s.card?.[0] ?? "visa" : null,
        cardLast4: s.pay === "card" ? s.card?.[1] ?? "0000" : null,
        status: paid ? "paid" : "pending",
        paidAt: s.pay === "card" ? plusMinutes(s.placedAt, 1) : delivered ? s.deliveredAt! : null,
        gatewayReference: s.pay === "card" ? `mock_pay_${String(order.id).padStart(6, "0")}` : null,
        createdAt: s.placedAt,
      },
    });
    paymentId = payment.id;
  }

  // Wallet transactions exactly as the delivery service would record them (D2 I.8).
  if (delivered) {
    const drafts = transactionsForDelivery({
      orderType: s.type,
      fulfillmentType: s.fulfillment,
      paymentMethod: s.pay ?? "card",
      subtotal,
      commissionAmount,
      deliveryFee,
      cashCollected: cashCollected ?? 0,
      driverShareRate: DRIVER_SHARE_RATE,
      hasDriver: !!s.driver,
    });
    for (const d of drafts) {
      await prisma.walletTransaction.create({
        data: {
          cookId: d.party === "cook" ? k.id : null,
          driverId: d.party === "driver" ? driver(s.driver!) : null,
          type: d.type,
          amount: d.amount,
          orderId: order.id,
          description: WALLET_TEXT[d.type](order.id),
          createdAt: s.deliveredAt!,
        },
      });
    }
    if (s.rating) {
      const ratedAt = plusMinutes(s.deliveredAt!, 90);
      // ERD v2: one row per side, linked to the order only
      await prisma.rating.create({ data: { orderId: order.id, ratedSide: "cook", stars: s.rating.cook, comment: s.rating.cookComment ?? null, createdAt: ratedAt } });
      if (s.driver && s.rating.driver) {
        await prisma.rating.create({ data: { orderId: order.id, ratedSide: "driver", stars: s.rating.driver, comment: s.rating.driverComment ?? null, createdAt: ratedAt } });
      }
    }
  }

  return { id: order.id, paymentId, totalAmount, subtotal, deliveryFee, items: items.map((i, idx) => ({ ...i, name: s.items[idx][0] })) };
}

const WALLET_TEXT: Record<string, (orderId: number) => string> = {
  order_credit: (id) => `صافي الطلب #${id} بعد عمولة المنصة`,
  delivery_credit: (id) => `رسوم توصيل الطلب #${id}`,
  cash_share: (id) => `نقد مُحصَّل من العميل للطلب #${id}`,
};

// ---------------------------------------------------------------- main

/**
 * `SEED_HISTORY=0` (or `--clean`) loads a clean start: the accounts, kitchens, meals, packages and
 * settings only. Without it the seed also loads a past: package purchases, orders in every status,
 * payments, wallet entries, refunds, payouts, featured ads, chats and ratings.
 */
const WITH_HISTORY = process.env.SEED_HISTORY !== "0" && !process.argv.includes("--clean");

async function main() {
  // The demo seed empties every table, so it never runs against a production site
  if (appEnv() === "production") throw new Error("The demo seed does not run with APP_ENV=production (it deletes every table first).");
  console.log(`Seeding HomeBite demo data (today ${TODAY})`);
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`);

  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  // ---- cities and settings
  await prisma.city.createMany({ data: CITIES.map(([nameAr, nameEn]) => ({ nameAr, nameEn })) });
  const JUBAIL = 1;
  await prisma.platformSetting.createMany({ data: SETTING_DEFS.map((d) => ({ key: d.key, value: d.default, description: d.description.en })) });

  // ---- administrator
  const admin = await prisma.admin.create({ data: { ...ADMIN, passwordHash, preferredLanguage: "ar", createdAt: daysAgo(120) } });
  adminId = admin.id;

  // ---- kitchens, working hours, meals, packages
  for (const [i, c] of COOKS.entries()) {
    const logo = copyAsset(`logos/${c.slug}.jpg`, `public/logos/${c.slug}.jpg`);
    const permit = copyAsset(`logos/${c.slug}.jpg`, `private/documents/cooks/${c.slug}-permit.jpg`);
    const created = await prisma.homeCook.create({
      data: {
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        phone: c.phone,
        passwordHash,
        preferredLanguage: "ar",
        kitchenName: c.kitchenName,
        slug: c.slug,
        bio: c.bio,
        logo,
        cityId: JUBAIL,
        district: c.district,
        latitude: c.lat,
        longitude: c.lng,
        mapsLink: mapsLink({ lat: c.lat, lng: c.lng }),
        permitDocument: permit,
        approvalStatus: "approved",
        approvedAt: daysAgo(90 - i * 5),
        dailyCapacity: c.dailyCapacity,
        autoAccept: c.autoAccept,
        isOpenNow: c.isOpenNow,
        openOverrideAt: c.isOpenNow ? null : hoursAgo(3),
        packageChangeHours: c.packageChangeHours,
        createdAt: daysAgo(92 - i * 5),
        workingHours: {
          create: [0, 1, 2, 3, 4, 5, 6].filter((w) => !c.closedWeekdays.includes(w)).map((weekday) => ({ weekday, openTime: c.open, closeTime: c.close })),
        },
      },
    });
    const meals = new Map<string, { id: number; price: number }>();
    for (const m of c.meals) {
      const image = copyAsset(`meals/${m.photo}.jpg`, `public/meals/${m.photo}.jpg`);
      const row = await prisma.meal.create({
        data: {
          cookId: created.id,
          name: m.name,
          description: m.description,
          category: m.category,
          price: m.price,
          image,
          prepTimeMinutes: m.prep,
          allergens: m.allergens,
          isActive: true,
          isAvailableToday: !m.unavailableToday,
          unavailableOn: m.unavailableToday ? toDbDate(TODAY) : null,
          days: m.weekdays ? { create: m.weekdays.map((weekday) => ({ weekday })) } : undefined,
        },
      });
      meals.set(m.name, { id: row.id, price: m.price });
    }
    for (const p of c.packages) {
      await prisma.package.create({
        data: {
          cookId: created.id,
          name: p.name,
          description: p.description,
          mealsCount: p.mealsCount,
          price: p.price,
          validityDays: p.validityDays,
          meals: { create: p.meals.map(([name, quantity]) => ({ mealId: meals.get(name)!.id, quantity })) },
        },
      });
    }
    cooks.set(c.slug, { id: created.id, slug: c.slug, lat: c.lat, lng: c.lng, autoAccept: c.autoAccept, closedWeekdays: c.closedWeekdays, meals });
  }
  // One-off calendar exceptions: a closed day and a day with a higher capacity.
  await prisma.cookDay.createMany({
    data: [
      { cookId: cook("mazaq-khatoon").id, day: toDbDate(dayFromNow(9)), isClosed: true },
      { cookId: cook("kabsat-albayt").id, day: toDbDate(dayFromNow(2)), capacityOverride: 30 },
    ],
  });
  // A cook registered today, waiting for approval.
  await prisma.homeCook.create({
    data: {
      firstName: PENDING_COOK.firstName,
      lastName: PENDING_COOK.lastName,
      email: PENDING_COOK.email,
      phone: PENDING_COOK.phone,
      passwordHash,
      kitchenName: PENDING_COOK.kitchenName,
      slug: PENDING_COOK.slug,
      bio: PENDING_COOK.bio,
      cityId: JUBAIL,
      district: PENDING_COOK.district,
      latitude: PENDING_COOK.lat,
      longitude: PENDING_COOK.lng,
      mapsLink: mapsLink({ lat: PENDING_COOK.lat, lng: PENDING_COOK.lng }),
      permitDocument: copyAsset("logos/qutoof-wa-hala.jpg", `private/documents/cooks/${PENDING_COOK.slug}-permit.jpg`),
      approvalStatus: "pending",
      createdAt: hoursAgo(2),
      workingHours: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, openTime: "07:00", closeTime: "22:00" })) },
    },
  });

  // ---- customers and addresses
  for (const [i, c] of CUSTOMERS.entries()) {
    const created = await prisma.customer.create({
      data: {
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        phone: c.phone,
        passwordHash,
        preferredLanguage: c.language,
        allergies: c.allergies,
        dietaryNotes: c.dietaryNotes,
        notificationsSeenAt: i === 0 ? daysAgo(1) : null,
        createdAt: daysAgo(60 - i * 6),
        addresses: {
          create: c.addresses.map((a) => ({
            label: a.label,
            cityId: JUBAIL,
            district: a.district,
            streetDetails: a.street,
            latitude: a.lat,
            longitude: a.lng,
            mapsLink: mapsLink({ lat: a.lat, lng: a.lng }),
            isDefault: a.isDefault,
          })),
        },
      },
      include: { addresses: true },
    });
    const addresses = new Map<string, AddressRef>();
    for (const a of created.addresses) addresses.set(a.label, { id: a.id, lat: Number(a.latitude), lng: Number(a.longitude) });
    const def = created.addresses.find((a) => a.isDefault) ?? created.addresses[0];
    customers.set(c.key, { id: created.id, addresses, defaultAddress: { id: def.id, lat: Number(def.latitude), lng: Number(def.longitude) } });
  }

  // ---- drivers, documents and recent locations
  for (const [i, d] of DRIVERS.entries()) {
    const docs = ["id", "license", "registration"].map((kind) => copyAsset(`logos/${COOKS[i % COOKS.length].slug}.jpg`, `private/documents/drivers/${d.key}-${kind}.jpg`));
    const created = await prisma.driver.create({
      data: {
        firstName: d.firstName,
        lastName: d.lastName,
        email: d.email,
        phone: d.phone,
        passwordHash,
        vehicleType: d.vehicleType,
        plateNumber: d.plate,
        idDocument: docs[0],
        licenseDocument: docs[1],
        vehicleRegistrationDocument: docs[2],
        approvalStatus: d.approved ? "approved" : "pending",
        approvedAt: d.approved ? daysAgo(80 - i * 4) : null,
        isAvailable: d.isAvailable,
        lastLatitude: d.approved ? d.lat : null,
        lastLongitude: d.approved ? d.lng : null,
        lastLocationAt: d.approved ? minutesAgo(d.locationMinutesAgo) : null,
        createdAt: d.approved ? daysAgo(82 - i * 4) : hoursAgo(5),
      },
    });
    drivers.set(d.key, { id: created.id, lat: d.lat, lng: d.lng, isAvailable: d.isAvailable && d.approved });
    if (d.approved) {
      await prisma.driverLocation.createMany({
        data: [...d.trail.map(([min, lat, lng]) => ({ driverId: created.id, latitude: lat, longitude: lng, recordedAt: minutesAgo(min) })), { driverId: created.id, latitude: d.lat, longitude: d.lng, recordedAt: minutesAgo(d.locationMinutesAgo) }],
      });
    }
  }

  if (WITH_HISTORY) {
  // ---- package purchases (D2 I.6)
  const packages = await prisma.package.findMany({ include: { cook: { select: { slug: true } } } });
  const pkg = (slug: string, name: string) => {
    const p = packages.find((x) => x.cook.slug === slug && x.name === name);
    if (!p) throw new Error(`unknown package ${name} of ${slug}`);
    return { id: p.id, price: Number(p.price), mealsCount: p.mealsCount, validityDays: p.validityDays };
  };

  interface PurchaseSpec { customer: string; cook: string; pkg: string; fulfillment: "delivery" | "pickup"; purchasedDaysAgo: number; used: number; status: "active" | "completed" | "expired"; card: [string, string]; creditedAt: Date | null; expiryWarnedAt?: Date | null }
  async function createPurchase(s: PurchaseSpec) {
    const c = customer(s.customer);
    const k = cook(s.cook);
    const p = pkg(s.cook, s.pkg);
    const purchasedAt = at(s.purchasedDaysAgo, "10:30");
    const address = s.fulfillment === "delivery" ? c.defaultAddress : null;
    const distanceKm = address ? round2(haversineKm({ lat: address.lat, lng: address.lng }, { lat: k.lat, lng: k.lng })) : null;
    const feePerDelivery = address ? deliveryFeeFromSettings(distanceKm ?? 0, settings) : 0;
    const deliveryAmountPrepaid = round2(feePerDelivery * p.mealsCount);
    const commissionAmount = pct(p.price, COMMISSION_RATE);
    const purchase = await prisma.packagePurchase.create({
      data: {
        packageId: p.id,
        customerId: c.id,
        addressId: address?.id ?? null,
        fulfillmentType: s.fulfillment,
        purchasedAt,
        expiresAt: toDbDate(expiryDate(dayStr(s.purchasedDaysAgo), p.validityDays)),
        totalMeals: p.mealsCount,
        remainingMeals: p.mealsCount - s.used,
        mealsAmount: p.price,
        deliveryFeePerDelivery: feePerDelivery,
        deliveryAmountPrepaid,
        totalPaid: round2(p.price + deliveryAmountPrepaid),
        commissionRate: COMMISSION_RATE,
        commissionAmount,
        distanceKm,
        status: s.status,
        cookCreditedAt: s.creditedAt,
        expiryWarnedAt: s.expiryWarnedAt ?? null,
        payment: {
          create: { amount: round2(p.price + deliveryAmountPrepaid), method: "card", cardType: s.card[0], cardLast4: s.card[1], status: "paid", paidAt: plusMinutes(purchasedAt, 1), gatewayReference: `mock_pay_pkg_${s.customer}_${s.purchasedDaysAgo}`, createdAt: purchasedAt },
        },
      },
    });
    if (s.creditedAt) {
      await prisma.walletTransaction.create({
        data: { cookId: k.id, type: "package_credit", amount: packageCreditAmount(p.price, commissionAmount), purchaseId: purchase.id, description: `صافي باقة «${s.pkg}» (الشراء #${purchase.id}) بعد عمولة المنصة`, createdAt: s.creditedAt },
      });
    }
    return { id: purchase.id, feePerDelivery };
  }

  // Ahmed's active lunch package with Mazaq Khatoon (D3 calendar screen: 7 meals left of 10).
  // cookCreditedAt = acceptance of the first booking: the evening before the first
  // booked day for auto-accept cooks, the morning of that day for the others.
  const p1 = await createPurchase({ customer: "ahmed", cook: "mazaq-khatoon", pkg: "باقة الغداء", fulfillment: "delivery", purchasedDaysAgo: 6, used: 3, status: "active", card: ["mada", "4417"], creditedAt: at(6, "18:01") });
  const p2 = await createPurchase({ customer: "noura", cook: "kabsat-albayt", pkg: "باقة الأسبوع", fulfillment: "pickup", purchasedDaysAgo: 3, used: 1, status: "active", card: ["visa", "7315"], creditedAt: at(3, "18:01") });
  const p3 = await createPurchase({ customer: "reem", cook: "masoub-aseel", pkg: "باقة الفطور", fulfillment: "pickup", purchasedDaysAgo: 40, used: 8, status: "completed", card: ["visa", "6140"], creditedAt: at(40, "18:01") });
  const p4 = await createPurchase({ customer: "sultan", cook: "hijaziyat-alomda", pkg: "باقة الشهر", fulfillment: "delivery", purchasedDaysAgo: 75, used: 3, status: "expired", card: ["mada", "5208"], creditedAt: at(72, "08:30"), expiryWarnedAt: at(18, "00:10") });

  // ---- orders, oldest first so the ids follow the time line
  const specs: OrderSpec[] = [];
  const W_LUNCH = WINDOWS[1];
  const W_DINNER = WINDOWS[2];
  const W_BREAKFAST = WINDOWS[0];

  function deliveredTimes(placedAt: Date, fulfillment: "delivery" | "pickup") {
    return {
      acceptedAt: plusMinutes(placedAt, 4),
      readyAt: plusMinutes(placedAt, 35),
      pickedUpAt: fulfillment === "delivery" ? plusMinutes(placedAt, 45) : undefined,
      deliveredAt: plusMinutes(placedAt, fulfillment === "delivery" ? 65 : 50),
    };
  }
  function scheduledTimes(date: string, w: DeliveryWindow, fulfillment: "delivery" | "pickup", autoAccept: boolean) {
    const placed = new Date(atDate(date, "18:00").getTime() - 24 * 3_600_000); // the evening before
    return {
      placedAt: placed,
      acceptedAt: autoAccept ? plusMinutes(placed, 1) : atDate(date, "08:30"),
      readyAt: atDate(date, shiftHhmm(w.start, -20)),
      pickedUpAt: fulfillment === "delivery" ? atDate(date, shiftHhmm(w.start, -10)) : undefined,
      deliveredAt: atDate(date, shiftHhmm(w.start, 25)),
    };
  }

  // Package orders of the expired and completed purchases (old), then the month of deliveries.
  specs.push({ customer: "sultan", cook: "hijaziyat-alomda", type: "package", purchaseId: p4.id, packageFee: p4.feePerDelivery, fulfillment: "delivery", items: [["سليق", 1]], status: "delivered", driver: "majed", scheduledDate: dayStr(72), window: W_LUNCH, ...scheduledTimes(dayStr(72), W_LUNCH, "delivery", false) });
  specs.push({ customer: "sultan", cook: "hijaziyat-alomda", type: "package", purchaseId: p4.id, packageFee: p4.feePerDelivery, fulfillment: "delivery", items: [["كبسة دجاج", 1]], status: "delivered", driver: "khalid", scheduledDate: dayStr(68), window: W_LUNCH, ...scheduledTimes(dayStr(68), W_LUNCH, "delivery", false), rating: { cook: 4, driver: 5 } });
  specs.push({ customer: "sultan", cook: "hijaziyat-alomda", type: "package", purchaseId: p4.id, packageFee: p4.feePerDelivery, fulfillment: "delivery", items: [["سليق", 1]], status: "delivered", driver: "saad", scheduledDate: dayStr(61), window: W_LUNCH, ...scheduledTimes(dayStr(61), W_LUNCH, "delivery", false) });
  for (const dBack of [39, 36, 33, 30, 27, 24, 21, 18]) {
    specs.push({ customer: "reem", cook: "masoub-aseel", type: "package", purchaseId: p3.id, fulfillment: "pickup", items: [["معصوب", 1]], status: "delivered", scheduledDate: dayStr(dBack), window: W_BREAKFAST, ...scheduledTimes(dayStr(dBack), W_BREAKFAST, "pickup", true), rating: dBack === 30 ? { cook: 5, cookComment: "معصوب أصيل فعلاً." } : undefined });
  }

  for (const d of DELIVERED) {
    const k = cook(d.cook);
    if (d.scheduled) {
      const date = d.scheduled.date ?? (d.scheduled.weekday !== undefined ? lastWeekday(d.scheduled.weekday, 3) : dayStr(d.d ?? 17));
      const w = WINDOWS[d.scheduled.window];
      specs.push({ customer: d.customer, cook: d.cook, type: "scheduled", fulfillment: d.fulfillment, items: d.items, pay: d.pay, card: d.card, status: "delivered", driver: d.driver, scheduledDate: date, window: w, notes: d.notes, rating: d.rating, ...scheduledTimes(date, w, d.fulfillment, k.autoAccept) });
    } else {
      // Never place a past order on a weekday the kitchen does not work.
      let dBack = d.d ?? 0;
      while (d.ago === undefined && k.closedWeekdays.includes(weekdayOf(dayStr(dBack)))) dBack++;
      const placedAt = d.ago !== undefined ? minutesAgo(d.ago) : at(dBack, d.t!);
      specs.push({ customer: d.customer, cook: d.cook, type: "instant", fulfillment: d.fulfillment, items: d.items, pay: d.pay, card: d.card, status: "delivered", driver: d.driver, notes: d.notes, rating: d.rating, placedAt, ...deliveredTimes(placedAt, d.fulfillment) });
    }
  }

  // Ahmed's lunch package: two delivered bookings and one booked day ahead (D3 calendar).
  specs.push({ customer: "ahmed", cook: "mazaq-khatoon", type: "package", purchaseId: p1.id, packageFee: p1.feePerDelivery, fulfillment: "delivery", items: [["كبسة دجاج", 1]], status: "delivered", driver: "khalid", scheduledDate: dayStr(5), window: W_LUNCH, ...scheduledTimes(dayStr(5), W_LUNCH, "delivery", true), rating: { cook: 5, cookComment: "الكبسة لذيذة والكمية ممتازة.", driver: 5 } });
  specs.push({ customer: "ahmed", cook: "mazaq-khatoon", type: "package", purchaseId: p1.id, packageFee: p1.feePerDelivery, fulfillment: "delivery", items: [["جريش باللبن", 1]], status: "delivered", driver: "fahad", scheduledDate: dayStr(2), window: W_LUNCH, ...scheduledTimes(dayStr(2), W_LUNCH, "delivery", true), rating: { cook: 4, cookComment: "الجريش ممتاز.", driver: 4 } });
  // Noura's weekly package: one meal collected.
  specs.push({ customer: "noura", cook: "kabsat-albayt", type: "package", purchaseId: p2.id, fulfillment: "pickup", items: [["كبسة لحم", 1]], status: "delivered", scheduledDate: dayStr(2), window: W_LUNCH, ...scheduledTimes(dayStr(2), W_LUNCH, "pickup", true), rating: { cook: 5 } });

  // Rejected and cancelled orders.
  specs.push({ customer: "reem", cook: "zawq-hanan", type: "instant", fulfillment: "delivery", items: [["مشاوي", 1], ["سمبوسة", 1]], pay: "card", card: ["visa", "6140"], status: "rejected", placedAt: at(9, "19:05"), cancelledAt: at(9, "19:20"), cancelReason: "الأسرة ممتلئة اليوم ولا تستطيع تحضير طلبات إضافية." });
  specs.push({ customer: "sultan", cook: "areekat-aldeera", type: "instant", fulfillment: "pickup", items: [["كبسة دجاج", 2]], pay: "cash", status: "rejected", placedAt: at(4, "12:50"), cancelledAt: at(4, "13:02"), cancelReason: "نفد الدجاج لهذا اليوم." });
  specs.push({ customer: "noura", cook: "masoub-aseel", type: "instant", fulfillment: "pickup", items: [["معصوب", 2]], pay: "cash", status: "cancelled", placedAt: at(12, "08:40"), cancelledAt: at(12, "08:47"), cancelReason: "تغيّرت خططي هذا الصباح." });
  specs.push({ customer: "abdullah", cook: "qutoof-wa-hala", type: "instant", fulfillment: "delivery", items: [["لقيمات", 2], ["سمبوسة", 1]], pay: "card", card: ["visa", "9931"], status: "cancelled", placedAt: at(2, "13:20"), cancelledAt: at(2, "13:26"), cancelReason: "طلبت بالخطأ من عنوان قديم." });

  const created: { spec: OrderSpec; id: number; paymentId: number | null; totalAmount: number; items: { id?: number; name: string; lineTotal: number }[] }[] = [];
  for (const spec of specs.sort((a, b) => a.placedAt.getTime() - b.placedAt.getTime())) {
    const r = await createOrder(spec);
    created.push({ spec, id: r.id, paymentId: r.paymentId, totalAmount: r.totalAmount, items: r.items });
  }
  const find = (pred: (s: OrderSpec) => boolean) => {
    const f = created.find((x) => pred(x.spec));
    if (!f) throw new Error("seed order not found");
    return f;
  };

  // ---- today's live orders (ids come last so they look the newest)
  // Scheduled for tomorrow: two Mazaq Khatoon lunch deliveries claimed one by one by Khalid (no
  // trips in ERD v2), and one Kabsat Albayt dinner still unclaimed.
  const tomorrow = dayFromNow(1);
  await createOrder({ customer: "noura", cook: "mazaq-khatoon", type: "scheduled", fulfillment: "delivery", items: [["كبسة دجاج", 2], ["فتوش", 1]], pay: "card", card: ["mada", "7315"], status: "preparing", placedAt: minutesAgo(180), acceptedAt: minutesAgo(179), driver: "khalid", scheduledDate: tomorrow, window: W_LUNCH });
  await createOrder({ customer: "reem", cook: "mazaq-khatoon", type: "scheduled", fulfillment: "delivery", items: [["دجاج مشوي", 1], ["جريش باللبن", 1]], pay: "cash", status: "preparing", placedAt: minutesAgo(150), acceptedAt: minutesAgo(149), driver: "khalid", scheduledDate: tomorrow, window: W_LUNCH, notes: "بدون بصل" });
  await createOrder({ customer: "abdullah", cook: "kabsat-albayt", type: "scheduled", fulfillment: "delivery", items: [["كبسة لحم", 1], ["كنافة", 1]], pay: "card", card: ["visa", "9931"], status: "preparing", placedAt: minutesAgo(120), acceptedAt: minutesAgo(119), scheduledDate: tomorrow, window: W_DINNER });

  // Ahmed's booked package day ahead (next Sunday or Thursday: مندي لحم days), accepted by the cook.
  const bookedDay = nextWeekday([0, 4], 2);
  await createOrder({ customer: "ahmed", cook: "mazaq-khatoon", type: "package", purchaseId: p1.id, packageFee: p1.feePerDelivery, fulfillment: "delivery", items: [["مندي لحم", 1]], status: "preparing", placedAt: minutesAgo(50), acceptedAt: minutesAgo(49), scheduledDate: bookedDay, window: W_LUNCH, notes: "أقل حرارة لو سمحتم، وبدون زبيب." });

  // On the way (D3 screens 4-5 / 4-6): Kabsat Albayt -> Ahmed, driver Khalid, PIN 4821, 95.00 SAR.
  const onTheWay = await createOrder({ customer: "ahmed", cook: "kabsat-albayt", type: "instant", fulfillment: "delivery", items: [["كبسة دجاج", 2], ["فتوش", 1]], pay: "card", card: ["visa", "4417"], status: "on_the_way", placedAt: minutesAgo(45), acceptedAt: minutesAgo(44), readyAt: minutesAgo(12), pickedUpAt: minutesAgo(8), driver: "khalid", pin: "4821", dispatchState: "assigned", dispatchCycles: 1, notes: "أقل حرارة لو سمحتم، وبدون زبيب." });
  const onTheWay2 = await createOrder({ customer: "noura", cook: "kabsa-hasawiya", type: "instant", fulfillment: "delivery", items: [["الكبسة الحساوية", 1], ["فتوش", 1]], pay: "cash", status: "on_the_way", placedAt: minutesAgo(52), acceptedAt: minutesAgo(48), readyAt: minutesAgo(10), pickedUpAt: minutesAgo(6), driver: "saad", dispatchState: "assigned", dispatchCycles: 1 });
  // Location rows of the two drivers on the road are linked to their orders.
  await prisma.driverLocation.updateMany({ where: { driverId: driver("khalid"), recordedAt: { gte: minutesAgo(9) } }, data: { orderId: onTheWay.id } });
  await prisma.driverLocation.updateMany({ where: { driverId: driver("saad"), recordedAt: { gte: minutesAgo(7) } }, data: { orderId: onTheWay2.id } });

  // Ready: one pickup waiting for the customer, one delivery waiting for the assigned driver.
  await createOrder({ customer: "sultan", cook: "hijaziyat-alomda", type: "instant", fulfillment: "pickup", items: [["سليق", 1], ["سمبوسة", 1]], pay: "card", card: ["mada", "5208"], status: "ready", placedAt: minutesAgo(40), acceptedAt: minutesAgo(36), readyAt: minutesAgo(5) });
  const readyDelivery = await createOrder({ customer: "abdullah", cook: "kabsat-albayt", type: "instant", fulfillment: "delivery", items: [["مندي دجاج", 1], ["جريش", 1]], pay: "cash", status: "ready", placedAt: minutesAgo(38), acceptedAt: minutesAgo(37), readyAt: minutesAgo(3), driver: "majed", dispatchState: "assigned", dispatchCycles: 1 });
  await prisma.deliveryOffer.createMany({
    data: [
      { orderId: readyDelivery.id, driverId: driver("majed"), waveNumber: 1, cycle: 1, offeredAt: minutesAgo(36), expiresAt: minutesAgo(35), response: "accepted", respondedAt: minutesAgo(35.6) },
      { orderId: readyDelivery.id, driverId: driver("khalid"), waveNumber: 1, cycle: 1, offeredAt: minutesAgo(36), expiresAt: minutesAgo(35), response: "rejected", respondedAt: minutesAgo(35.8) },
      { orderId: readyDelivery.id, driverId: driver("saad"), waveNumber: 1, cycle: 1, offeredAt: minutesAgo(36), expiresAt: minutesAgo(35), response: "expired", respondedAt: null },
    ],
  });

  // Preparing: one with a driver assigned, one waving to the nearest available drivers (D2 I.5 step 8).
  const preparingAssigned = await createOrder({ customer: "reem", cook: "kabsa-hasawiya", type: "instant", fulfillment: "delivery", items: [["مندي لحم", 1], ["جريش", 1]], pay: "cash", status: "preparing", placedAt: minutesAgo(30), acceptedAt: minutesAgo(26), driver: "fahad", dispatchState: "assigned", dispatchCycles: 1 });
  await prisma.deliveryOffer.createMany({
    data: [
      { orderId: preparingAssigned.id, driverId: driver("fahad"), waveNumber: 1, cycle: 1, offeredAt: minutesAgo(26), expiresAt: minutesAgo(25), response: "accepted", respondedAt: minutesAgo(25.5) },
      { orderId: preparingAssigned.id, driverId: driver("saad"), waveNumber: 1, cycle: 1, offeredAt: minutesAgo(26), expiresAt: minutesAgo(25), response: "expired", respondedAt: null },
      { orderId: preparingAssigned.id, driverId: driver("khalid"), waveNumber: 1, cycle: 1, offeredAt: minutesAgo(26), expiresAt: minutesAgo(25), response: "expired", respondedAt: null },
    ],
  });
  const waving = await createOrder({ customer: "noura", cook: "mazaq-khatoon", type: "instant", fulfillment: "delivery", items: [["كبسة دجاج", 1], ["دجاج مشوي", 1]], pay: "card", card: ["mada", "7315"], status: "preparing", placedAt: minutesAgo(25), acceptedAt: minutesAgo(24), dispatchState: "waving", dispatchCycles: 1 });
  const khatoon = cook("mazaq-khatoon");
  const wave = selectWave({
    pickup: { lat: khatoon.lat, lng: khatoon.lng },
    // The offer rules need the driver facts; the seeded available drivers were located minutes ago
    candidates: [...drivers.values()].filter((d) => d.isAvailable).map((d) => ({ driverId: d.id, approved: true, active: true, available: true, location: { lat: d.lat, lng: d.lng }, locationAt: new Date(), activeDeliveries: 0 })),
    alreadyOffered: new Set(),
    excluded: new Set(),
    rules: { radiusKm: num(settings, "driver_offer_radius_km"), freshnessMinutes: num(settings, "location_freshness_minutes"), maxActiveDeliveries: num(settings, "max_active_deliveries_per_driver") },
    now: new Date(),
    waveSize: WAVE_SIZE,
  });
  const offeredAt = secondsFromNow(-10);
  await prisma.deliveryOffer.createMany({
    data: wave.driverIds.map((driverId) => ({ orderId: waving.id, driverId, waveNumber: 1, cycle: 1, offeredAt, expiresAt: offerExpiry(offeredAt, OFFER_TIMEOUT_S), response: "pending" as const })),
  });

  // Pending: one card order already paid, one cash order; the older one passed the prompt delay.
  await createOrder({ customer: "ahmed", cook: "kabsa-hasawiya", type: "instant", fulfillment: "delivery", items: [["مشاوي مشكلة", 1], ["فتوش", 1]], pay: "card", card: ["visa", "4417"], status: "pending", placedAt: minutesAgo(3) });
  await createOrder({ customer: "abdullah", cook: "hijaziyat-alomda", type: "instant", fulfillment: "pickup", items: [["كبسة دجاج", 1], ["سمبوسة", 1]], pay: "cash", status: "pending", placedAt: minutesAgo(6), pendingPromptAt: minutesAgo(1) });

  // ---- refunds (created pending, approved by the administrator)
  const rejectedCard = find((s) => s.status === "rejected" && s.pay === "card");
  const cancelledCard = find((s) => s.status === "cancelled" && s.pay === "card");
  const coldFattoush = find((s) => s.status === "delivered" && s.customer === "reem" && s.cook === "mazaq-khatoon" && s.rating?.cook === 3);
  const coldItem = await prisma.orderItem.findFirstOrThrow({ where: { orderId: coldFattoush.id, meal: { name: "فتوش" } } });

  const refundOk = await prisma.refund.create({
    data: { paymentId: rejectedCard.paymentId!, amount: rejectedCard.totalAmount, reason: "رفضت الأسرة الطلب بعد الدفع بالبطاقة.", status: "succeeded", gatewayReference: "mockref_7f3a21c9", requestedAt: rejectedCard.spec.cancelledAt!, processedAt: plusMinutes(rejectedCard.spec.cancelledAt!, 130), adminId },
  });
  await prisma.payment.update({ where: { id: rejectedCard.paymentId! }, data: { status: "refunded" } });
  await prisma.refund.create({
    data: { paymentId: cancelledCard.paymentId!, amount: cancelledCard.totalAmount, reason: "ألغى العميل الطلب قبل قبول الأسرة.", status: "pending", requestedAt: cancelledCard.spec.cancelledAt!, adminId: null },
  });
  await prisma.refund.create({
    data: { paymentId: coldFattoush.paymentId!, orderItemId: coldItem.id, amount: Number(coldItem.lineTotal), reason: "وصلت باردة", status: "failed", requestedAt: plusMinutes(coldFattoush.spec.deliveredAt!, 120), processedAt: plusMinutes(coldFattoush.spec.deliveredAt!, 1500), adminId, failureReason: "gateway_declined: card no longer valid" },
  });

  // ---- payouts, compensation and a manual adjustment (D2 I.8, D3 settlement screen)
  await prisma.walletTransaction.createMany({
    data: [
      { cookId: khatoon.id, type: "payout", amount: -320, transferReference: "TRF-2026-1031-01", description: "تحويل بنكي للفترة السابقة", createdAt: at(8, "14:00"), adminId },
      { driverId: driver("khalid"), type: "payout", amount: -57.4, transferReference: "TRF-2026-1031-02", description: "تحويل بنكي للفترة السابقة", createdAt: at(8, "14:05"), adminId },
      { cookId: cook("zawq-hanan").id, type: "compensation", amount: -10, refundId: refundOk.id, orderId: rejectedCard.id, description: "تعويض العميل عن طلب مرفوض بعد الدفع", createdAt: plusMinutes(rejectedCard.spec.cancelledAt!, 135), adminId },
      { driverId: driver("fahad"), type: "adjustment", amount: 15, description: "تعويض وقود عن طلب أعيد توجيهه إلى عنوان آخر", createdAt: at(5, "16:30"), adminId },
    ],
  });

  // ---- featured placements (D2 I.11)
  const featuredPaid = await prisma.payment.create({ data: { amount: 40, method: "card", cardType: "mada", cardLast4: "2210", status: "paid", paidAt: at(5, "09:02"), gatewayReference: "mock_pay_featured_01", createdAt: at(5, "09:00") } });
  const featuredOld = await prisma.payment.create({ data: { amount: 80, method: "card", cardType: "visa", cardLast4: "8841", status: "paid", paidAt: at(30, "11:02"), gatewayReference: "mock_pay_featured_02", createdAt: at(30, "11:00") } });
  // A free ad created by the administrator: a cash payment of 0, already paid.
  const featuredFree = await prisma.payment.create({ data: { amount: 0, method: "cash", status: "paid", paidAt: at(3, "10:00"), createdAt: at(3, "10:00") } });
  const featuredPending = await prisma.payment.create({ data: { amount: 40, method: "card", status: "pending", createdAt: minutesAgo(4) } });
  await prisma.featuredSubscription.createMany({
    data: [
      { cookId: khatoon.id, startDate: toDbDate(dayStr(5)), endDate: toDbDate(dayFromNow(2)), amount: 40, status: "active", paymentId: featuredPaid.id, createdAt: at(5, "09:00") },
      { cookId: cook("kabsat-albayt").id, startDate: toDbDate(dayStr(30)), endDate: toDbDate(dayStr(16)), amount: 80, status: "expired", paymentId: featuredOld.id, createdAt: at(30, "11:00") },
      { cookId: cook("zawq-hanan").id, startDate: toDbDate(dayStr(3)), endDate: toDbDate(dayFromNow(3)), amount: 0, status: "active", paymentId: featuredFree.id, createdAt: at(3, "10:00") },
      { cookId: cook("areekat-aldeera").id, startDate: toDbDate(TODAY), endDate: toDbDate(dayFromNow(7)), amount: 40, status: "pending", paymentId: featuredPending.id, createdAt: minutesAgo(4) },
    ],
  });

  // ---- chats: customer <-> cook any time; customer <-> driver inside the order
  const ahmed = customer("ahmed");
  await prisma.message.createMany({
    data: COOK_THREAD.map(([min, sender, body, read]) => ({ customerId: ahmed.id, cookId: khatoon.id, senderRole: sender, body, sentAt: minutesAgo(min), isRead: read })),
  });
  await prisma.message.createMany({
    data: DRIVER_THREAD.map(([min, sender, body, read]) => ({ customerId: ahmed.id, driverId: driver("khalid"), orderId: onTheWay.id, senderRole: sender, body, sentAt: minutesAgo(min), isRead: read })),
  });

  // ---- average ratings
  const sideRatings = await prisma.rating.findMany({ select: { ratedSide: true, stars: true, order: { select: { cookId: true, driverId: true } } } });
  const sums = new Map<string, { sum: number; n: number }>();
  for (const r of sideRatings) {
    const key = r.ratedSide === "cook" ? `cook:${r.order.cookId}` : `driver:${r.order.driverId}`;
    const e = sums.get(key) ?? { sum: 0, n: 0 };
    e.sum += r.stars;
    e.n++;
    sums.set(key, e);
  }
  for (const [key, e] of sums) {
    const [side, id] = key.split(":");
    const avg = round2(e.sum / e.n);
    if (side === "cook") await prisma.homeCook.update({ where: { id: Number(id) }, data: { avgRating: avg } });
    else await prisma.driver.update({ where: { id: Number(id) }, data: { avgRating: avg } });
  }

  console.log(`\nLive demo: order #${onTheWay.id} is on the way (PIN 4821); order #${waving.id} is waving to ${wave.driverIds.length} drivers until ${offerExpiry(offeredAt, OFFER_TIMEOUT_S).toISOString()}; package day booked for ${bookedDay}; scheduled deliveries claimed by Khalid for ${tomorrow}.`);
  } else console.log("Clean start: accounts, kitchens, meals and packages only (no orders, payments or wallet entries).");

  // ---- summary
  const counts: Record<string, number> = {
    city: await prisma.city.count(),
    platform_setting: await prisma.platformSetting.count(),
    admin: await prisma.admin.count(),
    home_cook: await prisma.homeCook.count(),
    cook_working_hours: await prisma.cookWorkingHours.count(),
    cook_day: await prisma.cookDay.count(),
    meal: await prisma.meal.count(),
    meal_day: await prisma.mealDay.count(),
    package: await prisma.package.count(),
    package_meal: await prisma.packageMeal.count(),
    customer: await prisma.customer.count(),
    address: await prisma.address.count(),
    driver: await prisma.driver.count(),
    driver_location: await prisma.driverLocation.count(),
    package_purchase: await prisma.packagePurchase.count(),
    order: await prisma.order.count(),
    order_item: await prisma.orderItem.count(),
    payment: await prisma.payment.count(),
    refund: await prisma.refund.count(),
    wallet_transaction: await prisma.walletTransaction.count(),
    featured_subscription: await prisma.featuredSubscription.count(),
    delivery_offer: await prisma.deliveryOffer.count(),
    rating: await prisma.rating.count(),
    message: await prisma.message.count(),
  };
  const uploaded = await uploadSeedAssets();
  if (uploaded) console.log(`Uploaded ${uploaded} demo file(s) to R2`);
  console.table(Object.entries(counts).map(([table, rows]) => ({ table, rows })));
  const byStatus = await prisma.order.groupBy({ by: ["status"], _count: { _all: true } });
  console.log("Orders by status:", byStatus.map((s) => `${s.status}=${s._count._all}`).join("  "));
  console.log(`\nDemo accounts (password for every account: ${PASSWORD})`);
  console.log(`  admin     ${ADMIN.email}`);
  for (const c of COOKS) console.log(`  cook      ${c.email.padEnd(30)} ${c.kitchenName}`);
  console.log(`  cook      ${PENDING_COOK.email.padEnd(30)} ${PENDING_COOK.kitchenName} (pending approval)`);
  for (const c of CUSTOMERS) console.log(`  customer  ${c.email.padEnd(30)} ${c.firstName} ${c.lastName}`);
  for (const d of DRIVERS) console.log(`  driver    ${d.email.padEnd(30)} ${d.firstName} ${d.lastName}${d.approved ? "" : " (pending approval)"}`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
