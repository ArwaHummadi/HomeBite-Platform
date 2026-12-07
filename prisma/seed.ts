// HomeBite demo seed.
// Empties every table, then loads the demo: twelve home kitchens (ten in Jubail Industrial City, two in Dammam) with
// their customers and drivers, and about four months of finished history: delivered orders,
// completed packages, payments, wallet entries, ratings, weekly bank transfers, featured ads and a
// few chats. Nothing is left waiting: no pending, preparing or on-the-way orders, no open refunds
// and no accounts waiting for approval. Dates are relative to today, and amounts use the same
// domain functions as the services (delivery fee, commission, wallet entries), so the data obeys
// the business rules.
// Run: npx tsx prisma/seed.ts   (add --clean for the accounts and menus only)
import "dotenv/config";
import { PrismaClient, type Prisma } from "@prisma/client";
import { appEnv } from "@/server/env";
import bcrypt from "bcryptjs";
import { SETTING_DEFS, settingDefaults, num, windows as settingWindows, type DeliveryWindow } from "@/domain/settings";
import { deliveryFeeFromSettings } from "@/domain/fee";
import { transactionsForDelivery, packageCreditAmount } from "@/domain/wallet";
import { expiryDate } from "@/domain/packages";
import { haversineKm, mapsLink } from "@/lib/geo";
import { pct, round2 } from "@/lib/money";
import { addDays, hhmmToMinutes, toDbDate, weekdayOf } from "@/lib/time";
import { ADMIN, CHATS, CITIES, CITY_ID, COOKS, CUSTOMERS, DRIVERS, DRIVER_GOOD, DRIVER_WEAK, GOOD_COMMENTS, PASSWORD, SAMPLE_DOCUMENT, WEAK_COMMENTS, type CookSeed, type CustomerSeed, type DriverSeed } from "./seed/data";
import { NOW, TODAY, at, atDate, copyAsset, dayStr, demoPin, minutesAgo, plusMinutes, shiftHhmm, uploadSeedAssets } from "./seed/util";

const prisma = new PrismaClient();
const settings = settingDefaults();
const COMMISSION_RATE = num(settings, "platform_commission_rate");
const DRIVER_SHARE_RATE = num(settings, "driver_platform_share_rate");
const SEARCH_RADIUS_KM = num(settings, "customer_search_radius_km");
const DRIVER_RADIUS_KM = num(settings, "driver_offer_radius_km");
const FEATURED_WEEK = num(settings, "featured_ad_price_per_week_sar");
const WINDOWS: DeliveryWindow[] = settingWindows(settings);
const HISTORY_DAYS = 120;

// Table names in dependency-free truncate order (CASCADE handles the references anyway).
const TABLES = [
  "platform_setting", "message", "rating", "delivery_offer", "featured_subscription", "wallet_transaction",
  "refund", "payment", "order_item", "\"order\"", "package_purchase", "package_meal", "package", "meal_day", "meal", "address",
  "driver_location", "driver", "cook_day", "cook_working_hours", "home_cook", "city", "admin", "customer",
];

/**
 * `SEED_HISTORY=0` (or `--clean`) loads a clean start: the accounts, kitchens, meals, packages and
 * settings only. Without it the seed also loads the four months of finished history.
 */
const WITH_HISTORY = process.env.SEED_HISTORY !== "0" && !process.argv.includes("--clean");

// ---------------------------------------------------------------- repeatable random numbers

