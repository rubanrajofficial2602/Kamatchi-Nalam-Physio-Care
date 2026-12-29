import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Language } from '../data/clinicData';
import { UITranslations } from '../data/translations';

interface RehabToolkitSectionProps {
  lang: Language;
  t: UITranslations;
  onSelectServiceWithNote: (serviceId: string, painEstimate: number, isFracture: boolean) => void;
}

type ToolkitTab = 'rom' | 'fracture' | 'pacer';

interface JointOption {
  id: string;
  serviceId: string;
  name: Record<Language, string>;
  normalMax: number;
  defaultAngle: number;
  guidance: Record<Language, string>;
}

const JOINT_OPTIONS: JointOption[] = [
  {
    id: 'cervical',
    serviceId: 'neck-pain',
    name: {
      en: 'Neck Rotation (Cervical)',
      ta: 'கழுத்து சுழற்சி (Cervical)',
      hi: 'गर्दन घुमाव (सर्वाइकल)',
    },
    normalMax: 80,
    defaultAngle: 45,
    guidance: {
      en: 'Normal rotation reaches 70°–80° per side. Restricted rotation indicates facet joint or levator scapulae guarding.',
      ta: 'இயல்பான சுழற்சி 70°–80° ஆகும். குறைவான கோணம் தசை இறுக்கத்தைக் குறிக்கிறது.',
      hi: 'सामान्य घुमाव 70°–80° होता है। सीमित गति मांसपेशियों की जकड़न दर्शाती है।',
    },
  },
  {
    id: 'shoulder',
    serviceId: 'shoulder-pain',
    name: {
      en: 'Shoulder Overhead Raise',
      ta: 'தோள்பட்டை உயர்த்தல்',
      hi: 'कंधे को ऊपर उठाना',
    },
    normalMax: 180,
    defaultAngle: 110,
    guidance: {
      en: 'Painful arc between 60°–120° or stiffness below 140° commonly signals rotator cuff impingement or frozen shoulder.',
      ta: '60°–120° இடையே வலி அல்லது 140°-க்கு கீழ் இறுக்கம் தோள்பட்டை உறைநிலையைக் குறிக்கும்.',
      hi: '60°–120° के बीच दर्द या 140° से कम उठाव फ्रोजन शोल्डर का संकेत हो सकता है।',
    },
  },
  {
    id: 'lumbar',
    serviceId: 'back-pain',
    name: {
      en: 'Lower Back Forward Bend',
      ta: 'முதுகு முன்புற வளைவு',
      hi: 'कमर आगे झुकना',
    },
    normalMax: 90,
    defaultAngle: 55,
    guidance: {
      en: 'Comfortable spinal flexion should reach 75°–90°. Early morning stiffness warrants lumbar decompression therapy.',
      ta: 'இயல்பான முதுகு வளைவு 75°–90°. காலை நேர இறுக்கத்திற்கு முதுகு சிகிச்சை அவசியம்.',
      hi: 'सामान्य झुकाव 75°–90° होता है। सुबह की जकड़न के लिए लंबर थेरेपी उपयोगी है।',
    },
  },
  {
    id: 'knee',
    serviceId: 'knee-joint-pain',
    name: {
      en: 'Knee Bend (Flexion)',
      ta: 'முழங்கால் மடிப்பு',
      hi: 'घुटने का मुड़ना',
    },
    normalMax: 135,
    defaultAngle: 95,
    guidance: {
      en: 'Stairs require at least 105° and floor sitting requires 125°+. Joint mobilization restores glide safely.',
      ta: 'படிகள் ஏற 105° மற்றும் தரையில் அமர 125°+ தேவை. பிசியோதெரபி மூட்டு நெகிழ்வை மீட்கும்.',
      hi: 'सीढ़ियों के लिए 105° और जमीन पर बैठने के लिए 125°+ जरूरी है।',
    },
  },
  {
    id: 'hip',
    serviceId: 'hip-pain',
    name: {
      en: 'Hip Flexion Mobility',
      ta: 'இடுப்பு மூட்டு இயக்கம்',
      hi: 'कूल्हे की गतिशीलता',
    },
    normalMax: 120,
    defaultAngle: 80,
    guidance: {
      en: 'Limited hip flexion forces compensatory strain onto the lower back and knee joints during walking.',
      ta: 'இடுப்பு இயக்கம் குறைந்தால் முதுகு மற்றும் முழங்காலில் கூடுதல் அழுத்தம் ஏற்படும்.',
      hi: 'कूल्हे की कम गति से कमर और घुटनों पर अतिरिक्त दबाव पड़ता है।',
    },
  },
];

