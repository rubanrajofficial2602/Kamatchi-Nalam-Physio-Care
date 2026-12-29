export type Language = 'en' | 'ta' | 'hi';

export type ServiceCategory = 'all' | 'spine' | 'limbs' | 'fracture';

export interface LocalizedText {
  en: string;
  ta: string;
  hi: string;
}

export interface OrthoService {
  id: string;
  number: string;
  category: Exclude<ServiceCategory, 'all'>;
  title: LocalizedText;
  subtitle: LocalizedText;
  description: LocalizedText;
  modalities: LocalizedText[];
  recoveryWindow: LocalizedText;
  bodyZoneId: string;
  image?: string;
  featured?: boolean;
}

export interface FracturePhase {
  phase: string;
  weeks: LocalizedText;
  title: LocalizedText;
  summary: LocalizedText;
  milestones: LocalizedText[];
}

export interface TimeSlotOption {
  slotKey: string;
  label: string;
  session: 'morning' | 'evening';
}

export interface SeedTestimonial {
  id: string;
  patientName: string;
  patientRole: LocalizedText;
  conditionTag: LocalizedText;
  outcomeMetric: LocalizedText;
  quote: LocalizedText;
  rating: number;
  dateLabel: string;
}

export const CLINIC_IMAGES = {
  logo: '/assets/aistudio/20261203_105718_0e43cb19.png',
  hero: '/src/assets/images/hero_ortho_clinic_1797040615185.jpg',
  spineManual: '/src/assets/images/service_spine_manual_1797040615330.jpg',
  fractureRehab: '/src/assets/images/service_fracture_rehab_1797040615399.jpg',
  jointShoulder: '/src/assets/images/service_joint_shoulder_1797040615623.jpg',
  specialist: '/src/assets/images/specialist_portrait_1797040615329.jpg',
} as const;

export const CLINIC_SLOTS: TimeSlotOption[] = [
  { slotKey: '0900', label: '09:00 AM', session: 'morning' },
  { slotKey: '0945', label: '09:45 AM', session: 'morning' },
  { slotKey: '1030', label: '10:30 AM', session: 'morning' },
  { slotKey: '1115', label: '11:15 AM', session: 'morning' },
  { slotKey: '1200', label: '12:00 PM', session: 'morning' },
  { slotKey: '1600', label: '04:00 PM', session: 'evening' },
  { slotKey: '1645', label: '04:45 PM', session: 'evening' },
  { slotKey: '1730', label: '05:30 PM', session: 'evening' },
  { slotKey: '1815', label: '06:15 PM', session: 'evening' },
  { slotKey: '1900', label: '07:00 PM', session: 'evening' },
];

