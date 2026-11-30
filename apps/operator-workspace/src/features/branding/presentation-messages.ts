import type { SupportedLocale } from "@ranza/i18n";

/**
 * Copy for the white-label sections of the Branding screen (ADR 0081), in all
 * three languages: the brand's name, typography, terminology and mail
 * identity; custom domains and the DNS record that proves one; and a
 * Property's own brand.
 *
 * Typed from the English, so a key missing in Turkish or Arabic is a type
 * error rather than English quietly appearing on an Arabic page.
 */
const en = {
  identity: {
    title: "Name, typography and wording",
    hint: "How your brand is named and set in type across the Guest Portal, receipts and mail. These change presentation only; they never change what anybody may do.",
    brandName: "Brand name",
    brandNameHint:
      "Shown in the Portal header and on receipts. Leave empty to use the product's name.",
    typography: "Typography",
    typographyHint:
      "One of four bundled typefaces. Nothing is loaded from another site.",
    presets: {
      geist: "Geist",
      inter: "Inter",
      ibm_plex: "IBM Plex",
      editorial_serif: "Editorial serif",
    },
    previewHeading: "Welcome to {name}",
    previewBody: "Your stay, your bill and your requests, in one place.",
    previewFallbackName: "Your brand",
    sender: "Mail sender",
    senderHint:
      "Who guest mail comes from. The address is used only once its domain is verified below; until then mail goes out from the platform's address.",
    senderName: "Sender name",
    senderAddress: "Sender address",
    senderVerified: "Verified: mail is sent from this address.",
    senderPending:
      "Not verified yet: the domain of this address has to be added and proved below.",
    terminology: "Wording",
    terminologyHint:
      "Rename four words for your guests. Leave a field empty to keep the product's word.",
    labels: {
      guest_label: "Guest",
      unit_label: "Unit",
      property_label: "Property",
      folio_label: "Folio",
    },
    languages: { tr: "Türkçe", en: "English", ar: "العربية" },
    save: "Save changes",
    saving: "Saving…",
    saved: "Saved.",
    refused: "You do not have permission to change the brand.",
    failed:
      "That did not work and nothing was changed. The fault has been recorded. Try again in a moment.",
    invalid: {
      brandName: "The brand name must be 2 to 80 characters without markup.",
      typography: "Choose one of the four typefaces.",
      terminology:
        "A word must be at most 40 characters of plain text, in Turkish, English or Arabic.",
      emailSender:
        "Check the sender: the name is plain text and the address is one address.",
    },
  },
  domains: {
    title: "Custom domains",
    hint: "Serve the Guest Portal from your own address. A domain starts working only after you prove you control it with a DNS record.",
    hostname: "Domain",
    hostnameHint: "For example stay.example.com",
    add: "Add domain",
    adding: "Adding…",
    empty: "No custom domains yet.",
    status: {
      pending_dns: "Waiting for DNS",
      verified: "Verified",
      disabled: "Disabled",
    },
    columns: { hostname: "Domain", status: "Status", actions: "Actions" },
    recordTitle: "Add this DNS record",
    recordType: "Type TXT",
    recordName: "Name",
    recordValue: "Value",
    copy: "Copy",
    copyField: "Copy {field}",
    copied: "Copied.",
    verify: "Verify",
    verifying: "Looking up DNS…",
    disable: "Disable",
    disableFor: "Disable {hostname}",
    verifyFor: "Verify {hostname}",
    added: "Domain added. Publish the DNS record, then verify.",
    verified: "Verified. This domain now serves your brand.",
    notFound:
      "The record is not there yet, or does not carry the value above. DNS can take a few minutes to spread.",
    disabled: "Disabled. The domain no longer serves your brand.",
    taken: "Another Organization has already proved this domain.",
    dnsUnavailable:
      "DNS could not be reached just now. The fault has been recorded. Try again in a moment.",
    invalid: "That is not a domain name. Use a name like stay.example.com.",
    refused: "You do not have permission to manage domains.",
    failed:
      "That did not work and nothing was changed. The fault has been recorded. Try again in a moment.",
  },
  overrides: {
    title: "Brand by Property",
    hint: "A Property can carry its own name, accent colour and typeface. Anything left empty follows the Organization's brand.",
    property: "Property",
    brandName: "Name",
    accent: "Accent colour",
    typography: "Typography",
    inherit: "Follow the Organization",
    save: "Save",
    saveFor: "Save {property}",
    saved: "Saved.",
    empty: "There are no Properties to brand.",
    refused: "You do not have permission to change this Property's brand.",
    invalid:
      "Check the name (2 to 80 characters) and the colour (like #116b4f).",
    failed:
      "That did not work and nothing was changed. The fault has been recorded. Try again in a moment.",
  },
};

