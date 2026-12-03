import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCalibrationSheetCells,
  scanCalibrationSheetRgba,
  type FiducialQuad,
} from '../src/engine/calibrationSheetEngine';
import { synthesizeMissingEnglishGlyph } from '../src/engine/englishGlyphSynthesis';
import {
  synthesizeLivingMultiUnitVariant,
  weaveMomentumTails,
} from '../src/engine/handwritingBiomechanics';
import {
  createInitialDNAStore,
  harvestPassiveBiomechanics,
  learn2DCompositeFormulaSample,
  learnBoxedGlyphs,
  learnFromScannedPage,
  measurePairCoverage,
  updateStyleAndSpacingTuning,
  type GlyphVariant,
  type RawStroke,
} from '../src/engine/handwritingDNA';
import {
  orderLineTokensVisualLtr,
  resolveTokenSynthesisUnits,
} from '../src/engine/handwritingLayout';
import { synthesizeMissingHebrewGlyph } from '../src/engine/hebrewGlyphSynthesis';
import { parseMathExpression } from '../src/engine/mathAST';
import { synthesizeCompositeMathGlyph } from '../src/engine/mathSymbolSynthesis';

function makeLineStroke(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  steps = 8,
  p = 0.65,
): RawStroke {
  const pts: RawStroke = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({
      x: x1 + (x2 - x1) * t,
      y: y1 + (y2 - y1) * t,
      p,
      t: i * 14,
    });
  }
  return pts;
}

function makeLoopStroke(cx: number, cy: number, rx: number, ry: number, steps = 14): RawStroke {
  const pts: RawStroke = [];
  for (let i = 0; i <= steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(ang) * rx,
      y: cy + Math.sin(ang) * ry,
      p: 0.65,
      t: i * 12,
    });
  }
  return pts;
}

