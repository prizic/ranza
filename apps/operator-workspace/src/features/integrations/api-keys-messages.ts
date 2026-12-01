import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for the API keys section of the Integrations screen (ADR 0085), in all
 * three languages: `integrations.apiKeys`.
 *
 * Typed from the English, so a key missing in Turkish or Arabic is a type error
 * rather than English quietly appearing on an Arabic page. The Turkish and
 * Arabic have not been read by a native speaker.
 */
const en = {
  heading: "API keys",
  description:
    "Keys let another system read your bookings and availability, or make reservations, without a person signing in. A key can do only what its scopes say.",
  reference: "API reference (OpenAPI)",
  referenceHint: "Every call a key can make, described for developers.",
  count: "{count, plural, =0 {No keys} one {# key} other {# keys}}",
  emptyTitle: "No API keys yet",
  emptyDescription:
    "Issue a key for each system that needs one, so you can see which is in use and revoke one without touching the others.",
  columns: {
    name: "Key",
    scopes: "Allowed to",
    lastUsed: "Last used",
    expires: "Expires",
    status: "Status",
    actions: "Actions",
  },
  neverUsed: "Never used",
  neverExpires: "Does not expire",
  expiresAtEnd: "End of {date} (UTC)",
  status: {
    active: "Active",
    revoked: "Revoked",
    expired: "Expired",
  },
  revokedOn: "Revoked {date}",
  scopes: {
    properties_read: "Read Properties",
    availability_read: "Read availability",
    reservations_read: "Read reservations",
    reservations_write: "Create and change reservations",
    folios_read: "Read folios",
    resources_read: "Read bookable resources",
  },
  revoke: "Revoke",
  revokeNamed: "Revoke key {name}",
  revokeTitle: "Revoke key",
  revokeDescription:
    "{name} stops working at once, and anything that uses it is refused from its next call. This cannot be undone; issue a new key if it is needed again.",
  revokeConfirm: "Revoke key",
  revoking: "Revoking…",
  cancel: "Cancel",
  issue: "Issue a key",
  issueTitle: "New API key",
  issueHeading: "Issue a key",
  issueDescription:
    "Name the key after the system that will use it and choose what it may do.",
  nameLabel: "Name",
  namePlaceholder: "For example Channel manager",
  nameHint: "Shown in this list. It is not part of the key.",
  scopesLabel: "Allowed to",
  scopesHint: "Give the key only what the system needs.",
  expiryLabel: "Expires on",
  expiryHint:
    "Optional. The key stops working at the end of this day, UTC. Leave empty for a key that does not expire.",
  missing: "Give the key a name and choose at least one thing it may do.",
  issuing: "Issuing…",
  issueSubmit: "Issue key",
  keyTitle: "Copy this key now",
  keyWarning:
    "This is the only time the key is shown. It is not kept, so nobody can look it up later; if it is lost, revoke it and issue another.",
  keyCopy: "Copy key",
  keyCopied: "Copied",
  keyUse: "Send it as “Authorization: Bearer” followed by the key.",
  keyDone: "I have copied it",
  outcome: {
    refused: {
      not_permitted:
        "You are not allowed to do that here. Keys belong to the whole Organization, so this needs access to all of its Properties.",
      invalid: "One of the values is outside what is allowed.",
      duplicate: "A key with that name already exists. Choose another name.",
      too_many_keys:
        "The Organization already has the most keys it can hold. Revoke one that is no longer used.",
      other: "That was refused and nothing was changed.",
    },
    invalid: "{field} cannot be used. Check it and try again.",
    failed: "That did not work and nothing was changed. Try again.",
    fields: {
      name: "The name",
      scopes: "What the key may do",
      expiresAt: "The expiry day",
      other: "A value",
    },
  },
};

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type ApiKeysMessages = Shape<typeof en>;