export const ORTHO_SERVICES: OrthoService[] = [
  {
    id: 'neck-pain',
    number: '01',
    category: 'spine',
    bodyZoneId: 'neck',
    image: CLINIC_IMAGES.spineManual,
    featured: true,
    title: {
      en: 'Neck Pain',
      ta: 'கழுத்து வலி சிகிச்சை',
      hi: 'गर्दन दर्द उपचार',
    },
    subtitle: {
      en: 'Cervical Spondylosis · Disc Decompression · Posture',
      ta: 'கழுத்து எலும்பு தேய்மானம் · நரம்பு அழுத்த நிவாரணம்',
      hi: 'सर्वाइकल स्पोंडिलोसिस · डिस्क डीकंप्रेसन',
    },
    description: {
      en: 'Targeted manual cervical traction, deep neck flexor activation, and ergonomic re-education for radiating arm numbness, stiffness, and desk-related cervical strain.',
      ta: 'கழுத்து விறைப்பு, கை மரத்துப்போதல் மற்றும் கழுத்து எலும்பு தேய்மானத்திற்கு துல்லியமான கைமுறை சிகிச்சை மற்றும் தசை வலுப்படுத்தும் பயிற்சிகள்.',
      hi: 'गर्दन की जकड़न, नस दबने और सर्वाइकल दर्द के लिए सटीक मैनुअल ट्रैक्शन व मांसपेशी मजबूती चिकित्सा।',
    },
    modalities: [
      { en: 'Manual Cervical Mobilization', ta: 'கழுத்து மூட்டு சீரமைப்பு', hi: 'सर्वाइकल मोबिलाइजेशन' },
      { en: 'Nerve Glide Protocol', ta: 'நரம்பு இயக்கம் சீரமைப்பு', hi: 'नर्व ग्लाइड प्रोटोकॉल' },
      { en: 'Deep Flexor Strengthening', ta: 'ஆழ்ந்த கழுத்து தசை பயிற்சி', hi: 'डीप फ्लेक्सर स्ट्रेंथनिंग' },
    ],
    recoveryWindow: {
      en: '2–5 Weeks',
      ta: '2–5 வாரங்கள்',
      hi: '2–5 सप्ताह',
    },
  },
  {
    id: 'back-pain',
    number: '02',
    category: 'spine',
    bodyZoneId: 'back',
    title: {
      en: 'Back Pain',
      ta: 'முதுகு வலி சிகிச்சை',
      hi: 'पीठ दर्द उपचार',
    },
    subtitle: {
      en: 'Lumbar Disc Care · Sciatica · Core Stability',
      ta: 'இடுப்பு டிஸ்க் · சயாட்டிகா நரம்பு வலி',
      hi: 'लम्बर डिस्क केयर · साइटिका · कोर स्टेबिलिटी',
    },
    description: {
      en: 'McKenzie mechanical assessment, segmental lumbar mobilization, and progressive multifidus stabilization to relieve acute spasms, slip disc pain, and sciatic nerve irritation.',
      ta: 'டிஸ்க் பிதுக்கம், சயாட்டிகா கால் வலி மற்றும் நாள்பட்ட இடுப்பு வலியை சரிசெய்யும் மெக்கென்சி முறை மற்றும் மையத் தசை பயிற்சிகள்.',
      hi: 'स्लिप डिस्क, साइटिका और कमर दर्द के लिए मैकेंजी असेसमेंट और रीढ़ स्थिरता व्यायाम।',
    },
    modalities: [
      { en: 'McKenzie Directional Therapy', ta: 'மெக்கென்சி திசைசார் சிகிச்சை', hi: 'मैकेंजी थेरेपी' },
      { en: 'Sciatic Nerve Release', ta: 'சயாட்டிகா நரம்பு தளர்வு', hi: 'साइटिका नर्व रिलीज' },
      { en: 'Lumbar Core Rebuilding', ta: 'இடுப்பு மையத் தசை வலு', hi: 'लम्बर कोर रीबिल्डिंग' },
    ],
    recoveryWindow: {
      en: '3–6 Weeks',
      ta: '3–6 வாரங்கள்',
      hi: '3–6 सप्ताह',
    },
  },
  {
    id: 'hip-pain',
    number: '03',
    category: 'limbs',
    bodyZoneId: 'hip',
    title: {
      en: 'Hip Pain',
      ta: 'இடுப்பு மூட்டு வலி',
      hi: 'कूल्हे का दर्द',
    },
    subtitle: {
      en: 'Pelvic Alignment · Bursitis · Hip Mobility',
      ta: 'இடுப்பு மூட்டு சீரமைப்பு · நடை சமநிலை',
      hi: 'पेल्विक अलाइनमेंट · बर्साइटिस · हिप मोबिलिटी',
    },
    description: {
      en: 'Precision hip capsule stretching, gluteal medius strengthening, and gait mechanics correction for trochanteric bursitis, hip impingement, and post-arthroplasty recovery.',
      ta: 'இடுப்பு மூட்டு இறுக்கம், பக்கவாட்டு வலி மற்றும் மூட்டு மாற்று அறுவை சிகிச்சைக்குப் பிந்தைய நடைப் பயிற்சிகள்.',
      hi: 'हिप इम्पिंजमेंट, बर्साइटिस और हिप रिप्लेसमेंट के बाद चलने के संतुलन का पुनर्वास।',
    },
    modalities: [
      { en: 'Capsular Joint Glides', ta: 'மூட்டு உறை தளர்வு', hi: 'कैप्सुलर जॉइंट ग्लाइड्स' },
      { en: 'Gluteal Kinetic Control', ta: 'பிட்ட தசை கட்டுப்பாடு', hi: 'ग्लूटियल कंट्रोल' },
      { en: 'Gait Correction', ta: 'நடை சீரமைப்பு', hi: 'गेट करेक्शन' },
    ],
    recoveryWindow: {
      en: '4–7 Weeks',
      ta: '4–7 வாரங்கள்',
      hi: '4–7 सप्ताह',
    },
  },
  {
    id: 'shoulder-pain',
    number: '04',
    category: 'limbs',
    bodyZoneId: 'shoulder',
    image: CLINIC_IMAGES.jointShoulder,
    featured: true,
    title: {
      en: 'Shoulder Pain',
      ta: 'தோள்பட்டை வலி',
      hi: 'कंधे का दर्द',
    },
    subtitle: {
      en: 'Frozen Shoulder · Rotator Cuff · Scapular Rhythm',
      ta: 'உறைந்த தோள்பட்டை · தசைநார் கிழிவு மறுவாழ்வு',
      hi: 'फ्रोज़न शोल्डर · रोटेटर कफ · स्कापुलर रिदम',
    },
    description: {
      en: 'Grade-specific glenohumeral mobilization and rotator cuff isometric loading to restore overhead reach in adhesive capsulitis (frozen shoulder) and tendon impingement.',
      ta: 'உறைந்த தோள்பட்டை (Frozen Shoulder) மற்றும் கை தூக்க முடியாத நிலைக்கு மூட்டு அசைவு மீட்பு மற்றும் ரொட்டேட்டர் கஃப் பயிற்சிகள்.',
      hi: 'फ्रोज़न शोल्डर और रोटेटर कफ चोट में हाथ ऊपर उठाने की क्षमता वापस लाने की सटीक थेरेपी।',
    },
    modalities: [
      { en: 'Capsular Release Mobilization', ta: 'தோள் மூட்டு தளர்வு', hi: 'कैप्सुलर रिलीज' },
      { en: 'Rotator Cuff Loading', ta: 'தோள் தசைநார் வலு', hi: 'रोटेटर कफ लोडिंग' },
      { en: 'Scapular Kinematics', ta: 'தோள் எலும்பு ஒருங்கிணைப்பு', hi: 'स्कापुलर किनेमेटिक्स' },
    ],
    recoveryWindow: {
      en: '4–8 Weeks',
      ta: '4–8 வாரங்கள்',
      hi: '4–8 सप्ताह',
    },
  },
  {
    id: 'heel-foot-pain',
    number: '05',
    category: 'limbs',
    bodyZoneId: 'foot',
    title: {
      en: 'Heel and Foot Pain',
      ta: 'குதிகால் மற்றும் பாத வலி',
      hi: 'एड़ी और पैर का दर्द',
    },
    subtitle: {
      en: 'Plantar Fasciitis · Calcaneal Spur · Ankle Mechanics',
      ta: 'குதிகால் முள் · பாத தசைநார் அழற்சி',
      hi: 'प्लांटर फेशिआइटिस · एड़ी की हड्डी बढ़ना',
    },
    description: {
      en: 'Extracorporeal soft-tissue release, eccentric calf-Achilles loading, plantar arch taping, and footwear biomechanics guidance to eliminate morning first-step heel pain.',
      ta: 'காலையில் எழுந்தவுடன் ஏற்படும் குதிகால் வலி, பாத எரிச்சல் மற்றும் கணுக்கால் சுளுக்குக்கு நவீன தசைநார் சிகிச்சை.',
      hi: 'सुबह पहले कदम पर एड़ी के तेज दर्द और प्लांटर फेशिआइटिस के लिए बायोमैकेनिकल उपचार।',
    },
    modalities: [
      { en: 'Plantar Fascia Release', ta: 'பாத தசைநார் தளர்வு', hi: 'प्लांटर फेशिया रिलीज' },
      { en: 'Eccentric Achilles Protocol', ta: 'குதிகால் நரம்பு வலு', hi: 'एचिलीज़ लोडिंग' },
      { en: 'Arch Support Taping', ta: 'பாத வில் டேப்பிங்', hi: 'आर्च सपोर्ट टेपिंग' },
    ],
    recoveryWindow: {
      en: '3–6 Weeks',
      ta: '3–6 வாரங்கள்',
      hi: '3–6 सप्ताह',
    },
  },
  {
    id: 'spinal-care',
    number: '06',
    category: 'spine',
    bodyZoneId: 'spine',
    title: {
      en: 'Spinal Care and Protection',
      ta: 'முதுகுத்தண்டு பாதுகாப்பு & பராமரிப்பு',
      hi: 'रीढ़ की देखभाल और सुरक्षा',
    },
    subtitle: {
      en: 'Postural Ergonomics · Scoliosis · Preventive Spine Health',
      ta: 'தண்டுவட வளைவு · பணிச்சூழல் முதுகுப் பாதுகாப்பு',
      hi: 'पोस्चर एर्गोनॉमिक्स · स्कोलियोसिस · स्पाइन प्रोटेक्शन',
    },
    description: {
      en: 'Comprehensive spinal alignment screening, thoracic extension mobility, and daily load-lifting protection strategies designed to prevent recurring disc degeneration.',
      ta: 'எதிர்கால முதுகுத்தண்டு தேய்மானத்தைத் தடுக்க முழுமையான தண்டுவடப் பரிசோதனை மற்றும் பாதுகாப்பான உடல் நிலைப் பயிற்சிகள்.',
      hi: 'भविष्य में डिस्क की समस्या से बचाव के लिए रीढ़ की जांच, थोरैसिक मोबिलिटी और एर्गोनॉमिक प्रशिक्षण।',
    },
    modalities: [
      { en: 'Spinal Alignment Screening', ta: 'தண்டுவட சீரமைப்பு சோதனை', hi: 'स्पाइनल स्क्रीनिंग' },
      { en: 'Thoracic Extension Work', ta: 'மேல் முதுகு நீட்சி', hi: 'थोरैसिक एक्सटेंशन' },
      { en: 'Ergonomic Load Training', ta: 'பார தூக்கல் பாதுகாப்பு', hi: 'एर्गोनॉमिक लोड ट्रेनिंग' },
    ],
    recoveryWindow: {
      en: 'Ongoing / 4 Weeks',
      ta: 'தொடர் பராமரிப்பு / 4 வாரம்',
      hi: 'नियमित / 4 सप्ताह',
    },
  },
  {
    id: 'joint-knee-pain',
    number: '07',
    category: 'limbs',
    bodyZoneId: 'knee',
    title: {
      en: 'Joint and Knee Pain',
      ta: 'மூட்டு மற்றும் முழங்கால் வலி',
      hi: 'जोड़ों और घुटने का दर्द',
    },
    subtitle: {
      en: 'Osteoarthritis · ACL/Meniscus · Joint Preservation',
      ta: 'முழங்கால் மூட்டு தேய்மானம் · சவ்வு கிழிவு',
      hi: 'ऑस्टियोआर्थराइटिस · लिगामेंट · घुटना संरक्षण',
    },
    description: {
      en: 'Closed-kinetic-chain quadriceps strengthening, patellofemoral tracking correction, and swelling reduction for knee arthritis, stair pain, and ligament injuries.',
      ta: 'படி ஏறும்போது ஏற்படும் முழங்கால் வலி, மூட்டு தேய்மானம் மற்றும் ஜவ்வு காயங்களுக்கு அறுவை சிகிச்சையற்ற வலுப்படுத்தல்.',
      hi: 'घुटने के गठिया, सीढ़ियां चढ़ने में दर्द और लिगामेंट चोट के लिए क्वाड्रिसेप्स व पैटेलर थेरेपी।',
    },
    modalities: [
      { en: 'Patellar Mobilization', ta: 'சில்லு எலும்பு சீரமைப்பு', hi: 'पैटेलर मोबिलाइजेशन' },
      { en: 'Closed-Chain Quad Rehab', ta: 'தொடை தசை வலுப்படுத்தல்', hi: 'क्वाड्रिसेप्स रिहैब' },
      { en: 'Joint Unloading Protocol', ta: 'மூட்டு அழுத்த குறைப்பு', hi: 'जॉइंट अनलोडिंग' },
    ],
    recoveryWindow: {
      en: '4–8 Weeks',
      ta: '4–8 வாரங்கள்',
      hi: '4–8 सप्ताह',
    },
  },
  {
    id: 'elbow-pain',
    number: '08',
    category: 'limbs',
    bodyZoneId: 'elbow',
    title: {
      en: 'Elbow Pain',
      ta: 'முழங்கை வலி சிகிச்சை',
      hi: 'कोहनी का दर्द उपचार',
    },
    subtitle: {
      en: 'Tennis Elbow · Golfer’s Elbow · Tendon Rehab',
      ta: 'டென்னிஸ் எல்போ · முன்கை தசைநார் அழற்சி',
      hi: 'टेनिस एल्बो · गोल्फर एल्बो · टेंडन रिहैब',
    },
    description: {
      en: 'Progressive eccentric wrist-extensor loading, myofascial forearm release, and radial nerve gliding for gripping pain, typing strain, and sports-induced tendinopathy.',
      ta: 'பொருட்களைப் பிடிக்கும்போது ஏற்படும் முழங்கை வலி மற்றும் டென்னிஸ் எல்போ தசைநார் அழற்சிக்கு துல்லியமான சிகிச்சை.',
      hi: 'पकड़ने या टाइपिंग में होने वाले टेनिस एल्बो और गोल्फर एल्बो के लिए एक्सेंट्रिक टेंडन थेरेपी।',
    },
    modalities: [
      { en: 'Myofascial Forearm Release', ta: 'முன்கை தசை தளர்வு', hi: 'मायोफेशियल रिलीज' },
      { en: 'Eccentric Tendon Loading', ta: 'தசைநார் வலு பயிற்சி', hi: 'एक्सेंट्रिक लोडिंग' },
      { en: 'Grip Ergonomics', ta: 'கைப்பிடி சீரமைப்பு', hi: 'ग्रिप एर्गोनॉमिक्स' },
    ],
    recoveryWindow: {
      en: '3–6 Weeks',
      ta: '3–6 வாரங்கள்',
      hi: '3–6 सप्ताह',
    },
  },
  {
    id: 'dizziness',
    number: '09',
    category: 'fracture',
    bodyZoneId: 'head',
    title: {
      en: 'Dizziness & Vertigo',
      ta: 'தலைசுற்றல் & சமநிலை சிகிச்சை',
      hi: 'चक्कर आना और वर्टिगो',
    },
    subtitle: {
      en: 'Vestibular Rehab · BPPV Epley Maneuver · Balance',
      ta: 'காதின் உள்பகுதி சமநிலை · BPPV தலைசுற்றல்',
      hi: 'वेस्टिबुलर रिहैब · बीपीपीवी एप्ले मन्यूवर',
    },
    description: {
      en: 'Evidence-based canalith repositioning (Epley/Semont maneuvers), gaze stabilization exercises, and cervicogenic dizziness treatment to restore confident balance.',
      ta: 'படுக்கையில் திரும்பும்போது அல்லது எழும்போது வரும் தலைசுற்றலுக்கு (BPPV) எப்லி முறை மற்றும் கண்-கழுத்து சமநிலை பயிற்சிகள்.',
      hi: 'बीपीपीवी चक्कर और सर्वाइकल वर्टिगो के लिए एप्ले मन्यूवर व संतुलन पुनर्स्थापना चिकित्सा।',
    },
    modalities: [
      { en: 'Epley Canalith Repositioning', ta: 'எப்லி சமநிலை சீரமைப்பு', hi: 'एप्ले रिपोजिशनिंग' },
      { en: 'Gaze Stabilization Drills', ta: 'பார்வை நிலைத்தன்மை பயிற்சி', hi: 'गेज स्टेबिलाइजेशन' },
      { en: 'Cervical Balance Therapy', ta: 'கழுத்து சமநிலை சிகிச்சை', hi: 'सर्वाइकल बैलेंस' },
    ],
    recoveryWindow: {
      en: '1–3 Weeks',
      ta: '1–3 வாரங்கள்',
      hi: '1–3 सप्ताह',
    },
  },
  {
    id: 'post-fracture-rehab',
    number: '10',
    category: 'fracture',
    bodyZoneId: 'fracture',
    image: CLINIC_IMAGES.fractureRehab,
    featured: true,
    title: {
      en: 'Post-Fracture Treatment and Rehabilitation',
      ta: 'எலும்பு முறிவுக்குப் பிந்தைய சிகிச்சை & மறுவாழ்வு',
      hi: 'फ्रैक्चर के बाद उपचार और पुनर्वास',
    },
    subtitle: {
      en: 'Bone Fracture Recovery · Stiffness Release · Gait Training',
      ta: 'எலும்பு முறிவு குணமடைந்த பின் முழு இயக்க மீட்பு',
      hi: 'हड्डी टूटने के बाद संपूर्ण गति और शक्ति बहाली',
    },
    description: {
      en: 'Dedicated orthopedic rehabilitation provided after bone fractures (plaster cast removal, ORIF plates, or external fixation). Safely restores joint range, muscle bulk, and full weight-bearing confidence.',
      ta: 'எலும்பு முறிவு, மாவுக்கட்டு அல்லது அறுவை சிகிச்சைக்குப் பிறகு ஏற்படும் மூட்டு இறுக்கம் மற்றும் தசை பலவீனத்தை முழுமையாக குணப்படுத்தும் சிறப்பு மறுவாழ்வு.',
      hi: 'प्लास्टर हटने या हड्डी की सर्जरी के बाद जोड़ों की जकड़न दूर करने और दोबारा सामान्य चाल लौटाने का विशेष पुनर्वास कार्यक्रम।',
    },
    modalities: [
      { en: 'Post-Cast Stiffness Release', ta: 'கட்டுக்குப் பின் மூட்டு தளர்வு', hi: 'पोस्ट-कास्ट स्टिफनेस रिलीज' },
      { en: 'Progressive Weight-Bearing', ta: 'படிப்படியான எடை தாங்கல்', hi: 'प्रोग्रेसिव वेट-बियरिंग' },
      { en: 'Scar & Edema Management', ta: 'வீக்கம் & தழும்பு சிகிச்சை', hi: 'सूजन और स्कार प्रबंधन' },
    ],
    recoveryWindow: {
      en: '6–12 Weeks',
      ta: '6–12 வாரங்கள்',
      hi: '6–12 सप्ताह',
    },
  },
];

