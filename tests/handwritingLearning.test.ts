import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeStrokeSlant,
  createInitialDNAStore,
  learn2DCompositeFormulaSample,
  learnBoxedGlyphs,
  learnFromScannedPage,
  learnWordOrLineSample,
  normalizeBoxStrokesToVariant,
  restoreSnapshotFromVault,
  saveSnapshotToVault,
  type RawStroke,
} from '../src/engine/handwritingDNA';

function makeStroke(x1: number, y1: number, x2: number, y2: number, steps = 6): RawStroke {
  const pts: RawStroke = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, p: 0.6 });
  }
  return pts;
}

test('Phase 1.1: learnFromScannedPage skips characters without ink clusters and preserves formulaUnits', () => {
  let store = createInitialDNAStore();
  // Seed a 2D formula in formulaUnits first
  const fracStrokes: RawStroke[] = [
    makeStroke(100, 30, 110, 70), // numerator "1"
    makeStroke(80, 90, 140, 90),  // fraction bar
    makeStroke(100, 110, 120, 150), // denominator "2"
  ];
  store = learn2DCompositeFormulaSample(store, '1/2', fracStrokes, 400, 180);
  const formulaCountBefore = Object.keys(store.formulaUnits || {}).length;
  assert.equal(formulaCountBefore, 1);

  const knowledgeBefore = store.overallKnowledge;
  const pagesBefore = store.referencePagesCount;

  // Call learnFromScannedPage with NO ink clusters
  const afterEmptyScan = learnFromScannedPage(
    store,
    ['א', 'ב', 'ג'],
    undefined,
    [],
    [],
    {
      confirmedPairs: [
        { char: 'א', cluster: undefined },
        { char: 'ב', cluster: undefined },
        { char: 'ג', cluster: undefined },
      ],
    },
  );

  assert.equal(afterEmptyScan.glyphs['א']?.isUserLearned, false);
  assert.equal(afterEmptyScan.glyphs['ב']?.isUserLearned, false);
  assert.equal(afterEmptyScan.glyphs['ג']?.isUserLearned, false);
  assert.equal(afterEmptyScan.overallKnowledge, knowledgeBefore);
  assert.equal(afterEmptyScan.referencePagesCount, pagesBefore);
  assert.equal(Object.keys(afterEmptyScan.formulaUnits || {}).length, formulaCountBefore);

  // Also verify restoreSnapshotFromVault preserves formulaUnits
  const withSnap = saveSnapshotToVault(afterEmptyScan, 'checkpoint');
  const snapId = withSnap.dnaVault[0].id;
  const restored = restoreSnapshotFromVault(withSnap, snapId);
  assert.equal(Object.keys(restored.formulaUnits || {}).length, formulaCountBefore);
});

test('Phase 1.2: glyph-line alignment requires exact count match so a split glyph never shifts subsequent letters', () => {
  const store = createInitialDNAStore();
  // Target has 4 letters "א ב ג ד", but we provide 5 separated blobs (first letter split into 2 wide blobs)
  const strokes: RawStroke[] = [
    makeStroke(360, 40, 360, 110),
    makeStroke(320, 40, 320, 110),
    makeStroke(250, 40, 250, 110),
    makeStroke(180, 40, 180, 110),
    makeStroke(110, 40, 110, 110),
  ];
  const next = learnWordOrLineSample(store, 'א ב ג ד', strokes, 160, 'rtl');
  // Since 5 evenly spaced blobs cannot cleanly match 4 letters without ambiguity, none should be mis-shifted
  assert.equal(next.glyphs['ג']?.isUserLearned, false);
});

test('Phase 1.3: word alignment requires exact word count & single word merges strokes across >32px internal gap', () => {
  const store = createInitialDNAStore();

  // 3 target words, only 2 stroke clusters -> must NOT map 2 words onto 3 tokens
  const twoWordStrokes: RawStroke[] = [
    makeStroke(300, 50, 260, 110),
    makeStroke(120, 50, 80, 110),
  ];
  const afterMismatch = learnWordOrLineSample(store, 'אב גד הו', twoWordStrokes, 160, 'rtl');
  assert.equal(Boolean(afterMismatch.wordUnits['גד']), false);

  // Single word with an internal 55px gap (>32px) -> must merge ALL strokes into one word cluster
  const wideSingleWordStrokes: RawStroke[] = [
    makeStroke(260, 50, 230, 110),
    makeStroke(170, 50, 140, 110), // 60px gap
  ];
  const afterSingleWord = learnWordOrLineSample(store, 'שלום', wideSingleWordStrokes, 160, 'rtl');
  assert.ok(afterSingleWord.wordUnits['שלום']);
  assert.ok(
    (afterSingleWord.wordUnits['שלום'].variants[0]?.width || 0) >= 100,
    'Single word variant must include both sides of the internal gap',
  );
});

test('Phase 1.4: unwritten comma in "שלי," never steals upper-half Hebrew י as punctuation', () => {
  const store = createInitialDNAStore();
  // RTL word "שלי" with NO comma drawn: ש (right), ל (middle), י (left, upper half y=40..62)
  const strokes: RawStroke[] = [
    makeStroke(220, 50, 195, 110), // ש
    makeStroke(180, 30, 160, 110), // ל
    makeStroke(145, 42, 142, 62),  // י (upper half!)
  ];
  const next = learnWordOrLineSample(store, 'שלי,', strokes, 160, 'rtl');
  assert.equal(
    next.glyphs[',']?.isUserLearned,
    false,
    'Upper-half Hebrew י must not be peeled and learned as a comma',
  );
});

test('Phase 1.5: single-point tap dot is accepted and parentheses tokens are preserved', () => {
  const tapDot: RawStroke = [{ x: 70, y: 105, p: 0.5 }];
  const boxDotVar = normalizeBoxStrokesToVariant([tapDot], 140, 140, 'box');
  assert.ok(boxDotVar !== null, 'Single-point tap must produce a valid dot variant');

  const store = createInitialDNAStore();
  // Prompt with parentheses and dot as standalone tokens: "( . )"
  const lineStrokes: RawStroke[] = [
    makeStroke(50, 40, 42, 110),   // (
    [{ x: 110, y: 102, p: 0.5 }],  // . (single-point tap!)
    makeStroke(170, 40, 178, 110), // )
  ];
  const next = learnWordOrLineSample(store, '( . )', lineStrokes, 160, 'ltr');
  assert.equal(next.glyphs['(']?.isUserLearned, true, 'Opening parenthesis must be preserved and learned');
  assert.equal(next.glyphs[')']?.isUserLearned, true, 'Closing parenthesis must be preserved and learned');
  assert.equal(next.glyphs['.']?.isUserLearned, true, 'Tapped period dot must be preserved and learned');
});

test('Phase 1.6: learnBoxedGlyphs does NOT mirror lowercase a onto uppercase A', () => {
  const store = createInitialDNAStore();
  const aStroke = makeStroke(40, 60, 90, 110);
  const next = learnBoxedGlyphs(store, [{ char: 'a', strokes: [aStroke], boxWidth: 140, boxHeight: 140 }]);

  assert.equal(next.glyphs['a']?.isUserLearned, true);
  assert.equal(next.glyphs['A']?.isUserLearned, false, 'Uppercase A must NOT be copied from lowercase a');
  assert.equal(next.learnedCount, store.learnedCount + 1);
});

test('Phase 1.7: analyzeStrokeSlant is direction-invariant (upward == downward) and returns null without vertical evidence', () => {
  // Slight rightward slant when drawn top-to-bottom: (50, 20) -> (60, 100)
  const downward = makeStroke(50, 20, 60, 100);
  // Exact same line drawn bottom-to-top: (60, 100) -> (50, 20)
  const upward = makeStroke(60, 100, 50, 20);

  const downSlant = analyzeStrokeSlant([downward]);
  const upSlant = analyzeStrokeSlant([upward]);
  assert.notEqual(downSlant, null);
  assert.equal(upSlant, downSlant, 'Upward vertical stroke must yield identical slant to downward stroke');

  // Pure horizontal stroke -> no vertical evidence -> must return null (not -1.5)
  const horizontal = makeStroke(20, 80, 120, 82);
  assert.equal(analyzeStrokeSlant([horizontal]), null);
});

test('Phase 1.8: learn2DCompositeFormulaSample uses canvasHeight (not canvasWidth) for vertical scaling', () => {
  const store = createInitialDNAStore();
  // Wide canvas (600x160) with a 64px tall digit "2" inside a simple formula "1/2"
  const strokes: RawStroke[] = [
    makeStroke(290, 20, 290, 65),  // 1
    makeStroke(260, 80, 340, 80),  // /
    makeStroke(290, 95, 310, 145), // 2 (50px tall on 160px canvas)
  ];
  const next = learn2DCompositeFormulaSample(store, '1/2', strokes, 600, 160);
  const digit2 = next.glyphs['2'];
  assert.ok(digit2?.isUserLearned);
  const ys = digit2.variants[0].strokes.flatMap((s) => s.map((p) => p[1]));
  const ySpan = Math.max(...ys) - Math.min(...ys);
  // With canvasHeight=160, 50px is ~0.31+ EM; with the old canvasWidth=600 bug, it was squashed to ~0.08 EM!
  assert.ok(ySpan > 0.25, `Expected healthy vertical span (>0.25), got ${ySpan.toFixed(3)}`);
});

test('Phase 2.1: CaptureGeometry preserves guide-derived baselineRatio and uniform EM scale across pad sizes', async () => {
  const { createDefaultCaptureGeometry } = await import('../src/engine/handwritingDNA');
  // Same relative letter (50% of emSizePx tall, sitting on baselineY) in 80px pad vs 160px pad
  const geo80 = createDefaultCaptureGeometry(80);
  const geo160 = createDefaultCaptureGeometry(160);

  const s80 = makeStroke(20, geo80.baselineY - 40, 45, geo80.baselineY);
  const s160 = makeStroke(40, geo160.baselineY - 80, 90, geo160.baselineY);

  const v80 = normalizeBoxStrokesToVariant([s80], 80, 80, 'box', geo80)!;
  const v160 = normalizeBoxStrokesToVariant([s160], 160, 160, 'box', geo160)!;

  assert.equal(v80.baselineRatio, 0.74);
  assert.equal(v160.baselineRatio, 0.74);
  const span80 = Math.max(...v80.strokes[0].map((p) => p[1])) - Math.min(...v80.strokes[0].map((p) => p[1]));
  const span160 = Math.max(...v160.strokes[0].map((p) => p[1])) - Math.min(...v160.strokes[0].map((p) => p[1]));
  assert.ok(Math.abs(span80 - span160) < 0.02, `Expected matching EM spans, got ${span80} vs ${span160}`);
});

test('Phase 2.2: EM-normalized lineHeight does not slam into ceiling 68', () => {
  const store = createInitialDNAStore();
  const strokes: RawStroke[] = [
    makeStroke(240, 45, 210, 125),
    makeStroke(190, 45, 160, 125),
  ];
  const next = learnWordOrLineSample(store, 'אב', strokes, 180, 'rtl');
  assert.ok(
    next.spacingMetrics.lineHeight >= 32 && next.spacingMetrics.lineHeight <= 56,
    `Expected EM-normalized lineHeight in [32..56], got ${next.spacingMetrics.lineHeight}`,
  );
});

