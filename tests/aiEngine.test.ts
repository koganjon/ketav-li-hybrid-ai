import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyAcademicQuery,
  redactPersonalIdentifiers,
  verifyAndSolveMathEngine,
  verifyUserCorrectionClaim,
} from '../src/engine/inkReasoningPipeline';
import {
  AiProviderError,
  DEFAULT_USER_AI_CONFIG,
  callDirectProviderRaw,
  computeEffectiveMaxTokens,
  loadUserAiConfig,
  parseProviderJsonResponse,
  parseStrictBoolean,
  runDirectProviderInkChat,
  runDirectPracticeCheck,
  saveUserAiConfig,
} from '../src/engine/userAiProviders';
import {
  isUserAbortedError,
  orchestrateNotebookChat,
  shouldAttachPageImage,
} from '../src/engine/inkOrchestrator';
import {
  DEFAULT_LOCAL_AI_CONFIG,
  loadLocalAiConfig,
  saveLocalAiConfig,
} from '../src/engine/localAiEngine';
import { DEFAULT_AGENT_LEARNING_PROFILE } from '../src/engine/privacyVault';
import { createInitialStudyMastery } from '../src/engine/studyMastery';
import {
  INK_LM_FOUNDATION_CANDIDATES,
  evaluateOpenAiCompatibleCandidate,
} from '../src/engine/inkLmEvalHarness';

test('AI Phase 1.1: classifyAcademicQuery classifies Hebrew intents and all 5 academic domains accurately', () => {
  assert.equal(classifyAcademicQuery('בדוק את הפתרון שלי', '', 'he').intent, 'verify-student-work');
  assert.equal(classifyAcademicQuery('סכם את הדף הזה', '', 'he').intent, 'summarize');
  assert.equal(classifyAcademicQuery('גזור את נוסחת העדשות', '', 'he').intent, 'symbolic-derivation');

  assert.equal(classifyAcademicQuery('מהי הנגזרת של הפונקציה?', '', 'he').domain, 'calculus');
  assert.equal(classifyAcademicQuery('איך מוצאים דטרמיננטה של מטריצה?', '', 'he').domain, 'linear-algebra');
  assert.equal(classifyAcademicQuery('הסבר על מעגל RC וקבל', '', 'he').domain, 'electrical-engineering');
  assert.equal(classifyAcademicQuery('הסבר על חוק סנל ושבירה', '', 'he').domain, 'physics-optics');
  assert.equal(classifyAcademicQuery('הסבר על הסתברות מותנית ובייס', '', 'he').domain, 'probability-cs');
});

test('AI Phase 1.2: verifyAndSolveMathEngine disproves false multi-var & domain claims and labels generic checks honestly', () => {
  const falseBinomial12 = verifyAndSolveMathEngine('prove: (a+b)^2 = a^2 + b^2 + 12');
  assert.equal(falseBinomial12.verificationKind, 'counterexample-disproof');

  const falseMult = verifyAndSolveMathEngine('prove: a*b = a + b + 1');
  assert.equal(falseMult.verificationKind, 'counterexample-disproof');

  const falseLnDomain = verifyAndSolveMathEngine('prove: ln(x^2) = 2*ln(x)');
  assert.equal(falseLnDomain.verificationKind, 'counterexample-disproof');

  // Generic valid equality -> numerical check passed (NOT formal proof stamp)
  const genericOk = verifyAndSolveMathEngine('prove: (x+1)^2 = x^2 + 2*x + 1');
  assert.equal(genericOk.verificationKind, 'numerical-check-passed');

  // Exact known identity -> formal proof outline
  const pythagorean = verifyAndSolveMathEngine('prove: sin(x)^2 + cos(x)^2 = 1');
  assert.equal(pythagorean.verificationKind, 'formal-proof-outline');
});

