// Working hours and operating settings (D2 I.4): weekly hours (Sunday first), the manual open-now
// override, daily capacity, auto-accept with its warning, and the package change cut-off.
import type { Metadata } from "next";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { SubmitBtn } from "@/components/FormBits";
import ActionToggle from "@/components/cook/ActionToggle";
import { Icon } from "@/components/icons";
import CapacityGuard from "@/components/cook/CapacityGuard";
import { Chip, Field, Input } from "@/components/ui";
import { COOK_OPS_LIMITS } from "@/domain/limits";
import { int } from "@/domain/settings";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtHhmm, riyadhDateString, WEEKDAYS } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import { getSettings } from "@/server/settings";
import * as accounts from "@/server/services/accounts";
import { cookBadges, cookOpenState } from "@/server/services/cook-views";
import { usedCapacity } from "@/server/services/quotes";
import { prisma } from "@/server/services/shared";
import CookShell from "../CookShell";
import { cookFormTexts } from "../_shared/texts";
import { clearOpenOverrideAction, setOpenNowAction } from "../actions";
import { saveHoursAction, saveOperationsAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.hours")} · ${t("cook.portal")}` };
}

export default async function CookHoursPage() {
  const cook = await requireApprovedCook("/cook/hours");
  const { t, locale } = await getT(cookMessages);
  const [ops, open, badges, settings, bookedToday] = await Promise.all([accounts.getCookOperations(cook.id), cookOpenState(cook.id), cookBadges(cook.id), getSettings(), usedCapacity(prisma, cook.id, riyadhDateString())]);
  const texts = cookFormTexts(t);
  const byDay = new Map(ops.workingHours.map((h) => [h.weekday, h]));
  const defaultCutoff = int(settings, "package_change_cutoff_default_hours");
  const timeout = int(settings, "order_response_timeout_minutes");

  return (
    <CookShell cook={cook} title={t("cook.nav.hours")} intro={t("cook.hours.intro")} badges={badges}>
      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="stack" style={{ flex: "1 1 420px" }}>
          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.hours.openNow")}</b>
              <Chip tone={open.open ? "gr" : "rd"}>{open.open ? t("common.openNow") : t("common.closedNow")}</Chip>
              <span className="sp" />
              <ActionToggle on={open.open} label={t("cook.hours.openNow")} action={setOpenNowAction} />
            </div>
            <p className="muted sm" style={{ margin: "0 0 10px", lineHeight: 1.7 }}>
              {t("cook.hours.openNowExplain")}
            </p>
            {open.today ? (
              <div className="sm mb">
                {t("cook.hours.todayHours", { from: fmtHhmm(open.today.openTime, locale), to: fmtHhmm(open.today.closeTime, locale) })}
              </div>
            ) : (
              <div className="sm muted mb">{open.hasHours ? t("cook.hours.todayClosedByHours") : t("cook.hours.noHoursYet")}</div>
            )}
            {open.overrideToday ? (
              <div className="alert ye">
                <Icon name="info" />
                <span style={{ flex: 1 }}>{t(open.open ? "cook.hours.overrideOpenNote" : "cook.hours.overrideClosedNote")}</span>
                <ActionForm action={clearOpenOverrideAction} texts={cookFormTexts(t)} feedback="toast">
                  <SubmitBtn className="linkbtn sm" pendingText={t("common.loading")}>
                    {t("cook.hours.followHours")}
                  </SubmitBtn>
                </ActionForm>
              </div>
            ) : null}
          </div>

          <div className="glass" style={{ padding: "16px 18px" }}>
            <div className="card-h">
              <b>{t("cook.hours.weekly")}</b>
            </div>
            <ActionForm action={saveHoursAction} texts={texts}>
              <div className="tbl-wrap">
              <table className="tbl mb">
                <thead>
                  <tr>
                    <th>{t("cook.hours.day")}</th>
                    <th style={{ textAlign: "center" }}>{t("cook.hours.open")}</th>
                    <th>{t("cook.hours.from")}</th>
                    <th>{t("cook.hours.to")}</th>
                  </tr>
                </thead>
                <tbody>
                  {WEEKDAYS[locale].map((label, w) => {
                    const row = byDay.get(w);
                    return (
                      <tr key={w}>
                        <td>
                          <b>{label}</b>
                          <FieldErr name={`day_${w}`} />
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <input type="checkbox" name={`open_${w}`} defaultChecked={!!row} style={{ width: 20, height: 20 }} aria-label={`${t("cook.hours.open")} ${label}`} />
                        </td>
                        <td>
                          <Input name={`from_${w}`} type="time" ltr defaultValue={row?.openTime ?? "10:00"} style={{ minHeight: 40, width: 130 }} />
                        </td>
                        <td>
                          <Input name={`to_${w}`} type="time" ltr defaultValue={row?.closeTime ?? "22:00"} style={{ minHeight: 40, width: 130 }} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
              <div className="muted sm mb">{t("cook.hours.weeklyHint")}</div>
              <SubmitBtn className="btn g" pendingText={t("common.loading")}>
                {t("common.save")}
              </SubmitBtn>
            </ActionForm>
          </div>
        </div>

        <div className="glass" style={{ flex: "1 1 360px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("cook.hours.operations")}</b>
          </div>
          <ActionForm action={saveOperationsAction} texts={texts}>
            <Field label={t("cook.hours.dailyCapacity")} hint={t("cook.hours.dailyCapacityHint")}>
              <Input name="dailyCapacity" type="number" min={COOK_OPS_LIMITS.capacityMin} max={COOK_OPS_LIMITS.capacityMax} step={1} inputMode="numeric" required defaultValue={ops.dailyCapacity} />
              <FieldErr name="dailyCapacity" />
            </Field>
            <label className="row mb" style={{ gap: 10, cursor: "pointer", alignItems: "flex-start" }}>
              <input type="checkbox" name="autoAccept" defaultChecked={ops.autoAccept} style={{ width: 20, height: 20, marginTop: 3 }} />
              <span>
                <b>{t("cook.hours.autoAccept")}</b>
                <span className="muted sm" style={{ display: "block", lineHeight: 1.7 }}>
                  {t("cook.hours.autoAcceptHint")}
                </span>
              </span>
            </label>
            <div className="alert am mb">
              <Icon name="alert" />
              <span>{t("cook.hours.autoAcceptWarning", { minutes: timeout })}</span>
            </div>
            <Field label={t("cook.hours.cutoff")} hint={t("cook.hours.cutoffHint", { n: defaultCutoff })}>
              <Input name="packageChangeHours" type="number" min={COOK_OPS_LIMITS.cutoffMin} max={COOK_OPS_LIMITS.cutoffMax} step={1} inputMode="numeric" defaultValue={ops.packageChangeHours ?? ""} placeholder={String(defaultCutoff)} />
              <FieldErr name="packageChangeHours" />
            </Field>
            <CapacityGuard field="dailyCapacity" booked={bookedToday} label={t("common.save")} title={t("cook.hours.lowTitle")} message={t("cook.hours.lowMessage")} confirmLabel={t("cook.hours.lowConfirm")} cancelLabel={t("common.cancel")} />
          </ActionForm>
        </div>
      </div>
    </CookShell>
  );
}
