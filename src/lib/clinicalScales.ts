export interface FunctionalScaleOption {
  label: string;
  score: number;
}

export interface FunctionalScaleItem {
  id: string;
  label: string;
  hint?: string;
}

export interface FunctionalScaleBand {
  min: number;
  max: number;
  label: string;
  severity: 'minimal' | 'mild' | 'moderate' | 'severe' | 'critical';
  interpretation: string;
}

export interface FunctionalScaleDefinition {
  id: string;
  shortName: string;
  name: string;
  bodyRegion:
    | 'Lumbar Spine / Low Back'
    | 'Cervical Spine / Neck'
    | 'Shoulder'
    | 'Upper Limb / Elbow / Hand'
    | 'Wrist & Hand'
    | 'Hip'
    | 'Knee'
    | 'Ankle & Foot'
    | 'Lower Extremity (All Joints)'
    | 'General / Any Condition';
  conditions: string;
  minItemScore: number;
  maxItemScore: number;
  scoreUnit: '%' | '/48' | '/80' | '/10' | '/100';
  higherIsBetter: boolean;
  mcid: string;
  optionLabels?: string[];
  items: FunctionalScaleItem[];
  calculate: (scores: Record<string, number>) => {
    rawScore: number;
    maxRaw: number;
    finalScore: number;
    displayText: string;
  };
  bands: FunctionalScaleBand[];
}

export function interpretScaleScore(
  scale: FunctionalScaleDefinition,
  finalScore: number
): FunctionalScaleBand {
  const matched = scale.bands.find((b) => finalScore >= b.min && finalScore <= b.max);
  return (
    matched ||
    scale.bands[scale.bands.length - 1] || {
      min: 0,
      max: 100,
      label: 'Recorded',
      severity: 'moderate',
      interpretation: 'Compare with baseline and follow-up scores to track clinical change.',
    }
  );
}

const PCT_DISABLE_BANDS: FunctionalScaleBand[] = [
  {
    min: 0,
    max: 20,
    label: 'Minimal Disability',
    severity: 'minimal',
    interpretation:
      'Patient copes with most daily activities. Usually no aggressive intervention beyond posture advice, ergonomics, and active exercise.',
  },
  {
    min: 21,
    max: 40,
    label: 'Moderate Disability',
    severity: 'moderate',
    interpretation:
      'More pain and difficulty with sitting, lifting, and standing. Conservative physiotherapy, manual therapy, and graded conditioning are indicated.',
  },
  {
    min: 41,
    max: 60,
    label: 'Severe Disability',
    severity: 'severe',
    interpretation:
      'Pain is the primary problem affecting daily life and sleep. Structured pain modulation, protected ROM, and close clinical monitoring recommended.',
  },
  {
    min: 61,
    max: 80,
    label: 'Very Severe / Crippled',
    severity: 'critical',
    interpretation:
      'Pain impinges on all aspects of daily function. Positive multidisciplinary intervention and reassessment of red flags strongly indicated.',
  },
  {
    min: 81,
    max: 100,
    label: 'Extreme / Bed-Bound',
    severity: 'critical',
    interpretation:
      'Severe functional limitation or symptom exaggeration; urgent medical/orthopedic correlation and protected care advised.',
  },
];

const pctFromZeroFive = (items: FunctionalScaleItem[]) => (scores: Record<string, number>) => {
  const answered = items.filter((it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id]));
  const rawScore = answered.reduce((sum, it) => sum + Math.max(0, Math.min(5, scores[it.id])), 0);
  const maxRaw = Math.max(5, answered.length * 5);
  const finalScore = answered.length === 0 ? 0 : Math.round((rawScore / maxRaw) * 100);
  return {
    rawScore,
    maxRaw,
    finalScore,
    displayText: `${finalScore}% (${rawScore}/${maxRaw})`,
  };
};

const pctFromZeroFour = (items: FunctionalScaleItem[], invert = false) => (
  scores: Record<string, number>
) => {
  const answered = items.filter((it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id]));
  const rawScore = answered.reduce((sum, it) => sum + Math.max(0, Math.min(4, scores[it.id])), 0);
  const maxRaw = Math.max(4, answered.length * 4);
  const pct = answered.length === 0 ? 0 : Math.round((rawScore / maxRaw) * 100);
  const finalScore = invert ? 100 - pct : pct;
  return {
    rawScore,
    maxRaw,
    finalScore,
    displayText: `${finalScore}% (${rawScore}/${maxRaw})`,
  };
};

