// Platform settings: every number used by HomeBite is a row of PLATFORM_SETTING maintained by
// the administrator. The seed inserts these keys with the initial values decided;
// the administrator changes them from /admin/settings. Code never hard-codes a value.

export type SettingType = "int" | "decimal" | "text" | "windows" | "choice";

export interface SettingDef {
  key: string;
  type: SettingType;
  default: string;
  /** Allowed values for "choice" settings */
  choices?: string[];
  /** Grouping on the settings page */
  group: "search" | "money" | "delivery" | "dispatch" | "packages" | "security" | "misc";
  label: { ar: string; en: string };
  description: { ar: string; en: string };
  /** Allowed range of an "int" or "decimal" value (inclusive), checked when the administrator saves. */
  min?: number;
  max?: number;
  /** true = not listed on the administrator's settings page; the platform uses the default (technical limits) */
  hidden?: boolean;
  /** Unit of the value, for the settings page */
  unit?: SettingUnit;
}

export type SettingUnit = "seconds" | "minutes" | "hours" | "days" | "km" | "sar" | "percent" | "count";

export const SETTING_DEFS: SettingDef[] = [
  { key: "customer_search_radius_km", type: "decimal", default: "15", group: "search", min: 1, max: 100, unit: "km",
    label: { ar: "نطاق البحث (كم)", en: "Customer search radius (km)" },
    description: { ar: "المسافة القصوى بين عنوان العميل والمطبخ حتى تظهر الأسرة له.", en: "Maximum straight-line distance between the customer's address and a kitchen for the kitchen to be listed." } },
  { key: "platform_commission_rate", type: "decimal", default: "20", group: "money", min: 0, max: 100, unit: "percent",
    label: { ar: "عمولة المنصة (%)", en: "Platform commission rate (%)" },
    description: { ar: "نسبة المنصة من قيمة الوجبات، تُنسخ داخل كل طلب عند إنشائه.", en: "Platform share of the meal value, copied into every order at placement." } },
  { key: "driver_platform_share_rate", type: "decimal", default: "0", group: "money", min: 0, max: 100, unit: "percent",
    label: { ar: "حصة المنصة من رسوم التوصيل (%)", en: "Driver platform share rate (%)" },
    description: { ar: "النسبة المخصومة من رسوم التوصيل قبل إيداعها في محفظة السائق (0 = لا خصم).", en: "Share deducted from the delivery fee before crediting the driver (0 = none)." } },
  { key: "delivery_base_fee_sar", type: "decimal", default: "7", group: "delivery", min: 0, max: 200, unit: "sar",
    label: { ar: "رسوم التوصيل الأساسية (ر.س)", en: "Delivery base fee (SAR)" },
    description: { ar: "رسوم التوصيل حتى المسافة الأساسية.", en: "Delivery fee up to the base distance." } },
  { key: "delivery_base_distance_km", type: "decimal", default: "7", group: "delivery", min: 1, max: 100, unit: "km",
    label: { ar: "المسافة الأساسية (كم)", en: "Delivery base distance (km)" },
    description: { ar: "المسافة التي تغطيها الرسوم الأساسية.", en: "Distance covered by the base fee." } },
  { key: "delivery_extra_fee_per_km_sar", type: "decimal", default: "1.5", group: "delivery", min: 0, max: 50, unit: "sar",
    label: { ar: "رسوم كل كم إضافي (ر.س)", en: "Extra fee per km (SAR)" },
    description: { ar: "تُضاف لكل كيلومتر (مقرّب للأعلى) بعد المسافة الأساسية؛ الناتج يُقرّب إلى 0.50 ر.س.", en: "Added per started kilometre beyond the base distance; the result is rounded to 0.50 SAR." } },
  { key: "offer_wave_size", type: "int", default: "3", group: "dispatch", min: 1, max: 20, unit: "count",
    label: { ar: "حجم موجة العروض", en: "Offer wave size" },
    description: { ar: "عدد السائقين الذين يُعرض عليهم الطلب في كل موجة.", en: "Number of drivers offered an order in each wave." } },
  { key: "offer_timeout_seconds", type: "int", default: "60", group: "dispatch", min: 10, max: 600, unit: "seconds",
    label: { ar: "مهلة العرض (ثانية)", en: "Offer timeout (seconds)" },
    description: { ar: "مدة صلاحية العرض قبل انتقاله للموجة التالية.", en: "How long an offer stays open before the next wave." } },
  { key: "order_response_timeout_minutes", type: "int", default: "30", group: "dispatch", min: 1, max: 1440, unit: "minutes",
    label: { ar: "مهلة رد الأسرة على الطلب (دقيقة)", en: "Cook response timeout (minutes)" },
    description: { ar: "الطلب المعلّق الذي لا تردّ عليه الأسرة خلال هذه المدة يُرفض تلقائياً ويُنشأ طلب استرداد للدفع بالبطاقة.", en: "A pending order not answered by the cook within this time is rejected automatically and a refund is created for card payments." } },
  { key: "order_pending_prompt_minutes", type: "int", default: "5", group: "dispatch", min: 1, max: 120, unit: "minutes",
    label: { ar: "تنبيه العميل بعد (دقيقة)", en: "Customer prompt after (minutes)" },
    description: { ar: "بعد هذه المدة يظهر للعميل خيار الانتظار أو الإلغاء عندما لا تكون الأسرة قد قبلت بعد.", en: "After this time the customer is offered to wait or cancel while the cook has not accepted yet." } },
  { key: "package_validity_default_days", type: "int", default: "30", group: "packages", min: 1, max: 365, unit: "days",
    label: { ar: "صلاحية الباقة الافتراضية (يوم)", en: "Package validity default (days)" },
    description: { ar: "الصلاحية الافتراضية عند إنشاء باقة.", en: "Default validity when a cook creates a package." } },
  { key: "package_validity_max_days", type: "int", default: "90", group: "packages", min: 1, max: 365, unit: "days",
    label: { ar: "أقصى صلاحية للباقة (يوم)", en: "Package validity maximum (days)" },
    description: { ar: "الحد الأعلى الذي يمكن للأسرة اختياره.", en: "Upper limit a cook may choose." } },
  { key: "package_booking_lead_time_hours", type: "int", default: "12", group: "packages", min: 0, max: 168, unit: "hours",
    label: { ar: "مهلة الحجز المسبق (ساعة)", en: "Package booking lead time (hours)" },
    description: { ar: "لا يمكن حجز يوم أو طلب مجدول قبل موعده بأقل من هذه المدة.", en: "A day or window cannot be booked closer than this to its start." } },
  { key: "package_change_cutoff_default_hours", type: "int", default: "4", group: "packages", min: 0, max: 168, unit: "hours",
    label: { ar: "مهلة تعديل الحجز الافتراضية (ساعة)", en: "Package change cut-off default (hours)" },
    description: { ar: "آخر وقت لإعادة جدولة أو إلغاء يوم محجوز، ما لم تُحدَّد مهلة خاصة للأسرة.", en: "Latest time to reschedule or cancel a booked day unless the cook sets her own." } },
  { key: "package_unbooked_credit_days", type: "int", default: "7", group: "packages", min: 1, max: 90, unit: "days",
    label: { ar: "إيداع مبلغ الباقة للأسرة بعد (يوم)", en: "Credit the cook for an unbooked package after (days)" },
    description: { ar: "إذا مرّت هذه المدة من الشراء بدون أي حجز، يُودع صافي مبلغ الباقة في محفظة الأسرة تلقائياً.", en: "If this many days pass after purchase with no booking, the cook's net package amount is credited automatically." } },
  { key: "package_expiry_warning_days", type: "int", default: "3", group: "packages", min: 1, max: 30, unit: "days",
    label: { ar: "تحذير قرب انتهاء الباقة قبل (يوم)", en: "Package expiry warning (days before)" },
    description: { ar: "يُرسل تنبيه واحد للعميل قبل انتهاء الباقة بهذه المدة.", en: "One warning is sent to the customer this many days before a package expires." } },
  // impl-2 (ERD v2 and the review's final answers): the logic that reads them comes in the next phases.
  { key: "driver_offer_radius_km", type: "decimal", default: "10", group: "dispatch", min: 1, max: 100, unit: "km",
    label: { ar: "نطاق عروض السائقين حول الأسرة (كم)", en: "Driver offer radius around the cook (km)" },
    description: { ar: "لا يُعرض الطلب إلا على السائقين الواقعين ضمن هذه المسافة من مطبخ الأسرة.", en: "An order is offered only to drivers within this distance of the cook's kitchen." } },
  { key: "location_freshness_minutes", type: "int", default: "30", group: "dispatch", min: 1, max: 1440, unit: "minutes",
    label: { ar: "مدة صلاحية موقع السائق (دقيقة)", en: "Driver location freshness (minutes)" },
    description: { ar: "السائق الذي لم يتحدّث موقعه خلال هذه المدة لا تصله عروض جديدة.", en: "A driver whose location has not updated within this time receives no new offers." } },
  { key: "logout_grace_minutes", type: "int", default: "60", group: "dispatch", min: 1, max: 1440, unit: "minutes",
    label: { ar: "مدة بقاء السائق متاحاً بعد تسجيل الخروج (دقيقة)", en: "Time a driver stays available after logging out (minutes)" },
    description: { ar: "بعد تسجيل الخروج تبقى الحالة «متاح» لهذه المدة، ثم تتحول إلى «غير متاح» ما لم يُسجَّل الدخول من جديد.", en: "After logging out the status stays available for this time, then becomes unavailable unless the driver logs in again." } },
  { key: "max_active_deliveries_per_driver", type: "int", default: "3", group: "dispatch", min: 1, max: 20, unit: "count",
    label: { ar: "أقصى عدد توصيلات نشطة للسائق", en: "Maximum active deliveries per driver" },
    description: { ar: "عند بلوغ هذا العدد تتوقف العروض الجديدة وحجز التوصيلات الإضافية لدى السائق.", en: "A driver at this number receives no new offers and cannot claim more deliveries." } },
  { key: "max_meals_per_package", type: "int", default: "100", group: "packages", min: 1, max: 1000, unit: "count",
    label: { ar: "أقصى عدد وجبات في الباقة", en: "Maximum meals per package" },
    description: { ar: "الحد الأعلى لعدد الوجبات الذي يمكن تحديده عند إنشاء باقة.", en: "Upper limit of the meal count when a package is created." } },
  { key: "delivery_windows", type: "windows", default: "08:00-10:00 فطور; 12:00-14:00 غداء; 19:00-21:00 عشاء", group: "delivery",
    label: { ar: "فترات التوصيل", en: "Delivery windows" },
    description: { ar: "الفترات التي يختار منها العميل وقت الطلب المجدول أو يوم الباقة.", en: "The time windows a customer chooses from for a scheduled order or a package day." } },
  { key: "pin_length", type: "int", default: "4", group: "delivery", min: 4, max: 8, unit: "count",
    label: { ar: "طول رمز التسليم (PIN)", en: "Delivery PIN length" },
    description: { ar: "عدد أرقام رمز التسليم الذي يُعرض للعميل.", en: "Number of digits of the delivery PIN shown to the customer." } },
  { key: "payout_frequency", type: "choice", default: "weekly", choices: ["weekly", "biweekly", "monthly"], group: "money",
    label: { ar: "دورية التحويلات", en: "Payout frequency" },
    description: { ar: "الدورية المعتمدة لتحويل أرصدة الأسر والسائقين.", en: "How often balances of cooks and drivers are settled." } },
  { key: "location_update_interval_seconds", type: "int", default: "15", group: "dispatch", min: 5, max: 300, unit: "seconds",
    label: { ar: "فاصل تحديث موقع السائق (ثانية)", en: "Location update interval (seconds)" },
    description: { ar: "كل كم ثانية يرسل متصفح السائق موقعه.", en: "How often the driver's browser sends its position." } },
  { key: "chat_refresh_interval_seconds", hidden: true, type: "int", default: "5", group: "misc", min: 2, max: 60, unit: "seconds",
    label: { ar: "فاصل تحديث المحادثة (ثانية)", en: "Chat refresh interval (seconds)" },
    description: { ar: "يُستخدم عندما يتعذر الاتصال اللحظي (WebSocket).", en: "Used when the live WebSocket connection is unavailable." } },
  // The longest range a report or CSV export may cover
  { key: "report_max_range_days", hidden: true, type: "int", default: "366", group: "misc", min: 7, max: 1095, unit: "days",
    label: { ar: "أقصى مدة لنطاق التقارير (يوم)", en: "Longest report range (days)" },
    description: { ar: "أطول فترة يمكن عرضها أو تصديرها في تقارير الإدارة والأسر؛ الفترة الأطول تُقصَّر مع إظهار تنبيه.", en: "The longest period a report or export of the administrator or a cook may cover; a longer one is shortened with a notice." } },
  { key: "featured_ad_price_per_week_sar", type: "decimal", default: "40", group: "money", min: 1, max: 5000, unit: "sar",
    label: { ar: "سعر الإعلان المميز للأسبوع (ر.س)", en: "Featured ad price per week (SAR)" },
    description: { ar: "الأسرة تختار من 1 إلى 4 أسابيع والمبلغ = السعر × الأسابيع.", en: "A cook chooses 1 to 4 weeks; the amount is the price times the weeks." } },
  { key: "login_max_failed_attempts", type: "int", default: "10", group: "security", min: 3, max: 100, unit: "count",
    label: { ar: "محاولات الدخول الفاشلة قبل القفل", en: "Failed logins before lockout" },
    description: { ar: "بعد هذا العدد يُقفل الحساب مؤقتاً.", en: "After this many failures the account is locked temporarily." } },
  { key: "login_lockout_minutes", type: "int", default: "15", group: "security", min: 1, max: 1440, unit: "minutes",
    label: { ar: "مدة القفل (دقيقة)", en: "Lockout duration (minutes)" },
    description: { ar: "مدة قفل الحساب بعد المحاولات الفاشلة.", en: "How long the account stays locked." } },
  // Reset-link validity and request limits per address or account
  { key: "password_reset_link_minutes", hidden: true, type: "int", default: "60", group: "security", min: 5, max: 1440, unit: "minutes",
    label: { ar: "صلاحية رابط استعادة كلمة المرور (دقيقة)", en: "Password reset link validity (minutes)" },
    description: { ar: "مدة صلاحية الرابط المرسل بالبريد لتعيين كلمة مرور جديدة.", en: "How long the e-mailed link for setting a new password stays valid." } },
  { key: "rate_limit_window_minutes", hidden: true, type: "int", default: "15", group: "security", min: 1, max: 1440, unit: "minutes",
    label: { ar: "فترة احتساب المحاولات (دقيقة)", en: "Attempt counting window (minutes)" },
    description: { ar: "الفترة التي تُحتسب فيها محاولات الدخول وطلبات الاستعادة والتسجيل من العنوان نفسه؛ بعد انتهائها يبدأ العدّ من جديد.", en: "Window in which logins, reset requests and registrations from the same address are counted; the count starts again after it." } },
  { key: "rate_limit_login_failures", hidden: true, type: "int", default: "20", group: "security", min: 3, max: 1000, unit: "count",
    label: { ar: "محاولات الدخول الفاشلة من عنوان واحد", en: "Failed logins per address" },
    description: { ar: "الحد الأعلى لمحاولات الدخول الفاشلة من عنوان IP واحد خلال الفترة، على أي حساب.", en: "Maximum failed logins from one IP address within the window, across all accounts." } },
  { key: "rate_limit_forgot_requests", hidden: true, type: "int", default: "5", group: "security", min: 1, max: 100, unit: "count",
    label: { ar: "طلبات استعادة كلمة المرور", en: "Password reset requests" },
    description: { ar: "الحد الأعلى لطلبات رابط الاستعادة من عنوان واحد أو لبريد واحد خلال الفترة.", en: "Maximum reset-link requests from one address, or for one e-mail, within the window." } },
  { key: "rate_limit_register_accounts", hidden: true, type: "int", default: "10", group: "security", min: 1, max: 1000, unit: "count",
    label: { ar: "طلبات التسجيل من عنوان واحد", en: "Registrations per address" },
    description: { ar: "الحد الأعلى لطلبات إنشاء الحسابات المكتملة من عنوان واحد خلال الفترة.", en: "Maximum completed sign-up requests from one address within the window." } },
  { key: "rate_limit_chat_messages_per_minute", hidden: true, type: "int", default: "20", group: "security", min: 1, max: 600, unit: "count",
    label: { ar: "رسائل المحادثة في الدقيقة", en: "Chat messages per minute" },
    description: { ar: "الحد الأعلى للرسائل التي يرسلها حساب واحد في الدقيقة.", en: "Maximum messages one account can send per minute." } },
  { key: "rate_limit_location_posts_per_minute", hidden: true, type: "int", default: "30", group: "security", min: 1, max: 600, unit: "count",
    label: { ar: "تحديثات موقع السائق في الدقيقة", en: "Driver location updates per minute" },
    description: { ar: "الحد الأعلى لنقاط الموقع التي يقبلها الخادم من سائق واحد في الدقيقة؛ يجب أن يبقى أعلى من عدد التحديثات الناتج عن فاصل تحديث الموقع.", en: "Maximum location points the server accepts from one driver per minute; keep it above the count produced by the location update interval." } },
  { key: "unpaid_order_timeout_minutes", type: "int", default: "30", group: "money", min: 5, max: 1440, unit: "minutes",
    label: { ar: "مهلة إتمام الدفع بالبطاقة (دقيقة)", en: "Card payment completion timeout (minutes)" },
    description: { ar: "الطلب أو الباقة التي لا يكتمل دفعها خلال هذه المدة تُلغى وتُحرَّر السعة.", en: "An order or package whose card payment is not completed within this time is cancelled and its capacity released." } },
];

