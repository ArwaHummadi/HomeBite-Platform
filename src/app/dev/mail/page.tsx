// /dev/mail: the test mailbox (tool_mail), newest first. Development only (gate.ts); 404 elsewhere.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LangSwitch from "@/components/LangSwitch";
import { getT } from "@/i18n/server";
import { fmtDateTime } from "@/lib/time";
import { listInbox } from "@/server/providers/mail/inbox";
import { devMailEnabled } from "./gate";
import { devMailMessages } from "./messages";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(devMailMessages);
  return { title: t("dev.mail.title") };
}

export default async function DevMailPage() {
  if (!devMailEnabled()) notFound();
  const { t, locale } = await getT(devMailMessages);
  const mails = await listInbox(200);
  return (
    <div className="dev-mail" style={{ minHeight: "100vh", background: "var(--scrbg)" }}>
      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "26px 20px 40px" }}>
        <div className="top">
          <div>
            <h1>{t("dev.mail.title")}</h1>
            <p>{t("dev.mail.intro")}</p>
          </div>
          <div className="row">
            <span className="chip">{t("dev.mail.count", { n: mails.length })}</span>
            <LangSwitch />
          </div>
        </div>
        <div className="card">
          {mails.length === 0 ? (
            <div className="empty">{t("dev.mail.empty")}</div>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("dev.mail.time")}</th>
                    <th>{t("dev.mail.to")}</th>
                    <th>{t("dev.mail.subject")}</th>
                    <th>{t("dev.mail.tag")}</th>
                  </tr>
                </thead>
                <tbody>
                  {mails.map((m) => (
                    <tr key={m.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{fmtDateTime(m.at, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                      <td className="n">{m.to}</td>
                      <td>
                        <Link className="link" href={`/dev/mail/${m.id}`}>
                          {m.subject}
                        </Link>
                      </td>
                      <td>{m.tag ? <span className="chip n">{m.tag}</span> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