const ODI_ITEMS: FunctionalScaleItem[] = [
  { id: 'pain', label: 'Pain Intensity' },
  { id: 'care', label: 'Personal Care (washing, dressing)' },
  { id: 'lift', label: 'Lifting' },
  { id: 'walk', label: 'Walking' },
  { id: 'sit', label: 'Sitting' },
  { id: 'stand', label: 'Standing' },
  { id: 'sleep', label: 'Sleeping' },
  { id: 'social', label: 'Social Life' },
  { id: 'travel', label: 'Traveling' },
  { id: 'home', label: 'Homemaking / Employment' },
];

const NDI_ITEMS: FunctionalScaleItem[] = [
  { id: 'pain', label: 'Pain Intensity' },
  { id: 'care', label: 'Personal Care' },
  { id: 'lift', label: 'Lifting' },
  { id: 'read', label: 'Reading' },
  { id: 'headache', label: 'Headaches' },
  { id: 'conc', label: 'Concentration' },
  { id: 'work', label: 'Work / Daily Tasks' },
  { id: 'drive', label: 'Driving / Riding' },
  { id: 'sleep', label: 'Sleeping' },
  { id: 'rec', label: 'Recreation' },
];

const QUICKDASH_ITEMS: FunctionalScaleItem[] = [
  { id: 'jar', label: 'Open a tight or new jar' },
  { id: 'chores', label: 'Do heavy household chores' },
  { id: 'bag', label: 'Carry a shopping bag or briefcase' },
  { id: 'back', label: 'Wash your back' },
  { id: 'knife', label: 'Use a knife to cut food' },
  { id: 'rec', label: 'Recreational activities using arm force/impact' },
  { id: 'social', label: 'Interference with normal social activities' },
  { id: 'work', label: 'Limited in work or regular daily activities' },
  { id: 'pain', label: 'Arm, shoulder, or hand pain severity' },
  { id: 'tingle', label: 'Tingling (pins & needles) in arm/hand' },
  { id: 'sleep', label: 'Difficulty sleeping due to pain' },
];

const SPADI_ITEMS: FunctionalScaleItem[] = [
  { id: 'p_worst', label: 'Pain: At its worst' },
  { id: 'p_lie', label: 'Pain: Lying on involved side' },
  { id: 'p_shelf', label: 'Pain: Reaching for high shelf' },
  { id: 'p_neck', label: 'Pain: Touching back of neck' },
  { id: 'p_push', label: 'Pain: Pushing with involved arm' },
  { id: 'd_hair', label: 'Disability: Washing your hair' },
  { id: 'd_back', label: 'Disability: Washing your back' },
  { id: 'd_shirt', label: 'Disability: Putting on shirt / pullover' },
  { id: 'd_button', label: 'Disability: Wearing shirt that buttons front' },
  { id: 'd_pants', label: 'Disability: Putting on pants' },
  { id: 'd_shelf', label: 'Disability: Placing object on high shelf' },
  { id: 'd_heavy', label: 'Disability: Carrying heavy object (4.5 kg / 10 lb)' },
  { id: 'd_pocket', label: 'Disability: Removing item from back pocket' },
];

const WOMAC_SHORT_ITEMS: FunctionalScaleItem[] = [
  { id: 'p_walk', label: 'Pain: Walking on flat surface' },
  { id: 'p_stairs', label: 'Pain: Going up or down stairs' },
  { id: 'p_night', label: 'Pain: At night while in bed' },
  { id: 'p_sit', label: 'Pain: Sitting or lying' },
  { id: 'p_stand', label: 'Pain: Standing upright' },
  { id: 's_am', label: 'Stiffness: After first wakening' },
  { id: 's_day', label: 'Stiffness: After sitting/resting later in day' },
  { id: 'f_stairs', label: 'Function: Descending / ascending stairs' },
  { id: 'f_rise', label: 'Function: Rising from sitting' },
  { id: 'f_bend', label: 'Function: Bending to floor / squatting' },
  { id: 'f_walk', label: 'Function: Walking on flat / shopping' },
  { id: 'f_getin', label: 'Function: Getting in/out of vehicle or bed' },
];