export type BrandingPresentationMessages = typeof en;

const tr: BrandingPresentationMessages = {
  identity: {
    title: "Ad, yazı tipi ve ifadeler",
    hint: "Markanızın Misafir Portalı, makbuzlar ve e-postalarda nasıl adlandırıldığını ve dizildiğini belirler. Yalnızca görünümü değiştirir; kimsenin neyi yapabileceğini asla değiştirmez.",
    brandName: "Marka adı",
    brandNameHint:
      "Portal başlığında ve makbuzlarda görünür. Ürünün adını kullanmak için boş bırakın.",
    typography: "Yazı tipi",
    typographyHint:
      "Dört hazır yazı tipinden biri. Başka bir siteden hiçbir şey yüklenmez.",
    presets: {
      geist: "Geist",
      inter: "Inter",
      ibm_plex: "IBM Plex",
      editorial_serif: "Editoryal serif",
    },
    previewHeading: "{name} markasına hoş geldiniz",
    previewBody: "Konaklamanız, hesabınız ve talepleriniz tek yerde.",
    previewFallbackName: "Markanız",
    sender: "E-posta göndereni",
    senderHint:
      "Misafir e-postalarının kimden geldiği. Adres, alan adı aşağıda doğrulanana kadar kullanılmaz; o zamana kadar e-postalar platformun adresinden gider.",
    senderName: "Gönderen adı",
    senderAddress: "Gönderen adresi",
    senderVerified: "Doğrulandı: e-postalar bu adresten gönderilir.",
    senderPending:
      "Henüz doğrulanmadı: bu adresin alan adı aşağıdan eklenip doğrulanmalı.",
    terminology: "İfadeler",
    terminologyHint:
      "Misafirleriniz için dört sözcüğü yeniden adlandırın. Ürünün sözcüğünü korumak için alanı boş bırakın.",
    labels: {
      guest_label: "Misafir",
      unit_label: "Birim",
      property_label: "Tesis",
      folio_label: "Folyo",
    },
    languages: { tr: "Türkçe", en: "English", ar: "العربية" },
    save: "Değişiklikleri kaydet",
    saving: "Kaydediliyor…",
    saved: "Kaydedildi.",
    refused: "Markayı değiştirme yetkiniz yok.",
    failed:
      "Bu işlem olmadı ve hiçbir şey değişmedi. Hata kaydedildi. Birazdan tekrar deneyin.",
    invalid: {
      brandName: "Marka adı, işaretleme içermeyen 2 ile 80 karakter olmalı.",
      typography: "Dört yazı tipinden birini seçin.",
      terminology:
        "Bir sözcük, Türkçe, İngilizce veya Arapça en fazla 40 karakterlik düz metin olmalı.",
      emailSender:
        "Göndereni kontrol edin: ad düz metindir, adres tek bir adrestir.",
    },
  },
  domains: {
    title: "Özel alan adları",
    hint: "Misafir Portalı'nı kendi adresinizden sunun. Alan adı, kontrolünüzde olduğunu bir DNS kaydıyla kanıtlayana kadar çalışmaz.",
    hostname: "Alan adı",
    hostnameHint: "Örneğin stay.example.com",
    add: "Alan adı ekle",
    adding: "Ekleniyor…",
    empty: "Henüz özel alan adı yok.",
    status: {
      pending_dns: "DNS bekleniyor",
      verified: "Doğrulandı",
      disabled: "Devre dışı",
    },
    columns: { hostname: "Alan adı", status: "Durum", actions: "İşlemler" },
    recordTitle: "Bu DNS kaydını ekleyin",
    recordType: "TXT türü",
    recordName: "Ad",
    recordValue: "Değer",
    copy: "Kopyala",
    copyField: "{field} değerini kopyala",
    copied: "Kopyalandı.",
    verify: "Doğrula",
    verifying: "DNS sorgulanıyor…",
    disable: "Devre dışı bırak",
    disableFor: "{hostname} alan adını devre dışı bırak",
    verifyFor: "{hostname} alan adını doğrula",
    added: "Alan adı eklendi. DNS kaydını yayınlayın, sonra doğrulayın.",
    verified: "Doğrulandı. Bu alan adı artık markanızı sunuyor.",
    notFound:
      "Kayıt henüz yok ya da yukarıdaki değeri taşımıyor. DNS'in yayılması birkaç dakika sürebilir.",
    disabled: "Devre dışı bırakıldı. Alan adı artık markanızı sunmuyor.",
    taken: "Bu alan adını başka bir Kuruluş zaten doğruladı.",
    dnsUnavailable:
      "DNS'e şu an ulaşılamadı. Hata kaydedildi. Birazdan tekrar deneyin.",
    invalid: "Bu bir alan adı değil. stay.example.com gibi bir ad kullanın.",
    refused: "Alan adlarını yönetme yetkiniz yok.",
    failed:
      "Bu işlem olmadı ve hiçbir şey değişmedi. Hata kaydedildi. Birazdan tekrar deneyin.",
  },
  overrides: {
    title: "Tesise göre marka",
    hint: "Bir Tesis kendi adını, vurgu rengini ve yazı tipini taşıyabilir. Boş bırakılan her şey Kuruluşun markasını izler.",
    property: "Tesis",
    brandName: "Ad",
    accent: "Vurgu rengi",
    typography: "Yazı tipi",
    inherit: "Kuruluşu izle",
    save: "Kaydet",
    saveFor: "{property} kaydet",
    saved: "Kaydedildi.",
    empty: "Markalanacak Tesis yok.",
    refused: "Bu Tesisin markasını değiştirme yetkiniz yok.",
    invalid: "Adı (2 ile 80 karakter) ve rengi (#116b4f gibi) kontrol edin.",
    failed:
      "Bu işlem olmadı ve hiçbir şey değişmedi. Hata kaydedildi. Birazdan tekrar deneyin.",
  },
};

