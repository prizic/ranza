import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for the Storefront & Direct Booking card on the Configuration screen
 * (ADR 0082), in all three languages. Typed from the English, so a key missing
 * in Turkish or Arabic is a type error rather than English quietly appearing on
 * an Arabic page.
 */
const en = {
  title: "Storefront and direct booking",
  hint: "A public page for this Property where guests see the rooms that are free and book without an account.",
  readOnly:
    "You can read these. Changing them needs the configuration permission.",
  notSwitchedOn:
    "Direct booking is not switched on for this Property. You can write the page now; it can be published once Direct booking is switched on under Capabilities.",
  slug: "Address",
  slugHint:
    "Lower-case letters, digits and hyphens, three or more. It is the end of the page's web address.",
  published: "Published",
  publishedHint:
    "Off, the page does not exist for anyone. On, anyone with the address can see the rooms and book.",
  mode: "How a booking is taken",
  modes: {
    instant_confirmed: "Confirmed at once",
    request_only: "Request only",
  },
  modeHints: {
    instant_confirmed: "The room is held when the guest books.",
    request_only:
      "The front desk confirms each request, and no room is held until it does.",
  },
  headline: "Headline",
  description: "Description",
  cancellation: "Cancellation policy",
  city: "City",
  country: "Country code",
  checkIn: "Check-in from",
  checkOut: "Check-out by",
  languages: { tr: "Türkçe", en: "English", ar: "العربية" },
  reason: "Reason for the change",
  reasonHint:
    "Optional. Recorded with who made the change; three characters at least.",
  save: "Save page",
  saving: "Saving…",
  address: "Public address",
  copy: "Copy address",
  copied: "Copied",
  openPage: "Open the page",
  notPublishedYet:
    "Not published: this address shows nothing until you publish.",
  outcomes: {
    saved: "Saved.",
    unchanged: "Nothing changed.",
    refused:
      "You cannot change this here. It needs the configuration permission at this Property, and Direct booking switched on to publish.",
    slug_invalid:
      "That address is not allowed. Use lower-case letters, digits and hyphens, three or more.",
    slug_taken: "Another Property already uses that address. Choose another.",
    headline_required:
      "Write a headline in at least one language before publishing.",
    invalid: "Check the fields: one of them is not valid.",
    signedOut: "Your session ended. Sign in again to continue.",
    error:
      "That did not work and nothing changed. The error was recorded. Try again in a moment.",
  },
};

export type StorefrontMessages = typeof en;
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

const tr: Widen<StorefrontMessages> = {
  title: "Vitrin ve doğrudan rezervasyon",
  hint: "Bu Tesis için herkese açık bir sayfa: misafirler boş odaları görür ve hesap açmadan rezervasyon yapar.",
  readOnly:
    "Bunları okuyabilirsiniz. Değiştirmek için yapılandırma izni gerekir.",
  notSwitchedOn:
    "Doğrudan rezervasyon bu Tesiste açık değil. Sayfayı şimdi yazabilirsiniz; Yetenekler bölümünden Doğrudan rezervasyon açılınca yayınlanabilir.",
  slug: "Adres",
  slugHint:
    "Küçük harf, rakam ve tire; en az üç karakter. Sayfanın web adresinin sonudur.",
  published: "Yayında",
  publishedHint:
    "Kapalıyken sayfa kimse için yoktur. Açıkken adresi bilen herkes odaları görür ve rezervasyon yapar.",
  mode: "Rezervasyon nasıl alınır",
  modes: {
    instant_confirmed: "Hemen onaylı",
    request_only: "Yalnızca talep",
  },
  modeHints: {
    instant_confirmed: "Misafir rezervasyon yapınca oda tutulur.",
    request_only: "Her talebi ön büro onaylar, onaylanana kadar oda tutulmaz.",
  },
  headline: "Başlık",
  description: "Açıklama",
  cancellation: "İptal koşulları",
  city: "Şehir",
  country: "Ülke kodu",
  checkIn: "Giriş saati",
  checkOut: "Çıkış saati",
  languages: { tr: "Türkçe", en: "English", ar: "العربية" },
  reason: "Değişikliğin nedeni",
  reasonHint:
    "İsteğe bağlı. Değişikliği yapanla birlikte kaydedilir; en az üç karakter.",
  save: "Sayfayı kaydet",
  saving: "Kaydediliyor…",
  address: "Herkese açık adres",
  copy: "Adresi kopyala",
  copied: "Kopyalandı",
  openPage: "Sayfayı aç",
  notPublishedYet:
    "Yayında değil: yayınlayana kadar bu adreste hiçbir şey görünmez.",
  outcomes: {
    saved: "Kaydedildi.",
    unchanged: "Hiçbir şey değişmedi.",
    refused:
      "Bunu burada değiştiremezsiniz. Bu Tesiste yapılandırma izni gerekir; yayınlamak için ayrıca Doğrudan rezervasyon açık olmalıdır.",
    slug_invalid:
      "Bu adrese izin verilmiyor. Küçük harf, rakam ve tire kullanın; en az üç karakter.",
    slug_taken: "Bu adresi başka bir Tesis kullanıyor. Başka bir adres seçin.",
    headline_required: "Yayınlamadan önce en az bir dilde başlık yazın.",
    invalid: "Alanları kontrol edin: biri geçerli değil.",
    signedOut: "Oturumunuz sona erdi. Devam etmek için tekrar giriş yapın.",
    error:
      "İşlem olmadı ve hiçbir şey değişmedi. Hata kaydedildi. Biraz sonra tekrar deneyin.",
  },
};