test('Phase 1: Cross-Script Genetic Synthesis unlocks Hebrew, English, and Greek/Math from minimal donor seeds', () => {
  let store = createInitialDNAStore();

  // Teach ONLY ~19 minimal donor characters across Hebrew, English, Digits & Operators
  store = learnBoxedGlyphs(store, [
    // Hebrew donors: ד, כ, ח, ס, ו, נ
    { char: 'ד', strokes: [makeLineStroke(28, 36, 92, 36), makeLineStroke(78, 36, 78, 104)], boxWidth: 120, boxHeight: 120 },
    { char: 'כ', strokes: [makeLineStroke(34, 38, 86, 38), makeLineStroke(86, 38, 86, 102), makeLineStroke(86, 102, 34, 102)], boxWidth: 120, boxHeight: 120 },
    { char: 'ח', strokes: [makeLineStroke(32, 38, 88, 38), makeLineStroke(34, 38, 34, 104), makeLineStroke(86, 38, 86, 104)], boxWidth: 120, boxHeight: 120 },
    { char: 'ס', strokes: [makeLoopStroke(60, 70, 28, 30)], boxWidth: 120, boxHeight: 120 },
    { char: 'ו', strokes: [makeLineStroke(60, 36, 60, 104)], boxWidth: 120, boxHeight: 120 },
    { char: 'נ', strokes: [makeLineStroke(66, 38, 66, 102), makeLineStroke(66, 102, 36, 102)], boxWidth: 120, boxHeight: 120 },
    // English donors: n, o, l, x, p
    { char: 'n', strokes: [makeLineStroke(36, 52, 36, 104), makeLineStroke(36, 58, 82, 58), makeLineStroke(82, 58, 82, 104)], boxWidth: 120, boxHeight: 120 },
    { char: 'o', strokes: [makeLoopStroke(60, 78, 24, 24)], boxWidth: 120, boxHeight: 120 },
    { char: 'l', strokes: [makeLineStroke(60, 24, 60, 104)], boxWidth: 120, boxHeight: 120 },
    { char: 'x', strokes: [makeLineStroke(36, 52, 84, 104), makeLineStroke(84, 52, 36, 104)], boxWidth: 120, boxHeight: 120 },
    { char: 'p', strokes: [makeLineStroke(38, 52, 38, 116), makeLoopStroke(64, 74, 22, 20)], boxWidth: 120, boxHeight: 120 },
    // Digits & Math donors: +, -, =, /, <, (, 0, 1
    { char: '+', strokes: [makeLineStroke(60, 44, 60, 96), makeLineStroke(34, 70, 86, 70)], boxWidth: 120, boxHeight: 120 },
    { char: '-', strokes: [makeLineStroke(34, 70, 86, 70)], boxWidth: 120, boxHeight: 120 },
    { char: '=', strokes: [makeLineStroke(34, 60, 86, 60), makeLineStroke(34, 80, 86, 80)], boxWidth: 120, boxHeight: 120 },
    { char: '/', strokes: [makeLineStroke(82, 34, 38, 104)], boxWidth: 120, boxHeight: 120 },
    { char: '<', strokes: [makeLineStroke(82, 46, 36, 70), makeLineStroke(36, 70, 82, 94)], boxWidth: 120, boxHeight: 120 },
    { char: '(', strokes: [makeLineStroke(72, 30, 48, 70), makeLineStroke(48, 70, 72, 110)], boxWidth: 120, boxHeight: 120 },
    { char: '0', strokes: [makeLoopStroke(60, 68, 24, 34)], boxWidth: 120, boxHeight: 120 },
    { char: '1', strokes: [makeLineStroke(60, 32, 60, 104)], boxWidth: 120, boxHeight: 120 },
  ]);

  // 1a. Hebrew morphological synthesis
  for (const hebChar of ['ר', 'ב', 'ה', 'ת', 'ם', 'י', 'ן', 'ז', 'ק', 'ג']) {
    const synth = synthesizeMissingHebrewGlyph(hebChar, store);
    assert.ok(synth, `Expected Hebrew glyph '${hebChar}' to be synthesized from donors`);
    assert.equal(synth.isDerivedFromUser, true);
    assert.ok(synth.variant.strokes.length > 0);
  }
  // Explicitly user-learned Hebrew char returns null so real drawing always wins
  assert.equal(synthesizeMissingHebrewGlyph('ד', store), null);

  // 1b. English stem+arch, bowl+stem, crossbar & capital synthesis
  for (const engChar of ['h', 'm', 'r', 'u', 'a', 'd', 'g', 'q', 'b', 't', 'T', 'R', 'O', 'X', 'P']) {
    const synth = synthesizeMissingEnglishGlyph(engChar, store);
    assert.ok(synth, `Expected English glyph '${engChar}' to be synthesized from donors`);
    assert.equal(synth.isDerivedFromUser, true);
    assert.ok(synth.variant.strokes.length > 0);
  }
  assert.equal(synthesizeMissingEnglishGlyph('n', store), null);

  // 1c. Cross-Script Greek & Math synthesis (including symbols pre-seeded in BASE_GLYPH_STROKES!)
  for (const mathChar of ['±', '≠', '≤', '×', '≈', '⇒', '⇔', 'α', 'β', 'μ', 'θ', 'π', 'Δ', '[']) {
    const synth = synthesizeCompositeMathGlyph(mathChar, store);
    assert.ok(synth, `Expected Math/Greek symbol '${mathChar}' to be synthesized`);
    assert.equal(synth.isDerivedFromUser, true, `Expected '${mathChar}' to be derived from user donors`);
    assert.ok(synth.variant.strokes.length > 0);
  }

  // Once user explicitly learns 'π', synthesizeCompositeMathGlyph yields null so explicit glyph wins
  const withExplicitPi = learnBoxedGlyphs(store, [
    { char: 'π', strokes: [makeLineStroke(30, 50, 90, 50), makeLineStroke(45, 50, 45, 100), makeLineStroke(75, 50, 75, 100)], boxWidth: 120, boxHeight: 120 },
  ]);
  assert.equal(synthesizeCompositeMathGlyph('π', withExplicitPi), null);

  // 1d. resolveTokenSynthesisUnits credits donor-synthesized chars as 'glyph' (personal coverage), not 'fallback'
  const hebUnits = resolveTokenSynthesisUnits('רבה', store);
  assert.ok(hebUnits.every((u) => u.layer === 'glyph'));
  const engUnits = resolveTokenSynthesisUnits('math', store);
  assert.ok(engUnits.every((u) => u.layer === 'glyph'));
});

