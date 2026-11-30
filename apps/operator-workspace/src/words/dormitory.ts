import type { SupportedLocale } from "@ranza/i18n";
import type { Messages } from "../messages";

/**
 * Some of a catalogue: the strings one operating model says differently.
 * Typed against `Messages`, so a key that does not exist, or a group given a
 * string, is a compile error rather than a word that silently never shows.
 */
export type WordsOverlay<T> = {
  [K in keyof T]?: T[K] extends string ? string : WordsOverlay<T[K]>;
};

/**
 * What a student dormitory's screens say instead (ADR 0057).
 *
 * The code, the database and the canonical vocabulary keep Resident and
 * Reservation (blueprint section 2); this is only what a dormitory's staff
 * read. A Resident is a Student here, a booking is a Registration, and the
 * Guest Experience screen is where students' requests arrive. A Guest stays a
 * Guest: a yurt lets rooms to summer guests too.
 *
 * Arabic مقيم mostly means "in house" in this catalogue, not the Resident stay
 * type, so only the strings about the stay type change there. Every locale
 * overrides the same keys (`tests/unit/dormitory-words.test.ts`), so no
 * language is left saying the hotel word.
 *
 * Client-safe: it imports only types, so the workspace can merge it in the
 * browser without shipping the whole catalogue a second time.
 */
