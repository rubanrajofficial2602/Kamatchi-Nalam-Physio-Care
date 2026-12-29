import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Flame,
  GraduationCap,
  HelpCircle,
  MessageCircle,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Timer,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Language } from '../data/clinicData';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { normalizeIndianWhatsAppDigits } from '../lib/clinicalNoteExport';
import {
  courseHasVideo,
  downloadNalamCompletionCertificateHtml,
  downloadNalamCourseGuideHtml,
  NalamCourse,
  NalamCourseLesson,
  parseSafeVideoSource,
  resolveNalamCoursesConfig,
} from '../lib/nalamCourses';

interface NalamCoursePortalProps {
  lang: Language;
  onChangeLang?: (lang: Language) => void;
  cms: ClinicCmsConfig;
  initialCourseId?: string;
  learnerDefaultName?: string;
  onBackHome: () => void;
  onBookClick: () => void;
}

type CourseDisplayMode = 'en' | 'ta' | 'both';

const PROGRESS_STORAGE_KEY = 'kn_nalam_course_progress_v1';
const BOOKMARKS_STORAGE_KEY = 'kn_nalam_course_bookmarks_v1';
const NOTES_STORAGE_KEY = 'kn_nalam_course_notes_v1';
const LAST_OPENED_STORAGE_KEY = 'kn_nalam_course_last_v1';
const STREAK_STORAGE_KEY = 'kn_nalam_course_streak_v1';
const DISPLAY_MODE_STORAGE_KEY = 'kn_nalam_course_lang_mode_v1';

interface StreakState {
  count: number;
  lastDate: string;
}

