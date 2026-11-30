import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for what the other departments say beside a period's figures, and for
 * the comparison with the same period a year, or a window, before (ADR 0080).
 *
 * Typed from the English, so a key missing in Turkish or Arabic is a type error.
 * The Turkish and Arabic have not been read by a native speaker (CR-DEF-05).
 */
const en = {
  heading: "Across departments",
  subheading: "What the other departments recorded in the same days.",
  notAvailable:
    "Not available to you here: your role or this Property does not include it.",
  failed: "Could not be read. The fault was recorded; try again later.",
  download: "Download as CSV",
  revenue: {
    heading: "Revenue by what was charged",
    category: "Category",
    amount: "Net revenue",
    total: "Total",
    note: "Over the closed days. The categories add up to the revenue above, and a reversal counts in the category of the charge it reverses.",
    empty: "Nothing was charged on the closed days.",
    mismatch:
      "These categories do not add up to the revenue above. The fault was recorded.",
    categories: {
      room: "Room nights",
      minibar: "Minibar",
      laundry: "Laundry",
      parking: "Parking",
      extra_bed: "Extra bed",
      key_card: "Key card",
      dining: "Dining",
      other: "Other",
      uncategorised: "No category",
    },
  },
  outOfOrder: {
    heading: "Rooms out of order",
    nights:
      "{count, plural, one {# night out of order} other {# nights out of order}}",
    beside:
      "Beside {available} available nights. They are shown beside the available nights and never taken from them.",
    started:
      "{count, plural, one {# room taken out of order in this period} other {# rooms taken out of order in this period}}",
    now: "{count, plural, one {# room out of order now} other {# rooms out of order now}}",
  },
  readiness: {
    heading: "Rooms ready now",
    asOfNow:
      "As the housekeeping board stands now, not as it stood in the period.",
    ready: "Ready",
    awaitingInspection: "Awaiting inspection",
    dirty: "Dirty",
    occupied: "Occupied",
    outOfService: "Out of service",
    ofInService: "{ready} of {inService} rooms in service",
  },
  feedback: {
    heading: "Guest feedback",
    count:
      "{count, plural, one {# piece of feedback} other {# pieces of feedback}}",
    average: "Average rating",
    averageValue: "{average} of 5",
    rate: "Answered",
    rateValue: "{answered} of {count}",
    empty: "No feedback in this period.",
  },
  mix: {
    heading: "Arrivals by source",
    total: "{count, plural, one {# arrival} other {# arrivals}}",
    classes: {
      direct: "Direct",
      corporate: "Corporate account",
      travel_agency: "Travel agency",
      other_account: "Other account",
    },
    empty: "No arrivals in this period.",
  },
  hr: {
    heading: "People",
    headcount: "Active employees",
    payroll: "Approved payroll, gross",
    notApproved: "Not approved yet",
    monthOnly: "Payroll is monthly, so it is shown on a month.",
  },
  comparison: {
    heading: "Compared",
    againstYear: "Against {month} a year earlier",
    againstWindow:
      "Against the {days, plural, one {day} other {# days}} before",
    sameDays:
      "{count, plural, one {The first # day} other {The same first # days}} of that month, because this month is not over.",
    noPrior: "Nothing to compare: the Property had no activity then.",
    figure: "Figure",
    then: "Then",
    now: "Now",
    change: "Change",
    points: "points",
    occupancy: "Occupancy",
    roomRevenue: "Room revenue",
    otherRevenue: "Other revenue",
    totalRevenue: "Total revenue",
    adr: "Average daily rate (ADR)",
    revPar: "Revenue per available night (RevPAR)",
    collected: "Collected",
  },
};

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type CrossModuleMessages = Shape<typeof en>;

