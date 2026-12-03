import type {
  ConvertedDocContent,
  CourseMaterial,
  CourseNotebook,
  CourseSubNotebook,
  CourseTopic,
  HandwritingProfile,
  NotebookPage,
  PaperSettings,
  PracticeFeedback,
  PracticeQuestion,
} from '../types';
import { getTodayLocaleLabel } from '../engine/dateUtils';
import { DEFAULT_PAPER_SETTINGS } from '../engine/paperStyles';
import {
  getCurrentLanguage,
  translateBilingual,
  type AppLanguage,
} from '../i18n/LanguageContext';
import {
  INITIAL_COURSES_EN,
  INITIAL_DOCUMENT_EN,
  INITIAL_HANDWRITING_PROFILE_EN,
  INITIAL_PRACTICE_FEEDBACK_EN,
  INITIAL_PRACTICE_QUESTIONS_EN,
  SAMPLE_DOCUMENTS_EN,
  STARTER_COURSE_TEMPLATE_EN,
  localizeBuiltInCoursesFromTemplates,
  localizeHandwritingProfileFromTemplates,
  localizeSampleDocumentFromTemplates,
} from './localizedDemoData';

export const INITIAL_HANDWRITING_PROFILE: HandwritingProfile = {
  isReady: false,
  styleLabel: 'סגנון טבעי',
  stylePreset: 'natural',
  spacing: 'medium',
  fontSize: 'regular',
  slantDeg: -1.5,
  letterSpacingEm: 0.01,
  completedSamples: 0,
  totalSamples: 80,
  previewText: 'שלום! למדתי 2x + 5 = 15 ב-Ketav',
  summary: 'כתבו בתיבות או העלו דף סרוק כדי שהמערכת תלמד עברית, אנגלית, מספרים ונוסחאות בכתב ידכם.',
  lastSavedText: 'מוכן לכתיבה',
};

export const COURSE_SPINE_COLORS: Record<CourseNotebook['coverType'], string> = {
  ml: '#A8BA90',
  os: '#DC7B42',
  opto: '#DDB055',
  prob: '#B25E3B',
  custom: '#5F7D65',
};

export const DEFAULT_TOPIC_PAGE_COUNT = 3;

export function createBlankNotebookPage(
  pageNum: number,
  title = '',
  paperSettings?: PaperSettings,
): NotebookPage {
  const resolved = paperSettings || DEFAULT_PAPER_SETTINGS;
  return {
    id: `page-${Date.now()}-${pageNum}-${Math.random().toString(36).slice(2, 6)}`,
    title: title || translateBilingual(`דף ${pageNum}`, `Page ${pageNum}`),
    bullets: [],
    formula: '',
    afterBullets: [],
    insertedNotes: [],
    strokes: [],
    cleanedShapes: [],
    hasSimulation: false,
    isBlankReady: true,
    paperStyle: resolved.style,
    paperSettings: { ...resolved },
    updatedAt: Date.now(),
  };
}

/**
 * Creates a unified multi-page lecture or recitation notebook (default: 3 continuous
 * pages stacked together so the user scrolls down through the entire lesson/exercise).
 */
export function createMultiPageNotebookPages(
  topicTitle: string,
  count = DEFAULT_TOPIC_PAGE_COUNT,
  paperSettings?: PaperSettings,
  firstPageOverride?: Partial<NotebookPage>,
): NotebookPage[] {
  const safeCount = Math.max(1, Math.min(20, Math.round(count)));
  const cleanTitle = topicTitle.trim() || translateBilingual('מחברת חדשה', 'New Notebook');
  const pages: NotebookPage[] = [];
  for (let i = 1; i <= safeCount; i++) {
    const pageTitle =
      i === 1
        ? cleanTitle
        : `${cleanTitle} · ${translateBilingual(`עמוד ${i}`, `Page ${i}`)}`;
    const base = createBlankNotebookPage(i, pageTitle, paperSettings);
    pages.push(i === 1 && firstPageOverride ? { ...base, ...firstPageOverride } : base);
  }
  return pages;
}

/**
 * Pads a topic's page array up to `minCount` (default 3) continuous pages while
 * preserving all existing pages and strokes untouched.
 */
export function ensureMinTopicPages(
  pages: NotebookPage[],
  topicTitle: string,
  minCount = DEFAULT_TOPIC_PAGE_COUNT,
  paperSettings?: PaperSettings,
): NotebookPage[] {
  const basePages = Array.isArray(pages) && pages.length > 0
    ? pages.map(sanitizePageItem)
    : [createBlankNotebookPage(1, topicTitle, paperSettings)];
  if (basePages.length >= minCount) return basePages;
  const resolvedPaper = basePages[0].paperSettings || paperSettings || DEFAULT_PAPER_SETTINGS;
  const cleanTitle = topicTitle.trim() || basePages[0].title || translateBilingual('עמוד', 'Page');
  const result = [...basePages];
  for (let i = result.length + 1; i <= minCount; i++) {
    result.push(
      createBlankNotebookPage(
        i,
        `${cleanTitle} · ${translateBilingual(`עמוד ${i}`, `Page ${i}`)}`,
        resolvedPaper,
      ),
    );
  }
  return result;
}

function defaultMaterialsForCourse(course: Partial<CourseNotebook>): CourseMaterial[] {
  const title =
    course.slideTitle ||
    translateBilingual(
      `מצגת מבוא — ${course.title || 'קורס'}`,
      `Intro Slides — ${course.title || 'Course'}`,
    );
  const bullets = Array.isArray(course.slideBullets) ? course.slideBullets : [];
  return [
    {
      id: `mat-${course.id || 'c'}-1`,
      title,
      kind: 'slides',
      summary:
        bullets.join(' ') ||
        translateBilingual('מצגת ההרצאה המרכזית של הקורס.', 'Core lecture slides for the course.'),
      uploadedDateLabel: getTodayLocaleLabel(),
    },
  ];
}

export function getCourseActiveSubNotebook(course: CourseNotebook): CourseSubNotebook | undefined {
  if (!course.notebooks || course.notebooks.length === 0) return undefined;
  return course.notebooks.find((n) => n.id === course.activeNotebookId) ?? course.notebooks[0];
}

export function getCourseActiveTopic(course: CourseNotebook): CourseTopic | undefined {
  const nb = getCourseActiveSubNotebook(course);
  if (!nb || nb.topics.length === 0) return undefined;
  return nb.topics.find((t) => t.id === nb.activeTopicId) ?? nb.topics[0];
}

export function getNotebookPageCount(nb: CourseSubNotebook): number {
  return nb.topics.reduce((acc, t) => acc + Math.max(1, t.pages.length), 0);
}

export function getCourseTotalPageCount(course: CourseNotebook): number {
  if (course.notebooks && course.notebooks.length > 0) {
    return course.notebooks.reduce((acc, nb) => acc + getNotebookPageCount(nb), 0);
  }
  return course.pages?.length || course.totalPages || 1;
}

export function sanitizePageItem(p: NotebookPage): NotebookPage {
  const fallbackStyle = p.paperSettings?.style || p.paperStyle || 'lined';
  return {
    ...p,
    strokes: Array.isArray(p.strokes)
      ? p.strokes.map((s) =>
          Array.isArray(s)
            ? { points: s, color: '#0D2B20', width: 2.4 }
            : s,
        )
      : [],
    cleanedShapes: Array.isArray(p.cleanedShapes) ? p.cleanedShapes : [],
    insertedNotes: Array.isArray(p.insertedNotes) ? p.insertedNotes : [],
    bullets: Array.isArray(p.bullets) ? p.bullets : [],
    afterBullets: Array.isArray(p.afterBullets) ? p.afterBullets : [],
    blocks: Array.isArray(p.blocks) ? p.blocks : undefined,
    objects: Array.isArray(p.objects) ? p.objects : undefined,
    paperStyle: fallbackStyle,
    paperSettings: p.paperSettings
      ? {
          style: p.paperSettings.style || fallbackStyle,
          density: p.paperSettings.density || 'standard',
          tone: p.paperSettings.tone || 'cream',
          showMarginAndRings: p.paperSettings.showMarginAndRings ?? true,
        }
      : undefined,
    updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
  };
}

