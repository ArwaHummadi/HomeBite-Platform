// Customer browsing (D2 I.3 search radius, I.5 steps 1-2): approved kitchens
// within the radius of the chosen position, featured first, then nearest or best rated; and the
// kitchen page with menu, packages and ratings.
import { getSettings } from "@/server/settings";
import { fileUrl } from "@/server/providers/storage";
import { num } from "@/domain/settings";
import { allergyMatches, parseKeys } from "@/domain/lists";
import { haversineKm, roundKm, type LatLng } from "@/lib/geo";
import { round2, toNumber } from "@/lib/money";
import { riyadhDateString } from "@/lib/time";
import { ServiceError } from "./errors";
import { activeFeaturedCookIds } from "./featured";
import { bookableSlotsFor, cookOpenNow, mealAvailableToday, nextOpeningFor, portionsLeftOn } from "./quotes";
import type { OrderSlot } from "@/domain/opening";
import { prisma } from "./shared";
import { listCities, type CityRow } from "./cities";

export interface CookCard {
  id: number;
  slug: string;
  kitchenName: string;
  bio: string;
  district: string;
  cityName: { ar: string; en: string };
  logoUrl: string | null;
  distanceKm: number;
  openNow: boolean;
  avgRating: number;
  ratingCount: number;
  featured: boolean;
  /** meal names matching the search (or the first few) for the card */
  mealNames: string[];
  categories: string[];
  hasPackages: boolean;
}

export interface ListCooksInput {
  lat: number;
  lng: number;
  query?: string;
  category?: string;
  sort?: "nearest" | "rating";
}

export async function listCooks(input: ListCooksInput): Promise<CookCard[]> {
  const settings = await getSettings();
  const radius = num(settings, "customer_search_radius_km");
  const me: LatLng = { lat: input.lat, lng: input.lng };
  const q = input.query?.trim().toLowerCase() ?? "";
  // The database drops the kitchens far outside the radius (a box around the position, a little
  // wider than the circle); the exact distance is still checked below. One degree of latitude is about 111 km.
  const dLat = (radius / 111) * 1.05 + 0.001;
  const dLng = (radius / (111 * Math.max(0.05, Math.cos((input.lat * Math.PI) / 180)))) * 1.05 + 0.001;
  const [cooks, featuredIds, ratingGroups] = await Promise.all([
    prisma.homeCook.findMany({
      where: { approvalStatus: "approved", accountStatus: "active", latitude: { gte: input.lat - dLat, lte: input.lat + dLat }, longitude: { gte: input.lng - dLng, lte: input.lng + dLng } },
      include: { city: true, workingHours: true, meals: { where: { isActive: true }, select: { name: true, category: true } }, _count: { select: { packages: { where: { isActive: true } } } } },
    }),
    activeFeaturedCookIds(),
    // cook ratings per cook (one cook rating per order, ERD v2)
    prisma.order.groupBy({ by: ["cookId"], where: { ratings: { some: { ratedSide: "cook" } } }, _count: { _all: true } }),
  ]);
  const ratingCounts = new Map(ratingGroups.map((g) => [g.cookId, g._count._all]));
  const featured = new Set(featuredIds);
  const now = new Date();
  const cards: CookCard[] = [];
  for (const c of cooks) {
    const distance = haversineKm(me, { lat: toNumber(c.latitude), lng: toNumber(c.longitude) });
    if (distance > radius) continue; // rule 2
    const meals = c.meals;
    if (input.category && !meals.some((m) => m.category === input.category)) continue;
    let matched = meals.filter((m) => q && m.name.toLowerCase().includes(q)).map((m) => m.name);
    if (q && !c.kitchenName.toLowerCase().includes(q) && matched.length === 0) continue; // Kitchen or dish
    if (!matched.length) matched = meals.slice(0, 3).map((m) => m.name);
    cards.push({
      id: c.id,
      slug: c.slug,
      kitchenName: c.kitchenName,
      bio: c.bio,
      district: c.district,
      cityName: { ar: c.city.nameAr, en: c.city.nameEn },
      logoUrl: await fileUrl(c.logo),
      distanceKm: roundKm(distance),
      openNow: cookOpenNow(c, c.workingHours, now),
      avgRating: toNumber(c.avgRating),
      ratingCount: ratingCounts.get(c.id) ?? 0,
      featured: featured.has(c.id),
      mealNames: Array.from(new Set(matched)).slice(0, 3),
      categories: Array.from(new Set(meals.map((m) => m.category))),
      hasPackages: c._count.packages > 0,
    });
  }
  // D2 I.5 step 1: featured cooks on top, then nearest first (or best rated)
  const bySort = input.sort === "rating" ? (a: CookCard, b: CookCard) => b.avgRating - a.avgRating || a.distanceKm - b.distanceKm : (a: CookCard, b: CookCard) => a.distanceKm - b.distanceKm;
  cards.sort((a, b) => Number(b.featured) - Number(a.featured) || bySort(a, b));
  return cards;
}

