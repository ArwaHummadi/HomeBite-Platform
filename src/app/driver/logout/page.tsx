// Driver logout confirmation; the POST action does the logout. The text says how long the status
// stays "available" after logging out (setting logout_grace_minutes).
import { redirect } from "next/navigation";
import PhoneShell from "@/components/PhoneShell";
import AuthHead from "@/components/auth/AuthHead";
import LogoutCard from "@/components/auth/LogoutCard";
import { getT } from "@/i18n/server";
import { driverMessages } from "@/i18n/messages/driver";
import { fmtSpanMinutes } from "@/lib/duration";
import { currentDriver } from "@/server/auth";
import { logoutGraceMinutes } from "@/server/services/availability";
import { logoutAction } from "./actions";

export default async function DriverLogoutPage() {
  const me = await currentDriver();
  if (!me) redirect("/driver/login");
  const { t, locale } = await getT(driverMessages);
  const back = me.approvalStatus === "approved" ? "/driver/account" : "/driver/pending";
  const text = me.isAvailable ? t("drv.auth.logoutGrace", { time: fmtSpanMinutes(await logoutGraceMinutes(), locale) }) : t("drv.auth.logoutText");
  return (
    <PhoneShell>
      <AuthHead close={back} />
      <div style={{ marginTop: 40 }}>
        <LogoutCard title={t("drv.auth.logoutTitle")} text={text} confirmLabel={t("common.logout")} cancelLabel={t("common.cancel")} cancelHref={back} pendingLabel={t("common.loading")} action={logoutAction} />
      </div>
    </PhoneShell>
  );
}
