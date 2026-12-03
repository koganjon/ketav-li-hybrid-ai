import test from 'node:test';
import assert from 'node:assert/strict';
import { solveMathLocally } from '../src/engine/notebookIntelligence.ts';
import {
  createInitialStudyMastery,
  recordPracticeAttempt,
  getCourseMasteryStats,
  isConceptDueForSpacedReview,
} from '../src/engine/studyMastery.ts';
import {
  createInitialDNAStore,
  learnWordOrLineSample,
  type RawStroke,
} from '../src/engine/handwritingDNA.ts';

test('solveMathLocally evaluates arithmetic, trig, and combinatorics safely', () => {
  const basic = solveMathLocally('2 + 3 * 4');
  assert.equal(basic.valid, true);
  assert.equal(basic.valueText, '14');

  const pow = solveMathLocally('2^3^2');
  assert.equal(pow.valid, true);
  assert.equal(pow.valueText, '512');

  const trig = solveMathLocally('sin(30) + cos(60)');
  assert.equal(trig.valid, true);
  assert.equal(trig.valueText, '1');

  const comb = solveMathLocally('C(5, 2)');
  assert.equal(comb.valid, true);
  assert.equal(comb.valueText, '10');
});

test('solveMathLocally blocks arbitrary code execution / XSS payloads', () => {
  const payloads = [
    'process.exit(1)',
    'globalThis.alert(1)',
    'constructor.constructor("return 42")()',
    '(() => 1)()',
    'fetch("https://evil.example")',
    '1 + window.location',
  ];
  for (const payload of payloads) {
    assert.equal(solveMathLocally(payload).valid, false, `Payload should be rejected: ${payload}`);
  }
});

test('studyMastery SM-2 schedule and Ebbinghaus time-decay retention', () => {
  let store = createInitialStudyMastery();
  store = recordPracticeAttempt(store, {
    courseId: 'math101',
    courseTitle: 'חדו״א 1',
    concept: 'אינטגרלים',
    isCorrect: false,
  });
  store = recordPracticeAttempt(store, {
    courseId: 'math101',
    courseTitle: 'חדו״א 1',
    concept: 'אינטגרלים',
    isCorrect: true,
  });

  const concept = store.weakConcepts.find((w) => w.courseId === 'math101' && w.concept === 'אינטגרלים');
  assert.ok(concept);
  assert.equal(concept.consecutiveCorrect, 1);
  assert.ok(typeof concept.nextReviewAt === 'number' && concept.nextReviewAt > Date.now());
  assert.equal(isConceptDueForSpacedReview(concept, Date.now()), false);
  assert.equal(isConceptDueForSpacedReview(concept, concept.nextReviewAt + 1000), true);

  // Simulate 14 days without review -> retention should decay
  const twoWeeksLater = Date.now() + 14 * 24 * 60 * 60 * 1000;
  const freshStats = getCourseMasteryStats(store, 'math101', Date.now());
  const decayedStats = getCourseMasteryStats(store, 'math101', twoWeeksLater);
  assert.ok((decayedStats.retentionDecayPoints ?? 0) > 0);
  assert.ok(decayedStats.masteryScore <= freshStats.masteryScore);
});

test('handwritingDNA learns multi-line Hebrew sample without scrambling and rejects deformed outliers', () => {
  const store = createInitialDNAStore();
  const makeStroke = (x0: number, y0: number, x1: number, y1: number): RawStroke => [
    { x: x0, y: y0, p: 0.5 },
    { x: (x0 + x1) / 2, y: (y0 + y1) / 2, p: 0.6 },
    { x: x1, y: y1, p: 0.5 },
  ];

  // Two-line sample: line 1 ("אב") at y=40..90, line 2 ("גד") at y=160..210 (RTL)
  const strokes: RawStroke[] = [
    makeStroke(200, 40, 170, 88), // א
    makeStroke(140, 42, 110, 88), // ב
    makeStroke(200, 160, 175, 208), // ג
    makeStroke(140, 160, 112, 208), // ד
  ];

  const updated = learnWordOrLineSample(store, 'אב גד', strokes, 250);
  assert.ok(updated.wordUnits['אב'], 'Should learn first line word אב');
  assert.ok(updated.wordUnits['גד'], 'Should learn second line word גד');
  assert.equal(updated.glyphs['א'].isUserLearned, true);
  assert.equal(updated.glyphs['ד'].isUserLearned, true);

  // Outlier guard: a super-wide horizontal bar mapped to narrow 'י' must be rejected
  const wideBar: RawStroke[] = [makeStroke(10, 50, 320, 62)];
  const guarded = learnWordOrLineSample(store, 'י', wideBar, 120);
  assert.equal(guarded.glyphs['י'].isUserLearned, false);
});

