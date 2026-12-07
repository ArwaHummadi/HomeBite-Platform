// Mail transport.
//   MAIL_PROVIDER=inbox   (default) the e-mail is only kept in the test mailbox (tool_mail table)
//   MAIL_PROVIDER=resend  Resend really sends it (needs RESEND_API_KEY and a verified MAIL_FROM)
//   MAIL_PROVIDER=both    kept in the test mailbox and really sent by Resend, except to the seeded
//                         demo accounts (seed-address.ts), which are only kept. Development and test only.
// While APP_ENV is development or test, every e-mail is also kept in the test mailbox, so the
// testing tools can open links such as password resets. In production nothing is kept, and the
// startup check requires Resend. "file" is still accepted as the old name of "inbox".
import { mailMode, mailTransport, testingToolsEnabled } from "@/server/env";
import { logError } from "@/server/audit";
import { saveToInbox } from "./inbox";
import { resendMail } from "./resend";
import { isSeedAddress } from "./seed-address";

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** free tag for the testing tools, e.g. "notify.order_accepted" */
  tag?: string;
}

export interface MailProvider {
  readonly name: "resend";
  send(msg: MailMessage): Promise<{ ok: boolean; id?: string; error?: string }>;
}

/** Sends (or keeps) one e-mail. Never throws: a failure is logged and the user's action goes on. */
export async function sendMail(msg: MailMessage): Promise<void> {
  const transport = mailMode() === "both" && isSeedAddress(msg.to) ? "inbox" : mailTransport();
  if (transport === "inbox" || testingToolsEnabled()) {
    try {
      await saveToInbox(msg, transport);
    } catch (err) {
      logError("mail.inbox", err, { tag: msg.tag });
    }
  }
  if (transport !== "resend") return;
  try {
    const r = await resendMail.send(msg);
    if (!r.ok) logError("mail.send", new Error(r.error ?? "send failed"), { tag: msg.tag });
  } catch (err) {
    logError("mail.send", err, { tag: msg.tag });
  }
}
