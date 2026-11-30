import type { SupportedLocale } from "@ranza/i18n";

/**
 * Storefront copy in all three languages.
 *
 * Turkish, English and Arabic are written with the feature rather than
 * retrofitted, so there is no fallback locale: `Messages` is the shape of the
 * English catalogue, and the other two are checked against it, so a missing
 * string is a type error and not an English sentence on an Arabic page.
 *
 * Nothing here promises what the product does not do: there is no online
 * payment and no confirmation email in this release, so the copy says the room
 * is paid for at the Property and tells the guest to keep the code.
 */
type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

const en = {
  productName: "Ranza",
  skip: "Skip to content",
  languageLabel: "Language",
  tryAgain: "Try again",
  errorTitle: "Something went wrong",
  errorBody: "The page could not be shown. It has been recorded.",
  errorReference: "Reference {id}",
  notFoundTitle: "This page does not exist",
  notFoundBody:
    "The address is wrong, or the Property is not taking bookings here.",
  backHome: "Back to the start",
  landing: {
    title: "Run every property from one place.",
    lead: "Ranza is the operating system for hotels, hostels and dormitories: reservations, rooms, housekeeping, rates, folios, and a portal for your guests.",
    cta: "Request a demo",
    modulesTitle: "What it runs",
    modules: {
      reservations: {
        name: "Reservations",
        body: "Take a booking, move it, check the guest in and out.",
      },
      rooms: {
        name: "Rooms and beds",
        body: "Every unit in every Property, and who is in it tonight.",
      },
      housekeeping: {
        name: "Housekeeping",
        body: "Which rooms need cleaning, and which are ready.",
      },
      maintenance: {
        name: "Maintenance",
        body: "Faults reported, worked, and rooms taken out of order.",
      },
      rates: {
        name: "Rates",
        body: "What a night costs, by room type and by date.",
      },
      folios: {
        name: "Folios",
        body: "A stay's charges and payments, and the balance.",
      },
      portal: {
        name: "Guest portal",
        body: "Guests see their own stay, bill and requests.",
      },
      directBooking: {
        name: "Direct booking",
        body: "A page for each Property where guests book without a middleman.",
      },
    },
  },
  form: {
    fullName: "Full name",
    email: "Email",
    phone: "Phone",
    message: "Message",
    optional: "Optional",
    send: "Send",
    sending: "Sending…",
    rateLimited: "Too many requests from your connection. Try again later.",
    verification:
      "We could not tell that you are a person. Reload the page and try again.",
    invalid: "Check this detail: {field}.",
    error: "Something went wrong on our side and it has been recorded.",
    errorReference: "Something went wrong on our side. Reference {reference}.",
  },
  demo: {
    title: "Request a demo",
    lead: "Tell us about your Property and we will show you how it would run in Ranza.",
    company: "Company or Property name",
    properties: "How many Properties",
    sentTitle: "Request received",
    sentBody: "We will write to the address you gave.",
  },
  company: {
    title: "Where to stay",
    lead: "Choose a Property to see its rooms and prices.",
    view: "See rooms and prices",
    none: "No Property is taking bookings here yet.",
  },
  property: {
    datesTitle: "Choose your dates",
    checkIn: "Check-in",
    checkOut: "Check-out",
    guests: "Guests",
    search: "Show available rooms",
    nights: "{count, plural, one {# night} other {# nights}}",
    checkInFrom: "Check-in from {time}",
    checkOutBy: "Check-out by {time}",
    resultsTitle: "Rooms for {from} to {to}",
    noRooms: "No room is free for these nights. Try other dates.",
    sleeps: "{count, plural, one {Sleeps # guest} other {Sleeps # guests}}",
    perNight: "{price} a night",
    total: "{price} for {nights}",
    select: "Book this room",
    selectRequest: "Request this room",
    cancellation: "Cancellation",
    requestOnly:
      "This Property confirms each request itself. No room is held until it does.",
    payAtProperty: "You pay at the Property. Nothing is charged now.",
    datesInvalid:
      "Choose a check-in from today and a check-out after it, within 30 nights.",
    unavailable: "This Property cannot show rooms right now.",
    inquiryTitle: "Ask the Property a question",
    inquiryLead: "Your question goes to the Property's team.",
    inquirySentTitle: "Question received",
    inquirySentBody: "The Property will write to the address you gave.",
  },
  booking: {
    title: "Your stay",
    room: "Room",
    dates: "Dates",
    price: "Price",
    adults: "Adults",
    children: "Children",
    firstName: "First name",
    lastName: "Last name",
    notes: "Notes for the Property",
    confirm: "Confirm booking",
    confirmRequest: "Send request",
    working: "Working…",
    chooseAnother: "Choose another room",
    bookedTitle: "Booking confirmed",
    bookedBody: "{unit} at {property} is held for {nights}.",
    requestedTitle: "Request sent",
    requestedBody:
      "{property} will confirm your request for {unit}. Nothing is held until it does.",
    code: "Confirmation code",
    keepCode:
      "Keep this code. It is the only way to refer to this booking, and no email is sent.",
    unavailable:
      "That room was taken for those nights while you were booking. Choose another room or other dates.",
    priceChanged:
      "The price changed while you were booking. Go back, check the new price and confirm again.",
    conflict:
      "This booking was already made with different details. Reload the page to start again.",
    notFound: "This Property is not taking bookings here.",
    guestsExceed:
      "This room sleeps {count, plural, one {# guest} other {# guests}}.",
  },
  fieldNames: {
    startsOn: "check-in",
    endsOn: "check-out",
    guests: "guests",
    adults: "adults",
    children: "children",
    firstName: "first name",
    lastName: "last name",
    fullName: "full name",
    email: "email",
    phone: "phone",
    notes: "notes",
    message: "message",
    companyName: "company",
    propertyCount: "number of Properties",
    unitId: "room",
    idempotencyKey: "booking",
    booking: "booking",
    lead: "request",
    slug: "Property",
    kind: "request",
    locale: "language",
  },
} as const;

