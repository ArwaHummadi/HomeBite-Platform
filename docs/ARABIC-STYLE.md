# Arabic style of the app

Every Arabic text a user can read must be neutral: no feminine and no masculine address, anywhere.
The language is formal and short. The check `tests/unit/neutral-arabic.test.ts` fails with the key and the
text when a message breaks these rules.

## The rule

| Where | Write | Never |
|---|---|---|
| Instruction | «يُرجى» + a verbal noun | a command verb (اكتب، اختر، أدخل، اطلب، أضف، حاول، تأكد) |
| Button or link | a verbal noun | a command verb, or a feminine «ـي» command |
| Message | passive or impersonal | an address to the reader |
| Question | a statement plus an action | «هل أنت متأكد»، «هل تريد» |
| Possibility | «يمكن» + a verbal noun | «يمكنك»، «تستطيع» |
| Things of the reader | a definite noun: «الحساب»، «الطلب»، «السلة» | «حسابك»، «طلبك»، «سلتك»، «بك»، «لك»، «منك» |

An adjective agrees with the noun it describes, never with a person. A kitchen is «مغلق» or «مفتوح»
everywhere (chip, card, message): the noun is «المطبخ».

The menu labels of the user's own pages are possessive nouns, not address, and stay: «حسابي»، «طلباتي»،
«باقاتي»، «عناويني». A first-person button such as «سأستلمه بنفسي» is neutral too.

## Role names

| Role | Arabic |
|---|---|
| Delivery person | **السائق** (never المندوب or الموصل) |
| Home cook | **الأسرة** (the kitchen keeps its own name: «المطبخ») |
| Buyer | **العميل** |
| Administrator | **الإدارة** (the team), **المشرف** (the person who reviews documents) |

## Before and after

| Before | After |
|---|---|
| أنشئ حسابك | إنشاء حساب |
| اطلب أكل بيت من أسر منتجة قريبة منك | طلب أكل بيت من أسر منتجة قريبة |
| اختر ما ينطبق عليك | يُرجى تحديد ما ينطبق |
| مغلق · اطلب لوقت لاحق | مغلق · الطلب لوقت لاحق |
| لم تحجز توصيلات قادمة بعد | لا توجد توصيلات قادمة محجوزة بعد |
| أدخل رمز العميل عند التسليم | إدخال رمز العميل عند التسليم |
| توصيلك الحالي | التوصيل الحالي |
| تصلك العروض القريبة منك هنا | تصل العروض القريبة هنا |
| هل تريد تسجيل الخروج من حسابك؟ | تسجيل الخروج من الحساب؟ |
| حدث خطأ، حاول مرة أخرى | حدث خطأ، يُرجى المحاولة مرة أخرى |
| تم إرسال طلبك | تم إرسال الطلب |
| نعم، ألغِ الطلب | نعم، إلغاء الطلب |

## English

Plain and short. The grammar of the pairs: «is waiting for the driver» (not «waits for»), «That time is
too soon; choose a later one.» (not «Too close»).

## Adding a text

1. Write the Arabic as a verbal noun, a passive sentence or «يُرجى» + a verbal noun.
2. Keep the `{placeholders}` of the key.
3. Run `npm test`. When a text is flagged by mistake (for example a noun that looks like a command), fix
   the lists at the top of the test or add the key to `ALLOW` in the test, with a short reason.