test('privacyVault enforces 8+ char passphrase and round-trips AES-GCM-256', async () => {
  const { encryptVaultPayload, decryptVaultPayload } = await import('../src/engine/privacyVault.ts');
  const payload = {
    schema: 'ketavli-private-agent-v1' as const,
    savedAt: Date.now(),
    agentProfile: {
      explanationStyle: 'step-by-step' as const,
      studyPace: 'balanced' as const,
      customTutorNote: 'סוד אקדמי פרטי',
      updatedAt: Date.now(),
    },
    studyMastery: createInitialStudyMastery(),
  };

  await assert.rejects(() => encryptVaultPayload('1234', payload), /8 תווים/);
  const envelope = await encryptVaultPayload('MyStrongPass!99', payload);
  assert.equal(envelope.alg, 'AES-GCM-256');
  const decrypted = await decryptVaultPayload('MyStrongPass!99', envelope);
  assert.equal(decrypted.agentProfile.customTutorNote, 'סוד אקדמי פרטי');
});

test('notebookIntelligence Top-K DNA matching and contextual recognition run locally', async () => {
  const { matchGlyphTopKAgainstDNA, recognizeInkAndSolve } = await import(
    '../src/engine/notebookIntelligence.ts'
  );
  const store = createInitialDNAStore();
  const sampleGlyph = store.glyphs['א'].variants[0];
  assert.ok(sampleGlyph);

  const topK = matchGlyphTopKAgainstDNA(sampleGlyph.strokes, store, sampleGlyph.aspectRatio, 3);
  assert.ok(topK.length >= 1 && topK.length <= 3);
  assert.equal(topK[0].char, 'א');

  // Feed raw strokes of a learned word and ensure local recognition returns a non-empty prediction
  const rawStrokes: RawStroke[] = sampleGlyph.strokes.map((st) =>
    st.map(([nx, ny, p]) => ({ x: 100 + nx * 40, y: 80 + ny * 50, p: p ?? 0.6 })),
  );
  const res = recognizeInkAndSolve(rawStrokes, store, ['אופטיקה', 'אינטגרל']);
  assert.ok(res.text.length >= 1);
  assert.ok(res.confidence > 0);
});

