import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for the compliance screen (ADR 0083): police identity reporting (KBS),
 * e-Arşiv and e-Fatura documents, and KVKK, in all three languages.
 *
 * Typed from the English, so a key missing in Turkish or Arabic is a type error
 * rather than English quietly appearing on an Arabic page.
 */
const en = {
  heading: "Compliance (Turkey)",
  tabs: {
    kbs: "Police reports (KBS)",
    gib: "e-Arşiv / e-Fatura",
    kvkk: "KVKK",
  },
  issueFromFolio: "Issue e-Arşiv / e-Fatura for this Folio",
  invalid: "Check the {field}.",
  outcome: { error: "Something went wrong. Try again." },
  common: {
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    close: "Close",
  },
  fields: {
    facility: "facility code, type or how reports leave",
    idempotencyKey: "request key",
    payload: "report",
    document: "document",
    buyer: "buyer name or tax number",
    series: "series",
    reason: "reason",
    category: "category",
    retention: "retention period or its basis",
    request: "request",
    decision: "decision",
    note: "note",
  },
  reasons: {
    not_permitted: "You may not do that, or it is no longer there.",
    no_identity_document:
      "This Guest has no identity document on file that a report can carry.",
    kbs_off: "Police reporting is not turned on at this Property.",
    wrong_stay_state: "That Stay is not in the state this report is about.",
    key_reused: "That request was already used for something else.",
    bad_transition: "That cannot be done from where it stands now.",
    series_not_found: "That series is not this Property's.",
    series_exists:
      "A series with that prefix already exists for this year and kind, with another issuer.",
    series_kind_not_issuable:
      "Only e-Arşiv and e-Fatura are issued from a Folio.",
    wrong_date:
      "A document is dated today at the Property, in its series' year.",
    currency_not_supported: "Fiscal documents are issued in Turkish lira only.",
    document_totals_changed:
      "The Folio changed while you were looking at it. Reload and check the totals.",
    document_exists:
      "This Folio already has a fiscal document. Cancel it before issuing another.",
    payload_changed:
      "The Guest's record changed since this report was prepared, so it no longer matches what was recorded. Prepare a new one.",
    transport_unavailable:
      "Nothing is connected to send this; export the file instead.",
    transport_rejected: "The service refused it.",
    guest_erased: "That Guest has already been erased.",
    request_answered: "That request has already been answered.",
    no_legal_hold:
      "Only a legal hold is grounds to refuse a request. Fulfil it, or place the hold first.",
    erasure_blocked:
      "That Guest cannot be erased yet: they have an open Folio or a Stay in progress.",
  },
  kbs: {
    settingsTitle: "Police identity reporting",
    intro:
      "Each Guest's identity is reported to the authorities when they check in, out or change room. Prepare the report here and download the file; the ledger keeps the number masked.",
    facilityCode: "Facility code",
    facilityType: "Facility type",
    endpointMode: "How reports leave",
    enabled: "Reporting is on at this Property",
    saved: "Saved.",
    readOnly: "You can read these settings but not change them.",
    types: {
      hotel: "Hotel",
      dormitory: "Dormitory",
      hostel: "Hostel",
      apart: "Apart hotel",
    },
    modes: {
      xml_export: "Export a file",
      sandbox_http: "Test service",
      live_http: "Live service",
    },
    modeHints: {
      xml_export:
        "Reports are prepared as files and a person records the reference the authority gave.",
      sandbox_http:
        "Sent to a test service, when one is connected to this installation.",
      live_http:
        "Sent to the live service, when one is connected to this installation.",
    },
    queueTitle: "Waiting to be reported",
    queueIntro:
      "Guests in house, or departed, whose report has not been prepared yet.",
    queueOff: "Turn reporting on above to see who is waiting.",
    queueEmpty: "Nobody is waiting to be reported.",
    columns: {
      guest: "Guest",
      unit: "Room",
      event: "Report",
      document: "Identity document",
      action: "Action",
    },
    events: {
      check_in: "Check-in",
      check_out: "Check-out",
      room_change: "Room change",
    },
    docTypes: {
      tc_kimlik: "T.C. kimlik",
      passport: "Passport",
      foreign_id: "Foreign ID",
    },
    noDocument: "None on file",
    prepare: "Prepare and download",
    unreportable: "Add an identity document to the Guest first",
    ledgerTitle: "Reports prepared",
    ledgerIntro:
      "Every report stays on this list. The identity number is masked here; the file is rebuilt from the Guest's record when you download it, and is refused if the record has changed.",
    ledgerEmpty: "No report has been prepared yet.",
    ledgerColumns: {
      when: "Prepared",
      event: "Report",
      document: "Identity number",
      status: "Status",
    },
    statuses: {
      pending: "Not reported yet",
      submitted: "Sent",
      acknowledged: "Reported",
      failed: "Failed",
    },
    download: "Download XML",
    markReported: "Mark as reported",
    markFailed: "Mark as failed",
    retry: "Try again",
    reportedDialog: {
      title: "Mark as reported",
      description: "Enter the reference the authority gave for this report.",
      label: "Reference",
      submit: "Mark as reported",
    },
    failedDialog: {
      title: "Mark as failed",
      description:
        "Say why it did not go through, so whoever tries next knows.",
      label: "What went wrong",
      submit: "Mark as failed",
    },
  },
  gib: {
    seriesTitle: "Document series",
    intro:
      "A document is numbered from a series: a prefix, the year and nine digits, counting forward with no gap. Issue from a Folio; a number is never reused, even after the document is cancelled.",
    seriesHint:
      "One series per prefix, year and kind. The issuer is the company that appears on every document of the series.",
    seriesEmpty: "No series is set up for this Property yet.",
    addSeries: "Add a series",
    fiscalYear: "Fiscal year",
    prefix: "Prefix",
    prefixHint: "Three letters or digits, such as RNZ.",
    issuerVkn: "Issuer tax number (VKN)",
    issuerTitle: "Issuer name",
    issuerTaxOffice: "Issuer tax office",
    seriesColumns: {
      series: "Series",
      kind: "Kind",
      issuer: "Issuer",
      next: "Next number",
    },
    kinds: {
      e_arsiv: "e-Arşiv",
      e_fatura: "e-Fatura",
      e_mustahsil: "e-Müstahsil",
    },
    documentsTitle: "Documents issued",
    documentsIntro:
      "A document is never changed. Cancel it with a reason and issue another; the cancelled one keeps its number.",
    documentsEmpty: "No document has been issued at this Property yet.",
    columns: {
      number: "Number",
      buyer: "Buyer",
      total: "Total",
      status: "Status",
      actions: "Actions",
    },
    statuses: {
      issued: "Issued",
      submitted: "Sent to GİB",
      accepted: "Accepted",
      cancelled: "Cancelled",
    },
    download: "Download XML",
    recordSent: "Record as sent",
    recordAccepted: "Record as accepted",
    cancel: "Cancel",
    dialogs: {
      sent: {
        title: "{number}: record as sent to GİB",
        description:
          "Enter the reference GİB gave when the document was sent, if there is one.",
        label: "Reference",
        submit: "Record as sent",
      },
      accepted: {
        title: "{number}: record as accepted",
        description:
          "GİB has accepted this document. Enter its reference if it gave a new one.",
        label: "Reference",
        submit: "Record as accepted",
      },
      cancel: {
        title: "Cancel {number}",
        description:
          "The document keeps its number and its amounts, marked cancelled. Issue a new one afterwards if the Guest still owes.",
        label: "Reason for cancelling",
        submit: "Cancel the document",
      },
    },
    invoice: {
      title: "Issue a fiscal document for {guest}",
      intro:
        "Read from the Folio as it stands now. The totals below are what the document will state; the database checks them again as it numbers it.",
      lineDescription: "Line",
      lineKind: "Kind",
      lineAmount: "Amount",
      lineKinds: { charge: "Charge", tax: "Tax", allowance: "Discount" },
      subtotal: "Subtotal",
      tax: "Tax",
      total: "Total",
      mirrorNote:
        "The document mirrors the Folio: charges, the tax posted on them, and discounts taken off. Payments and reversed lines are not on it, and no tax is claimed back on a discount because the Folio posts none.",
      unavailable:
        "That Folio cannot be invoiced here: it is at another Property, or you may not issue for it.",
      liveDocument:
        "This Folio already has a fiscal document. Cancel it from the list below before issuing another.",
      notLira:
        "This Folio is in {currency}. Fiscal documents are issued in Turkish lira only.",
      noSeries:
        "No series is set up for {year}. Add one below, then come back to this Folio.",
      nothingBilled:
        "Nothing is billed on this Folio, so there is nothing to invoice.",
      buyerName: "Buyer name",
      buyerTaxId: "Buyer tax number",
      buyerTaxIdHint:
        "A company's VKN (10 digits) or a person's T.C. kimlik (11). An e-Fatura needs a VKN; an e-Arşiv may leave it empty.",
      buyerTaxOffice: "Buyer tax office",
      series: "Series",
      willBe: "It will be numbered {number}.",
      issue: "Issue document",
      issuing: "Issuing…",
    },
  },
  kvkk: {
    retentionTitle: "Retention schedule",
    retentionIntro:
      "How long each kind of record is kept, and why. Nothing is set until you set it, and nothing here deletes anything by itself.",
    retentionColumns: {
      category: "Records",
      days: "Kept for",
      basis: "Legal basis",
      action: "Action",
    },
    retentionDialogHint: "A whole number of days, from 1 to 36,500.",
    categories: {
      guest_identity: "Guest identity documents",
      folio_and_fiscal: "Folios and fiscal documents",
      reservation_history: "Reservations and Stay history",
      communication: "Messages and requests",
      hr_records: "Staff and payroll records",
      audit_and_security: "Audit and security records",
    },
    days: "{count, plural, one {# day} other {# days}}",
    notSet: "Not set",
    set: "Set",
    change: "Change",
    requestsTitle: "Requests under KVKK article 11",
    requestsIntro:
      "Every request is registered with the thirty days the law gives to answer it. An erasure is carried out by Guest 360's own erasure, so there is one way to erase a Guest.",
    requestsEmpty: "No request has been registered.",
    newRequest: "Register a request",
    newRequestHint:
      "Find the Guest, say what they asked and when it reached you.",
    guestSearch: "Search for the Guest by name",
    noGuests: "No Guest matches.",
    changeGuest: "Change",
    note: "Note",
    register: "Register request",
    columns: {
      guest: "Guest",
      type: "Request",
      received: "Received",
      due: "Answer due",
      status: "Status",
      action: "Action",
    },
    types: {
      access: "Access to their data",
      rectification: "Correction",
      erasure: "Erasure",
      objection: "Objection",
      portability: "A copy of their data",
    },
    statuses: {
      open: "Open",
      in_review: "In review",
      fulfilled: "Fulfilled",
      rejected_legal_hold: "Refused: legal hold",
    },
    dueIn: "{count, plural, one {# day left} other {# days left}}",
    dueToday: "Due today",
    overdue: "{count, plural, one {# day overdue} other {# days overdue}}",
    answer: "Answer",
    answerTitle: "Answer {guest}: {type}",
    answerHint:
      "Take it into review, fulfil it, or refuse it where a legal hold is in place.",
    erasureHint:
      "Fulfilling erases the Guest's record, and cannot be undone. If a legal hold is in place the request is closed as refused instead, and nothing is erased.",
    decision: "Decision",
    decisions: {
      in_review: "Take into review",
      fulfilled: "Fulfil",
      rejected: "Refuse (legal hold)",
    },
    answerNote: "What was done, or why it was refused",
    submitAnswer: "Record answer",
    answered: "Answer recorded",
    results: {
      fulfilled: "The request was fulfilled.",
      rejected_legal_hold:
        "A legal hold is in place, so the request was closed as refused and nothing was erased.",
      in_review: "The request is in review.",
      open: "The request is open.",
    },
  },
};

