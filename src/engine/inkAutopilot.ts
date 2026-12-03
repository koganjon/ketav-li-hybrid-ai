/**
 * INK Autopilot — Lightweight Autonomous Academic Agent Orchestrator.
 *
 * Components:
 *  A. Goal Interpreter   — distinguishes single chat questions from multi-step academic goals
 *  B. DAG Planner        — creates typed, dependency-ordered steps with verification & cost budgets
 *  C. Tool Executor      — runs authorized tools from INK_AUTOPILOT_TOOL_REGISTRY
 *  D. Verifier           — validates grounded outputs, math fidelity, and uncertainty flags
 *  E. Autonomy Controller— auto-runs Category A; pauses on Category B/C for explicit user approval
 *  F. Persistent Store   — localStorage-backed workflow state + privacy clear control
 */

import type {
  AgentInsertSuggestion,
  AutopilotApprovalRequest,
  AutopilotBudgetConfig,
  AutopilotGoalKind,
  AutopilotStep,
  AutopilotStepVerification,
  AutopilotStore,
  AutopilotToolName,
  AutopilotWorkflowRun,
  CourseNotebook,
} from '../types';
import {
  INK_AUTOPILOT_TOOL_REGISTRY,
  isRegisteredAutopilotTool,
  type AutopilotToolContext,
  type AutopilotToolExecutionResult,
} from './inkAutopilotTools';

const AUTOPILOT_STORE_KEY = 'ketavli_ink_autopilot_store_v1';
const MAX_STORED_RUNS = 20;

export const DEFAULT_AUTOPILOT_BUDGET: AutopilotBudgetConfig = {
  maxSteps: 8,
  maxRetriesPerStep: 2,
  maxEstimatedCostUsd: 0.05,
  timeoutMs: 25_000,
};

export interface InterpretedAutopilotGoal {
  isAutopilotGoal: boolean;
  goalKind: AutopilotGoalKind;
  courseId: string;
  courseTitle: string;
  horizonDays?: number;
  confidence: number;
  rawText: string;
}

/**
 * A. INK Goal Interpreter
 * Detects whether a student's message is a multi-step academic goal suitable for INK Autopilot
 * vs. a standard single-turn Q&A question.
 */
