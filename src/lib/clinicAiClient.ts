import type {
  HomeExerciseItem,
  InitialAssessmentRecord,
  RomMeasurement,
} from '../types/clinicDesk';
import type {
  NalamCourse,
  NalamCourseLevel,
  NalamCourseQuizQuestion,
  NalamCourseType,
} from './nalamCourses';

export interface AiIntakeSuggestion {
  fullName?: string;
  phone?: string;
  age?: number;
  gender?: 'Female' | 'Male' | 'Other' | '';
  referredBy?: string;
  primaryCondition?: string;
  suggestedServiceId?: string;
  painScore?: number;
  isPostFracture?: boolean;
  medicalFlags?: string;
  notes?: string;
  recommendedPackage?: 'Single Evaluation' | '5-Session Rehab Pack' | '10-Session Rehab Pack';
}

export interface AiInitialAssessmentSuggestion {
  provisionalDiagnosis?: string;
  chiefComplaints?: string;
  traumaType?: 'Traumatic' | 'Non-Traumatic';
  pastMedicalSurgicalHistory?: string;
  modeOfAmbulation?: string;
  sleepDisturbance?: 'Present' | 'Absent';
  painHistory?: Partial<InitialAssessmentRecord['painHistory']>;
  observation?: string;
  generalInspection?: string;
  posture?: string;
  attitudeOfLimb?: string;
  breathingPattern?: string;
  localInspectionFlags?: string[];
  localInspectionNotes?: string;
  palpationFlags?: string[];
  palpationNotes?: string;
  examination?: Partial<InitialAssessmentRecord['examination']>;
  investigation?: string;
  managementType?: string;
  physiotherapyManagement?: string;
  treatmentPlan?: string;
  courseOfTreatment?: string;
  prognosis?: string;
}

export interface AiSoapNoteSuggestion {
  painScore: number;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  recommendedFollowUpDays?: number;
  romMeasurements?: RomMeasurement[];
  homeExercises: HomeExerciseItem[];
}

