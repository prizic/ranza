import type { NotificationLocale } from "@ranza/platform-notifications";

/**
 * Every word a message says, in the three languages the product speaks, written
 * out and not computed: a sentence assembled from fragments is a sentence that
 * is wrong in the one language its author does not read.
 *
 * `{name}` placeholders are filled by `fill`. Nothing here is HTML; the renderer
 * escapes what it is given, so a name with an angle bracket in it is text.
 */
export interface Copy {
  greeting: string;
  greetingNamed: string;
  staffInvitation: {
    subject: string;
    body: string;
    action: string;
    expiry: string;
  };
  portalInvitation: {
    subject: string;
    body: string;
    action: string;
    expiry: string;
  };
  passwordReset: {
    subject: string;
    body: string;
    action: string;
    expiry: string;
  };
  bookingConfirmation: {
    subject: string;
    body: string;
    reference: string;
    arrival: string;
    departure: string;
    unit: string;
    total: string;
  };
  bookingRequest: {
    subject: string;
    body: string;
    notHeld: string;
    reference: string;
    arrival: string;
    departure: string;
    unit: string;
    total: string;
  };
  lowStock: {
    subject: string;
    body: string;
    contact: string;
    /** What each unit of measure is called, by the key the ledger holds it under. */
    units: Readonly<Record<string, string>>;
  };
  overdueInstalment: {
    subjectResident: string;
    subjectGuardian: string;
    bodyResident: string;
    bodyGuardian: string;
    contact: string;
  };
  guardianLeave: {
    subjectApproved: string;
    subjectDeclined: string;
    bodyApproved: string;
    bodyDeclined: string;
    contact: string;
  };
  guardianAbsence: {
    subject: string;
    body: string;
    contact: string;
  };
  ignoreIfUnexpected: string;
}