test('Phase 2.3: Real quality scoring (no 84 floor) keeps tiny scribbles low-scored and inside weakLetters', () => {
  const store = createInitialDNAStore();
  // Tiny 3x4px scribble for 'א'
  const tinyScribble: RawStroke = [
    { x: 70, y: 70, p: 0.5 },
    { x: 73, y: 74, p: 0.5 },
  ];
  const next = learnBoxedGlyphs(store, [{ char: 'א', strokes: [tinyScribble], boxWidth: 140, boxHeight: 140 }]);
  assert.ok(
    next.glyphs['א'].score < 60,
    `Tiny 3x4px scribble must NOT get an 84 floor score, got ${next.glyphs['א'].score}`,
  );
  assert.ok(next.weakLetters.includes('א'), 'Low-quality learned glyph must remain in weakLetters');
});

test('Phase 2.4: selectBestGlyphVariant prefers clean box over flat/scan variants & detectSuspiciousVariants flags non-destructively', async () => {
  const { selectBestGlyphVariant, detectSuspiciousVariants, DNA_STORE_SCHEMA_VERSION } = await import(
    '../src/engine/handwritingDNA'
  );
  const flatScan = {
    strokes: [[[0.1, 0.95, 1], [0.9, 0.95, 1]]] as [number, number, number][][],
    aspectRatio: 0.8,
    baselineRatio: 0.95,
    source: 'scan' as const,
    createdAt: 1,
  };
  const cleanBox = {
    strokes: [[[0.2, 0.25, 1], [0.8, 0.72, 1]]] as [number, number, number][][],
    aspectRatio: 0.65,
    baselineRatio: 0.7,
    source: 'box' as const,
    createdAt: 2,
  };

  for (let seed = 0; seed < 8; seed++) {
    const picked = selectBestGlyphVariant([flatScan, cleanBox], seed);
    assert.equal(picked.source, 'box', 'Weighted selector must avoid flat scan when clean box exists');
  }

  const store = createInitialDNAStore();
  store.glyphs['א'] = {
    ...store.glyphs['א'],
    isUserLearned: true,
    variants: [flatScan],
  };
  const flags = detectSuspiciousVariants(store);
  assert.ok(flags.some((f) => f.char === 'א' && f.reason === 'flat-y-span'));
  assert.equal(store.version, DNA_STORE_SCHEMA_VERSION);
  assert.ok(typeof store.updatedAt === 'number' && store.updatedAt > 0);
});

test('Phase 3.1: shouldPreferIncomingDNAStore blocks stale cloud echoes and prefers strictly newer updatedAt', async () => {
  const { shouldPreferIncomingDNAStore } = await import('../src/engine/handwritingDNA');
  const localNewer = { ...createInitialDNAStore(), updatedAt: 2000, learnedCount: 10 };
  const cloudOlderEcho = { ...createInitialDNAStore(), updatedAt: 1500, learnedCount: 12 };
  const cloudNewer = { ...createInitialDNAStore(), updatedAt: 2500, learnedCount: 9 };

  assert.equal(
    shouldPreferIncomingDNAStore(localNewer, cloudOlderEcho),
    false,
    'Stale cloud echo must NEVER overwrite a newer local DNA store',
  );
  assert.equal(
    shouldPreferIncomingDNAStore(localNewer, cloudNewer),
    true,
    'Strictly newer incoming store must be preferred',
  );
});

