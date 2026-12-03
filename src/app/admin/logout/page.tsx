// Administrator logout confirmation; the POST action does the logout.
import { redirect } from "next/navigation";
import LogoutCard from "@/components/auth/LogoutCard";
import { getT } from "@/i18n/server";
import { adminMessages } from "@/i18n/messages/admin";
import { currentAdmin } from "@/server/auth";
import { logoutAction } from "./actions";

export default async function AdminLogoutPage() {
  if (!(await currentAdmin())) redirect("/admin/login");
  const { t } = await getT(adminMessages);
  return (
    <div className="login-wrap">
      <LogoutCard title={t("adm.auth.logoutTitle")} text={t("adm.auth.logoutText")} confirmLabel={t("common.logout")} cancelLabel={t("common.cancel")} cancelHref="/admin" pendingLabel={t("common.loading")} action={logoutAction} />
    </div>
  );
}