const tr: ApiKeysMessages = {
  heading: "API anahtarları",
  description:
    "Anahtarlar, başka bir sistemin kimse oturum açmadan rezervasyonlarınızı ve müsaitliği okumasını ya da rezervasyon yapmasını sağlar. Bir anahtar yalnızca kapsamlarının izin verdiğini yapabilir.",
  reference: "API başvurusu (OpenAPI)",
  referenceHint:
    "Bir anahtarın yapabileceği tüm çağrılar, geliştiriciler için açıklanmış.",
  count: "{count, plural, =0 {Anahtar yok} one {# anahtar} other {# anahtar}}",
  emptyTitle: "Henüz API anahtarı yok",
  emptyDescription:
    "Her ihtiyaç duyan sistem için ayrı bir anahtar oluşturun; böylece hangisinin kullanıldığını görür ve diğerlerine dokunmadan birini iptal edebilirsiniz.",
  columns: {
    name: "Anahtar",
    scopes: "İzin verilenler",
    lastUsed: "Son kullanım",
    expires: "Bitiş",
    status: "Durum",
    actions: "İşlemler",
  },
  neverUsed: "Hiç kullanılmadı",
  neverExpires: "Süresiz",
  expiresAtEnd: "{date} günü sonu (UTC)",
  status: {
    active: "Etkin",
    revoked: "İptal edildi",
    expired: "Süresi doldu",
  },
  revokedOn: "{date} tarihinde iptal edildi",
  scopes: {
    properties_read: "Tesisleri okuma",
    availability_read: "Müsaitliği okuma",
    reservations_read: "Rezervasyonları okuma",
    reservations_write: "Rezervasyon oluşturma ve değiştirme",
    folios_read: "Folyoları okuma",
    resources_read: "Rezerve edilebilir kaynakları okuma",
  },
  revoke: "İptal et",
  revokeNamed: "{name} anahtarını iptal et",
  revokeTitle: "Anahtarı iptal et",
  revokeDescription:
    "{name} hemen çalışmaz olur ve onu kullanan her şey bir sonraki çağrısından itibaren reddedilir. Geri alınamaz; yeniden gerekirse yeni bir anahtar oluşturun.",
  revokeConfirm: "Anahtarı iptal et",
  revoking: "İptal ediliyor…",
  cancel: "Vazgeç",
  issue: "Anahtar oluştur",
  issueTitle: "Yeni API anahtarı",
  issueHeading: "Anahtar oluştur",
  issueDescription:
    "Anahtarı kullanacak sistemin adını verin ve neler yapabileceğini seçin.",
  nameLabel: "Ad",
  namePlaceholder: "Örneğin Kanal yöneticisi",
  nameHint: "Bu listede görünür. Anahtarın parçası değildir.",
  scopesLabel: "İzin verilenler",
  scopesHint: "Anahtara yalnızca sistemin ihtiyacı olanı verin.",
  expiryLabel: "Bitiş günü",
  expiryHint:
    "İsteğe bağlı. Anahtar bu günün sonunda, UTC ile çalışmayı bırakır. Süresiz bir anahtar için boş bırakın.",
  missing: "Anahtara bir ad verin ve yapabileceği en az bir şey seçin.",
  issuing: "Oluşturuluyor…",
  issueSubmit: "Anahtarı oluştur",
  keyTitle: "Bu anahtarı şimdi kopyalayın",
  keyWarning:
    "Anahtar yalnızca bu kez gösterilir. Saklanmaz, bu yüzden sonradan kimse bakamaz; kaybolursa iptal edip yenisini oluşturun.",
  keyCopy: "Anahtarı kopyala",
  keyCopied: "Kopyalandı",
  keyUse: "“Authorization: Bearer” ardından anahtar olarak gönderin.",
  keyDone: "Kopyaladım",
  outcome: {
    refused: {
      not_permitted:
        "Bunu burada yapmanıza izin yok. Anahtarlar tüm organizasyona aittir, bu yüzden tüm tesislerine erişim gerekir.",
      invalid: "Değerlerden biri izin verilen aralığın dışında.",
      duplicate: "Bu adda bir anahtar zaten var. Başka bir ad seçin.",
      too_many_keys:
        "Organizasyon tutabileceği en çok anahtara ulaştı. Artık kullanılmayan birini iptal edin.",
      other: "İstek reddedildi ve hiçbir şey değişmedi.",
    },
    invalid: "{field} kullanılamıyor. Kontrol edip yeniden deneyin.",
    failed: "İşlem gerçekleşmedi ve hiçbir şey değişmedi. Yeniden deneyin.",
    fields: {
      name: "Ad",
      scopes: "Anahtarın yapabilecekleri",
      expiresAt: "Bitiş günü",
      other: "Bir değer",
    },
  },
};

