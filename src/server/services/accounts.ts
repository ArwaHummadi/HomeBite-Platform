// Accounts (D2 I.3, I.4 cook settings, I.10 approvals and accounts): registration of the three
// self-service account types, profiles, customer addresses, the cook's operating settings, and
// the administrator's approvals, suspensions and search. Every administrative action is audited
// (D3 3.3) and the affected account is notified by e-mail (D2 I.9).
import type { AccountStatus, ApprovalStatus, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { audit, clientIp } from "@/server/audit";
import { hashPassword } from "@/server/auth";
import { displayName } from "@/domain/names";
import { fileUrl, saveUpload } from "@/server/providers/storage";
import { renewSessionFingerprint, type Portal } from "@/server/session";
import { joinKeys, parseKeys } from "@/domain/lists";
import { mapsLink as buildMapsLink } from "@/lib/geo";
import { passwordOk } from "@/lib/password";
import { toNumber } from "@/lib/money";
import { fallbackSlug, slugify } from "@/lib/slug";
import { randomToken } from "@/lib/pin";
import { dateOnly, fmtDate, riyadhDateString, toDbDate } from "@/lib/time";
import { ServiceError } from "./errors";
import { mailAccount, notify, notifyAdmins } from "./notifications";
import { phrasePair } from "@/server/mail/templates";
import { prisma } from "./shared";
import { releaseDriverOrders } from "./dispatch";
import * as featuredAds from "./featured";
import { closeOrdersOfSuspendedCook } from "./orders";
import { cookGrace, graceUntilByCook, servedPurchaseWhere, NO_GRACE } from "./suspension";

type Lang = "ar" | "en";

function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

function takenEmail(): never {
  throw new ServiceError("validation", { field: "email", code: "taken" });
}

function normEmail(email: string): string {
  return email.trim().toLowerCase();
}

// ---------------------------------------------------------------- registration

export async function registerCustomer(i: { firstName: string; lastName: string; email: string; phone: string; password: string; preferredLanguage: Lang; allergies?: string[]; dietaryNotes?: string }): Promise<{ id: number }> {
  const email = normEmail(i.email);
  if (await prisma.customer.findUnique({ where: { email } })) takenEmail();
  try {
    const c = await prisma.customer.create({
      data: { firstName: i.firstName.trim(), lastName: i.lastName.trim(), email, phone: i.phone, passwordHash: await hashPassword(i.password), preferredLanguage: i.preferredLanguage, allergies: joinKeys(i.allergies ?? []), dietaryNotes: i.dietaryNotes?.trim() || null },
    });
    audit({ event: "account.register", actor: { role: "customer", id: c.id, email }, ip: await clientIp() });
    return { id: c.id };
  } catch (e) {
    if (isUniqueViolation(e)) takenEmail();
    throw e;
  }
}

export async function registerCook(i: { firstName: string; lastName: string; email: string; phone: string; password: string; preferredLanguage: Lang; kitchenName: string; bio: string; cityId: number; district: string; latitude: number; longitude: number; mapsLink: string; permitFile: File; slug?: string }): Promise<{ id: number }> {
  const email = normEmail(i.email);
  if (await prisma.homeCook.findUnique({ where: { email } })) takenEmail();
  if (!(await prisma.city.findUnique({ where: { id: i.cityId } }))) throw new ServiceError("validation", { field: "cityId", code: "invalid" });
  const permitDocument = await saveUpload(i.permitFile, "private", "documents/cooks"); // D3 3.2 private documents
  const wanted = slugify(i.slug ?? i.kitchenName);
  const slugFree = wanted && !(await prisma.homeCook.findUnique({ where: { slug: wanted } }));
  try {
    const cook = await prisma.$transaction(async (tx) => {
      const created = await tx.homeCook.create({
        data: {
          firstName: i.firstName.trim(), lastName: i.lastName.trim(),
          email,
          phone: i.phone,
          passwordHash: await hashPassword(i.password),
          preferredLanguage: i.preferredLanguage,
          kitchenName: i.kitchenName.trim(),
          slug: slugFree ? wanted : `tmp-${randomToken(6)}`,
          bio: i.bio.trim(),
          cityId: i.cityId,
          district: i.district.trim(),
          latitude: i.latitude,
          longitude: i.longitude,
          mapsLink: i.mapsLink || buildMapsLink({ lat: i.latitude, lng: i.longitude }),
          permitDocument,
        },
      });
      // Arabic kitchen names have no Latin slug: fall back to kitchen-<id> (src/lib/slug.ts)
      return slugFree ? created : tx.homeCook.update({ where: { id: created.id }, data: { slug: fallbackSlug(created.id) } });
    });
    audit({ event: "account.register", actor: { role: "cook", id: cook.id, email }, ip: await clientIp() });
    await notify("cook", cook.id, "application_received", { path: "/cook/pending" });
    await notifyAdmins("admin_new_application", { type: phrasePair("mail.applicant.cook"), applicant: cook.kitchenName, path: "/admin/approvals" });
    return { id: cook.id };
  } catch (e) {
    if (isUniqueViolation(e)) takenEmail();
    throw e;
  }
}

export async function registerDriver(i: { firstName: string; lastName: string; email: string; phone: string; password: string; preferredLanguage: Lang; vehicleType: string; plateNumber: string; idFile: File; licenseFile: File; registrationFile: File }): Promise<{ id: number }> {
  const email = normEmail(i.email);
  if (await prisma.driver.findUnique({ where: { email } })) takenEmail();
  const [idDocument, licenseDocument, vehicleRegistrationDocument] = await Promise.all([
    saveUpload(i.idFile, "private", "documents/drivers"),
    saveUpload(i.licenseFile, "private", "documents/drivers"),
    saveUpload(i.registrationFile, "private", "documents/drivers"),
  ]);
  try {
    const d = await prisma.driver.create({
      data: { firstName: i.firstName.trim(), lastName: i.lastName.trim(), email, phone: i.phone, passwordHash: await hashPassword(i.password), preferredLanguage: i.preferredLanguage, vehicleType: i.vehicleType, plateNumber: i.plateNumber.trim(), idDocument, licenseDocument, vehicleRegistrationDocument },
    });
    audit({ event: "account.register", actor: { role: "driver", id: d.id, email }, ip: await clientIp() });
    await notify("driver", d.id, "application_received", { path: "/driver/pending" });
    await notifyAdmins("admin_new_application", { type: phrasePair("mail.applicant.driver"), applicant: displayName(d), path: "/admin/approvals" });
    return { id: d.id };
  } catch (e) {
    if (isUniqueViolation(e)) takenEmail();
    throw e;
  }
}

// ---------------------------------------------------------------- profiles

export interface CustomerProfile {
  id: number;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  preferredLanguage: Lang;
  allergies: string[];
  dietaryNotes: string | null;
  createdAt: Date;
}

export async function getCustomerProfile(id: number): Promise<CustomerProfile> {
  const c = await prisma.customer.findUnique({ where: { id } });
  if (!c) throw new ServiceError("not_found");
  return { id: c.id, firstName: c.firstName, lastName: c.lastName, fullName: displayName(c), email: c.email, phone: c.phone, preferredLanguage: c.preferredLanguage, allergies: parseKeys(c.allergies), dietaryNotes: c.dietaryNotes, createdAt: c.createdAt };
}

export async function updateCustomerProfile(id: number, data: { firstName?: string; lastName?: string; phone?: string; preferredLanguage?: Lang; allergies?: string[]; dietaryNotes?: string | null }): Promise<void> {
  await prisma.customer.update({
    where: { id },
    data: {
      firstName: data.firstName?.trim(),
      lastName: data.lastName?.trim(),
      phone: data.phone,
      preferredLanguage: data.preferredLanguage,
      allergies: data.allergies !== undefined ? joinKeys(data.allergies) : undefined,
      dietaryNotes: data.dietaryNotes !== undefined ? data.dietaryNotes?.trim() || null : undefined,
    },
  });
}

export interface CookProfile {
  id: number;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  preferredLanguage: Lang;
  kitchenName: string;
  slug: string;
  bio: string;
  logoUrl: string | null;
  cityId: number;
  cityName: { ar: string; en: string };
  district: string;
  latitude: number;
  longitude: number;
  mapsLink: string;
  approvalStatus: ApprovalStatus;
  rejectionReason: string | null;
  accountStatus: AccountStatus;
  avgRating: number;
  createdAt: Date;
}

export async function getCookProfile(id: number): Promise<CookProfile> {
  const c = await prisma.homeCook.findUnique({ where: { id }, include: { city: true } });
  if (!c) throw new ServiceError("not_found");
  return {
    id: c.id, firstName: c.firstName, lastName: c.lastName, fullName: displayName(c), email: c.email, phone: c.phone, preferredLanguage: c.preferredLanguage, kitchenName: c.kitchenName, slug: c.slug, bio: c.bio,
    logoUrl: await fileUrl(c.logo), cityId: c.cityId, cityName: { ar: c.city.nameAr, en: c.city.nameEn }, district: c.district, latitude: toNumber(c.latitude), longitude: toNumber(c.longitude),
    mapsLink: c.mapsLink, approvalStatus: c.approvalStatus, rejectionReason: c.rejectionReason, accountStatus: c.accountStatus, avgRating: toNumber(c.avgRating), createdAt: c.createdAt,
  };
}

export async function updateCookProfile(id: number, data: { firstName?: string; lastName?: string; phone?: string; preferredLanguage?: Lang; kitchenName?: string; bio?: string; cityId?: number; district?: string; latitude?: number; longitude?: number; mapsLink?: string; logoFile?: File | null }): Promise<void> {
  if (data.cityId !== undefined && !(await prisma.city.findUnique({ where: { id: data.cityId } }))) throw new ServiceError("validation", { field: "cityId", code: "invalid" });
  const logo = data.logoFile ? await saveUpload(data.logoFile, "public", "logos") : undefined;
  const lat = data.latitude;
  const lng = data.longitude;
  await prisma.homeCook.update({
    where: { id },
    data: {
      firstName: data.firstName?.trim(),
      lastName: data.lastName?.trim(),
      phone: data.phone,
      preferredLanguage: data.preferredLanguage,
      kitchenName: data.kitchenName?.trim(),
      bio: data.bio?.trim(),
      cityId: data.cityId,
      district: data.district?.trim(),
      latitude: lat,
      longitude: lng,
      mapsLink: data.mapsLink ?? (lat !== undefined && lng !== undefined ? buildMapsLink({ lat, lng }) : undefined),
      logo,
    },
  });
}

export interface DriverProfile {
  id: number;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  preferredLanguage: Lang;
  vehicleType: string;
  plateNumber: string;
  approvalStatus: ApprovalStatus;
  rejectionReason: string | null;
  accountStatus: AccountStatus;
  isAvailable: boolean;
  avgRating: number;
  lastLocationAt: Date | null;
  createdAt: Date;
}

export async function getDriverProfile(id: number): Promise<DriverProfile> {
  const d = await prisma.driver.findUnique({ where: { id } });
  if (!d) throw new ServiceError("not_found");
  return { id: d.id, firstName: d.firstName, lastName: d.lastName, fullName: displayName(d), email: d.email, phone: d.phone, preferredLanguage: d.preferredLanguage, vehicleType: d.vehicleType, plateNumber: d.plateNumber, approvalStatus: d.approvalStatus, rejectionReason: d.rejectionReason, accountStatus: d.accountStatus, isAvailable: d.isAvailable, avgRating: toNumber(d.avgRating), lastLocationAt: d.lastLocationAt, createdAt: d.createdAt };
}

export async function updateDriverProfile(id: number, data: { firstName?: string; lastName?: string; phone?: string; preferredLanguage?: Lang; vehicleType?: string; plateNumber?: string }): Promise<void> {
  await prisma.driver.update({ where: { id }, data: { firstName: data.firstName?.trim(), lastName: data.lastName?.trim(), phone: data.phone, preferredLanguage: data.preferredLanguage, vehicleType: data.vehicleType, plateNumber: data.plateNumber?.trim() } });
}

/** Driver availability toggle (D2 I.7). */
export async function setDriverAvailability(driverId: number, available: boolean): Promise<void> {
  await prisma.driver.update({ where: { id: driverId }, data: { isAvailable: available } });
}

/** Changes a password after checking the current one; `validation` with field "current" when wrong. */
export async function changePassword(portal: Portal, id: number, current: string, next: string): Promise<void> {
  const t = portal === "customer" ? prisma.customer : portal === "cook" ? prisma.homeCook : portal === "driver" ? prisma.driver : prisma.admin;
  const acc = await (t as typeof prisma.customer).findUnique({ where: { id }, select: { passwordHash: true, email: true, firstName: true, preferredLanguage: true } });
  if (!acc) throw new ServiceError("not_found");
  if (!(await bcrypt.compare(current, acc.passwordHash))) throw new ServiceError("validation", { field: "current", code: "wrong" });
  if (!passwordOk(next)) throw new ServiceError("validation", { field: "next", code: "password" }); // rule
  await (t as typeof prisma.customer).update({ where: { id }, data: { passwordHash: await hashPassword(next) } });
  // The other sessions of this account end; the one that made the change stays
  await renewSessionFingerprint(portal, id);
  audit({ event: "auth.password_changed", actor: { role: portal, id, email: acc.email }, ip: await clientIp() });
  // security notice to the account owner
  await mailAccount(acc, "password_changed", { portal: phrasePair(`mail.portal.${portal}`), path: portal === "customer" ? "/account" : portal === "cook" ? "/cook/settings" : portal === "driver" ? "/driver/account" : "/admin" });
}

// ---------------------------------------------------------------- addresses (customer)

export interface AddressRow {
  id: number;
  label: string;
  cityId: number;
  cityName: { ar: string; en: string };
  district: string;
  streetDetails: string;
  latitude: number;
  longitude: number;
  mapsLink: string;
  isDefault: boolean;
}

export interface AddressInput {
  label: string;
  cityId: number;
  district: string;
  streetDetails: string;
  latitude: number;
  longitude: number;
  mapsLink?: string;
  isDefault?: boolean;
}

function toAddress(a: Prisma.AddressGetPayload<{ include: { city: true } }>): AddressRow {
  return { id: a.id, label: a.label, cityId: a.cityId, cityName: { ar: a.city.nameAr, en: a.city.nameEn }, district: a.district, streetDetails: a.streetDetails, latitude: toNumber(a.latitude), longitude: toNumber(a.longitude), mapsLink: a.mapsLink, isDefault: a.isDefault };
}

export async function listAddresses(customerId: number): Promise<AddressRow[]> {
  const rows = await prisma.address.findMany({ where: { customerId, isDeleted: false }, include: { city: true }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] });
  return rows.map(toAddress);
}

