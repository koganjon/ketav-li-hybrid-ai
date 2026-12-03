import { getCurrentLanguage, type AppLanguage } from '../i18n/LanguageContext';
import type { PracticeDifficulty, PracticeErrorType } from '../types';

const STUDY_MASTERY_STORAGE_KEY = 'ketavli_study_mastery_v1';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface WeakConceptEntry {
  id: string;
  courseId: string;
  courseTitle: string;
  concept: string;
  errorType: PracticeErrorType;
  mistakeCount: number;
  lastSeenAt: number;
  mastered: boolean;
  /** SM-2 Spaced Repetition fields */
  consecutiveCorrect?: number;
  easeFactor?: number; // 1.3 .. 2.8 (default 2.1)
  intervalDays?: number; // 0, 1, 3, 7, 14, 30
  nextReviewAt?: number; // timestamp (ms) when due for spaced review
}

export interface CourseMasteryStats {
  courseId: string;
  masteryScore: number; // 0..100
  attempts: number;
  correctCount: number;
  streak: number;
  flashcardsReviewed: number;
  flashcardsMastered: number;
  lastPracticedAt: number;
  /** Points decayed due to inactivity (Ebbinghaus forgetting curve) */
  retentionDecayPoints?: number;
}

export interface StudyMasteryStore {
  courses: Record<string, CourseMasteryStats>;
  weakConcepts: WeakConceptEntry[];
  totalFlashcardsReviewed: number;
}

const DEFAULT_COURSE_STATS = (courseId: string): CourseMasteryStats => ({
  courseId,
  masteryScore: 52,
  attempts: 0,
  correctCount: 0,
  streak: 0,
  flashcardsReviewed: 0,
  flashcardsMastered: 0,
  lastPracticedAt: 0,
  retentionDecayPoints: 0,
});

export function createInitialStudyMastery(): StudyMasteryStore {
  return {
    courses: {},
    weakConcepts: [],
    totalFlashcardsReviewed: 0,
  };
}

export function loadStudyMastery(): StudyMasteryStore {
  if (typeof window === 'undefined') return createInitialStudyMastery();
  try {
    const raw = window.localStorage.getItem(STUDY_MASTERY_STORAGE_KEY);
    if (!raw) return createInitialStudyMastery();
    const parsed = JSON.parse(raw) as Partial<StudyMasteryStore>;
    return {
      courses: parsed.courses && typeof parsed.courses === 'object' ? parsed.courses : {},
      weakConcepts: Array.isArray(parsed.weakConcepts) ? parsed.weakConcepts : [],
      totalFlashcardsReviewed:
        typeof parsed.totalFlashcardsReviewed === 'number' ? parsed.totalFlashcardsReviewed : 0,
    };
  } catch {
    return createInitialStudyMastery();
  }
}

export function saveStudyMastery(store: StudyMasteryStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDY_MASTERY_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues
  }
}

/**
 * Computes Ebbinghaus-inspired time decay when a course hasn't been practiced recently.
 * After 2 days of inactivity, mastery gently decays up to 14 points so students know when to refresh.
 */
export function computeTimeDecayPoints(lastPracticedAt: number, now = Date.now()): number {
  if (!lastPracticedAt || lastPracticedAt <= 0 || now <= lastPracticedAt) return 0;
  const daysElapsed = (now - lastPracticedAt) / DAY_MS;
  if (daysElapsed <= 2) return 0;
  return Math.min(14, Math.floor((daysElapsed - 2) * 1.25));
}

export function getCourseMasteryStats(
  store: StudyMasteryStore,
  courseId: string,
  now = Date.now(),
): CourseMasteryStats {
  const base = store.courses[courseId] || DEFAULT_COURSE_STATS(courseId);
  const decay = computeTimeDecayPoints(base.lastPracticedAt, now);
  if (decay <= 0) {
    return { ...base, retentionDecayPoints: 0 };
  }
  return {
    ...base,
    masteryScore: Math.max(20, base.masteryScore - decay),
    retentionDecayPoints: decay,
  };
}

export function getRecommendedDifficulty(stats: CourseMasteryStats): PracticeDifficulty {
  if (stats.masteryScore >= 78 || stats.streak >= 3) return 'exam';
  if (stats.masteryScore >= 52 || stats.correctCount >= 2) return 'application';
  return 'foundation';
}

export function getDifficultyHebrewLabel(
  diff: PracticeDifficulty,
  langOverride?: AppLanguage,
): string {
  const isEn = (langOverride ?? getCurrentLanguage()) === 'en';
  switch (diff) {
    case 'foundation':
      return isEn ? 'Foundation' : 'בסיסי';
    case 'exam':
      return isEn ? 'Exam Level' : 'רמת מבחן';
    default:
      return isEn ? 'Application' : 'יישום';
  }
}