const tr: CrossModuleMessages = {
  heading: "Bölümler arası",
  subheading: "Diğer bölümlerin aynı günlerde kaydettikleri.",
  notAvailable:
    "Burada size gösterilmiyor: rolünüz ya da bu Tesis bunu kapsamıyor.",
  failed: "Okunamadı. Hata kaydedildi; daha sonra yeniden deneyin.",
  download: "CSV olarak indir",
  revenue: {
    heading: "Neye karşı ücretlendirildiğine göre gelir",
    category: "Kategori",
    amount: "Net gelir",
    total: "Toplam",
    note: "Kapanmış günler üzerinden. Kategoriler yukarıdaki gelire eşittir; iptal, iptal ettiği ücretin kategorisinde sayılır.",
    empty: "Kapanmış günlerde ücretlendirilen bir şey yok.",
    mismatch: "Bu kategoriler yukarıdaki gelirle tutmuyor. Hata kaydedildi.",
    categories: {
      room: "Oda geceleri",
      minibar: "Minibar",
      laundry: "Çamaşırhane",
      parking: "Otopark",
      extra_bed: "Ek yatak",
      key_card: "Anahtar kart",
      dining: "Yemek",
      other: "Diğer",
      uncategorised: "Kategorisiz",
    },
  },
  outOfOrder: {
    heading: "Servis dışı odalar",
    nights:
      "{count, plural, one {# gece servis dışı} other {# gece servis dışı}}",
    beside:
      "{available} kullanılabilir gecenin yanında gösterilir; onlardan düşülmez.",
    started:
      "{count, plural, one {Bu dönemde # oda servis dışı bırakıldı} other {Bu dönemde # oda servis dışı bırakıldı}}",
    now: "{count, plural, one {Şu an # oda servis dışı} other {Şu an # oda servis dışı}}",
  },
  readiness: {
    heading: "Şu an hazır odalar",
    asOfNow: "Kat hizmetleri panosunun şu anki hâli; dönemdeki hâli değil.",
    ready: "Hazır",
    awaitingInspection: "Kontrol bekliyor",
    dirty: "Kirli",
    occupied: "Dolu",
    outOfService: "Servis dışı",
    ofInService: "Serviste olan {inService} odanın {ready} tanesi",
  },
  feedback: {
    heading: "Misafir geri bildirimi",
    count: "{count, plural, one {# geri bildirim} other {# geri bildirim}}",
    average: "Ortalama puan",
    averageValue: "5 üzerinden {average}",
    rate: "Yanıtlanan",
    rateValue: "{count} içinden {answered}",
    empty: "Bu dönemde geri bildirim yok.",
  },
  mix: {
    heading: "Gelişlerin kaynağı",
    total: "{count, plural, one {# geliş} other {# geliş}}",
    classes: {
      direct: "Doğrudan",
      corporate: "Kurumsal hesap",
      travel_agency: "Seyahat acentesi",
      other_account: "Diğer hesap",
    },
    empty: "Bu dönemde geliş yok.",
  },
  hr: {
    heading: "İnsan kaynakları",
    headcount: "Çalışan sayısı (etkin)",
    payroll: "Onaylı bordro, brüt",
    notApproved: "Henüz onaylanmadı",
    monthOnly: "Bordro aylıktır; bir ay görünümünde gösterilir.",
  },
  comparison: {
    heading: "Karşılaştırma",
    againstYear: "Bir yıl önceki {month} ile",
    againstWindow: "Önceki {days, plural, one {gün} other {# gün}} ile",
    sameDays:
      "{count, plural, one {O ayın ilk # günü} other {O ayın aynı ilk # günü}}, çünkü bu ay bitmedi.",
    noPrior: "Karşılaştırılacak bir şey yok: Tesiste o zaman hareket yoktu.",
    figure: "Gösterge",
    then: "O zaman",
    now: "Şimdi",
    change: "Değişim",
    points: "puan",
    occupancy: "Doluluk",
    roomRevenue: "Oda geliri",
    otherRevenue: "Diğer gelir",
    totalRevenue: "Toplam gelir",
    adr: "Ortalama günlük fiyat (ADR)",
    revPar: "Mevcut geceleme başına gelir (RevPAR)",
    collected: "Tahsil edilen",
  },
};

