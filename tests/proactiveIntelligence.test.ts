import test from 'node:test';
import assert from 'node:assert/strict';
import type { CourseNotebook, NotebookPage } from '../src/types';
import {
  createInitialPersonalMemory,
  type PersonalAiMemoryStore,
} from '../src/engine/personalAiMemory';
import type { StudyMasteryStore } from '../src/engine/studyMastery';
import {
  buildCourseExamPlan,
  computeDaysUntilIsoDate,
  computeNotebookPageWhisper,
  computeProactiveBriefing,
  createInitialProactiveStore,
  detectMemoryExamSuggestions,
  detectPageGap,
  dismissProactiveInsight,
  removeCourseExamDate,
  restoreHiddenProactiveInsights,
  setProactiveEnabled,
  setQuietNotebookWhispers,
  snoozeProactiveInsight,
  toggleExamPlanTaskCompleted,
  toLocalIsoDate,
  upsertCourseExamDate,
} from '../src/engine/proactiveIntelligence';

const DAY_MS = 24 * 60 * 60 * 1000;
const FIXED_NOW = new Date('2026-11-23T12:00:00.000Z').getTime();

function makePage(overrides: Partial<NotebookPage> = {}): NotebookPage {
  return {
    id: 'p-1',
    title: 'חוק סנל ושבירת אור',
    bullets: ['קרן פוגעת עוברת מתווך 1 לתווך 2', 'הזווית נמדדת ביחס לאנך'],
    formula: 'n1 * sin(θ1) = n2 * sin(θ2)',
    afterBullets: [],
    insertedNotes: [],
    strokes: [],
    cleanedShapes: [],
    hasSimulation: false,
    isBlankReady: false,
    paperStyle: 'lined',
    updatedAt: FIXED_NOW,
    ...overrides,
  };
}

function makeCourse(overrides: Partial<CourseNotebook> = {}): CourseNotebook {
  const defaultPage = makePage();
  return {
    id: 'opto',
    title: 'אופטיקה גאומטרית',
    subtitle: 'פיזיקה 2',
    noteCount: 4,
    coverType: 'opto',
    lastLectureTitle: 'חוק סנל',
    progressPct: 60,
    currentPage: 1,
    totalPages: 4,
    audioDuration: '45:00',
    slideTitle: 'שבירת אור',
    slideBullets: ['חוק סנל'],
    transcriptSnippet: '',
    handwrittenTitle: 'חוק סנל',
    handwrittenBullets: ['חוק סנל'],
    featuredFormula: 'n1 * sin(θ1) = n2 * sin(θ2)',
    afterFormulaBullets: [],
    hasRefractionSim: true,
    notebooks: [
      {
        id: 'nb-1',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#093626',
        updatedDateLabel: 'היום',
        topics: [
          {
            id: 't-1',
            title: 'חוק סנל והחזרה גמורה',
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: 'היום',
            pages: [defaultPage],
            activePageIndex: 0,
          },
          {
            id: 't-2',
            title: 'עדשות דקות',
            tag: 'מתקדם',
            updatedDateLabel: 'אתמול',
            pages: [makePage({ id: 'p-2', title: 'נוסחת העדשה הדקה' })],
            activePageIndex: 0,
          },
        ],
        activeTopicId: 't-1',
      },
    ],
    activeNotebookId: 'nb-1',
    ...overrides,
  };
}

test('detectPageGap identifies open questions, Cornell summary gaps, unsummarized ink, and ignores clean/blank pages', () => {
  // 1. Clean complete page -> no gap
  assert.equal(detectPageGap(makePage()), null);

  // 2. Brand-new blank page -> no false positive
  assert.equal(
    detectPageGap(
      makePage({
        id: 'blank-1',
        title: 'דף 1',
        bullets: [],
        formula: '',
        isBlankReady: true,
      }),
    ),
    null,
  );

  // 3. Open question / TODO marker
  const openGap = detectPageGap(
    makePage({
      bullets: ['הגדרה בסיסית', 'למה זווית קריטית קיימת רק כש-n1 > n2?'],
    }),
  );
  assert.equal(openGap?.kind, 'open-question');
  assert.ok(openGap?.excerpt?.includes('זווית קריטית'));

  // 4. Cornell page missing bottom summary
  const cornellGap = detectPageGap(
    makePage({
      paperStyle: 'cornell',
      cornellSummary: '',
    }),
  );
  assert.equal(cornellGap?.kind, 'cornell-summary');

  // 5. Heavy handwritten ink without summary or recognized text
  const heavyStrokes = Array.from({ length: 22 }, (_, i) => ({
    points: [
      { x: 10 + i, y: 20 },
      { x: 40 + i, y: 25 },
    ],
    color: '#112A20',
    width: 2,
  }));
  const inkGap = detectPageGap(
    makePage({
      bullets: [],
      formula: '',
      strokes: heavyStrokes,
      recognizedInkText: '',
    }),
  );
  assert.equal(inkGap?.kind, 'unsummarized-ink');
  assert.equal(inkGap?.strokeCount, 22);

  // 6. Sparse titled lecture page
  const sparseGap = detectPageGap(
    makePage({
      title: 'התאבכות מרובת קרניים',
      bullets: [],
      formula: '',
      strokes: [],
      isBlankReady: false,
    }),
  );
  assert.equal(sparseGap?.kind, 'sparse-page');
});