export function normalizeCourseHierarchy(rawCourse: CourseNotebook): CourseNotebook {
  const todayLabel = getTodayLocaleLabel();
  const legacyPages =
    Array.isArray(rawCourse.pages) && rawCourse.pages.length > 0
      ? rawCourse.pages.map(sanitizePageItem)
      : [createBlankNotebookPage(1, rawCourse.handwrittenTitle || rawCourse.title)];

  let notebooks: CourseSubNotebook[];
  if (Array.isArray(rawCourse.notebooks) && rawCourse.notebooks.length > 0) {
    notebooks = rawCourse.notebooks.map((nb, nIdx) => {
      const topics =
        Array.isArray(nb.topics) && nb.topics.length > 0
          ? nb.topics.map((t, tIdx) => {
              const sanitizedPages =
                Array.isArray(t.pages) && t.pages.length > 0
                  ? t.pages.map(sanitizePageItem)
                  : [createBlankNotebookPage(1, t.title || nb.title)];
              const maxPageUpdated = sanitizedPages.reduce(
                (maxTs, p) => Math.max(maxTs, typeof p.updatedAt === 'number' ? p.updatedAt : 0),
                0,
              );
              return {
                ...t,
                id: t.id || `topic-${nIdx}-${tIdx}`,
                title: t.title || rawCourse.title,
                tag: t.tag || 'בסיסי',
                pinned: Boolean(t.pinned),
                updatedDateLabel: t.updatedDateLabel || todayLabel,
                updatedAt:
                  typeof t.updatedAt === 'number' && t.updatedAt > 0
                    ? Math.max(t.updatedAt, maxPageUpdated)
                    : maxPageUpdated || Date.now(),
                pages: sanitizedPages,
              };
            })
          : [
              {
                id: `${nb.id || `nb-${nIdx}`}-t1`,
                title: nb.title || rawCourse.title,
                tag: 'בסיסי' as const,
                pinned: false,
                updatedDateLabel: todayLabel,
                updatedAt: Date.now(),
                pages: [createBlankNotebookPage(1, nb.title || rawCourse.title)],
                activePageIndex: 0,
              },
            ];
      const activeTopicId =
        topics.find((t) => t.id === nb.activeTopicId)?.id ?? topics[0].id;
      const maxTopicUpdated = topics.reduce(
        (maxTs, t) => Math.max(maxTs, typeof t.updatedAt === 'number' ? t.updatedAt : 0),
        0,
      );
      return {
        ...nb,
        id: nb.id || `nb-${nIdx}`,
        coverKind: nb.coverKind || 'lectures',
        spineColor: nb.spineColor || COURSE_SPINE_COLORS[rawCourse.coverType || 'custom'],
        updatedDateLabel: nb.updatedDateLabel || todayLabel,
        updatedAt:
          typeof nb.updatedAt === 'number' && nb.updatedAt > 0
            ? Math.max(nb.updatedAt, maxTopicUpdated)
            : maxTopicUpdated || Date.now(),
        topics,
        activeTopicId,
      };
    });
  } else {
    const nowTs = Date.now();
    const lecture1Title = translateBilingual(
      `הרצאה 1 — ${rawCourse.handwrittenTitle || rawCourse.title}`,
      `Lecture 1 — ${rawCourse.handwrittenTitle || rawCourse.title}`,
    );
    const recitation1Title = translateBilingual(
      `תרגול 1 — ${rawCourse.title}`,
      `Recitation 1 — ${rawCourse.title}`,
    );
    const lecture1Pages = ensureMinTopicPages(legacyPages, lecture1Title, DEFAULT_TOPIC_PAGE_COUNT);
    const recitation1Pages = createMultiPageNotebookPages(
      recitation1Title,
      DEFAULT_TOPIC_PAGE_COUNT,
    );
    notebooks = [
      {
        id: `${rawCourse.id}-lectures`,
        title: translateBilingual('הרצאות', 'Lectures'),
        coverKind: 'lectures',
        spineColor: rawCourse.spineColor || COURSE_SPINE_COLORS[rawCourse.coverType || 'custom'],
        updatedDateLabel: rawCourse.lastOpenedLabel || todayLabel,
        updatedAt: nowTs,
        activeTopicId: `${rawCourse.id}-topic-1`,
        topics: [
          {
            id: `${rawCourse.id}-topic-1`,
            title: lecture1Title,
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: todayLabel,
            updatedAt: nowTs,
            pages: lecture1Pages,
            activePageIndex: Math.min(rawCourse.activePageIndex ?? 0, lecture1Pages.length - 1),
          },
        ],
      },
      {
        id: `${rawCourse.id}-recitations`,
        title: translateBilingual('תרגולים', 'Recitations'),
        coverKind: 'recitations',
        spineColor: '#A8BA90',
        updatedDateLabel: todayLabel,
        updatedAt: nowTs - 1000,
        activeTopicId: `${rawCourse.id}-topic-rec`,
        topics: [
          {
            id: `${rawCourse.id}-topic-rec`,
            title: recitation1Title,
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: todayLabel,
            updatedAt: nowTs - 1000,
            pages: recitation1Pages,
            activePageIndex: 0,
          },
        ],
      },
    ];
  }

  const activeNb =
    notebooks.find((n) => n.id === rawCourse.activeNotebookId) ?? notebooks[0];
  const activeTopic =
    activeNb.topics.find((t) => t.id === activeNb.activeTopicId) ?? activeNb.topics[0];
  const activeTopicPages = activeTopic.pages.length > 0 ? activeTopic.pages : legacyPages;
  const activeIdx = Math.min(
    activeTopic.activePageIndex ?? rawCourse.activePageIndex ?? 0,
    activeTopicPages.length - 1,
  );
  const activePage = activeTopicPages[activeIdx] || activeTopicPages[0];

  const isPageAuthored = (p: NotebookPage): boolean =>
    !p.isBlankReady ||
    p.bullets.length > 0 ||
    p.afterBullets.length > 0 ||
    p.insertedNotes.length > 0 ||
    p.strokes.length > 0 ||
    Boolean(p.formula?.trim()) ||
    Boolean(p.blocks && p.blocks.length > 0) ||
    Boolean(p.objects && p.objects.length > 0) ||
    Boolean(p.pdfBackgroundDataUrl) ||
    Boolean(p.cornellSummary?.trim());

  const allPages = notebooks.flatMap((n) => n.topics.flatMap((t) => t.pages));
  const notesTotal = allPages.reduce(
    (acc, p) =>
      acc +
      p.insertedNotes.length +
      p.bullets.length +
      p.afterBullets.length +
      (p.blocks?.length || 0) +
      (p.objects?.length || 0) +
      (p.formula ? 1 : 0) +
      (p.strokes.length > 0 ? 1 : 0) +
      (p.pdfBackgroundDataUrl ? 1 : 0) +
      (p.cornellSummary?.trim() ? 1 : 0),
    0,
  );

  // Measure progress across topics + authored sheets without penalizing untouched blank continuation pages
  const allTopics = notebooks.flatMap((n) => n.topics);
  const authoredTopicCount = allTopics.filter((t) => t.pages.some(isPageAuthored)).length;
  const effectivePagesDenominator = allTopics.reduce((sum, t) => {
    const authoredInTopic = t.pages.filter(isPageAuthored).length;
    return sum + (authoredInTopic > 0 ? authoredInTopic : 1);
  }, 0);
  const authoredPages = allPages.filter(isPageAuthored).length;
  const computedProgressPct =
    authoredPages === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            ((authoredPages / Math.max(1, effectivePagesDenominator)) * 0.65 +
              (authoredTopicCount / Math.max(1, allTopics.length)) * 0.35) *
              100,
          ),
        );

  const maxNbUpdated = notebooks.reduce(
    (maxTs, nb) => Math.max(maxTs, typeof nb.updatedAt === 'number' ? nb.updatedAt : 0),
    0,
  );

  const isDemoCourse =
    rawCourse.id === 'opto' || rawCourse.id === 'ml' || rawCourse.id === 'prob';
  const materials = Array.isArray(rawCourse.materials)
    ? rawCourse.materials
    : isDemoCourse
      ? defaultMaterialsForCourse(rawCourse)
      : [];

  return {
    ...rawCourse,
    code: typeof rawCourse.code === 'string' ? rawCourse.code : '',
    semester: rawCourse.semester || translateBilingual("סמסטר א'", 'Fall · Sem A'),
    spineColor: rawCourse.spineColor || COURSE_SPINE_COLORS[rawCourse.coverType || 'custom'],
    archived: Boolean(rawCourse.archived),
    lastOpenedLabel: rawCourse.lastOpenedLabel || todayLabel,
    lastOpenedAt:
      typeof rawCourse.lastOpenedAt === 'number' && rawCourse.lastOpenedAt > 0
        ? rawCourse.lastOpenedAt
        : maxNbUpdated || Date.now(),
    updatedAt:
      typeof rawCourse.updatedAt === 'number' && rawCourse.updatedAt > 0
        ? Math.max(rawCourse.updatedAt, maxNbUpdated)
        : maxNbUpdated || Date.now(),
    notebooks,
    activeNotebookId: activeNb.id,
    materials,
    pages: activeTopicPages,
    activePageIndex: activeIdx,
    currentPage: activeIdx + 1,
    totalPages: allPages.length,
    noteCount: notesTotal,
    handwrittenTitle: activePage?.title || rawCourse.handwrittenTitle || rawCourse.title,
    handwrittenBullets: activePage?.bullets || rawCourse.handwrittenBullets || [],
    featuredFormula: activePage?.formula || rawCourse.featuredFormula || '',
    afterFormulaBullets: activePage?.afterBullets || rawCourse.afterFormulaBullets || [],
    progressPct: computedProgressPct,
  };
}