test('Phase 3.2: saveDNAStore keeps dnaVault out of localStorage to prevent 9x quota bloat', async () => {
  const { saveDNAStore } = await import('../src/engine/handwritingDNA');
  let store = createInitialDNAStore();
  store = saveSnapshotToVault(store, 'snap-1');
  store = saveSnapshotToVault(store, 'snap-2');
  assert.equal(store.dnaVault.length, 2);

  const written: Record<string, string> = {};
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      setItem: (k: string, v: string) => {
        written[k] = v;
      },
      removeItem: (k: string) => {
        delete written[k];
      },
    },
  };
  try {
    saveDNAStore(store);
    const savedRaw = written['ketavli_handwriting_dna_v4'];
    assert.ok(savedRaw, 'Primary slim DNA store should be written to localStorage');
    const parsed = JSON.parse(savedRaw);
    assert.deepEqual(parsed.dnaVault, [], 'dnaVault must be stripped from localStorage to prevent 9x bloat');
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('Phase 3.3: pruneFlatSuspiciousVariants removes only flat variants while preserving healthy user variants', async () => {
  const { pruneFlatSuspiciousVariants } = await import('../src/engine/handwritingDNA');
  const flatVariant = {
    strokes: [[[0.1, 0.95, 1], [0.9, 0.95, 1]]] as [number, number, number][][],
    aspectRatio: 0.8,
    baselineRatio: 0.95,
    source: 'line-glyph' as const,
    createdAt: 1,
  };
  const healthyVariant = {
    strokes: [[[0.2, 0.25, 1], [0.8, 0.72, 1]]] as [number, number, number][][],
    aspectRatio: 0.65,
    baselineRatio: 0.7,
    source: 'box' as const,
    createdAt: 2,
  };

  const store = createInitialDNAStore();
  store.glyphs['א'] = {
    ...store.glyphs['א'],
    isUserLearned: true,
    variants: [flatVariant, healthyVariant],
  };
  store.glyphs['ב'] = {
    ...store.glyphs['ב'],
    isUserLearned: true,
    variants: [flatVariant],
  };

  const { store: cleaned, removedCount } = pruneFlatSuspiciousVariants(store);
  assert.equal(removedCount, 2);
  assert.equal(cleaned.glyphs['א'].isUserLearned, true);
  assert.equal(cleaned.glyphs['א'].variants.length, 1);
  assert.equal(cleaned.glyphs['א'].variants[0].source, 'box');
  assert.equal(cleaned.glyphs['ב'].isUserLearned, false);
});

test('UX Phase 1.1: Rejected sample reports didLearnAnything=false with honest reason instead of fake success', () => {
  const store = createInitialDNAStore();
  // Label expects 3 separate words, but all strokes are jammed together as 1 cluster
  const jammedStrokes: RawStroke[] = [
    [
      { x: 200, y: 80 },
      { x: 200, y: 120 },
      { x: 185, y: 120 },
    ],
    [
      { x: 182, y: 80 },
      { x: 182, y: 120 },
      { x: 168, y: 120 },
    ],
  ];
  const res = learnWordOrLineSample(store, 'שלום עולם טוב', jammedStrokes, 200);
  assert.equal(res.lastDelta?.didLearnAnything, false);
  assert.ok(res.lastDelta?.tokenReports?.every((r) => r.status === 'rejected'));
  assert.doesNotMatch(res.lastDelta?.headline || '', /^למדתי!/);
});

test('UX Phase 1.2: Wide מ (55x73px) next to tall ל and descender ק is accepted via own-height plausibility', () => {
  const store = createInitialDNAStore();
  // RTL single-char row: ל (tall ascender), מ (55x73px), ק (deep descender)
  const lamed: RawStroke = [
    { x: 350, y: 20 },
    { x: 350, y: 120 },
    { x: 330, y: 120 },
  ];
  const mem: RawStroke = [
    { x: 260, y: 50 },
    { x: 260, y: 123 },
    { x: 205, y: 123 },
    { x: 205, y: 50 },
    { x: 260, y: 50 },
  ];
  const qof: RawStroke = [
    { x: 130, y: 50 },
    { x: 100, y: 50 },
    { x: 100, y: 190 },
  ];
  const res = learnWordOrLineSample(store, 'ל מ ק', [lamed, mem, qof], 210);
  assert.equal(res.lastDelta?.didLearnAnything, true);
  assert.equal(res.glyphs['מ'].isUserLearned, true, 'Healthy 55x73px מ must not be rejected due to ל/ק line height');
});

test('UX Phase 1.3: Tiny 10x12px 3-point smudge in a glyph row does NOT receive strong score 82', () => {
  const store = createInitialDNAStore();
  const tinyBet: RawStroke = [
    { x: 200, y: 100 },
    { x: 195, y: 106 },
    { x: 190, y: 112 },
  ];
  const normalGimel: RawStroke = [
    { x: 100, y: 60 },
    { x: 100, y: 130 },
    { x: 75, y: 130 },
    { x: 85, y: 95 },
    { x: 70, y: 130 },
  ];
  const res = learnWordOrLineSample(store, 'ב ג', [tinyBet, normalGimel], 200);
  if (res.glyphs['ב'].isUserLearned) {
    assert.ok(
      res.glyphs['ב'].score < 50,
      `Tiny 10x12px smudge must score weak (<50), got ${res.glyphs['ב'].score}`,
    );
    assert.notEqual(res.glyphs['ב'].status, 'חזקה');
  }
});

test('UX Phase 1.4: removeLatestVariantForChar cleanly undoes a learned character variant', async () => {
  const { removeLatestVariantForChar } = await import('../src/engine/handwritingDNA');
  const store = createInitialDNAStore();
  const alef: RawStroke = [
    { x: 220, y: 60 },
    { x: 180, y: 120 },
    { x: 220, y: 120 },
    { x: 180, y: 60 },
  ];
  const bet: RawStroke = [
    { x: 120, y: 60 },
    { x: 80, y: 60 },
    { x: 80, y: 120 },
    { x: 120, y: 120 },
  ];
  const learned = learnWordOrLineSample(store, 'א ב', [alef, bet], 200);
  assert.equal(learned.glyphs['א'].isUserLearned, true);

  const undone = removeLatestVariantForChar(learned, 'א');
  assert.equal(undone.glyphs['א'].isUserLearned, false);
  assert.equal(undone.glyphs['ב'].isUserLearned, true);
});

test('UX Phase 2.1: Same 36x50px ב normalizes to unified ~0.40 EM across all 5 capture sources (ratio <= 1.1)', async () => {
  const {
    CANONICAL_X_HEIGHT_EM,
    learnBoxedGlyphs,
    learnFromScannedPage,
  } = await import('../src/engine/handwritingDNA');

  const betStrokes = (x0: number, y0: number): RawStroke[] => [
    [
      { x: x0, y: y0 },
      { x: x0 - 36, y: y0 },
      { x: x0 - 36, y: y0 + 50 },
      { x: x0, y: y0 + 50 },
    ],
  ];

  const getEmHeight = (v: { strokes: Array<Array<[number, number, number?]>> }) => {
    const ys = v.strokes.flatMap((s) => s.map((p) => p[1]));
    return Math.max(...ys) - Math.min(...ys);
  };

  // 1. Refine pad (144px)
  const s1 = learnBoxedGlyphs(createInitialDNAStore(), [
    { char: 'ב', strokes: betStrokes(100, 40), boxWidth: 144, boxHeight: 144 },
  ]);
  const hRefine = getEmHeight(s1.glyphs['ב'].variants[0]);

  // 2. Variants pad (80px)
  const s2 = learnBoxedGlyphs(createInitialDNAStore(), [
    { char: 'ב', strokes: betStrokes(60, 15), boxWidth: 80, boxHeight: 80 },
  ]);
  const hVariantPad = getEmHeight(s2.glyphs['ב'].variants[0]);

  // 3. Studio line (205px)
  const s3 = learnWordOrLineSample(createInitialDNAStore(), 'ב', betStrokes(200, 70), 205);
  const hStudioLine = getEmHeight(s3.glyphs['ב'].variants[0]);

  // 4. Passive notebook line WITH tall ל and descender ך alongside ב
  const lamed: RawStroke = [{ x: 320, y: 35 }, { x: 320, y: 120 }, { x: 300, y: 120 }];
  const finalKaf: RawStroke = [{ x: 110, y: 70 }, { x: 80, y: 70 }, { x: 80, y: 155 }];
  const s4 = learnWordOrLineSample(
    createInitialDNAStore(),
    'ל ב ך',
    [lamed, ...betStrokes(220, 70), finalKaf],
    490,
  );
  const hPassiveMixed = getEmHeight(s4.glyphs['ב'].variants[0]);

  // 5. Scanned page
  const s5 = learnFromScannedPage(
    createInitialDNAStore(),
    ['ב'],
    undefined,
    [],
    [{ strokes: betStrokes(40, 5), boxWidth: 44, boxHeight: 58 }],
  );
  const hScan = getEmHeight(s5.glyphs['ב'].variants[0]);

  const allHeights = [hRefine, hVariantPad, hStudioLine, hPassiveMixed, hScan];
  for (const h of allHeights) {
    assert.ok(
      Math.abs(h - CANONICAL_X_HEIGHT_EM) < 0.05,
      `Expected ~${CANONICAL_X_HEIGHT_EM} EM, got ${h.toFixed(3)} (all: ${allHeights.map((x) => x.toFixed(3)).join(', ')})`,
    );
  }
  const maxMinRatio = Math.max(...allHeights) / Math.min(...allHeights);
  assert.ok(maxMinRatio <= 1.1, `Expected max/min ratio <= 1.1 across all 5 sources, got ${maxMinRatio.toFixed(2)}`);
});

test('UX Phase 2.2: י and ק keep canonical baselineRatio 0.74 with zero vertical drift relative to ב', async () => {
  const { CANONICAL_BASELINE_Y } = await import('../src/engine/handwritingDNA');
  const bet: RawStroke = [{ x: 340, y: 70 }, { x: 300, y: 70 }, { x: 300, y: 120 }, { x: 340, y: 120 }];
  const yod: RawStroke = [{ x: 240, y: 70 }, { x: 234, y: 88 }];
  const qof: RawStroke = [{ x: 160, y: 70 }, { x: 125, y: 70 }, { x: 125, y: 150 }];

  const res = learnWordOrLineSample(createInitialDNAStore(), 'ב י ק', [bet, yod, qof], 205);
  assert.equal(res.glyphs['ב'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);
  assert.equal(res.glyphs['י'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);
  assert.equal(res.glyphs['ק'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);

  const yodMaxY = Math.max(...res.glyphs['י'].variants[0].strokes.flatMap((s) => s.map((p) => p[1])));
  assert.ok(yodMaxY < 0.62, `י must hang in the upper zone (<0.62), got maxY=${yodMaxY}`);

  const qofMinY = Math.min(...res.glyphs['ק'].variants[0].strokes.flatMap((s) => s.map((p) => p[1])));
  const qofMaxY = Math.max(...res.glyphs['ק'].variants[0].strokes.flatMap((s) => s.map((p) => p[1])));
  assert.ok(qofMinY <= 0.40, `ק top must align with x-height top (<=0.40), got ${qofMinY}`);
  assert.ok(qofMaxY >= 0.85, `ק must descend below baseline (>=0.85), got ${qofMaxY}`);
});

test('UX Phase 2.3: Slot-based word cutting cleanly separates closely written words inside ghost slots', () => {
  const w1a: RawStroke = [{ x: 380, y: 70 }, { x: 350, y: 70 }, { x: 350, y: 120 }];
  const w1b: RawStroke = [{ x: 335, y: 70 }, { x: 310, y: 120 }];
  // Second word written very close (only 8px gap), which would merge without slots
  const w2a: RawStroke = [{ x: 302, y: 70 }, { x: 275, y: 70 }, { x: 275, y: 120 }];
  const w2b: RawStroke = [{ x: 260, y: 70 }, { x: 235, y: 120 }];

  const res = learnWordOrLineSample(
    createInitialDNAStore(),
    'אב גד',
    [w1a, w1b, w2a, w2b],
    205,
    'rtl',
    {
      wordSlots: [
        { minX: 306, maxX: 400 },
        { minX: 200, maxX: 305 },
      ],
    },
  );
  assert.equal(res.lastDelta?.didLearnAnything, true);
  assert.ok(res.wordUnits['אב'], 'Slot 1 must learn word אב');
  assert.ok(res.wordUnits['גד'], 'Slot 2 must learn word גד');
});

test('UX Phase 2.4: migrateGlyphVariantsToUnifiedXHeight backs up to vault, rescales legacy glyphs, and is idempotent', async () => {
  const {
    CANONICAL_BASELINE_Y,
    HANDWRITING_METRICS_VERSION,
    migrateGlyphVariantsToUnifiedXHeight,
  } = await import('../src/engine/handwritingDNA');

  const legacyStore = createInitialDNAStore();
  legacyStore.version = 1;
  // Simulate legacy oversized scanned ב (0.83 EM height) with drifted baselineRatio
  legacyStore.glyphs['ב'] = {
    char: 'ב',
    score: 80,
    status: 'חזקה',
    isUserLearned: true,
    variants: [
      {
        strokes: [[[0.1, 0.08, 1], [0.9, 0.08, 1], [0.9, 0.91, 1], [0.1, 0.91, 1]]],
        aspectRatio: 0.9,
        baselineRatio: 0.89,
        pointCount: 4,
        source: 'scan',
        createdAt: 1000,
      },
    ],
  };

  const migrated = migrateGlyphVariantsToUnifiedXHeight(legacyStore);
  assert.equal(migrated.version, HANDWRITING_METRICS_VERSION);
  assert.ok((migrated.dnaVault?.length || 0) >= 1, 'Migration must save automatic restore snapshot to dnaVault');
  const ys = migrated.glyphs['ב'].variants[0].strokes.flatMap((s) => s.map((p) => p[1]));
  const migratedH = Math.max(...ys) - Math.min(...ys);
  assert.ok(Math.abs(migratedH - 0.40) < 0.03, `Migrated ב height should be ~0.40 EM, got ${migratedH.toFixed(3)}`);
  assert.equal(migrated.glyphs['ב'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);

  // Idempotent: running again does not create duplicate backups or alter variants
  const vaultCountAfterFirst = migrated.dnaVault?.length || 0;
  const migratedAgain = migrateGlyphVariantsToUnifiedXHeight(migrated);
  assert.equal(migratedAgain.dnaVault?.length || 0, vaultCountAfterFirst);
});

test('UX Phase 3.1: computeGlyphRenderMetrics prevents double-slanting learned glyphs while slanting unlearned glyphs', async () => {
  const { computeGlyphRenderMetrics } = await import('../src/engine/handwritingLayout');
  const styleDNA = { widthScale: 1.15, slantDeg: -6.5 };

  const learned = computeGlyphRenderMetrics({
    label: 'ב',
    aspectRatio: 0.42,
    baselineRatio: 0.74,
    sizePx: 30,
    styleDNA,
    isLearned: true,
  });
  assert.equal(learned.effectiveSlantDeg, 0, 'Learned glyphs must NOT be double-slanted');
  assert.equal(learned.widthPx, Math.round(30 * 0.42), 'Learned glyphs keep their natural aspectRatio without widthScale distortion');

  const unlearned = computeGlyphRenderMetrics({
    label: 'ג',
    aspectRatio: 0.42,
    baselineRatio: 0.74,
    sizePx: 30,
    styleDNA,
    isLearned: false,
  });
  assert.equal(unlearned.effectiveSlantDeg, -6.5, 'Unlearned fallback glyphs inherit styleDNA.slantDeg');
  assert.equal(unlearned.widthPx, Math.round(30 * 0.42 * 1.15), 'Unlearned fallback glyphs apply styleDNA.widthScale');

  const learnedWithOverride = computeGlyphRenderMetrics({
    label: 'ב',
    aspectRatio: 0.42,
    baselineRatio: 0.74,
    sizePx: 30,
    styleDNA,
    isLearned: true,
    overrideSlantDeg: -2.5,
  });
  assert.equal(learnedWithOverride.effectiveSlantDeg, 4, 'Explicit slant override applies only the delta to learned glyphs');
});

test('UX Phase 3.2: computeCharGapPx scales with spacingMetrics.letterSpacing and sizePx', async () => {
  const { computeCharGapPx } = await import('../src/engine/handwritingLayout');
  const tight = computeCharGapPx(28, 'medium', { letterSpacing: 1.2 });
  const loose = computeCharGapPx(28, 'medium', { letterSpacing: 5.5 });
  assert.ok(loose > tight + 2, `Loose letterSpacing (${loose}) must produce a wider char gap than tight (${tight})`);
});

test('UX Phase 3.3: exportPage layoutExportTokenForParity matches PersonalInkText shared layout metrics 1:1', async () => {
  const { computeCharGapPx, computeGlyphRenderMetrics } = await import('../src/engine/handwritingLayout');
  const { layoutExportTokenForParity } = await import('../src/engine/exportPage');

  let dna = createInitialDNAStore();
  // Learn only ב so 'בג' mixes a learned glyph (ב) and an unlearned glyph (ג)
  dna = learnBoxedGlyphs(dna, [
    {
      char: 'ב',
      strokes: [[{ x: 100, y: 40 }, { x: 64, y: 40 }, { x: 64, y: 90 }, { x: 100, y: 90 }]],
      boxWidth: 144,
      boxHeight: 144,
    },
  ]);
  dna.styleDNA = { ...dna.styleDNA, slantDeg: -7, widthScale: 1.12 };
  dna.spacingMetrics = { ...dna.spacingMetrics, letterSpacing: 4.8 };

  const sizePx = 32;
  const exportLayout = layoutExportTokenForParity('בג', sizePx, dna, 0);
  const expectedCharGap = computeCharGapPx(sizePx, 'medium', dna.spacingMetrics);

  assert.equal(exportLayout.charGapPx, expectedCharGap, 'Export must use shared computeCharGapPx instead of hardcoded 2.2px');
  assert.equal(exportLayout.glyphs.length, 2);

  // Learned ב: zero slant in export, exact width & baselineShift match with screen core
  const betVariant = dna.glyphs['ב'].variants[0];
  const screenBet = computeGlyphRenderMetrics({
    label: 'ב',
    aspectRatio: betVariant.aspectRatio,
    baselineRatio: betVariant.baselineRatio,
    sizePx,
    styleDNA: dna.styleDNA,
    isLearned: true,
  });
  assert.equal(exportLayout.glyphs[0].widthPx, screenBet.widthPx);
  assert.equal(exportLayout.glyphs[0].baselineShiftPx, screenBet.baselineShiftPx);
  assert.equal(exportLayout.glyphs[0].effectiveSlantDeg, 0);

  // Unlearned ג: inherits styleDNA slant & widthScale identically to screen core
  const gimelVariant = dna.glyphs['ג'].variants[0];
  const screenGimel = computeGlyphRenderMetrics({
    label: 'ג',
    aspectRatio: gimelVariant.aspectRatio,
    baselineRatio: gimelVariant.baselineRatio,
    sizePx,
    styleDNA: dna.styleDNA,
    isLearned: false,
  });
  assert.equal(exportLayout.glyphs[1].widthPx, screenGimel.widthPx);
  assert.equal(exportLayout.glyphs[1].baselineShiftPx, screenGimel.baselineShiftPx);
  assert.equal(exportLayout.glyphs[1].effectiveSlantDeg, -7);
});

test('UX Phase 4.1: v3 migration runs automatically on load, rescales glyphs/pairs/words, keeps version=3 across saves, and never duplicates vault backups', async () => {
  const {
    CANONICAL_BASELINE_Y,
    DNA_STORE_SCHEMA_VERSION,
    HANDWRITING_METRICS_VERSION,
    loadDNAStore,
    saveDNAStore,
    importDNAStoreFromJson,
  } = await import('../src/engine/handwritingDNA');

  const storage = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
      removeItem: (k: string) => {
        storage.delete(k);
      },
    },
  };

  try {
    // Seed a legacy v2 profile with oversized glyph, pair, and word variants
    const legacy = createInitialDNAStore();
    legacy.version = 2;
    legacy.glyphs['ב'] = {
      char: 'ב',
      score: 80,
      status: 'חזקה',
      isUserLearned: true,
      variants: [
        {
          strokes: [[[0.1, 0.08, 1], [0.9, 0.08, 1], [0.9, 0.88, 1], [0.1, 0.88, 1]]],
          aspectRatio: 0.9,
          baselineRatio: 0.88,
          pointCount: 4,
          source: 'box',
          createdAt: 1000,
        },
      ],
    };
    legacy.pairUnits['של'] = {
      pair: 'של',
      score: 78,
      createdAt: 1000,
      variants: [
        {
          strokes: [[[0.1, 0.06, 1], [0.9, 0.06, 1], [0.9, 0.90, 1]]],
          aspectRatio: 1.4,
          baselineRatio: 0.9,
          pointCount: 3,
          source: 'line-pair',
          createdAt: 1000,
        },
      ],
    };
    legacy.wordUnits['שמש'] = {
      word: 'שמש',
      score: 82,
      createdAt: 1000,
      variants: [
        {
          strokes: [[[0.05, 0.10, 1], [0.95, 0.10, 1], [0.95, 0.90, 1]]],
          aspectRatio: 2.1,
          baselineRatio: 0.9,
          pointCount: 3,
          source: 'line-word',
          createdAt: 1000,
        },
      ],
    };
    storage.set('ketavli_handwriting_dna_v4', JSON.stringify(legacy));

    // Load 1: triggers v3 migration once
    const loaded1 = loadDNAStore();
    assert.equal(loaded1.version, HANDWRITING_METRICS_VERSION);
    assert.equal(DNA_STORE_SCHEMA_VERSION, 3);
    assert.equal(loaded1.dnaVault.length, 1, 'First migration must create exactly 1 vault backup');

    const betYs = loaded1.glyphs['ב'].variants[0].strokes.flatMap((s) => s.map((p) => p[1]));
    assert.ok(Math.abs(Math.max(...betYs) - Math.min(...betYs) - 0.4) < 0.03);
    assert.equal(loaded1.glyphs['ב'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);

    const pairYs = loaded1.pairUnits['של'].variants[0].strokes.flatMap((s) => s.map((p) => p[1]));
    assert.ok(Math.abs(Math.max(...pairYs) - Math.min(...pairYs) - 0.56) < 0.04, 'Ascender pair של must rescale to ~0.56 EM');
    assert.equal(loaded1.pairUnits['של'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);

    const wordYs = loaded1.wordUnits['שמש'].variants[0].strokes.flatMap((s) => s.map((p) => p[1]));
    assert.ok(Math.abs(Math.max(...wordYs) - Math.min(...wordYs) - 0.4) < 0.03, 'Standard word שמש must rescale to ~0.40 EM');
    assert.equal(loaded1.wordUnits['שמש'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);

    // Save + Reload 2 + Reload 3: version stays 3, vault backup count never grows
    saveDNAStore(loaded1);
    const loaded2 = loadDNAStore();
    assert.equal(loaded2.version, HANDWRITING_METRICS_VERSION);
    assert.equal(loaded2.dnaVault.length, 0, 'localStorage stores slim store without vault, and no new backup is created');
    const loaded3 = loadDNAStore();
    assert.equal(loaded3.version, HANDWRITING_METRICS_VERSION);
    assert.equal(loaded3.dnaVault.length, 0);

    // Also verify importDNAStoreFromJson migrates legacy v2 JSON
    const imported = importDNAStoreFromJson(JSON.stringify(legacy));
    assert.ok(imported !== null);
    assert.equal(imported!.version, HANDWRITING_METRICS_VERSION);
    assert.equal(imported!.wordUnits['שמש'].variants[0].baselineRatio, CANONICAL_BASELINE_Y);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('UX Phase 4.2: Descender letters (ק, ך, ן, ף, ץ, g, j, p, q, y) render with 0px extra downward shift at baseline 0.74', async () => {
  const { computeGlyphRenderMetrics } = await import('../src/engine/handwritingLayout');
  const styleDNA = { widthScale: 1, slantDeg: 0 };

  for (const ch of ['ק', 'ך', 'ן', 'ף', 'ץ', 'g', 'j', 'p', 'q', 'y', 'שק', 'כך']) {
    const metrics = computeGlyphRenderMetrics({
      label: ch,
      aspectRatio: 0.45,
      baselineRatio: 0.74,
      sizePx: 22,
      styleDNA,
      isLearned: true,
    });
    assert.equal(
      metrics.baselineShiftPx,
      0,
      `Descender "${ch}" must have 0px baselineShiftPx at canonical 0.74 (was +3px before fix), got ${metrics.baselineShiftPx}`,
    );
  }
});

test('UX Phase 4.3: Shared computeProportionalWordSlots aligns UI slots with engine cutting for "אני כותב מחברת של אל על" (6/6 words)', async () => {
  const { computeProportionalWordSlots } = await import('../src/engine/handwritingLayout');
  const sentence = 'אני כותב מחברת של אל על';
  const tokens = sentence.split(/\s+/);
  const canvasWidth = 640;
  const slots = computeProportionalWordSlots(tokens, canvasWidth, true, 0.04);

  assert.equal(slots.length, 6);
  // Longer word "מחברת" (5 chars) must get strictly wider slot than "אל" (2 chars)
  assert.ok(slots[2].widthPct > slots[4].widthPct * 2, 'Slot for מחברת must be >2x wider than slot for אל');

  // Synthesize strokes written right inside each visual slot
  const strokes: RawStroke[] = [];
  for (const slot of slots) {
    const chars = Array.from(slot.token);
    const pad = 4;
    const innerW = Math.max(8, slot.maxX - slot.minX - pad * 2);
    const step = innerW / chars.length;
    for (let i = 0; i < chars.length; i++) {
      const xRight = slot.maxX - pad - i * step - 1;
      const xLeft = Math.max(slot.minX + pad, xRight - Math.max(4, step - 3));
      strokes.push([
        { x: xRight, y: 70, p: 0.6 },
        { x: xLeft, y: 70, p: 0.6 },
        { x: xLeft, y: 120, p: 0.6 },
        { x: xRight, y: 120, p: 0.6 },
      ]);
    }
  }

  const res = learnWordOrLineSample(
    createInitialDNAStore(),
    sentence,
    strokes,
    205,
    'rtl',
    { wordSlots: slots.map(({ minX, maxX }) => ({ minX, maxX })) },
  );

  assert.equal(res.lastDelta?.didLearnAnything, true);
  for (const tok of tokens) {
    assert.ok(res.wordUnits[tok], `Expected word "${tok}" to be learned from its proportional slot`);
  }
});

test('UX Phase 4.4: captureGeometry anchors descender-heavy lines to guide baseline and preserves 30% taller ש identically in pad and line', async () => {
  const { createDefaultCaptureGeometry, CANONICAL_BASELINE_Y } = await import('../src/engine/handwritingDNA');

  // 1. Descender-heavy line "ק ך ן ף ץ ב" on a 205px guided studio canvas
  const lineH = 205;
  const lineGeo = createDefaultCaptureGeometry(lineH); // baselineY = 143.5, xHeightPx = 73.8
  const guideTopY = lineGeo.baselineY - lineGeo.xHeightPx;
  const descBottomY = lineGeo.baselineY + lineGeo.xHeightPx * 0.4;

  const descLetter = (x: number): RawStroke => [
    { x: x + 28, y: guideTopY, p: 0.6 },
    { x, y: guideTopY, p: 0.6 },
    { x, y: descBottomY, p: 0.6 },
  ];
  const betOnGuide: RawStroke = [
    { x: 98, y: guideTopY, p: 0.6 },
    { x: 70, y: guideTopY, p: 0.6 },
    { x: 70, y: lineGeo.baselineY, p: 0.6 },
    { x: 98, y: lineGeo.baselineY, p: 0.6 },
  ];

  const descLineRes = learnWordOrLineSample(
    createInitialDNAStore(),
    'ק ך ן ף ץ ב',
    [descLetter(470), descLetter(390), descLetter(310), descLetter(230), descLetter(150), betOnGuide],
    lineH,
    'rtl',
    { captureGeometry: lineGeo },
  );

  const betYs = descLineRes.glyphs['ב'].variants[0].strokes.flatMap((s) => s.map((p) => p[1]));
  const betMaxY = Math.max(...betYs);
  assert.ok(
    Math.abs(betMaxY - CANONICAL_BASELINE_Y) < 0.03,
    `ב on descender-heavy guided line must sit at baseline ~0.74 (not 0.60), got ${betMaxY.toFixed(3)}`,
  );

  // 2. 30% taller ש in guided single-letter pad vs. guided studio line -> both land at ~0.52 EM
  const padH = 144;
  const padGeo = { baselineY: padH * 0.74, xHeightPx: padH * 0.4, emSizePx: padH };
  const tallShinPad: RawStroke = [
    { x: 95, y: padGeo.baselineY - padGeo.xHeightPx * 1.3, p: 0.6 },
    { x: 50, y: padGeo.baselineY - padGeo.xHeightPx * 1.3, p: 0.6 },
    { x: 50, y: padGeo.baselineY, p: 0.6 },
    { x: 95, y: padGeo.baselineY, p: 0.6 },
  ];
  const padVar = normalizeBoxStrokesToVariant([tallShinPad], padH, padH, 'box', padGeo, 'ש')!;
  const padSpan =
    Math.max(...padVar.strokes.flatMap((s) => s.map((p) => p[1]))) -
    Math.min(...padVar.strokes.flatMap((s) => s.map((p) => p[1])));

  const tallShinLine: RawStroke = [
    { x: 240, y: lineGeo.baselineY - lineGeo.xHeightPx * 1.3, p: 0.6 },
    { x: 190, y: lineGeo.baselineY - lineGeo.xHeightPx * 1.3, p: 0.6 },
    { x: 190, y: lineGeo.baselineY, p: 0.6 },
    { x: 240, y: lineGeo.baselineY, p: 0.6 },
  ];
  const lineRes = learnWordOrLineSample(
    createInitialDNAStore(),
    'ש',
    [tallShinLine],
    lineH,
    'rtl',
    { captureGeometry: lineGeo },
  );
  const lineVar = lineRes.glyphs['ש'].variants[0];
  const lineSpan =
    Math.max(...lineVar.strokes.flatMap((s) => s.map((p) => p[1]))) -
    Math.min(...lineVar.strokes.flatMap((s) => s.map((p) => p[1])));

  assert.ok(Math.abs(padSpan - 0.52) < 0.03, `Guided pad 1.3x ש must preserve ~0.52 EM, got ${padSpan.toFixed(3)}`);
  assert.ok(Math.abs(lineSpan - 0.52) < 0.03, `Guided line 1.3x ש must preserve ~0.52 EM, got ${lineSpan.toFixed(3)}`);
  assert.ok(Math.abs(padSpan - lineSpan) < 0.02, `Pad (${padSpan.toFixed(3)}) and line (${lineSpan.toFixed(3)}) must match`);
});

test('Phase 2 (ו): Context-aware variant selection records prevChar/nextChar/position and picks matching context on render', async () => {
  const { selectBestGlyphVariant } = await import('../src/engine/handwritingDNA');

  // Learn word "אל" (compact ל after א) and word "של" (wide ל after ש)
  let store = createInitialDNAStore();
  const alef: RawStroke = [{ x: 260, y: 70 }, { x: 230, y: 70 }, { x: 230, y: 120 }];
  const lamedAfterAlef: RawStroke = [{ x: 205, y: 40 }, { x: 205, y: 120 }, { x: 185, y: 120 }]; // compact (~20px)
  store = learnWordOrLineSample(store, 'אל', [alef, lamedAfterAlef], 205, 'rtl');

  const shin: RawStroke = [{ x: 280, y: 70 }, { x: 245, y: 70 }, { x: 245, y: 120 }, { x: 280, y: 120 }];
  const lamedAfterShin: RawStroke = [{ x: 215, y: 40 }, { x: 215, y: 120 }, { x: 175, y: 120 }]; // wide (~40px)
  store = learnWordOrLineSample(store, 'של', [shin, lamedAfterShin], 205, 'rtl');

  const lamedVars = store.glyphs['ל'].variants;
  assert.ok(lamedVars.length >= 2, 'Expected at least 2 contextual variants for ל');
  assert.ok(
    lamedVars.some((v) => v.context?.prevChar === 'א' && v.context?.position === 'end'),
    'Variant from "אל" must record prevChar=א and position=end',
  );
  assert.ok(
    lamedVars.some((v) => v.context?.prevChar === 'ש' && v.context?.position === 'end'),
    'Variant from "של" must record prevChar=ש and position=end',
  );

  const pickedForAlef = selectBestGlyphVariant(lamedVars, 0, { prevChar: 'א', position: 'end' });
  const pickedForShin = selectBestGlyphVariant(lamedVars, 0, { prevChar: 'ש', position: 'end' });
  assert.equal(pickedForAlef.context?.prevChar, 'א', 'Must prefer ל variant written after א');
  assert.equal(pickedForShin.context?.prevChar, 'ש', 'Must prefer ל variant written after ש');
});

test('Phase 2 (ח): synthesizeMissingHebrewGlyph builds ך/ף/ץ/ן/ז/ד from user donor strokes and yields to real user letters', async () => {
  const { synthesizeMissingHebrewGlyph } = await import('../src/engine/hebrewGlyphSynthesis');
  const { layoutExportTokenForParity } = await import('../src/engine/exportPage');
  const { CANONICAL_BASELINE_Y } = await import('../src/engine/handwritingDNA');

  let store = createInitialDNAStore();
  store = learnBoxedGlyphs(store, [
    { char: 'ר', strokes: [[{ x: 40, y: 50 }, { x: 90, y: 50 }, { x: 90, y: 105 }]], boxWidth: 144, boxHeight: 144 },
    { char: 'פ', strokes: [[{ x: 50, y: 70 }, { x: 40, y: 50 }, { x: 90, y: 50 }, { x: 90, y: 105 }, { x: 50, y: 105 }]], boxWidth: 144, boxHeight: 144 },
    { char: 'צ', strokes: [[{ x: 45, y: 50 }, { x: 85, y: 105 }], [{ x: 85, y: 50 }, { x: 65, y: 78 }]], boxWidth: 144, boxHeight: 144 },
    { char: 'ו', strokes: [[{ x: 72, y: 50 }, { x: 70, y: 105 }]], boxWidth: 144, boxHeight: 144 },
  ]);

  for (const target of ['ך', 'ף', 'ץ', 'ן'] as const) {
    const synth = synthesizeMissingHebrewGlyph(target, store);
    assert.ok(synth !== null, `Expected synthesized glyph for missing "${target}"`);
    assert.equal(synth!.variant.baselineRatio, CANONICAL_BASELINE_Y);
    const maxY = Math.max(...synth!.variant.strokes.flatMap((s) => s.map((p) => p[1])));
    assert.ok(maxY >= 0.85, `Synthesized descender "${target}" must extend below baseline (>=0.85), got ${maxY}`);
  }

  assert.ok(synthesizeMissingHebrewGlyph('ז', store) !== null, 'Expected synthesized ז from ו');
  assert.ok(synthesizeMissingHebrewGlyph('ד', store) !== null, 'Expected synthesized ד from ר');

  // Export layout uses synthesized user strokes (isLearned = true) for unlearned ך
  const exportLayout = layoutExportTokenForParity('ך', 28, store, 0);
  assert.equal(exportLayout.glyphs[0].isLearned, true, 'Synthesized ך must render as user-derived ink');

  // Once user actually writes ך, synthesizeMissingHebrewGlyph must return null so real ink wins
  store = learnBoxedGlyphs(store, [
    { char: 'ך', strokes: [[{ x: 40, y: 45 }, { x: 90, y: 45 }, { x: 90, y: 130 }]], boxWidth: 144, boxHeight: 144 },
  ]);
  assert.equal(synthesizeMissingHebrewGlyph('ך', store), null, 'Real user-learned ך must override synthesis');
});

test('Phase 2 (א): Pre-write prediction compares synthesized model against actual ink, flags worstChars, and drives empirical fidelityScore', async () => {
  const { createDefaultCaptureGeometry } = await import('../src/engine/handwritingDNA');
  const lineH = 205;
  const geo = createDefaultCaptureGeometry(lineH);
  const topY = geo.baselineY - geo.xHeightPx;

  const makeBoxChar = (x: number, w: number, h: number): RawStroke => [
    { x: x + w, y: geo.baselineY - h, p: 0.6 },
    { x, y: geo.baselineY - h, p: 0.6 },
    { x, y: geo.baselineY, p: 0.6 },
    { x: x + w, y: geo.baselineY, p: 0.6 },
  ];

  // Seed initial learned model for ב and ג
  let store = learnWordOrLineSample(
    createInitialDNAStore(),
    'ב ג',
    [makeBoxChar(320, 42, geo.xHeightPx), makeBoxChar(200, 38, geo.xHeightPx)],
    lineH,
    'rtl',
    { captureGeometry: geo },
  );

  // Sample 1: matches predicted ב and ג closely -> high matchScore, no worstChars
  const matched = learnWordOrLineSample(
    store,
    'ב ג',
    [makeBoxChar(320, 43, geo.xHeightPx), makeBoxChar(200, 38, geo.xHeightPx)],
    lineH,
    'rtl',
    { captureGeometry: geo },
  );
  const matchedReport = matched.lastDelta?.predictionReport;
  assert.ok(matchedReport !== undefined, 'Prediction report must be generated for already-learned characters');
  assert.equal(matchedReport!.comparedCharsCount, 2);
  assert.ok(matchedReport!.matchScore >= 85, `Expected high matchScore (>=85), got ${matchedReport!.matchScore}`);
  assert.equal(matchedReport!.worstChars.length, 0);
  assert.equal(matched.predictionFidelity?.sampleCount, 1);

  // Sample 2: ב diverges dramatically (1.55x taller & 2x wider), ג stays consistent -> ב flagged in worstChars & recommendedStep
  const diverged = learnWordOrLineSample(
    matched,
    'ב ג',
    [makeBoxChar(320, 88, geo.xHeightPx * 1.55), makeBoxChar(160, 38, geo.xHeightPx)],
    lineH,
    'rtl',
    { captureGeometry: geo },
  );
  const divergedReport = diverged.lastDelta?.predictionReport;
  assert.ok(divergedReport !== undefined);
  assert.ok(
    divergedReport!.matchScore < matchedReport!.matchScore - 15,
    `Diverged ink (${divergedReport!.matchScore}) must score much lower than matched ink (${matchedReport!.matchScore})`,
  );
  assert.ok(divergedReport!.worstChars.includes('ב'), 'Divergent ב must be flagged in worstChars');
  assert.ok(diverged.recommendedStep.includes('ב'), 'Divergent ב must be surfaced into recommendedStep');
  assert.equal(diverged.predictionFidelity?.sampleCount, 2);
  void topY;
});

test('Phase 3 (ג): Pen dynamics capture speed/pace/tilt, separate neat vs fast writing, and avoid 0.8 pressure ceiling', async () => {
  const {
    computeDynamicStrokeWidth,
    extractQuantizedPenTilt,
    summarizeStrokeDynamics,
  } = await import('../src/engine/penCalibration');

  // 1. Tilt extraction works for both W3C tiltX/tiltY and Safari altitude/azimuth, and ignores mouse
  assert.deepEqual(extractQuantizedPenTilt({ pointerType: 'pen', tiltX: 18.4, tiltY: -12.6 }), { tx: 18, ty: -13 });
  const safariTilt = extractQuantizedPenTilt({ pointerType: 'pen', altitudeAngle: Math.PI / 4, azimuthAngle: 0 });
  assert.ok(typeof safariTilt.tx === 'number' && safariTilt.tx > 30, 'Safari altitude/azimuth must convert to tilt degrees');
  assert.deepEqual(extractQuantizedPenTilt({ pointerType: 'mouse', tiltX: 25, tiltY: 10 }), {});

  // 2. Dynamic width continues scaling past 0.8 pressure and thins on fast flicks
  const w08 = computeDynamicStrokeWidth(3.0, 0.8, 0.4);
  const w098 = computeDynamicStrokeWidth(3.0, 0.98, 0.4);
  assert.ok(w098 > w08 + 0.25, `Width must keep scaling past 0.8 pressure (${w08.toFixed(2)} -> ${w098.toFixed(2)})`);
  const wSlow = computeDynamicStrokeWidth(3.0, 0.6, 0.15);
  const wFast = computeDynamicStrokeWidth(3.0, 0.6, 1.35);
  assert.ok(wSlow > wFast + 0.3, `Slow stroke (${wSlow.toFixed(2)}) must be thicker than fast flick (${wFast.toFixed(2)})`);

  // 3. Neat vs fast writing pace recorded on GlyphVariant.dynamics
  const neatStroke: RawStroke = [
    { x: 40, y: 50, p: 0.5, t: 0, tx: 15, ty: -10 },
    { x: 90, y: 50, p: 0.55, t: 250, tx: 15, ty: -10 },
    { x: 90, y: 100, p: 0.6, t: 500, tx: 15, ty: -10 },
  ]; // 100px / 500ms = 0.20 px/ms -> neat
  const fastStroke: RawStroke = [
    { x: 40, y: 50, p: 0.5, t: 0, tx: 22, ty: -8 },
    { x: 90, y: 50, p: 0.55, t: 50, tx: 22, ty: -8 },
    { x: 90, y: 100, p: 0.6, t: 100, tx: 22, ty: -8 },
  ]; // 100px / 100ms = 1.00 px/ms -> fast

  assert.equal(summarizeStrokeDynamics([neatStroke])?.pace, 'neat');
  assert.equal(summarizeStrokeDynamics([fastStroke])?.pace, 'fast');

  const neatVar = normalizeBoxStrokesToVariant([neatStroke], 144, 144, 'box', undefined, 'ב')!;
  const fastVar = normalizeBoxStrokesToVariant([fastStroke], 144, 144, 'box', undefined, 'ב')!;
  assert.equal(neatVar.dynamics?.pace, 'neat');
  assert.equal(fastVar.dynamics?.pace, 'fast');
  assert.ok((neatVar.dynamics?.avgTiltDeg ?? 0) > 10);
});

test('Phase 3 (ד): Per-device passive & explicit pressure calibration unifies different stylus curves', async () => {
  const {
    applyExplicitPenCalibration,
    createEmptyPenCalibration,
    normalizeCalibratedPressure,
    recordPenPressureSample,
  } = await import('../src/engine/penCalibration');

  // Simulate two devices with very different hardware pressure curves:
  // Device A (light Apple Pencil): typical pressures 0.12 .. 0.48 (median ~0.30)
  // Device B (heavy S Pen): typical pressures 0.40 .. 0.92 (median ~0.66)
  const devA = createEmptyPenCalibration('ipad-apple-pencil');
  const devB = createEmptyPenCalibration('galaxy-s-pen');
  for (let i = 0; i < 40; i++) {
    const frac = i / 39;
    recordPenPressureSample(0.12 + frac * 0.36, devA);
    recordPenPressureSample(0.40 + frac * 0.52, devB);
  }

  const normMedA = normalizeCalibratedPressure(0.30, devA);
  const normMedB = normalizeCalibratedPressure(0.66, devB);
  assert.ok(
    Math.abs(normMedA - 0.5) < 0.08 && Math.abs(normMedB - 0.5) < 0.08,
    `Both devices' median pressure must normalize near 0.50 (got A=${normMedA}, B=${normMedB})`,
  );

  const explicit = applyExplicitPenCalibration(0.18, 0.42, 0.78, createEmptyPenCalibration('test-pen'));
  assert.ok(normalizeCalibratedPressure(0.18, explicit) < 0.2);
  assert.ok(Math.abs(normalizeCalibratedPressure(0.42, explicit) - 0.5) < 0.02);
  assert.ok(normalizeCalibratedPressure(0.78, explicit) > 0.85);
});

test('Phase 3 (ב): Blind test picks eligible words, tracks foolRatePct, and queues flagged telltale letters for refinement', async () => {
  const { pickBlindTestTrial, recordBlindTestResult } = await import('../src/engine/handwritingDNA');

  let store = createInitialDNAStore();
  // Learn word "אל" (creates both wordUnits['אל'] and user-learned glyphs 'א', 'ל')
  const alef: RawStroke = [{ x: 260, y: 70 }, { x: 230, y: 70 }, { x: 230, y: 120 }];
  const lamed: RawStroke = [{ x: 205, y: 40 }, { x: 205, y: 120 }, { x: 180, y: 120 }];
  store = learnWordOrLineSample(store, 'אל', [alef, lamed], 205, 'rtl');

  const trial = pickBlindTestTrial(store, 42);
  assert.ok(trial !== null, 'Must pick an eligible blind test trial for learned word "אל"');
  assert.equal(trial!.word, 'אל');
  assert.ok(trial!.realOnSide === 'A' || trial!.realOnSide === 'B');

  // Trial 1: synthesis fooled user -> foolRatePct = 100%
  store = recordBlindTestResult(store, { word: 'אל', fooledUser: true });
  assert.equal(store.blindTestStats?.totalTrials, 1);
  assert.equal(store.blindTestStats?.foolRatePct, 100);

  // Trial 2: user spotted fake and tapped telltale 'ל' -> foolRatePct = 50%, 'ל' score lowered & queued in recommendedStep
  const lamedScoreBefore = store.glyphs['ל'].score;
  store = recordBlindTestResult(store, { word: 'אל', fooledUser: false, telltaleChar: 'ל' });
  assert.equal(store.blindTestStats?.totalTrials, 2);
  assert.equal(store.blindTestStats?.foolRatePct, 50);
  assert.ok(store.blindTestStats!.flaggedChars.includes('ל'));
  assert.ok(store.glyphs['ל'].score < lamedScoreBefore, 'Flagged telltale letter score must be lowered for re-learning');
  assert.ok(store.recommendedStep.includes('ל'), 'Flagged telltale letter must be queued in recommendedStep');
});

test('Universal 1: English tracks both a-z and A-Z (52 chars), learns English letter pairs, and bridges homomorphic cases (c <-> C)', async () => {
  const { synthesizeMissingEnglishGlyph } = await import('../src/engine/englishGlyphSynthesis');
  const { pickAdaptiveTrainingTarget } = await import('../src/engine/handwritingDNA');
  const { layoutExportTokenForParity } = await import('../src/engine/exportPage');

  let store = createInitialDNAStore();
  assert.equal(store.categoryProgress.english.total, 52, 'English progress must track all 52 lowercase + uppercase letters');

  // Learn word "Thin" in LTR: T (cap), h, i, n
  const capT: RawStroke = [{ x: 40, y: 35 }, { x: 74, y: 35 }, { x: 57, y: 35 }, { x: 57, y: 120 }];
  const lowH: RawStroke = [{ x: 92, y: 35 }, { x: 92, y: 120 }, { x: 118, y: 75 }, { x: 118, y: 120 }];
  const lowI: RawStroke = [{ x: 138, y: 72 }, { x: 138, y: 120 }];
  const lowN: RawStroke = [{ x: 160, y: 72 }, { x: 160, y: 120 }, { x: 188, y: 75 }, { x: 188, y: 120 }];

  store = learnWordOrLineSample(store, 'Thin', [capT, lowH, lowI, lowN], 205, 'ltr');
  assert.equal(store.glyphs['T']?.isUserLearned, true, 'Uppercase T must be learned and tracked');
  assert.equal(store.glyphs['h']?.isUserLearned, true);
  assert.equal(store.glyphs['i']?.isUserLearned, true);
  assert.equal(store.glyphs['n']?.isUserLearned, true);
  assert.equal(store.categoryProgress.english.learned, 4, 'categoryProgress.english must count both T and h,i,n');
  assert.ok(store.pairUnits['Th'], 'English pair "Th" must be learned');
  assert.ok(store.pairUnits['in'], 'English pair "in" must be learned');

  // Export uses learned English pair "in" inside "win" (so 2 items: 'w' + pair 'in', instead of 3 single chars)
  const winExport = layoutExportTokenForParity('win', 28, store, 0);
  assert.equal(winExport.glyphs.length, 2, 'Export must use learned English pair "in"');
  assert.equal(winExport.glyphs[1].label, 'in');
  assert.equal(winExport.glyphs[1].isMultiUnit, true);

  // Homomorphic case synthesis: learn lowercase 'c' -> synthesizes uppercase 'C' at ~0.56 EM cap height
  store = learnBoxedGlyphs(store, [
    { char: 'c', strokes: [[{ x: 90, y: 65 }, { x: 55, y: 65 }, { x: 55, y: 110 }, { x: 90, y: 110 }]], boxWidth: 144, boxHeight: 144 },
  ]);
  const synthC = synthesizeMissingEnglishGlyph('C', store);
  assert.ok(synthC !== null, 'Expected uppercase C to be synthesized from user-learned lowercase c');
  const cYs = synthC!.variant.strokes.flatMap((s) => s.map((p) => p[1]));
  const cSpan = Math.max(...cYs) - Math.min(...cYs);
  assert.ok(Math.abs(cSpan - 0.56) < 0.04, `Synthesized uppercase C must scale to ~0.56 EM cap-height, got ${cSpan.toFixed(3)}`);

  // Adaptive target for English stays in 'english' category
  const enTarget = pickAdaptiveTrainingTarget(store, 'english');
  assert.equal(enTarget.category, 'english');
});

test('Universal 2: Punctuation (leading/trailing/standalone), function calls f(x), decimals 3.14, and units 100% learn cleanly without losing brackets', async () => {
  const { normalizeWordToken } = await import('../src/engine/handwritingDNA');

  // 1. normalizeWordToken preserves internal balanced function parens while unwrapping outer prose parens/quotes
  assert.equal(normalizeWordToken('f(x)'), 'f(x)', 'Function call f(x) must keep its closing parenthesis');
  assert.equal(normalizeWordToken('sin(θ)'), 'sin(θ)', 'Function call sin(θ) must keep its closing parenthesis');
  assert.equal(normalizeWordToken('(x)'), 'x', 'Wrapping parens around (x) unwrap cleanly');
  assert.equal(normalizeWordToken('"שלום!"'), 'שלום', 'Wrapping quotes & exclamation unwrap cleanly');

  let store = createInitialDNAStore();

  // 2. Leading + trailing punctuation peeling on "(x)" learns '(', 'x', and ')'
  const openP: RawStroke = [{ x: 55, y: 40 }, { x: 42, y: 80 }, { x: 55, y: 125 }];
  const charX1: RawStroke = [{ x: 75, y: 68 }, { x: 105, y: 118 }];
  const charX2: RawStroke = [{ x: 105, y: 68 }, { x: 75, y: 118 }];
  const closeP: RawStroke = [{ x: 125, y: 40 }, { x: 138, y: 80 }, { x: 125, y: 125 }];
  store = learnWordOrLineSample(store, '(x)', [openP, charX1, charX2, closeP], 205, 'ltr');
  assert.equal(store.glyphs['(']?.isUserLearned, true, 'Leading "(" must be peeled and learned');
  assert.equal(store.glyphs[')']?.isUserLearned, true, 'Trailing ")" must be peeled and learned');
  assert.equal(store.glyphs['x']?.isUserLearned, true, 'Core "x" must be learned');

  // 3. Multi-stroke exclamation mark in "שלום!" peels both bar + dot together without leaving debris
  const shin: RawStroke = [{ x: 320, y: 70 }, { x: 290, y: 70 }, { x: 290, y: 120 }, { x: 320, y: 120 }];
  const lamed: RawStroke = [{ x: 270, y: 38 }, { x: 270, y: 120 }, { x: 250, y: 120 }];
  const vav: RawStroke = [{ x: 232, y: 70 }, { x: 230, y: 120 }];
  const finalMem: RawStroke = [{ x: 210, y: 70 }, { x: 180, y: 70 }, { x: 180, y: 120 }, { x: 210, y: 120 }];
  const exclBar: RawStroke = [{ x: 152, y: 45 }, { x: 152, y: 100 }];
  const exclDot: RawStroke = [{ x: 151, y: 114 }, { x: 153, y: 118 }];
  store = learnWordOrLineSample(store, 'שלום!', [shin, lamed, vav, finalMem, exclBar, exclDot], 205, 'rtl');
  assert.equal(store.glyphs['!']?.isUserLearned, true, 'Multi-stroke "!" must be peeled and learned');
  assert.ok((store.glyphs['!'].variants[0]?.strokes.length ?? 0) === 2, '"!" variant must keep both bar and dot strokes');
  assert.ok(store.wordUnits['שלום'], 'Core word "שלום" must be saved cleanly without punctuation');

  // 4. Function token "f(a)" and decimal "3.14" learn every constituent character including '.', '(', ')'
  const fSt: RawStroke = [{ x: 55, y: 38 }, { x: 45, y: 120 }];
  const pOpen: RawStroke = [{ x: 78, y: 40 }, { x: 68, y: 120 }];
  const aSt: RawStroke = [{ x: 96, y: 75 }, { x: 118, y: 75 }, { x: 118, y: 120 }, { x: 96, y: 120 }];
  const pClose: RawStroke = [{ x: 136, y: 40 }, { x: 146, y: 120 }];
  const d3: RawStroke = [{ x: 210, y: 50 }, { x: 234, y: 85 }, { x: 210, y: 120 }];
  const dot: RawStroke = [{ x: 248, y: 115 }, { x: 251, y: 118 }];
  const d1: RawStroke = [{ x: 268, y: 50 }, { x: 268, y: 120 }];
  const d4: RawStroke = [{ x: 290, y: 50 }, { x: 290, y: 95 }, { x: 316, y: 95 }, { x: 312, y: 120 }];

  store = learnWordOrLineSample(store, 'f(a) 3.14', [fSt, pOpen, aSt, pClose, d3, dot, d1, d4], 205, 'ltr');
  assert.equal(store.glyphs['f']?.isUserLearned, true);
  assert.equal(store.glyphs['a']?.isUserLearned, true);
  assert.equal(store.glyphs['3']?.isUserLearned, true);
  assert.equal(store.glyphs['.']?.isUserLearned, true, 'Decimal point inside 3.14 must be learned');
  assert.equal(store.glyphs['1']?.isUserLearned, true);
  assert.equal(store.glyphs['4']?.isUserLearned, true);
});

test('Universal 3: Math operators (-, =, +, ±, ≈) normalize to midline with healthy scores, never get pruned as flat, and formulaUnits export 1:1', async () => {
  const {
    CANONICAL_MIDLINE_Y,
    detectSuspiciousVariants,
    pruneFlatSuspiciousVariants,
  } = await import('../src/engine/handwritingDNA');
  const { computeGlyphRenderMetrics } = await import('../src/engine/handwritingLayout');
  const { layoutExportTokenForParity } = await import('../src/engine/exportPage');

  let store = createInitialDNAStore();

  // 1. Box-learn flat minus '-' and equals '=' -> anchored around midline ~0.54, healthy score >= 75, not flagged/pruned
  store = learnBoxedGlyphs(store, [
    { char: '-', strokes: [[{ x: 40, y: 72 }, { x: 100, y: 73 }]], boxWidth: 144, boxHeight: 144 },
    {
      char: '=',
      strokes: [
        [{ x: 40, y: 64 }, { x: 100, y: 64 }],
        [{ x: 40, y: 82 }, { x: 100, y: 82 }],
      ],
      boxWidth: 144,
      boxHeight: 144,
    },
  ]);

  assert.ok(store.glyphs['-'].score >= 75, `Expected healthy score for '-', got ${store.glyphs['-'].score}`);
  assert.ok(store.glyphs['='].score >= 75, `Expected healthy score for '=', got ${store.glyphs['='].score}`);
  const minusMidY = store.glyphs['-'].variants[0].strokes[0][0][1];
  assert.ok(Math.abs(minusMidY - CANONICAL_MIDLINE_Y) < 0.05, `Minus must normalize near midline 0.54, got ${minusMidY}`);

  // Canonical learned '-' must NOT be double-shifted by computeGlyphRenderMetrics
  const minusRender = computeGlyphRenderMetrics({
    label: '-',
    aspectRatio: store.glyphs['-'].variants[0].aspectRatio,
    baselineRatio: store.glyphs['-'].variants[0].baselineRatio,
    sizePx: 24,
    styleDNA: store.styleDNA,
    isLearned: true,
  });
  assert.equal(minusRender.baselineShiftPx, 0, 'Canonical learned "-" must have 0px extra vertical shift');

  // Must not be flagged or pruned as flat suspicious variant
  assert.equal(detectSuspiciousVariants(store).length, 0);
  assert.equal(pruneFlatSuspiciousVariants(store).removedCount, 0);

  // 2. Line-learn equation "+ - = ± ≈" -> all 5 operators accepted and scored >= 70
  const plusSt1: RawStroke = [{ x: 40, y: 90 }, { x: 70, y: 90 }];
  const plusSt2: RawStroke = [{ x: 55, y: 75 }, { x: 55, y: 105 }];
  const minusLine: RawStroke = [{ x: 110, y: 90 }, { x: 140, y: 91 }];
  const eq1: RawStroke = [{ x: 180, y: 84 }, { x: 212, y: 84 }];
  const eq2: RawStroke = [{ x: 180, y: 96 }, { x: 212, y: 96 }];
  const pm1: RawStroke = [{ x: 250, y: 82 }, { x: 280, y: 82 }];
  const pm2: RawStroke = [{ x: 265, y: 70 }, { x: 265, y: 94 }];
  const pm3: RawStroke = [{ x: 250, y: 102 }, { x: 280, y: 102 }];
  const ap1: RawStroke = [{ x: 320, y: 84 }, { x: 335, y: 80 }, { x: 352, y: 86 }];
  const ap2: RawStroke = [{ x: 320, y: 96 }, { x: 335, y: 92 }, { x: 352, y: 98 }];

  store = learnWordOrLineSample(
    store,
    '+ - = ± ≈',
    [plusSt1, plusSt2, minusLine, eq1, eq2, pm1, pm2, pm3, ap1, ap2],
    205,
    'ltr',
  );
  for (const op of ['+', '-', '=', '±', '≈'] as const) {
    assert.equal(store.glyphs[op]?.isUserLearned, true, `Operator "${op}" must be learned from equation line`);
    assert.ok((store.glyphs[op]?.score ?? 0) >= 70, `Operator "${op}" must receive healthy score (>=70), got ${store.glyphs[op]?.score}`);
  }

  // 3. 2D Formula Vault (`formulaUnits`) renders in exportPage layoutExportTokenForParity
  const num3: RawStroke = [{ x: 180, y: 25 }, { x: 205, y: 45 }, { x: 180, y: 65 }];
  const fracBar: RawStroke = [{ x: 165, y: 80 }, { x: 220, y: 80 }];
  const den7: RawStroke = [{ x: 178, y: 95 }, { x: 206, y: 95 }, { x: 188, y: 135 }];
  store = learn2DCompositeFormulaSample(store, '3 / 7', [num3, fracBar, den7], 360, 160);
  assert.ok(store.formulaUnits?.['3/7'], '2D fraction 3/7 must be stored in formulaUnits');

  const exportedFrac = layoutExportTokenForParity('3/7', 28, store, 0);
  assert.equal(exportedFrac.glyphs.length, 1, 'Saved 2D formula 3/7 must export as a single learned multiUnit');
  assert.equal(exportedFrac.glyphs[0].isLearned, true);
  assert.equal(exportedFrac.glyphs[0].isMultiUnit, true);
});

test('Unguided descender-heavy line (notebook without guide lines) anchors baseline to non-descender ב (~0.74)', () => {
  let store = createInitialDNAStore();
  // RTL order: ק, ך, ן, ף, ץ (descenders y: 100..170), ב (normal y: 100..140)
  // No captureGeometry passed — simulates freehand learning directly from notebook page.
  const kof: RawStroke = [{ x: 350, y: 100 }, { x: 325, y: 100 }, { x: 325, y: 140 }, { x: 345, y: 170 }];
  const khafSofit: RawStroke = [{ x: 295, y: 100 }, { x: 270, y: 100 }, { x: 270, y: 170 }];
  const nunSofit: RawStroke = [{ x: 240, y: 100 }, { x: 235, y: 170 }];
  const peSofit: RawStroke = [{ x: 205, y: 100 }, { x: 185, y: 100 }, { x: 185, y: 170 }];
  const tsadiSofit: RawStroke = [{ x: 155, y: 100 }, { x: 140, y: 135 }, { x: 140, y: 170 }];
  const bet: RawStroke = [{ x: 110, y: 100 }, { x: 85, y: 100 }, { x: 85, y: 140 }, { x: 112, y: 140 }];

  store = learnWordOrLineSample(
    store,
    'ק ך ן ף ץ ב',
    [kof, khafSofit, nunSofit, peSofit, tsadiSofit, bet],
    220,
    'rtl',
  );

  const betVar = store.glyphs['ב']?.variants?.find((v) => v.source === 'line-glyph') ?? store.glyphs['ב']?.variants?.[0];
  assert.ok(betVar, 'ב must be learned from unguided descender-heavy line');
  let betMaxY = -Infinity;
  for (const st of betVar!.strokes) {
    for (const pt of st) {
      if (pt[1] > betMaxY) betMaxY = pt[1];
    }
  }
  assert.ok(
    Math.abs(betMaxY - 0.74) <= 0.05,
    `Expected ב bottom near canonical 0.74 baseline even without guide lines, got ${betMaxY.toFixed(3)}`,
  );
});

test('Ink AI Bridge & Orchestrator: passes universal DNA telemetry, answers handwriting questions locally with default config, and attaches page ink on deictic prompts', async () => {
  const { buildHandwritingDnaPromptContext } = await import('../src/engine/handwritingInkBridge');
  const { orchestrateNotebookChat, shouldAttachPageImage } = await import('../src/engine/inkOrchestrator');
  const { DEFAULT_USER_AI_CONFIG } = await import('../src/engine/userAiProviders');
  const { DEFAULT_LOCAL_AI_CONFIG } = await import('../src/engine/localAiEngine');
  const { recordBlindTestResult } = await import('../src/engine/handwritingDNA');

  let store = createInitialDNAStore();
  const alef: RawStroke = [{ x: 260, y: 70 }, { x: 230, y: 70 }, { x: 230, y: 120 }];
  const lamed: RawStroke = [{ x: 205, y: 40 }, { x: 205, y: 120 }, { x: 180, y: 120 }];
  store = learnWordOrLineSample(store, 'אל', [alef, lamed], 205, 'rtl');
  store = recordBlindTestResult(store, { word: 'אל', fooledUser: true });

  const dnaCtxHe = buildHandwritingDnaPromptContext({
    dnaStore: store,
    pageStrokes: [alef, lamed],
    lang: 'he',
  });
  assert.ok(dnaCtxHe.includes('כיסוי תחומים בכתב היד'), 'DNA context must include universal domain coverage');
  assert.ok(dnaCtxHe.includes('/52'), 'DNA context must report 52-char English coverage');
  assert.ok(dnaCtxHe.includes('מבחן עיוור'), 'DNA context must include blind-test telemetry when present');
  assert.ok(dnaCtxHe.includes('מיקום כתב היד'), 'DNA context must include spatial ink map for page strokes');

  const { DEFAULT_AGENT_LEARNING_PROFILE } = await import('../src/engine/privacyVault');
  const { loadStudyMastery } = await import('../src/engine/studyMastery');

  // Default out-of-the-box config (activeProvider: 'local', routingMode: 'local-first', no Ollama)
  // must NEVER return null or throw — it must answer handwriting questions directly from DNA context.
  const res = await orchestrateNotebookChat({
    userAiConfig: { ...DEFAULT_USER_AI_CONFIG },
    localConfig: { ...DEFAULT_LOCAL_AI_CONFIG, ollamaEnabled: false },
    agentProfile: { ...DEFAULT_AGENT_LEARNING_PROFILE },
    studyMastery: loadStudyMastery(),
    lang: 'he',
    message: 'מה אתה יודע על כתב היד שלי?',
    actionType: 'chat',
    aiScope: 'page',
    courseTitle: 'פיזיקה 1',
    lectureTitle: 'אופטיקה',
    pageNotes: '',
    authorizedSources: [],
    handwritingDnaContext: dnaCtxHe,
  });

  assert.equal(res.source, 'local');
  if (res.source === 'local') {
    assert.ok(res.localResponse.explanation.includes('כיסוי תחומים בכתב היד'), 'Local Ink must report DNA domain coverage');
    assert.ok(res.localResponse.explanation.includes('מיקום כתב היד'), 'Local Ink must report detected page ink regions');
  }

  // Deictic prompts on an ink-only / sparse-typed page must attach full page ink image
  assert.equal(
    shouldAttachPageImage({
      message: 'תפתור את זה',
      actionType: 'chat',
      hasPageInkStrokes: true,
      hasLasso: false,
      hasAttachmentImage: false,
      hasSparseTypedNotes: true,
    }),
    true,
  );
  assert.equal(
    shouldAttachPageImage({
      message: 'תסביר את חוק סנל',
      actionType: 'chat',
      hasPageInkStrokes: true,
      hasLasso: false,
      hasAttachmentImage: false,
      hasSparseTypedNotes: false,
    }),
    false,
  );
});

test('Lab Audit Fixes: 13-token proportional slots, multi-variant box CaptureGeometry + pen dynamics, and includedCategories opt-out', async () => {
  const { computeProportionalWordSlots } = await import('../src/engine/handwritingLayout');
  const { learnMultipleVariantsInBox, updateStyleAndSpacingTuning } = await import(
    '../src/engine/handwritingDNA'
  );
  const { layoutExportTokenForParity } = await import('../src/engine/exportPage');

  // 1. 13-token Express Step 4 prompt must produce all 13 proportional slots without truncation
  const step4Tokens = '0 1 2 3 4 5 6 7 8 9  3.14  100%  45°'.trim().split(/\s+/).filter(Boolean);
  assert.equal(step4Tokens.length, 13);
  const slots = computeProportionalWordSlots(step4Tokens, 1000, false, 0.04);
  assert.equal(slots.length, 13);
  assert.equal(slots[12].token, '45°');

  // 2. learnMultipleVariantsInBox preserves point timestamps/tilt AND honors CaptureGeometry
  let store = createInitialDNAStore();
  const var1: RawStroke = [
    { x: 25, y: 36, p: 0.5, t: 0, tx: 18, ty: -6 },
    { x: 52, y: 36, p: 0.55, t: 160, tx: 18, ty: -6 },
    { x: 52, y: 71, p: 0.6, t: 320, tx: 18, ty: -6 },
  ];
  const var2: RawStroke = [
    { x: 110, y: 34, p: 0.48, t: 400, tx: 20, ty: -5 },
    { x: 138, y: 38, p: 0.52, t: 430, tx: 20, ty: -5 },
    { x: 136, y: 71, p: 0.58, t: 460, tx: 20, ty: -5 },
  ];
  store = learnMultipleVariantsInBox(store, 'ר', [var1, var2], 180, 96, {
    baselineY: 96 * 0.74,
    xHeightPx: 96 * 0.4,
    emSizePx: 96,
  });
  assert.ok(store.glyphs['ר'].variants.length >= 2, 'Must learn both variants side-by-side');
  assert.ok(
    store.glyphs['ר'].variants.some((v) => v.dynamics?.pace === 'neat') &&
      store.glyphs['ר'].variants.some((v) => v.dynamics?.pace === 'fast'),
    'Shifted multi-variants must preserve pen timestamps & pace telemetry',
  );

  // 3. includedCategories opt-out persists across learning and disables ink synthesis on excluded scripts
  const d2: RawStroke = [{ x: 30, y: 30 }, { x: 55, y: 30 }, { x: 30, y: 70 }, { x: 55, y: 70 }];
  store = learnMultipleVariantsInBox(store, '2', [d2], 100, 96);
  assert.equal(store.glyphs['2'].isUserLearned, true);

  store = updateStyleAndSpacingTuning(store, { includedCategories: { numbers: false } });
  // Ensure subsequent learning preserves includedCategories!
  store = learnMultipleVariantsInBox(store, 'ב', [var1], 100, 96);
  assert.equal(store.styleDNA.includedCategories?.numbers, false);

  const exportedNum = layoutExportTokenForParity('2', 24, store, 0);
  assert.equal(exportedNum.glyphs[0].isLearned, false, 'Excluded numbers category must render as printed non-learned slot');
  const exportedHeb = layoutExportTokenForParity('ב', 24, store, 0);
  assert.equal(exportedHeb.glyphs[0].isLearned, true, 'Included Hebrew category must continue rendering personal ink');
});

test('Market-First Innovations 1–5: Geodesic Shape Morphing, Dual-Register Pace, Biometric Replay, Passport X-Ray & Momentum Tails', async () => {
  const {
    computeBiometricPassport,
    computeBiometricReplaySchedule,
    morphGlyphVariants,
    synthesizeLivingGlyphVariant,
    weaveMomentumTails,
  } = await import('../src/engine/handwritingBiomechanics');
  const { learnMultipleVariantsInBox, updateStyleAndSpacingTuning } = await import(
    '../src/engine/handwritingDNA'
  );

  let store = createInitialDNAStore();
  // Learn 2 distinct, compatible variants of 'כ': one neat/narrow, one fast/wider
  const neatKaf: RawStroke = [
    { x: 24, y: 34, p: 0.5, t: 0, tx: 16, ty: 4 },
    { x: 46, y: 34, p: 0.55, t: 220, tx: 16, ty: 4 },
    { x: 46, y: 71, p: 0.6, t: 440, tx: 16, ty: 4 },
    { x: 24, y: 71, p: 0.55, t: 660, tx: 16, ty: 4 },
  ];
  const fastKaf: RawStroke = [
    { x: 105, y: 33, p: 0.42, t: 800, tx: 24, ty: 6 },
    { x: 142, y: 36, p: 0.5, t: 830, tx: 24, ty: 6 },
    { x: 140, y: 71, p: 0.58, t: 860, tx: 24, ty: 6 },
    { x: 106, y: 70, p: 0.45, t: 890, tx: 24, ty: 6 },
  ];
  store = learnMultipleVariantsInBox(store, 'כ', [neatKaf, fastKaf], 180, 96, {
    baselineY: 96 * 0.74,
    xHeightPx: 96 * 0.4,
    emSizePx: 96,
  });

  const [vA, vB] = store.glyphs['כ'].variants;
  assert.ok(vA && vB, 'Must have two learned variants of כ');

  // Innovation #1: Geodesic Shape-Space Morphing produces genuine intermediate geometry inside [0, 1]
  const midMorph = morphGlyphVariants(vA, vB, 0.5);
  assert.equal(midMorph.strokes.length, 1);
  const minAr = Math.min(vA.aspectRatio, vB.aspectRatio);
  const maxAr = Math.max(vA.aspectRatio, vB.aspectRatio);
  assert.ok(
    midMorph.aspectRatio > minAr && midMorph.aspectRatio < maxAr,
    `Morphed aspectRatio (${midMorph.aspectRatio}) must lie strictly between vA (${vA.aspectRatio}) and vB (${vB.aspectRatio})`,
  );

  // Repeated occurrences of 'כ' on a page produce organically distinct shapes (zero identical clones)
  const occ1 = synthesizeLivingGlyphVariant(store.glyphs['כ'], 11, {
    char: 'כ',
    styleDNA: store.styleDNA,
    isRtl: true,
  });
  const occ2 = synthesizeLivingGlyphVariant(store.glyphs['כ'], 29, {
    char: 'כ',
    styleDNA: store.styleDNA,
    isRtl: true,
  });
  assert.notDeepEqual(occ1.strokes, occ2.strokes, 'Repeated occurrences must morph into non-identical authentic shapes');

  // Innovation #2: Dual-Register Pace ('neat' vs 'fast') selects matching pace variants when morphing is off
  const neatStore = updateStyleAndSpacingTuning(store, {
    writingRegister: 'neat',
    enableShapeMorphing: false,
    enableMomentumTails: false,
  });
  const fastStore = updateStyleAndSpacingTuning(store, {
    writingRegister: 'fast',
    enableShapeMorphing: false,
    enableMomentumTails: false,
  });
  const pickedNeat = synthesizeLivingGlyphVariant(neatStore.glyphs['כ'], 0, {
    char: 'כ',
    styleDNA: neatStore.styleDNA,
  });
  const pickedFast = synthesizeLivingGlyphVariant(fastStore.glyphs['כ'], 0, {
    char: 'כ',
    styleDNA: fastStore.styleDNA,
  });
  assert.equal(pickedNeat.dynamics?.pace, 'neat');
  assert.equal(pickedFast.dynamics?.pace, 'fast');

  // Innovation #5: Momentum Tail Weaver adds tapered entry/exit micro-tails in fast word context, none in neat/punctuation
  const basePts = vA.strokes[0].length;
  const wovenFast = weaveMomentumTails(vA, {
    char: 'כ',
    isRtl: true,
    hasPrevInWord: true,
    hasNextInWord: true,
    register: 'fast',
  });
  const wovenNeat = weaveMomentumTails(vA, {
    char: 'כ',
    isRtl: true,
    hasPrevInWord: true,
    hasNextInWord: true,
    register: 'neat',
  });
  assert.ok(wovenFast.strokes[0].length > basePts, 'Fast word-internal glyph must gain entry/exit momentum micro-tails');
  assert.equal(wovenNeat.strokes[0].length, basePts, 'Neat exam register must keep crisp untailed endpoints');

  // Innovation #3 & #4: Biometric Replay Schedule & Biometric Passport X-Ray
  const passport = computeBiometricPassport(store);
  assert.ok((passport.avgSpeedPxPerMs ?? 0) > 0, 'Biometric passport must compute measured pen velocity');
  assert.ok((passport.avgTiltDeg ?? 0) > 10, 'Biometric passport must compute measured stylus tilt');
  assert.ok(passport.morphReadyGlyphCount >= 1, 'Biometric passport must count morph-ready glyphs');

  const slowSchedule = computeBiometricReplaySchedule('שלום! מה נשמע?', 0.25);
  const fastSchedule = computeBiometricReplaySchedule('שלום! מה נשמע?', 0.95);
  assert.ok(
    fastSchedule.totalDurationMs < slowSchedule.totalDurationMs,
    'Biometric Ghost-Pen Replay must run faster for fast writers than slow deliberate writers',
  );
});