test('personalAiMemory Hebrew BM25 search and automatic fact remembering work offline', async () => {
  const {
    createInitialPersonalMemory,
    recordPersonalMemoryTurn,
    searchNotesWithHebrewBM25,
    buildPersonalMemorySummary,
  } = await import('../src/engine/personalAiMemory.ts');

  const notes = [
    'חוק סנל מתאר את שבירת האור במעבר בין שני תווכים: n1 * sin(θ1) = n2 * sin(θ2)',
    'אינטגרל מסוים מחשב את השטח מתחת לגרף הפונקציה בין שני גבולות',
    'זווית קריטית מתקבלת כאשר זווית השבירה שווה ל-90 מעלות',
  ].join('\n');

  const hits = searchNotesWithHebrewBM25('מה הנוסחה לשבירה לפי סנל?', notes, 2);
  assert.ok(hits.length >= 1);
  assert.ok(hits[0].chunk.includes('חוק סנל'));

  const mem0 = createInitialPersonalMemory();
  const { nextStore, newlyPinnedFact } = recordPersonalMemoryTurn(mem0, {
    message: 'תזכור שיש לי מבחן באופטיקה ביום שלישי ואני מעדיף דוגמה מספרית',
    courseTitle: 'אופטיקה',
    topic: 'חוק סנל',
  });
  assert.ok(newlyPinnedFact && newlyPinnedFact.includes('מבחן באופטיקה'));
  assert.equal(nextStore.pinnedFacts.length, 1);
  assert.ok(buildPersonalMemorySummary(nextStore).includes('מבחן באופטיקה'));

  // English bilingual BM25 + memory support
  const enNotes = [
    'Snell law describes light refraction: n1 * sin(theta1) = n2 * sin(theta2)',
    'Definite integrals compute the area under a curve',
  ].join('\n');
  const enHits = searchNotesWithHebrewBM25('What is the formula for refraction?', enNotes, 2);
  assert.ok(enHits.length >= 1 && enHits[0].chunk.includes('Snell'));

  const enTurn = recordPersonalMemoryTurn(nextStore, {
    message: 'Remember that my physics midterm is next Monday',
    courseTitle: 'Physics',
    topic: 'Optics',
  });
  assert.ok(enTurn.newlyPinnedFact && enTurn.newlyPinnedFact.includes('physics midterm'));
});

test('handwritingLayout 7-zone baseline locking, natural word spacing, and punctuation pauses', async () => {
  const {
    getGlyphZoneSpec,
    computeWordGapPx,
    computePunctuationPausePx,
    computeOpticalKernPx,
    computeWordWristArcPx,
  } = await import('../src/engine/handwritingLayout.ts');

  assert.equal(getGlyphZoneSpec('.').zone, 'baseline-dot');
  assert.ok(getGlyphZoneSpec('.').minWRatio < 0.2, 'period should stay narrow');
  assert.equal(getGlyphZoneSpec(',').zone, 'descender-punct');
  assert.ok(getGlyphZoneSpec(',').targetBaseline > 0.84, 'comma should dip below baseline');
  assert.equal(getGlyphZoneSpec('=').zone, 'midline-operator');
  assert.equal(getGlyphZoneSpec("'").zone, 'top-mark');
  assert.equal(getGlyphZoneSpec('ק').zone, 'descender-letter');

  const mediumGap = computeWordGapPx(22, 'medium', { widthScale: 1.0 });
  const compactGap = computeWordGapPx(22, 'compact', { widthScale: 1.0 });
  const wideGap = computeWordGapPx(22, 'wide', { widthScale: 1.0 });
  assert.ok(mediumGap >= 14, `expected natural medium word gap >= 14px, got ${mediumGap}`);
  assert.ok(compactGap < mediumGap && mediumGap < wideGap);

  const sentencePause = computePunctuationPausePx('שלום!', mediumGap, 0, 0.5);
  const commaPause = computePunctuationPausePx('שלום,', mediumGap, 0, 0.5);
  const plainPause = computePunctuationPausePx('שלום', mediumGap, 0, 0.5);
  assert.ok(sentencePause > commaPause && commaPause > plainPause);

  assert.ok(computeOpticalKernPx('ם', '.', 22) < 0, 'closing punctuation tucks closer');
  assert.ok(Math.abs(computeWordWristArcPx(3, 0.8)) <= 1.2, 'wrist arc stays locked on ruled line');
});

