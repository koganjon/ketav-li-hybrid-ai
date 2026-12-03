import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialDNAStore,
  learn2DCompositeFormulaSample,
  learnBoxedGlyphs,
  type RawStroke,
} from '../src/engine/handwritingDNA';
import {
  analyzeDocumentHandwritingGaps,
  diffLearnedCharacters,
  isCharGenuinelyLearned,
  loadHandwritingMissingQueue,
  pruneLearnedFromMissingQueue,
  recordMissingCharsToQueue,
} from '../src/engine/handwritingGapAnalyzer';
import {
  buildBigTileBatches,
  buildSmartCoachQueue,
  computeHandwritingBrainDimensions,
} from '../src/components/BigTileHandwritingDeck';
import type { ConvertedDocContent } from '../src/types';

function makeSampleStroke(offsetX = 0): RawStroke {
  return [
    { x: 18 + offsetX, y: 20, p: 0.5 },
    { x: 32 + offsetX, y: 42, p: 0.6 },
    { x: 46 + offsetX, y: 66, p: 0.55 },
    { x: 60 + offsetX, y: 80, p: 0.5 },
  ];
}

function makeRichBilingualMathDoc(): ConvertedDocContent {
  return {
    fileName: 'physics_summary.pdf',
    title: 'סיכום פיזיקה — Optics & Kinematics',
    introParagraph: 'חוק סנל מתאר שבירת אור: n₁ sin(θ) = n₂ sin(φ).',
    equation: 'v = √(2gh) + a/b + x^2 + ∑n + ∫f(x)dx',
    detailParagraph: 'אנרגיה קינטית ופוטנציאלית.',
    hasRefractionDiagram: false,
    diagramCaption: '',
    blocks: [
      {
        id: 'b1',
        type: 'paragraph',
        text: 'שלום עולם! Physics energy E = mc^2.',
      },
      {
        id: 'b2',
        type: 'formula',
        formula: '(a + b) / 2 = √x',
      },
    ],
  };
}

