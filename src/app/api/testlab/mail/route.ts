// Test Lab mailbox. GET ?stats=1 the count and newest id (for the "new mail" badge);
// GET ?id=N one mail with its links; GET ?to=&tag= the list. DELETE {id} one mail, DELETE {all:true, to?, tag?} many.
import { z } from "zod";
import { deleteMail, deleteMails, getMail, listMail, mailStats } from "@/server/testlab/mailbox";
import { idParam, labRoute, parseBody } from "@/server/testlab/route";

export const dynamic = "force-dynamic";

const deleteSchema = z.union([z.object({ id: z.number().int().positive() }), z.object({ all: z.literal(true), to: z.string().max(200).optional(), tag: z.string().max(100).optional() })]);

export const GET = labRoute(async ({ req }) => {
  const q = req.nextUrl.searchParams;
  if (q.get("stats")) return { ...(await mailStats()) };
  if (q.get("id")) return { mail: await getMail(idParam(q.get("id") ?? undefined)) };
  return { ...(await listMail({ to: q.get("to") ?? undefined, tag: q.get("tag") ?? undefined })), ...(await mailStats()) };
});

export const DELETE = labRoute(async ({ body }) => {
  const b = parseBody(deleteSchema, body);
  if ("id" in b) return { result: { deleted: await deleteMail(b.id) } };
  return { result: { deleted: await deleteMails({ to: b.to, tag: b.tag }) } };
});