export const FRACTURE_PHASES: FracturePhase[] = [
  {
    phase: 'Phase 01',
    weeks: { en: 'Weeks 1–3', ta: 'வாரங்கள் 1–3', hi: 'सप्ताह 1–3' },
    title: {
      en: 'Protection, Edema Control & Isometrics',
      ta: 'பாதுகாப்பு, வீக்கக் குறைப்பு & தசை இயக்கம்',
      hi: 'सुरक्षा, सूजन नियंत्रण और आइसोमेट्रिक्स',
    },
    summary: {
      en: 'Gentle elevation, circulatory pumping, and pain-free isometric contractions around the immobilized bone to prevent muscle wasting while respecting early callus formation.',
      ta: 'எலும்பு சேரும் ஆரம்ப கட்டத்தில் வீக்கத்தைக் குறைத்து, கட்டுப் போட்ட இடத்திற்கு அருகிலுள்ள தசைகள் சுருங்காமல் பாதுகாக்கும் மென்மையான பயிற்சிகள்.',
      hi: 'शुरुआती हड्डी जुड़ने के दौरान सूजन कम करना और बिना हिलाए मांसपेशियों को सक्रिय रखना।',
    },
    milestones: [
      { en: 'Swelling & throbbing reduction', ta: 'வீக்கம் மற்றும் வலி குறைப்பு', hi: 'सूजन में कमी' },
      { en: 'Adjacent joint circulation maintained', ta: 'அருகிலுள்ள மூட்டு இரத்த ஓட்டம்', hi: 'रक्त संचार बनाए रखना' },
    ],
  },
  {
    phase: 'Phase 02',
    weeks: { en: 'Weeks 4–6', ta: 'வாரங்கள் 4–6', hi: 'सप्ताह 4–6' },
    title: {
      en: 'Post-Cast Joint Mobilization & ROM',
      ta: 'கட்டு நீக்கிய பின் மூட்டு அசைவு மீட்பு',
      hi: 'प्लास्टर के बाद जोड़ गतिशीलता बहाली',
    },
    summary: {
      en: 'Following orthopedic X-ray union clearance, targeted arthrokinematic glides and active-assisted stretching unlock frozen capsule stiffness after cast or splint removal.',
      ta: 'எக்ஸ்-ரே பரிசோதனைக்குப் பிறகு, மாவுக்கட்டால் ஏற்பட்ட மூட்டு இறுக்கத்தை மென்மையான மூட்டு அசைவுகள் மூலம் படிப்படியாக விடுவித்தல்.',
      hi: 'एक्स-रे पुष्टि के बाद जोड़ों की जकड़न खोलने के लिए सुरक्षित मैनुअल मोबिलाइजेशन।',
    },
    milestones: [
      { en: 'Safe 75%+ joint range restored', ta: '75%+ மூட்டு அசைவு மீட்பு', hi: '75%+ जोड़ गति की वापसी' },
      { en: 'Scar tissue & fascia release', ta: 'அறுவை சிகிச்சை தழும்பு தளர்வு', hi: 'स्कार और ऊतक लचीलापन' },
    ],
  },
  {
    phase: 'Phase 03',
    weeks: { en: 'Weeks 7–10', ta: 'வாரங்கள் 7–10', hi: 'सप्ताह 7–10' },
    title: {
      en: 'Progressive Loading & Bone Remodeling',
      ta: 'படிப்படியான எடை தாங்கல் & எலும்பு வலு',
      hi: 'क्रमिक भार वहन और शक्ति निर्माण',
    },
    summary: {
      en: 'Controlled resistance bands, partial-to-full weight bearing, and Wolff’s Law mechanical loading stimulate stronger bone remodeling and rebuild lost muscle strength.',
      ta: 'எலும்பு அடர்த்தியையும் தசை பலத்தையும் மீட்டெடுக்க எடையைச் சமமாகத் தாங்கும் பயிற்சிகள் மற்றும் எதிர்ப்புத் தசைப் பயிற்சிகள்.',
      hi: 'नियंत्रित रेजिस्टेंस और वजन डालने के अभ्यास से हड्डी और मांसपेशियों की ताकत बढ़ाना।',
    },
    milestones: [
      { en: 'Independent crutch-free walking', ta: 'ஊன்றுகோல் இன்றி சுய நடை', hi: 'बिना सहारे स्वतंत्र चलना' },
      { en: 'Symmetrical limb strength', ta: 'இரு பக்க சம தசை வலு', hi: 'समान अंग शक्ति' },
    ],
  },
  {
    phase: 'Phase 04',
    weeks: { en: 'Weeks 11+', ta: 'வாரங்கள் 11+', hi: 'सप्ताह 11+' },
    title: {
      en: 'Gait Symmetry, Stairs & Return to Life',
      ta: 'முழு நடை சமநிலை & அன்றாட வாழ்க்கை மீட்பு',
      hi: 'संपूर्ण चाल संतुलन और सामान्य जीवन में वापसी',
    },
    summary: {
      en: 'Proprioceptive balance boards, stair mechanics, agility drills, and occupational ergonomics ensure zero limp and long-term joint protection.',
      ta: 'நொண்டல் இன்றி நேர்த்தியான நடை, மாடிப்படி ஏறுதல் மற்றும் அன்றாடப் பணிகளுக்கு முழு நம்பிக்கையுடன் திரும்புதல்.',
      hi: 'सीढ़ियां चढ़ने, संतुलन और बिना लंगड़ाहट के सामान्य कार्य व खेलों में सुरक्षित वापसी।',
    },
    milestones: [
      { en: 'Full functional mobility', ta: 'முழு செயல்பாட்டு இயக்கம்', hi: 'पूर्ण कार्यात्मक गतिशीलता' },
      { en: 'Re-injury prevention plan', ta: 'மீண்டும் காயம் வராமல் பாதுகாப்பு', hi: 'दोबारा चोट से सुरक्षा योजना' },
    ],
  },
];

