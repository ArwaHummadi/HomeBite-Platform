"use client";
// The Test Lab page («مختبر الاختبار»): a header, the list of tools at the side and the chosen tool.
// Written for the team: plain words, Arabic or English with the site language, and a short
// "how to use it" box at the top of every tool. The developer tools sit in a second group.
import type { LabEnvInfo } from "@/server/testlab/env-info";
import LangSwitchButton from "@/components/LangSwitchButton";
import { LabProvider, useLab } from "./LabContext";
import { LabLangProvider, More, useL, useLabLang, type LabLang } from "./kit";
import MailWatch from "./MailWatch";
import { LAB_TABS } from "./registry";

function ActionRecord() {
  const { log, clearLog } = useLab();
  const L = useL();
  return (
    <More label={L("سجل العمليات (للمطوّرين)", "Record of actions (for developers)")}>
      <div className="tl-row" style={{ marginBottom: 8 }}>
        <button type="button" className="tl-btn sm" onClick={clearLog}>
          {L("مسح السجل", "Clear")}
        </button>
      </div>
      <div className="tl-console" aria-label="record of actions">
        {log.length === 0 ? <div className="ln">-</div> : null}
        {[...log].reverse().map((l) => (
          <div key={l.id} className={`ln ${l.error ? "err" : "ok"}`}>
            {l.at} {l.method ? `${l.method} ${l.path} -> ` : ""}
            <b>{l.status || ""}</b>
            {l.ms ? ` (${l.ms} ms)` : ""} {l.text}
          </div>
        ))}
      </div>
    </More>
  );
}

function Shell({ env }: { env: LabEnvInfo }) {
  const { tab, setTab, api, toast } = useLab();
  const L = useL();
  const lang = useLabLang();
  const active = LAB_TABS.find((t) => t.id === tab) ?? LAB_TABS[0];
  const lock = async () => {
    await api("/api/testlab/unlock", { method: "DELETE", body: {}, quiet: true });
    window.location.reload();
  };
  const Tool = active.Component;
  const main = LAB_TABS.filter((t) => t.group === "main");
  const other = lang === "ar" ? "en" : "ar";
  const portals: [string, string][] = [
    ["/", L("موقع العميل", "Customer site")],
    ["/cook", L("الأسرة المنتجة", "Home cook")],
    ["/driver", L("السائق", "Driver")],
    ["/admin", L("الإدارة", "Admin")],
  ];
  return (
    <>
      <MailWatch />
      <header className="tl-head">
        <span className="tl-title">{L("مختبر الاختبار", "Test Lab")}</span>
        <span className="tl-badge">{env.appEnv === "development" ? L("نسخة التطوير", "development copy") : L("موقع تجريبي", "test site")}</span>
        <span className="tl-sp" />
        <div className="tl-links">
          {portals.map(([href, label]) => (
            <a key={href} className="tl-btn sm" href={href} target="_blank" rel="noopener noreferrer">
              {label} ↗
            </a>
          ))}
          <LangSwitchButton className="tl-btn sm" to={other} label={other === "en" ? "English" : "العربية"} fallbackHref={`/api/locale?locale=${other}&next=${encodeURIComponent("/testlab")}`} />
          {env.keyRequired ? (
            <button type="button" className="tl-btn sm" onClick={() => void lock()}>
              {L("قفل المختبر", "Lock")}
            </button>
          ) : null}
        </div>
      </header>
      <div className="tl-frame">
        <nav className="tl-nav" role="tablist" aria-label={L("أدوات المختبر", "Test Lab tools")}>
          {main.map((t, i) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === active.id} onClick={() => setTab(t.id)}>
              <i>{i + 1}</i>
              {lang === "ar" ? t.labelAr : t.label}
            </button>
          ))}
        </nav>
        <main className="tl-main" role="tabpanel">
          <h1>{lang === "ar" ? active.labelAr : active.label}</h1>
          <p className="tl-lead">{lang === "ar" ? active.titleAr : active.title}</p>
          <Tool />
          <ActionRecord />
        </main>
      </div>
      {toast ? (
        <div className={`tl-toast ${toast.error ? "bad" : ""}`} role="status">
          {toast.text}
        </div>
      ) : null}
    </>
  );
}

export default function TestLabApp({ env, initialTab, initialOrder, lang }: { env: LabEnvInfo; initialTab: string | null; initialOrder: number | null; lang: LabLang }) {
  return (
    <LabLangProvider lang={lang}>
      <LabProvider initialTab={initialTab} initialOrder={initialOrder}>
        <Shell env={env} />
      </LabProvider>
    </LabLangProvider>
  );
}
