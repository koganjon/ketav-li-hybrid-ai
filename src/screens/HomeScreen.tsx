import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  BookPlus,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  FileUp,
  Flame,
  GraduationCap,
  Keyboard,
  Layers,
  Pencil,
  PenLine,
  Pin,
  Play,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CourseCoverType,
  CourseNotebook,
  CourseSubNotebook,
  CourseTopic,
  HandwritingProfile,
  ScreenId,
  TopicTag,
} from '../types';
import {
  COURSE_SPINE_COLORS,
  getCourseActiveSubNotebook,
  getCourseActiveTopic,
  getCourseTotalPageCount,
} from '../data/initialData';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import {
  getActiveWeakConceptsForCourse,
  getCourseMasteryStats,
  getDifficultyHebrewLabel,
  getRecommendedDifficulty,
  type StudyMasteryStore,
} from '../engine/studyMastery';
import { CourseCoverIllustration, LimeUnderline, SparkIcon } from '../components/KetavBrand';
import { LivingInkCompanion } from '../components/LivingInkCompanion';
import { PersonalInkText } from '../components/PersonalInkText';
import { getTodayHebrewLabel } from '../engine/dateUtils';
import {
  formatSemesterLabel,
  getTopicTagLabel,
  useLanguage,
} from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';
import { ProactiveBriefingSection } from '../components/ProactiveBriefingSection';
import type { ExamModeTab } from '../components/ExamModeModal';
import {
  computeProactiveBriefing,
  createInitialProactiveStore,
  type ExamStudyPlanTask,
  type ProactiveInsight,
  type ProactiveStore,
} from '../engine/proactiveIntelligence';
import { loadPersonalMemory } from '../engine/personalAiMemory';

interface HomeScreenProps {
  userName: string;
  onUpdateUserName: (name: string) => void;
  courses: CourseNotebook[];
  activeCourse: CourseNotebook;
  profile: HandwritingProfile;
  dnaStore: HandwritingDNAStore;
  studyMastery: StudyMasteryStore;
  solvedCount: number;
  onSelectCourse: (courseId: string) => void;
  onOpenCourseDetail: (courseId: string) => void;
  onSelectHierarchy: (
    courseId: string,
    notebookId?: string,
    topicId?: string,
    pageIndex?: number,
    initialAiScope?: 'page' | 'notebook' | 'materials',
  ) => void;
  onStartPracticeTopic: (
    courseId: string,
    pageNotes: string,
    topic: string,
    targetWeakConcept?: string,
  ) => void;
  onAddCourse: (opts: {
    title: string;
    subtitle?: string;
    code?: string;
    semester?: string;
    spineColor?: string;
    coverType?: CourseCoverType;
    startBlank?: boolean;
  }) => void;
  onDeleteCourse: (courseId: string) => void;
  onOpenPrivateAi?: () => void;
  privateAiStatusLabel?: string;
  vaultUnlocked?: boolean;
  hasVaultEnvelope?: boolean;
  onLoadDemoCourses?: () => void;
  showLoadDemoCourses?: boolean;
  onOpenQuickGuide?: () => void;
  onNavigate: (screen: ScreenId) => void;
  proactiveStore?: ProactiveStore;
  onUpsertExamDate?: (courseId: string, examDateIso: string, label?: string) => void;
  onRemoveExamDate?: (courseId: string) => void;
  onSnoozeProactiveInsight?: (insightId: string) => void;
  onDismissProactiveInsight?: (insightId: string) => void;
  onRestoreHiddenProactiveInsights?: () => void;
  onToggleProactiveEnabled?: (enabled: boolean) => void;
  onToggleExamPlanTask?: (taskId: string) => void;
  onOpenExamModeForCourse?: (courseId: string, tab: ExamModeTab) => void;
  onEnrichProactiveInsight?: (insight: ProactiveInsight) => void;
  onOpenQuickInk?: () => void;
}

const TAG_BADGE_CLASSES: Record<TopicTag, string> = {
  בסיסי: 'bg-[#E5F0DC] dark:bg-[#193529] text-[#28501F] dark:text-[#A3E635] border-[#C5DBA8] dark:border-[#34614A]',
  חשוב: 'bg-[#F8EAD2] dark:bg-amber-950/60 text-[#7D4B16] dark:text-amber-300 border-[#E7C998] dark:border-amber-800/70',
  מתקדם: 'bg-[#ECE7F6] dark:bg-violet-950/60 text-[#4C367C] dark:text-violet-300 border-[#D3C6EB] dark:border-violet-800/70',
};

const COVER_OPTIONS: Array<{ type: CourseCoverType; labelHe: string; labelEn: string; color: string }> = [
  { type: 'opto', labelHe: 'אופטיקה ופיזיקה', labelEn: 'Optics & Physics', color: COURSE_SPINE_COLORS.opto },
  { type: 'ml', labelHe: 'מדעי המחשב / AI', labelEn: 'Computer Science / AI', color: COURSE_SPINE_COLORS.ml },
  { type: 'os', labelHe: 'מערכות ותוכנה', labelEn: 'Systems & Software', color: COURSE_SPINE_COLORS.os },
  { type: 'prob', labelHe: 'מתמטיקה והסתברות', labelEn: 'Math & Probability', color: COURSE_SPINE_COLORS.prob },
  { type: 'custom', labelHe: 'קורס כללי', labelEn: 'General Course', color: COURSE_SPINE_COLORS.custom },
];