interface LastOpenedState {
  courseId: string;
  lessonId: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const PORTAL_COPY = {
  en: {
    eyebrow: 'Nalam Course Portal · Live from Clinic Admin',
    heading: 'Your Guided Physiotherapy & Video Recovery Hub',
    subheading:
      'Watch clinic-published video lessons, follow step-by-step guided timers with voice coaching, save your favorite courses, keep recovery notes, and earn completion certificates.',
    backHome: 'Back to Clinic Home',
    allCoursesBack: 'All Nalam Courses',
    clinicHome: 'Clinic Home',
    coursesStat: 'Courses',
    completedStat: 'Completed',
    savedStat: 'Saved',
    streakStat: 'Streak',
    continueTitle: 'Continue Learning',
    lastLesson: 'Last lesson:',
    resumeBtn: 'Resume Course',
    tabAll: 'All',
    tabVideo: 'Video',
    tabSaved: 'Saved',
    tabInProgress: 'In Progress',
    tabCompleted: 'Completed',
    allCategories: 'All Categories',
    allLevels: 'All Levels',
    searchPlaceholder: 'Search courses or exercises...',
    noMatch: 'No courses found for this filter.',
    clearFilters: 'Clear all filters',
    lessons: 'lessons',
    weeks: 'wks',
    progress: 'Progress',
    startCourse: 'Start Course',
    continueCourse: 'Continue Course',
    reviewCourse: 'Review Course',
    videoBadge: 'Video Course',
    savedBtn: 'Saved',
    saveBtn: 'Save Course',
    guideBtn: 'Guide',
    askPhysio: 'Ask Physio',
    yourProgress: 'Your Progress',
    ofLessonsCompleted: (done: number, total: number) => `${done} of ${total} lessons completed`,
    certTitle: 'Congratulations! You completed this Nalam Course.',
    certSub: 'Enter your name below to download your printable completion certificate.',
    certPlaceholder: 'Your full name',
    certBtn: 'Certificate',
    focusLesson: 'Lesson & Steps',
    focusOverview: 'Overview & Safety',
    focusQuiz: 'Self-Check Quiz',
    focusNotes: 'My Notes',
    lessonOf: (i: number, t: number) => `Lesson ${i} of ${t}`,
    markComplete: 'Mark Complete',
    completed: 'Completed',
    equipment: 'Equipment',
    timerHeader: 'Guided Step Timer & Voice Coach',
    startGuided: 'Start Guided Exercise',
    pause: 'Pause',
    playNarration: 'Play Full Narration',
    stepOf: (i: number, t: number) => `Step ${i} of ${t}`,
    stepsHeading: 'Step-by-Step Instructions',
    coachingNarration: 'Coaching Narration',
    listen: 'Listen',
    stop: 'Stop',
    physioTip: 'Physio Tip',
    safetyPrecaution: 'Safety Precaution',
    prevLesson: 'Previous Lesson',
    nextLesson: 'Next Lesson',
    targetFocus: 'Target Focus',
    instructor: 'Instructor',
    outcomesHeading: 'What You Will Achieve',
    precautionsHeading: 'Safety Precautions & When to Pause',
    noQuiz: 'No self-check quiz has been added to this course yet.',
    checkAnswers: 'Check My Answers',
    retryQuiz: 'Retry Quiz',
    scoreLabel: 'Score',
    notesHeading: 'Personal Recovery Notes',
    autoSaved: 'Auto-saved on device',
    notesPlaceholder:
      'Write your pain level, reps completed, questions for your physiotherapist, or reminders...',
    curriculum: 'Course Curriculum',
    bookSession: 'Book 1-on-1 Guided Session',
    pausedTitle: 'Nalam Course is currently paused',
    pausedSub: 'Please check back soon or book a guided physiotherapy session with our clinic team.',
  },
  ta: {
    eyebrow: 'நலம் கோர்ஸ் தளம் · கிளினிக் நிர்வாகி நேரடி இணைப்பு',
    heading: 'உங்கள் வழிகாட்டப்பட்ட பிசியோதெரபி & வீடியோ மீட்பு மையம்',
    subheading:
      'கிளினிக் வெளியிட்ட வீடியோ பாடங்களைப் பார்க்கவும், குரல் வழிகாட்டியுடன் கூடிய டைமரில் பயிற்சி செய்யவும், குறிப்புகளைச் சேமிக்கவும், நிறைவுச் சான்றிதழ் பெறவும்.',
    backHome: 'முகப்புக்குத் திரும்பு',
    allCoursesBack: 'அனைத்து நலம் கோர்ஸ்கள்',
    clinicHome: 'கிளினிக் முகப்பு',
    coursesStat: 'கோர்ஸ்கள்',
    completedStat: 'முடிந்தது',
    savedStat: 'சேமித்தது',
    streakStat: 'தொடர்ச்சி',
    continueTitle: 'தொடர்ந்து கற்றுக்கொள்ளுங்கள்',
    lastLesson: 'கடைசி பாடம்:',
    resumeBtn: 'மீண்டும் தொடங்கு',
    tabAll: 'அனைத்தும்',
    tabVideo: 'வீடியோ',
    tabSaved: 'சேமித்தது',
    tabInProgress: 'நடைபெறுகிறது',
    tabCompleted: 'முடிந்தது',
    allCategories: 'அனைத்து வகைகள்',
    allLevels: 'அனைத்து நிலைகள்',
    searchPlaceholder: 'கோர்ஸ் அல்லது பயிற்சியைத் தேடு...',
    noMatch: 'இந்த வடிப்பானுக்குப் பொருந்தும் கோர்ஸ் இல்லை.',
    clearFilters: 'வடிப்பான்களை நீக்கு',
    lessons: 'பாடங்கள்',
    weeks: 'வாரங்கள்',
    progress: 'முன்னேற்றம்',
    startCourse: 'கோர்ஸைத் தொடங்கு',
    continueCourse: 'தொடர்ந்து பார்',
    reviewCourse: 'மீண்டும் பார்',
    videoBadge: 'வீடியோ கோர்ஸ்',
    savedBtn: 'சேமிக்கப்பட்டது',
    saveBtn: 'சேமி',
    guideBtn: 'வழிகாட்டி',
    askPhysio: 'மருத்துவரிடம் கேள்',
    yourProgress: 'உங்கள் முன்னேற்றம்',
    ofLessonsCompleted: (done: number, total: number) => `${total}-ல் ${done} பாடங்கள் முடிந்தன`,
    certTitle: 'வாழ்த்துக்கள்! இந்த நலம் கோர்ஸை வெற்றிகரமாக முடித்துள்ளீர்கள்.',
    certSub: 'உங்கள் நிறைவுச் சான்றிதழைப் பதிவிறக்க கீழே உங்கள் பெயரை உள்ளிடவும்.',
    certPlaceholder: 'உங்கள் முழு பெயர்',
    certBtn: 'சான்றிதழ்',
    focusLesson: 'பாடம் & செய்முறை',
    focusOverview: 'விவரம் & பாதுகாப்பு',
    focusQuiz: 'வினாடி வினா',
    focusNotes: 'என் குறிப்புகள்',
    lessonOf: (i: number, t: number) => `பாடம் ${i} / ${t}`,
    markComplete: 'முடித்ததாக குறி',
    completed: 'முடிந்தது',
    equipment: 'உபகரணங்கள்',
    timerHeader: 'டைமர் & குரல் வழிகாட்டி',
    startGuided: 'பயிற்சியைத் தொடங்கு',
    pause: 'இடைநிறுத்து',
    playNarration: 'முழு குரல் வழிகாட்டி',
    stepOf: (i: number, t: number) => `படி ${i} / ${t}`,
    stepsHeading: 'படிப்படியான செய்முறை',
    coachingNarration: 'குரல் வழிகாட்டி உரை',
    listen: 'கேள்',
    stop: 'நிறுத்து',
    physioTip: 'மருத்துவர் குறிப்பு',
    safetyPrecaution: 'பாதுகாப்பு எச்சரிக்கை',
    prevLesson: 'முந்தைய பாடம்',
    nextLesson: 'அடுத்த பாடம்',
    targetFocus: 'முக்கிய கவனம்',
    instructor: 'பயிற்சியாளர்',
    outcomesHeading: 'நீங்கள் பெறும் பலன்கள்',
    precautionsHeading: 'பாதுகாப்பு எச்சரிக்கைகள் & நிறுத்த வேண்டிய நேரம்',
    noQuiz: 'இந்த கோர்ஸில் இன்னும் வினாடி வினா சேர்க்கப்படவில்லை.',
    checkAnswers: 'பதில்களைச் சரிபார்',
    retryQuiz: 'மீண்டும் முயற்சி செய்',
    scoreLabel: 'மதிப்பெண்',
    notesHeading: 'தனிப்பட்ட மீட்பு குறிப்புகள்',
    autoSaved: 'சாதனத்தில் தானாகச் சேமிக்கப்பட்டது',
    notesPlaceholder:
      'உங்கள் வலி அளவு, செய்த பயிற்சிகள், மருத்துவரிடம் கேட்க வேண்டிய கேள்விகளை இங்கே எழுதவும்...',
    curriculum: 'பாடத்திட்டம்',
    bookSession: 'நேரடி சிகிச்சை முன்பதிவு',
    pausedTitle: 'நலம் கோர்ஸ் தற்போது இடைநிறுத்தப்பட்டுள்ளது',
    pausedSub: 'விரைவில் மீண்டும் பார்க்கவும் அல்லது எங்கள் கிளினிக் குழுவிடம் நேரடி சிகிச்சை முன்பதிவு செய்யவும்.',
  },
};

function SafePortalVideo({ url, title }: { url?: string; title?: string }) {
  const source = parseSafeVideoSource(url);
  if (!source) return null;

  if (source.kind === 'embed') {
    return (
      <div className="rounded-2xl overflow-hidden border border-[#E5DDF5] bg-black aspect-video w-full shadow-sm">
        <iframe
          src={source.url}
          title={title || 'Course video'}
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }
  if (source.kind === 'direct') {
    return (
      <div className="rounded-2xl overflow-hidden border border-[#E5DDF5] bg-black aspect-video w-full shadow-sm">
        <video src={source.url} controls playsInline preload="metadata" className="w-full h-full" />
      </div>
    );
  }
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F3EEFC] text-[#5B21B6] text-xs font-semibold hover:bg-[#E5DDF5]"
    >
      <ExternalLink className="w-4 h-4" />
      Watch Video Guide / வீடியோ பார்
    </a>
  );
}

function BilingualText({
  text,
  mode,
  primaryClass = '',
  secondaryClass = 'text-[#5B21B6]/90 text-[0.9em] font-medium mt-0.5 block',
}: {
  text: { en: string; ta?: string; hi?: string };
  mode: CourseDisplayMode;
  primaryClass?: string;
  secondaryClass?: string;
}) {
  const en = text.en || '';
  const ta = text.ta || '';
  if (mode === 'ta') {
    return <span className={primaryClass}>{ta || en}</span>;
  }
  if (mode === 'both') {
    return (
      <>
        <span className={primaryClass}>{en}</span>
        {ta && ta !== en && <span className={secondaryClass}>{ta}</span>}
      </>
    );
  }
  return <span className={primaryClass}>{en}</span>;
}

function LessonTimerCoach({
  lesson,
  mode,
  copy,
}: {
  lesson: NalamCourseLesson;
  mode: CourseDisplayMode;
  copy: (typeof PORTAL_COPY)['en'];
}) {
  const steps = (lesson.steps || []).filter((s) => s && s.trim());
  const [stepIdx, setStepIdx] = useState(0);
  const [stepDuration, setStepDuration] = useState(30);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [running, setRunning] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);

