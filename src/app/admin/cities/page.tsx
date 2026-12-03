// Cities: the reference list with inline edit per row and an add form.
import type { Metadata } from "next";
import { adminTexts } from "@/components/admin/texts";
import ActionForm, { FieldErr } from "@/components/auth/ActionForm";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Chip, Field, Input } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { requireAdmin } from "@/server/auth";
import { cities } from "@/server/services";
import { adminBadges } from "@/server/services/admin-views";
import AdminShell from "../AdminShell";
import { addCityAction, updateCityAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.cities")} · ${t("adm.portal")}` };
}

export default async function CitiesPage() {
  const admin = await requireAdmin("/admin/cities");
  const { t } = await getT(adminMessages);
  const [rows, badges] = await Promise.all([cities.listCities(), adminBadges()]);
  const texts = adminTexts(t, { added: t("adm.city.added"), updated: t("adm.city.updated"), city_taken: t("adm.city.taken") });

  return (
    <AdminShell admin={admin} title={t("adm.nav.cities")} intro={t("adm.city.intro")} badges={badges}>
      <div className="row" style={{ gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="glass" style={{ flex: "2 1 460px", padding: "14px 18px" }}>
          <div className="card-h">
            <b>{t("adm.nav.cities")}</b>
            <span className="sp" />
            <Chip>{t("adm.city.count", { n: rows.length })}</Chip>
          </div>
          <div className="ord h">
            <span style={{ width: 60 }}>{t("adm.number")}</span>
            <span style={{ flex: 1 }}>{t("adm.city.nameAr")}</span>
            <span style={{ flex: 1 }}>{t("adm.city.nameEn")}</span>
            <span style={{ width: 90 }} />
          </div>
          {rows.map((c) => (
            <ActionForm key={c.id} action={updateCityAction} texts={texts} className="ord" style={{ gap: 10 }} feedback="toast">
              <input type="hidden" name="id" value={c.id} />
              <b className="n" style={{ width: 60 }}>
                #{c.id}
              </b>
              <div style={{ flex: 1 }}>
                <input className="in" name="nameAr" defaultValue={c.nameAr} required maxLength={80} aria-label={t("adm.city.nameAr")} style={{ minHeight: 40 }} />
                <FieldErr name="nameAr" />
              </div>
              <div style={{ flex: 1 }}>
                <input className="in ltr" name="nameEn" defaultValue={c.nameEn} required maxLength={80} aria-label={t("adm.city.nameEn")} style={{ minHeight: 40 }} />
                <FieldErr name="nameEn" />
              </div>
              <SubmitBtn className="btn soft sm" pendingText={t("common.loading")}>
                <Icon name="edit" /> {t("common.save")}
              </SubmitBtn>
            </ActionForm>
          ))}
        </div>
        <div className="glass" style={{ flex: "1 1 280px", padding: "16px 18px" }}>
          <div className="card-h">
            <b>{t("adm.city.add")}</b>
          </div>
          <ActionForm action={addCityAction} texts={texts} resetOnSuccess>
            <Field label={t("adm.city.nameAr")}>
              <Input name="nameAr" required maxLength={80} />
              <FieldErr name="nameAr" />
            </Field>
            <Field label={t("adm.city.nameEn")}>
              <Input name="nameEn" ltr required maxLength={80} />
              <FieldErr name="nameEn" />
            </Field>
            <SubmitBtn className="btn" pendingText={t("common.loading")}>
              <Icon name="plus" /> {t("common.add")}
            </SubmitBtn>
          </ActionForm>
        </div>
      </div>
    </AdminShell>
  );
}
