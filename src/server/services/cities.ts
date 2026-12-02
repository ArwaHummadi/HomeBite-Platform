// Cities: a simple reference list maintained by the administrator (D2 I.3).
import { cityKey } from "@/domain/city";
import { audit } from "@/server/audit";
import { ServiceError } from "./errors";
import { prisma } from "./shared";

export interface CityRow {
  id: number;
  nameAr: string;
  nameEn: string;
}

export async function listCities(): Promise<CityRow[]> {
  return prisma.city.findMany({ orderBy: { id: "asc" }, select: { id: true, nameAr: true, nameEn: true } });
}

export async function getCity(id: number): Promise<CityRow | null> {
  return prisma.city.findUnique({ where: { id }, select: { id: true, nameAr: true, nameEn: true } });
}

/** Refuses a name that another city already has, in Arabic or in English, under the field of that name. */
async function assertNameFree(ar: string, en: string, exceptId?: number): Promise<void> {
  const others = await prisma.city.findMany({ where: exceptId ? { id: { not: exceptId } } : undefined, select: { nameAr: true, nameEn: true } });
  if (others.some((c) => cityKey(c.nameAr) === cityKey(ar))) throw new ServiceError("validation", { field: "nameAr", code: "city_taken" });
  if (others.some((c) => cityKey(c.nameEn) === cityKey(en))) throw new ServiceError("validation", { field: "nameEn", code: "city_taken" });
}

export async function addCity(adminId: number, nameAr: string, nameEn: string): Promise<CityRow> {
  const ar = nameAr.trim();
  const en = nameEn.trim();
  if (!ar || !en) throw new ServiceError("validation", { field: !ar ? "nameAr" : "nameEn", code: "required" });
  await assertNameFree(ar, en);
  const city = await prisma.city.create({ data: { nameAr: ar, nameEn: en } });
  audit({ event: "city.create", actor: { role: "admin", id: adminId }, target: { type: "city", id: city.id }, after: { nameAr: ar, nameEn: en } });
  return city;
}

export async function updateCity(adminId: number, id: number, data: { nameAr: string; nameEn: string }): Promise<CityRow> {
  const before = await prisma.city.findUnique({ where: { id } });
  if (!before) throw new ServiceError("not_found");
  const ar = data.nameAr.trim();
  const en = data.nameEn.trim();
  if (!ar || !en) throw new ServiceError("validation", { field: !ar ? "nameAr" : "nameEn", code: "required" });
  await assertNameFree(ar, en, id);
  const city = await prisma.city.update({ where: { id }, data: { nameAr: ar, nameEn: en } });
  audit({ event: "city.update", actor: { role: "admin", id: adminId }, target: { type: "city", id }, before: { nameAr: before.nameAr, nameEn: before.nameEn }, after: { nameAr: ar, nameEn: en } });
  return city;
}