export const dormitoryWords: Record<SupportedLocale, WordsOverlay<Messages>> = {
  tr: {
    portalDesk: {
      notices: {
        heading: "Öğrencilere duyurular",
        lead: "Her öğrencinin, bitene kadar Portal'da gördüğü duyurular. Bir duyuru değiştirilmez: düzeltmek için sonlandırın ve yenisini yayımlayın.",
        emptyManage:
          "Portal'da her öğrenciye bir şey söylemek için yayımlayın: su kesintisi, değişen yemek saati.",
        dialogHeading: "Öğrencilerin neyi bilmesi gerekiyor?",
        askAnswer: "Her öğrenciden okuduğunu onaylamasını iste",
        endConsequence:
          "Öğrenciler duyuruyu hemen görmeyi bırakır. Yeniden başlatılamaz: gerekirse yeni bir duyuru yayımlayın.",
        answeredEnded:
          "{n, plural, one {# öğrenci yanıtladı} other {# öğrenci yanıtladı}}",
      },
      portalInfo: {
        heading: "Öğrencilere söylenenler",
        lead: "Portal'ın bilgi sayfasında her öğrenciye gösterilir. Boş bırakılan alan gösterilmez.",
        readOnly:
          "Bunu yalnızca bu tesisin yapılandırmasını yönetebilen biri değiştirebilir. Öğrencilerin gördüğünü okuyorsunuz.",
        empty: "Öğrenciler için henüz bir şey ayarlanmamış.",
        passwordNote:
          "Her öğrenci bu parolayı görür. Denetim kaydına asla yazılmaz.",
        saved: "Kaydedildi. Öğrenciler artık görüyor.",
      },
      leave: {
        lead: "Öğrenciler Portal'dan geceler için izin ister. Bir talebi onaylamak izni de hemen kaydeder.",
        residentUnknown: "Bir öğrenci",
        declineNote: "Öğrenciye not (isteğe bağlı)",
        withdrawn: "Öğrenci geri çekti",
      },
      source: { portal: "Portal'dan bir öğrenciden" },
    },
    attendance: { leaveResidentUnknown: "Bir öğrenci" },
    openInHousekeeping: "Temizlikte aç",
    moveResident: "Öğrenciyi taşı",
    searchGuestRoomReference: "Ad, oda veya kayıt ara",
    folioInHouseNoteResident:
      "Öğrenci hâlâ konaklıyor, bu yüzden folyo açık kalır. Gecelik ücretlendirilmez: taksitleri vade günlerinde ve eklenen ücretler buraya işlenir. Çıkıştan sonra kapatılabilir.",
    noFoliosDescription:
      "Bu tesiste açık bir folyo bulunmuyor. Folyo, giriş yapıldığında açılır.",
    roomsPage: {
      housekeepingLink: "Hangileri temiz, hangileri kirli? Temizliğe bakın",
    },
    housekeeping: {
      stayoverSettingsHint:
        "İçinde kalan olan bir odanın ne sıklıkla temizleneceği. Odalar bu düzene göre sıraya girer ve Temizlik ekranında Dolu oda temizliği altında görünür. Çıkış sonrası temizlik etkilenmez.",
    },
    bedNarrowing: { blockLabel: "Blok", allBlocks: "Tüm bloklar" },
    reservations: "Kayıtlar",
    newBooking: "Yeni kayıt",
    newReservation: "Yeni kayıt",
    takeBooking: "Kayıt oluştur",
    reservationDetails: "Kayıt ayrıntıları",
    particulars: {
      title: "Öğrenci bilgileri",
      show: "Öğrenci bilgisi ekle",
    },
    portalInvite: {
      title: "Öğrenci portalı",
      hint: "Öğrenciye kendi girişini verin; yatağını, dönemini ve bakiyesini telefonundan görsün.",
      connected:
        "{date} tarihinde bağlandı. Öğrenci kaydını portaldan görüyor.",
    },
    stayType: { resident: "Öğrenci konaklaması" },
    departureRequiredHint:
      "Misafir rezervasyonunun bir ayrılış tarihi olmalı. Yalnızca bir öğrencinin kaydı açık uçlu bırakılabilir.",
    quoteResident:
      "Öğrenci gecelik ücretlendirilmez. Yurt ücretini Finans folyoya işler.",
    changeDepartureLongerResident:
      "{count, plural, other {# gece daha}}; öğrencinin ücretini gecelik değil, Finans işler",
    changeDepartureNeedsEnd:
      "Misafirin konaklamasının bir çıkış tarihi olmalı; yalnızca öğrencinin konaklaması açık uçlu olabilir.",
    roomCalendar: { resident: "Öğrenci" },
    staff: {
      permissions: {
        takeAttendance: "Yoklama alma (öğrenciyi var veya yok işaretleme)",
        grantLeave:
          "Öğrenciye izin verme, izni bitirme veya iptal etme ve izin nedenini görme",
      },
    },
    dashboard: {
      newBooking: "Yeni kayıt",
      expectedTonight: "Bu gece beklenen {count} / {of} uygun yatak ({value})",
      readyRooms: "Boş yatak",
      openWorkRequests: "Öğrenci talepleri",
      overdueHint: "Taksit tarihi geçmiş öğrenciler. Rakam onları açar.",
      overdueResidents: "{count, plural, other {öğrenci gecikmiş}}",
      overdueLink:
        "Taksidi geciken {count, plural, other {# öğrenci}}, {amount}",
      rollCallHint:
        "{count, plural, other {# öğrenci}} konaklıyor. Her rakam yoklamayı açar.",
    },
    todayLayouts: {
      rooms: {
        vacant:
          "Bu gece {free, plural, other {# odada}} kimse yok, {count} tanesi temiz ve hazır.",
      },
      figure: {
        tonight: "{available} yataktan {count} tanesi bu gece dolu bekleniyor",
        readyToSell: "Boş yatak",
      },
    },
    configuration: {
      housekeepingTitle: "Temizlik",
      operatingModelHints: {
        dormitory:
          "Dönemlik öğrenciler. Ekranlar Öğrenci ve Kayıt der; yeni kayıtlar öğrenci konaklaması olarak başlar.",
      },
    },
    dataExport: { datasets: { residents_guests: "Konuklar ve öğrenciler" } },
    finance: {
      overdueResident: "Öğrenci",
      overdueNotice:
        "Taksit tarihi geçmiş {count, plural, other {# öğrenci}}. Toplam borç değil, yalnızca geciken tutar.",
    },
    crm: { segment: { guestTypes: { resident: "Öğrenciler" } } },
    analytics: {
      month: {
        residentNights: "Öğrenci geceleri",
        residentNote:
          "Öğrenci geceleri oda gecesi olarak ücretlendirilmez; bu yüzden çok sayıda öğrenci gecelemesi olan bir yurtta oda geliri burada düşük görünür.",
        unchargedReason: {
          resident: "Öğrenci konaklaması, gecelik ücretlendirilmez",
        },
      },
    },
    guestExperience: {
      subheading:
        "Öğrencilerden ve misafirlerden gelen talepler: kimde olduğu, ne kadar acil olduğu ve ne kadardır beklediği.",
    },
    closeDay: {
      nightsHint:
        "Geceler, öğrenciler dahil konaklayan herkesi sayar. Oda geceleri yalnızca misafirlerindir; öğrenciler gecelik ücretlendirilmez.",
    },
    navigation: {
      housekeeping: "Temizlik",
      reservations: "Kayıtlar",
      rooms: "Oda ve yatak",
      "guest-experience": "Öğrenci talepleri",
    },
    screenSummary: {
      "guest-experience":
        "Öğrenci ve misafir talepleri, duyurular ve hizmet takibi.",
    },
    imports: {
      upload: {
        peopleLead:
          "Her satır bir kişiyi bir odaya ya da yatağa kaydeder. Zaten burada kalan biri bugünden itibaren kaydedilir ve girişi yapılır; önceden kalan borcu hesabına devredilir. Kalan ödeme aylık bir plana dönüşür; dosya ilk tarihi vermezse taksitler öğrencinin giriş yaptığı ayın gününe düşer. Aynı e-postayla kayıtlı bir kişi yeniden eklenmez, onun için kayıt oluşturulur.",
        peopleNotPermitted:
          "Kişileri aktarmak onları kaydeder; bu yüzden bu tesiste kayıt oluşturma yetkisi gerekir. Sahip bunu rolünüze ekleyebilir.",
      },
      problems: {
        people: {
          unknown_stay_type: "Öğrenci ya da Misafir yazın.",
          plan_needs_resident:
            "Taksitle yalnızca öğrenciler öder. Misafir gecelik öder.",
        },
      },
      outcomes: {
        people: {
          not_permitted:
            "Bu tesiste kayıt oluşturma yetkiniz yok. Rolünüze eklemesi için sahibe başvurun.",
        },
      },
      detail: { openReservations: "Kayıtlar'ı aç" },
    },
  },
  en: {
    portalDesk: {
      notices: {
        heading: "Notices to students",
        lead: "What every student sees on the Portal until it ends. A notice is never rewritten: to correct one, end it and publish another.",
        emptyManage:
          "Publish one to tell every student something on the Portal: a water cut, a changed meal time.",
        dialogHeading: "What do students need to know?",
        askAnswer: "Ask each student to confirm they have read it",
        endConsequence:
          "Students stop seeing it at once. It cannot be started again: publish a new notice if you need to.",
        answeredEnded:
          "{n, plural, one {# student answered} other {# students answered}}",
      },
      portalInfo: {
        heading: "What students are told",
        lead: "Shown to every student on the Portal's information page. A field left empty is not shown.",
        readOnly:
          "Only somebody who manages this Property's configuration can change this. You are reading what students see.",
        empty: "Nothing has been set up for students yet.",
        passwordNote:
          "Every student sees this password. It is never written to the audit log.",
        saved: "Saved. Students see it now.",
      },
      leave: {
        lead: "Students ask for nights away on the Portal. Approving a request also records the leave, at once.",
        residentUnknown: "A student",
        declineNote: "Note for the student (optional)",
        withdrawn: "Withdrawn by the student",
      },
      source: { portal: "From a student, on the Portal" },
    },
    attendance: { leaveResidentUnknown: "A student" },
    openInHousekeeping: "Open in Cleaning",
    moveResident: "Move student",
    searchGuestRoomReference: "Search by name, room or reference",
    folioInHouseNoteResident:
      "The student is still in house, so the Folio stays open. They are not charged by the night: their instalments are posted here on each due date, with any charge added. It can be closed after check-out.",
    noFoliosDescription:
      "Nothing has been opened at this Property. A folio opens at check-in.",
    roomsPage: { housekeepingLink: "Which are clean or dirty? See Cleaning" },
    housekeeping: {
      stayoverSettingsHint:
        "How often a room somebody is staying in is cleaned. Rooms fall due on this schedule and appear under Stayover due on the Cleaning screen. Cleaning after a departure is not affected.",
    },
    bedNarrowing: { blockLabel: "Block", allBlocks: "All blocks" },
    reservations: "Registrations",
    newBooking: "New registration",
    newReservation: "New registration",
    takeBooking: "Create registration",
    reservationDetails: "Registration details",
    particulars: { title: "Student details", show: "Add student details" },
    portalInvite: {
      title: "Student portal",
      hint: "Give the student their own login to see their bed, term and balance on their phone.",
      connected:
        "Connected on {date}. The student sees their stay on the portal.",
    },
    stayType: { resident: "Student stay" },
    departureRequiredHint:
      "A Guest booking needs a departure date. Only a Student's registration may be left open-ended.",
    quoteResident:
      "A Student is not charged by the night. Finance posts their fees to the Folio.",
    changeDepartureLongerResident:
      "{count, plural, one {# more night} other {# more nights}}; Finance posts a Student's fees, not by the night",
    changeDepartureNeedsEnd:
      "A Guest's stay needs a departure; only a Student's may be open-ended.",
    roomCalendar: { resident: "Student" },
    staff: {
      permissions: {
        takeAttendance:
          "Call the nightly roll (mark students present or absent)",
        grantLeave:
          "Give, end and cancel students' leave, and read why it was given",
      },
    },
    dashboard: {
      newBooking: "New registration",
      expectedTonight:
        "Expected tonight {count} / {of} available beds ({value})",
      readyRooms: "Empty beds",
      openWorkRequests: "Student requests",
      overdueHint:
        "Students with an instalment past its date. The figure opens them.",
      overdueResidents:
        "{count, plural, one {student overdue} other {students overdue}}",
      overdueLink:
        "{count, plural, one {# student} other {# students}} with an overdue instalment, {amount}",
      rollCallHint:
        "{count, plural, one {# student is} other {# students are}} in house. Each figure opens the roll call.",
    },
    todayLayouts: {
      rooms: {
        vacant:
          "{free, plural, one {# room has} other {# rooms have}} nobody in them tonight, {count} cleaned and ready.",
      },
      figure: {
        tonight: "{count} expected tonight, of {available} beds",
        readyToSell: "Empty beds",
      },
    },
    configuration: {
      housekeepingTitle: "Cleaning",
      operatingModelHints: {
        dormitory:
          "Students for a term. The screens say Student and Registration, and new registrations start as a Student stay.",
      },
    },
    dataExport: { datasets: { residents_guests: "Guests and students" } },
    finance: {
      overdueResident: "Student",
      overdueNotice:
        "{count, plural, one {# student has} other {# students have}} an instalment past its date. This is the money overdue, not the money owed in all.",
    },
    crm: { segment: { guestTypes: { resident: "Students" } } },
    analytics: {
      month: {
        residentNights: "Student nights",
        residentNote:
          "A Student's nights are not charged as room nights, so a dormitory with many Student nights shows low room revenue here.",
        unchargedReason: { resident: "Student stay, not charged by the night" },
      },
    },
    guestExperience: {
      subheading:
        "Requests from students and guests: who has them, how urgent they are and how long they have waited.",
    },
    closeDay: {
      nightsHint:
        "Nights counts every Stay in house, Students included. Room nights are Guests' only: a Student is not charged by the night.",
    },
    navigation: {
      housekeeping: "Cleaning",
      reservations: "Registrations",
      rooms: "Rooms and beds",
      "guest-experience": "Student requests",
    },
    screenSummary: {
      "guest-experience":
        "Student and guest requests, announcements and service tracking.",
    },
    imports: {
      upload: {
        peopleLead:
          "Each row registers one person into a room or bed. Somebody who already lives here is registered from today and checked in, and what they owe from before is carried onto their account. What is still to pay becomes a monthly plan, due on the day of the month they moved in unless the file gives a first date. A person on file with the same email is registered, not added twice.",
        peopleNotPermitted:
          "Importing people registers them, so it needs the permission to take registrations at this Property. An owner can add it to your role.",
      },
      problems: {
        people: {
          unknown_stay_type: "Use Student or Guest.",
          plan_needs_resident:
            "Only a Student pays by instalments. A Guest pays by the night.",
        },
      },
      outcomes: {
        people: {
          not_permitted:
            "You do not have the permission to take registrations at this Property. Ask an owner to add it to your role.",
        },
      },
      detail: { openReservations: "Open Registrations" },
    },
  },
  ar: {
    portalDesk: {
      notices: {
        heading: "إعلانات للطلاب",
        lead: "ما يراه كل طالب على البوابة إلى أن ينتهي. لا يُعدَّل الإعلان: لتصحيحه أنهِه وانشر إعلانًا جديدًا.",
        emptyManage:
          "انشر إعلانًا ليعرف كل طالب أمرًا على البوابة: انقطاع المياه أو تغيّر موعد الوجبات.",
        dialogHeading: "ماذا يحتاج الطلاب إلى معرفته؟",
        askAnswer: "اطلب من كل طالب تأكيد أنه قرأه",
        endConsequence:
          "يتوقف الطلاب عن رؤيته فورًا. لا يمكن إعادة تشغيله: انشر إعلانًا جديدًا عند الحاجة.",
        answeredEnded:
          "{n, plural, zero {لم يُجب أي طالب} one {أجاب طالب واحد} two {أجاب طالبان} few {أجاب # طلاب} many {أجاب # طالبًا} other {أجاب # طالب}}",
      },
      portalInfo: {
        heading: "ما يُقال للطلاب",
        lead: "يظهر لكل طالب في صفحة المعلومات على البوابة. لا يظهر الحقل الفارغ.",
        readOnly:
          "لا يغيّر هذا إلا من يدير إعدادات هذا العقار. أنت تقرأ ما يراه الطلاب.",
        empty: "لم يُعدّ شيء للطلاب بعد.",
        passwordNote:
          "يرى كل طالب كلمة المرور هذه. لا تُكتب أبدًا في سجل التدقيق.",
        saved: "تم الحفظ. يراه الطلاب الآن.",
      },
      leave: {
        lead: "يطلب الطلاب ليالي خارج السكن من البوابة. الموافقة على الطلب تسجّل الإجازة أيضًا فورًا.",
        residentUnknown: "طالب",
        declineNote: "ملاحظة للطالب (اختيارية)",
        withdrawn: "سحبه الطالب",
      },
      source: { portal: "من طالب، عبر البوابة" },
    },
    attendance: { leaveResidentUnknown: "أحد الطلاب" },
    openInHousekeeping: "فتح في التنظيف",
    moveResident: "نقل الطالب",
    searchGuestRoomReference: "ابحث بالاسم أو الغرفة أو رقم التسجيل",
    folioInHouseNoteResident:
      "الطالب ما زال في المنشأة، لذا يبقى الحساب مفتوحًا. لا يُحاسب بالليلة: تُسجَّل أقساطه هنا في موعد استحقاق كل منها، مع أي رسوم تُضاف. يمكن إغلاقه بعد المغادرة.",
    noFoliosDescription:
      "لم يُفتح أي حساب في هذه المنشأة. يُفتح الحساب عند تسجيل الوصول.",
    roomsPage: { housekeepingLink: "أيها نظيفة وأيها متسخة؟ افتح التنظيف" },
    housekeeping: {
      stayoverSettingsHint:
        "كم مرة تُنظَّف غرفة يقيم فيها شخص. تستحق الغرف التنظيف وفق هذا الجدول وتظهر تحت «تنظيف الغرف المشغولة» في شاشة التنظيف. لا يتأثر التنظيف بعد المغادرة.",
    },
    bedNarrowing: { blockLabel: "المبنى", allBlocks: "كل المباني" },
    reservations: "التسجيلات",
    newBooking: "تسجيل جديد",
    newReservation: "تسجيل جديد",
    takeBooking: "إنشاء التسجيل",
    reservationDetails: "تفاصيل التسجيل",
    particulars: { title: "بيانات الطالب", show: "إضافة بيانات الطالب" },
    portalInvite: {
      title: "بوابة الطالب",
      hint: "امنح الطالب حسابه الخاص ليرى سريره وفترة إقامته ورصيده من هاتفه.",
      connected: "تم الربط في {date}. يرى الطالب إقامته على البوابة.",
    },
    stayType: { resident: "إقامة طالب" },
    departureRequiredHint:
      "يحتاج حجز الضيف إلى تاريخ مغادرة. يمكن ترك تسجيل الطالب وحده مفتوح المدة.",
    quoteResident:
      "لا يُحاسَب الطالب بسعر الليلة. يقيّد قسم المالية رسومه في الفوليو.",
    changeDepartureLongerResident:
      "{count, plural, one {ليلة إضافية واحدة} two {ليلتان إضافيتان} few {# ليالٍ إضافية} many {# ليلة إضافية} other {# ليلة إضافية}}؛ يقيّد قسم المالية رسوم الطالب، لا بسعر الليلة",
    changeDepartureNeedsEnd:
      "تحتاج إقامة الضيف إلى موعد مغادرة؛ الإقامة المفتوحة للطالب وحده.",
    roomCalendar: { resident: "طالب" },
    staff: {
      permissions: {
        takeAttendance: "أخذ التحضير الليلي (تسجيل حضور الطلاب أو غيابهم)",
        grantLeave: "منح الطلاب إجازات وإنهاؤها وإلغاؤها وقراءة سبب منحها",
      },
    },
    dashboard: {
      newBooking: "تسجيل جديد",
      expectedTonight: "المتوقع الليلة {count} من {of} سريرًا متاحًا ({value})",
      readyRooms: "أسرّة فارغة",
      openWorkRequests: "طلبات الطلاب",
      overdueHint: "طلاب فات موعد قسط عليهم. يفتحهم الرقم.",
      overdueResidents: "{count, plural, other {طلاب متأخرون}}",
      overdueLink:
        "{count, plural, one {طالب واحد} two {طالبان} few {# طلاب} many {# طالبًا} other {# طالب}} عليهم قسط متأخر، {amount}",
      rollCallHint:
        "{count, plural, one {طالب واحد في السكن} two {طالبان في السكن} few {# طلاب في السكن} many {# طالبًا في السكن} other {# طالب في السكن}}. كل رقم يفتح كشف الحضور.",
    },
    todayLayouts: {
      rooms: {
        vacant:
          "{free, plural, zero {لا غرف خالية} one {غرفة خالية واحدة} two {غرفتان خاليتان} few {# غرف خالية} many {# غرفة خالية} other {# غرفة خالية}} من النزلاء الليلة، {count} نظيفة وجاهزة.",
      },
      figure: {
        tonight: "{count} متوقعون الليلة من {available} سريرًا",
        readyToSell: "أسرّة فارغة",
      },
    },
    configuration: {
      housekeepingTitle: "التنظيف",
      operatingModelHints: {
        dormitory:
          "طلاب لفصل دراسي. تقول الشاشات طالب وتسجيل، ويبدأ التسجيل الجديد إقامةَ طالب.",
      },
    },
    dataExport: { datasets: { residents_guests: "الضيوف والطلاب" } },
    finance: {
      overdueResident: "الطالب",
      overdueNotice:
        "{count, plural, one {طالب واحد فات موعد قسطه} two {طالبان فات موعد قسطهما} few {# طلاب فات موعد قسطهم} many {# طالبًا فات موعد قسطهم} other {# طالب فات موعد قسطهم}}. هذا هو المبلغ المتأخر لا ما يُستحق في المجمل.",
    },
    crm: { segment: { guestTypes: { resident: "الطلاب" } } },
    analytics: {
      month: {
        residentNights: "ليالي الطلاب",
        residentNote:
          "لا تُحتسب ليالي الطلاب ليالي غرف، لذا يُظهر السكن ذو ليالي الطلاب الكثيرة إيرادات غرف منخفضة هنا.",
        unchargedReason: { resident: "إقامة طالب، لا تُحاسَب بسعر الليلة" },
      },
    },
    guestExperience: {
      subheading:
        "طلبات الطلاب والضيوف: من يتولاها، ومدى استعجالها، ومنذ متى تنتظر.",
    },
    closeDay: {
      nightsHint:
        "تحسب الليالي كل إقامة في المنشأة، بما فيها الطلاب. أما ليالي الغرف فللضيوف وحدهم: لا يُحاسَب الطالب بسعر الليلة.",
    },
    navigation: {
      housekeeping: "التنظيف",
      reservations: "التسجيلات",
      rooms: "الغرف والأسرّة",
      "guest-experience": "طلبات الطلاب",
    },
    screenSummary: {
      "guest-experience": "طلبات الطلاب والضيوف والإعلانات ومتابعة الخدمة.",
    },
    imports: {
      upload: {
        peopleLead:
          "يسجّل كل صف شخصًا واحدًا في غرفة أو سرير. من يقيم هنا من قبل يُسجَّل من اليوم ويُسجَّل دخوله، ويُرحَّل ما عليه من قبل إلى حسابه. ويصبح المبلغ المتبقي خطة شهرية تستحق في اليوم من الشهر الذي دخل فيه، ما لم يذكر الملف تاريخًا أول. ومن له سجل بالبريد الإلكتروني نفسه يُسجَّل ولا يُضاف مرة ثانية.",
        peopleNotPermitted:
          "استيراد الأشخاص يسجّلهم، لذا يحتاج إلى صلاحية التسجيل في هذه المنشأة. يستطيع المالك إضافتها إلى دورك.",
      },
      problems: {
        people: {
          unknown_stay_type: "اكتب طالب أو ضيف.",
          plan_needs_resident:
            "يدفع الطالب وحده بالأقساط، والضيف يدفع بالليلة.",
        },
      },
      outcomes: {
        people: {
          not_permitted:
            "ليست لديك صلاحية التسجيل في هذه المنشأة. اطلب من المالك إضافتها إلى دورك.",
        },
      },
      detail: { openReservations: "فتح التسجيلات" },
    },
  },
};
