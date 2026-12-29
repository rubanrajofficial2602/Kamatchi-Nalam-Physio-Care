import { Dispatch, FormEvent, SetStateAction, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  ClipboardPlus,
  Download,
  Dumbbell,
  FileEdit,
  FileText,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Plus,
  Printer,
  Ruler,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  canSyncWithFirestore,
  cloudDeleteClinicalNote,
  cloudUpsertClinicalNote,
  cloudUpsertPatient,
  recordDeletedIds,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import {
  ClinicalNoteRecord,
  DeskStoreSnapshot,
  HomeExerciseItem,
  RegisteredPatient,
  RomMeasurement,
} from '../types/clinicDesk';
import { aiDraftSoapNote, startVoiceDictation } from '../lib/clinicAiClient';
import {
  BODY_PART_OPTIONS,
  EXERCISE_DOMAIN_OPTIONS,
  ExerciseBodyPart,
  ExerciseDomain,
  filterExercisesByBodyPartAndDomains,
} from '../lib/homeExerciseLibrary';
import {
  buildClinicalNoteWhatsAppUrl,
  CLINICAL_NOTE_EXPORT_FORMATS,
  ClinicalNoteExportFormat,
  exportClinicalNote,
} from '../lib/clinicalNoteExport';
import {
  FunctionalStatusEntry,
  PatientEducationRecord,
} from '../types/clinicDesk';
import {
  ClinicalNotesExtrasPanel,
  createDefaultPatientEducation,
} from './ClinicalNotesExtrasPanel';
import { PATIENT_EDUCATION_PILLARS } from '../lib/clinicalScales';

interface ClinicClinicalNotesTabProps {
  cms: ClinicCmsConfig;
  deskToken: string;
  snapshot: DeskStoreSnapshot;
  setSnapshot: Dispatch<SetStateAction<DeskStoreSnapshot>>;
  selectedPatientId: string;
  onSelectPatientId: (id: string) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onBookFollowUp?: (pt: RegisteredPatient) => void;
}

const ROM_PRESETS: RomMeasurement[] = [
  { joint: 'Knee', motion: 'Flexion', measuredDeg: 95, targetDeg: 135 },
  { joint: 'Shoulder', motion: 'Abduction', measuredDeg: 110, targetDeg: 180 },
  { joint: 'Cervical Spine', motion: 'Rotation', measuredDeg: 55, targetDeg: 80 },
  { joint: 'Ankle', motion: 'Dorsiflexion', measuredDeg: 10, targetDeg: 20 },
  { joint: 'Wrist', motion: 'Extension', measuredDeg: 45, targetDeg: 70 },
];

const HEP_PRESETS: HomeExerciseItem[] = [
  {
    name: 'Quadriceps Isometric Sets',
    sets: 3,
    reps: 10,
    holdSec: 6,
    frequency: 'Twice Daily',
    precaution: 'Keep knee supported on rolled towel; avoid sharp pain.',
  },
  {
    name: 'Pendulum Shoulder Swings',
    sets: 2,
    reps: 15,
    holdSec: 0,
    frequency: '3 Times Daily',
    precaution: 'Use body momentum only; keep shoulder muscles relaxed.',
  },
  {
    name: 'Deep Cervical Chin Tucks',
    sets: 3,
    reps: 10,
    holdSec: 5,
    frequency: 'Twice Daily',
    precaution: 'Glide chin straight back without tilting head upward.',
  },
  {
    name: 'Ankle Pumps & Alphabet Circles',
    sets: 3,
    reps: 20,
    holdSec: 2,
    frequency: 'Hourly',
    precaution: 'Elevate limb if swelling persists after walking.',
  },
  {
    name: 'Supine Heel Slides',
    sets: 3,
    reps: 12,
    holdSec: 5,
    frequency: 'Twice Daily',
    precaution: 'Slide smoothly to comfortable end-range stretch.',
  },
];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function ClinicClinicalNotesTab({
  cms,
  deskToken,
  snapshot,
  setSnapshot,
  selectedPatientId,
  onSelectPatientId,
  onNotify,
  onBookFollowUp,
}: ClinicClinicalNotesTabProps) {
  const { isAdmin } = useFirebase();
  const patients = snapshot.patients;
  const activePatient =
    patients.find((p) => p.id === selectedPatientId) || patients[0] || null;

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState<ClinicalNoteRecord | null>(null);
  const formTopRef = useRef<HTMLDivElement | null>(null);

  const [visitDate, setVisitDate] = useState(todayIso());
  const [therapistName, setTherapistName] = useState(
    cms.clinicProfile.specialistName.en || 'Dr. Kamatchi Nalam'
  );
  const [painScore, setPainScore] = useState<number>(activePatient?.painScore || 5);
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [subjective, setSubjective] = useState('');
  const [objective, setObjective] = useState('');
  const [assessment, setAssessment] = useState('');
  const [plan, setPlan] = useState('');
  const [romMeasurements, setRomMeasurements] = useState<RomMeasurement[]>([
    { joint: 'Knee', motion: 'Flexion', measuredDeg: 100, targetDeg: 135 },
  ]);
  const [homeExercises, setHomeExercises] = useState<HomeExerciseItem[]>([]);
  const [functionalStatus, setFunctionalStatus] = useState<FunctionalStatusEntry[]>([]);
  const [patientEducation, setPatientEducation] = useState<PatientEducationRecord>(() =>
    createDefaultPatientEducation()
  );
  const [saving, setSaving] = useState(false);
  const [printableNote, setPrintableNote] = useState<ClinicalNoteRecord | null>(null);
  const [hepBodyPart, setHepBodyPart] = useState<ExerciseBodyPart>('Knee');
  const [hepSelectedDomains, setHepSelectedDomains] = useState<ExerciseDomain[]>([]);
  const [draftExportOpen, setDraftExportOpen] = useState(false);
  const [openExportNoteId, setOpenExportNoteId] = useState<string | null>(null);
  const [aiSoapInput, setAiSoapInput] = useState('');
  const [aiSoapBusy, setAiSoapBusy] = useState(false);
  const [aiSoapListening, setAiSoapListening] = useState(false);
  const aiSoapStopRef = useRef<(() => void) | null>(null);
  const [aiSoapUndo, setAiSoapUndo] = useState<{
    painScore: number;
    subjective: string;
    objective: string;
    assessment: string;
    plan: string;
    nextFollowUpDate: string;
    romMeasurements: RomMeasurement[];
    homeExercises: HomeExerciseItem[];
  } | null>(null);

  const clinicExportMeta = useMemo(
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

  const matchingLibraryExercises = useMemo(
    () => filterExercisesByBodyPartAndDomains(hepBodyPart, hepSelectedDomains),
    [hepBodyPart, hepSelectedDomains]
  );

  const toggleHepDomain = (domain: ExerciseDomain) => {
    setHepSelectedDomains((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  const handleAutoAddMatchingExercises = () => {
    if (matchingLibraryExercises.length === 0) {
      onNotify('err', 'No matching exercises for the selected body part and categories.');
      return;
    }
    const existingNames = new Set(homeExercises.map((e) => e.name.trim().toLowerCase()));
    const additions: HomeExerciseItem[] = matchingLibraryExercises
      .filter((item) => !existingNames.has(item.name.trim().toLowerCase()))
      .map((item) => ({
        name: item.name,
        bodyPart: item.bodyPart,
        category: item.category,
        chainType: item.chainType,
        sets: item.sets,
        reps: item.reps,
        holdSec: item.holdSec,
        frequency: item.frequency,
        precaution: item.precaution,
      }));
    if (additions.length === 0) {
      onNotify('ok', `All ${hepBodyPart} exercises for this selection are already added.`);
      return;
    }
    const remainingSlots = Math.max(0, 40 - homeExercises.length);
    if (remainingSlots === 0) {
      onNotify('err', 'Maximum 40 home exercises per clinical note reached.');
      return;
    }
    const toAdd = additions.slice(0, remainingSlots);
    setHomeExercises((prev) => [...prev, ...toAdd]);
    onNotify(
      'ok',
      `Added ${toAdd.length} ${hepBodyPart} exercise(s) automatically${
        hepSelectedDomains.length > 0 ? ` (${hepSelectedDomains.join(', ')})` : ''
      }.`
    );
  };

  const buildLiveDraftNote = (): ClinicalNoteRecord => ({
    id: editingNoteId || 'draft',
    patientId: activePatient?.id || '',
    patientCode: activePatient?.patientCode || 'OPD',
    patientName: activePatient?.fullName || 'Patient',
    visitDate,
    therapistName,
    painScore,
    subjective,
    objective,
    assessment,
    plan,
    nextFollowUpDate,
    romMeasurements,
    homeExercises,
    functionalStatus,
    patientEducation,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const handleExportNoteFormat = (note: ClinicalNoteRecord, fmt: ClinicalNoteExportFormat) => {
    exportClinicalNote(fmt, note, clinicExportMeta);
    setDraftExportOpen(false);
    setOpenExportNoteId(null);
    onNotify('ok', `Downloaded SOAP, ROM & HEP for ${note.patientName} as ${fmt.toUpperCase()}.`);
  };

  const resolvePatientPhoneForNote = (note: ClinicalNoteRecord): string => {
    const matched = patients.find((p) => p.id === note.patientId);
    return matched?.phone || activePatient?.phone || '';
  };

  const handleAiDraftSoap = async () => {
    const text = aiSoapInput.trim();
    if (text.length < 4) {
      onNotify('err', 'Please type or dictate brief session progress notes first.');
      return;
    }
    setAiSoapBusy(true);
    try {
      const suggestion = await aiDraftSoapNote(deskToken, text, {
        patientName: activePatient?.fullName || '',
        condition: activePatient?.primaryCondition || '',
        previousPainScore: activePatient?.painScore ?? painScore,
        isPostFracture: Boolean(activePatient?.isPostFracture),
        medicalFlags: activePatient?.medicalFlags || '',
        sessionCount: activePatient
          ? `${activePatient.completedSessions}/${activePatient.totalSessions}`
          : '',
      });
      setAiSoapUndo({
        painScore,
        subjective,
        objective,
        assessment,
        plan,
        nextFollowUpDate,
        romMeasurements,
        homeExercises,
      });
      setPainScore(suggestion.painScore);
      setSubjective(suggestion.subjective);
      setObjective(suggestion.objective);
      setAssessment(suggestion.assessment);
      setPlan(suggestion.plan);
      if (suggestion.recommendedFollowUpDays && suggestion.recommendedFollowUpDays > 0) {
        const dt = new Date();
        dt.setDate(dt.getDate() + Math.min(30, suggestion.recommendedFollowUpDays));
        setNextFollowUpDate(dt.toISOString().slice(0, 10));
      }
      if (Array.isArray(suggestion.romMeasurements) && suggestion.romMeasurements.length > 0) {
        setRomMeasurements(suggestion.romMeasurements);
      }
      if (Array.isArray(suggestion.homeExercises) && suggestion.homeExercises.length > 0) {
        setHomeExercises(suggestion.homeExercises);
      }
      onNotify('ok', 'AI drafted SOAP note, ROM & home exercises. Please review before saving.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'AI SOAP generator failed.');
    } finally {
      setAiSoapBusy(false);
    }
  };

  const handleToggleSoapVoice = () => {
    if (aiSoapListening) {
      aiSoapStopRef.current?.();
      aiSoapStopRef.current = null;
      setAiSoapListening(false);
      return;
    }
    const stop = startVoiceDictation({
      lang: 'en-IN',
      onResult: (t) => setAiSoapInput((prev) => (prev ? `${prev} ${t}` : t)),
      onEnd: () => {
        setAiSoapListening(false);
        aiSoapStopRef.current = null;
      },
      onError: (msg) => {
        onNotify('err', msg);
        setAiSoapListening(false);
        aiSoapStopRef.current = null;
      },
    });
    if (!stop) {
      onNotify('err', 'Voice dictation is not supported in this browser.');
      return;
    }
    aiSoapStopRef.current = stop;
    setAiSoapListening(true);
  };

  const patientNotes = useMemo(() => {
    const all = snapshot.clinicalNotes || [];
    if (!activePatient) return all;
    return all.filter((n) => n.patientId === activePatient.id);
  }, [snapshot.clinicalNotes, activePatient]);

  const handlePatientSwitch = (pid: string) => {
    onSelectPatientId(pid);
    const found = patients.find((p) => p.id === pid);
    if (found && !editingNoteId) setPainScore(found.painScore);
  };

  const resetNoteForm = () => {
    setEditingNoteId(null);
    setVisitDate(todayIso());
    setTherapistName(cms.clinicProfile.specialistName.en || 'Dr. Kamatchi Nalam');
    setPainScore(activePatient?.painScore || 5);
    setNextFollowUpDate('');
    setSubjective('');
    setObjective('');
    setAssessment('');
    setPlan('');
    setRomMeasurements([{ joint: 'Knee', motion: 'Flexion', measuredDeg: 100, targetDeg: 135 }]);
    setHomeExercises([]);
    setFunctionalStatus([]);
    setPatientEducation(createDefaultPatientEducation());
  };

  const handleStartEditNote = (note: ClinicalNoteRecord) => {
    setEditingNoteId(note.id);
    if (note.patientId) onSelectPatientId(note.patientId);
    setVisitDate(note.visitDate);
    setTherapistName(note.therapistName);
    setPainScore(note.painScore);
    setNextFollowUpDate(note.nextFollowUpDate || '');
    setSubjective(note.subjective || '');
    setObjective(note.objective || '');
    setAssessment(note.assessment || '');
    setPlan(note.plan || '');
    setRomMeasurements(note.romMeasurements.map((r) => ({ ...r })));
    setHomeExercises(note.homeExercises.map((h) => ({ ...h })));
    setFunctionalStatus(
      Array.isArray(note.functionalStatus) ? note.functionalStatus.map((f) => ({ ...f })) : []
    );
    setPatientEducation(
      note.patientEducation
        ? {
            ...createDefaultPatientEducation(),
            ...note.patientEducation,
            selectedPillars: Array.isArray(note.patientEducation.selectedPillars)
              ? [...note.patientEducation.selectedPillars]
              : [],
          }
        : createDefaultPatientEducation()
    );
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSaveNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePatient && !editingNoteId) {
      onNotify('err', 'Register a patient first before creating a clinical note.');
      return;
    }
    setSaving(true);
    try {
      const url = editingNoteId
        ? `/api/desk/clinical-notes/${editingNoteId}`
        : '/api/desk/clinical-notes';
      const method = editingNoteId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          patientId: activePatient?.id,
          patientName: activePatient?.fullName,
          visitDate,
          therapistName,
          painScore,
          subjective,
          objective,
          assessment,
          plan,
          nextFollowUpDate,
          romMeasurements,
          homeExercises,
          functionalStatus,
          patientEducation,
        }),
      });
      const data = (await res.json()) as ClinicalNoteRecord & { error?: string };
      if (!res.ok) {
        onNotify('err', data.error || 'Could not save clinical note.');
        return;
      }

      let updatedPatient: RegisteredPatient | undefined;
      const nextSnap: DeskStoreSnapshot = {
        ...snapshot,
        clinicalNotes: editingNoteId
          ? (snapshot.clinicalNotes || []).map((n) => (n.id === editingNoteId ? data : n))
          : [data, ...(snapshot.clinicalNotes || [])],
        patients: snapshot.patients.map((p) => {
          if (p.id === data.patientId) {
            updatedPatient = { ...p, painScore: data.painScore, lastVisitDate: data.visitDate };
            return updatedPatient;
          }
          return p;
        }),
      };
      setSnapshot(nextSnap);
      writeLocalDeskBackup(nextSnap);
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertClinicalNote(data).catch(() => undefined);
        if (updatedPatient) {
          void cloudUpsertPatient(updatedPatient).catch(() => undefined);
        }
      }
      onNotify(
        'ok',
        editingNoteId
          ? `Updated clinical SOAP note for ${data.patientName}.`
          : `Saved clinical SOAP note & ROM record for ${data.patientName}.`
      );
      resetNoteForm();
    } catch {
      onNotify('err', 'Network error saving clinical assessment.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async () => {
    if (!confirmDeleteNote) return;
    try {
      const targetId = confirmDeleteNote.id;
      recordDeletedIds('clinicalNotes', [targetId]);
      const res = await fetch(`/api/desk/clinical-notes/${targetId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${deskToken}` },
      });
      if (res.ok || res.status === 404) {
        const nextSnap: DeskStoreSnapshot = {
          ...snapshot,
          clinicalNotes: (snapshot.clinicalNotes || []).filter((n) => n.id !== targetId),
        };
        setSnapshot(nextSnap);
        writeLocalDeskBackup(nextSnap);
        if (canSyncWithFirestore(isAdmin)) {
          await cloudDeleteClinicalNote(targetId).catch(() => undefined);
        }
        if (editingNoteId === targetId) {
          resetNoteForm();
        }
        onNotify('ok', 'Clinical note permanently deleted.');
      } else {
        onNotify('err', 'Could not delete clinical note.');
      }
    } catch {
      onNotify('err', 'Could not delete clinical note.');
    } finally {
      setConfirmDeleteNote(null);
    }
  };

  if (patients.length === 0) {
    return (
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-10 text-center space-y-2">
        <ClipboardPlus className="w-8 h-8 text-[#5B21B6] mx-auto" />
        <h2 className="font-display text-lg font-bold text-[#23084E]">
          No Registered Patients Yet
        </h2>
        <p className="text-xs text-[#4D3F68] max-w-md mx-auto">
          Register a patient in <strong>Patient Registration</strong> first to record SOAP progress notes, goniometer joint ROM angles, and printable Home Exercise Programs.
        </p>
      </div>
    );
  }

  return (
    <div ref={formTopRef} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: SOAP Note, Goniometer ROM & HEP Builder */}
      <div className="xl:col-span-6 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#23084E]">
              {editingNoteId ? 'Edit Clinical SOAP Note & Rehab Plan' : 'SOAP Assessment, ROM & Home Exercise Builder'}
            </h2>
            <p className="text-xs text-[#4D3F68]">
              Track clinical recovery milestones and issue printable home rehab sheets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <a
              href={buildClinicalNoteWhatsAppUrl(
                activePatient?.phone || '',
                buildLiveDraftNote(),
                clinicExportMeta
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              title="Share current SOAP, ROM & Home Exercises on WhatsApp"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <div className="relative">
              <button
                type="button"
                onClick={() => setDraftExportOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] border border-[#D5C7F2] text-[#23084E] text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                Download
              </button>
              {draftExportOpen && (
                <div className="absolute right-0 mt-1.5 z-30 w-44 rounded-xl bg-white border border-[#E5DDF5] shadow-xl p-1.5 grid grid-cols-1 gap-0.5">
                  {CLINICAL_NOTE_EXPORT_FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => handleExportNoteFormat(buildLiveDraftNote(), f.id)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF8FF] text-xs font-semibold text-[#23084E] flex items-center justify-between"
                    >
                      <span>{f.label}</span>
                      <span className="font-mono text-[10px] text-[#5B21B6]">{f.ext}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {editingNoteId && (
              <button
                type="button"
                onClick={resetNoteForm}
                className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold shrink-0"
              >
                Cancel Edit
              </button>
            )}
          </div>
        </div>

        {/* AI SOAP Auto-Fill Bar */}
        <div className="mb-4 rounded-2xl bg-gradient-to-br from-[#FAF8FF] via-violet-50/80 to-white border border-[#5B21B6]/20 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#23084E] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#5B21B6]" />
              AI SOAP &amp; Exercise Auto-Fill
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {aiSoapUndo && (
                <button
                  type="button"
                  onClick={() => {
                    setPainScore(aiSoapUndo.painScore);
                    setSubjective(aiSoapUndo.subjective);
                    setObjective(aiSoapUndo.objective);
                    setAssessment(aiSoapUndo.assessment);
                    setPlan(aiSoapUndo.plan);
                    setNextFollowUpDate(aiSoapUndo.nextFollowUpDate);
                    setRomMeasurements(aiSoapUndo.romMeasurements);
                    setHomeExercises(aiSoapUndo.homeExercises);
                    setAiSoapUndo(null);
                    onNotify('ok', 'Reverted last AI SOAP draft.');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] text-[#23084E] text-[11px] font-bold"
                >
                  <Undo2 className="w-3 h-3" />
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleSoapVoice}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                  aiSoapListening
                    ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                    : 'bg-white text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                }`}
              >
                {aiSoapListening ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                {aiSoapListening ? 'Stop' : 'Voice'}
              </button>
              <button
                type="button"
                onClick={() => void handleAiDraftSoap()}
                disabled={aiSoapBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-bold disabled:opacity-60"
              >
                {aiSoapBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3" />}
                Generate SOAP &amp; HEP
              </button>
            </div>
          </div>
          <textarea
            rows={2}
            value={aiSoapInput}
            onChange={(e) => setAiSoapInput(e.target.value)}
            placeholder='Example: "Session 4 shoulder pain down to 4/10, abduction 115 deg, did IFT + mobilization + pendulum, review in 3 days"'
            className="w-full px-3 py-2 text-xs bg-white border border-[#E5DDF5] rounded-xl text-[#23084E] focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/25"
          />
        </div>

        <form onSubmit={(e) => void handleSaveNote(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Active Patient Chart
              </label>
              <select
                value={activePatient?.id || ''}
                onChange={(e) => handlePatientSwitch(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-medium bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              >
                {patients.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.patientCode} · {pt.fullName} ({pt.primaryCondition || 'Ortho Rehab'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Assessment Date
              </label>
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Next Follow-Up Due Date
              </label>
              <input
                type="date"
                value={nextFollowUpDate}
                onChange={(e) => setNextFollowUpDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#23084E] mb-1">
                Physiotherapist
              </label>
              <input
                type="text"
                value={therapistName}
                onChange={(e) => setTherapistName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-[#23084E]">Visit VAS Pain Score</span>
                <span className="font-mono font-bold text-[#5B21B6]">{painScore} / 10</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={painScore}
                onChange={(e) => setPainScore(Number(e.target.value))}
                className="w-full accent-[#5B21B6]"
              />
            </div>
          </div>

          {/* SOAP Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#5B21B6] uppercase mb-1">
                S · Subjective (Symptoms)
              </label>
              <textarea
                rows={2}
                value={subjective}
                onChange={(e) => setSubjective(e.target.value)}
                placeholder="Morning stiffness reduced, mild soreness on stairs..."
                className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#5B21B6] uppercase mb-1">
                O · Objective (Findings / Palpation)
              </label>
              <textarea
                rows={2}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Swelling resolved, gait symmetry improved, MMT 4/5..."
                className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#5B21B6] uppercase mb-1">
                A · Assessment (Recovery Stage)
              </label>
              <textarea
                rows={2}
                value={assessment}
                onChange={(e) => setAssessment(e.target.value)}
                placeholder="Phase 2 remodeling progressing well; tolerating closed-chain load."
                className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#5B21B6] uppercase mb-1">
                P · Plan (Next Session Focus)
              </label>
              <textarea
                rows={2}
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                placeholder="Joint mobilization Grade III + progressive resistance loading."
                className="w-full px-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-none"
              />
            </div>
          </div>

          {/* Goniometer ROM Tracker */}
          <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#23084E]">
                <Ruler className="w-3.5 h-3.5 text-[#5B21B6]" />
                <span>Joint Goniometer ROM (°)</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {ROM_PRESETS.map((preset) => (
                  <button
                    key={`${preset.joint}-${preset.motion}`}
                    type="button"
                    onClick={() => setRomMeasurements((prev) => [...prev, { ...preset }])}
                    className="px-2 py-1 rounded-md bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-semibold text-[#5B21B6]"
                  >
                    + {preset.joint}
                  </button>
                ))}
              </div>
            </div>

            {romMeasurements.map((rom, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                <input
                  type="text"
                  placeholder="Joint"
                  value={rom.joint}
                  onChange={(e) =>
                    setRomMeasurements((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, joint: e.target.value } : r))
                    )
                  }
                  className="col-span-4 px-2 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Motion"
                  value={rom.motion}
                  onChange={(e) =>
                    setRomMeasurements((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, motion: e.target.value } : r))
                    )
                  }
                  className="col-span-3 px-2 py-1.5 text-xs bg-white border border-[#E5DDF5] rounded-lg"
                />
                <input
                  type="number"
                  title="Measured Degrees"
                  value={rom.measuredDeg}
                  onChange={(e) =>
                    setRomMeasurements((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, measuredDeg: Number(e.target.value) || 0 } : r
                      )
                    )
                  }
                  className="col-span-2 px-1.5 py-1.5 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg text-center"
                />
                <input
                  type="number"
                  title="Target Degrees"
                  value={rom.targetDeg}
                  onChange={(e) =>
                    setRomMeasurements((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, targetDeg: Number(e.target.value) || 90 } : r
                      )
                    )
                  }
                  className="col-span-2 px-1.5 py-1.5 text-xs font-mono bg-white border border-[#E5DDF5] rounded-lg text-center"
                />
                <button
                  type="button"
                  onClick={() =>
                    setRomMeasurements((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="col-span-1 flex justify-center text-red-600"
                  aria-label="Remove ROM row"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Home Exercise Prescription Builder */}
          <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#23084E]">
                <Dumbbell className="w-3.5 h-3.5 text-[#5B21B6]" />
                <span>Home Exercise Program (HEP) · {homeExercises.length}/40</span>
              </div>
              <div className="flex items-center gap-2">
                {homeExercises.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHomeExercises([])}
                    className="text-[11px] font-semibold text-red-700 hover:underline"
                  >
                    Clear All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setHomeExercises((prev) =>
                      prev.length >= 40
                        ? prev
                        : [
                            ...prev,
                            {
                              name: 'Custom Guided Exercise',
                              bodyPart: hepBodyPart,
                              category: hepSelectedDomains[0] || 'Mobility',
                              chainType: 'N/A',
                              sets: 3,
                              reps: 10,
                              holdSec: 5,
                              frequency: 'Twice Daily',
                              precaution: '',
                            },
                          ]
                    )
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B21B6]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Custom Exercise
                </button>
              </div>
            </div>

            {/* Automatic Body-Part-Wise Exercise Selector */}
            <div className="rounded-xl bg-white border border-[#D5C7F2] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <label className="text-[11px] font-bold text-[#23084E] whitespace-nowrap">
                    Body Part:
                  </label>
                  <select
                    value={hepBodyPart}
                    onChange={(e) => setHepBodyPart(e.target.value as ExerciseBodyPart)}
                    className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg focus:outline-none focus:border-[#5B21B6]"
                  >
                    {BODY_PART_OPTIONS.map((part) => (
                      <option key={part} value={part}>
                        {part}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleAutoAddMatchingExercises}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-bold shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto-Add ({matchingLibraryExercises.length}) Exercises
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#4D3F68]">
                  <span>Exercise Type / Domain (pick one or more, or leave blank for all):</span>
                  {hepSelectedDomains.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHepSelectedDomains([])}
                      className="text-[#5B21B6] hover:underline"
                    >
                      Show All Domains
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {EXERCISE_DOMAIN_OPTIONS.map((domain) => {
                    const active = hepSelectedDomains.includes(domain);
                    return (
                      <button
                        key={domain}
                        type="button"
                        onClick={() => toggleHepDomain(domain)}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors ${
                          active
                            ? 'bg-[#23084E] text-white border-[#23084E]'
                            : 'bg-[#FAF8FF] text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
                        }`}
                      >
                        {domain}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Matching Exercises Quick Add */}
              <div className="pt-1.5 border-t border-[#F3EEFC]">
                <div className="text-[10px] font-semibold text-[#4D3F68] mb-1">
                  Quick-add individual {hepBodyPart} exercise:
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                  {matchingLibraryExercises.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() =>
                        setHomeExercises((prev) =>
                          prev.length >= 40
                            ? prev
                            : [
                                ...prev,
                                {
                                  name: ex.name,
                                  bodyPart: ex.bodyPart,
                                  category: ex.category,
                                  chainType: ex.chainType,
                                  sets: ex.sets,
                                  reps: ex.reps,
                                  holdSec: ex.holdSec,
                                  frequency: ex.frequency,
                                  precaution: ex.precaution,
                                },
                              ]
                        )
                      }
                      className="px-2 py-1 rounded-md bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-semibold text-[#23084E]"
                    >
                      + {ex.name}{' '}
                      <span className="text-[#5B21B6] font-normal">({ex.category})</span>
                    </button>
                  ))}
                  {matchingLibraryExercises.length === 0 && (
                    <span className="text-[11px] text-[#4D3F68] italic">
                      No preset matches for this combination — click Show All Domains or Custom Exercise.
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Classic Quick Presets */}
            <div className="flex flex-wrap gap-1.5">
              {HEP_PRESETS.map((ex) => (
                <button
                  key={ex.name}
                  type="button"
                  onClick={() =>
                    setHomeExercises((prev) => (prev.length >= 40 ? prev : [...prev, { ...ex }]))
                  }
                  className="px-2 py-1 rounded-md bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-semibold text-[#23084E]"
                >
                  + {ex.name}
                </button>
              ))}
            </div>

            {homeExercises.map((ex, idx) => (
              <div key={idx} className="bg-white border border-[#E5DDF5] rounded-lg p-2.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={ex.name}
                    onChange={(e) =>
                      setHomeExercises((prev) =>
                        prev.map((h, i) => (i === idx ? { ...h, name: e.target.value } : h))
                      )
                    }
                    className="flex-1 px-2 py-1 text-xs font-semibold bg-[#FAF8FF] border border-[#E5DDF5] rounded-md"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setHomeExercises((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-red-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {(ex.bodyPart || ex.category || (ex.chainType && ex.chainType !== 'N/A')) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    {ex.bodyPart && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F3EEFC] text-[#23084E] font-semibold">
                        {ex.bodyPart}
                      </span>
                    )}
                    {ex.category && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-semibold">
                        {ex.category}
                      </span>
                    )}
                    {ex.chainType && ex.chainType !== 'N/A' && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-mono font-bold">
                        {ex.chainType}
                      </span>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                  <input
                    type="number"
                    min={1}
                    value={ex.sets}
                    onChange={(e) =>
                      setHomeExercises((prev) =>
                        prev.map((h, i) =>
                          i === idx ? { ...h, sets: Number(e.target.value) || 1 } : h
                        )
                      )
                    }
                    placeholder="Sets"
                    className="px-2 py-1 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-md"
                  />
                  <input
                    type="number"
                    min={1}
                    value={ex.reps}
                    onChange={(e) =>
                      setHomeExercises((prev) =>
                        prev.map((h, i) =>
                          i === idx ? { ...h, reps: Number(e.target.value) || 1 } : h
                        )
                      )
                    }
                    placeholder="Reps"
                    className="px-2 py-1 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-md"
                  />
                  <input
                    type="number"
                    min={0}
                    value={ex.holdSec}
                    onChange={(e) =>
                      setHomeExercises((prev) =>
                        prev.map((h, i) =>
                          i === idx ? { ...h, holdSec: Number(e.target.value) || 0 } : h
                        )
                      )
                    }
                    placeholder="Hold(s)"
                    className="px-2 py-1 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-md"
                  />
                  <input
                    type="text"
                    value={ex.frequency}
                    onChange={(e) =>
                      setHomeExercises((prev) =>
                        prev.map((h, i) =>
                          i === idx ? { ...h, frequency: e.target.value } : h
                        )
                      )
                    }
                    placeholder="Freq"
                    className="px-2 py-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-md"
                  />
                </div>
                <input
                  type="text"
                  value={ex.precaution || ''}
                  onChange={(e) =>
                    setHomeExercises((prev) =>
                      prev.map((h, i) =>
                        i === idx ? { ...h, precaution: e.target.value } : h
                      )
                    )
                  }
                  placeholder="Guidance / Precaution (optional)"
                  className="w-full px-2 py-1 text-[11px] bg-[#FAF8FF] border border-[#E5DDF5] rounded-md"
                />
              </div>
            ))}
          </div>

          <ClinicalNotesExtrasPanel
            functionalStatus={functionalStatus}
            onChangeFunctionalStatus={setFunctionalStatus}
            patientEducation={patientEducation}
            onChangePatientEducation={setPatientEducation}
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white text-sm font-semibold shadow-sm min-h-[44px] disabled:opacity-50"
          >
            {saving
              ? 'Saving Clinical Chart...'
              : editingNoteId
                ? 'Update SOAP Progress & Rehab Plan'
                : 'Save SOAP Progress & Rehab Plan'}
          </button>
        </form>
      </div>

      {/* Right: Patient Clinical Progress & ROM Timeline */}
      <div className="xl:col-span-6 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#23084E]">
              {activePatient ? `${activePatient.fullName} · Clinical Timeline` : 'Clinical History'}
            </h2>
            {activePatient && (
              <p className="text-xs text-[#4D3F68]">
                {activePatient.patientCode} · {activePatient.completedSessions}/
                {activePatient.totalSessions} Sessions · Latest Pain VAS: {activePatient.painScore}
                /10
              </p>
            )}
          </div>
          {activePatient && onBookFollowUp && (
            <button
              type="button"
              onClick={() => onBookFollowUp(activePatient)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F3EEFC] text-[#5B21B6] text-xs font-semibold"
            >
              <Calendar className="w-3.5 h-3.5" />
              Schedule Follow-Up
            </button>
          )}
        </div>

        {/* Pain Trend Bar Strip */}
        {patientNotes.length > 0 && (
          <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#23084E] mb-2">
              <Activity className="w-3.5 h-3.5 text-[#5B21B6]" />
              <span>VAS Pain Trajectory (Recent Assessments)</span>
            </div>
            <div className="flex items-end gap-2 h-16">
              {patientNotes
                .slice(0, 8)
                .reverse()
                .map((n) => {
                  const pct = Math.max(12, n.painScore * 10);
                  return (
                    <div key={n.id} className="flex-1 flex flex-col items-center gap-1">
                      <span className="font-mono text-[10px] font-bold text-[#23084E]">
                        {n.painScore}
                      </span>
                      <div className="w-full bg-white border border-[#E5DDF5] rounded-t-md h-10 flex items-end overflow-hidden">
                        <div
                          className={`w-full ${
                            n.painScore >= 7
                              ? 'bg-red-500'
                              : n.painScore >= 4
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[9px] text-[#4D3F68]">
                        {n.visitDate.slice(5)}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {patientNotes.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5]">
            No SOAP notes or goniometer measurements recorded for this patient yet.
          </div>
        ) : (
          <div className="space-y-3 max-h-[760px] overflow-y-auto pr-1">
            {patientNotes.map((note) => (
              <div
                key={note.id}
                className="border border-[#E5DDF5] rounded-xl p-4 bg-[#FAF8FF]/60 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#23084E]">{note.visitDate}</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#F3EEFC] text-[#5B21B6] font-semibold">
                      Pain {note.painScore}/10
                    </span>
                    {note.nextFollowUpDate && (
                      <span className="font-mono text-[11px] text-emerald-700 font-semibold">
                        Recall: {note.nextFollowUpDate}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={buildClinicalNoteWhatsAppUrl(
                        resolvePatientPhoneForNote(note),
                        note,
                        clinicExportMeta
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenExportNoteId((prev) => (prev === note.id ? null : note.id))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] text-[#23084E] font-semibold hover:border-[#5B21B6]"
                      >
                        <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                        Download
                      </button>
                      {openExportNoteId === note.id && (
                        <div className="absolute right-0 mt-1 z-30 w-40 rounded-xl bg-white border border-[#E5DDF5] shadow-xl p-1 grid grid-cols-1 gap-0.5">
                          {CLINICAL_NOTE_EXPORT_FORMATS.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => handleExportNoteFormat(note, f.id)}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAF8FF] text-xs font-semibold text-[#23084E] flex items-center justify-between"
                            >
                              <span>{f.label}</span>
                              <span className="font-mono text-[10px] text-[#5B21B6]">{f.ext}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStartEditNote(note)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] font-semibold"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintableNote(note)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] text-[#23084E] font-semibold hover:border-[#5B21B6]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#5B21B6]" />
                      Print Rehab Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteNote(note)}
                      className="p-1.5 text-red-700 hover:bg-red-50 rounded-lg"
                      aria-label="Delete clinical note"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {note.subjective && (
                  <div>
                    <strong className="text-[#23084E]">S:</strong>{' '}
                    <span className="text-[#4D3F68]">{note.subjective}</span>
                  </div>
                )}
                {note.objective && (
                  <div>
                    <strong className="text-[#23084E]">O:</strong>{' '}
                    <span className="text-[#4D3F68]">{note.objective}</span>
                  </div>
                )}
                {note.assessment && (
                  <div>
                    <strong className="text-[#23084E]">A:</strong>{' '}
                    <span className="text-[#4D3F68]">{note.assessment}</span>
                  </div>
                )}
                {note.plan && (
                  <div>
                    <strong className="text-[#23084E]">P:</strong>{' '}
                    <span className="text-[#4D3F68]">{note.plan}</span>
                  </div>
                )}

                {note.romMeasurements.length > 0 && (
                  <div className="pt-2 border-t border-[#E5DDF5] space-y-1.5">
                    {note.romMeasurements.map((r, i) => {
                      const pct = Math.min(
                        100,
                        Math.round((r.measuredDeg / Math.max(1, r.targetDeg)) * 100)
                      );
                      return (
                        <div key={i} className="space-y-0.5">
                          <div className="flex justify-between text-[11px]">
                            <span className="font-semibold text-[#23084E]">
                              {r.joint} {r.motion}
                            </span>
                            <span className="font-mono text-[#5B21B6]">
                              {r.measuredDeg}° / {r.targetDeg}° ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 bg-white rounded-full overflow-hidden border border-[#E5DDF5]">
                            <div
                              className="h-full bg-[#5B21B6]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {note.homeExercises.length > 0 && (
                  <div className="pt-2 border-t border-[#E5DDF5]">
                    <div className="font-semibold text-[#23084E] mb-1">
                      Prescribed Home Exercises ({note.homeExercises.length})
                    </div>
                    <ul className="space-y-1 text-[11px] text-[#4D3F68]">
                      {note.homeExercises.map((ex, i) => (
                        <li key={i}>
                          • <strong>{ex.name}</strong> — {ex.sets} sets × {ex.reps} reps
                          {ex.holdSec > 0 ? ` (${ex.holdSec}s hold)` : ''} · {ex.frequency}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {note.functionalStatus && note.functionalStatus.length > 0 && (
                  <div className="pt-2 border-t border-[#E5DDF5] space-y-1.5">
                    <div className="font-semibold text-[#23084E]">
                      Functional Status Scales ({note.functionalStatus.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {note.functionalStatus.map((fs) => (
                        <span
                          key={fs.id}
                          title={fs.interpretationText}
                          className="px-2 py-1 rounded-lg bg-white border border-[#D5C7F2] text-[11px] text-[#23084E]"
                        >
                          <strong>{fs.scaleName.split(' — ')[0]}:</strong> {fs.displayText} ·{' '}
                          <span className="text-[#5B21B6] font-semibold">
                            {fs.interpretationLabel}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {note.patientEducation &&
                  (note.patientEducation.patientGoals ||
                    note.patientEducation.homeErgonomicsNote ||
                    (note.patientEducation.selectedPillars || []).length > 0) && (
                    <div className="pt-2 border-t border-[#E5DDF5] space-y-1 text-[11px] text-[#4D3F68]">
                      <div className="font-semibold text-[#23084E]">
                        Patient Education · {note.patientEducation.rehabStage}
                      </div>
                      {note.patientEducation.patientGoals && (
                        <div>
                          <strong>Goals:</strong> {note.patientEducation.patientGoals}
                        </div>
                      )}
                      {note.patientEducation.homeErgonomicsNote && (
                        <div>
                          <strong>Prevention/Ergonomics:</strong>{' '}
                          {note.patientEducation.homeErgonomicsNote}
                        </div>
                      )}
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Printable Patient Clinical Summary & Exercise Prescription Modal */}
      {printableNote && (
        <div className="printable-modal fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-2xl w-full space-y-3 my-auto">
            <div className="printable-clinic-report printable-single-page bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden shadow-xl">
              <div className="bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white px-6 py-5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold text-purple-200 uppercase tracking-wider">
                    Physiotherapy Clinical Summary &amp; Home Exercise Plan
                  </div>
                  <h3 className="font-display text-xl font-bold">
                    {cms.clinicProfile.brandName.en}
                  </h3>
                  <div className="text-xs text-purple-100">{printableNote.therapistName}</div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div>{printableNote.visitDate}</div>
                  <div className="font-bold text-sm">{printableNote.patientCode}</div>
                </div>
              </div>

              <div className="p-6 space-y-4 text-xs">
                <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-4 flex flex-wrap justify-between gap-3">
                  <div>
                    <div className="text-[#4D3F68]">Patient Name</div>
                    <div className="font-bold text-sm text-[#23084E]">
                      {printableNote.patientName}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#4D3F68]">Pain Intensity (VAS)</div>
                    <div className="font-mono font-bold text-sm text-[#5B21B6]">
                      {printableNote.painScore} / 10
                    </div>
                  </div>
                  {printableNote.nextFollowUpDate && (
                    <div>
                      <div className="text-[#4D3F68]">Next Clinic Review</div>
                      <div className="font-mono font-bold text-sm text-emerald-700">
                        {printableNote.nextFollowUpDate}
                      </div>
                    </div>
                  )}
                </div>

                {(printableNote.assessment || printableNote.plan) && (
                  <div className="space-y-1.5">
                    {printableNote.assessment && (
                      <div>
                        <strong className="text-[#23084E]">Clinical Assessment: </strong>
                        <span className="text-[#4D3F68]">{printableNote.assessment}</span>
                      </div>
                    )}
                    {printableNote.plan && (
                      <div>
                        <strong className="text-[#23084E]">Rehabilitation Plan: </strong>
                        <span className="text-[#4D3F68]">{printableNote.plan}</span>
                      </div>
                    )}
                  </div>
                )}

                {printableNote.romMeasurements.length > 0 && (
                  <div>
                    <div className="font-bold text-[#23084E] mb-1.5">
                      Measured Joint Mobility (Goniometer)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {printableNote.romMeasurements.map((r, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] flex justify-between"
                        >
                          <span className="font-semibold text-[#170F26]">
                            {r.joint} {r.motion}
                          </span>
                          <span className="font-mono font-bold text-[#5B21B6]">
                            {r.measuredDeg}° / {r.targetDeg}°
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {printableNote.homeExercises.length > 0 && (
                  <div>
                    <div className="font-bold text-[#23084E] mb-2">
                      Daily Home Exercise Prescription
                    </div>
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#E5DDF5] text-[#4D3F68]">
                          <th className="py-1.5">Exercise</th>
                          <th className="py-1.5">Dosage</th>
                          <th className="py-1.5">Frequency</th>
                          <th className="py-1.5">Guidance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {printableNote.homeExercises.map((ex, idx) => (
                          <tr key={idx} className="border-b border-[#F3EEFC]">
                            <td className="py-2 font-semibold text-[#23084E]">{ex.name}</td>
                            <td className="py-2 font-mono">
                              {ex.sets}×{ex.reps}
                              {ex.holdSec > 0 ? ` (${ex.holdSec}s)` : ''}
                            </td>
                            <td className="py-2">{ex.frequency}</td>
                            <td className="py-2 text-[#4D3F68]">{ex.precaution || 'Gentle ROM'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {printableNote.functionalStatus && printableNote.functionalStatus.length > 0 && (
                  <div>
                    <div className="font-bold text-[#23084E] mb-1.5">
                      Functional Status &amp; Outcome Scale Scores
                    </div>
                    <div className="space-y-1.5">
                      {printableNote.functionalStatus.map((fs) => (
                        <div
                          key={fs.id}
                          className="p-2.5 rounded-lg border border-[#E5DDF5] bg-[#FAF8FF] text-[11px]"
                        >
                          <div className="flex justify-between gap-2 font-bold text-[#23084E]">
                            <span>{fs.scaleName}</span>
                            <span className="font-mono text-[#5B21B6]">
                              {fs.displayText} · {fs.interpretationLabel}
                            </span>
                          </div>
                          <div className="text-[#4D3F68] mt-0.5">{fs.interpretationText}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {printableNote.patientEducation && (
                  <div className="space-y-1.5 border-t border-[#E5DDF5] pt-3">
                    <div className="font-bold text-[#23084E]">
                      Patient Education &amp; General Exercise Guidelines (
                      {printableNote.patientEducation.rehabStage})
                    </div>
                    {printableNote.patientEducation.patientGoals && (
                      <div className="text-[11px] text-[#4D3F68]">
                        <strong className="text-[#23084E]">Goals: </strong>
                        {printableNote.patientEducation.patientGoals}
                      </div>
                    )}
                    {printableNote.patientEducation.impairmentBaseline && (
                      <div className="text-[11px] text-[#4D3F68]">
                        <strong className="text-[#23084E]">Baseline Impairments: </strong>
                        {printableNote.patientEducation.impairmentBaseline}
                      </div>
                    )}
                    {printableNote.patientEducation.homeErgonomicsNote && (
                      <div className="text-[11px] text-[#4D3F68]">
                        <strong className="text-[#23084E]">Prevention &amp; Ergonomics: </strong>
                        {printableNote.patientEducation.homeErgonomicsNote}
                      </div>
                    )}
                    {PATIENT_EDUCATION_PILLARS.filter((p) =>
                      (printableNote.patientEducation?.selectedPillars || []).includes(p.key)
                    ).map((p) => (
                      <div key={p.key} className="text-[10.5px] text-[#4D3F68] leading-snug">
                        <strong className="text-[#23084E]">{p.title}: </strong>
                        {p.body}
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-dashed border-[#D5C7F2] flex justify-between text-[11px] text-[#4D3F68]">
                  <span>{cms.clinicProfile.locationValue.en}</span>
                  <span className="font-mono">{cms.clinicProfile.phoneValue}</span>
                </div>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {CLINICAL_NOTE_EXPORT_FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleExportNoteFormat(printableNote, f.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-[11px] font-semibold"
                  >
                    <Download className="w-3 h-3 text-[#5B21B6]" />
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={buildClinicalNoteWhatsAppUrl(
                    resolvePatientPhoneForNote(printableNote),
                    printableNote,
                    clinicExportMeta
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Share WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => setPrintableNote(null)}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white text-[#23084E] text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5" />
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Sheet
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* In-App Delete Clinical Note Confirmation Modal */}
      {confirmDeleteNote && (
        <div className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[#23084E]">
                  Delete Clinical SOAP Note?
                </h4>
                <p className="text-xs text-[#4D3F68] mt-1">
                  Remove the SOAP &amp; ROM note dated{' '}
                  <strong className="font-mono">{confirmDeleteNote.visitDate}</strong> for{' '}
                  <strong>{confirmDeleteNote.patientName}</strong>?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteNote(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteNote()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