  useEffect(() => {
    setStepIdx(0);
    setSecondsLeft(stepDuration);
    setRunning(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [lesson.id, stepDuration]);

  const speak = (text: string) => {
    if (!voiceOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.94;
    utter.lang = mode === 'ta' ? 'ta-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!running || steps.length === 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (stepIdx < steps.length - 1) {
            const next = stepIdx + 1;
            setStepIdx(next);
            speak(mode === 'ta' ? `படி ${next + 1}. ${steps[next]}` : `Step ${next + 1}. ${steps[next]}`);
            return stepDuration;
          }
          setRunning(false);
          speak(mode === 'ta' ? 'அனைத்து படிகளும் முடிந்தன. நன்று!' : 'All steps completed. Great job!');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, stepIdx, stepDuration, voiceOn, steps.length, mode]);

  if (steps.length === 0) return null;

  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#23084E] via-[#34106B] to-[#4C1D95] text-white p-4 sm:p-5 space-y-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-violet-200">
          <Timer className="w-4 h-4" />
          {copy.timerHeader}
        </span>
        <div className="flex items-center gap-2">
          <select
            value={stepDuration}
            onChange={(e) => {
              const v = Number(e.target.value) || 30;
              setStepDuration(v);
              if (!running) setSecondsLeft(v);
            }}
            className="bg-white/10 border border-white/20 rounded-lg px-2 py-1 text-xs font-mono text-white"
            aria-label="Seconds per step"
          >
            <option value={15} className="text-[#23084E]">15s</option>
            <option value={30} className="text-[#23084E]">30s</option>
            <option value={45} className="text-[#23084E]">45s</option>
            <option value={60} className="text-[#23084E]">60s</option>
          </select>
          <button
            type="button"
            onClick={() => {
              const next = !voiceOn;
              setVoiceOn(next);
              if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
            }}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
            title={voiceOn ? 'Mute voice coach' : 'Enable voice coach'}
          >
            {voiceOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center font-mono text-2xl font-extrabold shrink-0">
          {secondsLeft}s
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-mono text-violet-200 uppercase">
            {copy.stepOf(stepIdx + 1, steps.length)}
          </div>
          <p className="text-sm sm:text-base font-semibold leading-snug mt-0.5">{steps[stepIdx]}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (running) {
                setRunning(false);
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              } else {
                if (secondsLeft === 0) setSecondsLeft(stepDuration);
                setRunning(true);
                speak(mode === 'ta' ? `படி ${stepIdx + 1}. ${steps[stepIdx]}` : `Step ${stepIdx + 1}. ${steps[stepIdx]}`);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold"
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {running ? copy.pause : copy.startGuided}
          </button>
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => {
              const prev = Math.max(0, stepIdx - 1);
              setStepIdx(prev);
              setSecondsLeft(stepDuration);
              if (running) speak(steps[prev]);
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40"
            title="Previous step"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={stepIdx >= steps.length - 1}
            onClick={() => {
              const next = Math.min(steps.length - 1, stepIdx + 1);
              setStepIdx(next);
              setSecondsLeft(stepDuration);
              if (running) speak(steps[next]);
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40"
            title="Next step"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setStepIdx(0);
              setSecondsLeft(stepDuration);
              if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
            title="Reset"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {lesson.voiceoverScript && (
          <button
            type="button"
            onClick={() => speak(lesson.voiceoverScript || '')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
          >
            <Volume2 className="w-3.5 h-3.5" />
            {copy.playNarration}
          </button>
        )}
      </div>
    </div>
  );
}

type FilterTab = 'all' | 'video' | 'saved' | 'in_progress' | 'completed';
type FocusTab = 'lesson' | 'overview' | 'quiz' | 'notes';

function LanguageModeSwitch({
  mode,
  onSelect,
  dark = false,
}: {
  mode: CourseDisplayMode;
  onSelect: (m: CourseDisplayMode) => void;
  dark?: boolean;
}) {
  const options: Array<{ id: CourseDisplayMode; label: string }> = [
    { id: 'en', label: 'English' },
    { id: 'ta', label: 'தமிழ்' },
    { id: 'both', label: 'EN + த' },
  ];
  return (
    <div
      role="group"
      aria-label="Course Language"
      className={`inline-flex items-center p-1 rounded-xl border ${
        dark
          ? 'bg-white/10 border-white/20'
          : 'bg-[#F3EEFC] border-[#E5DDF5]'
      }`}
    >
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onSelect(opt.id)}
          aria-pressed={mode === opt.id}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
            mode === opt.id
              ? dark
                ? 'bg-white text-[#23084E]'
                : 'bg-[#5B21B6] text-white'
              : dark
                ? 'text-violet-100 hover:bg-white/10'
                : 'text-[#4D3F68] hover:text-[#23084E]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function NalamCoursePortal({
  lang,
  onChangeLang,
  cms,
  initialCourseId = '',
  learnerDefaultName = '',
  onBackHome,
  onBookClick,
}: NalamCoursePortalProps) {
  const { enabled, courses } = useMemo(
    () => resolveNalamCoursesConfig(cms.features),
    [cms.features]
  );
  const visibleCourses = useMemo(
    () => courses.filter((c) => c.enabled !== false),
    [courses]
  );

  const [displayMode, setDisplayMode] = useState<CourseDisplayMode>(() => {
    const saved = readJson<string>(DISPLAY_MODE_STORAGE_KEY, '');
    if (saved === 'en' || saved === 'ta' || saved === 'both') return saved;
    return lang === 'ta' ? 'ta' : 'both';
  });

  useEffect(() => {
    if (lang === 'ta' && displayMode === 'en') setDisplayMode('ta');
  }, [lang, displayMode]);

  const handleSelectMode = (m: CourseDisplayMode) => {
    setDisplayMode(m);
    try {
      window.localStorage.setItem(DISPLAY_MODE_STORAGE_KEY, JSON.stringify(m));
    } catch {
      // Ignore quota errors
    }
    if (onChangeLang && (m === 'en' || m === 'ta')) {
      onChangeLang(m);
    }
  };

  const copy = displayMode === 'ta' ? PORTAL_COPY.ta : PORTAL_COPY.en;

  const [completedMap, setCompletedMap] = useState<Record<string, boolean>>(() =>
    readJson(PROGRESS_STORAGE_KEY, {})
  );
  const [bookmarks, setBookmarks] = useState<Record<string, boolean>>(() =>
    readJson(BOOKMARKS_STORAGE_KEY, {})
  );
  const [notesMap, setNotesMap] = useState<Record<string, string>>(() =>
    readJson(NOTES_STORAGE_KEY, {})
  );
  const [lastOpened, setLastOpened] = useState<LastOpenedState | null>(() =>
    readJson(LAST_OPENED_STORAGE_KEY, null)
  );
  const [streak, setStreak] = useState<StreakState>(() =>
    readJson(STREAK_STORAGE_KEY, { count: 0, lastDate: '' })
  );

  const [activeCourseId, setActiveCourseId] = useState<string>(initialCourseId);
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [focusTab, setFocusTab] = useState<FocusTab>('lesson');

  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [levelFilter, setLevelFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [speakingKey, setSpeakingKey] = useState<string>('');
  const [certificateName, setCertificateName] = useState<string>(learnerDefaultName || '');

  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialCourseId && visibleCourses.some((c) => c.id === initialCourseId)) {
      setActiveCourseId(initialCourseId);
    }
  }, [initialCourseId, visibleCourses]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(completedMap));
    } catch {
      // Ignore quota errors
    }
  }, [completedMap]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // Ignore quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notesMap));
    } catch {
      // Ignore quota errors
    }
  }, [notesMap]);

  const activeCourse = useMemo(
    () => visibleCourses.find((c) => c.id === activeCourseId) || null,
    [visibleCourses, activeCourseId]
  );

  useEffect(() => {
    if (!activeCourse) return;
    if (!activeLessonId || !activeCourse.lessons.some((l) => l.id === activeLessonId)) {
      const nextLesson =
        activeCourse.lessons.find((l) => !completedMap[`${activeCourse.id}:${l.id}`]) ||
        activeCourse.lessons[0];
      if (nextLesson) {
        setActiveLessonId(nextLesson.id);
      }
    }
  }, [activeCourse, activeLessonId, completedMap]);

  useEffect(() => {
    if (!activeCourse || !activeLessonId) return;
    const state: LastOpenedState = { courseId: activeCourse.id, lessonId: activeLessonId };
    setLastOpened(state);
    try {
      window.localStorage.setItem(LAST_OPENED_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [activeCourse, activeLessonId]);

  const getCourseProgress = (course: NalamCourse) => {
    const total = course.lessons.length;
    if (total === 0) return { done: 0, total: 0, pct: 0 };
    const done = course.lessons.filter((l) => completedMap[`${course.id}:${l.id}`]).length;
    return { done, total, pct: Math.round((done / total) * 100) };
  };

  const bumpStreak = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (streak.lastDate === today) return;
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const next: StreakState = {
      count: streak.lastDate === yesterday ? streak.count + 1 : 1,
      lastDate: today,
    };
    setStreak(next);
    try {
      window.localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const toggleLessonDone = (courseId: string, lessonId: string) => {
    const key = `${courseId}:${lessonId}`;
    setCompletedMap((prev) => {
      const nextVal = !prev[key];
      if (nextVal) bumpStreak();
      return { ...prev, [key]: nextVal };
    });
  };

  const toggleBookmark = (courseId: string) => {
    setBookmarks((prev) => ({ ...prev, [courseId]: !prev[courseId] }));
  };

  const toggleSpeak = (key: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingKey === key) {
      window.speechSynthesis.cancel();
      setSpeakingKey('');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.94;
    utter.lang = displayMode === 'ta' ? 'ta-IN' : 'en-IN';
    utter.onend = () => setSpeakingKey('');
    utter.onerror = () => setSpeakingKey('');
    setSpeakingKey(key);
    window.speechSynthesis.speak(utter);
  };

  const waDigits = normalizeIndianWhatsAppDigits(cms.clinicProfile.phoneValue);
  const categories = Array.from(new Set(visibleCourses.map((c) => c.category)));

  const totalLessonsAll = visibleCourses.reduce((acc, c) => acc + c.lessons.length, 0);
  const completedLessonsAll = visibleCourses.reduce(
    (acc, c) => acc + c.lessons.filter((l) => completedMap[`${c.id}:${l.id}`]).length,
    0
  );
  const overallPct = totalLessonsAll > 0 ? Math.round((completedLessonsAll / totalLessonsAll) * 100) : 0;
  const savedCount = visibleCourses.filter((c) => bookmarks[c.id]).length;
  const videoCoursesCount = visibleCourses.filter((c) => courseHasVideo(c)).length;

  const filteredCourses = visibleCourses.filter((c) => {
    const prog = getCourseProgress(c);
    if (filterTab === 'video' && !courseHasVideo(c)) return false;
    if (filterTab === 'saved' && !bookmarks[c.id]) return false;
    if (filterTab === 'in_progress' && !(prog.done > 0 && prog.done < prog.total)) return false;
    if (filterTab === 'completed' && !(prog.total > 0 && prog.done === prog.total)) return false;
    if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
    if (levelFilter !== 'ALL' && c.level !== levelFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const hay = [
      c.title.en,
      c.title.ta,
      c.title.hi,
      c.subtitle.en,
      c.subtitle.ta,
      c.category,
      c.targetCondition || '',
      c.instructorName || '',
      ...c.lessons.map((l) => `${l.title.en} ${l.title.ta || ''}`),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const resumeCourse = lastOpened
    ? visibleCourses.find((c) => c.id === lastOpened.courseId) || null
    : null;
  const resumeLesson = resumeCourse
    ? resumeCourse.lessons.find((l) => l.id === lastOpened?.lessonId) || resumeCourse.lessons[0]
    : null;

  if (!enabled) {
    return (
      <section className="max-w-[1000px] mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center space-y-4">
        <GraduationCap className="w-10 h-10 text-[#5B21B6] mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#23084E]">{copy.pausedTitle}</h1>
        <p className="text-sm text-[#4D3F68]">{copy.pausedSub}</p>
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5B21B6] text-white text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          {copy.backHome}
        </button>
      </section>
    );
  }

  // FOCUS COURSE PLAYER VIEW
  if (activeCourse) {
    const progress = getCourseProgress(activeCourse);
    const currentIdx = Math.max(
      0,
      activeCourse.lessons.findIndex((l) => l.id === activeLessonId)
    );
    const activeLesson = activeCourse.lessons[currentIdx] || null;
    const lessonKey = activeLesson ? `${activeCourse.id}:${activeLesson.id}` : '';
    const lessonDone = lessonKey ? Boolean(completedMap[lessonKey]) : false;
    const saved = Boolean(bookmarks[activeCourse.id]);
    const videoUrl = activeLesson?.videoUrl || activeCourse.coverVideoUrl;
    const quizItems = activeCourse.quiz || [];
    const isQuizSubmitted = Boolean(quizSubmitted[activeCourse.id]);
    const quizScore = quizItems.reduce((acc, q) => {
      return acc + (quizSelections[`${activeCourse.id}:${q.id}`] === q.correctIndex ? 1 : 0);
    }, 0);
    const waText = encodeURIComponent(
      `Hello ${cms.clinicProfile.brandName.en}, I have a question about the Nalam Course *${activeCourse.title.en}*${activeLesson ? ` (Lesson ${currentIdx + 1}: ${activeLesson.title.en})` : ''}.`
    );
    const waUrl = waDigits
      ? `https://wa.me/${waDigits}?text=${waText}`
      : `https://wa.me/?text=${waText}`;

    return (
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveCourseId('')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {copy.allCoursesBack}
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="text-xs font-semibold text-[#4D3F68] hover:text-[#5B21B6] px-2"
            >
              {copy.clinicHome}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LanguageModeSwitch mode={displayMode} onSelect={handleSelectMode} />
            <button
              type="button"
              onClick={() => toggleBookmark(activeCourse.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                saved
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-[#E5DDF5] text-[#23084E] hover:border-[#5B21B6]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${saved ? 'fill-amber-500 text-amber-500' : ''}`} />
              {saved ? copy.savedBtn : copy.saveBtn}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadNalamCourseGuideHtml(
                  activeCourse,
                  cms.clinicProfile.brandName.en,
                  displayMode
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
            >
              <Download className="w-3.5 h-3.5" />
              {copy.guideBtn}
            </button>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {copy.askPhysio}
            </a>
          </div>
        </div>

        {/* Course Banner */}
        <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6]">
                {activeCourse.category}
              </span>
              {courseHasVideo(activeCourse) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#23084E] text-white">
                  <Video className="w-3 h-3" />
                  {copy.videoBadge}
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                {activeCourse.level}
              </span>
              <span className="font-mono text-[#4D3F68]">
                {activeCourse.weeks} {copy.weeks}
              </span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#23084E]">
              <BilingualText
                text={activeCourse.title}
                mode={displayMode}
                secondaryClass="block text-base sm:text-lg font-semibold text-[#5B21B6] mt-0.5"
              />
            </h1>
            <p className="text-xs sm:text-sm text-[#4D3F68]">
              <BilingualText
                text={activeCourse.subtitle}
                mode={displayMode}
                secondaryClass="block text-xs text-[#6B5A8E] mt-1"
              />
            </p>
          </div>
          <div className="w-full lg:w-64 shrink-0 bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-[#23084E]">{copy.yourProgress}</span>
              <span className="font-mono text-[#5B21B6]">{progress.pct}%</span>
            </div>
            <div className="h-2.5 bg-white rounded-full border border-[#E5DDF5] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#5B21B6] to-emerald-500 transition-all duration-300"
                style={{ width: `${progress.pct}%` }}
              />
            </div>
            <div className="text-[11px] text-[#4D3F68]">
              {copy.ofLessonsCompleted(progress.done, progress.total)}
            </div>
          </div>
        </div>

        {/* Completion Certificate Card when 100% */}
        {progress.total > 0 && progress.pct === 100 && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Award className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-display font-bold text-emerald-900 text-sm sm:text-base">
                  {copy.certTitle}
                </div>
                <p className="text-xs text-emerald-800">{copy.certSub}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={certificateName}
                onChange={(e) => setCertificateName(e.target.value)}
                placeholder={copy.certPlaceholder}
                className="px-3 py-2 rounded-xl bg-white border border-emerald-300 text-xs text-[#23084E]"
              />
              <button
                type="button"
                onClick={() =>
                  downloadNalamCompletionCertificateHtml(
                    activeCourse,
                    certificateName || 'Valued Patient',
                    cms.clinicProfile.brandName.en,
                    displayMode
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                {copy.certBtn}
              </button>
            </div>
          </div>
        )}

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Video Stage & Focus Tabs */}
          <div className="lg:col-span-8 space-y-4">
            {videoUrl && (
              <SafePortalVideo
                url={videoUrl}
                title={activeLesson?.title.en || activeCourse.title.en}
              />
            )}

            {/* Sub-Navigation Tabs */}
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-[#E5DDF5]">
              {(
                [
                  ['lesson', copy.focusLesson, BookOpen],
                  ['overview', copy.focusOverview, Sparkles],
                  ['quiz', `${copy.focusQuiz} (${quizItems.length})`, HelpCircle],
                  ['notes', copy.focusNotes, NotebookPen],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFocusTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    focusTab === id
                      ? 'bg-[#23084E] text-white'
                      : 'text-[#4D3F68] hover:text-[#23084E]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {focusTab === 'lesson' && activeLesson && (
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#5B21B6]">
                      <span className="font-bold">
                        {copy.lessonOf(currentIdx + 1, activeCourse.lessons.length)}
                      </span>
                      <span>· {activeLesson.durationMin} min</span>
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#23084E]">
                      <BilingualText
                        text={activeLesson.title}
                        mode={displayMode}
                        secondaryClass="block text-sm sm:text-base font-semibold text-[#5B21B6] mt-0.5"
                      />
                    </h2>
                    <p className="text-xs sm:text-sm text-[#4D3F68]">
                      <BilingualText
                        text={activeLesson.summary}
                        mode={displayMode}
                        secondaryClass="block text-xs text-[#6B5A8E] mt-1"
                      />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleLessonDone(activeCourse.id, activeLesson.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                      lessonDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#F3EEFC] text-[#5B21B6] hover:bg-[#E5DDF5]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {lessonDone ? copy.completed : copy.markComplete}
                  </button>
                </div>

                {(activeLesson.exerciseType || activeLesson.setsReps || activeLesson.equipment) && (
                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    {activeLesson.exerciseType && (
                      <span className="px-2.5 py-1 rounded-lg bg-violet-100 text-[#5B21B6]">
                        {activeLesson.exerciseType}
                      </span>
                    )}
                    {activeLesson.setsReps && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[#23084E]">
                        {activeLesson.setsReps}
                      </span>
                    )}
                    {activeLesson.equipment && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-[#4D3F68]">
                        {copy.equipment}: {activeLesson.equipment}
                      </span>
                    )}
                  </div>
                )}

                <LessonTimerCoach lesson={activeLesson} mode={displayMode} copy={copy} />

                {(activeLesson.steps || []).filter((s) => s.trim()).length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#23084E]">
                      {copy.stepsHeading}
                    </h3>
                    <ol className="space-y-2 text-xs sm:text-sm text-[#2E2047]">
                      {(activeLesson.steps || [])
                        .filter((s) => s.trim())
                        .map((step, si) => (
                          <li
                            key={si}
                            className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]"
                          >
                            <span className="w-5 h-5 rounded-full bg-[#5B21B6] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {si + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                    </ol>
                  </div>
                )}

                {activeLesson.voiceoverScript && (
                  <div className="rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#23084E]">
                        {copy.coachingNarration}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSpeak(lessonKey, activeLesson.voiceoverScript || '')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#D5C7F2] text-[#5B21B6] text-xs font-semibold"
                      >
                        {speakingKey === lessonKey ? (
                          <>
                            <Square className="w-3 h-3" />
                            {copy.stop}
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" />
                            {copy.listen}
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-[#4D3F68] leading-relaxed">
                      {activeLesson.voiceoverScript}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeLesson.keyTip && (
                    <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 text-xs text-[#3B1278]">
                      <div className="font-bold flex items-center gap-1.5 mb-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        {copy.physioTip}
                      </div>
                      {activeLesson.keyTip}
                    </div>
                  )}
                  {activeLesson.precaution && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
                      <div className="font-bold flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {copy.safetyPrecaution}
                      </div>
                      {activeLesson.precaution}
                    </div>
                  )}
                </div>

                {/* Prev / Next Navigation */}
                <div className="flex items-center justify-between pt-3 border-t border-[#E5DDF5]">
                  <button
                    type="button"
                    disabled={currentIdx <= 0}
                    onClick={() => setActiveLessonId(activeCourse.lessons[currentIdx - 1].id)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E] disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    {copy.prevLesson}
                  </button>
                  <button
                    type="button"
                    disabled={currentIdx >= activeCourse.lessons.length - 1}
                    onClick={() => setActiveLessonId(activeCourse.lessons[currentIdx + 1].id)}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    {copy.nextLesson}
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {focusTab === 'overview' && (
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-5 text-xs sm:text-sm text-[#4D3F68]">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                    <div className="text-[11px] font-bold uppercase text-[#5B21B6]">
                      {copy.targetFocus}
                    </div>
                    <div className="font-semibold text-[#23084E] mt-1">
                      {activeCourse.targetCondition || activeCourse.category}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                    <div className="text-[11px] font-bold uppercase text-[#5B21B6]">
                      {copy.instructor}
                    </div>
                    <div className="font-semibold text-[#23084E] mt-1">
                      {activeCourse.instructorName || cms.clinicProfile.specialistName.en}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                    <div className="text-[11px] font-bold uppercase text-[#5B21B6]">
                      {copy.equipment}
                    </div>
                    <div className="font-semibold text-[#23084E] mt-1">
                      {activeCourse.equipmentNeeded || 'None / Minimal'}
                    </div>
                  </div>
                </div>

                {activeCourse.outcomes.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-display text-sm font-bold text-[#23084E]">
                      {copy.outcomesHeading}
                    </h3>
                    <ul className="space-y-1.5">
                      {activeCourse.outcomes.map((o, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{o}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeCourse.precautions && activeCourse.precautions.length > 0 && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-4 space-y-2 text-red-900">
                    <div className="inline-flex items-center gap-1.5 font-bold text-red-800 text-xs uppercase tracking-wider">
                      <AlertTriangle className="w-4 h-4" />
                      {copy.precautionsHeading}
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-xs">
                      {activeCourse.precautions.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {focusTab === 'quiz' && (
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-4">
                {quizItems.length === 0 ? (
                  <p className="text-xs text-[#4D3F68] text-center py-6">{copy.noQuiz}</p>
                ) : (
                  <>
                    {quizItems.map((qItem, qi) => {
                      const pickKey = `${activeCourse.id}:${qItem.id}`;
                      const picked = quizSelections[pickKey];
                      return (
                        <div
                          key={qItem.id}
                          className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2.5 text-xs sm:text-sm"
                        >
                          <div className="font-bold text-[#23084E]">
                            Q{qi + 1}. {qItem.question}
                          </div>
                          <div className="space-y-1.5">
                            {qItem.options.map((opt, oi) => {
                              const isCorrect = oi === qItem.correctIndex;
                              const isPicked = picked === oi;
                              let cls = 'bg-white border-[#E5DDF5] text-[#23084E] hover:border-[#5B21B6]';
                              if (isQuizSubmitted) {
                                if (isCorrect) {
                                  cls = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold';
                                } else if (isPicked && !isCorrect) {
                                  cls = 'bg-red-50 border-red-300 text-red-800';
                                }
                              } else if (isPicked) {
                                cls = 'bg-[#F3EEFC] border-[#5B21B6] text-[#23084E] font-semibold';
                              }
                              return (
                                <label
                                  key={oi}
                                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border cursor-pointer ${cls}`}
                                >
                                  <input
                                    type="radio"
                                    name={pickKey}
                                    checked={isPicked}
                                    disabled={isQuizSubmitted}
                                    onChange={() =>
                                      setQuizSelections((prev) => ({ ...prev, [pickKey]: oi }))
                                    }
                                    className="accent-[#5B21B6]"
                                  />
                                  <span>{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                          {isQuizSubmitted && qItem.explanation && (
                            <p className="text-xs text-[#4D3F68] bg-white px-3 py-2 rounded-lg border border-[#E5DDF5]">
                              {qItem.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    <div className="flex items-center justify-between gap-3">
                      {isQuizSubmitted ? (
                        <>
                          <span className="text-sm font-bold text-emerald-800">
                            {copy.scoreLabel}: {quizScore} / {quizItems.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setQuizSubmitted((prev) => ({ ...prev, [activeCourse.id]: false }));
                              setQuizSelections((prev) => {
                                const copySel = { ...prev };
                                for (const item of quizItems) {
                                  delete copySel[`${activeCourse.id}:${item.id}`];
                                }
                                return copySel;
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#D5C7F2] text-[#23084E] text-xs font-semibold"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {copy.retryQuiz}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setQuizSubmitted((prev) => ({ ...prev, [activeCourse.id]: true }))
                          }
                          className="px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                        >
                          {copy.checkAnswers}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {focusTab === 'notes' && activeLesson && (
              <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#23084E]">
                    {copy.notesHeading} —{' '}
                    {displayMode === 'ta'
                      ? activeLesson.title.ta || activeLesson.title.en
                      : activeLesson.title.en}
                  </h3>
                  <span className="text-[11px] text-emerald-700 font-semibold">{copy.autoSaved}</span>
                </div>
                <textarea
                  rows={6}
                  value={notesMap[lessonKey] || ''}
                  onChange={(e) =>
                    setNotesMap((prev) => ({ ...prev, [lessonKey]: e.target.value }))
                  }
                  placeholder={copy.notesPlaceholder}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] focus:outline-none focus:border-[#5B21B6] text-xs sm:text-sm"
                />
              </div>
            )}
          </div>

          {/* Right: Curriculum Sidebar */}
          <aside className="lg:col-span-4 bg-white border border-[#E5DDF5] rounded-2xl p-4 sm:p-5 space-y-3 lg:sticky lg:top-20">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#23084E]">
                {copy.curriculum} ({activeCourse.lessons.length})
              </h3>
              <span className="text-[11px] font-mono text-[#5B21B6]">
                {activeCourse.lessons.reduce((s, l) => s + (l.durationMin || 0), 0)} min
              </span>
            </div>
            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
              {activeCourse.lessons.map((lesson, idx) => {
                const selected = lesson.id === activeLesson?.id;
                const done = Boolean(completedMap[`${activeCourse.id}:${lesson.id}`]);
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => {
                      setActiveLessonId(lesson.id);
                      setFocusTab('lesson');
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors flex items-start gap-2.5 ${
                      selected
                        ? 'bg-[#F3EEFC] border-[#5B21B6]'
                        : done
                          ? 'bg-emerald-50/50 border-emerald-200 hover:border-emerald-300'
                          : 'bg-[#FAF8FF] border-[#E5DDF5] hover:border-[#C4B5FD]'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        done ? 'text-emerald-600' : 'text-[#C4B5FD]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#23084E] leading-snug">
                        {idx + 1}.{' '}
                        <BilingualText
                          text={lesson.title}
                          mode={displayMode}
                          secondaryClass="block text-[11px] font-medium text-[#5B21B6] mt-0.5"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#4D3F68] mt-1 font-mono">
                        <span>{lesson.durationMin} min</span>
                        {lesson.videoUrl && (
                          <span className="inline-flex items-center gap-0.5 text-[#5B21B6] font-sans font-semibold">
                            <Video className="w-2.5 h-2.5" />
                            {copy.tabVideo}
                          </span>
                        )}
                        {lesson.exerciseType && (
                          <span className="font-sans">{lesson.exerciseType}</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onBookClick}
              className="w-full py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
            >
              {copy.bookSession}
            </button>
          </aside>
        </div>
      </section>
    );
  }

  // COURSE CATALOG / LEARNING HUB VIEW
  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#23084E] via-[#3B1278] to-[#5B21B6] text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-200 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {copy.backHome}
            </button>
            <LanguageModeSwitch mode={displayMode} onSelect={handleSelectMode} dark />
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-200">
            <GraduationCap className="w-4 h-4" />
            <span>{copy.eyebrow}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight">
            {copy.heading}
          </h1>
          <p className="text-xs sm:text-sm text-violet-100 leading-relaxed">
            {copy.subheading}
          </p>
        </div>

        {/* Mini Stats */}
        <div className="grid grid-cols-2 gap-2.5 shrink-0 w-full lg:w-72">
          <div className="rounded-2xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10px] uppercase tracking-wider text-violet-200 font-semibold">
              {copy.coursesStat}
            </div>
            <div className="font-mono text-2xl font-extrabold">{visibleCourses.length}</div>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10px] uppercase tracking-wider text-violet-200 font-semibold">
              {copy.completedStat}
            </div>
            <div className="font-mono text-2xl font-extrabold">{overallPct}%</div>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10px] uppercase tracking-wider text-violet-200 font-semibold">
              {copy.savedStat}
            </div>
            <div className="font-mono text-2xl font-extrabold">{savedCount}</div>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 p-3">
            <div className="text-[10px] uppercase tracking-wider text-violet-200 font-semibold inline-flex items-center gap-1">
              <Flame className="w-3 h-3 text-amber-300" />
              {copy.streakStat}
            </div>
            <div className="font-mono text-2xl font-extrabold">{streak.count}d</div>
          </div>
        </div>
      </div>

      {/* Continue Learning Card */}
      {resumeCourse && resumeLesson && (
        <div className="bg-white border border-[#D5C7F2] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5B21B6]">
              {copy.continueTitle}
            </div>
            <div className="font-display text-base font-bold text-[#23084E]">
              <BilingualText text={resumeCourse.title} mode={displayMode} />
            </div>
            <div className="text-xs text-[#4D3F68]">
              {copy.lastLesson}{' '}
              <strong>
                {displayMode === 'ta'
                  ? resumeLesson.title.ta || resumeLesson.title.en
                  : resumeLesson.title.en}
              </strong>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveCourseId(resumeCourse.id);
              setActiveLessonId(resumeLesson.id);
              setFocusTab('lesson');
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {copy.resumeBtn}
          </button>
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `${copy.tabAll} (${visibleCourses.length})`],
                ['video', `${copy.tabVideo} (${videoCoursesCount})`],
                ['saved', `${copy.tabSaved} (${savedCount})`],
                ['in_progress', copy.tabInProgress],
                ['completed', copy.tabCompleted],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterTab(id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                  filterTab === id
                    ? 'bg-[#23084E] text-white border-[#23084E]'
                    : 'bg-white text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
            >
              <option value="ALL">{copy.allCategories}</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] text-xs font-semibold text-[#23084E]"
            >
              <option value="ALL">{copy.allLevels}</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Guided Rehab">Guided Rehab</option>
            </select>
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-[#6B5A8E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={copy.searchPlaceholder}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E5DDF5] focus:outline-none focus:border-[#5B21B6] text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Course Grid */}
      {filteredCourses.length === 0 ? (
        <div className="bg-white border border-dashed border-[#D5C7F2] rounded-2xl p-12 text-center space-y-2 text-sm text-[#4D3F68]">
          <p className="font-semibold text-[#23084E]">{copy.noMatch}</p>
          <button
            type="button"
            onClick={() => {
              setFilterTab('all');
              setCategoryFilter('ALL');
              setLevelFilter('ALL');
              setSearchQuery('');
            }}
            className="text-xs font-semibold text-[#5B21B6] hover:underline"
          >
            {copy.clearFilters}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCourses.map((course) => {
            const prog = getCourseProgress(course);
            const saved = Boolean(bookmarks[course.id]);
            const isVideo = courseHasVideo(course);
            const totalMin = course.lessons.reduce((s, l) => s + (l.durationMin || 0), 0);

            return (
              <article
                key={course.id}
                className="bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden shadow-xs hover:border-[#5B21B6]/50 transition-all flex flex-col"
              >
                <div className="p-5 space-y-3 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                      <span className="px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6]">
                        {course.category}
                      </span>
                      {isVideo && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#23084E] text-white">
                          <Video className="w-2.5 h-2.5" />
                          {copy.tabVideo}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                        {course.level}
                      </span>
                      {course.title.ta?.trim() && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-50 text-[#5B21B6]">
                          EN / தமிழ்
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleBookmark(course.id)}
                      className="p-1.5 rounded-lg hover:bg-[#FAF8FF]"
                      title={saved ? copy.savedBtn : copy.saveBtn}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${
                          saved ? 'fill-amber-500 text-amber-500' : 'text-[#8C7AB0]'
                        }`}
                      />
                    </button>
                  </div>

                  <h2 className="font-display text-lg font-bold text-[#23084E] leading-snug">
                    <BilingualText
                      text={course.title}
                      mode={displayMode}
                      secondaryClass="block text-sm font-semibold text-[#5B21B6] mt-0.5"
                    />
                  </h2>
                  <p className="text-xs text-[#4D3F68] line-clamp-3 leading-relaxed">
                    <BilingualText
                      text={course.subtitle}
                      mode={displayMode}
                      secondaryClass="block text-[11px] text-[#6B5A8E] mt-1"
                    />
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#4D3F68] pt-1">
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-[#5B21B6]" />
                      {course.lessons.length} {copy.lessons}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#5B21B6]" />
                      {course.weeks} {copy.weeks} · {totalMin}m
                    </span>
                  </div>

                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-[#4D3F68]">{copy.progress}</span>
                      <span className="font-mono text-[#5B21B6]">{prog.pct}%</span>
                    </div>
                    <div className="h-1.5 bg-[#FAF8FF] rounded-full border border-[#E5DDF5] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#5B21B6] to-emerald-500"
                        style={{ width: `${prog.pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-[#FAF8FF] border-t border-[#E5DDF5] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCourseId(course.id);
                      setFocusTab('lesson');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {prog.done > 0 && prog.done < prog.total
                      ? copy.continueCourse
                      : prog.pct === 100
                        ? copy.reviewCourse
                        : copy.startCourse}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadNalamCourseGuideHtml(
                        course,
                        cms.clinicProfile.brandName.en,
                        displayMode
                      )
                    }
                    title={copy.guideBtn}
                    className="p-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[#4D3F68]"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
