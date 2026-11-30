// "Session ended" notice of the four login pages. The login redirect of
// require*() adds ?expired=1 when the browser still had the portal's cookie (time, password
// change or suspension), so the visitor knows why the form appeared; after login they return to
// the page in ?next=. Reads the address from the middleware header, so pages need no prop.
import { headers } from "next/headers";
import { Alert } from "@/components/ui";
import { getT } from "@/i18n/server";

export default async function SessionNotice() {
  const h = await headers();
  const path = h.get("x-pathname") ?? "";
  const q = path.includes("?") ? new URLSearchParams(path.slice(path.indexOf("?") + 1)) : null;
  if (q?.get("expired") !== "1") return null;
  const { t } = await getT();
  return (
    <div role="status" style={{ marginBottom: 14 }}>
      <Alert tone="am" icon="clock">
        {t("common.sessionExpired")}
      </Alert>
    </div>
  );
}
