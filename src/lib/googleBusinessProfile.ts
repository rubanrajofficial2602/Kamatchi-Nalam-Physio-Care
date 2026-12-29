export type GbpVerificationStatus = 'not_verified' | 'pending' | 'verified';
export type GbpDayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type GbpPostType = 'update' | 'offer' | 'event' | 'health_tip';
export type GbpReplyTone = 'positive' | 'neutral' | 'followup';

export interface GbpDayHours {
  day: GbpDayKey;
  closed: boolean;
  open: string; // HH:mm
  close: string; // HH:mm
}

export interface GbpSpecialHoursItem {
  id: string;
  label: string;
  date: string; // YYYY-MM-DD
  closed: boolean;
  open: string;
  close: string;
}

export interface GbpPostItem {
  id: string;
  type: GbpPostType;
  title: string;
  summary: string;
  ctaLabel: string;
  ctaUrl: string;
  couponCode?: string;
  validUntil?: string;
  publishedAt: string;
  pinned: boolean;
  active: boolean;
}

export interface GbpFaqItem {
  id: string;
  question: string;
  answer: string;
  active: boolean;
}

export interface GbpReviewReplyTemplate {
  id: string;
  label: string;
  tone: GbpReplyTone;
  replyEn: string;
  replyTa: string;
}

export interface GoogleBusinessProfileConfig {
  enabled: boolean;
  superAdminLocked: boolean;
  showOnPublicWebsite: boolean;
  syncToSeoSchema: boolean;
  businessNameEn: string;
  businessNameTa: string;
  primaryCategory: string;
  secondaryCategories: string[];
  descriptionEn: string;
  descriptionTa: string;
  streetAddress: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string;
  secondaryPhone: string;
  websiteUrl: string;
  bookingUrl: string;
  googleMapsUrl: string;
  googleReviewUrl: string;
  placeId: string;
  verificationStatus: GbpVerificationStatus;
  displayRating: number;
  displayReviewCount: number;
  openingDate: string;
  weeklyHours: GbpDayHours[];
  specialHours: GbpSpecialHoursItem[];
  attributes: string[];
  posts: GbpPostItem[];
  faqs: GbpFaqItem[];
  reviewReplyTemplates: GbpReviewReplyTemplate[];
}

export const GBP_DAY_LABELS: Record<GbpDayKey, { short: string; full: string; schema: string }> = {
  mon: { short: 'Mon', full: 'Monday', schema: 'Monday' },
  tue: { short: 'Tue', full: 'Tuesday', schema: 'Tuesday' },
  wed: { short: 'Wed', full: 'Wednesday', schema: 'Wednesday' },
  thu: { short: 'Thu', full: 'Thursday', schema: 'Thursday' },
  fri: { short: 'Fri', full: 'Friday', schema: 'Friday' },
  sat: { short: 'Sat', full: 'Saturday', schema: 'Saturday' },
  sun: { short: 'Sun', full: 'Sunday', schema: 'Sunday' },
};

export const GBP_DAY_ORDER: GbpDayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const GBP_ATTRIBUTE_PRESETS: string[] = [
  'Wheelchair accessible entrance',
  'Home visit physiotherapy available',
  'UPI & digital payments accepted',
  'Tamil, English & Hindi speaking staff',
  'Appointment recommended',
  'Walk-ins welcome',
  'Free street parking',
  'Air-conditioned treatment rooms',
  'Post-fracture & senior care',
  'Sports injury rehab equipment',
];

export const GBP_CATEGORY_PRESETS: string[] = [
  'Physical therapy clinic',
  'Physiotherapist',
  'Orthopedic clinic',
  'Rehabilitation center',
  'Sports medicine clinic',
  'Pain management clinic',
];

export const DEFAULT_GBP_WEEKLY_HOURS: GbpDayHours[] = [
  { day: 'mon', closed: false, open: '09:00', close: '20:30' },
  { day: 'tue', closed: false, open: '09:00', close: '20:30' },
  { day: 'wed', closed: false, open: '09:00', close: '20:30' },
  { day: 'thu', closed: false, open: '09:00', close: '20:30' },
  { day: 'fri', closed: false, open: '09:00', close: '20:30' },
  { day: 'sat', closed: false, open: '09:00', close: '20:30' },
  { day: 'sun', closed: true, open: '09:00', close: '13:00' },
];