const OXFORD_HIP_ITEMS: FunctionalScaleItem[] = [
  { id: 'pain', label: 'Usual level of hip pain' },
  { id: 'wash', label: 'Trouble washing and drying yourself' },
  { id: 'car', label: 'Trouble getting in/out of car or public transport' },
  { id: 'socks', label: 'Putting on a pair of socks/stockings' },
  { id: 'shop', label: 'Doing the household shopping alone' },
  { id: 'walk', label: 'Time able to walk before severe pain' },
  { id: 'stairs', label: 'Climbing a flight of stairs' },
  { id: 'chair', label: 'Pain standing up from a chair after meal' },
  { id: 'limp', label: 'Limping while walking because of hip' },
  { id: 'sudden', label: 'Sudden severe shooting/stabbing hip pain' },
  { id: 'work', label: 'Pain interfering with usual work/housework' },
  { id: 'night', label: 'Troubled by hip pain in bed at night' },
];

const FAAM_ITEMS: FunctionalScaleItem[] = [
  { id: 'stand', label: 'Standing' },
  { id: 'even', label: 'Walking on even ground' },
  { id: 'uneven', label: 'Walking on uneven ground' },
  { id: 'stairs', label: 'Going up and down stairs' },
  { id: 'toes', label: 'Coming up onto your toes' },
  { id: 'squat', label: 'Squatting' },
  { id: 'home', label: 'Home responsibilities' },
  { id: 'daily', label: 'Personal care & daily living activities' },
];

const LEFS_ITEMS: FunctionalScaleItem[] = [
  { id: 'work', label: 'Usual work, housework, or school activities' },
  { id: 'hobby', label: 'Usual hobbies, recreational or sporting activities' },
  { id: 'bath', label: 'Getting into or out of the bath' },
  { id: 'rooms', label: 'Walking between rooms' },
  { id: 'shoes', label: 'Putting on your shoes or socks' },
  { id: 'squat', label: 'Squatting' },
  { id: 'lift', label: 'Lifting an object (bag of groceries) from floor' },
  { id: 'light', label: 'Performing light activities around your home' },
  { id: 'heavy', label: 'Performing heavy activities around your home' },
  { id: 'car', label: 'Getting into or out of a car' },
  { id: 'walk2b', label: 'Walking 2 blocks (~200 m)' },
  { id: 'walk1m', label: 'Walking 1 mile (~1.5 km)' },
  { id: 'stairs', label: 'Going up or down 10 stairs (1 flight)' },
  { id: 'stand1h', label: 'Standing for 1 hour' },
  { id: 'sit1h', label: 'Sitting for 1 hour' },
  { id: 'run_even', label: 'Running on even ground' },
  { id: 'run_uneven', label: 'Running on uneven ground' },
  { id: 'turns', label: 'Making sharp turns while running fast' },
  { id: 'hop', label: 'Hopping' },
  { id: 'roll', label: 'Rolling over in bed' },
];

const PRWE_ITEMS: FunctionalScaleItem[] = [
  { id: 'p_rest', label: 'Pain: At rest' },
  { id: 'p_rep', label: 'Pain: Repeated wrist movement' },
  { id: 'p_heavy', label: 'Pain: Lifting a heavy object' },
  { id: 'p_worst', label: 'Pain: At its worst' },
  { id: 'p_freq', label: 'Pain: How often do you have pain' },
  { id: 'f_knob', label: 'Function: Turn a door knob' },
  { id: 'f_cut', label: 'Function: Cut meat/food using a knife' },
  { id: 'f_button', label: 'Function: Fasten buttons on shirt' },
  { id: 'f_push', label: 'Function: Push up from a chair with affected hand' },
  { id: 'f_carry', label: 'Function: Carry a 5 kg object' },
  { id: 'f_tissue', label: 'Function: Use bathroom tissue with affected hand' },
  { id: 'f_care', label: 'Function: Personal care activities' },
  { id: 'f_house', label: 'Function: Household work (cleaning/cooking)' },
  { id: 'f_work', label: 'Function: Usual job / occupation' },
  { id: 'f_rec', label: 'Function: Recreational activities' },
];

const PSFS_ITEMS: FunctionalScaleItem[] = [
  { id: 'act1', label: 'Activity 1 (patient-nominated difficult task)' },
  { id: 'act2', label: 'Activity 2 (patient-nominated difficult task)' },
  { id: 'act3', label: 'Activity 3 (patient-nominated difficult task)' },
  { id: 'act4', label: 'Activity 4 (optional)' },
];

