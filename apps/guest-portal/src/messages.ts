import type {
  InstalmentRow,
  LeaveRequestStanding,
  OwnStay,
  ServiceCategory,
  ServiceRequestStanding,
} from "@ranza/stays";
import type { SupportedLocale } from "@ranza/i18n";
import type { RefusedStatus } from "./lib/outcome";

/**
 * Portal copy in all three languages.
 *
 * Turkish, English and Arabic are written with the feature rather than
 * retrofitted, so there is no fallback locale: a missing string is a type
 * error, not a silent English leak into an Arabic page.
 *
 * The label maps are keyed on the module's own unions, so adding a Stay status
 * or a unit type to @ranza/stays or @ranza/accommodation fails to compile here
 * until all three languages have a word for it.
 */
/** Why a link does not work, each said on its own (GP-S3-03 to GP-S3-07). */
export type InviteRefusal =
  "unknown" | "expired" | "revoked" | "used" | "another_guest";

/** What a fault's status can read as: the maintenance statuses, and one word for any the Portal has no name for yet. */
export type FaultStanding =
  "new" | "in_progress" | "waiting_for_parts" | "done" | "cancelled" | "other";

/** How a payment was made, as the statement names it. */
export type PaymentMethod = "cash" | "card" | "bank_transfer" | "other";

export interface Messages {
  productName: string;
  portalBadge: string;
  skip: string;
  languageLabel: string;
  mainNavigation: string;
  collapse: string;
  expand: string;
  account: string;
  signOut: string;
  signingOut: string;
  signOutFailed: string;
  stay: string;

  arrival: string;
  departure: string;
  openEnded: string;
  stayKind: string;
  serviceRoom: string;
  serviceProperty: string;
  serviceDates: string;
  signInHelp: string;
  forgotPassword: string;
  /** The screen a suspended account is held on (OA-S1-24). */
  suspendedTitle: string;
  suspendedSummary: string;
  forgotTitle: string;
  forgotSummary: string;
  forgotSubmit: string;
  forgotSubmitting: string;
  forgotSent: string;
  forgotUnavailable: string;
  recoveryEmailMissing: string;
  resetTitle: string;
  resetSummary: string;
  newPassword: string;
  confirmPassword: string;
  resetSubmit: string;
  resetSubmitting: string;
  resetMismatch: string;
  resetTooShort: string;
  resetInvalidLink: string;
  resetUnavailable: string;
  requestNewLink: string;
  resetDone: string;
  backToSignIn: string;
  notFoundTitle: string;
  notFoundBody: string;
  goToStay: string;
  errorTitle: string;
  errorBody: string;
  tryAgain: string;
  signInMissing: string;
  codeMissing: string;
  sleeps: string;

  noStayTitle: string;
  noStayDescription: string;

  signInSummary: string;
  /** The sign-in screen's slogan: large and light, in a serif italic — an
      upright sans in Arabic, which has no italic. Written in sentence case. */
  authSlogan: string;
  authSubSlogan: string;
  welcomeBack: string;
  email: string;
  password: string;
  showPassword: string;
  hidePassword: string;
  signIn: string;
  signingIn: string;
  signInFailed: string;
  /** The auth route's rate limit answered 429 — not a wrong password. */
  signInThrottled: string;
  /** A 5xx, or no answer at all. */
  signInUnavailable: string;
  challengeSummary: string;
  code: string;
  verify: string;
  challengeFailed: string;
  /**
   * The second-factor challenge is spent — five wrong codes, or it timed out —
   * and only a new sign-in starts another. Shown back at the password step.
   */
  challengeExpired: string;

  /** The page behind the link a desk hands a Guest (RANZ-87, GP-S3-12). */
  invite: {
    pageTitle: string;
    welcome: string;
    summary: string;
    createAccount: string;
    haveAccount: string;
    name: string;
    /** Shown when the desk has an address on file; never says what it is. */
    emailHint: string;
    /** The address typed is not the one on file; the right one is not named. */
    emailMismatch: string;
    passwordHint: string;
    passwordTooShort: string;
    missing: string;
    accountExists: string;
    createSubmit: string;
    signInSubmit: string;
    working: string;
    twoFactor: string;
    goSignIn: string;
    connectTitle: string;
    connectSummary: string;
    connect: string;
    useAnother: string;
    failed: string;
    refused: Record<InviteRefusal, { title: string; body: string }>;
  };

  /** What My stay says about the bed, the term and the balance (GP-S4-08). */
  myStay: {
    bed: string;
    floor: string;
    balance: string;
    owed: string;
    credit: string;
    settled: string;
    /** The next instalment of the student's payment plan (GP-S4-11 to GP-S4-17). */
    instalment: {
      heading: string;
      position: string;
      dueOn: string;
      dueToday: string;
      wasDueOn: string;
      overdueNote: string;
      overdueAll: string;
    };
  };

  /** The way up from an inner page to the Stay (ADR 0035). */
  back: string;
  /** The names of the pages the Stay offers, in the bar, the rail and the dock. */
  pages: {
    requests: string;
    addons: string;
    announcements: string;
    leave: string;
    folio: string;
  };
  /** Why a command did not go through, said once for every screen. */
  failure: Record<RefusedStatus, string>;
  /** Where the Stay page sends the Resident next. */
  quick: {
    heading: string;
    askService: string;
    reportFault: string;
    addons: string;
    announcements: string;
    announcementsToConfirm: string;
    leave: string;
    folio: string;
  };
  /** The Property's own facts: the Wi-Fi, who to call, how to arrive. */
  info: {
    heading: string;
    wifiName: string;
    wifiPassword: string;
    copy: string;
    copied: string;
    copyFailed: string;
    frontDesk: string;
    emergency: string;
    checkIn: string;
    houseRules: string;
  };
  /** The notices the Resident has still to answer, above their Stay. */
  noticeBanner: { heading: string; read: string };
  notices: {
    empty: { title: string; description: string };
    urgent: string;
    important: string;
    publishedOn: string;
    toConfirm: string;
    confirm: string;
    confirming: string;
    confirmedAt: string;
  };
  /** Add-ons the Property sells to the Stay, and the Resident's requests for them (ADR 0085). */
  addons: {
    heading: string;
    intro: string;
    quantity: string;
    note: string;
    total: string;
    request: string;
    sending: string;
    sent: string;
    withdraw: string;
    withdrawQuestion: string;
    withdrawing: string;
    withdrawYes: string;
    withdrawNo: string;
    ordersHeading: string;
    empty: { title: string; description: string };
    line: string;
    status: {
      requested: string;
      approved: string;
      fulfilled: string;
      declined: string;
      cancelled: string;
    };
  };
  requests: {
    optional: string;
    number: string;
    sentOn: string;
    finishedOn: string;
    updatedOn: string;
    services: {
      heading: string;
      intro: string;
      categoryLabel: string;
      category: Record<ServiceCategory, string>;
      titleLabel: string;
      titleHint: string;
      detailsLabel: string;
      submit: string;
      submitting: string;
      sent: string;
      listHeading: string;
      empty: { title: string; description: string };
      status: Record<ServiceRequestStanding, string>;
    };
    faults: {
      heading: string;
      intro: string;
      titleLabel: string;
      titleHint: string;
      locationLabel: string;
      locationHint: string;
      detailsLabel: string;
      submit: string;
      submitting: string;
      sent: string;
      listHeading: string;
      empty: { title: string; description: string };
      status: Record<FaultStanding, string>;
    };
  };
  leave: {
    intro: string;
    noNightsLeft: string;
    fromLabel: string;
    toLabel: string;
    nights: string;
    reasonLabel: string;
    reasonHint: string;
    submit: string;
    submitting: string;
    sent: string;
    listHeading: string;
    empty: { title: string; description: string };
    oneNight: string;
    range: string;
    askedOn: string;
    answeredOn: string;
    deskNote: string;
    status: Record<LeaveRequestStanding, string>;
    withdraw: string;
    withdrawQuestion: string;
    withdrawYes: string;
    withdrawKeep: string;
    withdrawing: string;
  };
  folio: {
    print: string;
    printedOn: string;
    statementHeading: string;
    empty: { title: string; description: string };
    closed: string;
    noLines: string;
    balanceAfter: string;
    line: {
      roomNight: string;
      instalment: string;
      charge: string;
      payment: string;
      paymentBy: string;
      correction: string;
      other: string;
      method: Record<PaymentMethod, string>;
    };
    schedule: {
      heading: string;
      position: string;
      dueOn: string;
      paid: string;
      outstanding: string;
      state: Record<InstalmentRow["state"], string>;
    };
  };