export const SETTING_KEYS = SETTING_DEFS.map((d) => d.key);
export type SettingKey = (typeof SETTING_DEFS)[number]["key"];

export type SettingsMap = Record<string, string>;

export function settingDefaults(): SettingsMap {
  return Object.fromEntries(SETTING_DEFS.map((d) => [d.key, d.default]));
}

export function num(settings: SettingsMap, key: string): number {
  const def = SETTING_DEFS.find((d) => d.key === key);
  const raw = settings[key] ?? def?.default ?? "0";
  const n = Number(raw);
  return Number.isFinite(n) ? n : Number(def?.default ?? 0);
}

export function int(settings: SettingsMap, key: string): number {
  return Math.round(num(settings, key));
}

export interface DeliveryWindow {
  start: string; // HH:MM
  end: string; // HH:MM
  name: string;
}

/** Parses "08:00-10:00 فطور; 12:00-14:00 غداء" into windows. Invalid parts are skipped. */
export function parseWindows(value: string): DeliveryWindow[] {
  return value
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = p.match(/^(\d{2}:\d{2})-(\d{2}:\d{2})\s*(.*)$/);
      return m ? { start: m[1], end: m[2], name: m[3].trim() } : null;
    })
    .filter((w): w is DeliveryWindow => !!w);
}

