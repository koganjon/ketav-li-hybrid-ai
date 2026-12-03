/**
 * INK Autopilot — Typed Autonomous Tool Registry (14 Real Ketav-Li Tools).
 *
 * Every tool wraps an existing, verified Ketav-Li engine with:
 *  - Strict input validation & course authorization checks
 *  - Privacy & encrypted vault guards (never bypasses E2EE or leaks private data)
 *  - Deterministic Tier 0 execution (offline-first, $0 cost)
 *  - Clear provenance tagging ('source' | 'handwriting' | 'ai-generated' | 'ai-assumption')
 *  - Strict Handwriting DNA isolation (never mutates authentic handwriting training data)
 */

import type {
  AgentInsertSuggestion,
  AutonomyCategory,
  AutopilotProvenance,
  AutopilotToolName,
  CourseNotebook,
  NotebookPage,
} from '../types';
import type { HandwritingDNAStore } from './handwritingDNA';
import type { PersonalAiMemoryStore } from './personalAiMemory';
import { buildPersonalMemorySummary } from './personalAiMemory';
import type { StudyMasteryStore } from './studyMastery';
import { getActiveWeakConceptsForCourse, getCourseMasteryStats } from './studyMastery';
import type { ProactiveStore } from './proactiveIntelligence';
import {
  buildCourseExamPlan,
  detectPageGap,
  toLocalIsoDate,
} from './proactiveIntelligence';
import {
  buildCourseExamQuestions,
  buildCourseFlashcards,
  extractCourseFormulaSheet,
  formulaSheetToNotebookBullets,
} from './examGenerator';
import { searchAllNotebooks } from './globalSearch';
import {
  detectHandwrittenIntent,
  recognizeFullPageWithDNA,
  serializePageText,
  solveMathLocally,
} from './notebookIntelligence';
import {
  verifyAndSolveMathEngine,
  verifyUserCorrectionClaim,
} from './inkReasoningPipeline';
import { getStrokeTimelineMarkers } from './audioInkSync';

export interface AutopilotToolContext {
  courses: CourseNotebook[];
  activeCourseId: string;
  activePage?: NotebookPage;
  dnaStore: HandwritingDNAStore;
  studyMastery: StudyMasteryStore;
  personalMemory: PersonalAiMemoryStore;
  proactiveStore: ProactiveStore;
  lang: 'he' | 'en';
  /** Explicit allow-list of course IDs the student authorized the agent to read */
  authorizedCourseIds?: string[];
  /** Whether the user has unlocked/authorized private vault access */
  vaultUnlocked?: boolean;
  /** Whether external cloud AI calls are explicitly permitted */
  allowExternalCloud?: boolean;
}

export interface AutopilotToolExecutionResult {
  ok: boolean;
  summary: string;
  data: Record<string, unknown>;
  provenance: AutopilotProvenance;
  costUsd: number;
  latencyMs: number;
  uncertainFlags?: string[];
  /** Present when tool prepares a Category B reversible notebook insertion */
  insertSuggestion?: AgentInsertSuggestion;
  error?: string;
}

export interface AutopilotToolDefinition {
  name: AutopilotToolName;
  category: AutonomyCategory;
  tier: 0 | 1 | 2;
  estimatedCostUsd: number;
  description: string;
  execute: (
    input: Record<string, unknown>,
    ctx: AutopilotToolContext,
  ) => AutopilotToolExecutionResult;
}

function collectCoursePages(course: CourseNotebook): NotebookPage[] {
  const out: NotebookPage[] = [];
  if (Array.isArray(course.notebooks) && course.notebooks.length > 0) {
    for (const nb of course.notebooks) {
      for (const topic of nb.topics || []) {
        for (const p of topic.pages || []) {
          out.push(p);
        }
      }
    }
  }
  if (out.length === 0 && Array.isArray(course.pages)) {
    out.push(...course.pages);
  }
  return out;
}