const ar: ApiKeysMessages = {
  heading: "مفاتيح API",
  description:
    "تتيح المفاتيح لنظام آخر قراءة حجوزاتك وتوفرها أو إنشاء حجوزات دون أن يسجّل شخص الدخول. لا يستطيع المفتاح إلا ما تسمح به نطاقاته.",
  reference: "مرجع API (OpenAPI)",
  referenceHint: "كل نداء يستطيعه المفتاح، موصوفًا للمطورين.",
  count:
    "{count, plural, =0 {لا مفاتيح} one {مفتاح واحد} two {مفتاحان} few {# مفاتيح} many {# مفتاحًا} other {# مفتاح}}",
  emptyTitle: "لا توجد مفاتيح API بعد",
  emptyDescription:
    "أصدر مفتاحًا لكل نظام يحتاج إليه، لترى أيها مستخدم وتلغي واحدًا دون المساس بالبقية.",
  columns: {
    name: "المفتاح",
    scopes: "مسموح له",
    lastUsed: "آخر استخدام",
    expires: "ينتهي",
    status: "الحالة",
    actions: "الإجراءات",
  },
  neverUsed: "لم يُستخدم قط",
  neverExpires: "لا ينتهي",
  expiresAtEnd: "نهاية يوم {date} (UTC)",
  status: {
    active: "نشط",
    revoked: "ملغى",
    expired: "منتهي الصلاحية",
  },
  revokedOn: "أُلغي في {date}",
  scopes: {
    properties_read: "قراءة المنشآت",
    availability_read: "قراءة التوفر",
    reservations_read: "قراءة الحجوزات",
    reservations_write: "إنشاء الحجوزات وتغييرها",
    folios_read: "قراءة الفوليو",
    resources_read: "قراءة الموارد القابلة للحجز",
  },
  revoke: "إلغاء",
  revokeNamed: "إلغاء المفتاح {name}",
  revokeTitle: "إلغاء المفتاح",
  revokeDescription:
    "يتوقف {name} عن العمل فورًا، وكل ما يستخدمه يُرفض منذ ندائه التالي. لا يمكن التراجع؛ أصدر مفتاحًا جديدًا إن احتجت إليه من جديد.",
  revokeConfirm: "إلغاء المفتاح",
  revoking: "جارٍ الإلغاء…",
  cancel: "إلغاء الأمر",
  issue: "إصدار مفتاح",
  issueTitle: "مفتاح API جديد",
  issueHeading: "إصدار مفتاح",
  issueDescription:
    "سمِّ المفتاح باسم النظام الذي سيستخدمه واختر ما يُسمح له به.",
  nameLabel: "الاسم",
  namePlaceholder: "مثلًا مدير القنوات",
  nameHint: "يظهر في هذه القائمة. وليس جزءًا من المفتاح.",
  scopesLabel: "مسموح له",
  scopesHint: "امنح المفتاح ما يحتاجه النظام فقط.",
  expiryLabel: "ينتهي في",
  expiryHint:
    "اختياري. يتوقف المفتاح عن العمل في نهاية هذا اليوم بالتوقيت العالمي. اتركه فارغًا لمفتاح لا ينتهي.",
  missing: "أعطِ المفتاح اسمًا واختر شيئًا واحدًا على الأقل يُسمح له به.",
  issuing: "جارٍ الإصدار…",
  issueSubmit: "إصدار المفتاح",
  keyTitle: "انسخ هذا المفتاح الآن",
  keyWarning:
    "هذه هي المرة الوحيدة التي يظهر فيها المفتاح. لا يُحفظ، فلا يمكن لأحد البحث عنه لاحقًا؛ إن ضاع فألغِه وأصدر مفتاحًا آخر.",
  keyCopy: "نسخ المفتاح",
  keyCopied: "تم النسخ",
  keyUse: "أرسله في «Authorization: Bearer» متبوعًا بالمفتاح.",
  keyDone: "لقد نسخته",
  outcome: {
    refused: {
      not_permitted:
        "لا يُسمح لك بذلك هنا. المفاتيح تخص المؤسسة كلها، لذا يتطلب ذلك الوصول إلى جميع منشآتها.",
      invalid: "إحدى القيم خارج النطاق المسموح.",
      duplicate: "يوجد مفتاح بهذا الاسم بالفعل. اختر اسمًا آخر.",
      too_many_keys:
        "بلغت المؤسسة أقصى عدد من المفاتيح. ألغِ مفتاحًا لم يعد مستخدمًا.",
      other: "رُفض الطلب ولم يتغيّر شيء.",
    },
    invalid: "لا يمكن استخدام {field}. تحقّق منه وحاول مرة أخرى.",
    failed: "لم تنجح العملية ولم يتغيّر شيء. حاول مرة أخرى.",
    fields: {
      name: "الاسم",
      scopes: "ما يُسمح للمفتاح به",
      expiresAt: "يوم الانتهاء",
      other: "قيمة",
    },
  },
};

export const apiKeysMessages: Record<SupportedLocale, ApiKeysMessages> = {
  en,
  tr,
  ar,
};