let state = 20261207;
function rnd(): number {
  state |= 0;
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const chance = (p: number) => rnd() < p;
function pick<T>(list: T[]): T {
  return list[Math.floor(rnd() * list.length)];
}
function weighted<T>(list: T[], weight: (x: T) => number): T {
  const total = list.reduce((s, x) => s + weight(x), 0);
  let r = rnd() * total;
  for (const x of list) {
    r -= weight(x);
    if (r <= 0) return x;
  }
  return list[list.length - 1];
}
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Stars spread around the given average: mostly 4 and 5, sometimes 3, rarely 2. */
function stars(quality: number): number {
  return Math.min(5, Math.max(2, Math.round(quality + (rnd() + rnd() - 1) * 1.4)));
}

// ---------------------------------------------------------------- rows created while seeding

interface MealRef { id: number; name: string; price: number; prep: number | null; days: number[]; weight: number }
interface PackageRef { id: number; name: string; price: number; mealsCount: number; validityDays: number; meals: MealRef[] }
interface CookRef { id: number; seed: CookSeed; meals: MealRef[]; packages: PackageRef[] }
interface AddressRef { id: number; lat: number; lng: number }
interface CustomerRef { id: number; seed: CustomerSeed; card: [string, string]; addresses: AddressRef[] }
interface DriverRef { id: number; seed: DriverSeed }

const cooks: CookRef[] = [];
const customers: CustomerRef[] = [];
const drivers: DriverRef[] = [];

const CARDS: [string, number][] = [["mada", 5], ["visa", 3], ["mastercard", 2]];

// ---------------------------------------------------------------- history plan

interface RatingPlan { cook: number; cookComment: string | null; driver: number | null; driverComment: string | null; at: Date }
interface OfferPlan { driver: DriverRef; response: "accepted" | "rejected" | "expired"; offeredAt: Date; respondedAt: Date | null }
interface PurchasePlan { id: number; pkg: PackageRef; cook: CookRef; customer: CustomerRef; address: AddressRef | null; purchasedAt: Date; expires: string; fee: number; distanceKm: number | null; creditedAt: Date }
interface OrderPlan {
  cook: CookRef;
  customer: CustomerRef;
  address: AddressRef | null;
  type: "instant" | "scheduled" | "package";
  purchase: PurchasePlan | null;
  items: { meal: MealRef; qty: number }[];
  pay: "card" | "cash" | null;
  date: string;
  window: DeliveryWindow | null;
  placedAt: Date;
  acceptedAt: Date;
  readyAt: Date;
  pickedUpAt: Date | null;
  deliveredAt: Date;
  driver: DriverRef | null;
  offers: OfferPlan[];
  fee: number;
  distanceKm: number | null;
  rating: RatingPlan | null;
}

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => haversineKm(a, b);
const cookPoint = (k: CookRef) => ({ lat: k.seed.lat, lng: k.seed.lng });

/** The customer's first address (default first) inside the kitchen's search radius. */
function addressNear(c: CustomerRef, k: CookRef): AddressRef | null {
  return c.addresses.find((a) => km(a, cookPoint(k)) <= SEARCH_RADIUS_KM) ?? null;
}
/** Drivers already working `back` days ago who wait near the kitchen. */
function driversNear(k: CookRef, back: number): DriverRef[] {
  return drivers.filter((d) => d.seed.joined > back && km(d.seed, cookPoint(k)) <= DRIVER_RADIUS_KM);
}
/** Delivery windows that fall inside the kitchen's working hours. */
function windowsOf(k: CookRef): DeliveryWindow[] {
  return WINDOWS.filter((w) => hhmmToMinutes(w.start) >= hhmmToMinutes(k.seed.open) && hhmmToMinutes(w.end) <= hhmmToMinutes(k.seed.close));
}

const load = new Map<string, number>();
const fits = (k: CookRef, date: string) => (load.get(`${k.id}|${date}`) ?? 0) < k.seed.dailyCapacity;
const take = (k: CookRef, date: string) => load.set(`${k.id}|${date}`, (load.get(`${k.id}|${date}`) ?? 0) + 1);

function ratingFor(k: CookRef, driver: DriverRef | null, deliveredAt: Date, cookShare: number, driverShare: number): RatingPlan | null {
  if (!chance(cookShare)) return null;
  const s = stars(k.seed.quality);
  const cookComment = s >= 4 ? pick([...k.seed.reviews, ...k.seed.reviews, ...GOOD_COMMENTS, null, null, null]) : pick([...WEAK_COMMENTS, null]);
  let ds: number | null = null;
  let driverComment: string | null = null;
  if (driver && chance(driverShare)) {
    ds = stars(driver.seed.quality);
    driverComment = ds >= 4 ? pick([...DRIVER_GOOD, null, null]) : pick([...DRIVER_WEAK, null]);
  }
  let ratedAt = plusMinutes(deliveredAt, int(20, 600));
  if (ratedAt > minutesAgo(5)) ratedAt = plusMinutes(deliveredAt, 10);
  return { cook: s, cookComment, driver: ds, driverComment, at: ratedAt };
}

function offersFor(k: CookRef, driver: DriverRef, back: number, offeredAt: Date): OfferPlan[] {
  const out: OfferPlan[] = [{ driver, response: "accepted", offeredAt, respondedAt: new Date(offeredAt.getTime() + int(6, 50) * 1000) }];
  const others = driversNear(k, back).filter((d) => d.id !== driver.id);
  for (const o of others.slice(0, int(0, 2))) {
    out.push(chance(0.45) ? { driver: o, response: "rejected", offeredAt, respondedAt: new Date(offeredAt.getTime() + int(5, 40) * 1000) } : { driver: o, response: "expired", offeredAt, respondedAt: null });
  }
  return out;
}

/** Package purchases, each used up before today, with their booked days. */
function planPurchases(): { purchases: PurchasePlan[]; orders: OrderPlan[] } {
  const purchases: PurchasePlan[] = [];
  const orders: OrderPlan[] = [];
  for (const k of cooks) {
    for (const p of k.packages) {
      const count = p.mealsCount >= 20 ? 2 : p.mealsCount <= 5 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const span = Math.ceil(p.mealsCount * 1.6) + 3;
          const latest = Math.min(k.seed.joined - 1, HISTORY_DAYS - 2);
          if (latest < span + 2) break;
          const back = int(span + 2, latest);
          const pool = customers.filter((c) => c.seed.joined > back && addressNear(c, k));
          if (!pool.length) continue;
          const c = weighted(pool, (x) => x.seed.weight);
          const purchaseDay = dayStr(back);
          const expires = expiryDate(purchaseDay, p.validityDays);
          const days: { date: string; meal: MealRef; back: number }[] = [];
          let d = back - 1;
          while (days.length < p.mealsCount && d >= 1) {
            const date = dayStr(d);
            if (date >= expires) break;
            const wd = weekdayOf(date);
            const choices = p.meals.filter((m) => !m.days.length || m.days.includes(wd));
            if (!k.seed.closedWeekdays.includes(wd) && choices.length && fits(k, date) && !days.some((x) => x.date === date)) {
              days.push({ date, meal: pick(choices), back: d });
              d -= p.validityDays <= 14 || p.mealsCount >= 10 ? 1 : int(1, 2);
            } else d--;
          }
          if (days.length < p.mealsCount) continue;

          const near = driversNear(k, back);
          const delivery = near.length > 0 && chance(0.6);
          const address = delivery ? addressNear(c, k) : null;
          const distanceKm = address ? round2(km(address, cookPoint(k))) : null;
          const fee = address ? deliveryFeeFromSettings(distanceKm ?? 0, settings) : 0;
          const wins = windowsOf(k);
          const window = wins.find((w) => w.start === "12:00") ?? wins[0];
          const purchasedAt = at(back, hhmm(int(9 * 60, 16 * 60)));
          const plan: PurchasePlan = { id: 0, pkg: p, cook: k, customer: c, address, purchasedAt, expires, fee, distanceKm, creditedAt: purchasedAt };
          for (const [j, day] of days.entries()) {
            take(k, day.date);
            const placedAt = atDate(addDays(day.date, -1), hhmm(int(17 * 60, 21 * 60 + 30)));
            const acceptedAt = plusMinutes(placedAt, k.seed.autoAccept ? 0.2 : int(15, 120));
            const readyAt = atDate(day.date, shiftHhmm(window.start, -int(15, 30)));
            const pickedUpAt = delivery ? plusMinutes(readyAt, int(4, 12)) : null;
            const deliveredAt = delivery ? plusMinutes(pickedUpAt!, int(12, 30)) : plusMinutes(readyAt, int(8, 40));
            const driver = delivery ? weighted(driversNear(k, day.back), (x) => x.seed.weight) : null;
            if (j === 0) plan.creditedAt = acceptedAt;
            orders.push({
              cook: k, customer: c, address, type: "package", purchase: plan, items: [{ meal: day.meal, qty: 1 }], pay: null, date: day.date, window,
              placedAt, acceptedAt, readyAt, pickedUpAt, deliveredAt, driver, offers: driver ? offersFor(k, driver, day.back, plusMinutes(readyAt, -int(15, 30))) : [],
              fee, distanceKm, rating: ratingFor(k, driver, deliveredAt, 0.5, 0.6),
            });
          }
          purchases.push(plan);
          break;
        }
      }
    }
  }
  return { purchases, orders };
}