export async function getAddress(customerId: number, addressId: number): Promise<AddressRow | null> {
  const a = await prisma.address.findFirst({ where: { id: addressId, customerId, isDeleted: false }, include: { city: true } });
  return a ? toAddress(a) : null;
}

export async function addAddress(customerId: number, i: AddressInput): Promise<AddressRow> {
  if (!(await prisma.city.findUnique({ where: { id: i.cityId } }))) throw new ServiceError("validation", { field: "cityId", code: "invalid" });
  const count = await prisma.address.count({ where: { customerId, isDeleted: false } });
  const makeDefault = i.isDefault || count === 0; // the first address becomes the default
  const row = await prisma.$transaction(async (tx) => {
    if (makeDefault) await tx.address.updateMany({ where: { customerId }, data: { isDefault: false } });
    return tx.address.create({
      data: { customerId, label: i.label.trim(), cityId: i.cityId, district: i.district.trim(), streetDetails: i.streetDetails.trim(), latitude: i.latitude, longitude: i.longitude, mapsLink: i.mapsLink || buildMapsLink({ lat: i.latitude, lng: i.longitude }), isDefault: makeDefault },
      include: { city: true },
    });
  });
  return toAddress(row);
}

export async function updateAddress(customerId: number, addressId: number, i: Partial<AddressInput>): Promise<AddressRow> {
  const existing = await prisma.address.findFirst({ where: { id: addressId, customerId, isDeleted: false } });
  if (!existing) throw new ServiceError("not_found");
  if (i.cityId !== undefined && !(await prisma.city.findUnique({ where: { id: i.cityId } }))) throw new ServiceError("validation", { field: "cityId", code: "invalid" });
  const lat = i.latitude ?? toNumber(existing.latitude);
  const lng = i.longitude ?? toNumber(existing.longitude);
  const row = await prisma.$transaction(async (tx) => {
    if (i.isDefault) await tx.address.updateMany({ where: { customerId }, data: { isDefault: false } });
    return tx.address.update({
      where: { id: addressId },
      data: {
        label: i.label?.trim(),
        cityId: i.cityId,
        district: i.district?.trim(),
        streetDetails: i.streetDetails?.trim(),
        latitude: i.latitude,
        longitude: i.longitude,
        mapsLink: i.mapsLink ?? (i.latitude !== undefined || i.longitude !== undefined ? buildMapsLink({ lat, lng }) : undefined),
        isDefault: i.isDefault ? true : undefined,
      },
      include: { city: true },
    });
  });
  return toAddress(row);
}