export const SEED_TESTIMONIALS: SeedTestimonial[] = [
  {
    id: 'seed-1',
    patientName: 'Meenakshi Sundaram',
    patientRole: {
      en: 'Retired School Principal · Chennai',
      ta: 'ஓய்வுபெற்ற பள்ளி முதல்வர் · சென்னை',
      hi: 'सेवानिवृत्त प्रधानाचार्य · चेन्नई',
    },
    conditionTag: {
      en: 'Post-Fracture Treatment & Rehabilitation',
      ta: 'எலும்பு முறிவுக்குப் பிந்தைய மறுவாழ்வு',
      hi: 'फ्रैक्चर के बाद पुनर्वास',
    },
    outcomeMetric: {
      en: '0° to 132° knee bend in 8 weeks post-patella fracture',
      ta: '8 வாரங்களில் 132° முழங்கால் மடிப்பு மீட்பு',
      hi: '8 सप्ताह में 132° घुटने का मोड़ बहाल',
    },
    quote: {
      en: 'After my kneecap fracture surgery, my leg felt locked like stone and I feared I would never climb stairs again. Kamatchi Nalam’s four-phase bone rehab protocol gently unlocked my joint week by week without sharp pain. Today I walk to the temple unaided.',
      ta: 'முழங்கால் சில்லு எலும்பு முறிவு அறுவை சிகிச்சைக்குப் பிறகு கால் மடக்கவே முடியாமல் இருந்தது. காமாட்சி நலம் கிளினிக்கின் படிப்படியான எலும்பு மறுவாழ்வு சிகிச்சையால் இப்போது யார் உதவியும் இன்றி நடக்கிறேன்.',
      hi: 'घुटने की हड्डी टूटने की सर्जरी के बाद मेरा पैर बिल्कुल जाम हो गया था। कामाक्षी नलम के चार-चरणीय फ्रैक्चर पुनर्वास से 8 सप्ताह में मैं बिना सहारे चलने लगी।',
    },
    rating: 5,
    dateLabel: 'Nov 2026',
  },
  {
    id: 'seed-2',
    patientName: 'Karthikeyan Balasubramanian',
    patientRole: {
      en: 'Senior Software Architect · 41 yrs',
      ta: 'மென்பொருள் வடிவமைப்பாளர் · 41 வயது',
      hi: 'सीनियर सॉफ्टवेयर आर्किटेक्ट · 41 वर्ष',
    },
    conditionTag: {
      en: 'Neck Pain & Spinal Protection',
      ta: 'கழுத்து வலி & முதுகுத்தண்டு பாதுகாப்பு',
      hi: 'गर्दन दर्द और रीढ़ सुरक्षा',
    },
    outcomeMetric: {
      en: 'Tingling resolved in 12 sessions · Full desk ergonomics',
      ta: '12 அமர்வுகளில் கை மரத்துப்போதல் முழு குணம்',
      hi: '12 सेशन में झुनझुनी पूरी तरह ठीक',
    },
    quote: {
      en: 'My C5-C6 disc bulge caused constant tingling down my right arm and sleepless nights. Manual cervical decompression combined with deep neck stability exercises cleared my nerve pain in three weeks and taught me how to protect my spine permanently.',
      ta: 'கழுத்து டிஸ்க் பிரச்சனையால் வலது கையில் தொடர்ந்து மரத்துப்போவதுடன் தூக்கமே இல்லாமல் இருந்தது. இங்கு அளிக்கப்பட்ட கைமுறை சிகிச்சையால் 3 வாரங்களில் முழு நிவாரணம் கிடைத்தது.',
      hi: 'सर्वाइकल डिस्क की वजह से मेरे दाहिने हाथ में लगातार झुनझुनी थी। यहां की मैनुअल डीकंप्रेसन और पोस्चर ट्रेनिंग से तीन सप्ताह में पूरा आराम मिला।',
    },
    rating: 5,
    dateLabel: 'Oct 2026',
  },
  {
    id: 'seed-3',
    patientName: 'Priya Narayanan',
    patientRole: {
      en: 'Classical Bharatanatyam Teacher · 36 yrs',
      ta: 'பரதநாட்டிய ஆசிரியை · 36 வயது',
      hi: 'शास्त्रीय नृत्य शिक्षिका · 36 वर्ष',
    },
    conditionTag: {
      en: 'Heel & Foot Pain · Joint Care',
      ta: 'குதிகால் வலி · மூட்டு பராமரிப்பு',
      hi: 'एड़ी दर्द · जोड़ों की देखभाल',
    },
    outcomeMetric: {
      en: 'Returned to 2-hour studio classes pain-free in 5 weeks',
      ta: '5 வாரங்களில் மீண்டும் நடன வகுப்புகளுக்குத் திரும்பினார்',
      hi: '5 सप्ताह में दर्द-मुक्त नृत्य अभ्यास शुरू',
    },
    quote: {
      en: 'Severe plantar fasciitis made every morning step feel like stepping on glass. Instead of temporary painkillers, they rebuilt my ankle mechanics and plantar arch strength. I am back teaching full choreography comfortably.',
      ta: 'காலையில் கால் வைத்தாலே ஊசி குத்துவது போல வலிக்கும். தற்காலிக வலி நிவாரணி இல்லாமல் பாத வில் மற்றும் கணுக்கால் தசைகளை வலுப்படுத்தி குணப்படுத்தினார்கள்.',
      hi: 'सुबह पैर रखते ही एड़ी में असहनीय दर्द होता था। उन्होंने दवाओं के बजाय मेरी एड़ी और टखने की मांसपेशियों को मजबूत किया और अब मैं आराम से नृत्य सिखाती हूं।',
    },
    rating: 5,
    dateLabel: 'Oct 2026',
  },
  {
    id: 'seed-4',
    patientName: 'Rajeshwari Venkat',
    patientRole: {
      en: 'Homemaker · 58 yrs',
      ta: 'இல்லத்தரசி · 58 வயது',
      hi: 'गृहिणी · 58 वर्ष',
    },
    conditionTag: {
      en: 'Dizziness & Frozen Shoulder',
      ta: 'தலைசுற்றல் & உறைந்த தோள்பட்டை',
      hi: 'चक्कर आना और फ्रोज़न शोल्डर',
    },
    outcomeMetric: {
      en: 'Vertigo cleared in 2 visits · 170° shoulder reach restored',
      ta: '2 அமர்வுகளில் தலைசுற்றல் குணம் · தோள் அசைவு மீட்பு',
      hi: '2 विजिट में चक्कर बंद · कंधे की पूरी गति वापस',
    },
    quote: {
      en: 'I came in terrified of sudden spinning dizziness whenever I lay down, alongside a frozen right shoulder. Within two vestibular Epley sessions my vertigo stopped completely, and gentle capsular stretching gave me my overhead reach back.',
      ta: 'படுத்தாலே உலகம் சுற்றும் அளவுக்கு தலைசுற்றலும், தோள்பட்டை வலியும் இருந்தது. இரண்டே அமர்வுகளில் தலைசுற்றல் நின்று, இப்போது கைகளை மேலே உயர்த்த முடிகிறது.',
      hi: 'लेते ही तेज चक्कर आते थे और दाहिना कंधा जाम था। दो वेस्टिबुलर सेशन में चक्कर पूरी तरह बंद हो गए और कंधा भी पूरा उठने लगा।',
    },
    rating: 5,
    dateLabel: 'Sep 2026',
  },
];

