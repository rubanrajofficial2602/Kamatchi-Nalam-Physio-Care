import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Send,
  Star,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import {
  BillReviewInvoiceInput,
  buildWhatsAppSendUrl,
  composeBillReviewWhatsAppMessage,
  resolveWhatsAppBillReviewConfig,
  WhatsAppReviewLang,
} from '../lib/whatsappBillReview';

interface WhatsAppBillReviewModalProps {
  invoice: BillReviewInvoiceInput | null;
  cms: ClinicCmsConfig;
  currency: string;
  onClose: () => void;
  onMarkedSent?: (invoiceId: string) => void;
}

export function WhatsAppBillReviewModal({
  invoice,
  cms,
  currency,
  onClose,
  onMarkedSent,
}: WhatsAppBillReviewModalProps) {
  const cfg = useMemo(
    () => resolveWhatsAppBillReviewConfig(cms.features.whatsappBillReview),
    [cms.features.whatsappBillReview]
  );

  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState<WhatsAppReviewLang>(cfg.defaultLanguage);
  const [includeItems, setIncludeItems] = useState(cfg.includeItemizedBill);
  const [includeReview, setIncludeReview] = useState(cfg.includeReviewRequest);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState<'msg' | 'link' | null>(null);

  useEffect(() => {
    if (!invoice) return;
    setPhone(invoice.patientPhone || '');
    setLanguage(cfg.defaultLanguage);
    setIncludeItems(cfg.includeItemizedBill);
    setIncludeReview(cfg.includeReviewRequest);
    setCopied(null);
  }, [invoice, cfg.defaultLanguage, cfg.includeItemizedBill, cfg.includeReviewRequest]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kamatchinalamphysio.in';

  const generated = useMemo(() => {
    if (!invoice) return { message: '', reviewUrl: '' };
    return composeBillReviewWhatsAppMessage({
      config: cfg,
      language,
      invoice,
      clinicNameEn: cms.clinicProfile.brandName.en,
      clinicNameTa: cms.clinicProfile.brandName.ta,
      clinicPhone: cms.clinicProfile.phoneValue,
      currency,
      origin,
      includeItemizedBill: includeItems,
      includeReviewRequest: includeReview,
    });
  }, [invoice, cfg, language, cms.clinicProfile.brandName, cms.clinicProfile.phoneValue, currency, origin, includeItems, includeReview]);

  useEffect(() => {
    if (!invoice) return;
    setMessage(generated.message);
  }, [invoice, generated.message]);

  if (!invoice) return null;

  const waUrl = buildWhatsAppSendUrl(phone, cfg.countryCode, message);
  const hasValidPhone = phone.replace(/\D/g, '').length >= 7;

  const handleCopy = async (kind: 'msg' | 'link') => {
    try {
      await navigator.clipboard.writeText(kind === 'msg' ? message : generated.reviewUrl);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Send Bill & Review Request on WhatsApp"
      className="no-print fixed inset-0 z-[95] flex items-center justify-center p-4 bg-[#0E0720]/70 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-[#E5DDF5] overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F5132] via-[#128C7E] to-[#075E54] px-6 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-extrabold leading-tight truncate">
                Send Bill &amp; Review Request (WhatsApp)
              </h2>
              <p className="text-xs text-emerald-100 truncate">
                {invoice.invoiceNumber} · {invoice.patientName} ·{' '}
                {currency}
                {Math.round(invoice.amountPaid)} paid
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Status chip */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {invoice.balanceDue <= 0
                ? 'Payment Completed — Ready to send receipt & ask for rating!'
                : `Partial Payment (${currency}${Math.round(invoice.balanceDue)} balance remaining)`}
            </span>
            <span className="font-mono font-bold text-emerald-800">{invoice.paymentMethod}</span>
          </div>

          {/* Phone + Language */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                Patient WhatsApp Number (+{cfg.countryCode})
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-sm font-mono focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#4D3F68] mb-1">
                Message Language (தமிழ் / English)
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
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
                    onClick={() => setLanguage(opt.id)}
                    className={`py-1.5 rounded-lg text-xs font-bold transition ${
                      language === opt.id
                        ? 'bg-[#23084E] text-white'
                        : 'text-[#4D3F68] hover:text-[#23084E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Toggle Pills */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-[#23084E]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeItems}
                onChange={(e) => setIncludeItems(e.target.checked)}
                className="rounded text-[#5B21B6]"
              />
              Include Itemized Bill
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeReview}
                onChange={(e) => setIncludeReview(e.target.checked)}
                className="rounded text-[#5B21B6]"
              />
              <span className="inline-flex items-center gap-1">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                Ask for Rating &amp; Review (Tamil + English link)
              </span>
            </label>
          </div>

          {/* Editable Message Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-[#4D3F68]">
                WhatsApp Message Preview (Editable before sending)
              </label>
              <div className="flex items-center gap-2">
                <a
                  href={generated.reviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5B21B6] hover:underline"
                >
                  Open Review Page
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
            <textarea
              rows={9}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-3 rounded-2xl bg-[#ECFDF5]/60 border border-emerald-200 text-xs sm:text-[13px] leading-relaxed font-sans text-[#111827] focus:outline-none focus:border-emerald-600"
            />
            {!hasValidPhone && (
              <p className="text-[11px] font-semibold text-amber-700">
                No phone number entered — WhatsApp will open so you can pick the patient contact manually.
              </p>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 bg-[#FAF8FF] border-t border-[#E5DDF5] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('msg')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-bold text-[#23084E]"
            >
              {copied === 'msg' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#5B21B6]" />
              )}
              {copied === 'msg' ? 'Copied!' : 'Copy Message'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('link')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-bold text-[#23084E]"
            >
              {copied === 'link' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Star className="w-3.5 h-3.5 text-amber-500" />
              )}
              {copied === 'link' ? 'Link Copied!' : 'Copy Review Link'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white border border-[#E5DDF5] text-xs font-bold text-[#4D3F68] hover:text-[#23084E]"
            >
              Skip
            </button>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                onMarkedSent?.(invoice.id);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#128C7E] hover:bg-[#0E7267] text-white text-xs font-extrabold shadow-md transition"
            >
              <Send className="w-3.5 h-3.5" />
              Send Bill &amp; Review on WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}


