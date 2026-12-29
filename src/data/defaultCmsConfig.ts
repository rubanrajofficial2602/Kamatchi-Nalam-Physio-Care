import type { WhatsAppBillReviewConfig } from '../lib/whatsappBillReview.ts';
import type { GoogleBusinessProfileConfig } from '../lib/googleBusinessProfile.ts';
import type { PortalThemeSettings } from '../lib/portalThemes.ts';
import type { NalamCourse } from '../lib/nalamCourses.ts';
import {
  BODY_ZONES,
  CLINIC_IMAGES,
  CLINIC_SLOTS,
  FRACTURE_PHASES,
  ORTHO_SERVICES,
  SEED_TESTIMONIALS,
  type FracturePhase,
  type LocalizedText,
  type OrthoService,
  type SeedTestimonial,
  type TimeSlotOption,
} from './clinicData.ts';

export interface ManagedService extends OrthoService {
  active: boolean;
}

export interface ManagedBodyZone {
  id: string;
  serviceId: string;
  view: 'anterior' | 'posterior';
  x: number;
  y: number;
  label: LocalizedText;
  active: boolean;
}

export interface ManagedTimeSlot extends TimeSlotOption {
  enabled: boolean;
}

export interface ManagedTestimonial extends SeedTestimonial {
  enabled: boolean;
}

export interface ClinicMediaConfig {
  logo: string;
  hero: string;
  spineManual: string;
  fractureRehab: string;
  jointShoulder: string;
  specialist: string;
}

export interface SectionCopyBlock {
  eyebrow: LocalizedText;
  heading: LocalizedText;
  subheading: LocalizedText;
}

export interface ClinicSectionCopyConfig {
  services: SectionCopyBlock;
  bodyMap: SectionCopyBlock;
  fracture: SectionCopyBlock & { badgeNote: LocalizedText };
  toolkit: SectionCopyBlock;
  booking: SectionCopyBlock;
  testimonials: SectionCopyBlock;
  specialist: { eyebrow: LocalizedText };
  footer: {
    tagline: LocalizedText;
    rights: LocalizedText;
  };
}

export interface ServiceFeeItem {
  serviceId: string;
  singleSessionFee: number;
  fiveSessionPackageFee: number;
  tenSessionPackageFee: number;
}

export interface BillingProcedureItem {
  id: string;
  label: string;
  category: string;
  defaultPrice: number;
}

export interface UpiQrConfig {
  enabled: boolean;
  upiId: string;
  merchantName: string;
  merchantCode: string;
  transactionNote: string;
  qrMode: 'dynamic_amount' | 'static_qr' | 'custom_uploaded';
  customQrDataUrl: string;
  showOnBillForm: boolean;
  showOnBalanceModal: boolean;
  showOnReceipt: boolean;
  instructions: string;
}

export interface ClinicDeskSettings {
  enabled: boolean;
  portalTitle: string;
  deskNotice: string;
  currencySymbol: string;
  consultationFee: number;
  homeVisitSurcharge: number;
  taxPercent: number;
  allowDeskDiscounts: boolean;
  maxDiscountPercent: number;
  invoicePrefix: string;
  upiId: string;
  upiMerchantName: string;
  upiQrConfig?: UpiQrConfig;
  features: {
    enablePatientRegistration: boolean;
    enableInitialAssessment?: boolean;
    enableSlotManagement: boolean;
    enableBillingManager: boolean;
    enablePackageTracker: boolean;
    enableReceiptPrint: boolean;
    enableClinicalNotes?: boolean;
    enableShiftAnalytics?: boolean;
  };
  serviceFees: ServiceFeeItem[];
  billingProcedures?: BillingProcedureItem[];
  assessmentTypes?: string[];
}