export function updateActiveTopicPagesInCourse(
  course: CourseNotebook,
  nextPages: NotebookPage[],
  nextActivePageIndex: number,
): CourseNotebook {
  const normalized = normalizeCourseHierarchy(course);
  const activeNbId = normalized.activeNotebookId;
  const activeNb = getCourseActiveSubNotebook(normalized);
  const activeTopicId = activeNb?.activeTopicId;

  const today = getTodayLocaleLabel();
  const nowTs = Date.now();
  const updatedNotebooks = (normalized.notebooks || []).map((nb) => {
    if (nb.id !== activeNbId) return nb;
    return {
      ...nb,
      updatedDateLabel: today,
      updatedAt: nowTs,
      topics: nb.topics.map((t) =>
        t.id === activeTopicId
          ? {
              ...t,
              pages: nextPages.map(sanitizePageItem),
              activePageIndex: Math.min(nextActivePageIndex, Math.max(0, nextPages.length - 1)),
              updatedDateLabel: today,
              updatedAt: nowTs,
            }
          : t,
      ),
    };
  });

  const activePage = nextPages[nextActivePageIndex] || nextPages[0];
  return normalizeCourseHierarchy({
    ...normalized,
    notebooks: updatedNotebooks,
    pages: nextPages,
    activePageIndex: nextActivePageIndex,
    lastOpenedLabel: today,
    lastOpenedAt: nowTs,
    updatedAt: nowTs,
    lastLectureTitle: activePage?.title || normalized.lastLectureTitle,
    handwrittenTitle: activePage?.title || normalized.title,
    handwrittenBullets: activePage?.bullets || [],
    featuredFormula: activePage?.formula || '',
    afterFormulaBullets: activePage?.afterBullets || [],
  });
}

export function createStarterWorkspaceCourses(langOverride?: AppLanguage): CourseNotebook[] {
  const active = langOverride ?? getCurrentLanguage();
  const today = getTodayLocaleLabel(active);
  if (active === 'en') {
    const enClone: CourseNotebook = JSON.parse(JSON.stringify(STARTER_COURSE_TEMPLATE_EN));
    enClone.lastOpenedLabel = today;
    if (enClone.notebooks?.[0]) {
      enClone.notebooks[0].updatedDateLabel = today;
      if (enClone.notebooks[0].topics?.[0]) {
        enClone.notebooks[0].topics[0].updatedDateLabel = today;
        enClone.notebooks[0].topics[0].pages = ensureMinTopicPages(
          enClone.notebooks[0].topics[0].pages,
          enClone.notebooks[0].topics[0].title,
          DEFAULT_TOPIC_PAGE_COUNT,
        );
      }
    }
    if (!enClone.notebooks?.some((nb) => nb.coverKind === 'recitations')) {
      enClone.notebooks = [
        ...(enClone.notebooks || []),
        {
          id: 'starter-nb-recitations',
          title: 'Recitations',
          coverKind: 'recitations',
          spineColor: '#A8BA90',
          updatedDateLabel: today,
          activeTopicId: 'starter-nb-rec-1',
          topics: [
            {
              id: 'starter-nb-rec-1',
              title: 'Recitation 1',
              tag: 'בסיסי',
              pinned: false,
              updatedDateLabel: today,
              activePageIndex: 0,
              pages: createMultiPageNotebookPages('Recitation 1', DEFAULT_TOPIC_PAGE_COUNT),
            },
          ],
        },
      ];
    }
    return [normalizeCourseHierarchy(enClone)];
  }
  const lecture1Pages = createMultiPageNotebookPages('הרצאה 1', DEFAULT_TOPIC_PAGE_COUNT);
  const recitation1Pages = createMultiPageNotebookPages('תרגול 1', DEFAULT_TOPIC_PAGE_COUNT);
  return [
    normalizeCourseHierarchy({
      id: 'starter-nb',
      title: 'המחברת שלי',
      subtitle: 'מחברות הרצאות ותרגולים — 3 עמודים רציפים בכל שיעור',
      code: '101',
      semester: "סמסטר א'",
      spineColor: '#5F7D65',
      lastOpenedLabel: today,
      noteCount: 0,
      coverType: 'custom',
      lastLectureTitle: 'הרצאה 1 · 3 עמודים רציפים',
      progressPct: 0,
      currentPage: 1,
      totalPages: lecture1Pages.length + recitation1Pages.length,
      audioDuration: '00:00',
      slideTitle: 'המחברת שלי',
      slideBullets: [],
      transcriptSnippet: '',
      handwrittenTitle: 'המחברת שלי',
      handwrittenBullets: [],
      featuredFormula: '',
      afterFormulaBullets: [],
      hasRefractionSim: false,
      activeNotebookId: 'starter-nb-lectures',
      activePageIndex: 0,
      pages: lecture1Pages,
      materials: [],
      notebooks: [
        {
          id: 'starter-nb-lectures',
          title: 'הרצאות',
          coverKind: 'lectures',
          spineColor: '#5F7D65',
          updatedDateLabel: today,
          activeTopicId: 'starter-nb-topic-1',
          topics: [
            {
              id: 'starter-nb-topic-1',
              title: 'הרצאה 1',
              tag: 'בסיסי',
              pinned: false,
              updatedDateLabel: today,
              activePageIndex: 0,
              pages: lecture1Pages,
            },
          ],
        },
        {
          id: 'starter-nb-recitations',
          title: 'תרגולים',
          coverKind: 'recitations',
          spineColor: '#A8BA90',
          updatedDateLabel: today,
          activeTopicId: 'starter-nb-rec-1',
          topics: [
            {
              id: 'starter-nb-rec-1',
              title: 'תרגול 1',
              tag: 'בסיסי',
              pinned: false,
              updatedDateLabel: today,
              activePageIndex: 0,
              pages: recitation1Pages,
            },
          ],
        },
      ],
    }),
  ];
}

