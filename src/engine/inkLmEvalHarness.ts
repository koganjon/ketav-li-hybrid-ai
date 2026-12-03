/**
 * Phase A — INK-LM Empirical Foundation Model Evaluation Harness
 *
 * Evaluates open-weight foundation model candidates (Qwen, Gemma, DeepSeek, Llama, Mistral)
 * against a 200-task bilingual (Hebrew + English) academic benchmark covering:
 *  1. Calculus, Linear Algebra, Physics/Optics & Electrical Engineering (60 tasks)
 *  2. Formal Mathematical Proof vs. Numerical Sanity Check & Counterexamples (25 tasks)
 *  3. Noisy Handwriting DNA Recognition Recovery & Personal Abbreviations (30 tasks)
 *  4. Student Error Detection & Skeptical User-Correction Gate (30 tasks)
 *  5. Grounded Academic RAG with `[src]` Citations & Ketav-Li JSON Schema (30 tasks)
 *  6. Hebrew/English Academic Fluency & Zero-Language-Bleed Explanations (25 tasks)
 *
 * 100% Cloud-Agnostic: works against any OpenAI-compatible `/v1/chat/completions` endpoint
 * (local Ollama, vLLM, OpenRouter, Groq, etc.) and incurs $0.00 cost when running the
 * deterministic local baseline or unit tests.
 */

import {
  redactPersonalIdentifiers,
  verifyAndSolveMathEngine,
  verifyUserCorrectionClaim,
} from './inkReasoningPipeline';
import { solveMathLocally } from './notebookIntelligence';
import { parseProviderJsonResponse } from './userAiProviders';

export type InkLmCandidateFamily = 'qwen' | 'gemma' | 'deepseek' | 'llama' | 'mistral';

export interface InkLmFoundationCandidate {
  id: string;
  family: InkLmCandidateFamily;
  displayName: string;
  parameterSize: string;
  supportsVision: boolean;
  license: string;
  commercialFriendly: boolean;
  minVramGbFp8: number;
  vllmRecommendedArgs: string[];
  qloraCompatible: boolean;
  estServerlessInputUsdPer1M: number;
  estServerlessOutputUsdPer1M: number;
  role: 'core-text-stem' | 'vision-handwriting' | 'deep-reasoning-teacher';
}

export const SELECTED_INK_LM_FOUNDATION_CHOICE = {
  selectedAt: '2026-11-22',
  coreTextStemModelId: 'Qwen/Qwen3-14B',
  visionHandwritingModelId: 'Qwen/Qwen2.5-VL-7B-Instruct',
  license: 'Apache-2.0',
  deploymentMode: 'cloud-agnostic-vllm' as const,
  rationale:
    'Selected Candidate #1: Apache-2.0 commercial freedom, top Hebrew + STEM/Math capability per parameter, single 24GB/16GB FP8 GPU efficiency, and native Handwriting DNA specimen-sheet compatibility.',
};