test('AI Phase 1.3: verifyUserCorrectionClaim rejects general derivative/integral/Ohm misconceptions and flags unverified claims', () => {
  assert.equal(
    verifyUserCorrectionClaim('הנגזרת של sin(t) היא -cos(t)').status,
    'rejected-misconception',
  );
  assert.equal(
    verifyUserCorrectionClaim('הנגזרת של tan(x) היא cot(x)').status,
    'rejected-misconception',
  );
  assert.equal(
    verifyUserCorrectionClaim('האינטגרל של 1/x הוא -1/x^2').status,
    'rejected-misconception',
  );
  assert.equal(
    verifyUserCorrectionClaim('חוק אוהם הוא U = I / R').status,
    'rejected-misconception',
  );

  // Unverified factual formula must NOT become 'verified-preference'
  const unverifiedFact = verifyUserCorrectionClaim('נוסחת הגרביטציה היא F = G*m1*m2/r^3');
  assert.equal(unverifiedFact.status, 'unverified');
  assert.equal(unverifiedFact.accepted, false);

  // Pure style preference still accepted
  const pref = verifyUserCorrectionClaim('תסביר לי תמיד בקצרה ובנקודות');
  assert.equal(pref.status, 'verified-preference');
  assert.equal(pref.accepted, true);
});

test('AI Phase 1.4: redactPersonalIdentifiers preserves physics constants & measurements while redacting real PII', () => {
  const physics = 'מהירות האור היא c = 299792458 m/s והמסות הן 250 50 1000 גרם';
  const scrubbedPhysics = redactPersonalIdentifiers(physics);
  assert.ok(scrubbedPhysics.includes('299792458'), 'Must preserve speed of light');
  assert.ok(scrubbedPhysics.includes('250 50 1000'), 'Must preserve space-separated mass measurements');

  const pii = 'אימייל student@uni.ac.il טלפון 052-123-4567 ת"ז 123456782';
  const scrubbedPii = redactPersonalIdentifiers(pii);
  assert.ok(scrubbedPii.includes('[REDACTED_EMAIL]'));
  assert.ok(scrubbedPii.includes('[REDACTED_PHONE]'));
  assert.ok(scrubbedPii.includes('[REDACTED_ID]'));
});

test('AI Phase 1.5: strict boolean, unclosed <think> stripping, truncated JSON guard, and citation validation', () => {
  assert.equal(parseStrictBoolean('false'), false);
  assert.equal(parseStrictBoolean('true'), true);
  assert.equal(parseStrictBoolean(false), false);
  assert.equal(parseStrictBoolean('maybe'), null);

  const unclosedThink = parseProviderJsonResponse(
    '<think>internal chain of thought that never closed',
    'כותרת',
    'test',
    'he',
  );
  assert.equal(unclosedThink.explanation.includes('<think>'), false);

  const truncatedJson = parseProviderJsonResponse('{"headline":"x","explanation":"half', 'כותרת', 'test', 'he');
  assert.equal(truncatedJson.insertSuggestion, undefined, 'Truncated JSON must not become insertSuggestion');

  const validWithFakeCitation = parseProviderJsonResponse(
    JSON.stringify({
      headline: 'תשובה',
      explanation: 'הסבר',
      citations: [
        { sourceId: 'real-src', sourceTitle: 'דף 1', excerpt: 'טקסט' },
        { sourceId: 'hallucinated-src', sourceTitle: 'מקור מומצא', excerpt: 'לא קיים' },
      ],
    }),
    'כותרת',
    'test',
    'he',
    new Set(['real-src']),
  );
  assert.equal(validWithFakeCitation.citations.length, 1);
  assert.equal(validWithFakeCitation.citations[0].sourceId, 'real-src');
});

