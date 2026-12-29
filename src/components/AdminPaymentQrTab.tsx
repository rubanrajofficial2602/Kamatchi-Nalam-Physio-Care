import { ChangeEvent, Dispatch, SetStateAction, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ImagePlus,
  QrCode,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  ClinicCmsConfig,
  DEFAULT_CMS_CONFIG,
  UpiQrConfig,
} from '../data/defaultCmsConfig';
import {
  buildUpiPaymentUri,
  downloadUpiQrStandeePng,
  generateUpiQrDataUrl,
  isValidUpiVpa,
  resolveUpiQrConfig,
} from '../lib/upiPayment';

interface AdminPaymentQrTabProps {
  draft: ClinicCmsConfig;
  setDraft: Dispatch<SetStateAction<ClinicCmsConfig>>;
  savingCms: boolean;
  onSaveCms: (cfg: ClinicCmsConfig, message?: string) => Promise<void>;
}

async function compressQrImageToDataUrl(file: File): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = rawUrl;
    });
    const maxDim = 680;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 360) * scale));
    const height = Math.max(1, Math.round((img.height || 360) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const mime of ['image/webp', 'image/png', 'image/jpeg']) {
      for (const quality of [0.88, 0.72, 0.56]) {
        const out = canvas.toDataURL(mime, quality);
        if (out && out.length <= 210000) {
          return out;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function AdminPaymentQrTab({
  draft,
  setDraft,
  savingCms,
  onSaveCms,
}: AdminPaymentQrTabProps) {
  const currency = draft.deskPortal?.currencySymbol || '₹';
  const clinicBrand = draft.clinicProfile.brandName.en || 'Kamatchi Nalam Physio Care';

  const upiCfg = useMemo(
    () => resolveUpiQrConfig(draft.deskPortal, clinicBrand),
    [draft.deskPortal, clinicBrand]
  );

  const [testAmount, setTestAmount] = useState<string>('600');
  const [testNote, setTestNote] = useState<string>('Sample Patient Bill');
  const [previewQrUrl, setPreviewQrUrl] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedState, setCopiedState] = useState<'upi' | 'uri' | null>(null);

  const updateUpi = (patch: Partial<UpiQrConfig>) => {
    setDraft((prev) => {
      const prevDesk = prev.deskPortal || DEFAULT_CMS_CONFIG.deskPortal;
      const current = resolveUpiQrConfig(prevDesk, prev.clinicProfile.brandName.en);
      const nextUpi: UpiQrConfig = {
        ...current,
        ...patch,
      };
      return {
        ...prev,
        deskPortal: {
          ...prevDesk,
          upiId: nextUpi.upiId,
          upiMerchantName: nextUpi.merchantName,
          upiQrConfig: nextUpi,
        },
      };
    });
  };

  const vpaValid = isValidUpiVpa(upiCfg.upiId);
  const numericTestAmt = Math.max(0, Number(testAmount) || 0);

  const liveUpiUri = useMemo(() => {
    if (!upiCfg.upiId.trim()) return '';
    return buildUpiPaymentUri({
      upiId: upiCfg.upiId,
      merchantName: upiCfg.merchantName || clinicBrand,
      merchantCode: upiCfg.merchantCode,
      amount: numericTestAmt,
      includeAmount: upiCfg.qrMode === 'dynamic_amount',
      transactionNote: upiCfg.transactionNote,
      referenceLabel: testNote,
    });
  }, [
    upiCfg.upiId,
    upiCfg.merchantName,
    upiCfg.merchantCode,
    upiCfg.qrMode,
    upiCfg.transactionNote,
    clinicBrand,
    numericTestAmt,
    testNote,
  ]);

  useEffect(() => {
    if (upiCfg.qrMode === 'custom_uploaded' && upiCfg.customQrDataUrl) {
      setPreviewQrUrl(upiCfg.customQrDataUrl);
      return;
    }
    if (!liveUpiUri) {
      setPreviewQrUrl('');
      return;
    }
    let active = true;
    generateUpiQrDataUrl(liveUpiUri, 280)
      .then((url) => {
        if (active) setPreviewQrUrl(url);
      })
      .catch(() => {
        if (active) setPreviewQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiCfg.qrMode, upiCfg.customQrDataUrl, liveUpiUri]);

  const handleUploadCustomQr = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setUploadError(null);
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('QR image must be 4MB or smaller.');
      return;
    }
    const compressed = await compressQrImageToDataUrl(file);
    if (!compressed) {
      setUploadError('Could not process QR image. Please try a cleaner PNG or JPG file.');
      return;
    }
    updateUpi({
      qrMode: 'custom_uploaded',
      customQrDataUrl: compressed,
    });
  };

  const copyText = (kind: 'upi' | 'uri', val: string) => {
    if (!val) return;
    void navigator.clipboard?.writeText(val).then(() => {
      setCopiedState(kind);
      window.setTimeout(() => setCopiedState((prev) => (prev === kind ? null : prev)), 2000);
    });
  };

  const isReadyForClinic =
    upiCfg.enabled &&
    (Boolean(upiCfg.upiId.trim()) ||
      (upiCfg.qrMode === 'custom_uploaded' && Boolean(upiCfg.customQrDataUrl)));

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B21B6]">
            <ShieldCheck className="w-4 h-4" />
            Doctor &amp; Owner Controlled Payment QR Hub
          </div>
          <h2 className="font-display text-xl font-bold text-[#23084E]">
            UPI Payment QR Settings &amp; Management
          </h2>
          <p className="text-xs text-[#4D3F68] max-w-2xl">
            Configure your clinic&apos;s official UPI VPA, merchant details, QR generation behavior,
            and custom standee QR image. Whenever reception selects <strong>UPI</strong> while
            generating a bill or collecting a balance, the Clinic Portal automatically displays this
            Scan-to-Pay QR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              !upiCfg.enabled
                ? 'bg-slate-100 text-slate-700 border border-slate-200'
                : isReadyForClinic
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {!upiCfg.enabled
              ? 'UPI QR Disabled'
              : isReadyForClinic
                ? 'Active in Clinic Billing'
                : 'Setup Required (Add UPI ID)'}
          </span>
          <button
            type="button"
            disabled={savingCms}
            onClick={() =>
              void onSaveCms(
                draft,
                'UPI Payment QR settings published permanently to Clinic Portal & Cloud.'
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#5B21B6] to-[#6D28D9] hover:from-[#4C1D95] hover:to-[#5B21B6] disabled:opacity-60 text-white text-xs font-semibold shadow-sm"
          >
            <Save className="w-4 h-4" />
            {savingCms ? 'Saving...' : 'Save Payment QR Settings'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Full Admin Configuration */}
        <div className="lg:col-span-7 space-y-6">
          {/* Master Toggle + Identity */}
          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-5">
            <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer">
              <div>
                <div className="text-sm font-bold text-[#23084E]">
                  Enable Automatic UPI Scan-to-Pay QR in Clinic Portal
                </div>
                <div className="text-xs text-[#4D3F68] mt-0.5">
                  Automatically generates a live payment QR when Payment Mode = UPI during billing
                  or balance settlement.
                </div>
              </div>
              <input
                type="checkbox"
                checked={upiCfg.enabled}
                onChange={(e) => updateUpi({ enabled: e.target.checked })}
                className="w-5 h-5 accent-[#5B21B6] shrink-0"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-[#23084E]">
                    Official Clinic UPI ID (VPA) *
                  </label>
                  {upiCfg.upiId.trim() && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                        vpaValid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {vpaValid ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Valid UPI format
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-3.5 h-3.5" /> Check format (e.g. name@bank)
                        </>
                      )}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={120}
                  value={upiCfg.upiId}
                  onChange={(e) => updateUpi({ upiId: e.target.value })}
                  placeholder="e.g. kamatchinalam@okicici or 9840072610@ybl"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                />
                <p className="text-[11px] text-[#4D3F68] mt-1">
                  Works with Google Pay (@okicici, @okaxis, @oksbi), PhonePe (@ybl, @ibl), Paytm
                  (@paytm, @ptsbi), BHIM, and all Indian bank UPI VPAs.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">
                  Payee / Merchant Name (Shown in UPI App)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={upiCfg.merchantName}
                  onChange={(e) => updateUpi({ merchantName: e.target.value })}
                  placeholder={clinicBrand}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">
                  Merchant Category Code (MCC · Optional)
                </label>
                <input
                  type="text"
                  maxLength={8}
                  value={upiCfg.merchantCode}
                  onChange={(e) =>
                    updateUpi({ merchantCode: e.target.value.replace(/[^0-9]/g, '').slice(0, 6) })
                  }
                  placeholder="8099 (Medical Services)"
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">
                  Transaction Note Prefix
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={upiCfg.transactionNote}
                  onChange={(e) => updateUpi({ transactionNote: e.target.value })}
                  placeholder="Physiotherapy Care Bill"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#23084E] mb-1">
                  Counter Scan Instructions
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={upiCfg.instructions}
                  onChange={(e) => updateUpi({ instructions: e.target.value })}
                  placeholder="Scan using Google Pay, PhonePe, Paytm or any UPI app."
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl focus:outline-none focus:border-[#5B21B6]"
                />
              </div>
            </div>
          </div>

          {/* QR Generation Mode */}
          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#23084E]">
                QR Code Generation Mode
              </h3>
              <p className="text-xs text-[#4D3F68] mt-0.5">
                Choose how the Clinic Desk Billing screen builds the Scan-to-Pay QR code.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    id: 'dynamic_amount',
                    title: 'Dynamic Amount QR',
                    badge: 'Recommended',
                    desc: 'Locks exact bill/collected amount & patient name inside QR automatically.',
                  },
                  {
                    id: 'static_qr',
                    title: 'Open-Amount UPI QR',
                    badge: 'Flexible',
                    desc: 'Encodes clinic UPI ID only so patients type the payment amount manually.',
                  },
                  {
                    id: 'custom_uploaded',
                    title: 'Custom Bank QR',
                    badge: 'Standee Image',
                    desc: 'Displays your uploaded official GPay/PhonePe/Paytm business QR image.',
                  },
                ] as const
              ).map((mode) => {
                const selected = upiCfg.qrMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => updateUpi({ qrMode: mode.id })}
                    className={`text-left p-4 rounded-xl border transition-all space-y-1.5 ${
                      selected
                        ? 'bg-[#F3EEFC] border-[#5B21B6] ring-2 ring-[#5B21B6]/20'
                        : 'bg-[#FAF8FF] border-[#E5DDF5] hover:border-[#5B21B6]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#23084E]">{mode.title}</span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          selected ? 'bg-[#5B21B6] text-white' : 'bg-white text-[#5B21B6]'
                        }`}
                      >
                        {mode.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4D3F68] leading-relaxed">{mode.desc}</p>
                  </button>
                );
              })}
            </div>

            {upiCfg.qrMode === 'custom_uploaded' && (
              <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#23084E]">
                      Official Clinic Bank / Merchant QR Image
                    </div>
                    <div className="text-[11px] text-[#4D3F68]">
                      Upload your cropped PhonePe, Google Pay, Paytm, or bank QR standee image.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{upiCfg.customQrDataUrl ? 'Replace QR Image' : 'Upload QR Image'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleUploadCustomQr(e)}
                        className="sr-only"
                      />
                    </label>
                    {upiCfg.customQrDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateUpi({ customQrDataUrl: '' })}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                {uploadError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {uploadError}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Placement Controls */}
          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              Where UPI QR Appears in Clinic Desk Portal
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {(
                [
                  [
                    'showOnBillForm',
                    'New Bill Generator',
                    'Shows live QR card immediately when UPI is chosen.',
                  ],
                  [
                    'showOnBalanceModal',
                    'Collect Balance Due',
                    'Generates QR when collecting pending patient dues via UPI.',
                  ],
                  [
                    'showOnReceipt',
                    'Invoice / Receipt Modal',
                    'Includes Scan-to-Pay QR on unpaid or UPI receipts.',
                  ],
                ] as const
              ).map(([key, title, sub]) => (
                <label
                  key={key}
                  className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={upiCfg[key]}
                    onChange={(e) => updateUpi({ [key]: e.target.checked })}
                    className="w-4 h-4 mt-0.5 accent-[#5B21B6]"
                  />
                  <div>
                    <div className="font-bold text-[#23084E]">{title}</div>
                    <div className="text-[11px] text-[#4D3F68] mt-0.5 leading-snug">{sub}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Live QR Simulator & Counter Standee Exporter */}
        <div className="lg:col-span-5 bg-white border border-[#E5DDF5] rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#5B21B6]" />
              <h3 className="font-display text-base font-bold text-[#23084E]">
                Live Clinic UPI QR Preview
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6] text-[11px] font-semibold">
              <Sparkles className="w-3 h-3" /> Real-Time
            </span>
          </div>

          {/* Test Amount & Note Controls */}
          <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#4D3F68] mb-1">
                  Test Bill Amount ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={testAmount}
                  onChange={(e) => setTestAmount(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono font-bold bg-white border border-[#E5DDF5] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#4D3F68] mb-1">
                  Test Bill Reference
                </label>
                <input
                  type="text"
                  value={testNote}
                  onChange={(e) => setTestNote(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[400, 600, 1200, 2750, 5000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setTestAmount(String(amt))}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-semibold border transition-colors ${
                    Number(testAmount) === amt
                      ? 'bg-[#23084E] text-white border-[#23084E]'
                      : 'bg-white text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                  }`}
                >
                  {currency}
                  {amt}
                </button>
              ))}
            </div>
          </div>

          {/* Preview Scan-to-Pay Card */}
          <div className="rounded-2xl overflow-hidden border border-[#E5DDF5] shadow-xs">
            <div className="bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white px-5 py-4 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-purple-200">
                Scan &amp; Pay via Any UPI App
              </div>
              <div className="font-display text-base font-bold mt-0.5 truncate">
                {upiCfg.merchantName || clinicBrand}
              </div>
              {upiCfg.upiId.trim() && (
                <div className="font-mono text-xs text-purple-200 mt-0.5 truncate">
                  {upiCfg.upiId}
                </div>
              )}
            </div>

            <div className="bg-[#FAF8FF] p-5 flex flex-col items-center text-center space-y-3">
              {previewQrUrl ? (
                <div className="p-3 bg-white rounded-2xl border border-[#E5DDF5] shadow-xs">
                  <img
                    src={previewQrUrl}
                    alt="Live UPI Payment QR Preview"
                    className="w-48 h-48 object-contain"
                  />
                </div>
              ) : (
                <div className="w-48 h-48 rounded-2xl border border-dashed border-[#D5C7F2] bg-white flex flex-col items-center justify-center p-4 text-xs text-[#4D3F68] space-y-2">
                  <Smartphone className="w-7 h-7 text-[#5B21B6]/60" />
                  <span>
                    {upiCfg.qrMode === 'custom_uploaded'
                      ? 'Upload a custom QR image on the left to preview.'
                      : 'Enter your Clinic UPI ID on the left to generate a live QR.'}
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white border border-[#E5DDF5] font-mono text-sm font-bold text-[#23084E]">
                  {upiCfg.qrMode === 'dynamic_amount' && numericTestAmt > 0
                    ? `Amount Locked: ${currency}${numericTestAmt.toLocaleString('en-IN')}`
                    : upiCfg.qrMode === 'custom_uploaded'
                      ? 'Custom Clinic Standee QR'
                      : 'Open Amount UPI QR'}
                </div>
                <p className="text-[11px] text-[#4D3F68] max-w-xs">{upiCfg.instructions}</p>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              disabled={!upiCfg.upiId.trim()}
              onClick={() => copyText('upi', upiCfg.upiId.trim())}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-[#23084E] font-semibold disabled:opacity-45"
            >
              {copiedState === 'upi' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Copied UPI ID
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Copy UPI ID
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!liveUpiUri}
              onClick={() => copyText('uri', liveUpiUri)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] hover:border-[#5B21B6] text-[#23084E] font-semibold disabled:opacity-45"
            >
              {copiedState === 'uri' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Copied Pay Link
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Copy UPI Pay URI
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!previewQrUrl}
              onClick={() =>
                void downloadUpiQrStandeePng({
                  qrImageUrl: previewQrUrl,
                  clinicName: clinicBrand,
                  merchantName: upiCfg.merchantName || clinicBrand,
                  upiId: upiCfg.upiId,
                  amountLabel:
                    upiCfg.qrMode === 'dynamic_amount' && numericTestAmt > 0
                      ? `${currency}${numericTestAmt.toLocaleString('en-IN')}`
                      : undefined,
                  instructions: upiCfg.instructions,
                  filename: 'clinic-counter-upi-qr.png',
                })
              }
              className="sm:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] disabled:opacity-45 text-white font-semibold"
            >
              <Download className="w-4 h-4" />
              Download Reception Desk QR Standee (.png)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
