// The Test Lab tools, names only (no components), so the small floating launcher can list them
// without loading any tool. The components are mapped in registry.tsx. To add a tool, add a line
// here and its component in registry.tsx.

export interface LabTabMeta {
  /** URL value (?tab=<id>) and registry key */
  id: string;
  /** name of the tool in English and in Arabic */
  label: string;
  labelAr: string;
  /** one line under the page title: what the tool is for */
  title: string;
  titleAr: string;
  /** "main" = the tools the team uses; "advanced" = for developers */
  group: "main" | "advanced";
}

export const LAB_TAB_META: LabTabMeta[] = [
  { id: "accounts", group: "main", label: "Log in with a test account", labelAr: "الدخول بحساب تجريبي", title: "Open the site as any customer, home cook, driver or administrator without typing a password.", titleAr: "فتح الموقع بحساب أي عميل أو أسرة منتجة أو سائق أو مسؤول، دون كتابة كلمة المرور." },
  { id: "map", group: "main", label: "Drivers on the map", labelAr: "السائقون على الخريطة", title: "Move a driver to any place and switch the driver between available and unavailable.", titleAr: "نقل السائق إلى أي مكان، وتبديل حالته بين متاح وغير متاح." },
  { id: "dispatch", group: "main", label: "Offer an order to drivers", labelAr: "عرض الطلب على السائقين", title: "See which drivers got the order, answer for a driver, and send the next offers without waiting.", titleAr: "معرفة السائقين الذين عُرض عليهم الطلب، والرد بدل السائق، وإرسال العروض التالية دون انتظار." },
  { id: "clock", group: "main", label: "Skip a waiting time", labelAr: "تخطّي الانتظار", title: "End a waiting time now instead of waiting minutes or days.", titleAr: "إنهاء مهلة الانتظار الآن بدل انتظار دقائق أو أيام." },
  { id: "mail", group: "main", label: "E-mail inbox", labelAr: "البريد الإلكتروني", title: "Every e-mail the site sends arrives here (for example the password reset link).", titleAr: "كل رسالة يرسلها الموقع تصل هنا (مثل رابط استعادة كلمة المرور)." },
  { id: "payments", group: "main", label: "Card payments", labelAr: "المدفوعات بالبطاقة", title: "Finish a waiting card payment as paid, declined or timed out.", titleAr: "إنهاء دفعة بطاقة معلّقة: مدفوعة، مرفوضة أو منتهية المهلة." },
  { id: "reset", group: "main", label: "Start over (reload data)", labelAr: "البدء من جديد", title: "Delete everything and load the demo data again.", titleAr: "حذف كل البيانات وتحميل البيانات التجريبية من جديد." },
];

export const DEFAULT_LAB_TAB = "accounts";

export function isLabTab(id: string | null | undefined): boolean {
  return !!id && LAB_TAB_META.some((t) => t.id === id);
}