async function postJson<T>(
  url: string,
  body: Record<string, unknown>,
  token?: string
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function askPublicClinicChat(params: {
  lang: 'en' | 'ta' | 'hi';
  messages: { role: 'user' | 'model'; text: string }[];
  clinicSummary: {
    brandName: string;
    specialistName: string;
    credentials: string;
    hours: string;
    location: string;
    phone: string;
    bio: string;
    services: string[];
    slots: string[];
  };
}): Promise<string> {
  const res = await postJson<{ reply: string }>('/api/ai/public/chat', params);
  return res.reply;
}

export async function aiParseIntakeShorthand(
  token: string,
  shorthand: string,
  availableServices: string[]
): Promise<AiIntakeSuggestion> {
  const res = await postJson<{ result: AiIntakeSuggestion }>(
    '/api/ai/clinic/intake-assist',
    { shorthand, availableServices },
    token
  );
  return res.result;
}

export async function aiDraftInitialAssessment(
  token: string,
  shorthand: string,
  patientContext: Record<string, unknown>
): Promise<AiInitialAssessmentSuggestion> {
  const res = await postJson<{ result: AiInitialAssessmentSuggestion }>(
    '/api/ai/clinic/initial-assessment',
    { shorthand, patientContext },
    token
  );
  return res.result;
}

export async function aiDraftSoapNote(
  token: string,
  shorthand: string,
  patientContext: Record<string, unknown>
): Promise<AiSoapNoteSuggestion> {
  const res = await postJson<{ result: AiSoapNoteSuggestion }>(
    '/api/ai/clinic/soap-note',
    { shorthand, patientContext },
    token
  );
  return res.result;
}

export async function aiDraftClaimSummary(
  token: string,
  params: {
    diagnosis: string;
    totalSessions: number;
    claimType: string;
    fromDate: string;
    toDate: string;
    modalities: string;
    notesSummary: string;
  }
): Promise<string> {
  const res = await postJson<{ summary: string }>('/api/ai/clinic/claim-summary', params, token);
  return res.summary;
}

export async function aiAnalyzePatientInsight(
  token: string,
  patientSummary: string,
  question?: string
): Promise<string> {
  const res = await postJson<{ insight: string }>(
    '/api/ai/clinic/patient-insight',
    { patientSummary, question },
    token
  );
  return res.insight;
}

export async function aiDraftWhatsAppMessage(
  token: string,
  params: {
    purpose: string;
    lang: 'en' | 'ta' | 'hi';
    clinicName: string;
    clinicPhone: string;
    patientName: string;
    details: string;
  }
): Promise<string> {
  const res = await postJson<{ message: string }>(
    '/api/ai/clinic/whatsapp-draft',
    params,
    token
  );
  return res.message;
}

export async function aiGenerateExerciseOrSafety(
  token: string,
  params: {
    mode: 'handout' | 'safety_check';
    condition: string;
    painScore: number;
    isPostFracture: boolean;
    medicalFlags: string;
    lang: 'en' | 'ta' | 'hi';
  }
): Promise<string> {
  const res = await postJson<{ content: string }>(
    '/api/ai/clinic/exercise-handout',
    params,
    token
  );
  return res.content;
}

export async function aiGenerateNalamCourse(
  token: string,
  params: {
    content: string;
    courseTitle?: string;
    category?: string;
    level?: NalamCourseLevel;
    weeks?: number;
    lessonCount?: number;
    courseType?: NalamCourseType;
    exerciseFocus?: string[];
    includeTamilHindi?: boolean;
    includeQuiz?: boolean;
  }
): Promise<NalamCourse> {
  const res = await postJson<{ course: NalamCourse }>(
    '/api/ai/clinic/nalam-course-generate',
    params,
    token
  );
  return res.course;
}

export async function aiEnhanceNalamLesson(
  token: string,
  params: {
    mode: 'steps' | 'video_script' | 'translate' | 'quiz';
    courseTitle: string;
    targetCondition?: string;
    lessonTitle?: string;
    lessonSummary?: string;
    lessonsDigest?: string;
  }
): Promise<{
  quiz?: NalamCourseQuizQuestion[];
  result?: Record<string, unknown>;
}> {
  return postJson('/api/ai/clinic/nalam-lesson-enhance', params, token);
}

export interface AiFinalDischargeSummary {
  dischargeStatus:
    | 'Cleared — Treatment Completed'
    | 'Improved — Maintenance Care'
    | 'Ongoing Follow-Up Advised';
  executiveSummary: string;
  treatmentOutcome: string;
  painAndRomProgress: string;
  functionalStatus: string;
  patientFriendlySummary: string;
  patientSummaryTa?: string;
  homeMaintenanceAdvice: string[];
  precautions: string[];
  followUpRecommendations: string;
}

export async function aiGenerateFinalDischargeSummary(
  token: string,
  params: {
    patientDigest: string;
    includeTamil?: boolean;
  }
): Promise<AiFinalDischargeSummary> {
  const res = await postJson<{ result: AiFinalDischargeSummary }>(
    '/api/ai/clinic/final-discharge-summary',
    params,
    token
  );
  return res.result;
}

/**
 * Helper to check if browser supports Web Speech API voice dictation.
 */
export function startVoiceDictation(opts: {
  lang?: string;
  onResult: (transcript: string) => void;
  onEnd: () => void;
  onError: (msg: string) => void;
}): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Ctor) return null;
  try {
    const rec = new Ctor();
    rec.lang = opts.lang || 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        parts.push(ev.results[i][0]?.transcript || '');
      }
      const joined = parts.join(' ').trim();
      if (joined) opts.onResult(joined);
    };
    rec.onerror = (ev) => {
      opts.onError(ev.error === 'not-allowed' ? 'Microphone access denied.' : 'Voice dictation stopped.');
    };
    rec.onend = () => opts.onEnd();
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  } catch {
    return null;
  }
}