test('Phase 2: 2D Math AST LaTeX normalization, mathStyleDNA proportions, and BiDi visual line ordering', () => {
  // 2a. LaTeX fraction + Greek normalization -> 2D fraction AST
  const fracAst = parseMathExpression('\\frac{\\alpha + 1}{2\\pi}');
  assert.equal(fracAst.length, 1);
  assert.equal(fracAst[0].type, 'fraction');
  if (fracAst[0].type === 'fraction') {
    const numStr = fracAst[0].num.map((n) => (n.type === 'text' ? n.value : '')).join('');
    const denStr = fracAst[0].den.map((n) => (n.type === 'text' ? n.value : '')).join('');
    assert.ok(numStr.includes('α'));
    assert.ok(denStr.includes('2π'));
  }

  // 2b. \lim_(x\to 0) centered bigop + parenthesized group base (a+b)^2
  const limAst = parseMathExpression('\\lim_(x\\to 0) (a+b)^2');
  const bigopNode = limAst.find((n) => n.type === 'bigop');
  assert.ok(bigopNode && bigopNode.type === 'bigop', 'Expected centered bigop node for \\lim');
  assert.equal(bigopNode.symbol, 'lim');
  assert.ok(bigopNode.sub && bigopNode.sub.length > 0, 'Expected subscript under lim');

  const scriptNode = limAst.find((n) => n.type === 'script');
  assert.ok(scriptNode && scriptNode.type === 'script', 'Expected script node for (a+b)^2');
  const baseText = scriptNode.base.map((n) => (n.type === 'text' ? n.value : '')).join('');
  assert.equal(baseText, '(a+b)', 'Expected full balanced group (a+b) as script base, not just )');

  // 2c. learn2DCompositeFormulaSample extracts personal mathStyleDNA superscript proportions
  let store = createInitialDNAStore();
  const x2Strokes: RawStroke[] = [
    // Base 'x' (large, lower left)
    makeLineStroke(40, 62, 92, 126),
    makeLineStroke(92, 62, 40, 126),
    // Superscript '2' (smaller, raised upper right)
    makeLineStroke(112, 26, 142, 26),
    makeLineStroke(142, 26, 112, 58),
    makeLineStroke(112, 58, 144, 58),
  ];
  store = learn2DCompositeFormulaSample(store, 'x^2', x2Strokes, 220, 160);
  assert.ok(store.formulaUnits?.['x^2'], 'Expected x^2 saved in formulaUnits');
  assert.ok(store.styleDNA.mathStyleDNA, 'Expected mathStyleDNA measured from 2D sample');
  assert.equal(typeof store.styleDNA.mathStyleDNA?.supScale, 'number');
  assert.equal(typeof store.styleDNA.mathStyleDNA?.supRaiseEm, 'number');

  // 2d. BiDi visual LTR line ordering preserves LTR equation inside RTL Hebrew sentence
  const ordered = orderLineTokensVisualLtr('לפי חוק F = ma בתנועה');
  assert.equal(ordered.isBaseRtl, true);
  assert.deepEqual(
    ordered.visualLtrTokens.map((t) => t.token),
    ['בתנועה', 'F', '=', 'ma', 'חוק', 'לפי'],
  );
});

