import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for the Bookable resources screen (blueprint 5.19, ADR 0085), in all
 * three languages.
 *
 * Typed from the English, so a key missing in Turkish or Arabic is a type error
 * rather than English quietly appearing on an Arabic page. Counts are ICU
 * plurals; Arabic has all six categories because it agrees with the number in
 * each. The Turkish and Arabic have not been read by a native speaker.
 */
const en = {
  readOnly:
    "You can see bookable resources here but not book or change them. That needs the permission to book or to manage resources at this Property.",
  outcome: {
    refused: {
      not_permitted:
        "You are not allowed to do that here, or it is no longer there.",
      invalid: "One of the values is outside what is allowed.",
      slot_taken:
        "That resource is already booked for part of that time. Choose another time or another resource.",
      code_in_use: "Another resource at this Property already uses that code.",
      not_open_for_booking:
        "That resource is under maintenance and cannot be booked.",
      no_open_folio:
        "That stay has no open folio in the currency of the resource, so nothing was booked.",
      booking_state:
        "That booking has already been closed, or has not begun yet. Reload the page to see where it stands.",
      stay_not_chargeable:
        "That guest is not in house now, so the booking cannot be charged to their stay.",
      other: "That was refused and nothing was changed.",
    },
    invalid: "{field} cannot be used. Check it and try again.",
    failed: "That did not work and nothing was changed. Try again.",
    fields: {
      code: "The code",
      name: "The name",
      resourceKind: "The kind",
      capacity: "The capacity",
      hourlyRateMinor: "The hourly rate",
      currency: "The currency",
      status: "The status",
      bookedForName: "The name the booking is for",
      date: "The date",
      startTime: "The start time",
      durationMinutes: "The length",
      startsAt: "The start",
      endsAt: "The end",
      stayId: "The stay",
      note: "The note",
      other: "A value",
    },
  },
  list: {
    heading: "Resources",
    count:
      "{count, plural, =0 {No resources} one {# resource} other {# resources}}",
    add: "Add a resource",
    emptyTitle: "No resources yet",
    emptyDescription:
      "Add what can be booked by the hour, such as a meeting room or a parking space, and set its price. Then book it from this page.",
    emptyReadOnly: "Nothing can be booked at this Property yet.",
    columns: {
      name: "Resource",
      kind: "Kind",
      capacity: "Capacity",
      rate: "Rate",
      status: "Status",
      actions: "Actions",
    },
    kinds: {
      meeting_room: "Meeting room",
      parking: "Parking",
      cabana: "Cabana",
      spa: "Spa",
      workspace: "Workspace",
      equipment: "Equipment",
      other: "Other",
    },
    statuses: {
      active: "Open for booking",
      maintenance: "Under maintenance",
    },
    noCharge: "No charge",
    perHour: "{amount} per hour",
    edit: "Edit",
    editNamed: "Edit resource {name}",
    editTitle: "Change resource",
    addTitle: "New resource",
    addHeading: "Add a resource",
    dialogDescription:
      "A bookable resource's code, name, kind, capacity, hourly rate and whether it is open for booking.",
    codeHint:
      "A short name for this resource that does not change, for example meeting-1.",
    codeLockedHint: "The code names the resource and cannot be changed.",
    fields: {
      code: "Code",
      name: "Name",
      kind: "Kind",
      capacity: "Capacity",
      rate: "Rate per hour",
      currency: "Currency",
      status: "Status",
    },
    capacityHint: "How many people or items it takes at once. At least 1.",
    rateHint:
      "An amount such as 150.00 and its three-letter currency. 0 means no charge.",
    rateFault: {
      format: "Write the rate as an amount, for example 150.00.",
      decimals: "That currency does not have that many decimals.",
      size: "That rate is too large.",
    },
    statusHint:
      "A resource under maintenance cannot be booked. Its bookings and history stay.",
    missing: "Fill in the code, the name, the capacity and the rate.",
    cancel: "Cancel",
    saving: "Saving…",
    save: "Save resource",
  },
  booking: {
    heading: "Book a slot",
    description:
      "Pick the resource, the day and the hour. The time is the Property's own clock.",
    formLabel: "Book a resource",
    resource: "Resource",
    name: "Booked for",
    date: "Day",
    clockHint: "The day on the Property's clock.",
    dateInPast: "That day has passed. Choose today or a later day.",
    start: "Starts at",
    minutes: "Minutes",
    minutesInvalid:
      "The length is a whole number of minutes from {min} to {max}.",
    stay: "Charge to a stay",
    noStay: "Do not charge a folio",
    stayOption: "{guest} · {unit}",
    noStaysInHouse: "Nobody is in house, so there is no stay to charge.",
    stayHint: "Pick a guest in house to add the price to their open folio now.",
    note: "Note",
    ends: "Ends at {time}",
    endsNextDay: "Ends at {time} the next day",
    free: "No charge",
    price: "Price {amount}",
    slotTaken:
      "{resource} is already booked for part of that time. Choose another time or another resource.",
    takenThatDay: "Already booked that day",
    booked: "Booked {resource} for {name}.",
    nothingToBook:
      "There is no resource open for booking at this Property. Add one, or open one that is under maintenance.",
    booking: "Booking…",
    submit: "Book",
    missing: "Fill in who it is for, a day that has not passed, and a length.",
  },
  bookings: {
    heading: "Bookings",
    count:
      "{count, plural, =0 {No bookings} one {# booking} other {# bookings}}",
    window: "yesterday and the next {days} days",
    emptyTitle: "Nothing booked",
    emptyDescription:
      "No resource is booked from yesterday to the coming weeks. Use the form above to book one.",
    emptyReadOnly: "No resource is booked in this period.",
    columns: {
      when: "When",
      resource: "Resource",
      name: "Booked for",
      total: "Total",
      status: "Status",
      actions: "Actions",
    },
    onFolio: "Charged to the folio",
    notOnFolio: "Not on a folio",
    status: {
      confirmed: "Booked",
      cancelled: "Cancelled",
      completed: "Completed",
    },
    complete: "Complete",
    completeNamed: "Mark {resource} for {name} as completed",
    cancel: "Cancel",
    cancelNamed: "Cancel {resource} for {name}",
    cancelTitle: "Cancel booking",
    cancelDescription:
      "The booking for {name} is cancelled and the slot is free again.",
    cancelDescriptionCharged:
      "The booking for {name} is cancelled and the slot is free again. The {total} charged to their folio is reversed in full.",
    keep: "Keep it",
    cancelling: "Cancelling…",
    cancelConfirm: "Cancel booking",
  },
};

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type ResourcesMessages = Shape<typeof en>;