export const BODY_ZONES = [
  {
    id: 'head',
    serviceId: 'dizziness',
    view: 'anterior' as const,
    x: 50,
    y: 10,
    label: { en: 'Vestibular / Vertigo', ta: 'தலைசுற்றல்', hi: 'चक्कर / वर्टिगो' },
  },
  {
    id: 'neck',
    serviceId: 'neck-pain',
    view: 'posterior' as const,
    x: 50,
    y: 18,
    label: { en: 'Cervical Neck', ta: 'கழுத்து', hi: 'गर्दन' },
  },
  {
    id: 'shoulder',
    serviceId: 'shoulder-pain',
    view: 'anterior' as const,
    x: 32,
    y: 25,
    label: { en: 'Shoulder Joint', ta: 'தோள்பட்டை', hi: 'कंधा' },
  },
  {
    id: 'elbow',
    serviceId: 'elbow-pain',
    view: 'anterior' as const,
    x: 24,
    y: 39,
    label: { en: 'Elbow & Tendons', ta: 'முழங்கை', hi: 'कोहनी' },
  },
  {
    id: 'spine',
    serviceId: 'spinal-care',
    view: 'posterior' as const,
    x: 50,
    y: 33,
    label: { en: 'Thoracic Spine Care', ta: 'முதுகுத்தண்டு பாதுகாப்பு', hi: 'रीढ़ सुरक्षा' },
  },
  {
    id: 'back',
    serviceId: 'back-pain',
    view: 'posterior' as const,
    x: 50,
    y: 45,
    label: { en: 'Lower Back & Sciatica', ta: 'இடுப்பு & முதுகு வலி', hi: 'कमर दर्द' },
  },
  {
    id: 'hip',
    serviceId: 'hip-pain',
    view: 'anterior' as const,
    x: 61,
    y: 50,
    label: { en: 'Hip & Pelvis', ta: 'இடுப்பு மூட்டு', hi: 'कूल्हा' },
  },
  {
    id: 'knee',
    serviceId: 'joint-knee-pain',
    view: 'anterior' as const,
    x: 41,
    y: 69,
    label: { en: 'Knee & Joint Care', ta: 'முழங்கால் மூட்டு', hi: 'घुटना' },
  },
  {
    id: 'fracture',
    serviceId: 'post-fracture-rehab',
    view: 'anterior' as const,
    x: 61,
    y: 78,
    label: { en: 'Post-Fracture Rehab', ta: 'எலும்பு முறிவு மறுவாழ்வு', hi: 'फ्रैक्चर पुनर्वास' },
  },
  {
    id: 'foot',
    serviceId: 'heel-foot-pain',
    view: 'posterior' as const,
    x: 42,
    y: 91,
    label: { en: 'Heel & Foot', ta: 'குதிகால் & பாதம்', hi: 'एड़ी और पैर' },
  },
];