  stayType: Record<OwnStay["stayType"], string>;
  /** What a dormitory calls its Resident (ADR 0057); a Guest there keeps `stayType.guest`. */
  stayTypeStudent: string;
  stayStatus: Record<OwnStay["status"], string>;
  unitType: Record<OwnStay["unitType"], string>;
}

export const messages: Record<SupportedLocale, Messages> = {
  tr: {
    productName: "Ranza",
    portalBadge: "Portal",
    skip: "İçeriğe geç",
    languageLabel: "Dil",
    mainNavigation: "Ana gezinme",
    collapse: "Menüyü daralt",
    expand: "Menüyü genişlet",
    account: "Hesap",
    signOut: "Oturumu kapat",
    signingOut: "Oturum kapatılıyor",
    signOutFailed: "Oturum kapatılamadı. Yeniden deneyin.",
    stay: "Konaklamam",

    arrival: "Giriş",
    departure: "Çıkış",
    openEnded: "Bitiş tarihi yok",
    stayKind: "Konaklama türü",
    serviceRoom: "Odanız",
    serviceProperty: "Tesisiniz",
    serviceDates: "Giriş ve çıkış",
    signInHelp:
      "Hesabınız yok mu ya da e-postanız hesapta kayıtlı değil mi? Tesisin resepsiyonuna danışın.",
    forgotPassword: "Parolamı unuttum",
    suspendedTitle: "Hesabınız askıya alındı",
    suspendedSummary:
      "Bu hesap askıya alındı, bu yüzden konaklamanızı şu anda göremezsiniz. Bunun bir hata olduğunu düşünüyorsanız resepsiyona başvurun.",
    forgotTitle: "Parolanızı sıfırlayın",
    forgotSummary:
      "Oturum açtığınız e-posta adresini girin. Bir hesaba aitse, yeni parola seçmeniz için bir bağlantı göndeririz.",
    forgotSubmit: "Sıfırlama bağlantısı gönder",
    forgotSubmitting: "Gönderiliyor…",
    forgotSent:
      "Bu adreste bir hesap varsa, sıfırlama bağlantısı yolda. Bağlantı {minutes} dakika geçerlidir. Gelmezse gereksiz klasörüne bakın.",
    forgotUnavailable:
      "Şu anda sıfırlama bağlantısı gönderemiyoruz. Biraz sonra tekrar deneyin.",
    recoveryEmailMissing: "E-posta adresinizi girin.",
    resetTitle: "Yeni parola seçin",
    resetSummary:
      "Başka yerde kullanmadığınız bir parola seçin. Kaydettiğinizde diğer cihazlardaki oturumlar kapanır.",
    newPassword: "Yeni parola",
    confirmPassword: "Yeni parolayı tekrarlayın",
    resetSubmit: "Yeni parolayı kaydet",
    resetSubmitting: "Kaydediliyor…",
    resetMismatch: "İki parola aynı değil.",
    resetTooShort: "En az {min} karakter kullanın.",
    resetInvalidLink:
      "Bu bağlantının süresi dolmuş ya da daha önce kullanılmış. Yeni bir bağlantı isteyin.",
    resetUnavailable: "Yeni parola kaydedilemedi. Biraz sonra tekrar deneyin.",
    requestNewLink: "Yeni bağlantı iste",
    resetDone: "Parolanız değiştirildi. Yeni parolanızla oturum açın.",
    backToSignIn: "Oturum açmaya dön",
    notFoundTitle: "Bu sayfa yok",
    notFoundBody: "Adresi kontrol edin ya da konaklamanıza dönün.",
    goToStay: "Konaklamama git",
    errorTitle: "Bir şeyler ters gitti",
    errorBody:
      "Bu sayfa gösterilemedi. Yeniden deneyin; sürerse resepsiyona başvurun.",
    tryAgain: "Yeniden dene",
    signInMissing: "E-postanızı ve parolanızı girin.",
    codeMissing: "Kodu girin.",
    // Türkçe sayıdan sonra çoğul almaz, so one form covers every count.
    sleeps: "{count} kişilik",

    noStayTitle: "Şu anda bir konaklamanız yok",
    noStayDescription: "Bir konaklama bekliyorsanız tesisle iletişime geçin.",

    signInSummary: "Konaklamanızı görmek için oturum açın.",
    authSlogan: "Huzurlu konaklama, dijital kolaylık.",
    authSubSlogan:
      "Odanızı, tesisinizi ve tarihlerinizi nerede olursanız olun görün.",
    welcomeBack: "Tekrar hoş geldiniz",
    email: "E-posta",
    password: "Parola",
    showPassword: "Parolayı göster",
    hidePassword: "Parolayı gizle",
    signIn: "Oturum aç",
    signingIn: "Açılıyor…",
    signInFailed: "E-posta veya parola hatalı.",
    signInThrottled: "Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin.",
    signInUnavailable: "Giriş şu anda yapılamıyor. Biraz sonra tekrar deneyin.",
    challengeSummary:
      "Kimlik doğrulama uygulamanızdaki kodu veya bir yedek kodu girin.",
    code: "Kod",
    verify: "Doğrula",
    challengeFailed: "Kod geçerli değil.",
    challengeExpired:
      "Çok fazla kod denendi ya da süre doldu. Yeni bir kod girmek için yeniden oturum açın.",

    invite: {
      pageTitle: "Portalınızı açın",
      welcome: "Merhaba {name}",
      summary:
        "{organization} sizin için portalı açtı. Odanızı, tarihlerinizi ve bakiyenizi görmek için kendi hesabınızı oluşturun.",
      createAccount: "Hesap oluştur",
      haveAccount: "Zaten hesabım var",
      name: "Ad soyad",
      emailHint: "Resepsiyona verdiğiniz e-posta adresini yazın.",
      emailMismatch:
        "Bu adres, resepsiyonun bu davet için kayıtlı adresiyle aynı değil. Resepsiyona verdiğiniz adresi yazın ya da resepsiyondan adresinizi güncellemesini isteyin.",
      passwordHint: "Yalnızca sizin bileceğiniz bir parola seçin.",
      passwordTooShort: "Parola çok kısa. Daha uzun bir parola seçin.",
      missing: "Adınızı, e-postanızı ve parolanızı girin.",
      accountExists:
        "Bu adresle bir hesap zaten var. Aynı adresle oturum açın.",
      createSubmit: "Hesap oluştur ve devam et",
      signInSubmit: "Oturum aç ve devam et",
      working: "Bağlanıyor…",
      twoFactor:
        "Bu hesapta ikinci bir doğrulama adımı var. Oturum açma sayfasından giriş yapın, sonra bu bağlantıyı yeniden açın.",
      goSignIn: "Oturum açma sayfasına git",
      connectTitle: "Hesabınızı bağlayın",
      connectSummary:
        "Bu bağlantı, {organization} içinde {name} adına kayıtlı konaklamayı açar. {email} olarak oturum açtınız.",
      connect: "Hesabımı bağla",
      useAnother: "Başka bir hesap kullan",
      failed:
        "Bir şeyler ters gitti ve hiçbir şey değişmedi. Yeniden deneyin; sürerse resepsiyona başvurun.",
      refused: {
        unknown: {
          title: "Bu bağlantı çalışmıyor",
          body: "Yanlış yazılmış ya da eksik kopyalanmış olabilir. Resepsiyondan yeni bir bağlantı isteyin.",
        },
        expired: {
          title: "Bağlantının süresi doldu",
          body: "Bağlantılar sınırlı süre geçerlidir. Resepsiyondan yeni bir bağlantı isteyin.",
        },
        revoked: {
          title: "Bu bağlantı yenisiyle değiştirildi",
          body: "Resepsiyon daha yeni bir bağlantı oluşturdu ve bu artık çalışmıyor. Size verilen en son bağlantıyı kullanın ya da resepsiyondan isteyin.",
        },
        used: {
          title: "Bu bağlantı zaten kullanıldı",
          body: "Kullanan sizseniz oturum açıp konaklamanızı görün. Değilse resepsiyondan yeni bir bağlantı isteyin.",
        },
        another_guest: {
          title: "Bu hesap başka bir kişiye bağlı",
          body: "Bir hesap tek bir kişiye aittir. Başka bir e-posta adresiyle yeni bir hesap açın ya da resepsiyona danışın.",
        },
      },
    },

    myStay: {
      bed: "{name} yatağı",
      floor: "{floor}. kat",
      balance: "Bakiye",
      owed: "Ödemeniz gereken tutar",
      credit: "Hesabınızdaki alacak",
      settled: "Ödenecek tutar yok",
      instalment: {
        heading: "Sonraki taksit",
        position: "{number} / {total}. taksit",
        dueOn: "Son ödeme tarihi {date}",
        dueToday: "Son ödeme günü bugün",
        wasDueOn: "Son ödeme tarihi {date} idi",
        overdueNote:
          "Bu taksitin ödeme tarihi geçti. Lütfen resepsiyonla görüşün.",
        overdueAll:
          "{count, plural, other {# taksitin}} ödeme tarihi geçti, toplam {amount}.",
      },
    },

    back: "Konaklamama dön",
    pages: {
      requests: "Talepler",
      addons: "Ek hizmetler",
      announcements: "Duyurular",
      leave: "Gece izni",
      folio: "Hesap özeti",
    },
    failure: {
      invalid:
        "Girdiğiniz bilgilerden biri kabul edilmedi. Alanları kontrol edip yeniden deneyin.",
      unavailable:
        "Bu işlem konaklamanız için şu anda kullanılamıyor. Olması gerektiğini düşünüyorsanız resepsiyona danışın.",
      too_many_open:
        "Aynı anda bekleyebilecek en fazla sayıda talebiniz zaten açık. Resepsiyon biriyle ilgilendikten sonra yeniden deneyin.",
      nights:
        "Bu geceler için izin istenemez. Geçmiş bir gece, konaklamanızdan önceki ya da sonraki bir gece ya da zaten verilmiş bir izin istenemez; tek seferde en fazla 31 gece istenebilir.",
      notice: "Bu duyuruyu onaylayamazsınız.",
      not_waiting: "Bu talep zaten yanıtlandığı için değiştirilemez.",
      offer_unavailable:
        "Bu ek hizmet artık satışta değil. Sayfayı yenileyip güncel listeye bakın.",
      order_state:
        "Bu istek resepsiyon tarafından zaten yanıtlandığı için geri çekilemez.",
      duplicate:
        "Bu istek zaten gönderildi. Sayfayı yenileyip isteklerinize bakın.",
      signed_out: "Oturumunuz kapandı. Devam etmek için yeniden giriş yapın.",
      failed:
        "Bir sorun oluştu ve hiçbir şey değiştirilmedi. Yeniden deneyin; sürerse resepsiyona danışın.",
    },
    quick: {
      heading: "Ne yapmak istersiniz?",
      askService: "Hizmet iste",
      reportFault: "Sorun bildir",
      addons: "Ek hizmet iste",
      announcements: "Duyurular",
      announcementsToConfirm:
        "{count, plural, other {# duyuru onayınızı bekliyor}}",
      leave: "Gece izni iste",
      folio: "Hesap özeti",
    },
    info: {
      heading: "Wi-Fi ve bilgiler",
      wifiName: "Wi-Fi ağı",
      wifiPassword: "Wi-Fi şifresi",
      copy: "Kopyala",
      copied: "Kopyalandı",
      copyFailed: "Kopyalanamadı. Metni seçip elle kopyalayın.",
      frontDesk: "Resepsiyon",
      emergency: "Acil durum",
      checkIn: "Giriş bilgileri",
      houseRules: "Yurt kuralları",
    },
    noticeBanner: {
      heading:
        "{count, plural, one {Bir duyuru onayınızı bekliyor} other {# duyuru onayınızı bekliyor}}",
      read: "Oku ve onayla",
    },
    notices: {
      empty: {
        title: "Duyuru yok",
        description:
          "Resepsiyonun size söyleyeceği bir şey olduğunda burada olacak.",
      },
      urgent: "Acil",
      important: "Önemli",
      publishedOn: "{date} tarihinde yayımlandı",
      toConfirm: "Lütfen bunu okuduğunuzu onaylayın.",
      confirm: "Okudum",
      confirming: "Kaydediliyor",
      confirmedAt: "{moment} tarihinde onayladınız",
    },
    addons: {
      heading: "Sunulan ek hizmetler",
      intro:
        "Konaklamanıza ekleyebileceğiniz hizmetler. İsteğiniz resepsiyon tarafından kabul edilince hesabınıza eklenir; o zamana kadar ücretsiz olarak geri çekebilirsiniz.",
      quantity: "Adet",
      note: "Not",
      total: "Toplam",
      request: "İste",
      sending: "Gönderiliyor…",
      sent: "İsteğiniz resepsiyona iletildi.",
      withdraw: "İsteği geri çek",
      withdrawQuestion: "Bu istek geri çekilsin mi?",
      withdrawing: "Geri çekiliyor…",
      withdrawYes: "Evet, geri çek",
      withdrawNo: "Vazgeç",
      ordersHeading: "İstekleriniz",
      empty: {
        title: "Henüz bir isteğiniz yok",
        description:
          "Bir ek hizmet istediğinizde burada görünür ve durumunu takip edebilirsiniz.",
      },
      line: "{quantity} × {title}",
      status: {
        requested: "Resepsiyonun yanıtı bekleniyor",
        approved: "Kabul edildi, hesabınıza eklendi",
        fulfilled: "Tamamlandı",
        declined: "Resepsiyon kabul edemedi",
        cancelled: "Geri çekildi",
      },
    },
    requests: {
      optional: "isteğe bağlı",
      number: "No. {number}",
      sentOn: "{date} tarihinde gönderildi",
      finishedOn: "{date} tarihinde tamamlandı",
      updatedOn: "{date} tarihinde güncellendi",
      services: {
        heading: "Hizmet iste",
        intro:
          "Temizlik, bir olanak ya da resepsiyonun yapabileceği başka bir şey.",
        categoryLabel: "Ne ile ilgili?",
        category: {
          housekeeping: "Temizlik",
          maintenance: "Onarım",
          amenities: "Olanaklar",
          front_desk: "Resepsiyon",
          other: "Başka bir şey",
        },
        titleLabel: "Neye ihtiyacınız var?",
        titleHint: "Birkaç kelime, en az 3 karakter.",
        detailsLabel: "Ayrıntılar",
        submit: "Talebi gönder",
        submitting: "Gönderiliyor",
        sent: "Gönderildi. Talep numaranız {number}.",
        listHeading: "Taleplerim",
        empty: {
          title: "Henüz talep yok",
          description:
            "İstedikleriniz, durumlarıyla birlikte burada listelenir.",
        },
        status: {
          new: "Alındı",
          in_progress: "Ele alınıyor",
          resolved: "Tamamlandı",
          cancelled: "İptal edildi",
        },
      },
      faults: {
        heading: "Sorun bildir",
        intro: "Odanızda ya da binada bozuk olan veya çalışmayan bir şey.",
        titleLabel: "Sorun ne?",
        titleHint: "Birkaç kelime, en az 3 karakter.",
        locationLabel: "Nerede?",
        locationHint: "Örneğin banyo ya da yatağın yanındaki pencere.",
        detailsLabel: "Ayrıntılar",
        submit: "Sorunu bildir",
        submitting: "Gönderiliyor",
        sent: "Bildirildi. Numarası {number}.",
        listHeading: "Bildirdiğim sorunlar",
        empty: {
          title: "Bildirilen sorun yok",
          description:
            "Bildirdiğiniz sorun, giderilene kadar burada listelenir.",
        },
        status: {
          new: "Alındı",
          in_progress: "İnceleniyor",
          waiting_for_parts: "Parça bekleniyor",
          done: "Giderildi",
          cancelled: "Kapatıldı",
          other: "İnceleniyor",
        },
      },
    },
    leave: {
      intro:
        "Başka bir yerde kalacağınız geceleri resepsiyona bildirin; devamsız yazılmayın. Yanıt burada görünür.",
      noNightsLeft: "Konaklamanızda izin isteyebileceğiniz gece kalmadı.",
      fromLabel: "İlk gece",
      toLabel: "Son gece",
      nights: "{count, plural, other {# gece}}",
      reasonLabel: "Neden",
      reasonHint: "Bir cümle yeterli.",
      submit: "Bu geceler için izin iste",
      submitting: "Gönderiliyor",
      sent: "Gönderildi. Resepsiyon yanıtı burada gösterecek.",
      listHeading: "Taleplerim",
      empty: {
        title: "Gece izni talebi yok",
        description: "İstediğiniz geceler, yanıtla birlikte burada listelenir.",
      },
      oneNight: "{date}",
      range: "{from} – {to}",
      askedOn: "{date} tarihinde istendi",
      answeredOn: "{date} tarihinde yanıtlandı",
      deskNote: "Resepsiyondan: {note}",
      status: {
        requested: "Resepsiyonun yanıtı bekleniyor",
        approved: "Onaylandı",
        declined: "Reddedildi",
        withdrawn: "Geri çekildi",
      },
      withdraw: "Geri çek",
      withdrawQuestion: "Bu talep geri çekilsin mi?",
      withdrawYes: "Evet, geri çek",
      withdrawKeep: "Kalsın",
      withdrawing: "Geri çekiliyor",
    },
    folio: {
      print: "Yazdır veya PDF olarak kaydet",
      printedOn: "{date} tarihinde yazdırıldı",
      statementHeading: "Hesap özeti",
      empty: {
        title: "Henüz hesap özeti yok",
        description:
          "Hesabınıza henüz bir kayıt işlenmedi. İşlendiğinde burada görünür.",
      },
      closed: "Bu hesap kapatıldı.",
      noLines: "Hesabınıza henüz bir kayıt işlenmedi.",
      balanceAfter: "Bakiye {amount}",
      line: {
        roomNight: "Oda gecesi",
        instalment: "{total} taksitin {number}. taksiti",
        charge: "Borç kaydı",
        payment: "Ödeme",
        paymentBy: "Ödeme, {method}",
        correction: "Düzeltme",
        other: "Kayıt",
        method: {
          cash: "nakit",
          card: "kart",
          bank_transfer: "havale",
          other: "diğer",
        },
      },
      schedule: {
        heading: "Ödeme planı",
        position: "{total} taksitin {number}. taksiti",
        dueOn: "Vade: {date}",
        paid: "Ödenen {amount}",
        outstanding: "Ödenecek {amount}",
        state: {
          paid: "Ödendi",
          overdue: "Gecikmiş",
          due: "Bugün vadesi geldi",
          upcoming: "Yaklaşan",
        },
      },
    },

    stayType: { guest: "Misafir", resident: "Sakin" },
    stayTypeStudent: "Öğrenci",
    stayStatus: {
      reserved: "Rezerve",
      in_house: "Konaklıyor",
      departed: "Ayrıldı",
      cancelled: "İptal edildi",
    },
    unitType: {
      room: "Oda",
      bed: "Yatak",
      apartment: "Daire",
      suite: "Suit",
    },
  },
  en: {
    productName: "Ranza",
    portalBadge: "Portal",
    skip: "Skip to content",
    languageLabel: "Language",
    mainNavigation: "Main navigation",
    collapse: "Collapse sidebar",
    expand: "Expand sidebar",
    account: "Account",
    signOut: "Sign out",
    signingOut: "Signing out",
    signOutFailed: "Could not sign out. Try again.",
    stay: "My stay",

    arrival: "Arrival",
    departure: "Departure",
    openEnded: "No end date",
    stayKind: "Stay type",
    serviceRoom: "Your room",
    serviceProperty: "Your property",
    serviceDates: "Arrival and departure",
    signInHelp:
      "No account, or your email isn't on it? Ask the front desk at your property.",
    forgotPassword: "Forgot password?",
    suspendedTitle: "Your account is suspended",
    suspendedSummary:
      "This account has been suspended, so your stay cannot be shown at the moment. If you think this is a mistake, ask the front desk.",
    forgotTitle: "Reset your password",
    forgotSummary:
      "Enter the email address you sign in with. If it belongs to an account, we will send a link to choose a new password.",
    forgotSubmit: "Send reset link",
    forgotSubmitting: "Sending…",
    forgotSent:
      "If an account exists for that address, a reset link is on its way. It works for {minutes} minutes. Check your spam folder if it does not arrive.",
    forgotUnavailable:
      "We can't send reset links right now. Try again shortly.",
    recoveryEmailMissing: "Enter your email address.",
    resetTitle: "Choose a new password",
    resetSummary:
      "Pick a password you have not used elsewhere. Signing in on other devices will end when you save it.",
    newPassword: "New password",
    confirmPassword: "Repeat the new password",
    resetSubmit: "Save new password",
    resetSubmitting: "Saving…",
    resetMismatch: "The two passwords are not the same.",
    resetTooShort: "Use at least {min} characters.",
    resetInvalidLink:
      "This link has expired or has already been used. Ask for a new one.",
    resetUnavailable: "We couldn't save the new password. Try again shortly.",
    requestNewLink: "Ask for a new link",
    resetDone: "Your password was changed. Sign in with the new one.",
    backToSignIn: "Back to sign in",
    notFoundTitle: "This page doesn't exist",
    notFoundBody: "Check the address, or go back to your stay.",
    goToStay: "Go to my stay",
    errorTitle: "Something went wrong",
    errorBody:
      "This page could not be shown. Try again; if it keeps happening, ask the front desk.",
    tryAgain: "Try again",
    signInMissing: "Enter your email and your password.",
    codeMissing: "Enter the code.",
    sleeps: "Sleeps {count}",

    noStayTitle: "You have no current stay",
    noStayDescription: "If you expected one, contact the property.",

    signInSummary: "Sign in to see your stay.",
    authSlogan: "Your stay, elevated.",
    authSubSlogan:
      "See your room, your property and your dates, wherever you are.",
    welcomeBack: "Welcome back",
    email: "Email",
    password: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    signIn: "Sign in",
    signingIn: "Signing in…",
    signInFailed: "That email and password did not match.",
    signInThrottled: "Too many attempts. Try again shortly.",
    signInUnavailable: "Signing in isn't working right now. Try again shortly.",
    challengeSummary:
      "Enter the code from your authenticator app, or one of your backup codes.",
    code: "Code",
    verify: "Verify",
    challengeFailed: "That code is not valid.",
    challengeExpired:
      "Too many codes were tried, or too much time passed. Sign in again to enter a new code.",

    invite: {
      pageTitle: "Open your portal",
      welcome: "Hello, {name}",
      summary:
        "{organization} has opened the portal for you. Create your own login to see your room, your dates and what you owe.",
      createAccount: "Create an account",
      haveAccount: "I already have an account",
      name: "Full name",
      emailHint: "Use the email address you gave the front desk.",
      emailMismatch:
        "That is not the address the front desk has for this invitation. Use the one you gave them, or ask the desk to update it.",
      passwordHint: "Choose a password only you know.",
      passwordTooShort: "That password is too short. Choose a longer one.",
      missing: "Enter your name, your email and a password.",
      accountExists:
        "An account with this address already exists. Sign in with it instead.",
      createSubmit: "Create account and continue",
      signInSubmit: "Sign in and continue",
      working: "Connecting…",
      twoFactor:
        "This account has a second sign-in step. Sign in on the sign-in page, then open this link again.",
      goSignIn: "Go to sign in",
      connectTitle: "Connect your account",
      connectSummary:
        "This link opens the stay of {name} at {organization}. You are signed in as {email}.",
      connect: "Connect my account",
      useAnother: "Use a different account",
      failed:
        "Something went wrong and nothing was changed. Try again; if it keeps happening, ask the front desk.",
      refused: {
        unknown: {
          title: "This link does not work",
          body: "It may have been typed or copied wrongly. Ask the front desk for a new one.",
        },
        expired: {
          title: "This link has expired",
          body: "Links only work for a limited time. Ask the front desk for a new one.",
        },
        revoked: {
          title: "This link was replaced",
          body: "The front desk made a newer link and this one no longer works. Use the newest link you were given, or ask the front desk.",
        },
        used: {
          title: "This link has already been used",
          body: "If that was you, sign in to see your stay. If not, ask the front desk for a new link.",
        },
        another_guest: {
          title: "This account is connected to someone else",
          body: "An account belongs to one person. Create an account with a different email, or ask the front desk.",
        },
      },
    },

    myStay: {
      bed: "Bed {name}",
      floor: "Floor {floor}",
      balance: "Balance",
      owed: "You owe",
      credit: "In your favour",
      settled: "Nothing owed",
      instalment: {
        heading: "Next instalment",
        position: "Instalment {number} of {total}",
        dueOn: "Due {date}",
        dueToday: "Due today",
        wasDueOn: "Was due {date}",
        overdueNote:
          "This instalment is overdue. Please speak to the front desk.",
        overdueAll:
          "{count, plural, one {# instalment is} other {# instalments are}} overdue, {amount} in all.",
      },
    },

    back: "Back to my stay",
    pages: {
      requests: "Requests",
      addons: "Add-ons",
      announcements: "Notices",
      leave: "Nights away",
      folio: "Statement",
    },
    failure: {
      invalid:
        "Something you entered is not accepted. Check the fields and try again.",
      unavailable:
        "This is not available for your stay right now. If you think it should be, ask the front desk.",
      too_many_open:
        "You already have as many open as can be waiting at once. Try again when the front desk has dealt with one.",
      nights:
        "Those nights cannot be asked for. A night cannot be in the past, before your stay or after it, or one already granted, and at most 31 can be asked for at once.",
      notice: "That notice is not one you can confirm.",
      not_waiting:
        "That request has already been answered, so it cannot be changed.",
      offer_unavailable:
        "That add-on is no longer on sale. Reload the page to see the current list.",
      order_state:
        "The front desk has already answered that request, so it cannot be withdrawn.",
      duplicate:
        "That request was already sent. Reload the page to see your requests.",
      signed_out: "You have been signed out. Sign in again to continue.",
      failed:
        "Something went wrong and nothing was changed. Try again; if it keeps happening, ask the front desk.",
    },
    quick: {
      heading: "What would you like to do?",
      askService: "Ask for a service",
      reportFault: "Report a problem",
      addons: "Ask for an add-on",
      announcements: "Notices",
      announcementsToConfirm:
        "{count, plural, one {# needs your confirmation} other {# need your confirmation}}",
      leave: "Ask for nights away",
      folio: "Statement of account",
    },
    info: {
      heading: "Wi-Fi and information",
      wifiName: "Wi-Fi network",
      wifiPassword: "Wi-Fi password",
      copy: "Copy",
      copied: "Copied",
      copyFailed: "Could not copy. Select the text and copy it by hand.",
      frontDesk: "Front desk",
      emergency: "Emergency",
      checkIn: "Check-in",
      houseRules: "House rules",
    },
    noticeBanner: {
      heading:
        "{count, plural, one {A notice needs your confirmation} other {# notices need your confirmation}}",
      read: "Read and confirm",
    },
    notices: {
      empty: {
        title: "No notices",
        description:
          "When the front desk has something to tell you, it will be here.",
      },
      urgent: "Urgent",
      important: "Important",
      publishedOn: "Published {date}",
      toConfirm: "Please confirm that you have read this.",
      confirm: "I have read this",
      confirming: "Saving",
      confirmedAt: "You confirmed on {moment}",
    },
    addons: {
      heading: "Available add-ons",
      intro:
        "Extras you can add to your stay. A request is charged to your account when the front desk accepts it; until then you can withdraw it at no cost.",
      quantity: "Quantity",
      note: "Note",
      total: "Total",
      request: "Request",
      sending: "Sending…",
      sent: "Your request has gone to the front desk.",
      withdraw: "Withdraw request",
      withdrawQuestion: "Withdraw this request?",
      withdrawing: "Withdrawing…",
      withdrawYes: "Yes, withdraw",
      withdrawNo: "Keep it",
      ordersHeading: "Your requests",
      empty: {
        title: "No requests yet",
        description:
          "When you ask for an add-on it appears here, and you can follow where it stands.",
      },
      line: "{quantity} × {title}",
      status: {
        requested: "Waiting for the front desk",
        approved: "Accepted and added to your account",
        fulfilled: "Done",
        declined: "The front desk could not accept it",
        cancelled: "Withdrawn",
      },
    },
    requests: {
      optional: "optional",
      number: "No. {number}",
      sentOn: "Sent {date}",
      finishedOn: "Finished {date}",
      updatedOn: "Updated {date}",
      services: {
        heading: "Ask for a service",
        intro:
          "Housekeeping, an amenity or anything else the front desk can do.",
        categoryLabel: "What is it about?",
        category: {
          housekeeping: "Housekeeping",
          maintenance: "Repairs",
          amenities: "Amenities",
          front_desk: "Front desk",
          other: "Something else",
        },
        titleLabel: "What do you need?",
        titleHint: "A few words, at least 3.",
        detailsLabel: "Details",
        submit: "Send request",
        submitting: "Sending",
        sent: "Sent. Your request is number {number}.",
        listHeading: "Your requests",
        empty: {
          title: "No requests yet",
          description:
            "What you ask for will be listed here with how it stands.",
        },
        status: {
          new: "Received",
          in_progress: "In progress",
          resolved: "Done",
          cancelled: "Cancelled",
        },
      },
      faults: {
        heading: "Report a problem",
        intro: "Something broken or not working in your room or the building.",
        titleLabel: "What is wrong?",
        titleHint: "A few words, at least 3.",
        locationLabel: "Where is it?",
        locationHint: "For example the bathroom, or the window by the bed.",
        detailsLabel: "Details",
        submit: "Report problem",
        submitting: "Sending",
        sent: "Reported. It is number {number}.",
        listHeading: "Problems you reported",
        empty: {
          title: "Nothing reported",
          description:
            "A problem you report will be listed here until it is fixed.",
        },
        status: {
          new: "Received",
          in_progress: "Being looked at",
          waiting_for_parts: "Waiting for parts",
          done: "Fixed",
          cancelled: "Closed",
          other: "Being looked at",
        },
      },
    },
    leave: {
      intro:
        "Tell the front desk when you will sleep somewhere else, so you are not marked absent. They will answer here.",
      noNightsLeft: "There are no nights left in your stay to ask for.",
      fromLabel: "First night away",
      toLabel: "Last night away",
      nights: "{count, plural, one {# night} other {# nights}}",
      reasonLabel: "Reason",
      reasonHint: "A sentence is enough.",
      submit: "Ask for these nights",
      submitting: "Sending",
      sent: "Sent. The front desk will answer here.",
      listHeading: "Your requests",
      empty: {
        title: "No requests for nights away",
        description: "Nights you ask for will be listed here with the answer.",
      },
      oneNight: "{date}",
      range: "{from} to {to}",
      askedOn: "Asked {date}",
      answeredOn: "Answered {date}",
      deskNote: "From the front desk: {note}",
      status: {
        requested: "Waiting for the front desk",
        approved: "Approved",
        declined: "Declined",
        withdrawn: "Withdrawn",
      },
      withdraw: "Withdraw",
      withdrawQuestion: "Withdraw this request?",
      withdrawYes: "Yes, withdraw",
      withdrawKeep: "Keep it",
      withdrawing: "Withdrawing",
    },
    folio: {
      print: "Print or save as PDF",
      printedOn: "Printed {date}",
      statementHeading: "Statement",
      empty: {
        title: "No statement yet",
        description:
          "Nothing has been posted to your account. It will appear here when something is.",
      },
      closed: "This account is closed.",
      noLines: "Nothing has been posted to your account yet.",
      balanceAfter: "Balance {amount}",
      line: {
        roomNight: "Room night",
        instalment: "Instalment {number} of {total}",
        charge: "Charge",
        payment: "Payment",
        paymentBy: "Payment, {method}",
        correction: "Correction",
        other: "Entry",
        method: {
          cash: "cash",
          card: "card",
          bank_transfer: "bank transfer",
          other: "other",
        },
      },
      schedule: {
        heading: "Payment plan",
        position: "Instalment {number} of {total}",
        dueOn: "Due {date}",
        paid: "Paid {amount}",
        outstanding: "{amount} still to pay",
        state: {
          paid: "Paid",
          overdue: "Overdue",
          due: "Due today",
          upcoming: "Coming up",
        },
      },
    },

    stayType: { guest: "Guest", resident: "Resident" },
    stayTypeStudent: "Student",
    stayStatus: {
      reserved: "Reserved",
      in_house: "Staying now",
      departed: "Departed",
      cancelled: "Cancelled",
    },
    unitType: {
      room: "Room",
      bed: "Bed",
      apartment: "Apartment",
      suite: "Suite",
    },
  },
  ar: {
    productName: "Ranza",
    portalBadge: "البوابة",
    skip: "تخطَّ إلى المحتوى",
    languageLabel: "اللغة",
    mainNavigation: "التنقل الرئيسي",
    collapse: "طي القائمة",
    expand: "توسيع القائمة",
    account: "الحساب",
    signOut: "تسجيل الخروج",
    signingOut: "جارٍ تسجيل الخروج",
    signOutFailed: "تعذّر تسجيل الخروج. حاول مرة أخرى.",
    stay: "إقامتي",

    arrival: "الوصول",
    departure: "المغادرة",
    openEnded: "بلا تاريخ انتهاء",
    stayKind: "نوع الإقامة",
    serviceRoom: "غرفتك",
    serviceProperty: "منشأتك",
    serviceDates: "الوصول والمغادرة",
    signInHelp:
      "ليس لديك حساب أو بريدك غير مسجّل فيه؟ اطلب المساعدة من مكتب الاستقبال في منشأتك.",
    forgotPassword: "نسيت كلمة المرور؟",
    suspendedTitle: "حسابك معلّق",
    suspendedSummary:
      "عُلّق هذا الحساب، لذا لا يمكن عرض إقامتك حاليًا. إن كنت تظن أن هذا خطأ، فاسأل الاستقبال.",
    forgotTitle: "إعادة تعيين كلمة المرور",
    forgotSummary:
      "أدخل البريد الإلكتروني الذي تسجّل به الدخول. إذا كان مرتبطًا بحساب، سنرسل إليك رابطًا لاختيار كلمة مرور جديدة.",
    forgotSubmit: "إرسال رابط إعادة التعيين",
    forgotSubmitting: "جارٍ الإرسال…",
    forgotSent:
      "إذا كان هناك حساب بهذا البريد، فرابط إعادة التعيين في طريقه إليك. يعمل الرابط لمدة {minutes} دقيقة. تحقّق من مجلد الرسائل غير المرغوب فيها إن لم يصل.",
    forgotUnavailable:
      "لا يمكننا إرسال روابط إعادة التعيين الآن. حاول مرة أخرى بعد قليل.",
    recoveryEmailMissing: "أدخل بريدك الإلكتروني.",
    resetTitle: "اختر كلمة مرور جديدة",
    resetSummary:
      "اختر كلمة مرور لم تستخدمها في مكان آخر. ستنتهي جلسات تسجيل الدخول على الأجهزة الأخرى عند الحفظ.",
    newPassword: "كلمة المرور الجديدة",
    confirmPassword: "أعد كتابة كلمة المرور الجديدة",
    resetSubmit: "حفظ كلمة المرور الجديدة",
    resetSubmitting: "جارٍ الحفظ…",
    resetMismatch: "كلمتا المرور غير متطابقتين.",
    resetTooShort: "استخدم {min} أحرف على الأقل.",
    resetInvalidLink:
      "انتهت صلاحية هذا الرابط أو سبق استخدامه. اطلب رابطًا جديدًا.",
    resetUnavailable: "تعذّر حفظ كلمة المرور الجديدة. حاول مرة أخرى بعد قليل.",
    requestNewLink: "اطلب رابطًا جديدًا",
    resetDone: "تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.",
    backToSignIn: "العودة إلى تسجيل الدخول",
    notFoundTitle: "هذه الصفحة غير موجودة",
    notFoundBody: "تحقق من العنوان أو عد إلى إقامتك.",
    goToStay: "اذهب إلى إقامتي",
    errorTitle: "حدث خطأ ما",
    errorBody:
      "تعذّر عرض هذه الصفحة. حاول مرة أخرى؛ وإن استمرت المشكلة فاسأل مكتب الاستقبال.",
    tryAgain: "حاول مرة أخرى",
    signInMissing: "أدخل بريدك الإلكتروني وكلمة المرور.",
    codeMissing: "أدخل الرمز.",
    // Arabic agrees with the number in six categories, which is the whole
    // reason this is ICU and not a label with a digit appended to it.
    sleeps:
      "{count, plural, one {تتسع لشخص واحد} two {تتسع لشخصين} few {تتسع لـ # أشخاص} many {تتسع لـ # شخصًا} other {تتسع لـ # شخص}}",

    noStayTitle: "لا توجد إقامة حالية",
    noStayDescription: "إذا كنت تتوقع إقامة، فتواصل مع المنشأة.",

    signInSummary: "سجّل الدخول لعرض إقامتك.",
    authSlogan: "إقامتك بكل راحة واطمئنان.",
    authSubSlogan: "اطّلع على غرفتك ومنشأتك وتواريخ إقامتك أينما كنت.",
    welcomeBack: "مرحبًا بك من جديد",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    showPassword: "إظهار كلمة المرور",
    hidePassword: "إخفاء كلمة المرور",
    signIn: "تسجيل الدخول",
    signingIn: "جارٍ تسجيل الدخول…",
    signInFailed: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    signInThrottled: "محاولات كثيرة جدًا. حاول مرة أخرى بعد قليل.",
    signInUnavailable: "تسجيل الدخول لا يعمل الآن. حاول مرة أخرى بعد قليل.",
    challengeSummary:
      "أدخل الرمز من تطبيق المصادقة، أو أحد رموز النسخ الاحتياطي.",
    code: "الرمز",
    verify: "تحقّق",
    challengeFailed: "هذا الرمز غير صالح.",
    challengeExpired:
      "جُرّبت رموز كثيرة جدًا أو انتهت المهلة. سجّل الدخول مرة أخرى لإدخال رمز جديد.",

    invite: {
      pageTitle: "افتح بوابتك",
      welcome: "مرحبًا {name}",
      summary:
        "فتح {organization} البوابة من أجلك. أنشئ حسابك الخاص لترى غرفتك وتواريخ إقامتك والمبلغ المستحق عليك.",
      createAccount: "إنشاء حساب",
      haveAccount: "لدي حساب بالفعل",
      name: "الاسم الكامل",
      emailHint: "استخدم عنوان البريد الإلكتروني الذي أعطيته للاستقبال.",
      emailMismatch:
        "هذا ليس العنوان المسجّل لدى الاستقبال لهذه الدعوة. استخدم العنوان الذي أعطيته لهم، أو اطلب من الاستقبال تحديثه.",
      passwordHint: "اختر كلمة مرور لا يعرفها غيرك.",
      passwordTooShort: "كلمة المرور قصيرة جدًا. اختر كلمة أطول.",
      missing: "أدخل اسمك وبريدك الإلكتروني وكلمة المرور.",
      accountExists: "يوجد حساب بهذا العنوان بالفعل. سجّل الدخول بنفس العنوان.",
      createSubmit: "أنشئ الحساب وتابع",
      signInSubmit: "سجّل الدخول وتابع",
      working: "جارٍ الربط…",
      twoFactor:
        "لهذا الحساب خطوة تحقق ثانية. سجّل الدخول من صفحة تسجيل الدخول ثم افتح هذا الرابط مرة أخرى.",
      goSignIn: "اذهب إلى تسجيل الدخول",
      connectTitle: "اربط حسابك",
      connectSummary:
        "يفتح هذا الرابط إقامة {name} لدى {organization}. أنت مسجّل الدخول بالبريد {email}.",
      connect: "اربط حسابي",
      useAnother: "استخدم حسابًا آخر",
      failed:
        "حدث خطأ ولم يتغيّر شيء. حاول مرة أخرى، وإن استمر فاسأل الاستقبال.",
      refused: {
        unknown: {
          title: "هذا الرابط لا يعمل",
          body: "ربما كُتب أو نُسخ بشكل خاطئ. اطلب من الاستقبال رابطًا جديدًا.",
        },
        expired: {
          title: "انتهت صلاحية هذا الرابط",
          body: "الروابط صالحة لمدة محدودة. اطلب من الاستقبال رابطًا جديدًا.",
        },
        revoked: {
          title: "استُبدل هذا الرابط برابط أحدث",
          body: "أنشأ الاستقبال رابطًا أحدث ولم يعد هذا الرابط يعمل. استخدم آخر رابط وصلك أو اطلبه من الاستقبال.",
        },
        used: {
          title: "استُخدم هذا الرابط من قبل",
          body: "إن كنت أنت فسجّل الدخول لترى إقامتك. وإن لم تكن فاطلب رابطًا جديدًا من الاستقبال.",
        },
        another_guest: {
          title: "هذا الحساب مرتبط بشخص آخر",
          body: "الحساب الواحد لشخص واحد. أنشئ حسابًا ببريد إلكتروني آخر أو اسأل الاستقبال.",
        },
      },
    },

    myStay: {
      bed: "السرير {name}",
      floor: "الطابق {floor}",
      balance: "الرصيد",
      owed: "المبلغ المستحق عليك",
      credit: "رصيد لصالحك",
      settled: "لا شيء مستحق",
      instalment: {
        heading: "القسط التالي",
        position: "القسط {number} من {total}",
        dueOn: "يستحق في {date}",
        dueToday: "يستحق اليوم",
        wasDueOn: "كان مستحقًا في {date}",
        overdueNote: "تأخّر سداد هذا القسط. يُرجى مراجعة مكتب الاستقبال.",
        overdueAll:
          "{count, plural, one {قسط واحد متأخر} two {قسطان متأخران} few {# أقساط متأخرة} many {# قسطًا متأخرًا} other {# قسط متأخر}}، بإجمالي {amount}.",
      },
    },

    back: "العودة إلى إقامتي",
    pages: {
      requests: "الطلبات",
      addons: "خدمات إضافية",
      announcements: "الإشعارات",
      leave: "ليالي الغياب",
      folio: "كشف الحساب",
    },
    failure: {
      invalid: "أحد ما أدخلتَه غير مقبول. راجع الحقول وحاول مرة أخرى.",
      unavailable:
        "هذا غير متاح لإقامتك الآن. إن كنت ترى أنه ينبغي أن يكون متاحًا فاسأل مكتب الاستقبال.",
      too_many_open:
        "لديك بالفعل أقصى عدد من الطلبات المفتوحة في وقت واحد. حاول مرة أخرى بعد أن ينجز مكتب الاستقبال أحدها.",
      nights:
        "لا يمكن طلب هذه الليالي. لا يجوز أن تكون ليلة ماضية أو قبل إقامتك أو بعدها أو سبق منحها، وأقصى ما يُطلب في المرة الواحدة 31 ليلة.",
      notice: "لا يمكنك تأكيد هذا الإشعار.",
      not_waiting: "تمّت الإجابة عن هذا الطلب بالفعل، لذا لا يمكن تغييره.",
      offer_unavailable:
        "لم تعد هذه الخدمة الإضافية متاحة للبيع. أعد تحميل الصفحة لرؤية القائمة الحالية.",
      order_state: "أجاب مكتب الاستقبال عن هذا الطلب بالفعل، لذا لا يمكن سحبه.",
      duplicate: "تم إرسال هذا الطلب بالفعل. أعد تحميل الصفحة لرؤية طلباتك.",
      signed_out: "تم تسجيل خروجك. سجّل الدخول مرة أخرى للمتابعة.",
      failed:
        "حدث خطأ ولم يتغير أي شيء. حاول مرة أخرى، وإن تكرر ذلك فاسأل مكتب الاستقبال.",
    },
    quick: {
      heading: "ماذا تريد أن تفعل؟",
      askService: "اطلب خدمة",
      reportFault: "أبلغ عن مشكلة",
      addons: "اطلب خدمة إضافية",
      announcements: "الإشعارات",
      announcementsToConfirm:
        "{count, plural, one {إشعار واحد ينتظر تأكيدك} two {إشعاران ينتظران تأكيدك} few {# إشعارات تنتظر تأكيدك} many {# إشعارًا ينتظر تأكيدك} other {# إشعار ينتظر تأكيدك}}",
      leave: "اطلب ليالي غياب",
      folio: "كشف الحساب",
    },
    info: {
      heading: "الواي فاي والمعلومات",
      wifiName: "شبكة الواي فاي",
      wifiPassword: "كلمة مرور الواي فاي",
      copy: "نسخ",
      copied: "تم النسخ",
      copyFailed: "تعذّر النسخ. حدّد النص وانسخه يدويًا.",
      frontDesk: "مكتب الاستقبال",
      emergency: "الطوارئ",
      checkIn: "الوصول",
      houseRules: "قواعد السكن",
    },
    noticeBanner: {
      heading:
        "{count, plural, one {إشعار واحد ينتظر تأكيدك} two {إشعاران ينتظران تأكيدك} few {# إشعارات تنتظر تأكيدك} many {# إشعارًا ينتظر تأكيدك} other {# إشعار ينتظر تأكيدك}}",
      read: "اقرأ وأكّد",
    },
    notices: {
      empty: {
        title: "لا توجد إشعارات",
        description: "عندما يكون لدى مكتب الاستقبال ما يخبرك به سيظهر هنا.",
      },
      urgent: "عاجل",
      important: "مهم",
      publishedOn: "نُشر في {date}",
      toConfirm: "يُرجى تأكيد أنك قرأت هذا.",
      confirm: "قرأت هذا",
      confirming: "جارٍ الحفظ",
      confirmedAt: "أكّدتَ في {moment}",
    },
    addons: {
      heading: "الخدمات المتاحة",
      intro:
        "خدمات يمكنك إضافتها إلى إقامتك. تُضاف إلى حسابك عندما يقبل مكتب الاستقبال طلبك، وحتى ذلك الحين يمكنك سحبه دون أي تكلفة.",
      quantity: "الكمية",
      note: "ملاحظة",
      total: "الإجمالي",
      request: "اطلب",
      sending: "جارٍ الإرسال…",
      sent: "تم إرسال طلبك إلى مكتب الاستقبال.",
      withdraw: "سحب الطلب",
      withdrawQuestion: "هل تريد سحب هذا الطلب؟",
      withdrawing: "جارٍ السحب…",
      withdrawYes: "نعم، اسحبه",
      withdrawNo: "إبقاؤه",
      ordersHeading: "طلباتك",
      empty: {
        title: "لا توجد طلبات بعد",
        description: "عندما تطلب خدمة إضافية ستظهر هنا ويمكنك متابعة حالتها.",
      },
      line: "{quantity} × {title}",
      status: {
        requested: "بانتظار مكتب الاستقبال",
        approved: "تم القبول وأُضيفت إلى حسابك",
        fulfilled: "تم التنفيذ",
        declined: "تعذّر على مكتب الاستقبال قبولها",
        cancelled: "تم سحبها",
      },
    },
    requests: {
      optional: "اختياري",
      number: "رقم {number}",
      sentOn: "أُرسل في {date}",
      finishedOn: "اكتمل في {date}",
      updatedOn: "تحدّث في {date}",
      services: {
        heading: "اطلب خدمة",
        intro: "تنظيف أو مرفق أو أي شيء آخر يستطيع مكتب الاستقبال تنفيذه.",
        categoryLabel: "بخصوص ماذا؟",
        category: {
          housekeeping: "التنظيف",
          maintenance: "الإصلاحات",
          amenities: "المرافق",
          front_desk: "مكتب الاستقبال",
          other: "شيء آخر",
        },
        titleLabel: "ماذا تحتاج؟",
        titleHint: "بضع كلمات، 3 أحرف على الأقل.",
        detailsLabel: "التفاصيل",
        submit: "أرسل الطلب",
        submitting: "جارٍ الإرسال",
        sent: "تم الإرسال. رقم طلبك {number}.",
        listHeading: "طلباتي",
        empty: {
          title: "لا توجد طلبات بعد",
          description: "ما تطلبه سيُدرج هنا مع حالته.",
        },
        status: {
          new: "تم الاستلام",
          in_progress: "قيد التنفيذ",
          resolved: "اكتمل",
          cancelled: "أُلغي",
        },
      },
      faults: {
        heading: "أبلغ عن مشكلة",
        intro: "شيء مكسور أو لا يعمل في غرفتك أو في المبنى.",
        titleLabel: "ما المشكلة؟",
        titleHint: "بضع كلمات، 3 أحرف على الأقل.",
        locationLabel: "أين هي؟",
        locationHint: "مثلًا الحمّام أو النافذة بجانب السرير.",
        detailsLabel: "التفاصيل",
        submit: "أبلغ عن المشكلة",
        submitting: "جارٍ الإرسال",
        sent: "تم الإبلاغ. رقم البلاغ {number}.",
        listHeading: "المشكلات التي أبلغت عنها",
        empty: {
          title: "لا توجد بلاغات",
          description: "المشكلة التي تبلّغ عنها ستُدرج هنا إلى أن تُصلَح.",
        },
        status: {
          new: "تم الاستلام",
          in_progress: "قيد المعاينة",
          waiting_for_parts: "بانتظار قطع الغيار",
          done: "تم الإصلاح",
          cancelled: "أُغلق",
          other: "قيد المعاينة",
        },
      },
    },
    leave: {
      intro:
        "أخبر مكتب الاستقبال بالليالي التي ستقضيها في مكان آخر حتى لا تُسجَّل غائبًا. سيظهر الرد هنا.",
      noNightsLeft: "لم تبقَ ليالٍ في إقامتك يمكنك طلبها.",
      fromLabel: "أول ليلة",
      toLabel: "آخر ليلة",
      nights:
        "{count, plural, one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}}",
      reasonLabel: "السبب",
      reasonHint: "جملة واحدة تكفي.",
      submit: "اطلب هذه الليالي",
      submitting: "جارٍ الإرسال",
      sent: "تم الإرسال. سيرد مكتب الاستقبال هنا.",
      listHeading: "طلباتي",
      empty: {
        title: "لا توجد طلبات غياب",
        description: "الليالي التي تطلبها ستُدرج هنا مع الرد.",
      },
      oneNight: "{date}",
      range: "من {from} إلى {to}",
      askedOn: "طُلب في {date}",
      answeredOn: "أُجيب في {date}",
      deskNote: "من مكتب الاستقبال: {note}",
      status: {
        requested: "بانتظار مكتب الاستقبال",
        approved: "تمت الموافقة",
        declined: "تم الرفض",
        withdrawn: "تم السحب",
      },
      withdraw: "سحب الطلب",
      withdrawQuestion: "هل تريد سحب هذا الطلب؟",
      withdrawYes: "نعم، اسحبه",
      withdrawKeep: "أبقِه",
      withdrawing: "جارٍ السحب",
    },
    folio: {
      print: "اطبع أو احفظ بصيغة PDF",
      printedOn: "طُبع في {date}",
      statementHeading: "كشف الحساب",
      empty: {
        title: "لا يوجد كشف حساب بعد",
        description: "لم يُسجَّل أي شيء على حسابك. سيظهر هنا عند تسجيل شيء.",
      },
      closed: "هذا الحساب مغلق.",
      noLines: "لم يُسجَّل أي شيء على حسابك بعد.",
      balanceAfter: "الرصيد {amount}",
      line: {
        roomNight: "ليلة في الغرفة",
        instalment: "القسط {number} من {total}",
        charge: "رسوم",
        payment: "دفعة",
        paymentBy: "دفعة، {method}",
        correction: "تصحيح",
        other: "قيد",
        method: {
          cash: "نقدًا",
          card: "بالبطاقة",
          bank_transfer: "تحويل مصرفي",
          other: "أخرى",
        },
      },
      schedule: {
        heading: "خطة السداد",
        position: "القسط {number} من {total}",
        dueOn: "يستحق في {date}",
        paid: "المدفوع {amount}",
        outstanding: "المتبقي {amount}",
        state: {
          paid: "مدفوع",
          overdue: "متأخر",
          due: "يستحق اليوم",
          upcoming: "قادم",
        },
      },
    },

    stayType: { guest: "ضيف", resident: "مقيم" },
    stayTypeStudent: "طالب",
    stayStatus: {
      reserved: "محجوزة",
      in_house: "قيد الإقامة",
      departed: "منتهية",
      cancelled: "ملغاة",
    },
    unitType: {
      room: "غرفة",
      bed: "سرير",
      apartment: "شقة",
      suite: "جناح",
    },
  },
};
