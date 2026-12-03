import type { AppLanguage } from '../i18n/LanguageContext';
import type { CourseNotebook, CourseSubNotebook, CourseTopic, NotebookPage } from '../types';
import type { PersonalAiMemoryStore } from './personalAiMemory';
import {
  getActiveWeakConceptsForCourse,
  getCourseMasteryStats,
  isConceptDueForSpacedReview,
  type StudyMasteryStore,
  type WeakConceptEntry,
} from './studyMastery';

export const PROACTIVE_STORAGE_KEY = 'ketavli_proactive_intelligence_v1';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export type ProactiveCategory = 'spaced-review' | 'exam-prep' | 'notebook-gap';
export type ProactiveUrgency = 'high' | 'medium' | 'low';
export type ProactiveActionKind =
  | 'practice'
  | 'notebook'
  | 'exam-cheatsheet'
  | 'exam-flashcards'
  | 'exam-mock';

export type NotebookGapKind =
  | 'open-question'
  | 'unsummarized-ink'
  | 'cornell-summary'
  | 'sparse-page';

export interface CourseExamSchedule {
  courseId: string;
  /** ISO calendar date YYYY-MM-DD */
  examDateIso: string;
  label?: string;
  updatedAt: number;
}

export interface ProactivePreferences {
  enabled: boolean;
  quietNotebookWhispers: boolean;
  snoozedUntilById: Record<string, number>;
  dismissedIds: string[];
  completedPlanTaskIds: string[];
}

export interface ProactiveStore {
  exams: Record<string, CourseExamSchedule>;
  preferences: ProactivePreferences;
}

export interface ExamStudyPlanTask {
  id: string;
  dayOffset: number;
  dateIso: string;
  dayLabel: string;
  courseId: string;
  courseTitle: string;
  title: string;
  subtitle: string;
  actionKind: ProactiveActionKind;
  notebookId?: string;
  topicId?: string;
  pageIndex?: number;
  targetWeakConcept?: string;
  completed: boolean;
}

export interface CourseExamCountdown {
  courseId: string;
  courseTitle: string;
  examDateIso: string;
  label?: string;
  daysRemaining: number;
  readinessPct: number;
  weakConceptCount: number;
  tasks: ExamStudyPlanTask[];
}

export interface DetectedExamSuggestion {
  id: string;
  courseId: string;
  courseTitle: string;
  examDateIso: string;
  sourceExcerpt: string;
}

export interface ProactiveInsight {
  id: string;
  category: ProactiveCategory;
  urgency: ProactiveUrgency;
  score: number;
  courseId: string;
  courseTitle: string;
  notebookId?: string;
  topicId?: string;
  pageIndex?: number;
  pageId?: string;
  targetWeakConcept?: string;
  title: string;
  reason: string;
  metaLine: string;
  primaryActionLabel: string;
  primaryActionKind: ProactiveActionKind;
  aiEnrichPrompt: string;
  aiEnrichLabel: string;
  gapKind?: NotebookGapKind;
}

export interface ProactiveBriefing {
  insights: ProactiveInsight[];
  examCountdowns: CourseExamCountdown[];
  examSuggestions: DetectedExamSuggestion[];
  hiddenCount: number;
  isSuppressedByFocus: boolean;
}

export interface PageGapDetection {
  kind: NotebookGapKind;
  excerpt?: string;
  strokeCount: number;
}

export function createInitialProactiveStore(): ProactiveStore {
  return {
    exams: {},
    preferences: {
      enabled: true,
      quietNotebookWhispers: false,
      snoozedUntilById: {},
      dismissedIds: [],
      completedPlanTaskIds: [],
    },
  };
}

export function loadProactiveStore(): ProactiveStore {
  if (typeof window === 'undefined') return createInitialProactiveStore();
  try {
    const raw = window.localStorage.getItem(PROACTIVE_STORAGE_KEY);
    if (!raw) return createInitialProactiveStore();
    const parsed = JSON.parse(raw) as Partial<ProactiveStore>;
    const rawPrefs = parsed.preferences as Partial<ProactivePreferences> | undefined;
    return {
      exams: parsed.exams && typeof parsed.exams === 'object' ? parsed.exams : {},
      preferences: {
        enabled: typeof rawPrefs?.enabled === 'boolean' ? rawPrefs.enabled : true,
        quietNotebookWhispers:
          typeof rawPrefs?.quietNotebookWhispers === 'boolean'
            ? rawPrefs.quietNotebookWhispers
            : false,
        snoozedUntilById:
          rawPrefs?.snoozedUntilById && typeof rawPrefs.snoozedUntilById === 'object'
            ? rawPrefs.snoozedUntilById
            : {},
        dismissedIds: Array.isArray(rawPrefs?.dismissedIds)
          ? rawPrefs.dismissedIds.filter((x): x is string => typeof x === 'string').slice(-120)
          : [],
        completedPlanTaskIds: Array.isArray(rawPrefs?.completedPlanTaskIds)
          ? rawPrefs.completedPlanTaskIds
              .filter((x): x is string => typeof x === 'string')
              .slice(-160)
          : [],
      },
    };
  } catch {
    return createInitialProactiveStore();
  }
}

export function saveProactiveStore(store: ProactiveStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROACTIVE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function toLocalIsoDate(ts: number): string {
  const dt = new Date(ts);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDaysUntilIsoDate(examDateIso: string, now = Date.now()): number {
  if (!isValidIsoDate(examDateIso)) return -1;
  const [ey, em, ed] = examDateIso.split('-').map(Number);
  const nowDt = new Date(now);
  const todayUtc = Date.UTC(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate());
  const examUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((examUtc - todayUtc) / DAY_MS);
}

export function formatShortCalendarDate(dateIso: string, lang: AppLanguage): string {
  if (!isValidIsoDate(dateIso)) return dateIso;
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'he-IL', {
      day: 'numeric',
      month: 'short',
    }).format(dt);
  } catch {
    return `${d}/${m}`;
  }
}