/** Instant and scheduled orders of every day, more as the platform grows, more at the weekend. */
function planOrders(): OrderPlan[] {
  const orders: OrderPlan[] = [];
  for (let d = HISTORY_DAYS; d >= 1; d--) {
    const date = dayStr(d);
    const wd = weekdayOf(date);
    let n = Math.round(2 + 8 * (1 - d / HISTORY_DAYS)) + (wd === 4 || wd === 5 ? 2 : 0) + int(-1, 1);
    for (; n > 0; n--) {
      const open = cooks.filter((k) => k.seed.joined > d && !k.seed.closedWeekdays.includes(wd) && fits(k, date));
      if (!open.length) break;
      const k = weighted(open, (x) => x.seed.weight);
      const pool = customers.filter((c) => c.seed.joined > d && addressNear(c, k));
      if (!pool.length) continue;
      const c = weighted(pool, (x) => x.seed.weight);
      const menu = k.meals.filter((m) => !m.days.length || m.days.includes(wd));
      if (!menu.length) continue;
      const chosen = new Map<number, { meal: MealRef; qty: number }>();
      for (let i = int(1, 3); i > 0; i--) {
        const m = weighted(menu, (x) => x.weight);
        if (!chosen.has(m.id)) chosen.set(m.id, { meal: m, qty: chance(0.3) ? 2 : 1 });
      }
      const items = [...chosen.values()];
      const near = driversNear(k, d);
      const delivery = near.length > 0 && chance(0.72);
      const address = delivery ? addressNear(c, k) : null;
      const distanceKm = address ? round2(km(address, cookPoint(k))) : null;
      const fee = address ? deliveryFeeFromSettings(distanceKm ?? 0, settings) : 0;
      const wins = windowsOf(k);
      const scheduled = wins.length > 0 && chance(k.seed.scheduledShare);
      const prep = Math.max(...items.map((i) => i.meal.prep ?? 15));

      let window: DeliveryWindow | null = null;
      let placedAt: Date, acceptedAt: Date, readyAt: Date, pickedUpAt: Date | null, deliveredAt: Date;
      if (scheduled) {
        window = pick(wins);
        placedAt = atDate(addDays(date, -1), hhmm(int(16 * 60, 22 * 60)));
        acceptedAt = plusMinutes(placedAt, k.seed.autoAccept ? 0.2 : int(10, 150));
        deliveredAt = atDate(date, shiftHhmm(window.start, int(5, 100)));
        pickedUpAt = delivery ? plusMinutes(deliveredAt, -int(12, 25)) : null;
        readyAt = plusMinutes(pickedUpAt ?? deliveredAt, -int(5, 20));
      } else {
        const lo = hhmmToMinutes(k.seed.open) + 30;
        const hi = hhmmToMinutes(k.seed.close) - 60 - Math.min(prep, 60);
        const band = chance(0.5) ? [11 * 60 + 30, 14 * 60] : [18 * 60 + 30, 21 * 60 + 30];
        const from = Math.max(lo, band[0]);
        const to = Math.min(hi, band[1]);
        const minute = from <= to ? int(from, to) : int(lo, Math.max(lo, hi));
        placedAt = atDate(date, hhmm(minute));
        acceptedAt = plusMinutes(placedAt, k.seed.autoAccept ? 0.2 : int(3, 12));
        readyAt = plusMinutes(acceptedAt, prep + int(-5, 10));
        pickedUpAt = delivery ? plusMinutes(readyAt, int(4, 14)) : null;
        deliveredAt = delivery ? plusMinutes(pickedUpAt!, int(10, 30)) : plusMinutes(readyAt, int(5, 25));
      }
      if (deliveredAt > minutesAgo(15)) continue;
      take(k, date);
      const driver = delivery ? weighted(near, (x) => x.seed.weight) : null;
      const offeredAt = scheduled ? new Date(Math.max(acceptedAt.getTime(), plusMinutes(readyAt, -int(15, 30)).getTime())) : plusMinutes(acceptedAt, 1);
      orders.push({
        cook: k, customer: c, address, type: scheduled ? "scheduled" : "instant", purchase: null, items, pay: chance(0.62) ? "card" : "cash", date, window,
        placedAt, acceptedAt, readyAt, pickedUpAt, deliveredAt, driver, offers: driver ? offersFor(k, driver, d, offeredAt) : [],
        fee, distanceKm, rating: ratingFor(k, driver, deliveredAt, 0.66, 0.8),
      });
    }
  }
  return orders;
}

