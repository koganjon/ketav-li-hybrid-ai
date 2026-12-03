import type { CourseNotebook } from '../types';
import type { ExamModeTab } from '../components/ExamModeModal';

export type InkAppActionKind =
  | 'open-exam-mode'
  | 'open-board-scanner'
  | 'start-focus-timer'
  | 'open-practice'
  | 'open-convert'
  | 'open-handwriting-lab'
  | 'download-calibration-sheet'
  | 'open-ai-connect'
  | 'navigate-course'
  | 'navigate-notebook';

export interface InkAppActionChip {
  id: string;
  kind: InkAppActionKind;
  label: string;
  subtitle?: string;
  primary?: boolean;
  courseId?: string;
  examTab?: ExamModeTab;
  timerMinutes?: 25 | 50;
  topicHint?: string;
}

export interface DetectedInkAppActionResult {
  /** Present when the user issued a clear, unambiguous UI/window command */
  directAction: InkAppActionChip | null;
  /** Helpful 1-click action chips relevant to the user's message or reply */
  chips: InkAppActionChip[];
  /** Friendly instant confirmation text when executing or offering a UI command */
  instantReply?: string;
}

function findMentionedCourse(
  text: string,
  courses: CourseNotebook[],
  activeCourseId?: string,
): CourseNotebook | undefined {
  const lower = text.toLowerCase();
  for (const c of courses) {
    const titleLower = c.title.toLowerCase();
    const codeLower = (c.code || '').toLowerCase();
    if (
      (titleLower.length >= 3 && lower.includes(titleLower)) ||
      (codeLower.length >= 3 && lower.includes(codeLower))
    ) {
      return c;
    }
  }
  return courses.find((c) => c.id === activeCourseId) || courses[0];
}

/**
 * Detects natural-language Hebrew & English workspace/window commands and produces
 * 1-click Smart Action Chips so Ink can smoothly open windows, launch timers,
 * connect AI engines, or jump across courses and tools.
 */