export function upsertCourseExamDate(
  store: ProactiveStore,
  courseId: string,
  examDateIso: string,
  label?: string,
  now = Date.now(),
): ProactiveStore {
  if (!courseId || !isValidIsoDate(examDateIso)) return store;
  const cleanLabel = label?.trim().slice(0, 48);
  return {
    ...store,
    exams: {
      ...store.exams,
      [courseId]: {
        courseId,
        examDateIso,
        label: cleanLabel || undefined,
        updatedAt: now,
      },
    },
  };
}

export function removeCourseExamDate(store: ProactiveStore, courseId: string): ProactiveStore {
  if (!store.exams[courseId]) return store;
  const nextExams = { ...store.exams };
  delete nextExams[courseId];
  return {
    ...store,
    exams: nextExams,
  };
}

export function setProactiveEnabled(store: ProactiveStore, enabled: boolean): ProactiveStore {
  return {
    ...store,
    preferences: {
      ...store.preferences,
      enabled,
    },
  };
}

export function setQuietNotebookWhispers(
  store: ProactiveStore,
  quietNotebookWhispers: boolean,
): ProactiveStore {
  return {
    ...store,
    preferences: {
      ...store.preferences,
      quietNotebookWhispers,
    },
  };
}

export function snoozeProactiveInsight(
  store: ProactiveStore,
  insightId: string,
  hours = 24,
  now = Date.now(),
): ProactiveStore {
  const safeHours = Math.max(1, Math.min(168, hours));
  return {
    ...store,
    preferences: {
      ...store.preferences,
      snoozedUntilById: {
        ...store.preferences.snoozedUntilById,
        [insightId]: now + safeHours * HOUR_MS,
      },
    },
  };
}

export function dismissProactiveInsight(store: ProactiveStore, insightId: string): ProactiveStore {
  if (store.preferences.dismissedIds.includes(insightId)) return store;
  return {
    ...store,
    preferences: {
      ...store.preferences,
      dismissedIds: [...store.preferences.dismissedIds, insightId].slice(-120),
    },
  };
}

export function restoreHiddenProactiveInsights(store: ProactiveStore): ProactiveStore {
  return {
    ...store,
    preferences: {
      ...store.preferences,
      snoozedUntilById: {},
      dismissedIds: [],
    },
  };
}

export function toggleExamPlanTaskCompleted(store: ProactiveStore, taskId: string): ProactiveStore {
  const exists = store.preferences.completedPlanTaskIds.includes(taskId);
  return {
    ...store,
    preferences: {
      ...store.preferences,
      completedPlanTaskIds: exists
        ? store.preferences.completedPlanTaskIds.filter((id) => id !== taskId)
        : [...store.preferences.completedPlanTaskIds, taskId].slice(-160),
    },
  };
}

function isInsightSuppressed(
  insightId: string,
  prefs: ProactivePreferences,
  now: number,
): boolean {
  if (prefs.dismissedIds.includes(insightId)) return true;
  const snoozeUntil = prefs.snoozedUntilById[insightId];
  return typeof snoozeUntil === 'number' && snoozeUntil > now;
}

function isGenericDefaultPageTitle(title: string): boolean {
  const normalized = title.trim().toLowerCase();
  if (!normalized) return true;
  return (
    /^דף\s*\d+$/.test(normalized) ||
    /^page\s*\d+$/.test(normalized) ||
    normalized === 'דף חדש' ||
    normalized === 'new page' ||
    normalized === 'דף נקי' ||
    normalized === 'blank page'
  );
}

const GAP_MARKER_PATTERNS: RegExp[] = [
  /\b(?:todo|tbd|fixme|unclear|missing\s+proof|need\s+to\s+review)\b/i,
  /(?:להשלים|לא\s+ברור|חסר\s+הוכחה|חסרה\s+הוכחה|לבדוק\s+שוב|להמשיך\s+מכאן|סימן\s+שאלה|לברר)/,
];

function findOpenQuestionExcerpt(lines: string[]): string | null {
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.length < 3) continue;
    for (const pat of GAP_MARKER_PATTERNS) {
      if (pat.test(line)) {
        return line.slice(0, 72);
      }
    }
    if (/\?\s*$/.test(line) && line.length >= 6) {
      return line.slice(0, 72);
    }
  }
  return null;
}

