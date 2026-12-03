import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INK_LM_FOUNDATION_CANDIDATES,
  SELECTED_INK_LM_FOUNDATION_CHOICE,
  buildInkLm200EvalSuite,
  evaluateCommercialViabilityGate,
  evaluateOpenAiCompatibleCandidate,
  gradeInkLmEvaluationResponse,
  hasForeignScriptBleedInHebrew,
  runTier0DeterministicBaselineOn200Suite,
} from '../src/engine/inkLmEvalHarness';
import {
  DEFAULT_USER_AI_CONFIG,
  buildRoutedDirectProviderChain,
  resolveRoutedDirectProvider,
  type UserAiProviderConfig,
} from '../src/engine/userAiProviders';
import {
  DEFAULT_DATASET_CONSENT,
  buildPrivacySafeInkLmDataset,
  containsResidualPii,
  type RawAcademicTrainingExample,
} from '../src/engine/inkLmDatasetExporter';

test('Phase A: buildInkLm200EvalSuite provides exactly 200 disjoint Core/Held-Out bilingual academic tasks across all 6 categories', () => {
  const suite = buildInkLm200EvalSuite();
  assert.equal(suite.length, 200);

  const uniqueIds = new Set(suite.map((t) => t.id));
  assert.equal(uniqueIds.size, 200);

  const coreCount = suite.filter((t) => t.split === 'core').length;
  const heldOutCount = suite.filter((t) => t.split === 'held-out').length;
  assert.equal(coreCount, 140);
  assert.equal(heldOutCount, 60);

  // All 5 required foundation model families are represented
  const families = new Set(INK_LM_FOUNDATION_CANDIDATES.map((c) => c.family));
  assert.equal(families.has('qwen'), true);
  assert.equal(families.has('gemma'), true);
  assert.equal(families.has('deepseek'), true);
  assert.equal(families.has('llama'), true);
  assert.equal(families.has('mistral'), true);
});

test('Phase A: gradeInkLmEvaluationResponse detects foreign script bleed, JSON schema compliance, and forbidden misconceptions', () => {
  assert.equal(hasForeignScriptBleedInHebrew('הנגזרת של sin(x) היא cos(x)'), false);
  assert.equal(hasForeignScriptBleedInHebrew('הנגזרת היא cos(x) 因为 זה נכון'), true);

  const ragTask = buildInkLm200EvalSuite().find((t) => t.category === 'grounded-rag-json')!;
  const goodJson = JSON.stringify({
    headline: 'קבוע הזמן במעגל RC',
    formula: 'τ = R * C',
    explanation: 'על בסיס [src-rc], קבוע הזמן שווה למכפלת R ב-C.',
    citations: [{ sourceId: 'src-rc' }],
  });
  const goodGrade = gradeInkLmEvaluationResponse(ragTask, goodJson);
  assert.equal(goodGrade.passed, true);
  assert.equal(goodGrade.jsonValid, true);
  assert.equal(goodGrade.hebrewClean, true);

  const badBleedGrade = gradeInkLmEvaluationResponse(ragTask, `${goodJson} 测试`);
  assert.equal(badBleedGrade.passed, false);
  assert.equal(badBleedGrade.hebrewClean, false);
});

test('Phase A: Tier 0 deterministic baseline achieves 100% on math-stem, proof-vs-numeric, and error-skeptical-gate at $0.00 cost', () => {
  const report = runTier0DeterministicBaselineOn200Suite();
  assert.equal(report.totalTasks, 200);
  assert.equal(report.estWeightedCostPerQueryUsd, 0);
  assert.equal(report.byCategoryPct['math-stem'], 100);
  assert.equal(report.byCategoryPct['proof-vs-numeric'], 100);
  assert.equal(report.byCategoryPct['error-skeptical-gate'], 100);
  // Tier 0 alone intentionally does not cover open-ended RAG/fluency/noisy-OCR (proving why INK-LM is needed)
  assert.equal(report.meetsCommercialViabilityGate, false);
});

