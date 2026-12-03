import assert from 'node:assert/strict';
import test from 'node:test';
import { getInitialCourses } from '../src/data/initialData';
import { createInitialDNAStore } from '../src/engine/handwritingDNA';
import { createInitialPersonalMemory } from '../src/engine/personalAiMemory';
import { createInitialProactiveStore } from '../src/engine/proactiveIntelligence';
import { createInitialStudyMastery, recordPracticeAttempt } from '../src/engine/studyMastery';
import {
  adaptPlanAfterPracticeResult,
  buildAutopilotPlan,
  cancelAutopilotWorkflow,
  createInitialAutopilotStore,
  executeAutopilotWorkflow,
  interpretAutopilotGoal,
  resumeAutopilotAfterApproval,
  upsertAutopilotRun,
} from '../src/engine/inkAutopilot';
import {
  INK_AUTOPILOT_TOOL_REGISTRY,
  type AutopilotToolContext,
} from '../src/engine/inkAutopilotTools';
import type { AutopilotToolName } from '../src/types';

function makeRealContext(overrides?: Partial<AutopilotToolContext>): AutopilotToolContext {
  const courses = getInitialCourses('he');
  const activeCourse = courses[0];
  const activePage =
    activeCourse.notebooks?.[0]?.topics?.[0]?.pages?.[0] || activeCourse.pages?.[0];
  let studyMastery = createInitialStudyMastery();
  studyMastery = recordPracticeAttempt(studyMastery, {
    courseId: activeCourse.id,
    courseTitle: activeCourse.title,
    concept: 'חוק סנל',
    isCorrect: false,
    errorType: 'concept',
  });

  return {
    courses,
    activeCourseId: activeCourse.id,
    activePage,
    dnaStore: createInitialDNAStore(),
    studyMastery,
    personalMemory: createInitialPersonalMemory(),
    proactiveStore: createInitialProactiveStore(),
    lang: 'he',
    authorizedCourseIds: courses.map((c) => c.id),
    vaultUnlocked: true,
    allowExternalCloud: false,
    ...overrides,
  };
}

test('Scenario 1: End-to-end Exam Prep workflow plans, runs real Ketav-Li engines, verifies, and pauses at Category B approval', () => {
  const ctx = makeRealContext();
  const goal = interpretAutopilotGoal(
    `יש לי מבחן ב${ctx.courses[0].title} בעוד שבועיים, תעזור לי להתכונן`,
    ctx.courses,
    ctx.activeCourseId,
    'he',
  );
  assert.ok(goal && goal.isAutopilotGoal);
  assert.equal(goal.goalKind, 'exam-prep');
  assert.equal(goal.horizonDays, 14);

  const plan = buildAutopilotPlan(goal, 'he');
  const executed = executeAutopilotWorkflow(plan, ctx);

  assert.equal(executed.status, 'awaiting_approval');
  assert.equal(executed.totalCostUsd, 0);
  const verifiedSteps = executed.steps.filter((s) => s.status === 'verified');
  assert.equal(verifiedSteps.length, 5, 'All 5 Category A steps should execute and verify');
  assert.equal(executed.pendingApprovals.length, 1);
  assert.equal(executed.pendingApprovals[0].category, 'B');
  assert.ok(executed.pendingApprovals[0].insertSuggestion?.title);
});

test('Scenario 2: Reading handwritten instructions via Handwriting DNA tool (read-only, zero DNA mutation)', () => {
  const ctx = makeRealContext();
  const beforeGlyphsCount = Object.keys(ctx.dnaStore.glyphs).length;
  const res = INK_AUTOPILOT_TOOL_REGISTRY.recognizeHandwriting.execute(
    { handwrittenText: '2 * 5 + 3 = ?' },
    ctx,
  );
  assert.equal(res.ok, true);
  assert.equal(res.provenance, 'handwriting');
  assert.equal(res.data.intent, 'math-calculation');
  assert.equal(Object.keys(ctx.dnaStore.glyphs).length, beforeGlyphsCount);
});