test('mathSymbolSynthesis derives composite math symbols and mathAST parses 2D formulas', async () => {
  const { synthesizeCompositeMathGlyph } = await import('../src/engine/mathSymbolSynthesis.ts');
  const { collapseSpacedFractions, parseMathExpression, normalizeMathUnicode } = await import(
    '../src/engine/mathAST.ts'
  );
  const { learn2DCompositeFormulaSample, normalizeFormulaKey } = await import(
    '../src/engine/handwritingDNA.ts'
  );

  const store = createInitialDNAStore();
  for (const sym of ['±', '≤', '≥', '≠', '≈', '∫', '∞', '∇', '∂', '→', '∈', '∀']) {
    const res = synthesizeCompositeMathGlyph(sym, store);
    assert.ok(res && res.variant.strokes.length > 0, `expected vector strokes for ${sym}`);
  }

  assert.equal(collapseSpacedFractions('3 / 7 + a / b'), '3/7 + a/b');
  assert.equal(normalizeMathUnicode('x² + θ₁'), 'x^2 + θ_1');

  const fracAst = parseMathExpression('(a+b)/(c+d)');
  assert.equal(fracAst[0].type, 'fraction');

  const sqrtAst = parseMathExpression('√(x^2+1)');
  assert.equal(sqrtAst[0].type, 'sqrt');

  const intAst = parseMathExpression('∫_0^∞');
  assert.equal(intAst[0].type, 'bigop');

  // 2D fraction learning: numerator stroke above horizontal bar, denominator stroke below bar
  const numStroke: RawStroke = [
    { x: 80, y: 12, p: 0.6 },
    { x: 96, y: 14, p: 0.6 },
    { x: 88, y: 34, p: 0.6 },
  ];
  const barStroke: RawStroke = [
    { x: 55, y: 50, p: 0.6 },
    { x: 90, y: 50, p: 0.6 },
    { x: 125, y: 50, p: 0.6 },
  ];
  const denStroke: RawStroke = [
    { x: 78, y: 66, p: 0.6 },
    { x: 98, y: 66, p: 0.6 },
    { x: 86, y: 88, p: 0.6 },
  ];
  const updated = learn2DCompositeFormulaSample(
    store,
    '3 / 7',
    [numStroke, barStroke, denStroke],
    180,
    96,
  );
  const fKey = normalizeFormulaKey('3 / 7');
  assert.equal(fKey, '3/7');
  assert.ok(updated.formulaUnits?.[fKey]?.variants.length === 1, '2D formula should be saved in vault');
});

test('handwritingDNA learns punctuation from sentences, preserves wordSpacing, and grades narrow chars fairly', async () => {
  const { inspectGlyphQuality, learnWordOrLineSample, learnBoxedGlyphs } = await import(
    '../src/engine/handwritingDNA.ts'
  );

  let store = createInitialDNAStore();

  // Build an RTL Hebrew sentence "שלום, אור!" where each word has a trailing punctuation stroke on its left edge
  const makeStroke = (x0: number, y0: number, x1: number, y1: number): RawStroke => [
    { x: x0, y: y0, p: 0.6 },
    { x: (x0 + x1) / 2, y: (y0 + y1) / 2, p: 0.6 },
    { x: x1, y: y1, p: 0.6 },
  ];

  const strokes: RawStroke[] = [
    // Word 1 ("שלום"): x from 360 down to 280
    makeStroke(360, 40, 330, 80),
    makeStroke(320, 40, 290, 80),
    // Trailing comma "," on left edge of word 1: x = 276..272
    makeStroke(276, 78, 272, 86),
    // Word gap (~48px)
    // Word 2 ("אור"): x from 220 down to 150
    makeStroke(220, 40, 185, 80),
    makeStroke(180, 40, 155, 80),
    // Trailing exclamation "!" on left edge of word 2: x = 148..146
    makeStroke(148, 36, 146, 82),
  ];

  store = learnWordOrLineSample(store, 'שלום, אור!', strokes, 140, 'rtl');
  assert.ok(store.glyphs[',']?.isUserLearned, 'comma should be learned from sentence');
  assert.ok(store.glyphs['!']?.isUserLearned, 'exclamation mark should be learned from sentence');

  const commaQ = inspectGlyphQuality(',', store.glyphs[',']);
  assert.ok(commaQ.score >= 80, `comma quality should not be penalized, got ${commaQ.score}`);

  // Verify learnBoxedGlyphs does not wipe out sentence-learned wordSpacing
  const learnedWordSpacing = store.spacingMetrics.wordSpacing;
  const boxedAfter = learnBoxedGlyphs(store, [
    { char: 'י', strokes: [makeStroke(40, 20, 42, 48)], boxWidth: 100, boxHeight: 100 },
  ]);
  const yodQ = inspectGlyphQuality('י', boxedAfter.glyphs['י']);
  assert.ok(yodQ.score >= 80, `narrow Hebrew י should score >= 80, got ${yodQ.score}`);
  if (store.spacingMetrics.confidence >= 20) {
    assert.equal(boxedAfter.spacingMetrics.wordSpacing, learnedWordSpacing);
  }
});