export type ComplianceMessages = typeof en;

const tr: ComplianceMessages = {
  heading: "Uyum (Türkiye)",
  tabs: {
    kbs: "Emniyet bildirimi (KBS)",
    gib: "e-Arşiv / e-Fatura",
    kvkk: "KVKK",
  },
  issueFromFolio: "Bu folyo için e-Arşiv / e-Fatura düzenle",
  invalid: "Şunu kontrol edin: {field}.",
  outcome: { error: "Bir sorun oluştu. Yeniden deneyin." },
  common: {
    save: "Kaydet",
    saving: "Kaydediliyor…",
    cancel: "Vazgeç",
    close: "Kapat",
  },
  fields: {
    facility: "tesis kodu, türü veya bildirimin gönderim yolu",
    idempotencyKey: "istek anahtarı",
    payload: "bildirim",
    document: "belge",
    buyer: "alıcı adı veya vergi numarası",
    series: "seri",
    reason: "gerekçe",
    category: "kategori",
    retention: "saklama süresi veya dayanağı",
    request: "başvuru",
    decision: "karar",
    note: "not",
  },
  reasons: {
    not_permitted: "Bunu yapamazsınız ya da kayıt artık yok.",
    no_identity_document:
      "Bu misafirin, bildirimde kullanılabilecek bir kimlik belgesi kayıtlı değil.",
    kbs_off: "Bu tesiste emniyet bildirimi açık değil.",
    wrong_stay_state: "Bu konaklama, bildirimin konusu olan durumda değil.",
    key_reused: "Bu istek zaten başka bir iş için kullanılmış.",
    bad_transition: "Şu anki durumundan bu işlem yapılamaz.",
    series_not_found: "Bu seri bu tesise ait değil.",
    series_exists:
      "Bu yıl ve tür için aynı önekle, başka bir düzenleyenle bir seri zaten var.",
    series_kind_not_issuable:
      "Folyodan yalnızca e-Arşiv ve e-Fatura düzenlenir.",
    wrong_date: "Belge, tesisin bugününe ve serinin yılına tarihlenir.",
    currency_not_supported:
      "Mali belgeler yalnızca Türk lirası ile düzenlenir.",
    document_totals_changed:
      "Siz bakarken folyo değişti. Sayfayı yenileyip toplamları kontrol edin.",
    document_exists:
      "Bu folyonun zaten bir mali belgesi var. Yenisini düzenlemeden önce onu iptal edin.",
    payload_changed:
      "Misafirin kaydı bu bildirim hazırlandığından beri değişti, bu yüzden kaydedilenle artık uyuşmuyor. Yeni bir bildirim hazırlayın.",
    transport_unavailable:
      "Göndermek için bağlı bir hizmet yok; dosyayı dışa aktarın.",
    transport_rejected: "Hizmet bunu reddetti.",
    guest_erased: "Bu misafir zaten silinmiş.",
    request_answered: "Bu başvuru zaten yanıtlanmış.",
    no_legal_hold:
      "Başvuruyu reddetmek için tek gerekçe yasal saklama yükümlülüğüdür. Karşılayın ya da önce saklama yükümlülüğünü işleyin.",
    erasure_blocked:
      "Bu misafir henüz silinemez: açık bir folyosu veya devam eden bir konaklaması var.",
  },
  kbs: {
    settingsTitle: "Emniyet kimlik bildirimi",
    intro:
      "Her misafirin kimliği giriş, çıkış veya oda değişikliğinde yetkililere bildirilir. Bildirimi buradan hazırlayıp dosyayı indirin; defter kimlik numarasını maskeli tutar.",
    facilityCode: "Tesis kodu",
    facilityType: "Tesis türü",
    endpointMode: "Bildirimin gönderim yolu",
    enabled: "Bu tesiste bildirim açık",
    saved: "Kaydedildi.",
    readOnly: "Bu ayarları görebilirsiniz ama değiştiremezsiniz.",
    types: {
      hotel: "Otel",
      dormitory: "Yurt",
      hostel: "Pansiyon",
      apart: "Apart otel",
    },
    modes: {
      xml_export: "Dosya olarak dışa aktar",
      sandbox_http: "Test hizmeti",
      live_http: "Canlı hizmet",
    },
    modeHints: {
      xml_export:
        "Bildirimler dosya olarak hazırlanır, yetkilinin verdiği referansı bir kişi kaydeder.",
      sandbox_http:
        "Bu kuruluma bir test hizmeti bağlandığında oraya gönderilir.",
      live_http: "Bu kuruluma canlı hizmet bağlandığında oraya gönderilir.",
    },
    queueTitle: "Bildirilmeyi bekleyenler",
    queueIntro:
      "Konaklamada olan veya ayrılmış, bildirimi henüz hazırlanmamış misafirler.",
    queueOff: "Kimlerin beklediğini görmek için yukarıdan bildirimi açın.",
    queueEmpty: "Bildirilmeyi bekleyen kimse yok.",
    columns: {
      guest: "Misafir",
      unit: "Oda",
      event: "Bildirim",
      document: "Kimlik belgesi",
      action: "İşlem",
    },
    events: {
      check_in: "Giriş",
      check_out: "Çıkış",
      room_change: "Oda değişikliği",
    },
    docTypes: {
      tc_kimlik: "T.C. kimlik",
      passport: "Pasaport",
      foreign_id: "Yabancı kimlik",
    },
    noDocument: "Kayıtlı belge yok",
    prepare: "Hazırla ve indir",
    unreportable: "Önce misafire bir kimlik belgesi ekleyin",
    ledgerTitle: "Hazırlanan bildirimler",
    ledgerIntro:
      "Her bildirim bu listede kalır. Kimlik numarası burada maskelidir; dosya indirirken misafirin kaydından yeniden oluşturulur ve kayıt değiştiyse reddedilir.",
    ledgerEmpty: "Henüz hazırlanmış bildirim yok.",
    ledgerColumns: {
      when: "Hazırlanma",
      event: "Bildirim",
      document: "Kimlik numarası",
      status: "Durum",
    },
    statuses: {
      pending: "Henüz bildirilmedi",
      submitted: "Gönderildi",
      acknowledged: "Bildirildi",
      failed: "Başarısız",
    },
    download: "XML indir",
    markReported: "Bildirildi olarak işaretle",
    markFailed: "Başarısız olarak işaretle",
    retry: "Yeniden dene",
    reportedDialog: {
      title: "Bildirildi olarak işaretle",
      description: "Yetkilinin bu bildirim için verdiği referansı girin.",
      label: "Referans",
      submit: "Bildirildi olarak işaretle",
    },
    failedDialog: {
      title: "Başarısız olarak işaretle",
      description: "Neden gitmediğini yazın, sonraki deneyen bilsin.",
      label: "Ne ters gitti",
      submit: "Başarısız olarak işaretle",
    },
  },
  gib: {
    seriesTitle: "Belge serileri",
    intro:
      "Belge bir seriden numaralanır: önek, yıl ve dokuz hane; boşluksuz ileri sayar. Folyodan düzenleyin; iptal edilse bile bir numara yeniden kullanılmaz.",
    seriesHint:
      "Önek, yıl ve tür başına bir seri. Düzenleyen, serideki her belgede görünen şirkettir.",
    seriesEmpty: "Bu tesis için henüz seri tanımlanmamış.",
    addSeries: "Seri ekle",
    fiscalYear: "Mali yıl",
    prefix: "Önek",
    prefixHint: "RNZ gibi üç harf ya da rakam.",
    issuerVkn: "Düzenleyenin vergi kimlik no (VKN)",
    issuerTitle: "Düzenleyenin unvanı",
    issuerTaxOffice: "Düzenleyenin vergi dairesi",
    seriesColumns: {
      series: "Seri",
      kind: "Tür",
      issuer: "Düzenleyen",
      next: "Sıradaki numara",
    },
    kinds: {
      e_arsiv: "e-Arşiv",
      e_fatura: "e-Fatura",
      e_mustahsil: "e-Müstahsil",
    },
    documentsTitle: "Düzenlenen belgeler",
    documentsIntro:
      "Belge asla değiştirilmez. Gerekçesiyle iptal edip yenisini düzenleyin; iptal edilen numarasını korur.",
    documentsEmpty: "Bu tesiste henüz belge düzenlenmemiş.",
    columns: {
      number: "Numara",
      buyer: "Alıcı",
      total: "Toplam",
      status: "Durum",
      actions: "İşlemler",
    },
    statuses: {
      issued: "Düzenlendi",
      submitted: "GİB'e gönderildi",
      accepted: "Kabul edildi",
      cancelled: "İptal edildi",
    },
    download: "XML indir",
    recordSent: "Gönderildi olarak kaydet",
    recordAccepted: "Kabul edildi olarak kaydet",
    cancel: "İptal et",
    dialogs: {
      sent: {
        title: "{number}: GİB'e gönderildi olarak kaydet",
        description:
          "Varsa, belge gönderilirken GİB'in verdiği referansı girin.",
        label: "Referans",
        submit: "Gönderildi olarak kaydet",
      },
      accepted: {
        title: "{number}: kabul edildi olarak kaydet",
        description:
          "GİB bu belgeyi kabul etti. Yeni bir referans verdiyse girin.",
        label: "Referans",
        submit: "Kabul edildi olarak kaydet",
      },
      cancel: {
        title: "{number} belgesini iptal et",
        description:
          "Belge numarasını ve tutarlarını korur, iptal edildi olarak işaretlenir. Misafir hâlâ borçluysa ardından yenisini düzenleyin.",
        label: "İptal gerekçesi",
        submit: "Belgeyi iptal et",
      },
    },
    invoice: {
      title: "{guest} için mali belge düzenle",
      intro:
        "Folyo şu anki haliyle okundu. Aşağıdaki toplamlar belgenin belirteceği tutarlardır; veritabanı numaralarken bunları yeniden denetler.",
      lineDescription: "Kalem",
      lineKind: "Tür",
      lineAmount: "Tutar",
      lineKinds: { charge: "Ücret", tax: "Vergi", allowance: "İndirim" },
      subtotal: "Ara toplam",
      tax: "Vergi",
      total: "Toplam",
      mirrorNote:
        "Belge folyoyu yansıtır: ücretler, üzerlerine işlenen vergi ve düşülen indirimler. Ödemeler ve geri alınan kalemler belgede yer almaz; folyo indirim üzerinden vergi işlemediği için indirim vergisi iade edilmez.",
      unavailable:
        "Bu folyo burada faturalanamaz: başka bir tesise ait ya da onun için belge düzenleme yetkiniz yok.",
      liveDocument:
        "Bu folyonun zaten bir mali belgesi var. Yenisini düzenlemeden önce aşağıdaki listeden iptal edin.",
      notLira:
        "Bu folyo {currency} cinsinden. Mali belgeler yalnızca Türk lirası ile düzenlenir.",
      noSeries:
        "{year} için tanımlı seri yok. Aşağıdan bir seri ekleyin, sonra bu folyoya dönün.",
      nothingBilled:
        "Bu folyoda faturalanan bir şey yok, faturalanacak tutar yok.",
      buyerName: "Alıcı adı",
      buyerTaxId: "Alıcı vergi numarası",
      buyerTaxIdHint:
        "Şirketin VKN'si (10 hane) ya da kişinin T.C. kimlik no'su (11). e-Fatura için VKN gerekir; e-Arşivde boş bırakılabilir.",
      buyerTaxOffice: "Alıcı vergi dairesi",
      series: "Seri",
      willBe: "Numarası {number} olacak.",
      issue: "Belgeyi düzenle",
      issuing: "Düzenleniyor…",
    },
  },
  kvkk: {
    retentionTitle: "Saklama çizelgesi",
    retentionIntro:
      "Her kayıt türünün ne kadar süre ve neden saklandığı. Siz belirleyene kadar hiçbiri belirlenmez ve burada hiçbir şey kendiliğinden silinmez.",
    retentionColumns: {
      category: "Kayıtlar",
      days: "Saklama süresi",
      basis: "Hukuki dayanak",
      action: "İşlem",
    },
    retentionDialogHint: "1 ile 36.500 arasında tam sayı, gün olarak.",
    categories: {
      guest_identity: "Misafir kimlik belgeleri",
      folio_and_fiscal: "Folyolar ve mali belgeler",
      reservation_history: "Rezervasyon ve konaklama geçmişi",
      communication: "Mesajlar ve talepler",
      hr_records: "Personel ve bordro kayıtları",
      audit_and_security: "Denetim ve güvenlik kayıtları",
    },
    days: "{count, plural, other {# gün}}",
    notSet: "Belirlenmedi",
    set: "Belirle",
    change: "Değiştir",
    requestsTitle: "KVKK madde 11 başvuruları",
    requestsIntro:
      "Her başvuru, kanunun yanıt için tanıdığı otuz günle kaydedilir. Silme, Misafir 360'ın kendi silme işlemiyle yapılır; böylece bir misafiri silmenin tek yolu vardır.",
    requestsEmpty: "Kayıtlı başvuru yok.",
    newRequest: "Başvuru kaydet",
    newRequestHint:
      "Misafiri bulun, ne istediğini ve size ne zaman ulaştığını yazın.",
    guestSearch: "Misafiri adıyla arayın",
    noGuests: "Eşleşen misafir yok.",
    changeGuest: "Değiştir",
    note: "Not",
    register: "Başvuruyu kaydet",
    columns: {
      guest: "Misafir",
      type: "Başvuru",
      received: "Ulaştığı gün",
      due: "Yanıt tarihi",
      status: "Durum",
      action: "İşlem",
    },
    types: {
      access: "Verilerine erişim",
      rectification: "Düzeltme",
      erasure: "Silme",
      objection: "İtiraz",
      portability: "Verilerinin bir kopyası",
    },
    statuses: {
      open: "Açık",
      in_review: "İnceleniyor",
      fulfilled: "Karşılandı",
      rejected_legal_hold: "Reddedildi: yasal saklama",
    },
    dueIn: "{count, plural, other {# gün kaldı}}",
    dueToday: "Süre bugün doluyor",
    overdue: "{count, plural, other {# gün gecikti}}",
    answer: "Yanıtla",
    answerTitle: "{guest}: {type} başvurusunu yanıtla",
    answerHint:
      "İncelemeye alın, karşılayın ya da yasal saklama yükümlülüğü varsa reddedin.",
    erasureHint:
      "Karşılamak misafirin kaydını siler ve geri alınamaz. Yasal saklama yükümlülüğü varsa başvuru reddedilmiş olarak kapanır ve hiçbir şey silinmez.",
    decision: "Karar",
    decisions: {
      in_review: "İncelemeye al",
      fulfilled: "Karşıla",
      rejected: "Reddet (yasal saklama)",
    },
    answerNote: "Ne yapıldı ya da neden reddedildi",
    submitAnswer: "Yanıtı kaydet",
    answered: "Yanıt kaydedildi",
    results: {
      fulfilled: "Başvuru karşılandı.",
      rejected_legal_hold:
        "Yasal saklama yükümlülüğü var; başvuru reddedilmiş olarak kapatıldı ve hiçbir şey silinmedi.",
      in_review: "Başvuru inceleniyor.",
      open: "Başvuru açık.",
    },
  },
};

