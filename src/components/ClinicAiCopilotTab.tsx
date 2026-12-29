import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Copy,
  Check,
  Dumbbell,
  Loader2,
  MessageCircle,
  ShieldAlert,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { DeskStoreSnapshot, RegisteredPatient } from '../types/clinicDesk';
import {
  aiAnalyzePatientInsight,
  aiDraftWhatsAppMessage,
  aiGenerateExerciseOrSafety,
} from '../lib/clinicAiClient';
import { formatWhatsAppNumber } from '../lib/appointmentPass';

interface ClinicAiCopilotTabProps {
  token: string;
  cms: ClinicCmsConfig;
  snapshot: DeskStoreSnapshot;
  currency: string;
  initialPatientId?: string;
}

type CopilotMode = 'insight' | 'handout' | 'whatsapp' | 'safety';

const PURPOSE_OPTIONS = [
  'Appointment Reminder',
  'Post-Session Home Exercise Check-in',
  'Follow-Up Rebooking Reminder',
  'Pending Payment Reminder',
  'Package Renewal Offer',
  'Discharge & Recovery Check-in',
];

export const ClinicAiCopilotTab: React.FC<ClinicAiCopilotTabProps> = ({
  token,
  cms,
  snapshot,
  currency,
  initialPatientId,
}) => {
  const [mode, setMode] = useState<CopilotMode>('insight');
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    initialPatientId || snapshot.patients[0]?.id || ''
  );
  const [lang, setLang] = useState<'en' | 'ta' | 'hi'>('en');
  const [question, setQuestion] = useState('');
  const [waPurpose, setWaPurpose] = useState(PURPOSE_OPTIONS[0]);
  const [waExtra, setWaExtra] = useState('');
  const [customCondition, setCustomCondition] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialPatientId) {
      setSelectedPatientId(initialPatientId);
      setMode('insight');
    }
  }, [initialPatientId]);

  const patient: RegisteredPatient | undefined = useMemo(
    () => snapshot.patients.find((p) => p.id === selectedPatientId),
    [snapshot.patients, selectedPatientId]
  );

  const patientNotes = useMemo(
    () =>
      (snapshot.clinicalNotes || [])
        .filter((n) => n.patientId === selectedPatientId)
        .sort((a, b) => b.visitDate.localeCompare(a.visitDate)),
    [snapshot.clinicalNotes, selectedPatientId]
  );

  const patientAssessments = useMemo(
    () =>
      (snapshot.initialAssessments || [])
        .filter((a) => a.patientId === selectedPatientId)
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
    [snapshot.initialAssessments, selectedPatientId]
  );

  const patientInvoices = useMemo(
    () => snapshot.invoices.filter((i) => i.patientId === selectedPatientId),
    [snapshot.invoices, selectedPatientId]
  );

  const pendingDue = useMemo(
    () =>
      patientInvoices
        .filter((i) => i.paymentStatus !== 'void')
        .reduce((sum, i) => sum + (Number(i.balanceDue) || 0), 0),
    [patientInvoices]
  );

  const buildPatientSummary = (): string => {
    if (!patient) return 'No patient selected.';
    const latestAssess = patientAssessments[0];
    const recentNotes = patientNotes
      .slice(0, 5)
      .map(
        (n) =>
          `- ${n.visitDate}: Pain ${n.painScore}/10 | S: ${n.subjective.slice(0, 120)} | A: ${n.assessment.slice(0, 120)} | P: ${n.plan.slice(0, 120)} | Follow-up: ${n.nextFollowUpDate || 'N/A'}`
      )
      .join('\n');
    return [
      `Patient: ${patient.fullName} (${patient.patientCode}), ${patient.age}y ${patient.gender}`,
      `Condition: ${patient.primaryCondition}`,
      `Current Pain Score: ${patient.painScore}/10`,
      `Post-Fracture: ${patient.isPostFracture ? 'Yes' : 'No'}`,
      `Medical Flags: ${patient.medicalFlags || 'None noted'}`,
      `Package: ${patient.packageName} (${patient.completedSessions}/${patient.totalSessions} completed)`,
      `Pending Balance: ${currency}${pendingDue}`,
      latestAssess
        ? `Latest Initial Assessment Diagnosis: ${latestAssess.provisionalDiagnosis || 'N/A'} | Plan: ${(latestAssess.treatmentPlan || '').slice(0, 200)}`
        : 'Initial Assessment: Not yet saved',
      recentNotes ? `Recent SOAP Notes:\n${recentNotes}` : 'SOAP Notes: None yet',
    ].join('\n');
  };

  const handleGenerate = async () => {
    setError(null);
    setOutput('');
    setBusy(true);
    try {
      if (mode === 'insight') {
        if (!patient) throw new Error('Please select a patient first.');
        const res = await aiAnalyzePatientInsight(
          token,
          buildPatientSummary(),
          question.trim() || undefined
        );
        setOutput(res);
      } else if (mode === 'handout' || mode === 'safety') {
        const condition =
          customCondition.trim() || patient?.primaryCondition || 'Orthopedic rehabilitation';
        const res = await aiGenerateExerciseOrSafety(token, {
          mode: mode === 'handout' ? 'handout' : 'safety_check',
          condition,
          painScore: patient?.painScore ?? 5,
          isPostFracture: Boolean(patient?.isPostFracture),
          medicalFlags: patient?.medicalFlags || '',
          lang,
        });
        setOutput(res);
      } else if (mode === 'whatsapp') {
        if (!patient) throw new Error('Please select a patient first.');
        const details = [
          `Condition: ${patient.primaryCondition}`,
          `Sessions: ${patient.completedSessions}/${patient.totalSessions}`,
          pendingDue > 0 ? `Pending balance: ${currency}${pendingDue}` : 'No pending dues',
          patientNotes[0]?.nextFollowUpDate
            ? `Next follow-up date: ${patientNotes[0].nextFollowUpDate}`
            : '',
          waExtra.trim(),
        ]
          .filter(Boolean)
          .join(' | ');
        const res = await aiDraftWhatsAppMessage(token, {
          purpose: waPurpose,
          lang,
          clinicName: cms.clinicProfile.brandName.en,
          clinicPhone: cms.clinicProfile.phoneValue,
          patientName: patient.fullName,
          details,
        });
        setOutput(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI response.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!output) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const waOpenUrl = useMemo(() => {
    if (mode !== 'whatsapp' || !output || !patient?.phone) return '';
    const digits = formatWhatsAppNumber(patient.phone);
    if (!digits) return '';
    return `https://wa.me/${digits}?text=${encodeURIComponent(output)}`;
  }, [mode, output, patient]);

  const tools: Array<{
    id: CopilotMode;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'insight',
      label: 'Patient Recovery Insight',
      desc: 'Analyze pain trend, SOAP notes, progress & rehab plan',
      icon: Activity,
    },
    {
      id: 'handout',
      label: 'Home Exercise Handout',
      desc: 'Patient-friendly HEP sheet in EN / Tamil / Hindi',
      icon: Dumbbell,
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp Message Drafter',
      desc: 'Polite reminders, follow-ups & renewal notes',
      icon: MessageCircle,
    },
    {
      id: 'safety',
      label: 'Modality & Safety Check',
      desc: 'Check IFT/TENS/Ultrasound/Heat precautions & red flags',
      icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-[#23084E]/10 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-[#23084E] via-[#411785] to-[#6D28D9] px-6 py-5 text-white flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight">Clinic AI Copilot</h2>
              <p className="text-xs text-white/80">
                Clinical summaries, multilingual home exercise sheets, WhatsApp reminders, and modality safety checks. Always review before clinical use.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Tool Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {tools.map((tool) => {
              const Icon = tool.icon;
              const active = mode === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => {
                    setMode(tool.id);
                    setError(null);
                    setOutput('');
                  }}
                  className={`text-left rounded-2xl p-4 border transition ${
                    active
                      ? 'bg-[#23084E] text-white border-[#23084E] shadow-md'
                      : 'bg-[#FAF8FF] text-[#23084E] border-[#23084E]/12 hover:border-[#5B21B6]/40'
                  }`}
                >
                  <Icon className={`w-5 h-5 mb-2 ${active ? 'text-violet-200' : 'text-[#5B21B6]'}`} />
                  <p className="text-xs font-extrabold">{tool.label}</p>
                  <p
                    className={`text-[11px] mt-1 leading-snug ${
                      active ? 'text-white/75' : 'text-[#23084E]/65'
                    }`}
                  >
                    {tool.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Inputs */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#23084E]/70 mb-1.5">
                  Select Registered Patient
                </label>
                <select
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#23084E]/20 text-xs font-semibold text-[#23084E] focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/30"
                >
                  {snapshot.patients.length === 0 ? (
                    <option value="">No registered patients yet</option>
                  ) : (
                    snapshot.patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.patientCode}) — {p.primaryCondition}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {patient && (
                <div className="rounded-2xl bg-[#FAF8FF] border border-[#23084E]/10 p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-[#23084E]">{patient.fullName}</span>
                    <span className="px-2 py-0.5 rounded-full bg-violet-100 text-[#5B21B6] text-[10px] font-bold">
                      Pain {patient.painScore}/10
                    </span>
                  </div>
                  <p className="text-[#23084E]/75">{patient.primaryCondition}</p>
                  <p className="text-[#23084E]/60 text-[11px]">
                    Sessions: {patient.completedSessions}/{patient.totalSessions} • Notes:{' '}
                    {patientNotes.length} • Due: {currency}
                    {pendingDue.toLocaleString('en-IN')}
                  </p>
                  {patient.medicalFlags && (
                    <p className="text-[11px] font-semibold text-rose-700">
                      Flags: {patient.medicalFlags}
                    </p>
                  )}
                </div>
              )}

              {mode === 'insight' && (
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#23084E]/70 mb-1.5">
                    Specific Clinician Question (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g., Summarize recovery trend and suggest next progression goal..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#23084E]/20 text-xs text-[#23084E] focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/30"
                  />
                </div>
              )}

              {(mode === 'handout' || mode === 'safety') && (
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#23084E]/70 mb-1.5">
                    Condition Override (Optional)
                  </label>
                  <input
                    type="text"
                    value={customCondition}
                    onChange={(e) => setCustomCondition(e.target.value)}
                    placeholder={patient?.primaryCondition || 'e.g., Frozen shoulder stage 2'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#23084E]/20 text-xs text-[#23084E] focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/30"
                  />
                </div>
              )}

              {mode === 'whatsapp' && (
                <>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#23084E]/70 mb-1.5">
                      Message Purpose
                    </label>
                    <select
                      value={waPurpose}
                      onChange={(e) => setWaPurpose(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#23084E]/20 text-xs font-semibold text-[#23084E]"
                    >
                      {PURPOSE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#23084E]/70 mb-1.5">
                      Extra Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={waExtra}
                      onChange={(e) => setWaExtra(e.target.value)}
                      placeholder="e.g., Morning 10:00 AM slot available tomorrow"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#23084E]/20 text-xs text-[#23084E]"
                    />
                  </div>
                </>
              )}

              {mode !== 'insight' && (
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#23084E]/70 mb-1.5">
                    Output Language
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'en' as const, label: 'English' },
                      { id: 'ta' as const, label: 'தமிழ்' },
                      { id: 'hi' as const, label: 'हिन्दी' },
                    ].map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLang(l.id)}
                        className={`py-2 rounded-xl text-xs font-bold border transition ${
                          lang === l.id
                            ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                            : 'bg-white text-[#23084E] border-[#23084E]/15 hover:bg-violet-50'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleGenerate}
                disabled={busy}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#32106D] hover:to-[#6D28D9] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition disabled:opacity-60"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating with AI...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    Generate {mode === 'insight' ? 'Patient Insight' : mode === 'handout' ? 'Exercise Handout' : mode === 'whatsapp' ? 'WhatsApp Message' : 'Safety Check'}
                  </>
                )}
              </button>

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-semibold">
                  {error}
                </div>
              )}
            </div>

            {/* Output */}
            <div className="lg:col-span-7 flex flex-col">
              <div className="flex-1 rounded-2xl bg-[#FAF8FF] border border-[#23084E]/12 p-5 flex flex-col min-h-[300px]">
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#23084E]/10">
                  <span className="text-xs font-extrabold text-[#23084E] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#5B21B6]" />
                    AI Assistant Output
                  </span>
                  <div className="flex items-center gap-2">
                    {waOpenUrl && (
                      <a
                        href={waOpenUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Open WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleCopy}
                      disabled={!output}
                      className="px-3 py-1.5 rounded-xl bg-white border border-[#23084E]/15 hover:bg-slate-100 disabled:opacity-40 text-[#23084E] text-[11px] font-bold flex items-center gap-1.5"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {output ? (
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#23084E] flex-1">
                    {output}
                  </pre>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-10 text-[#23084E]/55">
                    <Sparkles className="w-8 h-8 mb-2 text-[#5B21B6]/50" />
                    <p className="text-xs font-bold">Ready to assist</p>
                    <p className="text-[11px] mt-1 max-w-sm">
                      Choose a tool and patient on the left, then click Generate. All suggestions are drafts for licensed physiotherapist review.
                    </p>
                  </div>
                )}

                <p className="mt-4 pt-3 border-t border-[#23084E]/10 text-[10px] text-[#23084E]/55">
                  AI drafts are clinical decision-support aids only. Always verify contraindications, patient vitals, and dosing before advising or treating a patient.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
