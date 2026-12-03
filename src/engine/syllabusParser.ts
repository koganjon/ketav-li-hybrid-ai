import type { CourseSubNotebook, CourseTopic, TopicTag } from '../types';
import { createMultiPageNotebookPages, DEFAULT_TOPIC_PAGE_COUNT } from '../data/initialData';
import { getTodayLocaleLabel } from './dateUtils';
import { isValidIsoDate } from './proactiveIntelligence';

export interface ParsedSyllabusLecture {
  weekNumber: number;
  title: string;
  tag: TopicTag;
  summaryBullets: string[];
}

export interface ParsedSyllabus {
  courseTitle?: string;
  courseCode?: string;
  semester?: string;
  examDateIso?: string;
  examLabel?: string;
  lectures: ParsedSyllabusLecture[];
}

function normalizeDateTokenToIso(raw: string): string | undefined {
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (isoMatch) {
    const iso = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    if (isValidIsoDate(iso)) return iso;
  }
  const dmyMatch = trimmed.match(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2}|\d{2})\b/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    const iso = `${y}-${m}-${d}`;
    if (isValidIsoDate(iso)) return iso;
  }
  return undefined;
}

function inferTopicTag(title: string, weekIndex: number, totalWeeks: number): TopicTag {
  const lower = title.toLowerCase();
  if (
    /מבחן|חזרה|סיכום|משפט|הוכחה|exam|review|theorem|fundamental|advanced|מתקדם/i.test(lower)
  ) {
    return weekIndex >= Math.max(4, totalWeeks - 2) ? 'חשוב' : 'מתקדם';
  }
  if (weekIndex === 0 || /מבוא|יסודות|הקדמה|intro|basics|foundations/i.test(lower)) {
    return 'בסיסי';
  }
  if (weekIndex >= Math.floor(totalWeeks * 0.65)) {
    return 'מתקדם';
  }
  return 'חשוב';
}

/**
 * Deterministic $0 bilingual (Hebrew + English) syllabus parser.
 * Extracts course metadata, exam dates, and weekly lecture topics from pasted text or PDF text.
 */
