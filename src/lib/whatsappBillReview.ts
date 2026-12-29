export type WhatsAppReviewLang = 'bilingual' | 'ta' | 'en';

export interface WhatsAppBillReviewConfig {
  enabled: boolean;
  autoOpenAfterPaid: boolean;
  autoOpenOnPartial: boolean;
  defaultLanguage: WhatsAppReviewLang;
  countryCode: string;
  clinicWhatsAppNumber: string;
  includeItemizedBill: boolean;
  includeBalanceStatus: boolean;
  includeReviewRequest: boolean;
  reviewLinkMode: 'both' | 'clinic_page' | 'google_review';
  googleReviewUrl: string;
  highRatingRedirectEnabled: boolean;
  lowRatingPrivateFollowup: boolean;
  showDirectWhatsAppFeedback: boolean;
  englishTemplate: string;
  tamilTemplate: string;
  reviewPageHeadingEn: string;
  reviewPageHeadingTa: string;
  thankYouNoteEn: string;
  thankYouNoteTa: string;
  quickTagsEn: string[];
  quickTagsTa: string[];
}

export interface BillReviewInvoiceInput {
  id: string;
  invoiceNumber: string;
  patientName: string;
  patientPhone: string;
  serviceTitle: string;
  visitDate: string;
  packageType?: string;
  items: { description: string; qty: number; unitPrice: number; total: number }[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentMethod: string;
  paymentStatus: 'paid' | 'partial' | 'unpaid' | 'void';
}

export const DEFAULT_ENGLISH_BILL_REVIEW_TEMPLATE = `Hello *{{patientName}}*,
Thank you for visiting *{{clinicName}}*! 🙏

🧾 *Payment Receipt*
• Bill No: *{{invoiceNumber}}*
• Date: {{visitDate}}
• Treatment: {{serviceTitle}}
{{billItems}}
• Total Bill: *{{totalAmount}}*
• Amount Paid: *{{amountPaid}}* ({{paymentMethod}})
{{balanceLine}}

{{reviewSection}}
For appointments or support: {{clinicPhone}}`;

export const DEFAULT_TAMIL_BILL_REVIEW_TEMPLATE = `வணக்கம் *{{patientName}}*,
*{{clinicName}}* மருத்துவமனைக்கு வருகை தந்தமைக்கு மிக்க நன்றி! 🙏

🧾 *கட்டண ரசீது*
• பில் எண்: *{{invoiceNumber}}*
• தேதி: {{visitDate}}
• சிகிச்சை: {{serviceTitle}}
{{billItems}}
• மொத்த தொகை: *{{totalAmount}}*
• செலுத்திய தொகை: *{{amountPaid}}* ({{paymentMethod}})
{{balanceLine}}

{{reviewSection}}
மேலும் விவரங்களுக்கு / முன்பதிவுக்கு: {{clinicPhone}}`;

export const DEFAULT_WHATSAPP_BILL_REVIEW_CONFIG: WhatsAppBillReviewConfig = {
  enabled: true,
  autoOpenAfterPaid: true,
  autoOpenOnPartial: false,
  defaultLanguage: 'bilingual',
  countryCode: '91',
  clinicWhatsAppNumber: '',
  includeItemizedBill: true,
  includeBalanceStatus: true,
  includeReviewRequest: true,
  reviewLinkMode: 'both',
  googleReviewUrl: '',
  highRatingRedirectEnabled: true,
  lowRatingPrivateFollowup: true,
  showDirectWhatsAppFeedback: true,
  englishTemplate: DEFAULT_ENGLISH_BILL_REVIEW_TEMPLATE,
  tamilTemplate: DEFAULT_TAMIL_BILL_REVIEW_TEMPLATE,
  reviewPageHeadingEn: 'How was your physiotherapy care today?',
  reviewPageHeadingTa: 'இன்றைய பிசியோதெரபி சிகிச்சை எப்படி இருந்தது?',
  thankYouNoteEn:
    'Your honest rating helps our specialist keep improving orthopedic care for every patient.',
  thankYouNoteTa:
    'உங்கள் மதிப்பீடு மற்றும் கருத்து எங்கள் சிகிச்சையை மேலும் சிறப்பாக்க மிகவும் உதவும்.',
  quickTagsEn: [
    'Quick Pain Relief',
    'Kind & Caring Specialist',
    'Clean Clinic',
    'Explained Exercises Clearly',
    'On-Time Service',
  ],
  quickTagsTa: [
    'விரைவான வலி நிவாரணம்',
    'அன்பான மருத்துவர்',
    'சுத்தமான மருத்துவமனை',
    'பயிற்சிகள் தெளிவாக விளக்கப்பட்டது',
    'சிறந்த சேவை',
  ],
};

export interface WhatsAppTemplatePreset {
  id: string;
  label: string;
  description: string;
  englishTemplate: string;
  tamilTemplate: string;
}

export const WHATSAPP_REVIEW_PRESETS: WhatsAppTemplatePreset[] = [
  {
    id: 'warm_bilingual',
    label: 'Warm Bilingual Care',
    description: 'Friendly receipt + gentle review request for daily ortho patients.',
    englishTemplate: DEFAULT_ENGLISH_BILL_REVIEW_TEMPLATE,
    tamilTemplate: DEFAULT_TAMIL_BILL_REVIEW_TEMPLATE,
  },
  {
    id: 'express_receipt',
    label: 'Concise Receipt & Rating',
    description: 'Short, crisp summary ideal for quick counter checkouts.',
    englishTemplate: `Hi *{{patientName}}* — Thank you for your payment of *{{amountPaid}}* at *{{clinicName}}*!
Bill #{{invoiceNumber}} ({{visitDate}}) · {{serviceTitle}}
{{balanceLine}}

{{reviewSection}}`,
    tamilTemplate: `வணக்கம் *{{patientName}}* — *{{clinicName}}*-ல் *{{amountPaid}}* செலுத்தியதற்கு நன்றி!
பில் #{{invoiceNumber}} ({{visitDate}}) · {{serviceTitle}}
{{balanceLine}}

{{reviewSection}}`,
  },
  {
    id: 'post_fracture_care',
    label: 'Post-Fracture Recovery Follow-Up',
    description: 'Adds encouraging recovery wording and home exercise reminder.',
    englishTemplate: `Dear *{{patientName}}*,
Wishing you a speedy recovery! Here is your receipt from *{{clinicName}}*.

• Bill No: *{{invoiceNumber}}* | Date: {{visitDate}}
• Care Plan: {{serviceTitle}}
{{billItems}}
• Paid: *{{amountPaid}}* ({{paymentMethod}})
{{balanceLine}}

Please follow your prescribed home exercises regularly.
{{reviewSection}}
Questions? Call {{clinicPhone}}`,
    tamilTemplate: `அன்புள்ள *{{patientName}}*,
நீங்கள் விரைவாக குணமடைய வாழ்த்துகிறோம்! *{{clinicName}}* கட்டண ரசீது இதோ:

• பில் எண்: *{{invoiceNumber}}* | தேதி: {{visitDate}}
• சிகிச்சை: {{serviceTitle}}
{{billItems}}
• செலுத்தியது: *{{amountPaid}}* ({{paymentMethod}})
{{balanceLine}}

மருத்துவர் கூறிய வீட்டுப் பயிற்சிகளை தவறாமல் செய்யவும்.
{{reviewSection}}
சந்தேகங்களுக்கு: {{clinicPhone}}`,
  },
];

export const TEMPLATE_VARIABLE_CHIPS = [
  { token: '{{patientName}}', label: 'Patient Name' },
  { token: '{{clinicName}}', label: 'Clinic Name' },
  { token: '{{invoiceNumber}}', label: 'Bill No' },
  { token: '{{visitDate}}', label: 'Date' },
  { token: '{{serviceTitle}}', label: 'Treatment' },
  { token: '{{billItems}}', label: 'Itemized Lines' },
  { token: '{{totalAmount}}', label: 'Total Amount' },
  { token: '{{amountPaid}}', label: 'Amount Paid' },
  { token: '{{balanceLine}}', label: 'Balance Status' },
  { token: '{{paymentMethod}}', label: 'Payment Mode' },
  { token: '{{reviewSection}}', label: 'Rating & Review Block' },
  { token: '{{clinicPhone}}', label: 'Clinic Phone' },
] as const;

export function resolveWhatsAppBillReviewConfig(
  raw?: Partial<WhatsAppBillReviewConfig> | null
): WhatsAppBillReviewConfig {
  const src = raw || {};
  return {
    ...DEFAULT_WHATSAPP_BILL_REVIEW_CONFIG,
    ...src,
    quickTagsEn:
      Array.isArray(src.quickTagsEn) && src.quickTagsEn.length > 0
        ? src.quickTagsEn.filter((t) => typeof t === 'string' && t.trim())
        : DEFAULT_WHATSAPP_BILL_REVIEW_CONFIG.quickTagsEn,
    quickTagsTa:
      Array.isArray(src.quickTagsTa) && src.quickTagsTa.length > 0
        ? src.quickTagsTa.filter((t) => typeof t === 'string' && t.trim())
        : DEFAULT_WHATSAPP_BILL_REVIEW_CONFIG.quickTagsTa,
    countryCode:
      typeof src.countryCode === 'string' && src.countryCode.replace(/\D/g, '')
        ? src.countryCode.replace(/\D/g, '').slice(0, 4)
        : '91',
    englishTemplate:
      typeof src.englishTemplate === 'string' && src.englishTemplate.trim()
        ? src.englishTemplate
        : DEFAULT_ENGLISH_BILL_REVIEW_TEMPLATE,
    tamilTemplate:
      typeof src.tamilTemplate === 'string' && src.tamilTemplate.trim()
        ? src.tamilTemplate
        : DEFAULT_TAMIL_BILL_REVIEW_TEMPLATE,
  };
}

export function isSafeHttpUrl(raw?: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeWhatsAppDigits(rawPhone: string, countryCode = '91'): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  const cc = (countryCode || '91').replace(/\D/g, '') || '91';
  if (digits.length === 10) return `${cc}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `${cc}${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppSendUrl(
  rawPhone: string,
  countryCode: string,
  message: string
): string {
  const digits = normalizeWhatsAppDigits(rawPhone, countryCode);
  const encoded = encodeURIComponent(message);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildPatientReviewUrl(
  origin: string,
  invoice: Pick<BillReviewInvoiceInput, 'invoiceNumber' | 'patientName' | 'serviceTitle' | 'totalAmount'>,
  lang: 'ta' | 'en'
): string {
  const cleanOrigin = (origin || 'https://kamatchinalamphysio.in').replace(/\/+$/, '');
  const params = new URLSearchParams();
  params.set('lang', lang);
  if (invoice.invoiceNumber) params.set('inv', invoice.invoiceNumber.slice(0, 32));
  if (invoice.patientName) params.set('name', invoice.patientName.slice(0, 60));
  if (invoice.serviceTitle) params.set('service', invoice.serviceTitle.slice(0, 60));
  if (invoice.totalAmount > 0) params.set('amount', String(Math.round(invoice.totalAmount)));
  return `${cleanOrigin}/review?${params.toString()}`;
}

function formatBillItemsBlock(
  invoice: BillReviewInvoiceInput,
  currency: string,
  include: boolean
): string {
  if (!include || !invoice.items?.length) return '';
  const lines = invoice.items.slice(0, 8).map(
    (it) => `  - ${it.description} × ${it.qty}: ${currency}${Math.round(it.total)}`
  );
  if (invoice.discountAmount > 0) {
    lines.push(`  - Discount: -${currency}${Math.round(invoice.discountAmount)}`);
  }
  if (invoice.taxAmount > 0) {
    lines.push(`  - Tax: ${currency}${Math.round(invoice.taxAmount)}`);
  }
  return lines.join('\n');
}

function buildReviewSection(
  cfg: WhatsAppBillReviewConfig,
  lang: 'ta' | 'en',
  reviewPageUrl: string,
  includeReviewRequest: boolean
): string {
  if (!includeReviewRequest) return '';
  const safeGoogle = isSafeHttpUrl(cfg.googleReviewUrl) ? cfg.googleReviewUrl.trim() : '';
  const useClinic = cfg.reviewLinkMode === 'both' || cfg.reviewLinkMode === 'clinic_page';
  const useGoogle =
    safeGoogle && (cfg.reviewLinkMode === 'both' || cfg.reviewLinkMode === 'google_review');

  const lines: string[] = [];
  if (lang === 'ta') {
    lines.push('⭐ *உங்கள் மதிப்பீடும் கருத்தும் எங்களுக்கு மிக முக்கியம்!*');
    lines.push('இன்றைய சிகிச்சை குறித்து 1 நிமிடம் உங்கள் நட்சத்திர மதிப்பீட்டைப் பகிரவும்:');
    if (useClinic) lines.push(`🔗 மதிப்பீடு வழங்க (தமிழ் / English): ${reviewPageUrl}`);
    if (useGoogle) lines.push(`📍 Google-ல் மதிப்பீடு செய்ய: ${safeGoogle}`);
  } else {
    lines.push('⭐ *We Value Your Rating & Review!*');
    lines.push('Please take 30 seconds to share your feedback on today’s treatment:');
    if (useClinic) lines.push(`🔗 Rate & Review (English / தமிழ்): ${reviewPageUrl}`);
    if (useGoogle) lines.push(`📍 Leave a Google Review: ${safeGoogle}`);
  }
  return lines.join('\n');
}

function applyTemplate(
  template: string,
  vars: Record<string, string>
): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{{${k}}}`).join(v);
  }
  // Collapse excessive blank lines cleanly
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

export function composeBillReviewWhatsAppMessage(params: {
  config: WhatsAppBillReviewConfig;
  language: WhatsAppReviewLang;
  invoice: BillReviewInvoiceInput;
  clinicNameEn: string;
  clinicNameTa?: string;
  clinicPhone: string;
  currency: string;
  origin: string;
  includeItemizedBill?: boolean;
  includeReviewRequest?: boolean;
}): { message: string; reviewUrl: string } {
  const {
    config,
    language,
    invoice,
    clinicNameEn,
    clinicNameTa,
    clinicPhone,
    currency,
    origin,
  } = params;

  const includeItems = params.includeItemizedBill ?? config.includeItemizedBill;
  const includeReview = params.includeReviewRequest ?? config.includeReviewRequest;
  const reviewUrl = buildPatientReviewUrl(
    origin,
    invoice,
    language === 'ta' ? 'ta' : 'en'
  );
  const billItems = formatBillItemsBlock(invoice, currency, includeItems);

  const balanceLineEn = config.includeBalanceStatus
    ? invoice.balanceDue <= 0
      ? '• Status: *PAID IN FULL* ✅'
      : `• Balance Due: *${currency}${Math.round(invoice.balanceDue)}*`
    : '';
  const balanceLineTa = config.includeBalanceStatus
    ? invoice.balanceDue <= 0
      ? '• நிலை: *முழு தொகையும் செலுத்தப்பட்டது* ✅'
      : `• மீதி தொகை: *${currency}${Math.round(invoice.balanceDue)}*`
    : '';

  const renderEn = () =>
    applyTemplate(config.englishTemplate, {
      patientName: invoice.patientName || 'Patient',
      clinicName: clinicNameEn || 'Kamatchi Nalam Physio Care',
      invoiceNumber: invoice.invoiceNumber,
      visitDate: invoice.visitDate,
      serviceTitle: invoice.serviceTitle,
      billItems,
      totalAmount: `${currency}${Math.round(invoice.totalAmount)}`,
      amountPaid: `${currency}${Math.round(invoice.amountPaid)}`,
      balanceDue: `${currency}${Math.round(invoice.balanceDue)}`,
      balanceLine: balanceLineEn,
      paymentMethod: invoice.paymentMethod || 'UPI',
      reviewSection: buildReviewSection(config, 'en', reviewUrl, includeReview),
      reviewUrl,
      googleReviewUrl: isSafeHttpUrl(config.googleReviewUrl) ? config.googleReviewUrl.trim() : '',
      clinicPhone: clinicPhone || '',
    });

  const renderTa = () =>
    applyTemplate(config.tamilTemplate, {
      patientName: invoice.patientName || 'நோயாளி',
      clinicName: clinicNameTa || clinicNameEn || 'காமாட்சி நலம் பிசியோ கேர்',
      invoiceNumber: invoice.invoiceNumber,
      visitDate: invoice.visitDate,
      serviceTitle: invoice.serviceTitle,
      billItems,
      totalAmount: `${currency}${Math.round(invoice.totalAmount)}`,
      amountPaid: `${currency}${Math.round(invoice.amountPaid)}`,
      balanceDue: `${currency}${Math.round(invoice.balanceDue)}`,
      balanceLine: balanceLineTa,
      paymentMethod: invoice.paymentMethod || 'UPI',
      reviewSection: buildReviewSection(config, 'ta', reviewUrl, includeReview),
      reviewUrl,
      googleReviewUrl: isSafeHttpUrl(config.googleReviewUrl) ? config.googleReviewUrl.trim() : '',
      clinicPhone: clinicPhone || '',
    });

  if (language === 'en') {
    return { message: renderEn(), reviewUrl };
  }
  if (language === 'ta') {
    return { message: renderTa(), reviewUrl };
  }
  // Bilingual: Tamil & English cleanly separated
  const taMsg = renderTa();
  const enMsg = renderEn();
  return {
    message: `${taMsg}\n\n━━━━━━━━━━━━━━━━\n\n${enMsg}`,
    reviewUrl,
  };
}

const SENT_LOG_STORAGE_KEY = 'kn_wa_bill_review_sent_v1';

export function readWhatsAppSentMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SENT_LOG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markWhatsAppBillSent(invoiceId: string): Record<string, string> {
  const prev = readWhatsAppSentMap();
  const next: Record<string, string> = {
    ...prev,
    [invoiceId]: new Date().toISOString(),
  };
  try {
    // Keep last 500 entries compact
    const entries = Object.entries(next).slice(-500);
    window.localStorage.setItem(SENT_LOG_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore storage errors
  }
  return next;
}
