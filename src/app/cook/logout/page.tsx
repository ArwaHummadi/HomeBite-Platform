// Home cook logout confirmation; the POST action does the logout.
import { redirect } from "next/navigation";
import LogoutCard from "@/components/auth/LogoutCard";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { currentCook } from "@/server/auth";
import { logoutAction } from "./actions";

export default async function CookLogoutPage() {
  const me = await currentCook();
  if (!me) redirect("/cook/login");
  const { t } = await getT(cookMessages);
  return (
    <div className="login-wrap">
      <LogoutCard title={t("cook.auth.logoutTitle")} text={t("cook.auth.logoutText")} confirmLabel={t("common.logout")} cancelLabel={t("common.cancel")} cancelHref={me.approvalStatus === "approved" ? "/cook" : "/cook/pending"} pendingLabel={t("common.loading")} action={logoutAction} />
    </div>
  );
}
