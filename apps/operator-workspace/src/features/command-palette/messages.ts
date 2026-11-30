import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for the command palette and saved views (blueprint 4.6, ADR 0081), in
 * all three languages. Typed from the English, so a key missing in Turkish or
 * Arabic is a type error rather than English quietly appearing on an Arabic
 * page.
 */
const en = {
  open: "Search and commands",
  openHint: "Search or jump to…",
  shortcutMac: "⌘K",
  shortcutOther: "Ctrl K",
  title: "Search and commands",
  description:
    "Search guests, reservations, rooms, folios and maintenance, or jump to a page.",
  placeholder: "Search or jump to a page",
  close: "Close",
  typeMore: "Type at least {min} characters to search records.",
  searching: "Searching…",
  empty: "Nothing matches “{query}”.",
  failed:
    "Search did not work just now. The fault has been recorded. Try again in a moment.",
  noProperty: "Open a Property first to search its records.",
  keysHint: "Arrows to move, Enter to open, Esc to close",
  categories: {
    navigation: "Go to",
    recent: "Recent",
    views: "Saved views",
    guests: "Guests",
    reservations: "Reservations",
    units: "Rooms and beds",
    folios: "Folios",
    maintenance: "Maintenance",
  },
  recent: { clear: "Clear recent" },
  views: {
    title: "Saved views",
    hint: "Keep the filters you use often, for yourself or for colleagues at this Property.",
    none: "No saved views on this page yet.",
    mine: "Yours",
    shared: "Shared",
    apply: "Apply {name}",
    saveCurrent: "Save the current filters",
    nothingToSave: "Set a filter on this page first, then save it here.",
    name: "Name",
    nameHint: "Up to 60 characters.",
    share: "Share with colleagues at this Property",
    save: "Save view",
    saving: "Saving…",
    archive: "Remove {name}",
    saved: "View saved.",
    archived: "View removed.",
    duplicate: "You already have a view with that name here.",
    invalid: "Give the view a name of up to 60 characters.",
    refused: "You cannot do that with this view.",
    signedOut: "You have been signed out. Sign in again to continue.",
    error:
      "That did not work and nothing was changed. The fault has been recorded. Try again in a moment.",
  },
};

export type PaletteMessages = typeof en;

const tr: PaletteMessages = {
  open: "Ara ve komutlar",
  openHint: "Ara veya git…",
  shortcutMac: "⌘K",
  shortcutOther: "Ctrl K",
  title: "Ara ve komutlar",
  description:
    "Misafir, rezervasyon, oda, folyo ve bakım kayıtlarında arayın ya da bir sayfaya gidin.",
  placeholder: "Ara veya bir sayfaya git",
  close: "Kapat",
  typeMore: "Kayıtlarda aramak için en az {min} karakter yazın.",
  searching: "Aranıyor…",
  empty: "“{query}” ile eşleşen bir şey yok.",
  failed: "Arama şu an çalışmadı. Hata kaydedildi. Birazdan tekrar deneyin.",
  noProperty: "Kayıtlarında aramak için önce bir Tesis açın.",
  keysHint: "Ok tuşlarıyla gezin, Enter ile açın, Esc ile kapatın",
  categories: {
    navigation: "Git",
    recent: "Son açılanlar",
    views: "Kayıtlı görünümler",
    guests: "Misafirler",
    reservations: "Rezervasyonlar",
    units: "Odalar ve yataklar",
    folios: "Folyolar",
    maintenance: "Bakım",
  },
  recent: { clear: "Son açılanları temizle" },
  views: {
    title: "Kayıtlı görünümler",
    hint: "Sık kullandığınız filtreleri kendiniz ya da bu Tesisteki meslektaşlarınız için saklayın.",
    none: "Bu sayfada henüz kayıtlı görünüm yok.",
    mine: "Sizin",
    shared: "Paylaşılan",
    apply: "{name} görünümünü uygula",
    saveCurrent: "Geçerli filtreleri kaydet",
    nothingToSave:
      "Önce bu sayfada bir filtre belirleyin, sonra buradan kaydedin.",
    name: "Ad",
    nameHint: "En fazla 60 karakter.",
    share: "Bu Tesisteki meslektaşlarla paylaş",
    save: "Görünümü kaydet",
    saving: "Kaydediliyor…",
    archive: "{name} görünümünü kaldır",
    saved: "Görünüm kaydedildi.",
    archived: "Görünüm kaldırıldı.",
    duplicate: "Burada bu adla zaten bir görünümünüz var.",
    invalid: "Görünüme en fazla 60 karakterlik bir ad verin.",
    refused: "Bu görünümle bunu yapamazsınız.",
    signedOut: "Oturumunuz kapandı. Devam etmek için tekrar giriş yapın.",
    error:
      "Bu işlem olmadı ve hiçbir şey değişmedi. Hata kaydedildi. Birazdan tekrar deneyin.",
  },
};

const ar: PaletteMessages = {
  open: "البحث والأوامر",
  openHint: "ابحث أو انتقل إلى…",
  shortcutMac: "⌘K",
  shortcutOther: "Ctrl K",
  title: "البحث والأوامر",
  description:
    "ابحث في الضيوف والحجوزات والغرف والفواليو والصيانة، أو انتقل إلى صفحة.",
  placeholder: "ابحث أو انتقل إلى صفحة",
  close: "إغلاق",
  typeMore: "اكتب {min} أحرف على الأقل للبحث في السجلات.",
  searching: "جارٍ البحث…",
  empty: "لا شيء يطابق «{query}».",
  failed: "لم ينجح البحث الآن. سُجّل الخطأ. حاول مرة أخرى بعد قليل.",
  noProperty: "افتح منشأة أولًا للبحث في سجلاتها.",
  keysHint: "الأسهم للتنقل وEnter للفتح وEsc للإغلاق",
  categories: {
    navigation: "انتقال إلى",
    recent: "الأخيرة",
    views: "العروض المحفوظة",
    guests: "الضيوف",
    reservations: "الحجوزات",
    units: "الغرف والأسرّة",
    folios: "الفواليو",
    maintenance: "الصيانة",
  },
  recent: { clear: "مسح الأخيرة" },
  views: {
    title: "العروض المحفوظة",
    hint: "احتفظ بالمرشحات التي تستخدمها كثيرًا، لنفسك أو لزملائك في هذه المنشأة.",
    none: "لا توجد عروض محفوظة في هذه الصفحة بعد.",
    mine: "عروضك",
    shared: "مشتركة",
    apply: "تطبيق {name}",
    saveCurrent: "حفظ المرشحات الحالية",
    nothingToSave: "حدّد مرشحًا في هذه الصفحة أولًا ثم احفظه هنا.",
    name: "الاسم",
    nameHint: "حتى 60 حرفًا.",
    share: "مشاركة مع الزملاء في هذه المنشأة",
    save: "حفظ العرض",
    saving: "جارٍ الحفظ…",
    archive: "إزالة {name}",
    saved: "تم حفظ العرض.",
    archived: "أُزيل العرض.",
    duplicate: "لديك بالفعل عرض بهذا الاسم هنا.",
    invalid: "أعطِ العرض اسمًا من 60 حرفًا على الأكثر.",
    refused: "لا يمكنك فعل ذلك بهذا العرض.",
    signedOut: "انتهت جلستك. سجّل الدخول مرة أخرى للمتابعة.",
    error:
      "لم تنجح العملية ولم يتغير شيء. سُجّل الخطأ. حاول مرة أخرى بعد قليل.",
  },
};

export const paletteMessages: Record<SupportedLocale, PaletteMessages> = {
  tr,
  en,
  ar,
};
