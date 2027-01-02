import { ChangeEvent, Dispatch, FormEvent, SetStateAction, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileEdit,
  FileText,
  FileUp,
  Loader2,
  Mail,
  MessageCircle,
  Mic,
  MicOff,
  Plus,
  Printer,
  Search,
  Share2,
  Sparkles,
  Stethoscope,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import { ClinicCmsConfig, DEFAULT_CMS_CONFIG } from '../data/defaultCmsConfig';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  canSyncWithFirestore,
  cloudDeleteAssessment,
  cloudUpsertAssessment,
  recordDeletedIds,
  writeLocalDeskBackup,
} from '../lib/clinicFirestoreSync';
import {
  ALL_ASSESSMENT_SECTIONS,
  ASSESSMENT_SECTION_META,
  AssessmentSectionKey,
  buildAssessmentPlainText,
  ClinicHeaderMeta,
  exportAllInitialAssessments,
  exportInitialAssessment,
  InitialAssessmentExportFormat,
} from '../lib/initialAssessmentExport';
import {
  DeskStoreSnapshot,
  InitialAssessmentPdfDoc,
  InitialAssessmentRecord,
  RegisteredPatient,
} from '../types/clinicDesk';
import { aiDraftInitialAssessment, startVoiceDictation } from '../lib/clinicAiClient';
import {
  emptyPainDiagram,
  normalizePainDiagram,
  PainDiagramVasPanel,
} from './PainDiagramVasPanel';
import {
  emptyPostureAnalysis,
  normalizePostureAnalysis,
  PostureAnalysisPanel,
} from './PostureAnalysisPanel';
import {
  emptyPalpationDiagrams,
  emptyStructuredExam,
  INTENSITY_DESCRIPTION_OPTIONS,
  LocalInspectionStructuredSection,
  MyotomeAndStructuredExamPanel,
  normalizePalpationDiagrams,
  normalizeStructuredExam,
  PalpationTriggerDiagramsPanel,
} from './AssessmentPalpationAndExam';

interface ClinicInitialAssessmentTabProps {
  cms: ClinicCmsConfig;
  deskToken: string;
  snapshot: DeskStoreSnapshot;
  setSnapshot: Dispatch<SetStateAction<DeskStoreSnapshot>>;
  selectedPatientId: string;
  onSelectPatientId: (id: string) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
  onJumpToBilling?: (pt: RegisteredPatient) => void;
  onJumpToClinical?: (pt: RegisteredPatient) => void;
}

const LOCAL_INSPECTION_OPTIONS = [
  'Pressure Sore',
  'Bony Prominence',
  'Skin Disease',
  'Erythema',
  'Oedema',
  'Pitting',
  'Non-Pitting',
];