export const DEFAULT_GBP_REPLY_TEMPLATES: GbpReviewReplyTemplate[] = [
  {
    id: 'rep-5star',
    label: '5-Star Thank You',
    tone: 'positive',
    replyEn:
      'Thank you so much for your wonderful review! We are delighted your recovery is progressing well. Wishing you continued pain-free movement — Team {{businessName}}.',
    replyTa:
      'உங்கள் அன்பான மதிப்பீட்டிற்கு மிக்க நன்றி! உங்கள் வலி குறைந்து நலமடைந்து வருவதில் எங்களுக்கு மிகுந்த மகிழ்ச்சி. என்றும் நலமுடன் இருக்க வாழ்த்துக்கள் — {{businessName}}.',
  },
  {
    id: 'rep-neutral',
    label: '3–4 Star Follow-Up',
    tone: 'neutral',
    replyEn:
      'Thank you for visiting {{businessName}} and sharing your feedback. We always strive to improve our physiotherapy care. Please call us at {{phone}} if we can assist you further.',
    replyTa:
      '{{businessName}}-க்கு வருகை தந்து கருத்து தெரிவித்ததற்கு நன்றி. உங்கள் அனுபவத்தை மேலும் சிறப்பாக்க விரும்புகிறோம். உதவிக்கு {{phone}} என்ற எண்ணில் தொடர்பு கொள்ளவும்.',
  },
  {
    id: 'rep-followup',
    label: '1–2 Star Care Resolution',
    tone: 'followup',
    replyEn:
      'We sincerely regret that your visit did not meet expectations. Patient comfort is our top priority. Please contact our lead physiotherapist directly at {{phone}} so we can resolve this promptly.',
    replyTa:
      'உங்கள் வருகையில் ஏற்பட்ட சிரமத்திற்கு வருந்துகிறோம். நோயாளிகளின் நலமே எங்கள் முதன்மை நோக்கம். உடனடி தீர்வுக்கு {{phone}} எண்ணில் எங்கள் மருத்துவரை நேரடியாகத் தொடர்பு கொள்ளவும்.',
  },
];

export const DEFAULT_GBP_FAQS: GbpFaqItem[] = [
  {
    id: 'faq-appointment',
    question: 'Do I need an appointment before visiting for physiotherapy?',
    answer:
      'Appointments are recommended so you receive dedicated one-on-one session time without waiting. You can book online or call our clinic desk directly.',
    active: true,
  },
  {
    id: 'faq-fracture',
    question: 'Do you provide post-fracture rehabilitation and home visits?',
    answer:
      'Yes, we specialize in post-fracture stiffness recovery, orthopedic rehabilitation, and home physiotherapy visits for seniors and post-surgical patients.',
    active: true,
  },
  {
    id: 'faq-payment',
    question: 'Which payment methods are accepted?',
    answer:
      'We accept UPI (GPay, PhonePe, Paytm), cash, and bank transfers with digital receipts shared directly after payment.',
    active: true,
  },
];