test('computeProactiveBriefing surfaces SM-2 due weak concepts and Ebbinghaus retention decay alerts', () => {
  const course = makeCourse();
  const mastery: StudyMasteryStore = {
    courses: {
      opto: {
        courseId: 'opto',
        masteryScore: 76,
        attempts: 6,
        correctCount: 4,
        streak: 1,
        flashcardsReviewed: 5,
        flashcardsMastered: 3,
        lastPracticedAt: FIXED_NOW - 7 * DAY_MS,
      },
    },
    weakConcepts: [
      {
        id: 'wc-1',
        courseId: 'opto',
        courseTitle: 'אופטיקה גאומטרית',
        concept: 'זווית קריטית',
        errorType: 'concept',
        mistakeCount: 3,
        lastSeenAt: FIXED_NOW - 4 * DAY_MS,
        mastered: false,
        intervalDays: 1,
        nextReviewAt: FIXED_NOW - DAY_MS,
      },
    ],
    totalFlashcardsReviewed: 5,
  };

  const briefing = computeProactiveBriefing({
    courses: [course],
    mastery,
    proactiveStore: createInitialProactiveStore(),
    lang: 'he',
    now: FIXED_NOW,
  });

  const spaced = briefing.insights.filter((i) => i.category === 'spaced-review');
  assert.equal(spaced.length, 2);
  assert.equal(spaced[0].targetWeakConcept, 'זווית קריטית');
  assert.equal(spaced[0].urgency, 'high');
  assert.equal(spaced[1].id, 'decay:opto');
});

test('buildCourseExamPlan builds adaptive countdown plan and updates readiness on task completion', () => {
  const course = makeCourse();
  const examDateIso = toLocalIsoDate(FIXED_NOW + 6 * DAY_MS);
  assert.equal(computeDaysUntilIsoDate(examDateIso, FIXED_NOW), 6);

  let store = createInitialProactiveStore();
  store = upsertCourseExamDate(store, 'opto', examDateIso, "מועד א'", FIXED_NOW);

  const mastery: StudyMasteryStore = {
    courses: {
      opto: {
        courseId: 'opto',
        masteryScore: 68,
        attempts: 4,
        correctCount: 3,
        streak: 2,
        flashcardsReviewed: 2,
        flashcardsMastered: 1,
        lastPracticedAt: FIXED_NOW - DAY_MS,
      },
    },
    weakConcepts: [
      {
        id: 'wc-1',
        courseId: 'opto',
        courseTitle: 'אופטיקה גאומטרית',
        concept: 'החזרה גמורה',
        errorType: 'algebra',
        mistakeCount: 2,
        lastSeenAt: FIXED_NOW - DAY_MS,
        mastered: false,
        nextReviewAt: FIXED_NOW - 1000,
      },
    ],
    totalFlashcardsReviewed: 2,
  };

  const plan = buildCourseExamPlan(
    course,
    store.exams.opto,
    mastery,
    store.preferences.completedPlanTaskIds,
    'he',
    FIXED_NOW,
  );

  assert.ok(plan);
  assert.equal(plan.daysRemaining, 6);
  assert.ok(plan.tasks.length >= 4);
  assert.equal(plan.tasks[0].actionKind, 'practice');
  assert.equal(plan.tasks[plan.tasks.length - 1].actionKind, 'exam-mock');

  const initialReadiness = plan.readinessPct;
  store = toggleExamPlanTaskCompleted(store, plan.tasks[0].id);
  const updatedPlan = buildCourseExamPlan(
    course,
    store.exams.opto,
    mastery,
    store.preferences.completedPlanTaskIds,
    'he',
    FIXED_NOW,
  );
  assert.ok(updatedPlan);
  assert.equal(updatedPlan.tasks[0].completed, true);
  assert.ok(updatedPlan.readinessPct > initialReadiness);

  const cleared = removeCourseExamDate(store, 'opto');
  assert.equal(cleared.exams.opto, undefined);
});

