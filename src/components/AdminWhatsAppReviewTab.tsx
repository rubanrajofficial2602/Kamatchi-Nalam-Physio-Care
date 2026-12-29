import { Dispatch, SetStateAction, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe2,
  HeartHandshake,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { FirestoreTestimonial } from './TestimonialsSection';
import {
  BillReviewInvoiceInput,
  composeBillReviewWhatsAppMessage,
  DEFAULT_ENGLISH_BILL_REVIEW_TEMPLATE,
  DEFAULT_TAMIL_BILL_REVIEW_TEMPLATE,
  DEFAULT_WHATSAPP_BILL_REVIEW_CONFIG,
  isSafeHttpUrl,
  resolveWhatsAppBillReviewConfig,
  TEMPLATE_VARIABLE_CHIPS,
  WHATSAPP_REVIEW_PRESETS,
  WhatsAppBillReviewConfig,
  WhatsAppReviewLang,
} from '../lib/whatsappBillReview';

interface AdminWhatsAppReviewTabProps {
  draft: ClinicCmsConfig;
  setDraft: Dispatch<SetStateAction<ClinicCmsConfig>>;
  savingCms: boolean;
  onSaveCms: (cfg: ClinicCmsConfig, message?: string) => Promise<void>;
  firestoreReviews: FirestoreTestimonial[];
  onOpenTestimonialsTab: () => void;
}

const SAMPLE_INVOICE: BillReviewInvoiceInput = {
  id: 'sample',
  invoiceNumber: 'KN-2026-1048',
  patientName: 'Arun Kumar',
  patientPhone: '9876543210',
  serviceTitle: 'Post-Fracture Physiotherapy',
  visitDate: '2026-12-19',
  packageType: 'Single Session',
  items: [
    { description: 'Manual Mobilization & ROM Session', qty: 1, unitPrice: 600, total: 600 },
    { description: 'IFT / Ultrasound Therapy', qty: 1, unitPrice: 200, total: 200 },
  ],
  subtotal: 800,
  discountAmount: 0,
  taxAmount: 0,
  totalAmount: 800,
  amountPaid: 800,
  balanceDue: 0,
  paymentMethod: 'UPI',
  paymentStatus: 'paid',
};

export function AdminWhatsAppReviewTab({
  draft,
  setDraft,
  savingCms,
  onSaveCms,
  firestoreReviews,
  onOpenTestimonialsTab,
}: AdminWhatsAppReviewTabProps) {
  const cfg = useMemo(
    () => resolveWhatsAppBillReviewConfig(draft.features.whatsappBillReview),
    [draft.features.whatsappBillReview]
  );

  const [previewLang, setPreviewLang] = useState<WhatsAppReviewLang>(cfg.defaultLanguage);
  const [newTagEn, setNewTagEn] = useState('');
  const [newTagTa, setNewTagTa] = useState('');
  const [activeEditorLang, setActiveEditorLang] = useState<'ta' | 'en'>('ta');

  const updateCfg = (patch: Partial<WhatsAppBillReviewConfig>) => {
    setDraft((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        whatsappBillReview: {
          ...resolveWhatsAppBillReviewConfig(prev.features.whatsappBillReview),
          ...patch,
        },
      },
    }));
  };

  const currency = draft.deskPortal?.currencySymbol || '₹';
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kamatchinalamphysio.in';

  const previewResult = useMemo(
    () =>
      composeBillReviewWhatsAppMessage({
        config: cfg,
        language: previewLang,
        invoice: SAMPLE_INVOICE,
        clinicNameEn: draft.clinicProfile.brandName.en,
        clinicNameTa: draft.clinicProfile.brandName.ta,
        clinicPhone: draft.clinicProfile.phoneValue,
        currency,
        origin,
      }),
    [cfg, previewLang, draft.clinicProfile.brandName, draft.clinicProfile.phoneValue, currency, origin]
  );

  const stats = useMemo(() => {
    const total = firestoreReviews.length;
    const approved = firestoreReviews.filter((r) => r.status === 'approved').length;
    const pending = firestoreReviews.filter((r) => r.status === 'pending').length;
    const tamilCount = firestoreReviews.filter((r) => r.language === 'ta').length;
    const englishCount = firestoreReviews.filter((r) => r.language === 'en').length;
    const avg =
      total > 0
        ? (firestoreReviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / total).toFixed(1)
        : '—';
    return { total, approved, pending, tamilCount, englishCount, avg };
  }, [firestoreReviews]);

  const googleUrlError =
    cfg.googleReviewUrl.trim() && !isSafeHttpUrl(cfg.googleReviewUrl)
      ? 'Enter a valid link starting with https:// or http://'
      : null;

  const insertToken = (token: string) => {
    if (activeEditorLang === 'ta') {
      updateCfg({ tamilTemplate: `${cfg.tamilTemplate} ${token}` });
    } else {
      updateCfg({ englishTemplate: `${cfg.englishTemplate} ${token}` });
    }
  };

  const addTag = (lang: 'en' | 'ta') => {
    const raw = (lang === 'en' ? newTagEn : newTagTa).trim().slice(0, 48);
    if (!raw) return;
    if (lang === 'en') {
      if (!cfg.quickTagsEn.includes(raw)) {
        updateCfg({ quickTagsEn: [...cfg.quickTagsEn, raw] });
      }
      setNewTagEn('');
    } else {
      if (!cfg.quickTagsTa.includes(raw)) {
        updateCfg({ quickTagsTa: [...cfg.quickTagsTa, raw] });
      }
      setNewTagTa('');
    }
  };

  const removeTag = (lang: 'en' | 'ta', tag: string) => {
    if (lang === 'en') {
      updateCfg({ quickTagsEn: cfg.quickTagsEn.filter((t) => t !== tag) });
    } else {
      updateCfg({ quickTagsTa: cfg.quickTagsTa.filter((t) => t !== tag) });
    }
  };

  const handleSave = async () => {
    if (googleUrlError) return;
    await onSaveCms(
      {
        ...draft,
        features: {
          ...draft.features,
          whatsappBillReview: cfg,
        },
      },
      'WhatsApp Bill & Bilingual Review settings saved and synced to cloud!'
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Hero Banner + Save */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0F5132] via-[#128C7E] to-[#23084E] p-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-bold uppercase tracking-wider">
              Tamil + English Bilingual
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                cfg.enabled ? 'bg-emerald-300 text-[#0F5132]' : 'bg-slate-300 text-slate-800'
              }`}
            >
              {cfg.enabled ? 'Active' : 'Paused'}
            </span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <MessageCircle className="w-6 h-6 text-emerald-200" />
            WhatsApp Bill &amp; Ratings / Reviews Manager
          </h2>
          <p className="text-xs sm:text-sm text-emerald-50/90 max-w-2xl">
            Automatically prompt staff to send the paid receipt on WhatsApp and request a 1–5 star
            rating &amp; review in <strong>தமிழ் (Tamil)</strong> and <strong>English</strong>.
            Saved directly to cloud so it survives every publish.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={savingCms || Boolean(googleUrlError)}
          className="px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-500 disabled:opacity-50 text-[#1F0B42] text-sm font-extrabold shadow-lg inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Save className="w-4 h-4" />
          {savingCms ? 'Saving...' : 'Save & Sync Settings'}
        </button>
      </div>

      {/* Live Review Analytics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Reviews', val: stats.total, color: 'text-[#23084E]' },
          { label: 'Average Rating', val: stats.avg !== '—' ? `${stats.avg} ★` : '—', color: 'text-amber-600' },
          { label: 'Approved Live', val: stats.approved, color: 'text-emerald-700' },
          { label: 'Pending Review', val: stats.pending, color: 'text-rose-600' },
          { label: 'தமிழ் Reviews', val: stats.tamilCount, color: 'text-[#5B21B6]' },
          { label: 'English Reviews', val: stats.englishCount, color: 'text-sky-700' },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl bg-white border border-[#E5DDF5] p-4 flex flex-col justify-between"
          >
            <span className="text-[11px] font-semibold text-[#4D3F68]">{card.label}</span>
            <span className={`font-display text-2xl font-extrabold mt-1 ${card.color}`}>
              {card.val}
            </span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* LEFT: Advanced Controls */}
        <div className="xl:col-span-7 space-y-5">
          {/* 1. Automation & Smart Routing */}
          <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#23084E] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#5B21B6]" />
                Automation &amp; Smart Star Routing
              </h3>
              <button
                type="button"
                onClick={onOpenTestimonialsTab}
                className="text-xs font-bold text-[#5B21B6] hover:underline"
              >
                Moderate Reviews ({stats.pending} pending) →
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {[
                {
                  key: 'enabled' as const,
                  title: 'Enable WhatsApp Bill & Review Feature',
                  sub: 'Shows Send Bill & Review button in Billing & Receipts.',
                },
                {
                  key: 'autoOpenAfterPaid' as const,
                  title: 'Auto-Open After Full Payment',
                  sub: 'Opens WhatsApp popup automatically when bill status is Paid.',
                },
                {
                  key: 'autoOpenOnPartial' as const,
                  title: 'Auto-Open on Partial Payment',
                  sub: 'Also triggers popup when part amount is collected.',
                },
                {
                  key: 'includeItemizedBill' as const,
                  title: 'Include Itemized Treatment Lines',
                  sub: 'Lists each procedure/qty/amount inside the WhatsApp receipt.',
                },
                {
                  key: 'includeBalanceStatus' as const,
                  title: 'Include Paid / Balance Due Status',
                  sub: 'Displays clear PAID IN FULL or Balance Due line.',
                },
                {
                  key: 'includeReviewRequest' as const,
                  title: 'Ask for Rating & Review in Bill',
                  sub: 'Adds bilingual rating & review prompt + link automatically.',
                },
                {
                  key: 'highRatingRedirectEnabled' as const,
                  title: '4–5★ Google Review Spotlight',
                  sub: 'Highlights Google Review CTA for happy patients.',
                },
                {
                  key: 'lowRatingPrivateFollowup' as const,
                  title: '1–3★ Private WhatsApp Recovery',
                  sub: 'Invites unhappy patients to message the specialist privately.',
                },
                {
                  key: 'showDirectWhatsAppFeedback' as const,
                  title: 'Allow Direct WhatsApp Rating',
                  sub: 'Lets patients send feedback on WhatsApp without Google login.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer hover:border-[#5B21B6]/60 transition"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(cfg[item.key])}
                    onChange={(e) => updateCfg({ [item.key]: e.target.checked })}
                    className="mt-0.5 rounded text-[#5B21B6]"
                  />
                  <div>
                    <div className="font-bold text-[#23084E]">{item.title}</div>
                    <div className="text-[11px] text-[#4D3F68]">{item.sub}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  Default Send Language
                </label>
                <select
                  value={cfg.defaultLanguage}
                  onChange={(e) => {
                    const nextLang = e.target.value as WhatsAppReviewLang;
                    updateCfg({ defaultLanguage: nextLang });
                    setPreviewLang(nextLang);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
                >
                  <option value="bilingual">Both (தமிழ் + English)</option>
                  <option value="ta">தமிழ் Only (Tamil)</option>
                  <option value="en">English Only</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  Country Code
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={cfg.countryCode}
                  onChange={(e) => updateCfg({ countryCode: e.target.value.replace(/\D/g, '') })}
                  placeholder="91"
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  Clinic WhatsApp Reply No.
                </label>
                <input
                  type="tel"
                  value={cfg.clinicWhatsAppNumber}
                  onChange={(e) => updateCfg({ clinicWhatsAppNumber: e.target.value })}
                  placeholder={draft.clinicProfile.phoneValue || 'Uses clinic phone'}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-mono"
                />
              </div>
            </div>

            {/* Review Link Destination & Google URL */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  Review Link Included in WhatsApp
                </label>
                <select
                  value={cfg.reviewLinkMode}
                  onChange={(e) =>
                    updateCfg({
                      reviewLinkMode: e.target.value as WhatsAppBillReviewConfig['reviewLinkMode'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
                >
                  <option value="both">Both Clinic Page + Google Review</option>
                  <option value="clinic_page">Clinic Bilingual Page Only (/review)</option>
                  <option value="google_review">Google Review Link Only</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  Google Business / Maps Review URL (Optional)
                </label>
                <input
                  type="url"
                  value={cfg.googleReviewUrl}
                  onChange={(e) => updateCfg({ googleReviewUrl: e.target.value })}
                  placeholder="https://g.page/r/your-clinic/review"
                  className={`w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border text-xs ${
                    googleUrlError ? 'border-rose-400' : 'border-[#E5DDF5]'
                  }`}
                />
                {googleUrlError && (
                  <p className="text-[11px] text-rose-600 mt-1">{googleUrlError}</p>
                )}
              </div>
            </div>
          </div>

          {/* 2. Message Templates (Tamil & English) */}
          <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#23084E] flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[#5B21B6]" />
                WhatsApp Templates (தமிழ் &amp; English)
              </h3>
              <button
                type="button"
                onClick={() =>
                  updateCfg({
                    englishTemplate: DEFAULT_ENGLISH_BILL_REVIEW_TEMPLATE,
                    tamilTemplate: DEFAULT_TAMIL_BILL_REVIEW_TEMPLATE,
                  })
                }
                className="inline-flex items-center gap-1 text-xs font-bold text-[#4D3F68] hover:text-[#5B21B6]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </button>
            </div>

            {/* 1-click presets */}
            <div className="flex flex-wrap gap-2">
              {WHATSAPP_REVIEW_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    updateCfg({
                      englishTemplate: preset.englishTemplate,
                      tamilTemplate: preset.tamilTemplate,
                    })
                  }
                  className="px-3 py-1.5 rounded-xl bg-[#F4EEFF] hover:bg-[#E7DCFF] border border-[#DDD0F7] text-xs font-bold text-[#23084E] transition"
                  title={preset.description}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Template language switcher */}
            <div className="flex items-center gap-2 border-b border-[#E5DDF5] pb-2">
              <button
                type="button"
                onClick={() => setActiveEditorLang('ta')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeEditorLang === 'ta'
                    ? 'bg-[#23084E] text-white'
                    : 'bg-[#FAF8FF] text-[#4D3F68]'
                }`}
              >
                தமிழ் Template (Tamil)
              </button>
              <button
                type="button"
                onClick={() => setActiveEditorLang('en')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeEditorLang === 'en'
                    ? 'bg-[#23084E] text-white'
                    : 'bg-[#FAF8FF] text-[#4D3F68]'
                }`}
              >
                English Template
              </button>
            </div>

            <textarea
              rows={8}
              value={activeEditorLang === 'ta' ? cfg.tamilTemplate : cfg.englishTemplate}
              onChange={(e) =>
                updateCfg(
                  activeEditorLang === 'ta'
                    ? { tamilTemplate: e.target.value }
                    : { englishTemplate: e.target.value }
                )
              }
              className="w-full px-3.5 py-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs leading-relaxed font-sans focus:outline-none focus:border-[#5B21B6]"
            />

            {/* Variable Chips */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#4D3F68]">
                Click to insert dynamic field into {activeEditorLang === 'ta' ? 'Tamil' : 'English'} template:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATE_VARIABLE_CHIPS.map((chip) => (
                  <button
                    key={chip.token}
                    type="button"
                    onClick={() => insertToken(chip.token)}
                    className="px-2 py-1 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-mono font-semibold text-[#5B21B6]"
                  >
                    {chip.token}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Bilingual Review Page Text & Quick Tags */}
          <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-[#23084E] flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
              Patient Rating Page Copy &amp; Quick Tags (/review)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  Tamil Heading (தமிழ்)
                </label>
                <input
                  type="text"
                  value={cfg.reviewPageHeadingTa}
                  onChange={(e) => updateCfg({ reviewPageHeadingTa: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  English Heading
                </label>
                <input
                  type="text"
                  value={cfg.reviewPageHeadingEn}
                  onChange={(e) => updateCfg({ reviewPageHeadingEn: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  Tamil Thank-You Note
                </label>
                <textarea
                  rows={2}
                  value={cfg.thankYouNoteTa}
                  onChange={(e) => updateCfg({ thankYouNoteTa: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                  English Thank-You Note
                </label>
                <textarea
                  rows={2}
                  value={cfg.thankYouNoteEn}
                  onChange={(e) => updateCfg({ thankYouNoteEn: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs"
                />
              </div>
            </div>

            {/* Quick Tags */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E5DDF5]">
              {/* Tamil Tags */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold text-[#5B21B6]">தமிழ் Quick Feedback Tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {cfg.quickTagsTa.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F4EEFF] text-[#23084E] text-[11px] font-semibold"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => removeTag('ta', tag)}
                        className="text-[#5B21B6] hover:text-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newTagTa}
                    onChange={(e) => setNewTagTa(e.target.value)}
                    placeholder="புதிய குறிச் சொல் சேர்க்க..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addTag('ta')}
                    className="px-2.5 py-1.5 rounded-lg bg-[#23084E] text-white text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* English Tags */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold text-[#5B21B6]">English Quick Feedback Tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {cfg.quickTagsEn.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F4EEFF] text-[#23084E] text-[11px] font-semibold"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => removeTag('en', tag)}
                        className="text-[#5B21B6] hover:text-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newTagEn}
                    onChange={(e) => setNewTagEn(e.target.value)}
                    placeholder="Add English quick tag..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addTag('en')}
                    className="px-2.5 py-1.5 rounded-lg bg-[#23084E] text-white text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Live WhatsApp Preview */}
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-2xl bg-white border border-[#E5DDF5] p-5 space-y-4 sticky top-20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Live WhatsApp Preview
              </h3>
              <div className="inline-flex p-0.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[11px] font-bold">
                {(
                  [
                    { id: 'bilingual', label: 'Both' },
                    { id: 'ta', label: 'தமிழ்' },
                    { id: 'en', label: 'English' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreviewLang(opt.id)}
                    className={`px-2.5 py-1 rounded-md transition ${
                      previewLang === opt.id
                        ? 'bg-[#23084E] text-white'
                        : 'text-[#4D3F68]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Simulated WhatsApp Chat Window */}
            <div className="rounded-2xl overflow-hidden border border-emerald-200 shadow-inner">
              <div className="bg-[#075E54] text-white px-4 py-2.5 flex items-center gap-2.5 text-xs">
                <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center font-bold">
                  KN
                </div>
                <div>
                  <div className="font-bold leading-tight">{draft.clinicProfile.brandName.en}</div>
                  <div className="text-[10px] text-emerald-100">Official Bill &amp; Care Support</div>
                </div>
              </div>
              <div className="bg-[#E5DDD5] p-4 max-h-[420px] overflow-y-auto">
                <div className="bg-[#DCF8C6] rounded-2xl rounded-tl-sm px-4 py-3 shadow-xs text-[12px] leading-relaxed text-[#111827] whitespace-pre-wrap break-words">
                  {previewResult.message}
                  <div className="text-right text-[10px] text-emerald-900/60 mt-1.5 font-mono">
                    Just now ✓✓
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Links */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href={`${origin}/review?lang=ta&inv=${SAMPLE_INVOICE.invoiceNumber}&name=Arun+Kumar&service=Physiotherapy&amount=800`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B21B6] hover:underline"
              >
                Preview தமிழ் Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={`${origin}/review?lang=en&inv=${SAMPLE_INVOICE.invoiceNumber}&name=Arun+Kumar&service=Physiotherapy&amount=800`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B21B6] hover:underline"
              >
                Preview English Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] p-3 text-[11px] text-[#4D3F68] space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-[#23084E]">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Zero Data Loss Cloud Sync
              </div>
              <p>
                All templates, Tamil/English tags, and Google review settings are saved inside
                your cloud clinic profile—they remain active across every device and publish.
              </p>
              {cfg.lowRatingPrivateFollowup && (
                <p className="flex items-center gap-1 text-rose-700 font-semibold pt-0.5">
                  <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                  1–3★ feedback routes directly to clinic WhatsApp for quick care follow-up.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                updateCfg(DEFAULT_WHATSAPP_BILL_REVIEW_CONFIG)
              }
              className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700"
            >
              Restore All Default Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
