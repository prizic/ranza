import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for online payments (ADR 0084): the gateway card in Configuration and
 * the "Collect online payment" action on a Folio, in all three languages.
 *
 * The Turkish and Arabic have not been read by a native speaker (PG-S10-04).
 */
const en = {
  cancel: "Cancel",
  saving: "Saving…",
  outcome: {
    idle: "",
    done: "",
    not_permitted:
      "You are not allowed to do that here, or it is no longer there.",
    out_of_bounds: "One of the values is outside what is allowed.",
    gateway_off: "That gateway is switched off or has no keys yet.",
    intent_not_waiting:
      "That payment has already moved on and cannot be changed.",
    folio_closed: "The Folio is closed, so no payment can be asked for.",
    history: "That record is history and cannot be changed.",
    provider_unavailable:
      "The payment provider could not be reached. Nothing was charged; try again.",
    provider_refused:
      "The payment provider refused the request. Check the keys and the amount.",
    encryption_unavailable:
      "This installation has no key to encrypt secrets with, so none can be saved. Ask the person who runs the server.",
    fieldMissing:
      "Fill in the required fields. A secret key needs its webhook secret too.",
    invalid: "Something in the form is not valid. Check it and try again.",
    amountInvalid:
      "Write the amount as a number above zero, for example 250.00.",
    signedOut: "You are signed out. Sign in again.",
    failed:
      "That did not work and nothing was changed. Try again; if it keeps failing, tell your administrator.",
  },
  gateway: {
    title: "Online payments",
    hint: "Let a Guest pay a Folio by card on the provider's own page. Ranza never sees a card number, and a payment is recorded on the Folio only when the provider confirms it.",
    emptyTitle: "No gateway configured",
    emptyDescription:
      "Set up Stripe or iyzico to send a payment link from a Folio.",
    configure: "Set up gateway",
    edit: "Edit",
    providers: { stripe: "Stripe", iyzico: "iyzico" },
    modes: { sandbox: "Sandbox (test)", live: "Live" },
    statuses: { on: "On", off: "Off" },
    secretsSet: "Keys stored (hidden)",
    secretsMissing: "No keys stored",
    webhookTitle: "Webhook address",
    webhookHint:
      "Give this address to the provider so it can tell Ranza a payment arrived. It works only for this gateway.",
    deliveries: "Recent deliveries",
    deliveriesEmpty: "No delivery has arrived yet.",
    deliveryColumns: { when: "When", type: "Event", outcome: "Outcome" },
    deliveryOutcomes: {
      reconciled: "Recorded on the Folio",
      duplicate_ignored: "Already recorded",
      received: "Received, not yet applied",
      unmatched: "No matching payment",
      failed: "Failed or signature did not verify",
    },
    noEncryption:
      "This installation cannot store keys yet: no encryption key is configured on the server.",
    form: {
      eyebrow: "Gateway",
      title: "Set up online payments",
      provider: "Provider",
      mode: "Mode",
      label: "Name shown to staff",
      publicKey: "Public (publishable) key",
      merchantId: "Merchant id",
      secretKey: "Secret key",
      secretHint:
        "Stored encrypted and never shown again. Leave empty to keep the stored key.",
      webhookSecret: "Webhook signing secret",
      webhookHint:
        "For iyzico the secret key signs deliveries, so this can stay empty.",
      enabled: "Accept payments through this gateway",
      save: "Save gateway",
    },
  },
  collect: {
    action: "Collect online payment",
    title: "Collect online payment",
    eyebrow: "Payment link",
    hint: "Creates a payment link for the Guest. Nothing is posted to the Folio until the provider confirms the payment.",
    gateway: "Gateway",
    amount: "Amount ({currency})",
    amountHint: "Prefilled with what is due. Change it for a deposit.",
    description: "Shown to the Guest",
    create: "Create payment link",
    creating: "Creating…",
    linkReady: "Payment link ready",
    linkHint:
      "Send this to the Guest. It stays valid until the provider expires it.",
    open: "Open link",
    copy: "Copy link",
    copied: "Copied",
    noGateway:
      "No gateway is on for this Property. Set one up in Configuration.",
  },
  intents: {
    title: "Online payments",
    empty: "No online payment has been asked for on this Folio.",
    columns: { when: "Asked", amount: "Amount", status: "Status", action: "" },
    statuses: {
      created: "Waiting for the Guest",
      pending_capture: "Waiting for the Guest",
      succeeded: "Paid",
      failed: "Failed",
      cancelled: "Cancelled",
      refunded: "Refunded",
    },
    cancel: "Cancel link",
    paidBanner:
      "Back from the payment page. The Folio updates when the provider confirms; this can take a few seconds.",
    cancelledBanner: "The Guest left the payment page without paying.",
  },
};

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type PaymentsMessages = Shape<typeof en>;

