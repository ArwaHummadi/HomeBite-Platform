import { defineMessages } from "@/i18n/config";

export const devMailMessages = defineMessages({
  "dev.mail.title": { ar: "بريد التطوير", en: "Development mail" },
  "dev.mail.intro": { ar: "الرسائل التي أرسلتها المنصة أثناء التطوير، محفوظة في صندوق الاختبار داخل قاعدة البيانات بدل إرسالها فعلياً.", en: "Messages the platform sent during development, kept in the test mailbox in the database instead of being delivered." },
  "dev.mail.empty": { ar: "لا توجد رسائل بعد.", en: "No messages yet." },
  "dev.mail.time": { ar: "الوقت", en: "Time" },
  "dev.mail.to": { ar: "إلى", en: "To" },
  "dev.mail.subject": { ar: "الموضوع", en: "Subject" },
  "dev.mail.tag": { ar: "الوسم", en: "Tag" },
  "dev.mail.back": { ar: "كل الرسائل", en: "All messages" },
  "dev.mail.html": { ar: "نسخة HTML", en: "HTML version" },
  "dev.mail.text": { ar: "النص", en: "Text version" },
  "dev.mail.count": { ar: "{n} رسالة", en: "{n} messages" },
  // Links of a mail open in the same tab
  "dev.mail.links": { ar: "روابط الرسالة", en: "Links in the message" },
  "dev.mail.openLink": { ar: "فتح الرابط", en: "Open the link" },
});