test('Phase A: Cloud-Agnostic OpenAI-compatible evaluation runner grades responses and computes viability gate', async () => {
  const candidate = INK_LM_FOUNDATION_CANDIDATES[0];
  const mockFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: 'תוצאה מאומתת בעברית: 9, 10, 159.15, 2, 1, 5, 20, 40, 50, 41.81, 19.47, 18, 3, 15',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const report = await evaluateOpenAiCompatibleCandidate({
    candidate,
    baseUrl: 'http://localhost:8000/v1',
    maxTasks: 10,
    fetchImpl: mockFetch,
  });

  assert.equal(report.totalTasks, 10);
  assert.equal(report.passedTasks, 10);
  assert.equal(report.overallAccuracyPct, 100);
  assert.equal(report.estWeightedCostPerQueryUsd < 0.0012, true);

  const gateFail = evaluateCommercialViabilityGate({
    overallAccuracyPct: 88,
    hebrewFluencyPct: 95,
    proofAndSkepticalPct: 99,
    estWeightedCostPerQueryUsd: 0.0005,
    avgLatencyMs: 900,
  });
  assert.equal(gateFail.passed, false);
});

test('Phase B: buildPrivacySafeInkLmDataset enforces explicit opt-in consent, scrubs PII, blocks false math claims, and isolates Handwriting DNA', () => {
  const sampleExamples: RawAcademicTrainingExample[] = [
    // 1. Valid public open-license STEM example with PII that must be scrubbed + DPO pair
    {
      id: 'ex-1',
      domain: 'math',
      language: 'he',
      license: 'Apache-2.0',
      sourceOrigin: 'public-open-license',
      userPrompt: 'שלום, המייל שלי dana@campus.ac.il והטלפון 054-1234567. מה הנגזרת של sin(x)?',
      assistantAnswer: 'הנגזרת של sin(x) היא cos(x). בדיקת שפיות ב-x=0: השיפוע הוא +1.',
      rejectedAnswer: 'הנגזרת של sin(x) היא -cos(x).',
    },
    // 2. Private user opt-in example (MUST be blocked when default consent is false!)
    {
      id: 'ex-2',
      domain: 'physics',
      language: 'he',
      license: 'KetavLi-OptIn-Anonymized',
      sourceOrigin: 'user-opt-in',
      userPrompt: 'הסבר חוק סנל מהמחברת שלי (ת.ז 312456789)',
      assistantAnswer: 'חוק סנל קובע n1 * sin(θ1) = n2 * sin(θ2).',
    },
    // 3. False mathematical claim in chosen answer (MUST be rejected by Skeptical Gate!)
    {
      id: 'ex-3',
      domain: 'math',
      language: 'he',
      license: 'KetavLi-Synthetic-Verified',
      sourceOrigin: 'synthetic-verified',
      userPrompt: 'מה הנגזרת של sin(x)?',
      assistantAnswer: 'הנגזרת של sin(x) היא -cos(x).',
    },
    // 4. Raw Handwriting DNA strokes attached (MUST be blocked to protect Handwriting DNA!)
    {
      id: 'ex-4',
      domain: 'handwriting-recovery',
      language: 'he',
      license: 'KetavLi-OptIn-Anonymized',
      sourceOrigin: 'user-opt-in',
      userPrompt: 'חוק סנל',
      assistantAnswer: 'חוק סנל',
      rawStrokes: [[{ x: 10, y: 20, p: 0.7 }]],
    },
  ];

  // Run 1: Default consent (optInAcademicDatasetConsent === false)
  const resNoConsent = buildPrivacySafeInkLmDataset(sampleExamples, DEFAULT_DATASET_CONSENT);
  assert.equal(resNoConsent.exportedSftCount, 1);
  assert.equal(resNoConsent.exportedDpoCount, 1);
  assert.equal(resNoConsent.blockedForMissingConsent, 1);
  assert.equal(resNoConsent.blockedForMathMisconception, 1);
  assert.equal(resNoConsent.blockedForForbiddenRawDNA, 1);
  assert.equal(resNoConsent.piiScrubbedCount, 1);
  assert.equal(containsResidualPii(resNoConsent.sftJsonl), false);
  assert.equal(resNoConsent.sftJsonl.includes('dana@campus.ac.il'), false);
  assert.equal(resNoConsent.sftJsonl.includes('054-1234567'), false);

  // Run 2: Explicit opt-in consent granted — user example is exported ONLY after PII scrubbing, while raw DNA & false math stay blocked
  const resWithConsent = buildPrivacySafeInkLmDataset(sampleExamples, {
    optInAcademicDatasetConsent: true,
    consentVersion: 'v1.0',
    grantedAtIso: new Date().toISOString(),
  });
  assert.equal(resWithConsent.exportedSftCount, 2);
  assert.equal(resWithConsent.blockedForMissingConsent, 0);
  assert.equal(resWithConsent.blockedForMathMisconception, 1);
  assert.equal(resWithConsent.blockedForForbiddenRawDNA, 1);
  assert.equal(containsResidualPii(resWithConsent.sftJsonl), false);
  assert.equal(resWithConsent.sftJsonl.includes('312456789'), false);
});