const STARTER_COURSE_TEMPLATE_HE: CourseNotebook = {
  id: 'starter-nb',
  title: 'המחברת שלי',
  subtitle: 'מחברת אישית נקייה לכתיבה, שרטוט וסיכומים',
  code: '101',
  semester: "סמסטר א'",
  spineColor: '#5F7D65',
  lastOpenedLabel: 'היום',
  noteCount: 0,
  coverType: 'custom',
  lastLectureTitle: 'דף 1 · מחברת ריקה ומוכנה',
  progressPct: 0,
  currentPage: 1,
  totalPages: 1,
  audioDuration: '00:00',
  slideTitle: 'המחברת שלי',
  slideBullets: [],
  transcriptSnippet: '',
  handwrittenTitle: 'המחברת שלי',
  handwrittenBullets: [],
  featuredFormula: '',
  afterFormulaBullets: [],
  hasRefractionSim: false,
  activeNotebookId: 'starter-nb-lectures',
  activePageIndex: 0,
  pages: [createBlankNotebookPage(1, 'דף פתיחה — המחברת שלי')],
  materials: [],
  notebooks: [
    {
      id: 'starter-nb-lectures',
      title: 'הרצאות וסיכומים',
      coverKind: 'lectures',
      spineColor: '#5F7D65',
      updatedDateLabel: 'היום',
      activeTopicId: 'starter-nb-topic-1',
      topics: [
        {
          id: 'starter-nb-topic-1',
          title: 'סיכום ראשון',
          tag: 'בסיסי',
          pinned: false,
          updatedDateLabel: 'היום',
          activePageIndex: 0,
          pages: [createBlankNotebookPage(1, 'דף פתיחה — המחברת שלי')],
        },
      ],
    },
  ],
};