export const DEFAULT_GOOGLE_BUSINESS_PROFILE_CONFIG: GoogleBusinessProfileConfig = {
  enabled: true,
  superAdminLocked: false,
  showOnPublicWebsite: true,
  syncToSeoSchema: true,
  businessNameEn: 'Kamatchi Nalam Physio Care',
  businessNameTa: 'காமாட்சி நலம் பிசியோ கேர்',
  primaryCategory: 'Physical therapy clinic',
  secondaryCategories: ['Orthopedic clinic', 'Rehabilitation center'],
  descriptionEn:
    'Specialist orthopedic physiotherapy clinic offering hands-on spine and joint mobilization, frozen shoulder relief, knee arthritis management, vertigo/dizziness therapy, sports injury care, and post-fracture bone rehabilitation with online appointment booking.',
  descriptionTa:
    'கழுத்து/முதுகு வலி, தோள்பட்டை இறுக்கம், மூட்டு வலி, தலைச்சுற்றல், விளையாட்டு காயங்கள் மற்றும் எலும்பு முறிவுக்குப் பிந்தைய மறுவாழ்வுக்கான சிறப்பு இயன்முறை சிகிச்சை மையம்.',
  streetAddress: '',
  city: '',
  state: 'Tamil Nadu',
  postalCode: '',
  country: 'India',
  phone: '',
  secondaryPhone: '',
  websiteUrl: '',
  bookingUrl: '',
  googleMapsUrl: '',
  googleReviewUrl: '',
  placeId: '',
  verificationStatus: 'not_verified',
  displayRating: 4.9,
  displayReviewCount: 0,
  openingDate: '',
  weeklyHours: DEFAULT_GBP_WEEKLY_HOURS,
  specialHours: [],
  attributes: [
    'Home visit physiotherapy available',
    'UPI & digital payments accepted',
    'Tamil, English & Hindi speaking staff',
    'Appointment recommended',
    'Post-fracture & senior care',
  ],
  posts: [],
  faqs: DEFAULT_GBP_FAQS,
  reviewReplyTemplates: DEFAULT_GBP_REPLY_TEMPLATES,
};

export function isSafeGbpUrl(url: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// Verified fallback coordinates for the clinic's saved shortlink (maps.app.goo.gl/K3UE9AUx3DVcAtLu5)
const VERIFIED_SHORTLINK_DESTINATIONS: Record<string, { coords: string; placeUrl: string }> = {
  'https://maps.app.goo.gl/K3UE9AUx3DVcAtLu5': {
    coords: '8.7916815,78.1182236',
    placeUrl:
      'https://www.google.com/maps/place/KAMATCHI+NALAM+PHYSIO+CARE/@8.7916815,78.1182236,17z/data=!4m6!3m5!1s0x3b03efdfe87c54c5:0xc05dcde93cf996b8!8m2!3d8.7916815!4d78.1182236!16s%2Fg%2F11_1cpqnp8',
  },
};

export function isValidGooglePlaceId(placeId: string): boolean {
  const clean = String(placeId || '').trim();
  // Real Google Place IDs are base64-like tokens starting with ChIJ, GhIJ, or Ei (length >= 20)
  return /^(ChIJ|GhIJ|Ei)[A-Za-z0-9_-]{16,}$/.test(clean);
}

function extractPlaceIdFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.searchParams.get('placeid') || parsed.searchParams.get('query_place_id') || '';
  } catch {
    return '';
  }
}

function extractCoordsFromMapsUrl(url: string): string {
  const dMatch = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(url);
  if (dMatch) return `${dMatch[1]},${dMatch[2]}`;
  const atMatch = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url);
  if (atMatch) return `${atMatch[1]},${atMatch[2]}`;
  return '';
}

export function deriveGoogleReviewUrlFromPlaceId(placeId: string): string {
  const clean = String(placeId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!isValidGooglePlaceId(clean)) return '';
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(clean)}`;
}

export function buildGoogleReviewUrl(cfg: GoogleBusinessProfileConfig): string {
  const raw = String(cfg.googleReviewUrl || '').trim();
  if (isSafeGbpUrl(raw)) {
    const embeddedPlaceId = extractPlaceIdFromUrl(raw);
    const isBrokenWriteReview =
      raw.includes('/local/writereview') && !isValidGooglePlaceId(embeddedPlaceId);
    if (!isBrokenWriteReview) return raw;
  }
  if (isValidGooglePlaceId(cfg.placeId)) {
    return deriveGoogleReviewUrlFromPlaceId(cfg.placeId);
  }
  const mapUrl = String(cfg.googleMapsUrl || '').trim().replace(/\/+$/, '');
  const known = VERIFIED_SHORTLINK_DESTINATIONS[mapUrl];
  if (known) return known.placeUrl;
  if (isSafeGbpUrl(cfg.googleMapsUrl)) return cfg.googleMapsUrl.trim();
  const addressQuery = [
    cfg.businessNameEn,
    cfg.streetAddress,
    cfg.city,
    cfg.state,
    cfg.postalCode,
    cfg.country,
  ]
    .filter((p) => Boolean(p && p.trim()))
    .join(', ');
  if (addressQuery) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressQuery)}`;
  }
  return '';
}