/** Soft delete (D3 3.1: past orders keep their address); another address becomes the default. */
export async function deleteAddress(customerId: number, addressId: number): Promise<void> {
  const existing = await prisma.address.findFirst({ where: { id: addressId, customerId, isDeleted: false } });
  if (!existing) throw new ServiceError("not_found");
  // Rule 4: a customer keeps at least one address, and an address of an active package stays
  if ((await prisma.address.count({ where: { customerId, isDeleted: false } })) <= 1) throw new ServiceError("last_address");
  const usedBy = await prisma.packagePurchase.findFirst({ where: { customerId, addressId, status: { in: ["active", "pending"] } }, select: { package: { select: { name: true } } } });
  if (usedBy) throw new ServiceError("address_in_package", { package: usedBy.package.name });
  await prisma.$transaction(async (tx) => {
    await tx.address.update({ where: { id: addressId }, data: { isDeleted: true, isDefault: false } });
    if (existing.isDefault) {
      const next = await tx.address.findFirst({ where: { customerId, isDeleted: false }, orderBy: { id: "asc" } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
}

export async function setDefaultAddress(customerId: number, addressId: number): Promise<void> {
  const existing = await prisma.address.findFirst({ where: { id: addressId, customerId, isDeleted: false } });
  if (!existing) throw new ServiceError("not_found");
  await prisma.$transaction([prisma.address.updateMany({ where: { customerId }, data: { isDefault: false } }), prisma.address.update({ where: { id: addressId }, data: { isDefault: true } })]);
}

// ---------------------------------------------------------------- cook operations (D2 I.4)

export interface CookOperations {
  dailyCapacity: number;
  autoAccept: boolean;
  isOpenNow: boolean;
  openOverrideAt: Date | null;
  packageChangeHours: number | null;
  workingHours: { weekday: number; openTime: string; closeTime: string }[];
  dayExceptions: { date: string; isClosed: boolean; capacityOverride: number | null }[];
}

export async function getCookOperations(cookId: number): Promise<CookOperations> {
  const c = await prisma.homeCook.findUnique({ where: { id: cookId }, include: { workingHours: { orderBy: { weekday: "asc" } }, dayExceptions: { where: { day: { gte: toDbDate(riyadhDateString()) } }, orderBy: { day: "asc" } } } });
  if (!c) throw new ServiceError("not_found");
  return {
    dailyCapacity: c.dailyCapacity,
    autoAccept: c.autoAccept,
    isOpenNow: c.isOpenNow,
    openOverrideAt: c.openOverrideAt,
    packageChangeHours: c.packageChangeHours,
    workingHours: c.workingHours.map((h) => ({ weekday: h.weekday, openTime: h.openTime, closeTime: h.closeTime })),
    dayExceptions: c.dayExceptions.map((d) => ({ date: dateOnly(d.day), isClosed: d.isClosed, capacityOverride: d.capacityOverride })),
  };
}

export async function updateCookOperations(cookId: number, data: { dailyCapacity?: number; autoAccept?: boolean; packageChangeHours?: number | null }): Promise<void> {
  if (data.dailyCapacity !== undefined && (!Number.isInteger(data.dailyCapacity) || data.dailyCapacity < 1)) throw new ServiceError("validation", { field: "dailyCapacity", code: "min" });
  if (data.packageChangeHours !== undefined && data.packageChangeHours !== null && (!Number.isInteger(data.packageChangeHours) || data.packageChangeHours < 0)) throw new ServiceError("validation", { field: "packageChangeHours", code: "min" });
  await prisma.homeCook.update({ where: { id: cookId }, data: { dailyCapacity: data.dailyCapacity, autoAccept: data.autoAccept, packageChangeHours: data.packageChangeHours } });
}

/** Manual open/closed toggle; `null` clears the override so the working hours decide again. */
export async function setOpenNow(cookId: number, open: boolean | null): Promise<void> {
  await prisma.homeCook.update({ where: { id: cookId }, data: open === null ? { openOverrideAt: null } : { isOpenNow: open, openOverrideAt: new Date() } });
}

export async function setWorkingHours(cookId: number, rows: { weekday: number; openTime: string; closeTime: string }[]): Promise<void> {
  const seen = new Set<number>();
  for (const r of rows) {
    if (!Number.isInteger(r.weekday) || r.weekday < 0 || r.weekday > 6 || seen.has(r.weekday)) throw new ServiceError("validation", { field: "weekday", code: "invalid" });
    if (!/^\d{2}:\d{2}$/.test(r.openTime) || !/^\d{2}:\d{2}$/.test(r.closeTime) || r.openTime === r.closeTime) throw new ServiceError("validation", { field: "time", code: "invalid" });
    seen.add(r.weekday);
  }
  await prisma.$transaction([prisma.cookWorkingHours.deleteMany({ where: { cookId } }), prisma.cookWorkingHours.createMany({ data: rows.map((r) => ({ cookId, weekday: r.weekday, openTime: r.openTime, closeTime: r.closeTime })) })]);
}

export async function setDayException(cookId: number, date: string, data: { isClosed: boolean; capacityOverride: number | null }): Promise<void> {
  if (data.capacityOverride !== null && (!Number.isInteger(data.capacityOverride) || data.capacityOverride < 0)) throw new ServiceError("validation", { field: "capacityOverride", code: "min" });
  await prisma.cookDay.upsert({ where: { cookId_day: { cookId, day: toDbDate(date) } }, update: { isClosed: data.isClosed, capacityOverride: data.capacityOverride }, create: { cookId, day: toDbDate(date), isClosed: data.isClosed, capacityOverride: data.capacityOverride } });
}

export async function deleteDayException(cookId: number, date: string): Promise<void> {
  await prisma.cookDay.deleteMany({ where: { cookId, day: toDbDate(date) } });
}

// ---------------------------------------------------------------- administrator

export type ApprovalKind = "cook" | "driver";

export interface PendingApproval {
  kind: ApprovalKind;
  id: number;
  fullName: string;
  email: string;
  phone: string;
  createdAt: Date;
  /** cook: kitchen name, city, district; driver: vehicle, plate */
  summary: Record<string, string>;
  /** signed links, valid a few minutes (D3 3.2) */
  documents: { label: "permit" | "id" | "licence" | "registration"; url: string }[];
}

export async function listPendingApprovals(): Promise<PendingApproval[]> {
  const [cooks, drivers] = await Promise.all([
    prisma.homeCook.findMany({ where: { approvalStatus: "pending" }, include: { city: true }, orderBy: { createdAt: "asc" } }),
    prisma.driver.findMany({ where: { approvalStatus: "pending" }, orderBy: { createdAt: "asc" } }),
  ]);
  const out: PendingApproval[] = [];
  for (const c of cooks) {
    out.push({ kind: "cook", id: c.id, fullName: displayName(c), email: c.email, phone: c.phone, createdAt: c.createdAt, summary: { kitchenName: c.kitchenName, cityAr: c.city.nameAr, cityEn: c.city.nameEn, district: c.district, mapsLink: c.mapsLink, bio: c.bio }, documents: [{ label: "permit", url: (await fileUrl(c.permitDocument)) ?? "" }] });
  }
  for (const d of drivers) {
    out.push({
      kind: "driver", id: d.id, fullName: displayName(d), email: d.email, phone: d.phone, createdAt: d.createdAt, summary: { vehicleType: d.vehicleType, plateNumber: d.plateNumber },
      documents: [
        { label: "id", url: (await fileUrl(d.idDocument)) ?? "" },
        { label: "licence", url: (await fileUrl(d.licenseDocument)) ?? "" },
        { label: "registration", url: (await fileUrl(d.vehicleRegistrationDocument)) ?? "" },
      ],
    });
  }
  return out.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export async function approveAccount(kind: ApprovalKind, id: number, adminId: number): Promise<void> {
  const table = kind === "cook" ? prisma.homeCook : prisma.driver;
  const before = await (table as typeof prisma.driver).findUnique({ where: { id }, select: { approvalStatus: true } });
  if (!before) throw new ServiceError("not_found");
  if (before.approvalStatus === "approved") throw new ServiceError("invalid_state");
  await (table as typeof prisma.driver).update({ where: { id }, data: { approvalStatus: "approved", approvedAt: new Date(), rejectionReason: null } });
  audit({ event: "account.approve", actor: { role: "admin", id: adminId }, ip: await clientIp(), target: { type: kind, id }, before: { approvalStatus: before.approvalStatus }, after: { approvalStatus: "approved" } });
  await notify(kind, id, "account_approved", { path: kind === "cook" ? "/cook" : "/driver" });
}

export async function rejectAccount(kind: ApprovalKind, id: number, adminId: number, reason: string): Promise<void> {
  const r = reason.trim();
  if (!r) throw new ServiceError("validation", { field: "reason", code: "required" });
  const table = kind === "cook" ? prisma.homeCook : prisma.driver;
  const before = await (table as typeof prisma.driver).findUnique({ where: { id }, select: { approvalStatus: true } });
  if (!before) throw new ServiceError("not_found");
  await (table as typeof prisma.driver).update({ where: { id }, data: { approvalStatus: "rejected", rejectionReason: r } });
  audit({ event: "account.reject", actor: { role: "admin", id: adminId }, ip: await clientIp(), target: { type: kind, id }, before: { approvalStatus: before.approvalStatus }, after: { approvalStatus: "rejected", reason: r } });
  await notify(kind, id, "account_rejected", { reason: r, path: kind === "cook" ? "/cook/pending" : "/driver/pending" });
}

export type AccountKind = "customer" | "cook" | "driver";

/** Longest suspension reason (a text limit, not a business number). */
export const SUSPENSION_REASON_MAX = 300;

/**
 * Suspend or reactivate (D2 I.10), for every account type. A suspended account is logged out on its
 * next request (auth.ts). Suspending needs a reason: it is sent in the notice and the
 * e-mail to the account and kept in the audit log; there is no column for it.
 */
export async function setAccountStatus(kind: AccountKind, id: number, status: AccountStatus, adminId: number, reason?: string): Promise<void> {
  const why = (reason ?? "").trim();
  if (status === "suspended" && !why) throw new ServiceError("validation", { field: "reason", code: "required" });
  if (why.length > SUSPENSION_REASON_MAX) throw new ServiceError("validation", { field: "reason", code: `max_chars:${SUSPENSION_REASON_MAX}` });
  const table = kind === "customer" ? prisma.customer : kind === "cook" ? prisma.homeCook : prisma.driver;
  const before = await (table as typeof prisma.customer).findUnique({ where: { id }, select: { accountStatus: true, email: true } });
  if (!before) throw new ServiceError("not_found");
  if (before.accountStatus === status) return;
  await (table as typeof prisma.customer).update({ where: { id }, data: { accountStatus: status } });
  // a suspended cook keeps serving the active package holders until the last package ends (computed, suspension.ts)
  const grace = status === "suspended" && kind === "cook" ? await cookGrace(id) : NO_GRACE;
  audit({ event: status === "suspended" ? "account.suspend" : "account.reactivate", actor: { role: "admin", id: adminId }, ip: await clientIp(), target: { type: kind, id }, before: { accountStatus: before.accountStatus }, after: status === "suspended" ? { accountStatus: status, reason: why, ...(kind === "cook" ? { servesUntil: grace.until ? dateOnly(grace.until) : null } : {}) } : { accountStatus: status } });
  if (status === "suspended" && kind === "cook" && grace.until) {
    const until = dateVar(grace.until);
    await notify("cook", id, "cook_suspended_grace", { reason: why, until, path: "/cook" });
  } else {
    await notify(kind, id, status === "suspended" ? "account_suspended" : "account_reactivated", { ...(status === "suspended" ? { reason: why } : { next: phrasePair(`mail.account_reactivated.${kind}`) }), path: kind === "customer" ? "/" : kind === "cook" ? "/cook" : "/driver" });
  }
  if (status !== "suspended") return;
  // what the suspension leaves behind is cleaned; one failed step never undoes the suspension itself
  try {
    if (kind === "cook") await afterCookSuspended(id, adminId, why, grace.until);
    if (kind === "driver") await releaseDriverOrders(id); // orders not yet collected go back to dispatch
  } catch (err) {
    console.error("[accounts.setAccountStatus] cleanup", kind, id, err);
  }
}

/** A date as a readable e-mail value in both languages ("5 December 2026"). */
function dateVar(d: Date): { ar: string; en: string } {
  const opts = { day: "numeric", month: "long", year: "numeric" } as const;
  return { ar: fmtDate(d, "ar", opts), en: fmtDate(d, "en", opts) };
}

/**
 * After a home cook is suspended: the running or waiting featured ad is ended, the orders that
 * will not be served are closed with their refunds (with a grace only the pending instant and
 * scheduled orders; without one every order not yet out with a driver), and each customer with an
 * active package is told the last day of service.
 */
async function afterCookSuspended(cookId: number, adminId: number, reason: string, until: Date | null): Promise<void> {
  const ads = await prisma.featuredSubscription.findMany({ where: { cookId, status: { in: ["active", "pending"] } }, select: { id: true } });
  // adminEnd is being extended with a reason and a refund of the remaining days; the suspension
  // reason is passed as an extra argument so that both the present and the new signature work
  const endAd = featuredAds.adminEnd as unknown as (adminId: number, id: number, reason?: string) => Promise<unknown>;
  for (const ad of ads) {
    try {
      await endAd(adminId, ad.id, reason);
    } catch (err) {
      console.error("[accounts.afterCookSuspended] ad", ad.id, err);
    }
  }
  await closeOrdersOfSuspendedCook(cookId, until === null);
  if (!until) return;
  const cook = await prisma.homeCook.findUnique({ where: { id: cookId }, select: { kitchenName: true } });
  const holders = await prisma.packagePurchase.findMany({ where: servedPurchaseWhere(cookId), select: { customerId: true }, distinct: ["customerId"] });
  for (const h of holders) await notify("customer", h.customerId, "kitchen_closing", { cook: cook?.kitchenName ?? "", until: dateVar(until), path: "/packages" });
}

export interface AccountSearchRow {
  kind: AccountKind;
  id: number;
  fullName: string;
  email: string;
  phone: string;
  accountStatus: AccountStatus;
  approvalStatus: ApprovalStatus | null;
  /** kitchen name for cooks, plate for drivers */
  extra: string | null;
  createdAt: Date;
  /** cooks only: last expiry date among the active package purchases (the grace a suspension has or would have), else null */
  servesUntil?: string | null;
}

export async function searchAccounts(q: string, kind?: AccountKind, limit = 50): Promise<AccountSearchRow[]> {
  const s = q.trim();
  // every word of the search must match one of the fields, so "First Last" finds the account
  const words = s.split(/\s+/).filter(Boolean);
  const text = (fields: string[]): Prisma.CustomerWhereInput | undefined => (words.length ? { AND: words.map((w) => ({ OR: fields.map((f) => ({ [f]: { contains: w, mode: "insensitive" } })) })) } : undefined);
  const out: AccountSearchRow[] = [];
  if (!kind || kind === "customer") {
    const rows = await prisma.customer.findMany({ where: text(["firstName", "lastName", "email", "phone"]), take: limit, orderBy: { createdAt: "desc" } });
    out.push(...rows.map((r) => ({ kind: "customer" as const, id: r.id, fullName: displayName(r), email: r.email, phone: r.phone, accountStatus: r.accountStatus, approvalStatus: null, extra: null, createdAt: r.createdAt })));
  }
  if (!kind || kind === "cook") {
    const rows = await prisma.homeCook.findMany({ where: text(["firstName", "lastName", "email", "phone", "kitchenName"]) as Prisma.HomeCookWhereInput | undefined, take: limit, orderBy: { createdAt: "desc" } });
    const until = await graceUntilByCook(rows.map((r) => r.id));
    out.push(...rows.map((r) => ({ kind: "cook" as const, id: r.id, fullName: displayName(r), email: r.email, phone: r.phone, accountStatus: r.accountStatus, approvalStatus: r.approvalStatus, extra: r.kitchenName, createdAt: r.createdAt, servesUntil: until.has(r.id) ? dateOnly(until.get(r.id)) : null })));
  }
  if (!kind || kind === "driver") {
    const rows = await prisma.driver.findMany({ where: text(["firstName", "lastName", "email", "phone", "plateNumber"]) as Prisma.DriverWhereInput | undefined, take: limit, orderBy: { createdAt: "desc" } });
    out.push(...rows.map((r) => ({ kind: "driver" as const, id: r.id, fullName: displayName(r), email: r.email, phone: r.phone, accountStatus: r.accountStatus, approvalStatus: r.approvalStatus, extra: r.plateNumber, createdAt: r.createdAt })));
  }
  return out.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
}

/** Counts for the administrator dashboard. */
export async function accountCounts(): Promise<{ customers: number; cooks: number; drivers: number; pendingApprovals: number }> {
  const [customers, cooks, drivers, pc, pd] = await Promise.all([
    prisma.customer.count({ where: { accountStatus: "active" } }),
    prisma.homeCook.count({ where: { approvalStatus: "approved", accountStatus: "active" } }),
    prisma.driver.count({ where: { approvalStatus: "approved", accountStatus: "active" } }),
    prisma.homeCook.count({ where: { approvalStatus: "pending" } }),
    prisma.driver.count({ where: { approvalStatus: "pending" } }),
  ]);
  return { customers, cooks, drivers, pendingApprovals: pc + pd };
}