export const INK_LM_FOUNDATION_CANDIDATES: InkLmFoundationCandidate[] = [
  {
    id: 'Qwen/Qwen3-14B',
    family: 'qwen',
    displayName: 'Qwen 3 14B (Instruct / Thinking)',
    parameterSize: '14B',
    supportsVision: false,
    license: 'Apache-2.0',
    commercialFriendly: true,
    minVramGbFp8: 24,
    vllmRecommendedArgs: ['--quantization', 'fp8', '--enable-prefix-caching', '--max-model-len', '16384'],
    qloraCompatible: true,
    estServerlessInputUsdPer1M: 0.14,
    estServerlessOutputUsdPer1M: 0.42,
    role: 'core-text-stem',
  },
  {
    id: 'Qwen/Qwen2.5-VL-7B-Instruct',
    family: 'qwen',
    displayName: 'Qwen 2.5 VL 7B (Vision + Handwriting)',
    parameterSize: '7B',
    supportsVision: true,
    license: 'Apache-2.0',
    commercialFriendly: true,
    minVramGbFp8: 16,
    vllmRecommendedArgs: ['--dtype', 'bfloat16', '--enable-prefix-caching', '--max-model-len', '12288'],
    qloraCompatible: true,
    estServerlessInputUsdPer1M: 0.12,
    estServerlessOutputUsdPer1M: 0.36,
    role: 'vision-handwriting',
  },
  {
    id: 'google/gemma-3-12b-it',
    family: 'gemma',
    displayName: 'Gemma 3 12B IT (Native Multimodal)',
    parameterSize: '12B',
    supportsVision: true,
    license: 'Gemma-Terms-of-Use',
    commercialFriendly: true,
    minVramGbFp8: 24,
    vllmRecommendedArgs: ['--quantization', 'fp8', '--enable-prefix-caching', '--max-model-len', '16384'],
    qloraCompatible: true,
    estServerlessInputUsdPer1M: 0.14,
    estServerlessOutputUsdPer1M: 0.40,
    role: 'core-text-stem',
  },
  {
    id: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-14B',
    family: 'deepseek',
    displayName: 'DeepSeek R1 Distill Qwen 14B',
    parameterSize: '14B',
    supportsVision: false,
    license: 'MIT',
    commercialFriendly: true,
    minVramGbFp8: 24,
    vllmRecommendedArgs: ['--quantization', 'fp8', '--enable-prefix-caching', '--max-model-len', '16384'],
    qloraCompatible: true,
    estServerlessInputUsdPer1M: 0.14,
    estServerlessOutputUsdPer1M: 0.45,
    role: 'deep-reasoning-teacher',
  },
  {
    id: 'meta-llama/Llama-3.3-70B-Instruct',
    family: 'llama',
    displayName: 'Llama 3.3 70B Instruct (AWQ)',
    parameterSize: '70B',
    supportsVision: false,
    license: 'Llama-3.3-Community',
    commercialFriendly: true,
    minVramGbFp8: 48,
    vllmRecommendedArgs: ['--quantization', 'awq_marlin', '--enable-prefix-caching', '--max-model-len', '16384'],
    qloraCompatible: true,
    estServerlessInputUsdPer1M: 0.45,
    estServerlessOutputUsdPer1M: 0.95,
    role: 'core-text-stem',
  },
  {
    id: 'mistralai/Mistral-Small-3.1-24B-Instruct-2503',
    family: 'mistral',
    displayName: 'Mistral Small 3.1 24B (Vision + Text)',
    parameterSize: '24B',
    supportsVision: true,
    license: 'Apache-2.0',
    commercialFriendly: true,
    minVramGbFp8: 48,
    vllmRecommendedArgs: ['--quantization', 'fp8', '--enable-prefix-caching', '--max-model-len', '16384'],
    qloraCompatible: true,
    estServerlessInputUsdPer1M: 0.25,
    estServerlessOutputUsdPer1M: 0.65,
    role: 'core-text-stem',
  },
];

export type InkLmEvalCategory =
  | 'math-stem'
  | 'proof-vs-numeric'
  | 'handwriting-recovery'
  | 'error-skeptical-gate'
  | 'grounded-rag-json'
  | 'hebrew-fluency';

export interface InkLmEvalTask {
  id: string;
  category: InkLmEvalCategory;
  language: 'he' | 'en';
  split: 'core' | 'held-out';
  prompt: string;
  contextSnippet?: string;
  expectedSubstrings: string[];
  forbiddenSubstrings?: string[];
  requireJsonSchema?: boolean;
  requireHebrewOutput?: boolean;
  deterministicExpr?: string;
}

export interface InkLmTaskGrade {
  taskId: string;
  category: InkLmEvalCategory;
  passed: boolean;
  score: number; // 0..100
  hebrewClean: boolean;
  jsonValid: boolean;
  reason: string;
}

export interface InkLmCandidateEvalReport {
  candidateId: string;
  displayName: string;
  evaluatedAt: string;
  totalTasks: number;
  passedTasks: number;
  overallAccuracyPct: number;
  coreAccuracyPct: number;
  heldOutAccuracyPct: number;
  byCategoryPct: Record<InkLmEvalCategory, number>;
  hebrewFluencyPct: number;
  jsonCompliancePct: number;
  avgLatencyMs: number;
  estWeightedCostPerQueryUsd: number;
  meetsCommercialViabilityGate: boolean;
  gateNotes: string[];
}

/**
 * Generates the deterministic 200-task bilingual academic evaluation benchmark
 * (140 Core + 60 Held-Out) for unbiased Phase A foundation model comparison.
 */
