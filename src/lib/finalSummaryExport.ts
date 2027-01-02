import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import {
  ClaimBillRecord,
  ClinicalNoteRecord,
  DeskBookingRecord,
  DeskStoreSnapshot,
  HomeExerciseItem,
  InitialAssessmentRecord,
  PatientInvoiceRecord,
  RegisteredPatient,
} from '../types/clinicDesk';
import { normalizeIndianWhatsAppDigits } from './clinicalNoteExport';

export type FinalSummaryCopyMode = 'patient' | 'doctor' | 'both';
export type FinalSummaryExportFormat = 'pdf' | 'doc' | 'xls' | 'csv' | 'html' | 'txt' | 'json';

export const FINAL_SUMMARY_EXPORT_FORMATS: Array<{
  id: FinalSummaryExportFormat;
  label: string;
  ext: string;
}> = [
  { id: 'pdf', label: 'PDF', ext: '.pdf' },
  { id: 'doc', label: 'Word', ext: '.doc' },
  { id: 'xls', label: 'Excel', ext: '.xls' },
  { id: 'csv', label: 'CSV', ext: '.csv' },
  { id: 'html', label: 'HTML', ext: '.html' },
  { id: 'txt', label: 'TXT', ext: '.txt' },
  { id: 'json', label: 'JSON', ext: '.json' },
];

export interface FinalSummaryClinicMeta {
  brandName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  hours: string;
}

export interface DoctorSealSignConfig {
  doctorName: string;
  credentials: string;
  designation: string;
  regNumber: string;
  clinicRegNumber: string;
  sealTitle: string;
  sealSubtitle: string;
  sealCity: string;
  sealStyle: 'circular' | 'rectangular';
  sealImageDataUrl: string;
  signatureImageDataUrl: string;
}

const SEAL_STORAGE_KEY = 'kn_doctor_seal_sign_v1';

export function buildDefaultDoctorSealConfig(cms?: ClinicCmsConfig): DoctorSealSignConfig {
  const brand = cms?.clinicProfile?.brandName?.en || 'Kamatchi Nalam Physio Care';
  const doctorName = cms?.clinicProfile?.specialistName?.en || 'Consultant Physiotherapist';
  const credentials =
    cms?.clinicProfile?.specialistCredentials?.en || 'Consultant Physiotherapist';
  return {
    doctorName,
    credentials,
    designation: 'Chief Consultant Physiotherapist',
    regNumber: 'TNPT-REG-001',
    clinicRegNumber: '',
    sealTitle: brand.toUpperCase(),
    sealSubtitle: 'PHYSIOTHERAPY & REHABILITATION',
    sealCity: 'TAMIL NADU, INDIA',
    sealStyle: 'circular',
    sealImageDataUrl: '',
    signatureImageDataUrl: '',
  };
}

export function loadDoctorSealConfig(cms?: ClinicCmsConfig): DoctorSealSignConfig {
  const defaults = buildDefaultDoctorSealConfig(cms);
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(SEAL_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DoctorSealSignConfig>;
    return {
      doctorName: parsed.doctorName?.trim() || defaults.doctorName,
      credentials: parsed.credentials?.trim() || defaults.credentials,
      designation: parsed.designation?.trim() || defaults.designation,
      regNumber: parsed.regNumber?.trim() || defaults.regNumber,
      clinicRegNumber: parsed.clinicRegNumber?.trim() ?? defaults.clinicRegNumber,
      sealTitle: parsed.sealTitle?.trim() || defaults.sealTitle,
      sealSubtitle: parsed.sealSubtitle?.trim() || defaults.sealSubtitle,
      sealCity: parsed.sealCity?.trim() || defaults.sealCity,
      sealStyle: parsed.sealStyle === 'rectangular' ? 'rectangular' : 'circular',
      sealImageDataUrl:
        typeof parsed.sealImageDataUrl === 'string' && parsed.sealImageDataUrl.startsWith('data:image/')
          ? parsed.sealImageDataUrl
          : '',
      signatureImageDataUrl:
        typeof parsed.signatureImageDataUrl === 'string' &&
        parsed.signatureImageDataUrl.startsWith('data:image/')
          ? parsed.signatureImageDataUrl
          : '',
    };
  } catch {
    return defaults;
  }
}

export function saveDoctorSealConfig(cfg: DoctorSealSignConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SEAL_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota issues silently
  }
}

export interface RomProgressRow {
  joint: string;
  motion: string;
  baselineDeg: number;
  finalDeg: number;
  targetDeg: number;
  deltaDeg: number;
  attainmentPct: number;
  firstDate: string;
  lastDate: string;
}

export interface PainPoint {
  date: string;
  source: string;
  score: number;
}

export interface FinalSummaryEditableOverrides {
  reportNumber: string;
  reportDate: string;
  dischargeStatus:
    | 'Cleared — Treatment Completed'
    | 'Improved — Maintenance Care'
    | 'Ongoing Follow-Up Advised';
  executiveSummary: string;
  treatmentOutcome: string;
  painAndRomProgress: string;
  functionalStatus: string;
  patientFriendlySummary: string;
  patientSummaryTa: string;
  homeMaintenanceAdvice: string[];
  precautions: string[];
  followUpRecommendations: string;
  nextReviewDate: string;
  includeBillingInPatientCopy: boolean;
}

export interface FinalSummaryAnalysis {
  patient: RegisteredPatient;
  serviceTitle: string;
  isTreatmentCleared: boolean;
  totalSessions: number;
  completedSessions: number;
  completionPct: number;
  treatmentStartDate: string;
  treatmentEndDate: string;
  primaryDiagnosis: string;
  initialAssessments: InitialAssessmentRecord[];
  latestAssessment: InitialAssessmentRecord | null;
  clinicalNotes: ClinicalNoteRecord[]; // sorted chronological (oldest -> newest)
  bookings: DeskBookingRecord[];
  invoices: PatientInvoiceRecord[];
  claimBills: ClaimBillRecord[];
  painTimeline: PainPoint[];
  initialPain: number;
  finalPain: number;
  painDelta: number; // positive means pain reduced
  painReliefPct: number;
  romProgress: RomProgressRow[];
  homeExercises: HomeExerciseItem[];
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
  billingCleared: boolean;
  patientDigest: string;
  defaultOverrides: FinalSummaryEditableOverrides;
}

function normCode(value?: string): string {
  return (value || '').trim().toUpperCase();
}