interface FractureSite {
  id: string;
  label: Record<Language, string>;
  milestones: {
    maxWeek: number;
    phaseLabel: Record<Language, string>;
    focus: Record<Language, string>;
    precaution: Record<Language, string>;
  }[];
}

const FRACTURE_SITES: FractureSite[] = [
  {
    id: 'wrist-radius',
    label: {
      en: 'Wrist / Forearm (Distal Radius)',
      ta: 'மணிக்கட்டு / முன்கை எலும்பு',
      hi: 'कलाई / अग्रबाहु फ्रैक्चर',
    },
    milestones: [
      {
        maxWeek: 3,
        phaseLabel: { en: 'Weeks 1–3 · Edema & Finger Glide', ta: 'வாரங்கள் 1–3 · வீக்கம் & விரல் பயிற்சி', hi: 'सप्ताह 1–3 · सूजन व उंगली गति' },
        focus: { en: 'Gentle elevation, tendon gliding for fingers, shoulder pendulum motion.', ta: 'விரல் நீட்டி மடக்குதல், வீக்கம் குறைத்தல்.', hi: 'उंगलियों की हल्की एक्सरसाइज और सूजन नियंत्रण।' },
        precaution: { en: 'Keep cast dry; avoid lifting or gripping weight.', ta: 'பளு தூக்குவதைத் தவிர்க்கவும்.', hi: 'भारी सामान न उठाएं।' },
      },
      {
        maxWeek: 6,
        phaseLabel: { en: 'Weeks 4–6 · Wrist Mobilization', ta: 'வாரங்கள் 4–6 · மணிக்கட்டு இயக்கம்', hi: 'सप्ताह 4–6 · कलाई मोबिलाइजेशन' },
        focus: { en: 'Post-cast warm paraffin/hydro-soak, gentle wrist flexion-extension and pronation.', ta: 'மாவுக்கட்டு நீக்கிய பின் மணிக்கட்டு வளைவு பயிற்சி.', hi: 'प्लास्टर हटने के बाद कलाई की कोमल गति।' },
        precaution: { en: 'Stop immediately at sharp bony pinch pain.', ta: 'கூர்மையான வலி வந்தால் நிறுத்தவும்.', hi: 'तीखे दर्द पर तुरंत रुकें।' },
      },
      {
        maxWeek: 16,
        phaseLabel: { en: 'Weeks 7–16 · Grip Strength & Return', ta: 'வாரங்கள் 7–16 · பிடிப்பு வலிமை மீட்பு', hi: 'सप्ताह 7–16 · पकड़ शक्ति बहाली' },
        focus: { en: 'Theraputty resistance, wrist curl loading, and functional weight bearing.', ta: 'மென்மையான பந்து அழுத்தம் மற்றும் முழு வேலை மீட்பு.', hi: 'थेरापुटी और कार्यात्मक मजबूती।' },
        precaution: { en: 'Progress weights gradually under physiotherapist supervision.', ta: 'மருத்துவர் ஆலோசனையுடன் எடை கூட்டவும்.', hi: 'चिकित्सक की देखरेख में वजन बढ़ाएं।' },
      },
    ],
  },
  {
    id: 'ankle-tibia',
    label: {
      en: 'Ankle / Lower Leg (Tibia / Fibula)',
      ta: 'கணுக்கால் / கால் எலும்பு',
      hi: 'टखना / निचला पैर (टिबिया)',
    },
    milestones: [
      {
        maxWeek: 4,
        phaseLabel: { en: 'Weeks 1–4 · Swelling & Isometric Activation', ta: 'வாரங்கள் 1–4 · வீக்கம் குறைப்பு & தசை இயக்கம்', hi: 'सप्ताह 1–4 · सूजन व आइसोमेट्रिक सक्रियण' },
        focus: { en: 'Toe wiggles, quad sets, straight-leg raises while respecting non-weight-bearing limits.', ta: 'கால் விரல் இயக்கம் மற்றும் தொடை தசை வலு.', hi: 'पैर की उंगलियों की गति और जांघ की मांसपेशी सक्रियण।' },
        precaution: { en: 'Strict crutch/walker adherence per orthopedic X-ray.', ta: 'மருத்துவர் அனுமதியின்றி கால் ஊன்ற வேண்டாம்.', hi: 'एक्स-रे अनुमति के बिना वजन न डालें।' },
      },
      {
        maxWeek: 9,
        phaseLabel: { en: 'Weeks 5–9 · Partial Weight-Bearing & Ankle ROM', ta: 'வாரங்கள் 5–9 · பகுதி எடை & கணுக்கால் வளைவு', hi: 'सप्ताह 5–9 · आंशिक भार व टखने की गति' },
        focus: { en: 'Ankle alphabet pumps, calf scar release, progressive partial-to-full weight shifting.', ta: 'கணுக்கால் சுழற்சி மற்றும் மென்மையான நடை பயிற்சி.', hi: 'टखने के पंप और धीरे-धीरे वजन स्थानांतरण।' },
        precaution: { en: 'Monitor evening ankle swelling and elevate post-session.', ta: 'பயிற்சிக்குப் பின் காலை உயர்த்தி வைக்கவும்.', hi: 'अभ्यास के बाद पैर को ऊपर रखें।' },
      },
      {
        maxWeek: 16,
        phaseLabel: { en: 'Weeks 10–16 · Gait & Balance Restoration', ta: 'வாரங்கள் 10–16 · நொண்டல் இன்றி நடை & சமநிலை', hi: 'सप्ताह 10–16 · चाल और संतुलन बहाली' },
        focus: { en: 'Single-leg proprioception, heel raises, stair descent retraining without limping.', ta: 'ஒற்றைக் கால் சமநிலை மற்றும் படிக்கட்டு பயிற்சி.', hi: 'संतुलन बोर्ड और सीढ़ी चढ़ने का अभ्यास।' },
        precaution: { en: 'Avoid uneven outdoor running until symmetry > 90%.', ta: 'சமநிலை முழுமையாக வரும் வரை ஓட வேண்டாம்.', hi: 'संतुलन पूरा होने तक दौड़ने से बचें।' },
      },
    ],
  },
  {
    id: 'knee-femur',
    label: {
      en: 'Knee / Thigh / Hip Region',
      ta: 'முழங்கால் / தொடை / இடுப்பு பகுதி',
      hi: 'घुटना / जांघ / कूल्हा क्षेत्र',
    },
    milestones: [
      {
        maxWeek: 4,
        phaseLabel: { en: 'Weeks 1–4 · Patellar Glide & Extension Lock', ta: 'வாரங்கள் 1–4 · சில்லு இயக்கம் & நேர் நீட்சி', hi: 'सप्ताह 1–4 · पटेला ग्लाइड व सीधा विस्तार' },
        focus: { en: 'Preventing knee extension lag, patellar mobilization, and pain-free heel slides.', ta: 'முழங்கால் நேராக்குதல் மற்றும் குதிகால் இழுப்பு பயிற்சி.', hi: 'घुटने को पूरा सीधा करना और हील स्लाइड।' },
        precaution: { en: 'Never place pillows directly under a bent knee long-term.', ta: 'முழங்காலுக்கு கீழ் தலையணை நீண்ட நேரம் வைக்காதீர்கள்.', hi: 'घुटने के नीचे लंबे समय तक तकिया न रखें।' },
      },
      {
        maxWeek: 9,
        phaseLabel: { en: 'Weeks 5–9 · 90°–115° Bend & Closed-Chain Strength', ta: 'வாரங்கள் 5–9 · 90°–115° மடிப்பு & வலிமை', hi: 'सप्ताह 5–9 · 90°–115° मोड़ व मजबूती' },
        focus: { en: 'Mini-squat holds, stationary cycle progression, hip abductor stabilization.', ta: 'சைக்கிள் பயிற்சி மற்றும் இடுப்பு தசை வலு.', hi: 'स्टेशनरी साइकिल और कूल्हे की स्थिरता।' },
        precaution: { en: 'Avoid deep twisting pivots during early callus union.', ta: 'திடீர் திருப்பங்களைத் தவிர்க்கவும்.', hi: 'अचानक मुड़ने से बचें।' },
      },
      {
        maxWeek: 16,
        phaseLabel: { en: 'Weeks 10–16 · Full Functional Loading', ta: 'வாரங்கள் 10–16 · முழு இயக்க மீட்பு', hi: 'सप्ताह 10–16 · पूर्ण कार्यात्मक लोडिंग' },
        focus: { en: 'Step-ups, sit-to-stand power, and return to full daily walking endurance.', ta: 'படிக்கட்டு ஏறுதல் மற்றும் நீண்ட தூர நடை பயிற்சி.', hi: 'स्टेप-अप्स और दैनिक चलने की क्षमता।' },
        precaution: { en: 'Confirm final orthopedic union clearance for impact activity.', ta: 'மருத்துவர் உறுதி செய்த பின் உடற்பயிற்சி கூட்டவும்.', hi: 'प्रभावी खेलों से पहले डॉक्टर की पुष्टि लें।' },
      },
    ],
  },
];