export function windows(settings: SettingsMap): DeliveryWindow[] {
  return parseWindows(settings["delivery_windows"] ?? settingDefaults()["delivery_windows"]);
}

/**
 * First problem of a delivery windows text, or null when every part is valid. The code carries the
 * wrong part after a colon ("windows_invalid:7pm-9pm dinner") so the message can quote it.
 */
export function windowsProblem(value: string): string | null {
  const parts = value.split(";").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return "windows_required";
  if (value.length > 400) return "max_chars:400";
  const seen: Array<{ start: number; end: number }> = [];
  for (const part of parts) {
    const m = part.match(/^(\d{2}):(\d{2})-(\d{2}):(\d{2})\s*(.*)$/);
    if (!m || Number(m[1]) > 23 || Number(m[3]) > 23 || Number(m[2]) > 59 || Number(m[4]) > 59) return `windows_invalid:${part}`;
    if (!m[5].trim()) return `windows_name:${part}`;
    const start = Number(m[1]) * 60 + Number(m[2]);
    const end = Number(m[3]) * 60 + Number(m[4]);
    if (start >= end) return `windows_order:${part}`;
    if (seen.some((w) => start < w.end && w.start < end)) return `windows_overlap:${part}`;
    seen.push({ start, end });
  }
  return null;
}