export interface FeatureUpdateBroadcast {
  id: string;
  title: string;
  version: string;
  message: string;
  highlights: string[];
  audience: 'all' | 'public' | 'clinic' | 'admin';
  severity: 'feature' | 'important' | 'maintenance';
  ctaLabel?: string;
  ctaUrl?: string;
  enabled: boolean;
  requireAcknowledge: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClinicCmsConfig {
  clinicProfile: {
    brandName: LocalizedText;
    kicker: LocalizedText;
    heroHeadline: LocalizedText;
    heroSubhead: LocalizedText;
    heroImageCaption: LocalizedText;
    specialistName: LocalizedText;
    specialistCredentials: LocalizedText;
    specialistBio: LocalizedText;
    specialistPillars: {
      title: LocalizedText;
      detail: LocalizedText;
    }[];
    hoursTitle: LocalizedText;
    hoursValue: LocalizedText;
    locationTitle: LocalizedText;
    locationValue: LocalizedText;
    phoneTitle: LocalizedText;
    phoneValue: string;
    secondaryPhone?: string;
    clinicEmail?: string;
    mapUrl?: string;
    heroMetrics: {
      value: string;
      label: LocalizedText;
    }[];
  };
  media: ClinicMediaConfig;
  sectionCopy: ClinicSectionCopyConfig;
  features: {
    enableBodyMap: boolean;
    enableFractureRehab: boolean;
    enableTriageEstimator: boolean;
    enableOnlineBooking: boolean;
    enableTestimonials: boolean;
    enablePatientTestimonialSubmission: boolean;
    enableRehabToolkit?: boolean;
    enableNalamCourse?: boolean;
    nalamCourses?: NalamCourse[];
    deletedNalamCourseIds?: string[];
    enableAiChatbot?: boolean;
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
    announcementEnabled?: boolean;
    announcementText?: string;
    announcementTone?: 'info' | 'promo' | 'alert';
    announcementCtaLabel?: string;
    announcementCtaUrl?: string;
    featureBroadcasts?: FeatureUpdateBroadcast[];
    whatsappBillReview?: WhatsAppBillReviewConfig;
    googleBusinessProfile?: GoogleBusinessProfileConfig;
    portalChristmasTheme?: boolean;
    portalThemeSettings?: PortalThemeSettings;
    enabledLanguages: {
      en: boolean;
      ta: boolean;
      hi: boolean;
    };
  };
  deskPortal: ClinicDeskSettings;
  services: ManagedService[];
  fracturePhases: FracturePhase[];
  bodyZones: ManagedBodyZone[];
  timeSlots: ManagedTimeSlot[];
  showcaseTestimonials: ManagedTestimonial[];
  updatedAt: string;
}

export const DEFAULT_MEDIA_CONFIG: ClinicMediaConfig = {
  logo: CLINIC_IMAGES.logo,
  hero: CLINIC_IMAGES.hero,
  spineManual: CLINIC_IMAGES.spineManual,
  fractureRehab: CLINIC_IMAGES.fractureRehab,
  jointShoulder: CLINIC_IMAGES.jointShoulder,
  specialist: CLINIC_IMAGES.specialist,
};

export const DEFAULT_SECTION_COPY: ClinicSectionCopyConfig = {
  services: {
    eyebrow: {
      en: 'Clinical Specialties',
      ta: 'சிறப்பு சிகிச்சைகள்',
      hi: 'क्लिनिकल विशेषज्ञता',
    },
    heading: {
      en: 'Ten targeted orthopedic physiotherapy disciplines',
      ta: 'பத்து துல்லியமான எலும்பு மற்றும் மூட்டு இயன்முறை சிகிச்சைகள்',
      hi: 'दस लक्षित ऑर्थोपेडिक फिजियोथेरेपी सेवाएं',
    },
    subheading: {
      en: 'Every treatment plan pairs hands-on joint mobilization with measurable neuromuscular strengthening, from acute neck strain to post-fracture bone recovery.',
      ta: 'கழுத்து வலி முதல் எலும்பு முறிவுக்குப் பிந்தைய மறுவாழ்வு வரை அனைத்து மூட்டு பிரச்சனைகளுக்கும் நிரந்தர தீர்வு.',
      hi: 'गर्दन के दर्द से लेकर हड्डी टूटने के बाद के पुनर्वास तक, हर मरीज के लिए वैज्ञानिक और व्यक्तिगत उपचार।',
    },
  },
  bodyMap: {
    eyebrow: {
      en: 'Interactive Anatomical Guide',
      ta: 'உடற்கூறியல் வழிகாட்டி',
      hi: 'इंटरैक्टिव शरीर मानचित्र',
    },
    heading: {
      en: 'Pinpoint where it hurts to preview your treatment plan',
      ta: 'வலி உள்ள பகுதியைத் தேர்வு செய்து சிகிச்சைத் திட்டத்தை அறியுங்கள்',
      hi: 'दर्द का स्थान चुनें और उपचार योजना देखें',
    },
    subheading: {
      en: 'Select any anatomical region on the anterior or posterior view to inspect clinical causes, rehabilitation methods, and expected recovery duration.',
      ta: 'முன்புறம் அல்லது பின்புற உடல் வரைபடத்தில் உங்கள் வலி உள்ள பகுதியைத் தொட்டால், அதற்கான காரணம் மற்றும் குணமாகும் கால அளவைக் காணலாம்.',
      hi: 'आगे या पीछे के शरीर चित्र पर किसी भी हिस्से को चुनें और उसके कारण, उपचार तकनीक व रिकवरी समय की जानकारी पाएं।',
    },
  },
  fracture: {
    eyebrow: {
      en: 'Dedicated Specialty · Bone Fracture Recovery',
      ta: 'சிறப்பு சேவை · எலும்பு முறிவுக்குப் பிந்தைய சிகிச்சை',
      hi: 'विशेष सेवा · हड्डी फ्रैक्चर रिकवरी',
    },
    heading: {
      en: 'Treatment and rehabilitation provided after bone fractures',
      ta: 'எலும்பு முறிவுகளுக்குப் பிறகு அளிக்கப்படும் முழுமையான சிகிச்சை மற்றும் மறுவாழ்வு',
      hi: 'हड्डी टूटने (फ्रैक्चर) के बाद विशेष उपचार और पुनर्वास',
    },
    subheading: {
      en: 'Immobilization heals the fracture line, but structured physiotherapy restores joint motion, releases scar stiffness, and rebuilds load-bearing confidence without limping.',
      ta: 'மாவுக்கட்டு எலும்பை சேர்க்கும்; ஆனால் நொண்டல் இன்றி நடக்கவும், மூட்டு இறுக்கத்தை விடுவித்து முழு பலம் பெறவும் பிசியோதெரபி அவசியம்.',
      hi: 'प्लास्टर हड्डी को जोड़ता है, लेकिन जोड़ों की जकड़न खोलने, ताकत बढ़ाने और बिना लंगड़ाहट चलने के लिए चरणबद्ध फिजियोथेरेपी जरूरी है।',
    },
    badgeNote: {
      en: 'Orthopedic X-Ray Coordinated · Plaster & ORIF Safe',
      ta: 'எலும்பு எக்ஸ்-ரே ஆலோசனையுடன் பாதுகாப்பான பயிற்சி',
      hi: 'ऑर्थोपेडिक एक्स-रे समन्वित · प्लास्टर व सर्जरी सुरक्षित',
    },
  },
  toolkit: {
    eyebrow: {
      en: 'Interactive Clinical Toolkit',
      ta: 'நவீன மருத்துவக் கருவிகள்',
      hi: 'इंटरैक्टिव क्लिनिकल टूलकिट',
    },
    heading: {
      en: 'Measure joint mobility, track bone union weeks, and pace recovery',
      ta: 'மூட்டு இயக்கம், எலும்பு கூடும் வாரங்கள் மற்றும் பயிற்சி நேரத்தை கணக்கிடுங்கள்',
      hi: 'जोड़ों की गतिशीलता, फ्रैक्चर सप्ताह और व्यायाम गति की जांच करें',
    },
    subheading: {
      en: 'Use these pre-visit orthopedic tools to estimate joint stiffness, map your post-fracture week milestones, or practice guided isometric pacing.',
      ta: 'மருத்துவரை சந்திக்கும் முன் உங்கள் மூட்டு வளைவு அளவு, எலும்பு முறிவு வார நிலை மற்றும் ஐசோமெட்ரிக் பயிற்சி நேரத்தை சரிபார்க்கவும்.',
      hi: 'परामर्श से पहले अपने जोड़ के झुकाव का कोण, फ्रैक्चर रिकवरी सप्ताह और निर्देशित व्यायाम टाइमर का उपयोग करें।',
    },
  },
  booking: {
    eyebrow: {
      en: 'Online Appointment Booking',
      ta: 'ஆன்லைன் முன்பதிவு',
      hi: 'ऑनलाइन अपॉइंटमेंट बुकिंग',
    },
    heading: {
      en: 'Reserve your 1-on-1 orthopedic assessment',
      ta: 'உங்கள் நேரத்தை உடனடியாக முன்பதிவு செய்யுங்கள்',
      hi: 'अपना 1-ऑन-1 ऑर्थोपेडिक परामर्श आरक्षित करें',
    },
    subheading: {
      en: 'Live clinic schedule availability prevents double bookings. Sign in with Google to receive an instant booking code and manage your visits.',
      ta: 'இருமுறை முன்பதிவு தவிர்க்க நேரடி அட்டவணை இணைக்கப்பட்டுள்ளது. Google மூலம் உள்நுழைந்து உறுதிப்படுத்தப்பட்ட குறியீட்டைப் பெறுங்கள்.',
      hi: 'लाइव स्लॉट लॉकिंग दोहरी बुकिंग को रोकती है। तुरंत बुकिंग कोड पाने के लिए Google से साइन इन करें।',
    },
  },
  testimonials: {
    eyebrow: {
      en: 'Verified Patient Reviews',
      ta: 'நோயாளிகளின் மதிப்பீடுகள்',
      hi: 'सत्यापित मरीज समीक्षाएं',
    },
    heading: {
      en: 'Measured mobility gains from real recoveries',
      ta: 'குணமடைந்த நோயாளிகளின் உண்மைச் சான்றுகள்',
      hi: 'वास्तविक रिकवरी से मिले प्रमाणित परिणाम',
    },
    subheading: {
      en: 'Patients return to pain-free walking, desk work, and classical dance through structured orthopedic physiotherapy.',
      ta: 'முறையான எலும்பு பிசியோதெரபி மூலம் வலியின்றி இயல்பு வாழ்க்கைக்குத் திரும்பியவர்கள்.',
      hi: 'व्यवस्थित ऑर्थोपेडिक फिजियोथेरेपी से मरीज फिर से बिना दर्द के सामान्य जीवन जी रहे हैं।',
    },
  },
  specialist: {
    eyebrow: {
      en: 'Chief Orthopedic Specialist',
      ta: 'தலைமை எலும்பு இயன்முறை மருத்துவர்',
      hi: 'मुख्य ऑर्थोपेडिक विशेषज्ञ',
    },
  },
  footer: {
    tagline: {
      en: 'Specialist orthopedic physiotherapy, spinal protection, and post-fracture rehabilitation.',
      ta: 'எலும்பு பிசியோதெரபி, முதுகுத்தண்டு பாதுகாப்பு மற்றும் எலும்பு முறிவு மறுவாழ்வு மையம்.',
      hi: 'ऑर्थोपेडिक फिजियोथेरेपी, रीढ़ सुरक्षा और पोस्ट-फ्रैक्चर पुनर्वास क्लिनिक।',
    },
    rights: {
      en: 'Kamatchi Nalam Physio Care. All clinical records encrypted and access-controlled.',
      ta: 'காமாட்சி நலம் பிசியோ கேர். அனைத்து நோயாளி விவரங்களும் பாதுகாக்கப்பட்டவை.',
      hi: 'कामाक्षी नलम फिजियो केयर। सभी क्लिनिकल रिकॉर्ड सुरक्षित हैं।',
    },
  },
};

export const DEFAULT_CMS_CONFIG: ClinicCmsConfig = {
  clinicProfile: {
    brandName: {
      en: 'Kamatchi Nalam Physio Care',
      ta: 'காமாட்சி நலம் பிசியோ கேர்',
      hi: 'कामाक्षी नलम फिजियो केयर',
    },
    kicker: {
      en: 'Orthopedic Physiotherapy & Post-Fracture Clinic · Evidence-Led Care',
      ta: 'எலும்பு மற்றும் மூட்டு இயன்முறை மருத்துவமனை · அறிவியல் ரீதியான சிகிச்சை',
      hi: 'ऑर्थोपेडिक फिजियोथेरेपी और पोस्ट-फ्रैक्चर क्लिनिक',
    },
    heroHeadline: {
      en: 'Precision orthopedic recovery built for lasting mobility',
      ta: 'நிரந்தர இயக்க மீட்புக்கான துல்லிய எலும்பு பிசியோதெரபி',
      hi: 'स्थायी गतिशीलता के लिए सटीक ऑर्थोपेडिक रिकवरी',
    },
    heroSubhead: {
      en: 'Specialist manual physiotherapy, spinal protection, dizziness therapy, and structured post-fracture bone rehabilitation tailored to restore pain-free movement.',
      ta: 'கழுத்து, முதுகு, மூட்டு வலி, தலைசுற்றல் மற்றும் எலும்பு முறிவுக்குப் பிந்தைய முழுமையான மறுவாழ்வு சிகிச்சைகள் தனிப்பட்ட கவனத்துடன் அளிக்கப்படுகின்றன.',
      hi: 'गर्दन, कमर, जोड़ों का दर्द, चक्कर आना और हड्डी टूटने (फ्रैक्चर) के बाद विशेष पुनर्वास के लिए समर्पित वन-ऑन-वन फिजियोथेरेपी देखभाल।',
    },
    heroImageCaption: {
      en: 'One-on-one orthopedic assessment & guided rehabilitation suite',
      ta: 'தனிப்பட்ட எலும்பு மருத்துவ மதிப்பீடு மற்றும் நவீன மறுவாழ்வு மையம்',
      hi: 'व्यक्तिगत ऑर्थोपेडिक मूल्यांकन और आधुनिक पुनर्वास कक्ष',
    },
    specialistName: {
      en: 'Dr. Kamatchi Nalam, MPT (Ortho), MIAP',
      ta: 'டாக்டர் காமாட்சி நலம், MPT (Ortho), MIAP',
      hi: 'डॉ. कामाक्षी नलम, MPT (Ortho), MIAP',
    },
    specialistCredentials: {
      en: 'Senior Orthopedic Physiotherapist · Post-Fracture & Vestibular Specialist',
      ta: 'மூத்த எலும்பு பிசியோதெரபி நிபுணர் · எலும்பு முறிவு & தலைசுற்றல் சிறப்பு',
      hi: 'वरिष्ठ ऑर्थोपेडिक फिजियोथेरेपिस्ट · फ्रैक्चर एवं वेस्टिबुलर विशेषज्ञ',
    },
    specialistBio: {
      en: 'With over 14 years of dedicated musculoskeletal and trauma-unit experience, Dr. Kamatchi Nalam founded Kamatchi Nalam Physio Care around unhurried, 45-minute single-patient sessions—combining precision manual therapy with progressive functional loading.',
      ta: '14 ஆண்டுகளுக்கும் மேலான எலும்பு மற்றும் விபத்து மறுவாழ்வு அனுபவத்துடன், ஒவ்வொரு நோயாளிக்கும் 45 நிமிட தனிப்பட்ட நேரத்துடன் துல்லியமான சிகிச்சையை வழங்குகிறார்.',
      hi: '14 वर्षों से अधिक के अनुभव के साथ, डॉ. कामाक्षी नलम हर मरीज को 45 मिनट का पूरा समय देकर सटीक मैनुअल थेरेपी और पुनर्वास प्रदान करती हैं।',
    },
    specialistPillars: [
      {
        title: {
          en: 'Root-Cause Biomechanics',
          ta: 'அடிப்படைக் காரண ஆய்வு',
          hi: 'मूल कारण का निदान',
        },
        detail: {
          en: 'Full kinetic-chain evaluation instead of isolated heat packs or temporary relief.',
          ta: 'தற்காலிக வலி குறைப்பு மட்டுமின்றி, மூட்டு மற்றும் தசை சமநிலையை முழுமையாகச் சரிசெய்தல்.',
          hi: 'केवल अस्थायी राहत नहीं, बल्कि जोड़ों और मांसपेशियों की जड़ से मजबूती।',
        },
      },
      {
        title: {
          en: 'Fracture Union Safety',
          ta: 'எலும்பு பாதுகாப்பு நெறிமுறை',
          hi: 'फ्रैक्चर सुरक्षा प्रोटोकॉल',
        },
        detail: {
          en: 'Protocols synchronized directly with orthopedic surgeon X-ray milestones.',
          ta: 'எலும்பு அறுவை சிகிச்சை மருத்துவரின் எக்ஸ்-ரே அறிக்கைக்கு ஏற்ப பாதுகாப்பான பயிற்சிகள்.',
          hi: 'ऑर्थोपेडिक सर्जन की एक्स-रे रिपोर्ट के अनुसार सुरक्षित और वैज्ञानिक व्यायाम।',
        },
      },
    ],
    hoursTitle: {
      en: 'Clinic Hours',
      ta: 'மருத்துவமனை நேரம்',
      hi: 'क्लिनिक समय',
    },
    hoursValue: {
      en: 'Mon–Sat · 09:00 AM – 01:00 PM & 04:00 PM – 08:00 PM',
      ta: 'திங்கள்–சனி · காலை 09:00 – 01:00 & மாலை 04:00 – 08:00',
      hi: 'सोम–शनि · सुबह 09:00 – 01:00 व शाम 04:00 – 08:00',
    },
    locationTitle: {
      en: 'Clinic Address',
      ta: 'முகவரி',
      hi: 'पता',
    },
    locationValue: {
      en: '42 Anna Main Road, K.K. Nagar, Chennai 600078',
      ta: '42 அண்ணா மெயின் ரோடு, கே.கே. நகர், சென்னை 600078',
      hi: '42 अन्ना मेन रोड, के.के. नगर, चेन्नई 600078',
    },
    phoneTitle: {
      en: 'Front Desk',
      ta: 'தொடர்புக்கு',
      hi: 'संपर्क',
    },
    phoneValue: '+91 98400 72610',
    secondaryPhone: '',
    clinicEmail: '',
    mapUrl: '',
    heroMetrics: [
      {
        value: '10',
        label: {
          en: 'Orthopedic Specialties Covered',
          ta: 'எலும்பு & மூட்டு சிறப்பு சிகிச்சைகள்',
          hi: 'ऑर्थोपेडिक उपचार सेवाएं',
        },
      },
      {
        value: '4-Phase',
        label: {
          en: 'Post-Fracture Bone Rehab Protocol',
          ta: 'எலும்பு முறிவு மறுவாழ்வு திட்டம்',
          hi: 'पोस्ट-फ्रैक्चर हड्डी पुनर्वास',
        },
      },
      {
        value: '45 Min',
        label: {
          en: 'Dedicated 1-on-1 Assessment',
          ta: 'தனிப்பட்ட 1-க்கு-1 பரிசோதனை',
          hi: 'समर्पित 1-ऑन-1 जांच',
        },
      },
      {
        value: '3',
        label: {
          en: 'Languages (EN · தமிழ் · हिं)',
          ta: 'மொழிகள் (EN · தமிழ் · हिं)',
          hi: 'भाषाएं (EN · தமிழ் · हिं)',
        },
      },
    ],
  },
  media: DEFAULT_MEDIA_CONFIG,
  sectionCopy: DEFAULT_SECTION_COPY,
  features: {
    enableBodyMap: true,
    enableFractureRehab: true,
    enableTriageEstimator: true,
    enableOnlineBooking: true,
    enableTestimonials: true,
    enablePatientTestimonialSubmission: true,
    enableRehabToolkit: true,
    enableNalamCourse: true,
    enableAiChatbot: true,
    maintenanceMode: false,
    maintenanceMessage:
      'We are performing a brief scheduled upgrade to improve your online booking experience. Please call the clinic helpline for urgent appointments.',
    announcementEnabled: false,
    announcementText: '',
    announcementTone: 'info',
    announcementCtaLabel: '',
    announcementCtaUrl: '',
    featureBroadcasts: [],
    enabledLanguages: {
      en: true,
      ta: true,
      hi: true,
    },
  },
  deskPortal: {
    enabled: true,
    portalTitle: 'Kamatchi Nalam · Clinic Front-Desk & Patient Billing Portal',
    deskNotice: 'All consultation charges, therapy packages, and slot schedules are governed by the Doctor & Owner Admin Portal.',
    currencySymbol: '₹',
    consultationFee: 400,
    homeVisitSurcharge: 350,
    taxPercent: 0,
    allowDeskDiscounts: true,
    maxDiscountPercent: 20,
    invoicePrefix: 'KN-INV',
    upiId: '',
    upiMerchantName: 'Kamatchi Nalam Physio Care',
    upiQrConfig: {
      enabled: true,
      upiId: '',
      merchantName: 'Kamatchi Nalam Physio Care',
      merchantCode: '8099',
      transactionNote: 'Physiotherapy Care Bill',
      qrMode: 'dynamic_amount',
      customQrDataUrl: '',
      showOnBillForm: true,
      showOnBalanceModal: true,
      showOnReceipt: true,
      instructions: 'Scan using Google Pay, PhonePe, Paytm, BHIM or any UPI app.',
    },
    features: {
      enablePatientRegistration: true,
      enableInitialAssessment: true,
      enableSlotManagement: true,
      enableBillingManager: true,
      enablePackageTracker: true,
      enableReceiptPrint: true,
      enableClinicalNotes: true,
      enableShiftAnalytics: true,
    },
    serviceFees: ORTHO_SERVICES.map((svc) => ({
      serviceId: svc.id,
      singleSessionFee: svc.id === 'post-fracture-rehab' ? 750 : 600,
      fiveSessionPackageFee: svc.id === 'post-fracture-rehab' ? 3400 : 2750,
      tenSessionPackageFee: svc.id === 'post-fracture-rehab' ? 6400 : 5000,
    })),
    billingProcedures: [
      {
        id: 'proc-consult',
        label: 'Initial Physiotherapy Assessment',
        category: 'Assessment',
        defaultPrice: 400,
      },
      {
        id: 'proc-ift',
        label: 'IFT / TENS Electrotherapy Modality',
        category: 'Electrotherapy',
        defaultPrice: 250,
      },
      {
        id: 'proc-us',
        label: 'Therapeutic Ultrasound Therapy',
        category: 'Electrotherapy',
        defaultPrice: 250,
      },
      {
        id: 'proc-ktape',
        label: 'Kinesio Taping (Per Joint / Region)',
        category: 'Consumables',
        defaultPrice: 300,
      },
      {
        id: 'proc-needling',
        label: 'Dry Needling & Trigger Point Release',
        category: 'Manual Therapy',
        defaultPrice: 450,
      },
      {
        id: 'proc-wax',
        label: 'Paraffin Wax / Cryotherapy Pack',
        category: 'Modality',
        defaultPrice: 200,
      },
      {
        id: 'proc-gait',
        label: 'Gait, Balance & Brace Fitting Session',
        category: 'Rehabilitation',
        defaultPrice: 350,
      },
      {
        id: 'proc-home',
        label: 'Home Visit Physiotherapist Conveyance',
        category: 'Conveyance',
        defaultPrice: 350,
      },
    ],
    assessmentTypes: [
      'Inpatient Initial Assessment',
      'Outpatient Orthopedic Assessment',
      'Post-Fracture & Trauma Assessment',
      'Spine & Neurological Assessment',
      'Sports & Joint Rehab Assessment',
      'Vestibular & Balance Assessment',
      'Home Visit Initial Assessment',
    ],
  },
  services: ORTHO_SERVICES.map((s) => ({ ...s, active: true })),
  fracturePhases: FRACTURE_PHASES,
  bodyZones: BODY_ZONES.map((z) => ({ ...z, active: true })),
  timeSlots: CLINIC_SLOTS.map((slot) => ({ ...slot, enabled: true })),
  showcaseTestimonials: SEED_TESTIMONIALS.map((item) => ({ ...item, enabled: true })),
  updatedAt: new Date(0).toISOString(),
};
