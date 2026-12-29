import { ChangeEvent, PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  Eraser,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageCircle,
  PenTool,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Stamp,
  Stethoscope,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { aiGenerateFinalDischargeSummary } from '../lib/clinicAiClient';
import {
  analyzePatientForFinalSummary,
  buildClinicMetaFromCms,
  buildFinalSummaryWhatsAppUrl,
  DoctorSealSignConfig,
  exportFinalSummary,
  FINAL_SUMMARY_EXPORT_FORMATS,
  FinalSummaryCopyMode,
  FinalSummaryEditableOverrides,
  loadDoctorSealConfig,
  saveDoctorSealConfig,
} from '../lib/finalSummaryExport';
import { DeskStoreSnapshot, RegisteredPatient } from '../types/clinicDesk';

interface ClinicFinalSummaryTabProps {
  cms: ClinicCmsConfig;
  deskToken: string;
  snapshot: DeskStoreSnapshot;
  selectedPatientId: string;
  onSelectPatientId: (id: string) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

function DoctorSealVisual({ seal }: { seal: DoctorSealSignConfig }) {
  if (seal.sealImageDataUrl) {
    return (
      <img
        src={seal.sealImageDataUrl}
        alt="Doctor Official Seal"
        className="w-28 h-28 object-contain mx-auto"
      />
    );
  }
  if (seal.sealStyle === 'rectangular') {
    return (
      <div className="inline-block border-2 border-double border-indigo-800 rounded-lg px-4 py-2 text-center text-indigo-950 bg-indigo-50/40 min-w-[190px]">
        <div className="text-[10px] font-extrabold tracking-wide leading-tight">
          {seal.sealTitle}
        </div>
        <div className="text-[8px] font-bold tracking-widest text-indigo-700 mt-0.5">
          {seal.sealSubtitle}
        </div>
        <div className="border-t border-indigo-400 my-1" />
        <div className="text-[10px] font-extrabold">{seal.doctorName}</div>
        <div className="text-[8px]">{seal.credentials}</div>
        <div className="text-[8px] font-bold text-indigo-800 mt-0.5">
          REG: {seal.regNumber}
        </div>
      </div>
    );
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="124"
      height="124"
      viewBox="0 0 124 124"
      className="mx-auto block"
    >
      <circle cx="62" cy="62" r="58" fill="rgba(238,242,255,0.45)" stroke="#3730A3" strokeWidth="2.5" />
      <circle cx="62" cy="62" r="51" fill="none" stroke="#3730A3" strokeWidth="1" strokeDasharray="3,2" />
      <circle cx="62" cy="62" r="33" fill="none" stroke="#4F46E5" strokeWidth="1.2" />
      <defs>
        <path id="knSealTopArc" d="M 17,62 A 45,45 0 1,1 107,62" />
        <path id="knSealBotArc" d="M 107,62 A 45,45 0 1,1 17,62" />
      </defs>
      <text fontSize="6.2" fontWeight="800" fill="#312E81" letterSpacing="0.4">
        <textPath href="#knSealTopArc" startOffset="50%" textAnchor="middle">
          {seal.sealTitle.slice(0, 30)}
        </textPath>
      </text>
      <text fontSize="6.2" fontWeight="700" fill="#312E81" letterSpacing="0.5">
        <textPath href="#knSealBotArc" startOffset="50%" textAnchor="middle">
          {seal.sealCity.slice(0, 22)}
        </textPath>
      </text>
      <text x="62" y="53" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#3730A3">
        OFFICIAL
      </text>
      <text x="62" y="63" textAnchor="middle" fontSize="8.8" fontWeight="900" fill="#1E1B4B">
        VERIFIED
      </text>
      <text x="62" y="74" textAnchor="middle" fontSize="5.8" fontWeight="700" fill="#312E81">
        {`REG: ${seal.regNumber}`}
      </text>
    </svg>
  );
}

function readCompressedImageDataUrl(file: File, maxDim = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export function ClinicFinalSummaryTab({
  cms,
  deskToken,
  snapshot,
  selectedPatientId,
  onSelectPatientId,
  onNotify,
}: ClinicFinalSummaryTabProps) {
  const clinicMeta = useMemo(() => buildClinicMetaFromCms(cms), [cms]);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'cleared' | 'active'>('all');
  const [copyMode, setCopyMode] = useState<FinalSummaryCopyMode>('both');
  const [showSealStudio, setShowSealStudio] = useState(false);
  const [showEditPanel, setShowEditPanel] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiEnhanced, setAiEnhanced] = useState(false);

  const [sealConfig, setSealConfig] = useState<DoctorSealSignConfig>(() =>
    loadDoctorSealConfig(cms)
  );

  // Signature pad state
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [sigPadHasStroke, setSigPadHasStroke] = useState(false);

  const clearedPatients = useMemo(
    () =>
      snapshot.patients.filter(
        (p) => (Number(p.completedSessions) || 0) >= Math.max(1, Number(p.totalSessions) || 1)
      ),
    [snapshot.patients]
  );

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.patients
      .filter((p) => {
        const isCleared =
          (Number(p.completedSessions) || 0) >= Math.max(1, Number(p.totalSessions) || 1);
        if (filterMode === 'cleared' && !isCleared) return false;
        if (filterMode === 'active' && isCleared) return false;
        if (!q) return true;
        return (
          (p.fullName || '').toLowerCase().includes(q) ||
          (p.patientCode || '').toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q) ||
          (p.primaryCondition || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aCleared =
          (Number(a.completedSessions) || 0) >= Math.max(1, Number(a.totalSessions) || 1);
        const bCleared =
          (Number(b.completedSessions) || 0) >= Math.max(1, Number(b.totalSessions) || 1);
        if (aCleared !== bCleared) return aCleared ? -1 : 1;
        return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
      });
  }, [snapshot.patients, search, filterMode]);

  // Auto-select first cleared patient (or first patient) if none selected
  const selectedPatient: RegisteredPatient | null = useMemo(() => {
    if (selectedPatientId) {
      const found = snapshot.patients.find((p) => p.id === selectedPatientId);
      if (found) return found;
    }
    return clearedPatients[0] || snapshot.patients[0] || null;
  }, [selectedPatientId, snapshot.patients, clearedPatients]);

  const analysis = useMemo(() => {
    if (!selectedPatient) return null;
    return analyzePatientForFinalSummary(selectedPatient, snapshot, cms);
  }, [selectedPatient, snapshot, cms]);

  const [overrides, setOverrides] = useState<FinalSummaryEditableOverrides | null>(null);

  // Refresh editable overrides whenever the selected patient changes
  useEffect(() => {
    if (!analysis) {
      setOverrides(null);
      return;
    }
    setOverrides(analysis.defaultOverrides);
    setAiEnhanced(false);
  }, [selectedPatient?.id, analysis?.completedSessions, analysis?.clinicalNotes.length, analysis?.initialAssessments.length]);

  const effectiveOv = overrides || analysis?.defaultOverrides || null;

  const updateSeal = (patch: Partial<DoctorSealSignConfig>) => {
    setSealConfig((prev) => {
      const next = { ...prev, ...patch };
      saveDoctorSealConfig(next);
      return next;
    });
  };

  const handleSealImageUpload = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('err', 'Please select a PNG, JPG, or WebP seal image.');
      return;
    }
    try {
      const dataUrl = await readCompressedImageDataUrl(file, 360);
      updateSeal({ sealImageDataUrl: dataUrl });
      onNotify('ok', 'Doctor official seal image uploaded & saved.');
    } catch {
      onNotify('err', 'Could not process the seal image file.');
    }
  };

  const handleSignatureImageUpload = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('err', 'Please select a PNG, JPG, or WebP signature image.');
      return;
    }
    try {
      const dataUrl = await readCompressedImageDataUrl(file, 420);
      updateSeal({ signatureImageDataUrl: dataUrl });
      onNotify('ok', 'Doctor signature image uploaded & saved.');
    } catch {
      onNotify('err', 'Could not process the signature image file.');
    }
  };

  // Signature pad pointer handlers
  const getCanvasPoint = (ev: PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * canvas.width,
      y: ((ev.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleSigPointerDown = (ev: PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const pt = getCanvasPoint(ev);
    ctx.strokeStyle = '#1E1B4B';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
    setSigPadHasStroke(true);
  };

  const handleSigPointerMove = (ev: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(ev);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleSigPointerUp = () => {
    isDrawingRef.current = false;
  };

  const clearSignaturePad = () => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSigPadHasStroke(false);
  };

  const saveDrawnSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas || !sigPadHasStroke) {
      onNotify('err', 'Draw your signature inside the pad first.');
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    updateSeal({ signatureImageDataUrl: dataUrl });
    onNotify('ok', 'Hand-drawn doctor signature saved for Doctor Copy.');
  };

  const handleAiAnalyse = async () => {
    if (!analysis || !effectiveOv) return;
    if (!deskToken) {
      onNotify('err', 'Please sign in to Clinic Portal to run AI analysis.');
      return;
    }
    setAiBusy(true);
    try {
      const res = await aiGenerateFinalDischargeSummary(deskToken, {
        patientDigest: analysis.patientDigest,
        includeTamil: true,
      });
      setOverrides({
        ...effectiveOv,
        dischargeStatus: res.dischargeStatus,
        executiveSummary: res.executiveSummary || effectiveOv.executiveSummary,
        treatmentOutcome: res.treatmentOutcome || effectiveOv.treatmentOutcome,
        painAndRomProgress: res.painAndRomProgress || effectiveOv.painAndRomProgress,
        functionalStatus: res.functionalStatus || effectiveOv.functionalStatus,
        patientFriendlySummary: res.patientFriendlySummary || effectiveOv.patientFriendlySummary,
        patientSummaryTa: res.patientSummaryTa || effectiveOv.patientSummaryTa,
        homeMaintenanceAdvice:
          res.homeMaintenanceAdvice.length > 0
            ? res.homeMaintenanceAdvice
            : effectiveOv.homeMaintenanceAdvice,
        precautions: res.precautions.length > 0 ? res.precautions : effectiveOv.precautions,
        followUpRecommendations:
          res.followUpRecommendations || effectiveOv.followUpRecommendations,
      });
      setAiEnhanced(true);
      onNotify('ok', 'AI analysed the complete treatment history and updated both copies.');
    } catch (err) {
      onNotify(
        'err',
        err instanceof Error ? err.message : 'AI analysis failed. Auto-analysis report is still ready.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleExport = (format: (typeof FINAL_SUMMARY_EXPORT_FORMATS)[number]['id']) => {
    if (!analysis || !effectiveOv) return;
    try {
      const fileName = exportFinalSummary(
        format,
        analysis,
        copyMode,
        clinicMeta,
        sealConfig,
        effectiveOv
      );
      onNotify('ok', `Downloaded ${fileName}`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Could not export report.');
    }
  };

  const patientWhatsAppUrl = useMemo(() => {
    if (!analysis || !effectiveOv) return '';
    return buildFinalSummaryWhatsAppUrl(
      analysis.patient.phone,
      analysis,
      'patient',
      clinicMeta,
      sealConfig,
      effectiveOv
    );
  }, [analysis, effectiveOv, clinicMeta, sealConfig]);

  const doctorWhatsAppUrl = useMemo(() => {
    if (!analysis || !effectiveOv) return '';
    return buildFinalSummaryWhatsAppUrl(
      analysis.patient.phone,
      analysis,
      'doctor',
      clinicMeta,
      sealConfig,
      effectiveOv
    );
  }, [analysis, effectiveOv, clinicMeta, sealConfig]);

  return (
    <div className="space-y-5">
      {/* Top KPI Summary Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B5B87] font-semibold">
            <span>Total Patients</span>
            <Users className="w-4 h-4 text-[#5B21B6]" />
          </div>
          <div className="text-2xl font-display font-bold text-[#23084E] mt-1">
            {snapshot.patients.length}
          </div>
          <div className="text-[11px] text-[#6B5B87] mt-0.5">Available for summary</div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
            <span>Treatment Cleared</span>
            <Award className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-display font-bold text-emerald-900 mt-1">
            {clearedPatients.length}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">All sessions completed</div>
        </div>
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B5B87] font-semibold">
            <span>Active Rehab</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-display font-bold text-[#23084E] mt-1">
            {Math.max(0, snapshot.patients.length - clearedPatients.length)}
          </div>
          <div className="text-[11px] text-[#6B5B87] mt-0.5">Sessions in progress</div>
        </div>
        <div className="bg-gradient-to-br from-[#23084E] to-[#5B21B6] text-white rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-violet-200 font-semibold">
            <span>Selected Pain Relief</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          </div>
          <div className="text-2xl font-display font-bold mt-1">
            {analysis ? `${analysis.painReliefPct}%` : '—'}
          </div>
          <div className="text-[11px] text-violet-200 mt-0.5">
            {analysis ? `${analysis.initialPain}/10 → ${analysis.finalPain}/10 NRS` : 'Select patient'}
          </div>
        </div>
      </div>

      {/* Patient Selection + Search */}
      <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#23084E] flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[#5B21B6]" />
              Final Summary &amp; Treatment Clearance Report
            </h2>
            <p className="text-xs text-[#6B5B87] mt-0.5">
              Select any clinic patient to auto-analyse Initial Assessment, SOAP Notes, ROM, Sessions &amp; Billing — generates both <strong>Patient Copy</strong> and <strong>Doctor Copy with Seal &amp; Sign</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${snapshot.patients.length})` },
                { id: 'cleared', label: `Cleared (${clearedPatients.length})` },
                {
                  id: 'active',
                  label: `Active (${Math.max(0, snapshot.patients.length - clearedPatients.length)})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  filterMode === tab.id
                    ? 'bg-[#23084E] text-white border-[#23084E]'
                    : 'bg-[#FAF8FF] text-[#4C3A6B] border-[#E5DDF5] hover:border-[#5B21B6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[#6B5B87] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient name, code, phone or condition..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#E5DDF5] text-xs focus:outline-none focus:border-[#5B21B6]"
            />
          </div>
          <div className="lg:col-span-7">
            <select
              value={selectedPatient?.id || ''}
              onChange={(e) => onSelectPatientId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF] text-xs font-semibold text-[#23084E] focus:outline-none focus:border-[#5B21B6]"
            >
              {filteredPatients.length === 0 ? (
                <option value="">No patients match this filter</option>
              ) : (
                filteredPatients.map((p) => {
                  const done = Number(p.completedSessions) || 0;
                  const tot = Math.max(1, Number(p.totalSessions) || 1);
                  const cleared = done >= tot;
                  return (
                    <option key={p.id} value={p.id}>
                      {cleared ? '✓ [CLEARED] ' : ''}
                      {p.patientCode} — {p.fullName} ({done}/{tot} sessions) •{' '}
                      {p.primaryCondition || 'Rehab'}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </div>

        {/* Quick Select Chips for Cleared Patients */}
        {clearedPatients.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
              <UserCheck className="w-3.5 h-3.5" />
              All Sessions Completed:
            </span>
            {clearedPatients.slice(0, 8).map((p) => {
              const active = selectedPatient?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPatientId(p.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  {p.fullName} ({p.completedSessions}/{Math.max(1, p.totalSessions)})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State */}
      {!analysis || !effectiveOv ? (
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-10 text-center text-sm text-[#6B5B87]">
          No clinic patients found yet. Register a patient first to generate a Final Summary &amp; Clearance Report.
        </div>
      ) : (
        <>
          {/* Auto-Analysis Digest + AI Enhance + Copy Switcher */}
          <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-bold border ${
                    analysis.isTreatmentCleared
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-amber-50 text-amber-800 border-amber-300'
                  }`}
                >
                  {analysis.isTreatmentCleared ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  {analysis.isTreatmentCleared
                    ? `Treatment Cleared (${analysis.completedSessions}/${analysis.totalSessions})`
                    : `In Progress (${analysis.completedSessions}/${analysis.totalSessions})`}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[#23084E] font-medium">
                  IA: <strong>{analysis.initialAssessments.length}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[#23084E] font-medium">
                  SOAP: <strong>{analysis.clinicalNotes.length}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[#23084E] font-medium">
                  ROM: <strong>{analysis.romProgress.length}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[#23084E] font-medium">
                  Exercises: <strong>{analysis.homeExercises.length}</strong>
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[#23084E] font-medium">
                  Invoices: <strong>{analysis.invoices.length}</strong>
                </span>
                <span
                  className={`px-2.5 py-1 rounded-lg font-semibold border ${
                    analysis.billingCleared
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {analysis.billingCleared
                    ? 'Billing Cleared ✓'
                    : `Balance ₹${Math.round(analysis.balanceDue).toLocaleString('en-IN')}`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleAiAnalyse()}
                  disabled={aiBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#5B21B6] to-[#23084E] hover:opacity-95 text-white text-xs font-bold disabled:opacity-60"
                >
                  {aiBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {aiBusy
                    ? 'Analysing...'
                    : aiEnhanced
                      ? 'Re-run AI Analysis'
                      : 'AI Analyse & Enhance'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOverrides(analysis.defaultOverrides);
                    setAiEnhanced(false);
                    onNotify('ok', 'Reset report text to auto-analysed values.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DDF5] bg-white hover:bg-[#FAF8FF] text-xs font-semibold text-[#23084E]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Auto-Refresh
                </button>
              </div>
            </div>

            {/* Copy Mode + Toggle Panels */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-[#F0E9FA]">
              <div className="flex flex-wrap items-center gap-1.5 bg-[#FAF8FF] p-1 rounded-xl border border-[#E5DDF5]">
                {(
                  [
                    { id: 'both', label: 'Both Copies (Patient + Doctor)' },
                    { id: 'patient', label: 'Patient Copy Only' },
                    { id: 'doctor', label: 'Doctor Copy (Seal & Sign)' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCopyMode(m.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      copyMode === m.id
                        ? 'bg-[#5B21B6] text-white shadow-sm'
                        : 'text-[#4C3A6B] hover:bg-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditPanel((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Edit Report Text
                  {showEditPanel ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSealStudio((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-900"
                >
                  <Stamp className="w-3.5 h-3.5 text-indigo-700" />
                  Doctor Seal &amp; Sign
                  {showSealStudio ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Export, WhatsApp Share & Print Toolbar */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#F0E9FA]">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-bold"
              >
                <Printer className="w-3.5 h-3.5" />
                Print {copyMode === 'both' ? 'Both Copies' : copyMode === 'doctor' ? 'Doctor Copy' : 'Patient Copy'}
              </button>

              <a
                href={patientWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp Patient Copy
              </a>
              <a
                href={doctorWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp Doctor Copy
              </a>

              <div className="h-5 w-px bg-[#E5DDF5] mx-1 hidden sm:block" />

              <span className="text-[11px] font-bold text-[#6B5B87] inline-flex items-center gap-1">
                <Download className="w-3.5 h-3.5" />
                Download:
              </span>
              {FINAL_SUMMARY_EXPORT_FORMATS.map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => handleExport(fmt.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                    fmt.id === 'pdf'
                      ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                      : fmt.id === 'doc'
                        ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                        : fmt.id === 'xls'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                  }`}
                >
                  {fmt.id === 'xls' || fmt.id === 'csv' ? (
                    <FileSpreadsheet className="w-3 h-3" />
                  ) : (
                    <FileText className="w-3 h-3" />
                  )}
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Collapsible Edit Report Panel */}
          {showEditPanel && (
            <div className="no-print bg-white border border-[#E5DDF5] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#23084E] flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-[#5B21B6]" />
                  Customize Final Summary Text Before Printing / Exporting
                </h3>
                <label className="inline-flex items-center gap-2 text-xs text-[#4C3A6B] font-medium">
                  <input
                    type="checkbox"
                    checked={effectiveOv.includeBillingInPatientCopy}
                    onChange={(e) =>
                      setOverrides({
                        ...effectiveOv,
                        includeBillingInPatientCopy: e.target.checked,
                      })
                    }
                  />
                  Show billing summary in Patient Copy
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Report Number
                  </label>
                  <input
                    type="text"
                    value={effectiveOv.reportNumber}
                    onChange={(e) => setOverrides({ ...effectiveOv, reportNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={effectiveOv.reportDate}
                    onChange={(e) => setOverrides({ ...effectiveOv, reportDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Discharge / Clearance Status
                  </label>
                  <select
                    value={effectiveOv.dischargeStatus}
                    onChange={(e) =>
                      setOverrides({
                        ...effectiveOv,
                        dischargeStatus: e.target
                          .value as FinalSummaryEditableOverrides['dischargeStatus'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs font-semibold"
                  >
                    <option value="Cleared — Treatment Completed">
                      Cleared — Treatment Completed
                    </option>
                    <option value="Improved — Maintenance Care">
                      Improved — Maintenance Care
                    </option>
                    <option value="Ongoing Follow-Up Advised">Ongoing Follow-Up Advised</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Patient Copy — Friendly Recovery Summary (English)
                  </label>
                  <textarea
                    rows={4}
                    value={effectiveOv.patientFriendlySummary}
                    onChange={(e) =>
                      setOverrides({ ...effectiveOv, patientFriendlySummary: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Patient Copy — தமிழ் சுருக்கம் (Tamil Summary)
                  </label>
                  <textarea
                    rows={4}
                    value={effectiveOv.patientSummaryTa}
                    onChange={(e) =>
                      setOverrides({ ...effectiveOv, patientSummaryTa: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Doctor Copy — Clinical Executive Summary
                  </label>
                  <textarea
                    rows={3}
                    value={effectiveOv.executiveSummary}
                    onChange={(e) =>
                      setOverrides({ ...effectiveOv, executiveSummary: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Treatment Outcome
                  </label>
                  <textarea
                    rows={2}
                    value={effectiveOv.treatmentOutcome}
                    onChange={(e) =>
                      setOverrides({ ...effectiveOv, treatmentOutcome: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Functional Status
                  </label>
                  <textarea
                    rows={2}
                    value={effectiveOv.functionalStatus}
                    onChange={(e) =>
                      setOverrides({ ...effectiveOv, functionalStatus: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Home Maintenance Advice (one item per line)
                  </label>
                  <textarea
                    rows={4}
                    value={effectiveOv.homeMaintenanceAdvice.join('\n')}
                    onChange={(e) =>
                      setOverrides({
                        ...effectiveOv,
                        homeMaintenanceAdvice: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                    Precautions / Red-Flag Warnings (one item per line)
                  </label>
                  <textarea
                    rows={4}
                    value={effectiveOv.precautions.join('\n')}
                    onChange={(e) =>
                      setOverrides({
                        ...effectiveOv,
                        precautions: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4C3A6B] mb-1">
                  Follow-Up Recommendations
                </label>
                <input
                  type="text"
                  value={effectiveOv.followUpRecommendations}
                  onChange={(e) =>
                    setOverrides({ ...effectiveOv, followUpRecommendations: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#E5DDF5] text-xs"
                />
              </div>
            </div>
          )}

          {/* Collapsible Doctor Official Seal & Signature Studio */}
          {showSealStudio && (
            <div className="no-print bg-indigo-50/50 border border-indigo-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-indigo-700" />
                    Doctor Official Seal &amp; Signature Studio (Saved Automatically)
                  </h3>
                  <p className="text-[11px] text-indigo-800">
                    Appears on the Doctor Copy preview, Print output, PDF, Word (.doc), and HTML exports.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateSeal({ sealStyle: 'circular' })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      sealConfig.sealStyle === 'circular'
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-white text-indigo-900 border-indigo-200'
                    }`}
                  >
                    Circular Seal
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSeal({ sealStyle: 'rectangular' })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      sealConfig.sealStyle === 'rectangular'
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-white text-indigo-900 border-indigo-200'
                    }`}
                  >
                    Rectangular Stamp
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Doctor Name
                  </label>
                  <input
                    type="text"
                    value={sealConfig.doctorName}
                    onChange={(e) => updateSeal({ doctorName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Credentials
                  </label>
                  <input
                    type="text"
                    value={sealConfig.credentials}
                    onChange={(e) => updateSeal({ credentials: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Doctor Reg. Number
                  </label>
                  <input
                    type="text"
                    value={sealConfig.regNumber}
                    onChange={(e) => updateSeal({ regNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Clinic Reg. No (Optional)
                  </label>
                  <input
                    type="text"
                    value={sealConfig.clinicRegNumber}
                    onChange={(e) => updateSeal({ clinicRegNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Seal / Stamp Clinic Title
                  </label>
                  <input
                    type="text"
                    value={sealConfig.sealTitle}
                    onChange={(e) => updateSeal({ sealTitle: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={sealConfig.designation}
                    onChange={(e) => updateSeal({ designation: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    City / State (Seal Arc)
                  </label>
                  <input
                    type="text"
                    value={sealConfig.sealCity}
                    onChange={(e) => updateSeal({ sealCity: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs"
                  />
                </div>
              </div>

              {/* Upload Seal & Signature + Draw Pad */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-indigo-200">
                <div className="bg-white border border-indigo-200 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-bold text-indigo-950">Upload Seal &amp; Signature Images</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Seal Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleSealImageUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {sealConfig.sealImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateSeal({ sealImageDataUrl: '' })}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Use Auto Stamp
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#23084E] hover:bg-[#3B0F7A] text-white text-xs font-bold">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Signature Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleSignatureImageUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {sealConfig.signatureImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateSeal({ signatureImageDataUrl: '' })}
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Clear Sign
                      </button>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-indigo-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <PenTool className="w-3.5 h-3.5 text-indigo-700" />
                      Or Draw Doctor Signature Here
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={clearSignaturePad}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eraser className="w-3 h-3" />
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={saveDrawnSignature}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Apply Sign
                      </button>
                    </div>
                  </div>
                  <canvas
                    ref={sigCanvasRef}
                    width={420}
                    height={110}
                    onPointerDown={handleSigPointerDown}
                    onPointerMove={handleSigPointerMove}
                    onPointerUp={handleSigPointerUp}
                    onPointerLeave={handleSigPointerUp}
                    className="w-full h-24 border border-dashed border-indigo-300 rounded-lg bg-[#FAF8FF] touch-none cursor-crosshair"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Printable Live Preview Sheets */}
          <div className="printable-clinic-report space-y-6">
            {/* PATIENT COPY */}
            {(copyMode === 'patient' || copyMode === 'both') && (
              <div className="bg-white border-2 border-[#E5DDF5] rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b-4 border-[#5B21B6] pb-4">
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#23084E]">
                      {clinicMeta.brandName}
                    </h3>
                    <p className="text-xs text-[#6B5B87]">{clinicMeta.tagline}</p>
                    <p className="text-[11px] text-[#6B5B87] mt-0.5">
                      {clinicMeta.address} • Helpline: {clinicMeta.phone}
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <span className="inline-block px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-[11px] font-extrabold tracking-wider">
                      PATIENT COPY
                    </span>
                    <div className="text-[11px] text-[#6B5B87] mt-1">
                      Ref: <strong>{effectiveOv.reportNumber}</strong> • {effectiveOv.reportDate}
                    </div>
                  </div>
                </div>

                {/* Patient Info Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 text-xs">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#6B5B87]">Patient</div>
                    <div className="font-bold text-[#23084E] mt-0.5">
                      {analysis.patient.fullName}
                    </div>
                    <div className="text-[11px] text-[#6B5B87]">
                      {analysis.patient.age}y / {analysis.patient.gender} •{' '}
                      {analysis.patient.patientCode || 'OPD'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#6B5B87]">
                      Condition / Treatment
                    </div>
                    <div className="font-bold text-[#23084E] mt-0.5">
                      {analysis.primaryDiagnosis}
                    </div>
                    <div className="text-[11px] text-[#6B5B87]">
                      {analysis.treatmentStartDate} → {analysis.treatmentEndDate}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#6B5B87]">
                      Clearance Status
                    </div>
                    <div className="font-bold text-emerald-700 mt-0.5">
                      {effectiveOv.dischargeStatus}
                    </div>
                    <div className="text-[11px] text-[#6B5B87]">
                      Phone: {analysis.patient.phone}
                    </div>
                  </div>
                </div>

                {/* Friendly KPIs */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
                    <div className="text-[10px] font-bold uppercase text-emerald-800">
                      Sessions Done
                    </div>
                    <div className="text-lg font-display font-bold text-emerald-950 mt-0.5">
                      {analysis.completedSessions} / {analysis.totalSessions}
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-700">
                      {analysis.completionPct}% Complete
                    </div>
                  </div>
                  <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-3 text-center">
                    <div className="text-[10px] font-bold uppercase text-violet-800">
                      Pain Score (NRS)
                    </div>
                    <div className="text-lg font-display font-bold text-violet-950 mt-0.5">
                      {analysis.initialPain}/10 → {analysis.finalPain}/10
                    </div>
                    <div className="text-[11px] font-semibold text-violet-700">
                      {analysis.painReliefPct}% Relief
                    </div>
                  </div>
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-center">
                    <div className="text-[10px] font-bold uppercase text-indigo-800">
                      Home Exercises
                    </div>
                    <div className="text-lg font-display font-bold text-indigo-950 mt-0.5">
                      {effectiveOv.homeMaintenanceAdvice.length}
                    </div>
                    <div className="text-[11px] font-semibold text-indigo-700">
                      Daily Care Guide
                    </div>
                  </div>
                </div>

                {/* Friendly Narrative */}
                <div className="space-y-1.5">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#5B21B6]">
                    Your Recovery Summary
                  </h4>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-[#2A1F3D]">
                    {effectiveOv.patientFriendlySummary}
                  </p>
                </div>

                {effectiveOv.patientSummaryTa?.trim() && (
                  <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 space-y-1">
                    <h4 className="text-xs font-extrabold text-amber-900">
                      தமிழ் சுருக்கம் (Tamil Summary)
                    </h4>
                    <p className="text-xs leading-relaxed text-amber-950">
                      {effectiveOv.patientSummaryTa}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-emerald-50/40 border border-emerald-200 rounded-xl p-4 space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                      Home Maintenance Plan
                    </h4>
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#2A1F3D]">
                      {effectiveOv.homeMaintenanceAdvice.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ol>
                  </div>
                  <div className="bg-rose-50/50 border border-rose-200 rounded-xl p-4 space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-rose-800">
                      Important Precautions
                    </h4>
                    <ul className="list-disc list-inside space-y-1.5 text-xs text-rose-950">
                      {effectiveOv.precautions.map((p, idx) => (
                        <li key={idx}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 text-xs">
                  <div>
                    <strong className="text-[#23084E]">Follow-Up Advice:</strong>{' '}
                    <span className="text-[#4C3A6B]">{effectiveOv.followUpRecommendations}</span>
                  </div>
                  {effectiveOv.includeBillingInPatientCopy && (
                    <div className="shrink-0 font-bold text-[#23084E]">
                      Paid ₹{Math.round(analysis.totalPaid).toLocaleString('en-IN')} / ₹
                      {Math.round(analysis.totalBilled).toLocaleString('en-IN')}{' '}
                      <span
                        className={
                          analysis.billingCleared ? 'text-emerald-700' : 'text-rose-700'
                        }
                      >
                        ({analysis.billingCleared ? 'CLEARED ✓' : `DUE ₹${Math.round(analysis.balanceDue)}`})
                      </span>
                    </div>
                  )}
                </div>

                <div className="border-t border-dashed border-[#CBD5E1] pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-[#6B5B87]">
                  <span>
                    Attending Physiotherapist: <strong className="text-[#23084E]">{sealConfig.doctorName}</strong> ({sealConfig.credentials}) • Reg: {sealConfig.regNumber}
                  </span>
                  <span>Call / WhatsApp: {clinicMeta.phone}</span>
                </div>
              </div>
            )}

            {/* DOCTOR COPY WITH OFFICIAL SEAL & SIGNATURE */}
            {(copyMode === 'doctor' || copyMode === 'both') && (
              <div
                className={`bg-white border-2 border-[#23084E]/30 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5 ${
                  copyMode === 'both' ? 'print:break-before-page' : ''
                }`}
                style={copyMode === 'both' ? { pageBreakBefore: 'always' } : undefined}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b-4 border-[#23084E] pb-4">
                  <div>
                    <h3 className="font-display text-xl font-bold text-[#23084E]">
                      {clinicMeta.brandName}
                    </h3>
                    <p className="text-xs font-bold text-indigo-800 tracking-wide">
                      CLINICAL DISCHARGE &amp; TREATMENT CLEARANCE RECORD
                    </p>
                    <p className="text-[11px] text-[#6B5B87] mt-0.5">
                      {clinicMeta.address} • Helpline: {clinicMeta.phone}
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <span className="inline-block px-3 py-1 rounded-lg bg-indigo-100 border border-indigo-300 text-indigo-950 text-[11px] font-extrabold tracking-wider">
                      DOCTOR COPY • OFFICIAL
                    </span>
                    <div className="text-[11px] text-[#6B5B87] mt-1">
                      Ref: <strong>{effectiveOv.reportNumber}-DR</strong> • {effectiveOv.reportDate}
                    </div>
                  </div>
                </div>

                {/* Full Clinical Header Table */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 text-xs">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#6B5B87]">Patient</div>
                    <div className="font-bold text-[#23084E]">{analysis.patient.fullName}</div>
                    <div className="text-[11px] text-[#6B5B87]">
                      {analysis.patient.age}y / {analysis.patient.gender} •{' '}
                      {analysis.patient.patientCode || 'OPD'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#6B5B87]">
                      Diagnosis / Care
                    </div>
                    <div className="font-bold text-[#23084E]">{analysis.primaryDiagnosis}</div>
                    <div className="text-[11px] text-[#6B5B87]">
                      Referred: {analysis.patient.referredBy || analysis.latestAssessment?.referredBy || 'Self'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#6B5B87]">
                      Attendance &amp; Period
                    </div>
                    <div className="font-bold text-[#23084E]">
                      {analysis.completedSessions} / {analysis.totalSessions} ({analysis.completionPct}%)
                    </div>
                    <div className="text-[11px] text-[#6B5B87]">
                      {analysis.treatmentStartDate} to {analysis.treatmentEndDate}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#6B5B87]">
                      Discharge Status
                    </div>
                    <div className="font-bold text-emerald-700">{effectiveOv.dischargeStatus}</div>
                    <div className="text-[11px] text-[#6B5B87]">
                      Pain: {analysis.initialPain}/10 → {analysis.finalPain}/10 ({analysis.painReliefPct}%)
                    </div>
                  </div>
                </div>

                {/* Executive Clinical Summary */}
                <div className="space-y-1.5">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#23084E] flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-[#5B21B6]" />
                    Clinical Executive Summary
                  </h4>
                  <p className="text-xs leading-relaxed text-[#2A1F3D] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5">
                    {effectiveOv.executiveSummary}
                  </p>
                </div>

                {/* Structured Outcomes */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse border border-[#E5DDF5]">
                    <tbody>
                      <tr className="border-b border-[#E5DDF5]">
                        <th className="bg-[#F3EEFC] text-[#23084E] text-left px-3 py-2 w-44 font-bold">
                          Treatment Outcome
                        </th>
                        <td className="px-3 py-2 text-[#2A1F3D]">{effectiveOv.treatmentOutcome}</td>
                      </tr>
                      <tr className="border-b border-[#E5DDF5]">
                        <th className="bg-[#F3EEFC] text-[#23084E] text-left px-3 py-2 font-bold">
                          Pain &amp; ROM Progress
                        </th>
                        <td className="px-3 py-2 text-[#2A1F3D]">
                          {effectiveOv.painAndRomProgress}
                        </td>
                      </tr>
                      <tr className="border-b border-[#E5DDF5]">
                        <th className="bg-[#F3EEFC] text-[#23084E] text-left px-3 py-2 font-bold">
                          Functional Status
                        </th>
                        <td className="px-3 py-2 text-[#2A1F3D]">{effectiveOv.functionalStatus}</td>
                      </tr>
                      <tr>
                        <th className="bg-[#F3EEFC] text-[#23084E] text-left px-3 py-2 font-bold">
                          Follow-Up Plan
                        </th>
                        <td className="px-3 py-2 text-[#2A1F3D]">
                          {effectiveOv.followUpRecommendations}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Initial Assessment Snapshot */}
                {analysis.latestAssessment && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#23084E] flex items-center gap-1.5">
                      <ClipboardCheck className="w-3.5 h-3.5 text-indigo-700" />
                      Initial Assessment Findings ({analysis.latestAssessment.assessmentCode})
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs bg-indigo-50/40 border border-indigo-200 rounded-xl p-3.5">
                      <div>
                        <strong className="text-indigo-950">Chief Complaints:</strong>{' '}
                        {analysis.latestAssessment.chiefComplaints || '—'}
                      </div>
                      <div>
                        <strong className="text-indigo-950">Past Medical/Surgical Hx:</strong>{' '}
                        {analysis.latestAssessment.pastMedicalSurgicalHistory || '—'}
                      </div>
                      <div>
                        <strong className="text-indigo-950">Movement / Power:</strong>{' '}
                        {analysis.latestAssessment.examination?.movementExam || '—'} | Power:{' '}
                        {analysis.latestAssessment.examination?.musclePower || '—'}
                      </div>
                      <div>
                        <strong className="text-indigo-950">Initial Management Plan:</strong>{' '}
                        {analysis.latestAssessment.physiotherapyManagement ||
                          analysis.latestAssessment.treatmentPlan ||
                          '—'}
                      </div>
                    </div>
                  </div>
                )}

                {/* ROM Progress Table */}
                {analysis.romProgress.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#23084E]">
                      Objective ROM Progression (Goniometer)
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse border border-[#E5DDF5]">
                        <thead>
                          <tr className="bg-[#5B21B6] text-white">
                            <th className="text-left px-3 py-2">Joint</th>
                            <th className="text-left px-3 py-2">Motion</th>
                            <th className="text-center px-2 py-2">Baseline</th>
                            <th className="text-center px-2 py-2">Final</th>
                            <th className="text-center px-2 py-2">Delta</th>
                            <th className="text-center px-2 py-2">Target</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analysis.romProgress.map((r, i) => (
                            <tr key={i} className="border-t border-[#E5DDF5]">
                              <td className="px-3 py-1.5 font-semibold">{r.joint}</td>
                              <td className="px-3 py-1.5">{r.motion}</td>
                              <td className="px-2 py-1.5 text-center">{r.baselineDeg}°</td>
                              <td className="px-2 py-1.5 text-center font-bold">{r.finalDeg}°</td>
                              <td
                                className={`px-2 py-1.5 text-center font-bold ${
                                  r.deltaDeg >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {r.deltaDeg >= 0 ? `+${r.deltaDeg}°` : `${r.deltaDeg}°`}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                {r.targetDeg > 0 ? `${r.targetDeg}° (${r.attainmentPct}%)` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Clinical SOAP Log */}
                {analysis.clinicalNotes.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#23084E]">
                      Clinical SOAP Notes Timeline ({analysis.clinicalNotes.length})
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] border-collapse border border-[#E5DDF5]">
                        <thead>
                          <tr className="bg-[#23084E] text-white">
                            <th className="text-left px-2.5 py-1.5">Date</th>
                            <th className="text-center px-2 py-1.5">Pain</th>
                            <th className="text-left px-2.5 py-1.5">Subjective / Objective</th>
                            <th className="text-left px-2.5 py-1.5">Assessment / Plan</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analysis.clinicalNotes.map((n, i) => (
                            <tr key={n.id || i} className="border-t border-[#E5DDF5] align-top">
                              <td className="px-2.5 py-1.5 whitespace-nowrap font-semibold">
                                {i + 1}. {n.visitDate}
                              </td>
                              <td className="px-2 py-1.5 text-center font-bold">
                                {n.painScore}/10
                              </td>
                              <td className="px-2.5 py-1.5">
                                <div>
                                  <strong>S:</strong> {n.subjective || '—'}
                                </div>
                                <div>
                                  <strong>O:</strong> {n.objective || '—'}
                                </div>
                              </td>
                              <td className="px-2.5 py-1.5">
                                <div>
                                  <strong>A:</strong> {n.assessment || '—'}
                                </div>
                                <div>
                                  <strong>P:</strong> {n.plan || '—'}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Billing Clearance */}
                <div className="bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-[#23084E]">Billing &amp; Records Clearance:</strong>{' '}
                    {analysis.invoices.length} Invoice(s) • {analysis.claimBills.length} Claim Bill(s) •{' '}
                    {analysis.bookings.length} Visit(s)
                  </span>
                  <span className="font-bold text-[#23084E]">
                    Billed ₹{Math.round(analysis.totalBilled).toLocaleString('en-IN')} | Paid ₹
                    {Math.round(analysis.totalPaid).toLocaleString('en-IN')} | Balance ₹
                    {Math.round(analysis.balanceDue).toLocaleString('en-IN')}{' '}
                    <span
                      className={
                        analysis.billingCleared ? 'text-emerald-700' : 'text-rose-700'
                      }
                    >
                      ({analysis.billingCleared ? 'ACCOUNT CLEARED' : 'PENDING'})
                    </span>
                  </span>
                </div>

                {/* Official Doctor Seal & Signature Footer */}
                <div className="pt-5 border-t border-[#E5DDF5] flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                  <div className="text-center">
                    <DoctorSealVisual seal={sealConfig} />
                    <div className="text-[10px] font-extrabold tracking-widest text-indigo-800 mt-1.5">
                      OFFICIAL CLINIC SEAL
                    </div>
                  </div>

                  <div className="text-center sm:text-right">
                    <div className="h-14 flex items-end justify-center sm:justify-end mb-1">
                      {sealConfig.signatureImageDataUrl ? (
                        <img
                          src={sealConfig.signatureImageDataUrl}
                          alt="Doctor Signature"
                          className="max-h-14 max-w-[200px] object-contain"
                        />
                      ) : (
                        <span className="font-serif italic text-xl text-indigo-800 px-3">
                          {sealConfig.doctorName}
                        </span>
                      )}
                    </div>
                    <div className="border-t-2 border-[#23084E] pt-1.5 min-w-[210px]">
                      <div className="text-sm font-bold text-[#23084E]">
                        {sealConfig.doctorName}
                      </div>
                      <div className="text-[11px] text-[#4C3A6B]">{sealConfig.credentials}</div>
                      <div className="text-[11px] text-[#4C3A6B]">{sealConfig.designation}</div>
                      <div className="text-[11px] font-bold text-indigo-800 mt-0.5">
                        Reg. No: {sealConfig.regNumber}
                        {sealConfig.clinicRegNumber ? ` | Clinic: ${sealConfig.clinicRegNumber}` : ''}
                      </div>
                      <div className="text-[10px] text-[#6B5B87]">
                        Issued On: {effectiveOv.reportDate}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
