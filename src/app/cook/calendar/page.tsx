// /cook/calendar (optionally ?date=YYYY-MM-DD): the production calendar on today or the given day.
import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { cookMessages } from "@/i18n/messages/cook";
import { riyadhDateString } from "@/lib/time";
import { requireApprovedCook } from "@/server/auth";
import CalendarView from "./CalendarView";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT(cookMessages);
  return { title: `${t("cook.nav.calendar")} · ${t("cook.portal")}` };
}

export default async function CookCalendarPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const cook = await requireApprovedCook("/cook/calendar");
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : riyadhDateString();
  return <CalendarView cook={cook} date={date} />;
}