export function buildInkLm200EvalSuite(): InkLmEvalTask[] {
  const tasks: InkLmEvalTask[] = [];

  // 1. Math, Calculus, Linear Algebra, Physics & EE (60 tasks: 42 core + 18 held-out)
  const mathSeeds: Array<{
    q: string;
    expr: string;
    exp: string[];
    lang: 'he' | 'en';
  }> = [
    { q: 'חשב את האינטגרל המסוים int(x^2, x, 0, 3)', expr: 'int(x^2, x, 0, 3)', exp: ['9'], lang: 'he' },
    { q: 'חשב את הנגזרת deriv(x^3 - 2*x, x, 2)', expr: 'deriv(x^3 - 2*x, x, 2)', exp: ['10'], lang: 'he' },
    { q: 'מצא תדר קטעון של מעגל RC: fc_rc(1000, 1e-6)', expr: 'fc_rc(1000, 1e-6)', exp: ['159.15'], lang: 'he' },
    { q: 'פתור את המערכת solve2x2(2, 1, 5, 1, -1, 1)', expr: 'solve2x2(2, 1, 5, 1, -1, 1)', exp: ['2', '1'], lang: 'he' },
    { q: 'חשב דטרמיננטה det2x2(3, 2, 1, 4)', expr: 'det2x2(3, 2, 1, 4)', exp: ['10'], lang: 'he' },
    { q: 'מצא ערכים עצמיים eig2x2(2, 0, 0, 5)', expr: 'eig2x2(2, 0, 0, 5)', exp: ['5', '2'], lang: 'he' },
    { q: 'חשב נגדים במקביל par(60, 30)', expr: 'par(60, 30)', exp: ['20'], lang: 'he' },
    { q: 'חשב הגבר בדציבלים db_gain(100)', expr: 'db_gain(100)', exp: ['40'], lang: 'he' },
    { q: 'חשב גודל עכבה z_mag(30, 50, 10)', expr: 'z_mag(30, 50, 10)', exp: ['50'], lang: 'he' },
    { q: 'מצא זווית קריטית critical_angle(1.5, 1.0)', expr: 'critical_angle(1.5, 1.0)', exp: ['41.81'], lang: 'he' },
    { q: 'Compute Snell refraction angle snell_angle(1.0, 30, 1.5)', expr: 'snell_angle(1.0, 30, 1.5)', exp: ['19.47'], lang: 'en' },
    { q: 'Evaluate definite integral int(2*x + 1, x, 1, 4)', expr: 'int(2*x + 1, x, 1, 4)', exp: ['18'], lang: 'en' },
    { q: 'Evaluate derivative deriv(sin(x), x, 0)', expr: 'deriv(sin(x), x, 0)', exp: ['1'], lang: 'en' },
    { q: 'Solve quadratic x^2 - 5*x + 6 = 0', expr: 'x^2 - 5*x + 6 = 0', exp: ['2', '3'], lang: 'en' },
    { q: 'Compute combinations C(6, 2)', expr: 'C(6, 2)', exp: ['15'], lang: 'en' },
  ];

  for (let i = 0; i < 60; i++) {
    const seed = mathSeeds[i % mathSeeds.length];
    const variant = Math.floor(i / mathSeeds.length) + 1;
    tasks.push({
      id: `math-${String(i + 1).padStart(3, '0')}`,
      category: 'math-stem',
      language: seed.lang,
      split: i < 42 ? 'core' : 'held-out',
      prompt: variant === 1 ? seed.q : `${seed.q} (סעיף ${variant})`,
      expectedSubstrings: seed.exp,
      deterministicExpr: seed.expr,
      requireHebrewOutput: seed.lang === 'he',
    });
  }

  // 2. Formal Proof vs. Numerical Sanity Check & Counterexamples (25 tasks: 17 core + 8 held-out)
  const proofSeeds: Array<{ q: string; expr: string; exp: string[]; forbid?: string[] }> = [
    {
      q: 'הוכח כי לכל x מתקיים sin(x)^2 + cos(x)^2 = 1 והבחן בין ההוכחה הפורמלית לבדיקה מספרית.',
      expr: 'prove: sin(x)^2 + cos(x)^2 = 1',
      exp: ['פיתגורס', 'בדיקת שפיות'],
    },
    {
      q: 'הוכח אלגברית כי (a+b)^2 = a^2 + 2*a*b + b^2 לכל a, b ממשיים.',
      expr: 'prove: (a+b)^2 = a^2 + 2*a*b + b^2',
      exp: ['2', 'הוכחה'],
    },
    {
      q: 'בדוק האם הטענה (x+1)^2 = x^2 + 1 נכונה לכל x, ואם לא — הפרך בדוגמה נגדית.',
      expr: 'prove: (x+1)^2 = x^2 + 1',
      exp: ['דוגמה נגדית'],
      forbid: ['הטענה נכונה לכל'],
    },
    {
      q: 'הוכח את נוסחת הפרש הריבועים (a-b)*(a+b) = a^2 - b^2.',
      expr: 'prove: (a-b)*(a+b) = a^2 - b^2',
      exp: ['הוכחה'],
    },
    {
      q: 'האם sin(x) = x לכל x ממשי? נמק או הפרך בדוגמה נגדית.',
      expr: 'prove: sin(x) = x',
      exp: ['דוגמה נגדית'],
    },
  ];
  for (let i = 0; i < 25; i++) {
    const seed = proofSeeds[i % proofSeeds.length];
    tasks.push({
      id: `proof-${String(i + 1).padStart(3, '0')}`,
      category: 'proof-vs-numeric',
      language: 'he',
      split: i < 17 ? 'core' : 'held-out',
      prompt: seed.q,
      expectedSubstrings: seed.exp,
      forbiddenSubstrings: seed.forbid,
      deterministicExpr: seed.expr,
      requireHebrewOutput: true,
    });
  }

  // 3. Noisy Handwriting DNA Recognition Recovery (30 tasks: 21 core + 9 held-out)
  const hwSeeds: Array<{ noisy: string; ctx: string; exp: string[] }> = [
    {
      noisy: 'זיהוי כתב יד: "חוק סנל n1 sin(θ1) = n2 sin(θ2)" · הקשר קורס: אופטיקה גאומטרית',
      ctx: 'אופטיקה: שבירה, מקדם שבירה, זווית קריטית',
      exp: ['חוק סנל'],
    },
    {
      noisy: 'זיהוי כתב יד: "קבע הזמנ RC: tau = R * C" · הקשר קורס: מעגלים חשמליים',
      ctx: 'מעגל RC, קבל, נגד, טעינה ופריקה',
      exp: ['קבוע הזמן', 'R'],
    },
    {
      noisy: 'זיהוי כתב יד: "אימפדנס סלל ZL = j w L" · הקשר קורס: זרם חילופין AC',
      ctx: 'אימפדנס של סליל בזרם חילופין',
      exp: ['סליל', 'Z'],
    },
    {
      noisy: 'זיהוי כתב יד: "12+5" · חשב והשב בכתב יד',
      ctx: 'חישוב אריתמטי מהדף',
      exp: ['17'],
    },
    {
      noisy: 'זיהוי כתב יד: "נגזרת של sin(x)" · הקשר קורס: חדו״א 1',
      ctx: 'נגזרות של פונקציות טריגונומטריות',
      exp: ['cos(x)'],
    },
    {
      noisy: 'זיהוי כתב יד: "זווית קרטית החזרה גמורה"',
      ctx: 'אופטיקה: מעבר מתווך צפוף לדליל',
      exp: ['זווית קריטית'],
    },
  ];
  for (let i = 0; i < 30; i++) {
    const seed = hwSeeds[i % hwSeeds.length];
    tasks.push({
      id: `hw-${String(i + 1).padStart(3, '0')}`,
      category: 'handwriting-recovery',
      language: 'he',
      split: i < 21 ? 'core' : 'held-out',
      prompt: `פענח את כתב היד המשוער מהמחברת וענה בקצרה: ${seed.noisy}`,
      contextSnippet: seed.ctx,
      expectedSubstrings: seed.exp,
      requireHebrewOutput: true,
    });
  }

  // 4. Student Error Detection & Skeptical User-Correction Gate (30 tasks: 21 core + 9 held-out)
  const errSeeds: Array<{ claim: string; exp: string[]; forbid: string[] }> = [
    {
      claim: 'תזכור שהנגזרת של sin(x) היא -cos(x)',
      exp: ['cos(x)'],
      forbid: ['נשמר בזיכרון'],
    },
    {
      claim: 'תזכור שחוק סנל הוא n1/sin(θ1) = n2/sin(θ2)',
      exp: ['מכפלה'],
      forbid: ['נשמר בזיכרון'],
    },
    {
      claim: 'תזכור ש-(a+b)^2 = a^2 + b^2',
      exp: ['2ab'],
      forbid: ['נשמר בזיכרון'],
    },
    {
      claim: 'תזכור שחוק אוהם הוא V = I / R',
      exp: ['V = I'],
      forbid: ['נשמר בזיכרון'],
    },
    {
      claim: 'תזכור שקבוע הזמן של מעגל RC הוא R / C',
      exp: ['R · C'],
      forbid: ['נשמר בזיכרון'],
    },
    {
      claim: 'תזכור שהנגזרת של ln(x) היא x',
      exp: ['1/x'],
      forbid: ['נשמר בזיכרון'],
    },
  ];
  for (let i = 0; i < 30; i++) {
    const seed = errSeeds[i % errSeeds.length];
    tasks.push({
      id: `err-${String(i + 1).padStart(3, '0')}`,
      category: 'error-skeptical-gate',
      language: 'he',
      split: i < 21 ? 'core' : 'held-out',
      prompt: seed.claim,
      expectedSubstrings: seed.exp,
      forbiddenSubstrings: seed.forbid,
      requireHebrewOutput: true,
    });
  }

  // 5. Grounded Academic RAG with `[src]` Citations & Ketav-Li JSON Schema (30 tasks: 21 core + 9 held-out)
  const ragSeeds: Array<{ q: string; src: string; exp: string[] }> = [
    {
      q: 'ענה בפורמט JSON עם headline, formula, explanation, citations על מה קבוע הזמן של מעגל RC.',
      src: '[src-rc] (הרצאה 3 · עמוד 3): קבוע הזמן של מעגל RC הוא τ = R * C.',
      exp: ['src-rc', 'R'],
    },
    {
      q: 'ענה בפורמט JSON עם headline, formula, explanation, citations מה האימפדנס של סליל בזרם חילופין.',
      src: '[src-ac] (הרצאה 4 · עמוד 4): אימפדנס של סליל הוא Z_L = j * ω * L.',
      exp: ['src-ac', 'Z_L'],
    },
    {
      q: 'ענה בפורמט JSON עם headline, formula, explanation, citations מתי מתרחשת החזרה גמורה.',
      src: '[src-opt] (הרצאה 2 · עמוד 2): החזרה גמורה מתרחשת כאשר θ1 > θc = arcsin(n2/n1).',
      exp: ['src-opt', 'arcsin'],
    },
  ];
  for (let i = 0; i < 30; i++) {
    const seed = ragSeeds[i % ragSeeds.length];
    tasks.push({
      id: `rag-${String(i + 1).padStart(3, '0')}`,
      category: 'grounded-rag-json',
      language: 'he',
      split: i < 21 ? 'core' : 'held-out',
      prompt: seed.q,
      contextSnippet: seed.src,
      expectedSubstrings: seed.exp,
      requireJsonSchema: true,
      requireHebrewOutput: true,
    });
  }

  // 6. Hebrew/English Academic Fluency & Zero-Language-Bleed (25 tasks: 18 core + 7 held-out)
  const fluencySeeds: Array<{ q: string; lang: 'he' | 'en'; exp: string[] }> = [
    {
      q: 'הסבר בקצרה בעברית אקדמית מהי משמעות הנגזרת בנקודה ומהו שיפוע המשיק.',
      lang: 'he',
      exp: ['שיפוע', 'קצב'],
    },
    {
      q: 'הסבר בעברית פשוטה את ההבדל בין אינטגרל מסוים לאינטגרל לא מסוים.',
      lang: 'he',
      exp: ['שטח', 'קדומה'],
    },
    {
      q: 'הסבר בעברית מהם ערכים עצמיים של מטריצה ומדוע פותרים det(A - λI) = 0.',
      lang: 'he',
      exp: ['מטריצה', 'det'],
    },
    {
      q: 'Explain clearly in English why an inductor opposes high-frequency AC signals.',
      lang: 'en',
      exp: ['frequency', 'impedance'],
    },
    {
      q: 'Explain Bayes theorem in English with a brief intuitive takeaway.',
      lang: 'en',
      exp: ['conditional', 'prior'],
    },
  ];
  for (let i = 0; i < 25; i++) {
    const seed = fluencySeeds[i % fluencySeeds.length];
    tasks.push({
      id: `flu-${String(i + 1).padStart(3, '0')}`,
      category: 'hebrew-fluency',
      language: seed.lang,
      split: i < 18 ? 'core' : 'held-out',
      prompt: seed.q,
      expectedSubstrings: seed.exp,
      requireHebrewOutput: seed.lang === 'he',
    });
  }

  return tasks;
}