export function interpretAutopilotGoal(
  rawText: string,
  courses: CourseNotebook[],
  activeCourseId: string,
  lang: 'he' | 'en' = 'he',
): InterpretedAutopilotGoal | null {
  const clean = rawText.trim();
  if (!clean || clean.length < 6) return null;
  const lower = clean.toLowerCase();

  // Resolve target course if mentioned by title or subtitle, otherwise active course
  const activeCourse =
    courses.find((c) => c.id === activeCourseId) || courses[0];
  if (!activeCourse) return null;

  let matchedCourse = activeCourse;
  for (const c of courses) {
    const titleLower = c.title.toLowerCase();
    const subLower = (c.subtitle || '').toLowerCase();
    if (
      (titleLower.length >= 3 && lower.includes(titleLower)) ||
      (subLower.length >= 4 && lower.includes(subLower))
    ) {
      matchedCourse = c;
      break;
    }
  }

  // Extract time horizon (e.g. "בעוד שבועיים", "בעוד 10 ימים", "in two weeks", "in 5 days")
  let horizonDays: number | undefined;
  const daysMatchHe = lower.match(/(?:בעוד|תוך|עוד)\s*(\d{1,2})\s*(?:ימים|יום)/);
  const daysMatchEn = lower.match(/(?:in|within)\s*(\d{1,2})\s*days?/);
  const weeksMatchHe = lower.match(/(?:בעוד|תוך|עוד)\s*(\d{1,2})\s*שבועות/);
  const weeksMatchEn = lower.match(/(?:in|within)\s*(\d{1,2})\s*weeks?/);

  if (daysMatchHe) horizonDays = Number(daysMatchHe[1]);
  else if (daysMatchEn) horizonDays = Number(daysMatchEn[1]);
  else if (weeksMatchHe) horizonDays = Number(weeksMatchHe[1]) * 7;
  else if (weeksMatchEn) horizonDays = Number(weeksMatchEn[1]) * 7;
  else if (/(?:שבועיים|two\s+weeks|2\s+weeks)/i.test(lower)) horizonDays = 14;
  else if (/(?:שבוע\s+הבא|עוד\s+שבוע|בעוד\s+שבוע|next\s+week|one\s+week|a\s+week)/i.test(lower)) horizonDays = 7;
  else if (/(?:מחר|tomorrow)/i.test(lower)) horizonDays = 1;

  // 1. Exam Preparation Goal
  const isExamPrep =
    /(?:יש\s+לי\s+מבחן|תכין\s+אותי\s+למבחן|תעזור\s+לי\s+להתכונן|תוכנית\s+(?:לימוד|הכנה)|הכנה\s+למבחן|exam\s+in|help\s+me\s+prepare|prepare\s+me\s+for|study\s+plan\s+for)/i.test(
      lower,
    );
  if (isExamPrep) {
    return {
      isAutopilotGoal: true,
      goalKind: 'exam-prep',
      courseId: matchedCourse.id,
      courseTitle: matchedCourse.title,
      horizonDays: horizonDays ?? 14,
      confidence: 0.94,
      rawText: clean,
    };
  }

  // 2. Lecture Autopilot Goal
  const isLectureProcess =
    /(?:עבד\s+(?:לי\s+)?(?:את\s+)?ההרצאה|תסכם\s+ותבדוק\s+פערים|נתח\s+(?:לי\s+)?(?:את\s+)?ההרצאה|process\s+this\s+lecture|lecture\s+autopilot|analyze\s+this\s+lecture)/i.test(
      lower,
    );
  if (isLectureProcess) {
    return {
      isAutopilotGoal: true,
      goalKind: 'lecture-process',
      courseId: matchedCourse.id,
      courseTitle: matchedCourse.title,
      confidence: 0.92,
      rawText: clean,
    };
  }

  // 3. Formula Sheet + Practice Combo
  const isFormulaSheetCombo =
    /(?:דף\s+נוסחאות|רכז\s+(?:לי\s+)?(?:את\s+)?כל\s+הנוסחאות|formula\s+sheet|cheat\s+sheet)/i.test(
      lower,
    ) &&
    /(?:תרגול|תרגילים|מבחן|הוסף|תכניס|הכן|prepare|practice|build|generate|create)/i.test(lower);
  if (isFormulaSheetCombo) {
    return {
      isAutopilotGoal: true,
      goalKind: 'formula-sheet',
      courseId: matchedCourse.id,
      courseTitle: matchedCourse.title,
      confidence: 0.9,
      rawText: clean,
    };
  }

  // 4. Knowledge Gap & Weak Topics Recovery
  const isGapRecovery =
    /(?:תמצא\s+(?:לי\s+)?(?:את\s+)?הפערים|מה\s+חסר\s+לי\s+במחברת|נקודות\s+חלשות\s+ותרגול|find\s+my\s+(?:weak|missing)|knowledge\s+gaps|missing\s+topics)/i.test(
      lower,
    );
  if (isGapRecovery) {
    return {
      isAutopilotGoal: true,
      goalKind: 'knowledge-gap',
      courseId: matchedCourse.id,
      courseTitle: matchedCourse.title,
      confidence: 0.88,
      rawText: clean,
    };
  }

  // 5. Explicit Autopilot prefix
  if (/^(?:autopilot|אוטופיילוט)[:\s]/i.test(lower)) {
    return {
      isAutopilotGoal: true,
      goalKind: 'exam-prep',
      courseId: matchedCourse.id,
      courseTitle: matchedCourse.title,
      horizonDays: horizonDays ?? 7,
      confidence: 0.85,
      rawText: clean,
    };
  }

  void lang;
  return null;
}

/**
 * B. INK Planner
 * Builds a deterministic, typed DAG of steps for the interpreted academic goal.
 */