function collectPageTextLines(page: NotebookPage): string[] {
  const lines: string[] = [];
  if (page.title?.trim()) lines.push(page.title.trim());
  for (const b of page.bullets || []) {
    if (b?.trim()) lines.push(b.trim());
  }
  for (const b of page.afterBullets || []) {
    if (b?.trim()) lines.push(b.trim());
  }
  for (const n of page.insertedNotes || []) {
    if (n?.trim()) lines.push(n.trim());
  }
  if (page.cornellCue?.trim()) lines.push(page.cornellCue.trim());
  if (page.recognizedInkText?.trim()) {
    lines.push(...page.recognizedInkText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
  }
  for (const blk of page.blocks || []) {
    if (blk.text?.trim()) lines.push(blk.text.trim());
    for (const item of blk.items || []) {
      if (item?.trim()) lines.push(item.trim());
    }
  }
  return lines;
}

/**
 * Deterministic $0 page completeness scanner.
 * Avoids false positives on brand-new blank pages (`isBlankReady` with no title/content).
 */
export function detectPageGap(page: NotebookPage | undefined): PageGapDetection | null {
  if (!page) return null;
  const strokesCount = page.strokes?.length || 0;
  const bulletsCount = (page.bullets || []).filter((b) => b.trim().length > 0).length;
  const afterBulletsCount = (page.afterBullets || []).filter((b) => b.trim().length > 0).length;
  const insertedCount = (page.insertedNotes || []).filter((n) => n.trim().length > 0).length;
  const blocksCount = page.blocks?.length || 0;
  const hasFormula = Boolean(page.formula?.trim());
  const hasRecognizedText = Boolean(page.recognizedInkText && page.recognizedInkText.trim().length >= 16);
  const totalStructuredItems = bulletsCount + afterBulletsCount + insertedCount + blocksCount;
  const lines = collectPageTextLines(page);

  // 1. Explicit unresolved question or TODO marker on the page
  const openQuestion = findOpenQuestionExcerpt(lines);
  if (openQuestion) {
    return {
      kind: 'open-question',
      excerpt: openQuestion,
      strokeCount: strokesCount,
    };
  }

  // 2. Cornell page with lecture notes but empty bottom summary
  const effectivePaperStyle = page.paperSettings?.style || page.paperStyle;
  if (
    effectivePaperStyle === 'cornell' &&
    !(page.cornellSummary && page.cornellSummary.trim().length >= 8) &&
    (totalStructuredItems >= 2 || strokesCount >= 8)
  ) {
    return {
      kind: 'cornell-summary',
      strokeCount: strokesCount,
    };
  }

  // 3. Heavy handwritten ink page with no recognized text / structured summary yet
  if (strokesCount >= 18 && !hasRecognizedText && totalStructuredItems <= 1 && !hasFormula) {
    return {
      kind: 'unsummarized-ink',
      strokeCount: strokesCount,
    };
  }

  // 4. Named lecture page that was started but left sparse (not a pristine blank page)
  const hasCustomTitle = Boolean(page.title?.trim()) && !isGenericDefaultPageTitle(page.title);
  if (
    hasCustomTitle &&
    !page.isBlankReady &&
    totalStructuredItems <= 1 &&
    !hasFormula &&
    strokesCount < 4 &&
    !page.pdfBackgroundDataUrl
  ) {
    return {
      kind: 'sparse-page',
      strokeCount: strokesCount,
    };
  }

  return null;
}

interface FlattenedPageRef {
  course: CourseNotebook;
  notebook?: CourseSubNotebook;
  topic?: CourseTopic;
  page: NotebookPage;
  pageIndex: number;
}

function enumerateCoursePages(course: CourseNotebook): FlattenedPageRef[] {
  const results: FlattenedPageRef[] = [];
  if (course.notebooks && course.notebooks.length > 0) {
    for (const nb of course.notebooks) {
      for (const topic of nb.topics || []) {
        (topic.pages || []).forEach((page, pageIndex) => {
          results.push({ course, notebook: nb, topic, page, pageIndex });
        });
      }
    }
  } else if (course.pages && course.pages.length > 0) {
    course.pages.forEach((page, pageIndex) => {
      results.push({ course, page, pageIndex });
    });
  }
  return results;
}

function buildGapInsight(
  ref: FlattenedPageRef,
  gap: PageGapDetection,
  lang: AppLanguage,
): ProactiveInsight {
  const isEn = lang === 'en';
  const pageTitle = ref.page.title?.trim() || ref.topic?.title || ref.course.title;
  const locationMeta = ref.topic
    ? `${ref.course.title} · ${ref.topic.title} · ${isEn ? `Page ${ref.pageIndex + 1}` : `דף ${ref.pageIndex + 1}`}`
    : `${ref.course.title} · ${isEn ? `Page ${ref.pageIndex + 1}` : `דף ${ref.pageIndex + 1}`}`;

  let title: string;
  let reason: string;
  let urgency: ProactiveUrgency;
  let score: number;
  let aiEnrichPrompt: string;
  let aiEnrichLabel: string;

  switch (gap.kind) {
    case 'open-question':
      title = isEn
        ? `Unresolved note in "${pageTitle}"`
        : `פער או שאלה פתוחה בדף "${pageTitle}"`;
      reason = isEn
        ? `Marked for follow-up: "${gap.excerpt}". Closing this gap keeps your lecture chain solid.`
        : `זוהה סימון להשלמה: "${gap.excerpt}". סגירת הפער עכשיו תשמור על רצף החומר.`;
      urgency = 'medium';
      score = 72;
      aiEnrichPrompt = isEn
        ? `Help me resolve this open question/gap on my current page ("${pageTitle}"): "${gap.excerpt}". Give a concise explanation, key formula if relevant, and 2 short bullet notes I can add to the page.`
        : `עזור לי להשלים את השאלה/פער הפתוח בדף "${pageTitle}": "${gap.excerpt}". תן הסבר תמציתי, נוסחה רלוונטית אם יש, ו-2 נקודות קצרות שאוכל להוסיף למחברת.`;
      aiEnrichLabel = isEn ? 'Resolve with Ink AI' : 'השלם עם Ink AI';
      break;

    case 'cornell-summary':
      title = isEn
        ? `Missing Cornell summary in "${pageTitle}"`
        : `חסר סיכום קורנל בדף "${pageTitle}"`;
      reason = isEn
        ? 'Your lecture notes are written, but the bottom Cornell synthesis box is still empty.'
        : 'הערות ההרצאה כבר בדף, אבל תיבת הסיכום התחתונה (Cornell) עדיין ריקה.';
      urgency = 'low';
      score = 62;
      aiEnrichPrompt = isEn
        ? `Synthesize a crisp 3-line Cornell summary and 2 review cue questions based strictly on this page ("${pageTitle}").`
        : `נסח עבורי סיכום קורנל תמציתי ב-3 שורות ו-2 שאלות חזרה קצרות על סמך הדף "${pageTitle}".`;
      aiEnrichLabel = isEn ? 'Draft summary with AI' : 'נסח סיכום עם AI';
      break;

    case 'unsummarized-ink':
      title = isEn
        ? `Handwritten page ready to structure ("${pageTitle}")`
        : `דף כתב יד ממתין לסיכום מסודר ("${pageTitle}")`;
      reason = isEn
        ? `${gap.strokeCount} handwritten strokes detected without key bullets or extracted summary yet.`
        : `זוהו ${gap.strokeCount} משיכות כתב יד בדף שעדיין אין להן סיכום נקודות או נוסחה מרוכזת.`;
      urgency = 'medium';
      score = 67;
      aiEnrichPrompt = isEn
        ? `Summarize the key takeaways and main formulas from my handwritten notes on "${pageTitle}" into clean study bullets.`
        : `סכם את הנקודות המרכזיות והנוסחאות מתוך כתב היד שלי בדף "${pageTitle}" לרשימת נקודות מסודרת לחזרה.`;
      aiEnrichLabel = isEn ? 'Summarize with Ink AI' : 'סכם עם Ink AI';
      break;

    case 'sparse-page':
    default:
      title = isEn
        ? `Incomplete lecture page: "${pageTitle}"`
        : `דף חלקי במחברת: "${pageTitle}"`;
      reason = isEn
        ? 'This topic page has a heading but very few notes or formulas filled in so far.'
        : 'לדף הזה יש כותרת נושא אך עדיין חסרים בו פירוט, דוגמה או נוסחה מרכזית.';
      urgency = 'low';
      score = 54;
      aiEnrichPrompt = isEn
        ? `Build a concise study outline (3 key points + core formula if applicable) for "${pageTitle}" in ${ref.course.title} based on my course context.`
        : `עזור לי להשלים שלד סיכום תמציתי (3 נקודות ליבה + נוסחה מרכזית אם רלוונטי) עבור "${pageTitle}" בקורס ${ref.course.title}.`;
      aiEnrichLabel = isEn ? 'Expand with Ink AI' : 'השלם שלד עם AI';
      break;
  }

  return {
    id: `gap:${ref.course.id}:${ref.page.id}:${gap.kind}`,
    category: 'notebook-gap',
    urgency,
    score,
    courseId: ref.course.id,
    courseTitle: ref.course.title,
    notebookId: ref.notebook?.id,
    topicId: ref.topic?.id,
    pageIndex: ref.pageIndex,
    pageId: ref.page.id,
    title,
    reason,
    metaLine: locationMeta,
    primaryActionLabel: isEn ? 'Open page' : 'פתח דף',
    primaryActionKind: 'notebook',
    aiEnrichPrompt,
    aiEnrichLabel,
    gapKind: gap.kind,
  };
}

function buildSpacedReviewInsights(
  courses: CourseNotebook[],
  mastery: StudyMasteryStore,
  lang: AppLanguage,
  now: number,
): ProactiveInsight[] {
  const isEn = lang === 'en';
  const insights: ProactiveInsight[] = [];
  const courseById = new Map(courses.map((c) => [c.id, c]));

  // 1. SM-2 due weak concepts
  const activeWeak = getActiveWeakConceptsForCourse(mastery);
  for (const entry of activeWeak) {
    const course = courseById.get(entry.courseId);
    if (!course) continue;
    const isDue = isConceptDueForSpacedReview(entry, now);
    const daysSince = Math.max(0, Math.floor((now - entry.lastSeenAt) / DAY_MS));
    if (!isDue && entry.mistakeCount < 2) continue;

    const urgency: ProactiveUrgency =
      entry.mistakeCount >= 3 || (isDue && daysSince >= 3) ? 'high' : 'medium';
    const score =
      (isDue ? 84 : 68) + Math.min(14, entry.mistakeCount * 4) + Math.min(8, daysSince);

    const intervalLabel =
      entry.intervalDays && entry.intervalDays > 0
        ? isEn
          ? `SM-2 interval ${entry.intervalDays}d`
          : `מרווח חזרה ${entry.intervalDays} ימים`
        : isEn
          ? 'Due for review'
          : 'מועד החזרה הגיע';

    insights.push({
      id: `sm2:${entry.courseId}:${entry.id}`,
      category: 'spaced-review',
      urgency,
      score,
      courseId: course.id,
      courseTitle: course.title,
      targetWeakConcept: entry.concept,
      title: isEn
        ? `Spaced review due: ${entry.concept}`
        : `הגיע זמן חזרה: ${entry.concept}`,
      reason: isEn
        ? `${entry.mistakeCount} previous ${entry.mistakeCount === 1 ? 'slip' : 'slips'} recorded · reinforcing now prevents forgetting.`
        : `נרשמו ${entry.mistakeCount} טעויות קודמות במושג זה · חזרה קצרה עכשיו תמנע שכחה.`,
      metaLine: `${course.title} · ${intervalLabel}`,
      primaryActionLabel: isEn ? 'Practice concept' : 'תרגל עכשיו',
      primaryActionKind: 'practice',
      aiEnrichPrompt: isEn
        ? `Give me a crisp 3-step refresher on "${entry.concept}" in ${course.title}, highlighting the most common mistake to avoid and 1 quick self-check question.`
        : `תן לי רענון ממוקד ב-3 צעדים על "${entry.concept}" בקורס ${course.title}, כולל הטעות הכי נפוצה שצריך להימנע ממנה ושאלת בדיקה קצרה אחת.`,
      aiEnrichLabel: isEn ? 'Quick AI refresher' : 'רענון מהיר עם AI',
    });
  }

  // 2. Course-level Ebbinghaus retention decay (when course hasn't been practiced recently)
  for (const course of courses) {
    const stats = getCourseMasteryStats(mastery, course.id, now);
    const decay = stats.retentionDecayPoints || 0;
    if (decay < 3 || stats.attempts === 0) continue;
    const daysIdle = Math.max(3, Math.floor((now - stats.lastPracticedAt) / DAY_MS));

    insights.push({
      id: `decay:${course.id}`,
      category: 'spaced-review',
      urgency: decay >= 8 ? 'high' : 'medium',
      score: 70 + decay,
      courseId: course.id,
      courseTitle: course.title,
      title: isEn
        ? `Retention fading in ${course.title}`
        : `השליטה ב-${course.title} מתחילה לדעוך`,
      reason: isEn
        ? `No practice for ${daysIdle} days (−${decay}% retention). A 3-minute flashcard round restores memory.`
        : `עברו ${daysIdle} ימים מאז התרגול האחרון (ירידה של ${decay}%). סבב כרטיסיות קצר ירענן את החומר.`,
      metaLine: isEn
        ? `${course.title} · Mastery ${stats.masteryScore}% · ${daysIdle}d idle`
        : `${course.title} · שליטה ${stats.masteryScore}% · ${daysIdle} ימים ללא חזרה`,
      primaryActionLabel: isEn ? 'Review flashcards' : 'רענן בכרטיסיות',
      primaryActionKind: 'exam-flashcards',
      aiEnrichPrompt: isEn
        ? `Create a 2-minute rapid-fire memory recap of the 3 most important ideas and formulas in ${course.title}.`
        : `הכן לי ריענון זיכרון מהיר של 2 דקות עם 3 הרעיונות והנוסחאות החשובות ביותר ב-${course.title}.`,
      aiEnrichLabel: isEn ? '2-min AI recap' : 'ריענון 2 דק׳ עם AI',
    });
  }

  return insights;
}

function pickPriorityTopicsForCourse(course: CourseNotebook): Array<{
  notebook: CourseSubNotebook;
  topic: CourseTopic;
}> {
  const list: Array<{ notebook: CourseSubNotebook; topic: CourseTopic; weight: number }> = [];
  for (const nb of course.notebooks || []) {
    for (const topic of nb.topics || []) {
      const weight =
        (topic.pinned ? 10 : 0) +
        (topic.tag === 'חשוב' ? 6 : topic.tag === 'מתקדם' ? 4 : 2);
      list.push({ notebook: nb, topic, weight });
    }
  }
  return list
    .sort((a, b) => b.weight - a.weight)
    .map(({ notebook, topic }) => ({ notebook, topic }));
}

export function buildCourseExamPlan(
  course: CourseNotebook,
  exam: CourseExamSchedule,
  mastery: StudyMasteryStore,
  completedTaskIds: string[],
  lang: AppLanguage,
  now = Date.now(),
): CourseExamCountdown | null {
  const daysRemaining = computeDaysUntilIsoDate(exam.examDateIso, now);
  if (daysRemaining < 0) return null;

  const isEn = lang === 'en';
  const stats = getCourseMasteryStats(mastery, course.id, now);
  const weakConcepts: WeakConceptEntry[] = getActiveWeakConceptsForCourse(mastery, course.id);
  const priorityTopics = pickPriorityTopicsForCourse(course);
  const completedSet = new Set(completedTaskIds);

  const tasks: ExamStudyPlanTask[] = [];
  const totalSlots = daysRemaining <= 1 ? 3 : daysRemaining <= 4 ? 4 : Math.min(5, daysRemaining);
  const stepDays = daysRemaining <= totalSlots ? 1 : Math.max(1, Math.floor(daysRemaining / totalSlots));

  const formatDaySlot = (offset: number): { dateIso: string; dayLabel: string } => {
    const slotTs = now + offset * DAY_MS;
    const dateIso = toLocalIsoDate(slotTs);
    if (offset === 0) {
      return { dateIso, dayLabel: isEn ? 'Today' : 'היום' };
    }
    if (offset === 1) {
      return { dateIso, dayLabel: isEn ? 'Tomorrow' : 'מחר' };
    }
    return {
      dateIso,
      dayLabel: formatShortCalendarDate(dateIso, lang),
    };
  };

  // Slot 1: Weak concept drill (if any) OR first priority topic review
  const firstWeak = weakConcepts[0];
  const slot0 = formatDaySlot(0);
  if (firstWeak) {
    const id = `plan:${course.id}:${exam.examDateIso}:weak-0`;
    tasks.push({
      id,
      dayOffset: 0,
      dateIso: slot0.dateIso,
      dayLabel: slot0.dayLabel,
      courseId: course.id,
      courseTitle: course.title,
      title: isEn ? `Reinforce weak concept: ${firstWeak.concept}` : `חיזוק מושג חלש: ${firstWeak.concept}`,
      subtitle: isEn
        ? 'Targeted adaptive drill to close past errors'
        : 'תרגול אדפטיבי ממוקד לסגירת טעויות קודמות',
      actionKind: 'practice',
      targetWeakConcept: firstWeak.concept,
      completed: completedSet.has(id),
    });
  } else if (priorityTopics[0]) {
    const id = `plan:${course.id}:${exam.examDateIso}:topic-0`;
    tasks.push({
      id,
      dayOffset: 0,
      dateIso: slot0.dateIso,
      dayLabel: slot0.dayLabel,
      courseId: course.id,
      courseTitle: course.title,
      title: isEn
        ? `Review core topic: ${priorityTopics[0].topic.title}`
        : `חזרה על נושא ליבה: ${priorityTopics[0].topic.title}`,
      subtitle: priorityTopics[0].notebook.title,
      actionKind: 'notebook',
      notebookId: priorityTopics[0].notebook.id,
      topicId: priorityTopics[0].topic.id,
      pageIndex: priorityTopics[0].topic.activePageIndex ?? 0,
      completed: completedSet.has(id),
    });
  }

  // Slot 2: Formula cheat sheet synthesis
  const offset1 = Math.min(daysRemaining, Math.max(0, daysRemaining <= 1 ? 0 : stepDays));
  const slot1 = formatDaySlot(offset1);
  const cheatId = `plan:${course.id}:${exam.examDateIso}:cheatsheet`;
  tasks.push({
    id: cheatId,
    dayOffset: offset1,
    dateIso: slot1.dateIso,
    dayLabel: slot1.dayLabel,
    courseId: course.id,
    courseTitle: course.title,
    title: isEn ? 'Build & verify formula sheet' : 'ריכוז ואימות דף נוסחאות',
    subtitle: isEn
      ? 'Consolidate key equations from all notebooks'
      : 'איחוד נוסחאות מפתח מכל מחברות הקורס',
    actionKind: 'exam-cheatsheet',
    completed: completedSet.has(cheatId),
  });

  // Slot 3: Active recall flashcards (or second weak concept / topic)
  if (totalSlots >= 3) {
    const offset2 = Math.min(daysRemaining, Math.max(offset1, daysRemaining <= 2 ? 1 : stepDays * 2));
    const slot2 = formatDaySlot(offset2);
    const secondTopic = priorityTopics[1] || priorityTopics[0];
    if (weakConcepts[1]) {
      const id = `plan:${course.id}:${exam.examDateIso}:weak-1`;
      tasks.push({
        id,
        dayOffset: offset2,
        dateIso: slot2.dateIso,
        dayLabel: slot2.dayLabel,
        courseId: course.id,
        courseTitle: course.title,
        title: isEn
          ? `Drill weak concept: ${weakConcepts[1].concept}`
          : `תרגול ממוקד: ${weakConcepts[1].concept}`,
        subtitle: isEn ? 'Spaced-repetition check before exam' : 'בדיקת חזרה מרווחת לקראת הבחינה',
        actionKind: 'practice',
        targetWeakConcept: weakConcepts[1].concept,
        completed: completedSet.has(id),
      });
    } else if (totalSlots >= 4 && secondTopic) {
      const id = `plan:${course.id}:${exam.examDateIso}:topic-1`;
      tasks.push({
        id,
        dayOffset: offset2,
        dateIso: slot2.dateIso,
        dayLabel: slot2.dayLabel,
        courseId: course.id,
        courseTitle: course.title,
        title: isEn
          ? `Deep review: ${secondTopic.topic.title}`
          : `חזרה מעמיקה: ${secondTopic.topic.title}`,
        subtitle: secondTopic.notebook.title,
        actionKind: 'notebook',
        notebookId: secondTopic.notebook.id,
        topicId: secondTopic.topic.id,
        pageIndex: secondTopic.topic.activePageIndex ?? 0,
        completed: completedSet.has(id),
      });
    } else {
      const id = `plan:${course.id}:${exam.examDateIso}:flashcards`;
      tasks.push({
        id,
        dayOffset: offset2,
        dateIso: slot2.dateIso,
        dayLabel: slot2.dayLabel,
        courseId: course.id,
        courseTitle: course.title,
        title: isEn ? 'Active recall flashcards round' : 'סבב כרטיסיות שליפה אקטיבית',
        subtitle: isEn
          ? 'Test memory without looking at notes'
          : 'בדיקת שליפה מהזיכרון ללא הצצה בסיכומים',
        actionKind: 'exam-flashcards',
        completed: completedSet.has(id),
      });
    }
  }

  // Final Slot: Timed mock exam simulation right before exam day
  const finalOffset = Math.max(0, daysRemaining - 1);
  const finalSlot = formatDaySlot(finalOffset);
  const mockId = `plan:${course.id}:${exam.examDateIso}:mock`;
  tasks.push({
    id: mockId,
    dayOffset: finalOffset,
    dateIso: finalSlot.dateIso,
    dayLabel: finalSlot.dayLabel,
    courseId: course.id,
    courseTitle: course.title,
    title: isEn ? 'Timed mock exam simulation' : 'סימולציית מבחן מתוזמנת',
    subtitle: isEn
      ? 'Full-pressure practice check before exam day'
      : 'בדיקת מוכנות תחת זמן לפני יום הבחינה',
    actionKind: 'exam-mock',
    completed: completedSet.has(mockId),
  });

  const completedTasks = tasks.filter((t) => t.completed).length;
  const planBoost = Math.round((completedTasks / Math.max(1, tasks.length)) * 18);
  const readinessPct = Math.min(
    100,
    Math.max(15, Math.round(stats.masteryScore * 0.72 + course.progressPct * 0.15 + planBoost)),
  );

  return {
    courseId: course.id,
    courseTitle: course.title,
    examDateIso: exam.examDateIso,
    label: exam.label,
    daysRemaining,
    readinessPct,
    weakConceptCount: weakConcepts.length,
    tasks,
  };
}

function buildExamInsights(
  countdowns: CourseExamCountdown[],
  lang: AppLanguage,
): ProactiveInsight[] {
  const isEn = lang === 'en';
  const insights: ProactiveInsight[] = [];

  for (const cd of countdowns) {
    if (cd.daysRemaining > 21) continue;
    const nextPending = cd.tasks.find((task) => !task.completed) || cd.tasks[0];
    const urgency: ProactiveUrgency =
      cd.daysRemaining <= 3 ? 'high' : cd.daysRemaining <= 10 ? 'medium' : 'low';
    const score =
      cd.daysRemaining <= 2
        ? 98
        : cd.daysRemaining <= 5
          ? 91
          : cd.daysRemaining <= 10
            ? 82
            : 71;

    const daysText =
      cd.daysRemaining === 0
        ? isEn
          ? 'Today'
          : 'היום'
        : cd.daysRemaining === 1
          ? isEn
            ? 'Tomorrow'
            : 'מחר'
          : isEn
            ? `In ${cd.daysRemaining} days`
            : `בעוד ${cd.daysRemaining} ימים`;

    const primaryActionKind = nextPending?.actionKind || 'exam-cheatsheet';
    const primaryActionLabel =
      primaryActionKind === 'practice'
        ? isEn
          ? 'Start exam drill'
          : 'התחל תרגול למבחן'
        : primaryActionKind === 'exam-mock'
          ? isEn
            ? 'Start mock exam'
            : 'התחל סימולציה'
          : primaryActionKind === 'exam-flashcards'
            ? isEn
              ? 'Open flashcards'
              : 'פתח כרטיסיות'
            : primaryActionKind === 'notebook'
              ? isEn
                ? 'Review topic'
                : 'עבור לנושא'
              : isEn
                ? 'Open formula sheet'
                : 'פתח דף נוסחאות';

    insights.push({
      id: `exam:${cd.courseId}:${cd.examDateIso}`,
      category: 'exam-prep',
      urgency,
      score,
      courseId: cd.courseId,
      courseTitle: cd.courseTitle,
      notebookId: nextPending?.notebookId,
      topicId: nextPending?.topicId,
      pageIndex: nextPending?.pageIndex,
      targetWeakConcept: nextPending?.targetWeakConcept,
      title: isEn
        ? `${cd.courseTitle} exam · ${daysText}`
        : `מבחן ב-${cd.courseTitle} · ${daysText}`,
      reason: nextPending
        ? isEn
          ? `Next step in your plan: ${nextPending.title} (${cd.readinessPct}% readiness).`
          : `הצעד הבא בתוכנית: ${nextPending.title} (מוכנות ${cd.readinessPct}%).`
        : isEn
          ? `Readiness is at ${cd.readinessPct}%. Run a quick mock exam to stay sharp.`
          : `מוכנות נוכחית ${cd.readinessPct}%. מומלץ להריץ סימולציה קצרה לשמירה על חדות.`,
      metaLine: `${cd.courseTitle}${cd.label ? ` · ${cd.label}` : ''} · ${formatShortCalendarDate(cd.examDateIso, lang)} · ${isEn ? `Readiness ${cd.readinessPct}%` : `מוכנות ${cd.readinessPct}%`}`,
      primaryActionLabel,
      primaryActionKind,
      aiEnrichPrompt: isEn
        ? `I have an exam in ${cd.courseTitle} in ${cd.daysRemaining} days. Give me a high-yield revision checklist of the 4 most likely exam topics and common pitfalls from my notebook.`
        : `יש לי מבחן ב-${cd.courseTitle} בעוד ${cd.daysRemaining} ימים. הכן לי רשימת חזרה ממוקדת של 4 הנושאים והמלכודות הכי סבירים למבחן מתוך המחברת שלי.`,
      aiEnrichLabel: isEn ? 'AI exam briefing' : 'תדריך מבחן עם AI',
    });
  }

  return insights;
}

const EXAM_KEYWORD_RE = /(?:מבחן|בחינה|מועד|בוחן|exam|midterm|final|quiz)/i;
const ISO_DATE_RE = /\b(20\d{2})-(\d{2})-(\d{2})\b/;
const DMY_DATE_RE = /\b(\d{1,2})[./](\d{1,2})(?:[./](20\d{2}|\d{2}))?\b/;

/**
 * Extracts potential upcoming exam dates mentioned in the user's Personal AI Memory
 * so the student can confirm them into their exam schedule in 1 click.
 */
export function detectMemoryExamSuggestions(
  courses: CourseNotebook[],
  memoryStore: PersonalAiMemoryStore | undefined,
  existingExams: Record<string, CourseExamSchedule>,
  now = Date.now(),
): DetectedExamSuggestion[] {
  if (!memoryStore) return [];
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const suggestions: DetectedExamSuggestion[] = [];
  const seenCourse = new Set<string>(Object.keys(existingExams));
  const nowYear = new Date(now).getFullYear();

  const candidates: Array<{ courseTitleHint?: string; text: string }> = [];
  for (const fact of memoryStore.pinnedFacts || []) {
    candidates.push({ text: fact });
  }
  for (const ep of memoryStore.recentEpisodes || []) {
    if (ep.question) {
      candidates.push({ courseTitleHint: ep.courseTitle, text: ep.question });
    }
  }

  for (const item of candidates) {
    if (!EXAM_KEYWORD_RE.test(item.text)) continue;

    // Match course from episode courseTitle or explicit title mention inside the text
    let matchedCourse: CourseNotebook | undefined;
    if (item.courseTitleHint) {
      matchedCourse = courses.find(
        (c) => c.title.toLowerCase() === item.courseTitleHint!.toLowerCase(),
      );
    }
    if (!matchedCourse) {
      for (const c of courses) {
        if (c.title.length >= 3 && item.text.toLowerCase().includes(c.title.toLowerCase())) {
          matchedCourse = c;
          break;
        }
      }
    }
    if (!matchedCourse && courses.length === 1) {
      matchedCourse = courses[0];
    }
    if (!matchedCourse || seenCourse.has(matchedCourse.id)) continue;

    let isoDate: string | null = null;
    const isoMatch = item.text.match(ISO_DATE_RE);
    if (isoMatch) {
      const cand = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
      if (isValidIsoDate(cand)) isoDate = cand;
    } else {
      const dmyMatch = item.text.match(DMY_DATE_RE);
      if (dmyMatch) {
        const day = Number(dmyMatch[1]);
        const month = Number(dmyMatch[2]);
        const rawYear = dmyMatch[3];
        let year = rawYear ? (rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear)) : nowYear;
        let cand = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (isValidIsoDate(cand)) {
          if (!rawYear && computeDaysUntilIsoDate(cand, now) < -7) {
            year += 1;
            cand = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          }
          if (isValidIsoDate(cand)) isoDate = cand;
        }
      }
    }

    if (!isoDate) continue;
    const days = computeDaysUntilIsoDate(isoDate, now);
    if (days < 0 || days > 90) continue;

    seenCourse.add(matchedCourse.id);
    suggestions.push({
      id: `mem-exam:${matchedCourse.id}:${isoDate}`,
      courseId: matchedCourse.id,
      courseTitle: matchedCourse.title,
      examDateIso: isoDate,
      sourceExcerpt: item.text.trim().slice(0, 88),
    });
  }

  return suggestions.slice(0, 2);
}

