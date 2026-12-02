// Strings of the payment page that are not in common.ts (which already holds pay.title, pay.cardNumber,
// pay.payNow, pay.secure, pay.failed, pay.alreadyPaid, pay.cancelled, pay.testHint).
import { defineMessages } from "@/i18n/config";

export const payMessages = defineMessages({
  "pay.cardTitle": { ar: "الدفع بالبطاقة", en: "Card payment" },
  "pay.amountDue": { ar: "المبلغ المطلوب", en: "Amount due" },
  "pay.cardDetails": { ar: "بيانات البطاقة", en: "Card details" },
  "pay.brand.mada": { ar: "مدى", en: "mada" },
  "pay.brand.visa": { ar: "فيزا", en: "Visa" },
  "pay.brand.mastercard": { ar: "ماستركارد", en: "Mastercard" },
  "pay.back": { ar: "العودة", en: "Back" },
  "pay.viaMoyasar": { ar: "الدفع الآمن عبر ميسّر", en: "Secure payment via Moyasar" },
  // ---- One message per cause, and the test cards (development and test only) ----
  "pay.c.payNow": { ar: "دفع {amount}", en: "Pay {amount}" },
  "pay.c.failed": { ar: "تعذّر إتمام الدفع. يُرجى مراجعة بيانات البطاقة.", en: "The payment could not be completed. Please check the card details." },
  "pay.c.declined": { ar: "رفض البنك البطاقة. يُرجى استخدام بطاقة أخرى.", en: "The bank declined the card. Please use another card." },
  "pay.c.insufficient": { ar: "رصيد البطاقة غير كافٍ.", en: "The card has insufficient funds." },
  "pay.c.expiredCard": { ar: "انتهت صلاحية البطاقة.", en: "The card has expired." },
  "pay.c.wrongCvc": { ar: "رمز الأمان غير صحيح.", en: "The security code is wrong." },
  "pay.c.badNumber": { ar: "رقم البطاقة غير صحيح.", en: "The card number is not valid." },
  "pay.c.badName": { ar: "يُرجى إدخال الاسم كما يظهر على البطاقة.", en: "Enter the name as shown on the card." },
  "pay.c.badExpiry": { ar: "تاريخ الانتهاء غير صحيح أو انتهى.", en: "The expiry date is wrong or has passed." },
  "pay.c.badCvc": { ar: "رمز الأمان من 3 أو 4 أرقام.", en: "The security code has 3 or 4 digits." },
  "pay.c.testTitle": { ar: "بطاقات الاختبار (بيئة التطوير والاختبار فقط)", en: "Test cards (development and test only)" },
  "pay.c.test.success": { ar: "دفع ناجح", en: "success" },
  "pay.c.test.declined": { ar: "مرفوضة", en: "declined" },
  "pay.c.test.insufficient_funds": { ar: "رصيد غير كافٍ", en: "insufficient funds" },
  "pay.c.test.expired_card": { ar: "بطاقة منتهية", en: "expired card" },
  "pay.c.test.wrong_cvc": { ar: "رمز أمان خاطئ", en: "wrong security code" },
});