function last10(phone?: string): string {
  const d = (phone || '').replace(/\D+/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
}

function matchesPatient(
  pt: RegisteredPatient,
  rec: { patientId?: string; patientCode?: string; patientPhone?: string; patientName?: string }
): boolean {
  const recId = (rec.patientId || '').trim();
  if (recId) return recId === pt.id;
  const ptCode = normCode(pt.patientCode);
  const recCode = normCode(rec.patientCode);
  if (ptCode && recCode && recCode !== 'WALK-IN' && recCode !== 'OPD') {
    return recCode === ptCode;
  }
  const ptPhone = last10(pt.phone);
  if (ptPhone && ptPhone.length === 10 && last10(rec.patientPhone) === ptPhone) {
    const ptName = (pt.fullName || '').trim().toLowerCase();
    const recName = (rec.patientName || '').trim().toLowerCase();
    if (!recName || !ptName) return true;
    return recName === ptName || recName.includes(ptName) || ptName.includes(recName);
  }
  return false;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeCsvCell(raw: string | number | undefined | null): string {
  return `"${String(raw ?? '').replace(/"/g, '""')}"`;
}

function safeSlug(str: string): string {
  return (str || 'Patient')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1400);
}

export function buildClinicMetaFromCms(cms: ClinicCmsConfig): FinalSummaryClinicMeta {
  return {
    brandName: cms.clinicProfile?.brandName?.en || 'Kamatchi Nalam Physio Care',
    tagline:
      cms.clinicProfile?.kicker?.en || 'Evidence-Based Physiotherapy & Rehabilitation',
    address: cms.clinicProfile?.locationValue?.en || '',
    phone: cms.clinicProfile?.phoneValue || '',
    email: cms.clinicProfile?.clinicEmail || '',
    hours: cms.clinicProfile?.hoursValue?.en || '',
  };
}

export function buildReportNumber(pt: RegisteredPatient): string {
  const year = new Date().getFullYear();
  const codePart = (pt.patientCode || pt.id || 'PT').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  return `KN-FS-${year}-${codePart}`;
}

export function analyzePatientForFinalSummary(
  patient: RegisteredPatient,
  snapshot: DeskStoreSnapshot,
  cms: ClinicCmsConfig
): FinalSummaryAnalysis {
  const serviceTitle =
    cms.services.find((s) => s.id === patient.serviceId)?.title?.en ||
    patient.primaryCondition ||
    'Physiotherapy Rehabilitation';

  const initialAssessments = (snapshot.initialAssessments || [])
    .filter((a) => matchesPatient(patient, a))
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

  const latestAssessment =
    initialAssessments.length > 0 ? initialAssessments[initialAssessments.length - 1] : null;

  const clinicalNotes = (snapshot.clinicalNotes || [])
    .filter((n) => matchesPatient(patient, n))
    .sort((a, b) => (a.visitDate || a.createdAt || '').localeCompare(b.visitDate || b.createdAt || ''));

  const bookings = (snapshot.bookings || [])
    .filter((b) => matchesPatient(patient, b))
    .sort((a, b) => (a.appointmentDate || '').localeCompare(b.appointmentDate || ''));

  const invoices = (snapshot.invoices || [])
    .filter((i) => matchesPatient(patient, i) && i.paymentStatus !== 'void')
    .sort((a, b) => (a.visitDate || a.createdAt || '').localeCompare(b.visitDate || b.createdAt || ''));

  const claimBills = (snapshot.claimBills || [])
    .filter((c) => matchesPatient(patient, c))
    .sort((a, b) => (a.issueDate || a.createdAt || '').localeCompare(b.issueDate || b.createdAt || ''));

  const totalSessions = Math.max(1, Number(patient.totalSessions) || 1);
  const completedSessions = Math.max(0, Number(patient.completedSessions) || 0);
  const completionPct = Math.min(100, Math.round((completedSessions / totalSessions) * 100));
  const isTreatmentCleared = completedSessions >= totalSessions;

  // Date range
  const allDates = [
    patient.registrationDate || patient.createdAt?.slice(0, 10) || '',
    ...initialAssessments.map((a) => a.dateOfReference || a.createdAt?.slice(0, 10) || ''),
    ...clinicalNotes.map((n) => n.visitDate || ''),
    ...bookings.map((b) => b.appointmentDate || ''),
    patient.lastVisitDate || '',
  ]
    .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d))
    .map((d) => d.slice(0, 10))
    .sort();

  const treatmentStartDate = allDates[0] || todayIso();
  const treatmentEndDate = allDates[allDates.length - 1] || todayIso();

  // Primary diagnosis
  const primaryDiagnosis =
    latestAssessment?.provisionalDiagnosis?.trim() ||
    patient.primaryCondition?.trim() ||
    serviceTitle;

  // Pain timeline
  const painTimeline: PainPoint[] = [];
  if (latestAssessment && Number.isFinite(latestAssessment.painHistory?.score)) {
    painTimeline.push({
      date: (latestAssessment.dateOfReference || latestAssessment.createdAt || treatmentStartDate).slice(0, 10),
      source: 'Initial Assessment',
      score: Math.max(0, Math.min(10, Number(latestAssessment.painHistory.score))),
    });
  } else if (Number.isFinite(patient.painScore)) {
    painTimeline.push({
      date: treatmentStartDate,
      source: 'Registration Intake',
      score: Math.max(0, Math.min(10, Number(patient.painScore))),
    });
  }
  clinicalNotes.forEach((note, idx) => {
    if (Number.isFinite(note.painScore)) {
      painTimeline.push({
        date: note.visitDate || treatmentEndDate,
        source: `SOAP Note #${idx + 1}`,
        score: Math.max(0, Math.min(10, Number(note.painScore))),
      });
    }
  });
  painTimeline.sort((a, b) => a.date.localeCompare(b.date));

  const initialPain = painTimeline.length > 0 ? painTimeline[0].score : Number(patient.painScore) || 0;
  const finalPain = painTimeline.length > 0 ? painTimeline[painTimeline.length - 1].score : initialPain;
  const painDelta = initialPain - finalPain;
  const painReliefPct =
    initialPain > 0 ? Math.max(0, Math.round(((initialPain - finalPain) / initialPain) * 100)) : 0;

  // ROM progress per joint+motion
  const romMap = new Map<
    string,
    {
      joint: string;
      motion: string;
      baselineDeg: number;
      finalDeg: number;
      targetDeg: number;
      firstDate: string;
      lastDate: string;
    }
  >();

  clinicalNotes.forEach((note) => {
    (note.romMeasurements || []).forEach((r) => {
      if (!r.joint && !r.motion) return;
      const key = `${(r.joint || '').trim().toLowerCase()}__${(r.motion || '').trim().toLowerCase()}`;
      const existing = romMap.get(key);
      if (!existing) {
        romMap.set(key, {
          joint: r.joint || 'Joint',
          motion: r.motion || 'Motion',
          baselineDeg: Number(r.measuredDeg) || 0,
          finalDeg: Number(r.measuredDeg) || 0,
          targetDeg: Number(r.targetDeg) || 0,
          firstDate: note.visitDate || '',
          lastDate: note.visitDate || '',
        });
      } else {
        existing.finalDeg = Number(r.measuredDeg) || existing.finalDeg;
        if (Number(r.targetDeg) > 0) existing.targetDeg = Number(r.targetDeg);
        existing.lastDate = note.visitDate || existing.lastDate;
      }
    });
  });

  const romProgress: RomProgressRow[] = Array.from(romMap.values()).map((r) => ({
    ...r,
    deltaDeg: r.finalDeg - r.baselineDeg,
    attainmentPct:
      r.targetDeg > 0 ? Math.min(100, Math.round((r.finalDeg / r.targetDeg) * 100)) : 0,
  }));

  // Deduplicate home exercises (prefer latest prescription details)
  const exMap = new Map<string, HomeExerciseItem>();
  clinicalNotes.forEach((note) => {
    (note.homeExercises || []).forEach((ex) => {
      const k = (ex.name || '').trim().toLowerCase();
      if (!k) return;
      exMap.set(k, ex);
    });
  });
  const homeExercises = Array.from(exMap.values());

  // Billing totals
  const totalBilled = invoices.reduce((sum, i) => sum + (Number(i.totalAmount) || 0), 0);
  const totalPaid = invoices.reduce((sum, i) => sum + (Number(i.amountPaid) || 0), 0);
  const balanceDue = invoices.reduce((sum, i) => sum + Math.max(0, Number(i.balanceDue) || 0), 0);
  const billingCleared = balanceDue <= 0.01;

  const latestNote = clinicalNotes.length > 0 ? clinicalNotes[clinicalNotes.length - 1] : null;
  const dischargeStatus: FinalSummaryEditableOverrides['dischargeStatus'] = isTreatmentCleared
    ? 'Cleared — Treatment Completed'
    : painDelta > 0 || completionPct >= 60
      ? 'Improved — Maintenance Care'
      : 'Ongoing Follow-Up Advised';

  const painSummarySentence =
    painTimeline.length >= 2
      ? painDelta > 0
        ? `Pain score (NRS) reduced from ${initialPain}/10 to ${finalPain}/10 (${painReliefPct}% relief).`
        : painDelta === 0
          ? `Pain score (NRS) maintained at ${finalPain}/10 across documented reviews.`
          : `Pain score (NRS) progressed from ${initialPain}/10 to ${finalPain}/10; continue close monitoring.`
      : `Recorded pain score (NRS): ${finalPain}/10.`;

  const romSummarySentence =
    romProgress.length > 0
      ? `Range of motion tracked across ${romProgress.length} movement(s); ${romProgress
          .slice(0, 3)
          .map(
            (r) =>
              `${r.joint} ${r.motion} ${r.baselineDeg}°→${r.finalDeg}° (${
                r.deltaDeg >= 0 ? `+${r.deltaDeg}°` : `${r.deltaDeg}°`
              })`
          )
          .join(', ')}.`
      : 'No goniometer ROM measurements were logged across SOAP notes.';

  const defaultHomeAdvice: string[] =
    homeExercises.length > 0
      ? homeExercises.slice(0, 6).map(
          (ex) =>
            `${ex.name}: ${ex.sets} sets × ${ex.reps} reps${
              ex.holdSec > 0 ? ` (hold ${ex.holdSec}s)` : ''
            } — ${ex.frequency}`
        )
      : [
          'Continue gentle daily mobility and posture exercises as taught during clinic sessions.',
          'Take short movement breaks every 45–60 minutes of prolonged sitting or standing.',
          'Stay hydrated, maintain balanced sleep posture, and warm up lightly before activity.',
          'Gradually return to heavier physical tasks only when pain-free.',
        ];

  const defaultPrecautions: string[] = [
    ...(patient.isPostFracture
      ? ['Post-fracture care: avoid sudden impact, twisting, or heavy lifting until cleared by your orthopaedician.']
      : []),
    ...(patient.medicalFlags ? [`Clinical precaution noted: ${patient.medicalFlags}.`] : []),
    'Stop any home exercise immediately if sharp pain, numbness, tingling, or swelling increases.',
    'Contact the clinic promptly if symptoms return or interfere with sleep and daily walking.',
  ];

  const defaultExecutiveSummary = `${patient.fullName} (${patient.age}y/${patient.gender}, ID: ${
    patient.patientCode || 'OPD'
  }) attended physiotherapy management for ${primaryDiagnosis} from ${treatmentStartDate} to ${treatmentEndDate}, completing ${completedSessions} of ${totalSessions} prescribed session(s) (${completionPct}%). ${
    latestAssessment?.chiefComplaints
      ? `Initial presentation included: ${latestAssessment.chiefComplaints}. `
      : ''
  }${
    latestNote?.assessment
      ? `Latest clinical assessment notes: ${latestNote.assessment}. `
      : ''
  }${painSummarySentence} ${
    isTreatmentCleared
      ? 'The patient has completed all prescribed sessions and is formally cleared from active clinic rehab with home maintenance advice.'
      : 'Continued monitoring and adherence to home care are advised.'
  }`;

  const defaultPatientFriendly = `Dear ${patient.fullName}, congratulations on completing ${completedSessions} of ${totalSessions} physiotherapy session(s) for ${primaryDiagnosis}. ${painSummarySentence} Please continue your simple daily home exercises and posture habits to keep your recovery strong and lasting. Our team is always here whenever you need a quick check-in or future support.`;

  const defaultPatientSummaryTa = `அன்புள்ள ${patient.fullName}, ${primaryDiagnosis} சிகிச்சையில் ${totalSessions} அமர்வுகளில் ${completedSessions} அமர்வுகளை நிறைவு செய்துள்ளீர்கள். ${
    painDelta > 0
      ? `வலி அளவு ${initialPain}/10 இல் இருந்து ${finalPain}/10 ஆக (${painReliefPct}%) குறைந்துள்ளது.`
      : `தற்போதைய வலி அளவு ${finalPain}/10.`
  } தினசரி வீட்டுப் பயிற்சிகள் மற்றும் சரியான உடல் நிலையைத் தொடர்ந்து கடைப்பிடிக்கவும். ஏதேனும் கடுமையான வலி, வீக்கம் அல்லது மதமதப்பு இருந்தால் உடனே கிளினிக்கைத் தொடர்பு கொள்ளவும்.`;

  const defaultOverrides: FinalSummaryEditableOverrides = {
    reportNumber: buildReportNumber(patient),
    reportDate: todayIso(),
    dischargeStatus,
    executiveSummary: defaultExecutiveSummary,
    treatmentOutcome: isTreatmentCleared
      ? `All ${totalSessions} prescribed sessions completed (${completionPct}%). Patient cleared from active physiotherapy care.`
      : `Completed ${completedSessions} of ${totalSessions} sessions (${completionPct}%). Active care / maintenance plan recommended.`,
    painAndRomProgress: `${painSummarySentence} ${romSummarySentence}`,
    functionalStatus:
      latestAssessment?.examination?.functionalEvaluation?.trim() ||
      latestNote?.objective?.trim() ||
      (isTreatmentCleared
        ? 'Independent in routine daily activities with improved comfort and movement tolerance.'
        : 'Gradually improving functional tolerance during routine daily activities.'),
    patientFriendlySummary: defaultPatientFriendly,
    patientSummaryTa: defaultPatientSummaryTa,
    homeMaintenanceAdvice: defaultHomeAdvice,
    precautions: defaultPrecautions,
    followUpRecommendations:
      latestNote?.nextFollowUpDate
        ? `Optional review around ${latestNote.nextFollowUpDate} or earlier if any pain/stiffness recurs.`
        : isTreatmentCleared
          ? 'No routine follow-up required unless symptoms return. Optional wellness review after 4–6 weeks.'
          : 'Continue scheduled sessions and review progress with the physiotherapist.',
    nextReviewDate: latestNote?.nextFollowUpDate || '',
    includeBillingInPatientCopy: true,
  };

  // Build structured AI digest (strictly factual, no invented data)
  const digestLines: string[] = [
    `PATIENT: ${patient.fullName} (${patient.age}y, ${patient.gender}), Code: ${patient.patientCode || 'OPD'}`,
    `SERVICE / CONDITION: ${primaryDiagnosis} | Post-Fracture: ${patient.isPostFracture ? 'Yes' : 'No'}`,
    `MEDICAL FLAGS: ${patient.medicalFlags || 'None'}`,
    `REFERRED BY: ${patient.referredBy || latestAssessment?.referredBy || 'Self / Walk-In'}`,
    `PACKAGE & ATTENDANCE: ${patient.packageName} — ${completedSessions}/${totalSessions} sessions (${completionPct}%) — Cleared: ${isTreatmentCleared ? 'Yes' : 'No'}`,
    `TREATMENT PERIOD: ${treatmentStartDate} to ${treatmentEndDate}`,
    `PAIN TREND (NRS 0-10): Initial ${initialPain}/10 -> Latest ${finalPain}/10 (Relief: ${painReliefPct}%)`,
    `BILLING: Total Billed Rs.${Math.round(totalBilled)} | Paid Rs.${Math.round(totalPaid)} | Balance Rs.${Math.round(balanceDue)}`,
  ];

  if (latestAssessment) {
    digestLines.push(
      `INITIAL ASSESSMENT (${latestAssessment.assessmentCode}):`,
      `  Diagnosis: ${latestAssessment.provisionalDiagnosis || '—'}`,
      `  Chief Complaints: ${latestAssessment.chiefComplaints || '—'}`,
      `  History: ${latestAssessment.pastMedicalSurgicalHistory || '—'}`,
      `  Examination / Functional: ${latestAssessment.examination?.functionalEvaluation || '—'} | Power: ${latestAssessment.examination?.musclePower || '—'} | Movement: ${latestAssessment.examination?.movementExam || '—'}`,
      `  Management Plan: ${latestAssessment.physiotherapyManagement || latestAssessment.treatmentPlan || '—'}`,
      `  Prognosis: ${latestAssessment.prognosis || '—'}`
    );
  }

  if (clinicalNotes.length > 0) {
    digestLines.push(`CLINICAL SOAP NOTES (${clinicalNotes.length}):`);
    clinicalNotes.slice(-8).forEach((n, i) => {
      digestLines.push(
        `  Note ${i + 1} (${n.visitDate}, Pain ${n.painScore}/10): S=${(n.subjective || '').slice(0, 140)} | O=${(n.objective || '').slice(0, 140)} | A=${(n.assessment || '').slice(0, 140)} | P=${(n.plan || '').slice(0, 140)}`
      );
    });
  }

  if (romProgress.length > 0) {
    digestLines.push(`ROM PROGRESS:`);
    romProgress.slice(0, 12).forEach((r) => {
      digestLines.push(
        `  ${r.joint} ${r.motion}: ${r.baselineDeg}° -> ${r.finalDeg}° (target ${r.targetDeg}°, delta ${r.deltaDeg >= 0 ? `+${r.deltaDeg}` : r.deltaDeg}°)`
      );
    });
  }

  if (homeExercises.length > 0) {
    digestLines.push(
      `HOME EXERCISES: ${homeExercises
        .slice(0, 10)
        .map((e) => `${e.name} (${e.sets}x${e.reps}, ${e.frequency})`)
        .join('; ')}`
    );
  }

  return {
    patient,
    serviceTitle,
    isTreatmentCleared,
    totalSessions,
    completedSessions,
    completionPct,
    treatmentStartDate,
    treatmentEndDate,
    primaryDiagnosis,
    initialAssessments,
    latestAssessment,
    clinicalNotes,
    bookings,
    invoices,
    claimBills,
    painTimeline,
    initialPain,
    finalPain,
    painDelta,
    painReliefPct,
    romProgress,
    homeExercises,
    totalBilled,
    totalPaid,
    balanceDue,
    billingCleared,
    patientDigest: digestLines.join('\n').slice(0, 8800),
    defaultOverrides,
  };
}

