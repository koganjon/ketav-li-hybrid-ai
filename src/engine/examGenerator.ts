import type { AppLanguage } from '../i18n/LanguageContext';
import type { CourseNotebook } from '../types';
import { getActiveWeakConceptsForCourse, type StudyMasteryStore } from './studyMastery';

export interface FormulaSheetEntry {
  id: string;
  formula: string;
  explanation: string;
  sourceLabel: string;
  isKeyFormula: boolean;
}

export interface FormulaSheetSection {
  topicId: string;
  topicTitle: string;
  notebookTitle: string;
  entries: FormulaSheetEntry[];
}

export interface CourseFormulaSheet {
  courseId: string;
  courseTitle: string;
  totalFormulas: number;
  totalDefinitions: number;
  sections: FormulaSheetSection[];
}

export interface GeneratedFlashcard {
  id: string;
  front: string;
  back: string;
  conceptTag: string;
  sourceLabel: string;
  isWeakConcept: boolean;
}

export interface ExamQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  conceptTag: string;
  sourceLabel: string;
  isWeakConcept: boolean;
}

const FORMULA_PATTERN = /[=≈≠≤≥∫∑√ΔθλμΩπ→]|sin\(|cos\(|tan\(|log\(|ln\(|\^\d/i;

function isLikelyFormula(text: string): boolean {
  const t = text.trim();
  if (t.length < 3 || t.length > 150) return false;
  return FORMULA_PATTERN.test(t);
}

function cleanLine(text: string): string {
  return text.replace(/^[•\-*]\s*/, '').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts all formulas, equations, and concise key definitions from every sub-notebook
 * and topic in a course to build an automatic printable/handwritten A4 Formula Cheat Sheet.
 */
export function extractCourseFormulaSheet(
  course: CourseNotebook,
  lang: AppLanguage = 'he',
): CourseFormulaSheet {
  const sections: FormulaSheetSection[] = [];
  const seenFormulas = new Set<string>();
  let totalFormulas = 0;
  let totalDefinitions = 0;

  for (const nb of course.notebooks || []) {
    for (const topic of nb.topics || []) {
      const entries: FormulaSheetEntry[] = [];

      for (const page of topic.pages || []) {
        const sourceLabel = page.title || topic.title;

        const addEntry = (formula: string, explanation: string, isKeyFormula: boolean) => {
          const cleanF = cleanLine(formula);
          if (!cleanF) return;
          const key = cleanF.toLowerCase();
          if (seenFormulas.has(key)) return;
          seenFormulas.add(key);
          if (isKeyFormula) totalFormulas += 1;
          else totalDefinitions += 1;
          entries.push({
            id: `fse-${topic.id}-${entries.length}`,
            formula: cleanF,
            explanation: cleanLine(explanation),
            sourceLabel,
            isKeyFormula,
          });
        };

        // Explicit page formula
        if (page.formula?.trim()) {
          const contextBullet =
            page.bullets?.[0] || page.afterBullets?.[0] || page.cornellSummary || '';
          addEntry(page.formula, contextBullet, true);
        }

        // Converted structured blocks
        for (const block of page.blocks || []) {
          if (block.formula?.trim()) {
            addEntry(block.formula, block.text || block.calloutTitle || '', true);
          } else if (block.text && isLikelyFormula(block.text)) {
            addEntry(block.text, block.calloutTitle || '', true);
          } else if (block.type === 'callout' && block.calloutTitle && block.text) {
            addEntry(block.calloutTitle, block.text, false);
          }
        }

        // Canvas objects with formulas or key text
        for (const obj of page.objects || []) {
          if (obj.formula?.trim()) {
            addEntry(obj.formula, obj.caption || obj.text || '', true);
          }
        }

        // Bullets, afterBullets, insertedNotes, recognizedInkText, and embedded PDF worksheet text
        const candidateLines = [
          ...(page.bullets || []),
          ...(page.afterBullets || []),
          ...(page.insertedNotes || []),
          ...(page.recognizedInkText ? page.recognizedInkText.split('\n') : []),
          ...(page.pdfExtractedText ? page.pdfExtractedText.split('\n').slice(0, 80) : []),
        ];

        for (const rawLine of candidateLines) {
          const line = cleanLine(rawLine);
          if (!line || line.length < 4) continue;
          if (isLikelyFormula(line)) {
            const colonIdx = line.indexOf(':');
            if (colonIdx > 1 && colonIdx < 42 && isLikelyFormula(line.slice(colonIdx + 1))) {
              addEntry(line.slice(colonIdx + 1), line.slice(0, colonIdx), true);
            } else {
              addEntry(line, '', true);
            }
          } else if (line.includes(':') && line.length <= 140 && entries.length < 10) {
            const [term, ...rest] = line.split(':');
            const def = rest.join(':').trim();
            if (term.trim().length >= 2 && def.length >= 6) {
              addEntry(term.trim(), def, false);
            }
          }
        }

        // Cornell summary
        if (page.cornellSummary?.trim() && entries.length < 10) {
          addEntry(
            lang === 'en' ? `Summary — ${sourceLabel}` : `עיקרון מרכזי — ${sourceLabel}`,
            page.cornellSummary.trim(),
            false,
          );
        }
      }

      if (entries.length > 0) {
        sections.push({
          topicId: topic.id,
          topicTitle: topic.title,
          notebookTitle: nb.title,
          entries,
        });
      }
    }
  }

  // Also extract formulas & definitions from uploaded CourseMaterial PDFs / slides
  const materialEntries: FormulaSheetEntry[] = [];
  for (const mat of course.materials || []) {
    const rawMatText = [mat.summary || '', mat.fullExtractedText || ''].join('\n');
    if (!rawMatText.trim()) continue;
    const matLines = rawMatText.split(/\r?\n/).slice(0, 180);
    for (const rawLine of matLines) {
      if (materialEntries.length >= 16) break;
      const line = cleanLine(rawLine);
      if (!line || line.length < 4 || /^---\s*(?:עמוד|page)\s*\d+/i.test(line)) continue;
      if (isLikelyFormula(line)) {
        const key = line.toLowerCase();
        if (!seenFormulas.has(key)) {
          seenFormulas.add(key);
          totalFormulas += 1;
          materialEntries.push({
            id: `fse-mat-${mat.id}-${materialEntries.length}`,
            formula: line,
            explanation: '',
            sourceLabel: mat.title,
            isKeyFormula: true,
          });
        }
      } else if (line.includes(':') && line.length <= 130 && materialEntries.length < 12) {
        const [term, ...rest] = line.split(':');
        const def = rest.join(':').trim();
        const cleanTerm = term.trim();
        if (cleanTerm.length >= 2 && cleanTerm.length <= 36 && def.length >= 8) {
          const key = cleanTerm.toLowerCase();
          if (!seenFormulas.has(key)) {
            seenFormulas.add(key);
            totalDefinitions += 1;
            materialEntries.push({
              id: `fse-mat-${mat.id}-${materialEntries.length}`,
              formula: cleanTerm,
              explanation: def,
              sourceLabel: mat.title,
              isKeyFormula: false,
            });
          }
        }
      }
    }
  }

  if (materialEntries.length > 0) {
    sections.push({
      topicId: `${course.id}-materials-formulas`,
      topicTitle: lang === 'en' ? 'Uploaded Slides & Materials' : 'מצגות וחומרי קורס שהועלו',
      notebookTitle: lang === 'en' ? 'Course Materials' : 'חומרי הקורס',
      entries: materialEntries,
    });
  }

  return {
    courseId: course.id,
    courseTitle: course.title,
    totalFormulas,
    totalDefinitions,
    sections,
  };
}

/**
 * Formats a CourseFormulaSheet into clean lined text for saving directly as a
 * handwritten notebook page in the student's Exam Prep notebook.
 */
export function formulaSheetToNotebookBullets(
  sheet: CourseFormulaSheet,
  lang: AppLanguage = 'he',
): { title: string; formula: string; bullets: string[] } {
  const bullets: string[] = [];
  let primaryFormula = '';

  for (const sec of sheet.sections) {
    bullets.push(`▸ ${sec.topicTitle} (${sec.notebookTitle})`);
    for (const entry of sec.entries.slice(0, 6)) {
      if (!primaryFormula && entry.isKeyFormula) {
        primaryFormula = entry.formula;
      }
      bullets.push(
        entry.explanation ? `${entry.formula} — ${entry.explanation}` : entry.formula,
      );
    }
  }

  return {
    title:
      lang === 'en'
        ? `Formula Cheat Sheet — ${sheet.courseTitle}`
        : `דף נוסחאות מרוכז — ${sheet.courseTitle}`,
    formula: primaryFormula,
    bullets: bullets.slice(0, 28),
  };
}

/**
 * Generates spaced-repetition flashcards from the course's formulas, weak concepts,
 * Cornell cues, and topic notes — works 100% offline deterministically.
 */
export function buildCourseFlashcards(
  course: CourseNotebook,
  studyMastery: StudyMasteryStore,
  lang: AppLanguage = 'he',
): GeneratedFlashcard[] {
  const weakConcepts = getActiveWeakConceptsForCourse(studyMastery, course.id);
  const weakSet = new Set(weakConcepts.map((w) => w.concept.toLowerCase()));
  const sheet = extractCourseFormulaSheet(course, lang);
  const cards: GeneratedFlashcard[] = [];
  const seenFront = new Set<string>();

  const pushCard = (card: Omit<GeneratedFlashcard, 'id'>) => {
    const key = card.front.toLowerCase().trim();
    if (!key || seenFront.has(key)) return;
    seenFront.add(key);
    cards.push({ ...card, id: `fc-${course.id}-${cards.length + 1}` });
  };

  // 1. Prioritize active weak concepts from studyMastery
  for (const wc of weakConcepts) {
    const matchingEntry = sheet.sections
      .flatMap((s) => s.entries)
      .find(
        (e) =>
          e.formula.toLowerCase().includes(wc.concept.toLowerCase()) ||
          e.explanation.toLowerCase().includes(wc.concept.toLowerCase()) ||
          e.sourceLabel.toLowerCase().includes(wc.concept.toLowerCase()),
      );

    pushCard({
      front:
        lang === 'en'
          ? `Key Review: Explain & state the formula for "${wc.concept}"`
          : `חיזוק למבחן: מהו העיקרון / הנוסחה של "${wc.concept}"?`,
      back: matchingEntry
        ? [matchingEntry.formula, matchingEntry.explanation].filter(Boolean).join('\n')
        : lang === 'en'
          ? `Review "${wc.concept}" in ${course.title} (flagged ${wc.mistakeCount}x in recent practice).`
          : `חזור על "${wc.concept}" במחברת ${course.title} (סומן לחיזוק ${wc.mistakeCount} פעמים).`,
      conceptTag: wc.concept,
      sourceLabel: matchingEntry?.sourceLabel || course.title,
      isWeakConcept: true,
    });
  }

  // 2. Formula & definition cards from every section
  for (const sec of sheet.sections) {
    for (const entry of sec.entries) {
      const isWeak =
        weakSet.has(sec.topicTitle.toLowerCase()) ||
        weakSet.has(entry.sourceLabel.toLowerCase());
      if (entry.isKeyFormula) {
        pushCard({
          front: entry.explanation
            ? lang === 'en'
              ? `What is the formula for:\n${entry.explanation}?`
              : `מהי הנוסחה עבור:\n${entry.explanation}?`
            : lang === 'en'
              ? `State and explain the key formula in "${sec.topicTitle}"`
              : `רשום והסבר את הנוסחה המרכזית ב-"${sec.topicTitle}"`,
          back: entry.formula,
          conceptTag: sec.topicTitle,
          sourceLabel: `${sec.notebookTitle} · ${entry.sourceLabel}`,
          isWeakConcept: isWeak,
        });
      } else if (entry.explanation) {
        pushCard({
          front:
            lang === 'en'
              ? `Define: ${entry.formula}`
              : `הגדר / הסבר: ${entry.formula}`,
          back: entry.explanation,
          conceptTag: sec.topicTitle,
          sourceLabel: `${sec.notebookTitle} · ${entry.sourceLabel}`,
          isWeakConcept: isWeak,
        });
      }
    }
  }

  // 3. Fallback from page bullets / Cornell cues if still sparse
  if (cards.length < 4) {
    for (const nb of course.notebooks || []) {
      for (const topic of nb.topics || []) {
        for (const page of topic.pages || []) {
          const bullets = [...(page.bullets || []), ...(page.afterBullets || [])].filter(Boolean);
          if (bullets.length > 0) {
            pushCard({
              front:
                lang === 'en'
                  ? `What are the main takeaways from "${page.title || topic.title}"?`
                  : `מהן נקודות המפתח של "${page.title || topic.title}"?`,
              back: bullets.slice(0, 3).join('\n• '),
              conceptTag: topic.title,
              sourceLabel: `${nb.title} · ${topic.title}`,
              isWeakConcept: weakSet.has(topic.title.toLowerCase()),
            });
          }
        }
      }
    }
  }

  return cards.sort((a, b) => Number(b.isWeakConcept) - Number(a.isWeakConcept)).slice(0, 24);
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed || 17;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Builds a timed multiple-choice exam simulation grounded directly in the course's
 * extracted formulas, definitions, and weak concepts.
 */
export function buildCourseExamQuestions(
  course: CourseNotebook,
  studyMastery: StudyMasteryStore,
  lang: AppLanguage = 'he',
  maxQuestions = 8,
): ExamQuestion[] {
  const sheet = extractCourseFormulaSheet(course, lang);
  const weakConcepts = getActiveWeakConceptsForCourse(studyMastery, course.id);
  const weakSet = new Set(weakConcepts.map((w) => w.concept.toLowerCase()));

  const allEntries = sheet.sections.flatMap((sec) =>
    sec.entries.map((entry) => ({
      ...entry,
      topicTitle: sec.topicTitle,
      notebookTitle: sec.notebookTitle,
    })),
  );

  const formulaPool = allEntries.filter((e) => e.isKeyFormula).map((e) => e.formula);
  const fallbackDistractors =
    lang === 'en'
      ? [
          'Only holds under zero-friction steady-state equilibrium',
          'Inversely proportional to the square of the boundary condition',
          'Independent of the initial parameters and domain constraints',
          'Applies strictly when all first-order derivatives vanish',
        ]
      : [
          'מתקיים רק במצב שיווי משקל סטטי ללא תנאי שפה',
          'פרופורציוני הפוכה לריבוע של הפרמטר ההתחלתי',
          'אינו תלוי כלל במקדמי המערכת או בתחום ההגדרה',
          'תקף רק כאשר כל הנגזרות הראשונות מתאפסות',
        ];

  const questions: ExamQuestion[] = [];

  // Build questions from entries (prioritizing weak-concept topics & key formulas)
  const prioritized = [...allEntries].sort((a, b) => {
    const aWeak = weakSet.has(a.topicTitle.toLowerCase()) ? 1 : 0;
    const bWeak = weakSet.has(b.topicTitle.toLowerCase()) ? 1 : 0;
    if (aWeak !== bWeak) return bWeak - aWeak;
    return Number(b.isKeyFormula) - Number(a.isKeyFormula);
  });

  for (let i = 0; i < prioritized.length && questions.length < maxQuestions; i++) {
    const item = prioritized[i];
    const isWeak = weakSet.has(item.topicTitle.toLowerCase());

    if (item.isKeyFormula) {
      const correct = item.formula;
      const otherFormulas = formulaPool.filter((f) => f !== correct);
      const distractors = [...otherFormulas, ...fallbackDistractors]
        .filter((d, idx, arr) => d !== correct && arr.indexOf(d) === idx)
        .slice(0, 3);

      const rawOptions = [correct, ...distractors];
      const shuffled = deterministicShuffle(rawOptions, (i + 1) * 31 + course.title.length);
      const correctIndex = shuffled.indexOf(correct);

      questions.push({
        id: `exam-q-${course.id}-${questions.length + 1}`,
        prompt: item.explanation
          ? lang === 'en'
            ? `Which formula accurately represents "${item.explanation}" (${item.topicTitle})?`
            : `איזו נוסחה מייצגת נכון את "${item.explanation}" בנושא ${item.topicTitle}?`
          : lang === 'en'
            ? `Which expression belongs to "${item.topicTitle}" (${item.sourceLabel})?`
            : `איזו נוסחה שייכת לנושא "${item.topicTitle}" (${item.sourceLabel})?`,
        options: shuffled,
        correctIndex,
        explanation: item.explanation
          ? `${item.formula} — ${item.explanation}`
          : lang === 'en'
            ? `From ${item.notebookTitle} · ${item.sourceLabel}: ${item.formula}`
            : `מתוך ${item.notebookTitle} · ${item.sourceLabel}: ${item.formula}`,
        conceptTag: item.topicTitle,
        sourceLabel: `${item.notebookTitle} · ${item.sourceLabel}`,
        isWeakConcept: isWeak,
      });
    } else if (item.explanation) {
      const correct = item.explanation;
      const otherDefs = allEntries
        .filter((e) => !e.isKeyFormula && e.explanation && e.explanation !== correct)
        .map((e) => e.explanation);
      const distractors = [...otherDefs, ...fallbackDistractors]
        .filter((d, idx, arr) => d !== correct && arr.indexOf(d) === idx)
        .slice(0, 3);

      const shuffled = deterministicShuffle([correct, ...distractors], (i + 3) * 47);
      const correctIndex = shuffled.indexOf(correct);

      questions.push({
        id: `exam-q-${course.id}-${questions.length + 1}`,
        prompt:
          lang === 'en'
            ? `Which statement accurately describes "${item.formula}" in ${item.topicTitle}?`
            : `איזה הסבר מתאר בצורה המדויקת ביותר את "${item.formula}" (${item.topicTitle})?`,
        options: shuffled,
        correctIndex,
        explanation: `${item.formula}: ${item.explanation}`,
        conceptTag: item.topicTitle,
        sourceLabel: `${item.notebookTitle} · ${item.sourceLabel}`,
        isWeakConcept: isWeak,
      });
    }
  }

  return questions;
}
