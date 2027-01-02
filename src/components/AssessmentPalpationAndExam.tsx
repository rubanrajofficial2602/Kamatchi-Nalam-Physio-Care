import { Plus, Trash2 } from 'lucide-react';
import type {
  DetailedExamStructuredData,
  LocalInspectionDetail,
  MmtMuscleEntry,
  PalpationDiagramsData,
} from '../types/clinicDesk';
import { AnnotatableDiagram } from './AnnotatableDiagram';

export const TRIGGER_POINTS_TORSO_IMAGE =
  '/assets/aistudio/WhatsApp_Image_2027-01-02_at_10.36.56_AM_f0eb6dab.jpeg';
export const TRIGGER_POINTS_EXTREMITIES_IMAGE =
  '/assets/aistudio/WhatsApp_Image_2027-01-02_at_10.37.08_AM_37f2a5f4.jpeg';
export const MYOTOME_CHART_IMAGE = '/assets/aistudio/image_ff587fea.png';
export const DERMATOME_CHART_IMAGE = '/assets/aistudio/image_703987ae.png';

export const INTENSITY_DESCRIPTION_OPTIONS = [
  'Mild',
  'Moderate',
  'Severe',
  'Mild at rest / Moderate on activity',
  'Moderate at rest / Severe on weight bearing',
  'Severe on weight bearing',
  'Intermittent mild to moderate',
  'Constant severe pain',
  'Excruciating / Unbearable',
  'Other',
];

export const LOCAL_INSPECTION_SIDE_OPTIONS = [
  'Right (R)',
  'Left (L)',
  'Bilateral (B/L)',
  'Central / Midline',
  'Anterior',
  'Posterior',
  'Medial',
  'Lateral',
];

export const LOCAL_INSPECTION_MUSCLE_OPTIONS = [
  'Upper Trapezius',
  'Middle / Lower Trapezius',
  'Levator Scapulae',
  'Sternocleidomastoid (SCM)',
  'Scalenes',
  'Deltoid',
  'Supraspinatus',
  'Infraspinatus / Teres Minor',
  'Subscapularis',
  'Pectoralis Major / Minor',
  'Biceps Brachii',
  'Triceps Brachii',
  'Forearm Flexors / Extensors',
  'Rhomboids',
  'Latissimus Dorsi',
  'Erector Spinae / Paraspinal',
  'Quadratus Lumborum (QL)',
  'Multifidus',
  'Rectus Abdominis / Obliques',
  'Iliopsoas',
  'Gluteus Maximus',
  'Gluteus Medius / Minimus',
  'Piriformis',
  'Tensor Fasciae Latae (TFL)',
  'Quadriceps (Rectus Femoris / VMO)',
  'Hamstrings',
  'Adductors',
  'Gastrocnemius',
  'Soleus',
  'Tibialis Anterior',
  'Peroneals',
  'Plantar Fascia / Intrinsic Foot',
  'Other / Region',
];

export const LOCAL_INSPECTION_SKIN_TEXTURE_OPTIONS = [
  'Normal',
  'Tense',
  'Fibrous',
  'Swollen',
  'Hot',
  'Cold',
  'Dryness',
  'Sand Paper',
  'Slightly Harsh',
  'Presence of Hydrosis',
  'Increased Fluid',
  'Other',
];

const END_FEEL_JOINT_OPTIONS = [
  'Cervical Spine',
  'Thoracic Spine',
  'Lumbar Spine',
  'Sacroiliac (SI) Joint',
  'Temporomandibular Joint (TMJ)',
  'Shoulder (Glenohumeral)',
  'Acromioclavicular / Sternoclavicular',
  'Elbow (Humeroulnar / Radiohumeral)',
  'Forearm (Radioulnar)',
  'Wrist (Radiocarpal)',
  'Hand / MCP / PIP / DIP',
  'Hip',
  'Knee (Tibiofemoral / Patellofemoral)',
  'Ankle (Talocrural)',
  'Subtalar / Foot / MTP',
  'Other',
];

const EXAM_SIDE_OPTIONS = [
  'Right (R)',
  'Left (L)',
  'Bilateral (B/L)',
  'Central / Midline',
];

const EXAM_SITE_OPTIONS = [
  'Cervical / Neck',
  'Shoulder / Upper Arm',
  'Elbow / Forearm',
  'Wrist / Hand / Fingers',
  'Upper Back / Thoracic',
  'Lower Back / Lumbar',
  'Sacral / Gluteal / Pelvic',
  'Anterior Thigh (L2–L3)',
  'Medial Thigh / Knee (L3–L4)',
  'Medial Leg / Foot (L4)',
  'Lateral Leg / Dorsum of Foot (L5)',
  'Posterior Leg / Lateral Foot (S1)',
  'Posterior Thigh / Perineum (S2–S5)',
  'Head / Face / Scalp',
  'Chest / Abdomen',
  'Biceps Tendon (C5–C6)',
  'Triceps Tendon (C7)',
  'Brachioradialis (C5–C6)',
  'Patellar / Knee Jerk (L3–L4)',
  'Achilles / Ankle Jerk (S1)',
  'Plantar Sole (Babinski)',
  'Other',
];