export function parseSyllabusText(rawText: string, fallbackTitle?: string): ParsedSyllabus {
  const cleanLines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0 && !/^---\s*(?:עמוד|page)\s*\d+\s*---$/i.test(l));

  let courseTitle: string | undefined;
  let courseCode: string | undefined;
  let semester: string | undefined;
  let examDateIso: string | undefined;
  let examLabel: string | undefined;

  for (const line of cleanLines.slice(0, 30)) {
    if (!courseTitle) {
      const titleMatch = line.match(
        /^(?:שם\s+הקורס|קורס|סילבוס\s*[-–:]?\s*|course\s+(?:name|title)|syllabus\s*[-–:]\s*)\s*[:\-–]?\s*(.{3,70})$/i,
      );
      if (titleMatch?.[1]) {
        courseTitle = titleMatch[1].replace(/\s*\(\d{4,8}\)\s*$/, '').trim();
      }
    }

    if (!courseCode) {
      const explicitCode = line.match(
        /(?:מספר\s+קורס|קוד\s+קורס|course\s*(?:code|no\.?|number|id))\s*[:\-–]?\s*([A-Za-z]{0,4}[-.\s]?\d{3,8}(?:[-.]\d{1,4})?)/i,
      );
      if (explicitCode?.[1]) {
        courseCode = explicitCode[1].trim();
      } else {
        const inlineCode = line.match(
          /\b([A-Z]{2,4}\s?-\s?\d{3,4}|\d{3,4}-\d{1,2}-\d{3,4}|\d{5,8}|\d{3,4}-\d{3,4})\b/,
        );
        if (inlineCode?.[1] && !/202\d/.test(inlineCode[1])) {
          courseCode = inlineCode[1].replace(/\s+/g, '');
        }
      }
    }

    if (!semester) {
      const semMatch = line.match(
        /((?:תשפ["״׳']?[א-ת]\s*)?סמסטר\s+(?:א['׳]?|ב['׳]?|קיץ)(?:\s+20\d{2})?|(?:Fall|Spring|Summer|Winter)\s+20\d{2})/i,
      );
      if (semMatch?.[1]) {
        semester = semMatch[1].trim();
      }
    }
  }

  // Scan all lines for exam date (Moed A / Final Exam prioritized)
  for (const line of cleanLines) {
    if (/(?:מועד\s*א|בחינה\s+סופית|מבחן\s+סופי|תאריך\s+מבחן|תאריך\s+בחינה|final\s+exam|exam\s+date|moed\s*a)/i.test(line)) {
      const iso = normalizeDateTokenToIso(line);
      if (iso) {
        examDateIso = iso;
        examLabel = /מועד\s*א|moed\s*a/i.test(line)
          ? /[\u0590-\u05FF]/.test(line)
            ? 'מועד א׳'
            : 'Moed A'
          : undefined;
        break;
      }
    }
  }

  // Fallback: first non-trivial heading line as course title
  if (!courseTitle && cleanLines.length > 0) {
    const firstCandidate = cleanLines.find(
      (l) =>
        l.length >= 4 &&
        l.length <= 64 &&
        !/^(?:שבוע|הרצאה|שיעור|נושא|מפגש|week|lecture|lesson|topic)\s*\d+/i.test(l),
    );
    if (firstCandidate) {
      courseTitle = firstCandidate
        .replace(/^(?:סילבוס|syllabus)\s*[-–:|]?\s*/i, '')
        .trim();
    }
  }
  if (!courseTitle && fallbackTitle) {
    courseTitle = fallbackTitle.trim();
  }

  // Extract weekly / lecture topics
  const rawLectures: Array<{ weekNumber: number; title: string; bullets: string[] }> = [];
  const weekLineRegex =
    /^(?:שבוע|הרצאה|שיעור|מפגש|נושא|יחידה|פרק|week|lecture|lesson|session|unit|module|topic)\s*(\d{1,2})(?:\s*[-–—:.|)]+|\s+)(.{3,120})$/i;
  const numberedLineRegex = /^(\d{1,2})[.)\-–:]\s+(.{4,110})$/;

  let inTopicsSection = false;
  for (const line of cleanLines) {
    if (
      /^(?:תוכנית\s+הקורס|נושאי\s+הקורס|פירוט\s+הרצאות|רשימת\s+נושאים|course\s+(?:schedule|outline|topics)|weekly\s+(?:schedule|topics)|lectures)/i.test(
        line,
      )
    ) {
      inTopicsSection = true;
      continue;
    }

    const explicitMatch = line.match(weekLineRegex);
    if (explicitMatch) {
      const weekNum = Number(explicitMatch[1]);
      const cleanTopicTitle = explicitMatch[2].replace(/^[-–—:.\s]+/, '').trim();
      if (weekNum >= 1 && weekNum <= 20 && cleanTopicTitle.length >= 2) {
        if (!rawLectures.some((x) => x.weekNumber === weekNum && x.title === cleanTopicTitle)) {
          rawLectures.push({ weekNumber: weekNum, title: cleanTopicTitle, bullets: [] });
        }
        continue;
      }
    }

    const numMatch = line.match(numberedLineRegex);
    if (numMatch && (inTopicsSection || rawLectures.length > 0 || cleanLines.length <= 24)) {
      const weekNum = Number(numMatch[1]);
      const cleanTopicTitle = numMatch[2].trim();
      const looksLikeGrading = /%|ציון|משקל|grade|weight|homework|מטלה\s+\d+\s*%/i.test(cleanTopicTitle);
      if (
        !looksLikeGrading &&
        weekNum >= 1 &&
        weekNum <= 16 &&
        cleanTopicTitle.length >= 3 &&
        !rawLectures.some((x) => x.weekNumber === weekNum)
      ) {
        rawLectures.push({ weekNumber: weekNum, title: cleanTopicTitle, bullets: [] });
        continue;
      }
    }

    // Attach sub-bullets directly beneath the latest extracted lecture
    if (rawLectures.length > 0 && /^(?:[•*\-–]|◦)\s+(.{4,120})$/.test(line)) {
      const bulletText = line.replace(/^(?:[•*\-–]|◦)\s+/, '').trim();
      const latest = rawLectures[rawLectures.length - 1];
      if (latest.bullets.length < 4) {
        latest.bullets.push(bulletText);
      }
    }
  }

  const sorted = rawLectures
    .sort((a, b) => a.weekNumber - b.weekNumber)
    .slice(0, 16);

  const lectures: ParsedSyllabusLecture[] = sorted.map((item, idx) => ({
    weekNumber: item.weekNumber,
    title: item.title,
    tag: inferTopicTag(item.title, idx, sorted.length),
    summaryBullets: item.bullets,
  }));

  return {
    courseTitle,
    courseCode,
    semester,
    examDateIso,
    examLabel,
    lectures,
  };
}

