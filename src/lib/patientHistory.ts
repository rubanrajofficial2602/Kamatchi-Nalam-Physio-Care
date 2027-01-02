import {
  ClinicalNoteRecord,
  DeskBookingRecord,
  DeskStoreSnapshot,
  InitialAssessmentRecord,
  PatientInvoiceRecord,
  RegisteredPatient,
} from '../types/clinicDesk';

export type HistoryTimelineKind = 'clinical' | 'assessment' | 'booking' | 'invoice';

export interface PatientTimelineEvent {
  id: string;
  kind: HistoryTimelineKind;
  date: string;
  sortKey: string;
  title: string;
  subtitle: string;
  detail: string;
  meta: string[];
  rawClinical?: ClinicalNoteRecord;
  rawAssessment?: InitialAssessmentRecord;
  rawBooking?: DeskBookingRecord;
  rawInvoice?: PatientInvoiceRecord;
}

export interface PatientTreatmentSummary {
  patient: RegisteredPatient;
  isReturning: boolean;
  totalVisits: number;
  lastVisitDate: string;
  lastVisitRelative: string;
  daysSinceLastVisit: number | null;
  initialPain: number;
  latestPain: number;
  painDelta: number;
  totalBilled: number;
  totalPaid: number;
  outstandingDue: number;
  lastClinicalNote: ClinicalNoteRecord | null;
  lastAssessment: InitialAssessmentRecord | null;
  lastBooking: DeskBookingRecord | null;
  lastInvoice: PatientInvoiceRecord | null;
  assessments: InitialAssessmentRecord[];
  notes: ClinicalNoteRecord[];
  bookings: DeskBookingRecord[];
  invoices: PatientInvoiceRecord[];
  timeline: PatientTimelineEvent[];
}

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

export function formatRelativeVisitDate(dateStr: string): {
  label: string;
  daysAgo: number | null;
} {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { label: 'No visit recorded', daysAgo: null };
  }
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMidnight = new Date(y, (m || 1) - 1, d || 1).getTime();
  const diffDays = Math.round((todayMidnight - targetMidnight) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return { label: 'Today', daysAgo: 0 };
  if (diffDays === 1) return { label: 'Yesterday', daysAgo: 1 };
  if (diffDays > 1 && diffDays <= 30) return { label: `${diffDays} days ago`, daysAgo: diffDays };
  if (diffDays > 30) {
    const months = Math.floor(diffDays / 30);
    return {
      label: months === 1 ? '1 month ago' : `${months} months ago`,
      daysAgo: diffDays,
    };
  }
  return { label: `Scheduled (${dateStr})`, daysAgo: diffDays };
}

function normalizePatientCode(code?: string): string {
  const cleaned = (code || '').trim().toUpperCase();
  if (!cleaned || cleaned === 'WALK-IN' || cleaned === 'OPD' || cleaned === 'UNREGISTERED') {
    return '';
  }
  return cleaned;
}