test('Phase 3: Semi-cursive English joins, scanned pair harvesting, and living multi-unit morphing', () => {
  const sampleVar: GlyphVariant = {
    strokes: [[[0.25, 0.42, 0.6], [0.25, 0.74, 0.7], [0.72, 0.74, 0.6]]],
    aspectRatio: 0.58,
    baselineRatio: 0.74,
    createdAt: 1,
  };

  // High-exit predecessor ('o') vs baseline-exit predecessor ('a') produce distinct entry lead-in heights
  const afterHighExit = weaveMomentumTails(sampleVar, {
    char: 'n',
    prevChar: 'o',
    nextChar: 'e',
    isRtl: false,
    hasPrevInWord: true,
    hasNextInWord: true,
    register: 'natural',
  });
  const afterBaselineExit = weaveMomentumTails(sampleVar, {
    char: 'n',
    prevChar: 'a',
    nextChar: 'e',
    isRtl: false,
    hasPrevInWord: true,
    hasNextInWord: true,
    register: 'natural',
  });
  assert.ok(
    afterHighExit.strokes[0][0][1] < afterBaselineExit.strokes[0][0][1],
    'Expected high-exit predecessor (o->n) to enter higher than baseline-exit predecessor (a->n)',
  );

  // Multi-unit morphing blends compatible whole-word / pair variants smoothly
  const store = createInitialDNAStore();
  const varA: GlyphVariant = {
    strokes: [[[0.1, 0.4, 0.6], [0.5, 0.74, 0.7], [0.9, 0.42, 0.6]]],
    aspectRatio: 1.2,
    baselineRatio: 0.74,
    createdAt: 1,
  };
  const varB: GlyphVariant = {
    strokes: [[[0.14, 0.46, 0.6], [0.52, 0.74, 0.7], [0.86, 0.48, 0.6]]],
    aspectRatio: 1.36,
    baselineRatio: 0.74,
    createdAt: 2,
  };
  const morphed = synthesizeLivingMultiUnitVariant([varA, varB], 7, store.styleDNA);
  assert.ok(
    morphed.aspectRatio > varA.aspectRatio && morphed.aspectRatio < varB.aspectRatio,
    'Expected morphed multi-unit variant aspect ratio to interpolate strictly between varA and varB',
  );

  // Scanned page harvests adjacent pairUnits ('th' and 'של') when confirmed clusters match transcriptWords
  const afterScan = learnFromScannedPage(
    store,
    ['t', 'h', 'ש', 'ל'],
    undefined,
    ['the', 'שלום'],
    [],
    {
      confirmedPairs: [
        { char: 't', cluster: { strokes: [makeLineStroke(30, 12, 30, 56), makeLineStroke(14, 26, 46, 26)], boxWidth: 60, boxHeight: 68 } },
        { char: 'h', cluster: { strokes: [makeLineStroke(16, 10, 16, 56), makeLineStroke(16, 32, 44, 32), makeLineStroke(44, 32, 44, 56)], boxWidth: 60, boxHeight: 68 } },
        { char: 'ש', cluster: { strokes: [makeLineStroke(14, 22, 20, 54), makeLineStroke(30, 24, 30, 54), makeLineStroke(46, 22, 40, 54), makeLineStroke(18, 54, 42, 54)], boxWidth: 60, boxHeight: 68 } },
        { char: 'ל', cluster: { strokes: [makeLineStroke(20, 10, 42, 28), makeLineStroke(42, 28, 28, 56)], boxWidth: 60, boxHeight: 68 } },
      ],
    },
  );
  assert.ok(afterScan.pairUnits['th'], 'Expected English pair "th" harvested from scanned page');
  assert.ok(afterScan.pairUnits['של'], 'Expected Hebrew pair "של" harvested from scanned page');
  const pairReport = measurePairCoverage(afterScan.pairUnits);
  assert.ok((pairReport.englishCommonCovered || 0) >= 1);
  assert.ok((pairReport.englishCommonTotal || 0) >= 10);
});

