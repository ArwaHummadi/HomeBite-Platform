// /cook/calendar/[date]: the production calendar opened on one day (links from the day cards,
// the dashboard and the capacity e-mails).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { fmtDate } from "@/lib/time";
import { getLocale } from "@/i18n/server";
import { requireApprovedCook } from "@/server/auth";
import CalendarView from "../CalendarView";

export async function generateMetadata({ params }: { params: Promise<{ date: string }> }): Promise<Metadata> {
  const { date } = await params;
  const { t } = await getT(cookMessages);
  const locale = await getLocale();
  return { title: `${t("cook.nav.calendar")} · ${/^\d{4}-\d{2}-\d{2}$/.test(date) ? fmtDate(date, locale) : ""}` };
}

export default async function CookCalendarDayPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const cook = await requireApprovedCook(`/cook/calendar/${date}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) notFound();
  return <CalendarView cook={cook} date={date} />;
}
