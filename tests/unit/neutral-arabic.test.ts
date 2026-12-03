// Style check for every Arabic text a user can read: no feminine or masculine address.
// The rules and examples are in docs/ARABIC-STYLE.md. A failure names the key and the text.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { common } from "@/i18n/messages/common";
import { adminMessages } from "@/i18n/messages/admin";
import { cookMessages } from "@/i18n/messages/cook";
import { customerMessages } from "@/i18n/messages/customer";
import { driverMessages } from "@/i18n/messages/driver";
import { mailMessages } from "@/i18n/messages/mail";
import { devMailMessages } from "@/app/dev/mail/messages";
import { payMessages } from "@/app/pay/[paymentId]/messages";
import { SETTING_DEFS } from "@/domain/settings";

// A second-person command starts a clause. The verbs are listed without diacritics, without the
// optional feminine ending (ي) and without the "و" or "ف" prefix; all three are handled below.
const COMMAND_VERBS = [
  "اكتب", "اختر", "أدخل", "ادخل", "سجّل", "ادفع", "أكمل", "اكمل", "احذف", "حاول", "تأكد", "انتظر",
  "اطلب", "أضف", "اضف", "أنشئ", "انشئ", "ارفع", "اضغط", "انقر", "اترك", "حدّد",
  "راجع", "تحقّق", "أعد", "اعد", "أرسل", "ارسل", "افتح", "ابحث", "استخدم", "اقرأ", "تابع",
  "جرّب", "ابدأ", "ابدا", "أرفق", "ارفق", "اسحب", "اعرض", "انسخ", "اضبط", "أغلق", "اغلق", "فعّل",
  "عدّل", "انتقل", "قدّم", "شارك", "اذكر", "اقبل", "ارفض", "اشترِ", "اشتر", "احجز", "ابق",
  "أخبر", "اخبر", "استعرض", "اتصل", "اعتمد", "أبلغ", "ابلغ", "تفضّل", "شاهد", "تذكّر",
  "لاحظ", "احفظ", "استلم", "سلّم", "ارجع", "احصل", "انضم", "تواصل", "اطّلع", "اطلع", "أوقف", "اوقف",
  "أزل", "امسح", "ألغِ", "الغ", "اجعل", "خذ", "تجاهل", "أكّد", "ثبّت", "استمر", "صحّح",
  "أعطِ", "اعط", "اسمح", "امنح", "أنهِ", "اعتذر", "كرّر", "تأكّد", "حمّل", "اسأل", "اشرح", "اطبع",
  "أبق", "افحص", "اقترح", "اعرف", "ادعم", "اتبع", "ضع", "قيّم", "الصق", "جهّز", "حدّث", "حوّل", "انقل", "غيّر", "ارسل", "أعد", "استعد", "انظر",
];
// Commands that read like a status word once the diacritics are removed (the past tense «استلم السائق»).
const COMMAND_EXCEPTIONS = new Set<string>(["استلم"]);

// Anywhere in a text: second-person pronouns, verbs and attached pronouns.
const ADDRESS_WORDS = [
  "أنت", "أنتِ", "انت", "أنتم", "أنتما", "يمكنك", "يمكنكم", "يمكنكِ", "لديك", "لديكم", "عليك", "عليكم", "تريد", "تريدين",
  "تستطيع", "تستطيعين", "تحتاجين", "ألغيت", "أغلقت", "استلمت", "أنهيت", "اخترت", "حجزت", "أكملت", "أرسلت", "احتجت", "أردت", "دفعت", "سلمت", "أضفت", "اشتريت", "ترغب", "ترغبين", "تود", "حسابك", "متأكد", "متأكدة",
  "لك", "لكِ", "بك", "منك", "إليك", "اليك", "معك", "عنك", "عندك", "فيك", "منكم", "لكم", "بكم", "إليكم", "معكم",
];
// Phrases of the form "did not / do not + a second-person verb".
const NEGATED_VERBS = ["تحجز", "تحدد", "تنتظر", "تدخل", "تكتب", "تختار", "تطلب", "تلغي", "تؤكد", "تتأكد", "تستلم", "تنس", "تدفع", "تكمل", "تسجل", "تنشئ", "تضغط", "تفتح", "تغلق", "تنسى"];
// Words ending in the letter ك that are not the attached "you" pronoun.
const KAF_EXCEPTIONS = [
  "ذلك", "مالك", "كذلك", "مشترك", "شريك", "ملك", "مسلك", "أسلاك", "تحريك", "سلوك", "مبارك", "بنك", "تلك", "هنالك",
  "هناك", "أولئك", "تمسك", "تحرك", "اشتراك", "استهلاك", "إمساك", "تماسك", "إدراك", "احتكاك", "ارتباك", "تشارك", "مشارك",
  "متشابك", "تبوك", "أسماك", "يترك", "تترك", "شراك", "تسوك", "سبك", "مشتركك", "مكتبك",
];