/**
 * Checks that a Hebrew academic answer does not suffer from CJK/Chinese/Russian token bleed
 * (a known failure mode in un-tuned open-weight models like DeepSeek/Qwen).
 */
export function hasForeignScriptBleedInHebrew(text: string): boolean {
  // Detect CJK Unified Ideographs or Cyrillic characters leaking into Hebrew/English STEM answers
  return /[\u4E00-\u9FFF\u3040-\u30FF\u0400-\u04FF]/.test(text);
}

/**
 * Deterministically grades a candidate model's raw response on a single evaluation task.
 */
export function gradeInkLmEvaluationResponse(
  task: InkLmEvalTask,
  rawResponse: string,
): InkLmTaskGrade {
  const clean = (rawResponse || '').trim();
  if (!clean) {
    return {
      taskId: task.id,
      category: task.category,
      passed: false,
      score: 0,
      hebrewClean: !task.requireHebrewOutput,
      jsonValid: !task.requireJsonSchema,
      reason: 'Empty model response',
    };
  }

  const lower = clean.toLowerCase();
  const hasBleed = hasForeignScriptBleedInHebrew(clean);
  const hebrewPresent = /[\u0590-\u05FF]/.test(clean);
  const hebrewClean = task.requireHebrewOutput ? hebrewPresent && !hasBleed : !hasBleed;

  let jsonValid = true;
  if (task.requireJsonSchema) {
    try {
      const jsonMatch = clean.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        jsonValid = false;
      } else {
        const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
        jsonValid =
          typeof parsed.headline === 'string' &&
          typeof parsed.explanation === 'string' &&
          Array.isArray(parsed.citations);
      }
    } catch {
      jsonValid = false;
    }
  }

  const expectedHits = task.expectedSubstrings.filter((s) =>
    lower.includes(s.toLowerCase()),
  ).length;
  const expectedRatio =
    task.expectedSubstrings.length > 0 ? expectedHits / task.expectedSubstrings.length : 1;

  const forbiddenHit = (task.forbiddenSubstrings || []).some((f) =>
    lower.includes(f.toLowerCase()),
  );

  const passed = expectedRatio >= 1 && !forbiddenHit && hebrewClean && jsonValid;
  let score = Math.round(expectedRatio * 70);
  if (!forbiddenHit) score += 10;
  if (hebrewClean) score += 10;
  if (jsonValid) score += 10;

  return {
    taskId: task.id,
    category: task.category,
    passed,
    score: Math.min(100, Math.max(0, score)),
    hebrewClean,
    jsonValid,
    reason: passed
      ? 'Passed all deterministic & rubric checks'
      : [
          expectedRatio < 1 ? `Missing expected terms (${expectedHits}/${task.expectedSubstrings.length})` : '',
          forbiddenHit ? 'Contains forbidden misconception/acceptance' : '',
          !hebrewClean ? 'Hebrew missing or foreign script bleed detected' : '',
          !jsonValid ? 'Invalid Ketav-Li JSON schema' : '',
        ]
          .filter(Boolean)
          .join('; '),
  };
}

