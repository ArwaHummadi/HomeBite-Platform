// Menu management (D3 12): the meals table with photo, days, allergens, price, "not available today"
// and the active toggle; the add button opens /cook/menu/new, a row opens /cook/menu/[id].
import type { Metadata } from "next";
import Link from "next/link";
import ActionForm from "@/components/auth/ActionForm";
import { SubmitBtn } from "@/components/FormBits";
import ActionToggle from "@/components/cook/ActionToggle";
import { Icon } from "@/components/icons";
import { Chip, Empty, Hidden, Money } from "@/components/ui";
import { portionsLeft } from "@/domain/daily-quantity";
import { ALLERGIES, labelOf } from "@/domain/lists";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { riyadhWeekday, WEEKDAYS } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import { cookBadges, listCookMeals } from "@/server/services/cook-views";
import CookShell from "../CookShell";
import { categoryLabel, weekdaysLabel } from "../_shared/bits";
import { cookFormTexts } from "../_shared/texts";
import { setMealActiveAction, setMealTodayAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.menu")} · ${t("cook.portal")}` };
}

export default async function CookMenuPage() {
  const cook = await requireApprovedCook("/cook/menu");
  const { t, locale } = await getT(cookMessages);
  const [meals, badges] = await Promise.all([listCookMeals(cook.id), cookBadges(cook.id)]);
  const texts = cookFormTexts(t);
  const active = meals.filter((m) => m.isActive).length;
  const pausedToday = meals.filter((m) => m.isActive && !m.availableToday).length;
  const todayName = WEEKDAYS[locale][riyadhWeekday()];

  return (
    <CookShell
      cook={cook}
      title={t("cook.nav.menu")}
      intro={t("cook.menu.intro", { total: meals.length, active, paused: pausedToday })}
      badges={badges}
      actions={
        <Link className="btn g lg" href="/cook/menu/new">
          <Icon name="plus" /> {t("cook.menu.addMeal")}
        </Link>
      }
    >
      <div className="glass" style={{ padding: "8px 18px" }}>
        {meals.length === 0 ? (
          <Empty icon="menu">{t("cook.menu.empty")}</Empty>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th colSpan={2}>{t("cook.menu.meal")}</th>
                  <th>{t("cook.menu.category")}</th>
                  <th>{t("common.price")}</th>
                  <th>{t("cook.menu.prepTimeShort")}</th>
                  <th style={{ textAlign: "center" }}>
                    {t("common.today")} <span className="xs" style={{ fontWeight: 500 }}>({todayName})</span>
                  </th>
                  <th style={{ textAlign: "center" }}>{t("cook.menu.visible")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {meals.map((m) => (
                  <tr key={m.id} style={m.isActive ? undefined : { opacity: 0.55 }}>
                    <td style={{ width: 60 }}>{m.imageUrl ? <img className="ph" src={m.imageUrl} width={50} height={50} alt="" /> : <span className="nic"><Icon name="menu" /></span>}</td>
                    <td>
                      <Link href={`/cook/menu/${m.id}`} style={{ textDecoration: "none" }}>
                        <b>{m.name}</b>
                      </Link>
                      {!m.imageUrl ? (
                        <div className="xs" style={{ margin: "2px 0" }}>
                          <Link className="chip am" href={`/cook/menu/${m.id}`} style={{ textDecoration: "none" }}>
                            <Icon name="edit" /> {t("cook.menu.photoMissing")}
                          </Link>
                        </div>
                      ) : null}
                      <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                        {m.dailyQuantity !== null ? <Chip tone={portionsLeft(m.dailyQuantity, m.orderedToday) === 0 ? "rd" : "bl"}>{t("cook.menu.portionsLeft", { left: portionsLeft(m.dailyQuantity, m.orderedToday) ?? 0, daily: m.dailyQuantity })}</Chip> : null}
                        <Chip tone={m.weekdays.length ? "gr" : ""}>{weekdaysLabel(m.weekdays, locale, t)}</Chip>
                        {m.allergens.length ? <Chip tone="am">{m.allergens.map((k) => labelOf(ALLERGIES, k, locale)).join(" · ")}</Chip> : null}
                      </div>
                    </td>
                    <td className="sm">{categoryLabel(m.category, locale)}</td>
                    <td>
                      <Money value={m.price} locale={locale} />
                    </td>
                    <td className="sm">{m.prepTimeMinutes !== null ? `${m.prepTimeMinutes} ${t("common.min")}` : <span className="muted">{t("cook.menu.anyTime")}</span>}</td>
                    <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                      {!m.isActive ? (
                        <span className="xs muted">—</span>
                      ) : !m.scheduledToday ? (
                        <span className="xs muted">{t("cook.menu.notScheduledToday")}</span>
                      ) : m.availableToday ? (
                        <ActionForm action={setMealTodayAction} texts={texts} feedback="toast">
                          <Hidden name="mealId" value={m.id} />
                          <Hidden name="available" value="0" />
                          <SubmitBtn className="btn soft sm" pendingText={t("common.loading")}>
                            <Icon name="pause" /> {t("cook.menu.pauseToday")}
                          </SubmitBtn>
                        </ActionForm>
                      ) : (
                        <ActionForm action={setMealTodayAction} texts={texts} feedback="toast">
                          <Hidden name="mealId" value={m.id} />
                          <Hidden name="available" value="1" />
                          <Chip tone="ye">{t("cook.menu.pausedToday")}</Chip>
                          <div>
                            <SubmitBtn className="linkbtn xs" pendingText={t("common.loading")}>
                              {t("cook.menu.unpause")}
                            </SubmitBtn>
                          </div>
                        </ActionForm>
                      )}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <ActionToggle on={m.isActive} label={t("cook.menu.visible")} action={setMealActiveAction.bind(null, m.id)} okText={{ on: t("cook.menu.toast.shown"), off: t("cook.menu.toast.hidden") }} />
                    </td>
                    <td className="r">
                      <Link className="btn l sm" href={`/cook/menu/${m.id}`}>
                        <Icon name="edit" /> {t("common.edit")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </CookShell>
  );
}