// ---------------------------------------------------------------- main

async function main() {
  // The demo seed empties every table, so it never runs against a production site
  if (appEnv() === "production") throw new Error("The demo seed does not run with APP_ENV=production (it deletes every table first).");
  console.log(`Seeding HomeBite demo data (today ${TODAY})`);
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`);

  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  // ---- cities and settings
  await prisma.city.createMany({ data: CITIES.map(([nameAr, nameEn]) => ({ nameAr, nameEn })) });
  await prisma.platformSetting.createMany({ data: SETTING_DEFS.map((d) => ({ key: d.key, value: d.default, description: d.description.en })) });

  // ---- administrator
  const admin = await prisma.admin.create({ data: { ...ADMIN, passwordHash, preferredLanguage: "ar", createdAt: at(HISTORY_DAYS + 10, "09:00") } });

  // ---- kitchens, working hours, meals, packages
  for (const c of COOKS) {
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
        logo: copyAsset(`logos/${c.slug}.jpg`, `public/logos/${c.slug}.jpg`),
        cityId: CITY_ID[c.city],
        district: c.district,
        latitude: c.lat,
        longitude: c.lng,
        mapsLink: mapsLink({ lat: c.lat, lng: c.lng }),
        permitDocument: copyAsset(SAMPLE_DOCUMENT, `private/documents/cooks/${c.slug}-permit.jpg`),
        approvalStatus: "approved",
        approvedAt: at(c.joined, "10:15"),
        dailyCapacity: c.dailyCapacity,
        autoAccept: c.autoAccept,
        isOpenNow: true,
        packageChangeHours: c.packageChangeHours,
        notificationsSeenAt: NOW,
        createdAt: at(c.joined + 2, "16:40"),
        workingHours: {
          create: [0, 1, 2, 3, 4, 5, 6].filter((w) => !c.closedWeekdays.includes(w)).map((weekday) => ({ weekday, openTime: c.open, closeTime: c.close })),
        },
      },
    });
    const meals: MealRef[] = [];
    for (const [j, m] of c.meals.entries()) {
      const row = await prisma.meal.create({
        data: {
          cookId: created.id,
          name: m.name,
          description: m.description,
          category: m.category,
          price: m.price,
          image: copyAsset(`meals/${m.photo}.jpg`, `public/meals/${m.photo}.jpg`),
          prepTimeMinutes: m.prep,
          allergens: m.allergens,
          isActive: true,
          isAvailableToday: true,
          days: m.weekdays ? { create: m.weekdays.map((weekday) => ({ weekday })) } : undefined,
        },
      });
      meals.push({ id: row.id, name: m.name, price: m.price, prep: m.prep, days: m.weekdays ?? [], weight: [9, 7, 5, 4, 3][j] ?? 3 });
    }
    const packages: PackageRef[] = [];
    for (const p of c.packages) {
      const row = await prisma.package.create({
        data: {
          cookId: created.id,
          name: p.name,
          description: p.description,
          mealsCount: p.mealsCount,
          price: p.price,
          validityDays: p.validityDays,
          meals: { create: p.meals.map(([name, quantity]) => ({ mealId: meals.find((m) => m.name === name)!.id, quantity })) },
        },
      });
      packages.push({ id: row.id, name: p.name, price: p.price, mealsCount: p.mealsCount, validityDays: p.validityDays, meals: p.meals.map(([name]) => meals.find((m) => m.name === name)!) });
    }
    cooks.push({ id: created.id, seed: c, meals, packages });
  }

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
        notificationsSeenAt: NOW,
        createdAt: at(c.joined, hhmm(9 * 60 + ((i * 97) % 720))),
        addresses: {
          create: c.addresses.map((a) => ({
            label: a.label,
            cityId: CITY_ID[c.city],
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
    const addresses = [...created.addresses].sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).map((a) => ({ id: a.id, lat: Number(a.latitude), lng: Number(a.longitude) }));
    customers.push({ id: created.id, seed: c, card: [weighted(CARDS, (x) => x[1])[0], String(1000 + ((i * 2671 + 913) % 9000))], addresses });
  }

  // ---- drivers, documents and last known position
  for (const d of DRIVERS) {
    const docs = ["id", "license", "registration"].map((kind) => copyAsset(SAMPLE_DOCUMENT, `private/documents/drivers/${d.key}-${kind}.jpg`));
    const seenAt = minutesAgo(int(1, 6));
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
        approvalStatus: "approved",
        approvedAt: at(d.joined, "11:00"),
        isAvailable: d.isAvailable,
        lastLatitude: d.lat,
        lastLongitude: d.lng,
        lastLocationAt: seenAt,
        notificationsSeenAt: NOW,
        createdAt: at(d.joined + 1, "20:10"),
      },
    });
    await prisma.driverLocation.create({ data: { driverId: created.id, latitude: d.lat, longitude: d.lng, recordedAt: seenAt } });
    drivers.push({ id: created.id, seed: d });
  }

  if (WITH_HISTORY) await loadHistory(admin.id);
  else console.log("Clean start: accounts, kitchens, meals and packages only (no orders, payments or wallet entries).");

  // ---- summary
  const counts: Record<string, number> = {
    city: await prisma.city.count(),
    platform_setting: await prisma.platformSetting.count(),
    admin: await prisma.admin.count(),
    home_cook: await prisma.homeCook.count(),
    meal: await prisma.meal.count(),
    package: await prisma.package.count(),
    customer: await prisma.customer.count(),
    address: await prisma.address.count(),
    driver: await prisma.driver.count(),
    package_purchase: await prisma.packagePurchase.count(),
    order: await prisma.order.count(),
    order_item: await prisma.orderItem.count(),
    payment: await prisma.payment.count(),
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
  for (const c of COOKS) console.log(`  cook      ${c.email.padEnd(30)} ${c.kitchenName} (${c.city})`);
  for (const c of CUSTOMERS) console.log(`  customer  ${c.email.padEnd(30)} ${c.firstName} ${c.lastName} (${c.city})`);
  for (const d of DRIVERS) console.log(`  driver    ${d.email.padEnd(30)} ${d.firstName} ${d.lastName} (${d.city})`);
}

async function loadHistory(adminId: number) {
  const pkg = planPurchases();
  const orders = [...pkg.orders, ...planOrders()].sort((a, b) => a.placedAt.getTime() - b.placedAt.getTime());
  /** every wallet entry, kept to work out the balance at each weekly transfer */
  const ledger: { party: "cook" | "driver"; id: number; amount: number; at: Date }[] = [];

  // ---- package purchases, oldest first so the numbers follow the time line
  for (const p of pkg.purchases.sort((a, b) => a.purchasedAt.getTime() - b.purchasedAt.getTime())) {
    const prepaid = round2(p.fee * p.pkg.mealsCount);
    const commission = pct(p.pkg.price, COMMISSION_RATE);
    const row = await prisma.packagePurchase.create({
      data: {
        packageId: p.pkg.id,
        customerId: p.customer.id,
        addressId: p.address?.id ?? null,
        fulfillmentType: p.address ? "delivery" : "pickup",
        purchasedAt: p.purchasedAt,
        expiresAt: toDbDate(p.expires),
        totalMeals: p.pkg.mealsCount,
        remainingMeals: 0,
        mealsAmount: p.pkg.price,
        deliveryFeePerDelivery: p.fee,
        deliveryAmountPrepaid: prepaid,
        totalPaid: round2(p.pkg.price + prepaid),
        commissionRate: COMMISSION_RATE,
        commissionAmount: commission,
        distanceKm: p.distanceKm,
        status: "completed",
        cookCreditedAt: p.creditedAt,
        payment: {
          create: { amount: round2(p.pkg.price + prepaid), method: "card", cardType: p.customer.card[0], cardLast4: p.customer.card[1], status: "paid", paidAt: plusMinutes(p.purchasedAt, 1), createdAt: p.purchasedAt },
        },
      },
    });
    p.id = row.id;
    await prisma.payment.updateMany({ where: { purchaseId: row.id }, data: { gatewayReference: `mock_pay_pkg_${String(row.id).padStart(4, "0")}` } });
    const credit = packageCreditAmount(p.pkg.price, commission);
    await prisma.walletTransaction.create({ data: { cookId: p.cook.id, type: "package_credit", amount: credit, purchaseId: row.id, description: `package purchase #${row.id}`, createdAt: p.creditedAt } });
    ledger.push({ party: "cook", id: p.cook.id, amount: credit, at: p.creditedAt });
  }

  // ---- orders, oldest first
  for (const [n, o] of orders.entries()) {
    const lines = o.items.map((i) => ({ mealId: i.meal.id, quantity: i.qty, unitPrice: i.meal.price, lineTotal: round2(i.meal.price * i.qty) }));
    const subtotal = round2(lines.reduce((s, l) => s + l.lineTotal, 0));
    const isPackage = o.type === "package";
    // A package order is prepaid: its fee was frozen in the purchase and it has no commission of its own.
    const commissionRate = isPackage ? 0 : COMMISSION_RATE;
    const commissionAmount = isPackage ? 0 : pct(subtotal, COMMISSION_RATE);
    const totalAmount = round2(subtotal + o.fee);
    const cash = o.pay === "cash";
    const order = await prisma.order.create({
      data: {
        customerId: o.customer.id,
        cookId: o.cook.id,
        orderType: o.type,
        purchaseId: o.purchase?.id ?? null,
        fulfillmentType: o.address ? "delivery" : "pickup",
        addressId: o.address?.id ?? null,
        scheduledDate: o.window ? toDbDate(o.date) : null,
        windowStart: o.window?.start ?? null,
        windowEnd: o.window?.end ?? null,
        status: "delivered",
        subtotal,
        deliveryFee: o.fee,
        commissionRate,
        commissionAmount,
        totalAmount,
        distanceKm: o.distanceKm,
        deliveryPin: demoPin(n + 1),
        cashCollected: cash ? totalAmount : null,
        driverId: o.driver?.id ?? null,
        placedAt: o.placedAt,
        acceptedAt: o.acceptedAt,
        readyAt: o.readyAt,
        pickedUpAt: o.pickedUpAt,
        deliveredAt: o.deliveredAt,
        dispatchState: o.driver ? "assigned" : null,
        dispatchCycles: o.driver ? 1 : 0,
        items: { create: lines },
      },
    });
    if (o.pay) {
      await prisma.payment.create({
        data: {
          orderId: order.id,
          amount: totalAmount,
          method: o.pay,
          cardType: cash ? null : o.customer.card[0],
          cardLast4: cash ? null : o.customer.card[1],
          status: "paid",
          paidAt: cash ? o.deliveredAt : plusMinutes(o.placedAt, 1),
          gatewayReference: cash ? null : `mock_pay_${String(order.id).padStart(6, "0")}`,
          createdAt: o.placedAt,
        },
      });
    }
    // Wallet entries exactly as the delivery service records them.
    const drafts = transactionsForDelivery({
      orderType: o.type,
      fulfillmentType: o.address ? "delivery" : "pickup",
      paymentMethod: o.pay ?? "card",
      subtotal,
      commissionAmount,
      deliveryFee: o.fee,
      cashCollected: cash ? totalAmount : 0,
      driverShareRate: DRIVER_SHARE_RATE,
      hasDriver: !!o.driver,
    });
    if (drafts.length) {
      await prisma.walletTransaction.createMany({
        data: drafts.map((t) => ({ cookId: t.party === "cook" ? o.cook.id : null, driverId: t.party === "driver" ? o.driver!.id : null, type: t.type, amount: t.amount, orderId: order.id, description: `order #${order.id}`, createdAt: o.deliveredAt })),
      });
      for (const t of drafts) ledger.push({ party: t.party, id: t.party === "cook" ? o.cook.id : o.driver!.id, amount: t.amount, at: o.deliveredAt });
    }
    if (o.offers.length) {
      await prisma.deliveryOffer.createMany({
        data: o.offers.map((f) => ({ orderId: order.id, driverId: f.driver.id, waveNumber: 1, cycle: 1, offeredAt: f.offeredAt, expiresAt: plusMinutes(f.offeredAt, 1), response: f.response, respondedAt: f.respondedAt })),
      });
    }
    if (o.rating) {
      const r = o.rating;
      const rows: Prisma.RatingCreateManyInput[] = [{ orderId: order.id, ratedSide: "cook", stars: r.cook, comment: r.cookComment, createdAt: r.at }];
      if (r.driver) rows.push({ orderId: order.id, ratedSide: "driver", stars: r.driver, comment: r.driverComment, createdAt: r.at });
      await prisma.rating.createMany({ data: rows });
    }
  }

  // ---- featured ads: older ones that ended, and three running now (all paid)
  let featured = 0;
  const adCook = new Set<number>();
  async function addAd(k: CookRef, start: number, weeks: number, status: "active" | "expired") {
    const createdAt = at(start, hhmm(int(9 * 60, 20 * 60)));
    const amount = round2(FEATURED_WEEK * weeks);
    const payment = await prisma.payment.create({ data: { amount, method: "card", cardType: pick(["mada", "visa"]), cardLast4: String(int(1000, 9999)), status: "paid", paidAt: plusMinutes(createdAt, 2), gatewayReference: `mock_pay_featured_${String(++featured).padStart(2, "0")}`, createdAt } });
    await prisma.featuredSubscription.create({ data: { cookId: k.id, startDate: toDbDate(dayStr(start)), endDate: toDbDate(addDays(dayStr(start), weeks * 7)), amount, status, paymentId: payment.id, createdAt } });
  }
  for (let i = 0; i < 10; i++) {
    const k = weighted(cooks, (x) => x.seed.weight);
    const weeks = pick([1, 1, 2]);
    const latest = Math.min(k.seed.joined - 2, HISTORY_DAYS - 10);
    if (latest < weeks * 7 + 4) continue;
    await addAd(k, int(weeks * 7 + 4, latest), weeks, "expired");
  }
  while (adCook.size < 3) {
    const k = weighted(cooks, (x) => x.seed.weight);
    if (adCook.has(k.id)) continue;
    adCook.add(k.id);
    await addAd(k, int(1, 5), 1, "active");
  }

  // ---- weekly settlement every Sunday: the balance of that moment is paid out by bank transfer,
  // and a driver holding more customer cash than earned hands it over (an administrator adjustment)
  const payouts: Prisma.WalletTransactionCreateManyInput[] = [];
  for (let d = HISTORY_DAYS; d >= 2; d--) {
    const day = dayStr(d);
    if (weekdayOf(day) !== 0) continue;
    const when = at(d, "10:00");
    let seq = 1;
    for (const party of ["cook", "driver"] as const) {
      for (const ref of party === "cook" ? cooks : drivers) {
        const bal = round2(ledger.filter((e) => e.party === party && e.id === ref.id && e.at < when).reduce((s, e) => s + e.amount, 0));
        if (bal <= -30) {
          payouts.push({ cookId: party === "cook" ? ref.id : null, driverId: party === "driver" ? ref.id : null, type: "adjustment", amount: -bal, description: "تسليم النقد المُحصَّل من العملاء", createdAt: when, adminId });
          ledger.push({ party, id: ref.id, amount: -bal, at: when });
          continue;
        }
        if (bal < (party === "cook" ? 50 : 30)) continue;
        const transfer = `TRF-${day.split("-").join("")}-${String(seq++).padStart(2, "0")}`;
        payouts.push({ cookId: party === "cook" ? ref.id : null, driverId: party === "driver" ? ref.id : null, type: "payout", amount: -bal, transferReference: transfer, description: `payout ${transfer}`, createdAt: when, adminId });
        ledger.push({ party, id: ref.id, amount: -bal, at: when });
      }
    }
  }
  await prisma.walletTransaction.createMany({ data: payouts });

  // ---- a few chats between customers and kitchens, all read
  const chatRows: Prisma.MessageCreateManyInput[] = [];
  for (let i = 0; i < 14; i++) {
    const k = pick(cooks);
    const back = int(2, 70);
    const pool = customers.filter((c) => c.seed.joined > back && addressNear(c, k));
    if (!pool.length || k.seed.joined <= back) continue;
    const c = pick(pool);
    const start = at(back, hhmm(int(10 * 60, 20 * 60)));
    pick(CHATS).forEach(([sender, body], j) => chatRows.push({ customerId: c.id, cookId: k.id, senderRole: sender, body, sentAt: plusMinutes(start, j * int(3, 9)), isRead: true }));
  }
  await prisma.message.createMany({ data: chatRows });

  // ---- average ratings stored on the kitchen and the driver
  await prisma.$executeRawUnsafe(`UPDATE home_cook c SET avg_rating = COALESCE((SELECT ROUND(AVG(r.stars), 2) FROM rating r JOIN "order" o ON o.order_id = r.order_id WHERE r.rated_side = 'cook' AND o.cook_id = c.cook_id), 0)`);
  await prisma.$executeRawUnsafe(`UPDATE driver d SET avg_rating = COALESCE((SELECT ROUND(AVG(r.stars), 2) FROM rating r JOIN "order" o ON o.order_id = r.order_id WHERE r.rated_side = 'driver' AND o.driver_id = d.driver_id), 0)`);

  console.log(`History: ${orders.length} delivered orders, ${pkg.purchases.length} completed packages, ${featured} featured ads, ${payouts.length} settlement entries.`);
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