export function detectInkAppActions(params: {
  query: string;
  courses: CourseNotebook[];
  activeCourseId?: string;
  lang: 'he' | 'en';
}): DetectedInkAppActionResult {
  const { query, courses, activeCourseId, lang } = params;
  const clean = (query || '').trim();
  if (!clean) return { directAction: null, chips: [] };

  const isEn = lang === 'en';
  const t = (he: string, en: string) => (isEn ? en : he);
  const lower = clean.toLowerCase();
  const targetCourse = findMentionedCourse(clean, courses, activeCourseId);
  const chips: InkAppActionChip[] = [];
  let directAction: InkAppActionChip | null = null;
  let instantReply: string | undefined;

  const isExplicitOpenVerb =
    /(?:^|\s)(?:פתח|תפתח|פתחי|הפעל|תהפעל|קח\s+אותי|עבור\s+ל|תעביר\s+אותי|חבר|תחבר|הורד|open|launch|start|switch\s+to|take\s+me\s+to|connect|download)(?:\s|$)/i.test(
      clean,
    );

  // 1. Connect AI / Model Settings (Gemini, Groq, Claude, OpenAI, Ollama, API Key)
  if (
    /(?:חבר|תחבר|החלף|הגדר|מפתח|מודל|gemini|ג׳מיני|גמיני|groq|claude|קלוד|openai|openrouter|ollama|api\s*key|connect\s+ai|switch\s+model)/i.test(
      lower,
    ) &&
    /(?:חבר|תחבר|מפתח|הגדר|החלף|מודל|key|connect|model|setup|gemini|groq|claude|ollama)/i.test(lower)
  ) {
    const chip: InkAppActionChip = {
      id: 'act-ai-connect',
      kind: 'open-ai-connect',
      label: t('חבר מודל AI / הדבק מפתח ✦', 'Connect AI Model / Paste Key ✦'),
      subtitle: t('Gemini חינמי · Groq · Claude · Ollama', 'Free Gemini · Groq · Claude · Ollama'),
      primary: true,
    };
    chips.push(chip);
    if (isExplicitOpenVerb || clean.length <= 42) {
      directAction = chip;
      instantReply = t(
        'פתחתי עבורך את חלון החיבור המהיר — אפשר להדביק מפתח Gemini או Groq חינמי בשורה העליונה והמערכת תזהה אותו אוטומטית.',
        'Opened Quick AI Connect — paste any free Gemini or Groq key at the top and Ink will auto-detect it.',
      );
    }
  }

  // 2. Exam Mode / Formula Cheat Sheet / Flashcards
  if (/(?:מצב\s+מבחן|דף\s+נוסחאות|כרטיסיות|מבחן\s+דמה|סימולציית\s+מבחן|exam\s+mode|cheat\s*sheet|formula\s+sheet|flashcards)/i.test(lower)) {
    const examTab: ExamModeTab = /(?:כרטיסיות|flashcard)/i.test(lower)
      ? 'flashcards'
      : /(?:דף\s+נוסחאות|cheat\s*sheet|formula\s+sheet)/i.test(lower)
        ? 'cheatsheet'
        : 'exam';
    const tabLabel =
      examTab === 'cheatsheet'
        ? t('פתח דף נוסחאות בכתב ידך', 'Open Handwritten Formula Sheet')
        : examTab === 'flashcards'
          ? t('פתח כרטיסיות שליפה', 'Open Recall Flashcards')
          : t('פתח סימולציית מבחן', 'Open Timed Exam Mode');
    const chip: InkAppActionChip = {
      id: `act-exam-${examTab}`,
      kind: 'open-exam-mode',
      label: tabLabel,
      courseId: targetCourse?.id,
      examTab,
      primary: chips.length === 0,
    };
    chips.push(chip);
    if (!directAction && isExplicitOpenVerb) {
      directAction = chip;
      instantReply = t(
        `פותח את ${tabLabel}${targetCourse ? ` עבור "${targetCourse.title}"` : ''}.`,
        `Opening ${tabLabel}${targetCourse ? ` for "${targetCourse.title}"` : ''}.`,
      );
    }
  }

  // 3. Board & Document Camera Scanner
  if (/(?:סרוק\s+לוח|סורק\s+לוח|צילום\s+לוח|צלם\s+לוח|board\s+scan|scan\s+whiteboard|whiteboard\s+scanner)/i.test(lower)) {
    const chip: InkAppActionChip = {
      id: 'act-board-scan',
      kind: 'open-board-scanner',
      label: t('פתח סורק לוח ומסמכים', 'Open Board & Document Scanner'),
      primary: chips.length === 0,
    };
    chips.push(chip);
    if (!directAction && (isExplicitOpenVerb || clean.length <= 32)) {
      directAction = chip;
      instantReply = t(
        'פותח את סורק הלוח — העלו או צלמו תמונה להמרה נקייה למחברת או לכתב ידכם.',
        'Opening the Board Scanner — snap or upload a whiteboard photo to clean and convert.',
      );
    }
  }

  // 4. Focus / Pomodoro Timer
  if (/(?:פומודורו|טיימר|שעון\s+מיקוד|זמן\s+מיקוד|pomodoro|focus\s+timer|start\s+timer)/i.test(lower)) {
    const mins: 25 | 50 = /50/.test(lower) ? 50 : 25;
    const chip: InkAppActionChip = {
      id: `act-timer-${mins}`,
      kind: 'start-focus-timer',
      label: t(`הפעל טיימר מיקוד (${mins} דק׳)`, `Start ${mins}m Focus Timer`),
      timerMinutes: mins,
      primary: chips.length === 0,
    };
    chips.push(chip);
    if (!directAction && (isExplicitOpenVerb || clean.length <= 36)) {
      directAction = chip;
      instantReply = t(
        `הפעלתי טיימר מיקוד של ${mins} דקות — התראות שקטות יושהו אוטומטית בזמן הסשן. בהצלחה!`,
        `Started a ${mins}-minute Pomodoro focus session — proactive whispers are hushed while you focus.`,
      );
    }
  }

  // 5. Practice Screen
  if (/(?:תרגול|לתרגל|תרגילים|שאלת\s+תרגול|practice\s+question|open\s+practice|quiz\s+me)/i.test(lower)) {
    const chip: InkAppActionChip = {
      id: 'act-practice',
      kind: 'open-practice',
      label: t(
        targetCourse ? `עבור לתרגול ב${targetCourse.title}` : 'עבור למסך התרגול',
        targetCourse ? `Practice ${targetCourse.title}` : 'Open Practice Studio',
      ),
      courseId: targetCourse?.id,
      primary: chips.length === 0,
    };
    chips.push(chip);
    if (!directAction && isExplicitOpenVerb && !/(?:סכם|הסבר|summarize|explain)/i.test(lower)) {
      directAction = chip;
      instantReply = t(
        `מעביר אותך לסביבת התרגול${targetCourse ? ` של "${targetCourse.title}"` : ''}.`,
        `Taking you to Practice Studio${targetCourse ? ` for "${targetCourse.title}"` : ''}.`,
      );
    }
  }

  // 6. Document Conversion to Handwriting
  if (/(?:המרת\s+מסמך|המר\s+מסמך|המר\s+pdf|המר\s+קובץ|convert\s+pdf|convert\s+document|pdf\s+to\s+handwriting)/i.test(lower)) {
    const chip: InkAppActionChip = {
      id: 'act-convert',
      kind: 'open-convert',
      label: t('פתח המרת מסמך לכתב יד', 'Open Document-to-Handwriting'),
      primary: chips.length === 0,
    };
    chips.push(chip);
    if (!directAction && (isExplicitOpenVerb || clean.length <= 36)) {
      directAction = chip;
      instantReply = t(
        'פותח את מסך המרת המסמכים לכתב היד האישי שלך.',
        'Opening Document-to-Handwriting conversion.',
      );
    }
  }

  // 7. Handwriting Calibration Sheet / Handwriting Lab
  if (/(?:דף\s+כיול|תבנית\s+כיול|calibration\s+sheet|printable\s+sheet)/i.test(lower)) {
    const chip: InkAppActionChip = {
      id: 'act-cal-sheet',
      kind: 'download-calibration-sheet',
      label: t('הורד דף כיול כתב יד (אופליין)', 'Download Printable Calibration Sheet'),
      primary: chips.length === 0,
    };
    chips.push(chip);
    if (!directAction) {
      directAction = chip;
      instantReply = t(
        'מוריד את דף הכיול החכם ופותח את מעבדת כתב היד לסריקה מהירה ב-1 שנייה.',
        'Downloading the 66-cell Calibration Sheet and opening the Handwriting Lab.',
      );
    }
  } else if (/(?:מעבדת\s+כתב|אימון\s+כתב|ללמד\s+את\s+הכתב|handwriting\s+lab|train\s+handwriting)/i.test(lower)) {
    const chip: InkAppActionChip = {
      id: 'act-hw-lab',
      kind: 'open-handwriting-lab',
      label: t('פתח את מעבדת כתב היד', 'Open Handwriting Lab'),
      primary: chips.length === 0,
    };
    chips.push(chip);
    if (!directAction && isExplicitOpenVerb) {
      directAction = chip;
      instantReply = t('פותח את מעבדת כתב היד האישי.', 'Opening your Personal Handwriting Lab.');
    }
  }

  // 8. Course / Notebook Jump when explicitly requested
  if (
    !directAction &&
    isExplicitOpenVerb &&
    /(?:קורס|מחברת|course|notebook)/i.test(lower) &&
    targetCourse
  ) {
    const chip: InkAppActionChip = {
      id: `act-course-${targetCourse.id}`,
      kind: 'navigate-notebook',
      label: t(`פתח מחברת: ${targetCourse.title}`, `Open Notebook: ${targetCourse.title}`),
      courseId: targetCourse.id,
      primary: true,
    };
    chips.push(chip);
    directAction = chip;
    instantReply = t(
      `פותח את המחברת של "${targetCourse.title}".`,
      `Opening notebook for "${targetCourse.title}".`,
    );
  }

  return {
    directAction,
    chips: chips.slice(0, 3),
    instantReply,
  };
}