const tr: ResourcesMessages = {
  readOnly:
    "Rezerve edilebilir kaynakları burada görebilirsiniz ama rezerve edemez ya da değiştiremezsiniz. Bunun için bu tesiste kaynak rezervasyonu ya da kaynakları yönetme yetkisi gerekir.",
  outcome: {
    refused: {
      not_permitted: "Bunu burada yapmanıza izin yok ya da kayıt artık yok.",
      invalid: "Değerlerden biri izin verilen aralığın dışında.",
      slot_taken:
        "Bu kaynak, o saatlerin bir kısmında zaten rezerve. Başka bir saat ya da başka bir kaynak seçin.",
      code_in_use: "Bu tesisteki başka bir kaynak bu kodu zaten kullanıyor.",
      not_open_for_booking: "Bu kaynak bakımda ve rezerve edilemez.",
      no_open_folio:
        "Bu konaklamanın kaynağın para biriminde açık folyosu yok, bu yüzden rezervasyon yapılmadı.",
      booking_state:
        "Bu rezervasyon zaten kapatılmış ya da henüz başlamamış. Durumunu görmek için sayfayı yenileyin.",
      stay_not_chargeable:
        "Bu misafir şu an tesiste değil, bu yüzden rezervasyon konaklamasına işlenemez.",
      other: "İstek reddedildi ve hiçbir şey değişmedi.",
    },
    invalid: "{field} kullanılamıyor. Kontrol edip yeniden deneyin.",
    failed: "İşlem gerçekleşmedi ve hiçbir şey değişmedi. Yeniden deneyin.",
    fields: {
      code: "Kod",
      name: "Ad",
      resourceKind: "Tür",
      capacity: "Kapasite",
      hourlyRateMinor: "Saatlik ücret",
      currency: "Para birimi",
      status: "Durum",
      bookedForName: "Rezervasyonun adı",
      date: "Tarih",
      startTime: "Başlangıç saati",
      durationMinutes: "Süre",
      startsAt: "Başlangıç",
      endsAt: "Bitiş",
      stayId: "Konaklama",
      note: "Not",
      other: "Bir değer",
    },
  },
  list: {
    heading: "Kaynaklar",
    count: "{count, plural, =0 {Kaynak yok} one {# kaynak} other {# kaynak}}",
    add: "Kaynak ekle",
    emptyTitle: "Henüz kaynak yok",
    emptyDescription:
      "Saatlik rezerve edilebilen şeyleri, örneğin bir toplantı odasını ya da otopark yerini, ücretiyle ekleyin. Sonra bu sayfadan rezerve edin.",
    emptyReadOnly: "Bu tesiste henüz rezerve edilebilen bir şey yok.",
    columns: {
      name: "Kaynak",
      kind: "Tür",
      capacity: "Kapasite",
      rate: "Ücret",
      status: "Durum",
      actions: "İşlemler",
    },
    kinds: {
      meeting_room: "Toplantı odası",
      parking: "Otopark",
      cabana: "Kabana",
      spa: "Spa",
      workspace: "Çalışma alanı",
      equipment: "Ekipman",
      other: "Diğer",
    },
    statuses: {
      active: "Rezervasyona açık",
      maintenance: "Bakımda",
    },
    noCharge: "Ücretsiz",
    perHour: "Saati {amount}",
    edit: "Düzenle",
    editNamed: "{name} kaynağını düzenle",
    editTitle: "Kaynağı değiştir",
    addTitle: "Yeni kaynak",
    addHeading: "Kaynak ekle",
    dialogDescription:
      "Rezerve edilebilir bir kaynağın kodu, adı, türü, kapasitesi, saatlik ücreti ve rezervasyona açık olup olmadığı.",
    codeHint: "Bu kaynak için değişmeyen kısa bir ad, örneğin toplanti-1.",
    codeLockedHint: "Kod kaynağı adlandırır ve değiştirilemez.",
    fields: {
      code: "Kod",
      name: "Ad",
      kind: "Tür",
      capacity: "Kapasite",
      rate: "Saatlik ücret",
      currency: "Para birimi",
      status: "Durum",
    },
    capacityHint: "Aynı anda kaç kişi ya da parça alır. En az 1.",
    rateHint:
      "150,00 gibi bir tutar ve üç harfli para birimi. 0 ücretsiz demektir.",
    rateFault: {
      format: "Ücreti bir tutar olarak yazın, örneğin 150,00.",
      decimals: "Bu para biriminde bu kadar ondalık basamak yok.",
      size: "Bu ücret çok büyük.",
    },
    statusHint:
      "Bakımdaki bir kaynak rezerve edilemez. Rezervasyonları ve geçmişi kalır.",
    missing: "Kodu, adı, kapasiteyi ve ücreti doldurun.",
    cancel: "Vazgeç",
    saving: "Kaydediliyor…",
    save: "Kaynağı kaydet",
  },
  booking: {
    heading: "Saat rezerve et",
    description: "Kaynağı, günü ve saati seçin. Saat, tesisin kendi saatidir.",
    formLabel: "Kaynak rezerve et",
    resource: "Kaynak",
    name: "Kimin için",
    date: "Gün",
    clockHint: "Tesisin saatine göre gün.",
    dateInPast: "Bu gün geçti. Bugünü ya da sonraki bir günü seçin.",
    start: "Başlangıç saati",
    minutes: "Dakika",
    minutesInvalid: "Süre, {min} ile {max} arasında tam sayı bir dakikadır.",
    stay: "Konaklamaya işle",
    noStay: "Folyoya işleme",
    stayOption: "{guest} · {unit}",
    noStaysInHouse:
      "Tesiste kimse yok, bu yüzden ücret işlenecek konaklama yok.",
    stayHint:
      "Fiyatı şimdi açık folyosuna eklemek için tesisteki bir misafiri seçin.",
    note: "Not",
    ends: "Bitiş {time}",
    endsNextDay: "Ertesi gün {time} biter",
    free: "Ücretsiz",
    price: "Fiyat {amount}",
    slotTaken:
      "{resource}, o saatlerin bir kısmında zaten rezerve. Başka bir saat ya da başka bir kaynak seçin.",
    takenThatDay: "O gün zaten rezerve",
    booked: "{resource}, {name} için rezerve edildi.",
    nothingToBook:
      "Bu tesiste rezervasyona açık kaynak yok. Bir kaynak ekleyin ya da bakımdaki birini açın.",
    booking: "Rezerve ediliyor…",
    submit: "Rezerve et",
    missing: "Kimin için olduğunu, geçmemiş bir günü ve bir süreyi doldurun.",
  },
  bookings: {
    heading: "Rezervasyonlar",
    count:
      "{count, plural, =0 {Rezervasyon yok} one {# rezervasyon} other {# rezervasyon}}",
    window: "dünden itibaren sonraki {days} gün",
    emptyTitle: "Rezerve edilen bir şey yok",
    emptyDescription:
      "Dünden önümüzdeki haftalara kadar rezerve edilmiş kaynak yok. Rezerve etmek için yukarıdaki formu kullanın.",
    emptyReadOnly: "Bu dönemde rezerve edilmiş kaynak yok.",
    columns: {
      when: "Ne zaman",
      resource: "Kaynak",
      name: "Kimin için",
      total: "Toplam",
      status: "Durum",
      actions: "İşlemler",
    },
    onFolio: "Folyoya işlendi",
    notOnFolio: "Folyoda değil",
    status: {
      confirmed: "Rezerve",
      cancelled: "İptal edildi",
      completed: "Tamamlandı",
    },
    complete: "Tamamla",
    completeNamed:
      "{name} için {resource} rezervasyonunu tamamlandı olarak işaretle",
    cancel: "İptal et",
    cancelNamed: "{name} için {resource} rezervasyonunu iptal et",
    cancelTitle: "Rezervasyonu iptal et",
    cancelDescription:
      "{name} için rezervasyon iptal edilir ve saat yeniden boşalır.",
    cancelDescriptionCharged:
      "{name} için rezervasyon iptal edilir ve saat yeniden boşalır. Folyosuna işlenen {total} tamamen iptal edilir.",
    keep: "Vazgeç",
    cancelling: "İptal ediliyor…",
    cancelConfirm: "Rezervasyonu iptal et",
  },
};