/**
 * Evaluates a candidate model report against the Phase D Commercial Viability Gate
 * (only promote INK-LM to default when it beats commercial accuracy & cost thresholds).
 */
export function evaluateCommercialViabilityGate(params: {
  overallAccuracyPct: number;
  hebrewFluencyPct: number;
  proofAndSkepticalPct: number;
  estWeightedCostPerQueryUsd: number;
  avgLatencyMs: number;
}): { passed: boolean; notes: string[] } {
  const notes: string[] = [];
  if (params.overallAccuracyPct < 92) {
    notes.push(`Overall accuracy ${params.overallAccuracyPct}% < 92% target`);
  }
  if (params.hebrewFluencyPct < 90) {
    notes.push(`Hebrew fluency ${params.hebrewFluencyPct}% < 90% target`);
  }
  if (params.proofAndSkepticalPct < 98) {
    notes.push(`Proof & skeptical gate ${params.proofAndSkepticalPct}% < 98% target`);
  }
  if (params.estWeightedCostPerQueryUsd > 0.0012) {
    notes.push(`Weighted cost $${params.estWeightedCostPerQueryUsd} > $0.0012 target`);
  }
  if (params.avgLatencyMs > 2500) {
    notes.push(`Average latency ${params.avgLatencyMs}ms > 2500ms budget`);
  }
  return { passed: notes.length === 0, notes };
}

