// /dev/mail/[id]: one kept e-mail: its links as buttons (they open in this tab), the HTML in a
// sandboxed frame and the text version. Development only (gate.ts); 404 elsewhere.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { getT } from "@/i18n/server";
import { fmtDateTime } from "@/lib/time";
import { readInboxMail } from "@/server/providers/mail/inbox";
import { devMailEnabled } from "../gate";
import { devMailMessages } from "../messages";

export const dynamic = "force-dynamic";

/** Every http(s) link of the mail, from the HTML and the text version, without duplicates. */
function linksOf(html: string, text?: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/href="(https?:\/\/[^"]+)"/g)) found.add(m[1].replace(/&amp;/g, "&"));
  for (const m of (text ?? "").matchAll(/https?:\/\/\S+/g)) found.add(m[0]);
  return [...found];
}

export default async function DevMailDetailPage({ params }: { params: Promise<{ id: string }> }) {
  if (!devMailEnabled()) notFound();
  const { id } = await params;
  const mail = await readInboxMail(Number(id));
  if (!mail) notFound();
  const { t, locale } = await getT(devMailMessages);
  const links = linksOf(mail.html, mail.text);
  return (
    <div className="dev-mail" style={{ minHeight: "100vh", background: "var(--scrbg)" }}>
      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "26px 20px 40px" }}>
        <Link className="link sm" href="/dev/mail" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Icon name="back" size={16} /> {t("dev.mail.back")}
        </Link>
        <div className="top" style={{ marginTop: 10 }}>
          <div>
            <h1 style={{ fontSize: 26 }}>{mail.subject}</h1>
            <p>
              {t("dev.mail.to")}: <span className="n">{mail.to}</span> · {fmtDateTime(mail.at, locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
              {mail.tag ? (
                <>
                  {" "}
                  · <span className="chip n">{mail.tag}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className="card">
          {links.length ? (
            <>
              <div className="sec" style={{ marginTop: 0 }}>
                {t("dev.mail.links")}
              </div>
              <div className="row" style={{ flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
                {links.map((href) => (
                  <a key={href} className="btn sm" href={href} title={href}>
                    {t("dev.mail.openLink")}
                    <span className="n sm muted" style={{ direction: "ltr" }}>
                      {href.length > 60 ? `${href.slice(0, 57)}…` : href}
                    </span>
                  </a>
                ))}
              </div>
            </>
          ) : null}
          <div className="sec" style={{ marginTop: links.length ? undefined : 0 }}>
            {t("dev.mail.html")}
          </div>
          {/* No scripts in the frame; a link clicked inside it may open in the whole tab. */}
          <iframe title={mail.subject} sandbox="allow-top-navigation-by-user-activation allow-popups" srcDoc={mail.html} style={{ width: "100%", height: 520, border: 0, borderRadius: 14, background: "#fff" }} />
          {mail.text ? (
            <>
              <div className="sec">{t("dev.mail.text")}</div>
              <pre className="n" style={{ direction: "ltr", textAlign: "left", background: "#fff", borderRadius: 14, padding: "12px 14px", margin: 0, fontSize: 13.5, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                {mail.text}
              </pre>
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