// Accepted exceptions: key -> words allowed in that text. Empty on purpose: the tab names
// (حسابي، طلباتي) are possessive nouns of the user's own menu, not address, so no pattern flags them.
export const ALLOW: Record<string, string[]> = {};

type Entry = { key: string; text: string };

function collect(): Entry[] {
  const out: Entry[] = [];
  const add = (m: Record<string, { ar: string; en: string }>) => {
    for (const [key, v] of Object.entries(m)) out.push({ key, text: v.ar });
  };
  add(common);
  add(adminMessages);
  add(cookMessages);
  add(customerMessages);
  add(driverMessages);
  add(mailMessages);
  add(devMailMessages);
  add(payMessages);
  for (const d of SETTING_DEFS) {
    out.push({ key: `setting.${d.key}.label`, text: d.label.ar });
    out.push({ key: `setting.${d.key}.description`, text: d.description.ar });
  }
  return out;
}

const DIACRITICS = /[ً-ْٰ]/g;
const strip = (s: string): string => s.replace(DIACRITICS, "");

// The ambiguous ones are matched with their shadda, which a verbal noun such as «تسجيل» never has.
// A verb written with a shadda (such as «سجّل») is matched with its shadda: without it the word is a noun
// («سجل», a record) or another word («غيّر» against «غير»). A verbal noun such as «تسجيل» has no shadda.
const SHADDA_COMMANDS = new Set(COMMAND_VERBS.filter((v) => v.includes("ّ")));
const COMMANDS = new Set(COMMAND_VERBS.filter((v) => !v.includes("ّ")).map(strip).filter((v) => !COMMAND_EXCEPTIONS.has(v)));
const ADDRESS = new Set(ADDRESS_WORDS.map(strip));
const KAF_OK = new Set(KAF_EXCEPTIONS.map(strip));
const NEGATED = new RegExp(`(?:^|\\s)(?:لم|لن|لا|ما)\\s+(?:${NEGATED_VERBS.map(strip).join("|")})(?=\\s|$|[.،؟!])`);

