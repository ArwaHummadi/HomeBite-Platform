"use client";
// What the driver sees of the location sender:
// - LocationStatusLine: the small coloured dot line under the name (Home) and on the order page.
// - LocationAlert: on Home, an alert card with the reason and «إعادة المحاولة» when the position
//   cannot be read or sent, the note «لم يتم تحديث الموقع منذ …، ولن تصل عروض جديدة» when the last
//   stored point is older than the location freshness time (setting), and an "approximate location"
//   line when the browser's accuracy is low (computers place themselves by network address).
// Both read the DriverRuntime of the layout; outside it they render nothing.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useLocale, useT } from "@/i18n/client";
import { fmtElapsedMinutes } from "@/lib/duration";
import { useDriverRuntime, type LocationProblem } from "./DriverRuntime";

/** Accuracy worse than this (metres) is called "approximate". */
export const LOW_ACCURACY_METERS = 500;
/** Accuracy is shown rounded to this many metres. */
const ACCURACY_STEP_METERS = 10;
/** How often the stale note re-checks the time (ms). */
const STALE_TICK_MS = 15_000;

const PROBLEM_TEXT: Record<LocationProblem, string> = {
  denied: "drv.loc.denied",
  insecure: "drv.loc.insecure",
  unsupported: "drv.loc.unsupportedText",
  no_fix: "drv.loc.noFix",
  session: "drv.loc.session",
  server: "drv.loc.server",
};

export function LocationStatusLine() {
  const t = useT();
  const rt = useDriverRuntime();
  const status = rt?.status ?? "off";
  const color = status === "sending" ? "#2F8A47" : status === "error" || status === "unsupported" ? "var(--red)" : "var(--muted)";
  const text = status === "off" ? t("drv.loc.off") : status === "waiting" ? t("drv.loc.waiting") : status === "sending" ? t("drv.loc.sending") : status === "unsupported" ? t("drv.loc.unsupported") : t("drv.loc.error");
  return (
    <span className="xs" style={{ color, display: "inline-flex", alignItems: "center", gap: 5 }} data-test="location-status" data-status={status}>
      <span className="dot8" style={{ background: color }} />
      {text}
    </span>
  );
}

export function LocationAlert({ available }: { available: boolean }) {
  const t = useT();
  const locale = useLocale();
  const rt = useDriverRuntime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), STALE_TICK_MS);
    return () => clearInterval(id);
  }, []);
  if (!rt || now === null) return null;

  const problem = rt.problem;
  const canRetry = problem === "denied" || problem === "no_fix" || problem === "server";
  const staleMs = rt.freshnessMinutes * 60_000;
  const showStale = available && rt.tracking && rt.status !== "waiting" && (rt.lastStoredAt === null || now - rt.lastStoredAt > staleMs);
  const staleText = rt.lastStoredAt === null ? t("drv.loc.never") : t("drv.loc.stale", { time: fmtElapsedMinutes((now - rt.lastStoredAt) / 60_000, locale) });
  const approx = !problem && rt.accuracy !== null && rt.accuracy > LOW_ACCURACY_METERS;

  if (!problem && !showStale && !approx) return null;
  return (
    <div className="stack" style={{ gap: 6, marginBottom: 8 }} data-test="location-alert">
      {problem ? (
        <div className="alert am" role="alert" style={{ alignItems: "center", flexWrap: "wrap" }} data-problem={problem}>
          <Icon name="alert" />
          <div className="sp" style={{ minWidth: 0 }}>
            <b>{t("drv.loc.error")}</b>
            <div>{t(PROBLEM_TEXT[problem])}</div>
          </div>
          {canRetry ? (
            <button type="button" className="btn l sm" onClick={rt.retry}>
              {t("drv.loc.retry")}
            </button>
          ) : problem === "session" ? (
            <Link className="btn l sm" href="/driver/login">
              {t("common.login")}
            </Link>
          ) : null}
        </div>
      ) : null}
      {showStale ? (
        <div className="alert ye" data-test="location-stale">
          <Icon name="clock" />
          <span>{staleText}</span>
        </div>
      ) : null}
      {approx ? (
        <div className="alert ye">
          <Icon name="info" />
          <span>{t("drv.loc.approx")}</span>
        </div>
      ) : null}
    </div>
  );
}