describe('Smart Handwriting Gap Analyzer (Hebrew + English + Math)', () => {
  beforeEach(() => {
    const storeMap = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      get length() {
        return storeMap.size;
      },
      clear() {
        storeMap.clear();
      },
      getItem(k: string) {
        return storeMap.get(k) ?? null;
      },
      key(i: number) {
        return Array.from(storeMap.keys())[i] ?? null;
      },
      removeItem(k: string) {
        storeMap.delete(k);
      },
      setItem(k: string, v: string) {
        storeMap.set(k, String(v));
      },
    };
  });

  it('honestly reports 0% authenticity on an empty DNA store and categorizes Hebrew, English, Digits, Math Symbols, and 2D Templates', () => {
    const emptyStore = createInitialDNAStore();
    const doc = makeRichBilingualMathDoc();

    const report = analyzeDocumentHandwritingGaps(doc, emptyStore);

    assert.ok(report.totalChars > 20);
    assert.equal(report.authenticChars, 0);
    assert.equal(report.authenticityPct, 0);

    // Covers Hebrew, English, Digits, Math Symbols, AND structural Math Templates
    assert.ok(report.missingHebrew.length > 5);
    assert.ok(report.missingEnglish.length > 5);
    assert.ok(report.missingDigitsAndPunct.length > 0);
    assert.ok(report.missingMathSymbols.length > 2);

    const templateIds = report.missingMathTemplates.map((t) => t.id);
    assert.ok(templateIds.includes('fraction'));
    assert.ok(templateIds.includes('superscript'));
    assert.ok(templateIds.includes('subscript'));
    assert.ok(templateIds.includes('sqrt'));
    assert.ok(templateIds.includes('summation'));
    assert.ok(templateIds.includes('integral'));

    // Greedy smart prompts cover all three domains
    assert.ok(report.microLineHe.length > 0);
    assert.ok(report.microLineEn.length > 0);
    assert.ok(report.microLineMath.length > 0);
  });

  it('increases authenticityPct and removes chars from missing lists once genuinely learned', () => {
    let store = createInitialDNAStore();
    const doc: ConvertedDocContent = {
      fileName: 'sample.pdf',
      title: 'שלום Hello 42',
      introParagraph: '',
      equation: 'a/b',
      detailParagraph: '',
      hasRefractionDiagram: false,
      diagramCaption: '',
    };

    const before = analyzeDocumentHandwritingGaps(doc, store);
    assert.equal(before.authenticityPct, 0);

    // Learn Hebrew + English + Digits + a 2D fraction formula
    store = learnBoxedGlyphs(store, [
      { char: 'ש', strokes: [makeSampleStroke(0)], boxWidth: 100, boxHeight: 100 },
      { char: 'ל', strokes: [makeSampleStroke(4)], boxWidth: 100, boxHeight: 100 },
      { char: 'ו', strokes: [makeSampleStroke(6)], boxWidth: 100, boxHeight: 100 },
      { char: 'ם', strokes: [makeSampleStroke(8)], boxWidth: 100, boxHeight: 100 },
      { char: 'H', strokes: [makeSampleStroke(2)], boxWidth: 100, boxHeight: 100 },
      { char: '4', strokes: [makeSampleStroke(3)], boxWidth: 100, boxHeight: 100 },
    ]);
    store = learn2DCompositeFormulaSample(
      store,
      'a/b',
      [makeSampleStroke(0), makeSampleStroke(12)],
      140,
      100,
    );

    assert.equal(isCharGenuinelyLearned(store, 'ש'), true);
    assert.equal(isCharGenuinelyLearned(store, 'H'), true);
    assert.equal(isCharGenuinelyLearned(store, '4'), true);
    assert.equal(isCharGenuinelyLearned(store, 'e'), false);

    const after = analyzeDocumentHandwritingGaps(doc, store);
    assert.ok(after.authenticityPct > before.authenticityPct);
    assert.equal(after.missingHebrew.length, 0);
    assert.equal(after.missingEnglish.some((m) => m.char === 'H'), false);
    assert.equal(after.missingEnglish.some((m) => m.char === 'e'), true);
    // Fraction template should now be satisfied!
    assert.equal(after.missingMathTemplates.some((t) => t.id === 'fraction'), false);
  });

  it('syncs and prunes the global Missing Queue across screens', () => {
    let store = createInitialDNAStore();
    recordMissingCharsToQueue(['ט', 'פ', 'x', '∑']);
    assert.deepEqual(loadHandwritingMissingQueue(), ['ט', 'פ', 'x', '∑']);

    store = learnBoxedGlyphs(store, [
      { char: 'ט', strokes: [makeSampleStroke(0)], boxWidth: 100, boxHeight: 100 },
      { char: 'x', strokes: [makeSampleStroke(2)], boxWidth: 100, boxHeight: 100 },
    ]);

    const remaining = pruneLearnedFromMissingQueue(store);
    assert.deepEqual(remaining, ['פ', '∑']);
    assert.deepEqual(loadHandwritingMissingQueue(), ['פ', '∑']);
  });

  it('diffLearnedCharacters accurately separates newly learned Hebrew, English, Digits/Math, and 2D Formulas', () => {
    const before = createInitialDNAStore();
    let after = learnBoxedGlyphs(before, [
      { char: 'א', strokes: [makeSampleStroke(0)], boxWidth: 100, boxHeight: 100 },
      { char: 'k', strokes: [makeSampleStroke(2)], boxWidth: 100, boxHeight: 100 },
      { char: '7', strokes: [makeSampleStroke(4)], boxWidth: 100, boxHeight: 100 },
      { char: 'π', strokes: [makeSampleStroke(6)], boxWidth: 100, boxHeight: 100 },
    ]);
    after = learn2DCompositeFormulaSample(
      after,
      'x^2',
      [makeSampleStroke(0), makeSampleStroke(10)],
      120,
      90,
    );

    const diff = diffLearnedCharacters(before, after);
    assert.ok(diff.addedHebrew.includes('א'));
    assert.ok(diff.addedEnglish.includes('k'));
    assert.ok(diff.addedDigitsAndMath.includes('7'));
    assert.ok(diff.addedDigitsAndMath.includes('π'));
    assert.ok(diff.addedFormulas.length >= 1);
    assert.ok(diff.totalAddedChars >= 4);
    assert.equal(
      diff.totalAddedChars,
      diff.addedHebrew.length + diff.addedEnglish.length + diff.addedDigitsAndMath.length,
    );
  });

  it('buildBigTileBatches groups characters into spacious 4-tile sets and prioritizes unlearned gaps first', () => {
    let store = createInitialDNAStore();
    store = learnBoxedGlyphs(store, [
      { char: 'א', strokes: [makeSampleStroke(0)], boxWidth: 120, boxHeight: 165 },
      { char: 'ב', strokes: [makeSampleStroke(4)], boxWidth: 120, boxHeight: 165 },
    ]);

    const heBatches = buildBigTileBatches('hebrew', [], store);
    assert.equal(heBatches[0].length, 4);
    // Learned 'א' and 'ב' move to the end so unlearned 'ג', 'ד', 'ה', 'ו' appear first!
    assert.deepEqual(
      heBatches[0].map((t) => t.label),
      ['ג', 'ד', 'ה', 'ו'],
    );

    const missingBatches = buildBigTileBatches('missing', ['ץ', 'q', '∑'], store);
    assert.deepEqual(
      missingBatches[0].map((t) => t.label),
      ['ץ', 'q', '∑'],
    );

    const formulaBatches = buildBigTileBatches('formulas', [], store);
    assert.equal(formulaBatches[0].length, 2);
    assert.equal(formulaBatches[0][0].mode, 'formula2d');

    const wordBatches = buildBigTileBatches('flow_word', [], store);
    assert.equal(wordBatches[0].length, 1);
    assert.equal(wordBatches[0][0].mode, 'word');
  });

  it('Smart Brain Coach tracks all 6 handwriting dimensions and builds multi-aspect queues (seeds, joins, variations, digits & 2D math)', () => {
    let store = createInitialDNAStore();
    // Teach 'ה' once so Smart Coach knows to ask for a 2nd natural variation ('ה ×2')!
    store = learnBoxedGlyphs(store, [
      { char: 'ה', strokes: [makeSampleStroke(0)], boxWidth: 120, boxHeight: 165 },
    ]);

    const dims = computeHandwritingBrainDimensions(store);
    assert.equal(dims.length, 6);
    assert.ok(dims.some((d) => d.id === 'joins_and_pairs'));
    assert.ok(dims.some((d) => d.id === 'natural_variations'));
    assert.ok(dims.some((d) => d.id === 'math_2d'));

    const coachBatches = buildSmartCoachQueue(store, ['ץ']);
    const flatItems = coachBatches.flat();
    // 1. Document gap comes very first
    assert.equal(flatItems[0].label, 'ץ');
    // 2. Contains donor glyphs, pair joins, natural variations, and 2D math formulas
    assert.ok(flatItems.some((it) => it.mode === 'glyph'));
    assert.ok(flatItems.some((it) => it.mode === 'pair'));
    assert.ok(flatItems.some((it) => it.mode === 'variations' && it.label === 'ה'));
    assert.ok(flatItems.some((it) => it.mode === 'formula2d'));
  });
});