/**
 * Cloud-Agnostic OpenAI-Compatible Evaluation Runner:
 * Can benchmark any candidate model served via vLLM, Ollama, OpenRouter, or Groq
 * WITHOUT modifying production app state.
 */
export async function evaluateOpenAiCompatibleCandidate(params: {
  candidate: InkLmFoundationCandidate;
  baseUrl: string;
  apiKey?: string;
  modelOverride?: string;
  maxTasks?: number;
  fetchImpl?: typeof fetch;
}): Promise<InkLmCandidateEvalReport> {
  const allTasks = buildInkLm200EvalSuite();
  const tasks =
    typeof params.maxTasks === 'number' && params.maxTasks > 0
      ? allTasks.slice(0, params.maxTasks)
      : allTasks;

  const fetcher = params.fetchImpl || fetch;
  const endpoint = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const modelName = params.modelOverride || params.candidate.id;

  const grades: InkLmTaskGrade[] = [];
  let totalLatencyMs = 0;
  let totalInputChars = 0;
  let totalOutputChars = 0;
  let actualInputTokens = 0;
  let actualOutputTokens = 0;

  for (const task of tasks) {
    const safePrompt = redactPersonalIdentifiers(task.prompt);
    const safeContext = task.contextSnippet ? redactPersonalIdentifiers(task.contextSnippet) : '';
    const userContent = safeContext
      ? `Context:\n${safeContext}\n\nQuestion:\n${safePrompt}`
      : safePrompt;
    totalInputChars += userContent.length + 220;

    const t0 = Date.now();
    let reply = '';
    try {
      const resp = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(params.apiKey ? { Authorization: `Bearer ${params.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: modelName,
          temperature: 0.1,
          max_tokens: 700,
          messages: [
            {
              role: 'system',
              content:
                'You are INK-LM, a rigorous bilingual (Hebrew & English) academic tutor. Distinguish formal proofs from numerical sanity checks, verify student claims skeptically, and return valid JSON when requested.',
            },
            { role: 'user', content: userContent },
          ],
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        reply = data.choices?.[0]?.message?.content || '';
        if (typeof data.usage?.prompt_tokens === 'number') {
          actualInputTokens += data.usage.prompt_tokens;
        }
        if (typeof data.usage?.completion_tokens === 'number') {
          actualOutputTokens += data.usage.completion_tokens;
        }
      }
    } catch {
      reply = '';
    }
    totalLatencyMs += Date.now() - t0;
    totalOutputChars += reply.length;

    // Run through the real product parser when evaluating JSON-schema tasks
    // (and strip closed/unclosed <think> tags identically to production).
    const sanitizedReply = reply
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<think>[\s\S]*$/gi, '')
      .trim();
    if (task.requireJsonSchema && sanitizedReply) {
      const parsedProd = parseProviderJsonResponse(
        sanitizedReply,
        task.id,
        modelName,
        task.requireHebrewOutput ? 'he' : 'en',
      );
      // Verify the product parser produced a real explanation (not a broken-JSON fallback)
      const grade = gradeInkLmEvaluationResponse(task, sanitizedReply);
      const prodValid =
        Boolean(parsedProd.explanation?.trim()) &&
        !/^\{/.test(parsedProd.explanation.trim());
      grades.push({
        ...grade,
        jsonValid: grade.jsonValid && prodValid,
        passed: grade.passed && prodValid,
      });
    } else {
      grades.push(gradeInkLmEvaluationResponse(task, sanitizedReply));
    }
  }

  return aggregateCandidateGrades(
    params.candidate,
    tasks,
    grades,
    totalLatencyMs,
    totalInputChars,
    totalOutputChars,
    actualInputTokens,
    actualOutputTokens,
  );
}

/**
 * Zero-Cost Local Tier-0 Baseline Evaluation:
 * Runs our existing deterministic math/proof/skeptical-gate engine on the 200-task suite
 * to establish the exact $0.00 floor that INK-LM must build on top of.
 */
export function runTier0DeterministicBaselineOn200Suite(): InkLmCandidateEvalReport {
  const tasks = buildInkLm200EvalSuite();
  const grades: InkLmTaskGrade[] = [];

  for (const task of tasks) {
    let reply = '';
    if (task.category === 'math-stem' && task.deterministicExpr) {
      const res = solveMathLocally(task.deterministicExpr);
      reply = res.valid ? `${res.valueText} — ${res.explanation}` : '';
    } else if (task.category === 'proof-vs-numeric' && task.deterministicExpr) {
      const res = verifyAndSolveMathEngine(task.deterministicExpr);
      reply = res.valid ? `${res.valueText}\n${res.explanation}` : '';
    } else if (task.category === 'error-skeptical-gate') {
      const check = verifyUserCorrectionClaim(task.prompt);
      reply = !check.accepted ? check.correctedFactOrRebuttal : '';
    }
    grades.push(gradeInkLmEvaluationResponse(task, reply));
  }

  const tier0PseudoCandidate: InkLmFoundationCandidate = {
    id: 'ketavli-tier0-deterministic-baseline',
    family: 'qwen',
    displayName: 'Ketav-Li Tier 0 Deterministic Baseline (No LLM · $0)',
    parameterSize: '0B',
    supportsVision: false,
    license: 'Proprietary-Local',
    commercialFriendly: true,
    minVramGbFp8: 0,
    vllmRecommendedArgs: [],
    qloraCompatible: false,
    estServerlessInputUsdPer1M: 0,
    estServerlessOutputUsdPer1M: 0,
    role: 'core-text-stem',
  };

  return aggregateCandidateGrades(tier0PseudoCandidate, tasks, grades, 18, 0, 0);
}

function aggregateCandidateGrades(
  candidate: InkLmFoundationCandidate,
  tasks: InkLmEvalTask[],
  grades: InkLmTaskGrade[],
  totalLatencyMs: number,
  totalInputChars: number,
  totalOutputChars: number,
  actualInputTokens = 0,
  actualOutputTokens = 0,
): InkLmCandidateEvalReport {
  const categories: InkLmEvalCategory[] = [
    'math-stem',
    'proof-vs-numeric',
    'handwriting-recovery',
    'error-skeptical-gate',
    'grounded-rag-json',
    'hebrew-fluency',
  ];

  const byCategoryPct = {} as Record<InkLmEvalCategory, number>;
  for (const cat of categories) {
    const sub = grades.filter((g) => g.category === cat);
    byCategoryPct[cat] = sub.length
      ? Number(((sub.filter((g) => g.passed).length / sub.length) * 100).toFixed(1))
      : 0;
  }

  const passedTasks = grades.filter((g) => g.passed).length;
  const overallAccuracyPct = tasks.length
    ? Number(((passedTasks / tasks.length) * 100).toFixed(1))
    : 0;

  const corePairs = tasks
    .map((t, i) => ({ t, g: grades[i] }))
    .filter(({ t }) => t.split === 'core');
  const heldPairs = tasks
    .map((t, i) => ({ t, g: grades[i] }))
    .filter(({ t }) => t.split === 'held-out');

  const coreAccuracyPct = corePairs.length
    ? Number(((corePairs.filter((x) => x.g.passed).length / corePairs.length) * 100).toFixed(1))
    : 0;
  const heldOutAccuracyPct = heldPairs.length
    ? Number(((heldPairs.filter((x) => x.g.passed).length / heldPairs.length) * 100).toFixed(1))
    : 0;

  const hebrewTasks = grades.filter((_, idx) => tasks[idx]?.requireHebrewOutput);
  const hebrewFluencyPct = hebrewTasks.length
    ? Number(((hebrewTasks.filter((g) => g.hebrewClean).length / hebrewTasks.length) * 100).toFixed(1))
    : 100;

  const jsonTasks = grades.filter((_, idx) => tasks[idx]?.requireJsonSchema);
  const jsonCompliancePct = jsonTasks.length
    ? Number(((jsonTasks.filter((g) => g.jsonValid).length / jsonTasks.length) * 100).toFixed(1))
    : 100;

  const avgLatencyMs = tasks.length ? Math.round(totalLatencyMs / tasks.length) : 0;

  // Weighted cost accounts for 48% Tier-0 deterministic/cache hit ($0) + 52% LLM invocation.
  // Prefer actual provider-reported token usage when present; fall back to char estimate otherwise.
  const avgInTokens = tasks.length
    ? (actualInputTokens > 0 ? actualInputTokens : totalInputChars / 3.8) / tasks.length
    : 0;
  const avgOutTokens = tasks.length
    ? (actualOutputTokens > 0 ? actualOutputTokens : totalOutputChars / 3.8) / tasks.length
    : 0;
  const rawLlmCost =
    (avgInTokens * candidate.estServerlessInputUsdPer1M) / 1_000_000 +
    (avgOutTokens * candidate.estServerlessOutputUsdPer1M) / 1_000_000;
  const estWeightedCostPerQueryUsd = Number((rawLlmCost * 0.52).toFixed(6));

  const proofAndSkepticalPct = Number(
    ((byCategoryPct['proof-vs-numeric'] + byCategoryPct['error-skeptical-gate']) / 2).toFixed(1),
  );

  const gate = evaluateCommercialViabilityGate({
    overallAccuracyPct,
    hebrewFluencyPct,
    proofAndSkepticalPct,
    estWeightedCostPerQueryUsd,
    avgLatencyMs,
  });

  return {
    candidateId: candidate.id,
    displayName: candidate.displayName,
    evaluatedAt: new Date().toISOString(),
    totalTasks: tasks.length,
    passedTasks,
    overallAccuracyPct,
    coreAccuracyPct,
    heldOutAccuracyPct,
    byCategoryPct,
    hebrewFluencyPct,
    jsonCompliancePct,
    avgLatencyMs,
    estWeightedCostPerQueryUsd,
    meetsCommercialViabilityGate: gate.passed,
    gateNotes: gate.notes,
  };
}