export function buildGoogleMapsDirectionsUrl(cfg: GoogleBusinessProfileConfig): string {
  if (isValidGooglePlaceId(cfg.placeId)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      cfg.businessNameEn || 'Kamatchi Nalam Physio Care'
    )}&destination_place_id=${encodeURIComponent(cfg.placeId.trim())}`;
  }
  const rawMapUrl = String(cfg.googleMapsUrl || '').trim().replace(/\/+$/, '');
  if (rawMapUrl) {
    const known = VERIFIED_SHORTLINK_DESTINATIONS[rawMapUrl];
    if (known) {
      return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(known.coords)}`;
    }
    const coords = extractCoordsFromMapsUrl(rawMapUrl);
    if (coords) {
      return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(coords)}`;
    }
  }
  const addressQuery = [
    cfg.businessNameEn,
    cfg.streetAddress,
    cfg.city,
    cfg.state,
    cfg.postalCode,
    cfg.country,
  ]
    .filter((p) => Boolean(p && p.trim()))
    .join(', ');
  if (addressQuery) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addressQuery)}`;
  }
  if (isSafeGbpUrl(cfg.googleMapsUrl)) return cfg.googleMapsUrl.trim();
  return '';
}

export function formatGbpTime12h(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return hhmm || '';
  const hour24 = Math.min(23, Math.max(0, Number(m[1])));
  const mins = m[2];
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${mins} ${period}`;
}

export function getTodayGbpHoursSummary(cfg: GoogleBusinessProfileConfig): {
  label: string;
  isOpenNow: boolean;
  isClosedToday: boolean;
} {
  const now = new Date();
  const isoToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  const special = cfg.specialHours.find((h) => h.date === isoToday);
  const dayMap: GbpDayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const todayKey = dayMap[now.getDay()];
  const entry = special || cfg.weeklyHours.find((h) => h.day === todayKey);

  if (!entry || entry.closed) {
    return {
      label: special ? `Closed today (${special.label})` : 'Closed today',
      isOpenNow: false,
      isClosedToday: true,
    };
  }

  const nowMins = now.getHours() * 60 + now.getMinutes();
  const toMins = (t: string) => {
    const p = t.split(':').map(Number);
    return (p[0] || 0) * 60 + (p[1] || 0);
  };
  const openMins = toMins(entry.open);
  const closeMins = toMins(entry.close);
  const isOpenNow = nowMins >= openMins && nowMins <= closeMins;

  return {
    label: `${formatGbpTime12h(entry.open)} – ${formatGbpTime12h(entry.close)}${
      special ? ` (${special.label})` : ''
    }`,
    isOpenNow,
    isClosedToday: false,
  };
}

export function resolveGoogleBusinessProfileConfig(
  raw?: Partial<GoogleBusinessProfileConfig> | null,
  fallback?: {
    brandNameEn?: string;
    brandNameTa?: string;
    phone?: string;
    secondaryPhone?: string;
    address?: string;
    mapUrl?: string;
    googleReviewUrl?: string;
  }
): GoogleBusinessProfileConfig {
  const src = raw || {};
  const fb = fallback || {};

  const weeklyHours: GbpDayHours[] = GBP_DAY_ORDER.map((day) => {
    const found = Array.isArray(src.weeklyHours)
      ? src.weeklyHours.find((h) => h && h.day === day)
      : undefined;
    const def = DEFAULT_GBP_WEEKLY_HOURS.find((h) => h.day === day)!;
    return {
      day,
      closed: typeof found?.closed === 'boolean' ? found.closed : def.closed,
      open: typeof found?.open === 'string' && /^\d{2}:\d{2}$/.test(found.open) ? found.open : def.open,
      close: typeof found?.close === 'string' && /^\d{2}:\d{2}$/.test(found.close) ? found.close : def.close,
    };
  });

  const verificationStatus: GbpVerificationStatus =
    src.verificationStatus === 'verified' || src.verificationStatus === 'pending'
      ? src.verificationStatus
      : 'not_verified';

  const displayRating =
    typeof src.displayRating === 'number' && Number.isFinite(src.displayRating)
      ? Math.min(5, Math.max(0, Math.round(src.displayRating * 10) / 10))
      : DEFAULT_GOOGLE_BUSINESS_PROFILE_CONFIG.displayRating;

  const displayReviewCount =
    typeof src.displayReviewCount === 'number' && Number.isFinite(src.displayReviewCount)
      ? Math.max(0, Math.floor(src.displayReviewCount))
      : 0;

  return {
    ...DEFAULT_GOOGLE_BUSINESS_PROFILE_CONFIG,
    ...src,
    enabled: src.enabled !== false,
    superAdminLocked: Boolean(src.superAdminLocked),
    showOnPublicWebsite: src.showOnPublicWebsite !== false,
    syncToSeoSchema: src.syncToSeoSchema !== false,
    businessNameEn:
      typeof src.businessNameEn === 'string' && src.businessNameEn.trim()
        ? src.businessNameEn
        : fb.brandNameEn || DEFAULT_GOOGLE_BUSINESS_PROFILE_CONFIG.businessNameEn,
    businessNameTa:
      typeof src.businessNameTa === 'string' && src.businessNameTa.trim()
        ? src.businessNameTa
        : fb.brandNameTa || DEFAULT_GOOGLE_BUSINESS_PROFILE_CONFIG.businessNameTa,
    phone:
      typeof src.phone === 'string' && src.phone.trim() ? src.phone : fb.phone || '',
    secondaryPhone:
      typeof src.secondaryPhone === 'string' ? src.secondaryPhone : fb.secondaryPhone || '',
    streetAddress:
      typeof src.streetAddress === 'string' && src.streetAddress.trim()
        ? src.streetAddress
        : fb.address || '',
    googleMapsUrl:
      typeof src.googleMapsUrl === 'string' && src.googleMapsUrl.trim()
        ? src.googleMapsUrl
        : fb.mapUrl || '',
    googleReviewUrl:
      typeof src.googleReviewUrl === 'string' && src.googleReviewUrl.trim()
        ? src.googleReviewUrl
        : fb.googleReviewUrl || '',
    secondaryCategories: Array.isArray(src.secondaryCategories)
      ? src.secondaryCategories.filter((c) => typeof c === 'string' && c.trim()).slice(0, 9)
      : DEFAULT_GOOGLE_BUSINESS_PROFILE_CONFIG.secondaryCategories,
    weeklyHours,
    specialHours: Array.isArray(src.specialHours)
      ? src.specialHours.filter((h) => h && typeof h.id === 'string' && typeof h.date === 'string').slice(0, 25)
      : [],
    attributes: Array.isArray(src.attributes)
      ? src.attributes.filter((a) => typeof a === 'string' && a.trim()).slice(0, 20)
      : DEFAULT_GOOGLE_BUSINESS_PROFILE_CONFIG.attributes,
    posts: Array.isArray(src.posts)
      ? src.posts.filter((p) => p && typeof p.id === 'string' && typeof p.title === 'string').slice(0, 30)
      : [],
    faqs: Array.isArray(src.faqs)
      ? src.faqs.filter((f) => f && typeof f.id === 'string' && typeof f.question === 'string').slice(0, 30)
      : DEFAULT_GBP_FAQS,
    reviewReplyTemplates:
      Array.isArray(src.reviewReplyTemplates) && src.reviewReplyTemplates.length > 0
        ? src.reviewReplyTemplates
            .filter((t) => t && typeof t.id === 'string' && typeof t.label === 'string')
            .slice(0, 12)
        : DEFAULT_GBP_REPLY_TEMPLATES,
    verificationStatus,
    displayRating,
    displayReviewCount,
  };
}

export function computeGbpCompletionScore(cfg: GoogleBusinessProfileConfig): {
  score: number;
  completed: number;
  total: number;
  missing: string[];
} {
  const checks: { label: string; ok: boolean }[] = [
    { label: 'Business name (English)', ok: cfg.businessNameEn.trim().length >= 3 },
    { label: 'Primary category', ok: cfg.primaryCategory.trim().length >= 3 },
    { label: 'Business description (50+ chars)', ok: cfg.descriptionEn.trim().length >= 50 },
    { label: 'Street address & city', ok: Boolean(cfg.streetAddress.trim() && cfg.city.trim()) },
    { label: 'Primary phone number', ok: cfg.phone.replace(/\D/g, '').length >= 7 },
    { label: 'Google Maps link or Place ID', ok: Boolean(isSafeGbpUrl(cfg.googleMapsUrl) || cfg.placeId.trim().length >= 10) },
    { label: 'Direct Google Review link', ok: isSafeGbpUrl(cfg.googleReviewUrl) },
    { label: 'Weekly opening hours set', ok: cfg.weeklyHours.some((h) => !h.closed) },
    { label: 'Service attributes (2+)', ok: cfg.attributes.length >= 2 },
    { label: 'Q&A entries (1+)', ok: cfg.faqs.some((f) => f.active) },
    { label: 'Published post or offer (1+)', ok: cfg.posts.some((p) => p.active) },
    { label: 'Verification status marked Verified', ok: cfg.verificationStatus === 'verified' },
  ];

  const completed = checks.filter((c) => c.ok).length;
  const total = checks.length;
  return {
    score: Math.round((completed / total) * 100),
    completed,
    total,
    missing: checks.filter((c) => !c.ok).map((c) => c.label),
  };
}

export function buildMedicalClinicJsonLd(
  cfg: GoogleBusinessProfileConfig,
  origin: string,
  imageUrl?: string
): Record<string, unknown> {
  const cleanOrigin = (origin || 'https://kamatchinalamphysio.in').replace(/\/+$/, '');
  const website = isSafeGbpUrl(cfg.websiteUrl) ? cfg.websiteUrl.trim() : cleanOrigin;
  const mapsUrl = buildGoogleMapsDirectionsUrl(cfg);

  const clinicNode: Record<string, unknown> = {
    '@type': 'MedicalClinic',
    name: cfg.businessNameEn,
    description: cfg.descriptionEn,
    url: website,
    medicalSpecialty: ['Physiotherapy', 'Orthopedic'],
    availableService: [
      { '@type': 'MedicalTherapy', name: cfg.primaryCategory },
      ...cfg.secondaryCategories.map((c) => ({ '@type': 'MedicalTherapy', name: c })),
    ],
    address: {
      '@type': 'PostalAddress',
      streetAddress: cfg.streetAddress || undefined,
      addressLocality: cfg.city || undefined,
      addressRegion: cfg.state || undefined,
      postalCode: cfg.postalCode || undefined,
      addressCountry: cfg.country || 'IN',
    },
    openingHoursSpecification: cfg.weeklyHours
      .filter((h) => !h.closed)
      .map((h) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: GBP_DAY_LABELS[h.day].schema,
        opens: h.open,
        closes: h.close,
      })),
  };

  if (cfg.phone.trim()) clinicNode.telephone = cfg.phone.trim();
  if (imageUrl && isSafeGbpUrl(imageUrl)) clinicNode.image = imageUrl;
  if (mapsUrl) clinicNode.hasMap = mapsUrl;
  if (isSafeGbpUrl(cfg.googleReviewUrl)) clinicNode.sameAs = [cfg.googleReviewUrl.trim()];
  if (cfg.displayReviewCount > 0 && cfg.displayRating > 0) {
    clinicNode.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: cfg.displayRating,
      reviewCount: cfg.displayReviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  const activeFaqs = cfg.faqs.filter((f) => f.active && f.question.trim() && f.answer.trim());
  if (activeFaqs.length === 0) {
    return {
      '@context': 'https://schema.org',
      ...clinicNode,
    };
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      clinicNode,
      {
        '@type': 'FAQPage',
        mainEntity: activeFaqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question.trim(),
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer.trim(),
          },
        })),
      },
    ],
  };
}
