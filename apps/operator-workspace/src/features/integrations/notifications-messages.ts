import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for the undelivered-messages section of the Integrations screen
 * (NT-DEF-06), in all three languages: `integrations.notificationQueue`.
 *
 * Typed from the English, so a key missing in Turkish or Arabic is a type error
 * rather than English quietly appearing on an Arabic page. The Turkish and
 * Arabic have not been read by a native speaker.
 */
const en = {
  heading: "Undelivered messages",
  description:
    "Emails and texts we gave up on after trying several times. Fix the cause first, such as a wrong address or a sender domain that is not verified, then send them again.",
  count: "{count, plural, one {# message} other {# messages}}",
  emptyTitle: "Nothing has failed to send",
  emptyDescription:
    "A message that cannot be delivered after repeated attempts appears here, so it is not lost quietly.",
  columns: {
    recipient: "To",
    message: "Message",
    attempts: "Attempts",
    problem: "Last problem",
    queued: "Queued",
    actions: "Actions",
  },
  templates: {
    staff_invitation: "Staff invitation",
    portal_invitation: "Portal invitation",
    password_reset: "Password reset",
    booking_confirmation: "Booking confirmation",
    booking_request_received: "Booking request received",
    overdue_instalment_alert: "Overdue instalment",
    guardian_leave_alert: "Guardian: leave decided",
    guardian_absence_alert: "Guardian: absence",
    inventory_low_stock_alert: "Low stock",
  },
  channels: { email: "Email", sms: "Text" },
  retry: "Send again",
  retryNamed: "Send again to {recipient}",
  retrying: "Sending…",
  outcome: {
    refused: {
      not_permitted: "You cannot send messages again at this Property.",
      not_found: "That message no longer exists.",
      not_dead_letter: "That message is not waiting any more.",
      suppressed:
        "This address bounced or reported a message as spam, so we will not write to it again.",
      redacted:
        "The link in this message has expired and its text was removed, so it cannot be sent again.",
      exhausted:
        "This message has already been tried as many times as allowed.",
      other: "That could not be done.",
    },
    failed: "Could not send it again. Try again in a moment.",
  },
};

export type NotificationQueueMessages = typeof en;

const tr: NotificationQueueMessages = {
  heading: "İletilemeyen mesajlar",
  description:
    "Birkaç kez denendikten sonra vazgeçtiğimiz e-posta ve kısa mesajlar. Önce nedeni giderin; yanlış bir adres ya da doğrulanmamış bir gönderen alan adı gibi. Sonra yeniden gönderin.",
  count: "{count, plural, one {# mesaj} other {# mesaj}}",
  emptyTitle: "Gönderilemeyen bir şey yok",
  emptyDescription:
    "Tekrarlanan denemelere rağmen iletilemeyen mesaj burada görünür, böylece sessizce kaybolmaz.",
  columns: {
    recipient: "Alıcı",
    message: "Mesaj",
    attempts: "Deneme",
    problem: "Son sorun",
    queued: "Kuyruğa alındı",
    actions: "İşlemler",
  },
  templates: {
    staff_invitation: "Personel daveti",
    portal_invitation: "Portal daveti",
    password_reset: "Parola sıfırlama",
    booking_confirmation: "Rezervasyon onayı",
    booking_request_received: "Rezervasyon talebi alındı",
    overdue_instalment_alert: "Geciken taksit",
    guardian_leave_alert: "Veli: izin kararı",
    guardian_absence_alert: "Veli: yoklama",
    inventory_low_stock_alert: "Düşük stok",
  },
  channels: { email: "E-posta", sms: "Kısa mesaj" },
  retry: "Yeniden gönder",
  retryNamed: "{recipient} adresine yeniden gönder",
  retrying: "Gönderiliyor…",
  outcome: {
    refused: {
      not_permitted: "Bu tesiste mesajları yeniden gönderme yetkiniz yok.",
      not_found: "Bu mesaj artık yok.",
      not_dead_letter: "Bu mesaj artık beklemiyor.",
      suppressed:
        "Bu adres geri döndü ya da bir mesajı spam olarak bildirdi; bu yüzden ona bir daha yazmayacağız.",
      redacted:
        "Bu mesajdaki bağlantının süresi doldu ve metni kaldırıldı; yeniden gönderilemez.",
      exhausted: "Bu mesaj izin verilen en fazla sayıda denendi.",
      other: "Bu işlem yapılamadı.",
    },
    failed: "Yeniden gönderilemedi. Birazdan tekrar deneyin.",
  },
};

const ar: NotificationQueueMessages = {
  heading: "الرسائل التي لم تصل",
  description:
    "رسائل بريد ونصوص توقفنا عن محاولة إرسالها بعد عدة محاولات. عالج السبب أولاً، كعنوان خاطئ أو نطاق مرسل غير موثّق، ثم أعد الإرسال.",
  count:
    "{count, plural, one {# رسالة} two {# رسالتان} few {# رسائل} other {# رسالة}}",
  emptyTitle: "لا شيء فشل إرساله",
  emptyDescription:
    "تظهر هنا الرسالة التي تعذّر تسليمها بعد محاولات متكررة، فلا تضيع بصمت.",
  columns: {
    recipient: "إلى",
    message: "الرسالة",
    attempts: "المحاولات",
    problem: "آخر مشكلة",
    queued: "أُدرجت",
    actions: "الإجراءات",
  },
  templates: {
    staff_invitation: "دعوة موظف",
    portal_invitation: "دعوة البوابة",
    password_reset: "إعادة تعيين كلمة المرور",
    booking_confirmation: "تأكيد الحجز",
    booking_request_received: "استلام طلب حجز",
    overdue_instalment_alert: "قسط متأخر",
    guardian_leave_alert: "ولي الأمر: قرار الإجازة",
    guardian_absence_alert: "ولي الأمر: الغياب",
    inventory_low_stock_alert: "مخزون منخفض",
  },
  channels: { email: "بريد إلكتروني", sms: "رسالة نصية" },
  retry: "أعد الإرسال",
  retryNamed: "أعد الإرسال إلى {recipient}",
  retrying: "جارٍ الإرسال…",
  outcome: {
    refused: {
      not_permitted: "لا تملك صلاحية إعادة إرسال الرسائل في هذه المنشأة.",
      not_found: "هذه الرسالة لم تعد موجودة.",
      not_dead_letter: "هذه الرسالة لم تعد بانتظار شيء.",
      suppressed:
        "هذا العنوان ارتدّت رسالته أو أبلغ عنها كمزعجة، لذا لن نكتب إليه مجدداً.",
      redacted:
        "انتهت صلاحية الرابط في هذه الرسالة وأُزيل نصها، فلا يمكن إعادة إرسالها.",
      exhausted: "جُرّبت هذه الرسالة أقصى عدد مسموح من المرات.",
      other: "تعذّر تنفيذ ذلك.",
    },
    failed: "تعذّرت إعادة الإرسال. حاول مجدداً بعد قليل.",
  },
};

export const notificationQueueMessages: Record<
  SupportedLocale,
  NotificationQueueMessages
> = { en, tr, ar };