test('detectMemoryExamSuggestions extracts upcoming exam dates from Personal AI Memory', () => {
  const course = makeCourse();
  const upcomingDate = toLocalIsoDate(FIXED_NOW + 10 * DAY_MS);
  const memory: PersonalAiMemoryStore = {
    ...createInitialPersonalMemory(),
    updatedAt: FIXED_NOW,
    recentEpisodes: [
      {
        question: `המבחן שלנו ב-אופטיקה גאומטרית בתאריך ${upcomingDate}, מה חשוב ללמוד?`,
        courseTitle: 'אופטיקה גאומטרית',
        topic: 'חוק סנל',
        timestamp: FIXED_NOW - DAY_MS,
      },
    ],
  };

  const suggestions = detectMemoryExamSuggestions([course], memory, {}, FIXED_NOW);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].courseId, 'opto');
  assert.equal(suggestions[0].examDateIso, upcomingDate);
});

test('Proactive Intelligence respects Focus Mode, global pause, notebook quiet toggle, 24h snooze, and dismissal', () => {
  const gapPage = makePage({
    id: 'p-gap',
    bullets: ['להשלים את הוכחת משפט פרמה'],
  });
  const course = makeCourse({
    notebooks: [
      {
        id: 'nb-1',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#093626',
        updatedDateLabel: 'היום',
        topics: [
          {
            id: 't-1',
            title: 'עקרון פרמה',
            tag: 'חשוב',
            updatedDateLabel: 'היום',
            pages: [gapPage],
            activePageIndex: 0,
          },
        ],
        activeTopicId: 't-1',
      },
    ],
  });
  const mastery: StudyMasteryStore = {
    courses: {},
    weakConcepts: [],
    totalFlashcardsReviewed: 0,
  };

  const store = createInitialProactiveStore();

  // Active whisper found for open gap on page
  const whisper = computeNotebookPageWhisper({
    course,
    activeNotebook: course.notebooks![0],
    activeTopic: course.notebooks![0].topics[0],
    page: gapPage,
    pageIndex: 0,
    mastery,
    proactiveStore: store,
    lang: 'he',
    now: FIXED_NOW,
    inkFocusMode: false,
  });
  assert.ok(whisper);
  assert.equal(whisper.category, 'notebook-gap');

  // Focus mode immediately suppresses notebook whisper
  const inFocus = computeNotebookPageWhisper({
    course,
    activeNotebook: course.notebooks![0],
    activeTopic: course.notebooks![0].topics[0],
    page: gapPage,
    pageIndex: 0,
    mastery,
    proactiveStore: store,
    lang: 'he',
    now: FIXED_NOW,
    inkFocusMode: true,
  });
  assert.equal(inFocus, null);

  // Snooze 24h suppresses during window and resurfaces after 25h
  const snoozed = snoozeProactiveInsight(store, whisper.id, 24, FIXED_NOW);
  assert.equal(
    computeNotebookPageWhisper({
      course,
      page: gapPage,
      pageIndex: 0,
      mastery,
      proactiveStore: snoozed,
      lang: 'he',
      now: FIXED_NOW + 12 * 60 * 60 * 1000,
    }),
    null,
  );
  assert.ok(
    computeNotebookPageWhisper({
      course,
      page: gapPage,
      pageIndex: 0,
      mastery,
      proactiveStore: snoozed,
      lang: 'he',
      now: FIXED_NOW + 25 * 60 * 60 * 1000,
    }),
  );

  // Dismiss & restore cycle
  const dismissed = dismissProactiveInsight(store, whisper.id);
  const briefingDismissed = computeProactiveBriefing({
    courses: [course],
    mastery,
    proactiveStore: dismissed,
    lang: 'he',
    now: FIXED_NOW,
  });
  assert.equal(briefingDismissed.insights.length, 0);
  assert.equal(briefingDismissed.hiddenCount, 1);

  const restored = restoreHiddenProactiveInsights(dismissed);
  const briefingRestored = computeProactiveBriefing({
    courses: [course],
    mastery,
    proactiveStore: restored,
    lang: 'he',
    now: FIXED_NOW,
  });
  assert.equal(briefingRestored.insights.length, 1);

  // Mute notebook whispers only -> notebook whisper null, Home briefing still active
  const quietNb = setQuietNotebookWhispers(store, true);
  assert.equal(
    computeNotebookPageWhisper({
      course,
      page: gapPage,
      pageIndex: 0,
      mastery,
      proactiveStore: quietNb,
      lang: 'he',
      now: FIXED_NOW,
    }),
    null,
  );
  assert.equal(
    computeProactiveBriefing({
      courses: [course],
      mastery,
      proactiveStore: quietNb,
      lang: 'he',
      now: FIXED_NOW,
    }).insights.length,
    1,
  );

  // Global pause -> Home empty
  const paused = setProactiveEnabled(store, false);
  assert.equal(
    computeProactiveBriefing({
      courses: [course],
      mastery,
      proactiveStore: paused,
      lang: 'he',
      now: FIXED_NOW,
    }).insights.length,
    0,
  );
});
