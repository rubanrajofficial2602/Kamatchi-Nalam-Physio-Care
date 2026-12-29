import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PlusCircle,
  Printer,
  Receipt,
  Stethoscope,
  Trash2,
  TrendingDown,
  UserCheck,
  X,
} from 'lucide-react';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { buildWhatsAppTicketUrl } from '../lib/appointmentPass';
import { buildPatientTreatmentSummary } from '../lib/patientHistory';
import {
  ClinicHeaderMeta,
  exportInitialAssessment,
  InitialAssessmentExportFormat,
} from '../lib/initialAssessmentExport';
import {
  DeskStoreSnapshot,
  InitialAssessmentPdfDoc,
  InitialAssessmentRecord,
  PatientInvoiceRecord,
  RegisteredPatient,
} from '../types/clinicDesk';

export interface CreateUnlimitedSessionPayload {
  visitDate: string;
  therapistName: string;
  painScore: number;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  nextFollowUpDate: string;
}

interface PatientProfileModalProps {
  patient: RegisteredPatient | null;
  snapshot: DeskStoreSnapshot;
  cms: ClinicCmsConfig;
  currency: string;
  onClose: () => void;
  onEditPatient?: (pt: RegisteredPatient) => void;
  onDeletePatient?: (pt: RegisteredPatient) => void;
  onAdjustSession?: (pt: RegisteredPatient, delta: 1 | -1) => void;
  onCreateSession?: (
    pt: RegisteredPatient,
    payload: CreateUnlimitedSessionPayload
  ) => Promise<boolean>;
  onJumpToAssessment?: (pt: RegisteredPatient) => void;
  onJumpToClinical?: (pt: RegisteredPatient) => void;
  onJumpToBooking?: (pt: RegisteredPatient) => void;
  onJumpToBilling?: (pt: RegisteredPatient) => void;
  onOpenReceipt?: (inv: PatientInvoiceRecord) => void;
  onOpenLastHistory?: (pt: RegisteredPatient) => void;
}

type ProfileSectionTab = 'overview' | 'assessments' | 'clinical' | 'bookings' | 'billing';

function todayIsoDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function PatientProfileModal({
  patient,
  snapshot,
  cms,
  currency,
  onClose,
  onEditPatient,
  onDeletePatient,
  onAdjustSession,
  onCreateSession,
  onJumpToAssessment,
  onJumpToClinical,
  onJumpToBooking,
  onJumpToBilling,
  onOpenReceipt,
  onOpenLastHistory,
}: PatientProfileModalProps) {
  const [sectionTab, setSectionTab] = useState<ProfileSectionTab>('overview');
  const [previewPdf, setPreviewPdf] = useState<InitialAssessmentPdfDoc | null>(null);
  const [downloadToast, setDownloadToast] = useState<string | null>(null);
  const [createSessionOpen, setCreateSessionOpen] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [sessionForm, setSessionForm] = useState<CreateUnlimitedSessionPayload>(() => ({
    visitDate: todayIsoDate(),
    therapistName: cms.clinicProfile.specialistName.en || 'Dr. Kamatchi Nalam',
    painScore: 5,
    subjective: '',
    objective: '',
    assessment: '',
    plan: '',
    nextFollowUpDate: '',
  }));

  const clinicMeta: ClinicHeaderMeta = useMemo(
    () => ({
      brandName: cms.clinicProfile.brandName.en,
      address: cms.clinicProfile.locationValue.en,
      phone: cms.clinicProfile.phoneValue,
    }),
    [
      cms.clinicProfile.brandName.en,
      cms.clinicProfile.locationValue.en,
      cms.clinicProfile.phoneValue,
    ]
  );

  const patientRecords = useMemo(() => {
    if (!patient) {
      return {
        assessments: [] as InitialAssessmentRecord[],
        notes: [],
        bookings: [],
        invoices: [] as PatientInvoiceRecord[],
        totalBilled: 0,
        totalPaid: 0,
        outstanding: 0,
      };
    }

    const matchPatient = (rec: { patientId?: string; patientCode?: string; patientPhone?: string }) =>
      rec.patientId === patient.id ||
      (patient.patientCode && rec.patientCode === patient.patientCode) ||
      (patient.phone && rec.patientPhone === patient.phone);

    const assessments = (snapshot.initialAssessments || []).filter(matchPatient);
    const notes = (snapshot.clinicalNotes || []).filter(matchPatient);
    const bookings = snapshot.bookings.filter(matchPatient);
    const invoices = snapshot.invoices.filter(matchPatient);
    const activeInvoices = invoices.filter((i) => i.paymentStatus !== 'void');

    return {
      assessments,
      notes,
      bookings,
      invoices,
      totalBilled: activeInvoices.reduce((s, i) => s + i.totalAmount, 0),
      totalPaid: activeInvoices.reduce((s, i) => s + i.amountPaid, 0),
      outstanding: activeInvoices.reduce((s, i) => s + i.balanceDue, 0),
    };
  }, [patient, snapshot]);

  const treatmentSummary = useMemo(
    () => (patient ? buildPatientTreatmentSummary(patient, snapshot) : null),
    [patient, snapshot]
  );

  if (!patient) return null;

  const serviceTitle =
    cms.services.find((s) => s.id === patient.serviceId)?.title.en || 'Orthopedic Physiotherapy';
  const sessionPct = Math.min(
    100,
    Math.round((patient.completedSessions / Math.max(1, patient.totalSessions)) * 100)
  );

  const handleExportAssessment = (
    rec: InitialAssessmentRecord,
    fmt: InitialAssessmentExportFormat
  ) => {
    exportInitialAssessment(rec, fmt, clinicMeta);
    setDownloadToast(`Downloaded ${rec.assessmentCode} as ${fmt.toUpperCase()}.`);
    window.setTimeout(() => setDownloadToast(null), 2600);
  };

  const whatsappUrl = buildWhatsAppTicketUrl(
    patient.phone,
    `Hello ${patient.fullName} (${patient.patientCode}),\nGreetings from *${cms.clinicProfile.brandName.en}*.\nYour physiotherapy package (${patient.packageName}) stands at ${patient.completedSessions}/${patient.totalSessions} sessions.\nHelpline: ${cms.clinicProfile.phoneValue}`
  );

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="bg-white border border-[#E5DDF5] rounded-2xl max-w-4xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl my-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white px-5 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-purple-200">
                  <span className="px-2 py-0.5 rounded bg-white/15 text-white font-bold">
                    {patient.patientCode}
                  </span>
                  <span>
                    {patient.age} yrs · {patient.gender}
                    {patient.dateOfBirth ? ` · DOB ${patient.dateOfBirth}` : ''}
                    {` · Reg ${patient.registrationDate || patient.createdAt.slice(0, 10)}`}
                  </span>
                  {patient.isPostFracture && (
                    <span className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 font-semibold">
                      Post-Fracture Protocol
                    </span>
                  )}
                </div>
                <h3 className="font-display text-lg sm:text-xl font-bold truncate mt-0.5">
                  {patient.fullName}
                </h3>
                <div className="text-xs text-purple-100 truncate">
                  {serviceTitle}
                  {patient.primaryCondition ? ` · ${patient.primaryCondition}` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onCreateSession && (
                <button
                  type="button"
                  onClick={() => {
                    setSessionForm({
                      visitDate: todayIsoDate(),
                      therapistName: cms.clinicProfile.specialistName.en || 'Dr. Kamatchi Nalam',
                      painScore: patient.painScore || 5,
                      subjective: '',
                      objective: '',
                      assessment: '',
                      plan: '',
                      nextFollowUpDate: '',
                    });
                    setCreateSessionOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#170F26] text-xs font-bold shadow-xs"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Create Session
                </button>
              )}
              {onOpenLastHistory && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLastHistory(patient);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#23084E] hover:bg-purple-50 text-xs font-semibold"
                >
                  <History className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Last History
                </button>
              )}
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              {onEditPatient && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditPatient(patient);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Patient
                </button>
              )}
              {onDeletePatient && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDeletePatient(patient);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Patient
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white"
                aria-label="Close patient profile"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Section Switcher Tabs */}
          <div className="bg-[#FAF8FF] border-b border-[#E5DDF5] px-5 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {(
              [
                ['overview', 'Full Profile & Vitals'],
                ['assessments', `Initial Assessments (${patientRecords.assessments.length})`],
                ['clinical', `Clinical Notes & ROM (${patientRecords.notes.length})`],
                ['bookings', `Appointments (${patientRecords.bookings.length})`],
                ['billing', `Billing & Dues (${patientRecords.invoices.length})`],
              ] as [ProfileSectionTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSectionTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  sectionTab === id
                    ? 'bg-[#23084E] text-white'
                    : 'bg-white text-[#4D3F68] border border-[#E5DDF5] hover:border-[#5B21B6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {downloadToast && (
            <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2 shrink-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{downloadToast}</span>
            </div>
          )}

          {/* Body Content */}
          <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5 text-xs">
            {/* Quick Workflow Actions Bar */}
            {(onCreateSession || onJumpToAssessment || onJumpToClinical || onJumpToBooking || onJumpToBilling) && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#F3EEFC]/60 border border-[#E5DDF5]">
                <span className="text-[11px] font-bold text-[#23084E] mr-1">
                  Quick Actions:
                </span>
                {onCreateSession && (
                  <button
                    type="button"
                    onClick={() => {
                      setSessionForm({
                        visitDate: todayIsoDate(),
                        therapistName: cms.clinicProfile.specialistName.en || 'Dr. Kamatchi Nalam',
                        painScore: patient.painScore || 5,
                        subjective: '',
                        objective: '',
                        assessment: '',
                        plan: '',
                        nextFollowUpDate: '',
                      });
                      setCreateSessionOpen((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Create Session (No Limit)
                  </button>
                )}
                {onJumpToAssessment && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToAssessment(patient);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] font-semibold text-indigo-800"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Initial Assessment
                  </button>
                )}
                {onJumpToClinical && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToClinical(patient);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] font-semibold text-emerald-800"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    Add SOAP / ROM
                  </button>
                )}
                {onJumpToBooking && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToBooking(patient);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] font-semibold text-[#5B21B6]"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Book Slot
                  </button>
                )}
                {onJumpToBilling && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToBilling(patient);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5B21B6] text-white font-semibold"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Create Bill / Collect Due
                  </button>
                )}
              </div>
            )}

            {/* Unlimited Health-Situation Session Creator */}
            {onCreateSession && createSessionOpen && (
              <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase">
                        Session #{patient.completedSessions + 1} · No Limit
                      </span>
                      <h4 className="font-display text-sm font-bold text-[#23084E]">
                        Create Therapy Session for {patient.fullName}
                      </h4>
                    </div>
                    <p className="text-[11px] text-emerald-900 mt-0.5">
                      Add unlimited sessions based on the patient’s evolving health situation. Saves directly to their clinical timeline and updates total completed sessions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateSessionOpen(false)}
                    className="p-1.5 rounded-lg bg-white border border-emerald-200 text-emerald-900 hover:bg-emerald-100"
                    aria-label="Close session creator"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-[#23084E] uppercase">
                      Session Date
                    </label>
                    <input
                      type="date"
                      value={sessionForm.visitDate}
                      onChange={(e) =>
                        setSessionForm((prev) => ({ ...prev, visitDate: e.target.value }))
                      }
                      className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#23084E] uppercase">
                      Treating Therapist
                    </label>
                    <input
                      type="text"
                      value={sessionForm.therapistName}
                      onChange={(e) =>
                        setSessionForm((prev) => ({ ...prev, therapistName: e.target.value }))
                      }
                      className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#23084E] uppercase">
                      Next Follow-Up (Optional)
                    </label>
                    <input
                      type="date"
                      value={sessionForm.nextFollowUpDate}
                      onChange={(e) =>
                        setSessionForm((prev) => ({
                          ...prev,
                          nextFollowUpDate: e.target.value,
                        }))
                      }
                      className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-[#23084E] uppercase flex justify-between">
                    <span>Current Pain Score (VAS 1–10)</span>
                    <span className="font-mono text-[#5B21B6]">{sessionForm.painScore} / 10</span>
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={sessionForm.painScore}
                    onChange={(e) =>
                      setSessionForm((prev) => ({
                        ...prev,
                        painScore: Number(e.target.value) || 5,
                      }))
                    }
                    className="w-full accent-emerald-600 mt-1"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-[#23084E] uppercase">
                      Health Situation / Patient Symptoms (S)
                    </label>
                    <textarea
                      rows={2}
                      value={sessionForm.subjective}
                      onChange={(e) =>
                        setSessionForm((prev) => ({ ...prev, subjective: e.target.value }))
                      }
                      placeholder="Current pain, stiffness, sleep, mobility today..."
                      className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#23084E] uppercase">
                      Examination / Objective Findings (O)
                    </label>
                    <textarea
                      rows={2}
                      value={sessionForm.objective}
                      onChange={(e) =>
                        setSessionForm((prev) => ({ ...prev, objective: e.target.value }))
                      }
                      placeholder="ROM, swelling, muscle power, gait observations..."
                      className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#23084E] uppercase">
                      Progress Assessment (A)
                    </label>
                    <textarea
                      rows={2}
                      value={sessionForm.assessment}
                      onChange={(e) =>
                        setSessionForm((prev) => ({ ...prev, assessment: e.target.value }))
                      }
                      placeholder="Improving / flare-up / ready for next phase..."
                      className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-[#23084E] uppercase">
                      Treatment Given &amp; Plan (P)
                    </label>
                    <textarea
                      rows={2}
                      value={sessionForm.plan}
                      onChange={(e) =>
                        setSessionForm((prev) => ({ ...prev, plan: e.target.value }))
                      }
                      placeholder="IFT/US/manual therapy/exercises done & next steps..."
                      className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreateSessionOpen(false)}
                    className="px-3.5 py-2 rounded-lg bg-white border border-[#D5C7F2] text-xs font-semibold text-[#23084E]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={creatingSession}
                    onClick={async () => {
                      setCreatingSession(true);
                      try {
                        const ok = await onCreateSession(patient, sessionForm);
                        if (ok) {
                          setCreateSessionOpen(false);
                          setDownloadToast(
                            `Session #${patient.completedSessions + 1} created for ${patient.fullName}.`
                          );
                          setSectionTab('clinical');
                          window.setTimeout(() => setDownloadToast(null), 3200);
                        }
                      } finally {
                        setCreatingSession(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    {creatingSession
                      ? 'Saving Session...'
                      : `Save Session #${patient.completedSessions + 1}`}
                  </button>
                </div>
              </div>
            )}

            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                <div className="text-[11px] text-[#4D3F68]">Session Package</div>
                <div className="font-mono text-base font-bold text-[#23084E] mt-0.5">
                  {patient.completedSessions} / {patient.totalSessions}
                </div>
                <div className="text-[10px] text-[#5B21B6] truncate">{patient.packageName}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                <div className="text-[11px] text-[#4D3F68]">Assessments &amp; Notes</div>
                <div className="font-mono text-base font-bold text-[#23084E] mt-0.5">
                  {patientRecords.assessments.length} IA · {patientRecords.notes.length} SOAP
                </div>
                <div className="text-[10px] text-[#4D3F68]">
                  {patientRecords.bookings.length} clinic visit(s)
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                <div className="text-[11px] text-[#4D3F68]">Total Paid</div>
                <div className="font-mono text-base font-bold text-emerald-700 mt-0.5">
                  {currency}
                  {patientRecords.totalPaid.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] text-[#4D3F68]">
                  of {currency}
                  {patientRecords.totalBilled.toLocaleString('en-IN')} billed
                </div>
              </div>
              <div
                className={`p-3 rounded-xl border ${
                  patientRecords.outstanding > 0
                    ? 'bg-red-50 border-red-200'
                    : 'bg-emerald-50 border-emerald-200'
                }`}
              >
                <div
                  className={`text-[11px] ${
                    patientRecords.outstanding > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  Pending Balance
                </div>
                <div
                  className={`font-mono text-base font-bold mt-0.5 ${
                    patientRecords.outstanding > 0 ? 'text-red-800' : 'text-emerald-800'
                  }`}
                >
                  {currency}
                  {patientRecords.outstanding.toLocaleString('en-IN')}
                </div>
                <div className="text-[10px] opacity-80">
                  {patientRecords.outstanding > 0 ? 'Action needed' : 'All settled'}
                </div>
              </div>
            </div>

            {/* Medical Alert Flag */}
            {patient.medicalFlags && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Medical Flags &amp; Contraindications: </span>
                  <span>{patient.medicalFlags}</span>
                </div>
              </div>
            )}

            {/* TAB 1: Overview */}
            {sectionTab === 'overview' && (
              <div className="space-y-4">
                {treatmentSummary && (
                  <div
                    className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      treatmentSummary.isReturning
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-[#FAF8FF] border-[#E5DDF5]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold ${
                            treatmentSummary.isReturning
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#5B21B6] text-white'
                          }`}
                        >
                          <History className="w-3 h-3" />
                          {treatmentSummary.isReturning
                            ? `Already Treated · Returning Patient (${treatmentSummary.totalVisits} Visits)`
                            : 'New Registered Patient'}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#23084E] tabular-nums">
                          Last Visit: {treatmentSummary.lastVisitDate || 'N/A'} (
                          {treatmentSummary.lastVisitRelative})
                        </span>
                      </div>
                      <div className="text-xs text-[#4D3F68]">
                        {treatmentSummary.lastClinicalNote ? (
                          <span>
                            <strong>Last SOAP Plan:</strong>{' '}
                            {treatmentSummary.lastClinicalNote.plan ||
                              treatmentSummary.lastClinicalNote.assessment}{' '}
                            (by {treatmentSummary.lastClinicalNote.therapistName})
                          </span>
                        ) : treatmentSummary.lastAssessment ? (
                          <span>
                            <strong>Last Initial Assessment:</strong>{' '}
                            {treatmentSummary.lastAssessment.provisionalDiagnosis ||
                              treatmentSummary.lastAssessment.treatmentPlan ||
                              treatmentSummary.lastAssessment.assessmentType}
                          </span>
                        ) : (
                          <span>
                            Intake condition:{' '}
                            {patient.primaryCondition || 'Orthopedic Physiotherapy'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-[10px] uppercase text-[#4D3F68]">Pain Trend</div>
                        <div className="inline-flex items-center gap-1 font-bold text-xs text-[#23084E]">
                          <TrendingDown className="w-3.5 h-3.5 text-emerald-700" />
                          {treatmentSummary.initialPain}/10 → {treatmentSummary.latestPain}/10
                        </div>
                      </div>
                      {onOpenLastHistory && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenLastHistory(patient);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Open Timeline
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 space-y-2">
                    <div className="font-bold text-[#23084E] flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#5B21B6]" />
                      Contact &amp; Demographics
                    </div>
                    <div className="space-y-1 text-[#170F26]">
                      <div>
                        <span className="text-[#4D3F68]">Phone:</span>{' '}
                        <a
                          href={`tel:${patient.phone}`}
                          className="font-mono font-semibold text-[#5B21B6] hover:underline"
                        >
                          {patient.phone}
                        </a>
                      </div>
                      <div className="flex items-center gap-1">
                        <Mail className="w-3 h-3 text-[#4D3F68]" />
                        <span>{patient.email || 'No email recorded'}</span>
                      </div>
                      <div className="flex items-start gap-1">
                        <MapPin className="w-3 h-3 text-[#4D3F68] mt-0.5 shrink-0" />
                        <span>{patient.address || 'No residential address recorded'}</span>
                      </div>
                      <div>
                        <span className="text-[#4D3F68]">Referred By:</span>{' '}
                        <strong>{patient.referredBy || 'Self / Walk-In'}</strong>
                      </div>
                      <div className="font-mono text-[11px] text-[#4D3F68]">
                        Registered: {patient.registrationDate || patient.createdAt.slice(0, 10)} ·
                        Last Visit: {patient.lastVisitDate}
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 space-y-2.5">
                    <div className="font-bold text-[#23084E] flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#5B21B6]" />
                      Clinical Intake &amp; Package Progress
                    </div>
                    <div>
                      <span className="text-[#4D3F68]">Primary Condition:</span>{' '}
                      <strong className="text-[#170F26]">
                        {patient.primaryCondition || 'General Orthopedic Care'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#4D3F68]">Baseline Pain Score:</span>{' '}
                      <strong className="font-mono text-[#5B21B6]">
                        {patient.painScore} / 10
                      </strong>
                    </div>
                    {patient.notes && (
                      <div className="p-2.5 rounded-lg bg-white border border-[#E5DDF5] text-[#4D3F68]">
                        {patient.notes}
                      </div>
                    )}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#23084E]">{patient.packageName}</span>
                        <span className="font-mono font-bold text-[#5B21B6]">
                          {patient.completedSessions}/{patient.totalSessions} ({sessionPct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-white border border-[#E5DDF5] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#5B21B6] to-[#7C3AED]"
                          style={{ width: `${sessionPct}%` }}
                        />
                      </div>
                      {onAdjustSession && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={patient.completedSessions <= 0}
                            onClick={() => onAdjustSession(patient, -1)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] font-bold disabled:opacity-40"
                          >
                            -1 Session
                          </button>
                          <button
                            type="button"
                            disabled={patient.completedSessions >= patient.totalSessions}
                            onClick={() => onAdjustSession(patient, 1)}
                            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-40"
                          >
                            +1 Session Attended
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Linked Initial Assessments & PDFs */}
            {sectionTab === 'assessments' && (
              <div className="space-y-3">
                {patientRecords.assessments.length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-[#FAF8FF] border border-dashed border-[#E5DDF5] text-[#4D3F68]">
                    No Initial Assessment records found for {patient.fullName}.
                  </div>
                ) : (
                  patientRecords.assessments.map((rec) => (
                    <div
                      key={rec.id}
                      className="p-4 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-mono font-bold text-[#5B21B6]">
                            {rec.assessmentCode} · {rec.assessmentType}
                          </div>
                          <div className="font-semibold text-[#170F26]">
                            {rec.provisionalDiagnosis || 'No provisional diagnosis noted'}
                          </div>
                          <div className="text-[11px] text-[#4D3F68]">
                            Date: {rec.dateOfReference} · Pain NRS: {rec.painHistory?.score ?? 0}
                            /10 · {rec.managementType}
                          </div>
                        </div>
                        {rec.pdfDocument && (
                          <button
                            type="button"
                            onClick={() => setPreviewPdf(rec.pdfDocument || null)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#5B21B6] font-semibold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            View Uploaded PDF
                          </button>
                        )}
                      </div>

                      {rec.treatmentPlan && (
                        <div className="text-[#4D3F68] bg-white p-2.5 rounded-lg border border-[#E5DDF5]">
                          <strong>Treatment Plan:</strong> {rec.treatmentPlan}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[10px] font-bold uppercase text-[#4D3F68] mr-1">
                          Download Assessment:
                        </span>
                        {(
                          [
                            ['pdf', 'PDF'],
                            ['doc', 'Word (.doc)'],
                            ['xls', 'Excel (.xls)'],
                            ['csv', 'CSV'],
                            ['html', 'HTML'],
                            ['txt', 'TXT'],
                            ['json', 'JSON'],
                          ] as [InitialAssessmentExportFormat, string][]
                        ).map(([fmt, label]) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => handleExportAssessment(rec, fmt)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#5B21B6]"
                          >
                            <Download className="w-3 h-3" />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 3: Clinical Notes & ROM */}
            {sectionTab === 'clinical' && (
              <div className="space-y-3">
                {patientRecords.notes.length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-[#FAF8FF] border border-dashed border-[#E5DDF5] text-[#4D3F68]">
                    No SOAP clinical notes or ROM measurements recorded yet.
                  </div>
                ) : (
                  patientRecords.notes.map((n) => (
                    <div
                      key={n.id}
                      className="p-4 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 space-y-2"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-bold text-[#5B21B6]">
                          {n.visitDate} · Therapist: {n.therapistName}
                        </span>
                        <span className="font-bold text-[#23084E]">Pain: {n.painScore}/10</span>
                      </div>
                      {n.subjective && (
                        <div>
                          <strong>S:</strong> {n.subjective}
                        </div>
                      )}
                      {n.objective && (
                        <div>
                          <strong>O:</strong> {n.objective}
                        </div>
                      )}
                      {n.assessment && (
                        <div>
                          <strong>A:</strong> {n.assessment}
                        </div>
                      )}
                      {n.plan && (
                        <div>
                          <strong>P:</strong> {n.plan}
                        </div>
                      )}
                      {n.romMeasurements && n.romMeasurements.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {n.romMeasurements.map((r, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded bg-white border border-[#E5DDF5] font-mono text-[10px]"
                            >
                              {r.joint} ({r.motion}): {r.measuredDeg}° / {r.targetDeg}°
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 4: Bookings */}
            {sectionTab === 'bookings' && (
              <div className="space-y-2.5">
                {patientRecords.bookings.length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-[#FAF8FF] border border-dashed border-[#E5DDF5] text-[#4D3F68]">
                    No clinic desk bookings recorded for this patient yet.
                  </div>
                ) : (
                  patientRecords.bookings.map((b) => (
                    <div
                      key={b.id}
                      className="p-3.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-mono font-bold text-[#23084E]">
                          {b.bookingCode} · {b.appointmentDate} · {b.timeSlot}
                        </div>
                        <div className="text-[#4D3F68]">
                          {b.serviceTitle} · {b.visitType} · Pain {b.painScore}/10
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] font-semibold capitalize text-[#5B21B6]">
                        {b.queueStatus.replace('_', ' ')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 5: Billing & Dues */}
            {sectionTab === 'billing' && (
              <div className="space-y-2.5">
                {patientRecords.invoices.length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-[#FAF8FF] border border-dashed border-[#E5DDF5] text-[#4D3F68]">
                    No invoices generated for this patient yet.
                  </div>
                ) : (
                  patientRecords.invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3.5 rounded-xl border border-[#E5DDF5] bg-[#FAF8FF]/60 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-mono font-bold text-[#23084E]">
                          {inv.invoiceNumber} · {inv.visitDate} · {inv.packageType}
                        </div>
                        <div className="text-[#4D3F68]">
                          {inv.serviceTitle} · Paid {currency}
                          {inv.amountPaid} / Total {currency}
                          {inv.totalAmount}
                          {inv.balanceDue > 0 && (
                            <span className="text-red-700 font-bold">
                              {' '}
                              · Due {currency}
                              {inv.balanceDue}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E5DDF5] font-semibold uppercase text-[10px]">
                          {inv.paymentStatus}
                        </span>
                        {onOpenReceipt && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenReceipt(inv);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] font-semibold text-[#5B21B6]"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Uploaded PDF Preview Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-4xl w-full h-[85dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3 bg-[#23084E] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold truncate">
                <FileText className="w-4 h-4 shrink-0" />
                <span className="truncate">{previewPdf.fileName}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewPdf.url}
                  download={previewPdf.fileName}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewPdf(null)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              src={previewPdf.url}
              title={previewPdf.fileName}
              className="flex-1 w-full border-0 bg-[#FAF8FF]"
            />
          </div>
        </div>
      )}
    </>
  );
}
