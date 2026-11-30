// Reads PLATFORM_SETTING rows (cached for a few seconds) and merges the defaults for any key
// that is missing, so code can rely on every key existing.
import { prisma } from "./db";
import { SETTING_DEFS, settingDefaults, validateSetting, type SettingsMap } from "@/domain/settings";
import { audit } from "./audit";

let cache: { at: number; map: SettingsMap } | null = null;
const TTL_MS = 5000;

export async function getSettings(fresh = false): Promise<SettingsMap> {
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache.map;
  const rows = await prisma.platformSetting.findMany();
  const map = settingDefaults();
  for (const r of rows) map[r.key] = r.value;
  cache = { at: Date.now(), map };
  return map;
}

export function invalidateSettings(): void {
  cache = null;
}

export async function updateSetting(key: string, value: string, adminId: number, ip?: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const err = validateSetting(key, value);
  if (err) return { ok: false, error: err };
  const def = SETTING_DEFS.find((d) => d.key === key)!;
  const before = await prisma.platformSetting.findUnique({ where: { key } });
  await prisma.platformSetting.upsert({
    where: { key },
    update: { value: value.trim(), adminId },
    create: { key, value: value.trim(), description: def.description.en, adminId },
  });
  invalidateSettings();
  audit({ event: "settings.update", actor: { role: "admin", id: adminId }, ip, target: { type: "setting", id: key }, before: before?.value ?? def.default, after: value.trim() });
  return { ok: true };
}

/** Inserts any missing setting with its default (used by the seed and at worker start). */
export async function ensureSettings(): Promise<void> {
  const existing = new Set((await prisma.platformSetting.findMany({ select: { key: true } })).map((r) => r.key));
  const missing = SETTING_DEFS.filter((d) => !existing.has(d.key));
  if (missing.length) {
    await prisma.platformSetting.createMany({ data: missing.map((d) => ({ key: d.key, value: d.default, description: d.description.en })) });
    invalidateSettings();
  }
}