export const COPY: Record<NotificationLocale, Copy> = {
  en: {
    greeting: "Hello,",
    greetingNamed: "Hello {name},",
    staffInvitation: {
      subject: "You are invited to {organization} on Ranza",
      body: "You have been added to {organization} as {role}. Choose a password to start working.",
      action: "Accept the invitation",
      expiry: "This link works until {date}.",
    },
    portalInvitation: {
      subject: "Your {organization} guest portal is ready",
      body: "{organization} has invited you to your guest portal, where you can see your room, your dates and what is due.",
      action: "Open your portal",
      expiry: "This link works until {date}.",
    },
    passwordReset: {
      subject: "Reset your Ranza password",
      body: "We received a request to reset the password of your account. Use the link below to choose a new one.",
      action: "Choose a new password",
      expiry:
        "This link works once, for {minutes} minutes. If you did not ask for this, ignore this email: your password has not changed.",
    },
    bookingConfirmation: {
      subject: "Booking {reference} is confirmed — {organization}",
      body: "{organization} has confirmed your booking.",
      reference: "Reference",
      arrival: "Arrival",
      departure: "Departure",
      unit: "Room",
      total: "Total",
    },
    bookingRequest: {
      subject: "We received your booking request {reference} — {organization}",
      body: "{organization} has received your request and will get back to you.",
      notHeld:
        "This is a request, not a confirmed booking: the room is not held for you until {organization} confirms it.",
      reference: "Reference",
      arrival: "Arrival",
      departure: "Departure",
      unit: "Room",
      total: "Quoted total",
    },
    lowStock: {
      subject: "Low stock: {item} — {property}",
      body: "{item} ({sku}) at {location}, {property}, is down to {onHand}. That is at or under its reorder level of {reorderLevel}.",
      contact: "{organization}",
      units: {
        piece: "pcs",
        kg: "kg",
        g: "g",
        l: "l",
        ml: "ml",
        pack: "packs",
        box: "boxes",
        bottle: "bottles",
        meter: "m",
      },
    },
    overdueInstalment: {
      subjectResident: "A payment is overdue — {organization}",
      subjectGuardian: "A payment for {resident} is overdue — {organization}",
      bodyResident:
        "Your instalment of {amount}, due on {dueDate}, has not been received. Please settle it at the front desk or contact us.",
      bodyGuardian:
        "The instalment of {amount} for {resident}, due on {dueDate}, has not been received. Please settle it at the front desk or contact us.",
      contact: "{organization}",
    },
    guardianLeave: {
      subjectApproved: "Leave approved for {resident} — {organization}",
      subjectDeclined:
        "Leave request for {resident} was declined — {organization}",
      bodyApproved: "Leave for {resident} has been approved for {period}.",
      bodyDeclined:
        "The leave {resident} asked for, {period}, was not approved. Please contact the residence for details.",
      contact: "{organization}",
    },
    guardianAbsence: {
      subject: "{resident} was not in at the roll call — {organization}",
      body: "{resident} was not in at the roll call on the night of {night} and had no leave recorded for it. Please contact the residence.",
      contact: "{organization}",
    },
    ignoreIfUnexpected:
      "If you were not expecting this, you can ignore this email.",
  },
  tr: {
    greeting: "Merhaba,",
    greetingNamed: "Merhaba {name},",
    staffInvitation: {
      subject: "{organization} için Ranza'ya davet edildiniz",
      body: "{organization} bünyesine {role} olarak eklendiniz. Çalışmaya başlamak için bir parola belirleyin.",
      action: "Daveti kabul et",
      expiry: "Bu bağlantı {date} tarihine kadar geçerlidir.",
    },
    portalInvitation: {
      subject: "{organization} misafir portalınız hazır",
      body: "{organization} sizi misafir portalına davet etti. Burada odanızı, tarihlerinizi ve ödemeniz gereken tutarları görebilirsiniz.",
      action: "Portalı aç",
      expiry: "Bu bağlantı {date} tarihine kadar geçerlidir.",
    },
    passwordReset: {
      subject: "Ranza parolanızı sıfırlayın",
      body: "Hesabınızın parolasını sıfırlama isteği aldık. Yeni bir parola belirlemek için aşağıdaki bağlantıyı kullanın.",
      action: "Yeni parola belirle",
      expiry:
        "Bu bağlantı yalnızca bir kez ve {minutes} dakika boyunca geçerlidir. Bu isteği siz yapmadıysanız bu e-postayı dikkate almayın: parolanız değişmedi.",
    },
    bookingConfirmation: {
      subject: "{reference} numaralı rezervasyon onaylandı — {organization}",
      body: "{organization} rezervasyonunuzu onayladı.",
      reference: "Referans",
      arrival: "Giriş",
      departure: "Çıkış",
      unit: "Oda",
      total: "Toplam",
    },
    bookingRequest: {
      subject:
        "{reference} numaralı rezervasyon talebinizi aldık — {organization}",
      body: "{organization} talebinizi aldı ve size dönüş yapacak.",
      notHeld:
        "Bu bir taleptir, onaylanmış bir rezervasyon değildir: {organization} onaylayana kadar oda sizin için ayrılmaz.",
      reference: "Referans",
      arrival: "Giriş",
      departure: "Çıkış",
      unit: "Oda",
      total: "Teklif edilen toplam",
    },
    lowStock: {
      subject: "Stok azaldı: {item} — {property}",
      body: "{property} içinde {location} konumundaki {item} ({sku}) {onHand} seviyesine düştü. Bu, {reorderLevel} olan yeniden sipariş seviyesinde veya altındadır.",
      contact: "{organization}",
      units: {
        piece: "adet",
        kg: "kg",
        g: "g",
        l: "l",
        ml: "ml",
        pack: "paket",
        box: "kutu",
        bottle: "şişe",
        meter: "m",
      },
    },
    overdueInstalment: {
      subjectResident: "Ödemeniz gecikti — {organization}",
      subjectGuardian:
        "{resident} adına yapılacak ödeme gecikti — {organization}",
      bodyResident:
        "{dueDate} tarihinde ödenmesi gereken {amount} tutarındaki taksitiniz henüz alınmadı. Lütfen resepsiyonda ödemenizi yapın veya bizimle iletişime geçin.",
      bodyGuardian:
        "{resident} adına {dueDate} tarihinde ödenmesi gereken {amount} tutarındaki taksit henüz alınmadı. Lütfen resepsiyonda ödemeyi yapın veya bizimle iletişime geçin.",
      contact: "{organization}",
    },
    guardianLeave: {
      subjectApproved: "{resident} için izin onaylandı — {organization}",
      subjectDeclined:
        "{resident} için izin talebi onaylanmadı — {organization}",
      bodyApproved: "{resident} için {period} tarihlerindeki izin onaylandı.",
      bodyDeclined:
        "{resident} adına yapılan {period} tarihli izin talebi onaylanmadı. Ayrıntılar için lütfen yurt yönetimiyle iletişime geçin.",
      contact: "{organization}",
    },
    guardianAbsence: {
      subject: "{resident} yoklamada yurtta değildi — {organization}",
      body: "{resident}, {night} gecesi yoklama saatinde yurtta değildi ve o gece için kayıtlı bir izni yoktu. Lütfen yurt yönetimiyle iletişime geçin.",
      contact: "{organization}",
    },
    ignoreIfUnexpected:
      "Bu e-postayı beklemiyorsanız dikkate almayabilirsiniz.",
  },
  ar: {
    greeting: "مرحباً،",
    greetingNamed: "مرحباً {name}،",
    staffInvitation: {
      subject: "تمت دعوتك إلى {organization} على Ranza",
      body: "تمت إضافتك إلى {organization} بصفة {role}. اختر كلمة مرور لتبدأ العمل.",
      action: "قبول الدعوة",
      expiry: "هذا الرابط صالح حتى {date}.",
    },
    portalInvitation: {
      subject: "بوابة الضيف الخاصة بك في {organization} جاهزة",
      body: "دعتك {organization} إلى بوابة الضيف، حيث يمكنك الاطلاع على غرفتك وتواريخ إقامتك والمبالغ المستحقة عليك.",
      action: "فتح البوابة",
      expiry: "هذا الرابط صالح حتى {date}.",
    },
    passwordReset: {
      subject: "إعادة تعيين كلمة مرور Ranza",
      body: "تلقينا طلباً لإعادة تعيين كلمة مرور حسابك. استخدم الرابط أدناه لاختيار كلمة مرور جديدة.",
      action: "اختيار كلمة مرور جديدة",
      expiry:
        "هذا الرابط صالح لمرة واحدة ولمدة {minutes} دقيقة. إذا لم تطلب ذلك فتجاهل هذه الرسالة، فكلمة مرورك لم تتغير.",
    },
    bookingConfirmation: {
      subject: "تم تأكيد الحجز رقم {reference} — {organization}",
      body: "أكدت {organization} حجزك.",
      reference: "المرجع",
      arrival: "الوصول",
      departure: "المغادرة",
      unit: "الغرفة",
      total: "الإجمالي",
    },
    bookingRequest: {
      subject: "استلمنا طلب حجزك رقم {reference} — {organization}",
      body: "استلمت {organization} طلبك وسترد عليك.",
      notHeld:
        "هذا طلب وليس حجزاً مؤكداً: لا تُحجز الغرفة لك إلا بعد أن تؤكده {organization}.",
      reference: "المرجع",
      arrival: "الوصول",
      departure: "المغادرة",
      unit: "الغرفة",
      total: "الإجمالي المعروض",
    },
    lowStock: {
      subject: "المخزون منخفض: {item} — {property}",
      body: "انخفض {item} ({sku}) في {location}، {property}، إلى {onHand}. وهذا عند حد إعادة الطلب البالغ {reorderLevel} أو دونه.",
      contact: "{organization}",
      units: {
        piece: "قطعة",
        kg: "كغ",
        g: "غ",
        l: "ل",
        ml: "مل",
        pack: "عبوة",
        box: "صندوق",
        bottle: "زجاجة",
        meter: "م",
      },
    },
    overdueInstalment: {
      subjectResident: "دفعتك متأخرة — {organization}",
      subjectGuardian: "دفعة {resident} متأخرة — {organization}",
      bodyResident:
        "لم نستلم بعد القسط البالغ {amount} الذي استحق في {dueDate}. يرجى تسويته لدى مكتب الاستقبال أو التواصل معنا.",
      bodyGuardian:
        "لم نستلم بعد القسط البالغ {amount} الخاص بـ {resident}، والذي استحق في {dueDate}. يرجى تسويته لدى مكتب الاستقبال أو التواصل معنا.",
      contact: "{organization}",
    },
    guardianLeave: {
      subjectApproved: "تمت الموافقة على إجازة {resident} — {organization}",
      subjectDeclined:
        "لم تتم الموافقة على طلب إجازة {resident} — {organization}",
      bodyApproved: "تمت الموافقة على إجازة {resident} للفترة {period}.",
      bodyDeclined:
        "لم تتم الموافقة على طلب الإجازة الذي قدمه {resident} للفترة {period}. يرجى التواصل مع السكن لمعرفة التفاصيل.",
      contact: "{organization}",
    },
    guardianAbsence: {
      subject: "{resident} لم يكن في السكن عند التفقد — {organization}",
      body: "لم يكن {resident} في السكن عند التفقد في ليلة {night} ولم تكن له إجازة مسجلة لتلك الليلة. يرجى التواصل مع السكن.",
      contact: "{organization}",
    },
    ignoreIfUnexpected: "إذا لم تكن تتوقع هذه الرسالة فيمكنك تجاهلها.",
  },
};

/** Replaces `{name}` with a value, and leaves a placeholder with no value as it is. */
export function fill(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) =>
    key in values ? String(values[key]) : placeholder,
  );
}