export function buildSubNotebooksFromSyllabus(params: {
  courseId: string;
  courseTitle: string;
  parsed: ParsedSyllabus;
  spineColor: string;
  lang: 'he' | 'en';
}): CourseSubNotebook[] {
  const { courseId, courseTitle, parsed, spineColor, lang } = params;
  const isEn = lang === 'en';
  const todayLabel = getTodayLocaleLabel();
  const now = Date.now();

  const lectureTopics: CourseTopic[] =
    parsed.lectures.length > 0
      ? parsed.lectures.map((lec, idx) => {
          const fullTitle = isEn
            ? `Lecture ${lec.weekNumber} — ${lec.title}`
            : `הרצאה ${lec.weekNumber} — ${lec.title}`;
          return {
            id: `${courseId}-syl-lec-${idx + 1}`,
            title: fullTitle,
            tag: lec.tag,
            pinned: idx === 0,
            updatedDateLabel: todayLabel,
            updatedAt: now - idx * 1000,
            pages: createMultiPageNotebookPages(
              fullTitle,
              DEFAULT_TOPIC_PAGE_COUNT,
              undefined,
              lec.summaryBullets.length > 0
                ? {
                    bullets: lec.summaryBullets,
                    isBlankReady: false,
                  }
                : undefined,
            ),
            activePageIndex: 0,
          };
        })
      : [
          {
            id: `${courseId}-topic-1`,
            title: isEn ? `Lecture 1 — ${courseTitle}` : `הרצאה 1 — ${courseTitle}`,
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: todayLabel,
            updatedAt: now,
            pages: createMultiPageNotebookPages(
              isEn ? `Lecture 1 — ${courseTitle}` : `הרצאה 1 — ${courseTitle}`,
              DEFAULT_TOPIC_PAGE_COUNT,
            ),
            activePageIndex: 0,
          },
        ];

  const rec1Title = isEn ? `Recitation 1 — ${courseTitle}` : `תרגול 1 — ${courseTitle}`;
  const examPrepTitle = isEn
    ? `Formula & Exam Summary — ${courseTitle}`
    : `ריכוז נוסחאות והכנה למבחן — ${courseTitle}`;

  return [
    {
      id: `${courseId}-lectures`,
      title: isEn ? 'Lectures' : 'הרצאות',
      coverKind: 'lectures',
      spineColor,
      updatedDateLabel: todayLabel,
      updatedAt: now,
      activeTopicId: lectureTopics[0].id,
      topics: lectureTopics,
    },
    {
      id: `${courseId}-recitations`,
      title: isEn ? 'Recitations' : 'תרגולים',
      coverKind: 'recitations',
      spineColor: '#A8BA90',
      updatedDateLabel: todayLabel,
      updatedAt: now - 500,
      activeTopicId: `${courseId}-topic-rec-1`,
      topics: [
        {
          id: `${courseId}-topic-rec-1`,
          title: rec1Title,
          tag: 'בסיסי',
          pinned: false,
          updatedDateLabel: todayLabel,
          updatedAt: now - 500,
          pages: createMultiPageNotebookPages(rec1Title, DEFAULT_TOPIC_PAGE_COUNT),
          activePageIndex: 0,
        },
      ],
    },
    {
      id: `${courseId}-exam`,
      title: isEn ? 'Exam Prep' : 'הכנה למבחן',
      coverKind: 'exam',
      spineColor: '#DDB055',
      updatedDateLabel: todayLabel,
      updatedAt: now - 1000,
      activeTopicId: `${courseId}-topic-exam-1`,
      topics: [
        {
          id: `${courseId}-topic-exam-1`,
          title: examPrepTitle,
          tag: 'חשוב',
          pinned: false,
          updatedDateLabel: todayLabel,
          updatedAt: now - 1000,
          pages: createMultiPageNotebookPages(examPrepTitle, 2),
          activePageIndex: 0,
        },
      ],
    },
  ];
}