const ar: ComplianceMessages = {
  heading: "الامتثال (تركيا)",
  tabs: {
    kbs: "بلاغات الشرطة (KBS)",
    gib: "e-Arşiv / e-Fatura",
    kvkk: "KVKK",
  },
  issueFromFolio: "إصدار e-Arşiv / e-Fatura لهذا الفوليو",
  invalid: "تحقّق من: {field}.",
  outcome: { error: "حدث خطأ. حاول مرة أخرى." },
  common: {
    save: "حفظ",
    saving: "جارٍ الحفظ…",
    cancel: "إلغاء",
    close: "إغلاق",
  },
  fields: {
    facility: "رمز المنشأة أو نوعها أو طريقة إرسال البلاغات",
    idempotencyKey: "مفتاح الطلب",
    payload: "البلاغ",
    document: "المستند",
    buyer: "اسم المشتري أو رقمه الضريبي",
    series: "السلسلة",
    reason: "السبب",
    category: "الفئة",
    retention: "مدة الاحتفاظ أو أساسها",
    request: "الطلب",
    decision: "القرار",
    note: "الملاحظة",
  },
  reasons: {
    not_permitted: "لا يحق لك ذلك، أو لم يعد السجل موجودًا.",
    no_identity_document:
      "لا توجد وثيقة هوية مسجّلة لهذا النزيل يمكن أن يحملها البلاغ.",
    kbs_off: "بلاغات الشرطة غير مفعّلة في هذه المنشأة.",
    wrong_stay_state: "هذه الإقامة ليست في الحالة التي يتناولها البلاغ.",
    key_reused: "سبق استخدام هذا الطلب لأمر آخر.",
    bad_transition: "لا يمكن تنفيذ ذلك من الحالة الحالية.",
    series_not_found: "هذه السلسلة ليست لهذه المنشأة.",
    series_exists:
      "توجد سلسلة بالبادئة نفسها لهذه السنة وهذا النوع لدى جهة إصدار أخرى.",
    series_kind_not_issuable: "لا يصدر من الفوليو إلا e-Arşiv وe-Fatura.",
    wrong_date: "يؤرَّخ المستند بتاريخ اليوم في المنشأة وفي سنة سلسلته.",
    currency_not_supported: "تُصدر المستندات المالية بالليرة التركية فقط.",
    document_totals_changed:
      "تغيّر الفوليو أثناء مراجعتك. أعد تحميل الصفحة وتحقّق من المجاميع.",
    document_exists:
      "لهذا الفوليو مستند مالي بالفعل. ألغِه قبل إصدار مستند آخر.",
    payload_changed:
      "تغيّر سجل النزيل منذ إعداد هذا البلاغ فلم يعد يطابق المسجّل. أعدّ بلاغًا جديدًا.",
    transport_unavailable:
      "لا توجد جهة متصلة للإرسال؛ صدّر الملف بدلًا من ذلك.",
    transport_rejected: "رفضت الخدمة ذلك.",
    guest_erased: "تم مسح هذا النزيل بالفعل.",
    request_answered: "تم الرد على هذا الطلب بالفعل.",
    no_legal_hold:
      "الحجز القانوني وحده سبب لرفض الطلب. نفّذ الطلب أو سجّل الحجز أولًا.",
    erasure_blocked:
      "لا يمكن مسح هذا النزيل بعد: لديه فوليو مفتوح أو إقامة جارية.",
  },
  kbs: {
    settingsTitle: "بلاغات هوية النزلاء للشرطة",
    intro:
      "تُبلَّغ السلطات بهوية كل نزيل عند الدخول أو المغادرة أو تغيير الغرفة. أعدّ البلاغ هنا ونزّل الملف؛ يحتفظ السجل برقم الهوية مخفيًّا جزئيًّا.",
    facilityCode: "رمز المنشأة",
    facilityType: "نوع المنشأة",
    endpointMode: "طريقة إرسال البلاغات",
    enabled: "البلاغات مفعّلة في هذه المنشأة",
    saved: "تم الحفظ.",
    readOnly: "يمكنك قراءة هذه الإعدادات دون تغييرها.",
    types: {
      hotel: "فندق",
      dormitory: "سكن طلابي",
      hostel: "نُزل",
      apart: "فندق شقق",
    },
    modes: {
      xml_export: "تصدير ملف",
      sandbox_http: "خدمة تجريبية",
      live_http: "خدمة فعلية",
    },
    modeHints: {
      xml_export: "تُعدّ البلاغات ملفات، ويسجّل شخص المرجع الذي منحته الجهة.",
      sandbox_http: "تُرسل إلى خدمة تجريبية عند ربط واحدة بهذا التثبيت.",
      live_http: "تُرسل إلى الخدمة الفعلية عند ربطها بهذا التثبيت.",
    },
    queueTitle: "بانتظار الإبلاغ",
    queueIntro: "نزلاء مقيمون أو غادروا ولم يُعدّ بلاغهم بعد.",
    queueOff: "فعّل البلاغات أعلاه لترى من ينتظر.",
    queueEmpty: "لا أحد بانتظار الإبلاغ.",
    columns: {
      guest: "النزيل",
      unit: "الغرفة",
      event: "البلاغ",
      document: "وثيقة الهوية",
      action: "الإجراء",
    },
    events: {
      check_in: "دخول",
      check_out: "مغادرة",
      room_change: "تغيير الغرفة",
    },
    docTypes: {
      tc_kimlik: "هوية T.C.",
      passport: "جواز سفر",
      foreign_id: "هوية أجنبي",
    },
    noDocument: "لا وثيقة مسجّلة",
    prepare: "إعداد وتنزيل",
    unreportable: "أضف وثيقة هوية للنزيل أولًا",
    ledgerTitle: "البلاغات المُعدّة",
    ledgerIntro:
      "يبقى كل بلاغ في هذه القائمة. رقم الهوية مخفي جزئيًّا هنا؛ يُعاد بناء الملف من سجل النزيل عند التنزيل ويُرفض إن تغيّر السجل.",
    ledgerEmpty: "لم يُعدّ أي بلاغ بعد.",
    ledgerColumns: {
      when: "تاريخ الإعداد",
      event: "البلاغ",
      document: "رقم الهوية",
      status: "الحالة",
    },
    statuses: {
      pending: "لم يُبلَّغ بعد",
      submitted: "أُرسل",
      acknowledged: "تم الإبلاغ",
      failed: "فشل",
    },
    download: "تنزيل XML",
    markReported: "تسجيل كمُبلَّغ",
    markFailed: "تسجيل كفاشل",
    retry: "إعادة المحاولة",
    reportedDialog: {
      title: "تسجيل كمُبلَّغ",
      description: "أدخل المرجع الذي منحته الجهة لهذا البلاغ.",
      label: "المرجع",
      submit: "تسجيل كمُبلَّغ",
    },
    failedDialog: {
      title: "تسجيل كفاشل",
      description: "اكتب سبب عدم نجاحه ليعرف من يحاول بعدك.",
      label: "ما الذي حدث",
      submit: "تسجيل كفاشل",
    },
  },
  gib: {
    seriesTitle: "سلاسل المستندات",
    intro:
      "يُرقَّم المستند من سلسلة: بادئة والسنة وتسعة أرقام تتقدم دون فجوة. أصدر من الفوليو؛ ولا يُعاد استخدام رقم حتى بعد إلغاء المستند.",
    seriesHint:
      "سلسلة واحدة لكل بادئة وسنة ونوع. جهة الإصدار هي الشركة الظاهرة في كل مستند من السلسلة.",
    seriesEmpty: "لم تُعدّ أي سلسلة لهذه المنشأة بعد.",
    addSeries: "إضافة سلسلة",
    fiscalYear: "السنة المالية",
    prefix: "البادئة",
    prefixHint: "ثلاثة أحرف أو أرقام مثل RNZ.",
    issuerVkn: "الرقم الضريبي لجهة الإصدار (VKN)",
    issuerTitle: "اسم جهة الإصدار",
    issuerTaxOffice: "دائرة ضرائب جهة الإصدار",
    seriesColumns: {
      series: "السلسلة",
      kind: "النوع",
      issuer: "جهة الإصدار",
      next: "الرقم التالي",
    },
    kinds: {
      e_arsiv: "e-Arşiv",
      e_fatura: "e-Fatura",
      e_mustahsil: "e-Müstahsil",
    },
    documentsTitle: "المستندات الصادرة",
    documentsIntro:
      "لا يتغيّر المستند أبدًا. ألغِه مع السبب وأصدر آخر؛ يحتفظ الملغى برقمه.",
    documentsEmpty: "لم يصدر أي مستند في هذه المنشأة بعد.",
    columns: {
      number: "الرقم",
      buyer: "المشتري",
      total: "الإجمالي",
      status: "الحالة",
      actions: "الإجراءات",
    },
    statuses: {
      issued: "صادر",
      submitted: "أُرسل إلى GİB",
      accepted: "مقبول",
      cancelled: "ملغى",
    },
    download: "تنزيل XML",
    recordSent: "تسجيل كمُرسَل",
    recordAccepted: "تسجيل كمقبول",
    cancel: "إلغاء",
    dialogs: {
      sent: {
        title: "{number}: تسجيل كمُرسَل إلى GİB",
        description: "أدخل المرجع الذي منحته GİB عند إرسال المستند إن وُجد.",
        label: "المرجع",
        submit: "تسجيل كمُرسَل",
      },
      accepted: {
        title: "{number}: تسجيل كمقبول",
        description: "قبلت GİB هذا المستند. أدخل مرجعها إن منحت مرجعًا جديدًا.",
        label: "المرجع",
        submit: "تسجيل كمقبول",
      },
      cancel: {
        title: "إلغاء {number}",
        description:
          "يحتفظ المستند برقمه ومبالغه ويُعلَّم ملغى. أصدر آخر بعده إن كان النزيل لا يزال مدينًا.",
        label: "سبب الإلغاء",
        submit: "إلغاء المستند",
      },
    },
    invoice: {
      title: "إصدار مستند مالي لـ {guest}",
      intro:
        "قُرئ الفوليو كما هو الآن. المجاميع أدناه هي ما سيذكره المستند؛ وتتحقق قاعدة البيانات منها مجددًا عند ترقيمه.",
      lineDescription: "البند",
      lineKind: "النوع",
      lineAmount: "المبلغ",
      lineKinds: { charge: "رسم", tax: "ضريبة", allowance: "خصم" },
      subtotal: "المجموع الفرعي",
      tax: "الضريبة",
      total: "الإجمالي",
      mirrorNote:
        "يعكس المستند الفوليو: الرسوم والضريبة المحتسبة عليها والخصومات. لا تظهر فيه الدفعات ولا البنود المعكوسة، ولا تُسترد ضريبة على خصم لأن الفوليو لا يحتسب ضريبة عليه.",
      unavailable:
        "لا يمكن إصدار فاتورة لهذا الفوليو هنا: هو في منشأة أخرى، أو لا يحق لك الإصدار له.",
      liveDocument:
        "لهذا الفوليو مستند مالي بالفعل. ألغِه من القائمة أدناه قبل إصدار آخر.",
      notLira:
        "هذا الفوليو بعملة {currency}. تُصدر المستندات المالية بالليرة التركية فقط.",
      noSeries:
        "لا توجد سلسلة لسنة {year}. أضف واحدة أدناه ثم عد إلى هذا الفوليو.",
      nothingBilled: "لا شيء مفوتر في هذا الفوليو، فلا شيء يُصدر له فاتورة.",
      buyerName: "اسم المشتري",
      buyerTaxId: "الرقم الضريبي للمشتري",
      buyerTaxIdHint:
        "VKN للشركة (10 أرقام) أو T.C. kimlik للشخص (11). يتطلب e-Fatura رقم VKN؛ ويجوز تركه فارغًا في e-Arşiv.",
      buyerTaxOffice: "دائرة ضرائب المشتري",
      series: "السلسلة",
      willBe: "سيحمل المستند الرقم {number}.",
      issue: "إصدار المستند",
      issuing: "جارٍ الإصدار…",
    },
  },
  kvkk: {
    retentionTitle: "جدول الاحتفاظ",
    retentionIntro:
      "كم تُحفظ كل فئة من السجلات ولماذا. لا شيء محدّد حتى تحدّده، ولا يحذف شيء هنا شيئًا من تلقاء نفسه.",
    retentionColumns: {
      category: "السجلات",
      days: "مدة الاحتفاظ",
      basis: "الأساس القانوني",
      action: "الإجراء",
    },
    retentionDialogHint: "عدد صحيح من الأيام، من 1 إلى 36٬500.",
    categories: {
      guest_identity: "وثائق هوية النزلاء",
      folio_and_fiscal: "الفوليوهات والمستندات المالية",
      reservation_history: "الحجوزات وسجل الإقامات",
      communication: "الرسائل والطلبات",
      hr_records: "سجلات الموظفين والرواتب",
      audit_and_security: "سجلات التدقيق والأمان",
    },
    days: "{count, plural, one {يوم} two {يومان} few {# أيام} many {# يومًا} other {# يوم}}",
    notSet: "غير محدّد",
    set: "تحديد",
    change: "تغيير",
    requestsTitle: "طلبات المادة 11 من KVKK",
    requestsIntro:
      "يُسجَّل كل طلب مع الثلاثين يومًا التي يمنحها القانون للرد. ويُنفَّذ المسح بمسح Guest 360 نفسه، فلا توجد إلا طريقة واحدة لمسح نزيل.",
    requestsEmpty: "لم يُسجَّل أي طلب.",
    newRequest: "تسجيل طلب",
    newRequestHint: "ابحث عن النزيل، واكتب ما طلبه ومتى وصل إليك.",
    guestSearch: "ابحث عن النزيل بالاسم",
    noGuests: "لا نزيل مطابق.",
    changeGuest: "تغيير",
    note: "ملاحظة",
    register: "تسجيل الطلب",
    columns: {
      guest: "النزيل",
      type: "الطلب",
      received: "تاريخ الوصول",
      due: "موعد الرد",
      status: "الحالة",
      action: "الإجراء",
    },
    types: {
      access: "الاطلاع على بياناته",
      rectification: "التصحيح",
      erasure: "المسح",
      objection: "الاعتراض",
      portability: "نسخة من بياناته",
    },
    statuses: {
      open: "مفتوح",
      in_review: "قيد المراجعة",
      fulfilled: "تم تنفيذه",
      rejected_legal_hold: "مرفوض: حجز قانوني",
    },
    dueIn:
      "{count, plural, one {بقي يوم} two {بقي يومان} few {بقيت # أيام} many {بقي # يومًا} other {بقي # يوم}}",
    dueToday: "ينتهي الموعد اليوم",
    overdue:
      "{count, plural, one {تأخر يوم} two {تأخر يومان} few {تأخر # أيام} many {تأخر # يومًا} other {تأخر # يوم}}",
    answer: "رد",
    answerTitle: "الرد على {guest}: {type}",
    answerHint: "ضعه قيد المراجعة أو نفّذه أو ارفضه إن وُجد حجز قانوني.",
    erasureHint:
      "التنفيذ يمسح سجل النزيل ولا يمكن التراجع عنه. إن وُجد حجز قانوني يُغلق الطلب مرفوضًا ولا يُمسح شيء.",
    decision: "القرار",
    decisions: {
      in_review: "قيد المراجعة",
      fulfilled: "تنفيذ",
      rejected: "رفض (حجز قانوني)",
    },
    answerNote: "ما تم أو سبب الرفض",
    submitAnswer: "تسجيل الرد",
    answered: "تم تسجيل الرد",
    results: {
      fulfilled: "تم تنفيذ الطلب.",
      rejected_legal_hold:
        "يوجد حجز قانوني، فأُغلق الطلب مرفوضًا ولم يُمسح شيء.",
      in_review: "الطلب قيد المراجعة.",
      open: "الطلب مفتوح.",
    },
  },
};

export const complianceMessages: Record<SupportedLocale, ComplianceMessages> = {
  en,
  tr,
  ar,
};
