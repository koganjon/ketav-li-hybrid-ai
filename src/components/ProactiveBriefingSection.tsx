import React, { useMemo, useState } from 'react';
import {
  BellOff,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileWarning,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type { CourseNotebook } from '../types';
import type { ExamModeTab } from './ExamModeModal';
import {
  formatShortCalendarDate,
  toLocalIsoDate,
  type CourseExamCountdown,
  type DetectedExamSuggestion,
  type ExamStudyPlanTask,
  type ProactiveBriefing,
  type ProactiveCategory,
  type ProactiveInsight,
  type ProactiveStore,
  type ProactiveUrgency,
} from '../engine/proactiveIntelligence';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';

type FilterTab = 'all' | ProactiveCategory;

interface ProactiveBriefingSectionProps {
  courses: CourseNotebook[];
  activeCourseId: string;
  proactiveStore: ProactiveStore;
  briefing: ProactiveBriefing;
  onRunInsightPrimaryAction: (insight: ProactiveInsight) => void;
  onEnrichInsightWithAi: (insight: ProactiveInsight) => void;
  onRunPlanTask: (task: ExamStudyPlanTask) => void;
  onTogglePlanTask: (taskId: string) => void;
  onUpsertExamDate: (courseId: string, examDateIso: string, label?: string) => void;
  onRemoveExamDate: (courseId: string) => void;
  onSnoozeInsight: (insightId: string) => void;
  onDismissInsight: (insightId: string) => void;
  onRestoreHidden: () => void;
  onToggleEnabled: (enabled: boolean) => void;
  onOpenExamModeForCourse: (courseId: string, tab: ExamModeTab) => void;
}

export function ProactiveBriefingSection({
  courses,
  activeCourseId,
  proactiveStore,
  briefing,
  onRunInsightPrimaryAction,
  onEnrichInsightWithAi,
  onRunPlanTask,
  onTogglePlanTask,
  onUpsertExamDate,
  onRemoveExamDate,
  onSnoozeInsight,
  onDismissInsight,
  onRestoreHidden,
  onToggleEnabled,
  onOpenExamModeForCourse,
}: ProactiveBriefingSectionProps) {
  const { lang, t } = useLanguage();
  const { inkFocusMode, toggleInkFocusMode } = useInkPreferences();

  const [filter, setFilter] = useState<FilterTab>('all');
  const [showExamForm, setShowExamForm] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    activeCourseId || courses[0]?.id || '',
  );
  const [examDateDraft, setExamDateDraft] = useState<string>(() => {
    const inSevenDays = Date.now() + 7 * 24 * 60 * 60 * 1000;
    return toLocalIsoDate(inSevenDays);
  });
  const [examLabelDraft, setExamLabelDraft] = useState<string>('');
  const [focusExpanded, setFocusExpanded] = useState(false);
  const [activePlanCourseId, setActivePlanCourseId] = useState<string | null>(null);

  const isEnabled = proactiveStore.preferences.enabled;
  const minDateIso = useMemo(() => toLocalIsoDate(Date.now()), []);

  const counts = useMemo(() => {
    let spaced = 0;
    let exam = 0;
    let gap = 0;
    for (const item of briefing.insights) {
      if (item.category === 'spaced-review') spaced += 1;
      else if (item.category === 'exam-prep') exam += 1;
      else if (item.category === 'notebook-gap') gap += 1;
    }
    return {
      all: briefing.insights.length,
      'spaced-review': spaced,
      'exam-prep': exam,
      'notebook-gap': gap,
    };
  }, [briefing.insights]);

  const filteredInsights = useMemo(() => {
    const list =
      filter === 'all'
        ? briefing.insights
        : briefing.insights.filter((item) => item.category === filter);
    return list.slice(0, 4);
  }, [briefing.insights, filter]);

  const upcomingCountdowns: CourseExamCountdown[] = useMemo(
    () => briefing.examCountdowns.filter((c) => c.daysRemaining <= 21),
    [briefing.examCountdowns],
  );

  const selectedCountdown: CourseExamCountdown | null = useMemo(() => {
    if (upcomingCountdowns.length === 0) return null;
    if (activePlanCourseId) {
      const match = upcomingCountdowns.find((c) => c.courseId === activePlanCourseId);
      if (match) return match;
    }
    return upcomingCountdowns[0];
  }, [upcomingCountdowns, activePlanCourseId]);

  const scheduledExamsList = useMemo(() => {
    const courseById = new Map(courses.map((c) => [c.id, c]));
    return Object.values(proactiveStore.exams)
      .map((ex) => ({
        exam: ex,
        course: courseById.get(ex.courseId),
      }))
      .filter((row): row is { exam: typeof row.exam; course: CourseNotebook } => Boolean(row.course))
      .sort((a, b) => a.exam.examDateIso.localeCompare(b.exam.examDateIso));
  }, [courses, proactiveStore.exams]);

  const handleSubmitExamDate = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = selectedCourseId || courses[0]?.id;
    if (!targetId || !examDateDraft) return;
    onUpsertExamDate(targetId, examDateDraft, examLabelDraft);
    setExamLabelDraft('');
    setShowExamForm(false);
    setActivePlanCourseId(targetId);
  };

  const renderCategoryLabel = (category: ProactiveCategory) => {
    switch (category) {
      case 'spaced-review':
        return {
          icon: <Target className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />,
          label: t('חזרה מרווחת', 'Spaced review'),
        };
      case 'exam-prep':
        return {
          icon: <Calendar className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635] shrink-0" />,
          label: t('הכנה למבחן', 'Exam prep'),
        };
      case 'notebook-gap':
        return {
          icon: <FileWarning className="w-3.5 h-3.5 text-[#9A5B13] dark:text-amber-300 shrink-0" />,
          label: t('פער במחברת', 'Notebook gap'),
        };
    }
  };

  const renderUrgencyLabel = (urgency: ProactiveUrgency) => {
    if (urgency === 'high') {
      return (
        <span className="text-[#9A3412] dark:text-amber-300 font-semibold">
          {t('דחוף', 'Priority')}
        </span>
      );
    }
    if (urgency === 'medium') {
      return (
        <span className="text-[#093626] dark:text-[#A3E635] font-medium">
          {t('מומלץ היום', 'Recommended today')}
        </span>
      );
    }
    return (
      <span className="text-[#586A61] dark:text-[#9AB1A6]">
        {t('להשלמה', 'When ready')}
      </span>
    );
  };

  // Focus Mode calm 1-line summary unless student explicitly expands it
  if (inkFocusMode && !focusExpanded) {
    return (
      <section
        aria-label={t('התדריך הפרואקטיבי', 'Proactive Study Briefing')}
        className="rounded-2xl bg-[#FAF7F0] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 text-xs text-[#435B4D] dark:text-[#A9BEB3] min-w-0">
          <BellOff className="w-4 h-4 text-[#586A61] dark:text-[#9AB1A6] shrink-0" />
          <span className="font-semibold text-[#0B2A1E] dark:text-[#F0F7F3] whitespace-nowrap">
            {t('מצב מיקוד שקט פעיל', 'Quiet Focus Mode active')}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate tabular-nums">
            {briefing.insights.length > 0
              ? t(
                  `${briefing.insights.length} תובנות ממתינות כשתרצה לבדוק`,
                  `${briefing.insights.length} study insights waiting when you are ready`,
                )
              : t(
                  'אין תובנות דחופות כרגע',
                  'No urgent study insights right now',
                )}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setFocusExpanded(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#093626] dark:text-[#A3E635] hover:bg-white dark:hover:bg-[#192F27] border border-[#DFD8CA] dark:border-[#243D33] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span>{t('הצג תדריך', 'Show briefing')}</span>
          </button>
          <button
            type="button"
            onClick={toggleInkFocusMode}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{t('צא ממצב מיקוד', 'Exit Focus')}</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={t('התדריך הפרואקטיבי שלך', 'Your Proactive Study Briefing')}
      className="rounded-[22px] bg-[#FAF7F0] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-5 sm:p-6 space-y-5"
    >
      {/* Header Row: Editorial title + calm inline controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 text-start min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
            <h2 className="text-lg font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tracking-tight">
              {t('התדריך הפרואקטיבי שלך', 'Your Proactive Study Briefing')}
            </h2>
          </div>
          <p className="text-xs text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
            {t(
              'ניתוח מקומי חינמי של חזרות מרווחות, תאריכי מבחנים ופערים במחברות · העשרת AI רק בלחיצה.',
              'Free local analysis of spaced reviews, exam countdowns, and notebook gaps · AI enrichment only on click.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedCourseId((prev) => prev || activeCourseId || courses[0]?.id || '');
              setShowExamForm((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showExamForm
                ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635]'
                : 'bg-white dark:bg-[#152721] hover:bg-[#F3F8EC] dark:hover:bg-[#1B312A] text-[#093626] dark:text-[#EAF3EE] border-[#DFD8CA] dark:border-[#243D33]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>
              {scheduledExamsList.length > 0
                ? t(`תאריכי מבחנים (${scheduledExamsList.length})`, `Exam dates (${scheduledExamsList.length})`)
                : t('הגדר תאריך מבחן', 'Set exam date')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleEnabled(!isEnabled)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white dark:bg-[#152721] hover:bg-[#F3EFE5] dark:hover:bg-[#1B312A] text-[#435B4D] dark:text-[#B4C8BE] border border-[#DFD8CA] dark:border-[#243D33] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isEnabled ? (
              <>
                <PauseCircle className="w-3.5 h-3.5" />
                <span>{t('השהה תובנות', 'Pause insights')}</span>
              </>
            ) : (
              <>
                <PlayCircle className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>{t('הפעל תובנות', 'Resume insights')}</span>
              </>
            )}
          </button>

          {inkFocusMode && focusExpanded && (
            <button
              type="button"
              onClick={() => setFocusExpanded(false)}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span>{t('כווץ', 'Collapse')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Exam Date Manager (Zero Heavy Modals) */}
      {showExamForm && (
        <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] p-4 space-y-3.5">
          <form onSubmit={handleSubmitExamDate} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4 space-y-1 text-start">
              <label className="block text-xs font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('קורס', 'Course')}
              </label>
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="w-full rounded-lg border border-[#DFD8CA] dark:border-[#2A473B] bg-[#FAF7F0] dark:bg-[#0F1E19] px-3 py-2 text-xs text-[#0B2A1E] dark:text-[#F0F7F3] focus:outline-none focus:border-[#84CC16]"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3 space-y-1 text-start">
              <label className="block text-xs font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('תאריך מבחן', 'Exam date')}
              </label>
              <input
                type="date"
                min={minDateIso}
                value={examDateDraft}
                onChange={(e) => setExamDateDraft(e.target.value)}
                required
                className="w-full rounded-lg border border-[#DFD8CA] dark:border-[#2A473B] bg-[#FAF7F0] dark:bg-[#0F1E19] px-3 py-2 text-xs text-[#0B2A1E] dark:text-[#F0F7F3] tabular-nums focus:outline-none focus:border-[#84CC16]"
              />
            </div>

            <div className="sm:col-span-3 space-y-1 text-start">
              <label className="block text-xs font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('תיאור קצר (אופציונלי)', 'Label (optional)')}
              </label>
              <input
                type="text"
                value={examLabelDraft}
                onChange={(e) => setExamLabelDraft(e.target.value)}
                placeholder={t("למשל: מועד א' / בוחן אמצע", 'e.g. Midterm / Final')}
                maxLength={48}
                className="w-full rounded-lg border border-[#DFD8CA] dark:border-[#2A473B] bg-[#FAF7F0] dark:bg-[#0F1E19] px-3 py-2 text-xs text-[#0B2A1E] dark:text-[#F0F7F3] focus:outline-none focus:border-[#84CC16]"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-2">
              <button
                type="submit"
                className="w-full py-2 px-3 rounded-lg bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                {t('שמור מועד', 'Save date')}
              </button>
            </div>
          </form>

          {scheduledExamsList.length > 0 && (
            <div className="pt-3 border-t border-[#ECE7DC] dark:border-[#233B32] space-y-1.5">
              <div className="text-[11px] font-semibold text-[#586A61] dark:text-[#9AB1A6] text-start">
                {t('מועדים שמורים:', 'Scheduled exams:')}
              </div>
              <div className="divide-y divide-[#F1EDE3] dark:divide-[#1F352D]">
                {scheduledExamsList.map(({ exam, course }) => (
                  <div
                    key={exam.courseId}
                    className="flex items-center justify-between gap-3 py-1.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-[#0B2A1E] dark:text-[#F0F7F3] min-w-0">
                      <span className="font-semibold truncate">{course.title}</span>
                      <span aria-hidden="true" className="text-[#8A9991]">·</span>
                      <span className="tabular-nums text-[#435B4D] dark:text-[#B4C8BE]">
                        {formatShortCalendarDate(exam.examDateIso, lang)}
                      </span>
                      {exam.label && (
                        <>
                          <span aria-hidden="true" className="text-[#8A9991]">·</span>
                          <span className="text-[#586A61] dark:text-[#9AB1A6]">{exam.label}</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveExamDate(exam.courseId)}
                      title={t('הסר תאריך מבחן', 'Remove exam date')}
                      className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#F7F4EC] dark:hover:bg-[#1C332B] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Auto-detected exam date suggestion from personal memory */}
      {isEnabled && briefing.examSuggestions.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#CFE0C8] dark:border-[#2B4E3E] px-4 py-3 space-y-2">
          {briefing.examSuggestions.map((sug: DetectedExamSuggestion) => (
            <div
              key={sug.id}
              className="flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="text-start min-w-0">
                <span className="font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t(
                    `זוהה מועד מבחן אפשרי ב-${sug.courseTitle}: ${formatShortCalendarDate(sug.examDateIso, lang)}`,
                    `Detected possible exam in ${sug.courseTitle}: ${formatShortCalendarDate(sug.examDateIso, lang)}`,
                  )}
                </span>
                <span className="text-[#586A61] dark:text-[#9AB1A6] ms-2">
                  {t('להוסיף לתוכנית ההכנה?', 'Add to your study plan?')}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpsertExamDate(sug.courseId, sug.examDateIso)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('אשר והוסף', 'Confirm date')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissInsight(sug.id)}
                  className="px-2 py-1.5 rounded-lg text-xs text-[#586A61] dark:text-[#9AB1A6] hover:text-[#0B2A1E] dark:hover:text-[#F0F7F3] cursor-pointer whitespace-nowrap"
                >
                  {t('התעלם', 'Ignore')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Paused State */}
      {!isEnabled ? (
        <div className="rounded-xl bg-white/80 dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#586A61] dark:text-[#9AB1A6]">
          <span>
            {t(
              'התובנות הפרואקטיביות מושהות כרגע. תוכל להפעיל אותן בחזרה בכל עת.',
              'Proactive insights are currently paused. You can resume them whenever you like.',
            )}
          </span>
          <button
            type="button"
            onClick={() => onToggleEnabled(true)}
            className="px-3 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] font-semibold cursor-pointer whitespace-nowrap"
          >
            {t('הפעל מחדש', 'Resume now')}
          </button>
        </div>
      ) : (
        <>
          {/* Interactive Segmented Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label={t('סינון תובנות פרואקטיביות', 'Filter proactive insights')}
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#EFECE3] dark:bg-[#0D1A15] border border-[#E4DEC9] dark:border-[#1E352C]"
            >
              {(
                [
                  { id: 'all', label: t('הכל', 'All'), count: counts.all },
                  {
                    id: 'spaced-review',
                    label: t('חזרה מרווחת', 'Spaced review'),
                    count: counts['spaced-review'],
                  },
                  { id: 'exam-prep', label: t('מבחנים', 'Exams'), count: counts['exam-prep'] },
                  {
                    id: 'notebook-gap',
                    label: t('פערים במחברת', 'Notebook gaps'),
                    count: counts['notebook-gap'],
                  },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'bg-white dark:bg-[#193028] text-[#093626] dark:text-[#F0F7F3] shadow-2xs'
                        : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#0B2A1E] dark:hover:text-[#F0F7F3]'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>

            {briefing.hiddenCount > 0 && (
              <button
                type="button"
                onClick={onRestoreHidden}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#A3E635] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="tabular-nums">
                  {t(
                    `שחזר ${briefing.hiddenCount} מוסתרות`,
                    `Restore ${briefing.hiddenCount} hidden`,
                  )}
                </span>
              </button>
            )}
          </div>

          {/* Adaptive Exam Study Plan Panel (shown when an exam is within 21 days) */}
          {selectedCountdown && (filter === 'all' || filter === 'exam-prep') && (
            <div className="rounded-2xl bg-white dark:bg-[#152721] border border-[#CFE0C8] dark:border-[#29493A] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 text-start">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#586A61] dark:text-[#9AB1A6] tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                    <span className="font-semibold text-[#093626] dark:text-[#A3E635]">
                      {t('תוכנית הכנה אוטומטית למבחן', 'Adaptive Exam Study Plan')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortCalendarDate(selectedCountdown.examDateIso, lang)}</span>
                    {selectedCountdown.label && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedCountdown.label}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tabular-nums">
                    {selectedCountdown.daysRemaining === 0
                      ? t(
                          `${selectedCountdown.courseTitle} — המבחן היום`,
                          `${selectedCountdown.courseTitle} — Exam today`,
                        )
                      : selectedCountdown.daysRemaining === 1
                        ? t(
                            `${selectedCountdown.courseTitle} — המבחן מחר`,
                            `${selectedCountdown.courseTitle} — Exam tomorrow`,
                          )
                        : t(
                            `${selectedCountdown.courseTitle} — בעוד ${selectedCountdown.daysRemaining} ימים`,
                            `${selectedCountdown.courseTitle} — In ${selectedCountdown.daysRemaining} days`,
                          )}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {upcomingCountdowns.length > 1 && (
                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F4F1EA] dark:bg-[#0D1A15]">
                      {upcomingCountdowns.map((cd) => (
                        <button
                          key={cd.courseId}
                          type="button"
                          onClick={() => setActivePlanCourseId(cd.courseId)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            cd.courseId === selectedCountdown.courseId
                              ? 'bg-white dark:bg-[#193028] text-[#093626] dark:text-[#F0F7F3]'
                              : 'text-[#586A61] dark:text-[#9AB1A6]'
                          }`}
                        >
                          {cd.courseTitle}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="text-end tabular-nums">
                    <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                      {t('מוכנות משוערת', 'Estimated readiness')}
                    </div>
                    <div className="text-base font-extrabold text-[#093626] dark:text-[#A3E635]">
                      {selectedCountdown.readinessPct}%
                    </div>
                  </div>
                </div>
              </div>

              <div className="w-full h-1.5 bg-[#ECE7DC] dark:bg-[#1E362D] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#84CC16] rounded-full transition-all duration-300"
                  style={{ width: `${selectedCountdown.readinessPct}%` }}
                />
              </div>

              <div className="divide-y divide-[#F1EDE3] dark:divide-[#20382F]">
                {selectedCountdown.tasks.map((task) => (
                  <div
                    key={task.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1 text-start">
                      <button
                        type="button"
                        onClick={() => onTogglePlanTask(task.id)}
                        aria-label={
                          task.completed
                            ? t('סמן כלא הושלם', 'Mark incomplete')
                            : t('סמן משימה כהושלמה', 'Mark task complete')
                        }
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          task.completed
                            ? 'bg-[#093626] dark:bg-[#A3E635] border-[#093626] dark:border-[#A3E635] text-white dark:text-[#093626]'
                            : 'border-[#C8C0AE] dark:border-[#36584A] bg-white dark:bg-[#0F1E19] hover:border-[#84CC16]'
                        }`}
                      >
                        {task.completed && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-[#586A61] dark:text-[#A3E635] tabular-nums">
                            {task.dayLabel}
                          </span>
                          <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                          <span
                            className={`font-bold ${
                              task.completed
                                ? 'line-through text-[#7B8B82] dark:text-[#6E857B]'
                                : 'text-[#0B2A1E] dark:text-[#F0F7F3]'
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                          {task.subtitle}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRunPlanTask(task)}
                      className="px-3 py-1.5 rounded-lg bg-[#F4F1EA] dark:bg-[#1B312A] hover:bg-[#E7F0DD] dark:hover:bg-[#234136] text-[#093626] dark:text-[#EAF3EE] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {task.actionKind === 'practice'
                        ? t('תרגל', 'Practice')
                        : task.actionKind === 'exam-cheatsheet'
                          ? t('דף נוסחאות', 'Formula sheet')
                          : task.actionKind === 'exam-flashcards'
                            ? t('כרטיסיות', 'Flashcards')
                            : task.actionKind === 'exam-mock'
                              ? t('סימולציה', 'Mock exam')
                              : t('פתח נושא', 'Open topic')}
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenExamModeForCourse(selectedCountdown.courseId, 'cheatsheet')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#093626] dark:text-[#A3E635] hover:underline cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{t('פתח מצב מבחן מלא לקורס', 'Open full Exam Mode')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Ranked Proactive Insight Cards */}
          {filteredInsights.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredInsights.map((insight) => {
                const cat = renderCategoryLabel(insight.category);
                return (
                  <article
                    key={insight.id}
                    className="rounded-2xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] p-4 sm:p-5 flex flex-col justify-between gap-4 text-start"
                  >
                    <div className="space-y-2">
                      {/* Clean unboxed typographic metadata row (zero pills) */}
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0 text-[#435B4D] dark:text-[#B4C8BE]">
                          {cat.icon}
                          <span className="font-semibold text-[#0B2A1E] dark:text-[#F0F7F3] whitespace-nowrap">
                            {cat.label}
                          </span>
                          <span aria-hidden="true">·</span>
                          {renderUrgencyLabel(insight.urgency)}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSnoozeInsight(insight.id)}
                            title={t('נדניק ל-24 שעות', 'Snooze for 24 hours')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Clock className="w-3 h-3" />
                            <span>{t("24ש'", '24h')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDismissInsight(insight.id)}
                            title={t('סמן כטופל והסתר', 'Dismiss insight')}
                            aria-label={t('הסתר תובנה', 'Dismiss insight')}
                            className="p-1 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:text-[#0B2A1E] dark:hover:text-[#F0F7F3] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <h3 className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3] leading-snug">
                        {insight.title}
                      </h3>

                      <p className="text-xs text-[#435B4D] dark:text-[#B4C8BE] leading-relaxed">
                        {insight.reason}
                      </p>

                      <div className="text-[11px] text-[#6B7280] dark:text-[#8CA49A] tabular-nums">
                        {insight.metaLine}
                      </div>
                    </div>

                    {/* Action Row: 1 primary local action + 1 explicit click-only AI enrichment action */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1EDE3] dark:border-[#20382F]">
                      <button
                        type="button"
                        onClick={() => onRunInsightPrimaryAction(insight)}
                        className="px-3.5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {insight.primaryActionLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEnrichInsightWithAi(insight)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F1EA] dark:bg-[#1B312A] hover:bg-[#E7F0DD] dark:hover:bg-[#234136] text-[#093626] dark:text-[#EAF3EE] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{insight.aiEnrichLabel}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-white/85 dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] px-4 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-[#435B4D] dark:text-[#B4C8BE]">
                <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <span>
                  {filter === 'exam-prep'
                    ? t(
                        'עדיין לא הוגדרו תאריכי מבחנים — הוסף מועד כדי לבנות תוכנית הכנה יומית אוטומטית.',
                        'No exam dates scheduled yet — add an exam date to generate an adaptive daily plan.',
                      )
                    : t(
                        'הכל מעודכן בקטגוריה זו. המערכת תעדכן אוטומטית כשיזוהו פערים או מועדי חזרה.',
                        'All caught up in this category. Ketav-Li will surface new alerts automatically as concepts decay or gaps appear.',
                      )}
                </span>
              </div>
              {filter === 'exam-prep' && !showExamForm && (
                <button
                  type="button"
                  onClick={() => setShowExamForm(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {t('הוסף תאריך מבחן', 'Add exam date')}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
