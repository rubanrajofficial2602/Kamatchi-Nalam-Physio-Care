import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileText,
  History,
  MessageCircle,
  Receipt,
  Stethoscope,
  TrendingDown,
  UserCheck,
  X,
} from 'lucide-react';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { buildWhatsAppTicketUrl } from '../lib/appointmentPass';
import {
  buildPatientTreatmentSummary,
  HistoryTimelineKind,
} from '../lib/patientHistory';
import { DeskStoreSnapshot, RegisteredPatient } from '../types/clinicDesk';

interface PatientLastHistoryModalProps {
  patient: RegisteredPatient | null;
  snapshot: DeskStoreSnapshot;
  cms: ClinicCmsConfig;
  currency: string;
  onClose: () => void;
  onOpenFullProfile?: (pt: RegisteredPatient) => void;
  onBookFollowUp?: (pt: RegisteredPatient) => void;
  onJumpToClinical?: (pt: RegisteredPatient) => void;
  onJumpToBilling?: (pt: RegisteredPatient) => void;
}

export function PatientLastHistoryModal({
  patient,
  snapshot,
  cms,
  currency,
  onClose,
  onOpenFullProfile,
  onBookFollowUp,
  onJumpToClinical,
  onJumpToBilling,
}: PatientLastHistoryModalProps) {
  const [filterKind, setFilterKind] = useState<'all' | HistoryTimelineKind>('all');

  useEffect(() => {
    setFilterKind('all');
  }, [patient?.id]);

  const summary = useMemo(() => {
    if (!patient) return null;
    return buildPatientTreatmentSummary(patient, snapshot);
  }, [patient, snapshot]);

  if (!patient || !summary) return null;

  const filteredTimeline =
    filterKind === 'all'
      ? summary.timeline
      : summary.timeline.filter((ev) => ev.kind === filterKind);

  const serviceTitle =
    cms.services.find((s) => s.id === patient.serviceId)?.title.en || 'Orthopedic Physiotherapy';
  const sessionPct = Math.min(
    100,
    Math.round((patient.completedSessions / Math.max(1, patient.totalSessions)) * 100)
  );
  const latestRom = summary.lastClinicalNote?.romMeasurements || [];
  const whatsappUrl = buildWhatsAppTicketUrl(
    patient.phone,
    `Hello ${patient.fullName} (${patient.patientCode}),\nFollow-up check-in from *${cms.clinicProfile.brandName.en}*.\nYour treatment progress: ${patient.completedSessions}/${patient.totalSessions} sessions (${patient.packageName}).\nLast visit: ${summary.lastVisitDate || 'Recorded'}.\nHelpline: ${cms.clinicProfile.phoneValue}`
  );

  const kindBadgeMeta: Record<
    HistoryTimelineKind,
    { label: string; icon: typeof Stethoscope; accent: string }
  > = {
    clinical: {
      label: 'SOAP & ROM',
      icon: Stethoscope,
      accent: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    },
    assessment: {
      label: 'Initial Assessment',
      icon: ClipboardCheck,
      accent: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    },
    booking: {
      label: 'Appointment Visit',
      icon: Calendar,
      accent: 'bg-[#F3EEFC] text-[#5B21B6] border-[#D5C7F2]',
    },
    invoice: {
      label: 'Billing & Receipt',
      icon: Receipt,
      accent: 'bg-amber-50 text-amber-800 border-amber-200',
    },
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E5DDF5] rounded-2xl max-w-4xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dynamic Returning Patient Recognition Header */}
        <div className="bg-gradient-to-br from-[#170536] via-[#23084E] to-[#5B21B6] text-white px-5 py-5 sm:px-7 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/15 flex items-center justify-center shrink-0">
                <History className="w-6 h-6 text-purple-100" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-bold px-2 py-0.5 rounded bg-white text-[#23084E]">
                    {patient.patientCode}
                  </span>
                  {summary.isReturning ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      Already Treated · Returning Patient ({summary.totalVisits}{' '}
                      {summary.totalVisits === 1 ? 'Visit' : 'Visits'})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-white/15 text-purple-100 font-semibold">
                      New Registered Intake
                    </span>
                  )}
                  <span className="text-purple-200 font-mono tabular-nums">
                    {patient.age}y · {patient.gender} · {patient.phone} · Reg{' '}
                    {patient.registrationDate || patient.createdAt.slice(0, 10)}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold truncate">
                  {patient.fullName}
                </h2>
                <div className="text-xs text-purple-200 truncate">
                  {serviceTitle}
                  {patient.primaryCondition ? ` · ${patient.primaryCondition}` : ''}
                  {patient.referredBy ? ` · Ref: ${patient.referredBy}` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              {onOpenFullProfile && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullProfile(patient);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Full 360° Chart
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close last treatment history"
                className="p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 3-Card Clinical Progress & Recovery Delta Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-white/15">
            <div className="rounded-xl bg-white/10 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-purple-200">
                <span>Last Treatment Visit</span>
                <Clock className="w-3.5 h-3.5" />
              </div>
              <div className="font-mono text-sm font-bold text-white tabular-nums">
                {summary.lastVisitDate || 'Not Logged'}
              </div>
              <div className="text-[11px] text-purple-100">{summary.lastVisitRelative}</div>
            </div>

            <div className="rounded-xl bg-white/10 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-purple-200">
                <span>Pain &amp; Recovery Trend</span>
                <TrendingDown className="w-3.5 h-3.5" />
              </div>
              <div className="flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums">
                <span>{summary.initialPain}/10</span>
                <ArrowRight className="w-3.5 h-3.5 text-purple-200" />
                <span>{summary.latestPain}/10</span>
                {summary.painDelta < 0 && (
                  <span className="inline-flex items-center text-[11px] text-emerald-300 font-semibold ml-1">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    {Math.abs(summary.painDelta)} pts improved
                  </span>
                )}
                {summary.painDelta > 0 && (
                  <span className="inline-flex items-center text-[11px] text-amber-300 font-semibold ml-1">
                    <ArrowUpRight className="w-3.5 h-3.5" />+{summary.painDelta} pts
                  </span>
                )}
              </div>
              <div className="text-[11px] text-purple-100 truncate">
                Package: {patient.packageName} ({patient.completedSessions}/{patient.totalSessions}{' '}
                sess)
              </div>
            </div>

            <div className="rounded-xl bg-white/10 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-purple-200">
                <span>Session &amp; Account Summary</span>
                <UserCheck className="w-3.5 h-3.5" />
              </div>
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span>{sessionPct}% Sessions Done</span>
                <span
                  className={
                    summary.outstandingDue > 0 ? 'text-amber-300 font-bold' : 'text-emerald-300'
                  }
                >
                  {summary.outstandingDue > 0
                    ? `Due ${currency}${summary.outstandingDue.toLocaleString('en-IN')}`
                    : 'All Dues Cleared'}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all"
                  style={{ width: `${sessionPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-[#FAF8FF]/60">
          {/* Last Treatment Spotlight */}
          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#F3EEFC]">
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Most Recent Treatment Spotlight
                </h3>
                <p className="text-xs text-[#4D3F68]">
                  Quick clinical snapshot so reception &amp; therapists see exactly what happened on
                  their previous visit.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {onBookFollowUp && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBookFollowUp(patient);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Book Follow-Up
                  </button>
                )}
                {onJumpToClinical && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToClinical(patient);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    Log Session
                  </button>
                )}
                {onJumpToBilling && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToBilling(patient);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    New Bill
                  </button>
                )}
              </div>
            </div>

            {!summary.lastClinicalNote && !summary.lastAssessment && !summary.lastBooking ? (
              <div className="p-4 rounded-xl bg-[#FAF8FF] border border-dashed border-[#E5DDF5] text-xs text-[#4D3F68]">
                Registered on{' '}
                <span className="font-mono font-semibold text-[#23084E]">
                  {patient.registrationDate || patient.createdAt.slice(0, 10)}
                </span>
                . No prior SOAP note, Initial Assessment, or visit booking has been logged yet.
                {patient.notes ? ` Intake note: "${patient.notes}"` : ''}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                {summary.lastClinicalNote && (
                  <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#23084E]">
                        Last SOAP Session ({summary.lastClinicalNote.visitDate})
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-emerald-700">
                        Pain {summary.lastClinicalNote.painScore}/10
                      </span>
                    </div>
                    <div className="text-[#4D3F68]">
                      Therapist: <strong>{summary.lastClinicalNote.therapistName}</strong>
                    </div>
                    {summary.lastClinicalNote.assessment && (
                      <div className="text-[#170F26]">
                        <span className="font-semibold text-[#5B21B6]">Assessment: </span>
                        {summary.lastClinicalNote.assessment}
                      </div>
                    )}
                    {summary.lastClinicalNote.plan && (
                      <div className="text-[#170F26]">
                        <span className="font-semibold text-[#5B21B6]">Treatment Given / Plan: </span>
                        {summary.lastClinicalNote.plan}
                      </div>
                    )}
                    {summary.lastClinicalNote.nextFollowUpDate && (
                      <div className="text-[11px] font-mono text-[#5B21B6]">
                        Recommended Follow-Up: {summary.lastClinicalNote.nextFollowUpDate}
                      </div>
                    )}
                  </div>
                )}

                {summary.lastAssessment && (
                  <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#23084E]">
                        Last Initial Assessment ({summary.lastAssessment.assessmentCode})
                      </span>
                      <span className="font-mono text-[11px] text-[#5B21B6]">
                        {summary.lastAssessment.dateOfReference}
                      </span>
                    </div>
                    <div className="text-[#4D3F68]">
                      Type: <strong>{summary.lastAssessment.assessmentType}</strong>
                    </div>
                    {summary.lastAssessment.provisionalDiagnosis && (
                      <div className="text-[#170F26]">
                        <span className="font-semibold text-[#5B21B6]">Diagnosis: </span>
                        {summary.lastAssessment.provisionalDiagnosis}
                      </div>
                    )}
                    {summary.lastAssessment.treatmentPlan && (
                      <div className="text-[#170F26]">
                        <span className="font-semibold text-[#5B21B6]">Management Plan: </span>
                        {summary.lastAssessment.treatmentPlan}
                      </div>
                    )}
                    {summary.lastAssessment.pdfDocument && (
                      <a
                        href={summary.lastAssessment.pdfDocument.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B21B6] hover:underline"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Attached PDF: {summary.lastAssessment.pdfDocument.fileName}
                      </a>
                    )}
                  </div>
                )}

                {latestRom.length > 0 && (
                  <div className="lg:col-span-2 p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
                    <div className="font-bold text-[#23084E]">
                      Latest Goniometer Joint ROM Progress
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {latestRom.map((r, i) => {
                        const pct = Math.min(
                          100,
                          Math.round((r.measuredDeg / Math.max(1, r.targetDeg)) * 100)
                        );
                        return (
                          <div
                            key={i}
                            className="p-2.5 rounded-lg bg-white border border-[#E5DDF5] space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-[#23084E] truncate">
                                {r.joint} ({r.motion})
                              </span>
                              <span className="font-mono font-bold text-[#5B21B6] tabular-nums">
                                {r.measuredDeg}°/{r.targetDeg}°
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[#F3EEFC] overflow-hidden">
                              <div
                                className="h-full bg-[#5B21B6] rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Chronological Unified Treatment History Timeline */}
          <div className="bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Chronological Treatment &amp; Visit History ({filteredTimeline.length})
                </h3>
                <p className="text-xs text-[#4D3F68]">
                  Complete timeline of visits, assessments, clinical SOAP notes, and payments.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', `All (${summary.timeline.length})`],
                    ['clinical', `SOAP (${summary.notes.length})`],
                    ['assessment', `Assessments (${summary.assessments.length})`],
                    ['booking', `Visits (${summary.bookings.length})`],
                    ['invoice', `Bills (${summary.invoices.length})`],
                  ] as ['all' | HistoryTimelineKind, string][]
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilterKind(k)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      filterKind === k
                        ? 'bg-[#23084E] text-white'
                        : 'bg-[#FAF8FF] border border-[#E5DDF5] text-[#4D3F68] hover:border-[#5B21B6]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {filteredTimeline.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5]">
                No historical events match this filter yet.
              </div>
            ) : (
              <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-[#E5DDF5]">
                {filteredTimeline.map((ev) => {
                  const meta = kindBadgeMeta[ev.kind];
                  const Icon = meta.icon;
                  return (
                    <div key={ev.id} className="relative">
                      <div className="absolute -left-[21px] top-3 w-5 h-5 rounded-full bg-white border-2 border-[#5B21B6] flex items-center justify-center">
                        <Icon className="w-2.5 h-2.5 text-[#5B21B6]" />
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#FAF8FF]/80 border border-[#E5DDF5] space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${meta.accent}`}
                            >
                              {meta.label}
                            </span>
                            <span className="font-bold text-[#23084E]">{ev.title}</span>
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-[#5B21B6] tabular-nums">
                            {ev.date}
                          </span>
                        </div>
                        <div className="text-[#4D3F68] font-medium">{ev.subtitle}</div>
                        {ev.detail && (
                          <div className="text-[#170F26] leading-relaxed">{ev.detail}</div>
                        )}
                        {ev.meta.length > 0 && (
                          <div className="text-[11px] text-[#4D3F68] font-mono tabular-nums pt-0.5">
                            {ev.meta.join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