export interface MealView {
  id: number;
  name: string;
  description: string;
  category: string;
  price: number;
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  allergens: string[];
  /** allergens that match the logged-in customer's allergies (rule 9) */
  allergyMatches: string[];
  isActive: boolean;
  weekdays: number[];
  availableToday: boolean;
  /** available on today's weekday (weekday restriction) */
  todayWeekdayOk: boolean;
  /** portions left today (MEAL.daily_quantity minus today's orders); null = no daily limit */
  portionsLeftToday: number | null;
}

export interface PackageView {
  id: number;
  name: string;
  description: string;
  mealsCount: number;
  price: number;
  validityDays: number;
  isActive: boolean;
  meals: { mealId: number; name: string; quantity: number | null; weekdays: number[] }[];
}

export interface RatingView {
  id: number;
  stars: number;
  comment: string | null;
  createdAt: Date;
  customerName: string;
}

export interface CookPage {
  /** the account is suspended: the page says "temporarily closed" and nothing can be ordered or bought */
  closedTemporarily: boolean;
  id: number;
  slug: string;
  kitchenName: string;
  bio: string;
  district: string;
  cityName: { ar: string; en: string };
  logoUrl: string | null;
  latitude: number;
  longitude: number;
  mapsLink: string;
  openNow: boolean;
  avgRating: number;
  ratingCount: number;
  featured: boolean;
  distanceKm: number | null;
  withinRadius: boolean | null;
  dailyCapacity: number;
  workingHours: { weekday: number; openTime: string; closeTime: string }[];
  meals: MealView[];
  packages: PackageView[];
  ratings: RatingView[];
  /** closed kitchen only: when it opens again by its working hours */
  nextOpening: { date: string; time: string } | null;
  /** closed kitchen only: the bookable days of the coming week for "order for later", nearest first */
  laterSlots: OrderSlot[];
}

/**
 * Kitchen page (D2 I.5 step 2). Pending or rejected cooks are not found. A suspended cook is shown
 * as "temporarily closed": no opening time, no slots, not featured (it stays out of every list).
 */