/**
 * Computes the complete Home Screen Daily Proactive Briefing ($0 deterministic).
 */
export function computeProactiveBriefing(params: {
  courses: CourseNotebook[];
  mastery: StudyMasteryStore;
  memoryStore?: PersonalAiMemoryStore;
  proactiveStore: ProactiveStore;
  lang: AppLanguage;
  now?: number;
  inkFocusMode?: boolean;
}): ProactiveBriefing {
  const {
    courses,
    mastery,
    memoryStore,
    proactiveStore,
    lang,
    now = Date.now(),
    inkFocusMode = false,
  } = params;
  const prefs = proactiveStore.preferences;
  const courseById = new Map(courses.map((c) => [c.id, c]));

  // Build upcoming exam countdowns & adaptive plans
  const examCountdowns: CourseExamCountdown[] = [];
  for (const exam of Object.values(proactiveStore.exams)) {
    const course = courseById.get(exam.courseId);
    if (!course) continue;
    const plan = buildCourseExamPlan(
      course,
      exam,
      mastery,
      prefs.completedPlanTaskIds,
      lang,
      now,
    );
    if (plan) examCountdowns.push(plan);
  }
  examCountdowns.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const examSuggestions = detectMemoryExamSuggestions(
    courses,
    memoryStore,
    proactiveStore.exams,
    now,
  ).filter((s) => !isInsightSuppressed(s.id, prefs, now));

  // Gather all raw candidate insights across the 3 engines
  const rawInsights: ProactiveInsight[] = [
    ...buildExamInsights(examCountdowns, lang),
    ...buildSpacedReviewInsights(courses, mastery, lang, now),
  ];

  // Scan pages for incomplete notes / gaps (cap per course so one big course doesn't flood)
  for (const course of courses) {
    const refs = enumerateCoursePages(course);
    let addedForCourse = 0;
    for (const ref of refs) {
      if (addedForCourse >= 2) break;
      const gap = detectPageGap(ref.page);
      if (!gap) continue;
      rawInsights.push(buildGapInsight(ref, gap, lang));
      addedForCourse += 1;
    }
  }

  let hiddenCount = 0;
  const visibleInsights = rawInsights.filter((item) => {
    if (isInsightSuppressed(item.id, prefs, now)) {
      hiddenCount += 1;
      return false;
    }
    return true;
  });

  visibleInsights.sort((a, b) => b.score - a.score);

  return {
    insights: prefs.enabled ? visibleInsights : [],
    examCountdowns,
    examSuggestions: prefs.enabled ? examSuggestions : [],
    hiddenCount,
    isSuppressedByFocus: Boolean(inkFocusMode),
  };
}