const tr: PaymentsMessages = {
  cancel: "Vazgeç",
  saving: "Kaydediliyor…",
  outcome: {
    idle: "",
    done: "",
    not_permitted: "Burada bunu yapmaya yetkiniz yok ya da kayıt artık yok.",
    out_of_bounds: "Değerlerden biri izin verilen aralığın dışında.",
    gateway_off: "Bu ağ geçidi kapalı ya da henüz anahtarı yok.",
    intent_not_waiting: "Bu ödeme ilerlemiş ve artık değiştirilemez.",
    folio_closed: "Folyo kapalı; ödeme istenemez.",
    history: "Bu kayıt geçmiştir ve değiştirilemez.",
    provider_unavailable:
      "Ödeme sağlayıcısına ulaşılamadı. Tahsilat yapılmadı; yeniden deneyin.",
    provider_refused:
      "Ödeme sağlayıcısı isteği reddetti. Anahtarları ve tutarı kontrol edin.",
    encryption_unavailable:
      "Bu kurulumda sırları şifreleyecek anahtar yok, bu yüzden kaydedilemez. Sunucuyu işleten kişiye başvurun.",
    fieldMissing:
      "Zorunlu alanları doldurun. Gizli anahtarın webhook sırrı da gerekir.",
    invalid: "Formdaki bir şey geçerli değil. Kontrol edip yeniden deneyin.",
    amountInvalid:
      "Tutarı sıfırdan büyük bir sayı olarak yazın, örneğin 250,00.",
    signedOut: "Oturumunuz kapandı. Yeniden giriş yapın.",
    failed:
      "Bu işlem yapılamadı ve hiçbir şey değişmedi. Yeniden deneyin; sürerse yöneticinize bildirin.",
  },
  gateway: {
    title: "Çevrimiçi ödemeler",
    hint: "Misafir, folyosunu sağlayıcının kendi sayfasında kartla ödeyebilsin. Ranza kart numarasını hiç görmez; ödeme folyoya yalnız sağlayıcı onayladığında işlenir.",
    emptyTitle: "Ağ geçidi ayarlanmamış",
    emptyDescription:
      "Folyodan ödeme bağlantısı göndermek için Stripe ya da iyzico kurun.",
    configure: "Ağ geçidi kur",
    edit: "Düzenle",
    providers: { stripe: "Stripe", iyzico: "iyzico" },
    modes: { sandbox: "Sandbox (test)", live: "Canlı" },
    statuses: { on: "Açık", off: "Kapalı" },
    secretsSet: "Anahtarlar kayıtlı (gizli)",
    secretsMissing: "Kayıtlı anahtar yok",
    webhookTitle: "Webhook adresi",
    webhookHint:
      "Bu adresi sağlayıcıya verin; ödeme geldiğinde Ranza'ya haber versin. Yalnız bu ağ geçidi için çalışır.",
    deliveries: "Son bildirimler",
    deliveriesEmpty: "Henüz bildirim gelmedi.",
    deliveryColumns: { when: "Zaman", type: "Olay", outcome: "Sonuç" },
    deliveryOutcomes: {
      reconciled: "Folyoya işlendi",
      duplicate_ignored: "Zaten işlenmişti",
      received: "Alındı, henüz işlenmedi",
      unmatched: "Eşleşen ödeme yok",
      failed: "Başarısız ya da imza doğrulanamadı",
    },
    noEncryption:
      "Bu kurulum henüz anahtar saklayamıyor: sunucuda şifreleme anahtarı tanımlı değil.",
    form: {
      eyebrow: "Ağ geçidi",
      title: "Çevrimiçi ödemeyi kur",
      provider: "Sağlayıcı",
      mode: "Mod",
      label: "Personele görünen ad",
      publicKey: "Herkese açık anahtar",
      merchantId: "Üye işyeri kimliği",
      secretKey: "Gizli anahtar",
      secretHint:
        "Şifreli saklanır ve bir daha gösterilmez. Kayıtlı anahtarı korumak için boş bırakın.",
      webhookSecret: "Webhook imza sırrı",
      webhookHint:
        "iyzico'da bildirimleri gizli anahtar imzalar; bu alan boş kalabilir.",
      enabled: "Bu ağ geçidinden ödeme kabul et",
      save: "Ağ geçidini kaydet",
    },
  },
  collect: {
    action: "Çevrimiçi ödeme al",
    title: "Çevrimiçi ödeme al",
    eyebrow: "Ödeme bağlantısı",
    hint: "Misafir için ödeme bağlantısı oluşturur. Sağlayıcı ödemeyi onaylayana kadar folyoya hiçbir şey işlenmez.",
    gateway: "Ağ geçidi",
    amount: "Tutar ({currency})",
    amountHint: "Ödenecek tutarla dolu gelir. Kapora için değiştirin.",
    description: "Misafire gösterilen açıklama",
    create: "Ödeme bağlantısı oluştur",
    creating: "Oluşturuluyor…",
    linkReady: "Ödeme bağlantısı hazır",
    linkHint:
      "Misafire gönderin. Sağlayıcı süresini bitirene kadar geçerlidir.",
    open: "Bağlantıyı aç",
    copy: "Bağlantıyı kopyala",
    copied: "Kopyalandı",
    noGateway: "Bu tesiste açık ağ geçidi yok. Ayarlar'dan kurun.",
  },
  intents: {
    title: "Çevrimiçi ödemeler",
    empty: "Bu folyo için çevrimiçi ödeme istenmedi.",
    columns: { when: "İstenen", amount: "Tutar", status: "Durum", action: "" },
    statuses: {
      created: "Misafir bekleniyor",
      pending_capture: "Misafir bekleniyor",
      succeeded: "Ödendi",
      failed: "Başarısız",
      cancelled: "İptal edildi",
      refunded: "İade edildi",
    },
    cancel: "Bağlantıyı iptal et",
    paidBanner:
      "Ödeme sayfasından döndünüz. Folyo sağlayıcı onayladığında güncellenir; birkaç saniye sürebilir.",
    cancelledBanner: "Misafir ödemeden ödeme sayfasından ayrıldı.",
  },
};