/** Validates a raw value for a setting key. Returns an error code or null. */
export function validateSetting(key: string, value: string): string | null {
  const def = SETTING_DEFS.find((d) => d.key === key);
  if (!def) return "unknown_key";
  const v = value.trim();
  if (def.type === "int" || def.type === "decimal") {
    const shape = def.type === "int" ? /^\d+$/ : /^\d+(\.\d+)?$/;
    if (!shape.test(v)) return def.type === "int" ? "int_required" : "decimal_required";
    const n = Number(v);
    if ((def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) return "range";
    return null;
  }
  if (def.type === "choice") return def.choices!.includes(v) ? null : "invalid_choice";
  if (def.type === "windows") return windowsProblem(v);
  return v.length > 0 ? null : "required";
}

/**
 * Rules between two settings, checked on the values that would be saved. Returns field -> code for
 * the key that was changed and breaks the rule (the default validity may not exceed the maximum).
 */
export function crossSettingProblems(next: SettingsMap, changed: ReadonlySet<string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (num(next, "package_validity_default_days") > num(next, "package_validity_max_days")) {
    if (changed.has("package_validity_default_days")) out["package_validity_default_days"] = "above_max";
    else if (changed.has("package_validity_max_days")) out["package_validity_max_days"] = "below_default";
  }
  return out;
}
