// Test mailbox: e-mails kept in the tool table tool_mail instead of files on
// the container disk, so the web and worker processes share one inbox that survives deploys. It is
// written only while APP_ENV is development or test; the testing tools read it (/dev/mail now, the
// Test Lab inbox later). In production nothing is stored here.
import { prisma } from "@/server/db";
import type { MailMessage } from "./index";

export interface StoredMail extends MailMessage {
  id: number;
  at: string;
  transport: string;
}

type Row = { id: number; sentAt: Date; toAddress: string; subject: string; html: string; text: string | null; tag: string | null; transport: string };

function toStored(r: Row): StoredMail {
  return { id: r.id, at: r.sentAt.toISOString(), to: r.toAddress, subject: r.subject, html: r.html, text: r.text ?? undefined, tag: r.tag ?? undefined, transport: r.transport };
}

/** Saves one e-mail in the inbox and returns its id. */
export async function saveToInbox(msg: MailMessage, transport: "inbox" | "resend"): Promise<number> {
  const r = await prisma.toolMail.create({ data: { toAddress: msg.to, subject: msg.subject, html: msg.html, text: msg.text ?? null, tag: msg.tag ?? null, transport } });
  return r.id;
}

/** Newest first; `to` filters by recipient (exact address, case-insensitive). */
export async function listInbox(limit = 100, filter?: { to?: string }): Promise<StoredMail[]> {
  const rows = await prisma.toolMail.findMany({
    where: filter?.to ? { toAddress: { equals: filter.to.trim(), mode: "insensitive" } } : undefined,
    orderBy: [{ sentAt: "desc" }, { id: "desc" }],
    take: Math.min(Math.max(1, limit), 500),
  });
  return rows.map(toStored);
}

export async function readInboxMail(id: number): Promise<StoredMail | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const r = await prisma.toolMail.findUnique({ where: { id } });
  return r ? toStored(r) : null;
}