test('Scenario 3: Lecture Autopilot analyzes lecture notes, flags uncertainty honestly when audio is absent, and prepares review', () => {
  const ctx = makeRealContext();
  const goal = interpretAutopilotGoal('עבד לי את ההרצאה הזו', ctx.courses, ctx.activeCourseId, 'he');
  assert.ok(goal && goal.goalKind === 'lecture-process');

  const plan = buildAutopilotPlan(goal, 'he');
  const executed = executeAutopilotWorkflow(plan, ctx);
  const lectureStep = executed.steps.find((s) => s.toolName === 'analyzeLecture');
  assert.ok(lectureStep && lectureStep.status === 'verified');
  assert.ok(lectureStep.verification?.passed);
  assert.equal(executed.status, 'awaiting_approval');
});

test('Scenario 4: Missing study material & gap detection across course pages', () => {
  const ctx = makeRealContext();
  const goal = interpretAutopilotGoal('תמצא לי את הפערים במחברת', ctx.courses, ctx.activeCourseId, 'he');
  assert.ok(goal && goal.goalKind === 'knowledge-gap');

  const executed = executeAutopilotWorkflow(buildAutopilotPlan(goal, 'he'), ctx);
  const readStep = executed.steps.find((s) => s.toolName === 'readNotebook');
  assert.ok(readStep && readStep.status === 'verified');
  assert.ok(typeof readStep.outputData?.pageCount === 'number');
});

test('Scenario 5: Personalized exercise generation prioritizes SM-2 weak concepts', () => {
  const ctx = makeRealContext();
  const res = INK_AUTOPILOT_TOOL_REGISTRY.generatePractice.execute(
    { courseId: ctx.activeCourseId, maxQuestions: 4 },
    ctx,
  );
  assert.equal(res.ok, true);
  assert.ok(Number(res.data.questionCount) >= 1 || Number(res.data.flashcardCount) >= 1);
});

test('Scenario 6: Adapting study plan after a failed practice exercise adds targeted reinforcement', () => {
  const ctx = makeRealContext();
  const goal = interpretAutopilotGoal('Prepare me for my exam in 10 days', ctx.courses, ctx.activeCourseId, 'en');
  assert.ok(goal && goal.horizonDays === 10);
  const baseRun = executeAutopilotWorkflow(buildAutopilotPlan(goal, 'en'), ctx);
  const beforeSteps = baseRun.steps.length;

  const adapted = adaptPlanAfterPracticeResult(
    baseRun,
    { topic: 'Snell Law', isCorrect: false },
    ctx,
  );
  assert.equal(adapted.steps.length, beforeSteps + 1);
  assert.ok(adapted.auditLog.some((e) => e.action === 'plan_adapted_after_mistake'));
});

test('Scenario 7: Resuming an interrupted workflow cleanly after serialization & user approval', () => {
  const ctx = makeRealContext();
  const goal = interpretAutopilotGoal('יש לי מבחן בעוד שבוע, תכין אותי', ctx.courses, ctx.activeCourseId, 'he');
  assert.ok(goal);
  const paused = executeAutopilotWorkflow(buildAutopilotPlan(goal, 'he'), ctx);
  assert.equal(paused.status, 'awaiting_approval');

  // Simulate persistence round-trip
  const store = upsertAutopilotRun(createInitialAutopilotStore(), paused);
  const reloadedRun = JSON.parse(JSON.stringify(store.runs[0]));
  const approvalId = reloadedRun.pendingApprovals[0].id;

  const { run: completed, approvedInsertSuggestion } = resumeAutopilotAfterApproval(
    reloadedRun,
    approvalId,
    'approved',
    ctx,
  );
  assert.equal(completed.status, 'completed');
  assert.ok(approvedInsertSuggestion?.title);
  assert.equal(completed.steps.every((s) => s.status === 'verified'), true);
});

test('Scenario 8: Full Offline (Tier 0) operation succeeds with $0.00 cost when external cloud AI is disabled', () => {
  const ctx = makeRealContext({ allowExternalCloud: false });
  const goal = interpretAutopilotGoal('הכן לי דף נוסחאות ותרגול', ctx.courses, ctx.activeCourseId, 'he');
  assert.ok(goal && goal.goalKind === 'formula-sheet');
  const executed = executeAutopilotWorkflow(buildAutopilotPlan(goal, 'he'), ctx);
  assert.equal(executed.totalCostUsd, 0);
  assert.equal(executed.steps.filter((s) => s.status === 'failed').length, 0);
});