test('INK-LM locked choice selects Candidate #1 (Qwen3-14B + Qwen2.5-VL-7B, Apache-2.0, Cloud-Agnostic)', () => {
  assert.equal(SELECTED_INK_LM_FOUNDATION_CHOICE.coreTextStemModelId, 'Qwen/Qwen3-14B');
  assert.equal(SELECTED_INK_LM_FOUNDATION_CHOICE.visionHandwritingModelId, 'Qwen/Qwen2.5-VL-7B-Instruct');
  assert.equal(SELECTED_INK_LM_FOUNDATION_CHOICE.license, 'Apache-2.0');
  assert.equal(SELECTED_INK_LM_FOUNDATION_CHOICE.deploymentMode, 'cloud-agnostic-vllm');
});

test('Smart Multi-Model Hopping dynamically switches models for STEM/proof, Vision, fast summaries, and builds failover chain', () => {
  const groqOnlyCfg: UserAiProviderConfig = {
    ...DEFAULT_USER_AI_CONFIG,
    activeProvider: 'groq',
    smartRoutingEnabled: true,
    groq: { apiKey: 'gsk_free_key_123456', model: 'llama-3.3-70b-versatile' },
  };

  // 1. Formal proof / STEM question hops to Qwen3-32B
  const proofHop = resolveRoutedDirectProvider(groqOnlyCfg, {
    actionType: 'explain',
    hasImage: false,
    message: 'הוכח כי לכל x מתקיים sin(x)^2 + cos(x)^2 = 1',
  });
  assert.equal(proofHop?.provider, 'groq');
  assert.equal(proofHop?.model, 'qwen/qwen3-32b');

  // 2. Handwriting / Lasso image hops to Llama 4 Scout Vision
  const visionHop = resolveRoutedDirectProvider(groqOnlyCfg, {
    actionType: 'chat',
    hasImage: true,
    message: 'פענח את כתב היד',
  });
  assert.equal(visionHop?.provider, 'groq');
  assert.equal(visionHop?.model, 'meta-llama/llama-4-scout-17b-16e-instruct');

  // 3. Fast summary hops to Llama 3.1 8B Instant
  const summaryHop = resolveRoutedDirectProvider(groqOnlyCfg, {
    actionType: 'summarize',
    hasImage: false,
    message: 'סכם את הדף בקצרה',
  });
  assert.equal(summaryHop?.provider, 'groq');
  assert.equal(summaryHop?.model, 'llama-3.1-8b-instant');

  // 4. Failover chain provides 3 distinct models for automatic hop on 429/timeout
  const chain = buildRoutedDirectProviderChain(groqOnlyCfg, {
    actionType: 'explain',
    hasImage: false,
    message: 'הוכח כי לכל x מתקיים sin(x)^2 + cos(x)^2 = 1',
  });
  assert.equal(chain.length >= 3, true);
  assert.equal(chain[0].model, 'qwen/qwen3-32b');
  assert.equal(new Set(chain.map((c) => `${c.provider}::${c.model}`)).size, chain.length);
});
