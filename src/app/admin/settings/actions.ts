"use server";
// D2 I.10 "Manage Platform Settings" (I.11): one form per group; only changed keys are written,
// each through settings.updateSetting (validation + audit with before/after).
// Saving is per field: a wrong value never drops the good ones. The good values are saved,
// the wrong one shows its message under its own field, and the form-level line says how many were saved.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction } from "@/components/admin/actionRunner";
import { str } from "@/components/admin/texts";
import type { FormState } from "@/components/auth/formState";
import { crossSettingProblems, SETTING_DEFS, validateSetting } from "@/domain/settings";
import { clientIp } from "@/server/audit";
import { getSettings, updateSetting } from "@/server/settings";

const groupSchema = z.enum(["search", "money", "delivery", "dispatch", "packages", "security", "misc"]);

export async function saveGroupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const group = groupSchema.safeParse(str(formData, "group"));
  if (!group.success) return { error: "validation" };
  return runAdminAction(async (admin) => {
    const current = await getSettings(true);
    const ip = await clientIp();
    const fields: Record<string, string> = {};
    const toSave: Array<{ key: string; value: string }> = [];
    for (const def of SETTING_DEFS.filter((d) => d.group === group.data)) {
      const raw = formData.get(def.key);
      if (typeof raw !== "string") continue;
      const value = raw.trim();
      if (value === (current[def.key] ?? def.default)) continue;
      const err = validateSetting(def.key, value);
      if (err) {
        // the range code carries its limits so the message can quote them
        fields[def.key] = err === "range" ? `range:${def.min}–${def.max}` : err;
        continue;
      }
      toSave.push({ key: def.key, value });
    }
    // rules between two settings, on the values that would be saved
    const next = { ...current };
    for (const s of toSave) next[s.key] = s.value;
    const cross = crossSettingProblems(next, new Set(toSave.map((s) => s.key)));
    let saved = 0;
    for (const s of toSave) {
      if (cross[s.key]) {
        fields[s.key] = cross[s.key];
        continue;
      }
      const r = await updateSetting(s.key, s.value, admin.id, ip);
      if (r.ok) saved++;
      else fields[s.key] = r.error;
    }
    revalidatePath("/admin/settings");
    if (Object.keys(fields).length) return { fields, error: saved ? "settings_partial" : "validation", vars: { saved } };
    return { ok: saved ? "saved_group" : "no_changes" };
  });
}