export function HomeScreen({
  userName,
  onUpdateUserName,
  courses,
  activeCourse,
  dnaStore,
  studyMastery,
  solvedCount,
  onOpenCourseDetail,
  onSelectHierarchy,
  onStartPracticeTopic,
  onAddCourse,
  onDeleteCourse,
  onOpenPrivateAi,
  privateAiStatusLabel,
  vaultUnlocked,
  hasVaultEnvelope,
  onLoadDemoCourses,
  showLoadDemoCourses,
  onOpenQuickGuide,
  onNavigate,
  proactiveStore,
  onUpsertExamDate,
  onRemoveExamDate,
  onSnoozeProactiveInsight,
  onDismissProactiveInsight,
  onRestoreHiddenProactiveInsights,
  onToggleProactiveEnabled,
  onToggleExamPlanTask,
  onOpenExamModeForCourse,
  onEnrichProactiveInsight,
  onOpenQuickInk,
}: HomeScreenProps) {
  const { lang, isRtl, t } = useLanguage();
  const { reducedMotion, inkFocusMode, celebration } = useInkPreferences();
  const [homeInkPhase, setHomeInkPhase] = useState<'arrive' | 'explore' | 'idle'>(() =>
    reducedMotion || inkFocusMode ? 'idle' : 'arrive',
  );
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newSemester, setNewSemester] = useState("סמסטר א'");
  const [newCoverType, setNewCoverType] = useState<CourseCoverType>('custom');
  const [startBlank, setStartBlank] = useState(true);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(userName);
  const [quickStartDismissed, setQuickStartDismissed] = useState<boolean>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('ketavli_quickstart_dismissed_v1') : null;
      if (saved === '1') return true;
      if (saved === '0') return false;
      return courses.length > 1 || dnaStore.learnedCount > 0;
    } catch {
      return courses.length > 1 || dnaStore.learnedCount > 0;
    }
  });

  // Choreograph 01 Arrival (waves & greets) -> 02 Explore (moves around handwriting preview w/ pencil) -> quiet idle
  useEffect(() => {
    if (reducedMotion || inkFocusMode) {
      setHomeInkPhase('idle');
      return;
    }
    setHomeInkPhase('arrive');
    const exploreTimer = window.setTimeout(() => setHomeInkPhase('explore'), 3200);
    const settleTimer = window.setTimeout(() => setHomeInkPhase('idle'), 9200);
    return () => {
      window.clearTimeout(exploreTimer);
      window.clearTimeout(settleTimer);
    };
  }, [reducedMotion, inkFocusMode]);

  const handleDismissQuickStart = () => {
    setQuickStartDismissed(true);
    try {
      window.localStorage.setItem('ketavli_quickstart_dismissed_v1', '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleOpenQuickStart = () => {
    setQuickStartDismissed(false);
    try {
      window.localStorage.setItem('ketavli_quickstart_dismissed_v1', '0');
    } catch {
      // ignore storage errors
    }
  };

  const activeSubNb = getCourseActiveSubNotebook(activeCourse);
  const activeTopic = getCourseActiveTopic(activeCourse);
  const activePageIdx = activeTopic?.activePageIndex ?? activeCourse.activePageIndex ?? 0;
  const activeTopicPages = activeTopic?.pages || activeCourse.pages || [];
  const activePage = activeTopicPages[activePageIdx] || activeTopicPages[0];
  const activeTotalCoursePages = getCourseTotalPageCount(activeCourse);

  const focusQueue = useMemo(() => {
    const items: Array<{
      course: CourseNotebook;
      notebook: CourseSubNotebook;
      topic: CourseTopic;
      priority: number;
    }> = [];

    for (const c of courses) {
      for (const nb of c.notebooks || []) {
        for (const t of nb.topics) {
          if (t.pinned || t.tag === 'חשוב' || t.tag === 'מתקדם') {
            const priority = (t.pinned ? 10 : 0) + (t.tag === 'חשוב' ? 5 : 2);
            items.push({ course: c, notebook: nb, topic: t, priority });
          }
        }
      }
    }

    return items.sort((a, b) => b.priority - a.priority).slice(0, 4);
  }, [courses]);

  const handleCreateCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddCourse({
      title: newTitle.trim(),
      subtitle:
        newSubtitle.trim() ||
        (startBlank
          ? t('מחברת אישית נקייה', 'Clean personal notebook')
          : t('סיכומי הרצאות ותרגול', 'Lecture notes & practice')),
      code: newCode.trim(),
      semester: newSemester,
      coverType: newCoverType,
      spineColor: COURSE_SPINE_COLORS[newCoverType],
      startBlank,
    });
    setNewTitle('');
    setNewSubtitle('');
    setNewCode('');
    setStartBlank(true);
    setShowNewModal(false);
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateUserName(nameDraft.trim());
    setIsEditingName(false);
  };

  const greetingText = userName
    ? t(`שלום, ${userName}.`, `Hello, ${userName}.`)
    : t('שלום!', 'Hello!');
  const activePreviewBullets =
    activePage && activePage.bullets.length > 0
      ? activePage.bullets.slice(0, 2)
      : activeCourse.handwrittenBullets.length > 0
        ? activeCourse.handwrittenBullets.slice(0, 2)
        : [
            t(
              'דף נקי ומוכן לכתיבה, שרטוט וסיכום הרצאות.',
              'Blank page ready for writing, sketching, and lecture notes.',
            ),
          ];
  const activePreviewFormula = activePage?.formula || activeCourse.featuredFormula;
  const activeTopicTitle = activeTopic?.title || activeCourse.handwrittenTitle || activeCourse.title;

  const activeTopicNotesText = activeTopicPages
    .flatMap((p) => [p.title, ...p.bullets, p.formula, ...p.afterBullets])
    .filter(Boolean)
    .join('\n');

  const activeCourseStats = getCourseMasteryStats(studyMastery, activeCourse.id);
  const recommendedDiffLabel = getDifficultyHebrewLabel(
    getRecommendedDifficulty(activeCourseStats),
    lang,
  );
  const activeWeakConcepts = getActiveWeakConceptsForCourse(studyMastery, activeCourse.id);
  const topWeakConcept = activeWeakConcepts[0] || getActiveWeakConceptsForCourse(studyMastery)[0];

  const effectiveProactiveStore = proactiveStore || createInitialProactiveStore();
  const personalMemorySnapshot = useMemo(() => loadPersonalMemory(), [courses.length]);

  const proactiveBriefing = useMemo(
    () =>
      computeProactiveBriefing({
        courses,
        mastery: studyMastery,
        memoryStore: personalMemorySnapshot,
        proactiveStore: effectiveProactiveStore,
        lang,
        inkFocusMode,
      }),
    [courses, studyMastery, personalMemorySnapshot, effectiveProactiveStore, lang, inkFocusMode],
  );

  const getCourseNotesExcerpt = (courseId: string): string => {
    const target = courses.find((c) => c.id === courseId) || activeCourse;
    const targetTopic = getCourseActiveTopic(target);
    const targetPages = targetTopic?.pages || target.pages || [];
    const compiled = targetPages
      .flatMap((p) => [p.title, ...p.bullets, p.formula, ...p.afterBullets])
      .filter(Boolean)
      .join('\n');
    return compiled || target.slideBullets.join('\n');
  };

  const handleRunProactiveAction = (insight: ProactiveInsight) => {
    if (insight.primaryActionKind === 'practice') {
      onStartPracticeTopic(
        insight.courseId,
        getCourseNotesExcerpt(insight.courseId),
        insight.targetWeakConcept || insight.courseTitle,
        insight.targetWeakConcept,
      );
      return;
    }
    if (insight.primaryActionKind === 'exam-cheatsheet') {
      onOpenExamModeForCourse?.(insight.courseId, 'cheatsheet');
      return;
    }
    if (insight.primaryActionKind === 'exam-flashcards') {
      onOpenExamModeForCourse?.(insight.courseId, 'flashcards');
      return;
    }
    if (insight.primaryActionKind === 'exam-mock') {
      onOpenExamModeForCourse?.(insight.courseId, 'exam');
      return;
    }
    onSelectHierarchy(
      insight.courseId,
      insight.notebookId,
      insight.topicId,
      insight.pageIndex ?? 0,
    );
  };

  const handleRunPlanTask = (task: ExamStudyPlanTask) => {
    if (task.actionKind === 'practice') {
      onStartPracticeTopic(
        task.courseId,
        getCourseNotesExcerpt(task.courseId),
        task.targetWeakConcept || task.courseTitle,
        task.targetWeakConcept,
      );
      return;
    }
    if (task.actionKind === 'exam-cheatsheet') {
      onOpenExamModeForCourse?.(task.courseId, 'cheatsheet');
      return;
    }
    if (task.actionKind === 'exam-flashcards') {
      onOpenExamModeForCourse?.(task.courseId, 'flashcards');
      return;
    }
    if (task.actionKind === 'exam-mock') {
      onOpenExamModeForCourse?.(task.courseId, 'exam');
      return;
    }
    onSelectHierarchy(task.courseId, task.notebookId, task.topicId, task.pageIndex ?? 0);
  };

  return (
    <div className="flex-1 bg-ketav-page min-h-screen overflow-y-auto px-5 sm:px-8 lg:px-10 py-7">
      <div className="max-w-[1120px] mx-auto space-y-6">
        {/* Top Personalized Greeting & Quick Actions */}
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-1.5 text-start">
            <div className="text-xs text-[#6B7280] dark:text-[#9AB1A6] font-medium">{getTodayHebrewLabel(lang)}</div>
            <div className="inline-block">
              {isEditingName ? (
                <form onSubmit={handleSaveName} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder={t('השם שלך...', 'Your name...')}
                    autoFocus
                    className="rounded-xl border border-[#84CC16] bg-white dark:bg-[#11201B] px-3 py-1.5 text-xl font-bold text-[#0B2A1E] dark:text-[#F0F7F3] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
                  >
                    {t('שמור', 'Save')}
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2.5">
                  <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tracking-tight">
                    {greetingText}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(userName);
                      setIsEditingName(true);
                    }}
                    title={t('התאם שם אישי', 'Edit your name')}
                    className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3] hover:bg-white/80 dark:hover:bg-[#1A3028] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <LimeUnderline className="w-40 h-3.5 mt-0.5" />
            </div>
            <p className="text-sm sm:text-base text-[#586A61] dark:text-[#9AB1A6] pt-0.5">
              {t(
                'מה נלמד היום? ממשיכים מהנקודה האחרונה או מייבאים סיכום חדש.',
                'What are we learning today? Continue where you left off or import a new summary.',
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {homeInkPhase === 'arrive' && !celebration && (
              <LivingInkCompanion
                behavior="arrive"
                size="md"
                showAura
                message={
                  userName.trim()
                    ? t(`היי ${userName.trim()}! אני Ink`, `Hi ${userName.trim()}! I'm Ink`)
                    : t('היי! אני Ink', "Hi! I'm Ink")
                }
                subMessage={t('מוכן ללמוד איתך היום', 'Ready to study with you today')}
                forceBubble
                onPrimaryClick={() => {
                  setHomeInkPhase('explore');
                  onOpenQuickInk?.();
                }}
              />
            )}
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-semibold transition-colors shadow-xs cursor-pointer whitespace-nowrap"
            >
              <BookPlus className="w-4 h-4 text-[#A3E635] dark:text-[#093626]" />
              <span>{t('קורס חדש', 'New Course')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('convert')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#FAF7F0] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileUp className="w-4 h-4 text-[#093626] dark:text-[#A3E635]" />
              <span>{t('המרת מסמך לכתב יד', 'Convert Document')}</span>
            </button>
          </div>
        </header>

        {/* Quiet Inline Status Strip (Zero Technical/Private Jargon) */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-y border-[#E6E0D2] dark:border-[#233B32] text-xs text-[#4B5E55] dark:text-[#9AB1A6]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <button
              type="button"
              onClick={() => onNavigate('handwriting')}
              className="inline-flex items-center gap-1.5 hover:text-[#093626] dark:hover:text-[#F0F7F3] transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>
                {dnaStore.learnedCount > 0 || dnaStore.wordCount > 0
                  ? t(
                      `כתב היד שלך: ${dnaStore.overallKnowledge}% · ${dnaStore.learnedCount}/${dnaStore.totalTrackedCount}`,
                      `Your handwriting: ${dnaStore.overallKnowledge}% · ${dnaStore.learnedCount}/${dnaStore.totalTrackedCount}`,
                    )
                  : t(
                      'כתב היד שלך: 0% · לחצו לכיול מהיר',
                      'Your handwriting: 0% · Click for quick calibration',
                    )}
              </span>
            </button>

            {solvedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[#112A20] dark:text-[#EAF3EE] font-mono-num">
                <Target className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>
                  {t(`${solvedCount} תרגילים נפתרו`, `${solvedCount} problems solved`)}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-4">
            {quickStartDismissed && (
              <button
                type="button"
                onClick={handleOpenQuickStart}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#A3E635] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>{t('התחלה מהירה', 'Quick Start')}</span>
              </button>
            )}
            {onOpenQuickGuide && (
              <button
                type="button"
                onClick={onOpenQuickGuide}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#093626] dark:text-[#A3E635] hover:underline cursor-pointer"
              >
                <Keyboard className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>{t('קיצורים ועט חכם', 'Stylus & Shortcuts')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Dismissible 30-Second Quick-Start Onboarding Strip */}
        {!quickStartDismissed && (
          <section className="rounded-[22px] bg-[#FAF7F0] dark:bg-[#11201B] border border-[#DCE4D2] dark:border-[#243D33] p-4 sm:p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <h2 className="text-sm font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t('התחלה מהירה ב-30 שניות', '30-Second Quick Start')}
                </h2>
                <span className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] hidden sm:inline">
                  {t(
                    '· 3 צעדים להפיק את המקסימום מכתב-לי',
                    '· 3 steps to get the most out of Ketav-Li',
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {onOpenQuickGuide && (
                  <button
                    type="button"
                    onClick={onOpenQuickGuide}
                    className="text-[11px] font-semibold text-[#093626] dark:text-[#A3E635] hover:underline cursor-pointer"
                  >
                    {t('לכל הקיצורים', 'All shortcuts')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDismissQuickStart}
                  title={t('הסתר מדריך התחלה', 'Hide quick start guide')}
                  className="p-1 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#EFECE3] dark:hover:bg-[#1C332B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('handwriting')}
                className="flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#F3F8EC] dark:hover:bg-[#1B312A] border border-[#E5DEC9] dark:border-[#243D33] hover:border-[#84CC16] transition-all text-start cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] flex items-center justify-center shrink-0">
                  <PenLine className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t(
                      `1. למדו את כתב היד (${dnaStore.overallKnowledge}%)`,
                      `1. Train your handwriting (${dnaStore.overallKnowledge}%)`,
                    )}
                  </div>
                  <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                    {t(
                      '3 שורות קצרות או סריקת דף בכתב יד',
                      '3 short lines or scan a handwritten page',
                    )}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('convert')}
                className="flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#F3F8EC] dark:hover:bg-[#1B312A] border border-[#E5DEC9] dark:border-[#243D33] hover:border-[#84CC16] transition-all text-start cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] flex items-center justify-center shrink-0">
                  <FileUp className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('2. המירו מצגת או PDF', '2. Convert slides or PDF')}
                  </div>
                  <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                    {t(
                      'עם שמירה על שרטוטים ונוסחאות',
                      'Preserving diagrams, tables & formulas',
                    )}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectHierarchy(activeCourse.id)}
                className="flex items-center gap-3 p-3 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#F3F8EC] dark:hover:bg-[#1B312A] border border-[#E5DEC9] dark:border-[#243D33] hover:border-[#84CC16] transition-all text-start cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('3. כתבו במחברת עם הסוכן Ink', '3. Write in notebook with Ink Agent')}
                  </div>
                  <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                    {t(
                      'לאסו סביב נוסחה ← הסבר, בדוק, שרטט',
                      'Lasso around a formula → Explain, Check, Sketch',
                    )}
                  </div>
                </div>
              </button>
            </div>
          </section>
        )}

        {/* Daily Proactive Study Briefing ($0 Local Engine + On-Demand AI Enrichment) */}
        {proactiveStore && (
          <ProactiveBriefingSection
            courses={courses}
            activeCourseId={activeCourse.id}
            proactiveStore={effectiveProactiveStore}
            briefing={proactiveBriefing}
            onRunInsightPrimaryAction={handleRunProactiveAction}
            onEnrichInsightWithAi={(insight) => {
              if (onEnrichProactiveInsight) {
                onEnrichProactiveInsight(insight);
              } else {
                onSelectHierarchy(
                  insight.courseId,
                  insight.notebookId,
                  insight.topicId,
                  insight.pageIndex ?? 0,
                  'page',
                );
              }
            }}
            onRunPlanTask={handleRunPlanTask}
            onTogglePlanTask={(taskId) => onToggleExamPlanTask?.(taskId)}
            onUpsertExamDate={(courseId, examDateIso, label) =>
              onUpsertExamDate?.(courseId, examDateIso, label)
            }
            onRemoveExamDate={(courseId) => onRemoveExamDate?.(courseId)}
            onSnoozeInsight={(id) => onSnoozeProactiveInsight?.(id)}
            onDismissInsight={(id) => onDismissProactiveInsight?.(id)}
            onRestoreHidden={() => onRestoreHiddenProactiveInsights?.()}
            onToggleEnabled={(enabled) => onToggleProactiveEnabled?.(enabled)}
            onOpenExamModeForCourse={(courseId, tab) =>
              onOpenExamModeForCourse?.(courseId, tab)
            }
          />
        )}

        {/* Continue Where You Left Off (Hierarchical Resume) + Targeted Practice */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
              <Play className={`w-4 h-4 text-[#65A30D] dark:text-[#A3E635] ${isRtl ? 'rotate-180' : ''}`} />
              <h2>{t('המשך מאיפה שעצרת', 'Continue Where You Left Off')}</h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenCourseDetail(activeCourse.id)}
              className="text-xs font-semibold text-[#093626] dark:text-[#A3E635] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>{t('כל מחברות הקורס', 'All course notebooks')}</span>
              {isRtl ? (
                <ChevronLeft className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Active Handwritten Page Card with Peeking Explore Ink Companion */}
            <div className="lg:col-span-8 relative bg-white/95 dark:bg-[#11201B] rounded-[22px] border border-[#DFD8CA] dark:border-[#243D33] shadow-[0_10px_28px_rgba(9,54,38,0.06)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.35)] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              <div className="sm:col-span-7 relative bg-lined-paper-tight rounded-xl border border-[#E5DEC9] dark:border-[#2B4339] p-4 space-y-2.5 text-start min-h-[210px] flex flex-col justify-center">
                {/* Ink peeks around the edge of the handwriting preview & playfully traces with a pencil */}
                {homeInkPhase !== 'arrive' && (
                  <div
                    className={`hidden sm:block absolute -top-5 ${
                      homeInkPhase === 'explore'
                        ? isRtl
                          ? '-start-4'
                          : '-end-4'
                        : isRtl
                          ? 'start-2'
                          : 'end-2'
                    } z-20 transition-all duration-500`}
                  >
                    <LivingInkCompanion
                      behavior={celebration ? 'celebrate' : homeInkPhase === 'explore' ? 'explore' : 'idle'}
                      inkState={celebration ? 'complete' : 'idle'}
                      size="md"
                      showPencil={homeInkPhase === 'explore'}
                      peekDirection={isRtl ? 'left' : 'right'}
                      message={
                        celebration
                          ? celebration.message || t('כל הכבוד!', 'Great job!')
                          : homeInkPhase === 'explore'
                            ? t('מתרגל את סגנון הכתב שלך...', 'Tracing your handwriting style...')
                            : t('מוכן להמשיך במחברת?', 'Ready to continue in your notebook?')
                      }
                      forceBubble={Boolean(celebration) || homeInkPhase === 'explore'}
                      onPrimaryClick={onOpenQuickInk}
                      actions={[
                        {
                          id: 'open-nb',
                          label: t('פתח מחברת', 'Open Notebook'),
                          primary: true,
                          onClick: () =>
                            onSelectHierarchy(
                              activeCourse.id,
                              activeSubNb?.id,
                              activeTopic?.id,
                              activePageIdx,
                            ),
                        },
                      ]}
                    />
                  </div>
                )}
                <div className="flex justify-center">
                  <PersonalInkText
                    text={activePage?.title || activeTopicTitle}
                    dna={dnaStore}
                    sizePx={22}
                    className="justify-center"
                  />
                </div>
                <ul className="text-xs text-[#284237] space-y-1.5 ps-3 list-disc">
                  {activePreviewBullets.map((b, i) => (
                    <li key={i}>
                      <PersonalInkText text={b} dna={dnaStore} sizePx={16} />
                    </li>
                  ))}
                </ul>
                {activePreviewFormula && (
                  <div
                    dir="ltr"
                    className="border-2 border-[#84CC16] bg-[#F5FCE8]/75 rounded-lg py-1.5 px-3 flex justify-center"
                  >
                    <PersonalInkText
                      text={activePreviewFormula}
                      dna={dnaStore}
                      sizePx={17}
                      inkColor="#112A20"
                      className="justify-center"
                    />
                  </div>
                )}
              </div>

              <div className="sm:col-span-5 flex flex-col justify-between h-full py-1 space-y-4">
                <div className="space-y-2.5 text-start">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280] dark:text-[#9AB1A6]">
                    <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{activeCourse.title}</span>
                    {activeSubNb && (
                      <>
                        <span>/</span>
                        <span>{activeSubNb.title}</span>
                      </>
                    )}
                    {activeTopic && (
                      <span
                        className={`ms-auto px-2 py-0.5 rounded-md border text-[10px] font-medium ${TAG_BADGE_CLASSES[activeTopic.tag]}`}
                      >
                        {getTopicTagLabel(activeTopic.tag, lang)}
                      </span>
                    )}
                  </div>

                  <div className="text-lg font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] leading-snug">
                    {activeTopicTitle}
                  </div>

                  <div className="text-xs text-[#586A61] dark:text-[#9AB1A6] font-mono-num">
                    {t(
                      `דף ${activePageIdx + 1} מתוך ${Math.max(1, activeTopicPages.length)} בנושא · ${activeTotalCoursePages} דפים בקורס`,
                      `Page ${activePageIdx + 1} of ${Math.max(1, activeTopicPages.length)} in topic · ${activeTotalCoursePages} pages in course`,
                    )}
                  </div>

                  <div className="w-full h-2 bg-[#ECE7DC] dark:bg-[#1E362D] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#84CC16] rounded-full transition-all"
                      style={{ width: `${Math.max(12, activeCourse.progressPct)}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectHierarchy(
                        activeCourse.id,
                        activeSubNb?.id,
                        activeTopic?.id,
                        activePageIdx,
                      )
                    }
                    className="w-full py-2.5 px-4 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>{t('המשך במחברת', 'Continue in Notebook')}</span>
                    {isRtl ? (
                      <ChevronLeft className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCourseDetail(activeCourse.id)}
                    className="w-full py-2 px-4 rounded-xl bg-[#FAF8F3] dark:bg-[#172B24] hover:bg-[#F1EDE2] dark:hover:bg-[#1F382F] border border-[#DFD8CA] dark:border-[#264237] text-xs font-medium text-[#112A20] dark:text-[#EAF3EE] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#586A61] dark:text-[#A3E635]" />
                    <span>{t('פתח מרחב קורס', 'Open Course Space')}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* AI Adaptive Practice Recommendation Card */}
            <div className="lg:col-span-4 bg-[#E6EFE2] dark:bg-[#132920] rounded-[22px] border border-[#CFE0C8] dark:border-[#274939] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3 text-start">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-9 h-9 rounded-xl bg-white/85 dark:bg-[#1C3A2D] border border-[#C6DDA8] dark:border-[#325E48] flex items-center justify-center">
                    <SparkIcon className="w-4 h-4" color="#84CC16" />
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/85 dark:bg-[#1C3A2D] border border-[#C6DDA8] dark:border-[#325E48] text-[#093626] dark:text-[#ECFDF5] font-mono-num">
                      <Brain className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>
                        {t(
                          `שליטה ${activeCourseStats.masteryScore}%`,
                          `Mastery ${activeCourseStats.masteryScore}%`,
                        )}
                      </span>
                    </span>
                    {activeCourseStats.streak > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FEF3C7] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-700/60 text-[#92400E] dark:text-amber-300 font-mono-num">
                        <Flame className="w-3 h-3" />
                        <span>{activeCourseStats.streak}</span>
                      </span>
                    )}
                  </div>
                </div>

                <h3 className="text-xl font-bold text-[#0B2A1E] dark:text-[#F0F7F3] leading-snug">
                  {topWeakConcept
                    ? t(
                        `מומלץ לחזק: ${topWeakConcept.concept}`,
                        `Recommended focus: ${topWeakConcept.concept}`,
                      )
                    : t(
                        `רוצה לתרגל את ${activeTopicTitle}?`,
                        `Want to practice ${activeTopicTitle}?`,
                      )}
                </h3>

                <p className="text-xs text-[#435B4D] dark:text-[#B4C8BE] leading-relaxed">
                  {topWeakConcept ? (
                    lang === 'en' ? (
                      <>
                        Ketav-Li noticed it is worth reinforcing{' '}
                        <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{topWeakConcept.concept}</span>{' '}
                        in {topWeakConcept.courseTitle} — targeted practice at{' '}
                        <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{recommendedDiffLabel}</span>{' '}
                        level.
                      </>
                    ) : (
                      <>
                        המערכת זיהתה שעדיף לחזק כעת את{' '}
                        <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{topWeakConcept.concept}</span>{' '}
                        בקורס {topWeakConcept.courseTitle} — תרגול ממוקד ברמת{' '}
                        <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{recommendedDiffLabel}</span>.
                      </>
                    )
                  ) : lang === 'en' ? (
                    <>
                      Generate an adaptive{' '}
                      <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{recommendedDiffLabel}</span>{' '}
                      question from{' '}
                      <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{activeCourse.title}</span> with
                      Socratic hints and handwriting checking.
                    </>
                  ) : (
                    <>
                      יצירת שאלה אדפטיבית ברמת{' '}
                      <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{recommendedDiffLabel}</span> מתוך{' '}
                      <span className="font-semibold text-[#093626] dark:text-[#A3E635]">{activeCourse.title}</span> עם רמזים
                      סוקרטיים ובדיקת כתב יד.
                    </>
                  )}
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    onStartPracticeTopic(
                      topWeakConcept ? topWeakConcept.courseId : activeCourse.id,
                      activeTopicNotesText || activeCourse.slideBullets.join('\n'),
                      topWeakConcept ? topWeakConcept.concept : activeTopicTitle,
                      topWeakConcept?.concept,
                    )
                  }
                  className="w-full py-3 px-4 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {topWeakConcept ? (
                    <Target className="w-4 h-4 text-[#A3E635] dark:text-[#093626]" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[#A3E635] dark:text-[#093626]" />
                  )}
                  <span>
                    {topWeakConcept
                      ? t('תרגל חולשה ממוקדת', 'Practice Targeted Concept')
                      : t('תרגל אותי על נושא זה', 'Practice This Topic')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Pinned & Exam-Priority Focus Topics Across All Courses */}
        {focusQueue.length > 0 && (
          <section className="space-y-3.5">
            <div className="flex items-center gap-2 text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
              <Pin className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <h2>{t('נושאים מוצמדים ולחזרה', 'Pinned & Review Topics')}</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {focusQueue.map(({ course, notebook, topic }) => (
                <button
                  key={`${course.id}-${topic.id}`}
                  type="button"
                  onClick={() =>
                    onSelectHierarchy(
                      course.id,
                      notebook.id,
                      topic.id,
                      topic.activePageIndex ?? 0,
                    )
                  }
                  className="bg-white/95 dark:bg-[#11201B] hover:bg-white dark:hover:bg-[#172B24] rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] hover:border-[#84CC16] p-4 text-start space-y-2.5 transition-all shadow-2xs hover:shadow-sm cursor-pointer flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#586A61] dark:text-[#9AB1A6] truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: course.spineColor || '#093626' }}
                        />
                        <span className="truncate">{course.title}</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-medium shrink-0 ${TAG_BADGE_CLASSES[topic.tag]}`}
                      >
                        {getTopicTagLabel(topic.tag, lang)}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] line-clamp-1">
                      {topic.title}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#F1EDE3] dark:border-[#233B32] text-[11px] text-[#6B7280] dark:text-[#9AB1A6]">
                    <span>{notebook.title}</span>
                    <span className="text-[#093626] dark:text-[#A3E635] font-semibold">
                      {t('פתח דף ←', 'Open page →')}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Courses Quick Grid Linking to Course Detail & Full Library */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
              <Layers className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
              <h2>{t('הקורסים שלי', 'My Courses')}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {showLoadDemoCourses && onLoadDemoCourses && (
                <button
                  type="button"
                  onClick={onLoadDemoCourses}
                  className="px-3 py-1.5 min-h-[38px] rounded-xl bg-white dark:bg-[#152721] hover:bg-[#FAF7F0] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>
                    {t(
                      'טען קורסי הדגמה (אופטיקה, ML, הסתברות)',
                      'Load Demo Courses (Optics, ML, Probability)',
                    )}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('courses')}
                className="flex items-center gap-1 text-xs font-semibold text-[#093626] dark:text-[#A3E635] hover:underline cursor-pointer"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>{t('לספריית הקורסים המלאה', 'Full Course Library')}</span>
                {isRtl ? (
                  <ChevronLeft className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {courses.map((course) => {
              const totalPg = getCourseTotalPageCount(course);
              const nbCount = course.notebooks?.length || 1;
              return (
                <div
                  key={course.id}
                  onClick={() => onOpenCourseDetail(course.id)}
                  className="group relative bg-notebook-cover rounded-[22px] border border-[#DFD8CA] dark:border-[#243D33] shadow-[0_12px_28px_rgba(9,54,38,0.07)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.38)] hover:shadow-[0_18px_36px_rgba(9,54,38,0.13)] dark:hover:border-[#84CC16]/50 hover:-translate-y-0.5 transition-all duration-200 p-5 pe-6 text-start overflow-hidden cursor-pointer flex flex-col justify-between min-h-[260px]"
                >
                  <div
                    className="absolute top-0 bottom-0 end-0 w-3 shadow-inner"
                    style={{
                      backgroundColor:
                        course.spineColor || COURSE_SPINE_COLORS[course.coverType] || '#5F7D65',
                    }}
                    aria-hidden="true"
                  />

                  {courses.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCourse(course.id);
                      }}
                      title={t('מחק קורס', 'Delete course')}
                      aria-label={t(`מחק קורס ${course.title}`, `Delete course ${course.title}`)}
                      className="absolute top-3.5 end-5 z-20 p-1.5 rounded-lg bg-white/80 dark:bg-[#0D1A15]/90 text-[#6B7280] dark:text-[#9AB1A6] hover:text-red-600 dark:hover:text-red-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <div className="space-y-0.5">
                    {course.code && (
                      <div className="text-[11px] font-mono-num text-[#6B7280] dark:text-[#9AB1A6]">{course.code}</div>
                    )}
                    <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3] group-hover:text-[#093626] dark:group-hover:text-[#A3E635]">
                      {course.title}
                    </h3>
                    <p className="text-xs text-[#6B7280] dark:text-[#9AB1A6] truncate">{course.subtitle}</p>
                  </div>

                  <div className="py-2">
                    <CourseCoverIllustration type={course.coverType} />
                  </div>

                  <div className="pt-2.5 border-t border-[#E2DDD0] dark:border-[#243D33] flex items-center justify-between text-xs text-[#586A61] dark:text-[#9AB1A6]">
                    <span className="font-mono-num">
                      {t(
                        `${nbCount} מחברות · ${totalPg} דפים`,
                        `${nbCount} notebooks · ${totalPg} pages`,
                      )}
                    </span>
                    <span className="text-[#093626] dark:text-[#A3E635] font-semibold opacity-60 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
                      {t('כניסה לקורס', 'Open course')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Create New Course Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNewModal(false)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-md p-6 space-y-4 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('פתיחת קורס חדש', 'Create New Course')}
              </h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCourse} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#9AB1A6]">
                  {t('שם הקורס', 'Course Name')}
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={t('לדוגמה: פיזיקה קוונטית 1', 'e.g., Quantum Physics 1')}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#8A9991] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#84CC16]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#9AB1A6]">
                    {t('קוד קורס', 'Course Code')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    placeholder="361-1-1090"
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#8A9991] px-3 py-2 text-sm text-left font-mono-num focus:outline-none dark:focus:border-[#84CC16]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#9AB1A6]">
                    {t('סמסטר', 'Semester')}
                  </label>
                  <select
                    value={newSemester}
                    onChange={(e) => setNewSemester(e.target.value)}
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] px-3 py-2 text-sm bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] focus:outline-none"
                  >
                    <option value="סמסטר א'">{formatSemesterLabel("סמסטר א'", lang)}</option>
                    <option value="סמסטר ב'">{formatSemesterLabel("סמסטר ב'", lang)}</option>
                    <option value="סמסטר קיץ">{formatSemesterLabel('סמסטר קיץ', lang)}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#9AB1A6]">
                  {t('תיאור קצר', 'Short Description')}
                </label>
                <input
                  type="text"
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder={t('סיכומי הרצאות ותרגילים', 'Lecture summaries & exercises')}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#8A9991] px-3.5 py-2 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#84CC16]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#9AB1A6]">
                  {t('איור וצבע שדרה', 'Cover & Spine Color')}
                </label>
                <div className="flex flex-wrap gap-2">
                  {COVER_OPTIONS.map((opt) => (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setNewCoverType(opt.type)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        newCoverType === opt.type
                          ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] font-semibold'
                          : 'bg-[#FAF9F5] dark:bg-[#152721] border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: opt.color }}
                      />
                      <span>{t(opt.labelHe, opt.labelEn)}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => setStartBlank(true)}
                  className={`p-2.5 rounded-xl border text-start cursor-pointer transition-colors ${
                    startBlank
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] font-semibold'
                      : 'bg-[#FAF9F5] dark:bg-[#152721] border-[#E2DDD0] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE]'
                  }`}
                >
                  {t('מחברת ריקה ומוכנה', 'Blank ready notebook')}
                </button>
                <button
                  type="button"
                  onClick={() => setStartBlank(false)}
                  className={`p-2.5 rounded-xl border text-start cursor-pointer transition-colors ${
                    !startBlank
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] font-semibold'
                      : 'bg-[#FAF9F5] dark:bg-[#152721] border-[#E2DDD0] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE]'
                  }`}
                >
                  {t('עם תבנית פתיחה ונוסחה', 'With starter template & formula')}
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-xl text-sm text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] cursor-pointer"
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-sm font-semibold hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] cursor-pointer"
                >
                  {t('צור קורס', 'Create Course')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