test('Phase 4: Offline Fiducial Calibration Sheet unwarps perspective skew and extracts glyphs + 2D formulas in 0 network calls', () => {
  const width = 620;
  const height = 877;
  const rgba = new Uint8ClampedArray(width * height * 4);
  // Fill clean white paper
  rgba.fill(255);

  // Slightly skewed camera perspective quad
  const quad: FiducialQuad = {
    topLeft: { x: 42, y: 40 },
    topRight: { x: 576, y: 46 },
    bottomRight: { x: 582, y: 834 },
    bottomLeft: { x: 36, y: 828 },
  };

  const setDarkBlock = (cx: number, cy: number, halfSize: number, r = 12, g = 14, b = 18) => {
    for (let y = Math.round(cy - halfSize); y <= Math.round(cy + halfSize); y++) {
      for (let x = Math.round(cx - halfSize); x <= Math.round(cx + halfSize); x++) {
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        const idx = (y * width + x) * 4;
        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = 255;
      }
    }
  };

  // Draw the 4 solid black corner fiducials
  for (const pt of [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft]) {
    setDarkBlock(pt.x, pt.y, 11);
  }

  const mapUv = (u: number, v: number) => {
    const tx = quad.topLeft.x * (1 - u) + quad.topRight.x * u;
    const ty = quad.topLeft.y * (1 - u) + quad.topRight.y * u;
    const bx = quad.bottomLeft.x * (1 - u) + quad.bottomRight.x * u;
    const by = quad.bottomLeft.y * (1 - u) + quad.bottomRight.y * u;
    return {
      x: tx * (1 - v) + bx * v,
      y: ty * (1 - v) + by * v,
    };
  };

  const drawInkSegmentInCell = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    rx1: number,
    ry1: number,
    rx2: number,
    ry2: number,
  ) => {
    const steps = 28;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const u = u0 + (u1 - u0) * (rx1 + (rx2 - rx1) * t);
      const v = v0 + (v1 - v0) * (ry1 + (ry2 - ry1) * t);
      const pt = mapUv(u, v);
      setDarkBlock(pt.x, pt.y, 1, 15, 20, 35);
    }
  };

  const cells = getCalibrationSheetCells();
  assert.equal(cells.length, 66, 'Expected 63 glyph cells + 3 2D formula cells = 66 total cells');

  // Draw faint cyan baseline across an empty cell ('ב') to prove cyan guide immunity
  const emptyCell = cells.find((c) => c.label === 'ב')!;
  for (let s = 0; s <= 30; s++) {
    const u = emptyCell.u0 + (emptyCell.u1 - emptyCell.u0) * (0.15 + 0.7 * (s / 30));
    const v = emptyCell.v0 + (emptyCell.v1 - emptyCell.v0) * 0.76;
    const pt = mapUv(u, v);
    setDarkBlock(pt.x, pt.y, 1, 224, 242, 254); // #E0F2FE faint cyan guide
  }

  // Populate 'א', 'n', '5', and 2D formula 'a/b' with dark pen ink inside writing zone (v in 0.35..0.82)
  const alefCell = cells.find((c) => c.label === 'א')!;
  drawInkSegmentInCell(alefCell.u0, alefCell.v0, alefCell.u1, alefCell.v1, 0.28, 0.38, 0.72, 0.80);
  drawInkSegmentInCell(alefCell.u0, alefCell.v0, alefCell.u1, alefCell.v1, 0.68, 0.38, 0.54, 0.56);

  const nCell = cells.find((c) => c.label === 'n')!;
  drawInkSegmentInCell(nCell.u0, nCell.v0, nCell.u1, nCell.v1, 0.30, 0.44, 0.30, 0.80);
  drawInkSegmentInCell(nCell.u0, nCell.v0, nCell.u1, nCell.v1, 0.30, 0.48, 0.70, 0.48);
  drawInkSegmentInCell(nCell.u0, nCell.v0, nCell.u1, nCell.v1, 0.70, 0.48, 0.70, 0.80);

  const fiveCell = cells.find((c) => c.label === '5')!;
  drawInkSegmentInCell(fiveCell.u0, fiveCell.v0, fiveCell.u1, fiveCell.v1, 0.68, 0.38, 0.32, 0.38);
  drawInkSegmentInCell(fiveCell.u0, fiveCell.v0, fiveCell.u1, fiveCell.v1, 0.32, 0.38, 0.32, 0.58);
  drawInkSegmentInCell(fiveCell.u0, fiveCell.v0, fiveCell.u1, fiveCell.v1, 0.32, 0.58, 0.68, 0.72);

  const fracCell = cells.find((c) => c.label === 'a/b')!;
  drawInkSegmentInCell(fracCell.u0, fracCell.v0, fracCell.u1, fracCell.v1, 0.46, 0.36, 0.54, 0.50);
  drawInkSegmentInCell(fracCell.u0, fracCell.v0, fracCell.u1, fracCell.v1, 0.28, 0.60, 0.72, 0.60);
  drawInkSegmentInCell(fracCell.u0, fracCell.v0, fracCell.u1, fracCell.v1, 0.46, 0.68, 0.54, 0.84);

  const initialStore = createInitialDNAStore();
  const scanRes = scanCalibrationSheetRgba(rgba, width, height, initialStore);

  assert.equal(scanRes.detectedFiducials, true);
  assert.ok(scanRes.learnedGlyphChars.includes('א'), 'Expected א extracted from skewed sheet');
  assert.ok(scanRes.learnedGlyphChars.includes('n'), 'Expected n extracted from skewed sheet');
  assert.ok(scanRes.learnedGlyphChars.includes('5'), 'Expected 5 extracted from skewed sheet');
  assert.equal(
    scanRes.learnedGlyphChars.includes('ב'),
    false,
    'Empty cell with faint cyan baseline guide must NOT trigger false ink detection',
  );
  assert.ok(scanRes.learnedFormulas.includes('a/b'), 'Expected 2D formula a/b extracted');
  assert.equal(scanRes.updatedStore.glyphs['א']?.isUserLearned, true);
  assert.ok(scanRes.updatedStore.formulaUnits?.['a/b']);
});

