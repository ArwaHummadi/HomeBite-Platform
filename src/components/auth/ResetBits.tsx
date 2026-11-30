// Shared parts of the "forgot password" and "reset password" pages of the four portals.
// Server components and helpers; each portal keeps its own frame.
// - The forgot page says how long the link stays valid (setting password_reset_link_minutes) and,
//   outside production, where the test mail arrives (development also links the mail viewer).
// - The reset page checks the link when it opens: a dead link shows «طلب رابط جديد» instead of the form.
import Link from "next/link";
import { Icon } from "@/components/icons";
import { formTexts } from "@/components/auth/formState";
import { int } from "@/domain/settings";
import type { TFunction } from "@/i18n/config";
import { isDevelopment, testingToolsEnabled } from "@/server/env";
import { getSettings } from "@/server/settings";

/** Subtitle of the forgot page with the link validity from the settings. */
export async function forgotSubtitle(t: TFunction): Promise<string> {
  const minutes = int(await getSettings(), "password_reset_link_minutes");
  return t("common.forgot.sub", { minutes });
}

/** Form texts of the forgot page: outside production the "sent" line also says where the mail is. */
export function forgotTexts(t: TFunction): Record<string, string> {
  const texts = formTexts(t);
  if (testingToolsEnabled()) texts.sent = `${t("common.resetSent")} ${t("common.testMail.where")}`;
  return texts;
}

/** Development only: a link to the mail viewer under the forgot form (404 in test and production). */
export function TestMailLink({ t }: { t: TFunction }) {
  if (!isDevelopment()) return null;
  return (
    <div className="center xs muted" style={{ marginTop: 10 }}>
      <Link className="link" href="/dev/mail" target="_blank" rel="noreferrer">
        {t("common.testMail.open")}
      </Link>
    </div>
  );
}

/** The reset page for a link that is wrong, used or expired: a card with «طلب رابط جديد». */
export function ResetLinkInvalid({ t, forgotHref, loginHref, buttonClass = "btn g w lg" }: { t: TFunction; forgotHref: string; loginHref: string; buttonClass?: string }) {
  return (
    <div className="center" role="alert" data-testid="reset-invalid" style={{ padding: "8px 0" }}>
      <div className="erricon am">
        <Icon name="clock" />
      </div>
      <b className="errt">{t("common.resetLink.expiredTitle")}</b>
      <p className="errm">{t("common.resetLink.expiredText")}</p>
      <Link href={forgotHref} className={buttonClass}>
        {t("common.resetLink.requestNew")}
      </Link>
      <div style={{ marginTop: 14, fontSize: 15 }}>
        <Link className="link" href={loginHref}>
          {t("common.login")}
        </Link>
      </div>
    </div>
  );
}
