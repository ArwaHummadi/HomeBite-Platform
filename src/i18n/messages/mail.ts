// E-mail texts (D2 I.9: notifications by e-mail). One subject and one body per kind, both languages
// together; the recipient's preferred language picks the version. Placeholders are {var}.
import { defineMessages } from "../config";

export const mailMessages = defineMessages({
  "mail.brand": { ar: "هوم بايت", en: "HomeBite" },
  "mail.greeting": { ar: "مرحباً {name}،", en: "Hello {name}," },
  "mail.open": { ar: "فتح في هوم بايت", en: "Open in HomeBite" },
  "mail.footer": { ar: "هذه رسالة تلقائية من هوم بايت، ويُرجى عدم الرد عليها.", en: "This is an automatic message from HomeBite; please do not reply." },

  // reasons stored as codes (cancel_reason)
  "mail.reason.timeout": { ar: "لم تردّ الأسرة المنتجة خلال المهلة", en: "the kitchen did not answer within the time limit" },
  "mail.reason.payment_timeout": { ar: "لم يكتمل الدفع خلال المهلة", en: "the payment was not completed in time" },
  "mail.reason.customer": { ar: "إلغاء من العميل", en: "cancelled by the customer" },
  "mail.reason.switched_to_pickup": { ar: "تحويل الطلب إلى استلام بنفسه", en: "order switched to self-pickup" },
  "mail.reason.order_rejected": { ar: "رفض الطلب", en: "order declined" },
  "mail.reason.cook": { ar: "قرار الأسرة المنتجة", en: "the kitchen's decision" },
  "mail.reason.unspecified": { ar: "غير محدد", en: "not specified" },
  "mail.type.instant": { ar: "فوري", en: "instant" },
  "mail.type.scheduled": { ar: "مجدول", en: "scheduled" },
  "mail.type.package": { ar: "من باقة", en: "package booking" },
  "mail.when.now": { ar: "الآن", en: "now" },
  "mail.party.cook": { ar: "لدى {cook}", en: "with {cook}" },
  "mail.party.customer": { ar: "للعميل {customer}", en: "for {customer}" },

  // ---- customer: orders (D2 I.5, I.12)
  "mail.order_placed.subject": { ar: "تم استلام الطلب #{id}", en: "Your order #{id} was received" },
  "mail.order_placed.body": { ar: "تم استلام الطلب #{id} من {cook} بقيمة {amount} ر.س. رمز التسليم: {pin}. {status}", en: "Your order #{id} from {cook} for SAR {amount} was received. Your delivery PIN is {pin}. {status}" },
  "mail.order_placed.awaiting": { ar: "بانتظار قبول الأسرة المنتجة.", en: "The kitchen will confirm it shortly." },
  "mail.order_placed.accepted": { ar: "قبلت الأسرة المنتجة الطلب وبدأت تحضيره.", en: "The kitchen accepted it and started preparing it." },
  "mail.order_accepted.subject": { ar: "الطلب #{id} قيد التحضير", en: "Your order #{id} is being prepared" },
  "mail.order_accepted.body": { ar: "تم قبول الطلب #{id} من {cook} وبدأ تحضيره.", en: "{cook} accepted your order #{id} and started preparing it." },
  "mail.order_rejected.subject": { ar: "تعذّر قبول الطلب #{id}", en: "Your order #{id} could not be accepted" },
  "mail.order_rejected.body": { ar: "تعذّر على {cook} قبول الطلب #{id}. السبب: {reason}. {refund}", en: "{cook} could not accept your order #{id}. Reason: {reason}. {refund}" },
  "mail.refund_pending_line": { ar: "أُنشئ طلب استرداد بقيمة {amount} ر.س وستعالجه المنصة قريباً.", en: "A refund request for SAR {amount} was created and will be processed by the platform." },
  "mail.order_ready.subject": { ar: "الطلب #{id} جاهز", en: "Your order #{id} is ready" },
  "mail.order_ready.body": { ar: "الطلب #{id} من {cook} جاهز. {hint}", en: "Your order #{id} from {cook} is ready. {hint}" },
  "mail.order_ready.pickup": { ar: "يمكن استلامه الآن من المطبخ؛ ويُسلَّم رمز التسليم {pin} للأسرة المنتجة.", en: "You can collect it from the kitchen now; give the PIN {pin} to the cook." },
  "mail.order_ready.delivery": { ar: "سيستلمه السائق قريباً.", en: "A driver will collect it shortly." },
  "mail.order_on_the_way.subject": { ar: "الطلب #{id} في الطريق", en: "Your order #{id} is on the way" },
  "mail.order_on_the_way.body": { ar: "الطلب #{id} في الطريق مع السائق {driver}. يُسلَّم رمز التسليم {pin} للسائق عند الاستلام.", en: "Your order #{id} is on its way with {driver}. Give the PIN {pin} to the driver on arrival." },
  "mail.order_delivered.subject": { ar: "تم تسليم الطلب #{id}", en: "Your order #{id} was delivered" },
  "mail.order_delivered.body": { ar: "تم تسليم الطلب #{id} من {cook}. بالهناء والشفاء! يمكن الآن تقييم الأسرة المنتجة والسائق.", en: "Your order #{id} from {cook} was delivered. Enjoy your meal! You can now rate the cook and the driver." },
  "mail.order_cancelled.subject": { ar: "تم إلغاء الطلب #{id}", en: "Order #{id} was cancelled" },
  "mail.order_cancelled.body": { ar: "تم إلغاء الطلب #{id}. السبب: {reason}.", en: "Order #{id} was cancelled. Reason: {reason}." },
  "mail.driver_assigned.subject": { ar: "تم تعيين سائق للطلب #{id}", en: "A driver was assigned to your order #{id}" },
  "mail.driver_assigned.body": { ar: "سيتولى السائق {driver} توصيل الطلب #{id} {when}.", en: "{driver} will deliver your order #{id} {when}." },
  "mail.no_driver.subject": { ar: "لا يوجد سائق متاح بعد للطلب #{id}", en: "No driver available yet for order #{id}" },
  "mail.no_driver.body": { ar: "لم يقبل أي سائق توصيل الطلب #{id} حتى الآن. يستمر البحث تلقائياً، ويمكن للعميل تحويل الطلب إلى استلام بنفسه.", en: "No driver has accepted the delivery of order #{id} yet. The search continues automatically, and the customer may switch the order to self-pickup." },
  "mail.order_reminder.subject": { ar: "تذكير: طلب #{id} غداً", en: "Reminder: order #{id} tomorrow" },
  "mail.order_reminder.body": { ar: "تذكير: الطلب #{id} ({party}) مجدول غداً {date} في الفترة {window}.", en: "Reminder: order #{id} ({party}) is scheduled for tomorrow, {date}, {window}." },

  // ---- customer: packages (D2 I.6)
  "mail.purchase_activated.subject": { ar: "تم تفعيل الباقة {package}", en: "Your package {package} is active" },
  "mail.purchase_activated.body": { ar: "تم تفعيل الباقة {package} من {cook}. يتوفر {count} وجبة للحجز من التقويم حتى {date}.", en: "Your package {package} from {cook} is active. You have {count} meals to book from the calendar until {date}." },
  "mail.package_expiring.subject": { ar: "الباقة {package} تنتهي قريباً", en: "Your package {package} expires soon" },
  "mail.package_expiring.body": { ar: "تنتهي الباقة {package} من {cook} في {date}. ما زال {count} وجبة غير محجوزة.", en: "Your package {package} from {cook} expires on {date}. You still have {count} unbooked meals." },
  "mail.package_expired.subject": { ar: "انتهت الباقة {package}", en: "Your package {package} has expired" },
  "mail.package_expired.body": { ar: "انتهت صلاحية الباقة {package} من {cook} في {date}.", en: "Your package {package} from {cook} expired on {date}." },
  "mail.refund_succeeded.subject": { ar: "تم استرداد {amount} ر.س", en: "SAR {amount} refunded" },
  "mail.refund_succeeded.body": { ar: "تم استرداد مبلغ {amount} ر.س إلى وسيلة الدفع الأصلية ({target}).", en: "SAR {amount} was refunded to the original payment method ({target})." },
  "mail.chat_message.subject": { ar: "رسالة جديدة من {name}", en: "New message from {name}" },
  "mail.chat_message.body": { ar: "رسالة جديدة من {name}: «{preview}»", en: "You have a new message from {name}: “{preview}”" },

  // ---- cook
  "mail.new_order.subject": { ar: "طلب جديد #{id}", en: "New order #{id}" },
  "mail.new_order.body": { ar: "طلب جديد #{id} من {customer}: {count} عنصر بقيمة {amount} ر.س ({type}). {status}", en: "New order #{id} from {customer}: {count} items, SAR {amount} ({type}). {status}" },
  "mail.new_order.manual": { ar: "يرجى قبوله أو رفضه من صفحة الطلبات.", en: "Please accept or decline it from the orders page." },
  "mail.new_order.auto": { ar: "تم قبوله تلقائياً وفق الإعدادات.", en: "It was accepted automatically according to your settings." },
  "mail.order_switched_pickup.subject": { ar: "الطلب #{id} أصبح استلاماً بنفسه", en: "Order #{id} switched to self-pickup" },
  "mail.order_switched_pickup.body": { ar: "تم تحويل الطلب #{id} من التوصيل إلى الاستلام من المطبخ بطلب من العميل.", en: "The customer switched order #{id} from delivery to self-pickup at the kitchen." },
  "mail.order_timeout.subject": { ar: "رُفض الطلب #{id} تلقائياً", en: "Order #{id} was declined automatically" },
  "mail.order_timeout.body": { ar: "رُفض الطلب #{id} تلقائياً لأنه لم يُقبل خلال {minutes} دقيقة.", en: "Order #{id} was declined automatically because it was not answered within {minutes} minutes." },
  "mail.capacity_full.subject": { ar: "اكتملت السعة ليوم {date}", en: "Your capacity for {date} is full" },
  "mail.capacity_full.body": { ar: "وصلت طلبات يوم {date} إلى السعة القصوى ({count} طلب). ستُرفض الطلبات الجديدة لهذا اليوم تلقائياً.", en: "Orders for {date} reached your capacity ({count} orders). New orders for that day are refused automatically." },
  "mail.package_bought.subject": { ar: "تم شراء الباقة {package}", en: "Package {package} was bought" },
  "mail.package_bought.body": { ar: "اشترى {customer} الباقة {package} بقيمة {amount} ر.س. ستظهر حجوزاته في تقويم الإنتاج.", en: "{customer} bought the package {package} for SAR {amount}. The bookings will appear in your production calendar." },
  "mail.booking_changed.subject": { ar: "تعديل حجز الطلب #{id}", en: "Booking of order #{id} changed" },
  "mail.booking_changed.body": { ar: "تم تغيير حجز الطلب #{id} إلى {date} في الفترة {window} بطلب من العميل.", en: "The customer moved the booking of order #{id} to {date}, {window}." },
  "mail.featured_activated.subject": { ar: "تم تفعيل الإعلان المميز", en: "Your featured placement is active" },
  "mail.featured_activated.body": { ar: "يظهر المطبخ الآن في مقدمة نتائج البحث من {from} إلى {to}.", en: "Your kitchen is now listed first in browsing results from {from} to {to}." },

  // ---- cook and driver: account and wallet (D2 I.3, I.8)
  "mail.account_approved.subject": { ar: "تمت الموافقة على الحساب", en: "Your account was approved" },
  "mail.account_approved.body": { ar: "راجعت الإدارة المستندات ووافقت على الحساب. يمكن البدء الآن.", en: "The administrator reviewed your documents and approved your account. You can start now." },
  "mail.account_rejected.subject": { ar: "لم تتم الموافقة على الحساب", en: "Your account was not approved" },
  "mail.account_rejected.body": { ar: "لم توافق الإدارة على التسجيل. السبب: {reason}.", en: "The administrator did not approve your registration. Reason: {reason}." },
  "mail.account_suspended.subject": { ar: "تم إيقاف الحساب", en: "Your account was suspended" },
  "mail.account_suspended.body": { ar: "أوقفت الإدارة الحساب مؤقتاً. السبب: {reason}. يُرجى التواصل مع الإدارة لمزيد من المعلومات.", en: "The administrator suspended the account. Reason: {reason}. Please contact the administrator for more information." },
  "mail.account_reactivated.subject": { ar: "تم تفعيل الحساب من جديد", en: "Your account is active again" },
  "mail.account_reactivated.body": { ar: "أعادت الإدارة تفعيل الحساب ويمكن متابعة العمل.", en: "The administrator reactivated your account and you can continue working." },
  "mail.payout_recorded.subject": { ar: "تم تسجيل تحويل بقيمة {amount} ر.س", en: "Payout of SAR {amount} recorded" },
  "mail.payout_recorded.body": { ar: "سجّلت الإدارة تحويلاً بقيمة {amount} ر.س إلى الحساب (مرجع التحويل: {ref}). الرصيد الحالي: {balance} ر.س.", en: "The administrator recorded a transfer of SAR {amount} to your bank account (reference {ref}). Your current balance is SAR {balance}." },
  "mail.wallet_adjustment.subject": { ar: "تسوية في المحفظة", en: "Wallet adjustment" },
  "mail.wallet_adjustment.body": { ar: "سجّلت الإدارة حركة بقيمة {amount} ر.س في المحفظة: {description}. الرصيد الحالي: {balance} ر.س.", en: "The administrator recorded SAR {amount} in your wallet: {description}. Your current balance is SAR {balance}." },

  // Password reset link (one layout with the other mails; validity from the settings)
  "mail.password_reset.subject": { ar: "استعادة كلمة مرور {portal}", en: "Reset the password of your {portal}" },
  "mail.password_reset.body": { ar: "وصل طلب لتعيين كلمة مرور جديدة في {portal} على هوم بايت. يُرجى فتح الرابط خلال {minutes} دقيقة. إذا لم يكن الطلب من صاحب الحساب، فلا حاجة لأي إجراء وتبقى كلمة المرور الحالية كما هي.", en: "A request was received to set a new password for your HomeBite {portal}. Please open the link within {minutes} minutes. If the request was not made by the account owner, no action is needed and the current password stays the same." },
  "mail.portal.customer": { ar: "حساب العميل", en: "customer account" },
  "mail.portal.cook": { ar: "حساب الأسرة", en: "home cook account" },
  "mail.portal.driver": { ar: "حساب السائق", en: "driver account" },
  "mail.portal.admin": { ar: "حساب الإدارة", en: "administrator account" },

  // ---- One package day switched between delivery and pickup
  "mail.method.delivery": { ar: "توصيل", en: "delivery" },
  "mail.method.pickup": { ar: "استلام من المطبخ", en: "pickup from the kitchen" },
  "mail.booking_method_changed.subject": { ar: "تغيير طريقة استلام الطلب #{id}", en: "Order #{id}: receiving method changed" },
  "mail.booking_method_changed.body": { ar: "أصبحت طريقة استلام الطلب #{id} ليوم {date}: {method}. يظهر التغيير في تقويم الإنتاج وقائمة الطلبات.", en: "Order #{id} for {date} is now: {method}. The change shows in the production calendar and the orders list." },
  "mail.day_fee_unpaid.subject": { ar: "لم يكتمل دفع رسوم توصيل الطلب #{id}", en: "The delivery fee of order #{id} was not paid" },
  "mail.day_fee_unpaid.body": { ar: "لم يكتمل دفع رسوم توصيل يوم {date} من {cook} خلال المهلة المحددة، فبقي الحجز وأصبح استلاماً من المطبخ. يمكن تغيير طريقة الاستلام من تقويم الباقة قبل انتهاء مهلة التعديل.", en: "The delivery fee for {date} from {cook} was not paid in time, so the booking stays as a pickup from the kitchen. The method can be changed from the package calendar before the change deadline." },
});

export type MailMessageKey = keyof typeof mailMessages;
