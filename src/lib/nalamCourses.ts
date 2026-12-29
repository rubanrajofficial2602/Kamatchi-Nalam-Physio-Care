import { LocalizedText } from '../data/clinicData';

export type NalamCourseLevel = 'Beginner' | 'Intermediate' | 'Guided Rehab';
export type NalamCourseType = 'guide' | 'video' | 'hybrid';

export interface NalamCourseQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

export interface NalamCourseLesson {
  id: string;
  title: LocalizedText;
  durationMin: number;
  summary: LocalizedText;
  keyTip: string;
  videoUrl?: string;
  videoTitle?: string;
  exerciseType?: string;
  setsReps?: string;
  equipment?: string;
  precaution?: string;
  steps?: string[];
  voiceoverScript?: string;
  videoStoryboard?: string[];
}

export interface NalamCourse {
  id: string;
  title: LocalizedText;
  subtitle: LocalizedText;
  category: string;
  level: NalamCourseLevel;
  weeks: number;
  enabled: boolean;
  outcomes: string[];
  lessons: NalamCourseLesson[];
  courseType?: NalamCourseType;
  coverVideoUrl?: string;
  thumbnailUrl?: string;
  targetCondition?: string;
  instructorName?: string;
  equipmentNeeded?: string;
  precautions?: string[];
  quiz?: NalamCourseQuizQuestion[];
  aiGenerated?: boolean;
  updatedAt?: string;
}

export interface ParsedVideoSource {
  kind: 'embed' | 'direct' | 'external';
  url: string;
  provider: 'youtube' | 'vimeo' | 'gdrive' | 'video' | 'link';
}