export function getErrorTypeHebrewLabel(
  err?: PracticeErrorType,
  langOverride?: AppLanguage,
): string {
  const isEn = (langOverride ?? getCurrentLanguage()) === 'en';
  switch (err) {
    case 'concept':
      return isEn ? 'Concept Error' : 'שגיאת מושג';
    case 'algebra':
      return isEn ? 'Algebra Error' : 'שגיאת אלגברה';
    case 'substitution':
      return isEn ? 'Data Substitution' : 'הצבת נתונים';
    case 'units':
      return isEn ? 'Units Mismatch' : 'יחידות מידה';
    case 'incomplete':
      return isEn ? 'Partial Solution' : 'פתרון חלקי';
    default:
      return isEn ? 'Accurate' : 'מדויק';
  }
}

export function isConceptDueForSpacedReview(entry: WeakConceptEntry, now = Date.now()): boolean {
  if (!entry.mastered) return true;
  if (typeof entry.nextReviewAt === 'number' && entry.nextReviewAt > 0 && now >= entry.nextReviewAt) {
    return true;
  }
  return false;
}

export function getActiveWeakConceptsForCourse(
  store: StudyMasteryStore,
  courseId?: string,
  now = Date.now(),
): WeakConceptEntry[] {
  return store.weakConcepts
    .filter((w) => isConceptDueForSpacedReview(w, now) && (!courseId || w.courseId === courseId))
    .sort((a, b) => {
      // Unmastered active weaknesses first, then due spaced-review items
      if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
      return b.mistakeCount - a.mistakeCount || b.lastSeenAt - a.lastSeenAt;
    });
}

function computeNextSpacedSchedule(
  prev: WeakConceptEntry,
  isCorrect: boolean,
  hintLevelUsed = 0,
  now = Date.now(),
): Pick<
  WeakConceptEntry,
  'mistakeCount' | 'consecutiveCorrect' | 'easeFactor' | 'intervalDays' | 'nextReviewAt' | 'mastered'
> {
  const prevEase = typeof prev.easeFactor === 'number' ? prev.easeFactor : 2.1;
  const prevInterval = typeof prev.intervalDays === 'number' ? prev.intervalDays : 0;
  const prevStreak = typeof prev.consecutiveCorrect === 'number' ? prev.consecutiveCorrect : 0;

  if (!isCorrect) {
    const nextEase = Number(Math.max(1.3, prevEase - 0.22).toFixed(2));
    return {
      mistakeCount: prev.mistakeCount + 1,
      consecutiveCorrect: 0,
      easeFactor: nextEase,
      intervalDays: 0,
      nextReviewAt: now,
      mastered: false,
    };
  }

  // Correct answer: SM-2 interval progression modulated by hint usage
  const nextStreak = prevStreak + 1;
  const easeDelta = hintLevelUsed === 0 ? 0.1 : hintLevelUsed === 1 ? 0.0 : -0.08;
  const nextEase = Number(Math.max(1.3, Math.min(2.8, prevEase + easeDelta)).toFixed(2));

  let nextInterval = 1;
  if (prevInterval <= 0) {
    nextInterval = hintLevelUsed <= 1 ? 1 : 0;
  } else if (prevInterval === 1) {
    nextInterval = 3;
  } else {
    nextInterval = Math.min(30, Math.max(prevInterval + 1, Math.round(prevInterval * nextEase)));
  }

  const nextMistakeCount = Math.max(0, prev.mistakeCount - (hintLevelUsed <= 1 ? 1 : 0));
  // Require either 2 consecutive successes or reduced mistake count with clean recall before marking mastered
  const isNowMastered = nextMistakeCount === 0 && (nextStreak >= 2 || hintLevelUsed === 0);

  return {
    mistakeCount: nextMistakeCount,
    consecutiveCorrect: nextStreak,
    easeFactor: nextEase,
    intervalDays: nextInterval,
    nextReviewAt: now + Math.max(1, nextInterval) * DAY_MS,
    mastered: isNowMastered,
  };
}

