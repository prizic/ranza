import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for editing a webhook endpoint and rotating its signing secret (ADR
 * 0086), in all three languages: `integrations.endpointEdit`.
 *
 * Typed from the English, so a key missing in Turkish or Arabic is a type error
 * rather than English quietly appearing on an Arabic page. The Turkish and
 * Arabic have not been read by a native speaker.
 */
const en = {
  edit: "Edit",
  editNamed: "Edit endpoint {name}",
  editTitle: "Edit webhook endpoint",
  editHeading: "Change this endpoint",
  editDescription:
    "Change where and what this endpoint receives. Its signing secret does not change; use Rotate secret for that.",
  save: "Save changes",
  saving: "Saving...",
  unchanged: "Nothing has changed yet.",
  propertyLabel: "Properties",
  propertyHint:
    "Choose one Property to send only its events, or leave it on all Properties.",
  allProperties: "All Properties",
  propertyPlaceholder: "Choose a Property",
  onlyAt: "Only {property}",
  onlyAtOne: "Only one Property",
  enabledLabel: "Sending",
  enabledOn: "Send events to this endpoint",
  enabledHint:
    "Switch it off to hold the endpoint: nothing is queued and nothing is sent. Events that happen while it is off are not sent later.",
  switchedOff: "Switched off",
  switchedOffNote:
    "No events are queued for this endpoint until it is switched on.",
  rotate: "Rotate secret",
  rotateNamed: "Rotate the signing secret of {name}",
  rotateTitle: "Rotate the signing secret?",
  rotateDescription:
    "{name} gets a new signing secret, shown once. The current one keeps signing beside it for 24 hours, so the receiver can switch over without missing a delivery.",
  rotateConfirm: "Rotate secret",
  rotating: "Rotating...",
  rotatedTitle: "New signing secret",
  rotatedGrace:
    "The previous secret also signs every delivery until {until}. Give the receiver this one before then.",
  graceNote: "The previous secret also signs until {until}.",
  secretReceiverUse:
    "While both sign, X-Ranza-Signature holds two comma-separated signatures. A receiver accepts the delivery when either one matches the secret it holds.",
};

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type EndpointEditMessages = Shape<typeof en>;

const tr: EndpointEditMessages = {
  edit: "Düzenle",
  editNamed: "{name} uç noktasını düzenle",
  editTitle: "Webhook uç noktasını düzenle",
  editHeading: "Bu uç noktayı değiştir",
  editDescription:
    "Bu uç noktanın neyi nereye alacağını değiştirin. İmza sırrı değişmez; bunun için Sırrı yenile'yi kullanın.",
  save: "Değişiklikleri kaydet",
  saving: "Kaydediliyor...",
  unchanged: "Henüz bir şey değişmedi.",
  propertyLabel: "Tesisler",
  propertyHint:
    "Yalnızca bir tesisin olaylarını göndermek için o tesisi seçin; tüm tesisler için olduğu gibi bırakın.",
  allProperties: "Tüm tesisler",
  propertyPlaceholder: "Bir tesis seçin",
  onlyAt: "Yalnızca {property}",
  onlyAtOne: "Yalnızca bir tesis",
  enabledLabel: "Gönderim",
  enabledOn: "Bu uç noktaya olay gönder",
  enabledHint:
    "Uç noktayı beklemeye almak için kapatın: hiçbir şey kuyruğa alınmaz ve gönderilmez. Kapalıyken gerçekleşen olaylar sonradan gönderilmez.",
  switchedOff: "Kapalı",
  switchedOffNote: "Açılana kadar bu uç nokta için olay kuyruğa alınmaz.",
  rotate: "Sırrı yenile",
  rotateNamed: "{name} imza sırrını yenile",
  rotateTitle: "İmza sırrı yenilensin mi?",
  rotateDescription:
    "{name} için bir kez gösterilecek yeni bir imza sırrı oluşturulur. Mevcut sır 24 saat boyunca yenisinin yanında imzalamaya devam eder; alıcı hiçbir gönderimi kaçırmadan geçiş yapabilir.",
  rotateConfirm: "Sırrı yenile",
  rotating: "Yenileniyor...",
  rotatedTitle: "Yeni imza sırrı",
  rotatedGrace:
    "Önceki sır da {until} tarihine kadar her gönderimi imzalar. Alıcıya bu sırrı o zamana kadar verin.",
  graceNote: "Önceki sır da {until} tarihine kadar imzalar.",
  secretReceiverUse:
    "İkisi birlikte imzalarken X-Ranza-Signature virgülle ayrılmış iki imza taşır. Alıcı, elindeki sırla herhangi biri eşleşirse gönderimi kabul eder.",
};

const ar: EndpointEditMessages = {
  edit: "تعديل",
  editNamed: "تعديل نقطة الاستقبال {name}",
  editTitle: "تعديل نقطة استقبال ويب هوك",
  editHeading: "غيّر هذه النقطة",
  editDescription:
    "غيّر ما تستقبله هذه النقطة وأين. لا يتغيّر سرّ التوقيع؛ استخدم «تدوير السر» لذلك.",
  save: "حفظ التغييرات",
  saving: "جارٍ الحفظ...",
  unchanged: "لم يتغيّر شيء بعد.",
  propertyLabel: "المنشآت",
  propertyHint:
    "اختر منشأة واحدة لإرسال أحداثها فقط، أو اتركها على كل المنشآت.",
  allProperties: "كل المنشآت",
  propertyPlaceholder: "اختر منشأة",
  onlyAt: "{property} فقط",
  onlyAtOne: "منشأة واحدة فقط",
  enabledLabel: "الإرسال",
  enabledOn: "أرسل الأحداث إلى هذه النقطة",
  enabledHint:
    "أوقفه لتعليق النقطة: لا يُوضع شيء في الطابور ولا يُرسل شيء. الأحداث التي تقع أثناء الإيقاف لا تُرسل لاحقًا.",
  switchedOff: "متوقفة",
  switchedOffNote: "لا تُوضع أحداث في الطابور لهذه النقطة حتى يُعاد تشغيلها.",
  rotate: "تدوير السر",
  rotateNamed: "تدوير سرّ التوقيع لـ {name}",
  rotateTitle: "تدوير سرّ التوقيع؟",
  rotateDescription:
    "تحصل {name} على سرّ توقيع جديد يظهر مرة واحدة. يستمر السر الحالي في التوقيع إلى جانبه 24 ساعة، فيمكن للمستقبِل الانتقال دون أن تفوته أي عملية إرسال.",
  rotateConfirm: "تدوير السر",
  rotating: "جارٍ التدوير...",
  rotatedTitle: "سرّ توقيع جديد",
  rotatedGrace:
    "يوقّع السر السابق أيضًا كل عملية إرسال حتى {until}. سلّم المستقبِل هذا السر قبل ذلك.",
  graceNote: "يوقّع السر السابق أيضًا حتى {until}.",
  secretReceiverUse:
    "عندما يوقّع السران معًا يحمل X-Ranza-Signature توقيعين مفصولين بفاصلة. يقبل المستقبِل العملية إذا طابق أحدهما السر الذي يحتفظ به.",
};

export const endpointEditMessages: Record<
  SupportedLocale,
  EndpointEditMessages
> = { en, tr, ar };