interface PacerProtocol {
  id: string;
  label: Record<Language, string>;
  workSeconds: number;
  restSeconds: number;
  workCue: Record<Language, string>;
  restCue: Record<Language, string>;
}

const PACER_PROTOCOLS: PacerProtocol[] = [
  {
    id: 'isometric',
    label: {
      en: '10s Isometric Muscle Hold · 10s Rest',
      ta: '10 விநாடி தசை இறுக்கப் பயிற்சி · 10 விநாடி ஓய்வு',
      hi: '10 सेकंड आइसोमेट्रिक होल्ड · 10 सेकंड विश्राम',
    },
    workSeconds: 10,
    restSeconds: 10,
    workCue: { en: 'Gentle Muscle Engage (Hold)', ta: 'மெதுவாக தசையை இறுக்கிப் பிடிக்கவும்', hi: 'मांसपेशी को धीरे से कसकर रोकें' },
    restCue: { en: 'Relax & Breathe Out', ta: 'தளர்த்தி மூச்சு விடவும்', hi: 'मांसपेशी ढीली छोड़ें और सांस छोड़ें' },
  },
  {
    id: 'vestibular',
    label: {
      en: '20s Vestibular Gaze Hold · 10s Rest',
      ta: '20 விநாடி தலைசுற்றல் கண் நிலை · 10 விநாடி ஓய்வு',
      hi: '20 सेकंड चक्कर-रोधी दृष्टि स्थिरता · 10 सेकंड विश्राम',
    },
    workSeconds: 20,
    restSeconds: 10,
    workCue: { en: 'Fix Gaze & Turn Slowly', ta: 'புள்ளியைப் பார்த்து தலையை மெதுவாக திருப்பவும்', hi: 'एक बिंदु पर ध्यान रखकर सिर धीरे घुमाएं' },
    restCue: { en: 'Eyes Rest & Settle', ta: 'கண்களுக்கு ஓய்வு கொடுங்கள்', hi: 'आंखों को आराम दें' },
  },
  {
    id: 'calm-breath',
    label: {
      en: '4s Nasal Inhale · 6s Slow Exhale',
      ta: '4 விநாடி மூச்சு உள்ளே · 6 விநாடி மெதுவாக வெளியே',
      hi: '4 सेकंड श्वास अंदर · 6 सेकंड धीमे बाहर',
    },
    workSeconds: 4,
    restSeconds: 6,
    workCue: { en: 'Slow Deep Inhale', ta: 'மெதுவாக மூச்சை உள்ளிழுக்கவும்', hi: 'धीरे गहरी सांस लें' },
    restCue: { en: 'Long Relaxing Exhale', ta: 'தளர்ந்து மூச்சை வெளியே விடவும்', hi: 'लम्बी और शांत सांस छोड़ें' },
  },
];

