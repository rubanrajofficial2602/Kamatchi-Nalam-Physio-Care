import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  GraduationCap,
  HelpCircle,
  MessageCircle,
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
import {
  courseHasVideo,
  downloadNalamCourseGuideHtml,
  NalamCourse,
  NalamCourseLesson,
  parseSafeVideoSource,
  resolveNalamCoursesConfig,
} from '../lib/nalamCourses';
import { normalizeIndianWhatsAppDigits } from '../lib/clinicalNoteExport';

interface NalamCourseSectionProps {
  lang: Language;
  cms: ClinicCmsConfig;
  onBookClick: () => void;
  onOpenPortal?: (courseId?: string) => void;
}

const PROGRESS_STORAGE_KEY = 'kn_nalam_course_progress_v1';

const SECTION_LABELS: Record<
  Language,
  {
    eyebrow: string;
    heading: string;
    subheading: string;
    lessonsLabel: string;
    weeksLabel: string;
    completedLabel: string;
    markDone: string;
    completedBtn: string;
    keyTip: string;
    precautionLabel: string;
    viewLessons: string;
    hideLessons: string;
    bookGuided: string;
    askWhatsApp: string;
    allCategories: string;
    videoOnly: string;
    videoBadge: string;
    searchPlaceholder: string;
    downloadGuide: string;
    quizTitle: string;
    submitQuiz: string;
    retryQuiz: string;
    completedBanner: string;
    stepsLabel: string;
    guidedTimerLabel: string;
    noMatches: string;
  }
