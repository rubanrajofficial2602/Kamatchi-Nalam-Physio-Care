import { ChangeEvent, Dispatch, SetStateAction, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  GraduationCap,
  HelpCircle,
  Languages,
  ListChecks,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  Wand2,
} from 'lucide-react';
import { ClinicCmsConfig } from '../data/defaultCmsConfig';
import { aiEnhanceNalamLesson, aiGenerateNalamCourse } from '../lib/clinicAiClient';
import {
  courseHasVideo,
  DEFAULT_NALAM_COURSES,
  downloadNalamCourseGuideHtml,
  downloadNalamCourseJson,
  NalamCourse,
  NalamCourseLesson,
  NalamCourseLevel,
  NalamCourseQuizQuestion,
  NalamCourseType,
  parseSafeVideoSource,
  resolveNalamCoursesConfig,
} from '../lib/nalamCourses';

interface AdminNalamCourseTabProps {
  adminToken?: string;
  draft: ClinicCmsConfig;
  setDraft: Dispatch<SetStateAction<ClinicCmsConfig>>;
  onSaveCms: (nextConfig: ClinicCmsConfig, message?: string) => Promise<void>;
  savingCms: boolean;
}

const EXERCISE_FOCUS_OPTIONS = [
  'Flexibility',
  'Mobility',
  'Strength',
  'Endurance',
  'Agility',
  'Power',
  'Balance',
  'Proprioception',
  'Open Chain',
  'Closed Chain',
  'Core Stability',
  'Post-Fracture',
  'Breathing',
];

const AI_PRESETS: Array<{ label: string; category: string; content: string }> = [
  {
    label: 'Frozen Shoulder',
    category: 'Shoulder & Arm',
    content:
      'Step-by-step home video rehab course for frozen shoulder (adhesive capsulitis) covering pain-free pendulum mobility, wand-assisted flexion and external rotation, doorway pectoral flexibility, scapular setting, isometric rotator cuff strength, and posture habits.',
  },
  {
    label: 'Sciatica & Disc Care',
    category: 'Spine & Back',
    content:
      'Gentle progressive video course for lower back pain and mild sciatica relief. Include spine unloading, pelvic tilts, gentle nerve-glide education, bird-dog and glute bridge core stability, safe sitting/lifting ergonomics, and strict red-flag warnings.',
  },
  {
    label: 'Knee Arthritis & Stairs',
    category: 'Knee & Joints',
    content:
      'Guided video course for knee osteoarthritis stiffness and stair climbing strength. Start with ankle pumps and quad towel presses, progress through open-chain straight leg raises, closed-chain wall mini-squats, hip abductor work, and balance drills.',
  },
  {
    label: 'Post-Fracture Recovery',
    category: 'Post-Fracture',
    content:
      'Safe post-cast-removal recovery course covering swelling elevation, gentle adjacent joint ROM, early isometric muscle awakening, weight-bearing progression reminders (always per surgeon clearance), proprioception balance, and heel-toe gait rebuilding.',
  },
  {
    label: 'Senior Balance & Safety',
    category: 'Balance & Mobility',
    content:
      'Home fall-prevention video course for older adults using a sturdy chair or kitchen counter. Cover ankle strength, sit-to-stand power, tandem balance holds, stepping agility, proprioception, and safe home environment tips.',
  },
];