export function buildFinalSummaryWhatsAppUrl(
  rawPhone: string,
  analysis: FinalSummaryAnalysis,
  copyMode: 'patient' | 'doctor',
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  ov: FinalSummaryEditableOverrides
): string {
  const digits = normalizeIndianWhatsAppDigits(rawPhone || analysis.patient.phone);
  const lines: string[] = [];

  if (copyMode === 'patient') {
    lines.push(
      `*${clinic.brandName.toUpperCase()}*`,
      `*FINAL TREATMENT SUMMARY & CLEARANCE — PATIENT COPY*`,
      `Report No: ${ov.reportNumber} | Date: ${ov.reportDate}`,
      ``,
      `Hello *${analysis.patient.fullName}* (${analysis.patient.patientCode || 'OPD'}),`,
      `Status: *${ov.dischargeStatus}*`,
      `Condition: ${analysis.primaryDiagnosis}`,
      `Sessions Completed: ${analysis.completedSessions} / ${analysis.totalSessions} (${analysis.completionPct}%)`,
      `Pain Progress (NRS): ${analysis.initialPain}/10 → ${analysis.finalPain}/10${
        analysis.painDelta > 0 ? ` (${analysis.painReliefPct}% relief)` : ''
      }`,
      ``,
      `${ov.patientFriendlySummary}`,
      ``
    );
    if (ov.patientSummaryTa?.trim()) {
      lines.push(`*தமிழ் சுருக்கம்:*`, ov.patientSummaryTa.trim(), ``);
    }
    if (ov.homeMaintenanceAdvice.length > 0) {
      lines.push(`*Home Maintenance Plan:*`);
      ov.homeMaintenanceAdvice.slice(0, 6).forEach((a, i) => lines.push(`${i + 1}. ${a}`));
      lines.push(``);
    }
    if (ov.precautions.length > 0) {
      lines.push(`*Precautions:*`);
      ov.precautions.slice(0, 3).forEach((p) => lines.push(`• ${p}`));
      lines.push(``);
    }
    lines.push(
      `Follow-Up: ${ov.followUpRecommendations}`,
      ``,
      `Signed: ${seal.doctorName} (${seal.credentials})`,
      `Helpline: ${clinic.phone}`,
      `${clinic.address}`
    );
  } else {
    lines.push(
      `*${clinic.brandName.toUpperCase()}*`,
      `*FINAL DISCHARGE SUMMARY — DOCTOR COPY*`,
      `Report No: ${ov.reportNumber} | Date: ${ov.reportDate}`,
      `Patient: *${analysis.patient.fullName}* (${analysis.patient.age}y/${analysis.patient.gender}, ${analysis.patient.patientCode || 'OPD'})`,
      `Diagnosis: ${analysis.primaryDiagnosis}`,
      `Period: ${analysis.treatmentStartDate} to ${analysis.treatmentEndDate}`,
      `Sessions: ${analysis.completedSessions}/${analysis.totalSessions} (${analysis.completionPct}%) | ${ov.dischargeStatus}`,
      `Pain: ${analysis.initialPain}/10 → ${analysis.finalPain}/10 (${analysis.painReliefPct}% relief)`,
      `Records Analysed: ${analysis.initialAssessments.length} IA, ${analysis.clinicalNotes.length} SOAP, ${analysis.romProgress.length} ROM, ${analysis.invoices.length} Invoices`,
      `Billing: Paid ₹${Math.round(analysis.totalPaid)} / ₹${Math.round(analysis.totalBilled)} | Balance: ₹${Math.round(analysis.balanceDue)}`,
      ``,
      `*Executive Summary:*`,
      ov.executiveSummary,
      ``,
      `*Certified By:* ${seal.doctorName} | Reg: ${seal.regNumber}`,
      `${clinic.phone}`
    );
  }

  const text = encodeURIComponent(lines.join('\n'));
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

function buildFinalSummaryPlainText(
  analysis: FinalSummaryAnalysis,
  copyMode: FinalSummaryCopyMode,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  ov: FinalSummaryEditableOverrides
): string {
  const lines: string[] = [];
  const pushHeader = (copyLabel: string) => {
    lines.push(
      `====================================================================`,
      `${clinic.brandName.toUpperCase()}`,
      `${copyLabel}`,
      `${clinic.address} | Helpline: ${clinic.phone}`,
      `====================================================================`,
      `Report No   : ${ov.reportNumber}     Date: ${ov.reportDate}`,
      `Patient     : ${analysis.patient.fullName} (${analysis.patient.age}y / ${analysis.patient.gender})`,
      `Patient ID  : ${analysis.patient.patientCode || 'OPD'}     Phone: ${analysis.patient.phone}`,
      `Diagnosis   : ${analysis.primaryDiagnosis}`,
      `Period      : ${analysis.treatmentStartDate} to ${analysis.treatmentEndDate}`,
      `Sessions    : ${analysis.completedSessions} / ${analysis.totalSessions} (${analysis.completionPct}%)`,
      `Clearance   : ${ov.dischargeStatus}`,
      ``
    );
  };

  if (copyMode === 'patient' || copyMode === 'both') {
    pushHeader('FINAL TREATMENT SUMMARY & CLEARANCE — PATIENT COPY');
    lines.push(
      `PAIN PROGRESS (NRS): ${analysis.initialPain}/10 -> ${analysis.finalPain}/10 (${analysis.painReliefPct}% relief)`,
      ``,
      `RECOVERY SUMMARY`,
      ov.patientFriendlySummary,
      ``
    );
    if (ov.patientSummaryTa?.trim()) {
      lines.push(`TAMIL SUMMARY / தமிழ் சுருக்கம்`, ov.patientSummaryTa.trim(), ``);
    }
    lines.push(`HOME MAINTENANCE PLAN`);
    ov.homeMaintenanceAdvice.forEach((item, i) => lines.push(`${i + 1}. ${item}`));
    lines.push(``, `IMPORTANT PRECAUTIONS`);
    ov.precautions.forEach((p) => lines.push(`- ${p}`));
    lines.push(``, `FOLLOW-UP ADVICE`, ov.followUpRecommendations);
    if (ov.includeBillingInPatientCopy) {
      lines.push(
        ``,
        `BILLING STATUS: Billed Rs.${Math.round(analysis.totalBilled)} | Paid Rs.${Math.round(
          analysis.totalPaid
        )} | Balance Rs.${Math.round(analysis.balanceDue)} (${
          analysis.billingCleared ? 'CLEARED' : 'PENDING'
        })`
      );
    }
    lines.push(
      ``,
      `Attending Physiotherapist: ${seal.doctorName} (${seal.credentials})`,
      `Reg No: ${seal.regNumber}`,
      ``
    );
  }

  if (copyMode === 'doctor' || copyMode === 'both') {
    pushHeader('CLINICAL DISCHARGE & CLEARANCE REPORT — DOCTOR COPY');
    lines.push(
      `CLINICAL EXECUTIVE SUMMARY`,
      ov.executiveSummary,
      ``,
      `TREATMENT OUTCOME: ${ov.treatmentOutcome}`,
      `PAIN & ROM PROGRESS: ${ov.painAndRomProgress}`,
      `FUNCTIONAL STATUS: ${ov.functionalStatus}`,
      ``,
      `RECORDS ANALYSED: Initial Assessments (${analysis.initialAssessments.length}), SOAP Notes (${analysis.clinicalNotes.length}), Visits (${analysis.bookings.length}), Invoices (${analysis.invoices.length}), Claim Bills (${analysis.claimBills.length})`,
      ``
    );

    if (analysis.latestAssessment) {
      const ia = analysis.latestAssessment;
      lines.push(
        `INITIAL ASSESSMENT SNAPSHOT (${ia.assessmentCode})`,
        `  Referred By       : ${ia.referredBy || 'Self / Walk-In'}`,
        `  Chief Complaints  : ${ia.chiefComplaints || '—'}`,
        `  Medical/Surg Hx   : ${ia.pastMedicalSurgicalHistory || '—'}`,
        `  Muscle Power/Tone : ${ia.examination?.musclePower || '—'} / ${ia.examination?.muscleTone || '—'}`,
        `  Initial Plan      : ${ia.physiotherapyManagement || ia.treatmentPlan || '—'}`,
        ``
      );
    }

    if (analysis.romProgress.length > 0) {
      lines.push(`OBJECTIVE ROM PROGRESS (BASELINE -> FINAL)`);
      analysis.romProgress.forEach((r, i) => {
        lines.push(
          `${i + 1}. ${r.joint} — ${r.motion}: ${r.baselineDeg}° -> ${r.finalDeg}° (Delta ${
            r.deltaDeg >= 0 ? `+${r.deltaDeg}` : r.deltaDeg
          }°, Target ${r.targetDeg}°, ${r.attainmentPct}%)`
        );
      });
      lines.push(``);
    }

    if (analysis.clinicalNotes.length > 0) {
      lines.push(`CHRONOLOGICAL CLINICAL SOAP NOTES (${analysis.clinicalNotes.length})`);
      analysis.clinicalNotes.forEach((n, i) => {
        lines.push(
          `[${i + 1}] ${n.visitDate} | Therapist: ${n.therapistName} | Pain: ${n.painScore}/10`,
          `    S: ${n.subjective || '—'}`,
          `    O: ${n.objective || '—'}`,
          `    A: ${n.assessment || '—'}`,
          `    P: ${n.plan || '—'}`
        );
      });
      lines.push(``);
    }

    lines.push(
      `BILLING & CLEARANCE SUMMARY`,
      `  Total Billed : Rs.${Math.round(analysis.totalBilled)}`,
      `  Total Paid   : Rs.${Math.round(analysis.totalPaid)}`,
      `  Balance Due  : Rs.${Math.round(analysis.balanceDue)} (${
        analysis.billingCleared ? 'ACCOUNT CLEARED' : 'BALANCE PENDING'
      })`,
      ``,
      `--------------------------------------------------------------------`,
      `DOCTOR OFFICIAL SEAL & SIGNATURE`,
      `  Doctor Name  : ${seal.doctorName}`,
      `  Credentials  : ${seal.credentials}`,
      `  Designation  : ${seal.designation}`,
      `  Reg. Number  : ${seal.regNumber}`,
      seal.clinicRegNumber ? `  Clinic Reg.  : ${seal.clinicRegNumber}` : '',
      `  Stamp Title  : ${seal.sealTitle}`,
      `  Signed On    : ${ov.reportDate}`,
      `--------------------------------------------------------------------`
    );
  }

  return lines.filter((l) => l !== undefined).join('\n');
}

function buildSealSvgHtml(seal: DoctorSealSignConfig): string {
  if (seal.sealImageDataUrl) {
    return `<img src="${seal.sealImageDataUrl}" alt="Doctor Official Seal" style="width:118px;height:118px;object-fit:contain;" />`;
  }
  if (seal.sealStyle === 'rectangular') {
    return `<div style="border:2.5px double #3730A3;border-radius:8px;padding:8px 14px;text-align:center;color:#312E81;background:rgba(238,242,255,0.45);min-width:190px;font-family:Arial,sans-serif;">
      <div style="font-size:10px;font-weight:800;letter-spacing:0.6px;">${escapeHtml(seal.sealTitle)}</div>
      <div style="font-size:8px;font-weight:700;margin-top:2px;letter-spacing:0.8px;">${escapeHtml(seal.sealSubtitle)}</div>
      <div style="border-top:1px solid #6366F1;margin:5px 0;"></div>
      <div style="font-size:10px;font-weight:800;">${escapeHtml(seal.doctorName)}</div>
      <div style="font-size:8px;">${escapeHtml(seal.credentials)}</div>
      <div style="font-size:8px;font-weight:700;margin-top:2px;">REG: ${escapeHtml(seal.regNumber)}</div>
    </div>`;
  }
  const topTitle = escapeHtml(seal.sealTitle.slice(0, 32));
  const city = escapeHtml(seal.sealCity.slice(0, 24));
  const reg = escapeHtml(`REG: ${seal.regNumber}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="126" height="126" viewBox="0 0 126 126" style="display:block;">
    <circle cx="63" cy="63" r="59" fill="rgba(238,242,255,0.4)" stroke="#3730A3" stroke-width="2.5" />
    <circle cx="63" cy="63" r="52" fill="none" stroke="#3730A3" stroke-width="1" stroke-dasharray="3,2" />
    <circle cx="63" cy="63" r="34" fill="none" stroke="#4F46E5" stroke-width="1.2" />
    <defs>
      <path id="topArc" d="M 18,63 A 45,45 0 1,1 108,63" />
      <path id="botArc" d="M 108,63 A 45,45 0 1,1 18,63" />
    </defs>
    <text font-size="6.4" font-weight="800" fill="#312E81" letter-spacing="0.4" font-family="Arial,sans-serif">
      <textPath href="#topArc" startOffset="50%" text-anchor="middle">${topTitle}</textPath>
    </text>
    <text font-size="6.4" font-weight="700" fill="#312E81" letter-spacing="0.5" font-family="Arial,sans-serif">
      <textPath href="#botArc" startOffset="50%" text-anchor="middle">${city}</textPath>
    </text>
    <text x="63" y="54" text-anchor="middle" font-size="6.6" font-weight="800" fill="#3730A3" font-family="Arial,sans-serif">OFFICIAL</text>
    <text x="63" y="64" text-anchor="middle" font-size="9" font-weight="900" fill="#1E1B4B" font-family="Arial,sans-serif">VERIFIED</text>
    <text x="63" y="75" text-anchor="middle" font-size="6" font-weight="700" fill="#312E81" font-family="Arial,sans-serif">${reg}</text>
  </svg>`;
}

function buildFinalSummaryHtmlDocument(
  analysis: FinalSummaryAnalysis,
  copyMode: FinalSummaryCopyMode,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  ov: FinalSummaryEditableOverrides,
  forWord = false
): string {
  const romRowsHtml = analysis.romProgress
    .map(
      (r) => `<tr>
        <td>${escapeHtml(r.joint)}</td>
        <td>${escapeHtml(r.motion)}</td>
        <td style="text-align:center;">${r.baselineDeg}°</td>
        <td style="text-align:center;font-weight:700;">${r.finalDeg}°</td>
        <td style="text-align:center;color:${r.deltaDeg >= 0 ? '#047857' : '#B91C1C'};font-weight:700;">${
          r.deltaDeg >= 0 ? `+${r.deltaDeg}°` : `${r.deltaDeg}°`
        }</td>
        <td style="text-align:center;">${r.targetDeg > 0 ? `${r.targetDeg}° (${r.attainmentPct}%)` : '—'}</td>
      </tr>`
    )
    .join('');

  const soapRowsHtml = analysis.clinicalNotes
    .map(
      (n, idx) => `<tr>
        <td style="white-space:nowrap;">${idx + 1}. ${escapeHtml(n.visitDate)}</td>
        <td style="text-align:center;font-weight:700;">${n.painScore}/10</td>
        <td><strong>S:</strong> ${escapeHtml(n.subjective || '—')}<br/><strong>O:</strong> ${escapeHtml(n.objective || '—')}</td>
        <td><strong>A:</strong> ${escapeHtml(n.assessment || '—')}<br/><strong>P:</strong> ${escapeHtml(n.plan || '—')}</td>
      </tr>`
    )
    .join('');

  const patientSection =
    copyMode === 'patient' || copyMode === 'both'
      ? `<div class="sheet">
          <div class="header">
            <div>
              <div class="brand">${escapeHtml(clinic.brandName)}</div>
              <div class="sub">${escapeHtml(clinic.tagline)}</div>
              <div class="sub">${escapeHtml(clinic.address)} • ${escapeHtml(clinic.phone)}</div>
            </div>
            <div class="copy-badge patient-badge">PATIENT COPY</div>
          </div>
          <div class="meta-bar">
            <div><strong>Report No:</strong> ${escapeHtml(ov.reportNumber)}</div>
            <div><strong>Date:</strong> ${escapeHtml(ov.reportDate)}</div>
            <div><strong>Status:</strong> <span class="status-pill">${escapeHtml(ov.dischargeStatus)}</span></div>
          </div>
          <table class="info-table">
            <tr>
              <td><strong>Patient Name:</strong> ${escapeHtml(analysis.patient.fullName)}</td>
              <td><strong>Patient ID:</strong> ${escapeHtml(analysis.patient.patientCode || 'OPD')}</td>
              <td><strong>Age / Gender:</strong> ${analysis.patient.age}y / ${escapeHtml(analysis.patient.gender)}</td>
            </tr>
            <tr>
              <td colspan="2"><strong>Condition / Treatment:</strong> ${escapeHtml(analysis.primaryDiagnosis)}</td>
              <td><strong>Period:</strong> ${escapeHtml(analysis.treatmentStartDate)} → ${escapeHtml(analysis.treatmentEndDate)}</td>
            </tr>
          </table>
          <div class="kpi-grid">
            <div class="kpi"><div class="kpi-lbl">Sessions Completed</div><div class="kpi-val">${analysis.completedSessions} / ${analysis.totalSessions}</div><div class="kpi-sub">${analysis.completionPct}% Complete</div></div>
            <div class="kpi"><div class="kpi-lbl">Pain Score (Start → Now)</div><div class="kpi-val">${analysis.initialPain}/10 → ${analysis.finalPain}/10</div><div class="kpi-sub">${analysis.painReliefPct}% Relief</div></div>
            <div class="kpi"><div class="kpi-lbl">Home Exercises</div><div class="kpi-val">${ov.homeMaintenanceAdvice.length}</div><div class="kpi-sub">Daily Plan Included</div></div>
          </div>
          <div class="sec">
            <h3>Your Recovery Summary</h3>
            <p>${escapeHtml(ov.patientFriendlySummary)}</p>
          </div>
          ${
            ov.patientSummaryTa?.trim()
              ? `<div class="sec tamil-box"><h3>தமிழ் சுருக்கம் (Tamil Summary)</h3><p>${escapeHtml(ov.patientSummaryTa)}</p></div>`
              : ''
          }
          <div class="sec">
            <h3>Home Maintenance Plan</h3>
            <ol>${ov.homeMaintenanceAdvice.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ol>
          </div>
          <div class="sec warn-box">
            <h3>Important Precautions</h3>
            <ul>${ov.precautions.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
          </div>
          <div class="sec">
            <h3>Follow-Up Guidance</h3>
            <p>${escapeHtml(ov.followUpRecommendations)}</p>
          </div>
          ${
            ov.includeBillingInPatientCopy
              ? `<div class="sec billing-mini">
                  <strong>Account Summary:</strong> Total Billed ₹${Math.round(analysis.totalBilled).toLocaleString('en-IN')} • Paid ₹${Math.round(analysis.totalPaid).toLocaleString('en-IN')} • Balance ₹${Math.round(analysis.balanceDue).toLocaleString('en-IN')} (${analysis.billingCleared ? 'CLEARED ✓' : 'PENDING'})
                </div>`
              : ''
          }
          <div class="footer-note">
            <div><strong>Attending Physiotherapist:</strong> ${escapeHtml(seal.doctorName)} (${escapeHtml(seal.credentials)}) • Reg: ${escapeHtml(seal.regNumber)}</div>
            <div>Questions? Call / WhatsApp: ${escapeHtml(clinic.phone)}</div>
          </div>
        </div>`
      : '';

  const doctorSection =
    copyMode === 'doctor' || copyMode === 'both'
      ? `<div class="sheet ${copyMode === 'both' ? 'page-break' : ''}">
          <div class="header header-doc">
            <div>
              <div class="brand">${escapeHtml(clinic.brandName)}</div>
              <div class="sub">CLINICAL DISCHARGE &amp; TREATMENT CLEARANCE RECORD</div>
              <div class="sub">${escapeHtml(clinic.address)} • ${escapeHtml(clinic.phone)}</div>
            </div>
            <div class="copy-badge doc-badge">DOCTOR COPY • OFFICIAL</div>
          </div>
          <div class="meta-bar">
            <div><strong>Ref No:</strong> ${escapeHtml(ov.reportNumber)}-DR</div>
            <div><strong>Issued:</strong> ${escapeHtml(ov.reportDate)}</div>
            <div><strong>Clearance:</strong> <span class="status-pill">${escapeHtml(ov.dischargeStatus)}</span></div>
          </div>
          <table class="info-table">
            <tr>
              <td><strong>Patient:</strong> ${escapeHtml(analysis.patient.fullName)}</td>
              <td><strong>UHID / Code:</strong> ${escapeHtml(analysis.patient.patientCode || 'OPD')}</td>
              <td><strong>Age / Sex:</strong> ${analysis.patient.age}y / ${escapeHtml(analysis.patient.gender)}</td>
            </tr>
            <tr>
              <td><strong>Phone:</strong> ${escapeHtml(analysis.patient.phone)}</td>
              <td><strong>Referred By:</strong> ${escapeHtml(analysis.patient.referredBy || analysis.latestAssessment?.referredBy || 'Self / Walk-In')}</td>
              <td><strong>Package:</strong> ${escapeHtml(analysis.patient.packageName)}</td>
            </tr>
            <tr>
              <td colspan="2"><strong>Diagnosis:</strong> ${escapeHtml(analysis.primaryDiagnosis)}</td>
              <td><strong>Duration:</strong> ${escapeHtml(analysis.treatmentStartDate)} to ${escapeHtml(analysis.treatmentEndDate)}</td>
            </tr>
          </table>
          <div class="sec">
            <h3>Executive Clinical Summary</h3>
            <p>${escapeHtml(ov.executiveSummary)}</p>
          </div>
          <table class="data-table">
            <tr><th style="width:26%;">Treatment Outcome</th><td>${escapeHtml(ov.treatmentOutcome)}</td></tr>
            <tr><th>Pain &amp; ROM Progress</th><td>${escapeHtml(ov.painAndRomProgress)}</td></tr>
            <tr><th>Functional Status</th><td>${escapeHtml(ov.functionalStatus)}</td></tr>
            <tr><th>Follow-Up Plan</th><td>${escapeHtml(ov.followUpRecommendations)}</td></tr>
          </table>
          ${
            analysis.latestAssessment
              ? `<div class="sec">
                  <h3>Initial Assessment Findings (${escapeHtml(analysis.latestAssessment.assessmentCode)})</h3>
                  <table class="data-table">
                    <tr><th style="width:26%;">Chief Complaints</th><td>${escapeHtml(analysis.latestAssessment.chiefComplaints || '—')}</td></tr>
                    <tr><th>Past Medical / Surgical Hx</th><td>${escapeHtml(analysis.latestAssessment.pastMedicalSurgicalHistory || '—')}</td></tr>
                    <tr><th>Movement / Muscle Power</th><td>${escapeHtml(analysis.latestAssessment.examination?.movementExam || '—')} | Power: ${escapeHtml(analysis.latestAssessment.examination?.musclePower || '—')}</td></tr>
                    <tr><th>Initial Management Plan</th><td>${escapeHtml(analysis.latestAssessment.physiotherapyManagement || analysis.latestAssessment.treatmentPlan || '—')}</td></tr>
                  </table>
                </div>`
              : ''
          }
          ${
            analysis.romProgress.length > 0
              ? `<div class="sec">
                  <h3>Objective ROM Progression (Goniometer)</h3>
                  <table class="data-table">
                    <thead><tr><th>Joint</th><th>Motion</th><th style="text-align:center;">Baseline</th><th style="text-align:center;">Final</th><th style="text-align:center;">Gain / Delta</th><th style="text-align:center;">Target</th></tr></thead>
                    <tbody>${romRowsHtml}</tbody>
                  </table>
                </div>`
              : ''
          }
          ${
            analysis.clinicalNotes.length > 0
              ? `<div class="sec">
                  <h3>Clinical SOAP Notes Log (${analysis.clinicalNotes.length})</h3>
                  <table class="data-table">
                    <thead><tr><th>Date</th><th style="text-align:center;">Pain</th><th>Subjective / Objective</th><th>Assessment / Plan</th></tr></thead>
                    <tbody>${soapRowsHtml}</tbody>
                  </table>
                </div>`
              : ''
          }
          <div class="sec billing-mini">
            <strong>Billing &amp; Financial Clearance:</strong>
            Invoices: ${analysis.invoices.length} • Claims: ${analysis.claimBills.length} •
            Total Billed: ₹${Math.round(analysis.totalBilled).toLocaleString('en-IN')} •
            Paid: ₹${Math.round(analysis.totalPaid).toLocaleString('en-IN')} •
            Balance Due: ₹${Math.round(analysis.balanceDue).toLocaleString('en-IN')}
            (${analysis.billingCleared ? 'ACCOUNT CLEARED' : 'PENDING'})
          </div>
          <div class="seal-sign-row">
            <div class="seal-box">
              ${buildSealSvgHtml(seal)}
              <div class="tiny-lbl">OFFICIAL CLINIC SEAL</div>
            </div>
            <div class="sign-box">
              ${
                seal.signatureImageDataUrl
                  ? `<img src="${seal.signatureImageDataUrl}" alt="Doctor Signature" style="max-height:56px;max-width:190px;object-fit:contain;margin-bottom:4px;" />`
                  : `<div style="height:44px;border-bottom:1.5px solid #1E1B4B;width:190px;margin-left:auto;margin-bottom:6px;display:flex;align-items:flex-end;justify-content:center;font-style:italic;color:#4338CA;font-family:Georgia,serif;font-size:16px;">${escapeHtml(seal.doctorName)}</div>`
              }
              <div class="doc-name">${escapeHtml(seal.doctorName)}</div>
              <div class="doc-cred">${escapeHtml(seal.credentials)}</div>
              <div class="doc-cred">${escapeHtml(seal.designation)}</div>
              <div class="doc-reg">Reg. No: ${escapeHtml(seal.regNumber)}${
                seal.clinicRegNumber ? ` | Clinic Reg: ${escapeHtml(seal.clinicRegNumber)}` : ''
              }</div>
              <div class="doc-cred">Date: ${escapeHtml(ov.reportDate)}</div>
            </div>
          </div>
        </div>`
      : '';

  const wordNs = forWord ? ' xmlns:w="urn:schemas-microsoft-com:office:word"' : '';
  return `<!DOCTYPE html><html${wordNs}><head><meta charset="utf-8"/>
    <title>Final Summary Report — ${escapeHtml(analysis.patient.fullName)}</title>
    <style>
      body{font-family:Segoe UI,Arial,sans-serif;background:#f5f3ff;color:#1e1b4b;margin:0;padding:18px;font-size:12px;line-height:1.48;}
      .sheet{max-width:820px;margin:0 auto 20px;background:#fff;border:1px solid #ddd6fe;border-radius:12px;padding:24px;}
      .header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #5b21b6;padding-bottom:12px;margin-bottom:12px;}
      .header-doc{border-bottom-color:#23084e;}
      .brand{font-size:19px;font-weight:800;color:#23084e;}
      .sub{font-size:11px;color:#5b5375;margin-top:2px;}
      .copy-badge{font-size:10px;font-weight:800;padding:6px 12px;border-radius:6px;letter-spacing:0.6px;white-space:nowrap;}
      .patient-badge{background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;}
      .doc-badge{background:#ede9fe;color:#3730a3;border:1px solid #c4b5fd;}
      .meta-bar{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;background:#faf8ff;border:1px solid #e5ddf5;padding:8px 12px;border-radius:8px;margin-bottom:12px;font-size:11px;}
      .status-pill{background:#059669;color:#fff;padding:2px 8px;border-radius:4px;font-weight:700;font-size:10px;}
      .info-table,.data-table{width:100%;border-collapse:collapse;margin-bottom:12px;font-size:11px;}
      .info-table td,.data-table th,.data-table td{border:1px solid #e5ddf5;padding:6px 8px;vertical-align:top;text-align:left;}
      .data-table th{background:#f3eefc;color:#23084e;font-weight:700;}
      .kpi-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px;}
      .kpi{background:#faf8ff;border:1px solid #ddd6fe;border-radius:8px;padding:10px;text-align:center;}
      .kpi-lbl{font-size:10px;color:#6d5f8d;text-transform:uppercase;font-weight:700;}
      .kpi-val{font-size:16px;font-weight:800;color:#23084e;margin:3px 0;}
      .kpi-sub{font-size:10px;color:#059669;font-weight:700;}
      .sec{margin-bottom:12px;}
      .sec h3{font-size:12px;text-transform:uppercase;letter-spacing:0.4px;color:#4c1d95;border-bottom:1px solid #ede9fe;padding-bottom:3px;margin:0 0 6px;}
      .sec p,.sec ul,.sec ol{margin:4px 0;}
      .tamil-box{background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:10px 12px;}
      .warn-box{background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 12px;}
      .billing-mini{background:#f5f3ff;border:1px solid #ddd6fe;border-radius:8px;padding:8px 12px;font-size:11px;}
      .footer-note{border-top:1px dashed #cbd5e1;padding-top:10px;margin-top:14px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:10.5px;color:#475569;}
      .seal-sign-row{display:flex;justify-content:space-between;align-items:flex-end;margin-top:20px;padding-top:14px;border-top:1px solid #e5ddf5;}
      .seal-box{text-align:center;}
      .tiny-lbl{font-size:9px;font-weight:700;color:#4338ca;letter-spacing:0.6px;margin-top:4px;}
      .sign-box{text-align:right;}
      .doc-name{font-size:13px;font-weight:800;color:#23084e;}
      .doc-cred{font-size:10px;color:#475569;}
      .doc-reg{font-size:10px;font-weight:700;color:#3730a3;margin-top:2px;}
      .page-break{page-break-before:always;}
      @media print{body{background:#fff;padding:0;}.sheet{border:none;border-radius:0;max-width:none;padding:8mm;}}
    </style></head><body>${patientSection}${doctorSection}</body></html>`;
}

function renderPdfPatientCopy(
  doc: jsPDF,
  analysis: FinalSummaryAnalysis,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  ov: FinalSummaryEditableOverrides
) {
  const pw = doc.internal.pageSize.getWidth();
  doc.setFillColor(91, 33, 182);
  doc.rect(0, 0, pw, 27, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(clinic.brandName.toUpperCase(), 14, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${clinic.address} | Helpline: ${clinic.phone}`, 14, 17);
  doc.setFont('helvetica', 'bold');
  doc.text('FINAL TREATMENT SUMMARY — PATIENT COPY', 14, 23);
  doc.text(`Ref: ${ov.reportNumber}`, pw - 14, 23, { align: 'right' });

  doc.setTextColor(35, 8, 78);
  let y = 34;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    body: [
      [
        `Patient: ${analysis.patient.fullName} (${analysis.patient.age}y/${analysis.patient.gender})`,
        `Patient ID: ${analysis.patient.patientCode || 'OPD'}`,
        `Date: ${ov.reportDate}`,
      ],
      [
        `Condition: ${analysis.primaryDiagnosis}`,
        `Period: ${analysis.treatmentStartDate} to ${analysis.treatmentEndDate}`,
        `Status: ${ov.dischargeStatus}`,
      ],
      [
        `Sessions: ${analysis.completedSessions}/${analysis.totalSessions} (${analysis.completionPct}%)`,
        `Pain (NRS): ${analysis.initialPain}/10 -> ${analysis.finalPain}/10`,
        `Relief: ${analysis.painReliefPct}%`,
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 24;
  y += 7;

  const addSection = (title: string, bodyText: string, accentRgb: [number, number, number] = [91, 33, 182]) => {
    if (y > 255) {
      doc.addPage();
      y = 18;
    }
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.text(title.toUpperCase(), 14, y);
    y += 4.5;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 27, 75);
    const wrapped = doc.splitTextToSize(bodyText || '—', pw - 28);
    doc.text(wrapped, 14, y);
    y += wrapped.length * 4.3 + 5;
  };

  addSection('Your Recovery Summary', ov.patientFriendlySummary);
  if (ov.homeMaintenanceAdvice.length > 0) {
    addSection(
      'Home Maintenance Plan',
      ov.homeMaintenanceAdvice.map((a, i) => `${i + 1}. ${a}`).join('\n'),
      [5, 150, 105]
    );
  }
  if (ov.precautions.length > 0) {
    addSection(
      'Important Precautions',
      ov.precautions.map((p) => `• ${p}`).join('\n'),
      [185, 28, 28]
    );
  }
  addSection('Follow-Up Guidance', ov.followUpRecommendations);

  if (ov.includeBillingInPatientCopy) {
    addSection(
      'Account Summary',
      `Total Billed: Rs.${Math.round(analysis.totalBilled)}   |   Paid: Rs.${Math.round(
        analysis.totalPaid
      )}   |   Balance Due: Rs.${Math.round(analysis.balanceDue)} (${
        analysis.billingCleared ? 'CLEARED' : 'PENDING'
      })`,
      [55, 48, 163]
    );
  }

  y = Math.max(y + 6, 250);
  if (y > 272) {
    doc.addPage();
    y = 24;
  }
  doc.setDrawColor(221, 214, 254);
  doc.line(14, y, pw - 14, y);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Attending Physiotherapist: ${seal.doctorName} (${seal.credentials})`, 14, y + 6);
  doc.text(`Reg. No: ${seal.regNumber}`, 14, y + 11);
  doc.text(`Helpline: ${clinic.phone}`, pw - 14, y + 6, { align: 'right' });
}

function renderPdfDoctorCopy(
  doc: jsPDF,
  analysis: FinalSummaryAnalysis,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  ov: FinalSummaryEditableOverrides
) {
  const pw = doc.internal.pageSize.getWidth();
  doc.setFillColor(35, 8, 78);
  doc.rect(0, 0, pw, 27, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(clinic.brandName.toUpperCase(), 14, 11);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`${clinic.address} | Helpline: ${clinic.phone}`, 14, 17);
  doc.setFont('helvetica', 'bold');
  doc.text('CLINICAL DISCHARGE & CLEARANCE — DOCTOR COPY', 14, 23);
  doc.text(`Ref: ${ov.reportNumber}-DR`, pw - 14, 23, { align: 'right' });

  autoTable(doc, {
    startY: 33,
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.3 },
    body: [
      [
        `Patient: ${analysis.patient.fullName} (${analysis.patient.age}y/${analysis.patient.gender})`,
        `Code: ${analysis.patient.patientCode || 'OPD'}`,
        `Phone: ${analysis.patient.phone}`,
      ],
      [
        `Diagnosis: ${analysis.primaryDiagnosis}`,
        `Referred By: ${analysis.patient.referredBy || analysis.latestAssessment?.referredBy || 'Self'}`,
        `Clearance: ${ov.dischargeStatus}`,
      ],
      [
        `Period: ${analysis.treatmentStartDate} to ${analysis.treatmentEndDate}`,
        `Sessions: ${analysis.completedSessions}/${analysis.totalSessions} (${analysis.completionPct}%)`,
        `Pain: ${analysis.initialPain}/10 -> ${analysis.finalPain}/10 (${analysis.painReliefPct}%)`,
      ],
    ],
  });

  let y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 56;
  y += 6;

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(35, 8, 78);
  doc.text('EXECUTIVE CLINICAL SUMMARY', 14, y);
  y += 4.5;
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 27, 75);
  const execLines = doc.splitTextToSize(ov.executiveSummary || '—', pw - 28);
  doc.text(execLines, 14, y);
  y += execLines.length * 4 + 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: [243, 238, 252], cellWidth: 42 } },
    body: [
      ['Treatment Outcome', ov.treatmentOutcome],
      ['Pain & ROM Progress', ov.painAndRomProgress],
      ['Functional Status', ov.functionalStatus],
      ['Follow-Up Plan', ov.followUpRecommendations],
      [
        'Billing Clearance',
        `Billed Rs.${Math.round(analysis.totalBilled)} | Paid Rs.${Math.round(
          analysis.totalPaid
        )} | Balance Rs.${Math.round(analysis.balanceDue)} (${
          analysis.billingCleared ? 'ACCOUNT CLEARED' : 'PENDING'
        })`,
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 36;

  if (analysis.romProgress.length > 0) {
    autoTable(doc, {
      startY: y + 4,
      head: [['Joint', 'Motion', 'Baseline', 'Final', 'Delta', 'Target']],
      body: analysis.romProgress.map((r) => [
        r.joint,
        r.motion,
        `${r.baselineDeg}°`,
        `${r.finalDeg}°`,
        `${r.deltaDeg >= 0 ? `+${r.deltaDeg}°` : `${r.deltaDeg}°`}`,
        r.targetDeg > 0 ? `${r.targetDeg}° (${r.attainmentPct}%)` : '—',
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [91, 33, 182] },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 25;
  }

  if (analysis.clinicalNotes.length > 0) {
    autoTable(doc, {
      startY: y + 4,
      head: [['Date', 'Pain', 'S / O', 'A / P']],
      body: analysis.clinicalNotes.slice(-10).map((n) => [
        n.visitDate,
        `${n.painScore}/10`,
        `S: ${(n.subjective || '—').slice(0, 90)}\nO: ${(n.objective || '—').slice(0, 90)}`,
        `A: ${(n.assessment || '—').slice(0, 90)}\nP: ${(n.plan || '—').slice(0, 90)}`,
      ]),
      styles: { fontSize: 7.4, cellPadding: 2 },
      headStyles: { fillColor: [35, 8, 78] },
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30;
  }

  // Reserve room for Official Doctor Seal & Signature
  if (y > 224) {
    doc.addPage();
    y = 24;
  } else {
    y = Math.max(y + 10, 224);
  }

  doc.setDrawColor(196, 181, 253);
  doc.line(14, y, pw - 14, y);
  const sealCenterY = y + 25;

  // Draw Official Seal (uploaded image OR crisp vector circular/rect stamp)
  if (seal.sealImageDataUrl) {
    try {
      const fmt = seal.sealImageDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(seal.sealImageDataUrl, fmt, 18, y + 6, 36, 36);
    } catch {
      // Fallback to vector circle
      doc.setDrawColor(55, 48, 163);
      doc.setLineWidth(0.9);
      doc.circle(36, sealCenterY, 17);
    }
  } else if (seal.sealStyle === 'rectangular') {
    doc.setDrawColor(55, 48, 163);
    doc.setLineWidth(0.8);
    doc.rect(14, y + 10, 62, 27);
    doc.setTextColor(49, 46, 129);
    doc.setFontSize(7.2);
    doc.setFont('helvetica', 'bold');
    doc.text(seal.sealTitle.slice(0, 30), 45, y + 16, { align: 'center' });
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.text(seal.sealSubtitle.slice(0, 30), 45, y + 21, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.text(seal.doctorName.slice(0, 28), 45, y + 28, { align: 'center' });
    doc.setFontSize(6.5);
    doc.text(`REG: ${seal.regNumber}`, 45, y + 33, { align: 'center' });
  } else {
    doc.setDrawColor(55, 48, 163);
    doc.setLineWidth(0.9);
    doc.circle(36, sealCenterY, 17);
    doc.setLineWidth(0.35);
    doc.circle(36, sealCenterY, 14.5);
    doc.setTextColor(49, 46, 129);
    doc.setFontSize(5.5);
    doc.setFont('helvetica', 'bold');
    doc.text(seal.sealTitle.slice(0, 22), 36, sealCenterY - 8.5, { align: 'center' });
    doc.setFontSize(7.2);
    doc.text('VERIFIED', 36, sealCenterY + 1, { align: 'center' });
    doc.setFontSize(5.5);
    doc.text(`REG: ${seal.regNumber}`, 36, sealCenterY + 6.5, { align: 'center' });
    doc.text(seal.sealCity.slice(0, 18), 36, sealCenterY + 11, { align: 'center' });
  }
  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(67, 56, 202);
  doc.text('OFFICIAL CLINIC SEAL', 36, y + 47, { align: 'center' });

  // Signature Block (right side)
  if (seal.signatureImageDataUrl) {
    try {
      const fmt = seal.signatureImageDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(seal.signatureImageDataUrl, fmt, pw - 68, y + 8, 52, 18);
    } catch {
      doc.setFontSize(11);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(67, 56, 202);
      doc.text(seal.doctorName, pw - 16, y + 23, { align: 'right' });
    }
  } else {
    doc.setFontSize(12);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(67, 56, 202);
    doc.text(seal.doctorName, pw - 16, y + 23, { align: 'right' });
  }
  doc.setDrawColor(30, 27, 75);
  doc.setLineWidth(0.4);
  doc.line(pw - 70, y + 26, pw - 14, y + 26);

  doc.setTextColor(35, 8, 78);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(seal.doctorName, pw - 14, y + 31, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(seal.credentials, pw - 14, y + 35.5, { align: 'right' });
  doc.text(seal.designation, pw - 14, y + 40, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(55, 48, 163);
  doc.text(
    `Reg. No: ${seal.regNumber}${seal.clinicRegNumber ? ` | Clinic: ${seal.clinicRegNumber}` : ''}`,
    pw - 14,
    y + 44.5,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Issued On: ${ov.reportDate}`, pw - 14, y + 49, { align: 'right' });
}

export function exportFinalSummary(
  format: FinalSummaryExportFormat,
  analysis: FinalSummaryAnalysis,
  copyMode: FinalSummaryCopyMode,
  clinic: FinalSummaryClinicMeta,
  seal: DoctorSealSignConfig,
  ov: FinalSummaryEditableOverrides
): string {
  const copySlug = copyMode === 'both' ? 'Patient-and-Doctor' : copyMode === 'doctor' ? 'Doctor-Copy' : 'Patient-Copy';
  const baseName = `Final-Summary-${safeSlug(analysis.patient.fullName)}-${copySlug}-${ov.reportDate}`;

  if (format === 'pdf') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    if (copyMode === 'patient' || copyMode === 'both') {
      renderPdfPatientCopy(doc, analysis, clinic, seal, ov);
    }
    if (copyMode === 'both') {
      doc.addPage();
    }
    if (copyMode === 'doctor' || copyMode === 'both') {
      renderPdfDoctorCopy(doc, analysis, clinic, seal, ov);
    }
    const fileName = `${baseName}.pdf`;
    doc.save(fileName);
    return fileName;
  }

  if (format === 'html' || format === 'doc') {
    const html = buildFinalSummaryHtmlDocument(analysis, copyMode, clinic, seal, ov, format === 'doc');
    const mime =
      format === 'doc' ? 'application/msword;charset=utf-8' : 'text/html;charset=utf-8';
    const fileName = `${baseName}.${format}`;
    triggerBlobDownload(new Blob([html], { type: mime }), fileName);
    return fileName;
  }

  if (format === 'xls') {
    const rows: Array<[string, string]> = [
      ['Clinic Name', clinic.brandName],
      ['Copy Mode', copySlug],
      ['Report No', ov.reportNumber],
      ['Report Date', ov.reportDate],
      ['Patient Name', analysis.patient.fullName],
      ['Patient ID', analysis.patient.patientCode || 'OPD'],
      ['Age / Gender', `${analysis.patient.age}y / ${analysis.patient.gender}`],
      ['Phone', analysis.patient.phone],
      ['Diagnosis', analysis.primaryDiagnosis],
      ['Treatment Period', `${analysis.treatmentStartDate} to ${analysis.treatmentEndDate}`],
      ['Sessions Completed', `${analysis.completedSessions} / ${analysis.totalSessions} (${analysis.completionPct}%)`],
      ['Clearance Status', ov.dischargeStatus],
      ['Pain Trend (NRS)', `${analysis.initialPain}/10 -> ${analysis.finalPain}/10 (${analysis.painReliefPct}% relief)`],
      ['Patient Copy Summary', ov.patientFriendlySummary],
      ['Tamil Summary', ov.patientSummaryTa || '—'],
      ['Doctor Executive Summary', ov.executiveSummary],
      ['Treatment Outcome', ov.treatmentOutcome],
      ['Pain & ROM Progress', ov.painAndRomProgress],
      ['Functional Status', ov.functionalStatus],
      ['Home Maintenance Advice', ov.homeMaintenanceAdvice.join(' | ')],
      ['Precautions', ov.precautions.join(' | ')],
      ['Follow-Up', ov.followUpRecommendations],
      ['Billing Totals', `Billed Rs.${Math.round(analysis.totalBilled)} | Paid Rs.${Math.round(analysis.totalPaid)} | Balance Rs.${Math.round(analysis.balanceDue)}`],
      ['Doctor Name & Reg', `${seal.doctorName} (${seal.credentials}) — Reg: ${seal.regNumber}`],
    ];
    const tableHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"/></head><body>
      <table border="1" cellspacing="0" cellpadding="6" style="font-family:Arial,sans-serif;font-size:12px;">
        <tr><th colspan="2" style="background:#23084E;color:#fff;font-size:14px;">${escapeHtml(clinic.brandName)} — Final Summary Report (${escapeHtml(copySlug)})</th></tr>
        ${rows.map(([k, v]) => `<tr><th style="background:#F3EEFC;text-align:left;">${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('')}
        ${
          analysis.romProgress.length > 0
            ? `<tr><th colspan="2" style="background:#5B21B6;color:#fff;">ROM Progress</th></tr>${analysis.romProgress
                .map(
                  (r) =>
                    `<tr><td>${escapeHtml(`${r.joint} — ${r.motion}`)}</td><td>${r.baselineDeg}° → ${r.finalDeg}° (Delta ${r.deltaDeg >= 0 ? `+${r.deltaDeg}` : r.deltaDeg}°, Target ${r.targetDeg}°)</td></tr>`
                )
                .join('')}`
            : ''
        }
      </table></body></html>`;
    const fileName = `${baseName}.xls`;
    triggerBlobDownload(new Blob([tableHtml], { type: 'application/vnd.ms-excel;charset=utf-8' }), fileName);
    return fileName;
  }

  if (format === 'csv') {
    const csvLines: string[] = [
      ['Section', 'Field', 'Value'].map(escapeCsvCell).join(','),
      ['Header', 'Report No', ov.reportNumber].map(escapeCsvCell).join(','),
      ['Header', 'Date', ov.reportDate].map(escapeCsvCell).join(','),
      ['Header', 'Copy Mode', copySlug].map(escapeCsvCell).join(','),
      ['Patient', 'Name', analysis.patient.fullName].map(escapeCsvCell).join(','),
      ['Patient', 'ID', analysis.patient.patientCode || 'OPD'].map(escapeCsvCell).join(','),
      ['Patient', 'Diagnosis', analysis.primaryDiagnosis].map(escapeCsvCell).join(','),
      ['Treatment', 'Sessions', `${analysis.completedSessions}/${analysis.totalSessions}`].map(escapeCsvCell).join(','),
      ['Treatment', 'Clearance Status', ov.dischargeStatus].map(escapeCsvCell).join(','),
      ['Treatment', 'Pain Trend', `${analysis.initialPain}/10 -> ${analysis.finalPain}/10`].map(escapeCsvCell).join(','),
      ['Patient Copy', 'Recovery Summary', ov.patientFriendlySummary].map(escapeCsvCell).join(','),
      ['Patient Copy', 'Tamil Summary', ov.patientSummaryTa].map(escapeCsvCell).join(','),
      ['Doctor Copy', 'Executive Summary', ov.executiveSummary].map(escapeCsvCell).join(','),
      ['Doctor Copy', 'Outcome', ov.treatmentOutcome].map(escapeCsvCell).join(','),
      ['Doctor Copy', 'Pain & ROM Progress', ov.painAndRomProgress].map(escapeCsvCell).join(','),
      ['Doctor Copy', 'Functional Status', ov.functionalStatus].map(escapeCsvCell).join(','),
      ['Billing', 'Total Billed', Math.round(analysis.totalBilled)].map(escapeCsvCell).join(','),
      ['Billing', 'Total Paid', Math.round(analysis.totalPaid)].map(escapeCsvCell).join(','),
      ['Billing', 'Balance Due', Math.round(analysis.balanceDue)].map(escapeCsvCell).join(','),
      ['Seal', 'Doctor Name', seal.doctorName].map(escapeCsvCell).join(','),
      ['Seal', 'Reg Number', seal.regNumber].map(escapeCsvCell).join(','),
      ...analysis.romProgress.map((r) =>
        ['ROM', `${r.joint} - ${r.motion}`, `${r.baselineDeg}° -> ${r.finalDeg}° (target ${r.targetDeg}°)`]
          .map(escapeCsvCell)
          .join(',')
      ),
      ...ov.homeMaintenanceAdvice.map((a, i) => ['Home Exercise', `Item ${i + 1}`, a].map(escapeCsvCell).join(',')),
      ...ov.precautions.map((p, i) => ['Precaution', `Item ${i + 1}`, p].map(escapeCsvCell).join(',')),
    ];
    const fileName = `${baseName}.csv`;
    triggerBlobDownload(new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8' }), fileName);
    return fileName;
  }

  if (format === 'txt') {
    const text = buildFinalSummaryPlainText(analysis, copyMode, clinic, seal, ov);
    const fileName = `${baseName}.txt`;
    triggerBlobDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), fileName);
    return fileName;
  }

  // JSON
  const payload = {
    generatedAt: new Date().toISOString(),
    copyMode,
    clinic,
    doctorSeal: {
      doctorName: seal.doctorName,
      credentials: seal.credentials,
      designation: seal.designation,
      regNumber: seal.regNumber,
      clinicRegNumber: seal.clinicRegNumber,
      sealTitle: seal.sealTitle,
      sealStyle: seal.sealStyle,
    },
    summary: ov,
    metrics: {
      isTreatmentCleared: analysis.isTreatmentCleared,
      completedSessions: analysis.completedSessions,
      totalSessions: analysis.totalSessions,
      completionPct: analysis.completionPct,
      initialPain: analysis.initialPain,
      finalPain: analysis.finalPain,
      painReliefPct: analysis.painReliefPct,
      totalBilled: analysis.totalBilled,
      totalPaid: analysis.totalPaid,
      balanceDue: analysis.balanceDue,
      billingCleared: analysis.billingCleared,
    },
    patient: analysis.patient,
    romProgress: analysis.romProgress,
    homeExercises: analysis.homeExercises,
    initialAssessmentsCount: analysis.initialAssessments.length,
    clinicalNotesCount: analysis.clinicalNotes.length,
    invoicesCount: analysis.invoices.length,
    claimBillsCount: analysis.claimBills.length,
  };
  const fileName = `${baseName}.json`;
  triggerBlobDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), fileName);
  return fileName;
}