> = {
  en: {
    eyebrow: 'Nalam Course · Guided Video & Recovery Learning',
    heading: 'Structured physiotherapy video courses you can follow at home',
    subheading:
      'Step-by-step orthopedic, spine, knee, and post-fracture video lessons with guided timers, voice coaching, safety precautions, and self-check quizzes.',
    lessonsLabel: 'Lessons',
    weeksLabel: 'Weeks',
    completedLabel: 'Completed',
    markDone: 'Mark Complete',
    completedBtn: 'Completed',
    keyTip: 'Physio Tip',
    precautionLabel: 'Safety Precaution',
    viewLessons: 'Open Lessons & Videos',
    hideLessons: 'Hide Lessons',
    bookGuided: 'Book Guided Session',
    askWhatsApp: 'Ask on WhatsApp',
    allCategories: 'All Courses',
    videoOnly: 'Video Courses',
    videoBadge: 'Video Course',
    searchPlaceholder: 'Search courses, conditions, or exercises...',
    downloadGuide: 'Download Guide',
    quizTitle: 'Self-Check Quiz',
    submitQuiz: 'Check Answers',
    retryQuiz: 'Try Again',
    completedBanner: 'Course Completed — Great job staying consistent with your recovery!',
    stepsLabel: 'Step-by-Step Instructions',
    guidedTimerLabel: 'Guided Timer & Voice Coach',
    noMatches: 'No courses match your search or filter.',
  },
  ta: {
    eyebrow: 'நலம் கோர்ஸ் · வழிகாட்டப்பட்ட வீடியோ மீட்பு பயிற்சி',
    heading: 'வீட்டிலிருந்தே பின்பற்றக்கூடிய எலும்பு மற்றும் மூட்டு வீடியோ பாடத்திட்டங்கள்',
    subheading:
      'கழுத்து, முதுகு, முழங்கால் மற்றும் எலும்பு முறிவு மீட்புக்கான படிப்படியான வீடியோ பயிற்சிகள், டைமர், குரல் வழிகாட்டி மற்றும் பாதுகாப்பு குறிப்புகள்.',
    lessonsLabel: 'பாடங்கள்',
    weeksLabel: 'வாரங்கள்',
    completedLabel: 'முடிந்தது',
    markDone: 'முடித்ததாக குறி',
    completedBtn: 'முடிந்தது',
    keyTip: 'மருத்துவர் குறிப்பு',
    precautionLabel: 'பாதுகாப்பு எச்சரிக்கை',
    viewLessons: 'பாடங்கள் & வீடியோக்கள்',
    hideLessons: 'மறை',
    bookGuided: 'நேரடி சிகிச்சை முன்பதிவு',
    askWhatsApp: 'WhatsApp-ல் கேள்',
    allCategories: 'அனைத்து கோர்ஸ்கள்',
    videoOnly: 'வீடியோ கோர்ஸ்கள்',
    videoBadge: 'வீடியோ கோர்ஸ்',
    searchPlaceholder: 'கோர்ஸ் அல்லது பயிற்சியைத் தேடு...',
    downloadGuide: 'வழிகாட்டி பதிவிறக்கம்',
    quizTitle: 'சுய-பரிசோதனை வினாடி வினா',
    submitQuiz: 'பதில்களைச் சரிபார்',
    retryQuiz: 'மீண்டும் முயற்சி செய்',
    completedBanner: 'பாடத்திட்டம் முடிந்தது — உங்கள் மீட்புப் பயணத்திற்கு வாழ்த்துக்கள்!',
    stepsLabel: 'படிப்படியான செய்முறை',
    guidedTimerLabel: 'டைமர் & குரல் வழிகாட்டி',
    noMatches: 'உங்கள் தேடலுக்குப் பொருந்தும் கோர்ஸ் இல்லை.',
  },
  hi: {
    eyebrow: 'नलम कोर्स · निर्देशित वीडियो रिकवरी कार्यक्रम',
    heading: 'घर पर सुरक्षित रूप से फॉलो करने योग्य वीडियो फिजियोथेरेपी कोर्स',
    subheading:
      'गर्दन, कमर, घुटने और फ्रैक्चर के बाद की रिकवरी के लिए चरणबद्ध वीडियो पाठ, गाइडेड टाइमर, वॉइस कोचिंग और सुरक्षा निर्देश।',
    lessonsLabel: 'पाठ',
    weeksLabel: 'सप्ताह',
    completedLabel: 'पूर्ण',
    markDone: 'पूर्ण करें',
    completedBtn: 'पूर्ण हुआ',
    keyTip: 'फिजियो टिप',
    precautionLabel: 'सुरक्षा सावधानी',
    viewLessons: 'पाठ और वीडियो देखें',
    hideLessons: 'छुपाएं',
    bookGuided: 'गाइडेड सत्र बुक करें',
    askWhatsApp: 'WhatsApp पर पूछें',
    allCategories: 'सभी कोर्स',
    videoOnly: 'वीडियो कोर्स',
    videoBadge: 'वीडियो कोर्स',
    searchPlaceholder: 'कोर्स, दर्द या व्यायाम खोजें...',
    downloadGuide: 'गाइड डाउनलोड करें',
    quizTitle: 'स्व-जाँच क्विज़',
    submitQuiz: 'उत्तर जांचें',
    retryQuiz: 'फिर से प्रयास करें',
    completedBanner: 'कोर्स पूर्ण हुआ — नियमित अभ्यास के लिए बधाई!',
    stepsLabel: 'चरणबद्ध निर्देश',
    guidedTimerLabel: 'गाइडेड टाइमर और वॉइस कोच',
    noMatches: 'आपकी खोज से कोई कोर्स मेल नहीं खाता।',
  },
};

function loadCompletedLessons(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function SafeCourseVideo({ url, title }: { url?: string; title?: string }) {
  const source = parseSafeVideoSource(url);
  if (!source) return null;

  if (source.kind === 'embed') {
    return (
      <div className="rounded-xl overflow-hidden border border-[#E5DDF5] bg-black aspect-video w-full">
        <iframe
          src={source.url}
          title={title || 'Course video'}
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
        />
      </div>
    );
  }
  if (source.kind === 'direct') {
    return (
      <div className="rounded-xl overflow-hidden border border-[#E5DDF5] bg-black aspect-video w-full">
        <video src={source.url} controls playsInline preload="metadata" className="w-full h-full" />
      </div>
    );
  }
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F3EEFC] text-[#5B21B6] text-xs font-semibold hover:bg-[#E5DDF5]"
    >
      <ExternalLink className="w-3.5 h-3.5" />
      Watch Guided Video
    </a>
  );
}

