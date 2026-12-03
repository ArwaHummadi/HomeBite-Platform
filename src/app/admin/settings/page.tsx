// Platform settings (D2 I.10 "Manage Platform Settings", I.11): every key of SETTING_DEFS grouped,
// with label and description in the interface language, the current value and "last changed".
import type { Metadata } from "next";
import { adminTexts } from "@/components/admin/texts";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Alert } from "@/components/ui";
import { SETTING_DEFS, type SettingDef } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtDateTime } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { adminBadges, settingRows } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";
import WindowsField from "@/components/admin/WindowsField";
import { saveGroupAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.settings")} · ${t("adm.portal")}` };
}

const GROUPS: SettingDef["group"][] = ["money", "delivery", "search", "dispatch", "packages", "security", "misc"];

export default async function SettingsPage() {
  const admin = await requireAdmin("/admin/settings");
  const { t, locale } = await getT(adminMessages);
  const [rows, badges] = await Promise.all([settingRows(), adminBadges()]);
  const texts = adminTexts(t, {
    saved_group: t("adm.cfg.savedGroup"),
    no_changes: t("adm.cfg.noChanges"),
    settings_partial: t("adm.cfg.partial"),
    validation: t("adm.cfg.nothingSaved"),
    range: t("adm.cfg.rangeErr"),
    windows_invalid: t("adm.cfg.windowsInvalid"),
    windows_name: t("adm.cfg.windowsName"),
    windows_order: t("adm.cfg.windowsOrder"),
    windows_overlap: t("adm.cfg.windowsOverlap"),
    windows_required: t("adm.cfg.windowsRequired"),
    above_max: t("adm.cfg.aboveMax"),
    below_default: t("adm.cfg.belowDefault"),
  });
  // "from 1 to 100 minutes" under a number box
  const rangeHint = (def: SettingDef) => {
    if (def.min === undefined || def.max === undefined) return null;
    const unit = def.unit && def.unit !== "count" ? t(`adm.cfg.unit.${def.unit}`) : "";
    return t("adm.cfg.range", { min: def.min, max: def.max, unit }).trim();
  };

  const input = (def: SettingDef, value: string) => {
    const id = `setting-${def.key}`;
    if (def.type === "choice") {
      return (
        <select id={id} className="in" name={def.key} defaultValue={value}>
          {def.choices!.map((c) => (
            <option key={c} value={c}>
              {def.key === "payout_frequency" ? t(`adm.freq.${c}`) : c}
            </option>
          ))}
        </select>
      );
    }
    if (def.type === "windows") return <WindowsField id={id} name={def.key} value={value} labels={{ from: t("adm.cfg.winFrom"), to: t("adm.cfg.winTo") }} />;
    if (def.type === "text") return <input id={id} className="in ltr" name={def.key} defaultValue={value} autoComplete="off" />;
    // a number box with the same limits the server enforces; the browser check says it in our words
    const box = <input id={id} className="in ltr n" type="number" name={def.key} defaultValue={value} min={def.min} max={def.max} step={def.type === "int" ? 1 : "any"} inputMode="decimal" autoComplete="off" />;
    // the unit sits inside the box: % · كم · ر.س · دقيقة …
    const unit = def.unit === "percent" ? "%" : def.unit && def.unit !== "count" ? t(`adm.cfg.unit.${def.unit}`) : null;
    return unit ? (
      <div className="unit-in">
        {box}
        <span className="u" aria-hidden>
          {unit}
        </span>
      </div>
    ) : (
      box
    );
  };

  return (
    <AdminShell admin={admin} title={t("adm.nav.settings")} badges={badges}>
      <Alert tone="gr" icon="info">
        {t("adm.cfg.intro")}
      </Alert>
      {GROUPS.map((g) => {
        const defs = SETTING_DEFS.filter((d) => d.group === g && !d.hidden);
        if (!defs.length) return null;
        return (
          <div key={g} className="glass" style={{ padding: "16px 18px", marginTop: 16 }} data-group={g}>
            <ActionForm action={saveGroupAction} texts={texts}>
              <input type="hidden" name="group" value={g} />
              <div className="card-h">
                <Icon name="gear" />
                <b>{t(`adm.cfg.group.${g}`)}</b>
                <span className="sp" />
                <SubmitBtn className="btn sm" pendingText={t("common.loading")}>
                  {t("adm.cfg.saveGroup")}
                </SubmitBtn>
              </div>
              <div className="tbl-wrap">
                <table className="tbl">
                  <tbody>
                    {defs.map((def) => {
                      const row = rows[def.key];
                      return (
                        <tr key={def.key}>
                          <td style={{ width: "46%" }}>
                            <label htmlFor={`setting-${def.key}`}>
                              <b>{def.label[locale]}</b>
                            </label>
                            <div className="sm muted">{def.description[locale]}</div>
                          </td>
                          <td style={{ width: "30%" }}>
                            {input(def, row?.value ?? def.default)}
                            <FieldErr name={def.key} />
                            {rangeHint(def) ? <div className="xs muted sm">{rangeHint(def)}</div> : null}
                          </td>
                          <td className="sm muted">{row?.updatedAt ? t("adm.cfg.updated", { when: fmtDateTime(row.updatedAt, locale), by: row.updatedBy ?? t("common.admin") }) : t("adm.cfg.default")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </ActionForm>
          </div>
        );
      })}
    </AdminShell>
  );
}