export const INITIAL_COURSES: CourseNotebook[] = [
  {
    id: 'ml',
    title: 'למידת מכונה',
    subtitle: 'רשתות נוירונים ואופטימיזציה',
    code: '202-1-3041',
    semester: "סמסטר א'",
    spineColor: '#A8BA90',
    lastOpenedLabel: getTodayLocaleLabel('he'),
    noteCount: 12,
    coverType: 'ml',
    lastLectureTitle: 'רגרסיה ליניארית',
    progressPct: 68,
    currentPage: 1,
    totalPages: 67,
    audioDuration: '00:00',
    slideTitle: 'מצגת 6 · אופטימיזציה באמצעות Gradient Descent ורגרסיה',
    slideBullets: [
      'פונקציית ההפסד L(θ) מודדת את הפער בין תחזית המודל לערך האמיתי.',
      'עדכון המשקולות מתבצע בכיוון ההפוך לגרדיאנט עם קצב למידה α.',
      'פתרון סגור לרגרסיה ליניארית מתקבל מהמשוואות הנורמליות.',
    ],
    transcriptSnippet: '',
    handwrittenTitle: 'רגרסיה ליניארית',
    handwrittenBullets: [
      'ייצוג המודל הליניארי במרחב התכונות X ובקטור הרעש ε:',
      'אומדן הריבועים הפחותים θ̂ ממזער את שגיאת ה-MSE:',
    ],
    featuredFormula: 'y = Xθ + ε ,   θ̂ = (XᵀX)⁻¹ Xᵀy',
    afterFormulaBullets: [
      'θ_(t+1) = θ_t - α · ∇L(θ_t) עבור אופטימיזציה איטרטיבית בממדים גבוהים.',
      'α — קצב הלמידה (Learning Rate), קובע את גודל הצעד.',
    ],
    hasRefractionSim: false,
    activeNotebookId: 'ml-lectures',
    materials: [
      {
        id: 'ml-mat-1',
        title: 'מצגת 4 — רגרסיה ליניארית ואופטימיזציה.pdf',
        kind: 'slides',
        summary: 'משוואות נורמליות, פונקציית הפסד MSE וירידת גרדיאנט סטוכסטית.',
        uploadedDateLabel: getTodayLocaleLabel('he'),
      },
      {
        id: 'ml-mat-2',
        title: 'דף נוסחאות מסכם — רגרסיה ורגולריזציה',
        kind: 'summary',
        summary: 'השוואה בין Ridge L2 ו-Lasso L1 ותנאי איפוס הגרדיאנט.',
        uploadedDateLabel: 'לאחרונה',
      },
    ],
    notebooks: [
      {
        id: 'ml-lectures',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#A8BA90',
        updatedDateLabel: getTodayLocaleLabel('he'),
        activeTopicId: 'ml-topic-reg',
        topics: [
          {
            id: 'ml-topic-reg',
            title: 'רגרסיה ליניארית',
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [
              {
                id: 'ml-p1',
                title: 'רגרסיה ליניארית וירידת גרדיאנט',
                bullets: [
                  'מזעור פונקציית ההפסד L(θ) על ידי צעדים חוזרים במרחב הפרמטרים.',
                  'קשר העדכון האיטרטיבי בכל צעד t ופתרון סגור:',
                ],
                formula: 'θ_(t+1) = θ_t - α · ∇L(θ_t)',
                afterBullets: [
                  'אומדן OLS: θ̂ = (XᵀX)⁻¹Xᵀy כאשר המטריצה X בעלת דרגה מלאה.',
                  'α — קצב הלמידה (Learning Rate), מאזן בין מהירות להתכנסות.',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 3,
              },
              createBlankNotebookPage(2, 'דוגמת חישוב MSE'),
            ],
          },
          {
            id: 'ml-topic-gd',
            title: 'ירידת גרדיאנט',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: 'לאחרונה',
            activePageIndex: 0,
            pages: [
              {
                id: 'ml-p2',
                title: 'Gradient Descent & Momentum',
                bullets: ['חישוב כיוון הירידה החדה ביותר על משטח המטרה.'],
                formula: '∇L(θ) = (2/n) Xᵀ(Xθ - y)',
                afterBullets: ['שילוב תנע מקטין תנודות בעמקים צרים.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
        ],
      },
      {
        id: 'ml-recitations',
        title: 'תרגולים',
        coverKind: 'recitations',
        spineColor: '#DC7B42',
        updatedDateLabel: 'לאחרונה',
        activeTopicId: 'ml-topic-rec1',
        topics: [
          {
            id: 'ml-topic-rec1',
            title: 'גזירה מטריציונית',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: 'לאחרונה',
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'תרגיל בית 3 — גזירת הפסד')],
          },
        ],
      },
      {
        id: 'ml-summaries',
        title: 'סיכומים',
        coverKind: 'summaries',
        spineColor: '#DDB055',
        updatedDateLabel: 'לאחרונה',
        activeTopicId: 'ml-topic-sum1',
        topics: [
          {
            id: 'ml-topic-sum1',
            title: 'דף נוסחאות אמצע',
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: 'לאחרונה',
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'סיכום נוסחאות רגרסיה')],
          },
        ],
      },
    ],
  },
  {
    id: 'os',
    title: 'מערכות הפעלה',
    subtitle: 'תהליכים, תזמון וזיכרון',
    code: '202-1-2015',
    semester: "סמסטר א'",
    spineColor: '#DC7B42',
    lastOpenedLabel: getTodayLocaleLabel('he'),
    noteCount: 10,
    coverType: 'os',
    lastLectureTitle: 'תהליכים וזיכרון',
    progressPct: 60,
    currentPage: 1,
    totalPages: 24,
    audioDuration: '00:00',
    slideTitle: 'מצגת 5 · מצבי תהליך, זיכרון וירטואלי ותזמון CPU',
    slideBullets: [
      'תהליך נע בין המצבים Ready, Running ו-Waiting בהתאם להקצאת המעבד והקלט/פלט.',
      'החלפת הקשר (Context Switch) שומרת את מצב האוגרים ב-PCB.',
      'טבלת דפים (Page Table) ממפה כתובות לוגיות לכתובות פיזיות בזיכרון.',
    ],
    transcriptSnippet: '',
    handwrittenTitle: 'תהליכים וזיכרון',
    handwrittenBullets: [
      'תיאום בין מעבד (CPU), זיכרון גישה אקראית (RAM) ואחסון משני (Disk):',
      'חישוב זמן סבב ממוצע באלגוריתם Round Robin:',
    ],
    featuredFormula: 'T_turnaround = T_completion - T_arrival',
    afterFormulaBullets: [
      'T_waiting — הזמן הכולל שהתהליך המתין בתור ה-Ready.',
      'קוונטום זמן q קטן מדי מגדיל את תקורת ה-Context Switch.',
    ],
    hasRefractionSim: false,
    activeNotebookId: 'os-lectures',
    materials: [
      {
        id: 'os-mat-1',
        title: 'הרצאה 5 — תהליכים, Threads וזיכרון.pdf',
        kind: 'slides',
        summary: 'מעברי מצבים Ready/Running/Blocked, מבנה ה-PCB והיררכיית זיכרון.',
        uploadedDateLabel: getTodayLocaleLabel('he'),
      },
    ],
    notebooks: [
      {
        id: 'os-lectures',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#DC7B42',
        updatedDateLabel: getTodayLocaleLabel('he'),
        activeTopicId: 'os-topic-proc',
        topics: [
          {
            id: 'os-topic-proc',
            title: 'תהליכים וזיכרון',
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [
              {
                id: 'os-p1',
                title: 'תהליכים, CPU וניהול זיכרון',
                bullets: [
                  'מעבר תהליכים בין Ready ל-Running מנוהל על ידי ה-Dispatcher.',
                  'חישוב זמן סבב כולו באלגוריתם Round Robin:',
                ],
                formula: 'T_turnaround = T_completion - T_arrival',
                afterBullets: [
                  'T_waiting — הזמן הכולל שהתהליך המתין בתור ה-Ready.',
                  'קוונטום זמן q קטן מדי מגדיל את תקורת ה-Context Switch.',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
              createBlankNotebookPage(2, 'מבנה טבלת הדפים'),
            ],
          },
        ],
      },
      {
        id: 'os-recitations',
        title: 'תרגולים',
        coverKind: 'recitations',
        spineColor: '#A8BA90',
        updatedDateLabel: 'לאחרונה',
        activeTopicId: 'os-topic-rec',
        topics: [
          {
            id: 'os-topic-rec',
            title: 'תרגול סמפורים ו-Mutex',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: 'לאחרונה',
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'פתרון בעיית היצרן-צרכן')],
          },
        ],
      },
      {
        id: 'os-summaries',
        title: 'סיכומים',
        coverKind: 'summaries',
        spineColor: '#DDB055',
        updatedDateLabel: 'לאחרונה',
        activeTopicId: 'os-topic-sum',
        topics: [
          {
            id: 'os-topic-sum',
            title: 'סיכום אלגוריתמי תזמון',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: 'לאחרונה',
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'השוואת FCFS, SJF, RR')],
          },
        ],
      },
      {
        id: 'os-exam',
        title: 'הכנה לבוחן',
        coverKind: 'exam',
        spineColor: '#5F7D65',
        updatedDateLabel: 'לאחרונה',
        activeTopicId: 'os-topic-exam',
        topics: [
          {
            id: 'os-topic-exam',
            title: 'שחזור בוחן אמצע',
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: 'לאחרונה',
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'שאלות קיפאון ו-Deadlock')],
          },
        ],
      },
    ],
  },
  {
    id: 'opto',
    title: 'פוטואלקטרוניקה',
    subtitle: 'אופטיקה גאומטרית וגלי אור',
    code: '361-1-1071',
    semester: "סמסטר א'",
    spineColor: '#DDB055',
    lastOpenedLabel: getTodayLocaleLabel('he'),
    noteCount: 14,
    coverType: 'opto',
    lastLectureTitle: 'הרצאה 4 — שבירת אור',
    progressPct: 75,
    currentPage: 1,
    totalPages: 31,
    audioDuration: '00:00',
    slideTitle: 'מצגת 4 · שבירת אור בממשק דיאלקטרי',
    slideBullets: [
      'מהירות האור בתווך שקוף קטנה ביחס למהירותו בריק לפי מקדם השבירה n = c / v.',
      'כאשר קרן עוברת לתווך צפוף יותר (n₂ > n₁), הקרן מתקרבת לאנך.',
      'הקשר בין הזוויות נשמר לאורך כל שטח הממשק לפי חוק סנל.',
    ],
    transcriptSnippet: '',
    handwrittenTitle: 'חוק סנל',
    handwrittenBullets: [
      'הגדרה: כאשר אור עובר מתווך בעל מקדם שבירה n₁ לתווך בעל מקדם שבירה n₂, זוויות הפגיעה והשבירה מקיימות את חוק סנל:',
    ],
    featuredFormula: 'n₁ sin θ₁ = n₂ sin θ₂',
    afterFormulaBullets: [
      'θ₁ — זווית הפגיעה (בתווך n₁).',
      'θ₂ — זווית השבירה (בתווך n₂).',
      'n₁, n₂ — מקדמי השבירה. כאשר n₂ > n₁ הקרן נשברת לכיוון הנורמל (θ₂ < θ₁).',
    ],
    hasRefractionSim: true,
    activeNotebookId: 'opto-lectures',
    materials: [
      {
        id: 'opto-mat-1',
        title: 'מצגת 4 — גלים אלקטרומגנטיים ושבירת אור.pdf',
        kind: 'slides',
        summary: 'חוק סנל n₁ sin θ₁ = n₂ sin θ₂, החזרה פנימית מלאה וזווית קריטית θ_c.',
        uploadedDateLabel: getTodayLocaleLabel('he'),
      },
      {
        id: 'opto-mat-2',
        title: 'תרגיל בית 3 — מקדמי פרנל ואופטיקת קרניים.pdf',
        kind: 'pdf',
        summary: 'חישוב מקדמי ההחזרה והמעבר r, t עבור קיטוב TE ו-TM בזווית ברוסטר.',
        uploadedDateLabel: 'לאחרונה',
      },
    ],
    notebooks: [
      {
        id: 'opto-lectures',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#DC7B42',
        updatedDateLabel: getTodayLocaleLabel('he'),
        activeTopicId: 'opto-topic-snell',
        topics: [
          {
            id: 'opto-topic-em',
            title: 'גלים אלקטרומגנטיים',
            tag: 'בסיסי',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-em-p1',
                title: 'גלים אלקטרומגנטיים בחומר',
                bullets: [
                  'גל מישורי מתקדם בכיוון k עם שדה חשמלי E ושדה מגנטי B הניצבים זה לזה.',
                  'יחס הנפיצה ומקדם השבירה בתווך דיאלקטרי:',
                ],
                formula: 'v = c / n  ,   n = √(εᵣ)',
                afterBullets: [
                  'כאשר הגל נכנס לתווך צפוף אופטית, תדירותו נשארת קבועה ואורך הגל מתקצר.',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: false,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
          {
            id: 'opto-topic-snell',
            title: 'חוק סנל',
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-p1',
                title: 'הרצאה 4 — שבירת אור',
                bullets: [
                  'הגדרה: כאשר אור עובר מתווך בעל מקדם שבירה n₁ לתווך בעל מקדם שבירה n₂, זוויות הפגיעה והשבירה מקיימות את חוק סנל:',
                ],
                formula: 'n₁ sin θ₁ = n₂ sin θ₂',
                afterBullets: [
                  'θ₁ — זווית הפגיעה (בתווך n₁).',
                  'θ₂ — זווית השבירה (בתווך n₂).',
                  'הערות: n₂ > n₁ => θ₂ < θ₁ (שבירה לכיוון הנורמל).',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 5,
              },
              {
                id: 'opto-p2',
                title: 'מבוא לשבירה',
                bullets: ['הנחת יסוד: שימור רכיב וקטור הגל המקביל לממשק (k₁ sin θ₁ = k₂ sin θ₂).'],
                formula: 'sin θ₁ / sin θ₂ = n₂ / n₁',
                afterBullets: ['נובע ישירות מעקרון פרמה לזמן אופטי מינימלי.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 3,
              },
              {
                id: 'opto-p3',
                title: 'דוגמה מספרית',
                bullets: ['קרן אור פוגעת מאוויר (n₁ = 1.0) בזכוכית (n₂ = 1.5) בזווית θ₁ = 45°.'],
                formula: 'θ₂ = arcsin((1 / 1.5) · sin 45°) ≈ 28.1°',
                afterBullets: ['הקרן מתקרבת לנורמל ב־16.9° עקב העלייה במקדם השבירה.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
          {
            id: 'opto-topic-fresnel',
            title: 'בעיית פרנל',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-fresnel-p1',
                title: 'משוואות פרנל להחזרה והעברה',
                bullets: ['התנהגות משרעת השדה במעבר גל מישורי בזווית פגיעה כללית.'],
                formula: 'R = |r|² ,   T = 1 - R',
                afterBullets: ['בזווית ברוסטר tan θ_B = n₂ / n₁ מתאפסת ההחזרה בקיטוב TM.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: false,
                paperStyle: 'lined',
                updatedAt: 1,
              },
            ],
          },
        ],
      },
      {
        id: 'opto-recitations',
        title: 'תרגולים',
        coverKind: 'recitations',
        spineColor: '#A8BA90',
        updatedDateLabel: getTodayLocaleLabel('he'),
        activeTopicId: 'opto-rec-1',
        topics: [
          {
            id: 'opto-rec-1',
            title: 'תרגיל 4 — סיבים אופטיים',
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-rec-p1',
                title: 'חישוב זווית קריטית ומפתח מספרי',
                bullets: ['תנאי להחזרה פנימית מלאה בליבת סיב בעלת n₁ = 1.48 ו־n₂ = 1.45:'],
                formula: 'NA = √(n₁² - n₂²)',
                afterBullets: ['כל קרן הנכנסת בתוך חרוט הקבלה נכלאת בסיב ללא הפסדי מעבר.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'grid',
                updatedAt: 1,
              },
            ],
          },
        ],
      },
      {
        id: 'opto-summaries',
        title: 'סיכומים',
        coverKind: 'summaries',
        spineColor: '#DDB055',
        updatedDateLabel: getTodayLocaleLabel('he'),
        activeTopicId: 'opto-sum-1',
        topics: [
          {
            id: 'opto-sum-1',
            title: 'סיכום אופטיקה גאומטרית',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'מרכז נוסחאות אופטיקה')],
          },
        ],
      },
      {
        id: 'opto-exam',
        title: 'הכנה לבוחן',
        coverKind: 'exam',
        spineColor: '#5F7D65',
        updatedDateLabel: getTodayLocaleLabel('he'),
        activeTopicId: 'opto-exam-1',
        topics: [
          {
            id: 'opto-exam-1',
            title: 'מרתון פתרון בחנים',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'בוחן לדוגמה 2025')],
          },
        ],
      },
    ],
  },
  {
    id: 'prob',
    title: 'הסתברות בדידה',
    subtitle: 'מרחבי מדגם, בייס וציפייה',
    code: '201-1-1042',
    semester: "סמסטר א'",
    spineColor: '#B25E3B',
    lastOpenedLabel: getTodayLocaleLabel('he'),
    noteCount: 6,
    coverType: 'prob',
    lastLectureTitle: 'התפלגות משותפת ונוסחת בייס',
    progressPct: 50,
    currentPage: 1,
    totalPages: 18,
    audioDuration: '00:00',
    slideTitle: 'מצגת 3 · הסתברות מותנית ונוסחת בייס',
    slideBullets: [
      'מרחב הסתברות בדיד מקיים ∑ P(ω) = 1 על פני כל התוצאות האפשריות.',
      'אירועים A ו-B בלתי תלויים אם ורק אם P(A ∩ B) = P(A)·P(B).',
      'נוסחת בייס מאפשרת לעדכן הסתברות אפריורית בהינתן ראיה חדשה.',
    ],
    transcriptSnippet: '',
    handwrittenTitle: 'נוסחת בייס ואי־תלות',
    handwrittenBullets: [
      'הגדרת ההסתברות המותנית של מאורע A בהינתן ש־B התרחש (P(B) > 0):',
    ],
    featuredFormula: 'P(A|B) = P(B|A) · P(A) / P(B)',
    afterFormulaBullets: [
      'חוק ההסתברות השלמה מפרק את P(B) לפי חלוקה זרה של המרחב.',
      'תוחלת ליניארית מתקיימת תמיד: E[X + Y] = E[X] + E[Y] גם בתלות.',
    ],
    hasRefractionSim: false,
    activeNotebookId: 'prob-lectures',
    materials: [
      {
        id: 'prob-mat-1',
        title: 'שקפי הרצאה 3 — הסתברות מותנית ונוסחת בייס.pdf',
        kind: 'slides',
        summary: 'חוק ההסתברות השלמה, דוגמאות בדיקה רפואית ואי־תלות הדדית לעומת זוגית.',
        uploadedDateLabel: getTodayLocaleLabel('he'),
      },
    ],
    notebooks: [
      {
        id: 'prob-lectures',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#B25E3B',
        updatedDateLabel: getTodayLocaleLabel('he'),
        activeTopicId: 'prob-topic-bayes',
        topics: [
          {
            id: 'prob-topic-bayes',
            title: 'נוסחת בייס',
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('he'),
            activePageIndex: 0,
            pages: [
              {
                id: 'prob-p1',
                title: 'נוסחת בייס ואי־תלות',
                bullets: [
                  'הגדרת ההסתברות המותנית של מאורע A בהינתן ש־B התרחש (P(B) > 0):',
                ],
                formula: 'P(A|B) = P(B|A) · P(A) / P(B)',
                afterBullets: [
                  'תוחלת ליניארית מתקיימת תמיד: E[X + Y] = E[X] + E[Y].',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
        ],
      },
      {
        id: 'prob-recitations',
        title: 'תרגולים',
        coverKind: 'recitations',
        spineColor: '#A8BA90',
        updatedDateLabel: 'לאחרונה',
        activeTopicId: 'prob-topic-dice',
        topics: [
          {
            id: 'prob-topic-dice',
            title: 'הטלת שתי קוביות',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: 'לאחרונה',
            activePageIndex: 0,
            pages: [createBlankNotebookPage(1, 'תרגיל מרחב מדגם סימטרי')],
          },
        ],
      },
    ],
  },
];

export const EMPTY_DOCUMENT: ConvertedDocContent = {
  fileName: '',
  title: '',
  introParagraph: '',
  equation: '',
  detailParagraph: '',
  hasRefractionDiagram: false,
  diagramCaption: '',
  isBlank: true,
};

export const INITIAL_DOCUMENT: ConvertedDocContent = {
  fileName: 'הרצאה.pdf',
  title: 'חוק סנל',
  introParagraph:
    'בעת מעבר של אור בין שני תווכים שקופים, כיוון ההתפשטות שלו משתנה. הקשר בין זווית הפגיעה והשבירה נתון על ידי חוק סנל:',
  equation: 'n₁ sin θ₁ = n₂ sin θ₂',
  detailParagraph:
    'כאשר n₁ ו-n₂ הם מקדמי השבירה של התווכים, ו-θ₁, θ₂ הן זוויות הפגיעה והשבירה (נמדדות ביחס לאנך למשטח), בהתאמה.',
  hasRefractionDiagram: true,
  diagramCaption: 'תרשים קרניים — זווית פגיעה ושבירה ביחס לאנך',
  isBlank: false,
};

export const SAMPLE_DOCUMENTS: Record<string, ConvertedDocContent> = {
  snell: INITIAL_DOCUMENT,
  optics_fiber: {
    fileName: 'סיבים_אופטיים.pdf',
    title: 'החזרה פנימית מלאה',
    introParagraph:
      'כאשר אור עובר מתווך בעל מקדם שבירה גבוה לתווך בעל מקדם שבירה נמוך (n₁ > n₂), קיימת זווית קריטית שמעבר לה הקרן מוחזרת במלואה לתוך הסיב:',
    equation: 'sin θ_c = n₂ / n₁',
    detailParagraph:
      'תופעה זו מאפשרת העברת אותות אופטיים למרחקים ארוכים בסיבים אופטיים עם ניחות מזערי לאורך הליבה.',
    hasRefractionDiagram: true,
    diagramCaption: 'מעבר קרן בממשק ליבה-מעטפת בסיב אופטי',
    isBlank: false,
  },
  gradient: {
    fileName: 'למידת_מכונה_סיכום.pdf',
    title: 'שיטת הירידה בגרדיאנט',
    introParagraph:
      'אופטימיזציה של רשתות נוירונים מבוססת על עדכון הדרגתי של המשקולות בכיוון המזעור של פונקציית ההפסד.',
    equation: 'θ_(t+1) = θ_t - α · ∇L(θ_t)',
    detailParagraph:
      'הפרמטר α קובע את גודל הצעד בכל איטרציה ומאזן בין קצב ההתכנסות ליציבות המינימום.',
    hasRefractionDiagram: false,
    diagramCaption: 'מסלול התכנסות על פני משטח פונקציית ההפסד',
    isBlank: false,
    blocks: [
      { id: 'gd-h1', type: 'heading', text: 'שיטת הירידה בגרדיאנט (Gradient Descent)' },
      {
        id: 'gd-p1',
        type: 'paragraph',
        text: 'אופטימיזציה של מודלי למידת מכונה מבוססת על עדכון חוזר של וקטור המשקולות.\nבכל איטרציה מתקדמים בכיוון הנגדי לגרדיאנט כדי להקטין את פונקציית ההפסד:',
      },
      {
        id: 'gd-eq',
        type: 'formula',
        formula: 'θ_(t+1) = θ_t - α · ∇L(θ_t)',
        formulaLabel: '(1)',
      },
      {
        id: 'gd-list',
        type: 'bullets',
        items: [
          'θ_t — ערך המשקולות בצעד הנוכחי.',
          'α — קצב הלמידה (Learning Rate) הקובע את גודל הצעד.',
          '∇L(θ_t) — שיפוע פונקציית השגיאה ביחס למשקולות.',
        ],
      },
      {
        id: 'gd-tbl',
        type: 'table',
        headers: ['קצב למידה (α)', 'התנהגות ההתכנסות', 'המלצה מעשית'],
        rows: [
          ['α קטן מדי', 'התקדמות איטית מאוד', 'להגדיל בהדרגה'],
          ['α מאוזן', 'ירידה חלקה אל המינימום', 'בחירה מיטבית'],
          ['α גדול מדי', 'קפיצות ותנודות מתבדרות', 'להקטין פי 2–10'],
        ],
      },
      {
        id: 'gd-diag',
        type: 'diagram',
        diagram: {
          title: 'עקומת ההפסד L(θ) וצעדי הירידה אל המינימום',
          caption: 'ככל שמתקרבים למינימום השיפוע קטן וגודל הצעד מתמתן',
          aspectRatio: 'wide',
          shapes: [
            { kind: 'axes', x1: 14, y1: 84, x2: 90, y2: 14, tone: 'ink' },
            { kind: 'curve', x1: 20, y1: 22, cx: 55, cy: 112, x2: 86, y2: 26, tone: 'secondary' },
            { kind: 'arrow', x1: 25, y1: 35, x2: 37, y2: 58, tone: 'accent' },
            { kind: 'arrow', x1: 38, y1: 59, x2: 50, y2: 71, tone: 'accent' },
            { kind: 'circle', cx: 54, cy: 73, r: 3.5, tone: 'highlight' },
            { kind: 'line', x1: 54, y1: 73, x2: 54, y2: 84, dashed: true, tone: 'highlight' },
          ],
          labels: [
            { text: 'L(θ)', x: 10, y: 14, align: 'right', tone: 'ink' },
            { text: 'θ', x: 92, y: 86, align: 'left', tone: 'ink' },
            { text: 'צעד α', x: 35, y: 40, align: 'left', tone: 'accent' },
            { text: 'מינימום θ*', x: 56, y: 92, align: 'center', tone: 'secondary' },
          ],
        },
      },
    ],
  },
};

export const INITIAL_PRACTICE_QUESTIONS: PracticeQuestion[] = [
  {
    id: 'q-opto-1',
    courseId: 'opto',
    courseTitle: 'פוטואלקטרוניקה · חוק סנל',
    topic: 'מקדם שבירה ומהירות האור',
    questionText: 'קרן אור נעה בזכוכית בעלת מקדם שבירה n = 1.5. מהי מהירות האור בתוך הזכוכית?',
    givenText: 'נתון: c = 3 × 10⁸ m/s , n = 1.5.',
    solutionHeader: 'פתרון',
    solutionSubHeader: 'הגדרת מקדם השבירה:',
    expectedSteps: ['n = c / v', 'v = c / n', 'v = (3 × 10⁸) / 1.5'],
    finalAnswer: 'v = 2.0 × 10⁸ m/s',
    n1: 1,
    n2: 1.5,
    angleDeg: 35,
    hint: 'זכרו שמקדם השבירה הוא היחס בין מהירות האור בריק למהירותו בתווך.',
    hasOpticsDiagram: true,
  },
  {
    id: 'q-opto-2',
    courseId: 'opto',
    courseTitle: 'פוטואלקטרוניקה · חוק סנל',
    topic: 'חוק סנל',
    questionText: 'קרן אור עוברת מאוויר לזכוכית בזווית של 45°. מהי זווית השבירה?',
    givenText: 'נתון: n₁ = 1 , n₂ = 1.5.',
    solutionHeader: 'פתרון',
    solutionSubHeader: 'חוק סנל:',
    expectedSteps: [
      'n₁ sin θ₁ = n₂ sin θ₂',
      'θ₂ = arcsin( (n₁ / n₂) sin θ₁ )',
      'θ₂ = arcsin( (1 / 1.5) sin 45° )',
    ],
    finalAnswer: 'θ₂ = 28.1°',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: 'בודדו את sin θ₂ מחוק סנל והפעילו את הפונקציה ההפוכה arcsin.',
    hasOpticsDiagram: true,
  },
  {
    id: 'q-opto-3',
    courseId: 'opto',
    courseTitle: 'פוטואלקטרוניקה · חוק סנל',
    topic: 'זווית קריטית',
    questionText: 'קרן אור נעה מזכוכית (n₁ = 1.5) לעבר אוויר (n₂ = 1). מהי הזווית הקריטית להחזרה פנימית מלאה?',
    givenText: 'נתון: n₁ = 1.5 , n₂ = 1 , θ₂ = 90°.',
    solutionHeader: 'פתרון',
    solutionSubHeader: 'תנאי לזווית קריטית:',
    expectedSteps: [
      'n₁ sin θ_c = n₂ sin 90°',
      'sin θ_c = 1 / 1.5 = 0.6667',
      'θ_c = arcsin(0.6667)',
    ],
    finalAnswer: 'θ_c = 41.8°',
    n1: 1.5,
    n2: 1,
    angleDeg: 41.8,
    hint: 'בזווית הקריטית, הקרן הנשברת מתקדמת לאורך הממשק בזווית θ₂ = 90°.',
    hasOpticsDiagram: true,
  },
  {
    id: 'q-ml-1',
    courseId: 'ml',
    courseTitle: 'למידת מכונה · ירידת גרדיאנט',
    topic: 'צעד עדכון משקולות',
    questionText: 'עבור משקולת התחלתית θ₀ = 4.0, גרדיאנט ∇L(θ₀) = 5.0 וקצב למידה α = 0.1, מהו ערך המשקולת θ₁ לאחר צעד אחד?',
    givenText: 'נתון: θ₀ = 4.0 , ∇L = 5.0 , α = 0.1.',
    solutionHeader: 'פתרון',
    solutionSubHeader: 'נוסחת ירידת גרדיאנט:',
    expectedSteps: ['θ₁ = θ₀ - α · ∇L(θ₀)', 'θ₁ = 4.0 - 0.1 · 5.0', 'θ₁ = 4.0 - 0.5'],
    finalAnswer: 'θ₁ = 3.5',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: 'בצעו צעד אחד בכיוון ההפוך לגרדיאנט: θ₁ = θ₀ - α·∇L.',
    hasOpticsDiagram: false,
  },
  {
    id: 'q-os-1',
    courseId: 'os',
    courseTitle: 'מערכות הפעלה · תזמון תהליכים',
    topic: 'זמן סבב והמתנה',
    questionText: 'תהליך הגיע בזמן T_arrival = 2ms, רץ 6ms והסתיים בזמן T_completion = 14ms. מהו זמן הסבב ומהו זמן ההמתנה?',
    givenText: 'נתון: T_arrival = 2 , T_burst = 6 , T_completion = 14.',
    solutionHeader: 'פתרון',
    solutionSubHeader: 'חישוב Turnaround & Waiting:',
    expectedSteps: [
      'T_turnaround = 14 - 2 = 12 ms',
      'T_waiting = T_turnaround - T_burst',
      'T_waiting = 12 - 6 = 6 ms',
    ],
    finalAnswer: 'T_turn = 12ms, T_wait = 6ms',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: 'זמן הסבב הוא הפרש זמני הסיום וההגעה; זמן ההמתנה הוא זמן הסבב פחות זמן הריצה.',
    hasOpticsDiagram: false,
  },
  {
    id: 'q-prob-1',
    courseId: 'prob',
    courseTitle: 'הסתברות בדידה · נוסחת בייס',
    topic: 'הסתברות מותנית',
    questionText: 'בזריקת שתי קוביות הוגנות, מהי ההסתברות שסכום הקוביות הוא 8 בהינתן שהקובייה הראשונה הראתה מספר זוגי?',
    givenText: 'נתון: |B| = 18 תוצאות שוות הסתברות.',
    solutionHeader: 'פתרון',
    solutionSubHeader: 'חישוב על תת־המרחב B:',
    expectedSteps: [
      'A ∩ B = {(2,6), (4,4), (6,2)} → |A ∩ B| = 3',
      'P(A|B) = |A ∩ B| / |B|',
      'P(A|B) = 3 / 18 = 1 / 6',
    ],
    finalAnswer: 'P(A|B) = 1/6',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: 'הצמצמו תחילה לאפשרויות שבהן הקובייה הראשונה זוגית (2, 4, 6).',
    hasOpticsDiagram: false,
  },
];

export const INITIAL_PRACTICE_FEEDBACK: PracticeFeedback = {
  isCorrect: true,
  isPending: true,
  headline: 'מוכנים לפתרון שלך',
  feedback: 'כתבו את השלבים עם Apple Pencil או בעכבר על הדף, ולחצו על "בדוק פתרון" לקבלת משוב מיידי.',
  highlightedResult: '',
};

export function getInitialHandwritingProfile(langOverride?: AppLanguage): HandwritingProfile {
  const active = langOverride ?? getCurrentLanguage();
  return active === 'en' ? INITIAL_HANDWRITING_PROFILE_EN : INITIAL_HANDWRITING_PROFILE;
}

export function getInitialCourses(langOverride?: AppLanguage): CourseNotebook[] {
  const active = langOverride ?? getCurrentLanguage();
  const base = active === 'en' ? INITIAL_COURSES_EN : INITIAL_COURSES;
  return base.map((course) =>
    normalizeCourseHierarchy({
      ...course,
      notebooks: (course.notebooks || []).map((nb) => ({
        ...nb,
        topics: nb.topics.map((topic) => ({
          ...topic,
          pages: ensureMinTopicPages(
            topic.pages,
            topic.title,
            DEFAULT_TOPIC_PAGE_COUNT,
            nb.defaultPaperSettings,
          ),
        })),
      })),
    }),
  );
}

export function getInitialDocument(langOverride?: AppLanguage): ConvertedDocContent {
  const active = langOverride ?? getCurrentLanguage();
  return active === 'en' ? INITIAL_DOCUMENT_EN : INITIAL_DOCUMENT;
}

export function getSampleDocuments(
  langOverride?: AppLanguage,
): Record<string, ConvertedDocContent> {
  const active = langOverride ?? getCurrentLanguage();
  return active === 'en' ? SAMPLE_DOCUMENTS_EN : SAMPLE_DOCUMENTS;
}

export function getInitialPracticeQuestions(langOverride?: AppLanguage): PracticeQuestion[] {
  const active = langOverride ?? getCurrentLanguage();
  return active === 'en' ? INITIAL_PRACTICE_QUESTIONS_EN : INITIAL_PRACTICE_QUESTIONS;
}

export function getInitialPracticeFeedback(langOverride?: AppLanguage): PracticeFeedback {
  const active = langOverride ?? getCurrentLanguage();
  return active === 'en' ? INITIAL_PRACTICE_FEEDBACK_EN : INITIAL_PRACTICE_FEEDBACK;
}

export function localizeBuiltInCourses(
  courses: CourseNotebook[],
  langOverride?: AppLanguage,
): CourseNotebook[] {
  const active = langOverride ?? getCurrentLanguage();
  return localizeBuiltInCoursesFromTemplates(
    courses,
    [STARTER_COURSE_TEMPLATE_HE, ...INITIAL_COURSES],
    [STARTER_COURSE_TEMPLATE_EN, ...INITIAL_COURSES_EN],
    active,
  );
}

export function localizeSampleDocument(
  doc: ConvertedDocContent,
  langOverride?: AppLanguage,
): ConvertedDocContent {
  const active = langOverride ?? getCurrentLanguage();
  return localizeSampleDocumentFromTemplates(doc, SAMPLE_DOCUMENTS, SAMPLE_DOCUMENTS_EN, active);
}

export function localizeHandwritingProfile(
  profile: HandwritingProfile,
  langOverride?: AppLanguage,
): HandwritingProfile {
  const active = langOverride ?? getCurrentLanguage();
  return localizeHandwritingProfileFromTemplates(
    profile,
    INITIAL_HANDWRITING_PROFILE,
    INITIAL_HANDWRITING_PROFILE_EN,
    active,
  );
}