function GuidedStepCoach({
  lesson,
  lang,
  label,
}: {
  lesson: NalamCourseLesson;
  lang: Language;
  label: string;
}) {
  const steps = (lesson.steps || []).filter((s) => s && s.trim());
  const [stepIdx, setStepIdx] = useState(0);
  const [stepDuration, setStepDuration] = useState(30);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [running, setRunning] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);

  const speakText = (text: string) => {
    if (!voiceOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.94;
    utter.lang = lang === 'ta' ? 'ta-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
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
            speakText(`Step ${next + 1}. ${steps[next]}`);
            return stepDuration;
          }
          setRunning(false);
          speakText('Lesson steps completed. Great work!');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, stepIdx, stepDuration, voiceOn, steps.length]);

  if (steps.length === 0) return null;

  const handleTogglePlay = () => {
    if (running) {
      setRunning(false);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } else {
      if (secondsLeft === 0) setSecondsLeft(stepDuration);
      setRunning(true);
      speakText(`Step ${stepIdx + 1}. ${steps[stepIdx]}`);
    }
  };

  const handleJump = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx));
    setStepIdx(clamped);
    setSecondsLeft(stepDuration);
    if (running) {
      speakText(`Step ${clamped + 1}. ${steps[clamped]}`);
    }
  };

  const handleReset = () => {
    setRunning(false);
    setStepIdx(0);
    setSecondsLeft(stepDuration);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  return (
    <div className="rounded-xl bg-gradient-to-br from-[#23084E] to-[#3B1278] text-white p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-violet-200">
          <Timer className="w-3.5 h-3.5" />
          {label}
        </span>
        <div className="flex items-center gap-2">
          <select
            value={stepDuration}
            onChange={(e) => {
              const v = Number(e.target.value) || 30;
              setStepDuration(v);
              if (!running) setSecondsLeft(v);
            }}
            className="bg-white/10 border border-white/20 rounded-md px-2 py-0.5 text-[11px] font-mono text-white"
            aria-label="Seconds per step"
          >
            <option value={15} className="text-[#23084E]">15s / step</option>
            <option value={30} className="text-[#23084E]">30s / step</option>
            <option value={45} className="text-[#23084E]">45s / step</option>
            <option value={60} className="text-[#23084E]">60s / step</option>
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
            className="p-1 rounded-md bg-white/10 hover:bg-white/20"
            title={voiceOn ? 'Mute voice coach' : 'Enable voice coach'}
          >
            {voiceOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center font-mono text-lg font-bold shrink-0">
          {secondsLeft}s
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-mono text-violet-200 uppercase">
            Step {stepIdx + 1} of {steps.length}
          </div>
          <div className="text-xs sm:text-sm font-semibold leading-snug">{steps[stepIdx]}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-bold"
          >
            {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            {running ? 'Pause' : 'Start Step'}
          </button>
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => handleJump(stepIdx - 1)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
            title="Previous step"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={stepIdx >= steps.length - 1}
            onClick={() => handleJump(stepIdx + 1)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40"
            title="Next step"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
            title="Reset timer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {lesson.voiceoverScript && (
          <button
            type="button"
            onClick={() => speakText(lesson.voiceoverScript || '')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
          >
            <Volume2 className="w-3 h-3" />
            {lang === 'ta' ? 'குரல் வழிகாட்டி' : lang === 'hi' ? 'वॉइस गाइड' : 'Play Narration'}
          </button>
        )}
      </div>
    </div>
  );
}

export function NalamCourseSection({
  lang,
  cms,
  onBookClick,
  onOpenPortal,
}: NalamCourseSectionProps) {
  const { enabled, courses } = useMemo(
    () => resolveNalamCoursesConfig(cms.features),
    [cms.features]
  );
  const visibleCourses = useMemo(
    () => courses.filter((c) => c.enabled !== false),
    [courses]
  );

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedCourseId, setExpandedCourseId] = useState<string>(
    () => visibleCourses[0]?.id || ''
  );
  const [activeCoachLessonId, setActiveCoachLessonId] = useState<string>('');
  const [speakingScriptKey, setSpeakingScriptKey] = useState<string>('');
  const [openQuizCourseId, setOpenQuizCourseId] = useState<string>('');
  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<Record<string, boolean>>({});
  const [completedMap, setCompletedMap] = useState<Record<string, boolean>>(() =>
    loadCompletedLessons()
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(completedMap));
    } catch {
      // Ignore storage quota issues
    }
  }, [completedMap]);

  if (!enabled || visibleCourses.length === 0) return null;

  const labels = SECTION_LABELS[lang];
  const categories = Array.from(new Set(visibleCourses.map((c) => c.category)));
  const videoCourseCount = visibleCourses.filter((c) => courseHasVideo(c)).length;
  const q = searchQuery.trim().toLowerCase();

  const filteredCourses = visibleCourses.filter((c) => {
    if (selectedCategory === 'VIDEO' && !courseHasVideo(c)) return false;
    if (selectedCategory !== 'ALL' && selectedCategory !== 'VIDEO' && c.category !== selectedCategory) {
      return false;
    }
    if (!q) return true;
    const hay = [
      c.title.en,
      c.title.ta,
      c.title.hi,
      c.subtitle.en,
      c.category,
      c.targetCondition || '',
      ...c.lessons.map((l) => l.title.en),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const toggleLesson = (courseId: string, lessonId: string) => {
    const key = `${courseId}:${lessonId}`;
    setCompletedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getCourseProgress = (course: NalamCourse) => {
    const total = course.lessons.length;
    if (total === 0) return { done: 0, total: 0, pct: 0 };
    const done = course.lessons.filter((l) => completedMap[`${course.id}:${l.id}`]).length;
    return { done, total, pct: Math.round((done / total) * 100) };
  };

  const toggleSpeakNarration = (key: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingScriptKey === key) {
      window.speechSynthesis.cancel();
      setSpeakingScriptKey('');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.94;
    utter.lang = 'en-IN';
    utter.onend = () => setSpeakingScriptKey('');
    utter.onerror = () => setSpeakingScriptKey('');
    setSpeakingScriptKey(key);
    window.speechSynthesis.speak(utter);
  };

  const waDigits = normalizeIndianWhatsAppDigits(cms.clinicProfile.phoneValue);

  return (
    <section
      id="nalam-course"
      className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-7">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#5B21B6]">
            <GraduationCap className="w-4 h-4" />
            <span>{labels.eyebrow}</span>
          </div>
          <h2 className="font-display text-2xl sm:text-4xl font-bold text-[#23084E] tracking-tight">
            {labels.heading}
          </h2>
          <p className="text-sm sm:text-base text-[#4D3F68] leading-relaxed">
            {labels.subheading}
          </p>
        </div>
        {onOpenPortal && (
          <button
            type="button"
            onClick={() => onOpenPortal()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-white text-xs sm:text-sm font-semibold shadow-sm shrink-0"
          >
            <GraduationCap className="w-4 h-4" />
            {lang === 'ta'
              ? 'முழு நலம் கோர்ஸ் தளத்தைத் திற'
              : lang === 'hi'
                ? 'पूरा नलम कोर्स पोर्टल खोलें'
                : 'Open Full Nalam Course Portal'}
          </button>
        )}
      </div>

      {/* Search & Filter Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-7">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              selectedCategory === 'ALL'
                ? 'bg-[#23084E] text-white border-[#23084E]'
                : 'bg-white text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
            }`}
          >
            {labels.allCategories} ({visibleCourses.length})
          </button>
          {videoCourseCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedCategory('VIDEO')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                selectedCategory === 'VIDEO'
                  ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                  : 'bg-white text-[#5B21B6] border-[#D5C7F2] hover:border-[#5B21B6]'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              {labels.videoOnly} ({videoCourseCount})
            </button>
          )}
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#23084E] text-white border-[#23084E]'
                  : 'bg-white text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search className="w-4 h-4 text-[#6B5A8E] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={labels.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E5DDF5] focus:outline-none focus:border-[#5B21B6] text-xs text-[#23084E]"
          />
        </div>
      </div>

      {/* Empty Filter State */}
      {filteredCourses.length === 0 ? (
        <div className="bg-white border border-dashed border-[#D5C7F2] rounded-2xl p-10 text-center text-sm text-[#4D3F68]">
          {labels.noMatches}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {filteredCourses.map((course) => {
            const progress = getCourseProgress(course);
            const isOpen = expandedCourseId === course.id;
            const isVideo = courseHasVideo(course);
            const totalMin = course.lessons.reduce((sum, l) => sum + (l.durationMin || 0), 0);
            const courseTitle = course.title[lang] || course.title.en;
            const courseSubtitle = course.subtitle[lang] || course.subtitle.en;
            const waText = encodeURIComponent(
              `Hello ${cms.clinicProfile.brandName.en}, I would like to learn more about the Nalam Course: *${course.title.en}*.`
            );
            const waUrl = waDigits
              ? `https://wa.me/${waDigits}?text=${waText}`
              : `https://wa.me/?text=${waText}`;
            const quizItems = course.quiz || [];
            const isQuizOpen = openQuizCourseId === course.id;
            const isQuizSubmitted = Boolean(quizSubmitted[course.id]);
            const quizScore = quizItems.reduce((acc, item) => {
              const picked = quizSelections[`${course.id}:${item.id}`];
              return acc + (picked === item.correctIndex ? 1 : 0);
            }, 0);

            return (
              <article
                key={course.id}
                className="bg-white border border-[#E5DDF5] rounded-2xl overflow-hidden shadow-xs hover:border-[#C4B5FD] transition-colors flex flex-col"
              >
                <div className="p-5 sm:p-6 space-y-4 flex-1">
                  {/* Course Badges & Header */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="px-2 py-0.5 rounded bg-[#F3EEFC] text-[#5B21B6]">
                        {course.category}
                      </span>
                      {isVideo && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#23084E] text-white">
                          <Video className="w-3 h-3" />
                          {labels.videoBadge}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800">
                        {course.level}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#4D3F68] font-mono">
                        <Clock className="w-3 h-3" />
                        {course.weeks} {labels.weeksLabel} · {totalMin} min
                      </span>
                    </div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-[#23084E]">
                      {courseTitle}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#4D3F68] leading-relaxed">
                      {courseSubtitle}
                    </p>
                    {(course.targetCondition || course.instructorName || course.equipmentNeeded) && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#4D3F68] pt-1">
                        {course.targetCondition && (
                          <span>
                            <strong>{lang === 'ta' ? 'கவனம்:' : lang === 'hi' ? 'फ़ोकस:' : 'Focus:'}</strong>{' '}
                            {course.targetCondition}
                          </span>
                        )}
                        {course.instructorName && (
                          <span>
                            <strong>{lang === 'ta' ? 'பயிற்சியாளர்:' : lang === 'hi' ? 'प्रशिक्षक:' : 'Instructor:'}</strong>{' '}
                            {course.instructorName}
                          </span>
                        )}
                        {course.equipmentNeeded && (
                          <span>
                            <strong>{lang === 'ta' ? 'உபகரணங்கள்:' : lang === 'hi' ? 'उपकरण:' : 'Equipment:'}</strong>{' '}
                            {course.equipmentNeeded}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Intro / Cover Video */}
                  {course.coverVideoUrl && (
                    <SafeCourseVideo url={course.coverVideoUrl} title={`${course.title.en} intro`} />
                  )}

                  {/* Progress Bar */}
                  <div className="bg-[#FAF8FF] border border-[#E5DDF5] rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-[#23084E] inline-flex items-center gap-1">
                        <BookOpen className="w-3.5 h-3.5 text-[#5B21B6]" />
                        {course.lessons.length} {labels.lessonsLabel}
                      </span>
                      <span className="font-mono text-[#5B21B6]">
                        {progress.done}/{progress.total} {labels.completedLabel} ({progress.pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-white rounded-full border border-[#E5DDF5] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#5B21B6] to-emerald-500 transition-all duration-300"
                        style={{ width: `${progress.pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Completion Badge */}
                  {progress.total > 0 && progress.pct === 100 && (
                    <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
                      <Award className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{labels.completedBanner}</span>
                    </div>
                  )}

                  {/* Key Outcomes */}
                  {course.outcomes.length > 0 && (
                    <ul className="space-y-1.5 text-xs text-[#4D3F68]">
                      {course.outcomes.map((outcome, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{outcome}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Safety Precautions Callout */}
                  {course.precautions && course.precautions.length > 0 && (
                    <div className="rounded-xl bg-red-50/70 border border-red-200 p-3 space-y-1 text-xs text-red-900">
                      <div className="inline-flex items-center gap-1.5 font-bold text-red-800">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{labels.precautionLabel}</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                        {course.precautions.map((prec, pi) => (
                          <li key={pi}>{prec}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Expandable Lessons */}
                  {isOpen && (
                    <div className="pt-3 border-t border-[#E5DDF5] space-y-3">
                      {course.lessons.map((lesson, idx) => {
                        const lessonKey = `${course.id}:${lesson.id}`;
                        const done = Boolean(completedMap[lessonKey]);
                        const coachOpen = activeCoachLessonId === lessonKey;
                        const isSpeaking = speakingScriptKey === lessonKey;
                        const steps = (lesson.steps || []).filter((s) => s && s.trim());

                        return (
                          <div
                            key={lesson.id}
                            className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                              done
                                ? 'bg-emerald-50/60 border-emerald-200'
                                : 'bg-[#FAF8FF] border-[#E5DDF5]'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#5B21B6]">
                                  <span className="font-bold">Lesson {idx + 1}</span>
                                  <span>· {lesson.durationMin} min</span>
                                  {lesson.videoUrl && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#23084E] text-white font-sans text-[10px]">
                                      <Video className="w-2.5 h-2.5" />
                                      Video
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs sm:text-sm font-bold text-[#23084E] mt-0.5">
                                  {lesson.title[lang] || lesson.title.en}
                                </div>
                                <p className="text-xs text-[#4D3F68] mt-1">
                                  {lesson.summary[lang] || lesson.summary.en}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleLesson(course.id, lesson.id)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition-colors ${
                                  done
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-white border border-[#D5C7F2] text-[#23084E] hover:border-[#5B21B6]'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {done ? labels.completedBtn : labels.markDone}
                              </button>
                            </div>

                            {/* Exercise Metadata Strip */}
                            {(lesson.exerciseType || lesson.setsReps || lesson.equipment) && (
                              <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                                {lesson.exerciseType && (
                                  <span className="px-2 py-0.5 rounded bg-violet-100 text-[#5B21B6]">
                                    {lesson.exerciseType}
                                  </span>
                                )}
                                {lesson.setsReps && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-[#E5DDF5] text-[#23084E]">
                                    {lesson.setsReps}
                                  </span>
                                )}
                                {lesson.equipment && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-[#E5DDF5] text-[#4D3F68]">
                                    Equip: {lesson.equipment}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Lesson Video Player */}
                            {lesson.videoUrl && (
                              <SafeCourseVideo url={lesson.videoUrl} title={lesson.title.en} />
                            )}

                            {/* Step-by-Step Instructions */}
                            {steps.length > 0 && (
                              <div className="bg-white rounded-lg border border-[#E5DDF5] p-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-[#23084E]">
                                    {labels.stepsLabel}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {lesson.voiceoverScript && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          toggleSpeakNarration(
                                            lessonKey,
                                            lesson.voiceoverScript || ''
                                          )
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#F3EEFC] text-[#5B21B6] text-[10px] font-semibold"
                                      >
                                        {isSpeaking ? (
                                          <>
                                            <Square className="w-2.5 h-2.5" />
                                            Stop
                                          </>
                                        ) : (
                                          <>
                                            <Volume2 className="w-2.5 h-2.5" />
                                            Listen
                                          </>
                                        )}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveCoachLessonId(coachOpen ? '' : lessonKey)
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#23084E] text-white text-[10px] font-semibold"
                                    >
                                      <Timer className="w-2.5 h-2.5" />
                                      {coachOpen
                                        ? lang === 'ta'
                                          ? 'டைமரை மறை'
                                          : 'Hide Timer'
                                        : lang === 'ta'
                                          ? 'டைமர் தொடங்கு'
                                          : 'Start Guided Timer'}
                                    </button>
                                  </div>
                                </div>
                                <ol className="space-y-1.5 text-xs text-[#2E2047]">
                                  {steps.map((step, sIdx) => (
                                    <li key={sIdx} className="flex items-start gap-2">
                                      <span className="w-4 h-4 rounded-full bg-[#F3EEFC] text-[#5B21B6] font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                        {sIdx + 1}
                                      </span>
                                      <span>{step}</span>
                                    </li>
                                  ))}
                                </ol>
                                {coachOpen && (
                                  <GuidedStepCoach
                                    lesson={lesson}
                                    lang={lang}
                                    label={labels.guidedTimerLabel}
                                  />
                                )}
                              </div>
                            )}

                            {/* Voiceover Listen Button if no steps */}
                            {steps.length === 0 && lesson.voiceoverScript && (
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSpeakNarration(lessonKey, lesson.voiceoverScript || '')
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#D5C7F2] text-[#5B21B6] text-[11px] font-semibold"
                              >
                                {isSpeaking ? (
                                  <>
                                    <Square className="w-3 h-3" />
                                    Stop Narration
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="w-3 h-3" />
                                    Listen to Voice Coach
                                  </>
                                )}
                              </button>
                            )}

                            {/* Tip & Precaution */}
                            <div className="flex flex-col gap-1.5">
                              {lesson.keyTip && (
                                <div className="inline-flex items-start gap-1.5 text-[11px] text-[#5B21B6] bg-white px-2.5 py-1.5 rounded-lg border border-[#E5DDF5]">
                                  <Sparkles className="w-3 h-3 shrink-0 mt-0.5" />
                                  <span>
                                    <strong>{labels.keyTip}:</strong> {lesson.keyTip}
                                  </span>
                                </div>
                              )}
                              {lesson.precaution && (
                                <div className="inline-flex items-start gap-1.5 text-[11px] text-red-800 bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200">
                                  <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                  <span>
                                    <strong>{labels.precautionLabel}:</strong> {lesson.precaution}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Interactive Self-Check Quiz */}
                      {quizItems.length > 0 && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenQuizCourseId(isQuizOpen ? '' : course.id)
                            }
                            className="w-full flex items-center justify-between gap-2 text-xs font-bold text-amber-900"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <HelpCircle className="w-4 h-4" />
                              {labels.quizTitle} ({quizItems.length})
                            </span>
                            {isQuizOpen ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>

                          {isQuizOpen && (
                            <div className="space-y-3 pt-1">
                              {quizItems.map((qItem, qi) => {
                                const pickKey = `${course.id}:${qItem.id}`;
                                const picked = quizSelections[pickKey];
                                return (
                                  <div
                                    key={qItem.id}
                                    className="bg-white rounded-lg border border-amber-200 p-3 space-y-2 text-xs"
                                  >
                                    <div className="font-bold text-[#23084E]">
                                      Q{qi + 1}. {qItem.question}
                                    </div>
                                    <div className="space-y-1">
                                      {qItem.options.map((opt, oi) => {
                                        const isCorrect = oi === qItem.correctIndex;
                                        const isPicked = picked === oi;
                                        let cls =
                                          'bg-[#FAF8FF] border-[#E5DDF5] text-[#23084E] hover:border-[#5B21B6]';
                                        if (isQuizSubmitted) {
                                          if (isCorrect) {
                                            cls =
                                              'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold';
                                          } else if (isPicked && !isCorrect) {
                                            cls =
                                              'bg-red-50 border-red-300 text-red-800';
                                          }
                                        } else if (isPicked) {
                                          cls =
                                            'bg-[#F3EEFC] border-[#5B21B6] text-[#23084E] font-semibold';
                                        }
                                        return (
                                          <label
                                            key={oi}
                                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer ${cls}`}
                                          >
                                            <input
                                              type="radio"
                                              name={pickKey}
                                              checked={isPicked}
                                              disabled={isQuizSubmitted}
                                              onChange={() =>
                                                setQuizSelections((prev) => ({
                                                  ...prev,
                                                  [pickKey]: oi,
                                                }))
                                              }
                                              className="accent-[#5B21B6]"
                                            />
                                            <span>{opt}</span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                    {isQuizSubmitted && qItem.explanation && (
                                      <p className="text-[11px] text-[#4D3F68] bg-[#FAF8FF] px-2.5 py-1.5 rounded-md">
                                        {qItem.explanation}
                                      </p>
                                    )}
                                  </div>
                                );
                              })}

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                {isQuizSubmitted ? (
                                  <>
                                    <span className="text-xs font-bold text-emerald-800">
                                      {lang === 'ta' ? 'மதிப்பெண்' : 'Score'}: {quizScore} / {quizItems.length}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setQuizSubmitted((prev) => ({
                                          ...prev,
                                          [course.id]: false,
                                        }));
                                        setQuizSelections((prev) => {
                                          const copy = { ...prev };
                                          for (const item of quizItems) {
                                            delete copy[`${course.id}:${item.id}`];
                                          }
                                          return copy;
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-semibold"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      {labels.retryQuiz}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuizSubmitted((prev) => ({
                                        ...prev,
                                        [course.id]: true,
                                      }))
                                    }
                                    className="px-3.5 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                                  >
                                    {labels.submitQuiz}
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="px-5 py-3.5 sm:px-6 bg-[#FAF8FF] border-t border-[#E5DDF5] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenPortal && (
                      <button
                        type="button"
                        onClick={() => onOpenPortal(course.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#23084E] hover:bg-[#170536] text-white text-xs font-semibold"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {lang === 'ta'
                          ? 'கோர்ஸ் பிளேயரைத் திற'
                          : lang === 'hi'
                            ? 'कोर्स प्लेयर खोलें'
                            : 'Open Course Player'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedCourseId(isOpen ? '' : course.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#D5C7F2] hover:border-[#5B21B6] text-xs font-semibold text-[#23084E]"
                    >
                      {isOpen ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          {labels.hideLessons}
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          {labels.viewLessons}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadNalamCourseGuideHtml(course, cms.clinicProfile.brandName.en)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#4D3F68]"
                      title={labels.downloadGuide}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{labels.downloadGuide}</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      {labels.askWhatsApp}
                    </a>
                    <button
                      type="button"
                      onClick={onBookClick}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                    >
                      {labels.bookGuided}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