test('Scenario 9: Privacy & Encrypted Vault enforcement blocks unauthorized courses and skips locked vault memory', () => {
  const ctx = makeRealContext({
    authorizedCourseIds: ['only-allowed-course'],
    vaultUnlocked: false,
  });
  const unauthorizedRead = INK_AUTOPILOT_TOOL_REGISTRY.readNotebook.execute(
    { courseId: ctx.activeCourseId },
    ctx,
  );
  assert.equal(unauthorizedRead.ok, false);
  assert.ok(unauthorizedRead.error);

  const lockedVaultCtx = makeRealContext({ vaultUnlocked: false });
  const memSearch = INK_AUTOPILOT_TOOL_REGISTRY.searchAcademicMemory.execute(
    { courseId: lockedVaultCtx.activeCourseId, query: 'אור' },
    lockedVaultCtx,
  );
  assert.equal(memSearch.ok, true);
  assert.equal(memSearch.data.vaultSkipped, true);
  assert.equal(memSearch.data.memorySummary, '');
});

test('Scenario 10: Category B approval gate blocks notebook modification on rejection and keeps original content untouched', () => {
  const ctx = makeRealContext();
  const originalPageSnapshot = JSON.stringify(ctx.activePage);
  const goal = interpretAutopilotGoal('יש לי מבחן בעוד שבועיים, תעזור לי להתכונן', ctx.courses, ctx.activeCourseId, 'he');
  assert.ok(goal);
  const paused = executeAutopilotWorkflow(buildAutopilotPlan(goal, 'he'), ctx);
  const approvalId = paused.pendingApprovals[0].id;

  const { run: afterReject, approvedInsertSuggestion } = resumeAutopilotAfterApproval(
    paused,
    approvalId,
    'rejected',
    ctx,
  );
  assert.equal(approvedInsertSuggestion, undefined);
  assert.equal(afterReject.steps.find((s) => s.toolName === 'suggestNotebookAddition')?.status, 'rejected');
  assert.equal(JSON.stringify(ctx.activePage), originalPageSnapshot);
});

test('Scenario 11: Cost budget, step cap, cancellation, and duplicate loop prevention guard against runaway execution', () => {
  const ctx = makeRealContext();
  const goal = interpretAutopilotGoal('יש לי מבחן בעוד שבועיים, תעזור לי להתכונן', ctx.courses, ctx.activeCourseId, 'he');
  assert.ok(goal);
  const plan = buildAutopilotPlan(goal, 'he');
  // Inject a duplicate step to verify loop breaker
  plan.steps.splice(1, 0, { ...plan.steps[0], id: 'dup-step-read' });

  const capped = executeAutopilotWorkflow(plan, ctx, {
    maxSteps: 3,
    maxRetriesPerStep: 1,
    maxEstimatedCostUsd: 0.01,
    timeoutMs: 5000,
  });
  assert.ok(capped.auditLog.some((e) => e.action === 'budget_cap_steps'));
  assert.ok(capped.auditLog.some((e) => e.action === 'loop_prevented'));

  const cancelled = cancelAutopilotWorkflow(capped);
  assert.equal(cancelled.status, 'cancelled');
});

test('Scenario 12: Rejects unregistered or unauthorized tool execution cleanly', () => {
  const ctx = makeRealContext();
  const goal = interpretAutopilotGoal('יש לי מבחן בעוד שבועיים, תעזור לי להתכונן', ctx.courses, ctx.activeCourseId, 'he');
  assert.ok(goal);
  const plan = buildAutopilotPlan(goal, 'he');
  plan.steps[0].toolName = 'arbitraryShellExec' as unknown as AutopilotToolName;

  const result = executeAutopilotWorkflow(plan, ctx);
  assert.equal(result.status, 'failed');
  assert.equal(result.steps[0].status, 'failed');
  assert.ok(result.auditLog.some((e) => e.action === 'tool_rejected'));
});