const PALPATION_OPTIONS = ['Myofascial Tightness', 'Muscle Spasm', 'Trigger Point'];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function nowDateTimeLabel(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createBlankDraft(
  patient: RegisteredPatient | null,
  defaultType: string,
  defaultConsultant: string
): Omit<InitialAssessmentRecord, 'id' | 'assessmentCode' | 'createdAt' | 'updatedAt'> {
  return {
    patientId: patient?.id || '',
    patientCode: patient?.patientCode || '',
    patientName: patient?.fullName || '',
    patientAge: patient?.age || 35,
    patientGender: patient?.gender || 'Female',
    patientPhone: patient?.phone || '',
    assessmentType: defaultType,
    ipOpNumber: '',
    wardBedNo: '',
    referredBy: patient?.referredBy || '',
    dateOfReference: todayIso(),
    provisionalDiagnosis: patient?.primaryCondition || '',
    vitals: {
      bp: '',
      hr: '',
      pulseRate: '',
      respiratoryRate: '',
      spo2: '',
      temp: '',
      weightKg: '',
      heightCm: '',
      bmi: '',
    },
    chiefComplaints: patient?.notes || '',
    consciousnessLevel: 'Conscious',
    traumaType: patient?.isPostFracture ? 'Traumatic' : 'Non-Traumatic',
    pastMedicalSurgicalHistory: patient?.medicalFlags || '',
    personalHistory: '',
    modeOfAmbulation: '',
    painHistory: {
      site: '',
      side: '',
      onset: '',
      duration: '',
      type: '',
      aggravatingFactors: '',
      relievingFactors: '',
      pattern: '',
      intensity: '',
      score: patient?.painScore || 5,
      painDiagram: emptyPainDiagram(),
    },
    sleepDisturbance: 'Absent',
    observation: '',
    generalInspection: '',
    posture: '',
    attitudeOfLimb: '',
    breathingPattern: '',
    localInspectionFlags: [],
    localInspectionDetails: [],
    localInspectionNotes: '',
    palpationFlags: [],
    palpationDiagrams: emptyPalpationDiagrams(),
    palpationNotes: '',
    examination: {
      movementExam: '',
      chestExpansion: '',
      musclePower: '',
      muscleTone: '',
      reflex: '',
      limbLength: '',
      girthMeasurement: '',
      lungAuscultation: '',
      functionalEvaluation: '',
      postureAnalysis: emptyPostureAnalysis(),
      structuredExam: emptyStructuredExam(),
    },
    investigation: '',
    postOpComplications: '',
    managementType: 'Curative Management',
    physiotherapyManagement: '',
    treatmentPlan: '',
    courseOfTreatment: '',
    prognosis: '',
    assessedBy: defaultConsultant,
    assessedDateTime: nowDateTimeLabel(),
    consultantPhysiotherapist: defaultConsultant,
    consultantDateTime: nowDateTimeLabel(),
    pdfDocument: null,
  };
}

export function ClinicInitialAssessmentTab({
  cms,
  deskToken,
  snapshot,
  setSnapshot,
  selectedPatientId,
  onSelectPatientId,
  onNotify,
  onJumpToBilling,
  onJumpToClinical,
}: ClinicInitialAssessmentTabProps) {
  const { isAdmin } = useFirebase();
  const assessmentTypes = useMemo(() => {
    const list = cms.deskPortal?.assessmentTypes;
    return Array.isArray(list) && list.length > 0
      ? list
      : DEFAULT_CMS_CONFIG.deskPortal.assessmentTypes || ['Inpatient Initial Assessment'];
  }, [cms.deskPortal?.assessmentTypes]);

  const defaultConsultant = cms.clinicProfile.specialistName.en || 'Dr. Kamatchi Nalam';
  const patients = snapshot.patients;
  const activePatient =
    patients.find((p) => p.id === selectedPatientId) || patients[0] || null;

  const [patientSearch, setPatientSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customAssessmentType, setCustomAssessmentType] = useState('');
  const [form, setForm] = useState(() =>
    createBlankDraft(activePatient, assessmentTypes[0], defaultConsultant)
  );
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [listFilter, setListFilter] = useState('');
  const [onlySelectedPatient, setOnlySelectedPatient] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [previewPdf, setPreviewPdf] = useState<InitialAssessmentPdfDoc | null>(null);
  const [printableAssessment, setPrintableAssessment] =
    useState<InitialAssessmentRecord | null>(null);
  const [selectedSections, setSelectedSections] = useState<AssessmentSectionKey[]>(
    ALL_ASSESSMENT_SECTIONS
  );
  const [customIntensityMode, setCustomIntensityMode] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<InitialAssessmentRecord | null>(null);

  const formTopRef = useRef<HTMLDivElement | null>(null);
  const [aiNotes, setAiNotes] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiListening, setAiListening] = useState(false);
  const [aiUndoSnapshot, setAiUndoSnapshot] = useState<typeof form | null>(null);
  const aiStopRef = useRef<(() => void) | null>(null);

  const handleAiFillAssessment = async () => {
    const text = aiNotes.trim();
    if (text.length < 5) {
      onNotify('err', 'Please type, paste, or dictate brief clinical findings first.');
      return;
    }
    setAiBusy(true);
    try {
      const suggestion = await aiDraftInitialAssessment(deskToken, text, {
        patientName: form.patientName,
        age: form.patientAge,
        gender: form.patientGender,
        assessmentType: form.assessmentType,
        primaryCondition: activePatient?.primaryCondition || '',
        isPostFracture: activePatient?.isPostFracture || false,
        medicalFlags: activePatient?.medicalFlags || '',
      });
      setAiUndoSnapshot(form);
      setForm((prev) => {
        const validMgmt =
          suggestion.managementType === 'Complication Preventive' ||
          suggestion.managementType === 'Curative Management' ||
          suggestion.managementType === 'Preventive & Curative'
            ? suggestion.managementType
            : prev.managementType;
        return {
          ...prev,
          provisionalDiagnosis: suggestion.provisionalDiagnosis || prev.provisionalDiagnosis,
          chiefComplaints: suggestion.chiefComplaints || prev.chiefComplaints,
          traumaType: suggestion.traumaType || prev.traumaType,
          pastMedicalSurgicalHistory:
            suggestion.pastMedicalSurgicalHistory || prev.pastMedicalSurgicalHistory,
          modeOfAmbulation: suggestion.modeOfAmbulation || prev.modeOfAmbulation,
          sleepDisturbance: suggestion.sleepDisturbance || prev.sleepDisturbance,
          painHistory: {
            ...prev.painHistory,
            ...(suggestion.painHistory || {}),
          },
          observation: suggestion.observation || prev.observation,
          generalInspection: suggestion.generalInspection || prev.generalInspection,
          posture: suggestion.posture || prev.posture,
          attitudeOfLimb: suggestion.attitudeOfLimb || prev.attitudeOfLimb,
          breathingPattern: suggestion.breathingPattern || prev.breathingPattern,
          localInspectionFlags:
            Array.isArray(suggestion.localInspectionFlags) &&
            suggestion.localInspectionFlags.length > 0
              ? suggestion.localInspectionFlags
              : prev.localInspectionFlags,
          localInspectionNotes: suggestion.localInspectionNotes || prev.localInspectionNotes,
          palpationFlags:
            Array.isArray(suggestion.palpationFlags) && suggestion.palpationFlags.length > 0
              ? suggestion.palpationFlags
              : prev.palpationFlags,
          palpationNotes: suggestion.palpationNotes || prev.palpationNotes,
          examination: {
            ...prev.examination,
            ...(suggestion.examination || {}),
          },
          investigation: suggestion.investigation || prev.investigation,
          managementType: validMgmt,
          physiotherapyManagement:
            suggestion.physiotherapyManagement || prev.physiotherapyManagement,
          treatmentPlan: suggestion.treatmentPlan || prev.treatmentPlan,
          courseOfTreatment: suggestion.courseOfTreatment || prev.courseOfTreatment,
          prognosis: suggestion.prognosis || prev.prognosis,
        };
      });
      onNotify(
        'ok',
        'AI drafted assessment fields. Please review every clinical value before saving.'
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'AI assessment fill failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleToggleAiVoice = () => {
    if (aiListening) {
      aiStopRef.current?.();
      aiStopRef.current = null;
      setAiListening(false);
      return;
    }
    const stop = startVoiceDictation({
      lang: 'en-IN',
      onResult: (t) => setAiNotes((prev) => (prev ? `${prev} ${t}` : t)),
      onEnd: () => {
        setAiListening(false);
        aiStopRef.current = null;
      },
      onError: (msg) => {
        onNotify('err', msg);
        setAiListening(false);
        aiStopRef.current = null;
      },
    });
    if (!stop) {
      onNotify('err', 'Voice dictation is not supported in this browser.');
      return;
    }
    aiStopRef.current = stop;
    setAiListening(true);
  };

  const clinicHeaderMeta: ClinicHeaderMeta = useMemo(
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

  const buildDraftPreviewRecord = (): InitialAssessmentRecord => {
    const finalType =
      form.assessmentType === '__custom__'
        ? customAssessmentType.trim() || 'Custom Initial Assessment'
        : form.assessmentType;
    const now = new Date().toISOString();
    return {
      ...form,
      assessmentType: finalType,
      id: editingId || 'draft-preview',
      assessmentCode: editingId
        ? assessments.find((a) => a.id === editingId)?.assessmentCode || 'KN-IA-DRAFT'
        : 'KN-IA-DRAFT',
      createdAt: now,
      updatedAt: now,
    };
  };

  const triggerAssessmentDownload = (
    rec: InitialAssessmentRecord,
    format: InitialAssessmentExportFormat,
    sections: AssessmentSectionKey[] = ALL_ASSESSMENT_SECTIONS
  ) => {
    exportInitialAssessment(rec, format, clinicHeaderMeta, sections);
    const label =
      sections.length === ALL_ASSESSMENT_SECTIONS.length
        ? 'all sections'
        : `${sections.length} selected section${sections.length === 1 ? '' : 's'}`;
    onNotify(
      'ok',
      `Downloaded ${rec.assessmentCode} (${label}) as ${format.toUpperCase()}.`
    );
  };

  const toggleSection = (key: AssessmentSectionKey) => {
    setSelectedSections((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const hasSection = (key: AssessmentSectionKey) => selectedSections.includes(key);

  const openPrintShareModal = (rec: InitialAssessmentRecord) => {
    setSelectedSections(ALL_ASSESSMENT_SECTIONS);
    setPrintableAssessment(rec);
  };

  const handleShareSelected = async (
    rec: InitialAssessmentRecord,
    channel: 'copy' | 'whatsapp' | 'email' | 'native'
  ) => {
    if (selectedSections.length === 0) {
      onNotify('err', 'Please select at least one section to share.');
      return;
    }
    const text = buildAssessmentPlainText(rec, clinicHeaderMeta, selectedSections);
    if (channel === 'copy') {
      try {
        await navigator.clipboard.writeText(text);
        onNotify('ok', `Copied ${selectedSections.length} selected section(s) to clipboard.`);
      } catch {
        onNotify('err', 'Clipboard access was blocked by the browser.');
      }
      return;
    }
    if (channel === 'whatsapp') {
      const digits = (rec.patientPhone || '').replace(/\D+/g, '');
      const phoneParam = digits.length === 10 ? `91${digits}` : digits;
      const url = phoneParam
        ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(text)}`
        : `https://wa.me/?text=${encodeURIComponent(text)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (channel === 'email') {
      const subject = `${rec.assessmentType} - ${rec.patientName} (${rec.assessmentCode})`;
      window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
      return;
    }
    if (channel === 'native' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${rec.assessmentCode} - ${rec.patientName}`,
          text,
        });
      } catch {
        // user cancelled
      }
    } else {
      await handleShareSelected(rec, 'copy');
    }
  };

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.primaryCondition.toLowerCase().includes(q) ||
        p.referredBy.toLowerCase().includes(q)
    );
  }, [patients, patientSearch]);

  const assessments = snapshot.initialAssessments || [];

  const filteredAssessments = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    return assessments.filter((a) => {
      if (onlySelectedPatient && activePatient && a.patientId !== activePatient.id) {
        return false;
      }
      if (!q) return true;
      return (
        a.assessmentCode.toLowerCase().includes(q) ||
        a.patientName.toLowerCase().includes(q) ||
        a.patientCode.toLowerCase().includes(q) ||
        a.assessmentType.toLowerCase().includes(q) ||
        a.provisionalDiagnosis.toLowerCase().includes(q)
      );
    });
  }, [assessments, onlySelectedPatient, activePatient, listFilter]);

  const handleSelectPatient = (pt: RegisteredPatient) => {
    onSelectPatientId(pt.id);
    if (!editingId) {
      setForm((prev) => ({
        ...prev,
        patientId: pt.id,
        patientCode: pt.patientCode,
        patientName: pt.fullName,
        patientAge: pt.age,
        patientGender: pt.gender,
        patientPhone: pt.phone,
        referredBy: pt.referredBy || prev.referredBy,
        provisionalDiagnosis: pt.primaryCondition || prev.provisionalDiagnosis,
        traumaType: pt.isPostFracture ? 'Traumatic' : prev.traumaType,
        pastMedicalSurgicalHistory: pt.medicalFlags || prev.pastMedicalSurgicalHistory,
        painHistory: {
          ...prev.painHistory,
          score: pt.painScore || prev.painHistory.score,
        },
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        patientId: pt.id,
        patientCode: pt.patientCode,
        patientName: pt.fullName,
        patientAge: pt.age,
        patientGender: pt.gender,
        patientPhone: pt.phone,
      }));
    }
  };

  const resetToNew = (pt: RegisteredPatient | null = activePatient) => {
    setEditingId(null);
    setCustomAssessmentType('');
    setForm(createBlankDraft(pt, assessmentTypes[0], defaultConsultant));
  };

  const handlePdfUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      onNotify('err', 'Please select a valid PDF document (.pdf).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onNotify('err', 'PDF file must be 8 MB or smaller.');
      return;
    }
    setUploadingPdf(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read PDF file.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/desk/upload-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      const payload = (await res.json()) as InitialAssessmentPdfDoc & { error?: string };
      if (!res.ok || !payload.url) {
        onNotify('err', payload.error || 'PDF upload failed.');
        return;
      }
      setForm((prev) => ({
        ...prev,
        pdfDocument: {
          url: payload.url,
          fileName: payload.fileName,
          fileSize: payload.fileSize,
          uploadedAt: payload.uploadedAt,
        },
      }));
      onNotify('ok', `Uploaded PDF "${payload.fileName}". Fill or review details below and save.`);
    } catch {
      onNotify('err', 'Network error uploading PDF.');
    } finally {
      setUploadingPdf(false);
    }
  };

  const updateVital = (
    field: keyof InitialAssessmentRecord['vitals'],
    value: string
  ) => {
    setForm((prev) => {
      const nextVitals = { ...prev.vitals, [field]: value };
      if (field === 'weightKg' || field === 'heightCm') {
        const w = parseFloat(nextVitals.weightKg);
        const hCm = parseFloat(nextVitals.heightCm);
        if (w > 0 && hCm > 30) {
          const hM = hCm / 100;
          nextVitals.bmi = (w / (hM * hM)).toFixed(1);
        }
      }
      return { ...prev, vitals: nextVitals };
    });
  };

  const toggleFlag = (
    group: 'localInspectionFlags' | 'palpationFlags',
    label: string
  ) => {
    setForm((prev) => {
      const exists = prev[group].includes(label);
      return {
        ...prev,
        [group]: exists
          ? prev[group].filter((x) => x !== label)
          : [...prev[group], label],
      };
    });
  };

  const handleSaveAssessment = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.patientName.trim()) {
      onNotify('err', 'Select a registered patient or enter the patient name.');
      return;
    }
    const finalType =
      form.assessmentType === '__custom__'
        ? customAssessmentType.trim() || 'Custom Initial Assessment'
        : form.assessmentType;

    setSaving(true);
    try {
      const url = editingId
        ? `/api/desk/initial-assessments/${editingId}`
        : '/api/desk/initial-assessments';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deskToken}`,
        },
        body: JSON.stringify({
          ...form,
          assessmentType: finalType,
        }),
      });
      const data = (await res.json()) as InitialAssessmentRecord & { error?: string };
      if (!res.ok) {
        onNotify('err', data.error || 'Could not save initial assessment.');
        return;
      }

      const list = snapshot.initialAssessments || [];
      const nextSnap: DeskStoreSnapshot = {
        ...snapshot,
        initialAssessments: editingId
          ? list.map((item) => (item.id === editingId ? data : item))
          : [data, ...list],
      };
      setSnapshot(nextSnap);
      writeLocalDeskBackup(nextSnap);
      if (canSyncWithFirestore(isAdmin)) {
        void cloudUpsertAssessment(data).catch(() => undefined);
      }

      onNotify(
        'ok',
        editingId
          ? `Updated Initial Assessment ${data.assessmentCode} for ${data.patientName}.`
          : `Saved Initial Assessment ${data.assessmentCode} for ${data.patientName}.`
      );
      resetToNew(activePatient);
      setShowForm(false);
    } catch {
      onNotify('err', 'Network error saving initial assessment.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenCreateNew = () => {
    resetToNew(activePatient);
    setShowForm(true);
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCloseForm = () => {
    resetToNew(activePatient);
    setShowForm(false);
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleStartEdit = (rec: InitialAssessmentRecord) => {
    setEditingId(rec.id);
    setShowForm(true);
    if (rec.patientId) onSelectPatientId(rec.patientId);
    const isListedType = assessmentTypes.includes(rec.assessmentType);
    setCustomAssessmentType(isListedType ? '' : rec.assessmentType);
    setForm({
      patientId: rec.patientId,
      patientCode: rec.patientCode,
      patientName: rec.patientName,
      patientAge: rec.patientAge,
      patientGender: rec.patientGender,
      patientPhone: rec.patientPhone,
      assessmentType: isListedType ? rec.assessmentType : '__custom__',
      ipOpNumber: rec.ipOpNumber,
      wardBedNo: rec.wardBedNo,
      referredBy: rec.referredBy,
      dateOfReference: rec.dateOfReference,
      provisionalDiagnosis: rec.provisionalDiagnosis,
      vitals: {
        bp: rec.vitals?.bp || '',
        hr: rec.vitals?.hr || '',
        pulseRate: rec.vitals?.pulseRate || '',
        respiratoryRate: rec.vitals?.respiratoryRate || '',
        spo2: rec.vitals?.spo2 || '',
        temp: rec.vitals?.temp || '',
        weightKg: rec.vitals?.weightKg || '',
        heightCm: rec.vitals?.heightCm || '',
        bmi: rec.vitals?.bmi || '',
      },
      chiefComplaints: rec.chiefComplaints,
      consciousnessLevel: rec.consciousnessLevel,
      traumaType: rec.traumaType,
      pastMedicalSurgicalHistory: rec.pastMedicalSurgicalHistory,
      personalHistory: rec.personalHistory,
      modeOfAmbulation: rec.modeOfAmbulation,
      painHistory: {
        ...rec.painHistory,
        painDiagram: normalizePainDiagram(rec.painHistory?.painDiagram),
      },
      sleepDisturbance: rec.sleepDisturbance,
      observation: rec.observation,
      generalInspection: rec.generalInspection,
      posture: rec.posture,
      attitudeOfLimb: rec.attitudeOfLimb,
      breathingPattern: rec.breathingPattern,
      localInspectionFlags: [...rec.localInspectionFlags],
      localInspectionDetails: Array.isArray(rec.localInspectionDetails)
        ? rec.localInspectionDetails.map((d) => ({ ...d }))
        : [],
      localInspectionNotes: rec.localInspectionNotes,
      palpationFlags: [...rec.palpationFlags],
      palpationDiagrams: normalizePalpationDiagrams(rec.palpationDiagrams),
      palpationNotes: rec.palpationNotes,
      examination: {
        ...rec.examination,
        postureAnalysis: normalizePostureAnalysis(rec.examination?.postureAnalysis),
        structuredExam: normalizeStructuredExam(rec.examination?.structuredExam),
      },
      investigation: rec.investigation,
      postOpComplications: rec.postOpComplications,
      managementType: rec.managementType,
      physiotherapyManagement: rec.physiotherapyManagement,
      treatmentPlan: rec.treatmentPlan,
      courseOfTreatment: rec.courseOfTreatment,
      prognosis: rec.prognosis,
      assessedBy: rec.assessedBy,
      assessedDateTime: rec.assessedDateTime,
      consultantPhysiotherapist: rec.consultantPhysiotherapist,
      consultantDateTime: rec.consultantDateTime,
      pdfDocument: rec.pdfDocument || null,
    });
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteItem) return;
    try {
      const targetId = confirmDeleteItem.id;
      const targetCode = confirmDeleteItem.assessmentCode;
      recordDeletedIds('initialAssessments', [targetId]);
      const res = await fetch(`/api/desk/initial-assessments/${targetId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${deskToken}` },
      });
      if (res.ok || res.status === 404) {
        const nextSnap: DeskStoreSnapshot = {
          ...snapshot,
          initialAssessments: (snapshot.initialAssessments || []).filter((x) => x.id !== targetId),
        };
        setSnapshot(nextSnap);
        writeLocalDeskBackup(nextSnap);
        if (canSyncWithFirestore(isAdmin)) {
          await cloudDeleteAssessment(targetId).catch(() => undefined);
        }
        if (editingId === targetId) {
          resetToNew(activePatient);
          setShowForm(false);
        }
        onNotify('ok', `Permanently deleted assessment ${targetCode}.`);
      } else {
        onNotify('err', 'Failed to delete initial assessment.');
      }
    } catch {
      onNotify('err', 'Network error deleting assessment.');
    } finally {
      setConfirmDeleteItem(null);
    }
  };

  return (
    <div ref={formTopRef} className="space-y-6">
      {/* 1. Patient Search, Selection & Assessment Type Selector */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B21B6] mb-1">
              <Stethoscope className="w-4 h-4" />
              Department of Physiotherapy · Comprehensive Intake &amp; Evaluation
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#23084E]">
              {showForm
                ? editingId
                  ? 'Edit Initial Assessment'
                  : 'Create New Initial Assessment'
                : 'Initial Assessments'}
            </h2>
            <p className="text-xs text-[#4D3F68]">
              {showForm
                ? 'Search & select a registered patient, assign their assessment type, attach PDF referral sheets, and record complete clinical findings below.'
                : 'Viewing all submitted initial assessments. Click Create New to start a new patient assessment sheet.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!showForm ? (
              <button
                type="button"
                onClick={handleOpenCreateNew}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:opacity-95 text-white text-xs font-bold shadow-sm min-h-[42px]"
              >
                <Plus className="w-4 h-4" />
                Create New
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCloseForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold min-h-[40px]"
              >
                <X className="w-3.5 h-3.5" />
                Back to Submitted List
              </button>
            )}
            {showForm && editingId && (
              <button
                type="button"
                onClick={() => resetToNew(activePatient)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold min-h-[40px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Switch to New Assessment
              </button>
            )}
            {activePatient && onJumpToClinical && (
              <button
                type="button"
                onClick={() => onJumpToClinical(activePatient)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-xs font-semibold min-h-[40px]"
              >
                SOAP &amp; ROM
              </button>
            )}
            {activePatient && onJumpToBilling && (
              <button
                type="button"
                onClick={() => onJumpToBilling(activePatient)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold min-h-[40px]"
              >
                Bill Assessment
              </button>
            )}
          </div>
        </div>

        {showForm && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-[#F3EEFC]">
          {/* Search & Pick Patient */}
          <div className="lg:col-span-7 space-y-2.5">
            <label className="block text-xs font-bold text-[#23084E]">
              1. Search &amp; Select Patient (Name, UHID / KN-PT, Phone, or Condition)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Search by patient name, KN-PT-0001, phone number, or diagnosis..."
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl min-h-[42px]"
              />
            </div>

            {patients.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                No patients registered yet — you can still fill in patient details manually below or register in the Patients tab first.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-1">
                {filteredPatients.slice(0, 12).map((pt) => {
                  const isSelected = form.patientId === pt.id;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => handleSelectPatient(pt)}
                      className={`text-left px-3 py-2 rounded-xl border text-xs transition-all min-h-[40px] ${
                        isSelected
                          ? 'bg-[#23084E] text-white border-[#23084E] shadow-xs'
                          : 'bg-[#FAF8FF] text-[#170F26] border-[#E5DDF5] hover:border-[#5B21B6]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        {isSelected && <UserCheck className="w-3.5 h-3.5 text-emerald-300" />}
                        <span className="font-mono text-[11px] opacity-85">{pt.patientCode}</span>
                        <span>· {pt.fullName}</span>
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          isSelected ? 'text-purple-200' : 'text-[#4D3F68]'
                        }`}
                      >
                        {pt.age}y {pt.gender} · {pt.phone}
                        {pt.primaryCondition ? ` · ${pt.primaryCondition}` : ''}
                      </div>
                    </button>
                  );
                })}
                {filteredPatients.length === 0 && (
                  <p className="text-xs text-[#4D3F68] py-1">
                    No matching patients found for &ldquo;{patientSearch}&rdquo;.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Assessment Type per Person */}
          <div className="lg:col-span-5 space-y-2.5">
            <label className="block text-xs font-bold text-[#23084E]">
              2. Assessment Type for Selected Patient
            </label>
            <select
              value={form.assessmentType}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, assessmentType: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 text-sm font-semibold text-[#23084E] bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl min-h-[42px]"
            >
              {assessmentTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
              <option value="__custom__">+ Custom Assessment Type...</option>
            </select>

            {form.assessmentType === '__custom__' && (
              <input
                type="text"
                required
                value={customAssessmentType}
                onChange={(e) => setCustomAssessmentType(e.target.value)}
                placeholder="Enter custom assessment category (e.g. Pediatric Rehab Assessment)"
                className="w-full px-3.5 py-2 text-xs bg-[#FAF8FF] border border-[#5B21B6] rounded-xl min-h-[40px]"
              />
            )}

            <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs space-y-1">
              <div className="font-semibold text-[#23084E]">
                Active Chart: {form.patientName || 'Manual Entry'}{' '}
                {form.patientCode ? `(${form.patientCode})` : ''}
              </div>
              <div className="text-[#4D3F68]">
                Mode:{' '}
                <strong className="text-[#5B21B6]">
                  {editingId ? 'Editing Saved Assessment' : 'New Initial Assessment'}
                </strong>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>

      {showForm && (
      <>
      {/* AI Smart Fill Panel */}
      <div className="no-print bg-gradient-to-br from-[#23084E] via-[#3A1478] to-[#5B21B6] rounded-2xl p-5 text-white shadow-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold">AI Assessment Smart Fill</h3>
              <p className="text-[11px] text-white/80">
                Paste brief exam notes or dictate by voice to auto-populate diagnosis, pain history, palpation, examination &amp; treatment plan.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {aiUndoSnapshot && (
              <button
                type="button"
                onClick={() => {
                  setForm(aiUndoSnapshot);
                  setAiUndoSnapshot(null);
                  onNotify('ok', 'Reverted last AI auto-fill.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo AI Fill
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleAiVoice}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition ${
                aiListening
                  ? 'bg-rose-500 border-rose-300 text-white animate-pulse'
                  : 'bg-white/15 hover:bg-white/25 border-white/25 text-white'
              }`}
            >
              {aiListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {aiListening ? 'Stop Voice' : 'Dictate'}
            </button>
            <button
              type="button"
              onClick={() => void handleAiFillAssessment()}
              disabled={aiBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-[#23084E] hover:bg-violet-50 text-xs font-extrabold shadow-sm disabled:opacity-60"
            >
              {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              {aiBusy ? 'Drafting...' : 'Auto-Fill Assessment'}
            </button>
          </div>
        </div>
        <textarea
          rows={2}
          value={aiNotes}
          onChange={(e) => setAiNotes(e.target.value)}
          placeholder='Example: "58F c/o left knee pain 6 mo worse climbing stairs, VAS 7/10, mild effusion, medial joint line tenderness, flexion limited to 105 deg, quads 4/5, X-ray grade 2 OA, diabetic. Plan IFT + quad sets + SLR 10 sessions."'
          className="w-full px-3.5 py-2.5 rounded-xl bg-white/95 text-[#23084E] text-xs placeholder:text-[#4D3F68]/70 focus:outline-none focus:ring-2 focus:ring-violet-300"
        />
        <p className="text-[10px] text-white/70">
          AI generates a clinical draft only — please review and verify all findings before saving or printing.
        </p>
      </div>

      {/* 2. Upload PDF + Complete Clinical Assessment Form Directly Below */}
      <form onSubmit={(e) => void handleSaveAssessment(e)} className="space-y-6">
        {/* PDF Upload Section (Top of Assessment Sheet) */}
        <div className="bg-white border-2 border-dashed border-[#C7B3EE] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#F3EEFC] text-[#5B21B6] flex items-center justify-center shrink-0">
                <FileUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#23084E]">
                  Upload Assessment / Referral PDF (Optional, Max 8 MB)
                </h3>
                <p className="text-xs text-[#4D3F68]">
                  Attach hospital inpatient referral, X-ray/MRI summary, or scanned assessment PDF. Complete structured assessment fields remain directly below for full digital records &amp; printing.
                </p>
              </div>
            </div>

            <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold cursor-pointer shrink-0 min-h-[42px]">
              <Upload className="w-4 h-4" />
              <span>
                {uploadingPdf
                  ? 'Uploading PDF...'
                  : form.pdfDocument
                    ? 'Replace PDF File'
                    : 'Upload PDF File'}
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                disabled={uploadingPdf}
                onChange={(e) => void handlePdfUpload(e)}
                className="hidden"
              />
            </label>
          </div>

          {form.pdfDocument && (
            <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-5 h-5 text-[#5B21B6] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#23084E] truncate">
                    {form.pdfDocument.fileName}
                  </div>
                  <div className="text-[11px] font-mono text-[#4D3F68]">
                    {formatBytes(form.pdfDocument.fileSize)} · Uploaded{' '}
                    {form.pdfDocument.uploadedAt.slice(0, 10)}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewPdf(form.pdfDocument!)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Preview PDF
                </button>
                <a
                  href={form.pdfDocument.url}
                  download={form.pdfDocument.fileName}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
                >
                  <Download className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, pdfDocument: null }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove PDF
                </button>
              </div>
            </div>
          )}
        </div>

        {/* All Initial Assessment Clinical Sections Directly Below */}
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-6">
          {/* Block A: Patient Identification & Reference Header */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5DDF5]">
              <h3 className="font-display text-base font-bold text-[#23084E]">
                A. Patient Identification, Hospital Reference &amp; Vitals
              </h3>
              <span className="text-[11px] font-mono font-semibold text-[#5B21B6]">
                {form.assessmentType === '__custom__'
                  ? customAssessmentType || 'Custom Assessment'
                  : form.assessmentType}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Patient Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.patientName}
                  onChange={(e) => setForm((p) => ({ ...p, patientName: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">Age</label>
                  <input
                    type="number"
                    min={1}
                    max={115}
                    value={form.patientAge}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, patientAge: Number(e.target.value) || 35 }))
                    }
                    className="w-full px-2.5 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#23084E] mb-1">Gender</label>
                  <select
                    value={form.patientGender}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        patientGender: e.target.value as InitialAssessmentRecord['patientGender'],
                      }))
                    }
                    className="w-full px-2 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  UHID No / Patient Code
                </label>
                <input
                  type="text"
                  value={form.patientCode}
                  onChange={(e) => setForm((p) => ({ ...p, patientCode: e.target.value }))}
                  placeholder="KN-PT-0001"
                  className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  IP / OP Number
                </label>
                <input
                  type="text"
                  value={form.ipOpNumber}
                  onChange={(e) => setForm((p) => ({ ...p, ipOpNumber: e.target.value }))}
                  placeholder="IP-2026-0412"
                  className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Ward / Bed No
                </label>
                <input
                  type="text"
                  value={form.wardBedNo}
                  onChange={(e) => setForm((p) => ({ ...p, wardBedNo: e.target.value }))}
                  placeholder="Ortho Ward / Bed 04 or OPD"
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">Referred By</label>
                <input
                  type="text"
                  value={form.referredBy}
                  onChange={(e) => setForm((p) => ({ ...p, referredBy: e.target.value }))}
                  placeholder="Dr. Ortho Surgeon / Self"
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Date of Reference
                </label>
                <input
                  type="date"
                  value={form.dateOfReference}
                  onChange={(e) => setForm((p) => ({ ...p, dateOfReference: e.target.value }))}
                  className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">Phone</label>
                <input
                  type="text"
                  value={form.patientPhone}
                  onChange={(e) => setForm((p) => ({ ...p, patientPhone: e.target.value }))}
                  className="w-full px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-semibold text-[#23084E] mb-1">
                  Provisional Diagnosis
                </label>
                <input
                  type="text"
                  value={form.provisionalDiagnosis}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, provisionalDiagnosis: e.target.value }))
                  }
                  placeholder="e.g. Post-ORIF Right Distal Radius Fracture / L4-L5 Disc Prolapse"
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
            </div>

            {/* Vitals Strip */}
            <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6] mb-2">
                Vitals (Auto-computes BMI from Weight &amp; Height)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8 gap-2.5 text-xs">
                <div>
                  <label className="block font-semibold mb-1">BP (mmHg)</label>
                  <input
                    type="text"
                    value={form.vitals.bp}
                    onChange={(e) => updateVital('bp', e.target.value)}
                    placeholder="120/80"
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Pulse Rate</label>
                  <input
                    type="text"
                    value={form.vitals.pulseRate || ''}
                    onChange={(e) => updateVital('pulseRate', e.target.value)}
                    placeholder="72 bpm"
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Resp. Rate</label>
                  <input
                    type="text"
                    value={form.vitals.respiratoryRate || ''}
                    onChange={(e) => updateVital('respiratoryRate', e.target.value)}
                    placeholder="16 /min"
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">SpO2 (%)</label>
                  <input
                    type="text"
                    value={form.vitals.spo2 || ''}
                    onChange={(e) => updateVital('spo2', e.target.value)}
                    placeholder="98%"
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">TEMP (°F)</label>
                  <input
                    type="text"
                    value={form.vitals.temp}
                    onChange={(e) => updateVital('temp', e.target.value)}
                    placeholder="98.6"
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">WEIGHT (KG)</label>
                  <input
                    type="text"
                    value={form.vitals.weightKg}
                    onChange={(e) => updateVital('weightKg', e.target.value)}
                    placeholder="64"
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">HEIGHT (cm)</label>
                  <input
                    type="text"
                    value={form.vitals.heightCm}
                    onChange={(e) => updateVital('heightCm', e.target.value)}
                    placeholder="168"
                    className="w-full px-2.5 py-1.5 font-mono bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">BMI</label>
                  <input
                    type="text"
                    value={form.vitals.bmi}
                    onChange={(e) => updateVital('bmi', e.target.value)}
                    placeholder="22.7"
                    className="w-full px-2.5 py-1.5 font-mono font-bold text-[#5B21B6] bg-white border border-[#E5DDF5] rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Block B: Chief Complaints, Consciousness & History */}
          <div className="space-y-3 pt-2 border-t border-[#F3EEFC]">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              B. Chief Complaints, Consciousness &amp; Medical History
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div className="lg:col-span-2">
                <label className="block font-semibold text-[#23084E] mb-1">
                  Chief Complaints
                </label>
                <textarea
                  rows={2}
                  value={form.chiefComplaints}
                  onChange={(e) => setForm((p) => ({ ...p, chiefComplaints: e.target.value }))}
                  placeholder="Primary pain, restricted joint movement, difficulty weight-bearing..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Level of Consciousness
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['Conscious', 'Oriented', 'Disoriented', 'Unconscious'] as const).map(
                    (lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, consciousnessLevel: lvl }))}
                        className={`px-2.5 py-2 rounded-xl border font-semibold transition-colors ${
                          form.consciousnessLevel === lvl
                            ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                            : 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5]'
                        }`}
                      >
                        {lvl}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Etiology / Trauma Classification
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Traumatic', 'Non-Traumatic'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, traumaType: t }))}
                      className={`px-3 py-2 rounded-xl border font-semibold transition-colors ${
                        form.traumaType === t
                          ? 'bg-[#23084E] text-white border-[#23084E]'
                          : 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Past Medical / Surgical History
                </label>
                <textarea
                  rows={2}
                  value={form.pastMedicalSurgicalHistory}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, pastMedicalSurgicalHistory: e.target.value }))
                  }
                  placeholder="Diabetes, Hypertension, Cardiac implants, Past surgeries, Metal implants..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Personal History
                </label>
                <textarea
                  rows={2}
                  value={form.personalHistory}
                  onChange={(e) => setForm((p) => ({ ...p, personalHistory: e.target.value }))}
                  placeholder="Occupation, lifestyle, sleep/diet habits, smoking/alcohol if relevant..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block font-semibold text-[#23084E] mb-1">
                  Mode of Ambulation
                </label>
                <input
                  type="text"
                  value={form.modeOfAmbulation}
                  onChange={(e) => setForm((p) => ({ ...p, modeOfAmbulation: e.target.value }))}
                  placeholder="Independent / Walker / Axillary Crutches / Wheelchair / Bedridden"
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Block C: Pain History (1-9) + Numerical Rating Scale 0-10 + Sleep Disturbance */}
          <div className="space-y-3 pt-2 border-t border-[#F3EEFC]">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              C. Pain History (1–9), Pain Score (0–10 NRS) &amp; Sleep Disturbance
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {(
                [
                  ['site', '1. Site', 'e.g. Right Knee Joint / Cervical C5-C6'],
                  ['side', '2. Side', 'Left / Right / Bilateral / Central'],
                  ['onset', '3. Onset', 'Sudden / Gradual / Post-Injury'],
                  ['duration', '4. Duration', 'e.g. 3 Weeks / 4 Months'],
                  ['type', '5. Type', 'Dull aching / Sharp / Radiating / Throbbing'],
                  ['aggravatingFactors', '6. Aggravating Factors (AF)', 'Climbing stairs, prolonged sitting...'],
                  ['relievingFactors', '7. Relieving Factors (RF)', 'Rest, ice/heat application, elevation...'],
                  ['pattern', '8. Pattern', 'Morning stiffness / Continuous / Intermittent'],
                ] as [keyof InitialAssessmentRecord['painHistory'], string, string][]
              ).map(([field, label, placeholder]) => (
                <div key={field}>
                  <label className="block font-semibold text-[#23084E] mb-1">{label}</label>
                  <input
                    type="text"
                    value={String(form.painHistory[field] ?? '')}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        painHistory: { ...p.painHistory, [field]: e.target.value },
                      }))
                    }
                    placeholder={placeholder}
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              ))}
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  9. Intensity Description
                </label>
                <select
                  value={
                    customIntensityMode ||
                    (form.painHistory.intensity &&
                      !INTENSITY_DESCRIPTION_OPTIONS.includes(form.painHistory.intensity))
                      ? 'Other'
                      : form.painHistory.intensity
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === 'Other') {
                      setCustomIntensityMode(true);
                      setForm((p) => ({
                        ...p,
                        painHistory: {
                          ...p.painHistory,
                          intensity: INTENSITY_DESCRIPTION_OPTIONS.includes(
                            p.painHistory.intensity
                          )
                            ? ''
                            : p.painHistory.intensity,
                        },
                      }));
                    } else {
                      setCustomIntensityMode(false);
                      setForm((p) => ({
                        ...p,
                        painHistory: { ...p.painHistory, intensity: v },
                      }));
                    }
                  }}
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                >
                  <option value="">Select Intensity Description...</option>
                  {INTENSITY_DESCRIPTION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {(customIntensityMode ||
                  (form.painHistory.intensity &&
                    !INTENSITY_DESCRIPTION_OPTIONS.includes(form.painHistory.intensity))) && (
                  <input
                    type="text"
                    value={form.painHistory.intensity}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        painHistory: { ...p.painHistory, intensity: e.target.value },
                      }))
                    }
                    placeholder="Type custom intensity description..."
                    className="mt-1.5 w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-xl"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-4">
              <div className="lg:col-span-8 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="font-bold text-[#23084E]">
                    Pain Score 0–10 Numerical Rating Scale (NRS)
                  </span>
                  <span className="font-mono font-bold text-[#5B21B6]">
                    {form.painHistory.score} / 10 (
                    {form.painHistory.score === 0
                      ? 'No pain'
                      : form.painHistory.score <= 3
                        ? 'Mild pain'
                        : form.painHistory.score <= 6
                          ? 'Moderate pain'
                          : 'Severe / Worst pain'}
                    )
                  </span>
                </div>
                <div className="grid grid-cols-11 gap-1">
                  {Array.from({ length: 11 }, (_, n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          painHistory: { ...p.painHistory, score: n },
                        }))
                      }
                      className={`py-2 rounded-lg font-mono text-xs font-bold border transition-colors ${
                        form.painHistory.score === n
                          ? n >= 7
                            ? 'bg-red-600 text-white border-red-600'
                            : n >= 4
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between text-[10px] text-[#4D3F68] font-medium">
                  <span>0 · No Pain</span>
                  <span>5 · Moderate Pain</span>
                  <span>10 · Worst Possible Pain</span>
                </div>
              </div>

              <div className="lg:col-span-4 space-y-1.5 text-xs">
                <label className="block font-bold text-[#23084E]">Sleep Disturbance</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Present', 'Absent'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, sleepDisturbance: status }))}
                      className={`py-2.5 rounded-xl border font-semibold ${
                        form.sleepDisturbance === status
                          ? 'bg-[#23084E] text-white border-[#23084E]'
                          : 'bg-white text-[#23084E] border-[#E5DDF5]'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <PainDiagramVasPanel
              value={form.painHistory.painDiagram}
              onChange={(nextDiagram) =>
                setForm((p) => ({
                  ...p,
                  painHistory: { ...p.painHistory, painDiagram: nextDiagram },
                }))
              }
              onSyncPrimaryNrs={(nrsScore) =>
                setForm((p) => ({
                  ...p,
                  painHistory: { ...p.painHistory, score: nrsScore },
                }))
              }
            />
          </div>

          {/* Block D: Observation, General/Local Inspection & Palpation */}
          <div className="space-y-3 pt-2 border-t border-[#F3EEFC]">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              D. Observation, Inspection &amp; Palpation
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">Observation</label>
                <textarea
                  rows={2}
                  value={form.observation}
                  onChange={(e) => setForm((p) => ({ ...p, observation: e.target.value }))}
                  placeholder="Built, nourishment, braces/splints/cast..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  General Inspection
                </label>
                <textarea
                  rows={2}
                  value={form.generalInspection}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, generalInspection: e.target.value }))
                  }
                  placeholder="Facial symmetry, assistive devices, scar/wound..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">Posture</label>
                <textarea
                  rows={2}
                  value={form.posture}
                  onChange={(e) => setForm((p) => ({ ...p, posture: e.target.value }))}
                  placeholder="Forward head posture, pelvic tilt, scoliosis..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Attitude of Limb
                </label>
                <input
                  type="text"
                  value={form.attitudeOfLimb}
                  onChange={(e) => setForm((p) => ({ ...p, attitudeOfLimb: e.target.value }))}
                  placeholder="e.g. Shoulder adducted, hip externally rotated..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#23084E] mb-1">
                  Breathing Pattern
                </label>
                <input
                  type="text"
                  value={form.breathingPattern}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, breathingPattern: e.target.value }))
                  }
                  placeholder="Abdomino-thoracic / Thoraco-abdominal / Shallow..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>
            </div>

            <PostureAnalysisPanel
              value={form.examination.postureAnalysis}
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  examination: { ...p.examination, postureAnalysis: next },
                }))
              }
              onSyncPostureText={(summary) =>
                setForm((p) => ({ ...p, posture: summary }))
              }
            />

            <div className="space-y-4 text-xs">
              <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5">
                <LocalInspectionStructuredSection
                  flags={form.localInspectionFlags}
                  allFlags={LOCAL_INSPECTION_OPTIONS}
                  onToggleFlag={(opt) => toggleFlag('localInspectionFlags', opt)}
                  details={form.localInspectionDetails || []}
                  onChangeDetails={(localInspectionDetails) =>
                    setForm((p) => ({ ...p, localInspectionDetails }))
                  }
                  notes={form.localInspectionNotes}
                  onChangeNotes={(localInspectionNotes) =>
                    setForm((p) => ({ ...p, localInspectionNotes }))
                  }
                />
              </div>

              <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 space-y-3">
                <div className="font-bold text-[#23084E]">Palpation Findings</div>
                <div className="flex flex-wrap gap-1.5">
                  {PALPATION_OPTIONS.map((opt) => {
                    const checked = form.palpationFlags.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleFlag('palpationFlags', opt)}
                        className={`px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                          checked
                            ? 'bg-[#23084E] text-white border-[#23084E]'
                            : 'bg-white text-[#23084E] border-[#E5DDF5]'
                        }`}
                      >
                        {checked ? '✓ ' : ''}
                        {opt}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={form.palpationNotes}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, palpationNotes: e.target.value }))
                  }
                  placeholder="Tenderness grade, local temperature, trigger point location..."
                  className="w-full px-3 py-2 bg-white border border-[#E5DDF5] rounded-lg"
                />
                <PalpationTriggerDiagramsPanel
                  value={form.palpationDiagrams}
                  onChange={(palpationDiagrams) =>
                    setForm((p) => ({ ...p, palpationDiagrams }))
                  }
                />
              </div>
            </div>
          </div>

          {/* Block E: 9-Point Examination + Myotome Chart & Structured Dropdowns */}
          <div className="space-y-3 pt-2 border-t border-[#F3EEFC]">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              E. Detailed Physical Examination
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {(
                [
                  ['movementExam', 'Movement Examination (AROM / PROM)', 'Joint range, end-feel, painful arc...'],
                  ['chestExpansion', 'Chest Expansion Measurement', 'Axillary / Nipple / Xiphisternal cm...'],
                  ['musclePower', 'Muscle Power (MMT Grade)', 'e.g. Quads 4/5, Hamstrings 4+/5...'],
                  ['muscleTone', 'Muscle Tone', 'Normotonic / Hypertonic / Hypotonic...'],
                  ['reflex', 'Reflex', 'Biceps, Knee jerk, Ankle jerk, Plantar...'],
                  ['limbLength', 'Limb Length (True & Apparent)', 'ASIS to medial malleolus cm...'],
                  ['girthMeasurement', 'Girth Measurement', 'Thigh/calf circumference comparison...'],
                  ['lungAuscultation', 'Lung Auscultation', 'Normal vesicular / Basal crepts...'],
                  ['functionalEvaluation', 'Functional Evaluation', 'Transfers, bed mobility, Berg/Barthel...'],
                ] as [
                  Exclude<
                    keyof InitialAssessmentRecord['examination'],
                    'postureAnalysis' | 'structuredExam'
                  >,
                  string,
                  string,
                ][]
              ).map(([field, label, placeholder]) => (
                <div key={field}>
                  <label className="block font-semibold text-[#23084E] mb-1">{label}</label>
                  <textarea
                    rows={2}
                    value={form.examination[field]}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        examination: { ...p.examination, [field]: e.target.value },
                      }))
                    }
                    placeholder={placeholder}
                    className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                  />
                </div>
              ))}
            </div>
            <MyotomeAndStructuredExamPanel
              value={form.examination.structuredExam}
              onChange={(structuredExam) =>
                setForm((p) => ({
                  ...p,
                  examination: { ...p.examination, structuredExam },
                }))
              }
            />
          </div>

          {/* Block F: Investigation, Complications, Management & Sign-Off */}
          <div className="space-y-3 pt-2 border-t border-[#F3EEFC]">
            <h3 className="font-display text-base font-bold text-[#23084E]">
              F. Investigation, Physiotherapy Management, Plan &amp; Sign-Off
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Investigation (X-Ray / MRI / Lab Findings)
                </label>
                <textarea
                  rows={2}
                  value={form.investigation}
                  onChange={(e) => setForm((p) => ({ ...p, investigation: e.target.value }))}
                  placeholder="Imaging summary, fracture union status, blood parameters..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Post Operative / Immobilization Complications (If Any)
                </label>
                <textarea
                  rows={2}
                  value={form.postOpComplications}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, postOpComplications: e.target.value }))
                  }
                  placeholder="DVT risk, joint stiffness, muscle wasting, chest congestion..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div className="lg:col-span-2 space-y-2">
                <label className="block font-semibold text-[#23084E]">
                  Physiotherapy Management Approach
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      'Complication Preventive',
                      'Curative Management',
                      'Preventive & Curative',
                    ] as const
                  ).map((mType) => (
                    <button
                      key={mType}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, managementType: mType }))}
                      className={`py-2 px-3 rounded-xl border font-semibold transition-colors ${
                        form.managementType === mType
                          ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                          : 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5]'
                      }`}
                    >
                      {mType}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  value={form.physiotherapyManagement}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, physiotherapyManagement: e.target.value }))
                  }
                  placeholder="Short-term & long-term physiotherapy management notes..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">Treatment Plan</label>
                <textarea
                  rows={2}
                  value={form.treatmentPlan}
                  onChange={(e) => setForm((p) => ({ ...p, treatmentPlan: e.target.value }))}
                  placeholder="Modalities, manual therapy, progressive ROM & strengthening..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Course of Treatment
                </label>
                <textarea
                  rows={2}
                  value={form.courseOfTreatment}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, courseOfTreatment: e.target.value }))
                  }
                  placeholder="Session frequency, expected duration, rehab phase progression..."
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl resize-y"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block font-semibold text-[#23084E] mb-1">Prognosis</label>
                <input
                  type="text"
                  value={form.prognosis}
                  onChange={(e) => setForm((p) => ({ ...p, prognosis: e.target.value }))}
                  placeholder="Good / Fair / Guarded — Expected timeline for functional independence"
                  className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Assessed By (Physiotherapist)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={form.assessedBy}
                    onChange={(e) => setForm((p) => ({ ...p, assessedBy: e.target.value }))}
                    placeholder="Assessed by"
                    className="px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                  <input
                    type="text"
                    value={form.assessedDateTime}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, assessedDateTime: e.target.value }))
                    }
                    placeholder="YYYY-MM-DD HH:MM"
                    className="px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#23084E] mb-1">
                  Consultant Physiotherapist &amp; Date/Time
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={form.consultantPhysiotherapist}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, consultantPhysiotherapist: e.target.value }))
                    }
                    placeholder="Consultant Physiotherapist"
                    className="px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                  <input
                    type="text"
                    value={form.consultantDateTime}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, consultantDateTime: e.target.value }))
                    }
                    placeholder="YYYY-MM-DD HH:MM"
                    className="px-3 py-2 font-mono bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#F3EEFC]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#4D3F68] mr-1">
                  Print / Download Draft:
                </span>
                <button
                  type="button"
                  onClick={() => openPrintShareModal(buildDraftPreviewRecord())}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                >
                  <Printer className="w-3.5 h-3.5 text-[#5B21B6]" />
                  Print / Share Selected
                </button>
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
                    onClick={() => triggerAssessmentDownload(buildDraftPreviewRecord(), fmt)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#5B21B6]"
                  >
                    <Download className="w-3 h-3" />
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 ml-auto">
                <button
                  type="button"
                  onClick={handleCloseForm}
                  className="px-4 py-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E] min-h-[42px]"
                >
                  {editingId ? 'Cancel Edit' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] text-white text-sm font-semibold shadow-sm min-h-[44px] disabled:opacity-60"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  {saving
                    ? 'Saving Initial Assessment...'
                    : editingId
                      ? 'Update Initial Assessment'
                      : 'Save Initial Assessment Sheet'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
      </>
      )}

      {/* 3. Saved Initial Assessments Ledger (Search, Filter, View PDF, Print, Download All Formats, Edit, Delete) */}
      {!showForm && (
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#23084E]">
              Saved Initial Assessment Records ({filteredAssessments.length})
            </h3>
            <p className="text-xs text-[#4D3F68]">
              Search, inspect uploaded PDFs, print official hospital assessment sheets, or download in PDF, Word, Excel, CSV, HTML, TXT &amp; JSON.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {filteredAssessments.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-1">
                <span className="text-[11px] font-bold text-[#4D3F68] px-2">Export Register:</span>
                {(['pdf', 'xls', 'csv', 'json'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      exportAllInitialAssessments(filteredAssessments, fmt, clinicHeaderMeta);
                      onNotify(
                        'ok',
                        `Exported ${filteredAssessments.length} assessment(s) as ${fmt.toUpperCase()}.`
                      );
                    }}
                    className="px-2 py-1 rounded-lg bg-white hover:bg-[#F3EEFC] border border-[#E5DDF5] text-[11px] font-semibold text-[#5B21B6] uppercase"
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#4D3F68] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={listFilter}
                onChange={(e) => setListFilter(e.target.value)}
                placeholder="Filter by code, name, type..."
                className="pl-8 pr-3 py-2 text-xs bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl"
              />
            </div>
            {activePatient && (
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-medium text-[#23084E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlySelectedPatient}
                  onChange={(e) => setOnlySelectedPatient(e.target.checked)}
                  className="accent-[#5B21B6]"
                />
                Only {activePatient.fullName}
              </label>
            )}
          </div>
        </div>

        {filteredAssessments.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#4D3F68] bg-[#FAF8FF] rounded-xl border border-dashed border-[#E5DDF5]">
            No initial assessments saved matching your filter yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredAssessments.map((rec) => (
              <div
                key={rec.id}
                className="border border-[#E5DDF5] rounded-xl p-4 bg-[#FAF8FF]/60 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[#5B21B6]">
                      {rec.assessmentCode} · {rec.patientCode}
                    </div>
                    <div className="text-sm font-bold text-[#23084E]">
                      {rec.patientName} ({rec.patientAge}y {rec.patientGender})
                    </div>
                    <div className="text-[11px] font-semibold text-[#4D3F68]">
                      {rec.assessmentType}
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-[#4D3F68]">
                    <div>{rec.dateOfReference}</div>
                    <div className="font-bold text-[#5B21B6]">
                      NRS Pain: {rec.painHistory.score}/10
                    </div>
                  </div>
                </div>

                {rec.provisionalDiagnosis && (
                  <div className="text-[#170F26]">
                    <strong>Diagnosis:</strong> {rec.provisionalDiagnosis}
                  </div>
                )}

                {rec.pdfDocument && (
                  <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-[#E5DDF5]">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5B21B6] truncate">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      {rec.pdfDocument.fileName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewPdf(rec.pdfDocument!)}
                      className="text-[11px] font-bold text-[#23084E] hover:text-[#5B21B6] shrink-0"
                    >
                      Open PDF
                    </button>
                  </div>
                )}

                <div className="pt-2 border-t border-[#E5DDF5] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-[#4D3F68]">
                      {rec.managementType} · {rec.consciousnessLevel}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openPrintShareModal(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] font-semibold text-[#23084E]"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#5B21B6]" />
                        Print / Share
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] font-semibold text-[#5B21B6]"
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteItem(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 font-semibold text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>

                  {/* Download in All Formats */}
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#4D3F68] mr-1">
                      Download:
                    </span>
                    {(
                      [
                        ['pdf', 'PDF'],
                        ['doc', 'Word'],
                        ['xls', 'Excel'],
                        ['csv', 'CSV'],
                        ['html', 'HTML'],
                        ['txt', 'TXT'],
                        ['json', 'JSON'],
                      ] as [InitialAssessmentExportFormat, string][]
                    ).map(([fmt, label]) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => triggerAssessmentDownload(rec, fmt)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[10px] font-semibold text-[#5B21B6]"
                      >
                        <Download className="w-2.5 h-2.5" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {/* Inline PDF Viewer Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-4xl w-full h-[85dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#23084E] text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{previewPdf.fileName}</div>
                <div className="text-[11px] text-purple-200 font-mono">
                  {formatBytes(previewPdf.fileSize)}
                </div>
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
                  aria-label="Close PDF preview"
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

      {/* Printable Official Initial Assessment Sheet Modal */}
      {printableAssessment && (
        <div className="printable-modal fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-start justify-center p-4 overflow-y-auto">
          <div className="max-w-4xl w-full space-y-3 my-4 print:my-0 print:max-w-none">
            {/* Interactive Section Selector (hidden during print) */}
            <div className="no-print bg-white border border-[#D5C7F2] rounded-2xl p-4 shadow-lg space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#23084E]">
                    Select Content to Print, Share or Download
                  </div>
                  <div className="text-[11px] text-[#4D3F68]">
                    Tick the sections you want included. Use Select All for the full assessment sheet.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-[#FAF8FF] border border-[#E5DDF5] font-mono text-[10px] font-bold text-[#5B21B6]">
                    {selectedSections.length}/{ALL_ASSESSMENT_SECTIONS.length} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedSections(ALL_ASSESSMENT_SECTIONS)}
                    className="px-2.5 py-1 rounded-lg bg-[#5B21B6] text-white text-[10.5px] font-bold hover:bg-[#4C1D95]"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSections([])}
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5] text-[#23084E] text-[10.5px] font-semibold hover:border-[#5B21B6]"
                  >
                    Clear All
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                {ASSESSMENT_SECTION_META.map((sec) => {
                  const checked = hasSection(sec.key);
                  return (
                    <label
                      key={sec.key}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer select-none transition-colors ${
                        checked
                          ? 'bg-[#F3EEFC] border-[#5B21B6] text-[#23084E]'
                          : 'bg-white border-[#E5DDF5] text-[#6B5B87] hover:border-[#C4B5FD]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSection(sec.key)}
                        className="accent-[#5B21B6] w-3.5 h-3.5 shrink-0"
                      />
                      <span className="truncate">{sec.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="printable-clinic-report bg-white border border-[#D5C7F2] rounded-2xl overflow-hidden shadow-xl print:border-0 print:rounded-none print:shadow-none text-[11px] leading-snug text-[#170F26]">
              {/* Official Clinic Letterhead */}
              <div className="bg-[#23084E] text-white px-6 py-4 print:px-5 print:py-3.5 border-b-4 border-[#5B21B6] print-avoid-break">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#DDD6FE]">
                      Department of Physiotherapy · Clinical Record
                    </div>
                    <h3 className="font-display text-xl font-bold tracking-tight leading-tight">
                      {cms.clinicProfile.brandName.en}
                    </h3>
                    <div className="text-[10.5px] text-[#EDE9FE]">
                      {cms.clinicProfile.locationValue.en} · Tel: {cms.clinicProfile.phoneValue}
                    </div>
                  </div>
                  <div className="border border-white/25 bg-white/10 rounded-lg px-3.5 py-2 text-right font-mono shrink-0 min-w-[185px]">
                    <div className="text-[9.5px] uppercase tracking-wider text-[#DDD6FE] font-sans font-semibold">
                      {printableAssessment.assessmentType}
                    </div>
                    <div className="font-bold text-sm tracking-wide mt-0.5">
                      {printableAssessment.assessmentCode}
                    </div>
                    <div className="text-[10px] text-[#EDE9FE]">
                      Date: {printableAssessment.dateOfReference || '—'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-5 sm:p-6 print:p-4 space-y-3.5">
                {selectedSections.length === 0 && (
                  <div className="no-print p-6 text-center rounded-xl border border-dashed border-[#D5C7F2] text-xs text-[#6B5B87]">
                    No sections selected. Tick one or more sections above (or click Select All) to preview, print, share, or download.
                  </div>
                )}

                {/* 1. Patient Identification */}
                {hasSection('identification') && (
                <section className="print-avoid-break">
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] border-b-0 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#23084E]">
                    1. Patient Identification
                  </div>
                  <table className="w-full border-collapse table-fixed text-[10.5px]">
                    <tbody>
                      <tr>
                        <th className="w-[18%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Patient Name
                        </th>
                        <td className="w-[32%] border border-[#D5C7F2] px-2.5 py-1.5 font-semibold">
                          {printableAssessment.patientName || '—'}
                        </td>
                        <th className="w-[18%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          UHID / Code
                        </th>
                        <td className="w-[32%] border border-[#D5C7F2] px-2.5 py-1.5 font-mono font-semibold">
                          {printableAssessment.patientCode || 'OPD'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Age / Gender
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.patientAge} yrs / {printableAssessment.patientGender}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          IP / OP No.
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 font-mono">
                          {printableAssessment.ipOpNumber || 'OPD'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Ward / Bed No.
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.wardBedNo || 'Outpatient'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Phone
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 font-mono">
                          {printableAssessment.patientPhone || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Referred By
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.referredBy || 'Self'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Ref. Date
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 font-mono">
                          {printableAssessment.dateOfReference || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Provisional Diagnosis
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5 font-semibold text-[#23084E]">
                          {printableAssessment.provisionalDiagnosis || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
                )}

                {/* 2. Vital Signs */}
                {hasSection('vitals') && (
                <section className="print-avoid-break">
                  <div className="bg-[#5B21B6] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider">
                    2. Vital Signs
                  </div>
                  <table className="w-full border-collapse table-fixed text-center text-[9.5px]">
                    <thead>
                      <tr className="bg-[#F3EEFC] text-[#23084E]">
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">BP</th>
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">Pulse</th>
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">RR</th>
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">SpO2</th>
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">Temp (°F)</th>
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">Wt (kg)</th>
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">Ht (cm)</th>
                        <th className="border border-[#D5C7F2] py-1 px-1.5 font-bold">BMI</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      <tr>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-semibold">
                          {printableAssessment.vitals.bp || '—'}
                        </td>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-semibold">
                          {printableAssessment.vitals.pulseRate || '—'}
                        </td>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-semibold">
                          {printableAssessment.vitals.respiratoryRate || '—'}
                        </td>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-semibold">
                          {printableAssessment.vitals.spo2
                            ? `${printableAssessment.vitals.spo2}%`
                            : '—'}
                        </td>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-semibold">
                          {printableAssessment.vitals.temp || '—'}
                        </td>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-semibold">
                          {printableAssessment.vitals.weightKg || '—'}
                        </td>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-semibold">
                          {printableAssessment.vitals.heightCm || '—'}
                        </td>
                        <td className="border border-[#D5C7F2] py-1.5 px-1.5 font-bold text-[#5B21B6]">
                          {printableAssessment.vitals.bmi || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
                )}

                {/* 3. Clinical History & Status */}
                {hasSection('clinicalHistory') && (
                <section className="print-avoid-break">
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] border-b-0 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#23084E]">
                    3. Clinical History &amp; Functional Status
                  </div>
                  <table className="w-full border-collapse table-fixed text-[10.5px]">
                    <tbody>
                      <tr>
                        <th className="w-[24%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Chief Complaints
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.chiefComplaints || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Consciousness Level
                        </th>
                        <td className="w-[26%] border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.consciousnessLevel || '—'}
                        </td>
                        <th className="w-[20%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Etiology / Trauma
                        </th>
                        <td className="w-[30%] border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.traumaType || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Mode of Ambulation
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.modeOfAmbulation || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Past Medical / Surgical Hx
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.pastMedicalSurgicalHistory || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Personal History
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.personalHistory || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
                )}

                {/* 4. Pain History & 0-10 NRS */}
                {hasSection('painHistory') && (
                <section className="print-avoid-break">
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] border-b-0 px-3 py-1.5 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#23084E]">
                    <span>4. Pain History &amp; Rating</span>
                    <span className="font-mono text-[#5B21B6] normal-case tracking-normal text-[10.5px]">
                      0–10 NRS: {printableAssessment.painHistory.score}/10 · Sleep Disturbance:{' '}
                      {printableAssessment.sleepDisturbance}
                    </span>
                  </div>
                  <table className="w-full border-collapse table-fixed text-[10.5px]">
                    <tbody>
                      <tr>
                        <th className="w-[18%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          1. Site
                        </th>
                        <td className="w-[32%] border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.site || '—'}
                        </td>
                        <th className="w-[18%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          2. Side
                        </th>
                        <td className="w-[32%] border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.side || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          3. Onset
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.onset || '—'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          4. Duration
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.duration || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          5. Type
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.type || '—'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          8. Pattern
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.pattern || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          6. Aggravating (AF)
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.aggravatingFactors || '—'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          7. Relieving (RF)
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.relievingFactors || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          9. Intensity Desc.
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.painHistory.intensity || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
                )}

                {/* Optional Recorded Pain Diagram & VAS Sheet */}
                {hasSection('painDiagram') &&
                  printableAssessment.painHistory.painDiagram &&
                  ((printableAssessment.painHistory.painDiagram.marks?.length || 0) > 0 ||
                    (printableAssessment.painHistory.painDiagram.arrows?.length || 0) > 0 ||
                    (printableAssessment.painHistory.painDiagram.pins?.length || 0) > 0 ||
                    (printableAssessment.painHistory.painDiagram.freehand?.length || 0) > 0 ||
                    (printableAssessment.painHistory.painDiagram.vasLines || []).some(
                      (v) => v.value !== null
                    )) && (
                    <div className="print-avoid-break">
                      <PainDiagramVasPanel
                        value={printableAssessment.painHistory.painDiagram}
                        readOnly
                      />
                    </div>
                  )}

                {/* 5. Observation, Inspection & Palpation */}
                {hasSection('observation') && (
                <section className="print-avoid-break">
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] border-b-0 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#23084E]">
                    5. Observation, Inspection &amp; Palpation
                  </div>
                  <table className="w-full border-collapse table-fixed text-[10.5px]">
                    <tbody>
                      <tr>
                        <th className="w-[18%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Observation
                        </th>
                        <td className="w-[32%] border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.observation || '—'}
                        </td>
                        <th className="w-[18%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          General Inspection
                        </th>
                        <td className="w-[32%] border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.generalInspection || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Posture
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.posture || '—'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Attitude of Limb
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top">
                          {printableAssessment.attitudeOfLimb || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Breathing Pattern
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.breathingPattern || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Local Inspection
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5">
                          <LocalInspectionStructuredSection
                            flags={printableAssessment.localInspectionFlags}
                            allFlags={LOCAL_INSPECTION_OPTIONS}
                            details={printableAssessment.localInspectionDetails || []}
                            notes={printableAssessment.localInspectionNotes}
                            readOnly
                          />
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E]">
                          Palpation
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5">
                          {printableAssessment.palpationFlags.join(', ') || 'None noted'}
                          {printableAssessment.palpationNotes
                            ? ` — ${printableAssessment.palpationNotes}`
                            : ''}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
                )}

                {/* Optional Recorded Posture Analysis Sheet */}
                {hasSection('postureAnalysis') &&
                  printableAssessment.examination.postureAnalysis &&
                  ((printableAssessment.examination.postureAnalysis.findings?.length || 0) > 0 ||
                    Boolean(printableAssessment.examination.postureAnalysis.notes?.trim()) ||
                    (printableAssessment.examination.postureAnalysis.marks?.length || 0) > 0 ||
                    (printableAssessment.examination.postureAnalysis.lines?.length || 0) > 0 ||
                    (printableAssessment.examination.postureAnalysis.freehand?.length || 0) > 0) && (
                    <div className="print-avoid-break">
                      <PostureAnalysisPanel
                        value={printableAssessment.examination.postureAnalysis}
                        readOnly
                      />
                    </div>
                  )}

                {/* Optional Palpation Trigger Point Diagrams */}
                {hasSection('palpationDiagrams') &&
                  printableAssessment.palpationDiagrams && (
                    <div className="print-avoid-break">
                      <PalpationTriggerDiagramsPanel
                        value={printableAssessment.palpationDiagrams}
                        readOnly
                      />
                    </div>
                  )}

                {/* 6. 9-Point Physical Examination */}
                {hasSection('examination') && (
                <section className="print-avoid-break">
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] border-b-0 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#23084E]">
                    6. Detailed Physical Examination
                  </div>
                  <table className="w-full border-collapse table-fixed text-[10.5px]">
                    <tbody>
                      <tr>
                        <th className="w-[24%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          1. Movement Exam
                        </th>
                        <td className="w-[26%] border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.movementExam || '—'}
                        </td>
                        <th className="w-[22%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          2. Chest Expansion
                        </th>
                        <td className="w-[28%] border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.chestExpansion || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          3. Muscle Power (MMT)
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.musclePower || '—'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          4. Muscle Tone
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.muscleTone || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          5. Reflex
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.reflex || '—'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          6. Limb Length
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.limbLength || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          7. Girth Measurement
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.girthMeasurement || '—'}
                        </td>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          8. Lung Auscultation
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 align-top whitespace-pre-wrap">
                          {printableAssessment.examination.lungAuscultation || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          9. Functional Evaluation
                        </th>
                        <td colSpan={3} className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.examination.functionalEvaluation || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
                )}

                {/* Myotome Chart & Structured Detailed Exam Findings */}
                {hasSection('myotomeAndStructured') &&
                  printableAssessment.examination.structuredExam && (
                    <div className="print-avoid-break">
                      <MyotomeAndStructuredExamPanel
                        value={printableAssessment.examination.structuredExam}
                        readOnly
                      />
                    </div>
                  )}

                {/* 7. Investigation, Management & Prognosis */}
                {hasSection('management') && (
                <section className="print-avoid-break">
                  <div className="bg-[#5B21B6] text-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider">
                    7. Investigation, Physiotherapy Management &amp; Prognosis
                  </div>
                  <table className="w-full border-collapse table-fixed text-[10.5px]">
                    <tbody>
                      <tr>
                        <th className="w-[26%] border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Investigation
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.investigation || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Post-Op / Immob. Complications
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.postOpComplications || 'None'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Management ({printableAssessment.managementType})
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.physiotherapyManagement || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Treatment Plan
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.treatmentPlan || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Course of Treatment
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.courseOfTreatment || '—'}
                        </td>
                      </tr>
                      <tr>
                        <th className="border border-[#D5C7F2] bg-[#FAF8FF] px-2.5 py-1.5 text-left font-bold text-[#23084E] align-top">
                          Prognosis
                        </th>
                        <td className="border border-[#D5C7F2] px-2.5 py-1.5 whitespace-pre-wrap">
                          {printableAssessment.prognosis || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </section>
                )}

                {/* 8. Clinician Sign-Off */}
                {hasSection('signOff') && (
                <section className="print-avoid-break pt-1">
                  <div className="bg-[#F3EEFC] border border-[#D5C7F2] border-b-0 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#23084E]">
                    8. Clinician Authorization &amp; Sign-Off
                  </div>
                  <div className="grid grid-cols-2 border border-[#D5C7F2]">
                    <div className="p-3.5 border-r border-[#D5C7F2] flex flex-col justify-between min-h-[86px]">
                      <div className="text-[10px] uppercase tracking-wider text-[#4D3F68] font-bold">
                        Assessed By (Physiotherapist)
                      </div>
                      <div className="mt-7 pt-1.5 border-t border-[#8B7AA8]">
                        <div className="font-bold text-[#23084E]">
                          {printableAssessment.assessedBy || '—'}
                        </div>
                        <div className="font-mono text-[10px] text-[#4D3F68]">
                          Date &amp; Time: {printableAssessment.assessedDateTime || '—'}
                        </div>
                      </div>
                    </div>
                    <div className="p-3.5 flex flex-col justify-between min-h-[86px]">
                      <div className="text-[10px] uppercase tracking-wider text-[#4D3F68] font-bold">
                        Consultant Physiotherapist / Seal
                      </div>
                      <div className="mt-7 pt-1.5 border-t border-[#8B7AA8]">
                        <div className="font-bold text-[#23084E]">
                          {printableAssessment.consultantPhysiotherapist || '—'}
                        </div>
                        <div className="font-mono text-[10px] text-[#4D3F68]">
                          Date &amp; Time: {printableAssessment.consultantDateTime || '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
                )}

                {/* Subtle Confidential Footer */}
                <div className="pt-2 border-t border-[#E5DDF5] flex items-center justify-between gap-2 text-[9.5px] text-[#6B5B87]">
                  <span className="font-mono">
                    {printableAssessment.assessmentCode} · {printableAssessment.patientName} ·
                    Confidential Clinical Record
                  </span>
                  <span>{cms.clinicProfile.brandName.en} · Department of Physiotherapy</span>
                </div>
              </div>
            </div>

            <div className="no-print bg-white/95 border border-[#E5DDF5] rounded-xl p-3 space-y-2.5">
              {/* Share Selected Channels */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#F3EEFC]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[#23084E] mr-1">
                    Share Selected:
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleShareSelected(printableAssessment, 'whatsapp')}
                    disabled={selectedSections.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareSelected(printableAssessment, 'email')}
                    disabled={selectedSections.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#311268] disabled:opacity-40 text-white text-[11px] font-semibold"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Email
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareSelected(printableAssessment, 'copy')}
                    disabled={selectedSections.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] disabled:opacity-40 text-[#23084E] text-[11px] font-semibold"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#5B21B6]" />
                    Copy Text
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareSelected(printableAssessment, 'native')}
                    disabled={selectedSections.length === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] hover:border-[#5B21B6] disabled:opacity-40 text-[#23084E] text-[11px] font-semibold"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#5B21B6]" />
                    Share
                  </button>
                </div>
              </div>

              {/* Download Selected Formats + Print */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[#23084E] mr-1">
                    Download Selected:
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
                      disabled={selectedSections.length === 0}
                      onClick={() =>
                        triggerAssessmentDownload(printableAssessment, fmt, selectedSections)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] disabled:opacity-40 text-[#5B21B6] text-[11px] font-semibold"
                    >
                      <Download className="w-3 h-3" />
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setPrintableAssessment(null)}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-white border border-[#E5DDF5] text-[#23084E] text-xs font-semibold"
                  >
                    <X className="w-3.5 h-3.5" />
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={selectedSections.length === 0}
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] disabled:opacity-40 text-white text-xs font-semibold"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {selectedSections.length === ALL_ASSESSMENT_SECTIONS.length
                      ? 'Print Official Sheet'
                      : `Print Selected (${selectedSections.length})`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal */}
      {confirmDeleteItem && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5DDF5] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[#23084E]">
                  Delete Initial Assessment?
                </h4>
                <p className="text-xs text-[#4D3F68] mt-1">
                  Permanently remove assessment{' '}
                  <strong className="font-mono">{confirmDeleteItem.assessmentCode}</strong> for{' '}
                  <strong>{confirmDeleteItem.patientName}</strong>? This cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="px-4 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Delete Assessment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