const ar: BrandingPresentationMessages = {
  identity: {
    title: "الاسم والخط والصياغة",
    hint: "يحدد كيف تُسمّى علامتك وتُنسَّق في بوابة الضيف والإيصالات والبريد. يغيّر العرض فقط، ولا يغيّر أبدًا ما يحق لأي شخص فعله.",
    brandName: "اسم العلامة",
    brandNameHint:
      "يظهر في ترويسة البوابة وعلى الإيصالات. اتركه فارغًا لاستخدام اسم المنتج.",
    typography: "الخط",
    typographyHint: "أحد أربعة خطوط مضمّنة. لا يُحمَّل شيء من موقع آخر.",
    presets: {
      geist: "Geist",
      inter: "Inter",
      ibm_plex: "IBM Plex",
      editorial_serif: "خط تحريري بتذييل",
    },
    previewHeading: "مرحبًا بك في {name}",
    previewBody: "إقامتك وفاتورتك وطلباتك في مكان واحد.",
    previewFallbackName: "علامتك",
    sender: "مرسل البريد",
    senderHint:
      "من أين يصل بريد الضيوف. لا يُستخدم العنوان إلا بعد التحقق من نطاقه أدناه، وحتى ذلك الحين يُرسل البريد من عنوان المنصة.",
    senderName: "اسم المرسل",
    senderAddress: "عنوان المرسل",
    senderVerified: "تم التحقق: يُرسل البريد من هذا العنوان.",
    senderPending:
      "لم يتم التحقق بعد: يجب إضافة نطاق هذا العنوان وإثباته أدناه.",
    terminology: "الصياغة",
    terminologyHint:
      "أعد تسمية أربع كلمات لضيوفك. اترك الحقل فارغًا للإبقاء على كلمة المنتج.",
    labels: {
      guest_label: "الضيف",
      unit_label: "الوحدة",
      property_label: "المنشأة",
      folio_label: "الفوليو",
    },
    languages: { tr: "Türkçe", en: "English", ar: "العربية" },
    save: "حفظ التغييرات",
    saving: "جارٍ الحفظ…",
    saved: "تم الحفظ.",
    refused: "ليست لديك صلاحية تغيير العلامة.",
    failed:
      "لم تنجح العملية ولم يتغير شيء. سُجّل الخطأ. حاول مرة أخرى بعد قليل.",
    invalid: {
      brandName: "يجب أن يكون اسم العلامة من 2 إلى 80 حرفًا بلا وسوم.",
      typography: "اختر أحد الخطوط الأربعة.",
      terminology:
        "يجب ألا تتجاوز الكلمة 40 حرفًا من النص العادي، بالتركية أو الإنجليزية أو العربية.",
      emailSender: "راجع المرسل: الاسم نص عادي والعنوان عنوان واحد.",
    },
  },
  domains: {
    title: "النطاقات المخصصة",
    hint: "قدّم بوابة الضيف من عنوانك الخاص. لا يعمل النطاق إلا بعد أن تثبت تحكمك به بسجل DNS.",
    hostname: "النطاق",
    hostnameHint: "مثل stay.example.com",
    add: "إضافة نطاق",
    adding: "جارٍ الإضافة…",
    empty: "لا توجد نطاقات مخصصة بعد.",
    status: {
      pending_dns: "بانتظار DNS",
      verified: "تم التحقق",
      disabled: "معطّل",
    },
    columns: { hostname: "النطاق", status: "الحالة", actions: "الإجراءات" },
    recordTitle: "أضف سجل DNS هذا",
    recordType: "النوع TXT",
    recordName: "الاسم",
    recordValue: "القيمة",
    copy: "نسخ",
    copyField: "نسخ {field}",
    copied: "تم النسخ.",
    verify: "تحقق",
    verifying: "جارٍ الاستعلام عن DNS…",
    disable: "تعطيل",
    disableFor: "تعطيل {hostname}",
    verifyFor: "التحقق من {hostname}",
    added: "أُضيف النطاق. انشر سجل DNS ثم تحقق.",
    verified: "تم التحقق. يقدّم هذا النطاق علامتك الآن.",
    notFound:
      "السجل غير موجود بعد أو لا يحمل القيمة أعلاه. قد يستغرق انتشار DNS بضع دقائق.",
    disabled: "عُطّل. لم يعد النطاق يقدّم علامتك.",
    taken: "أثبتت منظمة أخرى هذا النطاق بالفعل.",
    dnsUnavailable:
      "تعذّر الوصول إلى DNS الآن. سُجّل الخطأ. حاول مرة أخرى بعد قليل.",
    invalid: "هذا ليس اسم نطاق. استخدم اسمًا مثل stay.example.com.",
    refused: "ليست لديك صلاحية إدارة النطاقات.",
    failed:
      "لم تنجح العملية ولم يتغير شيء. سُجّل الخطأ. حاول مرة أخرى بعد قليل.",
  },
  overrides: {
    title: "العلامة بحسب المنشأة",
    hint: "يمكن لكل منشأة أن تحمل اسمها ولون التمييز والخط الخاصين بها. ما يُترك فارغًا يتبع علامة المنظمة.",
    property: "المنشأة",
    brandName: "الاسم",
    accent: "لون التمييز",
    typography: "الخط",
    inherit: "اتباع المنظمة",
    save: "حفظ",
    saveFor: "حفظ {property}",
    saved: "تم الحفظ.",
    empty: "لا توجد منشآت لوسمها.",
    refused: "ليست لديك صلاحية تغيير علامة هذه المنشأة.",
    invalid: "راجع الاسم (من 2 إلى 80 حرفًا) واللون (مثل #116b4f).",
    failed:
      "لم تنجح العملية ولم يتغير شيء. سُجّل الخطأ. حاول مرة أخرى بعد قليل.",
  },
};

export const brandingPresentationMessages: Record<
  SupportedLocale,
  BrandingPresentationMessages
> = { tr, en, ar };