test('userAiProviders enforces session-only key stripping, Groq/Claude labels, JSON parsing, and offline doc conversion', async () => {
  const {
    DEFAULT_USER_AI_CONFIG,
    sanitizeConfigForStorage,
    parseProviderJsonResponse,
    getActiveModelDisplayLabel,
    convertDocumentLocally,
  } = await import('../src/engine/userAiProviders.ts');

  // Default activeProvider is strictly 'local' (0 server cost!)
  assert.equal(DEFAULT_USER_AI_CONFIG.activeProvider, 'local');

  const sessionCfg = {
    ...DEFAULT_USER_AI_CONFIG,
    activeProvider: 'groq' as const,
    storageMode: 'session' as const,
    groq: { apiKey: 'gsk_secret_test', model: 'meta-llama/llama-4-scout-17b-16e-instruct' },
    anthropic: { apiKey: 'sk-ant-secret-test-key', model: 'claude-sonnet-4-20250514' },
    openai: { apiKey: 'sk-proj-secret-test', model: 'gpt-4.1' },
  };

  // In session-only mode, persisted storage MUST contain empty strings for all API keys
  const sanitized = sanitizeConfigForStorage(sessionCfg);
  assert.equal(sanitized.groq.apiKey, '');
  assert.equal(sanitized.anthropic.apiKey, '');
  assert.equal(sanitized.openai.apiKey, '');
  assert.equal(sanitized.openrouter.apiKey, '');

  const label = getActiveModelDisplayLabel(sessionCfg, 'he');
  assert.equal(label.isPersonalDirect, true);
  assert.ok(label.badgeLabel.includes('Groq'));

  // Robust JSON parsing even when wrapped in prose + markdown fences
  const fencedClaudeOut = `Sure, here is your response:\n\`\`\`json\n{"headline":"חוק סנל","formula":"n₁ sin θ₁ = n₂ sin θ₂","explanation":"הקרן נשברת במעבר בין תווכים.","keyTakeaway":"זכור למבחן: מעבר לתווך צפוף מקרב לאנך.","citations":[{"sourceId":"p1","sourceTitle":"אופטיקה","locationLabel":"עמ׳ 1","excerpt":"חוק סנל"}],"followUpPrompts":["מהי זווית קריטית?"],"suggestSimulation":true,"insertSuggestion":{"title":"חוק סנל","text":"**שלב 1:** זהה n₁ ו-n₂","formula":"n₁ sin θ₁ = n₂ sin θ₂"}}\n\`\`\``;

  const parsed = parseProviderJsonResponse(fencedClaudeOut, 'אופטיקה', 'Claude Sonnet 4 · ישיר', 'he');
  assert.equal(parsed.headline, 'חוק סנל');
  assert.equal(parsed.formula, 'n₁ sin θ₁ = n₂ sin θ₂');
  assert.equal(parsed.suggestSimulation, true);
  assert.equal(parsed.citations.length, 1);
  assert.equal(parsed.insertSuggestion?.text, 'שלב 1: זהה n₁ ו-n₂');

  // Offline zero-cost document conversion parses headings, bullets, and equations locally
  const localDoc = convertDocumentLocally(
    'optics.txt',
    'חוק סנל\n• הקרן נשברת בגבול התווכים\n• זווית קריטית מתקבלת ב-90 מעלות\nn₁ sin θ₁ = n₂ sin θ₂',
    'he',
  );
  assert.equal(localDoc.title, 'חוק סנל');
  assert.equal(localDoc.equation, 'n₁ sin θ₁ = n₂ sin θ₂');
  assert.ok(localDoc.blocks.some((b) => b.type === 'bullets'));
});