const ar: PaymentsMessages = {
  cancel: "إلغاء",
  saving: "جارٍ الحفظ…",
  outcome: {
    idle: "",
    done: "",
    not_permitted: "غير مسموح لك بذلك هنا، أو لم يعد موجوداً.",
    out_of_bounds: "إحدى القيم خارج المسموح.",
    gateway_off: "هذه البوابة مطفأة أو بلا مفاتيح بعد.",
    intent_not_waiting: "هذه الدفعة تقدمت ولا يمكن تغييرها.",
    folio_closed: "الفاتورة مغلقة، فلا يمكن طلب دفعة.",
    history: "هذا السجل تاريخ ولا يمكن تغييره.",
    provider_unavailable:
      "تعذر الوصول إلى مزود الدفع. لم يُخصم شيء؛ أعد المحاولة.",
    provider_refused: "رفض مزود الدفع الطلب. تحقق من المفاتيح والمبلغ.",
    encryption_unavailable:
      "لا يوجد في هذا التثبيت مفتاح لتشفير الأسرار فلا يمكن حفظها. اسأل من يدير الخادم.",
    fieldMissing:
      "املأ الحقول المطلوبة. يحتاج المفتاح السري إلى سر الويب هوك أيضاً.",
    invalid: "هناك شيء غير صالح في النموذج. تحقق وأعد المحاولة.",
    amountInvalid: "اكتب المبلغ رقماً أكبر من صفر، مثل 250.00.",
    signedOut: "انتهت جلستك. سجّل الدخول مرة أخرى.",
    failed:
      "لم ينجح ذلك ولم يتغير شيء. أعد المحاولة، وإن استمر الفشل فأبلغ المسؤول.",
  },
  gateway: {
    title: "المدفوعات عبر الإنترنت",
    hint: "دع الضيف يدفع فاتورته بالبطاقة في صفحة المزود نفسها. لا يرى رنزا رقم البطاقة أبداً، وتُسجَّل الدفعة في الفاتورة فقط عندما يؤكدها المزود.",
    emptyTitle: "لم تُضبط بوابة دفع",
    emptyDescription: "اضبط Stripe أو iyzico لإرسال رابط دفع من الفاتورة.",
    configure: "ضبط البوابة",
    edit: "تعديل",
    providers: { stripe: "Stripe", iyzico: "iyzico" },
    modes: { sandbox: "تجريبي", live: "فعلي" },
    statuses: { on: "مفعّلة", off: "مطفأة" },
    secretsSet: "المفاتيح محفوظة (مخفية)",
    secretsMissing: "لا مفاتيح محفوظة",
    webhookTitle: "عنوان الويب هوك",
    webhookHint:
      "أعطِ هذا العنوان للمزود ليخبر رنزا بوصول الدفعة. يعمل لهذه البوابة فقط.",
    deliveries: "آخر الإشعارات",
    deliveriesEmpty: "لم يصل أي إشعار بعد.",
    deliveryColumns: { when: "الوقت", type: "الحدث", outcome: "النتيجة" },
    deliveryOutcomes: {
      reconciled: "سُجّلت في الفاتورة",
      duplicate_ignored: "سُجّلت سابقاً",
      received: "استُلم ولم يُطبَّق بعد",
      unmatched: "لا دفعة مطابقة",
      failed: "فشل أو لم يتحقق التوقيع",
    },
    noEncryption:
      "لا يستطيع هذا التثبيت حفظ المفاتيح بعد: لا مفتاح تشفير مضبوط على الخادم.",
    form: {
      eyebrow: "بوابة",
      title: "ضبط الدفع عبر الإنترنت",
      provider: "المزود",
      mode: "الوضع",
      label: "الاسم الظاهر للموظفين",
      publicKey: "المفتاح العام",
      merchantId: "معرّف التاجر",
      secretKey: "المفتاح السري",
      secretHint:
        "يُخزَّن مشفراً ولا يُعرض مرة أخرى. اتركه فارغاً للإبقاء على المفتاح المحفوظ.",
      webhookSecret: "سر توقيع الويب هوك",
      webhookHint:
        "في iyzico يوقّع المفتاح السري الإشعارات، فيمكن ترك هذا فارغاً.",
      enabled: "اقبل المدفوعات عبر هذه البوابة",
      save: "حفظ البوابة",
    },
  },
  collect: {
    action: "تحصيل دفعة عبر الإنترنت",
    title: "تحصيل دفعة عبر الإنترنت",
    eyebrow: "رابط دفع",
    hint: "ينشئ رابط دفع للضيف. لا يُسجَّل شيء في الفاتورة حتى يؤكد المزود الدفعة.",
    gateway: "البوابة",
    amount: "المبلغ ({currency})",
    amountHint: "معبّأ بالمستحق. غيّره للعربون.",
    description: "الوصف الظاهر للضيف",
    create: "إنشاء رابط الدفع",
    creating: "جارٍ الإنشاء…",
    linkReady: "رابط الدفع جاهز",
    linkHint: "أرسله إلى الضيف. يبقى صالحاً حتى ينهيه المزود.",
    open: "فتح الرابط",
    copy: "نسخ الرابط",
    copied: "تم النسخ",
    noGateway: "لا بوابة مفعّلة لهذه المنشأة. اضبط واحدة في الإعدادات.",
  },
  intents: {
    title: "المدفوعات عبر الإنترنت",
    empty: "لم تُطلب أي دفعة عبر الإنترنت على هذه الفاتورة.",
    columns: { when: "طُلبت", amount: "المبلغ", status: "الحالة", action: "" },
    statuses: {
      created: "بانتظار الضيف",
      pending_capture: "بانتظار الضيف",
      succeeded: "مدفوعة",
      failed: "فشلت",
      cancelled: "ملغاة",
      refunded: "مستردة",
    },
    cancel: "إلغاء الرابط",
    paidBanner:
      "عدتَ من صفحة الدفع. تتحدث الفاتورة عندما يؤكد المزود؛ وقد يستغرق ذلك ثوانيَ.",
    cancelledBanner: "غادر الضيف صفحة الدفع دون أن يدفع.",
  },
};

export const paymentsMessages: Record<SupportedLocale, PaymentsMessages> = {
  en,
  tr,
  ar,
};
