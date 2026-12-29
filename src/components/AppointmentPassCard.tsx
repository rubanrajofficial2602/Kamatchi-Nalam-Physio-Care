import { useEffect, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MessageCircle,
  Printer,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CLINIC_IMAGES } from '../data/clinicData';
import { UITranslations } from '../data/translations';
import {
  AppointmentPassData,
  buildWhatsAppConfirmationMessage,
  buildWhatsAppTicketUrl,
  computePassSignature,
  downloadAppointmentIcs,
  downloadAppointmentPassPng,
  downloadAppointmentTicketPdf,
  generatePassQrDataUrl,
  ParsedPassVerification,
} from '../lib/appointmentPass';

interface AppointmentPassCardProps {
  pass: AppointmentPassData;
  t: UITranslations;
  onClose?: () => void;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export function AppointmentPassCard({
  pass,
  t,
  onClose,
  secondaryAction,
}: AppointmentPassCardProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [logoError, setLogoError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [copied, setCopied] = useState(false);

  const signature = computePassSignature(
    pass.bookingCode,
    pass.appointmentDate,
    pass.timeSlot
  );

  useEffect(() => {
    let active = true;
    generatePassQrDataUrl(pass)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [pass]);

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      await downloadAppointmentPassPng(pass);
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadAppointmentTicketPdf(pass);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const waUrl = buildWhatsAppTicketUrl(
    pass.patientPhone,
    buildWhatsAppConfirmationMessage(pass)
  );

  return (
    <div className="space-y-4">
      <div className="printable-appointment-pass bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden shadow-lg shadow-[#23084E]/10 max-w-2xl">
        {/* Royal Violet Header Band */}
        <div className="bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white px-6 py-5 sm:px-8 sm:py-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {!logoError ? (
              <img
                src={pass.logoUrl || CLINIC_IMAGES.logo}
                alt="Clinic Logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-12 h-12 rounded-full object-contain bg-white p-1 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-white text-[#23084E] flex items-center justify-center shrink-0">
                <QrCode className="w-6 h-6" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-purple-200 tracking-wide">
                {t.pass.badgeLabel}
              </p>
              <h3 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                {pass.brandName}
              </h3>
              <p className="text-xs text-purple-100 truncate">
                {pass.specialistName}
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.pass.closeBtn}
              className="no-print w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Pass Body */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Reference & Checksum Strip */}
          <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold text-[#5B21B6] mb-1">
                {t.booking.bookingCodeLabel}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-2xl font-bold text-[#23084E] tabular-nums tracking-tight">
                  {pass.bookingCode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(pass.bookingCode);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  aria-label="Copy booking reference"
                  className="no-print p-1.5 text-[#5B21B6] hover:bg-[#F3EEFC] rounded-md transition-colors"
                >
                  <Copy className="w-4 h-4" />
                </button>
                {copied && (
                  <span className="no-print text-[11px] font-medium text-[#5B21B6]">
                    Copied
                  </span>
                )}
              </div>
            </div>

            <div className="text-left sm:text-right">
              <div className="font-mono text-xs font-semibold text-[#4D3F68] tabular-nums">
                {signature}
              </div>
              <div className="text-xs font-semibold text-[#5B21B6] capitalize mt-0.5">
                {pass.status || 'Confirmed'}
              </div>
            </div>
          </div>

          {/* Patient & Slot Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-xs text-[#4D3F68] mb-0.5">
                {t.pass.patientLabel}
              </div>
              <div className="font-semibold text-[#170F26]">
                {pass.patientName}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#4D3F68] mb-0.5">
                {t.pass.dateLabel} · {t.pass.timeLabel}
              </div>
              <div className="font-mono font-semibold text-[#170F26] tabular-nums">
                {pass.appointmentDate} · {pass.timeSlot}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#4D3F68] mb-0.5">
                {t.pass.serviceLabel}
              </div>
              <div className="font-semibold text-[#170F26]">
                {pass.serviceTitle}
              </div>
            </div>

            {pass.patientPhone && (
              <div>
                <div className="text-xs text-[#4D3F68] mb-0.5">
                  {t.pass.phoneLabel}
                </div>
                <div className="font-mono font-semibold text-[#170F26] tabular-nums">
                  {pass.patientPhone}
                </div>
              </div>
            )}
          </div>

          {(pass.painScore || pass.isPostFracture) && (
            <div className="text-xs font-medium text-[#5B21B6] flex flex-wrap items-center gap-2 pt-1">
              {typeof pass.painScore === 'number' && (
                <span>Pain Intensity: {pass.painScore}/10</span>
              )}
              {typeof pass.painScore === 'number' && pass.isPostFracture && (
                <span aria-hidden="true">·</span>
              )}
              {pass.isPostFracture && (
                <span>Post-Fracture Bone Rehabilitation</span>
              )}
            </div>
          )}

          {/* Perforated Ticket Divider */}
          <div className="border-t-2 border-dashed border-[#D5C7F2]" />

          {/* QR Code Verification Block */}
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="w-36 h-36 rounded-xl border-2 border-[#5B21B6] bg-white p-2 flex items-center justify-center shrink-0">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR verification code for booking ${pass.bookingCode}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-10 h-10 text-[#5B21B6]" />
              )}
            </div>

            <div className="space-y-2 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2 text-sm font-bold text-[#23084E]">
                <ShieldCheck className="w-4 h-4 text-[#5B21B6] shrink-0" />
                <span>{t.pass.qrTitle}</span>
              </div>
              <p className="text-xs text-[#4D3F68] leading-relaxed">
                {t.pass.qrHint}
              </p>
              <p className="text-xs text-[#4D3F68] leading-relaxed">
                {t.pass.arriveNote}
              </p>
              <div className="pt-1 text-xs text-[#23084E] font-medium">
                {pass.clinicAddress} ·{' '}
                <span className="font-mono text-[#5B21B6]">{pass.clinicPhone}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Action Buttons (Hidden when printing) */}
      <div className="no-print grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 max-w-2xl">
        <motion.button
          type="button"
          disabled={downloading}
          whileHover={downloading ? undefined : { y: -1 }}
          whileTap={downloading ? undefined : { scale: 0.98 }}
          transition={{ duration: 0.14 }}
          onClick={() => void handleDownloadPng()}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 bg-[#5B21B6] hover:bg-[#4C1D95] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[44px]"
        >
          <Download className="w-4 h-4" />
          {downloading ? t.pass.downloadingBtn : t.pass.downloadPngBtn}
        </motion.button>

        <motion.button
          type="button"
          disabled={downloadingPdf}
          whileHover={downloadingPdf ? undefined : { y: -1 }}
          whileTap={downloadingPdf ? undefined : { scale: 0.98 }}
          transition={{ duration: 0.14 }}
          onClick={() => void handleDownloadPdf()}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 bg-[#23084E] hover:bg-[#170536] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[44px]"
        >
          <FileText className="w-4 h-4" />
          {downloadingPdf ? 'Generating PDF...' : 'PDF Ticket'}
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.14 }}
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-sm font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[44px]"
        >
          <Printer className="w-4 h-4 text-[#5B21B6]" />
          {t.pass.printBtn}
        </motion.button>

        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[44px]"
        >
          <MessageCircle className="w-4 h-4" />
          WhatsApp Ticket
        </a>

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.14 }}
          onClick={() => downloadAppointmentIcs(pass)}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#4D3F68] hover:text-[#23084E] text-sm font-medium rounded-lg transition-colors whitespace-nowrap min-h-[44px]"
        >
          <CalendarPlus className="w-4 h-4 text-[#5B21B6]" />
          {t.pass.addCalendarBtn}
        </motion.button>

        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            className="sm:ml-auto text-center text-sm font-semibold text-[#5B21B6] hover:text-[#23084E] px-2 py-2.5 transition-colors whitespace-nowrap min-h-[44px]"
          >
            {secondaryAction.label}
          </button>
        )}
      </div>
    </div>
  );
}