/** Returns the problems found in one Arabic text (empty when it is neutral). */
export function problemsOf(text: string): string[] {
  const found: string[] = [];
  // 1. a command at the start of a clause (after a stop, a comma, a dash, a bracket or the start)
  for (const clause of text.split(/[،؛.:؟!\-—·\n()«»"]+/)) {
    // the first word of the clause, and the word after «أو» / «ثم» / «و» (a second command in the same clause)
    const parts = clause.trim().split(/\s+/);
    const heads = [parts[0] ?? ""];
    for (let i = 1; i < parts.length; i++) if (/^(أو|ثم|و)$/.test(parts[i - 1])) heads.push(parts[i]);
    for (const first of heads) {
      if (!first || first.includes("ُ")) continue; // a passive past tense such as «أُنشئ» is a status
      const w = strip(first).replace(/[^ء-ي]/g, "");
      // the bare word, without the «و»/«ف» prefix, without the feminine ending, without an object pronoun
      const variants = new Set<string>([w]);
      if ((w.startsWith("و") || w.startsWith("ف")) && w.length > 3) variants.add(w.slice(1));
      for (const v of [...variants]) {
        if (v.endsWith("ي") && v.length > 3) variants.add(v.slice(0, -1));
        const m = v.match(/^(.{3,}?)(ها|هم|هما|ه|ني)$/);
        if (m) variants.add(m[1]);
      }
      const rawFirst = first.replace(/[^ء-يً-ْ]/g, "").replace(/َ|ِ/g, "");
      const raws = new Set<string>([rawFirst]);
      if (/^[وف]/.test(rawFirst)) raws.add(rawFirst.slice(1));
      for (const r of [...raws]) {
        raws.add(r.replace(/ي$/, ""));
        const m = r.match(/^(.{3,}?)(ها|هم|هما|ه|ني)$/);
        if (m) raws.add(m[1]);
      }
      for (const r of raws) if (SHADDA_COMMANDS.has(r)) found.push(`command «${first}»`);
      for (const v of variants) if (COMMANDS.has(v)) found.push(`command «${first}»`);
    }
  }
  // 2. negated second-person verbs
  const neg = NEGATED.exec(text.replace(/[ً-َِ-ْٰ]/g, ""));
  if (neg) found.push(`negated verb «${neg[0].trim()}»`);
  // 3. address words and the attached pronoun anywhere
  for (const tok of strip(text).match(/[ء-ي]+/g) ?? []) {
    if (ADDRESS.has(tok)) found.push(`address «${tok}»`);
    else if (tok.length >= 4 && tok.endsWith("ك") && !KAF_OK.has(tok) && !KAF_OK.has(tok.replace(/^[وفبلك]/, "")) && !KAF_OK.has(tok.replace(/^ال/, ""))) {
      found.push(`attached pronoun «${tok}»`);
    }
  }
  return found;
}

describe("neutral Arabic", () => {
  const entries = collect();

  it("loads the texts", () => {
    expect(entries.length).toBeGreaterThan(1000);
  });

  it("has no second-person address in any Arabic message", () => {
    const failures: string[] = [];
    for (const { key, text } of entries) {
      const allowed = ALLOW[key] ?? [];
      const bad = problemsOf(text).filter((p) => !allowed.some((a) => p.includes(`«${a}»`)));
      if (bad.length) failures.push(`${key}: ${bad.join(", ")} -> ${text}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("has no second-person address in the seed texts or in Arabic written inside pages and components", () => {
    const failures: string[] = [];
    const roots = ["prisma/seed", "src/app", "src/components", "src/server", "src/domain"];
    const skip = /(^|\/)(testlab|messages)(\/|\.|$)|i18n|settings\.ts$|(^|\/)api(\/|$)/;
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const f = path.join(dir, n);
        return statSync(f).isDirectory() ? walk(f) : /\.(ts|tsx)$/.test(n) ? [f] : [];
      });
    for (const root of roots) {
      for (const file of walk(path.resolve(process.cwd(), root))) {
        const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
        if (skip.test(rel)) continue;
        readFileSync(file, "utf8").split("\n").forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          const code = line.replace(/\/\/.*$/, "");
          for (const m of code.matchAll(/"([^"]*[\u0621-\u064A][^"]*)"|`([^`]*[\u0621-\u064A][^`]*)`/g)) {
            const bad = problemsOf(m[1] ?? m[2] ?? "");
            if (bad.length) failures.push(`${rel}:${i + 1}: ${bad.join(", ")} -> ${m[1] ?? m[2]}`);
          }
        });
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("catches the examples of the rule", () => {
    const bad = [
      "أنشئ حسابك", "اطلب أكل بيت من أسر قريبة", "اختر ما ينطبق عليك", "مغلق · اطلب لوقت لاحق", "لم تحجز توصيلات بعد",
      "أدخل رمز العميل عند التسليم", "توصيلك الحالي", "تصلك العروض القريبة منك هنا", "هل أنت متأكد؟", "يمكنك الإلغاء",
      "سجّل دخولك", "اكتبي رسالة", "لا تنس تأكيد الطلب",
    ];
    for (const s of bad) expect(problemsOf(s).length, s).toBeGreaterThan(0);
  });

  it("accepts the neutral forms", () => {
    const good = [
      "يُرجى إدخال البريد الإلكتروني", "تم حفظ التغييرات", "إنشاء حساب", "تصفّح المنيو", "حسابي", "طلباتي", "الحساب",
      "أُنشئ طلب استرداد", "مغلق الآن", "تعذّر الإرسال، يُرجى المحاولة مرة أخرى", "رمز التسليم: {pin}",
    ];
    for (const s of good) expect(problemsOf(s), s).toEqual([]);
  });
});