export type Messages = Widen<typeof en>;

const tr: Messages = {
  productName: "Ranza",
  skip: "İçeriğe geç",
  languageLabel: "Dil",
  tryAgain: "Tekrar dene",
  errorTitle: "Bir şeyler ters gitti",
  errorBody: "Sayfa gösterilemedi. Durum kaydedildi.",
  errorReference: "Referans {id}",
  notFoundTitle: "Bu sayfa yok",
  notFoundBody: "Adres yanlış ya da tesis burada rezervasyon almıyor.",
  backHome: "Başa dön",
  landing: {
    title: "Tüm tesislerinizi tek yerden yönetin.",
    lead: "Ranza; oteller, hosteller ve yurtlar için işletim sistemidir: rezervasyonlar, odalar, kat hizmetleri, fiyatlar, folyolar ve misafirleriniz için bir portal.",
    cta: "Demo isteyin",
    modulesTitle: "Neleri yönetir",
    modules: {
      reservations: {
        name: "Rezervasyonlar",
        body: "Rezervasyon alın, taşıyın, misafiri giriş ve çıkış yaptırın.",
      },
      rooms: {
        name: "Odalar ve yataklar",
        body: "Her tesisteki her birim ve bu gece kimin kaldığı.",
      },
      housekeeping: {
        name: "Kat hizmetleri",
        body: "Hangi odalar temizlenecek, hangileri hazır.",
      },
      maintenance: {
        name: "Bakım",
        body: "Bildirilen arızalar, görülen işler ve hizmet dışı odalar.",
      },
      rates: {
        name: "Fiyatlar",
        body: "Bir gecenin bedeli; oda tipine ve tarihe göre.",
      },
      folios: {
        name: "Folyolar",
        body: "Bir konaklamanın harcamaları, ödemeleri ve bakiyesi.",
      },
      portal: {
        name: "Misafir portalı",
        body: "Misafirler kendi konaklamasını, hesabını ve taleplerini görür.",
      },
      directBooking: {
        name: "Doğrudan rezervasyon",
        body: "Her tesis için aracısız rezervasyon alınan bir sayfa.",
      },
    },
  },
  form: {
    fullName: "Ad soyad",
    email: "E-posta",
    phone: "Telefon",
    message: "Mesaj",
    optional: "İsteğe bağlı",
    send: "Gönder",
    sending: "Gönderiliyor…",
    rateLimited:
      "Bağlantınızdan çok fazla istek geldi. Daha sonra tekrar deneyin.",
    verification:
      "Bir insan olduğunuzu doğrulayamadık. Sayfayı yenileyip tekrar deneyin.",
    invalid: "Bu bilgiyi kontrol edin: {field}.",
    error: "Bizim tarafımızda bir sorun oluştu ve kaydedildi.",
    errorReference: "Bizim tarafımızda bir sorun oluştu. Referans {reference}.",
  },
  demo: {
    title: "Demo isteyin",
    lead: "Tesisinizi anlatın, Ranza'da nasıl işleyeceğini size gösterelim.",
    company: "Şirket ya da tesis adı",
    properties: "Kaç tesis",
    sentTitle: "İsteğiniz alındı",
    sentBody: "Verdiğiniz adrese yazacağız.",
  },
  company: {
    title: "Nerede kalınır",
    lead: "Odalarını ve fiyatlarını görmek için bir tesis seçin.",
    view: "Odaları ve fiyatları gör",
    none: "Henüz burada rezervasyon alan bir tesis yok.",
  },
  property: {
    datesTitle: "Tarihlerinizi seçin",
    checkIn: "Giriş",
    checkOut: "Çıkış",
    guests: "Misafir",
    search: "Boş odaları göster",
    nights: "{count, plural, other {# gece}}",
    checkInFrom: "Giriş saati {time}",
    checkOutBy: "Çıkış saati {time}",
    resultsTitle: "{from} – {to} için odalar",
    noRooms: "Bu geceler için boş oda yok. Başka tarihler deneyin.",
    sleeps: "{count, plural, other {# misafir ağırlar}}",
    perNight: "Gecelik {price}",
    total: "{nights} için {price}",
    select: "Bu odayı ayırt",
    selectRequest: "Bu oda için talep gönder",
    cancellation: "İptal",
    requestOnly:
      "Bu tesis her talebi kendisi onaylar. Onaylanana kadar oda tutulmaz.",
    payAtProperty:
      "Ödemeyi tesiste yaparsınız. Şimdi hiçbir şey tahsil edilmez.",
    datesInvalid:
      "Bugünden itibaren bir giriş ve ondan sonra, en çok 30 gece olacak şekilde bir çıkış seçin.",
    unavailable: "Bu tesis şu anda oda gösteremiyor.",
    inquiryTitle: "Tesise soru sorun",
    inquiryLead: "Sorunuz tesisin ekibine gider.",
    inquirySentTitle: "Sorunuz alındı",
    inquirySentBody: "Tesis verdiğiniz adrese yazacak.",
  },
  booking: {
    title: "Konaklamanız",
    room: "Oda",
    dates: "Tarihler",
    price: "Fiyat",
    adults: "Yetişkin",
    children: "Çocuk",
    firstName: "Ad",
    lastName: "Soyad",
    notes: "Tesis için notlar",
    confirm: "Rezervasyonu onayla",
    confirmRequest: "Talebi gönder",
    working: "İşleniyor…",
    chooseAnother: "Başka oda seç",
    bookedTitle: "Rezervasyon onaylandı",
    bookedBody: "{property} tesisindeki {unit}, {nights} için tutuldu.",
    requestedTitle: "Talep gönderildi",
    requestedBody:
      "{property}, {unit} için talebinizi onaylayacak. Onaylanana kadar hiçbir şey tutulmaz.",
    code: "Onay kodu",
    keepCode:
      "Bu kodu saklayın. Rezervasyona başvurmanın tek yolu budur ve e-posta gönderilmez.",
    unavailable:
      "Siz rezervasyon yaparken bu oda o geceler için alındı. Başka bir oda ya da başka tarihler seçin.",
    priceChanged:
      "Siz rezervasyon yaparken fiyat değişti. Geri dönüp yeni fiyatı kontrol edin ve tekrar onaylayın.",
    conflict:
      "Bu rezervasyon farklı bilgilerle zaten yapılmış. Baştan başlamak için sayfayı yenileyin.",
    notFound: "Bu tesis burada rezervasyon almıyor.",
    guestsExceed: "Bu oda {count, plural, other {# kişi}} ağırlar.",
  },
  fieldNames: {
    startsOn: "giriş",
    endsOn: "çıkış",
    guests: "misafir sayısı",
    adults: "yetişkin sayısı",
    children: "çocuk sayısı",
    firstName: "ad",
    lastName: "soyad",
    fullName: "ad soyad",
    email: "e-posta",
    phone: "telefon",
    notes: "notlar",
    message: "mesaj",
    companyName: "şirket",
    propertyCount: "tesis sayısı",
    unitId: "oda",
    idempotencyKey: "rezervasyon",
    booking: "rezervasyon",
    lead: "istek",
    slug: "tesis",
    kind: "istek",
    locale: "dil",
  },
};