const NPRS_ITEMS: FunctionalScaleItem[] = [
  { id: 'rest', label: 'Pain at Rest' },
  { id: 'activity', label: 'Pain During Activity / Movement' },
  { id: 'night', label: 'Pain at Night / Sleep' },
  { id: 'worst', label: 'Worst Pain (Past 24 hrs)' },
  { id: 'best', label: 'Best / Lowest Pain (Past 24 hrs)' },
];

export const FUNCTIONAL_SCALE_DEFINITIONS: FunctionalScaleDefinition[] = [
  {
    id: 'odi',
    shortName: 'ODI',
    name: 'Oswestry Disability Index (Low Back Pain)',
    bodyRegion: 'Lumbar Spine / Low Back',
    conditions: 'Disc bulge, sciatica, lumbar spondylosis, chronic low back pain, post-spine surgery',
    minItemScore: 0,
    maxItemScore: 5,
    scoreUnit: '%',
    higherIsBetter: false,
    mcid: '10% change (MCID)',
    optionLabels: ['0 None', '1 Very Mild', '2 Moderate', '3 Fairly Severe', '4 Severe', '5 Extreme'],
    items: ODI_ITEMS,
    calculate: pctFromZeroFive(ODI_ITEMS),
    bands: PCT_DISABLE_BANDS,
  },
  {
    id: 'ndi',
    shortName: 'NDI',
    name: 'Neck Disability Index (Cervical Spine)',
    bodyRegion: 'Cervical Spine / Neck',
    conditions: 'Cervical spondylosis, radiculopathy, whiplash, text neck, cervicogenic headache',
    minItemScore: 0,
    maxItemScore: 5,
    scoreUnit: '%',
    higherIsBetter: false,
    mcid: '10% / 5 pts (MCID)',
    optionLabels: ['0 None', '1 Mild', '2 Moderate', '3 Fairly Severe', '4 Severe', '5 Complete'],
    items: NDI_ITEMS,
    calculate: pctFromZeroFive(NDI_ITEMS),
    bands: [
      { min: 0, max: 8, label: 'No Disability', severity: 'minimal', interpretation: 'Normal neck function; maintain posture and ergonomic habits.' },
      { min: 9, max: 28, label: 'Mild Disability', severity: 'mild', interpretation: 'Mild cervical limitation; deep neck flexor activation, mobility & ergonomics.' },
      { min: 29, max: 48, label: 'Moderate Disability', severity: 'moderate', interpretation: 'Significant daily impact; manual mobilization, nerve glides & graded loading.' },
      { min: 49, max: 68, label: 'Severe Disability', severity: 'severe', interpretation: 'High irritability; gentle symptom modulation and neurological screening.' },
      { min: 69, max: 100, label: 'Complete Disability', severity: 'critical', interpretation: 'Profound disability; urgent reassessment of red flags and protected care.' },
    ],
  },
  {
    id: 'quickdash',
    shortName: 'QuickDASH',
    name: 'QuickDASH (Upper Limb Disability)',
    bodyRegion: 'Upper Limb / Elbow / Hand',
    conditions: 'Rotator cuff, frozen shoulder, tennis/golfer elbow, carpal tunnel, upper limb fracture',
    minItemScore: 1,
    maxItemScore: 5,
    scoreUnit: '%',
    higherIsBetter: false,
    mcid: '14–16 pts (MCID)',
    optionLabels: ['1 None', '2 Mild', '3 Moderate', '4 Severe', '5 Unable'],
    items: QUICKDASH_ITEMS,
    calculate: (scores) => {
      const answered = QUICKDASH_ITEMS.filter(
        (it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id])
      );
      if (answered.length === 0) {
        return { rawScore: 0, maxRaw: 55, finalScore: 0, displayText: '0% (0/55)' };
      }
      const sum = answered.reduce((acc, it) => acc + Math.max(1, Math.min(5, scores[it.id])), 0);
      const finalScore = Math.round(((sum / answered.length) - 1) * 25);
      return {
        rawScore: sum,
        maxRaw: answered.length * 5,
        finalScore,
        displayText: `${finalScore}% (${sum}/${answered.length * 5})`,
      };
    },
    bands: [
      { min: 0, max: 15, label: 'Minimal Disability', severity: 'minimal', interpretation: 'Near-normal upper limb function for daily activities and return-to-work.' },
      { min: 16, max: 35, label: 'Mild–Moderate Disability', severity: 'moderate', interpretation: 'Functional restriction with overhead/heavy use; progressive resistance rehab indicated.' },
      { min: 36, max: 60, label: 'Moderate–Severe Disability', severity: 'severe', interpretation: 'Substantial limitation in lifting, grooming, and sleep; targeted mobilization & load control.' },
      { min: 61, max: 100, label: 'Severe Disability', severity: 'critical', interpretation: 'Marked upper extremity impairment; protect healing tissues and reassess weekly.' },
    ],
  },
  {
    id: 'spadi',
    shortName: 'SPADI',
    name: 'Shoulder Pain and Disability Index',
    bodyRegion: 'Shoulder',
    conditions: 'Frozen shoulder (adhesive capsulitis), impingement, rotator cuff tear, dislocation',
    minItemScore: 0,
    maxItemScore: 10,
    scoreUnit: '%',
    higherIsBetter: false,
    mcid: '8–13% (MCID)',
    items: SPADI_ITEMS,
    calculate: (scores) => {
      const answered = SPADI_ITEMS.filter(
        (it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id])
      );
      const rawScore = answered.reduce((acc, it) => acc + Math.max(0, Math.min(10, scores[it.id])), 0);
      const maxRaw = Math.max(10, answered.length * 10);
      const finalScore = answered.length === 0 ? 0 : Math.round((rawScore / maxRaw) * 100);
      return {
        rawScore,
        maxRaw,
        finalScore,
        displayText: `${finalScore}% (${rawScore}/${maxRaw})`,
      };
    },
    bands: [
      { min: 0, max: 20, label: 'Minimal Shoulder Disability', severity: 'minimal', interpretation: 'Functional overhead reach with low pain irritability.' },
      { min: 21, max: 45, label: 'Moderate Disability', severity: 'moderate', interpretation: 'Pain restricts dressing/reaching; scapular control and capsule mobilization needed.' },
      { min: 46, max: 70, label: 'Severe Disability', severity: 'severe', interpretation: 'Significant night pain and ADL restriction; protect acute phase and stage ROM.' },
      { min: 71, max: 100, label: 'Very Severe Disability', severity: 'critical', interpretation: 'Major shoulder impairment; consider ortho review if refractory or post-trauma.' },
    ],
  },
  {
    id: 'womac',
    shortName: 'WOMAC-12',
    name: 'Knee Osteoarthritis & Function Screen (WOMAC)',
    bodyRegion: 'Knee',
    conditions: 'Knee osteoarthritis, patellofemoral pain, ACL/meniscus rehab, post-TKR',
    minItemScore: 0,
    maxItemScore: 4,
    scoreUnit: '%',
    higherIsBetter: false,
    mcid: '12% (MCID)',
    optionLabels: ['0 None', '1 Mild', '2 Moderate', '3 Severe', '4 Extreme'],
    items: WOMAC_SHORT_ITEMS,
    calculate: pctFromZeroFour(WOMAC_SHORT_ITEMS, false),
    bands: [
      { min: 0, max: 20, label: 'Mild Knee Impact', severity: 'minimal', interpretation: 'Good joint tolerance; maintain quad/glute strength and low-impact activity.' },
      { min: 21, max: 45, label: 'Moderate Knee Impairment', severity: 'moderate', interpretation: 'Stair and sit-to-stand difficulty; CKC strengthening and joint mobility indicated.' },
      { min: 46, max: 70, label: 'Severe Knee Impairment', severity: 'severe', interpretation: 'High pain and stiffness affecting walking; unload, pace activities, and rebuild ROM.' },
      { min: 71, max: 100, label: 'Very Severe Limitation', severity: 'critical', interpretation: 'Severe functional loss; assistive support and orthopedic evaluation advised.' },
    ],
  },
  {
    id: 'ohs',
    shortName: 'OHS',
    name: 'Oxford Hip Score (12-Item)',
    bodyRegion: 'Hip',
    conditions: 'Hip OA, labral pain, trochanteric bursitis, hip fracture / THR post-op',
    minItemScore: 0,
    maxItemScore: 4,
    scoreUnit: '/48',
    higherIsBetter: true,
    mcid: '5 pts (MCID)',
    optionLabels: ['0 Impossible', '1 Severe', '2 Moderate', '3 Mild', '4 No Difficulty'],
    items: OXFORD_HIP_ITEMS,
    calculate: (scores) => {
      const answered = OXFORD_HIP_ITEMS.filter(
        (it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id])
      );
      const rawScore = answered.reduce((acc, it) => acc + Math.max(0, Math.min(4, scores[it.id])), 0);
      const maxRaw = Math.max(4, answered.length * 4);
      const finalScore = Math.round((rawScore / maxRaw) * 48);
      return {
        rawScore,
        maxRaw,
        finalScore,
        displayText: `${finalScore}/48 (${rawScore}/${maxRaw})`,
      };
    },
    bands: [
      { min: 40, max: 48, label: 'Satisfactory Hip Function', severity: 'minimal', interpretation: 'Minimal or no hip difficulty; progress endurance and balance.' },
      { min: 30, max: 39, label: 'Mild to Moderate Arthritis', severity: 'moderate', interpretation: 'May benefit from structured hip strengthening, gait training, and joint protection.' },
      { min: 20, max: 29, label: 'Moderate to Severe', severity: 'severe', interpretation: 'Notable pain and functional limit; intensive conservative rehab and review advised.' },
      { min: 0, max: 19, label: 'Severe Hip Arthritis / Limit', severity: 'critical', interpretation: 'Severe joint limitation; orthopedic surgical/specialist consultation often indicated.' },
    ],
  },
  {
    id: 'faam',
    shortName: 'FAAM-ADL',
    name: 'Foot & Ankle Ability Measure (Core ADL)',
    bodyRegion: 'Ankle & Foot',
    conditions: 'Ankle sprain, plantar fasciitis, Achilles tendinopathy, ankle fracture stiffness',
    minItemScore: 0,
    maxItemScore: 4,
    scoreUnit: '%',
    higherIsBetter: true,
    mcid: '8% (MCID)',
    optionLabels: ['0 Unable', '1 Extreme', '2 Moderate', '3 Slight', '4 No Difficulty'],
    items: FAAM_ITEMS,
    calculate: pctFromZeroFour(FAAM_ITEMS, false),
    bands: [
      { min: 80, max: 100, label: 'High Functional Level', severity: 'minimal', interpretation: 'Ready for advanced proprioception, agility, or return-to-sport progression.' },
      { min: 60, max: 79, label: 'Moderate Function', severity: 'moderate', interpretation: 'Daily walking tolerable; continue dorsiflexion mobility and calf/balance training.' },
      { min: 35, max: 59, label: 'Low Function', severity: 'severe', interpretation: 'Significant ankle/foot limitation; swelling control, taping/support, graded weight-bearing.' },
      { min: 0, max: 34, label: 'Severe Limitation', severity: 'critical', interpretation: 'Protect joint weight-bearing and screen for fracture/tendon integrity.' },
    ],
  },
  {
    id: 'lefs',
    shortName: 'LEFS',
    name: 'Lower Extremity Functional Scale (Full 20-Item)',
    bodyRegion: 'Lower Extremity (All Joints)',
    conditions: 'Post-fracture tibia/femur/pelvis, hip/knee/ankle rehab, sports injury, senior mobility',
    minItemScore: 0,
    maxItemScore: 4,
    scoreUnit: '/80',
    higherIsBetter: true,
    mcid: '9 pts (MCID)',
    optionLabels: ['0 Extreme/Unable', '1 Quite a bit', '2 Moderate', '3 A little bit', '4 No difficulty'],
    items: LEFS_ITEMS,
    calculate: (scores) => {
      const answered = LEFS_ITEMS.filter(
        (it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id])
      );
      const rawScore = answered.reduce((acc, it) => acc + Math.max(0, Math.min(4, scores[it.id])), 0);
      const maxRaw = Math.max(4, answered.length * 4);
      const finalScore = Math.round((rawScore / maxRaw) * 80);
      const pct = Math.round((finalScore / 80) * 100);
      return {
        rawScore,
        maxRaw,
        finalScore,
        displayText: `${finalScore}/80 (${pct}% function)`,
      };
    },
    bands: [
      { min: 64, max: 80, label: 'Minimal Functional Limitation', severity: 'minimal', interpretation: '80–100% functional capacity; maintain conditioning and sport-specific loading.' },
      { min: 48, max: 63, label: 'Mild–Moderate Limitation', severity: 'moderate', interpretation: '60–79% capacity; progressive closed-chain strengthening and endurance work.' },
      { min: 25, max: 47, label: 'Moderate–Severe Limitation', severity: 'severe', interpretation: '31–59% capacity; gait retraining, assistive device pacing, and mobility focus.' },
      { min: 0, max: 24, label: 'Severe Lower Limb Limitation', severity: 'critical', interpretation: '≤30% capacity; protected ambulation, fall-risk precautions, close follow-up.' },
    ],
  },
  {
    id: 'prwe',
    shortName: 'PRWE',
    name: 'Patient-Rated Wrist Evaluation (PRWE)',
    bodyRegion: 'Wrist & Hand',
    conditions: 'Colles/distal radius fracture, De Quervain, wrist sprain, carpal tunnel, TFCC',
    minItemScore: 0,
    maxItemScore: 10,
    scoreUnit: '/100',
    higherIsBetter: false,
    mcid: '11.5 pts (MCID)',
    items: PRWE_ITEMS,
    calculate: (scores) => {
      const painIds = ['p_rest', 'p_rep', 'p_heavy', 'p_worst', 'p_freq'];
      const funcIds = PRWE_ITEMS.slice(5).map((i) => i.id);
      const pSum = painIds.reduce((a, id) => a + Math.max(0, Math.min(10, scores[id] ?? 0)), 0);
      const fSum = funcIds.reduce((a, id) => a + Math.max(0, Math.min(10, scores[id] ?? 0)), 0);
      const finalScore = Math.round(pSum + fSum / 2);
      return {
        rawScore: pSum + fSum,
        maxRaw: 150,
        finalScore,
        displayText: `${finalScore}/100 (Pain ${pSum}/50 + Func ${Math.round(fSum / 2)}/50)`,
      };
    },
    bands: [
      { min: 0, max: 20, label: 'Minimal Wrist Disability', severity: 'minimal', interpretation: 'Low pain and strong grip/ADL utility.' },
      { min: 21, max: 45, label: 'Moderate Wrist Disability', severity: 'moderate', interpretation: 'Continue wrist mobilization, tendon gliding, and progressive grip strengthening.' },
      { min: 46, max: 70, label: 'Severe Wrist Disability', severity: 'severe', interpretation: 'Marked pain/stiffness during lifting and fine motor tasks; pacing & splinting review.' },
      { min: 71, max: 100, label: 'Very Severe Limitation', severity: 'critical', interpretation: 'Substantial impairment; protect healing bone/soft tissue and screen for CRPS.' },
    ],
  },
  {
    id: 'psfs',
    shortName: 'PSFS',
    name: 'Patient-Specific Functional Scale (Any Joint / Condition)',
    bodyRegion: 'General / Any Condition',
    conditions: 'Post-fracture, spine, vertigo, sports injury, or any patient-chosen functional goal',
    minItemScore: 0,
    maxItemScore: 10,
    scoreUnit: '/10',
    higherIsBetter: true,
    mcid: '2.0 pts avg (MCID)',
    items: PSFS_ITEMS,
    calculate: (scores) => {
      const answered = PSFS_ITEMS.filter(
        (it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id])
      );
      if (answered.length === 0) {
        return { rawScore: 0, maxRaw: 40, finalScore: 0, displayText: '0.0/10 avg' };
      }
      const sum = answered.reduce((acc, it) => acc + Math.max(0, Math.min(10, scores[it.id])), 0);
      const avg = Math.round((sum / answered.length) * 10) / 10;
      return {
        rawScore: sum,
        maxRaw: answered.length * 10,
        finalScore: avg,
        displayText: `${avg.toFixed(1)}/10 avg (${answered.length} tasks)`,
      };
    },
    bands: [
      { min: 8, max: 10, label: 'Near Full Functional Return', severity: 'minimal', interpretation: 'Patient performs target activities at or near pre-injury level.' },
      { min: 5, max: 7.9, label: 'Moderate Functional Ability', severity: 'moderate', interpretation: 'Partial ability; continue task-specific graded exposure and loading.' },
      { min: 2, max: 4.9, label: 'Significant Functional Limit', severity: 'severe', interpretation: 'Major difficulty performing priority tasks; modify activity load and monitor pain.' },
      { min: 0, max: 1.9, label: 'Unable / Severe Restriction', severity: 'critical', interpretation: 'Unable to perform essential patient-specific tasks; focus on symptom control.' },
    ],
  },
  {
    id: 'nprs',
    shortName: 'NPRS',
    name: 'Comprehensive Pain Intensity Profile (NPRS / VAS)',
    bodyRegion: 'General / Any Condition',
    conditions: 'All musculoskeletal, neurological, orthopedic & post-operative pain tracking',
    minItemScore: 0,
    maxItemScore: 10,
    scoreUnit: '/10',
    higherIsBetter: false,
    mcid: '2 pts (MCID)',
    items: NPRS_ITEMS,
    calculate: (scores) => {
      const answered = NPRS_ITEMS.filter(
        (it) => scores[it.id] !== undefined && Number.isFinite(scores[it.id])
      );
      if (answered.length === 0) {
        return { rawScore: 0, maxRaw: 50, finalScore: 0, displayText: '0.0/10 avg' };
      }
      const sum = answered.reduce((acc, it) => acc + Math.max(0, Math.min(10, scores[it.id])), 0);
      const avg = Math.round((sum / answered.length) * 10) / 10;
      return {
        rawScore: sum,
        maxRaw: answered.length * 10,
        finalScore: avg,
        displayText: `${avg.toFixed(1)}/10 avg (Worst ${scores.worst ?? 0})`,
      };
    },
    bands: [
      { min: 0, max: 0.9, label: 'Pain-Free', severity: 'minimal', interpretation: 'No pain reported; continue maintenance and prevention plan.' },
      { min: 1, max: 3.9, label: 'Mild Pain (Low Irritability)', severity: 'mild', interpretation: 'Minimal interference with daily function; progress strengthening and mobility.' },
      { min: 4, max: 6.9, label: 'Moderate Pain (Moderate Irritability)', severity: 'moderate', interpretation: 'Moderate interference; balance symptom modulation with graded exercise dosing.' },
      { min: 7, max: 10, label: 'Severe Pain (High Irritability)', severity: 'critical', interpretation: 'High pain intensity; prioritize pain relief, activity modification & medical screening.' },
    ],
  },
];