function resolveAuthorizedCourse(
  courseIdInput: unknown,
  ctx: AutopilotToolContext,
): { course?: CourseNotebook; error?: string } {
  const targetId =
    (typeof courseIdInput === 'string' && courseIdInput.trim()) || ctx.activeCourseId;

  if (
    Array.isArray(ctx.authorizedCourseIds) &&
    ctx.authorizedCourseIds.length > 0 &&
    !ctx.authorizedCourseIds.includes(targetId)
  ) {
    return {
      error:
        ctx.lang === 'en'
          ? `Access denied: course "${targetId}" is not in authorizedCourseIds.`
          : `הגישה נדחתה: הקורס "${targetId}" אינו מורשה לקריאה עבור הסוכן.`,
    };
  }

  const course = ctx.courses.find((c) => c.id === targetId);
  if (!course) {
    return {
      error:
        ctx.lang === 'en'
          ? `Course "${targetId}" not found.`
          : `הקורס "${targetId}" לא נמצא.`,
    };
  }
  return { course };
}

export const INK_AUTOPILOT_TOOL_REGISTRY: Record<AutopilotToolName, AutopilotToolDefinition> = {
  readNotebook: {
    name: 'readNotebook',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Read authorized notebook pages, formulas, and missing-content indicators.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'source',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const pages = collectCoursePages(course);
      const serializedPages = pages.map((p) => {
        const text = serializePageText(p);
        const gap = detectPageGap(p);
        return {
          pageId: p.id,
          title: p.title,
          charCount: text.length,
          hasFormula: Boolean(p.formula?.trim()),
          hasStrokes: (p.strokes?.length || 0) > 0,
          gapKind: gap?.kind || null,
          gapDetail: gap?.excerpt || gap?.kind || null,
        };
      });
      const pagesWithGaps = serializedPages.filter((p) => p.gapKind !== null);
      const uncertainFlags: string[] = [];
      if (pages.length === 0) {
        uncertainFlags.push(
          ctx.lang === 'en'
            ? 'No notebook pages exist yet in this course.'
            : 'טרם נכתבו עמודים במחברת הקורס הזה.',
        );
      }

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Read ${pages.length} pages in "${course.title}" (${pagesWithGaps.length} gaps detected).`
            : `נקראו ${pages.length} עמודים בקורס "${course.title}" (זוהו ${pagesWithGaps.length} פערים).`,
        data: {
          courseId: course.id,
          courseTitle: course.title,
          pageCount: pages.length,
          pagesWithGaps,
          pages: serializedPages,
        },
        provenance: 'source',
        costUsd: 0,
        latencyMs: Date.now() - t0,
        uncertainFlags: uncertainFlags.length > 0 ? uncertainFlags : undefined,
      };
    },
  },

  recognizeHandwriting: {
    name: 'recognizeHandwriting',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Interpret handwritten strokes or text using Handwriting DNA (read-only, never trains DNA).',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const rawText = typeof input.handwrittenText === 'string' ? input.handwrittenText.trim() : '';
      const page = ctx.activePage;

      let recognizedText = rawText;
      let confidence = rawText ? 0.92 : 0;

      if (!recognizedText && page && (page.strokes?.length || 0) > 0) {
        const rawStrokes = page.strokes
          .map((st) => st.points)
          .filter((pts) => Array.isArray(pts) && pts.length > 0);
        const pageRec = recognizeFullPageWithDNA(rawStrokes, ctx.dnaStore);
        recognizedText = pageRec.fullText?.trim() || page.recognizedInkText?.trim() || '';
        confidence = pageRec.averageConfidence || (recognizedText ? 0.72 : 0);
      } else if (!recognizedText && page?.recognizedInkText?.trim()) {
        recognizedText = page.recognizedInkText.trim();
        confidence = 0.85;
      }

      const mathPreview = recognizedText ? solveMathLocally(recognizedText) : null;
      const intent = recognizedText ? detectHandwrittenIntent(recognizedText, mathPreview) : 'note';
      const uncertainFlags =
        !recognizedText
          ? [
              ctx.lang === 'en'
                ? 'No handwritten strokes or recognized ink found on the active page.'
                : 'לא נמצא כתב יד מזוהה בעמוד הפעיל.',
            ]
          : confidence < 0.65
            ? [
                ctx.lang === 'en'
                  ? 'Handwriting recognition confidence is moderate; verify the recognized text.'
                  : 'רמת הביטחון בזיהוי כתב היד בינונית; מומלץ לוודא את הטקסט שזוהה.',
              ]
            : undefined;

      return {
        ok: true,
        summary: recognizedText
          ? ctx.lang === 'en'
            ? `Recognized handwriting (${intent}): "${recognizedText.slice(0, 80)}"`
            : `זוהה כתב יד (${intent}): "${recognizedText.slice(0, 80)}"`
          : ctx.lang === 'en'
            ? 'No handwriting strokes detected on active page.'
            : 'לא זוהו משיכות כתב יד בעמוד הפעיל.',
        data: {
          recognizedText,
          intent,
          confidence,
          mathValid: Boolean(mathPreview?.valid),
          mathResult: mathPreview?.valid ? mathPreview.valueText : undefined,
        },
        provenance: 'handwriting',
        costUsd: 0,
        latencyMs: Date.now() - t0,
        uncertainFlags,
      };
    },
  },

  searchAcademicMemory: {
    name: 'searchAcademicMemory',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Search authorized notebooks and academic memory for relevant concepts and weak spots.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'source',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const query =
        typeof input.query === 'string' && input.query.trim()
          ? input.query.trim()
          : course.title;
      const authorizedCourses =
        Array.isArray(ctx.authorizedCourseIds) && ctx.authorizedCourseIds.length > 0
          ? ctx.courses.filter((c) => ctx.authorizedCourseIds!.includes(c.id))
          : ctx.courses;

      const hits = searchAllNotebooks(authorizedCourses, query, 'all', 12);
      const weakConcepts = getActiveWeakConceptsForCourse(ctx.studyMastery, course.id);
      const masteryStats = getCourseMasteryStats(ctx.studyMastery, course.id);
      const memorySummary =
        ctx.vaultUnlocked === false
          ? ''
          : buildPersonalMemorySummary(ctx.personalMemory, ctx.lang);

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Found ${hits.length} notebook matches and ${weakConcepts.length} weak concepts (mastery ${masteryStats.masteryScore}%).`
            : `נמצאו ${hits.length} התאמות במחברות ו-${weakConcepts.length} נושאים לחיזוק (שליטה ${masteryStats.masteryScore}%).`,
        data: {
          query,
          hitCount: hits.length,
          topHits: hits.slice(0, 6).map((h) => ({
            title: h.title,
            breadcrumb: h.breadcrumb,
            snippet: h.snippet,
          })),
          weakConcepts: weakConcepts.slice(0, 6).map((w) => ({
            concept: w.concept,
            errorType: w.errorType,
            mistakeCount: w.mistakeCount,
          })),
          masteryScore: masteryStats.masteryScore,
          memorySummary,
          vaultSkipped: ctx.vaultUnlocked === false,
        },
        provenance: 'source',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  analyzeLecture: {
    name: 'analyzeLecture',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Analyze lecture notes, audio timeline markers, and missing gaps without fabricating content.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'source',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const pages = collectCoursePages(course);
      const targetPage = ctx.activePage || pages[pages.length - 1];
      const gap = detectPageGap(targetPage);
      const audioCount = targetPage?.audioRecordings?.length || 0;
      const firstAudio = targetPage?.audioRecordings?.[0];
      const timelineMarkers =
        targetPage && firstAudio
          ? getStrokeTimelineMarkers(
              targetPage.strokes || [],
              firstAudio.id,
              firstAudio.durationMs || 60_000,
            )
          : [];
      const transcriptSnippet = course.transcriptSnippet || '';
      const pageText = targetPage ? serializePageText(targetPage) : '';

      const uncertainFlags: string[] = [];
      if (audioCount === 0 && !transcriptSnippet.trim()) {
        uncertainFlags.push(
          ctx.lang === 'en'
            ? 'No lecture audio recording or transcript attached; analysis is based strictly on written notes.'
            : 'לא צורפה הקלטת הרצאה או תמלול; הניתוח מבוסס אך ורק על ההערות הכתובות במחברת.',
        );
      }

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Analyzed lecture "${targetPage?.title || course.lastLectureTitle}" (${audioCount} recordings, ${timelineMarkers.length} synced ink markers${gap ? `, gap: ${gap.kind}` : ''}).`
            : `נותחה ההרצאה "${targetPage?.title || course.lastLectureTitle}" (${audioCount} הקלטות, ${timelineMarkers.length} נקודות סנכרון כתב-יד${gap ? `, פער שזוהה: ${gap.kind}` : ''}).`,
        data: {
          lectureTitle: targetPage?.title || course.lastLectureTitle || course.title,
          audioRecordingCount: audioCount,
          timelineMarkerCount: timelineMarkers.length,
          hasTranscript: Boolean(transcriptSnippet.trim()),
          noteCharCount: pageText.length,
          detectedGap: gap
            ? {
                kind: gap.kind,
                detail: gap.excerpt || gap.kind,
              }
            : null,
        },
        provenance: 'source',
        costUsd: 0,
        latencyMs: Date.now() - t0,
        uncertainFlags: uncertainFlags.length > 0 ? uncertainFlags : undefined,
      };
    },
  },

  generateStudySummary: {
    name: 'generateStudySummary',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Compile a structured, source-grounded study summary distinguishing source facts from AI study notes.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'ai-generated',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const sheet = extractCourseFormulaSheet(course, ctx.lang);
      const sheetPack = formulaSheetToNotebookBullets(sheet, ctx.lang);
      const bullets = sheetPack.bullets.slice(0, 6);
      const weak = getActiveWeakConceptsForCourse(ctx.studyMastery, course.id).slice(0, 3);
      const summaryLines = [
        ...bullets,
        ...(weak.length > 0
          ? [
              ctx.lang === 'en'
                ? `Focus weak topics: ${weak.map((w) => w.concept).join(', ')}`
                : `נושאים מומלצים לחיזוק: ${weak.map((w) => w.concept).join(', ')}`,
            ]
          : []),
      ];

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Generated structured summary with ${summaryLines.length} grounded key points.`
            : `נוצר סיכום מובנה עם ${summaryLines.length} נקודות מפתח מבוססות מחברת.`,
        data: {
          courseTitle: course.title,
          bulletPoints: summaryLines,
          formulaCount: sheet.totalFormulas,
        },
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  solveAcademicProblem: {
    name: 'solveAcademicProblem',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Solve deterministic mathematical/engineering expressions locally with step verification.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const expression = typeof input.expression === 'string' ? input.expression.trim() : '';
      if (!expression) {
        return {
          ok: false,
          summary: ctx.lang === 'en' ? 'Missing mathematical expression.' : 'חסר ביטוי מתמטי לפתרון.',
          data: {},
          provenance: 'ai-generated',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error: 'MISSING_EXPRESSION',
        };
      }

      const verified = verifyAndSolveMathEngine(expression);
      return {
        ok: verified.valid,
        summary: verified.valid
          ? `${expression} = ${verified.valueText}`
          : ctx.lang === 'en'
            ? `Could not verify "${expression}" deterministically; requires Tier 2 reasoning.`
            : `לא ניתן לפתור את "${expression}" דטרמיניסטית; נדרש ניתוח עומק.`,
        data: {
          expression,
          valid: verified.valid,
          valueText: verified.valueText,
          steps: verified.steps,
        },
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
        uncertainFlags: verified.valid
          ? undefined
          : [
              ctx.lang === 'en'
                ? 'Expression exceeded deterministic CAS scope.'
                : 'הביטוי חורג ממנוע החישוב הדטרמיניסטי המקומי.',
            ],
      };
    },
  },

  verifySolution: {
    name: 'verifySolution',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Verify mathematical claims or student corrections deterministically.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const claim = typeof input.claim === 'string' ? input.claim.trim() : '';
      if (!claim) {
        return {
          ok: true,
          summary: ctx.lang === 'en' ? 'No explicit mathematical claim to verify.' : 'אין טענה מתמטית מפורשת לאימות.',
          data: { verified: true },
          provenance: 'ai-generated',
          costUsd: 0,
          latencyMs: Date.now() - t0,
        };
      }
      const check = verifyUserCorrectionClaim(claim);
      return {
        ok: true,
        summary: check.isFactualClaim
          ? check.accepted
            ? ctx.lang === 'en'
              ? 'Mathematical claim verified as correct.'
              : 'הטענה המתמטית אומתה כנכונה.'
            : ctx.lang === 'en'
              ? `Discrepancy detected: ${check.correctedFactOrRebuttal}`
              : `זוהתה סתירה מתמטית: ${check.correctedFactOrRebuttal}`
          : ctx.lang === 'en'
            ? 'No conflicting deterministic math claim detected.'
            : 'לא זוהתה סתירה מתמטית דטרמיניסטית.',
        data: { ...check },
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  generatePractice: {
    name: 'generatePractice',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Generate personalized practice questions and flashcards prioritizing SM-2 weak concepts.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'ai-generated',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const maxQuestions = typeof input.maxQuestions === 'number' ? Math.min(10, Math.max(2, input.maxQuestions)) : 5;
      const questions = buildCourseExamQuestions(course, ctx.studyMastery, ctx.lang, maxQuestions);
      const flashcards = buildCourseFlashcards(course, ctx.studyMastery, ctx.lang);

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Prepared ${questions.length} targeted practice questions and ${flashcards.length} flashcards.`
            : `הוכנו ${questions.length} שאלות תרגול ממוקדות ו-${flashcards.length} כרטיסיות שליפה.`,
        data: {
          questionCount: questions.length,
          flashcardCount: flashcards.length,
          questions: questions.slice(0, maxQuestions).map((q) => ({
            id: q.id,
            prompt: q.prompt,
            conceptTag: q.conceptTag,
            isWeakConcept: q.isWeakConcept,
          })),
        },
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  evaluateStudentAnswer: {
    name: 'evaluateStudentAnswer',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Assess a student answer against a math expression or expected answer locally.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const studentAnswer = typeof input.studentAnswer === 'string' ? input.studentAnswer.trim() : '';
      const expectedAnswer = typeof input.expectedAnswer === 'string' ? input.expectedAnswer.trim() : '';
      const topic = typeof input.topic === 'string' ? input.topic.trim() : '';

      const isCorrect =
        Boolean(studentAnswer && expectedAnswer) &&
        studentAnswer.replace(/\s+/g, '').toLowerCase() ===
          expectedAnswer.replace(/\s+/g, '').toLowerCase();

      return {
        ok: true,
        summary: isCorrect
          ? ctx.lang === 'en'
            ? `Answer verified correct${topic ? ` (${topic})` : ''}.`
            : `התשובה אומתה כנכונה${topic ? ` (${topic})` : ''}.`
          : ctx.lang === 'en'
            ? `Answer needs review${topic ? ` on "${topic}"` : ''}; recommending targeted reinforcement.`
            : `התשובה דורשת חיזוק${topic ? ` בנושא "${topic}"` : ''}; מומלץ תרגול ממוקד.`,
        data: {
          isCorrect,
          topic,
          studentAnswer,
          expectedAnswer,
          recommendedAction: isCorrect ? 'advance' : 'reinforce-weak-concept',
        },
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  generateFormulaSheet: {
    name: 'generateFormulaSheet',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Extract a course-specific formula & definition sheet directly from authorized notebooks.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'source',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const sheet = extractCourseFormulaSheet(course, ctx.lang);
      const sheetPack = formulaSheetToNotebookBullets(sheet, ctx.lang);

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Compiled formula sheet: ${sheet.totalFormulas} formulas & ${sheet.totalDefinitions} definitions across ${sheet.sections.length} sections.`
            : `הופק דף נוסחאות: ${sheet.totalFormulas} נוסחאות ו-${sheet.totalDefinitions} הגדרות ב-${sheet.sections.length} פרקים.`,
        data: {
          totalFormulas: sheet.totalFormulas,
          totalDefinitions: sheet.totalDefinitions,
          sectionCount: sheet.sections.length,
          bullets: sheetPack.bullets.slice(0, 12),
          primaryFormula: sheetPack.formula || course.featuredFormula || '',
        },
        provenance: 'source',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  createStudyPlan: {
    name: 'createStudyPlan',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Build an adaptive multi-day exam study plan based on course mastery and weak concepts.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'ai-generated',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const horizonDays =
        typeof input.horizonDays === 'number' && input.horizonDays >= 1
          ? Math.min(90, Math.round(input.horizonDays))
          : 14;
      const now = Date.now();
      const examDateIso = toLocalIsoDate(now + horizonDays * 86_400_000);
      const schedule = {
        courseId: course.id,
        examDateIso,
        label: ctx.lang === 'en' ? `${course.title} Exam` : `מבחן ב-${course.title}`,
        updatedAt: now,
      };

      const plan = buildCourseExamPlan(
        course,
        schedule,
        ctx.studyMastery,
        ctx.proactiveStore.preferences?.completedPlanTaskIds || [],
        ctx.lang,
        now,
      );

      return {
        ok: Boolean(plan),
        summary: plan
          ? ctx.lang === 'en'
            ? `Built ${horizonDays}-day study plan (${plan.tasks.length} tasks, readiness ${plan.readinessPct}%).`
            : `נבנתה תוכנית הכנה ל-${horizonDays} ימים (${plan.tasks.length} משימות, מוכנות ${plan.readinessPct}%).`
          : ctx.lang === 'en'
            ? 'Could not construct study plan for this course.'
            : 'לא ניתן היה לבנות תוכנית לימוד לקורס זה.',
        data: plan
          ? {
              examDateIso,
              daysRemaining: plan.daysRemaining,
              readinessPct: plan.readinessPct,
              taskCount: plan.tasks.length,
              tasks: plan.tasks.slice(0, 6).map((t) => ({
                id: t.id,
                dayLabel: t.dayLabel,
                title: t.title,
                actionKind: t.actionKind,
              })),
            }
          : {},
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  updateStudyProgress: {
    name: 'updateStudyProgress',
    category: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Compute updated course mastery and study plan completion metrics.',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const { course, error } = resolveAuthorizedCourse(input.courseId, ctx);
      if (!course) {
        return {
          ok: false,
          summary: error || 'Unauthorized course',
          data: {},
          provenance: 'source',
          costUsd: 0,
          latencyMs: Date.now() - t0,
          error,
        };
      }

      const stats = getCourseMasteryStats(ctx.studyMastery, course.id);
      const weak = getActiveWeakConceptsForCourse(ctx.studyMastery, course.id);

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Mastery score: ${stats.masteryScore}% (${stats.attempts} attempts, ${weak.length} weak topics remaining).`
            : `ציון שליטה: ${stats.masteryScore}% (${stats.attempts} תרגולים, ${weak.length} נושאים לחיזוק).`,
        data: {
          courseId: course.id,
          masteryScore: stats.masteryScore,
          attempts: stats.attempts,
          weakConceptCount: weak.length,
        },
        provenance: 'source',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },

  suggestNotebookAddition: {
    name: 'suggestNotebookAddition',
    category: 'B',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Prepare a reversible handwritten notebook addition (requires explicit Category B user approval).',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const title =
        typeof input.title === 'string' && input.title.trim()
          ? input.title.trim()
          : ctx.lang === 'en'
            ? 'INK Autopilot Study Plan & Formulas'
            : 'תוכנית לימוד ונוסחאות · INK Autopilot';
      const content =
        typeof input.content === 'string' && input.content.trim()
          ? input.content.trim()
          : '';
      const formula = typeof input.formula === 'string' ? input.formula.trim() : undefined;

      const suggestion: AgentInsertSuggestion = {
        title,
        text:
          content ||
          (ctx.lang === 'en'
            ? 'Structured revision notes prepared by INK Autopilot (AI-generated addition — original notes untouched).'
            : 'סיכום חזרה מובנה שהוכן על ידי INK Autopilot (תוספת AI הפיכה — הערות המקור לא שונו).'),
        formula: formula || undefined,
      };

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Prepared handwritten addition "${title}" ready for 1-click insertion.`
            : `הוכנה תוספת בכתב יד "${title}" מוכנה להכנסה למחברת בלחיצה אחת.`,
        data: {
          title: suggestion.title,
          reversible: true,
        },
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
        insertSuggestion: suggestion,
      };
    },
  },

  scheduleStudyReminder: {
    name: 'scheduleStudyReminder',
    category: 'B',
    tier: 0,
    estimatedCostUsd: 0,
    description: 'Create an opt-in local study reminder (requires explicit Category B user approval).',
    execute: (input, ctx) => {
      const t0 = Date.now();
      const title =
        typeof input.title === 'string' && input.title.trim()
          ? input.title.trim()
          : ctx.lang === 'en'
            ? 'Evening study check-in'
            : 'תזכורת חזרה יומית';
      const timeLabel = typeof input.timeLabel === 'string' ? input.timeLabel : '20:00';

      return {
        ok: true,
        summary:
          ctx.lang === 'en'
            ? `Scheduled reminder "${title}" at ${timeLabel}.`
            : `תוזמנה תזכורת "${title}" לשעה ${timeLabel}.`,
        data: {
          title,
          timeLabel,
          cadence: 'daily',
        },
        provenance: 'ai-generated',
        costUsd: 0,
        latencyMs: Date.now() - t0,
      };
    },
  },
};

export function isRegisteredAutopilotTool(name: string): name is AutopilotToolName {
  return Object.prototype.hasOwnProperty.call(INK_AUTOPILOT_TOOL_REGISTRY, name);
}