export function parseSafeVideoSource(rawUrl?: string): ParsedVideoSource | null {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return null;

  // Allow safe local /uploads/ video paths
  if (trimmed.startsWith('/uploads/') && !trimmed.includes('..')) {
    return { kind: 'direct', url: trimmed, provider: 'video' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname;

  // YouTube (watch, shorts, embed, youtu.be)
  if (host === 'youtu.be') {
    const id = path.replace(/^\//, '').split('/')[0];
    if (/^[A-Za-z0-9_-]{6,20}$/.test(id)) {
      return {
        kind: 'embed',
        url: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
        provider: 'youtube',
      };
    }
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const vParam = parsed.searchParams.get('v');
    const shortMatch = path.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{6,20})/);
    const id = (vParam && /^[A-Za-z0-9_-]{6,20}$/.test(vParam) ? vParam : '') || (shortMatch?.[1] || '');
    if (id) {
      return {
        kind: 'embed',
        url: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
        provider: 'youtube',
      };
    }
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = path.match(/\/(?:video\/)?(\d{5,15})/);
    if (m) {
      return {
        kind: 'embed',
        url: `https://player.vimeo.com/video/${m[1]}`,
        provider: 'vimeo',
      };
    }
  }

  // Google Drive shared video file
  if (host === 'drive.google.com') {
    const fileMatch = path.match(/\/file\/d\/([A-Za-z0-9_-]{10,80})/);
    const idParam = parsed.searchParams.get('id');
    const id = fileMatch?.[1] || (idParam && /^[A-Za-z0-9_-]{10,80}$/.test(idParam) ? idParam : '');
    if (id) {
      return {
        kind: 'embed',
        url: `https://drive.google.com/file/d/${id}/preview`,
        provider: 'gdrive',
      };
    }
  }

  // Direct HTML5 video file URL
  if (/\.(mp4|webm|ogg|mov)(?:$|\?)/i.test(path)) {
    return { kind: 'direct', url: parsed.toString(), provider: 'video' };
  }

  return { kind: 'external', url: parsed.toString(), provider: 'link' };
}

export function courseHasVideo(course: NalamCourse): boolean {
  if (course.courseType === 'video' || course.courseType === 'hybrid') return true;
  if (course.coverVideoUrl && course.coverVideoUrl.trim()) return true;
  return course.lessons.some((l) => Boolean(l.videoUrl && l.videoUrl.trim()));
}

export function downloadNalamCourseJson(course: NalamCourse): void {
  const blob = new Blob([JSON.stringify(course, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (course.title.en || course.id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  a.href = url;
  a.download = `${slug || 'nalam-course'}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escHtml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadNalamCourseGuideHtml(
  course: NalamCourse,
  clinicName: string,
  lang: 'en' | 'ta' | 'hi' | 'both' = 'both'
): void {
  const showTa = lang === 'ta' || lang === 'both';
  const showEn = lang === 'en' || lang === 'both' || lang === 'hi';
  const lessonsHtml = course.lessons
    .map(
      (l, i) => `
      <div style="border:1px solid #e5ddf5;border-radius:12px;padding:16px;margin-bottom:14px;background:#faf8ff;">
        <div style="font-size:12px;color:#5b21b6;font-weight:700;">Lesson / பாடம் ${i + 1} · ${l.durationMin} min${l.exerciseType ? ` · ${escHtml(l.exerciseType)}` : ''}</div>
        ${showEn ? `<h3 style="margin:4px 0 4px;color:#23084e;font-size:16px;">${escHtml(l.title.en)}</h3>` : ''}
        ${showTa && l.title.ta ? `<h3 style="margin:2px 0 6px;color:#4c1d95;font-size:15px;">${escHtml(l.title.ta)}</h3>` : ''}
        ${showEn ? `<p style="margin:0 0 6px;color:#4d3f68;font-size:13px;">${escHtml(l.summary.en)}</p>` : ''}
        ${showTa && l.summary.ta ? `<p style="margin:0 0 8px;color:#5b21b6;font-size:13px;">${escHtml(l.summary.ta)}</p>` : ''}
        ${l.setsReps ? `<p style="margin:0 0 6px;font-size:12px;"><strong>Dosage:</strong> ${escHtml(l.setsReps)}</p>` : ''}
        ${l.equipment ? `<p style="margin:0 0 6px;font-size:12px;"><strong>Equipment:</strong> ${escHtml(l.equipment)}</p>` : ''}
        ${l.videoUrl ? `<p style="margin:0 0 6px;font-size:12px;"><strong>Video Guide:</strong> ${escHtml(l.videoUrl)}</p>` : ''}
        ${
          l.steps && l.steps.length > 0
            ? `<div style="margin:8px 0;"><strong style="font-size:12px;">Step-by-Step Instructions / படிப்படியான செய்முறை:</strong><ol style="margin:4px 0 0 18px;padding:0;font-size:13px;color:#170f26;">${l.steps.map((s) => `<li style="margin-bottom:3px;">${escHtml(s)}</li>`).join('')}</ol></div>`
            : ''
        }
        ${l.keyTip ? `<p style="margin:8px 0 0;font-size:12px;color:#5b21b6;"><strong>Physio Tip / மருத்துவர் குறிப்பு:</strong> ${escHtml(l.keyTip)}</p>` : ''}
        ${l.precaution ? `<p style="margin:6px 0 0;font-size:12px;color:#b91c1c;"><strong>Safety Precaution / பாதுகாப்பு எச்சரிக்கை:</strong> ${escHtml(l.precaution)}</p>` : ''}
        ${l.voiceoverScript ? `<div style="margin-top:8px;padding:8px 10px;background:#fff;border:1px solid #e5ddf5;border-radius:8px;font-size:12px;"><strong>Video Voiceover Script:</strong><br/>${escHtml(l.voiceoverScript)}</div>` : ''}
      </div>`
    )
    .join('');

  const html = `<!doctype html><html lang="${lang === 'ta' ? 'ta' : 'en'}"><head><meta charset="utf-8"/><title>${escHtml(course.title.en)}</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:0 auto;padding:28px;color:#170f26;line-height:1.55;">
    <div style="border-bottom:2px solid #5b21b6;padding-bottom:14px;margin-bottom:18px;">
      <div style="font-size:12px;color:#5b21b6;font-weight:700;text-transform:uppercase;">${escHtml(clinicName)} · Nalam Course / நலம் கோர்ஸ்</div>
      ${showEn ? `<h1 style="margin:6px 0 4px;color:#23084e;font-size:24px;">${escHtml(course.title.en)}</h1>` : ''}
      ${showTa && course.title.ta ? `<h2 style="margin:2px 0 8px;color:#4c1d95;font-size:20px;">${escHtml(course.title.ta)}</h2>` : ''}
      ${showEn ? `<p style="margin:0 0 4px;color:#4d3f68;font-size:14px;">${escHtml(course.subtitle.en)}</p>` : ''}
      ${showTa && course.subtitle.ta ? `<p style="margin:0;color:#5b21b6;font-size:13px;">${escHtml(course.subtitle.ta)}</p>` : ''}
      <div style="margin-top:8px;font-size:12px;color:#4d3f68;">Category: <strong>${escHtml(course.category)}</strong> · Level: <strong>${escHtml(course.level)}</strong> · Duration: <strong>${course.weeks} weeks</strong>${course.targetCondition ? ` · Target: <strong>${escHtml(course.targetCondition)}</strong>` : ''}</div>
    </div>
    ${course.outcomes.length > 0 ? `<h2>Expected Outcomes / எதிர்பார்க்கப்படும் பலன்கள்</h2><ul>${course.outcomes.map((o) => `<li>${escHtml(o)}</li>`).join('')}</ul>` : ''}
    ${course.precautions && course.precautions.length > 0 ? `<div style="padding:12px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;margin:14px 0;"><strong style="color:#991b1b;">Safety Precautions / பாதுகாப்பு எச்சரிக்கைகள்</strong><ul style="margin:6px 0 0 18px;font-size:13px;color:#7f1d1d;">${course.precautions.map((p) => `<li>${escHtml(p)}</li>`).join('')}</ul></div>` : ''}
    <h2>Step-by-Step Lessons / பாடங்கள் (${course.lessons.length})</h2>
    ${lessonsHtml}
    ${
      course.quiz && course.quiz.length > 0
        ? `<h2>Self-Check Quiz / சுய-பரிசோதனை வினாடி வினா</h2>${course.quiz
            .map(
              (q, qi) =>
                `<div style="margin-bottom:10px;font-size:13px;"><strong>Q${qi + 1}. ${escHtml(q.question)}</strong><ol type="A" style="margin:4px 0 0 20px;">${q.options.map((opt, oi) => `<li>${escHtml(opt)}${oi === q.correctIndex ? ' ✓' : ''}</li>`).join('')}</ol>${q.explanation ? `<div style="font-size:12px;color:#4d3f68;margin-top:2px;">Note: ${escHtml(q.explanation)}</div>` : ''}</div>`
            )
            .join('')}`
        : ''
    }
    <footer style="margin-top:24px;padding-top:12px;border-top:1px solid #e5ddf5;font-size:11px;color:#6b7280;">Educational physiotherapy guidance only. / இது கல்வி வழிகாட்டுதலுக்கு மட்டுமே. Stop immediately if any movement triggers sharp pain, dizziness, or radiating numbness and consult your clinician.</footer>
  </body></html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (course.title.en || course.id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  a.href = url;
  a.download = `${slug || 'nalam-course'}-guide.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadNalamCompletionCertificateHtml(
  course: NalamCourse,
  learnerName: string,
  clinicName: string,
  lang: 'en' | 'ta' | 'hi' | 'both' = 'both'
): void {
  const showTa = lang === 'ta' || lang === 'both';
  const safeLearner = escHtml((learnerName || 'Valued Patient').trim().slice(0, 80));
  const safeClinic = escHtml((clinicName || 'Clinic').trim().slice(0, 120));
  const safeCourseEn = escHtml((course.title.en || 'Nalam Recovery Course').trim());
  const safeCourseTa = escHtml((course.title.ta || '').trim());
  const dateStr = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const html = `<!doctype html><html lang="${lang === 'ta' ? 'ta' : 'en'}"><head><meta charset="utf-8"/><title>${safeCourseEn} — Completion Certificate</title></head>
  <body style="font-family:Georgia,serif;background:#faf8ff;padding:40px 18px;color:#23084e;">
    <div style="max-width:780px;margin:0 auto;background:#fff;border:6px double #5b21b6;border-radius:18px;padding:48px 36px;text-align:center;">
      <div style="font-family:system-ui,sans-serif;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#5b21b6;font-weight:700;">${safeClinic} · Nalam Course${showTa ? ' / நலம் கோர்ஸ்' : ''}</div>
      <h1 style="margin:18px 0 4px;font-size:32px;color:#23084e;">Certificate of Completion</h1>
      ${showTa ? `<div style="font-family:system-ui,sans-serif;font-size:16px;color:#5b21b6;font-weight:700;margin-bottom:16px;">நிறைவுச் சான்றிதழ்</div>` : ''}
      <p style="margin:0 0 20px;color:#4d3f68;font-family:system-ui,sans-serif;font-size:14px;">This certifies that${showTa ? ' / இதன் மூலம் சான்றளிக்கப்படுவது என்னவென்றால்' : ''}</p>
      <div style="font-size:28px;font-weight:bold;color:#5b21b6;border-bottom:2px solid #d5c7f2;display:inline-block;padding:0 28px 8px;margin-bottom:22px;">${safeLearner}</div>
      <p style="margin:0 0 8px;color:#4d3f68;font-family:system-ui,sans-serif;font-size:14px;">has successfully completed the guided physiotherapy learning program${showTa ? ' / வழிகாட்டப்பட்ட பிசியோதெரபி பாடத்திட்டத்தை வெற்றிகரமாக முடித்துள்ளார்' : ''}</p>
      <h2 style="margin:8px 0 4px;font-size:22px;color:#23084e;">${safeCourseEn}</h2>
      ${showTa && safeCourseTa ? `<h3 style="margin:2px 0 16px;font-size:18px;color:#4c1d95;">${safeCourseTa}</h3>` : ''}
      <p style="margin:0 0 28px;color:#4d3f68;font-family:system-ui,sans-serif;font-size:13px;">${course.lessons.length} Lessons · ${course.weeks} Weeks · ${escHtml(course.level)} Level</p>
      <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid #e5ddf5;padding-top:18px;margin-top:26px;font-family:system-ui,sans-serif;font-size:12px;color:#4d3f68;">
        <span>Completed on: <strong>${escHtml(dateStr)}</strong></span>
        <span>Issued by: <strong>${safeClinic}</strong></span>
      </div>
    </div>
  </body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (course.title.en || course.id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  a.href = url;
  a.download = `${slug || 'nalam-course'}-certificate.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const DEFAULT_NALAM_COURSES: NalamCourse[] = [
  {
    id: 'nalam-cervical-reset',
    title: {
      en: 'Nalam Neck & Posture Reset',
      ta: 'நலம் கழுத்து மற்றும் தோரணை சீரமைப்பு',
      hi: 'नलम गर्दन एवं पोश्चर रीसेट',
    },
    subtitle: {
      en: 'Daily desk-friendly relief for cervical stiffness, text-neck, and upper trap tension.',
      ta: 'கழுத்து விறைப்பு மற்றும் தோள்பட்டை பதற்றத்திற்கான தினசரி பயிற்சி திட்டம்.',
      hi: 'गर्दन की जकड़न और ऊपरी पीठ के तनाव के लिए दैनिक अभ्यास कार्यक्रम।',
    },
    category: 'Spine & Neck',
    level: 'Beginner',
    weeks: 4,
    enabled: true,
    outcomes: [
      'Reduce daily neck stiffness and tension headaches',
      'Improve ergonomic sitting and screen posture',
      'Build deep neck flexor endurance safely',
    ],
    lessons: [
      {
        id: 'nc-1',
        title: {
          en: 'Ergonomic Reset & Chin Tuck Basics',
          ta: 'உடல் தோரணை மற்றும் சின் டக் அடிப்படை',
          hi: 'एर्गोनोमिक सेटअप और चिन टक अभ्यास',
        },
        durationMin: 8,
        summary: {
          en: 'Learn neutral head alignment and gentle cervical retraction without straining.',
          ta: 'கழுத்தை சரியான நேர்கோட்டில் வைத்து சிரமமின்றி சின் டக் செய்வதை கற்கவும்.',
          hi: 'बिना तनाव के सिर की सही स्थिति और हल्का चिन टक सीखें।',
        },
        keyTip: 'Do 10 gentle chin tucks every 2 hours at your desk.',
      },
      {
        id: 'nc-2',
        title: {
          en: 'Shoulder Blade Release & Mobility',
          ta: 'தோள்பட்டை தளர்வு மற்றும் இயக்க பயிற்சி',
          hi: 'कंधे की मांसपेशियों का खिंचाव व गतिशीलता',
        },
        durationMin: 10,
        summary: {
          en: 'Upper trapezius stretches combined with thoracic open-book mobility.',
          ta: 'தோள்பட்டை ஸ்ட்ரெச் மற்றும் மார்பு முதுகுத் திருப்ப பயிற்சிகள்.',
          hi: 'ऊपरी ट्रैपीजियस स्ट्रेच और थोरेसिक ओपन-बुक मोबिलिटी।',
        },
        keyTip: 'Exhale slowly during each 25-second stretch hold.',
      },
      {
        id: 'nc-3',
        title: {
          en: '4-Way Isometric Endurance Routine',
          ta: '4-வழி ஐசோமெட்ரிக் வலிமை பயிற்சி',
          hi: '4-दिशा आइसोमेट्रिक मजबूती दिनचर्या',
        },
        durationMin: 12,
        summary: {
          en: 'Controlled sub-maximal holds to stabilize the cervical spine.',
          ta: 'கழுத்து எலும்புகளை வலுப்படுத்தும் கட்டுப்படுத்தப்பட்ட ஐசோமெட்ரிக் பயிற்சி.',
          hi: 'गर्दन की स्थिरता के लिए नियंत्रित हल्के दबाव अभ्यास।',
        },
        keyTip: 'Push only at 40–50% effort and breathe steadily.',
      },
    ],
  },
  {
    id: 'nalam-knee-strength',
    title: {
      en: 'Nalam Knee Care & Joint Strength',
      ta: 'நலம் முழங்கால் பராமரிப்பு மற்றும் வலிமை',
      hi: 'नलम घुटना देखभाल एवं मजबूती कोर्स',
    },
    subtitle: {
      en: 'Progressive open-chain & closed-chain plan for knee arthritis, stiffness, and stair comfort.',
      ta: 'முழங்கால் வலி, விறைப்பு மற்றும் படிக்கட்டு ஏறுவதற்கான படிப்படியான பயிற்சி.',
      hi: 'घुटने के दर्द, जकड़न और सीढ़ियाँ चढ़ने में आराम के लिए क्रमिक योजना।',
    },
    category: 'Knee & Joints',
    level: 'Beginner',
    weeks: 6,
    enabled: true,
    outcomes: [
      'Ease morning knee stiffness and walking discomfort',
      'Strengthen quads and hips to offload the knee joint',
      'Progress safely from towel presses to mini-squats',
    ],
    lessons: [
      {
        id: 'nk-1',
        title: {
          en: 'Pain-Free Mobility & Quad Activation',
          ta: 'வலியில்லா இயக்கம் மற்றும் தொடை தசை இயக்கம்',
          hi: 'दर्द-रहित मोबिलिटी और जांघ सक्रियण',
        },
        durationMin: 10,
        summary: {
          en: 'Heel slides, gentle ankle pumps, and isometric quad towel presses.',
          ta: 'ஹீல் ஸ்லைடு, கணுக்கால் இயக்கம் மற்றும் டவல் பிரஸ் பயிற்சிகள்.',
          hi: 'हील स्लाइड, एंकल पंप और टॉवल प्रेस क्वाड एक्सरसाइज।',
        },
        keyTip: 'Keep movements slow; swelling should never increase after exercise.',
      },
      {
        id: 'nk-2',
        title: {
          en: 'Open-Chain Strength (SLR & Short Arc)',
          ta: 'ஓப்பன்-செயின் வலிமை பயிற்சிகள்',
          hi: 'ओपन-चेन मजबूती (SLR व शॉर्ट आर्क)',
        },
        durationMin: 12,
        summary: {
          en: 'Build muscle support around the kneecap without heavy joint compression.',
          ta: 'மூட்டில் அதிக அழுத்தமின்றி முழங்காலை சுற்றியுள்ள தசைகளை வலுப்படுத்தவும்.',
          hi: 'जोड़ों पर अधिक दबाव डाले बिना घुटने की मांसपेशियाँ मजबूत करें।',
        },
        keyTip: 'Lock the knee straight before lifting the leg.',
      },
      {
        id: 'nk-3',
        title: {
          en: 'Closed-Chain Balance & Stair Confidence',
          ta: 'குளோஸ்டு-செயின் சமநிலை மற்றும் படிக்கட்டு பயிற்சி',
          hi: 'क्लोज्ड-चेन संतुलन और सीढ़ी अभ्यास',
        },
        durationMin: 14,
        summary: {
          en: 'Wall mini-squats, single-leg balance, and controlled low step-ups.',
          ta: 'சுவர் மினி-ஸ்குவாட், ஒற்றைக் கால் சமநிலை மற்றும் படி பயிற்சிகள்.',
          hi: 'वॉल मिनी-स्क्वाट, सिंगल-लेग बैलेंस और लो स्टेप-अप।',
        },
        keyTip: 'Keep knees aligned gently over your second toe.',
      },
    ],
  },
  {
    id: 'nalam-post-fracture',
    title: {
      en: 'Nalam Post-Fracture Recovery Path',
      ta: 'நலம் எலும்பு முறிவு பிந்தைய மீட்பு திட்டம்',
      hi: 'नलम फ्रैक्चर पश्चात रिकवरी कोर्स',
    },
    subtitle: {
      en: 'Safe staged mobility, swelling control, balance, and gait rebuilding after cast removal.',
      ta: 'கட்டு அகற்றிய பின் இயக்கம், வீக்கம் கட்டுப்பாடு மற்றும் நடைப்பயிற்சி மீட்பு.',
      hi: 'प्लास्टर हटने के बाद सुरक्षित गतिशीलता, सूजन नियंत्रण और चाल सुधार।',
    },
    category: 'Post-Fracture',
    level: 'Guided Rehab',
    weeks: 8,
    enabled: true,
    outcomes: [
      'Understand safe weight-bearing progression cues',
      'Control post-exercise swelling with elevation & breathing',
      'Rebuild balance, proprioception, and everyday confidence',
    ],
    lessons: [
      {
        id: 'npf-1',
        title: {
          en: 'Edema Care & Gentle Adjacent Joint ROM',
          ta: 'வீக்கம் பராமரிப்பு மற்றும் பாதுகாப்பான மூட்டு இயக்கம்',
          hi: 'सूजन नियंत्रण व सुरक्षित जोड़ गतिशीलता',
        },
        durationMin: 10,
        summary: {
          en: 'Elevation rules, circulation pumps, and surgeon-cleared active-assisted ROM.',
          ta: 'வீக்கம் குறைக்கும் முறைகள் மற்றும் மருத்துவர் அனுமதித்த மென்மையான இயக்கங்கள்.',
          hi: 'सूजन कम करने की तकनीक और डॉक्टर द्वारा स्वीकृत हल्की गतिशीलता।',
        },
        keyTip: 'Elevate the limb above heart level for 15 minutes after exercises.',
      },
      {
        id: 'npf-2',
        title: {
          en: 'Muscle Awakening & Early Balance Shifts',
          ta: 'தசை விழிப்புணர்வு மற்றும் ஆரம்ப சமநிலை',
          hi: 'मांसपेशी सक्रियण व प्रारंभिक संतुलन',
        },
        durationMin: 12,
        summary: {
          en: 'Isometric holds and supported weight shifts once partial load is allowed.',
          ta: 'ஐசோமெட்ரிக் பயிற்சி மற்றும் ஆதரவுடன் எடை மாற்றுதல் பயிற்சிகள்.',
          hi: 'आइसोमेट्रिक अभ्यास और सहारे के साथ वजन स्थानांतरण।',
        },
        keyTip: 'Always follow your orthopedic doctor’s exact weight-bearing limit.',
      },
      {
        id: 'npf-3',
        title: {
          en: 'Functional Gait & Daily Task Return',
          ta: 'இயல்பான நடை மற்றும் தினசரி செயல்பாட்டு மீட்பு',
          hi: 'सामान्य चाल और दैनिक कार्यों में वापसी',
        },
        durationMin: 15,
        summary: {
          en: 'Smooth heel-toe gait drills, endurance pacing, and proprioceptive control.',
          ta: 'சீரான நடைப்பயிற்சி, தாங்குதிறன் மற்றும் மூட்டு உணர்வு மேம்பாடு.',
          hi: 'संतुलित चाल अभ्यास, सहनशक्ति और प्रोप्रियोसेप्शन सुधार।',
        },
        keyTip: 'Choose steady short walks over one long tiring walk.',
      },
    ],
  },
  {
    id: 'nalam-spine-core',
    title: {
      en: 'Nalam Lower Back & Core Stability',
      ta: 'நலம் இடுப்பு மற்றும் கோர் உறுதிப்படுத்தல்',
      hi: 'नलम कमर दर्द एवं कोर स्टेबिलिटी',
    },
    subtitle: {
      en: 'Gentle lumbar mobility, glute strength, and posture habits to prevent flare-ups.',
      ta: 'இடுப்பு வலி மீண்டும் வராமல் தடுக்க மென்மையான இயக்கம் மற்றும் கோர் வலிமை.',
      hi: 'कमर दर्द की पुनरावृत्ति रोकने के लिए गतिशीलता और कोर मजबूती।',
    },
    category: 'Spine & Back',
    level: 'Intermediate',
    weeks: 6,
    enabled: true,
    outcomes: [
      'Master safe hip-hinge bending and lifting mechanics',
      'Activate deep core and glutes without back strain',
      'Improve daily sitting, sleeping, and walking comfort',
    ],
    lessons: [
      {
        id: 'nlb-1',
        title: {
          en: 'Pelvic Clocks & Gentle Spine Unloading',
          ta: 'இடுப்பு இயக்கம் மற்றும் முதுகு தளர்வு',
          hi: 'पेल्विक टिल्ट और कमर रिलैक्सेशन',
        },
        durationMin: 9,
        summary: {
          en: 'Relieve morning stiffness with slow breathing and pelvic tilt awareness.',
          ta: 'மூச்சுப்பயிற்சியுடன் கூடிய மென்மையான இடுப்பு இயக்க பயிற்சிகள்.',
          hi: 'साँस लेने के साथ हल्के पेल्विक टिल्ट और आरामदायक स्ट्रेच।',
        },
        keyTip: 'Stop immediately if any movement sends pain down the leg.',
      },
      {
        id: 'nlb-2',
        title: {
          en: 'Glute Bridges & Bird-Dog Stability',
          ta: 'குளூட் பிரிட்ஜ் மற்றும் பேர்ட்-டாக் உறுதி பயிற்சி',
          hi: 'ग्लूट ब्रिज और बर्ड-डॉग स्थिरता',
        },
        durationMin: 12,
        summary: {
          en: 'Build core endurance to shield lumbar discs during everyday movement.',
          ta: 'தினசரி இயக்கங்களின் போது இடுப்பை பாதுகாக்க கோர் தாங்குதிறனை வளர்க்கவும்.',
          hi: 'दैनिक गतिविधियों में कमर को सुरक्षित रखने के लिए कोर क्षमता बढ़ाएँ।',
        },
        keyTip: 'Keep movements slow and avoid sagging or arching the lower back.',
      },
    ],
  },
];

export interface NalamCoursesResolved {
  enabled: boolean;
  courses: NalamCourse[];
}

export function resolveNalamCoursesConfig(features?: {
  enableNalamCourse?: boolean;
  nalamCourses?: NalamCourse[];
  deletedNalamCourseIds?: string[];
}): NalamCoursesResolved {
  const enabled = features?.enableNalamCourse !== false;
  const deletedSet = new Set(
    Array.isArray(features?.deletedNalamCourseIds)
      ? features!.deletedNalamCourseIds.map((id) => String(id || '').trim()).filter(Boolean)
      : []
  );
  const hasSavedList = Array.isArray(features?.nalamCourses);
  const baseList = hasSavedList ? features!.nalamCourses! : DEFAULT_NALAM_COURSES;
  const courses = baseList.filter((c) => c && c.id && !deletedSet.has(c.id));
  return { enabled, courses };
}