test('AI Phase 1.6: runDirectPracticeCheck enforces strict boolean, throws on truncated JSON, guards vision, and passes Ollama baseUrl', async () => {
  const origFetch = globalThis.fetch;
  let capturedUrl = '';

  try {
    // 1. "isCorrect": "false" as string MUST return false (not true!) + passes custom Ollama baseUrl
    globalThis.fetch = (async (url: string | URL) => {
      capturedUrl = String(url);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  isCorrect: 'false',
                  headline: 'יש טעות סימן',
                  feedback: 'בדוק את סימן המינוס',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const res = await runDirectPracticeCheck({
      creds: {
        provider: 'ollama',
        apiKey: '',
        model: 'qwen2.5:7b',
        baseUrl: 'http://192.168.1.50:11434',
        displayName: 'Ollama',
      },
      topic: 'נגזרות',
      questionText: 'גזור cos(x)',
      givenText: '',
      expectedAnswer: '-sin(x)',
      studentWorkText: 'sin(x)',
      lang: 'he',
    });
    assert.equal(res.isCorrect, false, '"false" string must parse as boolean false');
    assert.ok(capturedUrl.startsWith('http://192.168.1.50:11434'), `Expected custom Ollama baseUrl, got ${capturedUrl}`);

    // 2. Truncated JSON must throw instead of returning fake isCorrect: false with empty feedback
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: '{"isCorrect": true, "feedb' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    await assert.rejects(
      () =>
        runDirectPracticeCheck({
          creds: { provider: 'ollama', apiKey: '', model: 'qwen2.5:7b', displayName: 'Ollama' },
          topic: 'נגזרות',
          questionText: 'גזור cos(x)',
          givenText: '',
          expectedAnswer: '-sin(x)',
          studentWorkText: '-sin(x)',
          lang: 'he',
        }),
      /קטועה|incomplete/i,
    );

    // 3. Vision guard: attaching an image to a non-vision model must throw instead of silently dropping the image
    await assert.rejects(
      () =>
        callDirectProviderRaw({
          provider: 'groq',
          apiKey: 'gsk_test',
          model: 'llama-3.3-70b-versatile',
          systemPrompt: 'sys',
          userPrompt: 'check image',
          imageDataUrls: ['data:image/png;base64,iVBORw0KGgo='],
          lang: 'en',
        }),
      /vision/i,
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AI Phase 1.7: Local-Only privacy gate blocks cloud calls & empty response triggers failover to next model', async () => {
  const origFetch = globalThis.fetch;
  let fetchCount = 0;

  try {
    // 1. Local-Only gate must block cloud provider BEFORE fetch
    globalThis.fetch = (async () => {
      fetchCount++;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        callDirectProviderRaw({
          provider: 'openai',
          apiKey: 'sk-test',
          model: 'gpt-4o-mini',
          systemPrompt: 'sys',
          userPrompt: 'hello',
          routingMode: 'local-only',
          lang: 'en',
        }),
      /Local-Only/i,
    );
    assert.equal(fetchCount, 0, 'Local-Only mode must never invoke fetch for cloud providers');

    // 2. Empty response from hop #1 triggers failover to hop #2
    let callIdx = 0;
    globalThis.fetch = (async () => {
      callIdx++;
      const content =
        callIdx === 1
          ? ''
          : JSON.stringify({ headline: 'הצלחה ממודל 2', explanation: 'תשובה תקינה ממודל הגיבוי' });
      return new Response(
        JSON.stringify({ choices: [{ message: { content } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const chatRes = await runDirectProviderInkChat({
      provider: 'groq',
      apiKey: 'gsk_test',
      model: 'llama-3.3-70b-versatile',
      fallbackChain: [
        { provider: 'groq', apiKey: 'gsk_test', model: 'llama-3.3-70b-versatile', displayName: 'Groq 1' },
        { provider: 'groq', apiKey: 'gsk_test', model: 'llama-3.1-8b-instant', displayName: 'Groq 2' },
      ],
      courseTitle: 'פיזיקה',
      lectureTitle: 'אופטיקה',
      message: 'הסבר חוק סנל',
      pageNotes: 'n1 sin(theta1) = n2 sin(theta2)',
      actionType: 'explain',
      aiScope: 'page',
      authorizedSources: [],
      lang: 'he',
    });

    assert.equal(callIdx, 2, 'Empty response from model #1 must fail over to model #2');
    assert.equal(chatRes.headline, 'הצלחה ממודל 2');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AI Phase 2.1: Reasoning models receive >= 4096 max_tokens and OpenAI/Groq standard models receive JSON mode', async () => {
  assert.equal(computeEffectiveMaxTokens('qwen/qwen3-32b', 1800), 4096);
  assert.equal(computeEffectiveMaxTokens('deepseek-r1-distill-llama-70b', 1800), 4096);
  assert.equal(computeEffectiveMaxTokens('o3-mini', 1800), 4096);
  assert.equal(computeEffectiveMaxTokens('llama-3.3-70b-versatile', 1800), 1800);

  const origFetch = globalThis.fetch;
  const capturedBodies: Array<Record<string, unknown>> = [];
  try {
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    await callDirectProviderRaw({
      provider: 'groq',
      apiKey: 'gsk_test',
      model: 'qwen/qwen3-32b',
      systemPrompt: 'sys',
      userPrompt: 'prove it',
      maxTokens: 1800,
      expectJson: true,
      lang: 'en',
    });

    await callDirectProviderRaw({
      provider: 'openai',
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
      systemPrompt: 'sys',
      userPrompt: 'summarize',
      maxTokens: 1800,
      expectJson: true,
      lang: 'en',
    });

    assert.equal(capturedBodies[0].max_tokens, 4096, 'Qwen3 reasoning model must bump max_tokens to 4096');
    assert.deepEqual(capturedBodies[1].response_format, { type: 'json_object' }, 'OpenAI expectJson must set response_format');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AI Phase 2.2: Structured AiProviderError preserves HTTP status and AbortSignal stops failover immediately', async () => {
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;
  try {
    // 1. 429 rate limit produces structured AiProviderError with status & retryable=true
    globalThis.fetch = (async () => {
      return new Response(JSON.stringify({ error: { message: 'rate_limit exceeded' } }), {
        status: 429,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        callDirectProviderRaw({
          provider: 'groq',
          apiKey: 'gsk_test',
          model: 'llama-3.3-70b-versatile',
          systemPrompt: 'sys',
          userPrompt: 'hi',
          lang: 'en',
        }),
      (err: unknown) => {
        assert.ok(err instanceof AiProviderError);
        assert.equal(err.status, 429);
        assert.equal(err.code, 'rate_limit');
        assert.equal(err.retryable, true);
        return true;
      },
    );

    // 2. Pre-aborted AbortSignal stops failover immediately without calling fetch
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    globalThis.fetch = (async () => {
      fetchCalls++;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        runDirectProviderInkChat({
          provider: 'groq',
          apiKey: 'gsk_test',
          model: 'llama-3.3-70b-versatile',
          fallbackChain: [
            { provider: 'groq', apiKey: 'gsk_test', model: 'llama-3.1-8b-instant', displayName: 'Fallback' },
          ],
          signal: abortCtrl.signal,
          courseTitle: 'Math',
          lectureTitle: 'Calc',
          message: 'Explain limits',
          pageNotes: '',
          actionType: 'explain',
          aiScope: 'page',
          authorizedSources: [],
          lang: 'en',
        }),
      (err: unknown) => {
        assert.equal(isUserAbortedError(err), true);
        return true;
      },
    );
    assert.equal(fetchCalls, 0, 'Aborted request must not execute fetch or fail over to fallback hops');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AI Phase 2.3: shouldAttachPageImage prevents ink strokes from hijacking text/proof routing', () => {
  // Pure math/proof text question on a page with strokes -> MUST NOT attach full page image
  assert.equal(
    shouldAttachPageImage({
      message: 'הוכח את משפט פיתגורס',
      actionType: 'chat',
      hasPageInkStrokes: true,
      hasLasso: false,
      hasAttachmentImage: false,
    }),
    false,
  );
  assert.equal(
    shouldAttachPageImage({
      message: 'Explain Snell law in detail',
      actionType: 'explain',
      hasPageInkStrokes: true,
      hasLasso: false,
      hasAttachmentImage: false,
    }),
    false,
  );

  // Explicit handwriting/check question on a page with strokes -> SHOULD attach page image
  assert.equal(
    shouldAttachPageImage({
      message: 'בדוק את הפתרון שלי בדף',
      actionType: 'chat',
      hasPageInkStrokes: true,
      hasLasso: false,
      hasAttachmentImage: false,
    }),
    true,
  );
  assert.equal(
    shouldAttachPageImage({
      message: 'Check my handwritten work',
      actionType: 'check',
      hasPageInkStrokes: true,
      hasLasso: false,
      hasAttachmentImage: false,
    }),
    true,
  );

  // Already has lasso crop -> do NOT attach redundant full page image
  assert.equal(
    shouldAttachPageImage({
      message: 'בדוק את הפתרון שלי',
      actionType: 'check',
      hasPageInkStrokes: true,
      hasLasso: true,
      hasAttachmentImage: false,
    }),
    false,
  );
});

test('AI Phase 2.4: orchestrateNotebookChat falls back to Local Engine when cloud fails and honors local-only', async () => {
  const origFetch = globalThis.fetch;
  let fetchCount = 0;
  try {
    globalThis.fetch = (async () => {
      fetchCount++;
      return new Response('Internal Server Error', { status: 500 });
    }) as typeof fetch;

    const cloudCfg = {
      ...DEFAULT_USER_AI_CONFIG,
      activeProvider: 'groq' as const,
      groq: { apiKey: 'gsk_test', model: 'llama-3.3-70b-versatile' },
    };

    // 1. Cloud fails (500) -> falls back seamlessly to local deterministic engine
    const fallbackRes = await orchestrateNotebookChat({
      userAiConfig: cloudCfg,
      localConfig: { ...DEFAULT_LOCAL_AI_CONFIG, routingMode: 'local-first' },
      agentProfile: DEFAULT_AGENT_LEARNING_PROFILE,
      studyMastery: createInitialStudyMastery(),
      lang: 'en',
      message: '2 + 2',
      actionType: 'chat',
      aiScope: 'page',
      courseTitle: 'Math',
      lectureTitle: 'Basics',
      pageNotes: 'Arithmetic',
      authorizedSources: [],
    });
    assert.equal(fallbackRes.source, 'local');
    assert.ok(fallbackRes.cloudFallbackNotice && fallbackRes.cloudFallbackNotice.length > 0);
    assert.ok(fetchCount >= 1);

    // 2. Local-Only mode -> NEVER touches cloud fetch even when groq is activeProvider
    const callsBeforeLocalOnly = fetchCount;
    const localOnlyRes = await orchestrateNotebookChat({
      userAiConfig: cloudCfg,
      localConfig: { ...DEFAULT_LOCAL_AI_CONFIG, routingMode: 'local-only' },
      agentProfile: DEFAULT_AGENT_LEARNING_PROFILE,
      studyMastery: createInitialStudyMastery(),
      lang: 'en',
      message: '3 * 7',
      actionType: 'chat',
      aiScope: 'page',
      courseTitle: 'Math',
      lectureTitle: 'Basics',
      pageNotes: 'Arithmetic',
      authorizedSources: [],
    });
    assert.equal(localOnlyRes.source, 'local');
    assert.equal(fetchCount, callsBeforeLocalOnly, 'local-only must never call cloud fetch');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AI Phase 2.5: Ollama baseUrl and model stay unified between userAiProviders and localAiEngine', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const origWindow = (globalThis as unknown as { window?: unknown }).window;
  const origLocalStorage = (globalThis as unknown as { localStorage?: unknown }).localStorage;

  try {
    (globalThis as unknown as { localStorage: unknown }).localStorage = mockStorage;
    (globalThis as unknown as { window: unknown }).window = { localStorage: mockStorage };

    // Save via userAiProviders -> reflected in localAiEngine
    saveUserAiConfig({
      ...DEFAULT_USER_AI_CONFIG,
      activeProvider: 'ollama',
      ollama: { apiKey: '', baseUrl: 'http://127.0.0.1:11435/', model: 'qwen2.5:14b' },
    });
    const syncedLocal = loadLocalAiConfig();
    assert.equal(syncedLocal.ollamaUrl, 'http://127.0.0.1:11435');
    assert.equal(syncedLocal.ollamaModel, 'qwen2.5:14b');
    assert.equal(syncedLocal.ollamaEnabled, true);

    // Save via localAiEngine -> reflected in userAiProviders
    saveLocalAiConfig({
      ...syncedLocal,
      ollamaUrl: 'http://127.0.0.1:11436/',
      ollamaModel: 'llama3.3:70b',
    });
    const syncedUser = loadUserAiConfig();
    assert.equal(syncedUser.ollama.baseUrl, 'http://127.0.0.1:11436');
    assert.equal(syncedUser.ollama.model, 'llama3.3:70b');
  } finally {
    (globalThis as unknown as { window: unknown }).window = origWindow;
    (globalThis as unknown as { localStorage: unknown }).localStorage = origLocalStorage;
  }
});

test('AI Phase 3.1: runDirectProviderInkChat captures real provider token usage and falls back to estimate when omitted', async () => {
  const origFetch = globalThis.fetch;
  try {
    // 1. Provider returns real usage object
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ headline: 'OK', explanation: 'Clear answer.' }) } }],
          usage: { prompt_tokens: 412, completion_tokens: 128, total_tokens: 540 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const withUsage = await runDirectProviderInkChat({
      provider: 'openai',
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
      courseTitle: 'Math',
      lectureTitle: 'L1',
      message: 'Explain derivatives',
      pageNotes: '',
      actionType: 'explain',
      aiScope: 'page',
      authorizedSources: [],
      lang: 'en',
    });
    assert.equal(withUsage.tokenUsage?.source, 'provider');
    assert.equal(withUsage.tokenUsage?.promptTokens, 412);
    assert.equal(withUsage.tokenUsage?.completionTokens, 128);
    assert.equal(withUsage.tokenUsage?.totalTokens, 540);

    // 2. Provider omits usage -> source is 'estimated' with positive token counts
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ headline: 'OK', explanation: 'Estimated answer.' }) } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    const withoutUsage = await runDirectProviderInkChat({
      provider: 'openai',
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
      courseTitle: 'Math',
      lectureTitle: 'L1',
      message: 'Explain integrals',
      pageNotes: '',
      actionType: 'explain',
      aiScope: 'page',
      authorizedSources: [],
      lang: 'en',
    });
    assert.equal(withoutUsage.tokenUsage?.source, 'estimated');
    assert.ok((withoutUsage.tokenUsage?.totalTokens || 0) > 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AI Phase 3.2: evaluateOpenAiCompatibleCandidate uses real provider token usage and strips unclosed <think>', async () => {
  const candidate = INK_LM_FOUNDATION_CANDIDATES[0];
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: '<think>unclosed reasoning trace that never finishes...',
            },
          },
        ],
        usage: { prompt_tokens: 1000, completion_tokens: 500 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

  const report = await evaluateOpenAiCompatibleCandidate({
    candidate,
    baseUrl: 'http://localhost:8000/v1',
    maxTasks: 3,
    fetchImpl: mockFetch,
  });

  // Unclosed <think> stripped to empty string -> must NOT pass any task
  assert.equal(report.passedTasks, 0);
  // Real provider token usage (1000 in, 500 out) must produce a positive weighted cost matching candidate rates
  const expectedCost = Number(
    (
      ((1000 * candidate.estServerlessInputUsdPer1M) / 1_000_000 +
        (500 * candidate.estServerlessOutputUsdPer1M) / 1_000_000) *
      0.52
    ).toFixed(6),
  );
  assert.equal(report.estWeightedCostPerQueryUsd, expectedCost);
});


