import { Resend } from "resend";
import type { MailProvider } from "./index";

let client: Resend | null = null;

export const resendMail: MailProvider = {
  name: "resend",
  async send(msg) {
    client ??= new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await client.emails.send({
      from: process.env.MAIL_FROM ?? "HomeBite <no-reply@homebite.sa>",
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, id: data?.id };
  },
};
