// /testlab: the full-page Test Lab. The server decides access first: 404 in
// production, the passcode screen when the lab is locked (test, or development with TESTLAB_KEY
// set), otherwise the tools. ?tab=<id>&order=<id> opens a tab on an order.
import { notFound } from "next/navigation";
import { labAccess } from "@/server/testlab/guard";
import { labEnvInfo } from "@/server/testlab/env-info";
import TestLabApp from "@/components/testlab/TestLabApp";
import UnlockForm from "@/components/testlab/UnlockForm";
import { getLocale } from "@/i18n/server";

export const dynamic = "force-dynamic";

export default async function TestLabPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await labAccess();
  if (access === "not_found") notFound();
  const env = labEnvInfo();
  const lang = (await getLocale()) === "en" ? "en" : "ar";
  if (access !== "open") return <UnlockForm state={access} env={env} lang={lang} />;
  const q = await searchParams;
  const tab = typeof q.tab === "string" ? q.tab : null;
  const order = typeof q.order === "string" && /^\d+$/.test(q.order) ? Number(q.order) : null;
  return <TestLabApp env={env} initialTab={tab} initialOrder={order} lang={lang} />;
}