/**
 * Computes at most ONE subtle, high-relevance whisper for the active Notebook page.
 * Respects Focus Mode, global pause, notebook quiet toggle, snoozes, and dismissals.
 */
export function computeNotebookPageWhisper(params: {
  course: CourseNotebook;
  activeNotebook?: CourseSubNotebook;
  activeTopic?: CourseTopic;
  page: NotebookPage | undefined;
  pageIndex: number;
  mastery: StudyMasteryStore;
  proactiveStore: ProactiveStore;
  lang: AppLanguage;
  now?: number;
  inkFocusMode?: boolean;
}): ProactiveInsight | null {
  const {
    course,
    activeNotebook,
    activeTopic,
    page,
    pageIndex,
    mastery,
    proactiveStore,
    lang,
    now = Date.now(),
    inkFocusMode = false,
  } = params;

  const prefs = proactiveStore.preferences;
  if (!prefs.enabled || prefs.quietNotebookWhispers || inkFocusMode) {
    return null;
  }

  // Priority 1: Actionable gap directly on the currently open page
  if (page) {
    const gap = detectPageGap(page);
    if (gap) {
      const gapInsight = buildGapInsight(
        { course, notebook: activeNotebook, topic: activeTopic, page, pageIndex },
        gap,
        lang,
      );
      if (!isInsightSuppressed(gapInsight.id, prefs, now)) {
        return gapInsight;
      }
    }
  }

  // Priority 2: Due SM-2 weak concept in this course
  const spacedForCourse = buildSpacedReviewInsights([course], mastery, lang, now).filter(
    (item) => !isInsightSuppressed(item.id, prefs, now),
  );
  if (spacedForCourse.length > 0) {
    spacedForCourse.sort((a, b) => b.score - a.score);
    return spacedForCourse[0];
  }

  // Priority 3: Upcoming exam within 14 days for this course
  const courseExam = proactiveStore.exams[course.id];
  if (courseExam) {
    const plan = buildCourseExamPlan(
      course,
      courseExam,
      mastery,
      prefs.completedPlanTaskIds,
      lang,
      now,
    );
    if (plan && plan.daysRemaining <= 14) {
      const examInsights = buildExamInsights([plan], lang).filter(
        (item) => !isInsightSuppressed(item.id, prefs, now),
      );
      if (examInsights.length > 0) {
        return examInsights[0];
      }
    }
  }

  return null;
}