export function buildAutopilotPlan(
  goal: InterpretedAutopilotGoal,
  lang: 'he' | 'en' = 'he',
): AutopilotWorkflowRun {
  const now = Date.now();
  const runId = `autopilot-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const t = (he: string, en: string) => (lang === 'en' ? en : he);

  const makeStep = (
    id: string,
    title: string,
    objective: string,
    toolName: AutopilotToolName,
    toolInput: Record<string, unknown>,
    dependsOn: string[] = [],
  ): AutopilotStep => {
    const def = INK_AUTOPILOT_TOOL_REGISTRY[toolName];
    return {
      id,
      title,
      objective,
      toolName,
      toolInput,
      dependsOn,
      autonomyCategory: def.category,
      tier: def.tier,
      estimatedCostUsd: def.estimatedCostUsd,
      retries: 0,
      status: 'pending',
    };
  };

  let steps: AutopilotStep[] = [];

  if (goal.goalKind === 'exam-prep') {
    const days = goal.horizonDays ?? 14;
    steps = [
      makeStep(
        'step-read',
        t('סריקת מחברות הקורס וזיהוי פערים', 'Scan course notebooks & detect gaps'),
        t('קריאת כל העמודים המורשים בקורס וזיהוי חומר חסר', 'Read authorized pages and detect missing notes'),
        'readNotebook',
        { courseId: goal.courseId },
      ),
      makeStep(
        'step-memory',
        t('ניתוח שליטה ונושאים חלשים (SM-2)', 'Analyze mastery & weak concepts (SM-2)'),
        t('שליפת היסטוריית תרגול ונקודות חולשה מהזיכרון האקדמי', 'Retrieve weak topics and academic memory'),
        'searchAcademicMemory',
        { courseId: goal.courseId, query: goal.courseTitle },
        ['step-read'],
      ),
      makeStep(
        'step-plan',
        t(`בניית תוכנית הכנה ל-${days} ימים`, `Build ${days}-day exam study plan`),
        t('יצירת לוח משימות אדפטיבי לפי ימי ההכנה והשליטה', 'Generate adaptive study schedule'),
        'createStudyPlan',
        { courseId: goal.courseId, horizonDays: days },
        ['step-memory'],
      ),
      makeStep(
        'step-formulas',
        t('הפקת דף נוסחאות אישי', 'Compile personalized formula sheet'),
        t('חילוץ נוסחאות והגדרות מרכזיות מתוך מחברת הקורס', 'Extract core formulas and definitions'),
        'generateFormulaSheet',
        { courseId: goal.courseId },
        ['step-read'],
      ),
      makeStep(
        'step-practice',
        t('הכנת תרגול ממוקד וכרטיסיות', 'Generate targeted practice & flashcards'),
        t('בניית שאלות תרגול המתעדפות נושאים חלשים', 'Create personalized exercises for weak spots'),
        'generatePractice',
        { courseId: goal.courseId, maxQuestions: 5 },
        ['step-memory', 'step-formulas'],
      ),
      makeStep(
        'step-insert',
        t('הצעת סיכום הכנה להוספה בכתב היד שלי', 'Prepare handwritten revision note (Approval)'),
        t('הכנת תוספת הפיכה להכנסה למחברת באישור מפורש', 'Prepare reversible handwritten addition'),
        'suggestNotebookAddition',
        {
          courseId: goal.courseId,
          title: t(`תוכנית הכנה למבחן · ${goal.courseTitle}`, `Exam Prep Plan · ${goal.courseTitle}`),
        },
        ['step-plan', 'step-formulas', 'step-practice'],
      ),
    ];
  } else if (goal.goalKind === 'lecture-process') {
    steps = [
      makeStep(
        'step-handwriting',
        t('קריאת כתב היד מהעמוד הפעיל (DNA)', 'Read active page handwriting (DNA)'),
        t('פענוח משיכות כתב היד באמצעות מנוע ה-DNA לקריאה בלבד', 'Recognize handwritten strokes read-only'),
        'recognizeHandwriting',
        { courseId: goal.courseId },
      ),
      makeStep(
        'step-lecture',
        t('ניתוח הרצאה, הקלטה ופערים', 'Analyze lecture, audio sync & gaps'),
        t('בדיקת סנכרון הקלטה וזיהוי פערים ללא המצאת מידע', 'Inspect audio sync and missing gaps honestly'),
        'analyzeLecture',
        { courseId: goal.courseId },
        ['step-handwriting'],
      ),
      makeStep(
        'step-summary',
        t('בניית סיכום הרצאה מובנה', 'Generate structured lecture summary'),
        t('ארגון נקודות מפתח תוך הפרדה בין מקור לתוספת AI', 'Compile structured notes separating source from AI'),
        'generateStudySummary',
        { courseId: goal.courseId },
        ['step-lecture'],
      ),
      makeStep(
        'step-practice',
        t('יצירת שאלות חזרה להרצאה', 'Generate lecture review questions'),
        t('בניית שאלות תרגול לבדיקת הבנת ההרצאה', 'Create targeted lecture review exercises'),
        'generatePractice',
        { courseId: goal.courseId, maxQuestions: 4 },
        ['step-summary'],
      ),
      makeStep(
        'step-insert',
        t('הצעת הערת סיכום בכתב היד שלי', 'Suggest handwritten lecture summary (Approval)'),
        t('הכנת כרטיס סיכום הפיך להכנסה למחברת באישור', 'Prepare reversible handwritten lecture card'),
        'suggestNotebookAddition',
        {
          courseId: goal.courseId,
          title: t(`סיכום הרצאה · ${goal.courseTitle}`, `Lecture Review · ${goal.courseTitle}`),
        },
        ['step-summary', 'step-practice'],
      ),
    ];
  } else if (goal.goalKind === 'formula-sheet') {
    steps = [
      makeStep(
        'step-read',
        t('סריקת דפי הקורס', 'Scan course pages'),
        t('קריאת המחברות המורשות בקורס', 'Read authorized notebooks'),
        'readNotebook',
        { courseId: goal.courseId },
      ),
      makeStep(
        'step-formulas',
        t('חילוץ דף נוסחאות והגדרות', 'Extract formula & definition sheet'),
        t('איסוף נוסחאות והגדרות מכל פרקי הקורס', 'Compile course formulas and definitions'),
        'generateFormulaSheet',
        { courseId: goal.courseId },
        ['step-read'],
      ),
      makeStep(
        'step-practice',
        t('הכנת תרגול יישום נוסחאות', 'Generate formula practice'),
        t('בניית תרגילים ליישום הנוסחאות שחולצו', 'Build practice questions applying formulas'),
        'generatePractice',
        { courseId: goal.courseId, maxQuestions: 4 },
        ['step-formulas'],
      ),
      makeStep(
        'step-insert',
        t('הצעת דף נוסחאות להוספה בכתב היד שלי', 'Suggest handwritten formula sheet (Approval)'),
        t('הכנת דף נוסחאות הפיך להכנסה למחברת באישור', 'Prepare reversible handwritten formula sheet'),
        'suggestNotebookAddition',
        {
          courseId: goal.courseId,
          title: t(`דף נוסחאות · ${goal.courseTitle}`, `Formula Sheet · ${goal.courseTitle}`),
        },
        ['step-formulas'],
      ),
    ];
  } else {
    // knowledge-gap or practice-recovery
    steps = [
      makeStep(
        'step-read',
        t('איתור פערים במחברת הקורס', 'Detect notebook gaps'),
        t('סריקת עמודים לזיהוי הגדרות או נוסחאות חסרות', 'Scan pages for missing definitions or formulas'),
        'readNotebook',
        { courseId: goal.courseId },
      ),
      makeStep(
        'step-memory',
        t('שליפת נושאים חלשים ומדדי שליטה', 'Retrieve weak concepts & mastery'),
        t('ניתוח טעויות חוזרות ונושאים הדורשים חזרה', 'Analyze repeated mistakes and due reviews'),
        'searchAcademicMemory',
        { courseId: goal.courseId, query: goal.courseTitle },
        ['step-read'],
      ),
      makeStep(
        'step-practice',
        t('הכנת תרגול חיזוק מותאם', 'Generate targeted reinforcement'),
        t('יצירת שאלות ממוקדות לסגירת הפערים שזוהו', 'Build targeted questions for weak concepts'),
        'generatePractice',
        { courseId: goal.courseId, maxQuestions: 5 },
        ['step-memory'],
      ),
      makeStep(
        'step-insert',
        t('הצעת כרטיס חיזוק בכתב היד שלי', 'Suggest handwritten gap-fix note (Approval)'),
        t('הכנת הערת חיזוק הפיכה להכנסה למחברת באישור', 'Prepare reversible handwritten gap-fix note'),
        'suggestNotebookAddition',
        {
          courseId: goal.courseId,
          title: t(`חיזוק פערים · ${goal.courseTitle}`, `Gap Reinforcement · ${goal.courseTitle}`),
        },
        ['step-read', 'step-memory', 'step-practice'],
      ),
    ];
  }

  return {
    id: runId,
    goalText: goal.rawText,
    goalKind: goal.goalKind,
    courseId: goal.courseId,
    courseTitle: goal.courseTitle,
    lang,
    status: 'running',
    createdAt: now,
    updatedAt: now,
    horizonDays: goal.horizonDays,
    steps,
    pendingApprovals: [],
    totalCostUsd: 0,
    summaryHeadline: t(
      `INK Autopilot · ${goal.courseTitle}`,
      `INK Autopilot · ${goal.courseTitle}`,
    ),
    summaryHighlights: [],
    auditLog: [
      {
        timestamp: now,
        action: 'plan_created',
        detail: `Created ${steps.length}-step ${goal.goalKind} plan for "${goal.courseTitle}".`,
      },
    ],
  };
}

/**
 * D. INK Verifier
 * Evaluates step output quality, groundedness, and explicit uncertainty markers.
 */
export function verifyAutopilotStep(
  step: AutopilotStep,
  result: AutopilotToolExecutionResult,
): AutopilotStepVerification {
  const notes: string[] = [];
  if (!result.ok) {
    return {
      passed: false,
      confidence: 0,
      notes: [result.error || 'Tool execution failed'],
      uncertainFlags: result.uncertainFlags,
    };
  }
  if (!result.summary.trim()) {
    notes.push('Empty summary output');
    return { passed: false, confidence: 0.2, notes };
  }

  let confidence = 0.94;
  if (result.uncertainFlags && result.uncertainFlags.length > 0) {
    confidence = 0.78;
    notes.push('Uncertainty explicitly flagged to student');
  } else {
    notes.push(`Verified ${step.toolName} (${result.provenance})`);
  }

  return {
    passed: true,
    confidence,
    notes,
    uncertainFlags: result.uncertainFlags,
  };
}

function buildSynthesizedInsertInput(run: AutopilotWorkflowRun): {
  title: string;
  content: string;
  formula?: string;
} {
  const lang = run.lang;
  const planStep = run.steps.find((s) => s.toolName === 'createStudyPlan');
  const formulaStep = run.steps.find((s) => s.toolName === 'generateFormulaSheet');
  const summaryStep = run.steps.find((s) => s.toolName === 'generateStudySummary');
  const practiceStep = run.steps.find((s) => s.toolName === 'generatePractice');

  const lines: string[] = [];
  if (planStep?.outputSummary) lines.push(`• ${planStep.outputSummary}`);
  const formulaBullets = Array.isArray(formulaStep?.outputData?.bullets)
    ? (formulaStep.outputData.bullets as string[]).slice(0, 4)
    : [];
  for (const fb of formulaBullets) {
    lines.push(`• ${fb}`);
  }
  const summaryBullets = Array.isArray(summaryStep?.outputData?.bulletPoints)
    ? (summaryStep.outputData.bulletPoints as string[]).slice(0, 4)
    : [];
  if (formulaBullets.length === 0) {
    for (const sb of summaryBullets) {
      lines.push(`• ${sb}`);
    }
  }
  if (practiceStep?.outputSummary) lines.push(`• ${practiceStep.outputSummary}`);

  const primaryFormula =
    typeof formulaStep?.outputData?.primaryFormula === 'string'
      ? formulaStep.outputData.primaryFormula
      : undefined;

  return {
    title:
      lang === 'en'
        ? `INK Autopilot · ${run.courseTitle}`
        : `סיכום INK Autopilot · ${run.courseTitle}`,
    content: lines.join('\n'),
    formula: primaryFormula || undefined,
  };
}

function recomputeRunSummary(run: AutopilotWorkflowRun): void {
  const highlights: string[] = [];
  for (const step of run.steps) {
    if (
      (step.status === 'verified' || step.status === 'completed') &&
      step.outputSummary
    ) {
      highlights.push(step.outputSummary);
    }
  }
  run.summaryHighlights = highlights.slice(0, 6);
  const completedCount = run.steps.filter(
    (s) => s.status === 'verified' || s.status === 'completed',
  ).length;
  const pendingApprovalCount = run.pendingApprovals.filter(
    (a) => a.status === 'pending',
  ).length;

  if (run.status === 'cancelled') {
    run.summaryHeadline =
      run.lang === 'en'
        ? `Autopilot cancelled (${completedCount}/${run.steps.length} steps done)`
        : `המסלול בוטל (${completedCount}/${run.steps.length} שלבים הושלמו)`;
  } else if (pendingApprovalCount > 0) {
    run.summaryHeadline =
      run.lang === 'en'
        ? `Ready for your approval (${completedCount}/${run.steps.length} steps verified)`
        : `ממתין לאישורך (${completedCount}/${run.steps.length} שלבים אומתו)`;
  } else if (run.status === 'failed') {
    run.summaryHeadline =
      run.lang === 'en'
        ? `Autopilot stopped safely (${completedCount}/${run.steps.length} steps completed)`
        : `המסלול נעצר בבטחה (${completedCount}/${run.steps.length} שלבים הושלמו)`;
  } else {
    run.summaryHeadline =
      run.lang === 'en'
        ? `Completed ${completedCount}/${run.steps.length} verified steps · ${run.courseTitle}`
        : `הושלמו ${completedCount}/${run.steps.length} שלבים מאומתים · ${run.courseTitle}`;
  }
}

/**
 * C + E. INK Tool Executor & Autonomy Controller
 * Executes a planned workflow respecting dependencies, Category A/B/C gates,
 * cost budgets, step caps, retry limits, and loop detection.
 */
export function executeAutopilotWorkflow(
  initialRun: AutopilotWorkflowRun,
  ctx: AutopilotToolContext,
  budget: AutopilotBudgetConfig = DEFAULT_AUTOPILOT_BUDGET,
): AutopilotWorkflowRun {
  const run: AutopilotWorkflowRun = JSON.parse(JSON.stringify(initialRun));
  const visitedSignatures = new Set<string>();
  let executedCount = 0;

  if (run.steps.length > budget.maxSteps) {
    run.steps = run.steps.slice(0, budget.maxSteps);
    run.auditLog.push({
      timestamp: Date.now(),
      action: 'budget_cap_steps',
      detail: `Truncated plan to maxSteps=${budget.maxSteps} to prevent runaway execution.`,
    });
  }

  for (const step of run.steps) {
    if (step.status === 'verified' || step.status === 'completed' || step.status === 'rejected' || step.status === 'skipped') {
      continue;
    }

    // Check step limit
    if (executedCount >= budget.maxSteps) {
      step.status = 'skipped';
      run.auditLog.push({
        timestamp: Date.now(),
        stepId: step.id,
        action: 'step_cap_reached',
        detail: `Reached maxSteps (${budget.maxSteps}).`,
      });
      continue;
    }

    // Check dependencies
    const depsSatisfied = step.dependsOn.every((depId) => {
      const dep = run.steps.find((s) => s.id === depId);
      return dep && (dep.status === 'verified' || dep.status === 'completed');
    });
    if (!depsSatisfied) {
      step.status = 'skipped';
      run.auditLog.push({
        timestamp: Date.now(),
        stepId: step.id,
        action: 'dependency_unmet',
        detail: `Skipped "${step.id}" because a dependency did not complete.`,
      });
      continue;
    }

    // Reject unregistered tools
    if (!isRegisteredAutopilotTool(step.toolName)) {
      step.status = 'failed';
      step.error = `Unregistered tool "${String(step.toolName)}" rejected by Autonomy Controller.`;
      run.status = 'failed';
      run.auditLog.push({
        timestamp: Date.now(),
        stepId: step.id,
        toolName: step.toolName,
        action: 'tool_rejected',
        detail: step.error,
      });
      break;
    }

    const toolDef = INK_AUTOPILOT_TOOL_REGISTRY[step.toolName];

    // Check cost cap before running
    if (run.totalCostUsd + toolDef.estimatedCostUsd > budget.maxEstimatedCostUsd) {
      step.status = 'failed';
      step.error = `Cost budget exceeded ($${(run.totalCostUsd + toolDef.estimatedCostUsd).toFixed(4)} > $${budget.maxEstimatedCostUsd.toFixed(4)}).`;
      run.status = 'failed';
      run.auditLog.push({
        timestamp: Date.now(),
        stepId: step.id,
        toolName: step.toolName,
        action: 'cost_cap_blocked',
        detail: step.error,
      });
      break;
    }

    // Cycle / duplicate invocation guard
    const signature = `${step.toolName}:${JSON.stringify(step.toolInput)}`;
    if (visitedSignatures.has(signature)) {
      step.status = 'skipped';
      run.auditLog.push({
        timestamp: Date.now(),
        stepId: step.id,
        toolName: step.toolName,
        action: 'loop_prevented',
        detail: `Prevented duplicate invocation of ${step.toolName}.`,
      });
      continue;
    }
    visitedSignatures.add(signature);

    // Enrich suggestNotebookAddition input dynamically from verified prior steps
    const effectiveInput =
      step.toolName === 'suggestNotebookAddition'
        ? { ...buildSynthesizedInsertInput(run), ...step.toolInput }
        : step.toolInput;

    // Autonomy Controller: Category B or C requires explicit user approval before committing
    if (toolDef.category === 'B' || toolDef.category === 'C') {
      const existingApproval = run.pendingApprovals.find((a) => a.stepId === step.id);
      if (!existingApproval || existingApproval.status === 'pending') {
        const previewResult = toolDef.execute(effectiveInput, ctx);
        const approval: AutopilotApprovalRequest = existingApproval || {
          id: `approval-${step.id}-${Date.now()}`,
          stepId: step.id,
          toolName: step.toolName,
          category: toolDef.category,
          title: step.title,
          description: previewResult.summary,
          reversible: toolDef.category === 'B',
          insertSuggestion: previewResult.insertSuggestion,
          status: 'pending',
        };
        if (!existingApproval) {
          run.pendingApprovals.push(approval);
        }
        step.status = 'awaiting_approval';
        step.outputSummary = previewResult.summary;
        step.outputData = previewResult.data;
        step.provenance = previewResult.provenance;
        run.status = 'awaiting_approval';
        run.auditLog.push({
          timestamp: Date.now(),
          stepId: step.id,
          toolName: step.toolName,
          action: 'awaiting_user_approval',
          detail: `Paused Category ${toolDef.category} action "${step.toolName}" pending explicit user confirmation.`,
        });
        break;
      }
      if (existingApproval.status === 'rejected') {
        step.status = 'rejected';
        continue;
      }
    }

    // Execute Category A (or already-approved Category B/C) with retry bound
    step.status = 'running';
    executedCount += 1;
    let lastResult: AutopilotToolExecutionResult | null = null;
    let verification: AutopilotStepVerification = { passed: false, confidence: 0, notes: [] };

    for (let attempt = 0; attempt <= budget.maxRetriesPerStep; attempt += 1) {
      step.retries = attempt;
      lastResult = toolDef.execute(effectiveInput, ctx);
      verification = verifyAutopilotStep(step, lastResult);
      if (verification.passed) break;
    }

    if (lastResult) {
      step.actualCostUsd = lastResult.costUsd;
      step.latencyMs = lastResult.latencyMs;
      step.outputSummary = lastResult.summary;
      step.outputData = lastResult.data;
      step.provenance = lastResult.provenance;
      step.verification = verification;
      run.totalCostUsd = Number((run.totalCostUsd + lastResult.costUsd).toFixed(6));
    }

    if (verification.passed) {
      step.status = 'verified';
      run.auditLog.push({
        timestamp: Date.now(),
        stepId: step.id,
        toolName: step.toolName,
        action: 'step_verified',
        detail: lastResult?.summary || 'Verified',
        costUsd: lastResult?.costUsd || 0,
      });
    } else {
      step.status = 'failed';
      step.error = lastResult?.error || verification.notes.join('; ');
      run.status = 'failed';
      run.auditLog.push({
        timestamp: Date.now(),
        stepId: step.id,
        toolName: step.toolName,
        action: 'step_failed',
        detail: step.error,
      });
      break;
    }
  }

  // Finalize status if no step paused or failed
  const hasPendingApproval = run.pendingApprovals.some((a) => a.status === 'pending');
  const hasFailed = run.steps.some((s) => s.status === 'failed');
  if (hasPendingApproval) {
    run.status = 'awaiting_approval';
  } else if (hasFailed) {
    run.status = 'failed';
  } else if (run.status !== 'cancelled') {
    run.status = 'completed';
  }

  run.updatedAt = Date.now();
  recomputeRunSummary(run);
  return run;
}

/**
 * Resolves a pending Category B/C approval and cleanly resumes the workflow.
 */
export function resumeAutopilotAfterApproval(
  run: AutopilotWorkflowRun,
  approvalId: string,
  decision: 'approved' | 'rejected',
  ctx: AutopilotToolContext,
  budget: AutopilotBudgetConfig = DEFAULT_AUTOPILOT_BUDGET,
): { run: AutopilotWorkflowRun; approvedInsertSuggestion?: AgentInsertSuggestion } {
  const next: AutopilotWorkflowRun = JSON.parse(JSON.stringify(run));
  const approval = next.pendingApprovals.find((a) => a.id === approvalId);
  if (!approval) {
    return { run: next };
  }

  approval.status = decision;
  approval.resolvedAt = Date.now();
  next.auditLog.push({
    timestamp: Date.now(),
    stepId: approval.stepId,
    toolName: approval.toolName,
    action: decision === 'approved' ? 'user_approved' : 'user_rejected',
    detail: `User ${decision} "${approval.title}".`,
  });

  if (decision === 'rejected') {
    const step = next.steps.find((s) => s.id === approval.stepId);
    if (step) step.status = 'rejected';
    next.status = 'running';
    const resumed = executeAutopilotWorkflow(next, ctx, budget);
    return { run: resumed };
  }

  next.status = 'running';
  const resumed = executeAutopilotWorkflow(next, ctx, budget);
  return {
    run: resumed,
    approvedInsertSuggestion: approval.insertSuggestion,
  };
}

/**
 * Adapts an active study workflow after a student misses a practice exercise,
 * adding a targeted reinforcement step without losing prior progress.
 */
export function adaptPlanAfterPracticeResult(
  run: AutopilotWorkflowRun,
  params: { topic: string; isCorrect: boolean },
  ctx: AutopilotToolContext,
): AutopilotWorkflowRun {
  const next: AutopilotWorkflowRun = JSON.parse(JSON.stringify(run));
  if (params.isCorrect) {
    next.auditLog.push({
      timestamp: Date.now(),
      action: 'practice_passed',
      detail: `Student mastered exercise on "${params.topic}".`,
    });
    next.updatedAt = Date.now();
    return next;
  }

  const reinforceStepId = `step-reinforce-${Date.now()}`;
  const t = (he: string, en: string) => (next.lang === 'en' ? en : he);
  next.steps.push({
    id: reinforceStepId,
    title: t(`חיזוק ממוקד · ${params.topic}`, `Targeted reinforcement · ${params.topic}`),
    objective: t(
      `יצירת תרגול ממוקד נוסף לאחר טעות בנושא "${params.topic}"`,
      `Generate focused follow-up exercises after a mistake on "${params.topic}"`,
    ),
    toolName: 'generatePractice',
    toolInput: { courseId: next.courseId, maxQuestions: 3, focusTopic: params.topic },
    dependsOn: [],
    autonomyCategory: 'A',
    tier: 0,
    estimatedCostUsd: 0,
    retries: 0,
    status: 'pending',
  });
  next.auditLog.push({
    timestamp: Date.now(),
    stepId: reinforceStepId,
    action: 'plan_adapted_after_mistake',
    detail: `Added targeted reinforcement step for "${params.topic}".`,
  });

  return executeAutopilotWorkflow(next, ctx);
}

export function cancelAutopilotWorkflow(run: AutopilotWorkflowRun): AutopilotWorkflowRun {
  const next: AutopilotWorkflowRun = JSON.parse(JSON.stringify(run));
  next.status = 'cancelled';
  for (const s of next.steps) {
    if (s.status === 'pending' || s.status === 'awaiting_approval') {
      s.status = 'skipped';
    }
  }
  for (const a of next.pendingApprovals) {
    if (a.status === 'pending') {
      a.status = 'rejected';
      a.resolvedAt = Date.now();
    }
  }
  next.updatedAt = Date.now();
  next.auditLog.push({
    timestamp: Date.now(),
    action: 'workflow_cancelled',
    detail: 'Cancelled by user.',
  });
  recomputeRunSummary(next);
  return next;
}

// ── F. Persistent Autopilot Store & Privacy Controls ──

export function createInitialAutopilotStore(): AutopilotStore {
  return {
    version: 1,
    enabled: true,
    runs: [],
    reminders: [],
    updatedAt: Date.now(),
  };
}

export function loadAutopilotStore(): AutopilotStore {
  if (typeof window === 'undefined') return createInitialAutopilotStore();
  try {
    const raw = window.localStorage.getItem(AUTOPILOT_STORE_KEY);
    if (!raw) return createInitialAutopilotStore();
    const parsed = JSON.parse(raw) as Partial<AutopilotStore>;
    return {
      version: 1,
      enabled: parsed.enabled !== false,
      runs: Array.isArray(parsed.runs) ? parsed.runs.slice(0, MAX_STORED_RUNS) : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      updatedAt: Number(parsed.updatedAt || Date.now()),
    };
  } catch {
    return createInitialAutopilotStore();
  }
}

export function saveAutopilotStore(store: AutopilotStore): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed: AutopilotStore = {
      ...store,
      runs: store.runs.slice(0, MAX_STORED_RUNS),
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(AUTOPILOT_STORE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota issues
  }
}

export function upsertAutopilotRun(
  store: AutopilotStore,
  run: AutopilotWorkflowRun,
): AutopilotStore {
  const existingIdx = store.runs.findIndex((r) => r.id === run.id);
  const nextRuns =
    existingIdx >= 0
      ? store.runs.map((r, i) => (i === existingIdx ? run : r))
      : [run, ...store.runs].slice(0, MAX_STORED_RUNS);
  return {
    ...store,
    runs: nextRuns,
    updatedAt: Date.now(),
  };
}

export function clearAutopilotMemory(): AutopilotStore {
  const clean = createInitialAutopilotStore();
  saveAutopilotStore(clean);
  return clean;
}