export function recordPracticeAttempt(
  store: StudyMasteryStore,
  params: {
    courseId: string;
    courseTitle: string;
    concept: string;
    isCorrect: boolean;
    errorType?: PracticeErrorType;
    hintLevelUsed?: number;
  },
): StudyMasteryStore {
  const now = Date.now();
  const prev = getCourseMasteryStats(store, params.courseId, now);
  const hintPenalty = Math.min(4, (params.hintLevelUsed ?? 0) * 2);
  const delta = params.isCorrect ? Math.max(4, 11 - hintPenalty) : -6;
  const nextScore = Math.max(15, Math.min(100, prev.masteryScore + delta));

  const updatedStats: CourseMasteryStats = {
    ...prev,
    masteryScore: nextScore,
    attempts: prev.attempts + 1,
    correctCount: prev.correctCount + (params.isCorrect ? 1 : 0),
    streak: params.isCorrect ? prev.streak + 1 : 0,
    lastPracticedAt: now,
    retentionDecayPoints: 0,
  };

  let nextWeakConcepts = [...store.weakConcepts];
  const cleanConcept = params.concept.trim();

  if (cleanConcept) {
    const existingIdx = nextWeakConcepts.findIndex(
      (w) => w.courseId === params.courseId && w.concept === cleanConcept,
    );

    if (params.isCorrect) {
      if (existingIdx >= 0) {
        const entry = nextWeakConcepts[existingIdx];
        const schedule = computeNextSpacedSchedule(
          entry,
          true,
          params.hintLevelUsed ?? 0,
          now,
        );
        nextWeakConcepts[existingIdx] = {
          ...entry,
          ...schedule,
          lastSeenAt: now,
        };
      }
    } else if (params.errorType !== 'incomplete') {
      if (existingIdx >= 0) {
        const entry = nextWeakConcepts[existingIdx];
        const schedule = computeNextSpacedSchedule(entry, false, params.hintLevelUsed ?? 0, now);
        nextWeakConcepts[existingIdx] = {
          ...entry,
          ...schedule,
          errorType: params.errorType || entry.errorType,
          lastSeenAt: now,
        };
      } else {
        nextWeakConcepts = [
          {
            id: `wc-${now}-${Math.random().toString(36).slice(2, 6)}`,
            courseId: params.courseId,
            courseTitle: params.courseTitle,
            concept: cleanConcept,
            errorType: params.errorType || 'concept',
            mistakeCount: 1,
            lastSeenAt: now,
            mastered: false,
            consecutiveCorrect: 0,
            easeFactor: 2.0,
            intervalDays: 0,
            nextReviewAt: now,
          },
          ...nextWeakConcepts,
        ].slice(0, 24);
      }
    }
  }

  const nextStore: StudyMasteryStore = {
    ...store,
    courses: {
      ...store.courses,
      [params.courseId]: updatedStats,
    },
    weakConcepts: nextWeakConcepts,
  };
  saveStudyMastery(nextStore);
  return nextStore;
}

export function recordFlashcardConfidence(
  store: StudyMasteryStore,
  params: {
    courseId: string;
    courseTitle: string;
    conceptTag: string;
    confident: boolean;
  },
): StudyMasteryStore {
  const now = Date.now();
  const prev = getCourseMasteryStats(store, params.courseId, now);
  const delta = params.confident ? 3 : -2;

  const updatedStats: CourseMasteryStats = {
    ...prev,
    masteryScore: Math.max(15, Math.min(100, prev.masteryScore + delta)),
    flashcardsReviewed: prev.flashcardsReviewed + 1,
    flashcardsMastered: prev.flashcardsMastered + (params.confident ? 1 : 0),
    lastPracticedAt: now,
    retentionDecayPoints: 0,
  };

  let nextWeakConcepts = [...store.weakConcepts];
  const cleanConcept = params.conceptTag.trim();
  if (cleanConcept) {
    const existingIdx = nextWeakConcepts.findIndex(
      (w) => w.courseId === params.courseId && w.concept === cleanConcept,
    );
    if (!params.confident) {
      if (existingIdx >= 0) {
        const entry = nextWeakConcepts[existingIdx];
        const schedule = computeNextSpacedSchedule(entry, false, 0, now);
        nextWeakConcepts[existingIdx] = {
          ...entry,
          ...schedule,
          lastSeenAt: now,
        };
      } else {
        nextWeakConcepts = [
          {
            id: `wc-fc-${now}`,
            courseId: params.courseId,
            courseTitle: params.courseTitle,
            concept: cleanConcept,
            errorType: 'concept' as PracticeErrorType,
            mistakeCount: 1,
            lastSeenAt: now,
            mastered: false,
            consecutiveCorrect: 0,
            easeFactor: 2.0,
            intervalDays: 0,
            nextReviewAt: now,
          },
          ...nextWeakConcepts,
        ].slice(0, 24);
      }
    } else if (existingIdx >= 0) {
      const entry = nextWeakConcepts[existingIdx];
      const schedule = computeNextSpacedSchedule(entry, true, 0, now);
      nextWeakConcepts[existingIdx] = {
        ...entry,
        ...schedule,
        lastSeenAt: now,
      };
    }
  }

  const nextStore: StudyMasteryStore = {
    ...store,
    courses: {
      ...store.courses,
      [params.courseId]: updatedStats,
    },
    weakConcepts: nextWeakConcepts,
    totalFlashcardsReviewed: store.totalFlashcardsReviewed + 1,
  };
  saveStudyMastery(nextStore);
  return nextStore;
}
