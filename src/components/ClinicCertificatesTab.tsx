import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  FileBadge2,
  FileCheck2,
  FileText,
  History,
  MessageCircle,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Stamp,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import {
  buildCertificateDraftFromPatient,
  buildCertificateNumber,
  buildCertificateWhatsAppUrl,
  calcInclusiveDays,
  CERTIFICATE_TYPE_META,
  CertificateDocType,
  CertificateExportFormat,
  CertificateTemplateStyle,
  ClinicCertificateDraft,
  exportCertificateDocument,
  generateCertificateQrDataUrl,
  loadSavedCertificates,
  saveCertificatesList,
  TEMPLATE_PALETTES,
} from '../lib/certificatesExport';
import {
  buildClinicMetaFromCms,
  DoctorSealSignConfig,
  loadDoctorSealConfig,
  saveDoctorSealConfig,
} from '../lib/finalSummaryExport';
import { DeskStoreSnapshot, RegisteredPatient } from '../types/clinicDesk';

interface ClinicCertificatesTabProps {
  cms: ClinicCmsConfig;
  snapshot: DeskStoreSnapshot;
  selectedPatientId: string;
  onSelectPatientId: (id: string) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

const MEDICAL_CATEGORIES = [
  'Under Active Physiotherapy Care & Rest Recommended',
  'Medical Leave / Sick Leave Certificate',
  'Post-Injury / Post-Fracture Recovery Rest Advised',
  'Light Duty / Ergonomic Modification Recommended',
];

const FITNESS_CATEGORIES = [
  'Fit to Resume Full Duty / Normal Activities',
  'Fit for Light / Modified Duty',
  'Fit for Sports, Gym & Physical Activity',
  'Fit for College / School / Examinations',
  'Fit for Travel & Commuting',
  'Post-Fracture Functional Recovery Clearance',
];

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function readCompressedPhoto(file: File, maxDim = 280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function CertSealPreview({ seal, colorHex }: { seal: DoctorSealSignConfig; colorHex: string }) {
  if (seal.sealImageDataUrl) {
    return (
      <img
        src={seal.sealImageDataUrl}
        alt="Doctor Official Seal"
        className="w-24 h-24 object-contain mx-auto"
      />
    );
  }
  if (seal.sealStyle === 'rectangular') {
    return (
      <div
        className="inline-block rounded-lg px-3.5 py-2 text-center min-w-[160px]"
        style={{ border: `2.5px double ${colorHex}`, color: colorHex }}
      >
        <div className="text-[9px] font-extrabold leading-tight">{seal.sealTitle}</div>
        <div className="text-[7px] font-bold mt-0.5">{seal.sealSubtitle}</div>
        <div className="my-1 border-t" style={{ borderColor: colorHex }} />
        <div className="text-[9px] font-extrabold">{seal.doctorName}</div>
        <div className="text-[7.5px] font-bold">REG: {seal.regNumber}</div>
      </div>
    );
  }
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="106" height="106" viewBox="0 0 112 112" className="mx-auto block">
      <circle cx="56" cy="56" r="52" fill="none" stroke={colorHex} strokeWidth="2.2" />
      <circle cx="56" cy="56" r="46" fill="none" stroke={colorHex} strokeWidth="0.9" strokeDasharray="3,2" />
      <circle cx="56" cy="56" r="29" fill="none" stroke={colorHex} strokeWidth="1" />
      <text x="56" y="47" textAnchor="middle" fontSize="6" fontWeight="800" fill={colorHex}>
        OFFICIAL
      </text>
      <text x="56" y="57" textAnchor="middle" fontSize="8.2" fontWeight="900" fill={colorHex}>
        VERIFIED
      </text>
      <text x="56" y="67" textAnchor="middle" fontSize="5.4" fontWeight="700" fill={colorHex}>
        {`REG: ${seal.regNumber}`}
      </text>
      <text x="56" y="96" textAnchor="middle" fontSize="5.2" fontWeight="700" fill={colorHex}>
        {seal.sealCity.slice(0, 18)}
      </text>
    </svg>
  );
}

export function ClinicCertificatesTab({
  cms,
  snapshot,
  selectedPatientId,
  onSelectPatientId,
  onNotify,
}: ClinicCertificatesTabProps) {
  const clinicMeta = useMemo(() => buildClinicMetaFromCms(cms), [cms]);
  const [docType, setDocType] = useState<CertificateDocType>('medical');
  const [patientSearch, setPatientSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | CertificateDocType>('all');
  const [showSealEdit, setShowSealEdit] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [busyExport, setBusyExport] = useState<CertificateExportFormat | null>(null);

  const [sealConfig, setSealConfig] = useState<DoctorSealSignConfig>(() =>
    loadDoctorSealConfig(cms)
  );
  const [register, setRegister] = useState<ClinicCertificateDraft[]>(() =>
    loadSavedCertificates()
  );

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    return snapshot.patients.filter((p) => {
      if (!q) return true;
      return (
        (p.fullName || '').toLowerCase().includes(q) ||
        (p.patientCode || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.primaryCondition || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.patients, patientSearch]);

  const selectedPatient: RegisteredPatient | null = useMemo(() => {
    if (selectedPatientId) {
      const found = snapshot.patients.find((p) => p.id === selectedPatientId);
      if (found) return found;
    }
    return snapshot.patients[0] || null;
  }, [selectedPatientId, snapshot.patients]);

  const [draft, setDraft] = useState<ClinicCertificateDraft | null>(() => {
    if (!selectedPatient) return null;
    return buildCertificateDraftFromPatient(selectedPatient, 'medical', snapshot, cms);
  });

  // Rebuild draft whenever patient or document type changes
  useEffect(() => {
    if (!selectedPatient) {
      setDraft(null);
      return;
    }
    setDraft(buildCertificateDraftFromPatient(selectedPatient, docType, snapshot, cms));
  }, [selectedPatient?.id, docType]);

  // Keep QR code freshly generated whenever key certificate fields change
  useEffect(() => {
    let active = true;
    if (!draft) {
      setQrDataUrl('');
      return;
    }
    void generateCertificateQrDataUrl(draft, clinicMeta, sealConfig).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [
    draft?.certificateNumber,
    draft?.patientName,
    draft?.patientCode,
    draft?.docType,
    draft?.issueDate,
    draft?.status,
    clinicMeta.brandName,
    sealConfig.doctorName,
    sealConfig.regNumber,
  ]);

  const updateSeal = (patch: Partial<DoctorSealSignConfig>) => {
    setSealConfig((prev) => {
      const next = { ...prev, ...patch };
      saveDoctorSealConfig(next);
      return next;
    });
  };

  const updateDraft = (patch: Partial<ClinicCertificateDraft>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
      if (patch.fromDate !== undefined || patch.toDate !== undefined) {
        next.restDays = calcInclusiveDays(next.fromDate, next.toDate);
      }
      return next;
    });
  };

  const handlePhotoUpload = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file || !file.type.startsWith('image/')) {
      onNotify('err', 'Please select a valid photo image (PNG/JPG/WebP).');
      return;
    }
    try {
      const dataUrl = await readCompressedPhoto(file, 280);
      updateDraft({ patientPhotoDataUrl: dataUrl });
      onNotify('ok', 'Patient ID photo attached.');
    } catch {
      onNotify('err', 'Could not read patient photo.');
    }
  };

  const handleSaveToRegister = () => {
    if (!draft) return;
    const stamped: ClinicCertificateDraft = { ...draft, updatedAt: new Date().toISOString() };
    setRegister((prev) => {
      const exists = prev.some((x) => x.id === stamped.id);
      const next = exists
        ? prev.map((x) => (x.id === stamped.id ? stamped : x))
        : [stamped, ...prev];
      saveCertificatesList(next);
      return next;
    });
    onNotify('ok', `Saved ${draft.certificateNumber} to Issued Certificates Register.`);
  };

  const handleDeleteRecord = (id: string) => {
    setRegister((prev) => {
      const next = prev.filter((x) => x.id !== id);
      saveCertificatesList(next);
      return next;
    });
    onNotify('ok', 'Certificate removed from register.');
  };

  const handleToggleVoid = (rec: ClinicCertificateDraft) => {
    const nextStatus: 'issued' | 'void' = rec.status === 'void' ? 'issued' : 'void';
    setRegister((prev) => {
      const next = prev.map((x) =>
        x.id === rec.id ? { ...x, status: nextStatus, updatedAt: new Date().toISOString() } : x
      );
      saveCertificatesList(next);
      return next;
    });
    if (draft?.id === rec.id) updateDraft({ status: nextStatus });
    onNotify('ok', nextStatus === 'void' ? 'Marked certificate as VOID.' : 'Restored to ISSUED.');
  };

  const handleExport = async (format: CertificateExportFormat) => {
    if (!draft) return;
    setBusyExport(format);
    try {
      const fileName = await exportCertificateDocument(format, draft, clinicMeta, sealConfig, qrDataUrl);
      onNotify('ok', `Downloaded ${fileName}`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyExport(null);
    }
  };

  const whatsAppUrl = useMemo(() => {
    if (!draft) return '';
    return buildCertificateWhatsAppUrl(draft, clinicMeta, sealConfig);
  }, [draft, clinicMeta, sealConfig]);

  const counts = useMemo(() => {
    return {
      total: register.length,
      medical: register.filter((r) => r.docType === 'medical').length,
      fitness: register.filter((r) => r.docType === 'fitness').length,
      patientId: register.filter((r) => r.docType === 'patient_id').length,
    };
  }, [register]);

  const filteredRegister = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return register.filter((r) => {
      if (historyFilter !== 'all' && r.docType !== historyFilter) return false;
      if (!q) return true;
      return (
        r.patientName.toLowerCase().includes(q) ||
        r.certificateNumber.toLowerCase().includes(q) ||
        r.patientCode.toLowerCase().includes(q) ||
        r.diagnosis.toLowerCase().includes(q)
      );
    });
  }, [register, historySearch, historyFilter]);