export function RehabToolkitSection({
  lang,
  t,
  onSelectServiceWithNote,
}: RehabToolkitSectionProps) {
  const [activeTab, setActiveTab] = useState<ToolkitTab>('rom');

  // Tool 1: Joint Mobility State
  const [selectedJointId, setSelectedJointId] = useState<string>('shoulder');
  const currentJoint = useMemo(
    () => JOINT_OPTIONS.find((j) => j.id === selectedJointId) || JOINT_OPTIONS[0],
    [selectedJointId]
  );
  const [jointAngle, setJointAngle] = useState<number>(currentJoint.defaultAngle);

  const handleSelectJoint = (id: string) => {
    const found = JOINT_OPTIONS.find((j) => j.id === id);
    setSelectedJointId(id);
    if (found) setJointAngle(found.defaultAngle);
  };

  const romRatio = Math.min(1, Math.max(0, jointAngle / currentJoint.normalMax));
  const romPct = Math.round(romRatio * 100);
  const stiffnessTier =
    romPct >= 80
      ? { en: 'Near-Normal Mobility', ta: 'இயல்புக்கு அருகில்', hi: 'लगभग सामान्य गति' }
      : romPct >= 55
      ? { en: 'Moderate Joint Restriction', ta: 'மிதமான மூட்டு இறுக்கம்', hi: 'मध्यम जकड़न' }
      : { en: 'Significant Mobility Deficit', ta: 'அதிக இயக்கக் குறைபாடு', hi: 'अधिक गतिशीलता कमी' };

  // Tool 2: Fracture Week Planner State
  const [fractureSiteId, setFractureSiteId] = useState<string>('ankle-tibia');
  const [fractureWeek, setFractureWeek] = useState<number>(6);
  const currentSite = useMemo(
    () => FRACTURE_SITES.find((f) => f.id === fractureSiteId) || FRACTURE_SITES[0],
    [fractureSiteId]
  );
  const currentMilestone = useMemo(() => {
    return (
      currentSite.milestones.find((m) => fractureWeek <= m.maxWeek) ||
      currentSite.milestones[currentSite.milestones.length - 1]
    );
  }, [currentSite, fractureWeek]);

  // Tool 3: Guided Pacer State
  const [protocolId, setProtocolId] = useState<string>('isometric');
  const currentProtocol = useMemo(
    () => PACER_PROTOCOLS.find((p) => p.id === protocolId) || PACER_PROTOCOLS[0],
    [protocolId]
  );
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [phase, setPhase] = useState<'work' | 'rest'>('work');
  const [secondsLeft, setSecondsLeft] = useState<number>(currentProtocol.workSeconds);
  const [rounds, setRounds] = useState<number>(0);

  const selectProtocol = (id: string) => {
    const next = PACER_PROTOCOLS.find((p) => p.id === id) || PACER_PROTOCOLS[0];
    setProtocolId(id);
    setIsRunning(false);
    setPhase('work');
    setSecondsLeft(next.workSeconds);
    setRounds(0);
  };

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        if (phase === 'work') {
          setPhase('rest');
          return currentProtocol.restSeconds;
        }
        setPhase('work');
        setRounds((r) => r + 1);
        return currentProtocol.workSeconds;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning, phase, currentProtocol]);

  const phaseTotal =
    phase === 'work' ? currentProtocol.workSeconds : currentProtocol.restSeconds;
  const ringProgress = 1 - secondsLeft / phaseTotal;
  const ringCircumference = 2 * Math.PI * 52;

  return (
    <section
      id="rehab-toolkit"
      className="py-12 sm:py-16 lg:py-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto border-t border-[#E5DDF5]"
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10"
      >
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-[#5B21B6] mb-2">
            {t.toolkit.eyebrow}
          </p>
          <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#170F26] text-balance mb-3">
            {t.toolkit.heading}
          </h2>
          <p className="text-sm sm:text-base text-[#4D3F68] leading-relaxed">
            {t.toolkit.subheading}
          </p>
        </div>

        {/* Segmented Tab Controls */}
        <div className="grid grid-cols-1 sm:inline-flex sm:flex-wrap items-center gap-1 p-1.5 bg-[#F3EEFC] border border-[#E5DDF5] rounded-xl w-full sm:w-auto shrink-0">
          {(
            [
              { id: 'rom', label: t.toolkit.tabRom, Icon: Activity },
              { id: 'fracture', label: t.toolkit.tabFracture, Icon: CalendarClock },
              { id: 'pacer', label: t.toolkit.tabPacer, Icon: Timer },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative inline-flex items-center justify-center sm:justify-start gap-2 px-3.5 py-2.5 sm:py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-[#23084E]' : 'text-[#4D3F68] hover:text-[#170F26]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="toolkitTabBg"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-xs border border-[#E5DDF5]/60"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 text-[#5B21B6]" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </motion.div>

      <div className="bg-white border border-[#E5DDF5] rounded-3xl p-5 sm:p-8 lg:p-10 shadow-sm shadow-[#23084E]/5">
        <AnimatePresence mode="wait">
          {activeTab === 'rom' && (
            <motion.div
              key="toolkit-rom"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
            >
              {/* Controls */}
              <div className="lg:col-span-7 space-y-6">
                <div>
                  <label
                    htmlFor="toolkit-joint-select"
                    className="block text-xs font-semibold text-[#170F26] mb-2"
                  >
                    {t.toolkit.romSelectJoint}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {JOINT_OPTIONS.map((joint) => {
                      const active = joint.id === selectedJointId;
                      return (
                        <button
                          key={joint.id}
                          type="button"
                          onClick={() => handleSelectJoint(joint.id)}
                          className={`px-3.5 py-2.5 text-left text-xs font-semibold rounded-xl border transition-colors ${
                            active
                              ? 'bg-[#23084E] text-white border-[#23084E]'
                              : 'bg-[#FAF8FF] text-[#170F26] border-[#E5DDF5] hover:border-[#5B21B6]'
                          }`}
                        >
                          {joint.name[lang]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-[#170F26]">
                      {t.toolkit.romCurrentAngle}
                    </span>
                    <span className="font-mono font-bold text-[#5B21B6] tabular-nums">
                      {jointAngle}° / {currentJoint.normalMax}°
                    </span>
                  </div>
                  <input
                    id="toolkit-rom-slider"
                    type="range"
                    min={10}
                    max={currentJoint.normalMax}
                    value={jointAngle}
                    onChange={(e) => setJointAngle(Number(e.target.value))}
                    className="w-full accent-[#5B21B6] cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] text-[#4D3F68] font-mono mt-1">
                    <span>10°</span>
                    <span>
                      {t.toolkit.romNormalTarget}: {currentJoint.normalMax}°
                    </span>
                  </div>
                </div>

                <p className="text-sm text-[#4D3F68] leading-relaxed">
                  {currentJoint.guidance[lang]}
                </p>

                <button
                  type="button"
                  onClick={() => {
                    const estimatedPain = romPct < 55 ? 7 : romPct < 80 ? 5 : 3;
                    onSelectServiceWithNote(currentJoint.serviceId, estimatedPain, false);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {t.toolkit.romApplyBooking}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Calibrated SVG Goniometer Arc */}
              <div className="lg:col-span-5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                <svg
                  viewBox="0 0 220 130"
                  className="w-full max-w-[260px] mb-3"
                  aria-hidden="true"
                >
                  <path
                    d="M 20 110 A 90 90 0 0 1 200 110"
                    fill="none"
                    stroke="#E5DDF5"
                    strokeWidth="14"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 20 110 A 90 90 0 0 1 200 110"
                    fill="none"
                    stroke="#5B21B6"
                    strokeWidth="14"
                    strokeLinecap="round"
                    strokeDasharray={Math.PI * 90}
                    strokeDashoffset={Math.PI * 90 * (1 - romRatio)}
                    className="transition-all duration-200"
                  />
                </svg>
                <div className="font-mono text-3xl font-bold text-[#23084E] tabular-nums">
                  {romPct}%
                </div>
                <div className="text-xs font-semibold text-[#5B21B6] mt-1">
                  {stiffnessTier[lang]}
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'fracture' && (
            <motion.div
              key="toolkit-fracture"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
            >
              <div className="lg:col-span-5 space-y-6">
                <div>
                  <label className="block text-xs font-semibold text-[#170F26] mb-2">
                    {t.toolkit.fractureSiteLabel}
                  </label>
                  <div className="space-y-2">
                    {FRACTURE_SITES.map((site) => {
                      const active = site.id === fractureSiteId;
                      return (
                        <button
                          key={site.id}
                          type="button"
                          onClick={() => setFractureSiteId(site.id)}
                          className={`w-full px-4 py-3 text-left text-xs font-semibold rounded-xl border transition-colors ${
                            active
                              ? 'bg-[#23084E] text-white border-[#23084E]'
                              : 'bg-[#FAF8FF] text-[#170F26] border-[#E5DDF5] hover:border-[#5B21B6]'
                          }`}
                        >
                          {site.label[lang]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-[#170F26]">
                      {t.toolkit.fractureWeekLabel}
                    </span>
                    <span className="font-mono font-bold text-[#5B21B6] tabular-nums">
                      Week {fractureWeek}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={16}
                    value={fractureWeek}
                    onChange={(e) => setFractureWeek(Number(e.target.value))}
                    className="w-full accent-[#5B21B6] cursor-pointer"
                  />
                </div>
              </div>

              <div className="lg:col-span-7 bg-[#FAF8FF] border border-[#E5DDF5] rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="text-xs font-semibold text-[#5B21B6]">
                  {currentSite.label[lang]} · Week {fractureWeek}
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-[#23084E]">
                  {currentMilestone.phaseLabel[lang]}
                </h3>
                <p className="text-sm sm:text-base text-[#170F26] leading-relaxed">
                  {currentMilestone.focus[lang]}
                </p>
                <div className="pt-4 border-t border-[#E5DDF5] text-xs text-[#4D3F68]">
                  <strong className="text-[#23084E]">Clinical Safety:</strong>{' '}
                  {currentMilestone.precaution[lang]}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSelectServiceWithNote('post-fracture-rehab', fractureWeek <= 4 ? 7 : 5, true)
                  }
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {t.toolkit.fractureApplyBooking}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}

          {activeTab === 'pacer' && (
            <motion.div
              key="toolkit-pacer"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
            >
              <div className="lg:col-span-7 space-y-5">
                <div className="text-xs font-semibold text-[#170F26]">
                  {t.toolkit.pacerSelectProtocol}
                </div>
                <div className="space-y-2">
                  {PACER_PROTOCOLS.map((proto) => {
                    const active = proto.id === protocolId;
                    return (
                      <button
                        key={proto.id}
                        type="button"
                        onClick={() => selectProtocol(proto.id)}
                        className={`w-full px-4 py-3 text-left text-xs font-semibold rounded-xl border transition-colors ${
                          active
                            ? 'bg-[#23084E] text-white border-[#23084E]'
                            : 'bg-[#FAF8FF] text-[#170F26] border-[#E5DDF5] hover:border-[#5B21B6]'
                        }`}
                      >
                        {proto.label[lang]}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsRunning((r) => !r)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-sm font-semibold rounded-lg transition-colors"
                  >
                    {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {isRunning ? t.toolkit.pacerPause : t.toolkit.pacerStart}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsRunning(false);
                      setPhase('work');
                      setSecondsLeft(currentProtocol.workSeconds);
                      setRounds(0);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#23084E] text-sm font-semibold rounded-lg transition-colors"
                  >
                    <RotateCcw className="w-4 h-4 text-[#5B21B6]" />
                    {t.toolkit.pacerReset}
                  </button>
                  <span className="text-xs font-mono text-[#4D3F68] tabular-nums ml-auto">
                    {t.toolkit.pacerRound}: {rounds}
                  </span>
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                <div className="relative w-36 h-36 flex items-center justify-center mb-3">
                  <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden="true">
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      fill="none"
                      stroke="#E5DDF5"
                      strokeWidth="8"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      fill="none"
                      stroke={phase === 'work' ? '#5B21B6' : '#8B5CF6'}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringCircumference * (1 - ringProgress)}
                      className="transition-all duration-300"
                    />
                  </svg>
                  <span className="absolute font-mono text-3xl font-bold text-[#23084E] tabular-nums">
                    {secondsLeft}s
                  </span>
                </div>
                <div className="text-sm font-bold text-[#5B21B6]">
                  {phase === 'work'
                    ? currentProtocol.workCue[lang]
                    : currentProtocol.restCue[lang]}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
