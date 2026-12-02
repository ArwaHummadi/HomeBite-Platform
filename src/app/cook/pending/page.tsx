// Shown to a logged-in cook whose registration is pending or rejected (D2 I.1 step 6, D3 09 note).
// Approved cooks are sent to the dashboard.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import AuthDesk from "@/components/auth/AuthDesk";
import { SubmitBtn } from "@/components/FormBits";
import { Icon } from "@/components/icons";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { requireCook } from "@/server/auth";
import { logoutAction } from "../logout/actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: t("cook.auth.pendingTitle") };
}

export default async function CookPendingPage() {
  const cook = await requireCook("/cook/pending");
  if (cook.approvalStatus === "approved") redirect("/cook");
  const { t, locale } = await getT(cookMessages);
  const rejected = cook.approvalStatus === "rejected";
  return (
    <AuthDesk
      art={
        <>
          <span className="chip wh" style={{ alignSelf: "flex-start", marginTop: 30 }}>
            <Icon name="cooks" /> {t("cook.portal")}
          </span>
          <h1>{cook.kitchenName}</h1>
          <p style={{ margin: "6px 0 0", color: "#2E3830" }}>
            {locale === "ar" ? cook.city.nameAr : cook.city.nameEn} · {cook.district}
          </p>
        </>
      }
    >
      <span className={`chip ${rejected ? "rd" : "am"}`}>
        <Icon name={rejected ? "alert" : "clock"} /> {t(`approval.${cook.approvalStatus}`)}
      </span>
      <h2 style={{ margin: "14px 0 12px" }}>{rejected ? t("cook.auth.rejectedTitle") : t("cook.auth.pendingTitle")}</h2>
      <p className="muted" style={{ margin: "0 0 16px", lineHeight: 1.8 }}>
        {rejected ? t("cook.auth.rejectedText") : t("cook.auth.pendingText")}
      </p>
      {rejected && cook.rejectionReason ? (
        <div className="alert rdw mb">
          <Icon name="alert" />
          <div>
            <b>{t("cook.auth.rejectionReason")}</b>
            <div>{cook.rejectionReason}</div>
          </div>
        </div>
      ) : (
        <div className="alert ye mb">
          <Icon name="info" />
          <span>{t("cook.auth.loginNote")}</span>
        </div>
      )}
      {rejected ? (
        <Link className="btn g w lg" href="/cook/pending/update" data-testid="resubmit">
          <Icon name="edit" /> {t("cook.auth.resubmitBtn")}
        </Link>
      ) : null}
      <form action={logoutAction} style={{ marginTop: 22 }}>
        <SubmitBtn className="btn l" pendingText={t("common.loading")}>
          <Icon name="lock" /> {t("common.logout")}
        </SubmitBtn>
      </form>
    </AuthDesk>
  );
}