function SafeVideoPreview({ url, title }: { url?: string; title?: string }) {
  const source = parseSafeVideoSource(url);
  if (!source) return null;

  if (source.kind === 'embed') {
    return (
      <div className="rounded-xl overflow-hidden border border-[#E5DDF5] bg-black aspect-video w-full">
        <iframe
          src={source.url}
          title={title || 'Course video preview'}
          className="w-full h-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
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
      Open Video Link
    </a>
  );
}

type EditorSubTab = 'overview' | 'lessons' | 'quiz';

export function AdminNalamCourseTab({
  adminToken = '',
  draft,
  setDraft,
  onSaveCms,
  savingCms,
}: AdminNalamCourseTabProps) {
  const { enabled, courses } = resolveNalamCoursesConfig(draft.features);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(courses[0]?.id || '');
  const [editorTab, setEditorTab] = useState<EditorSubTab>('lessons');
  const [showAiStudio, setShowAiStudio] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // AI Video Course Studio state
  const [aiContent, setAiContent] = useState<string>('');
  const [aiTitle, setAiTitle] = useState<string>('');
  const [aiCategory, setAiCategory] = useState<string>('');
  const [aiLevel, setAiLevel] = useState<NalamCourseLevel>('Beginner');
  const [aiWeeks, setAiWeeks] = useState<number>(4);
  const [aiLessonCount, setAiLessonCount] = useState<number>(5);
  const [aiCourseType, setAiCourseType] = useState<NalamCourseType>('video');
  const [aiFocus, setAiFocus] = useState<string[]>(['Mobility', 'Strength', 'Flexibility']);
  const [aiIncludeLanguages, setAiIncludeLanguages] = useState<boolean>(true);
  const [aiIncludeQuiz, setAiIncludeQuiz] = useState<boolean>(true);
  const [aiGenerating, setAiGenerating] = useState<boolean>(false);

  // Lesson-level async states
  const [enhancingKey, setEnhancingKey] = useState<string>('');
  const [uploadingKey, setUploadingKey] = useState<string>('');
  const [speakingLessonId, setSpeakingLessonId] = useState<string>('');
  const [showMultilingual, setShowMultilingual] = useState<boolean>(true);
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState<NalamCourse | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string>('');
  const uploadTargetRef = useRef<{ courseId: string; lessonId: string | 'cover' } | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const updateCourses = (updater: (list: NalamCourse[]) => NalamCourse[]) => {
    setDraft((prev) => {
      const current = resolveNalamCoursesConfig(prev.features).courses;
      return {
        ...prev,
        features: {
          ...prev.features,
          enableNalamCourse: prev.features.enableNalamCourse !== false,
          nalamCourses: updater(current),
        },
      };
    });
  };

  const toggleMasterEnabled = (nextVal: boolean) => {
    setDraft((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        enableNalamCourse: nextVal,
        nalamCourses: prev.features.nalamCourses || DEFAULT_NALAM_COURSES,
      },
    }));
  };

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0] || null;

  const updateActiveCourse = (updater: (course: NalamCourse) => NalamCourse) => {
    if (!activeCourse) return;
    updateCourses((list) =>
      list.map((c) =>
        c.id === activeCourse.id ? { ...updater(c), updatedAt: new Date().toISOString() } : c
      )
    );
  };

  const updateLesson = (
    lessonId: string,
    updater: (lesson: NalamCourseLesson) => NalamCourseLesson
  ) => {
    updateActiveCourse((c) => ({
      ...c,
      lessons: c.lessons.map((l) => (l.id === lessonId ? updater(l) : l)),
    }));
  };

  const handleAddCourse = (type: NalamCourseType = 'video') => {
    const newId = `nalam-course-${Date.now()}`;
    const nextCourse: NalamCourse = {
      id: newId,
      title: {
        en: type === 'video' ? 'New Nalam Video Course' : 'New Nalam Recovery Course',
        ta: 'புதிய நலம் வீடியோ கோர்ஸ்',
        hi: 'नया नलम वीडियो कोर्स',
      },
      subtitle: {
        en: 'Step-by-step guided physiotherapy video lessons for safe home practice.',
        ta: 'பாதுகாப்பான வீட்டுப் பயிற்சிக்கான வழிகாட்டப்பட்ட வீடியோ பாடங்கள்.',
        hi: 'सुरक्षित घरेलू अभ्यास के लिए चरणबद्ध वीडियो फिजियोथेरेपी पाठ।',
      },
      category: 'General Rehab',
      level: 'Beginner',
      weeks: 4,
      enabled: true,
      courseType: type,
      instructorName: draft.clinicProfile.specialistName.en || 'Clinic Specialist',
      equipmentNeeded: 'Chair / Towel / Mat',
      outcomes: ['Improve daily mobility safely'],
      precautions: ['Stop immediately if any exercise causes sharp pain or dizziness.'],
      lessons: [
        {
          id: `lesson-${Date.now()}`,
          title: {
            en: 'Intro, Warm-Up & Safety Basics',
            ta: 'அறிமுகம் & பாதுகாப்பு',
            hi: 'परिचय और सुरक्षा',
          },
          durationMin: 10,
          exerciseType: 'Mobility',
          setsReps: '2 sets × 10 reps',
          equipment: 'None',
          summary: {
            en: 'Gentle warm-up, posture check, and pain-free movement guidelines.',
            ta: 'மென்மையான பயிற்சி மற்றும் வலியில்லா இயக்க வழிகாட்டி.',
            hi: 'वार्म-अप, पोश्चर जांच और दर्द-रहित अभ्यास।',
          },
          steps: [
            'Sit or stand comfortably with relaxed shoulders.',
            'Move slowly through a pain-free range of motion.',
            'Breathe steadily throughout each repetition.',
          ],
          keyTip: 'Keep every movement smooth and controlled.',
          precaution: 'Stop immediately if sharp or radiating pain starts.',
          videoUrl: '',
          voiceoverScript: '',
          videoStoryboard: [],
        },
      ],
      quiz: [],
      updatedAt: new Date().toISOString(),
    };
    updateCourses((list) => [nextCourse, ...list]);
    setSelectedCourseId(newId);
    setEditorTab('overview');
  };

  const handleDuplicateCourse = (course: NalamCourse) => {
    const newId = `nalam-course-${Date.now()}`;
    const copy: NalamCourse = {
      ...structuredClone(course),
      id: newId,
      title: {
        ...course.title,
        en: `${course.title.en} (Copy)`,
      },
      enabled: false,
      updatedAt: new Date().toISOString(),
    };
    updateCourses((list) => [copy, ...list]);
    setSelectedCourseId(newId);
    notify('ok', 'Course duplicated as Hidden draft. Remember to click Save Courses.');
  };

  const moveCourse = (courseId: string, dir: -1 | 1) => {
    updateCourses((list) => {
      const idx = list.findIndex((c) => c.id === courseId);
      const nextIdx = idx + dir;
      if (idx === -1 || nextIdx < 0 || nextIdx >= list.length) return list;
      const copy = [...list];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const moveLesson = (lessonId: string, dir: -1 | 1) => {
    updateActiveCourse((c) => {
      const idx = c.lessons.findIndex((l) => l.id === lessonId);
      const nextIdx = idx + dir;
      if (idx === -1 || nextIdx < 0 || nextIdx >= c.lessons.length) return c;
      const copy = [...c.lessons];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return { ...c, lessons: copy };
    });
  };

  const handlePermanentDeleteCourse = async (target: NalamCourse) => {
    setDeletingCourseId(target.id);
    const currentCourses = resolveNalamCoursesConfig(draft.features).courses;
    const remaining = currentCourses.filter((c) => c.id !== target.id);
    const prevDeleted = Array.isArray(draft.features.deletedNalamCourseIds)
      ? draft.features.deletedNalamCourseIds
      : [];
    const nextDeletedIds = Array.from(new Set([...prevDeleted, target.id])).slice(-200);
    const nextConfig: ClinicCmsConfig = {
      ...draft,
      features: {
        ...draft.features,
        enableNalamCourse: draft.features.enableNalamCourse !== false,
        nalamCourses: remaining,
        deletedNalamCourseIds: nextDeletedIds,
      },
      updatedAt: new Date().toISOString(),
    };
    setDraft(nextConfig);
    setConfirmDeleteCourse(null);
    if (selectedCourseId === target.id) {
      setSelectedCourseId(remaining[0]?.id || '');
    }
    try {
      await onSaveCms(
        nextConfig,
        `Permanently deleted "${target.title.en}" from website & Cloud Firestore.`
      );
      notify(
        'ok',
        `Permanently deleted "${target.title.en}". It will not reappear after refresh or publish.`
      );
    } catch {
      notify('err', `Removed "${target.title.en}" locally, please click Save Courses to retry sync.`);
    } finally {
      setDeletingCourseId('');
    }
  };

  const handleResetDefaults = () => {
    setDraft((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        enableNalamCourse: true,
        nalamCourses: DEFAULT_NALAM_COURSES,
        deletedNalamCourseIds: [],
      },
    }));
    setSelectedCourseId(DEFAULT_NALAM_COURSES[0]?.id || '');
    notify('ok', 'Restored default Nalam Courses. Click Save Courses to publish.');
  };

  const toggleAiFocus = (tag: string) => {
    setAiFocus((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
    );
  };

  const handleGenerateAiCourse = async (mode: 'new' | 'append') => {
    if (!adminToken) {
      notify('err', 'Admin session required to run AI Course Generator.');
      return;
    }
    if (aiContent.trim().length < 6) {
      notify('err', 'Please paste treatment details, condition notes, or a course topic first.');
      return;
    }
    setAiGenerating(true);
    try {
      const generated = await aiGenerateNalamCourse(adminToken, {
        content: aiContent.trim(),
        courseTitle: aiTitle.trim() || undefined,
        category: aiCategory.trim() || undefined,
        level: aiLevel,
        weeks: aiWeeks,
        lessonCount: aiLessonCount,
        courseType: aiCourseType,
        exerciseFocus: aiFocus,
        includeTamilHindi: aiIncludeLanguages,
        includeQuiz: aiIncludeQuiz,
      });

      if (mode === 'append' && activeCourse) {
        updateActiveCourse((c) => ({
          ...c,
          courseType:
            c.courseType === 'guide' && aiCourseType !== 'guide' ? aiCourseType : c.courseType || aiCourseType,
          lessons: [...c.lessons, ...generated.lessons],
          outcomes: Array.from(new Set([...c.outcomes, ...generated.outcomes])).slice(0, 8),
          precautions: Array.from(
            new Set([...(c.precautions || []), ...(generated.precautions || [])])
          ).slice(0, 8),
          quiz: [...(c.quiz || []), ...(generated.quiz || [])].slice(0, 8),
        }));
        setEditorTab('lessons');
        notify(
          'ok',
          `Added ${generated.lessons.length} AI-generated guided video lessons to "${activeCourse.title.en}". Click Save Courses to persist!`
        );
      } else {
        updateCourses((list) => [generated, ...list]);
        setSelectedCourseId(generated.id);
        setEditorTab('lessons');
        notify(
          'ok',
          `Generated "${generated.title.en}" (${generated.lessons.length} guided video lessons). Click Save Courses to publish!`
        );
      }
      setShowAiStudio(false);
    } catch (err) {
      notify(
        'err',
        err instanceof Error ? err.message : 'Unable to generate AI video course right now.'
      );
    } finally {
      setAiGenerating(false);
    }
  };

  const handleEnhanceLesson = async (
    lesson: NalamCourseLesson,
    mode: 'steps' | 'video_script' | 'translate'
  ) => {
    if (!activeCourse || !adminToken) {
      notify('err', 'Admin session required for AI lesson tools.');
      return;
    }
    const key = `${lesson.id}:${mode}`;
    setEnhancingKey(key);
    try {
      const res = await aiEnhanceNalamLesson(adminToken, {
        mode,
        courseTitle: activeCourse.title.en,
        targetCondition: activeCourse.targetCondition || activeCourse.category,
        lessonTitle: lesson.title.en,
        lessonSummary: lesson.summary.en,
      });
      const r = res.result || {};
      if (mode === 'steps') {
        updateLesson(lesson.id, (prev) => ({
          ...prev,
          exerciseType: typeof r.exerciseType === 'string' && r.exerciseType ? r.exerciseType : prev.exerciseType,
          setsReps: typeof r.setsReps === 'string' && r.setsReps ? r.setsReps : prev.setsReps,
          equipment: typeof r.equipment === 'string' && r.equipment ? r.equipment : prev.equipment,
          steps: Array.isArray(r.steps)
            ? r.steps.map((s) => String(s || '').trim()).filter(Boolean)
            : prev.steps,
          keyTip: typeof r.keyTip === 'string' && r.keyTip ? r.keyTip : prev.keyTip,
          precaution: typeof r.precaution === 'string' && r.precaution ? r.precaution : prev.precaution,
        }));
        notify('ok', `Generated step-by-step instructions for "${lesson.title.en}".`);
      } else if (mode === 'video_script') {
        updateLesson(lesson.id, (prev) => ({
          ...prev,
          voiceoverScript:
            typeof r.voiceoverScript === 'string' && r.voiceoverScript
              ? r.voiceoverScript
              : prev.voiceoverScript,
          videoStoryboard: Array.isArray(r.videoStoryboard)
            ? r.videoStoryboard.map((s) => String(s || '').trim()).filter(Boolean)
            : prev.videoStoryboard,
        }));
        notify('ok', `Generated video voiceover script & camera storyboard for "${lesson.title.en}".`);
      } else if (mode === 'translate') {
        updateLesson(lesson.id, (prev) => ({
          ...prev,
          title: {
            ...prev.title,
            ta: typeof r.titleTa === 'string' && r.titleTa ? r.titleTa : prev.title.ta,
            hi: typeof r.titleHi === 'string' && r.titleHi ? r.titleHi : prev.title.hi,
          },
          summary: {
            ...prev.summary,
            ta: typeof r.summaryTa === 'string' && r.summaryTa ? r.summaryTa : prev.summary.ta,
            hi: typeof r.summaryHi === 'string' && r.summaryHi ? r.summaryHi : prev.summary.hi,
          },
        }));
        setShowMultilingual(true);
        notify('ok', `Translated "${lesson.title.en}" into Tamil & Hindi.`);
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'AI enhancement failed.');
    } finally {
      setEnhancingKey('');
    }
  };

  const handleGenerateCourseQuiz = async () => {
    if (!activeCourse || !adminToken) return;
    setEnhancingKey('course:quiz');
    try {
      const digest = activeCourse.lessons
        .map((l, i) => `Lesson ${i + 1}: ${l.title.en} — ${l.summary.en}`)
        .join('\n');
      const res = await aiEnhanceNalamLesson(adminToken, {
        mode: 'quiz',
        courseTitle: activeCourse.title.en,
        targetCondition: activeCourse.targetCondition || activeCourse.category,
        lessonsDigest: digest,
      });
      if (Array.isArray(res.quiz) && res.quiz.length > 0) {
        updateActiveCourse((c) => ({ ...c, quiz: res.quiz }));
        notify('ok', `Generated ${res.quiz.length} self-check quiz questions.`);
      }
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Quiz generation failed.');
    } finally {
      setEnhancingKey('');
    }
  };

  const triggerVideoUpload = (lessonId: string | 'cover') => {
    if (!activeCourse) return;
    uploadTargetRef.current = { courseId: activeCourse.id, lessonId };
    videoFileInputRef.current?.click();
  };

  const handleVideoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = uploadTargetRef.current;
    if (!file || !target || !adminToken) return;

    if (!['video/mp4', 'video/webm', 'video/ogg'].includes(file.type)) {
      notify('err', 'Please select an MP4, WEBM, or OGG video file.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      notify(
        'err',
        'Video file exceeds 20 MB. Upload to YouTube/Google Drive/Vimeo and paste the link for permanent cloud playback.'
      );
      return;
    }

    const key = `${target.courseId}:${target.lessonId}`;
    setUploadingKey(key);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read video file.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/admin/upload-video', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      const payload = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !payload.url) {
        notify('err', payload.error || 'Video upload failed.');
        return;
      }
      if (target.lessonId === 'cover') {
        updateActiveCourse((c) => ({
          ...c,
          coverVideoUrl: payload.url,
          courseType: c.courseType === 'guide' ? 'hybrid' : c.courseType || 'video',
        }));
      } else {
        updateLesson(target.lessonId, (l) => ({
          ...l,
          videoUrl: payload.url,
          videoTitle: l.videoTitle || file.name.replace(/\.[^.]+$/, ''),
        }));
      }
      notify('ok', 'Video uploaded! Tip: For permanent storage across publishes, YouTube/Drive links are recommended.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Video upload failed.');
    } finally {
      setUploadingKey('');
    }
  };

  const toggleSpeakScript = (lessonId: string, script: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      notify('err', 'Voice preview is not supported in this browser.');
      return;
    }
    if (speakingLessonId === lessonId) {
      window.speechSynthesis.cancel();
      setSpeakingLessonId('');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(script);
    utter.rate = 0.95;
    utter.lang = 'en-IN';
    utter.onend = () => setSpeakingLessonId('');
    utter.onerror = () => setSpeakingLessonId('');
    setSpeakingLessonId(lessonId);
    window.speechSynthesis.speak(utter);
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => notify('ok', `Copied ${label}.`),
      () => notify('err', `Could not copy ${label}.`)
    );
  };

  const totalVideoLessons = activeCourse
    ? activeCourse.lessons.filter((l) => Boolean(l.videoUrl && l.videoUrl.trim())).length
    : 0;

  return (
    <div className="space-y-6">
      <input
        ref={videoFileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/ogg"
        className="hidden"
        onChange={(e) => void handleVideoFileChange(e)}
      />

      {toast && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header Bar */}
      <div className="bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[#5B21B6] text-xs font-bold uppercase tracking-wider">
            <GraduationCap className="w-4 h-4" />
            <span>Nalam Course · Video &amp; AI Course Studio</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#23084E]">
            Guided Video &amp; Step-by-Step Recovery Courses
          </h2>
          <p className="text-xs text-[#4D3F68]">
            Add YouTube, Vimeo, Google Drive, or uploaded exercise videos and generate full step-by-step recovery courses, voiceover scripts, storyboards, Tamil/Hindi translations, and quizzes using AI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAiStudio((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#23084E] to-[#5B21B6] hover:from-[#170536] hover:to-[#4C1D95] text-white text-xs font-semibold shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {showAiStudio ? 'Hide AI Studio' : 'AI Video Course Generator'}
          </button>
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E] cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => toggleMasterEnabled(e.target.checked)}
              className="accent-[#5B21B6]"
            />
            <span>{enabled ? 'Live on Website' : 'Hidden'}</span>
          </label>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-xs font-semibold text-[#4D3F68]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Defaults
          </button>
          <button
            type="button"
            onClick={() => void onSaveCms(draft, 'Nalam Course settings saved and published.')}
            disabled={savingCms}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {savingCms ? 'Saving...' : 'Save Courses'}
          </button>
        </div>
      </div>

      {/* Inline Permanent Delete Confirmation */}
      {confirmDeleteCourse && (
        <div
          role="alertdialog"
          aria-live="assertive"
          className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-red-800 flex items-center gap-1.5">
              <Trash2 className="w-4 h-4" />
              <span>Confirm Permanent Course Deletion</span>
            </div>
            <p className="text-xs sm:text-sm text-red-900">
              Permanently delete <strong>{confirmDeleteCourse.title.en}</strong>? This immediately removes it from the public website, local storage, and Cloud Firestore so it will never reappear on reload or publish.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={deletingCourseId === confirmDeleteCourse.id}
              onClick={() => setConfirmDeleteCourse(null)}
              className="px-3.5 py-2 rounded-xl bg-white border border-red-200 text-xs font-semibold text-[#23084E] hover:bg-gray-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingCourseId === confirmDeleteCourse.id}
              onClick={() => void handlePermanentDeleteCourse(confirmDeleteCourse)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {deletingCourseId === confirmDeleteCourse.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              {deletingCourseId === confirmDeleteCourse.id ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        </div>
      )}

      {/* AI Video Course Studio Drawer */}
      {showAiStudio && (
        <div className="bg-gradient-to-br from-[#FAF8FF] via-white to-[#F3EEFC] border-2 border-[#C4B5FD] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#5B21B6]">
                <Wand2 className="w-4 h-4" />
                <span>AI Treatment &amp; Exercise Video Course Builder</span>
              </div>
              <p className="text-xs text-[#4D3F68] mt-1">
                Paste any condition, treatment plan, exercise protocol, or health article. AI generates a complete multi-lesson video course with step-by-step instructions, sets/reps, safety precautions, voiceover script, camera storyboard, Tamil/Hindi text, and quiz.
              </p>
            </div>
          </div>

          {/* Preset Prompt Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#4D3F68] mr-1">Quick Topics:</span>
            {AI_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setAiContent(preset.content);
                  setAiCategory(preset.category);
                  setAiTitle(`Nalam ${preset.label} Video Course`);
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#D5C7F2] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
              >
                + {preset.label}
              </button>
            ))}
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="font-semibold text-[#23084E]">
                Treatment / Health / Exercise Content *
              </label>
              <textarea
                rows={4}
                value={aiContent}
                onChange={(e) => setAiContent(e.target.value)}
                placeholder="Paste your treatment protocol, condition description, patient rehab goals, or exercise notes here..."
                className="w-full mt-1 px-3 py-2.5 rounded-xl bg-white border border-[#D5C7F2] focus:outline-none focus:border-[#5B21B6]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label className="font-semibold text-[#4D3F68]">Course Title (optional)</label>
                <input
                  type="text"
                  value={aiTitle}
                  onChange={(e) => setAiTitle(e.target.value)}
                  placeholder="AI will suggest if blank"
                  className="w-full mt-1 px-3 py-2 rounded-lg bg-white border border-[#E5DDF5]"
                />
              </div>
              <div>
                <label className="font-semibold text-[#4D3F68]">Format</label>
                <select
                  value={aiCourseType}
                  onChange={(e) => setAiCourseType(e.target.value as NalamCourseType)}
                  className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#E5DDF5]"
                >
                  <option value="video">Video Course</option>
                  <option value="hybrid">Hybrid Video + Guide</option>
                  <option value="guide">Step-by-Step Guide</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-[#4D3F68]">Level</label>
                <select
                  value={aiLevel}
                  onChange={(e) => setAiLevel(e.target.value as NalamCourseLevel)}
                  className="w-full mt-1 px-2.5 py-2 rounded-lg bg-white border border-[#E5DDF5]"
                >
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Guided Rehab">Guided Rehab</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-[#4D3F68]">Weeks</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={aiWeeks}
                    onChange={(e) => setAiWeeks(Math.max(1, Math.min(24, Number(e.target.value) || 4)))}
                    className="w-full mt-1 px-2 py-2 rounded-lg bg-white border border-[#E5DDF5] font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#4D3F68]">Lessons</label>
                  <input
                    type="number"
                    min={2}
                    max={8}
                    value={aiLessonCount}
                    onChange={(e) =>
                      setAiLessonCount(Math.max(2, Math.min(8, Number(e.target.value) || 5)))
                    }
                    className="w-full mt-1 px-2 py-2 rounded-lg bg-white border border-[#E5DDF5] font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-[#4D3F68]">Exercise Focus Types to Include:</div>
              <div className="flex flex-wrap gap-1.5">
                {EXERCISE_FOCUS_OPTIONS.map((tag) => {
                  const active = aiFocus.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleAiFocus(tag)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                        active
                          ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                          : 'bg-white text-[#4D3F68] border-[#E5DDF5] hover:border-[#5B21B6]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 font-semibold text-[#23084E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiIncludeLanguages}
                    onChange={(e) => setAiIncludeLanguages(e.target.checked)}
                    className="accent-[#5B21B6]"
                  />
                  Include Tamil &amp; Hindi translations
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold text-[#23084E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiIncludeQuiz}
                    onChange={(e) => setAiIncludeQuiz(e.target.checked)}
                    className="accent-[#5B21B6]"
                  />
                  Generate self-check quiz
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeCourse && (
                  <button
                    type="button"
                    disabled={aiGenerating}
                    onClick={() => void handleGenerateAiCourse('append')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#5B21B6] text-[#5B21B6] hover:bg-[#F3EEFC] font-semibold disabled:opacity-60"
                  >
                    {aiGenerating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    Append to Current Course
                  </button>
                )}
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => void handleGenerateAiCourse('new')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white font-semibold disabled:opacity-60"
                >
                  {aiGenerating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {aiGenerating ? 'Generating Course...' : 'Generate New Video Course'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Course List */}
        <div className="lg:col-span-4 bg-white border border-[#E5DDF5] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#23084E]">
              Courses ({courses.length})
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAddCourse('video')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#23084E] hover:bg-[#170536] text-white text-[11px] font-semibold"
              >
                <Video className="w-3 h-3" />
                Video Course
              </button>
              <button
                type="button"
                onClick={() => handleAddCourse('guide')}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-[11px] font-semibold"
              >
                <Plus className="w-3 h-3" />
                Guide
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-[680px] overflow-y-auto pr-0.5">
            {courses.length === 0 && (
              <div className="p-5 rounded-xl bg-[#FAF8FF] border border-dashed border-[#D5C7F2] text-center space-y-2 text-xs text-[#4D3F68]">
                <p className="font-semibold text-[#23084E]">No courses published yet.</p>
                <p>Add a Video Course, generate one with AI, or restore the starter courses.</p>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#D5C7F2] hover:border-[#5B21B6] text-[#5B21B6] font-semibold"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore Default Courses
                </button>
              </div>
            )}
            {courses.map((course, idx) => {
              const selected = activeCourse?.id === course.id;
              const isVideo = courseHasVideo(course);
              const vidLessons = course.lessons.filter((l) => Boolean(l.videoUrl?.trim())).length;
              return (
                <div
                  key={course.id}
                  onClick={() => setSelectedCourseId(course.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedCourseId(course.id);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#F3EEFC] border-[#5B21B6]'
                      : 'bg-[#FAF8FF] border-[#E5DDF5] hover:border-[#C4B5FD]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-[#23084E] leading-snug">
                      {course.title.en}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        course.enabled
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {course.enabled ? 'Live' : 'Hidden'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-semibold">
                    {isVideo && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#23084E] text-white">
                        <Video className="w-2.5 h-2.5" />
                        Video{vidLessons > 0 ? ` (${vidLessons})` : ''}
                      </span>
                    )}
                    {course.aiGenerated && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-violet-100 text-[#5B21B6]">
                        <Sparkles className="w-2.5 h-2.5" />
                        AI
                      </span>
                    )}
                    {course.quiz && course.quiz.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
                        Quiz ({course.quiz.length})
                      </span>
                    )}
                    {course.title.ta?.trim() ? (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800">
                        EN + தமிழ்
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        EN only
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#4D3F68] mt-1.5">
                    <span>
                      {course.category} · {course.weeks} wks · {course.lessons.length} lessons
                    </span>
                    <span className="inline-flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveCourse(course.id, -1)}
                        className="p-0.5 rounded hover:bg-white disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === courses.length - 1}
                        onClick={() => moveCourse(course.id, 1)}
                        className="p-0.5 rounded hover:bg-white disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingCourseId === course.id}
                        onClick={() => setConfirmDeleteCourse(course)}
                        className="p-0.5 rounded text-red-600 hover:bg-red-50 disabled:opacity-30"
                        title="Permanently delete course"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Course Editor */}
        <div className="lg:col-span-8 bg-white border border-[#E5DDF5] rounded-2xl p-5 sm:p-6 space-y-5">
          {!activeCourse ? (
            <div className="py-12 text-center text-sm text-[#4D3F68] space-y-3">
              <p>
                Select a course, click <strong>Video Course</strong>, or open the{' '}
                <strong>AI Video Course Generator</strong> to build a new course.
              </p>
              {courses.length === 0 && (
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-xs font-semibold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore Default Courses
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Active Course Header & Quick Actions */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5DDF5] pb-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#5B21B6]" />
                    <h3 className="font-display text-base font-bold text-[#23084E] truncate">
                      {activeCourse.title.en}
                    </h3>
                  </div>
                  <div className="text-[11px] text-[#4D3F68]">
                    {activeCourse.lessons.length} lessons · {totalVideoLessons} videos attached ·{' '}
                    {(activeCourse.quiz || []).length} quiz questions
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] text-xs font-semibold text-[#23084E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCourse.enabled}
                      onChange={(e) =>
                        updateActiveCourse((c) => ({ ...c, enabled: e.target.checked }))
                      }
                      className="accent-emerald-600"
                    />
                    Visible
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      downloadNalamCourseGuideHtml(
                        activeCourse,
                        draft.clinicProfile.brandName.en,
                        'both'
                      )
                    }
                    title="Download printable bilingual English + Tamil course guide"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Guide (EN+த)
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadNalamCourseJson(activeCourse)}
                    title="Export course JSON backup"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateCourse(activeCourse)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    disabled={deletingCourseId === activeCourse.id}
                    onClick={() => setConfirmDeleteCourse(activeCourse)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Permanently
                  </button>
                </div>
              </div>

              {/* Editor Sub-Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5]">
                  {(
                    [
                      ['overview', 'Overview & Intro Video', Video],
                      ['lessons', `Video Lessons & Steps (${activeCourse.lessons.length})`, ListChecks],
                      ['quiz', `Self-Check Quiz (${(activeCourse.quiz || []).length})`, HelpCircle],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEditorTab(id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        editorTab === id
                          ? 'bg-[#23084E] text-white'
                          : 'text-[#4D3F68] hover:text-[#23084E]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5B21B6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMultilingual}
                    onChange={(e) => setShowMultilingual(e.target.checked)}
                    className="accent-[#5B21B6]"
                  />
                  <Languages className="w-3.5 h-3.5" />
                  Tamil / Hindi Fields
                </label>
              </div>

              {/* TAB 1: Overview & Intro Video */}
              {editorTab === 'overview' && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-[#4D3F68]">Course Title (EN)</label>
                      <input
                        type="text"
                        value={activeCourse.title.en}
                        onChange={(e) =>
                          updateActiveCourse((c) => ({
                            ...c,
                            title: { ...c.title, en: e.target.value },
                          }))
                        }
                        className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                      />
                    </div>
                    {showMultilingual && (
                      <>
                        <div>
                          <label className="font-semibold text-[#4D3F68]">Course Title (Tamil)</label>
                          <input
                            type="text"
                            value={activeCourse.title.ta || ''}
                            onChange={(e) =>
                              updateActiveCourse((c) => ({
                                ...c,
                                title: { ...c.title, ta: e.target.value },
                              }))
                            }
                            className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-[#4D3F68]">Course Title (Hindi)</label>
                          <input
                            type="text"
                            value={activeCourse.title.hi || ''}
                            onChange={(e) =>
                              updateActiveCourse((c) => ({
                                ...c,
                                title: { ...c.title, hi: e.target.value },
                              }))
                            }
                            className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                          />
                        </div>
                      </>
                    )}
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-[#4D3F68]">Subtitle / Summary (EN)</label>
                      <textarea
                        rows={2}
                        value={activeCourse.subtitle.en}
                        onChange={(e) =>
                          updateActiveCourse((c) => ({
                            ...c,
                            subtitle: { ...c.subtitle, en: e.target.value },
                          }))
                        }
                        className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                      />
                    </div>
                    {showMultilingual && (
                      <>
                        <div>
                          <label className="font-semibold text-[#4D3F68]">Subtitle (Tamil)</label>
                          <textarea
                            rows={2}
                            value={activeCourse.subtitle.ta || ''}
                            onChange={(e) =>
                              updateActiveCourse((c) => ({
                                ...c,
                                subtitle: { ...c.subtitle, ta: e.target.value },
                              }))
                            }
                            className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-[#4D3F68]">Subtitle (Hindi)</label>
                          <textarea
                            rows={2}
                            value={activeCourse.subtitle.hi || ''}
                            onChange={(e) =>
                              updateActiveCourse((c) => ({
                                ...c,
                                subtitle: { ...c.subtitle, hi: e.target.value },
                              }))
                            }
                            className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <label className="font-semibold text-[#4D3F68]">Category</label>
                      <input
                        type="text"
                        value={activeCourse.category}
                        onChange={(e) =>
                          updateActiveCourse((c) => ({ ...c, category: e.target.value }))
                        }
                        className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="font-semibold text-[#4D3F68]">Format</label>
                        <select
                          value={activeCourse.courseType || 'guide'}
                          onChange={(e) =>
                            updateActiveCourse((c) => ({
                              ...c,
                              courseType: e.target.value as NalamCourseType,
                            }))
                          }
                          className="w-full mt-1 px-2 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                        >
                          <option value="video">Video</option>
                          <option value="hybrid">Hybrid</option>
                          <option value="guide">Guide</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-[#4D3F68]">Level</label>
                        <select
                          value={activeCourse.level}
                          onChange={(e) =>
                            updateActiveCourse((c) => ({
                              ...c,
                              level: e.target.value as NalamCourseLevel,
                            }))
                          }
                          className="w-full mt-1 px-2 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                        >
                          <option value="Beginner">Beginner</option>
                          <option value="Intermediate">Intermediate</option>
                          <option value="Guided Rehab">Guided Rehab</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-[#4D3F68]">Weeks</label>
                        <input
                          type="number"
                          min={1}
                          max={52}
                          value={activeCourse.weeks}
                          onChange={(e) =>
                            updateActiveCourse((c) => ({
                              ...c,
                              weeks: Math.max(1, Number(e.target.value) || 4),
                            }))
                          }
                          className="w-full mt-1 px-2 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5] font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-semibold text-[#4D3F68]">Target Condition</label>
                      <input
                        type="text"
                        value={activeCourse.targetCondition || ''}
                        onChange={(e) =>
                          updateActiveCourse((c) => ({ ...c, targetCondition: e.target.value }))
                        }
                        placeholder="e.g., Cervical spondylosis, knee OA"
                        className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[#4D3F68]">Instructor Name</label>
                      <input
                        type="text"
                        value={activeCourse.instructorName || ''}
                        onChange={(e) =>
                          updateActiveCourse((c) => ({ ...c, instructorName: e.target.value }))
                        }
                        placeholder={draft.clinicProfile.specialistName.en}
                        className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-[#4D3F68]">Equipment Needed</label>
                      <input
                        type="text"
                        value={activeCourse.equipmentNeeded || ''}
                        onChange={(e) =>
                          updateActiveCourse((c) => ({ ...c, equipmentNeeded: e.target.value }))
                        }
                        placeholder="e.g., Chair, rolled towel, yoga mat, resistance band"
                        className="w-full mt-1 px-3 py-2 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                      />
                    </div>
                  </div>

                  {/* Intro Video */}
                  <div className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#23084E]">
                        <Clapperboard className="w-4 h-4 text-[#5B21B6]" />
                        Course Intro / Trailer Video
                      </span>
                      <button
                        type="button"
                        disabled={uploadingKey === `${activeCourse.id}:cover`}
                        onClick={() => triggerVideoUpload('cover')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#D5C7F2] hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
                      >
                        {uploadingKey === `${activeCourse.id}:cover` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Upload className="w-3 h-3" />
                        )}
                        Upload MP4/WebM
                      </button>
                    </div>
                    <input
                      type="url"
                      value={activeCourse.coverVideoUrl || ''}
                      onChange={(e) =>
                        updateActiveCourse((c) => ({ ...c, coverVideoUrl: e.target.value }))
                      }
                      placeholder="Paste YouTube, Vimeo, Google Drive, or MP4 video URL..."
                      className="w-full px-3 py-2 rounded-lg bg-white border border-[#E5DDF5]"
                    />
                    <p className="text-[11px] text-[#4D3F68]">
                      Tip: YouTube, Vimeo, or Google Drive links stay stored permanently inside your cloud CMS backup across publishes.
                    </p>
                    {activeCourse.coverVideoUrl && (
                      <SafeVideoPreview
                        url={activeCourse.coverVideoUrl}
                        title={`${activeCourse.title.en} intro`}
                      />
                    )}
                  </div>

                  {/* Outcomes & Precautions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#23084E]">Expected Outcomes</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveCourse((c) => ({
                              ...c,
                              outcomes: [...c.outcomes, ''],
                            }))
                          }
                          className="text-[11px] font-semibold text-[#5B21B6] hover:underline"
                        >
                          + Add
                        </button>
                      </div>
                      {activeCourse.outcomes.map((out, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={out}
                            onChange={(e) =>
                              updateActiveCourse((c) => ({
                                ...c,
                                outcomes: c.outcomes.map((x, j) => (j === i ? e.target.value : x)),
                              }))
                            }
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveCourse((c) => ({
                                ...c,
                                outcomes: c.outcomes.filter((_, j) => j !== i),
                              }))
                            }
                            className="p-1 text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-red-800">Safety Precautions</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveCourse((c) => ({
                              ...c,
                              precautions: [...(c.precautions || []), ''],
                            }))
                          }
                          className="text-[11px] font-semibold text-red-700 hover:underline"
                        >
                          + Add
                        </button>
                      </div>
                      {(activeCourse.precautions || []).map((prec, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={prec}
                            onChange={(e) =>
                              updateActiveCourse((c) => ({
                                ...c,
                                precautions: (c.precautions || []).map((x, j) =>
                                  j === i ? e.target.value : x
                                ),
                              }))
                            }
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-red-50/50 border border-red-200"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveCourse((c) => ({
                                ...c,
                                precautions: (c.precautions || []).filter((_, j) => j !== i),
                              }))
                            }
                            className="p-1 text-red-600 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: Lessons & Video Step-by-Step Builder */}
              {editorTab === 'lessons' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-bold text-[#23084E]">
                      Guided Video Lessons ({activeCourse.lessons.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateActiveCourse((c) => ({
                          ...c,
                          lessons: [
                            ...c.lessons,
                            {
                              id: `lesson-${Date.now()}`,
                              title: {
                                en: 'New Exercise Video Lesson',
                                ta: 'புதிய உடற்பயிற்சி பாடம்',
                                hi: 'नया व्यायाम वीडियो पाठ',
                              },
                              durationMin: 10,
                              exerciseType: 'Mobility',
                              setsReps: '3 sets × 10 reps',
                              equipment: 'None',
                              summary: { en: '', ta: '', hi: '' },
                              steps: [''],
                              keyTip: '',
                              precaution: '',
                              videoUrl: '',
                              voiceoverScript: '',
                              videoStoryboard: [],
                            },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Lesson
                    </button>
                  </div>

                  <div className="space-y-4">
                    {activeCourse.lessons.map((lesson, idx) => {
                      const stepsBusy = enhancingKey === `${lesson.id}:steps`;
                      const scriptBusy = enhancingKey === `${lesson.id}:video_script`;
                      const transBusy = enhancingKey === `${lesson.id}:translate`;
                      const uploadBusy = uploadingKey === `${activeCourse.id}:${lesson.id}`;
                      const isSpeaking = speakingLessonId === lesson.id;

                      return (
                        <div
                          key={lesson.id}
                          className="p-4 rounded-2xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-3 text-xs"
                        >
                          {/* Lesson Header */}
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-1 rounded-lg bg-[#23084E] text-white font-mono font-bold text-[11px]">
                              Lesson {idx + 1}
                            </span>
                            <input
                              type="text"
                              value={lesson.title.en}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({
                                  ...l,
                                  title: { ...l.title, en: e.target.value },
                                }))
                              }
                              placeholder="Lesson title"
                              className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] font-bold text-[#23084E]"
                            />
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                max={120}
                                value={lesson.durationMin}
                                onChange={(e) =>
                                  updateLesson(lesson.id, (l) => ({
                                    ...l,
                                    durationMin: Math.max(1, Number(e.target.value) || 5),
                                  }))
                                }
                                className="w-14 px-2 py-1.5 rounded-lg bg-white border border-[#E5DDF5] font-mono text-center"
                                title="Duration in minutes"
                              />
                              <span className="text-[11px] text-[#4D3F68]">min</span>
                            </div>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveLesson(lesson.id, -1)}
                              className="p-1.5 bg-white border border-[#E5DDF5] rounded-lg disabled:opacity-30"
                              title="Move lesson up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeCourse.lessons.length - 1}
                              onClick={() => moveLesson(lesson.id, 1)}
                              className="p-1.5 bg-white border border-[#E5DDF5] rounded-lg disabled:opacity-30"
                              title="Move lesson down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveCourse((c) => ({
                                  ...c,
                                  lessons: c.lessons.filter((l) => l.id !== lesson.id),
                                }))
                              }
                              className="p-1.5 text-red-600 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
                              title="Delete lesson"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* AI Lesson Enhancer Toolbar */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-[#5B21B6] mr-1">
                              AI Tools:
                            </span>
                            <button
                              type="button"
                              disabled={stepsBusy}
                              onClick={() => void handleEnhanceLesson(lesson, 'steps')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-100 hover:bg-violet-200 text-[#5B21B6] text-[11px] font-semibold disabled:opacity-60"
                            >
                              {stepsBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <ListChecks className="w-3 h-3" />
                              )}
                              AI Steps &amp; Dosage
                            </button>
                            <button
                              type="button"
                              disabled={scriptBusy}
                              onClick={() => void handleEnhanceLesson(lesson, 'video_script')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[11px] font-semibold disabled:opacity-60"
                            >
                              {scriptBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Clapperboard className="w-3 h-3" />
                              )}
                              AI Video Script &amp; Shots
                            </button>
                            <button
                              type="button"
                              disabled={transBusy}
                              onClick={() => void handleEnhanceLesson(lesson, 'translate')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-[11px] font-semibold disabled:opacity-60"
                            >
                              {transBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Languages className="w-3 h-3" />
                              )}
                              AI Tamil / Hindi
                            </button>
                          </div>

                          {/* Summary + Metadata */}
                          <textarea
                            rows={2}
                            value={lesson.summary.en}
                            onChange={(e) =>
                              updateLesson(lesson.id, (l) => ({
                                ...l,
                                summary: { ...l.summary, en: e.target.value },
                              }))
                            }
                            placeholder="Short lesson summary / goal"
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5]"
                          />

                          {showMultilingual && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-white border border-[#E5DDF5]">
                              <div>
                                <label className="text-[10px] font-semibold text-[#4D3F68]">
                                  Title (Tamil)
                                </label>
                                <input
                                  type="text"
                                  value={lesson.title.ta || ''}
                                  onChange={(e) =>
                                    updateLesson(lesson.id, (l) => ({
                                      ...l,
                                      title: { ...l.title, ta: e.target.value },
                                    }))
                                  }
                                  className="w-full mt-0.5 px-2 py-1 rounded bg-[#FAF8FF] border border-[#E5DDF5]"
                                />
                                <input
                                  type="text"
                                  value={lesson.summary.ta || ''}
                                  onChange={(e) =>
                                    updateLesson(lesson.id, (l) => ({
                                      ...l,
                                      summary: { ...l.summary, ta: e.target.value },
                                    }))
                                  }
                                  placeholder="Summary (Tamil)"
                                  className="w-full mt-1 px-2 py-1 rounded bg-[#FAF8FF] border border-[#E5DDF5]"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-semibold text-[#4D3F68]">
                                  Title (Hindi)
                                </label>
                                <input
                                  type="text"
                                  value={lesson.title.hi || ''}
                                  onChange={(e) =>
                                    updateLesson(lesson.id, (l) => ({
                                      ...l,
                                      title: { ...l.title, hi: e.target.value },
                                    }))
                                  }
                                  className="w-full mt-0.5 px-2 py-1 rounded bg-[#FAF8FF] border border-[#E5DDF5]"
                                />
                                <input
                                  type="text"
                                  value={lesson.summary.hi || ''}
                                  onChange={(e) =>
                                    updateLesson(lesson.id, (l) => ({
                                      ...l,
                                      summary: { ...l.summary, hi: e.target.value },
                                    }))
                                  }
                                  placeholder="Summary (Hindi)"
                                  className="w-full mt-1 px-2 py-1 rounded bg-[#FAF8FF] border border-[#E5DDF5]"
                                />
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={lesson.exerciseType || ''}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({
                                  ...l,
                                  exerciseType: e.target.value,
                                }))
                              }
                              placeholder="Type (e.g. Mobility / Strength)"
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5]"
                            />
                            <input
                              type="text"
                              value={lesson.setsReps || ''}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({ ...l, setsReps: e.target.value }))
                              }
                              placeholder="Sets/Reps (e.g. 3 × 10 · Hold 5s)"
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5]"
                            />
                            <input
                              type="text"
                              value={lesson.equipment || ''}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({ ...l, equipment: e.target.value }))
                              }
                              placeholder="Equipment (e.g. Towel / Chair)"
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5]"
                            />
                          </div>

                          {/* Lesson Video URL & Upload */}
                          <div className="p-3 rounded-xl bg-white border border-[#E5DDF5] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#23084E]">
                                <Video className="w-3.5 h-3.5 text-[#5B21B6]" />
                                Exercise Video (YouTube / Vimeo / Google Drive / MP4)
                              </span>
                              <button
                                type="button"
                                disabled={uploadBusy}
                                onClick={() => triggerVideoUpload(lesson.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F3EEFC] hover:bg-[#E5DDF5] text-[#5B21B6] text-[11px] font-semibold"
                              >
                                {uploadBusy ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Upload className="w-3 h-3" />
                                )}
                                Upload Video
                              </button>
                            </div>
                            <input
                              type="url"
                              value={lesson.videoUrl || ''}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({ ...l, videoUrl: e.target.value }))
                              }
                              placeholder="https://www.youtube.com/watch?v=... or Vimeo / Drive / MP4 URL"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                            />
                            {lesson.videoUrl && (
                              <SafeVideoPreview url={lesson.videoUrl} title={lesson.title.en} />
                            )}
                          </div>

                          {/* Step-by-Step Instructions */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#23084E]">
                                Step-by-Step Guided Exercise Instructions ({(lesson.steps || []).length})
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateLesson(lesson.id, (l) => ({
                                    ...l,
                                    steps: [...(l.steps || []), ''],
                                  }))
                                }
                                className="text-[11px] font-semibold text-[#5B21B6] hover:underline"
                              >
                                + Add Step
                              </button>
                            </div>
                            {(lesson.steps || []).map((step, sIdx) => (
                              <div key={sIdx} className="flex items-center gap-1.5">
                                <span className="w-5 h-5 rounded-full bg-[#F3EEFC] text-[#5B21B6] font-mono font-bold text-[10px] flex items-center justify-center shrink-0">
                                  {sIdx + 1}
                                </span>
                                <input
                                  type="text"
                                  value={step}
                                  onChange={(e) =>
                                    updateLesson(lesson.id, (l) => ({
                                      ...l,
                                      steps: (l.steps || []).map((x, j) =>
                                        j === sIdx ? e.target.value : x
                                      ),
                                    }))
                                  }
                                  placeholder={`Step ${sIdx + 1} instruction`}
                                  className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateLesson(lesson.id, (l) => ({
                                      ...l,
                                      steps: (l.steps || []).filter((_, j) => j !== sIdx),
                                    }))
                                  }
                                  className="p-1 text-red-600 hover:bg-red-50 rounded"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>

                          {/* Voiceover Script & Storyboard */}
                          <div className="p-3 rounded-xl bg-white border border-[#E5DDF5] space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#23084E]">
                                <Volume2 className="w-3.5 h-3.5 text-[#5B21B6]" />
                                Guided Video Voiceover Script
                              </span>
                              {lesson.voiceoverScript && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleSpeakScript(lesson.id, lesson.voiceoverScript || '')
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F3EEFC] text-[#5B21B6] text-[10px] font-semibold"
                                  >
                                    {isSpeaking ? (
                                      <>
                                        <Square className="w-2.5 h-2.5" />
                                        Stop Voice
                                      </>
                                    ) : (
                                      <>
                                        <Play className="w-2.5 h-2.5" />
                                        Preview Voice
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyText(lesson.voiceoverScript || '', 'voiceover script')
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[#E5DDF5] text-[#23084E] text-[10px] font-semibold"
                                  >
                                    <Copy className="w-2.5 h-2.5" />
                                    Copy
                                  </button>
                                </div>
                              )}
                            </div>
                            <textarea
                              rows={2}
                              value={lesson.voiceoverScript || ''}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({
                                  ...l,
                                  voiceoverScript: e.target.value,
                                }))
                              }
                              placeholder="Spoken coaching narration used when recording the video or playing guided audio on the website..."
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]"
                            />
                            {lesson.videoStoryboard && lesson.videoStoryboard.length > 0 && (
                              <div className="space-y-1 pt-1">
                                <div className="text-[10px] font-bold uppercase tracking-wide text-indigo-700">
                                  Camera / Recording Shot Guide:
                                </div>
                                <ul className="list-disc pl-4 text-[11px] text-[#4D3F68] space-y-0.5">
                                  {lesson.videoStoryboard.map((shot, si) => (
                                    <li key={si}>{shot}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>

                          {/* Tip & Precaution */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={lesson.keyTip}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({ ...l, keyTip: e.target.value }))
                              }
                              placeholder="Physio key tip"
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5]"
                            />
                            <input
                              type="text"
                              value={lesson.precaution || ''}
                              onChange={(e) =>
                                updateLesson(lesson.id, (l) => ({
                                  ...l,
                                  precaution: e.target.value,
                                }))
                              }
                              placeholder="Safety precaution / when to stop"
                              className="px-2.5 py-1.5 rounded-lg bg-red-50/40 border border-red-200"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: Self-Check Quiz */}
              {editorTab === 'quiz' && (
                <div className="space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-bold text-[#23084E]">
                      Patient Self-Check Quiz ({(activeCourse.quiz || []).length})
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={enhancingKey === 'course:quiz'}
                        onClick={() => void handleGenerateCourseQuiz()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-100 hover:bg-violet-200 text-[#5B21B6] font-semibold disabled:opacity-60"
                      >
                        {enhancingKey === 'course:quiz' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        AI Generate Quiz
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const q: NalamCourseQuizQuestion = {
                            id: `quiz-${Date.now()}`,
                            question: 'When should you pause an exercise during home practice?',
                            options: [
                              'When sharp or radiating pain occurs',
                              'Never, push through severe pain',
                              'Only after finishing all reps',
                              'When feeling relaxed',
                            ],
                            correctIndex: 0,
                            explanation: 'Always stop immediately if sharp pain, dizziness, or numbness appears.',
                          };
                          updateActiveCourse((c) => ({ ...c, quiz: [...(c.quiz || []), q] }));
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#5B21B6] text-white font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Question
                      </button>
                    </div>
                  </div>

                  {(activeCourse.quiz || []).length === 0 ? (
                    <div className="p-8 text-center rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] text-[#4D3F68]">
                      No quiz questions yet. Click <strong>AI Generate Quiz</strong> to create 3 patient-friendly self-check questions automatically.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {(activeCourse.quiz || []).map((q, qi) => (
                        <div
                          key={q.id}
                          className="p-4 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#5B21B6]">Q{qi + 1}</span>
                            <input
                              type="text"
                              value={q.question}
                              onChange={(e) =>
                                updateActiveCourse((c) => ({
                                  ...c,
                                  quiz: (c.quiz || []).map((item) =>
                                    item.id === q.id ? { ...item, question: e.target.value } : item
                                  ),
                                }))
                              }
                              className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DDF5] font-semibold"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveCourse((c) => ({
                                  ...c,
                                  quiz: (c.quiz || []).filter((item) => item.id !== q.id),
                                }))
                              }
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.options.map((opt, oi) => (
                              <div key={oi} className="flex items-center gap-1.5">
                                <input
                                  type="radio"
                                  name={`correct-${q.id}`}
                                  checked={q.correctIndex === oi}
                                  onChange={() =>
                                    updateActiveCourse((c) => ({
                                      ...c,
                                      quiz: (c.quiz || []).map((item) =>
                                        item.id === q.id ? { ...item, correctIndex: oi } : item
                                      ),
                                    }))
                                  }
                                  className="accent-emerald-600"
                                  title="Mark as correct answer"
                                />
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) =>
                                    updateActiveCourse((c) => ({
                                      ...c,
                                      quiz: (c.quiz || []).map((item) =>
                                        item.id === q.id
                                          ? {
                                              ...item,
                                              options: item.options.map((o, j) =>
                                                j === oi ? e.target.value : o
                                              ),
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5]"
                                />
                              </div>
                            ))}
                          </div>
                          <input
                            type="text"
                            value={q.explanation || ''}
                            onChange={(e) =>
                              updateActiveCourse((c) => ({
                                ...c,
                                quiz: (c.quiz || []).map((item) =>
                                  item.id === q.id
                                    ? { ...item, explanation: e.target.value }
                                    : item
                                ),
                              }))
                            }
                            placeholder="Explanation shown after patient answers"
                            className="w-full px-2.5 py-1 rounded-lg bg-white border border-[#E5DDF5]"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