const ar: CrossModuleMessages = {
  heading: "عبر الأقسام",
  subheading: "ما سجّلته الأقسام الأخرى في الأيام نفسها.",
  notAvailable: "غير متاح لك هنا: دورك أو هذه المنشأة لا يشملانه.",
  failed: "تعذّرت القراءة. سُجّل الخطأ؛ حاول لاحقًا.",
  download: "تنزيل بصيغة CSV",
  revenue: {
    heading: "الإيرادات حسب ما حُوسب عليه",
    category: "الفئة",
    amount: "صافي الإيراد",
    total: "الإجمالي",
    note: "على الأيام المقفلة. تجمع الفئات الإيراد أعلاه، ويُحتسب العكس في فئة الرسم الذي يعكسه.",
    empty: "لم يُحاسَب على شيء في الأيام المقفلة.",
    mismatch: "هذه الفئات لا تطابق الإيراد أعلاه. سُجّل الخطأ.",
    categories: {
      room: "ليالي الغرف",
      minibar: "الميني بار",
      laundry: "الغسيل",
      parking: "المواقف",
      extra_bed: "سرير إضافي",
      key_card: "بطاقة المفتاح",
      dining: "الطعام",
      other: "أخرى",
      uncategorised: "بلا فئة",
    },
  },
  outOfOrder: {
    heading: "غرف خارج الخدمة",
    nights:
      "{count, plural, one {ليلة واحدة خارج الخدمة} two {ليلتان خارج الخدمة} few {# ليالٍ خارج الخدمة} many {# ليلة خارج الخدمة} other {# ليلة خارج الخدمة}}",
    beside: "تُعرض بجانب {available} ليلة متاحة ولا تُخصم منها.",
    started:
      "{count, plural, one {أُخرجت غرفة واحدة من الخدمة في هذه الفترة} two {أُخرجت غرفتان من الخدمة في هذه الفترة} few {أُخرجت # غرف من الخدمة في هذه الفترة} many {أُخرجت # غرفة من الخدمة في هذه الفترة} other {أُخرجت # غرفة من الخدمة في هذه الفترة}}",
    now: "{count, plural, one {غرفة واحدة خارج الخدمة الآن} two {غرفتان خارج الخدمة الآن} few {# غرف خارج الخدمة الآن} many {# غرفة خارج الخدمة الآن} other {# غرفة خارج الخدمة الآن}}",
  },
  readiness: {
    heading: "الغرف الجاهزة الآن",
    asOfNow: "كما هي لوحة التدبير الفندقي الآن، لا كما كانت في الفترة.",
    ready: "جاهزة",
    awaitingInspection: "بانتظار الفحص",
    dirty: "متسخة",
    occupied: "مشغولة",
    outOfService: "خارج الخدمة",
    ofInService: "{ready} من {inService} غرفة في الخدمة",
  },
  feedback: {
    heading: "ملاحظات الضيوف",
    count:
      "{count, plural, one {ملاحظة واحدة} two {ملاحظتان} few {# ملاحظات} many {# ملاحظة} other {# ملاحظة}}",
    average: "متوسط التقييم",
    averageValue: "{average} من 5",
    rate: "تم الرد",
    rateValue: "{answered} من {count}",
    empty: "لا توجد ملاحظات في هذه الفترة.",
  },
  mix: {
    heading: "الوصول حسب المصدر",
    total:
      "{count, plural, one {وصول واحد} two {وصولان} few {# وصولات} many {# وصولًا} other {# وصول}}",
    classes: {
      direct: "مباشر",
      corporate: "حساب شركة",
      travel_agency: "وكالة سفر",
      other_account: "حساب آخر",
    },
    empty: "لا وصول في هذه الفترة.",
  },
  hr: {
    heading: "الموارد البشرية",
    headcount: "الموظفون النشطون",
    payroll: "الرواتب المعتمدة، إجمالي",
    notApproved: "لم تُعتمد بعد",
    monthOnly: "الرواتب شهرية، لذا تظهر في عرض الشهر.",
  },
  comparison: {
    heading: "مقارنة",
    againstYear: "مقابل {month} قبل عام",
    againstWindow: "مقابل {days, plural, one {اليوم} other {# أيام}} السابقة",
    sameDays:
      "{count, plural, one {أول # يوم} other {أول # أيام}} من ذلك الشهر نفسها، لأن هذا الشهر لم ينتهِ.",
    noPrior: "لا شيء للمقارنة: لم يكن للمنشأة نشاط حينها.",
    figure: "المؤشر",
    then: "حينها",
    now: "الآن",
    change: "التغيّر",
    points: "نقطة",
    occupancy: "الإشغال",
    roomRevenue: "إيراد الغرف",
    otherRevenue: "إيرادات أخرى",
    totalRevenue: "إجمالي الإيرادات",
    adr: "متوسط السعر اليومي (ADR)",
    revPar: "الإيراد لكل ليلة متاحة (RevPAR)",
    collected: "المحصّل",
  },
};

export const crossModuleMessages: Record<SupportedLocale, CrossModuleMessages> =
  { en, tr, ar };