  const pal = draft ? TEMPLATE_PALETTES[draft.templateStyle] : TEMPLATE_PALETTES.navy_gold;
  const meta = draft ? CERTIFICATE_TYPE_META[draft.docType] : CERTIFICATE_TYPE_META.medical;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B5B87] font-semibold">
            <span>Total Issued</span>
            <FileBadge2 className="w-4 h-4 text-[#5B21B6]" />
          </div>
          <div className="text-2xl font-display font-bold text-[#23084E] mt-1">{counts.total}</div>
          <div className="text-[11px] text-[#6B5B87]">Saved in Register</div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-amber-900 font-semibold">
            <span>Medical Certificates</span>
            <FileCheck2 className="w-4 h-4 text-amber-700" />
          </div>
          <div className="text-2xl font-display font-bold text-amber-950 mt-1">{counts.medical}</div>
          <div className="text-[11px] text-amber-800">Sick leave &amp; rest</div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-emerald-900 font-semibold">
            <span>Fitness Certificates</span>
            <Award className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-display font-bold text-emerald-950 mt-1">{counts.fitness}</div>
          <div className="text-[11px] text-emerald-800">Duty / sports / travel</div>
        </div>
        <div className="bg-gradient-to-br from-[#23084E] to-[#5B21B6] text-white rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-violet-200 font-semibold">
            <span>Patient ID Cards</span>
            <CreditCard className="w-4 h-4 text-amber-300" />
          </div>
          <div className="text-2xl font-display font-bold mt-1">{counts.patientId}</div>
          <div className="text-[11px] text-violet-200">CR80 Front &amp; Back</div>
        </div>
      </div>

      {/* Document Type Switcher + Patient Selector */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#23084E] flex items-center gap-2">
              <FileBadge2 className="w-5 h-5 text-[#5B21B6]" />
              Certificates &amp; Patient Clinic ID Studio
            </h2>
            <p className="text-xs text-[#6B5B87]">
              Generate licensed-clinic Medical Certificates, Fitness Certificates, Attendance Proof &amp; Wallet Patient ID Cards with QR verification, official Doctor Seal &amp; Signature.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSealEdit((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-900 shrink-0"
          >
            <Stamp className="w-3.5 h-3.5" />
            Doctor Seal &amp; Sign
            {showSealEdit ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* 4 Type Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(
            [
              { id: 'medical', icon: FileCheck2, desc: 'Sick leave / rest advised' },
              { id: 'fitness', icon: UserCheck, desc: 'Fit for duty / sports' },
              { id: 'attendance', icon: CheckCircle2, desc: 'Session proof letter' },
              { id: 'patient_id', icon: CreditCard, desc: 'CR80 front & back ID' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = docType === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDocType(item.id)}
                className={`text-left rounded-xl p-3 border transition-all ${
                  active
                    ? 'bg-gradient-to-br from-[#23084E] to-[#5B21B6] text-white border-[#23084E] shadow-md'
                    : 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{CERTIFICATE_TYPE_META[item.id].label}</span>
                </div>
                <div className={`text-[11px] mt-1 ${active ? 'text-violet-200' : 'text-[#6B5B87]'}`}>
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Patient Picker */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[#6B5B87] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={patientSearch}
              onChange={(e) => setPatientSearch(e.target.value)}
              placeholder="Search patient name, code or phone..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E5DDF5] text-xs focus:outline-none focus:border-[#5B21B6]"
            />
          </div>
          <div className="lg:col-span-5">
            <select
              value={selectedPatient?.id || ''}
              onChange={(e) => onSelectPatientId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] text-xs font-semibold text-[#23084E]"
            >
              {filteredPatients.length === 0 ? (
                <option value="">No patients found</option>
              ) : (
                filteredPatients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patientCode} — {p.fullName} ({p.age}y/{p.gender}) • {p.primaryCondition || 'Rehab'}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="lg:col-span-2">
            <button
              type="button"
              disabled={!selectedPatient}
              onClick={() => {
                if (!selectedPatient) return;
                setDraft(buildCertificateDraftFromPatient(selectedPatient, docType, snapshot, cms));
                onNotify('ok', `Auto-filled from ${selectedPatient.fullName}'s chart.`);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#F3EEFC] hover:bg-[#E5DDF5] border border-[#DDD6FE] text-xs font-bold text-[#5B21B6] disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Auto-Fill
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Seal Quick-Editor */}
      {showSealEdit && (
        <div className="no-print bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-4 flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-indigo-700" />
              Doctor Seal &amp; Credentials (shared with Final Summary)
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => updateSeal({ sealStyle: 'circular' })}
                className={`px-2 py-1 rounded-md text-[10px] font-bold border ${
                  sealConfig.sealStyle === 'circular' ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white border-indigo-200'
                }`}
              >
                Circular
              </button>
              <button
                type="button"
                onClick={() => updateSeal({ sealStyle: 'rectangular' })}
                className={`px-2 py-1 rounded-md text-[10px] font-bold border ${
                  sealConfig.sealStyle === 'rectangular' ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white border-indigo-200'
                }`}
              >
                Rectangular
              </button>
            </div>
          </div>
          <input
            type="text"
            value={sealConfig.doctorName}
            onChange={(e) => updateSeal({ doctorName: e.target.value })}
            placeholder="Doctor Name"
            className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
          />
          <input
            type="text"
            value={sealConfig.credentials}
            onChange={(e) => updateSeal({ credentials: e.target.value })}
            placeholder="Credentials"
            className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
          />
          <input
            type="text"
            value={sealConfig.regNumber}
            onChange={(e) => updateSeal({ regNumber: e.target.value })}
            placeholder="Registration No."
            className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
          />
          <input
            type="text"
            value={sealConfig.clinicRegNumber}
            onChange={(e) => updateSeal({ clinicRegNumber: e.target.value })}
            placeholder="Clinic Reg No. (optional)"
            className="px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
          />
        </div>
      )}

      {!draft ? (
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-10 text-center text-sm text-[#6B5B87]">
          Register a clinic patient first to generate Medical Certificates, Fitness Certificates, or Patient ID Cards.
        </div>
      ) : (
        <>
          {/* Editor Form */}
          <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#23084E]">Format Style:</span>
                {(['navy_gold', 'royal_violet', 'clinical_emerald'] as CertificateTemplateStyle[]).map(
                  (styleKey) => (
                    <button
                      key={styleKey}
                      type="button"
                      onClick={() => updateDraft({ templateStyle: styleKey })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        draft.templateStyle === styleKey
                          ? 'text-white border-transparent'
                          : 'bg-[#FAF8FF] text-[#4C3A6B] border-[#E5DDF5]'
                      }`}
                      style={
                        draft.templateStyle === styleKey
                          ? { backgroundColor: TEMPLATE_PALETTES[styleKey].primaryHex }
                          : undefined
                      }
                    >
                      {TEMPLATE_PALETTES[styleKey].label}
                    </button>
                  )
                )}
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#4C3A6B] font-medium">
                <input
                  type="checkbox"
                  checked={draft.showWatermark}
                  onChange={(e) => updateDraft({ showWatermark: e.target.checked })}
                />
                Clinic Watermark
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                  Ref / Certificate No.
                </label>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={draft.certificateNumber}
                    onChange={(e) => updateDraft({ certificateNumber: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs font-mono"
                  />
                  <button
                    type="button"
                    title="Generate new number"
                    onClick={() =>
                      updateDraft({
                        certificateNumber: buildCertificateNumber(draft.docType, draft.patientCode),
                      })
                    }
                    className="px-2 rounded-lg border border-[#E5DDF5] hover:bg-[#FAF8FF]"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#5B21B6]" />
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">Issue Date</label>
                <input
                  type="date"
                  value={draft.issueDate}
                  onChange={(e) => updateDraft({ issueDate: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                  Patient ID Proof Ref (Optional)
                </label>
                <input
                  type="text"
                  value={draft.idProofRef}
                  onChange={(e) => updateDraft({ idProofRef: e.target.value })}
                  placeholder="Aadhaar last 4 / Emp ID"
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                  S/O, D/O, W/O (Optional)
                </label>
                <input
                  type="text"
                  value={draft.guardianOrRelation}
                  onChange={(e) => updateDraft({ guardianOrRelation: e.target.value })}
                  placeholder="S/O Mr. Ramesh"
                  className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                />
              </div>
            </div>

            {draft.docType === 'patient_id' ? (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-[#F0E9FA]">
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">Blood Group</label>
                  <select
                    value={draft.bloodGroup}
                    onChange={(e) => updateDraft({ bloodGroup: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  >
                    <option value="">Select</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Emergency Contact Name
                  </label>
                  <input
                    type="text"
                    value={draft.emergencyContactName}
                    onChange={(e) => updateDraft({ emergencyContactName: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Emergency Phone
                  </label>
                  <input
                    type="text"
                    value={draft.emergencyContactPhone}
                    onChange={(e) => updateDraft({ emergencyContactPhone: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">Valid Until</label>
                  <input
                    type="date"
                    value={draft.validUntil}
                    onChange={(e) => updateDraft({ validUntil: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Medical Alerts / Allergies
                  </label>
                  <input
                    type="text"
                    value={draft.medicalAlerts}
                    onChange={(e) => updateDraft({ medicalAlerts: e.target.value })}
                    placeholder="e.g. Post-Fracture, Diabetic, Pacemaker"
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div className="md:col-span-2 flex items-end gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-bold">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Patient Photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handlePhotoUpload(e)}
                      className="hidden"
                    />
                  </label>
                  {draft.patientPhotoDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateDraft({ patientPhotoDataUrl: '' })}
                      className="px-2.5 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-[#F0E9FA]">
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Addressed To
                  </label>
                  <input
                    type="text"
                    value={draft.addressedTo}
                    onChange={(e) => updateDraft({ addressedTo: e.target.value })}
                    placeholder="To Whom It May Concern / HR Manager"
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Certificate Category / Purpose
                  </label>
                  {draft.docType === 'medical' || draft.docType === 'fitness' ? (
                    <select
                      value={draft.purposeOrCategory}
                      onChange={(e) => updateDraft({ purposeOrCategory: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs font-medium"
                    >
                      {(draft.docType === 'medical' ? MEDICAL_CATEGORIES : FITNESS_CATEGORIES).map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        )
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={draft.purposeOrCategory}
                      onChange={(e) => updateDraft({ purposeOrCategory: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">From Date</label>
                  <input
                    type="date"
                    value={draft.fromDate}
                    onChange={(e) => updateDraft({ fromDate: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">To Date</label>
                  <input
                    type="date"
                    value={draft.toDate}
                    onChange={(e) => updateDraft({ toDate: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Total Days (Auto)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={draft.restDays}
                    onChange={(e) => updateDraft({ restDays: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs font-bold"
                  />
                </div>
                {draft.docType === 'medical' ? (
                  <div>
                    <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                      Expected Resume Date
                    </label>
                    <input
                      type="date"
                      value={draft.resumeDate}
                      onChange={(e) => updateDraft({ resumeDate: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                      Sessions (Done / Total)
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        min={0}
                        value={draft.sessionsCompleted}
                        onChange={(e) =>
                          updateDraft({ sessionsCompleted: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-1/2 px-2 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                      />
                      <input
                        type="number"
                        min={1}
                        value={draft.totalSessions}
                        onChange={(e) =>
                          updateDraft({ totalSessions: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="w-1/2 px-2 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                      />
                    </div>
                  </div>
                )}
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Diagnosis / Condition
                  </label>
                  <input
                    type="text"
                    value={draft.diagnosis}
                    onChange={(e) => updateDraft({ diagnosis: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Clinical Statement / Findings
                  </label>
                  <textarea
                    rows={3}
                    value={draft.clinicalFindings}
                    onChange={(e) => updateDraft({ clinicalFindings: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Restrictions / Medical Advice
                  </label>
                  <textarea
                    rows={3}
                    value={draft.restrictionsOrAdvice}
                    onChange={(e) => updateDraft({ restrictionsOrAdvice: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
              </div>
            )}

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F0E9FA]">
              <button
                type="button"
                onClick={handleSaveToRegister}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold"
              >
                <Save className="w-3.5 h-3.5" />
                Save to Register
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-bold"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp Share
              </a>
              <div className="h-5 w-px bg-[#E5DDF5] mx-1 hidden sm:block" />
              <span className="text-[11px] font-bold text-[#6B5B87] inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" />
                Download:
              </span>
              {(
                [
                  { id: 'pdf', label: 'PDF', cls: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' },
                  { id: 'doc', label: 'Word .doc', cls: 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100' },
                  { id: 'html', label: 'HTML', cls: 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]' },
                  { id: 'txt', label: 'TXT', cls: 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]' },
                  { id: 'json', label: 'JSON', cls: 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  disabled={busyExport !== null}
                  onClick={() => void handleExport(fmt.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${fmt.cls} disabled:opacity-50`}
                >
                  <FileText className="w-3 h-3" />
                  {busyExport === fmt.id ? '...' : fmt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Print-Ready Official Preview */}
          <div className="printable-clinic-report">
            {draft.docType === 'patient_id' ? (
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 flex flex-wrap justify-center gap-6">
                {/* FRONT */}
                <div
                  className="w-[356px] h-[224px] rounded-2xl overflow-hidden bg-white shadow-lg flex flex-col justify-between"
                  style={{ border: `2.5px solid ${pal.primaryHex}` }}
                >
                  <div
                    className="px-4 py-2.5 text-white flex items-center justify-between gap-2"
                    style={{ backgroundColor: pal.primaryHex }}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold truncate">{clinicMeta.brandName}</div>
                      <div className="text-[9px] opacity-85 tracking-wider">
                        OFFICIAL PATIENT CLINIC ID
                      </div>
                    </div>
                    <span
                      className="text-[9px] font-mono font-extrabold px-2 py-0.5 rounded shrink-0"
                      style={{ backgroundColor: pal.accentHex }}
                    >
                      {draft.patientCode}
                    </span>
                  </div>
                  <div className="px-4 py-2 flex items-center gap-3 flex-1">
                    {draft.patientPhotoDataUrl ? (
                      <img
                        src={draft.patientPhotoDataUrl}
                        alt={draft.patientName}
                        className="w-[70px] h-[88px] rounded-lg object-cover shrink-0"
                        style={{ border: `2px solid ${pal.accentHex}` }}
                      />
                    ) : (
                      <div
                        className="w-[70px] h-[88px] rounded-lg flex items-center justify-center font-display font-extrabold text-2xl shrink-0"
                        style={{
                          backgroundColor: pal.softHex,
                          color: pal.primaryHex,
                          border: `2px solid ${pal.accentHex}`,
                        }}
                      >
                        {(draft.patientName || 'P').slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="text-[10.5px] leading-snug min-w-0 flex-1 space-y-0.5">
                      <div className="text-sm font-extrabold truncate" style={{ color: pal.primaryHex }}>
                        {draft.patientName}
                      </div>
                      <div>
                        <strong>{draft.patientAge}y / {draft.patientGender}</strong>
                        {draft.bloodGroup ? ` • Blood: ${draft.bloodGroup}` : ''}
                      </div>
                      <div className="truncate">Phone: {draft.patientPhone}</div>
                      <div className="font-mono text-[9.5px] text-slate-600 truncate">
                        {draft.certificateNumber}
                      </div>
                    </div>
                    {qrDataUrl && (
                      <img src={qrDataUrl} alt="Verify QR" className="w-14 h-14 shrink-0" />
                    )}
                  </div>
                  <div
                    className="px-4 py-1.5 text-[9.5px] font-bold flex items-center justify-between border-t"
                    style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                  >
                    <span>Issued: {draft.issueDate}</span>
                    <span>Valid Until: {draft.validUntil}</span>
                  </div>
                </div>

                {/* BACK */}
                <div
                  className="w-[356px] h-[224px] rounded-2xl overflow-hidden bg-white shadow-lg flex flex-col justify-between"
                  style={{ border: `2.5px solid ${pal.primaryHex}` }}
                >
                  <div
                    className="px-4 py-2 text-white flex items-center justify-between"
                    style={{ backgroundColor: pal.accentHex }}
                  >
                    <span className="text-[10px] font-extrabold tracking-wider">
                      EMERGENCY &amp; CLINIC CONTACT
                    </span>
                    <span className="text-[9px] font-bold opacity-90">BACK</span>
                  </div>
                  <div className="px-4 py-3 text-[10.5px] leading-relaxed flex-1 space-y-1">
                    <div>
                      <strong>Emergency Contact:</strong> {draft.emergencyContactName || '—'}{' '}
                      {draft.emergencyContactPhone}
                    </div>
                    <div>
                      <strong>Medical Alerts:</strong>{' '}
                      <span className={draft.medicalAlerts ? 'text-rose-700 font-semibold' : ''}>
                        {draft.medicalAlerts || 'None reported'}
                      </span>
                    </div>
                    <div className="line-clamp-2">
                      <strong>Address:</strong> {draft.patientAddress || '—'}
                    </div>
                    <div className="pt-1.5 mt-1.5 border-t border-dashed border-slate-300 text-[9.5px] text-slate-600">
                      <div>
                        <strong>Clinic:</strong> {clinicMeta.address}
                      </div>
                      <div>
                        <strong>Doctor:</strong> {sealConfig.doctorName} ({sealConfig.regNumber})
                      </div>
                    </div>
                  </div>
                  <div
                    className="px-4 py-1.5 text-[9.5px] font-bold flex items-center justify-between border-t"
                    style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                  >
                    <span>Present card on every visit</span>
                    <span>Helpline: {clinicMeta.phone}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="bg-white rounded-2xl p-7 sm:p-10 shadow-sm relative overflow-hidden space-y-5"
                style={{ border: `6px double ${pal.primaryHex}` }}
              >
                {draft.showWatermark && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.045] rotate-[-28deg] font-display font-black text-4xl sm:text-5xl tracking-widest uppercase text-center"
                    style={{ color: pal.primaryHex }}
                  >
                    {clinicMeta.brandName}
                  </div>
                )}

                {draft.status === 'void' && (
                  <div className="bg-rose-100 border border-rose-400 text-rose-800 text-center py-1.5 rounded-lg text-xs font-extrabold tracking-widest">
                    VOID — CANCELLED / SUPERSEDED
                  </div>
                )}

                {/* Official Letterhead */}
                <div
                  className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 relative"
                  style={{ borderBottom: `3px solid ${pal.accentHex}` }}
                >
                  <div>
                    <h3 className="font-display text-2xl font-black" style={{ color: pal.primaryHex }}>
                      {clinicMeta.brandName}
                    </h3>
                    <p className="text-xs text-slate-600">{clinicMeta.tagline}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {clinicMeta.address} • Helpline: {clinicMeta.phone}
                    </p>
                  </div>
                  <div className="text-left sm:text-right text-xs shrink-0">
                    <div className="font-extrabold" style={{ color: pal.primaryHex }}>
                      {sealConfig.doctorName}
                    </div>
                    <div className="text-[11px] text-slate-600">{sealConfig.credentials}</div>
                    <div className="text-[11px] font-bold" style={{ color: pal.accentHex }}>
                      Reg. No: {sealConfig.regNumber}
                    </div>
                  </div>
                </div>

                {/* Reference Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs relative">
                  <span>
                    <strong>Ref No:</strong>{' '}
                    <span className="font-mono">{draft.certificateNumber}</span>
                  </span>
                  <span>
                    <strong>Date of Issue:</strong> {draft.issueDate}
                  </span>
                </div>

                {/* Certificate Title */}
                <div
                  className="text-center py-2.5 px-4 rounded-lg text-white font-display font-extrabold text-base sm:text-lg tracking-widest relative"
                  style={{ backgroundColor: pal.primaryHex }}
                >
                  {meta.title}
                </div>

                <div className="text-xs font-bold relative" style={{ color: pal.primaryHex }}>
                  To: {draft.addressedTo}
                </div>

                {/* Formal Body */}
                <p className="text-sm leading-7 text-slate-800 text-justify font-serif relative">
                  This is to certify that <strong>{draft.patientName}</strong>, aged{' '}
                  <strong>{draft.patientAge} years</strong> ({draft.patientGender}), Patient ID{' '}
                  <strong>{draft.patientCode}</strong>
                  {draft.guardianOrRelation ? `, ${draft.guardianOrRelation}` : ''}
                  {draft.idProofRef ? ` (ID Proof: ${draft.idProofRef})` : ''}, residing at{' '}
                  {draft.patientAddress || 'address on clinic record'}, was clinically examined and
                  managed at <strong>{clinicMeta.brandName}</strong> for{' '}
                  <strong>{draft.diagnosis}</strong>.
                </p>

                {/* Structured Details Table */}
                <table className="w-full text-xs border-collapse border border-slate-300 relative">
                  <tbody>
                    <tr className="border-b border-slate-300">
                      <th
                        className="text-left px-3 py-2 w-48 font-bold"
                        style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                      >
                        Category / Purpose
                      </th>
                      <td className="px-3 py-2">{draft.purposeOrCategory}</td>
                    </tr>
                    <tr className="border-b border-slate-300">
                      <th
                        className="text-left px-3 py-2 font-bold"
                        style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                      >
                        Period Covered
                      </th>
                      <td className="px-3 py-2 font-semibold">
                        {draft.fromDate} to {draft.toDate} ({draft.restDays} day(s))
                      </td>
                    </tr>
                    {draft.docType === 'medical' && (
                      <tr className="border-b border-slate-300">
                        <th
                          className="text-left px-3 py-2 font-bold"
                          style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                        >
                          Expected Resume Date
                        </th>
                        <td className="px-3 py-2 font-semibold">{draft.resumeDate}</td>
                      </tr>
                    )}
                    {draft.docType === 'attendance' && (
                      <tr className="border-b border-slate-300">
                        <th
                          className="text-left px-3 py-2 font-bold"
                          style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                        >
                          Sessions Attended
                        </th>
                        <td className="px-3 py-2 font-semibold">
                          {draft.sessionsCompleted} / {draft.totalSessions} — {draft.modalitiesUsed}
                        </td>
                      </tr>
                    )}
                    <tr className="border-b border-slate-300">
                      <th
                        className="text-left px-3 py-2 font-bold"
                        style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                      >
                        Clinical Statement
                      </th>
                      <td className="px-3 py-2 leading-relaxed">{draft.clinicalFindings}</td>
                    </tr>
                    <tr>
                      <th
                        className="text-left px-3 py-2 font-bold"
                        style={{ backgroundColor: pal.softHex, color: pal.primaryHex }}
                      >
                        Medical Advice / Notes
                      </th>
                      <td className="px-3 py-2 leading-relaxed">{draft.restrictionsOrAdvice}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Verification QR + Official Seal + Doctor Signature */}
                <div className="pt-6 border-t border-slate-300 flex flex-col sm:flex-row sm:items-end justify-between gap-6 relative">
                  <div className="text-center">
                    {qrDataUrl && (
                      <img src={qrDataUrl} alt="Verification QR" className="w-20 h-20 mx-auto" />
                    )}
                    <div className="text-[9px] font-bold tracking-wider text-slate-600 mt-1">
                      SCAN TO VERIFY
                    </div>
                  </div>
                  <div className="text-center">
                    <CertSealPreview seal={sealConfig} colorHex={pal.primaryHex} />
                    <div
                      className="text-[9px] font-extrabold tracking-widest mt-1"
                      style={{ color: pal.primaryHex }}
                    >
                      OFFICIAL CLINIC SEAL
                    </div>
                  </div>
                  <div className="text-center sm:text-right">
                    <div className="h-12 flex items-end justify-center sm:justify-end mb-1">
                      {sealConfig.signatureImageDataUrl ? (
                        <img
                          src={sealConfig.signatureImageDataUrl}
                          alt="Doctor Signature"
                          className="max-h-12 max-w-[180px] object-contain"
                        />
                      ) : (
                        <span
                          className="font-serif italic text-xl px-2"
                          style={{ color: pal.primaryHex }}
                        >
                          {sealConfig.doctorName}
                        </span>
                      )}
                    </div>
                    <div
                      className="pt-1.5 min-w-[190px]"
                      style={{ borderTop: `2px solid ${pal.primaryHex}` }}
                    >
                      <div className="text-xs font-extrabold" style={{ color: pal.primaryHex }}>
                        {sealConfig.doctorName}
                      </div>
                      <div className="text-[10.5px] text-slate-600">{sealConfig.credentials}</div>
                      <div className="text-[10.5px] font-bold" style={{ color: pal.accentHex }}>
                        Reg. No: {sealConfig.regNumber}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Issued Certificates & ID Register */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#23084E] flex items-center gap-2">
            <History className="w-4 h-4 text-[#5B21B6]" />
            Issued Certificates &amp; ID Register ({register.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search register..."
              className="px-3 py-1.5 rounded-lg border border-[#E5DDF5] text-xs"
            />
            <select
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value as 'all' | CertificateDocType)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5DDF5] text-xs font-semibold"
            >
              <option value="all">All Types</option>
              <option value="medical">Medical Certificates</option>
              <option value="fitness">Fitness Certificates</option>
              <option value="attendance">Attendance Proof</option>
              <option value="patient_id">Patient ID Cards</option>
            </select>
          </div>
        </div>

        {filteredRegister.length === 0 ? (
          <p className="text-xs text-[#6B5B87] py-4 text-center">
            No saved certificates yet. Click <strong>Save to Register</strong> above to keep an official log.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAF8FF] border-b border-[#E5DDF5] text-[#4C3A6B]">
                  <th className="text-left px-3 py-2">Ref No</th>
                  <th className="text-left px-3 py-2">Type</th>
                  <th className="text-left px-3 py-2">Patient</th>
                  <th className="text-left px-3 py-2">Date</th>
                  <th className="text-left px-3 py-2">Status</th>
                  <th className="text-right px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRegister.map((rec) => (
                  <tr key={rec.id} className="border-b border-[#F0E9FA] hover:bg-[#FAF8FF]">
                    <td className="px-3 py-2 font-mono font-semibold text-[#23084E]">
                      {rec.certificateNumber}
                    </td>
                    <td className="px-3 py-2">{CERTIFICATE_TYPE_META[rec.docType].shortLabel}</td>
                    <td className="px-3 py-2 font-medium">
                      {rec.patientName} <span className="text-[#6B5B87]">({rec.patientCode})</span>
                    </td>
                    <td className="px-3 py-2">{rec.issueDate}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          rec.status === 'void'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setDocType(rec.docType);
                          onSelectPatientId(rec.patientId);
                          setDraft(rec);
                          onNotify('ok', `Loaded ${rec.certificateNumber}`);
                        }}
                        className="px-2.5 py-1 rounded-md bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] font-bold"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleVoid(rec)}
                        className="px-2 py-1 rounded-md border border-amber-200 text-amber-800 hover:bg-amber-50 font-semibold"
                      >
                        {rec.status === 'void' ? 'Restore' : 'Void'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRecord(rec.id)}
                        className="p-1 rounded-md border border-red-200 text-red-700 hover:bg-red-50 align-middle"
                        aria-label="Delete certificate"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