const JOINT_WISE_MUSCLES: Record<string, string[]> = {
  'Cervical Spine': ['Sternocleidomastoid (SCM)', 'Scalenes', 'Upper Trapezius', 'Levator Scapulae', 'Deep Neck Flexors', 'Cervical Extensors'],
  'Thoracic Spine': ['Middle Trapezius', 'Lower Trapezius', 'Rhomboids', 'Erector Spinae (Thoracic)', 'Serratus Anterior'],
  'Lumbar Spine': ['Rectus Abdominis', 'Obliques', 'Transversus Abdominis', 'Erector Spinae (Lumbar)', 'Multifidus', 'Quadratus Lumborum (QL)'],
  'Shoulder (Glenohumeral)': ['Deltoid (Anterior / Middle / Posterior)', 'Supraspinatus', 'Infraspinatus', 'Teres Minor', 'Subscapularis', 'Pectoralis Major', 'Latissimus Dorsi', 'Teres Major'],
  'Elbow (Humeroulnar / Radiohumeral)': ['Biceps Brachii', 'Brachialis', 'Brachioradialis', 'Triceps Brachii', 'Anconeus'],
  'Forearm (Radioulnar)': ['Pronator Teres', 'Pronator Quadratus', 'Supinator', 'Biceps Brachii'],
  'Wrist (Radiocarpal)': ['Flexor Carpi Radialis', 'Flexor Carpi Ulnaris', 'Extensor Carpi Radialis Longus/Brevis', 'Extensor Carpi Ulnaris'],
  'Hand / MCP / PIP / DIP': ['Flexor Digitorum Superficialis/Profundus', 'Extensor Digitorum', 'Lumbricals', 'Interossei', 'Thenar Group', 'Hypothenar Group'],
  'Hip': ['Iliopsoas', 'Gluteus Maximus', 'Gluteus Medius', 'Gluteus Minimus', 'Piriformis', 'Tensor Fasciae Latae (TFL)', 'Adductor Longus/Magnus/Brevis', 'Sartorius'],
  'Knee (Tibiofemoral / Patellofemoral)': ['Quadriceps (Rectus Femoris / VMO / VL / VI)', 'Hamstrings (Biceps Femoris / Semitendinosus / Semimembranosus)', 'Popliteus', 'Gracilis'],
  'Ankle (Talocrural)': ['Gastrocnemius', 'Soleus', 'Tibialis Anterior', 'Tibialis Posterior', 'Peroneus Longus / Brevis'],
  'Subtalar / Foot / MTP': ['Extensor Hallucis Longus (EHL)', 'Flexor Hallucis Longus', 'Extensor Digitorum Longus/Brevis', 'Flexor Digitorum Longus/Brevis', 'Intrinsic Foot Muscles'],
};

const RESISTED_MUSCLE_OPTIONS = [
  ...LOCAL_INSPECTION_MUSCLE_OPTIONS.filter((m) => m !== 'Other / Region'),
  'Extensor Hallucis Longus (EHL)',
  'Tibialis Posterior',
  'Brachioradialis',
  'Wrist Flexors',
  'Wrist Extensors',
  'Hip External Rotators',
  'Hip Internal Rotators',
  'Other',
];

const END_FEEL_OPTIONS = [
  'Normal - Bone to Bone',
  'Normal - Soft Tissue Approximation',
  'Normal - Tissue Stretch',
  'Abnormal - Early Muscle Spasm',
  'Abnormal - Late Muscle Spasm',
  'Abnormal - Hard Capsular',
  'Abnormal - Soft Capsular',
  'Abnormal - Bone to Bone',
  'Abnormal - Empty',
  'Abnormal - Springy Block',
  'Other',
];

const CAPSULAR_PATTERN_OPTIONS = [
  'Absent / Non-Capsular Pattern',
  'Present - Glenohumeral (ER > Abd > IR)',
  'Present - Elbow (Flex > Ext)',
  'Present - Wrist (Flex = Ext)',
  'Present - Hip (Flex > Abd > IR)',
  'Present - Knee (Flex > Ext)',
  'Present - Ankle (PF > DF)',
  'Present - Cervical Spine (SB = Rot > Ext)',
  'Present - Lumbar Spine (SB = Rot > Ext)',
  'Present - STJ (Inv > Ev)',
  'Present - 1st MTP (Ext > Flex)',
  'Other',
];

const MMT_MRC_OPTIONS = [
  '0/5 — No palpable or visible contraction',
  '1/5 — Trace / Flicker of contraction',
  '2-/5 — Partial ROM with gravity eliminated',
  '2/5 — Full ROM with gravity eliminated',
  '2+/5 — Initiates ROM against gravity',
  '3-/5 — Partial ROM against gravity',
  '3/5 — Full ROM against gravity (no resistance)',
  '3+/5 — Full ROM against gravity + slight resistance',
  '4-/5 — Full ROM against mild resistance',
  '4/5 — Full ROM against moderate resistance',
  '4+/5 — Full ROM against strong (near-full) resistance',
  '5/5 — Normal full ROM against maximal resistance',
];

const RESISTED_PAIN_QUALITY_OPTIONS = [
  'No pain on contraction',
  'Mild aching pain on contraction',
  'Moderate sharp pain on contraction',
  'Severe pain inhibiting contraction',
  'Painful catching / twinge',
  'Dull throbbing pain',
  'Burning pain',
  'Radiating pain on contraction',
  'Other',
];

const RESISTED_STRENGTH_OPTIONS = [
  'Strong & Painless (Normal)',
  'Strong & Painful (Minor lesion of contractile tissue)',
  'Weak & Painless (Neurological deficit / Complete rupture)',
  'Weak & Painful (Major lesion / Fracture / Partial tear)',
  'All movements painful (Severe irritability / Non-organic)',
];

const RESISTED_CONTRACTION_TYPES = [
  'Isometric',
  'Concentric',
  'Eccentric',
  'Concentric & Eccentric',
  'All types painful',
  'None / Painless',
];

const JOINT_MOVEMENTS_OPTIONS = [
  'Loose packed position (Resting / Open packed)',
  'Close packed position (Maximal congruency)',
  'Both loose & close packed assessed — Normal',
  'Hypomobile in loose packed position',
  'Hypomobile in close packed position',
  'Hypermobile / Instability noted',
  'Painful at end-range close packed position',
  'Other',
];

const SENSORY_SUPERFICIAL_OPTIONS = [
  'Intact (Pain, Temperature, Light touch, Pressure)',
  'Impaired — Pain',
  'Impaired — Temperature',
  'Impaired — Light touch',
  'Impaired — Pressure',
  'Hypoaesthesia (Diminished)',
  'Hyperaesthesia (Increased)',
  'Allodynia / Dysaesthesia',
  'Absent / Anaesthesia',
  'Not Tested',
];

const SENSORY_DEEP_OPTIONS = [
  'Intact (Movement sense & Position sense)',
  'Impaired — Movement sense (Kinesthesia)',
  'Impaired — Position sense (Proprioception)',
  'Absent — Deep sensations',
  'Not Tested',
];

const SENSORY_COMBINED_OPTIONS = [
  'Intact (Stereognosis, Tactile Localization, Two Point Discrimination, Graphesthesia)',
  'Impaired — Stereognosis',
  'Impaired — Tactile Localization',
  'Impaired — Two Point Discrimination',
  'Impaired — Graphesthesia',
  'Absent / Severely Impaired',
  'Not Tested',
];