const ar: Messages = {
  productName: "رانزا",
  skip: "انتقل إلى المحتوى",
  languageLabel: "اللغة",
  tryAgain: "حاول مرة أخرى",
  errorTitle: "حدث خطأ ما",
  errorBody: "تعذّر عرض الصفحة. تم تسجيل ما حدث.",
  errorReference: "المرجع {id}",
  notFoundTitle: "هذه الصفحة غير موجودة",
  notFoundBody: "العنوان خاطئ، أو أن المنشأة لا تقبل الحجوزات هنا.",
  backHome: "العودة إلى البداية",
  landing: {
    title: "أدِر جميع منشآتك من مكان واحد.",
    lead: "رانزا نظام تشغيل للفنادق ونُزُل المسافرين والسكن الطلابي: الحجوزات والغرف والتدبير الفندقي والأسعار والفواتير، وبوابة لضيوفك.",
    cta: "اطلب عرضًا تجريبيًا",
    modulesTitle: "ما الذي يديره",
    modules: {
      reservations: {
        name: "الحجوزات",
        body: "استقبل الحجز وانقله وسجّل دخول النزيل وخروجه.",
      },
      rooms: {
        name: "الغرف والأسرّة",
        body: "كل وحدة في كل منشأة، ومن يقيم فيها الليلة.",
      },
      housekeeping: {
        name: "التدبير الفندقي",
        body: "أي الغرف تحتاج إلى تنظيف وأيها جاهزة.",
      },
      maintenance: {
        name: "الصيانة",
        body: "الأعطال المبلَّغ عنها والمعالجة والغرف الخارجة من الخدمة.",
      },
      rates: {
        name: "الأسعار",
        body: "كم تكلّف الليلة بحسب نوع الغرفة والتاريخ.",
      },
      folios: {
        name: "الفواتير",
        body: "رسوم الإقامة ومدفوعاتها والرصيد.",
      },
      portal: {
        name: "بوابة النزلاء",
        body: "يرى النزلاء إقامتهم وحسابهم وطلباتهم.",
      },
      directBooking: {
        name: "الحجز المباشر",
        body: "صفحة لكل منشأة يحجز فيها الضيوف دون وسيط.",
      },
    },
  },
  form: {
    fullName: "الاسم الكامل",
    email: "البريد الإلكتروني",
    phone: "الهاتف",
    message: "الرسالة",
    optional: "اختياري",
    send: "إرسال",
    sending: "جارٍ الإرسال…",
    rateLimited: "وردت طلبات كثيرة من اتصالك. حاول لاحقًا.",
    verification: "تعذّر التأكد من أنك شخص. أعد تحميل الصفحة وحاول مرة أخرى.",
    invalid: "تحقّق من هذه المعلومة: {field}.",
    error: "حدث خطأ من جانبنا وتم تسجيله.",
    errorReference: "حدث خطأ من جانبنا. المرجع {reference}.",
  },
  demo: {
    title: "اطلب عرضًا تجريبيًا",
    lead: "حدّثنا عن منشأتك لنُريك كيف ستعمل في رانزا.",
    company: "اسم الشركة أو المنشأة",
    properties: "عدد المنشآت",
    sentTitle: "تم استلام طلبك",
    sentBody: "سنراسلك على العنوان الذي أعطيتنا إياه.",
  },
  company: {
    title: "أين تقيم",
    lead: "اختر منشأة لترى غرفها وأسعارها.",
    view: "اعرض الغرف والأسعار",
    none: "لا توجد منشأة تقبل الحجوزات هنا بعد.",
  },
  property: {
    datesTitle: "اختر تواريخك",
    checkIn: "الوصول",
    checkOut: "المغادرة",
    guests: "الضيوف",
    search: "اعرض الغرف المتاحة",
    nights:
      "{count, plural, =0 {لا ليالٍ} one {ليلة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}}",
    checkInFrom: "الوصول من الساعة {time}",
    checkOutBy: "المغادرة قبل الساعة {time}",
    resultsTitle: "غرف من {from} إلى {to}",
    noRooms: "لا توجد غرفة شاغرة لهذه الليالي. جرّب تواريخ أخرى.",
    sleeps:
      "{count, plural, one {تتسع لضيف واحد} two {تتسع لضيفين} few {تتسع لـ # ضيوف} many {تتسع لـ # ضيفًا} other {تتسع لـ # ضيف}}",
    perNight: "{price} لليلة",
    total: "{price} لـ {nights}",
    select: "احجز هذه الغرفة",
    selectRequest: "اطلب هذه الغرفة",
    cancellation: "الإلغاء",
    requestOnly: "تؤكد هذه المنشأة كل طلب بنفسها. لا تُحجز أي غرفة حتى تؤكده.",
    payAtProperty: "تدفع في المنشأة. لا يُخصم أي مبلغ الآن.",
    datesInvalid:
      "اختر وصولًا من اليوم فصاعدًا ومغادرة بعده، بما لا يتجاوز 30 ليلة.",
    unavailable: "لا تستطيع هذه المنشأة عرض الغرف الآن.",
    inquiryTitle: "اسأل المنشأة",
    inquiryLead: "يصل سؤالك إلى فريق المنشأة.",
    inquirySentTitle: "تم استلام سؤالك",
    inquirySentBody: "ستراسلك المنشأة على العنوان الذي أعطيتها إياه.",
  },
  booking: {
    title: "إقامتك",
    room: "الغرفة",
    dates: "التواريخ",
    price: "السعر",
    adults: "البالغون",
    children: "الأطفال",
    firstName: "الاسم الأول",
    lastName: "اسم العائلة",
    notes: "ملاحظات للمنشأة",
    confirm: "تأكيد الحجز",
    confirmRequest: "إرسال الطلب",
    working: "جارٍ التنفيذ…",
    chooseAnother: "اختر غرفة أخرى",
    bookedTitle: "تم تأكيد الحجز",
    bookedBody: "{unit} في {property} محجوزة لـ {nights}.",
    requestedTitle: "تم إرسال الطلب",
    requestedBody: "ستؤكد {property} طلبك لـ {unit}. لا يُحجز شيء حتى تؤكده.",
    code: "رمز التأكيد",
    keepCode:
      "احتفظ بهذا الرمز. هو الطريقة الوحيدة للإشارة إلى هذا الحجز، ولا يُرسَل أي بريد إلكتروني.",
    unavailable:
      "حُجزت هذه الغرفة لتلك الليالي أثناء حجزك. اختر غرفة أخرى أو تواريخ أخرى.",
    priceChanged:
      "تغيّر السعر أثناء حجزك. ارجع وتحقق من السعر الجديد ثم أكّد مرة أخرى.",
    conflict:
      "سبق أن أُجري هذا الحجز بتفاصيل مختلفة. أعد تحميل الصفحة لتبدأ من جديد.",
    notFound: "هذه المنشأة لا تقبل الحجوزات هنا.",
    guestsExceed:
      "{count, plural, one {تتسع هذه الغرفة لضيف واحد} two {تتسع هذه الغرفة لضيفين} few {تتسع هذه الغرفة لـ # ضيوف} many {تتسع هذه الغرفة لـ # ضيفًا} other {تتسع هذه الغرفة لـ # ضيف}}.",
  },
  fieldNames: {
    startsOn: "الوصول",
    endsOn: "المغادرة",
    guests: "عدد الضيوف",
    adults: "عدد البالغين",
    children: "عدد الأطفال",
    firstName: "الاسم الأول",
    lastName: "اسم العائلة",
    fullName: "الاسم الكامل",
    email: "البريد الإلكتروني",
    phone: "الهاتف",
    notes: "الملاحظات",
    message: "الرسالة",
    companyName: "الشركة",
    propertyCount: "عدد المنشآت",
    unitId: "الغرفة",
    idempotencyKey: "الحجز",
    booking: "الحجز",
    lead: "الطلب",
    slug: "المنشأة",
    kind: "الطلب",
    locale: "اللغة",
  },
};

export const messages: Record<SupportedLocale, Messages> = {
  en,
  tr,
  ar,
};