export interface PatientEducationPillar {
  key:
    | 'activeGoals'
    | 'stageLimitations'
    | 'selfManagement'
    | 'safeProgression'
    | 'prevention'
    | 'generalExerciseGuidelines';
  title: string;
  body: string;
}

export const PATIENT_EDUCATION_PILLARS: PatientEducationPillar[] = [
  {
    key: 'activeGoals',
    title: 'Active Participation & Goal Identification',
    body: 'Patient education is the key component of every goal and intervention. First, the patient is an active participant in identifying the desired goals; education as to potential outcomes is part of this process.',
  },
  {
    key: 'stageLimitations',
    title: 'Understanding Healing-Stage Limitations',
    body: 'The patient is informed about limitations at each stage of healing so he or she will not become concerned that acute symptoms will be forever disabling, and will not "overdo" exercises and activities during the early subacute phase that cause exacerbation of symptoms. During the later stages of recovery, the patient may be challenged to progress beyond perceived limitations.',
  },
  {
    key: 'selfManagement',
    title: 'Self-Management & Symptom Control',
    body: 'To ensure that each individual develops control over and learns to manage symptoms and any impairments, it is important that the patient is engaged in all activities at each stage of recovery and is not just a passive recipient of "treatment."',
  },
  {
    key: 'safeProgression',
    title: 'Safe Self-Progression Beyond Clinic Care',
    body: 'Instruct the patient on how to safely progress self-management beyond the time spent under professional supervision so he or she can reach the maximum level of functional return with minimal activity or participation restrictions.',
  },
  {
    key: 'prevention',
    title: 'Prevention, Body Mechanics & Ergonomics',
    body: 'Provide instruction in prevention: safe ways to exercise, safe body mechanics for return to high-intensity activities, modification of the work and home environment, and activities to minimize stresses.',
  },
  {
    key: 'generalExerciseGuidelines',
    title: 'General Exercise Guidelines (Baseline & Tissue Stage)',
    body: 'Therapeutic exercise is an important intervention in the management of impairments in the spinal and peripheral regions. It is critical to identify each patient\'s structural and functional impairments, activity and participation restrictions, and the stage of tissue healing or stage of rehabilitation in order to establish a baseline for initiating intervention techniques and to measure progress toward outcome goals.',
  },
];

export const REHAB_STAGE_OPTIONS = [
  'Acute / Protection Phase',
  'Early Subacute Phase',
  'Late Subacute / Remodeling Phase',
  'Return to Function / High-Intensity Activity',
] as const;

export function buildFullPatientEducationText(): string {
  return PATIENT_EDUCATION_PILLARS.map((p) => `${p.title}:\n${p.body}`).join('\n\n');
}
