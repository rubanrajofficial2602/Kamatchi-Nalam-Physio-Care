import { Language } from './clinicData';

export interface UITranslations {
  brandName: string;
  nav: {
    services: string;
    bodyMap: string;
    fractureRehab: string;
    testimonials: string;
    specialist: string;
    bookNow: string;
  };
  utility: {
    adminPortal: string;
    myBookings: string;
    signIn: string;
    signOut: string;
    languageLabel: string;
  };
  hero: {
    kicker: string;
    headline: string;
    subhead: string;
    primaryCta: string;
    secondaryCta: string;
    imageCaption: string;
    metrics: {
      value: string;
      label: string;
    }[];
  };
  bodyMap: {
    eyebrow: string;
    heading: string;
    subheading: string;
    anteriorBtn: string;
    posteriorBtn: string;
    recoveryLabel: string;
    modalitiesLabel: string;
    bookZoneCta: string;
  };
  services: {
    eyebrow: string;
    heading: string;
    subheading: string;
    filters: {
      all: string;
      spine: string;
      limbs: string;
      fracture: string;
    };
    selectForBooking: string;
  };
  fracture: {
    eyebrow: string;
    heading: string;
    subheading: string;
    badgeNote: string;
    triageTitle: string;
    triageSubtitle: string;
    painIntensity: string;
    isFractureLabel: string;
    applyToBooking: string;
  };
  booking: {
    eyebrow: string;
    heading: string;
    subheading: string;
    stepService: string;
    stepDate: string;
    stepSlots: string;
    morning: string;
    evening: string;
    slotAvailable: string;
    slotBooked: string;
    slotBlocked: string;
    patientDetails: string;
    fullName: string;
    phoneNumber: string;
    notesLabel: string;
    notesPlaceholder: string;
    painScoreLabel: string;
    postFractureCheck: string;
    confirmBtn: string;
    signInConfirmBtn: string;
    submittingBtn: string;
    confirmedTitle: string;
    confirmedDesc: string;
    bookingCodeLabel: string;
    bookAnother: string;
    myBookingsTitle: string;
    myBookingsEmpty: string;
    cancelBooking: string;
  };
  testimonials: {
    eyebrow: string;
    heading: string;
    subheading: string;
    shareBtn: string;
    submitTitle: string;
    conditionPlaceholder: string;
    outcomePlaceholder: string;
    rolePlaceholder: string;
    quotePlaceholder: string;
    submitReviewBtn: string;
    reviewSuccess: string;
  };
  specialist: {
    eyebrow: string;
    name: string;
    credentials: string;
    bio: string;
    pillars: { title: string; detail: string }[];
    hoursTitle: string;
    hoursValue: string;
    locationTitle: string;
    locationValue: string;
    phoneTitle: string;
    phoneValue: string;
  };
  footer: {
    tagline: string;
    rights: string;
    adminLink: string;
  };
  pass: {
    badgeLabel: string;
    viewPassBtn: string;
    downloadPngBtn: string;
    downloadingBtn: string;
    printBtn: string;
    addCalendarBtn: string;
    patientLabel: string;
    phoneLabel: string;
    dateLabel: string;
    timeLabel: string;
    serviceLabel: string;
    specialistLabel: string;
    qrTitle: string;
    qrHint: string;
    arriveNote: string;
    closeBtn: string;
    verifiedBannerTitle: string;
    verifiedValid: string;
    verifiedInvalid: string;
    dismissVerify: string;
  };
  toolkit: {
    eyebrow: string;
    heading: string;
    subheading: string;
    tabRom: string;
    tabFracture: string;
    tabPacer: string;
    romSelectJoint: string;
    romCurrentAngle: string;
    romNormalTarget: string;
    romApplyBooking: string;
    fractureSiteLabel: string;
    fractureWeekLabel: string;
    fractureApplyBooking: string;
    pacerSelectProtocol: string;
    pacerStart: string;
    pacerPause: string;
    pacerReset: string;
    pacerRound: string;
  };
}