test('Phase 5: Passive biomechanics ("Shadow DNA") adapts style gently when unlocked and freezes when lockPassiveLearning is enabled', () => {
  let store = createInitialDNAStore();
  const initialSlant = store.styleDNA.slantDeg;

  // 5 slanted strokes leaning noticeably right (+dx as y goes down)
  const slantedStrokes: RawStroke[] = [
    makeLineStroke(120, 40, 104, 96, 8, 0.75),
    makeLineStroke(160, 40, 144, 96, 8, 0.78),
    makeLineStroke(200, 40, 184, 96, 8, 0.76),
    makeLineStroke(240, 40, 224, 96, 8, 0.74),
    makeLineStroke(280, 40, 264, 96, 8, 0.77),
  ];

  const afterUnlocked = harvestPassiveBiomechanics(store, slantedStrokes);
  assert.notEqual(
    afterUnlocked.styleDNA.slantDeg,
    initialSlant,
    'Expected passive biomechanics to gently adapt slantDeg when unlocked',
  );

  // Lock DNA profile via updateStyleAndSpacingTuning
  const lockedStore = updateStyleAndSpacingTuning(afterUnlocked, { lockPassiveLearning: true });
  assert.equal(lockedStore.styleDNA.lockPassiveLearning, true);

  // Further passive strokes must be a strict no-op when locked
  const oppositeSlantStrokes: RawStroke[] = [
    makeLineStroke(100, 40, 128, 96, 8, 0.25),
    makeLineStroke(140, 40, 168, 96, 8, 0.25),
    makeLineStroke(180, 40, 208, 96, 8, 0.25),
    makeLineStroke(220, 40, 248, 96, 8, 0.25),
    makeLineStroke(260, 40, 288, 96, 8, 0.25),
  ];
  const afterLocked = harvestPassiveBiomechanics(lockedStore, oppositeSlantStrokes);
  assert.equal(afterLocked, lockedStore);
  assert.equal(afterLocked.styleDNA.slantDeg, lockedStore.styleDNA.slantDeg);
});