interface AppointmentPassModalProps {
  pass: AppointmentPassData | null;
  t: UITranslations;
  onClose: () => void;
}

export function AppointmentPassModal({
  pass,
  t,
  onClose,
}: AppointmentPassModalProps) {
  return (
    <AnimatePresence>
      {pass && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="printable-modal fixed inset-0 z-50 bg-[#170F26]/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-2xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <AppointmentPassCard pass={pass} t={t} onClose={onClose} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface PassVerificationModalProps {
  verification: ParsedPassVerification | null;
  brandName: string;
  t: UITranslations;
  onDismiss: () => void;
}

export function PassVerificationModal({
  verification,
  brandName,
  t,
  onDismiss,
}: PassVerificationModalProps) {
  return (
    <AnimatePresence>
      {verification && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-[#170F26]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={onDismiss}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-white border border-[#E5DDF5] rounded-2xl shadow-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#23084E] text-white px-6 py-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold text-purple-200">
                  {brandName}
                </p>
                <h3 className="font-display text-lg font-bold">
                  {t.pass.verifiedBannerTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={onDismiss}
                aria-label={t.pass.closeBtn}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div
                className={`p-4 rounded-xl border flex items-start gap-3 ${
                  verification.validSignature
                    ? 'bg-[#FAF8FF] border-[#E5DDF5] text-[#23084E]'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {verification.validSignature ? (
                  <CheckCircle2 className="w-5 h-5 text-[#5B21B6] shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div className="text-xs font-semibold leading-relaxed">
                  {verification.validSignature
                    ? t.pass.verifiedValid
                    : t.pass.verifiedInvalid}
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between border-b border-[#E5DDF5] pb-2">
                  <span className="text-xs text-[#4D3F68]">
                    {t.booking.bookingCodeLabel}
                  </span>
                  <span className="font-mono font-bold text-[#23084E] tabular-nums">
                    {verification.bookingCode}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#E5DDF5] pb-2">
                  <span className="text-xs text-[#4D3F68]">
                    {t.pass.patientLabel}
                  </span>
                  <span className="font-semibold text-[#170F26]">
                    {verification.patientName}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#E5DDF5] pb-2">
                  <span className="text-xs text-[#4D3F68]">
                    {t.pass.serviceLabel}
                  </span>
                  <span className="font-semibold text-[#170F26] text-right">
                    {verification.serviceTitle}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#E5DDF5] pb-2">
                  <span className="text-xs text-[#4D3F68]">
                    {t.pass.dateLabel} · {t.pass.timeLabel}
                  </span>
                  <span className="font-mono font-semibold text-[#170F26] tabular-nums">
                    {verification.appointmentDate} · {verification.timeSlot}
                  </span>
                </div>
                {verification.signature && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#4D3F68]">Signature</span>
                    <span className="font-mono text-xs text-[#5B21B6]">
                      {verification.signature}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onDismiss}
                className="w-full py-3 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-sm font-semibold rounded-lg transition-colors"
              >
                {t.pass.dismissVerify}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