export const TRANSLATIONS: Record<Language, UITranslations> = {
  en: {
    brandName: 'Kamatchi Nalam Physio Care',
    nav: {
      services: 'Services',
      bodyMap: 'Body Map',
      fractureRehab: 'Fracture Rehab',
      testimonials: 'Reviews',
      specialist: 'Specialist',
      bookNow: 'Book Appointment',
    },
    utility: {
      adminPortal: 'Specialist Admin Portal',
      myBookings: 'My Appointments',
      signIn: 'Patient Sign In',
      signOut: 'Sign Out',
      languageLabel: 'Language',
    },
    hero: {
      kicker: 'Orthopedic Physiotherapy & Post-Fracture Clinic · Evidence-Led Care',
      headline: 'Precision orthopedic recovery built for lasting mobility',
      subhead:
        'Specialist manual physiotherapy, spinal protection, dizziness therapy, and structured post-fracture bone rehabilitation tailored to restore pain-free movement.',
      primaryCta: 'Book Online Consultation',
      secondaryCta: 'Explore Body Pain Map',
      imageCaption: 'One-on-one orthopedic assessment & guided rehabilitation suite',
      metrics: [
        { value: '10', label: 'Orthopedic Specialties Covered' },
        { value: '4-Phase', label: 'Post-Fracture Bone Rehab Protocol' },
        { value: '45 Min', label: 'Dedicated 1-on-1 Assessment' },
        { value: '3', label: 'Languages (EN · தமிழ் · हिं)' },
      ],
    },
    bodyMap: {
      eyebrow: 'Interactive Anatomical Guide',
      heading: 'Pinpoint where it hurts to preview your treatment plan',
      subheading:
        'Select any anatomical region on the anterior or posterior view to inspect clinical causes, rehabilitation methods, and expected recovery duration.',
      anteriorBtn: 'Anterior View',
      posteriorBtn: 'Posterior View',
      recoveryLabel: 'Typical Recovery Window',
      modalitiesLabel: 'Core Clinical Modalities',
      bookZoneCta: 'Book Assessment for This Region',
    },
    services: {
      eyebrow: 'Clinical Specialties',
      heading: 'Ten targeted orthopedic physiotherapy disciplines',
      subheading:
        'Every treatment plan pairs hands-on joint mobilization with measurable neuromuscular strengthening, from acute neck strain to post-fracture bone recovery.',
      filters: {
        all: 'All 10 Services',
        spine: 'Spine & Neck',
        limbs: 'Joints & Limbs',
        fracture: 'Fracture & Balance',
      },
      selectForBooking: 'Select for Online Booking',
    },
    fracture: {
      eyebrow: 'Dedicated Specialty · Bone Fracture Recovery',
      heading: 'Treatment and rehabilitation provided after bone fractures',
      subheading:
        'Immobilization heals the fracture line, but structured physiotherapy restores joint motion, releases scar stiffness, and rebuilds load-bearing confidence without limping.',
      badgeNote: 'Orthopedic X-Ray Coordinated · Plaster & ORIF Safe',
      triageTitle: 'Pre-Visit Recovery Estimator',
      triageSubtitle:
        'Adjust your current pain intensity and post-fracture status to pre-fill your online appointment dossier.',
      painIntensity: 'Current Pain Intensity (1–10)',
      isFractureLabel: 'Recovering from a recent bone fracture or cast removal',
      applyToBooking: 'Carry Profile to Online Booking',
    },
    booking: {
      eyebrow: 'Online Appointment Booking',
      heading: 'Reserve your 1-on-1 orthopedic assessment',
      subheading:
        'Live clinic schedule availability prevents double bookings. Sign in with Google to receive an instant booking code and manage your visits.',
      stepService: '1. Select Condition / Service',
      stepDate: '2. Preferred Clinic Date',
      stepSlots: '3. Choose Available Time Slot',
      morning: 'Morning Session',
      evening: 'Evening Session',
      slotAvailable: 'Available',
      slotBooked: 'Booked',
      slotBlocked: 'Clinic Hold',
      patientDetails: '4. Patient & Clinical Details',
      fullName: 'Patient Full Name',
      phoneNumber: 'Mobile Number',
      notesLabel: 'Symptoms, X-ray or Fracture Notes (Optional)',
      notesPlaceholder: 'Describe duration of pain, affected side, or recent cast removal date...',
      painScoreLabel: 'Pain Intensity',
      postFractureCheck: 'This visit is for Post-Fracture Bone Rehabilitation',
      confirmBtn: 'Confirm Appointment',
      signInConfirmBtn: 'Continue with Google & Confirm',
      submittingBtn: 'Reserving Slot...',
      confirmedTitle: 'Appointment Reserved',
      confirmedDesc:
        'Your slot is locked in our clinic ledger. Please arrive 10 minutes early with any recent X-rays or orthopedic discharge notes.',
      bookingCodeLabel: 'Booking Reference',
      bookAnother: 'Book Another Visit',
      myBookingsTitle: 'Your Scheduled Appointments',
      myBookingsEmpty: 'You have no booked appointments yet.',
      cancelBooking: 'Cancel Booking',
    },
    testimonials: {
      eyebrow: 'Verified Patient Reviews',
      heading: 'Measured mobility gains from real recoveries',
      subheading:
        'Patients return to pain-free walking, desk work, and classical dance through structured orthopedic physiotherapy.',
      shareBtn: 'Share Your Review',
      submitTitle: 'Submit a Patient Review',
      conditionPlaceholder: 'Condition treated (e.g., Post-Fracture Knee Rehab)',
      outcomePlaceholder: 'Measured outcome (e.g., Pain-free stairs in 6 weeks)',
      rolePlaceholder: 'Occupation or City (e.g., Teacher · Chennai)',
      quotePlaceholder: 'Describe how your mobility changed before and after treatment...',
      submitReviewBtn: 'Submit Review for Approval',
      reviewSuccess: 'Thank you. Your review has been submitted for clinic verification.',
    },
    specialist: {
      eyebrow: 'Chief Orthopedic Specialist',
      name: 'Dr. Kamatchi Nalam, MPT (Ortho), MIAP',
      credentials: 'Senior Orthopedic Physiotherapist · Post-Fracture & Vestibular Specialist',
      bio: 'With over 14 years of dedicated musculoskeletal and trauma-unit experience, Dr. Kamatchi Nalam founded Kamatchi Nalam Physio Care around unhurried, 45-minute single-patient sessions—combining precision manual therapy with progressive functional loading.',
      pillars: [
        {
          title: 'Root-Cause Biomechanics',
          detail: 'Full kinetic-chain evaluation instead of isolated heat packs or temporary relief.',
        },
        {
          title: 'Fracture Union Safety',
          detail: 'Protocols synchronized directly with orthopedic surgeon X-ray milestones.',
        },
      ],
      hoursTitle: 'Clinic Hours',
      hoursValue: 'Mon–Sat · 09:00 AM – 01:00 PM & 04:00 PM – 08:00 PM',
      locationTitle: 'Clinic Address',
      locationValue: '42 Anna Main Road, K.K. Nagar, Chennai 600078',
      phoneTitle: 'Front Desk',
      phoneValue: '+91 98400 72610',
    },
    footer: {
      tagline: 'Specialist orthopedic physiotherapy, spinal protection, and post-fracture rehabilitation.',
      rights: 'Kamatchi Nalam Physio Care. All clinical records encrypted and access-controlled.',
      adminLink: 'Specialist Admin Portal',
    },
    pass: {
      badgeLabel: 'Digital Appointment Pass · QR Verified',
      viewPassBtn: 'View / Print Pass',
      downloadPngBtn: 'Download Pass (PNG)',
      downloadingBtn: 'Generating Pass...',
      printBtn: 'Print Pass',
      addCalendarBtn: 'Add to Calendar (.ics)',
      patientLabel: 'Patient Name',
      phoneLabel: 'Mobile',
      dateLabel: 'Clinic Date',
      timeLabel: 'Time Slot',
      serviceLabel: 'Orthopedic Specialty',
      specialistLabel: 'Consulting Specialist',
      qrTitle: 'Front-Desk QR Verification',
      qrHint: 'Present this QR code at reception for instant check-in verification.',
      arriveNote: 'Please arrive 10 minutes early with recent X-rays or orthopedic notes.',
      closeBtn: 'Close',
      verifiedBannerTitle: 'Appointment Pass QR Verification',
      verifiedValid: 'Authentic Clinic Pass Checksum Verified',
      verifiedInvalid: 'Pass signature could not be verified — check booking code with reception.',
      dismissVerify: 'Continue to Clinic Website',
    },
    toolkit: {
      eyebrow: 'Interactive Clinical Toolkit',
      heading: 'Measure joint mobility, track bone union weeks, and pace recovery',
      subheading:
        'Use these pre-visit orthopedic tools to estimate joint stiffness, map your post-fracture week milestones, or practice guided isometric pacing.',
      tabRom: 'Joint Mobility Check',
      tabFracture: 'Fracture Week Planner',
      tabPacer: 'Guided Rehab Pacer',
      romSelectJoint: 'Select Joint / Region',
      romCurrentAngle: 'Pain-Free Angle Reached',
      romNormalTarget: 'Healthy Reference Range',
      romApplyBooking: 'Carry Mobility Reading to Booking',
      fractureSiteLabel: 'Fracture Region',
      fractureWeekLabel: 'Weeks Since Cast / Surgery',
      fractureApplyBooking: 'Book Post-Fracture Evaluation',
      pacerSelectProtocol: 'Select Guided Pacing Protocol',
      pacerStart: 'Start Timer',
      pacerPause: 'Pause',
      pacerReset: 'Reset',
      pacerRound: 'Completed Rounds',
    },
  },
  ta: {
    brandName: 'காமாட்சி நலம் பிசியோ கேர்',
    nav: {
      services: 'சிகிச்சைகள்',
      bodyMap: 'உடல் வரைபடம்',
      fractureRehab: 'எலும்பு மறுவாழ்வு',
      testimonials: 'மதிப்பீடுகள்',
      specialist: 'மருத்துவர்',
      bookNow: 'முன்பதிவு செய்ய',
    },
    utility: {
      adminPortal: 'நிர்வாகி தளம் (Admin)',
      myBookings: 'என் முன்பதிவுகள்',
      signIn: 'உள்நுழைக',
      signOut: 'வெளியேறுக',
      languageLabel: 'மொழி',
    },
    hero: {
      kicker: 'எலும்பு மற்றும் மூட்டு இயன்முறை மருத்துவமனை · அறிவியல் ரீதியான சிகிச்சை',
      headline: 'நிரந்தர இயக்க மீட்புக்கான துல்லிய எலும்பு பிசியோதெரபி',
      subhead:
        'கழுத்து, முதுகு, மூட்டு வலி, தலைசுற்றல் மற்றும் எலும்பு முறிவுக்குப் பிந்தைய முழுமையான மறுவாழ்வு சிகிச்சைகள் தனிப்பட்ட கவனத்துடன் அளிக்கப்படுகின்றன.',
      primaryCta: 'ஆன்லைன் நேரம் முன்பதிவு',
      secondaryCta: 'உடல் வலி வரைபடத்தை பார்க்க',
      imageCaption: 'தனிப்பட்ட எலும்பு மருத்துவ மதிப்பீடு மற்றும் நவீன மறுவாழ்வு மையம்',
      metrics: [
        { value: '10', label: 'எலும்பு & மூட்டு சிறப்பு சிகிச்சைகள்' },
        { value: '4-கட்ட', label: 'எலும்பு முறிவு மறுவாழ்வு திட்டம்' },
        { value: '45 நிமி', label: 'தனிப்பட்ட 1-க்கு-1 பரிசோதனை' },
        { value: '3', label: 'மொழிகள் (EN · தமிழ் · हिं)' },
      ],
    },
    bodyMap: {
      eyebrow: 'உடற்கூறியல் வழிகாட்டி',
      heading: 'வலி உள்ள பகுதியைத் தேர்வு செய்து சிகிச்சைத் திட்டத்தை அறியுங்கள்',
      subheading:
        'முன்புறம் அல்லது பின்புற உடல் வரைபடத்தில் உங்கள் வலி உள்ள பகுதியைத் தொட்டால், அதற்கான காரணம் மற்றும் குணமாகும் கால அளவைக் காணலாம்.',
      anteriorBtn: 'முன்புற தோற்றம்',
      posteriorBtn: 'பின்புற தோற்றம்',
      recoveryLabel: 'சராசரி குணமடையும் காலம்',
      modalitiesLabel: 'முக்கிய சிகிச்சை முறைகள்',
      bookZoneCta: 'இந்த பகுதிக்கு நேரம் முன்பதிவு செய்ய',
    },
    services: {
      eyebrow: 'சிறப்பு சிகிச்சைகள்',
      heading: 'பத்து துல்லியமான எலும்பு மற்றும் மூட்டு இயன்முறை சிகிச்சைகள்',
      subheading:
        'கழுத்து வலி முதல் எலும்பு முறிவுக்குப் பிந்தைய மறுவாழ்வு வரை அனைத்து மூட்டு பிரச்சனைகளுக்கும் நிரந்தர தீர்வு.',
      filters: {
        all: 'அனைத்து 10 சிகிச்சைகள்',
        spine: 'முதுகு & கழுத்து',
        limbs: 'கை, கால் & மூட்டு',
        fracture: 'எலும்பு முறிவு & சமநிலை',
      },
      selectForBooking: 'முன்பதிவுக்கு தேர்வு செய்ய',
    },
    fracture: {
      eyebrow: 'சிறப்பு சேவை · எலும்பு முறிவுக்குப் பிந்தைய சிகிச்சை',
      heading: 'எலும்பு முறிவுகளுக்குப் பிறகு அளிக்கப்படும் முழுமையான சிகிச்சை மற்றும் மறுவாழ்வு',
      subheading:
        'மாவுக்கட்டு எலும்பை சேர்க்கும்; ஆனால் நொண்டல் இன்றி நடக்கவும், மூட்டு இறுக்கத்தை விடுவித்து முழு பலம் பெறவும் பிசியோதெரபி அவசியம்.',
      badgeNote: 'எலும்பு எக்ஸ்-ரே ஆலோசனையுடன் பாதுகாப்பான பயிற்சி',
      triageTitle: 'சிகிச்சைக்கு முந்தைய வலி மதிப்பீடு',
      triageSubtitle:
        'உங்கள் தற்போதைய வலி அளவைத் தேர்வு செய்து நேரடியாக முன்பதிவு படிவத்தில் இணைக்கவும்.',
      painIntensity: 'தற்போதைய வலி அளவு (1–10)',
      isFractureLabel: 'சமீபத்திய எலும்பு முறிவு அல்லது மாவுக்கட்டு நீக்கிய பின் வருகிறேன்',
      applyToBooking: 'இந்த விவரங்களுடன் முன்பதிவு செய்ய',
    },
    booking: {
      eyebrow: 'ஆன்லைன் முன்பதிவு',
      heading: 'உங்கள் நேரத்தை உடனடியாக முன்பதிவு செய்யுங்கள்',
      subheading:
        'இருமுறை முன்பதிவு தவிர்க்க நேரடி அட்டவணை இணைக்கப்பட்டுள்ளது. Google மூலம் உள்நுழைந்து உறுதிப்படுத்தப்பட்ட குறியீட்டைப் பெறுங்கள்.',
      stepService: '1. சிகிச்சை பிரிவைத் தேர்ந்தெடுக்கவும்',
      stepDate: '2. தேதியைத் தேர்ந்தெடுக்கவும்',
      stepSlots: '3. கிடைக்கும் நேரத்தைத் தேர்ந்தெடுக்கவும்',
      morning: 'காலை நேரம்',
      evening: 'மாலை நேரம்',
      slotAvailable: 'காலி',
      slotBooked: 'பதிவானது',
      slotBlocked: 'நிறுத்தம்',
      patientDetails: '4. நோயாளி விவரங்கள்',
      fullName: 'நோயாளியின் முழு பெயர்',
      phoneNumber: 'கைபேசி எண்',
      notesLabel: 'வலி விவரம் / எலும்பு முறிவு குறிப்புகள் (விருப்பம்)',
      notesPlaceholder: 'வலி எத்தனை நாட்களாக உள்ளது அல்லது எக்ஸ்-ரே விவரங்களை எழுதவும்...',
      painScoreLabel: 'வலி அளவு',
      postFractureCheck: 'இது எலும்பு முறிவுக்குப் பிந்தைய மறுவாழ்வு சிகிச்சை',
      confirmBtn: 'முன்பதிவை உறுதி செய்',
      signInConfirmBtn: 'Google உள்நுழைந்து உறுதி செய்',
      submittingBtn: 'பதிவு செய்யப்படுகிறது...',
      confirmedTitle: 'முன்பதிவு உறுதி செய்யப்பட்டது',
      confirmedDesc:
        'உங்கள் நேரம் பதிவு செய்யப்பட்டுள்ளது. பழைய எக்ஸ்-ரே அல்லது மருத்துவக் குறிப்புகளுடன் 10 நிமிடம் முன்னதாக வரவும்.',
      bookingCodeLabel: 'முன்பதிவு எண்',
      bookAnother: 'மற்றொரு நேரம் பதிவு செய்ய',
      myBookingsTitle: 'உங்கள் முன்பதிவுகள்',
      myBookingsEmpty: 'இதுவரை முன்பதிவுகள் எதுவும் இல்லை.',
      cancelBooking: 'ரத்து செய்',
    },
    testimonials: {
      eyebrow: 'நோயாளிகளின் மதிப்பீடுகள்',
      heading: 'குணமடைந்த நோயாளிகளின் உண்மைச் சான்றுகள்',
      subheading:
        'முறையான எலும்பு பிசியோதெரபி மூலம் வலியின்றி இயல்பு வாழ்க்கைக்குத் திரும்பியவர்கள்.',
      shareBtn: 'உங்கள் மதிப்பீட்டைப் பகிரவும்',
      submitTitle: 'நோயாளி மதிப்பீடு பதிவு',
      conditionPlaceholder: 'சிகிச்சை பிரிவு (எ.கா. எலும்பு முறிவு மறுவாழ்வு)',
      outcomePlaceholder: 'பலன் (எ.கா. 6 வாரங்களில் முழு நடை)',
      rolePlaceholder: 'பணி / ஊர் (எ.கா. ஆசிரியை · சென்னை)',
      quotePlaceholder: 'சிகிச்சைக்கு முன்னும் பின்னும் ஏற்பட்ட மாற்றத்தை எழுதுங்கள்...',
      submitReviewBtn: 'சரிபார்ப்புக்கு அனுப்புக',
      reviewSuccess: 'நன்றி. உங்கள் கருத்து கிளினிக் சரிபார்ப்புக்கு அனுப்பப்பட்டது.',
    },
    specialist: {
      eyebrow: 'தலைமை எலும்பு இயன்முறை மருத்துவர்',
      name: 'டாக்டர் காமாட்சி நலம், MPT (Ortho), MIAP',
      credentials: 'மூத்த எலும்பு பிசியோதெரபி நிபுணர் · எலும்பு முறிவு & தலைசுற்றல் சிறப்பு',
      bio: '14 ஆண்டுகளுக்கும் மேலான எலும்பு மற்றும் விபத்து மறுவாழ்வு அனுபவத்துடன், ஒவ்வொரு நோயாளிக்கும் 45 நிமிட தனிப்பட்ட நேரத்துடன் துல்லியமான சிகிச்சையை வழங்குகிறார்.',
      pillars: [
        {
          title: 'அடிப்படைக் காரண ஆய்வு',
          detail: 'தற்காலிக வலி குறைப்பு மட்டுமின்றி, மூட்டு மற்றும் தசை சமநிலையை முழுமையாகச் சரிசெய்தல்.',
        },
        {
          title: 'எலும்பு பாதுகாப்பு நெறிமுறை',
          detail: 'எலும்பு அறுவை சிகிச்சை மருத்துவரின் எக்ஸ்-ரே அறிக்கைக்கு ஏற்ப பாதுகாப்பான பயிற்சிகள்.',
        },
      ],
      hoursTitle: 'மருத்துவமனை நேரம்',
      hoursValue: 'திங்கள்–சனி · காலை 09:00 – 01:00 & மாலை 04:00 – 08:00',
      locationTitle: 'முகவரி',
      locationValue: '42 அண்ணா மெயின் ரோடு, கே.கே. நகர், சென்னை 600078',
      phoneTitle: 'தொடர்புக்கு',
      phoneValue: '+91 98400 72610',
    },
    footer: {
      tagline: 'எலும்பு பிசியோதெரபி, முதுகுத்தண்டு பாதுகாப்பு மற்றும் எலும்பு முறிவு மறுவாழ்வு மையம்.',
      rights: 'காமாட்சி நலம் பிசியோ கேர். அனைத்து நோயாளி விவரங்களும் பாதுகாக்கப்பட்டவை.',
      adminLink: 'நிர்வாகி தளம் (Admin Portal)',
    },
    pass: {
      badgeLabel: 'டிஜிட்டல் முன்பதிவு அட்டை · QR சரிபார்ப்பு',
      viewPassBtn: 'பாஸ் பார்க்க / அச்சிட',
      downloadPngBtn: 'பாஸ் பதிவிறக்கம் (PNG)',
      downloadingBtn: 'உருவாக்கப்படுகிறது...',
      printBtn: 'அச்சிடுக',
      addCalendarBtn: 'காலண்டரில் சேர்க்க (.ics)',
      patientLabel: 'நோயாளி பெயர்',
      phoneLabel: 'கைபேசி',
      dateLabel: 'தேதி',
      timeLabel: 'நேரம்',
      serviceLabel: 'சிகிச்சை பிரிவு',
      specialistLabel: 'மருத்துவர்',
      qrTitle: 'வரவேற்பு QR சரிபார்ப்பு',
      qrHint: 'கிளினிக் வரவேற்பறையில் இந்த QR குறியீட்டைக் காண்பித்து உடனடி சரிபார்ப்பு பெறவும்.',
      arriveNote: 'பழைய எக்ஸ்-ரே அல்லது மருத்துவ அறிக்கையுடன் 10 நிமிடம் முன்னதாக வரவும்.',
      closeBtn: 'மூடு',
      verifiedBannerTitle: 'முன்பதிவு QR சரிபார்ப்பு',
      verifiedValid: 'செல்லுபடியாகும் மருத்துவமனை பாஸ் உறுதி செய்யப்பட்டது',
      verifiedInvalid: 'பாஸ் குறியீடு சரிபார்க்க முடியவில்லை — வரவேற்பறையில் உறுதிப்படுத்தவும்.',
      dismissVerify: 'இணையதளத்திற்குச் செல்லவும்',
    },
    toolkit: {
      eyebrow: 'நவீன மருத்துவக் கருவிகள்',
      heading: 'மூட்டு இயக்கம், எலும்பு கூடும் வாரங்கள் மற்றும் பயிற்சி நேரத்தை கணக்கிடுங்கள்',
      subheading:
        'மருத்துவரை சந்திக்கும் முன் உங்கள் மூட்டு வளைவு அளவு, எலும்பு முறிவு வார நிலை மற்றும் ஐசோமெட்ரிக் பயிற்சி நேரத்தை சரிபார்க்கவும்.',
      tabRom: 'மூட்டு இயக்க அளவு',
      tabFracture: 'எலும்பு முறிவு வார திட்டம்',
      tabPacer: 'பயிற்சி நேரக் கருவி',
      romSelectJoint: 'மூட்டு பகுதியைத் தேர்ந்தெடுக்கவும்',
      romCurrentAngle: 'வலியின்றி வளையும் கோணம்',
      romNormalTarget: 'இயல்பான அளவு',
      romApplyBooking: 'இந்த அளவுடன் முன்பதிவு செய்ய',
      fractureSiteLabel: 'எலும்பு முறிவு பகுதி',
      fractureWeekLabel: 'மாவுக்கட்டு / அறுவை சிகிச்சைக்குப் பிந்தைய வாரம்',
      fractureApplyBooking: 'எலும்பு மறுவாழ்வு முன்பதிவு செய்ய',
      pacerSelectProtocol: 'பயிற்சி முறையைத் தேர்ந்தெடுக்கவும்',
      pacerStart: 'தொடங்கு',
      pacerPause: 'நிறுத்து',
      pacerReset: 'மீட்டமை',
      pacerRound: 'முடிந்த சுற்றுகள்',
    },
  },
  hi: {
    brandName: 'कामाक्षी नलम फिजियो केयर',
    nav: {
      services: 'सेवाएं',
      bodyMap: 'बॉडी मैप',
      fractureRehab: 'फ्रैक्चर रिहैब',
      testimonials: 'समीक्षाएं',
      specialist: 'विशेषज्ञ',
      bookNow: 'अपॉइंटमेंट बुक करें',
    },
    utility: {
      adminPortal: 'एडमिन पोर्टल',
      myBookings: 'मेरी बुकिंग',
      signIn: 'साइन इन',
      signOut: 'साइन आउट',
      languageLabel: 'भाषा',
    },
    hero: {
      kicker: 'ऑर्थोपेडिक फिजियोथेरेपी और पोस्ट-फ्रैक्चर क्लिनिक',
      headline: 'स्थायी गतिशीलता के लिए सटीक ऑर्थोपेडिक रिकवरी',
      subhead:
        'गर्दन, कमर, जोड़ों का दर्द, चक्कर आना और हड्डी टूटने (फ्रैक्चर) के बाद विशेष पुनर्वास के लिए समर्पित वन-ऑन-वन फिजियोथेरेपी देखभाल।',
      primaryCta: 'ऑनलाइन अपॉइंटमेंट बुक करें',
      secondaryCta: 'बॉडी पेन मैप देखें',
      imageCaption: 'व्यक्तिगत ऑर्थोपेडिक मूल्यांकन और आधुनिक पुनर्वास कक्ष',
      metrics: [
        { value: '10', label: 'ऑर्थोपेडिक उपचार सेवाएं' },
        { value: '4-चरण', label: 'पोस्ट-फ्रैक्चर हड्डी पुनर्वास' },
        { value: '45 मि.', label: 'समर्पित 1-ऑन-1 जांच' },
        { value: '3', label: 'भाषाएं (EN · தமிழ் · हिं)' },
      ],
    },
    bodyMap: {
      eyebrow: 'इंटरैक्टिव शरीर मानचित्र',
      heading: 'दर्द का स्थान चुनें और उपचार योजना देखें',
      subheading:
        'आगे या पीछे के शरीर चित्र पर किसी भी हिस्से को चुनें और उसके कारण, उपचार तकनीक व रिकवरी समय की जानकारी पाएं।',
      anteriorBtn: 'सामने का दृश्य',
      posteriorBtn: 'पीछे का दृश्य',
      recoveryLabel: 'अनुमानित रिकवरी अवधि',
      modalitiesLabel: 'मुख्य क्लिनिकल तकनीक',
      bookZoneCta: 'इस हिस्से के लिए अपॉइंटमेंट बुक करें',
    },
    services: {
      eyebrow: 'क्लिनिकल विशेषज्ञता',
      heading: 'दस लक्षित ऑर्थोपेडिक फिजियोथेरेपी सेवाएं',
      subheading:
        'गर्दन के दर्द से लेकर हड्डी टूटने के बाद के पुनर्वास तक, हर मरीज के लिए वैज्ञानिक और व्यक्तिगत उपचार।',
      filters: {
        all: 'सभी 10 सेवाएं',
        spine: 'रीढ़ और गर्दन',
        limbs: 'जोड़ और अंग',
        fracture: 'फ्रैक्चर और संतुलन',
      },
      selectForBooking: 'बुकिंग के लिए चुनें',
    },
    fracture: {
      eyebrow: 'विशेष सेवा · हड्डी फ्रैक्चर रिकवरी',
      heading: 'हड्डी टूटने (फ्रैक्चर) के बाद विशेष उपचार और पुनर्वास',
      subheading:
        'प्लास्टर हड्डी को जोड़ता है, लेकिन जोड़ों की जकड़न खोलने, ताकत बढ़ाने और बिना लंगड़ाहट चलने के लिए चरणबद्ध फिजियोथेरेपी जरूरी है।',
      badgeNote: 'ऑर्थोपेडिक एक्स-रे समन्वित · प्लास्टर व सर्जरी सुरक्षित',
      triageTitle: 'अपॉइंटमेंट पूर्व दर्द आकलन',
      triageSubtitle:
        'अपने दर्द का स्तर चुनें और सीधे ऑनलाइन बुकिंग फॉर्म में शामिल करें।',
      painIntensity: 'वर्तमान दर्द स्तर (1–10)',
      isFractureLabel: 'मैं हाल के फ्रैक्चर या प्लास्टर हटने के बाद रिकवरी के लिए आ रहा/रही हूं',
      applyToBooking: 'इस विवरण के साथ बुक करें',
    },
    booking: {
      eyebrow: 'ऑनलाइन अपॉइंटमेंट बुकिंग',
      heading: 'अपना 1-ऑन-1 ऑर्थोपेडिक परामर्श आरक्षित करें',
      subheading:
        'लाइव स्लॉट लॉकिंग दोहरी बुकिंग को रोकती है। तुरंत बुकिंग कोड पाने के लिए Google से साइन इन करें।',
      stepService: '1. उपचार सेवा चुनें',
      stepDate: '2. क्लिनिक की तारीख चुनें',
      stepSlots: '3. उपलब्ध समय स्लॉट चुनें',
      morning: 'सुबह का सत्र',
      evening: 'शाम का सत्र',
      slotAvailable: 'उपलब्ध',
      slotBooked: 'बुक',
      slotBlocked: 'बंद',
      patientDetails: '4. मरीज और लक्षण विवरण',
      fullName: 'मरीज का पूरा नाम',
      phoneNumber: 'मोबाइल नंबर',
      notesLabel: 'लक्षण या फ्रैक्चर नोट्स (वैकल्पिक)',
      notesPlaceholder: 'दर्द की अवधि, प्रभावित हिस्सा या एक्स-रे विवरण लिखें...',
      painScoreLabel: 'दर्द स्तर',
      postFractureCheck: 'यह अपॉइंटमेंट फ्रैक्चर के बाद पुनर्वास के लिए है',
      confirmBtn: 'अपॉइंटमेंट कन्फर्म करें',
      signInConfirmBtn: 'Google से साइन इन कर कन्फर्म करें',
      submittingBtn: 'स्लॉट बुक हो रहा है...',
      confirmedTitle: 'अपॉइंटमेंट कन्फर्म हो गया',
      confirmedDesc:
        'आपका समय सुरक्षित कर लिया गया है। कृपया अपने एक्स-रे और रिपोर्ट के साथ 10 मिनट पहले पहुंचें।',
      bookingCodeLabel: 'बुकिंग कोड',
      bookAnother: 'नया अपॉइंटमेंट बुक करें',
      myBookingsTitle: 'आपके बुक किए गए अपॉइंटमेंट',
      myBookingsEmpty: 'अभी तक कोई अपॉइंटमेंट बुक नहीं है।',
      cancelBooking: 'रद्द करें',
    },
    testimonials: {
      eyebrow: 'सत्यापित मरीज समीक्षाएं',
      heading: 'वास्तविक रिकवरी से मिले प्रमाणित परिणाम',
      subheading:
        'व्यवस्थित ऑर्थोपेडिक फिजियोथेरेपी से मरीज फिर से बिना दर्द के सामान्य जीवन जी रहे हैं।',
      shareBtn: 'अपनी समीक्षा साझा करें',
      submitTitle: 'मरीज समीक्षा दर्ज करें',
      conditionPlaceholder: 'उपचार स्थिति (जैसे: घुटने का फ्रैक्चर रिहैब)',
      outcomePlaceholder: 'परिणाम (जैसे: 6 सप्ताह में बिना दर्द चलना)',
      rolePlaceholder: 'पेशा / शहर (जैसे: शिक्षक · चेन्नई)',
      quotePlaceholder: 'उपचार से पहले और बाद में आए सुधार का वर्णन करें...',
      submitReviewBtn: 'समीक्षा के लिए भेजें',
      reviewSuccess: 'धन्यवाद। आपकी समीक्षा क्लिनिक अनुमोदन के लिए भेज दी गई है।',
    },
    specialist: {
      eyebrow: 'मुख्य ऑर्थोपेडिक विशेषज्ञ',
      name: 'डॉ. कामाक्षी नलम, MPT (Ortho), MIAP',
      credentials: 'वरिष्ठ ऑर्थोपेडिक फिजियोथेरेपिस्ट · फ्रैक्चर एवं वेस्टिबुलर विशेषज्ञ',
      bio: '14 वर्षों से अधिक के अनुभव के साथ, डॉ. कामाक्षी नलम हर मरीज को 45 मिनट का पूरा समय देकर सटीक मैनुअल थेरेपी और पुनर्वास प्रदान करती हैं।',
      pillars: [
        {
          title: 'मूल कारण का निदान',
          detail: 'केवल अस्थायी राहत नहीं, बल्कि जोड़ों और मांसपेशियों की जड़ से मजबूती।',
        },
        {
          title: 'फ्रैक्चर सुरक्षा प्रोटोकॉल',
          detail: 'ऑर्थोपेडिक सर्जन की एक्स-रे रिपोर्ट के अनुसार सुरक्षित और वैज्ञानिक व्यायाम।',
        },
      ],
      hoursTitle: 'क्लिनिक समय',
      hoursValue: 'सोम–शनि · सुबह 09:00 – 01:00 व शाम 04:00 – 08:00',
      locationTitle: 'पता',
      locationValue: '42 अन्ना मेन रोड, के.के. नगर, चेन्नई 600078',
      phoneTitle: 'संपर्क',
      phoneValue: '+91 98400 72610',
    },
    footer: {
      tagline: 'ऑर्थोपेडिक फिजियोथेरेपी, रीढ़ सुरक्षा और पोस्ट-फ्रैक्चर पुनर्वास क्लिनिक।',
      rights: 'कामाक्षी नलम फिजियो केयर। सभी क्लिनिकल रिकॉर्ड सुरक्षित हैं।',
      adminLink: 'विशेषज्ञ एडमिन पोर्टल',
    },
    pass: {
      badgeLabel: 'डिजिटल अपॉइंटमेंट पास · QR सत्यापित',
      viewPassBtn: 'पास देखें / प्रिंट करें',
      downloadPngBtn: 'पास डाउनलोड करें (PNG)',
      downloadingBtn: 'पास बन रहा है...',
      printBtn: 'प्रिंट पास',
      addCalendarBtn: 'कैलेंडर में जोड़ें (.ics)',
      patientLabel: 'मरीज का नाम',
      phoneLabel: 'मोबाइल',
      dateLabel: 'तारीख',
      timeLabel: 'समय स्लॉट',
      serviceLabel: 'उपचार सेवा',
      specialistLabel: 'परामर्श विशेषज्ञ',
      qrTitle: 'रिसेप्शन QR सत्यापन',
      qrHint: 'तुरंत चेक-इन के लिए क्लिनिक रिसेप्शन पर यह QR कोड दिखाएं।',
      arriveNote: 'कृपया अपने एक्स-रे या रिपोर्ट के साथ 10 मिनट पहले पहुंचें।',
      closeBtn: 'बंद करें',
      verifiedBannerTitle: 'अपॉइंटमेंट पास QR सत्यापन',
      verifiedValid: 'वैध क्लिनिक पास सत्यापित हो गया',
      verifiedInvalid: 'पास हस्ताक्षर सत्यापित नहीं हो सका — रिसेप्शन से पुष्टि करें।',
      dismissVerify: 'क्लिनिक वेबसाइट पर जाएं',
    },
    toolkit: {
      eyebrow: 'इंटरैक्टिव क्लिनिकल टूलकिट',
      heading: 'जोड़ों की गतिशीलता, फ्रैक्चर सप्ताह और व्यायाम गति की जांच करें',
      subheading:
        'परामर्श से पहले अपने जोड़ के झुकाव का कोण, फ्रैक्चर रिकवरी सप्ताह और निर्देशित व्यायाम टाइमर का उपयोग करें।',
      tabRom: 'जोड़ गतिशीलता जांच',
      tabFracture: 'फ्रैक्चर सप्ताह प्लानर',
      tabPacer: 'रिहैब पेसर टाइमर',
      romSelectJoint: 'जोड़ / हिस्सा चुनें',
      romCurrentAngle: 'बिना दर्द का वर्तमान कोण',
      romNormalTarget: 'सामान्य लक्ष्य सीमा',
      romApplyBooking: 'इस रीडिंग के साथ बुक करें',
      fractureSiteLabel: 'फ्रैक्चर क्षेत्र',
      fractureWeekLabel: 'प्लास्टर / सर्जरी के बाद सप्ताह',
      fractureApplyBooking: 'फ्रैक्चर पुनर्वास बुक करें',
      pacerSelectProtocol: 'व्यायाम प्रोटोकॉल चुनें',
      pacerStart: 'शुरू करें',
      pacerPause: 'रोकें',
      pacerReset: 'रीसेट',
      pacerRound: 'पूर्ण राउंड',
    },
  },
};