const ar: Widen<StorefrontMessages> = {
  title: "الواجهة العامة والحجز المباشر",
  hint: "صفحة عامة لهذه المنشأة يرى فيها الضيوف الغرف الشاغرة ويحجزون دون حساب.",
  readOnly: "يمكنك قراءة هذه الإعدادات. تغييرها يحتاج إلى صلاحية الإعداد.",
  notSwitchedOn:
    "الحجز المباشر غير مفعّل لهذه المنشأة. يمكنك كتابة الصفحة الآن، ويمكن نشرها بعد تفعيل الحجز المباشر من القدرات.",
  slug: "العنوان",
  slugHint:
    "أحرف صغيرة وأرقام وشرطات، ثلاثة أو أكثر. هو آخر جزء من عنوان الصفحة.",
  published: "منشورة",
  publishedHint:
    "عند الإيقاف لا وجود للصفحة لأحد. عند التشغيل يرى كل من يملك العنوان الغرف ويحجز.",
  mode: "كيف يُقبل الحجز",
  modes: {
    instant_confirmed: "تأكيد فوري",
    request_only: "طلب فقط",
  },
  modeHints: {
    instant_confirmed: "تُحجز الغرفة عند حجز الضيف.",
    request_only: "يؤكد مكتب الاستقبال كل طلب، ولا تُحجز غرفة حتى يؤكده.",
  },
  headline: "العنوان الرئيسي",
  description: "الوصف",
  cancellation: "سياسة الإلغاء",
  city: "المدينة",
  country: "رمز الدولة",
  checkIn: "الوصول من الساعة",
  checkOut: "المغادرة قبل الساعة",
  languages: { tr: "Türkçe", en: "English", ar: "العربية" },
  reason: "سبب التغيير",
  reasonHint: "اختياري. يُسجَّل مع من أجرى التغيير؛ ثلاثة أحرف على الأقل.",
  save: "حفظ الصفحة",
  saving: "جارٍ الحفظ…",
  address: "العنوان العام",
  copy: "نسخ العنوان",
  copied: "تم النسخ",
  openPage: "افتح الصفحة",
  notPublishedYet: "غير منشورة: لا يظهر شيء على هذا العنوان حتى تنشرها.",
  outcomes: {
    saved: "تم الحفظ.",
    unchanged: "لم يتغير شيء.",
    refused:
      "لا يمكنك تغيير هذا هنا. يلزم إذن الإعداد في هذه المنشأة، وتفعيل الحجز المباشر للنشر.",
    slug_invalid:
      "هذا العنوان غير مسموح. استخدم أحرفًا صغيرة وأرقامًا وشرطات، ثلاثة أو أكثر.",
    slug_taken: "منشأة أخرى تستخدم هذا العنوان. اختر عنوانًا آخر.",
    headline_required: "اكتب عنوانًا رئيسيًا بلغة واحدة على الأقل قبل النشر.",
    invalid: "تحقّق من الحقول: أحدها غير صالح.",
    signedOut: "انتهت جلستك. سجّل الدخول مرة أخرى للمتابعة.",
    error:
      "لم تنجح العملية ولم يتغير شيء. سُجّل الخطأ. حاول مرة أخرى بعد قليل.",
  },
};

export const storefrontMessages: Record<SupportedLocale, StorefrontMessages> = {
  tr,
  en,
  ar,
};
