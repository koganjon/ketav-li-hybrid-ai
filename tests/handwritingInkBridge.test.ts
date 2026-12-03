import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHandwritingMemoryHints,
  createInitialPersonalMemory,
  getHandwritingMemoryVocabulary,
  recordHandwritingConfirmation,
} from '../src/engine/personalAiMemory.ts';
import { createDemoDNAStore, type RawStroke } from '../src/engine/handwritingDNA.ts';
import {
  buildHandwritingDnaPromptContext,
  getHandwritingBridgeStats,
  locateHandwritingRegionsOnPage,
} from '../src/engine/handwritingInkBridge.ts';
import { parseProviderJsonResponse } from '../src/engine/userAiProviders.ts';

test('recordHandwritingConfirmation remembers verified readings and extracts char confusion pairs', () => {
  let mem = createInitialPersonalMemory();
  mem = recordHandwritingConfirmation(mem, {
    text: 'רקורסיה',
    rawGuess: 'דקורסיה',
    courseTitle: 'מבני נתונים',
  });
  mem = recordHandwritingConfirmation(mem, {
    text: 'רקורסיה',
    rawGuess: 'דקורסיה',
    courseTitle: 'מבני נתונים',
  });

  assert.equal(mem.handwritingReadings.length, 1);
  assert.equal(mem.handwritingReadings[0].text, 'רקורסיה');
  assert.equal(mem.handwritingReadings[0].count, 2);

  assert.equal(mem.handwritingConfusions.length, 1);
  assert.equal(mem.handwritingConfusions[0].misread, 'ד');
  assert.equal(mem.handwritingConfusions[0].actual, 'ר');
  assert.equal(mem.handwritingConfusions[0].count, 2);

  const vocab = getHandwritingMemoryVocabulary(mem);
  assert.ok(vocab.includes('רקורסיה'));

  const hintsHe = buildHandwritingMemoryHints(mem, 'he');
  assert.ok(hintsHe.includes('"ד" → "ר" (×2)'));
  assert.ok(hintsHe.includes('רקורסיה'));
});

test('locateHandwritingRegionsOnPage clusters strokes into distinct spatial page zones', () => {
  const dna = createDemoDNAStore();
  const topRightStroke: RawStroke = [
    { x: 640, y: 120 },
    { x: 660, y: 135 },
    { x: 680, y: 140 },
  ];
  const bottomLeftStroke: RawStroke = [
    { x: 110, y: 920 },
    { x: 140, y: 930 },
    { x: 170, y: 935 },
  ];

  const regions = locateHandwritingRegionsOnPage(
    [bottomLeftStroke, topRightStroke],
    dna,
    [],
    'rtl',
    createInitialPersonalMemory(),
  );

  assert.equal(regions.length, 2);
  assert.equal(regions[0].zoneLabelEn, 'Top-Right');
  assert.equal(regions[0].zoneLabelHe, 'עליון-ימני');
  assert.equal(regions[1].zoneLabelEn, 'Bottom-Left');
  assert.equal(regions[1].zoneLabelHe, 'תחתון-שמאלי');
});

test('buildHandwritingDnaPromptContext embeds style DNA, spatial ink map, memory hints, and specimen guidance', () => {
  const dna = createDemoDNAStore();
  let mem = createInitialPersonalMemory();
  mem = recordHandwritingConfirmation(mem, {
    text: 'n1 sin θ1 = n2 sin θ2',
    rawGuess: 'n7 sin θ1 = n2 sin θ2',
  });

  const stroke: RawStroke = [
    { x: 380, y: 460 },
    { x: 430, y: 475 },
    { x: 470, y: 470 },
  ];

  const ctxHe = buildHandwritingDnaPromptContext({
    dnaStore: dna,
    pageStrokes: [stroke],
    circledBbox: { x: 360, y: 440, width: 140, height: 60 },
    circledLocalGuess: 'n7 sin',
    hasPdfBackground: true,
    hasSpecimenImage: true,
    lang: 'he',
    memoryOverride: mem,
  });

  assert.ok(ctxHe.includes('פרופיל טביעת כתב היד'));
  assert.ok(ctxHe.includes('מיקום כתב היד'));
  assert.ok(ctxHe.includes('שקף PDF'));
  assert.ok(ctxHe.includes('דף ייחוס ויזואלי'));
  assert.ok(ctxHe.includes('"7" → "1"'));

  const stats = getHandwritingBridgeStats(dna, mem);
  assert.equal(stats.rememberedReadings, 1);
  assert.equal(stats.rememberedCorrections, 1);
  assert.equal(stats.hasVisualSpecimen, true);
});

test('parseProviderJsonResponse extracts recognizedHandwriting cleanly', () => {
  const res = parseProviderJsonResponse(
    JSON.stringify({
      headline: 'בדיקת נוסחה',
      formula: 'F = ma',
      explanation: 'הנוסחה שכתבת בכתב היד נכונה.',
      keyTakeaway: 'חוק שני של ניוטון',
      recognizedHandwriting: 'F = m * a',
      citations: [],
      followUpPrompts: [],
      suggestSimulation: false,
    }),
    'פיזיקה',
    'Llama 4 Scout · ישיר',
    'he',
  );

  assert.equal(res.recognizedHandwriting, 'F = m * a');
  assert.equal(res.headline, 'בדיקת נוסחה');
});