const SENSORY_MRC_OPTIONS = [
  'S0 : No sensation',
  'S1 : Deep Proprioception',
  'S2 : Skin touch, pain thermal sensation',
  'S3 : S2 with accurate localization but deficient stereognosis, cold sensitivity, hypersensitivity often present',
  'S3+ : Object and texture recognition but not normal sensation, good but not normal two point discrimination',
  'S4 : Normal sensations',
];

const REFLEX_SUPERFICIAL_OPTIONS = [
  'Normal / Intact (Corneal, Abdominal, Plantar, Cremasteric)',
  'Plantar — Flexor (Normal)',
  'Plantar — Extensor (Babinski Positive)',
  'Abdominal — Absent / Diminished',
  'Corneal — Present / Normal',
  'Cremasteric — Present / Normal',
  'Not Tested',
];

const REFLEX_DEEP_OPTIONS = [
  'All Tested Normal (Biceps, Triceps, Knee Jerk, Ankle Jerk)',
  'Biceps (C5-C6) — Abnormal',
  'Triceps (C7) — Abnormal',
  'Babinski Reflex — Positive',
  'Knee Jerk (L3-L4) — Abnormal',
  'Ankle Jerk (S1) — Abnormal',
  'Multiple DTRs Diminished / Brisk',
  'Not Tested',
];

const REFLEX_CLONUS_OPTIONS = [
  'Absent',
  'Present — Unsustained (1–3 beats)',
  'Present — Sustained (≥4 beats)',
  'Not Tested',
];

const REFLEX_GRADING_OPTIONS = [
  '0 : Absent',
  '1 : Diminished',
  '2 : Normal',
  '3 : Brisk',
  '4 : Exaggerated',
];

const DERMATOME_MYOTOME_OPTIONS = [
  'Intact / No focal deficit (All levels)',
  'Cervical (C4–T1) — Dermatomal / Myotomal deficit',
  'Thoracic (T1–T12) — Dermatomal deficit',
  'Lumbar (L1–L5) — Dermatomal / Myotomal deficit',
  'Sacral (S1–S5) — Dermatomal / Myotomal deficit',
  'L4 — Medial leg / Knee extension & Dorsiflexion',
  'L5 — Lateral leg / Great toe extension',
  'S1 — Lateral foot / Plantarflexion',
  'C5 — Lateral arm / Shoulder abduction',
  'C6 — Lateral forearm/thumb / Elbow flexion & Wrist ext',
  'C7 — Middle finger / Elbow extension',
  'C8 — Medial hand / Finger flexion',
  'T1 — Medial forearm / Finger abduction',
  'Other',
];

const LIMB_LENGTH_STATUS_OPTIONS = [
  'Equal bilaterally (No discrepancy)',
  'Right limb shorter',
  'Left limb shorter',
  'Right limb longer',
  'Left limb longer',
  'Not Assessed',
];

export function emptyPalpationDiagrams(): PalpationDiagramsData {
  return {
    torsoStrokes: [],
    extremitiesStrokes: [],
    torsoNotes: '',
    extremitiesNotes: '',
  };
}

export function normalizePalpationDiagrams(
  data?: PalpationDiagramsData | null
): PalpationDiagramsData {
  if (!data) return emptyPalpationDiagrams();
  return {
    torsoStrokes: Array.isArray(data.torsoStrokes) ? data.torsoStrokes : [],
    extremitiesStrokes: Array.isArray(data.extremitiesStrokes) ? data.extremitiesStrokes : [],
    torsoNotes: data.torsoNotes || '',
    extremitiesNotes: data.extremitiesNotes || '',
  };
}

export function emptyStructuredExam(): DetailedExamStructuredData {
  return {
    endFeelJoint: '',
    endFeelJointOther: '',
    endFeel: '',
    endFeelOther: '',
    capsularPatterns: '',
    capsularPatternsOther: '',
    mmtMrcGrading: '',
    mmtNotes: '',
    mmtEntries: [],
    resistedMuscle: '',
    resistedMuscleOther: '',
    resistedPainQuality: '',
    resistedPainQualityOther: '',
    resistedStrength: '',
    resistedContractionType: '',
    jointMovements: '',
    jointMovementsOther: '',
    sensorySide: '',
    sensorySite: '',
    sensorySiteOther: '',
    sensorySuperficial: '',
    sensoryDeep: '',
    sensoryCombined: '',
    sensoryMrcGrading: '',
    reflexSide: '',
    reflexSite: '',
    reflexSiteOther: '',
    reflexSuperficial: '',
    reflexDeep: '',
    reflexClonus: '',
    reflexGrading: '',
    dermatomesMyotomes: '',
    dermatomesMyotomesOther: '',
    dermatomesMyotomesNotes: '',
    dermatomeStrokes: [],
    dermatomeNotes: '',
    limbLengthApparent: '',
    limbLengthApparentCm: '',
    limbLengthTrue: '',
    limbLengthTrueCm: '',
    specialTests: '',
    myotomeStrokes: [],
    myotomeNotes: '',
  };
}

export function normalizeStructuredExam(
  data?: DetailedExamStructuredData | null
): DetailedExamStructuredData {
  return {
    ...emptyStructuredExam(),
    ...(data || {}),
    mmtEntries: Array.isArray(data?.mmtEntries) ? data!.mmtEntries! : [],
    dermatomeStrokes: Array.isArray(data?.dermatomeStrokes) ? data!.dermatomeStrokes! : [],
    myotomeStrokes: Array.isArray(data?.myotomeStrokes) ? data!.myotomeStrokes! : [],
  };
}

export function formatLocalInspectionDetailsSummary(
  details?: LocalInspectionDetail[] | null
): string {
  if (!Array.isArray(details) || details.length === 0) return '';
  return details
    .map((d) => {
      const texture =
        d.skinTexture === 'Other' && d.skinTextureOther?.trim()
          ? `Other (${d.skinTextureOther.trim()})`
          : d.skinTexture;
      return [d.side, d.muscle, texture].filter(Boolean).join(' · ');
    })
    .filter(Boolean)
    .join('; ');
}

