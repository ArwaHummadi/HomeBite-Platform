// Test Lab settings view: every platform setting, read only. Editing stays on the admin
// settings page.
import { SETTING_DEFS } from "@/domain/settings";
import { getSettings } from "@/server/settings";

export interface SettingRow {
  key: string;
  group: string;
  label: string;
  value: string;
  default: string;
  min: number | null;
  max: number | null;
  unit: string | null;
  type: string;
  changed: boolean;
}

export async function settingRows(): Promise<SettingRow[]> {
  const current = await getSettings(true);
  return SETTING_DEFS.map((d) => ({
    key: d.key,
    group: d.group,
    label: d.label.en,
    value: current[d.key] ?? d.default,
    default: d.default,
    min: d.min ?? null,
    max: d.max ?? null,
    unit: d.unit ?? null,
    type: d.type,
    changed: (current[d.key] ?? d.default) !== d.default,
  }));
}