export async function getCookPage(slug: string, customerId?: number | null, latLng?: LatLng | null): Promise<CookPage> {
  const c = await prisma.homeCook.findUnique({
    where: { slug },
    include: {
      city: true,
      workingHours: { orderBy: { weekday: "asc" } },
      meals: { where: { isActive: true }, include: { days: true }, orderBy: [{ category: "asc" }, { name: "asc" }] },
      packages: { where: { isActive: true }, include: { meals: { include: { meal: { include: { days: true } } } } }, orderBy: { id: "asc" } },
    },
  });
  if (!c || c.approvalStatus !== "approved") throw new ServiceError("not_found");
  const suspended = c.accountStatus !== "active";
  const [customer, featuredIds, settings, ratingRows, ratingCount] = await Promise.all([
    customerId ? prisma.customer.findUnique({ where: { id: customerId }, select: { allergies: true } }) : null,
    activeFeaturedCookIds(),
    getSettings(),
    prisma.rating.findMany({ where: { ratedSide: "cook", order: { cookId: c.id } }, include: { order: { select: { customer: { select: { firstName: true } } } } }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.rating.count({ where: { ratedSide: "cook", order: { cookId: c.id } } }),
  ]);
  const today = riyadhDateString();
  const todayWeekday = new Date(today + "T00:00:00Z").getUTCDay();
  const pos: LatLng = { lat: toNumber(c.latitude), lng: toNumber(c.longitude) };
  const distance = latLng ? round2(haversineKm(latLng, pos)) : null;
  const openNow = !suspended && cookOpenNow(c, c.workingHours);
  const [left, nextOpening, laterSlots] = await Promise.all([
    portionsLeftOn(prisma, c.meals, today),
    openNow || suspended ? null : nextOpeningFor(prisma, c),
    openNow || suspended ? [] : bookableSlotsFor(prisma, c, settings, new Date(), c.meals),
  ]);
  const meals: MealView[] = [];
  for (const m of c.meals) {
    const weekdays = m.days.map((d) => d.weekday);
    meals.push({
      id: m.id,
      name: m.name,
      description: m.description,
      category: m.category,
      price: toNumber(m.price),
      imageUrl: await fileUrl(m.image),
      prepTimeMinutes: m.prepTimeMinutes,
      allergens: parseKeys(m.allergens),
      allergyMatches: allergyMatches(customer?.allergies, m.allergens),
      isActive: m.isActive,
      weekdays,
      availableToday: mealAvailableToday(m, today),
      todayWeekdayOk: weekdays.length === 0 || weekdays.includes(todayWeekday),
      portionsLeftToday: left.get(m.id) ?? null,
    });
  }
  return {
    closedTemporarily: suspended,
    id: c.id,
    slug: c.slug,
    kitchenName: c.kitchenName,
    bio: c.bio,
    district: c.district,
    cityName: { ar: c.city.nameAr, en: c.city.nameEn },
    logoUrl: await fileUrl(c.logo),
    latitude: pos.lat,
    longitude: pos.lng,
    mapsLink: c.mapsLink,
    openNow,
    avgRating: toNumber(c.avgRating),
    ratingCount,
    featured: !suspended && featuredIds.includes(c.id),
    distanceKm: distance === null ? null : roundKm(distance),
    withinRadius: distance === null ? null : distance <= num(settings, "customer_search_radius_km"),
    dailyCapacity: c.dailyCapacity,
    workingHours: c.workingHours.map((h) => ({ weekday: h.weekday, openTime: h.openTime, closeTime: h.closeTime })),
    meals,
    packages: c.packages.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      mealsCount: p.mealsCount,
      price: toNumber(p.price),
      validityDays: p.validityDays,
      isActive: p.isActive,
      meals: p.meals.filter((pm) => pm.meal.isActive).map((pm) => ({ mealId: pm.mealId, name: pm.meal.name, quantity: pm.quantity, weekdays: pm.meal.days.map((d) => d.weekday) })),
    })),
    ratings: ratingRows.map((r) => ({ id: r.id, stars: r.stars, comment: r.comment, createdAt: r.createdAt, customerName: r.order.customer.firstName })),
    nextOpening,
    laterSlots,
  };
}

/** Cook id and name by slug (cheap lookup for chat and cart pages). */
export async function cookBySlug(slug: string): Promise<{ id: number; kitchenName: string; slug: string } | null> {
  return prisma.homeCook.findFirst({ where: { slug, approvalStatus: "approved", accountStatus: "active" }, select: { id: true, kitchenName: true, slug: true } });
}

export async function cityList(): Promise<CityRow[]> {
  return listCities();
}