export function formatStructuredExamLines(
  data?: DetailedExamStructuredData | null
): { label: string; value: string }[] {
  const s = normalizeStructuredExam(data);
  const rows: { label: string; value: string }[] = [];
  const valOrOther = (val?: string, other?: string) =>
    !val ? '' : val === 'Other' && other?.trim() ? `Other: ${other.trim()}` : val;

  const endFeelJoint = valOrOther(s.endFeelJoint, s.endFeelJointOther);
  const endFeel = valOrOther(s.endFeel, s.endFeelOther);
  if (endFeelJoint || endFeel) {
    rows.push({
      label: 'End Feel',
      value: [endFeelJoint ? `Joint: ${endFeelJoint}` : '', endFeel].filter(Boolean).join(' · '),
    });
  }
  const caps = valOrOther(s.capsularPatterns, s.capsularPatternsOther);
  if (caps) rows.push({ label: 'Capsular Patterns', value: caps });
  const mmtEntryText = (s.mmtEntries || [])
    .map((m) => {
      const mName =
        m.muscle === 'Other' && m.muscleOther?.trim() ? m.muscleOther.trim() : m.muscle;
      return [m.joint, m.side, mName, m.grade, m.notes?.trim() ? `(${m.notes.trim()})` : '']
        .filter(Boolean)
        .join(' · ');
    })
    .filter(Boolean)
    .join('\n');
  if (mmtEntryText || s.mmtMrcGrading || s.mmtNotes) {
    rows.push({
      label: 'Manual Muscle Testing (MRC)',
      value: [
        mmtEntryText,
        [s.mmtMrcGrading, s.mmtNotes].filter(Boolean).join(' — '),
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }
  const resMuscle = valOrOther(s.resistedMuscle, s.resistedMuscleOther);
  const resParts = [
    resMuscle ? `Muscle: ${resMuscle}` : '',
    valOrOther(s.resistedPainQuality, s.resistedPainQualityOther),
    s.resistedStrength ? `Strength: ${s.resistedStrength}` : '',
    s.resistedContractionType ? `Contraction: ${s.resistedContractionType}` : '',
  ].filter(Boolean);
  if (resParts.length > 0) rows.push({ label: 'Resisted Isometrics', value: resParts.join(' · ') });
  const jm = valOrOther(s.jointMovements, s.jointMovementsOther);
  if (jm) rows.push({ label: 'Joint Movements', value: jm });
  const sensSite = valOrOther(s.sensorySite, s.sensorySiteOther);
  const sensParts = [
    s.sensorySide ? `Side: ${s.sensorySide}` : '',
    sensSite ? `Site: ${sensSite}` : '',
    s.sensorySuperficial ? `Superficial: ${s.sensorySuperficial}` : '',
    s.sensoryDeep ? `Deep: ${s.sensoryDeep}` : '',
    s.sensoryCombined ? `Combined: ${s.sensoryCombined}` : '',
    s.sensoryMrcGrading ? `MRC: ${s.sensoryMrcGrading}` : '',
  ].filter(Boolean);
  if (sensParts.length > 0) rows.push({ label: 'Sensory Assessment', value: sensParts.join(' | ') });
  const refSite = valOrOther(s.reflexSite, s.reflexSiteOther);
  const refParts = [
    s.reflexSide ? `Side: ${s.reflexSide}` : '',
    refSite ? `Site: ${refSite}` : '',
    s.reflexSuperficial ? `Superficial: ${s.reflexSuperficial}` : '',
    s.reflexDeep ? `Deep: ${s.reflexDeep}` : '',
    s.reflexClonus ? `Clonus: ${s.reflexClonus}` : '',
    s.reflexGrading ? `Grading: ${s.reflexGrading}` : '',
  ].filter(Boolean);
  if (refParts.length > 0) rows.push({ label: 'Reflexes', value: refParts.join(' | ') });
  const dm = valOrOther(s.dermatomesMyotomes, s.dermatomesMyotomesOther);
  if (dm || s.dermatomesMyotomesNotes) {
    rows.push({
      label: 'Dermatomes & Myotomes',
      value: [dm, s.dermatomesMyotomesNotes].filter(Boolean).join(' — '),
    });
  }
  const llParts = [
    s.limbLengthApparent
      ? `Apparent: ${s.limbLengthApparent}${s.limbLengthApparentCm ? ` (${s.limbLengthApparentCm} cm)` : ''}`
      : '',
    s.limbLengthTrue
      ? `True: ${s.limbLengthTrue}${s.limbLengthTrueCm ? ` (${s.limbLengthTrueCm} cm)` : ''}`
      : '',
  ].filter(Boolean);
  if (llParts.length > 0) {
    rows.push({ label: 'Limb Length Discrepancies', value: llParts.join(' · ') });
  }
  if (s.specialTests?.trim()) {
    rows.push({ label: 'Special Tests', value: s.specialTests.trim() });
  }
  return rows;
}

/* -------------------------------------------------------------------------- */
/*  1. Local Inspection Findings (Toggle buttons + Add Finding dropdown rows) */
/* -------------------------------------------------------------------------- */
export function LocalInspectionStructuredSection({
  flags,
  allFlags,
  onToggleFlag,
  details,
  onChangeDetails,
  notes,
  onChangeNotes,
  readOnly = false,
}: {
  flags: string[];
  allFlags: string[];
  onToggleFlag?: (flag: string) => void;
  details: LocalInspectionDetail[];
  onChangeDetails?: (next: LocalInspectionDetail[]) => void;
  notes: string;
  onChangeNotes?: (next: string) => void;
  readOnly?: boolean;
}) {
  const safeDetails = Array.isArray(details) ? details : [];

  const handleAddRow = () => {
    const newRow: LocalInspectionDetail = {
      id: `loc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      side: '',
      muscle: '',
      skinTexture: '',
      skinTextureOther: '',
    };
    onChangeDetails?.([...safeDetails, newRow]);
  };

  const updateRow = (id: string, patch: Partial<LocalInspectionDetail>) => {
    onChangeDetails?.(
      safeDetails.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const removeRow = (id: string) => {
    onChangeDetails?.(safeDetails.filter((row) => row.id !== id));
  };

  if (readOnly) {
    return (
      <div className="space-y-1.5 text-[11px]">
        <div>
          <strong>Local Inspection:</strong>{' '}
          {[flags.join(', '), notes].filter(Boolean).join(' — ') || '—'}
        </div>
        {safeDetails.length > 0 && (
          <div className="rounded-lg border border-[#E5DDF5] overflow-hidden">
            <table className="w-full text-[10.5px]">
              <thead className="bg-[#FAF8FF] text-[#23084E]">
                <tr>
                  <th className="text-left px-2 py-1 font-bold">Side</th>
                  <th className="text-left px-2 py-1 font-bold">Muscle / Region</th>
                  <th className="text-left px-2 py-1 font-bold">Skin Texture</th>
                </tr>
              </thead>
              <tbody>
                {safeDetails.map((row) => (
                  <tr key={row.id} className="border-t border-[#E5DDF5]">
                    <td className="px-2 py-1">{row.side || '—'}</td>
                    <td className="px-2 py-1">{row.muscle || '—'}</td>
                    <td className="px-2 py-1">
                      {row.skinTexture === 'Other' && row.skinTextureOther?.trim()
                        ? `Other: ${row.skinTextureOther.trim()}`
                        : row.skinTexture || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-[#23084E]">Local Inspection Findings</div>
        <button
          type="button"
          onClick={handleAddRow}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-bold"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Local Finding
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {allFlags.map((flag) => {
          const active = flags.includes(flag);
          return (
            <button
              key={flag}
              type="button"
              onClick={() => onToggleFlag?.(flag)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                active
                  ? 'bg-[#23084E] text-white border-[#23084E]'
                  : 'bg-white text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
              }`}
            >
              {flag}
            </button>
          );
        })}
      </div>

      {safeDetails.length > 0 && (
        <div className="space-y-2">
          {safeDetails.map((row, idx) => (
            <div
              key={row.id}
              className="p-2.5 rounded-xl bg-[#FAF8FF] border border-[#D9CCF2] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs"
            >
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold text-[#4D3F68] mb-1">
                  Finding #{idx + 1} · Side
                </label>
                <select
                  value={row.side}
                  onChange={(e) => updateRow(row.id, { side: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg text-xs"
                >
                  <option value="">Select Side...</option>
                  {LOCAL_INSPECTION_SIDE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[10px] font-bold text-[#4D3F68] mb-1">
                  Muscle
                </label>
                <select
                  value={row.muscle}
                  onChange={(e) => updateRow(row.id, { muscle: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg text-xs"
                >
                  <option value="">Select Muscle...</option>
                  {LOCAL_INSPECTION_MUSCLE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[10px] font-bold text-[#4D3F68] mb-1">
                  Skin Texture
                </label>
                <select
                  value={row.skinTexture}
                  onChange={(e) =>
                    updateRow(row.id, {
                      skinTexture: e.target.value,
                      skinTextureOther:
                        e.target.value === 'Other' ? row.skinTextureOther || '' : '',
                    })
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg text-xs"
                >
                  <option value="">Select Skin Texture...</option>
                  {LOCAL_INSPECTION_SKIN_TEXTURE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-1 flex sm:justify-end">
                <button
                  type="button"
                  onClick={() => removeRow(row.id)}
                  title="Remove finding row"
                  className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {row.skinTexture === 'Other' && (
                <div className="sm:col-span-12">
                  <input
                    type="text"
                    value={row.skinTextureOther || ''}
                    onChange={(e) =>
                      updateRow(row.id, { skinTextureOther: e.target.value })
                    }
                    placeholder="Specify other skin texture finding..."
                    className="w-full px-2.5 py-1.5 bg-white border border-[#C4B5FD] rounded-lg text-xs"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <input
        type="text"
        value={notes}
        onChange={(e) => onChangeNotes?.(e.target.value)}
        placeholder="Additional local inspection details (site/grade)..."
        className="w-full px-3 py-2 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl text-xs"
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. Palpation Findings — Trigger Points Diagrams (Torso & Extremities)     */
/* -------------------------------------------------------------------------- */
export function PalpationTriggerDiagramsPanel({
  value,
  onChange,
  readOnly = false,
}: {
  value?: PalpationDiagramsData;
  onChange?: (next: PalpationDiagramsData) => void;
  readOnly?: boolean;
}) {
  const data = normalizePalpationDiagrams(value);
  const hasContent =
    data.torsoStrokes.length > 0 ||
    data.extremitiesStrokes.length > 0 ||
    Boolean(data.torsoNotes.trim()) ||
    Boolean(data.extremitiesNotes.trim());

  if (readOnly && !hasContent) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      {(!readOnly || data.torsoStrokes.length > 0 || data.torsoNotes.trim()) && (
        <AnnotatableDiagram
          title="Palpation Diagram — Trigger Points: Torso"
          subtitle="Upper Torso & Shoulder, Posterior Deep, Anterior-Posterior Referral"
          imageSrc={TRIGGER_POINTS_TORSO_IMAGE}
          imageAlt="Trigger Points Torso Chart"
          strokes={data.torsoStrokes}
          onChangeStrokes={(torsoStrokes) => onChange?.({ ...data, torsoStrokes })}
          notes={data.torsoNotes}
          onChangeNotes={(torsoNotes) => onChange?.({ ...data, torsoNotes })}
          notesPlaceholder="Optional torso trigger point / tenderness notes..."
          readOnly={readOnly}
          maxWidthClass="max-w-lg"
        />
      )}
      {(!readOnly || data.extremitiesStrokes.length > 0 || data.extremitiesNotes.trim()) && (
        <AnnotatableDiagram
          title="Palpation Diagram — Trigger Points: Extremities"
          subtitle="Upper Extremity, Lower Extremity, Head & Neck"
          imageSrc={TRIGGER_POINTS_EXTREMITIES_IMAGE}
          imageAlt="Trigger Points Extremities Chart"
          strokes={data.extremitiesStrokes}
          onChangeStrokes={(extremitiesStrokes) =>
            onChange?.({ ...data, extremitiesStrokes })
          }
          notes={data.extremitiesNotes}
          onChangeNotes={(extremitiesNotes) => onChange?.({ ...data, extremitiesNotes })}
          notesPlaceholder="Optional extremity / head & neck trigger point notes..."
          readOnly={readOnly}
          maxWidthClass="max-w-lg"
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. Myotome Chart + Structured Detailed Physical Examination Dropdowns     */
/* -------------------------------------------------------------------------- */
export function MyotomeAndStructuredExamPanel({
  value,
  onChange,
  readOnly = false,
}: {
  value?: DetailedExamStructuredData;
  onChange?: (next: DetailedExamStructuredData) => void;
  readOnly?: boolean;
}) {
  const s = normalizeStructuredExam(value);
  const mmtEntries = Array.isArray(s.mmtEntries) ? s.mmtEntries : [];
  const patch = (partial: Partial<DetailedExamStructuredData>) => {
    onChange?.({ ...s, ...partial });
  };

  const handleAddMmtEntry = () => {
    const row: MmtMuscleEntry = {
      id: `mmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      joint: '',
      muscle: '',
      muscleOther: '',
      side: '',
      grade: '',
      notes: '',
    };
    patch({ mmtEntries: [...mmtEntries, row] });
  };

  const updateMmtEntry = (id: string, partial: Partial<MmtMuscleEntry>) => {
    patch({
      mmtEntries: mmtEntries.map((row) => (row.id === id ? { ...row, ...partial } : row)),
    });
  };

  const removeMmtEntry = (id: string) => {
    patch({ mmtEntries: mmtEntries.filter((row) => row.id !== id) });
  };

  if (readOnly) {
    const rows = formatStructuredExamLines(s);
    const hasMyotome =
      (s.myotomeStrokes && s.myotomeStrokes.length > 0) || Boolean(s.myotomeNotes?.trim());
    const hasDermatome =
      (s.dermatomeStrokes && s.dermatomeStrokes.length > 0) || Boolean(s.dermatomeNotes?.trim());
    if (rows.length === 0 && !hasMyotome && !hasDermatome) return null;

    return (
      <div className="space-y-2.5 pt-2">
        {(hasMyotome || hasDermatome) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {hasMyotome && (
              <AnnotatableDiagram
                title="Myotome Chart"
                imageSrc={MYOTOME_CHART_IMAGE}
                imageAlt="Myotome Chart"
                strokes={s.myotomeStrokes || []}
                notes={s.myotomeNotes}
                readOnly
                maxWidthClass="max-w-md print:max-w-[320px]"
              />
            )}
            {hasDermatome && (
              <AnnotatableDiagram
                title="Dermatome Chart"
                imageSrc={DERMATOME_CHART_IMAGE}
                imageAlt="Dermatome Chart"
                strokes={s.dermatomeStrokes || []}
                notes={s.dermatomeNotes}
                readOnly
                maxWidthClass="max-w-md print:max-w-[320px]"
              />
            )}
          </div>
        )}
        {rows.length > 0 && (
          <div className="rounded-lg border border-[#E5DDF5] overflow-hidden">
            <table className="w-full text-[10.5px]">
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className="border-t first:border-t-0 border-[#E5DDF5]">
                    <td className="w-44 bg-[#FAF8FF] px-2.5 py-1.5 font-bold text-[#23084E] align-top">
                      {r.label}
                    </td>
                    <td className="px-2.5 py-1.5 text-[#170F26] whitespace-pre-wrap">
                      {r.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-3 border-t border-[#E5DDF5]">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <AnnotatableDiagram
          title="Myotome Chart (C1–S5 Spinal Nerve & Movement Reference)"
          subtitle="Use the pencil tool to circle or mark affected myotome levels and movements"
          imageSrc={MYOTOME_CHART_IMAGE}
          imageAlt="Myotome Chart"
          strokes={s.myotomeStrokes || []}
          onChangeStrokes={(myotomeStrokes) => patch({ myotomeStrokes })}
          notes={s.myotomeNotes}
          onChangeNotes={(myotomeNotes) => patch({ myotomeNotes })}
          notesPlaceholder="Optional myotome chart notes (e.g. C6 elbow flexion 4/5)..."
          maxWidthClass="max-w-2xl"
        />

        <AnnotatableDiagram
          title="Dermatome Chart (Sensory Nerve Root Map)"
          subtitle="Use the pencil tool to mark sensory deficit, tingling, or numbness zones"
          imageSrc={DERMATOME_CHART_IMAGE}
          imageAlt="Dermatome Chart"
          strokes={s.dermatomeStrokes || []}
          onChangeStrokes={(dermatomeStrokes) => patch({ dermatomeStrokes })}
          notes={s.dermatomeNotes}
          onChangeNotes={(dermatomeNotes) => patch({ dermatomeNotes })}
          notesPlaceholder="Optional dermatome notes (e.g. L5 lateral leg numbness)..."
          maxWidthClass="max-w-2xl"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {/* End Feel (with Joint dropdown) */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
          <div className="font-bold text-[#23084E]">End Feel</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Which Joint
              </label>
              <select
                value={s.endFeelJoint || ''}
                onChange={(e) =>
                  patch({
                    endFeelJoint: e.target.value,
                    endFeelJointOther: e.target.value === 'Other' ? s.endFeelJointOther : '',
                  })
                }
                className="w-full px-2.5 py-2 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select Joint...</option>
                {END_FEEL_JOINT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                End Feel Type
              </label>
              <select
                value={s.endFeel || ''}
                onChange={(e) =>
                  patch({
                    endFeel: e.target.value,
                    endFeelOther: e.target.value === 'Other' ? s.endFeelOther : '',
                  })
                }
                className="w-full px-2.5 py-2 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select End Feel...</option>
                {END_FEEL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {s.endFeelJoint === 'Other' && (
            <input
              type="text"
              value={s.endFeelJointOther || ''}
              onChange={(e) => patch({ endFeelJointOther: e.target.value })}
              placeholder="Specify other joint..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
          {s.endFeel === 'Other' && (
            <input
              type="text"
              value={s.endFeelOther || ''}
              onChange={(e) => patch({ endFeelOther: e.target.value })}
              placeholder="Specify other end feel..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
        </div>

        {/* Capsular Patterns */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
          <label className="block font-bold text-[#23084E]">Capsular Patterns</label>
          <select
            value={s.capsularPatterns || ''}
            onChange={(e) =>
              patch({
                capsularPatterns: e.target.value,
                capsularPatternsOther:
                  e.target.value === 'Other' ? s.capsularPatternsOther : '',
              })
            }
            className="w-full px-3 py-2 bg-white border border-[#E5DDF5] rounded-lg"
          >
            <option value="">Select Capsular Pattern...</option>
            {CAPSULAR_PATTERN_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          {s.capsularPatterns === 'Other' && (
            <input
              type="text"
              value={s.capsularPatternsOther || ''}
              onChange={(e) => patch({ capsularPatternsOther: e.target.value })}
              placeholder="Specify capsular pattern..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
        </div>

        {/* Manual Muscle Testing (MRC Grading) — Joint-wise dynamic builder */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2.5 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[#23084E]">
                Manual Muscle Testing (MRC Grading)
              </div>
              <div className="text-[10px] text-[#4D3F68]">
                Add joint-wise muscles with Side &amp; MRC Grade (0/5–5/5)
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddMmtEntry}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[11px] font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Muscle
            </button>
          </div>

          {mmtEntries.length > 0 && (
            <div className="space-y-2">
              {mmtEntries.map((row, idx) => {
                const muscleOptions = row.joint && JOINT_WISE_MUSCLES[row.joint]
                  ? [...JOINT_WISE_MUSCLES[row.joint], 'Other']
                  : RESISTED_MUSCLE_OPTIONS;
                return (
                  <div
                    key={row.id}
                    className="p-2.5 rounded-xl bg-white border border-[#D9CCF2] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                  >
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                        #{idx + 1} · Joint
                      </label>
                      <select
                        value={row.joint}
                        onChange={(e) =>
                          updateMmtEntry(row.id, {
                            joint: e.target.value,
                            muscle: '',
                            muscleOther: '',
                          })
                        }
                        className="w-full px-2 py-1.5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-xs"
                      >
                        <option value="">Select Joint...</option>
                        {END_FEEL_JOINT_OPTIONS.filter((j) => j !== 'Other').map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                        Muscle
                      </label>
                      <select
                        value={row.muscle}
                        onChange={(e) =>
                          updateMmtEntry(row.id, {
                            muscle: e.target.value,
                            muscleOther: e.target.value === 'Other' ? row.muscleOther || '' : '',
                          })
                        }
                        className="w-full px-2 py-1.5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-xs"
                      >
                        <option value="">Select Muscle...</option>
                        {muscleOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                        Side
                      </label>
                      <select
                        value={row.side}
                        onChange={(e) => updateMmtEntry(row.id, { side: e.target.value })}
                        className="w-full px-2 py-1.5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-xs"
                      >
                        <option value="">Side...</option>
                        {EXAM_SIDE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                        MRC Grade
                      </label>
                      <select
                        value={row.grade}
                        onChange={(e) => updateMmtEntry(row.id, { grade: e.target.value })}
                        className="w-full px-2 py-1.5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-xs"
                      >
                        <option value="">Grade...</option>
                        {MMT_MRC_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-1 flex sm:justify-end">
                      <button
                        type="button"
                        onClick={() => removeMmtEntry(row.id)}
                        title="Remove muscle row"
                        className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {row.muscle === 'Other' && (
                      <div className="sm:col-span-6">
                        <input
                          type="text"
                          value={row.muscleOther || ''}
                          onChange={(e) =>
                            updateMmtEntry(row.id, { muscleOther: e.target.value })
                          }
                          placeholder="Specify muscle name..."
                          className="w-full px-2.5 py-1.5 bg-white border border-[#C4B5FD] rounded-lg text-xs"
                        />
                      </div>
                    )}
                    <div className={row.muscle === 'Other' ? 'sm:col-span-6' : 'sm:col-span-12'}>
                      <input
                        type="text"
                        value={row.notes || ''}
                        onChange={(e) => updateMmtEntry(row.id, { notes: e.target.value })}
                        placeholder="Optional note (pain / trick movement / comparison)..."
                        className="w-full px-2.5 py-1 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-[11px]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <select
              value={s.mmtMrcGrading || ''}
              onChange={(e) => patch({ mmtMrcGrading: e.target.value })}
              className="w-full px-3 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
            >
              <option value="">Overall MRC Grade (Optional)...</option>
              {MMT_MRC_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={s.mmtNotes || ''}
              onChange={(e) => patch({ mmtNotes: e.target.value })}
              placeholder="General MMT summary notes..."
              className="w-full px-3 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
            />
          </div>
        </div>

        {/* Joint Movements */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2 md:col-span-2">
          <label className="block font-bold text-[#23084E]">Joint Movements</label>
          <select
            value={s.jointMovements || ''}
            onChange={(e) =>
              patch({
                jointMovements: e.target.value,
                jointMovementsOther:
                  e.target.value === 'Other' ? s.jointMovementsOther : '',
              })
            }
            className="w-full px-3 py-2 bg-white border border-[#E5DDF5] rounded-lg"
          >
            <option value="">Select Joint Movement Position...</option>
            {JOINT_MOVEMENTS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          {s.jointMovements === 'Other' && (
            <input
              type="text"
              value={s.jointMovementsOther || ''}
              onChange={(e) => patch({ jointMovementsOther: e.target.value })}
              placeholder="Specify joint movement finding..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
        </div>

        {/* Resisted Isometrics (with Muscle Name dropdown) */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2 md:col-span-2">
          <div className="font-bold text-[#23084E]">Resisted Isometrics</div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Muscle Name
              </label>
              <select
                value={s.resistedMuscle || ''}
                onChange={(e) =>
                  patch({
                    resistedMuscle: e.target.value,
                    resistedMuscleOther:
                      e.target.value === 'Other' ? s.resistedMuscleOther : '',
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select Muscle...</option>
                {RESISTED_MUSCLE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Pain Intensity &amp; Quality on Contraction
              </label>
              <select
                value={s.resistedPainQuality || ''}
                onChange={(e) =>
                  patch({
                    resistedPainQuality: e.target.value,
                    resistedPainQualityOther:
                      e.target.value === 'Other' ? s.resistedPainQualityOther : '',
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {RESISTED_PAIN_QUALITY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Strength of Contraction
              </label>
              <select
                value={s.resistedStrength || ''}
                onChange={(e) => patch({ resistedStrength: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {RESISTED_STRENGTH_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Type of Contraction Causing Problem
              </label>
              <select
                value={s.resistedContractionType || ''}
                onChange={(e) => patch({ resistedContractionType: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {RESISTED_CONTRACTION_TYPES.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {s.resistedMuscle === 'Other' && (
            <input
              type="text"
              value={s.resistedMuscleOther || ''}
              onChange={(e) => patch({ resistedMuscleOther: e.target.value })}
              placeholder="Specify other muscle name..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
          {s.resistedPainQuality === 'Other' && (
            <input
              type="text"
              value={s.resistedPainQualityOther || ''}
              onChange={(e) => patch({ resistedPainQualityOther: e.target.value })}
              placeholder="Specify pain intensity & quality on contraction..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
        </div>

        {/* Sensory Assessment (with Side & Site dropdowns) */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2 md:col-span-2">
          <div className="font-bold text-[#23084E]">Sensory Assessment</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Side
              </label>
              <select
                value={s.sensorySide || ''}
                onChange={(e) => patch({ sensorySide: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select Side...</option>
                {EXAM_SIDE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Site
              </label>
              <select
                value={s.sensorySite || ''}
                onChange={(e) =>
                  patch({
                    sensorySite: e.target.value,
                    sensorySiteOther: e.target.value === 'Other' ? s.sensorySiteOther : '',
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select Site...</option>
                {EXAM_SITE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Superficial Sensations
              </label>
              <select
                value={s.sensorySuperficial || ''}
                onChange={(e) => patch({ sensorySuperficial: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {SENSORY_SUPERFICIAL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Deep Sensations
              </label>
              <select
                value={s.sensoryDeep || ''}
                onChange={(e) => patch({ sensoryDeep: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {SENSORY_DEEP_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Combined Sensations
              </label>
              <select
                value={s.sensoryCombined || ''}
                onChange={(e) => patch({ sensoryCombined: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {SENSORY_COMBINED_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                MRC Grading (S0–S4)
              </label>
              <select
                value={s.sensoryMrcGrading || ''}
                onChange={(e) => patch({ sensoryMrcGrading: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {SENSORY_MRC_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {s.sensorySite === 'Other' && (
            <input
              type="text"
              value={s.sensorySiteOther || ''}
              onChange={(e) => patch({ sensorySiteOther: e.target.value })}
              placeholder="Specify sensory testing site..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
        </div>

        {/* Reflexes (with Side & Site dropdowns) */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2 md:col-span-2">
          <div className="font-bold text-[#23084E]">Reflexes</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Side
              </label>
              <select
                value={s.reflexSide || ''}
                onChange={(e) => patch({ reflexSide: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select Side...</option>
                {EXAM_SIDE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Site
              </label>
              <select
                value={s.reflexSite || ''}
                onChange={(e) =>
                  patch({
                    reflexSite: e.target.value,
                    reflexSiteOther: e.target.value === 'Other' ? s.reflexSiteOther : '',
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select Site...</option>
                {EXAM_SITE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Superficial Reflexes
              </label>
              <select
                value={s.reflexSuperficial || ''}
                onChange={(e) => patch({ reflexSuperficial: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {REFLEX_SUPERFICIAL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Deep Reflexes
              </label>
              <select
                value={s.reflexDeep || ''}
                onChange={(e) => patch({ reflexDeep: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {REFLEX_DEEP_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Clonus
              </label>
              <select
                value={s.reflexClonus || ''}
                onChange={(e) => patch({ reflexClonus: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {REFLEX_CLONUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Grading (0–4)
              </label>
              <select
                value={s.reflexGrading || ''}
                onChange={(e) => patch({ reflexGrading: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {REFLEX_GRADING_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {s.reflexSite === 'Other' && (
            <input
              type="text"
              value={s.reflexSiteOther || ''}
              onChange={(e) => patch({ reflexSiteOther: e.target.value })}
              placeholder="Specify reflex testing site..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
        </div>

        {/* Dermatomes & Myotomes (Dropdown + Type notes — paired with charts above) */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
          <label className="block font-bold text-[#23084E]">
            Dermatomes &amp; Myotomes
          </label>
          <select
            value={s.dermatomesMyotomes || ''}
            onChange={(e) =>
              patch({
                dermatomesMyotomes: e.target.value,
                dermatomesMyotomesOther:
                  e.target.value === 'Other' ? s.dermatomesMyotomesOther : '',
              })
            }
            className="w-full px-3 py-2 bg-white border border-[#E5DDF5] rounded-lg"
          >
            <option value="">Select Finding...</option>
            {DERMATOME_MYOTOME_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          {s.dermatomesMyotomes === 'Other' && (
            <input
              type="text"
              value={s.dermatomesMyotomesOther || ''}
              onChange={(e) => patch({ dermatomesMyotomesOther: e.target.value })}
              placeholder="Specify dermatome / myotome finding..."
              className="w-full px-3 py-1.5 bg-white border border-[#C4B5FD] rounded-lg"
            />
          )}
          <textarea
            rows={2}
            value={s.dermatomesMyotomesNotes || ''}
            onChange={(e) => patch({ dermatomesMyotomesNotes: e.target.value })}
            placeholder="Type dermatome & myotome findings (level / side / sensory or motor deficit)..."
            className="w-full px-3 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
          />
        </div>

        {/* Limb Length Discrepancies */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2">
          <div className="font-bold text-[#23084E]">Limb Length Discrepancies</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Apparent Length
              </label>
              <select
                value={s.limbLengthApparent || ''}
                onChange={(e) => patch({ limbLengthApparent: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {LIMB_LENGTH_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Diff (cm)
              </label>
              <input
                type="text"
                value={s.limbLengthApparentCm || ''}
                onChange={(e) => patch({ limbLengthApparentCm: e.target.value })}
                placeholder="e.g. 1.5"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                True Length
              </label>
              <select
                value={s.limbLengthTrue || ''}
                onChange={(e) => patch({ limbLengthTrue: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg"
              >
                <option value="">Select...</option>
                {LIMB_LENGTH_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[#4D3F68] mb-1">
                Diff (cm)
              </label>
              <input
                type="text"
                value={s.limbLengthTrueCm || ''}
                onChange={(e) => patch({ limbLengthTrueCm: e.target.value })}
                placeholder="e.g. 0.5"
                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg font-mono"
              />
            </div>
          </div>
        </div>

        {/* Special Tests (Free-text typed input) */}
        <div className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2 md:col-span-2">
          <label className="block font-bold text-[#23084E]">Special Tests</label>
          <textarea
            rows={3}
            value={s.specialTests || ''}
            onChange={(e) => patch({ specialTests: e.target.value })}
            placeholder="Type special tests performed and results (e.g. SLR Right +ve at 40°, Spurling's -ve, Lachman -ve, Empty Can +ve, Phalen's -ve)..."
            className="w-full px-3 py-2 bg-white border border-[#E5DDF5] rounded-lg"
          />
        </div>
      </div>
    </div>
  );
}
