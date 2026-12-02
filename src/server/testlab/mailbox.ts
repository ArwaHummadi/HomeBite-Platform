// Test Lab mailbox: the e-mails kept in tool_mail while APP_ENV is development or test.
// The in-app replacement for /dev/mail in test. Reads and deletes only; mail is written by the app.
import { prisma } from "@/server/db";
import { readInboxMail } from "@/server/providers/mail/inbox";
import { LabError } from "./errors";
import { linksOf } from "./mail-links";
import { labAudit } from "./audit";

export interface MailRow {
  id: number;
  at: string;
  to: string;
  subject: string;
  tag: string | null;
  transport: string;
}

export interface MailFilter {
  to?: string;
  tag?: string;
}

function where(f: MailFilter) {
  return {
    ...(f.to?.trim() ? { toAddress: { contains: f.to.trim(), mode: "insensitive" as const } } : {}),
    ...(f.tag?.trim() ? { tag: f.tag.trim() } : {}),
  };
}

export async function listMail(f: MailFilter, limit = 100): Promise<{ rows: MailRow[]; tags: string[]; total: number }> {
  const [rows, tags, total] = await Promise.all([
    prisma.toolMail.findMany({ where: where(f), orderBy: [{ sentAt: "desc" }, { id: "desc" }], take: Math.min(Math.max(1, limit), 300), select: { id: true, sentAt: true, toAddress: true, subject: true, tag: true, transport: true } }),
    prisma.toolMail.findMany({ where: { tag: { not: null } }, distinct: ["tag"], select: { tag: true }, orderBy: { tag: "asc" } }),
    prisma.toolMail.count(),
  ]);
  return { rows: rows.map((r) => ({ id: r.id, at: r.sentAt.toISOString(), to: r.toAddress, subject: r.subject, tag: r.tag, transport: r.transport })), tags: tags.map((t) => t.tag!).filter(Boolean), total };
}

/** The newest mail id and the count, for the "new mail" badge. */
export async function mailStats(): Promise<{ count: number; latestId: number }> {
  const [count, latest] = await Promise.all([prisma.toolMail.count(), prisma.toolMail.findFirst({ orderBy: { id: "desc" }, select: { id: true } })]);
  return { count, latestId: latest?.id ?? 0 };
}

export async function getMail(id: number) {
  const m = await readInboxMail(id);
  if (!m) throw new LabError("not_found", 404);
  return { ...m, links: linksOf(m.html, m.text) };
}

export async function deleteMail(id: number): Promise<number> {
  const r = await prisma.toolMail.deleteMany({ where: { id } });
  if (!r.count) throw new LabError("not_found", 404);
  await labAudit("mail.delete", { type: "mail", id });
  return r.count;
}

/** Deletes every mail, or only the ones that match the filter. */
export async function deleteMails(f: MailFilter): Promise<number> {
  const r = await prisma.toolMail.deleteMany({ where: where(f) });
  await labAudit("mail.delete_all", undefined, { count: r.count, filter: f });
  return r.count;
}
