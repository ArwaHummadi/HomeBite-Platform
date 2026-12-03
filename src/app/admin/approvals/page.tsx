// Approvals (D2 I.10 "Approve or Reject Account Application"; D3 17 "بانتظار الموافقة" and 3.2
// signed document links): pending cooks and drivers with their documents, approve / reject with reason.
import type { Metadata } from "next";
import ConfirmAction from "@/components/admin/ConfirmAction";
import PageNotice, { pageParam } from "@/components/admin/PageNotice";
import { adminTexts } from "@/components/admin/texts";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { Avatar, Chip, Empty } from "@/components/ui";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { fmtDateTime } from "@/lib/time";
import { requireAdmin } from "@/server/auth";
import { accounts } from "@/server/services";
import { adminBadges } from "@/server/services/admin-views";
import { vehicleLabel } from "@/domain/vehicle";
import AdminShell from "../AdminShell";
import { approveAction, rejectAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(adminMessages);
  return { title: `${t("adm.nav.approvals")} · ${t("adm.portal")}` };
}

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin("/admin/approvals");
  const sp = await searchParams;
  const { t, locale } = await getT(adminMessages);
  const [pending, badges] = await Promise.all([accounts.listPendingApprovals(), adminBadges()]);
  const texts = adminTexts(t, { approved: t("adm.appr.approved"), done: t("adm.appr.rejected") });
  const cooks = pending.filter((p) => p.kind === "cook");
  const drivers = pending.filter((p) => p.kind === "driver");

  const section = (title: string, rows: typeof pending) => (
    <div className="glass" style={{ padding: "16px 18px", marginTop: 16 }}>
      <div className="card-h">
        <b>{title}</b>
        <span className="sp" />
        <Chip>{rows.length}</Chip>
      </div>
      {rows.length === 0 ? (
        <Empty icon="shield">{t("adm.appr.empty")}</Empty>
      ) : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("adm.appr.applicant")}</th>
                <th>{t("common.email")}</th>
                <th>{t("adm.appr.documents")}</th>
                <th>{t("adm.createdAt")}</th>
                <th className="r">{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={`${p.kind}-${p.id}`} data-kind={p.kind} data-id={p.id}>
                  <td>
                    <div className="row" style={{ gap: 10 }}>
                      <Avatar name={p.kind === "cook" ? p.summary.kitchenName : p.fullName} size={40} />
                      <div>
                        <b>{p.kind === "cook" ? p.summary.kitchenName : p.fullName}</b>
                        <div className="xs muted sm">
                          {p.kind === "cook" ? (
                            <>
                              {t("adm.appr.owner")}: {p.fullName} · {locale === "ar" ? p.summary.cityAr : p.summary.cityEn} · {p.summary.district}
                            </>
                          ) : (
                            <>
                              {t("adm.appr.vehicle")}: {vehicleLabel(p.summary.vehicleType, locale)} · {t("adm.appr.plate")}: <span className="n">{p.summary.plateNumber}</span>
                            </>
                          )}
                        </div>
                        {p.kind === "cook" && p.summary.bio ? (
                          <div className="sm muted" style={{ maxWidth: 420 }}>
                            {p.summary.bio}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="n">{p.email}</span>
                    <div className="sm muted n">{p.phone}</div>
                  </td>
                  <td>
                    {p.documents.map((d, i) => (
                      <span key={d.label}>
                        {i > 0 ? " · " : ""}
                        {d.url ? (
                          <a className="link" href={d.url} target="_blank" rel="noopener noreferrer">
                            {t(`adm.appr.doc.${d.label}`)}
                          </a>
                        ) : (
                          <span className="muted">{t(`adm.appr.doc.${d.label}`)}</span>
                        )}
                      </span>
                    ))}
                    {p.kind === "cook" && p.summary.mapsLink ? (
                      <>
                        {" · "}
                        <a className="link" href={p.summary.mapsLink} target="_blank" rel="noopener noreferrer">
                          {t("adm.appr.maps")}
                        </a>
                      </>
                    ) : null}
                  </td>
                  <td className="sm muted">{fmtDateTime(p.createdAt, locale)}</td>
                  <td className="r">
                    <div className="row" style={{ gap: 6, justifyContent: "flex-end" }}>
                      <ConfirmAction action={rejectAction} texts={texts} hidden={{ kind: p.kind, id: p.id }} label={t("adm.appr.reject")} confirmLabel={t("adm.appr.rejectConfirm")} title={t("adm.appr.rejectTitle")} message={t("adm.appr.rejectMsg")} reason={{ name: "reason", label: t("adm.appr.reasonLabel") }} />
                      <form action={approveAction}>
                        <input type="hidden" name="kind" value={p.kind} />
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="back" value="/admin/approvals" />
                        <SubmitBtn className="btn sm" pendingText={t("common.loading")}>
                          <Icon name="check" /> {t("adm.appr.approve")}
                        </SubmitBtn>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <AdminShell admin={admin} title={t("adm.nav.approvals")} intro={t("adm.appr.intro")} badges={badges}>
      <PageNotice done={pageParam(sp.done)} error={pageParam(sp.error)} texts={texts} />
      {section(t("adm.appr.cooks"), cooks)}
      {section(t("adm.appr.drivers"), drivers)}
    </AdminShell>
  );
}