const ar: ResourcesMessages = {
  readOnly:
    "يمكنك رؤية الموارد القابلة للحجز هنا دون حجزها أو تغييرها. هذا يتطلب صلاحية حجز الموارد أو إدارتها في هذه المنشأة.",
  outcome: {
    refused: {
      not_permitted: "لا يُسمح لك بذلك هنا، أو أن السجل لم يعد موجودًا.",
      invalid: "إحدى القيم خارج النطاق المسموح.",
      slot_taken:
        "هذا المورد محجوز بالفعل في جزء من هذا الوقت. اختر وقتًا آخر أو موردًا آخر.",
      code_in_use: "مورد آخر في هذه المنشأة يستخدم هذا الرمز بالفعل.",
      not_open_for_booking: "هذا المورد قيد الصيانة ولا يمكن حجزه.",
      no_open_folio:
        "ليس لهذه الإقامة فوليو مفتوح بعملة المورد، لذا لم يتم الحجز.",
      booking_state:
        "أُغلق هذا الحجز بالفعل، أو لم يبدأ بعد. أعد تحميل الصفحة لترى حالته.",
      stay_not_chargeable:
        "هذا الضيف ليس في المنشأة الآن، لذا لا يمكن تحميل الحجز على إقامته.",
      other: "رُفض الطلب ولم يتغيّر شيء.",
    },
    invalid: "لا يمكن استخدام {field}. تحقّق منه وحاول مرة أخرى.",
    failed: "لم تنجح العملية ولم يتغيّر شيء. حاول مرة أخرى.",
    fields: {
      code: "الرمز",
      name: "الاسم",
      resourceKind: "النوع",
      capacity: "السعة",
      hourlyRateMinor: "السعر بالساعة",
      currency: "العملة",
      status: "الحالة",
      bookedForName: "اسم صاحب الحجز",
      date: "التاريخ",
      startTime: "وقت البدء",
      durationMinutes: "المدة",
      startsAt: "البداية",
      endsAt: "النهاية",
      stayId: "الإقامة",
      note: "الملاحظة",
      other: "قيمة",
    },
  },
  list: {
    heading: "الموارد",
    count:
      "{count, plural, =0 {لا موارد} one {مورد واحد} two {موردان} few {# موارد} many {# موردًا} other {# مورد}}",
    add: "إضافة مورد",
    emptyTitle: "لا توجد موارد بعد",
    emptyDescription:
      "أضف ما يمكن حجزه بالساعة، مثل قاعة اجتماعات أو موقف سيارة، وحدّد سعره. ثم احجزه من هذه الصفحة.",
    emptyReadOnly: "لا شيء قابل للحجز في هذه المنشأة بعد.",
    columns: {
      name: "المورد",
      kind: "النوع",
      capacity: "السعة",
      rate: "السعر",
      status: "الحالة",
      actions: "الإجراءات",
    },
    kinds: {
      meeting_room: "قاعة اجتماعات",
      parking: "موقف سيارات",
      cabana: "كابانا",
      spa: "سبا",
      workspace: "مساحة عمل",
      equipment: "معدات",
      other: "أخرى",
    },
    statuses: {
      active: "مفتوح للحجز",
      maintenance: "قيد الصيانة",
    },
    noCharge: "مجاني",
    perHour: "{amount} للساعة",
    edit: "تعديل",
    editNamed: "تعديل المورد {name}",
    editTitle: "تغيير المورد",
    addTitle: "مورد جديد",
    addHeading: "إضافة مورد",
    dialogDescription:
      "رمز المورد القابل للحجز واسمه ونوعه وسعته وسعره بالساعة وهل هو مفتوح للحجز.",
    codeHint: "اسم قصير لا يتغيّر لهذا المورد، مثل meeting-1.",
    codeLockedHint: "الرمز يسمّي المورد ولا يمكن تغييره.",
    fields: {
      code: "الرمز",
      name: "الاسم",
      kind: "النوع",
      capacity: "السعة",
      rate: "السعر بالساعة",
      currency: "العملة",
      status: "الحالة",
    },
    capacityHint: "كم شخصًا أو قطعة يستوعب في الوقت نفسه. 1 على الأقل.",
    rateHint:
      "مبلغ مثل 150.00 مع رمز العملة من ثلاثة أحرف. القيمة 0 تعني مجانًا.",
    rateFault: {
      format: "اكتب السعر كمبلغ، مثل 150.00.",
      decimals: "هذه العملة لا تحتمل هذا العدد من الخانات العشرية.",
      size: "هذا السعر كبير جدًا.",
    },
    statusHint: "لا يمكن حجز مورد قيد الصيانة. تبقى حجوزاته وتاريخه.",
    missing: "املأ الرمز والاسم والسعة والسعر.",
    cancel: "إلغاء",
    saving: "جارٍ الحفظ…",
    save: "حفظ المورد",
  },
  booking: {
    heading: "حجز موعد",
    description: "اختر المورد واليوم والساعة. الوقت هو توقيت المنشأة نفسها.",
    formLabel: "حجز مورد",
    resource: "المورد",
    name: "الحجز باسم",
    date: "اليوم",
    clockHint: "اليوم بحسب ساعة المنشأة.",
    dateInPast: "مضى هذا اليوم. اختر اليوم أو يومًا لاحقًا.",
    start: "يبدأ في",
    minutes: "الدقائق",
    minutesInvalid: "المدة عدد صحيح من الدقائق بين {min} و{max}.",
    stay: "التحميل على إقامة",
    noStay: "لا تحمّل على فوليو",
    stayOption: "{guest} · {unit}",
    noStaysInHouse: "لا أحد في المنشأة الآن، فلا توجد إقامة للتحميل عليها.",
    stayHint: "اختر ضيفًا في المنشأة لإضافة السعر إلى فوليوه المفتوح الآن.",
    note: "ملاحظة",
    ends: "ينتهي في {time}",
    endsNextDay: "ينتهي في {time} من اليوم التالي",
    free: "مجاني",
    price: "السعر {amount}",
    slotTaken:
      "{resource} محجوز بالفعل في جزء من هذا الوقت. اختر وقتًا آخر أو موردًا آخر.",
    takenThatDay: "محجوز بالفعل في ذلك اليوم",
    booked: "حُجز {resource} باسم {name}.",
    nothingToBook:
      "لا يوجد مورد مفتوح للحجز في هذه المنشأة. أضف مواردًا، أو افتح مواردًا قيد الصيانة.",
    booking: "جارٍ الحجز…",
    submit: "احجز",
    missing: "املأ اسم صاحب الحجز ويومًا لم يمضِ ومدة.",
  },
  bookings: {
    heading: "الحجوزات",
    count:
      "{count, plural, =0 {لا حجوزات} one {حجز واحد} two {حجزان} few {# حجوزات} many {# حجزًا} other {# حجز}}",
    window: "من أمس وحتى {days} يومًا قادمة",
    emptyTitle: "لا شيء محجوز",
    emptyDescription:
      "لا يوجد مورد محجوز من أمس حتى الأسابيع القادمة. استخدم النموذج أعلاه للحجز.",
    emptyReadOnly: "لا يوجد مورد محجوز في هذه الفترة.",
    columns: {
      when: "الوقت",
      resource: "المورد",
      name: "الحجز باسم",
      total: "الإجمالي",
      status: "الحالة",
      actions: "الإجراءات",
    },
    onFolio: "حُمّل على الفوليو",
    notOnFolio: "ليس على فوليو",
    status: {
      confirmed: "محجوز",
      cancelled: "أُلغي",
      completed: "مكتمل",
    },
    complete: "إكمال",
    completeNamed: "اعتبار حجز {resource} باسم {name} مكتملًا",
    cancel: "إلغاء",
    cancelNamed: "إلغاء حجز {resource} باسم {name}",
    cancelTitle: "إلغاء الحجز",
    cancelDescription: "يُلغى الحجز باسم {name} ويصبح الموعد متاحًا من جديد.",
    cancelDescriptionCharged:
      "يُلغى الحجز باسم {name} ويصبح الموعد متاحًا من جديد. يُعكس {total} المحمّل على فوليوه بالكامل.",
    keep: "إبقاء الحجز",
    cancelling: "جارٍ الإلغاء…",
    cancelConfirm: "إلغاء الحجز",
  },
};

export const resourcesMessages: Record<SupportedLocale, ResourcesMessages> = {
  en,
  tr,
  ar,
};