function normalizePatientName(name?: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function findLinkedPatientForRecord(
  rec: {
    patientId?: string;
    patientCode?: string;
    patientPhone?: string;
    patientName?: string;
  },
  patients: RegisteredPatient[]
): RegisteredPatient | undefined {
  if (rec.patientId) {
    const byId = patients.find((p) => p.id === rec.patientId);
    if (byId) return byId;
    // If the record explicitly belongs to another patientId, do not guess by phone/name
    return undefined;
  }

  const recCode = normalizePatientCode(rec.patientCode);
  if (recCode) {
    const byCode = patients.find((p) => normalizePatientCode(p.patientCode) === recCode);
    if (byCode) return byCode;
  }

  const recDigits = normalizePhoneDigits(rec.patientPhone || '');
  const recName = normalizePatientName(rec.patientName);

  if (recDigits.length >= 7) {
    const phoneMatches = patients.filter((p) => normalizePhoneDigits(p.phone) === recDigits);
    if (phoneMatches.length === 1) {
      // Only link if name doesn't obviously contradict (e.g. shared family phone)
      if (!recName) return phoneMatches[0];
      const ptName = normalizePatientName(phoneMatches[0].fullName);
      if (ptName === recName || ptName.includes(recName) || recName.includes(ptName)) {
        return phoneMatches[0];
      }
      return undefined;
    }
    if (phoneMatches.length > 1 && recName) {
      return phoneMatches.find((p) => normalizePatientName(p.fullName) === recName);
    }
  }

  if (recName.length >= 3) {
    const nameMatches = patients.filter((p) => normalizePatientName(p.fullName) === recName);
    if (nameMatches.length === 1) return nameMatches[0];
  }

  return undefined;
}

export function getPatientRecordsFromSnapshot(
  patient: RegisteredPatient,
  snapshot: DeskStoreSnapshot
) {
  const ptDigits = normalizePhoneDigits(patient.phone);
  const ptCode = normalizePatientCode(patient.patientCode);
  const ptName = normalizePatientName(patient.fullName);
  const isPhoneShared =
    ptDigits.length >= 7 &&
    snapshot.patients.filter((p) => normalizePhoneDigits(p.phone) === ptDigits).length > 1;

  const matches = (rec: {
    patientId?: string;
    patientCode?: string;
    patientPhone?: string;
    patientName?: string;
  }) => {
    const recId = (rec.patientId || '').trim();
    // 1. Strict ID check: if record is explicitly linked to a patientId, ONLY that patient matches.
    if (recId) {
      return recId === patient.id;
    }

    // 2. Unlinked record: check unique non-generic patientCode.
    const recCode = normalizePatientCode(rec.patientCode);
    if (recCode && ptCode) {
      return recCode === ptCode;
    }

    // 3. Unlinked record without code: match phone carefully so shared family phones never leak.
    const recName = normalizePatientName(rec.patientName);
    if (ptDigits.length >= 7 && rec.patientPhone) {
      if (normalizePhoneDigits(rec.patientPhone) === ptDigits) {
        if (!isPhoneShared) {
          if (!recName || !ptName) return true;
          return recName === ptName || recName.includes(ptName) || ptName.includes(recName);
        }
        return Boolean(recName && ptName && recName === ptName);
      }
      return false;
    }

    return false;
  };

  const assessments = [...(snapshot.initialAssessments || [])]
    .filter(matches)
    .sort((a, b) => (b.dateOfReference || b.createdAt).localeCompare(a.dateOfReference || a.createdAt));

  const notes = [...(snapshot.clinicalNotes || [])]
    .filter(matches)
    .sort((a, b) => (b.visitDate || b.createdAt).localeCompare(a.visitDate || a.createdAt));

  const bookings = [...snapshot.bookings]
    .filter((b) => matches(b))
    .sort((a, b) => (b.appointmentDate || b.createdAt).localeCompare(a.appointmentDate || a.createdAt));

  const invoices = [...snapshot.invoices]
    .filter(matches)
    .sort((a, b) => (b.visitDate || b.createdAt).localeCompare(a.visitDate || a.createdAt));

  return { assessments, notes, bookings, invoices };
}

export function buildPatientTreatmentSummary(
  patient: RegisteredPatient,
  snapshot: DeskStoreSnapshot
): PatientTreatmentSummary {
  const { assessments, notes, bookings, invoices } = getPatientRecordsFromSnapshot(
    patient,
    snapshot
  );

  const lastClinicalNote = notes[0] || null;
  const lastAssessment = assessments[0] || null;
  const lastBooking = bookings.find((b) => b.queueStatus !== 'cancelled') || bookings[0] || null;
  const lastInvoice = invoices[0] || null;

  const activeInvoices = invoices.filter((i) => i.paymentStatus !== 'void');
  const totalBilled = activeInvoices.reduce((s, i) => s + i.totalAmount, 0);
  const totalPaid = activeInvoices.reduce((s, i) => s + i.amountPaid, 0);
  const outstandingDue = activeInvoices.reduce((s, i) => s + i.balanceDue, 0);

  const completedBookingsCount = bookings.filter((b) => b.queueStatus !== 'cancelled').length;
  const totalVisits = Math.max(
    patient.completedSessions,
    notes.length + assessments.length,
    completedBookingsCount
  );

  const isReturning =
    patient.completedSessions > 0 ||
    notes.length > 0 ||
    assessments.length > 0 ||
    completedBookingsCount > 0 ||
    activeInvoices.length > 0;

  const candidateDates = [
    lastClinicalNote?.visitDate,
    lastAssessment?.dateOfReference,
    lastBooking?.appointmentDate,
    lastInvoice?.visitDate,
    patient.lastVisitDate,
  ].filter((d): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d)));

  candidateDates.sort((a, b) => b.localeCompare(a));
  const lastVisitDate = candidateDates[0] || patient.lastVisitDate || '';
  const rel = formatRelativeVisitDate(lastVisitDate);

  const oldestNotePain = notes.length > 0 ? notes[notes.length - 1].painScore : null;
  const initialPain =
    lastAssessment?.painHistory.score && lastAssessment.painHistory.score > 0
      ? lastAssessment.painHistory.score
      : oldestNotePain ?? patient.painScore;
  const latestPain = lastClinicalNote ? lastClinicalNote.painScore : patient.painScore;
  const painDelta = latestPain - initialPain;

  const timeline: PatientTimelineEvent[] = [];

  for (const n of notes) {
    timeline.push({
      id: `note-${n.id}`,
      kind: 'clinical',
      date: n.visitDate || n.createdAt.slice(0, 10),
      sortKey: `${n.visitDate || n.createdAt.slice(0, 10)}T${n.createdAt.slice(11, 19) || '12:00:00'}`,
      title: `SOAP Treatment Session · Pain ${n.painScore}/10`,
      subtitle: `Therapist: ${n.therapistName}`,
      detail: n.assessment || n.plan || n.subjective || 'Clinical progress session logged.',
      meta: [
        n.romMeasurements.length > 0 ? `${n.romMeasurements.length} ROM metric(s)` : '',
        n.homeExercises.length > 0 ? `${n.homeExercises.length} home exercise(s)` : '',
        n.nextFollowUpDate ? `Next follow-up: ${n.nextFollowUpDate}` : '',
      ].filter(Boolean),
      rawClinical: n,
    });
  }

  for (const ia of assessments) {
    timeline.push({
      id: `ia-${ia.id}`,
      kind: 'assessment',
      date: ia.dateOfReference || ia.createdAt.slice(0, 10),
      sortKey: `${ia.dateOfReference || ia.createdAt.slice(0, 10)}T${ia.createdAt.slice(11, 19) || '10:00:00'}`,
      title: `${ia.assessmentType} (${ia.assessmentCode})`,
      subtitle: ia.provisionalDiagnosis || ia.chiefComplaints || 'Comprehensive intake evaluation',
      detail:
        ia.treatmentPlan ||
        ia.physiotherapyManagement ||
        ia.chiefComplaints ||
        'Initial physiotherapy evaluation recorded.',
      meta: [
        ia.assessedBy ? `Assessed by ${ia.assessedBy}` : '',
        ia.painHistory.score > 0 ? `Pain ${ia.painHistory.score}/10` : '',
        ia.pdfDocument ? `PDF: ${ia.pdfDocument.fileName}` : '',
      ].filter(Boolean),
      rawAssessment: ia,
    });
  }

  for (const b of bookings) {
    timeline.push({
      id: `bk-${b.id}`,
      kind: 'booking',
      date: b.appointmentDate || b.createdAt.slice(0, 10),
      sortKey: `${b.appointmentDate || b.createdAt.slice(0, 10)}T${b.createdAt.slice(11, 19) || '09:00:00'}`,
      title: `${b.visitType} Visit · ${b.serviceTitle}`,
      subtitle: `${b.bookingCode} · ${b.timeSlot}`,
      detail: b.notes || `Queue status: ${b.queueStatus.replace('_', ' ')}`,
      meta: [
        `Status: ${b.queueStatus.replace('_', ' ')}`,
        `Pain ${b.painScore}/10`,
      ],
      rawBooking: b,
    });
  }

  for (const inv of invoices) {
    timeline.push({
      id: `inv-${inv.id}`,
      kind: 'invoice',
      date: inv.visitDate || inv.createdAt.slice(0, 10),
      sortKey: `${inv.visitDate || inv.createdAt.slice(0, 10)}T${inv.createdAt.slice(11, 19) || '18:00:00'}`,
      title: `Bill ${inv.invoiceNumber} · ${inv.packageType}`,
      subtitle: `${inv.serviceTitle} · ${inv.paymentMethod}`,
      detail: inv.items.map((it) => `${it.description} (x${it.qty})`).join(', '),
      meta: [
        `Total: ${inv.totalAmount.toLocaleString('en-IN')}`,
        `Paid: ${inv.amountPaid.toLocaleString('en-IN')}`,
        inv.balanceDue > 0 ? `Due: ${inv.balanceDue.toLocaleString('en-IN')}` : inv.paymentStatus.toUpperCase(),
      ],
      rawInvoice: inv,
    });
  }

  timeline.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  return {
    patient,
    isReturning,
    totalVisits,
    lastVisitDate,
    lastVisitRelative: rel.label,
    daysSinceLastVisit: rel.daysAgo,
    initialPain,
    latestPain,
    painDelta,
    totalBilled,
    totalPaid,
    outstandingDue,
    lastClinicalNote,
    lastAssessment,
    lastBooking,
    lastInvoice,
    assessments,
    notes,
    bookings,
    invoices,
    timeline,
  };
}
