"use client";
// Test accounts: one button logs in as the account and opens its site in a new browser tab. The
// login is a real session after the real status checks (a suspended account is refused).
import type { AccountRow, AccountsByPortal } from "@/server/testlab/accounts";
import { useLab, usePoll } from "../LabContext";
import { Steps, useL, useNames } from "../kit";

type Portal = "customer" | "cook" | "driver" | "admin";
const PORTALS: Portal[] = ["customer", "cook", "driver", "admin"];
const HOME: Record<Portal, string> = { customer: "/", cook: "/cook", driver: "/driver", admin: "/admin" };

interface Data {
  accounts: AccountsByPortal;
  signedIn: Record<Portal, number | null>;
}

export default function AccountsTab() {
  const { api } = useLab();
  const L = useL();
  const names = useNames();
  const { data } = usePoll<Data>("/api/testlab/accounts", 10_000);

  const loginAs = async (portal: Portal, a: AccountRow) => {
    // the new tab is opened at once (a browser blocks a tab opened after waiting), then sent to the site
    const tab = window.open("about:blank", "_blank");
    const r = await api("/api/testlab/accounts", { body: { action: "login_as", portal, id: a.id }, label: `log in as ${portal} #${a.id} ${a.email}` });
    if (r.ok && tab) tab.location.href = HOME[portal];
    else tab?.close();
  };
  const logoutAll = () => void api("/api/testlab/accounts", { body: { action: "logout_all" }, label: "log out of all portals" });

  return (
    <div>
      <Steps
        steps={[L("اختيار الحساب المطلوب من القوائم أدناه.", "Choose an account from the lists below."), L("الضغط على «دخول وفتح الموقع»: يُفتح الموقع بهذا الحساب في تبويب جديد.", "Press «Log in and open»: the site opens with that account in a new browser tab.")]}
        note={L("يمكن فتح حساب عميل وحساب أسرة وحساب سائق في الوقت نفسه، كلٌّ في تبويب. كلمة مرور جميع الحسابات التجريبية: HomeBite123", "A customer, a cook and a driver can be open at the same time, each in its own tab. The password of every demo account is HomeBite123")}
      />
      <div className="tl-row" style={{ marginBottom: 14 }}>
        <button type="button" className="tl-btn warn" onClick={logoutAll}>
          {L("تسجيل الخروج من جميع الحسابات", "Log out of every account")}
        </button>
      </div>
      {PORTALS.map((p) => (
        <div className="tl-card" key={p}>
          <h2>{names.portal(p)}</h2>
          {!data ? <p className="tl-muted">…</p> : null}
          <div className="tl-grid">
            {(data?.accounts[p] ?? []).map((a) => {
              const active = data?.signedIn[p] === a.id;
              const blocked = a.accountStatus !== "active" || (a.approval && a.approval !== "approved");
              return (
                <div className={`tl-acc ${active ? "cur" : ""}`} key={a.id}>
                  <span className="nm">{p === "cook" && a.note ? a.note : a.name}</span>
                  {p === "cook" && a.note ? <span className="tl-muted">{a.name}</span> : null}
                  <span className="em">{a.email}</span>
                  <div className="tl-row">
                    {active ? <span className="tl-chip green">{L("مسجَّل الدخول الآن", "logged in now")}</span> : null}
                    {a.accountStatus !== "active" ? <span className="tl-chip red">{names.account(a.accountStatus)}</span> : null}
                    {a.approval && a.approval !== "approved" ? <span className={`tl-chip ${a.approval === "pending" ? "amber" : "red"}`}>{names.approval(a.approval)}</span> : null}
                    {a.lockedUntil ? <span className="tl-chip red">{L("مقفل مؤقتاً", "locked for now")}</span> : null}
                  </div>
                  <button type="button" className={`tl-btn sm ${blocked ? "" : "go"}`} onClick={() => void loginAs(p, a)}>
                    {L("دخول وفتح الموقع", "Log in and open")} ↗
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
