/**
 * Unified Handwriting DNA ↔ Ink AI Intelligence Bridge ("גשר טביעת כתב היד ו-Ink").
 *
 * Connects the user's learned Handwriting DNA (glyph vectors, word/formula units,
 * style metrics, spacing), Persistent Handwriting Recognition Memory (confirmed readings
 * and confusion-pair corrections), and Spatial Page Ink Regions directly into Ink AI
 * (both Vision BYOK models and Local Offline AI) so Ink:
 *  1. Knows WHERE the user's handwriting is located on the page vs printed PDF/typed text.
 *  2. Sees a live rendered Visual Handwriting DNA Specimen Sheet alongside the ink crop.
 *  3. Uses remembered corrections so it stops confusing similar personal letterforms.
 */

import type { AppLanguage } from '../i18n/LanguageContext';
import type { HandwritingDNAStore, RawStroke } from './handwritingDNA';
import {
  HEBREW_LETTERS,
  NUMBER_CHARS,
  FORMULA_CHARS,
  ENGLISH_LOWERCASE,
  ENGLISH_UPPERCASE,
  PUNCTUATION_CHARS,
  type NormalizedStroke,
} from './hebrewLetters';
import { recognizeInkAndSolve } from './notebookIntelligence';
import {
  buildHandwritingMemoryHints,
  getHandwritingMemoryVocabulary,
  loadPersonalMemory,
  type PersonalAiMemoryStore,
} from './personalAiMemory';

export interface SpatialInkRegion {
  index: number;
  bbox: { x: number; y: number; width: number; height: number };
  strokeCount: number;
  zoneLabelHe: string;
  zoneLabelEn: string;
  yPctRange: string;
  tentativeText: string;
  confidence: number;
  isMath: boolean;
}

export interface HandwritingBridgeStats {
  overallKnowledge: number;
  fidelityScore: number;
  learnedGlyphs: number;
  learnedWords: number;
  learnedFormulas: number;
  rememberedReadings: number;
  rememberedCorrections: number;
  hasVisualSpecimen: boolean;
}

interface SpecimenCacheEntry {
  signature: string;
  dataUrl: string | null;
}

let specimenCache: SpecimenCacheEntry | null = null;

function computeDnaSpecimenSignature(dna: HandwritingDNAStore): string {
  const learnedChars = Object.values(dna.glyphs)
    .filter((g) => g.isUserLearned && g.variants.length > 0)
    .map((g) => `${g.char}:${g.variants.length}:${g.variants[0]?.createdAt || 0}`)
    .sort()
    .join('|');
  const wordsSig = Object.keys(dna.wordUnits || {})
    .sort()
    .slice(0, 12)
    .join(',');
  const formulaSig = Object.keys(dna.formulaUnits || {})
    .sort()
    .slice(0, 8)
    .join(',');
  return `${dna.overallKnowledge}:${dna.learnedCount}:${dna.styleDNA.slantDeg}:${dna.styleDNA.strokeWeight}:${learnedChars}:${wordsSig}:${formulaSig}`;
}

/**
 * Renders a compact, high-contrast Visual Handwriting DNA Reference Sheet (JPEG data URL)
 * containing the user's ACTUAL learned vector glyphs, digits, math symbols, and whole words.
 * Passed as a second reference image to Vision models (Groq Llama 4 Scout, Qwen 2.5 VL,
 * Claude, GPT-4.1) so they see exactly how THIS specific student writes each character.
 */
export function renderHandwritingDnaSpecimenSheet(
  dna: HandwritingDNAStore,
): string | null {
  if (typeof document === 'undefined') return null;

  const signature = computeDnaSpecimenSignature(dna);
  if (specimenCache && specimenCache.signature === signature) {
    return specimenCache.dataUrl;
  }

  // Prioritize the highest-ambiguity & most frequent characters the user has actually taught
  const priorityOrder: string[] = [
    ...HEBREW_LETTERS.map((l) => l.char),
    ...NUMBER_CHARS,
    ...FORMULA_CHARS,
    ...ENGLISH_LOWERCASE,
    ...ENGLISH_UPPERCASE,
    ...PUNCTUATION_CHARS,
  ];
  const seen = new Set<string>();
  const orderedLearnedChars: string[] = [];

  for (const ch of priorityOrder) {
    if (seen.has(ch)) continue;
    const g = dna.glyphs[ch];
    if (g?.isUserLearned && g.variants.length > 0 && g.variants[0]?.strokes?.length > 0) {
      seen.add(ch);
      orderedLearnedChars.push(ch);
    }
  }
  // Include any additional learned chars (e.g. uppercase English or extra symbols)
  for (const [ch, g] of Object.entries(dna.glyphs)) {
    if (seen.has(ch)) continue;
    if (g?.isUserLearned && g.variants.length > 0 && g.variants[0]?.strokes?.length > 0) {
      seen.add(ch);
      orderedLearnedChars.push(ch);
    }
  }

  const learnedWords = Object.values(dna.wordUnits || {})
    .filter((w) => w.variants.length > 0 && w.variants[0]?.strokes?.length > 0)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6);

  const learnedFormulas = Object.values(dna.formulaUnits || {})
    .filter((f) => f.variants.length > 0 && f.variants[0]?.strokes?.length > 0)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 4);

  const selectedChars = orderedLearnedChars.slice(0, 48);
  if (selectedChars.length < 3 && learnedWords.length === 0 && learnedFormulas.length === 0) {
    specimenCache = { signature, dataUrl: null };
    return null;
  }

  try {
    const cols = 8;
    const cellW = 86;
    const cellH = 82;
    const padX = 18;
    const headerH = 44;
    const charRows = Math.ceil(selectedChars.length / cols);
    const charGridH = charRows * cellH;
    const extraUnits = [
      ...learnedWords.map((w) => ({ label: w.word, variant: w.variants[0] })),
      ...learnedFormulas.map((f) => ({ label: f.label, variant: f.variants[0] })),
    ].slice(0, 6);
    const hasWordStrip = extraUnits.length > 0;
    const wordStripH = hasWordStrip ? 96 : 0;

    const canvasW = padX * 2 + cols * cellW;
    const canvasH = headerH + charGridH + wordStripH + 18;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Crisp white paper backdrop
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Header band explaining the reference sheet clearly to Vision models
    ctx.fillStyle = '#093626';
    ctx.fillRect(0, 0, canvasW, headerH - 6);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      `PERSONAL HANDWRITING DNA REFERENCE (${selectedChars.length} learned glyphs · slant ${dna.styleDNA.slantDeg}°)`,
      padX,
      (headerH - 6) / 2,
    );

    const drawNormalizedVariant = (
      strokes: NormalizedStroke[],
      aspectRatio: number,
      boxX: number,
      boxY: number,
      boxW: number,
      boxH: number,
    ) => {
      const innerPad = 6;
      const availW = Math.max(12, boxW - innerPad * 2);
      const availH = Math.max(12, boxH - innerPad * 2);
      const naturalW = availH * Math.max(0.28, Math.min(3.2, aspectRatio || 0.7));
      const scale = naturalW > availW ? availW / naturalW : 1;
      const drawW = naturalW * scale;
      const drawH = availH * scale;
      const startX = boxX + (boxW - drawW) / 2;
      const startY = boxY + (boxH - drawH) / 2;

      ctx.strokeStyle = '#0F172A';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1.8, Math.min(3.2, 2.3 * (dna.styleDNA.strokeWeight || 1)));

      for (const stroke of strokes) {
        if (!stroke || stroke.length === 0) continue;
        ctx.beginPath();
        for (let i = 0; i < stroke.length; i++) {
          const pt = stroke[i];
          const px = startX + pt[0] * drawW;
          const py = startY + pt[1] * drawH;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        if (stroke.length === 1) {
          const px = startX + stroke[0][0] * drawW;
          const py = startY + stroke[0][1] * drawH;
          ctx.lineTo(px + 0.8, py + 0.8);
        }
        ctx.stroke();
      }
    };

    // Draw character cells
    for (let idx = 0; idx < selectedChars.length; idx++) {
      const ch = selectedChars[idx];
      const glyph = dna.glyphs[ch];
      const variant = glyph?.variants[0];
      if (!variant) continue;

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = padX + col * cellW;
      const y = headerH + row * cellH;

      // Cell border & subtle guide
      ctx.strokeStyle = '#D6DCE5';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 2, y + 2, cellW - 4, cellH - 4);

      // Baseline hint
      ctx.strokeStyle = '#EEF2F6';
      ctx.beginPath();
      ctx.moveTo(x + 6, y + cellH - 16);
      ctx.lineTo(x + cellW - 6, y + cellH - 16);
      ctx.stroke();

      // Label tag badge at top-left
      ctx.fillStyle = '#ECFCCB';
      ctx.fillRect(x + 4, y + 4, 24, 18);
      ctx.fillStyle = '#093626';
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, x + 16, y + 13);

      // Actual user vector strokes
      drawNormalizedVariant(
        variant.strokes,
        variant.aspectRatio,
        x + 8,
        y + 22,
        cellW - 16,
        cellH - 28,
      );
    }

    // Draw learned whole-words & formulas strip at bottom
    if (hasWordStrip) {
      const stripTop = headerH + charGridH + 8;
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('LEARNED WHOLE WORDS & FORMULAS:', padX, stripTop);

      const unitW = Math.floor((canvasW - padX * 2) / extraUnits.length);
      for (let i = 0; i < extraUnits.length; i++) {
        const unit = extraUnits[i];
        const ux = padX + i * unitW;
        const uy = stripTop + 16;
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.strokeRect(ux + 2, uy, unitW - 4, 72);

        ctx.fillStyle = '#093626';
        ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(unit.label.slice(0, 14), ux + unitW / 2, uy + 4);

        drawNormalizedVariant(
          unit.variant.strokes,
          unit.variant.aspectRatio,
          ux + 6,
          uy + 20,
          unitW - 12,
          48,
        );
      }
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    specimenCache = { signature, dataUrl };
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * Spatial Handwriting Locator:
 * Groups handwritten ink strokes on the A4 logical page (818 x 1157) into distinct spatial
 * regions (lines / clusters), identifies WHERE the student wrote (top/middle/bottom, right/center/left),
 * and runs local DNA recognition enriched with Personal Handwriting Memory vocabulary.
 */
export function locateHandwritingRegionsOnPage(
  rawStrokes: RawStroke[],
  dnaStore: HandwritingDNAStore,
  contextWords: string[] = [],
  preferredDir: 'rtl' | 'ltr' = 'rtl',
  memoryOverride?: PersonalAiMemoryStore,
): SpatialInkRegion[] {
  const validStrokes = (rawStrokes || []).filter((s) => Array.isArray(s) && s.length >= 2);
  if (validStrokes.length === 0) return [];

  const PAGE_W = 818;
  const PAGE_H = 1157;

  const strokeBoxes = validStrokes.map((stroke) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of stroke) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    return {
      stroke,
      minX,
      maxX,
      minY,
      maxY,
      cy: (minY + maxY) / 2,
      cx: (minX + maxX) / 2,
    };
  });

  // Sort top-to-bottom and group strokes into spatial writing lines/regions
  strokeBoxes.sort((a, b) => a.minY - b.minY);

  interface RegionCluster {
    strokes: RawStroke[];
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }

  const clusters: RegionCluster[] = [];
  const VERTICAL_MERGE_PX = 44;

  for (const box of strokeBoxes) {
    let target: RegionCluster | null = null;
    for (const cl of clusters) {
      const verticalOverlap =
        box.minY <= cl.maxY + VERTICAL_MERGE_PX && box.maxY >= cl.minY - VERTICAL_MERGE_PX;
      if (verticalOverlap) {
        target = cl;
        break;
      }
    }
    if (!target) {
      clusters.push({
        strokes: [box.stroke],
        minX: box.minX,
        maxX: box.maxX,
        minY: box.minY,
        maxY: box.maxY,
      });
    } else {
      target.strokes.push(box.stroke);
      target.minX = Math.min(target.minX, box.minX);
      target.maxX = Math.max(target.maxX, box.maxX);
      target.minY = Math.min(target.minY, box.minY);
      target.maxY = Math.max(target.maxY, box.maxY);
    }
  }

  const mem = memoryOverride ?? loadPersonalMemory();
  const mergedVocab = Array.from(
    new Set([...contextWords, ...getHandwritingMemoryVocabulary(mem)]),
  );

  return clusters.slice(0, 8).map((cl, idx) => {
    const cxPct = Math.round((((cl.minX + cl.maxX) / 2) / PAGE_W) * 100);
    const yStartPct = Math.max(0, Math.min(100, Math.round((cl.minY / PAGE_H) * 100)));
    const yEndPct = Math.max(yStartPct, Math.min(100, Math.round((cl.maxY / PAGE_H) * 100)));
    const cyPct = (yStartPct + yEndPct) / 2;

    const vHe = cyPct < 33 ? 'עליון' : cyPct < 66 ? 'אמצעי' : 'תחתון';
    const vEn = cyPct < 33 ? 'Top' : cyPct < 66 ? 'Middle' : 'Bottom';
    const hHe = cxPct < 33 ? 'שמאלי' : cxPct < 66 ? 'מרכזי' : 'ימני';
    const hEn = cxPct < 33 ? 'Left' : cxPct < 66 ? 'Center' : 'Right';

    const localRec = recognizeInkAndSolve(cl.strokes, dnaStore, mergedVocab, preferredDir);
    const tentativeText = (localRec.text || '').trim();
    const isMath =
      Boolean(localRec.mathResult?.valid) ||
      /[=+\-*/^×÷√∑∫θπ]/.test(tentativeText);

    return {
      index: idx + 1,
      bbox: {
        x: Math.round(cl.minX),
        y: Math.round(cl.minY),
        width: Math.max(12, Math.round(cl.maxX - cl.minX)),
        height: Math.max(12, Math.round(cl.maxY - cl.minY)),
      },
      strokeCount: cl.strokes.length,
      zoneLabelHe: `${vHe}-${hHe}`,
      zoneLabelEn: `${vEn}-${hEn}`,
      yPctRange: `${yStartPct}%–${yEndPct}%`,
      tentativeText,
      confidence: localRec.confidence,
      isMath,
    };
  });
}

/**
 * Builds a structured, token-efficient Handwriting DNA + Spatial Location + Memory context
 * block injected into Ink Chat, Ink Gesture, Read-Ink OCR, Practice Grading, and Local AI.
 */
export function buildHandwritingDnaPromptContext(params: {
  dnaStore: HandwritingDNAStore;
  pageStrokes?: RawStroke[];
  circledBbox?: { x: number; y: number; width: number; height: number } | null;
  circledLocalGuess?: string;
  hasPdfBackground?: boolean;
  hasSpecimenImage?: boolean;
  contextWords?: string[];
  preferredDir?: 'rtl' | 'ltr';
  lang: AppLanguage;
  memoryOverride?: PersonalAiMemoryStore;
}): string {
  const {
    dnaStore,
    pageStrokes = [],
    circledBbox,
    circledLocalGuess,
    hasPdfBackground,
    hasSpecimenImage,
    contextWords = [],
    preferredDir = 'rtl',
    lang,
    memoryOverride,
  } = params;

  const isEn = lang === 'en';
  const mem = memoryOverride ?? loadPersonalMemory();
  const lines: string[] = [];

  // 1. Style DNA Fingerprint
  const { slantDeg, strokeWeight, widthScale, cornerSharpness = 0.75 } = dnaStore.styleDNA;
  const shapeFeel =
    cornerSharpness >= 0.95
      ? isEn
        ? 'angular/sharp strokes'
        : 'קווים זוויתיים וחדים'
      : cornerSharpness <= 0.62
        ? isEn
          ? 'rounded/flowing cursive strokes'
          : 'קווים עגולים וזורמים'
        : isEn
          ? 'balanced semi-cursive strokes'
          : 'קווים מאוזנים';

  lines.push(
    isEn
      ? `DNA Profile: ${dnaStore.overallKnowledge}% trained (${dnaStore.learnedCount} learned glyphs, ${dnaStore.wordCount} whole words, fidelity ${dnaStore.fidelityScore}%). Style fingerprint: slant ${slantDeg}°, stroke weight ${strokeWeight}x, width scale ${widthScale}x, ${shapeFeel}, letter spacing ${dnaStore.spacingMetrics.letterSpacing}px.`
      : `פרופיל טביעת כתב היד (DNA): ${dnaStore.overallKnowledge}% מאומן (${dnaStore.learnedCount} תווים נלמדו, ${dnaStore.wordCount} מילים שלמות, דיוק ${dnaStore.fidelityScore}%). מאפייני כתיבה: נטייה ${slantDeg}°, עובי קו ${strokeWeight}x, רוחב ${widthScale}x, ${shapeFeel}, ריווח אותיות ${dnaStore.spacingMetrics.letterSpacing}px.`,
  );

  // 1b. Universal domain coverage + real fidelity / blind-test / pen-pace telemetry
  const cp = dnaStore.categoryProgress;
  if (cp) {
    lines.push(
      isEn
        ? `Domain Coverage: Hebrew ${cp.hebrew.learned}/${cp.hebrew.total}, English (a-z & A-Z) ${cp.english.learned}/${cp.english.total}, Numbers ${cp.numbers.learned}/${cp.numbers.total}, Math/Formulas ${cp.formulas.learned}/${cp.formulas.total}.`
        : `כיסוי תחומים בכתב היד: עברית ${cp.hebrew.learned}/${cp.hebrew.total}, אנגלית (קטנות וגדולות) ${cp.english.learned}/${cp.english.total}, ספרות ${cp.numbers.learned}/${cp.numbers.total}, נוסחאות ופיסוק ${cp.formulas.learned}/${cp.formulas.total}.`,
    );
  }
  const extraMetrics: string[] = [];
  if (dnaStore.predictionFidelity && dnaStore.predictionFidelity.sampleCount > 0) {
    extraMetrics.push(
      isEn
        ? `prediction-vs-ink fidelity ${dnaStore.predictionFidelity.score}% (${dnaStore.predictionFidelity.sampleCount} samples)`
        : `דיוק חיזוי מול דיו אמיתי ${dnaStore.predictionFidelity.score}% (${dnaStore.predictionFidelity.sampleCount} דוגמאות)`,
    );
  }
  if (dnaStore.blindTestStats && dnaStore.blindTestStats.totalTrials > 0) {
    extraMetrics.push(
      isEn
        ? `blind-test fool rate ${dnaStore.blindTestStats.foolRatePct}% (${dnaStore.blindTestStats.totalTrials} trials)`
        : `שיעור הטעיה במבחן עיוור ${dnaStore.blindTestStats.foolRatePct}% (${dnaStore.blindTestStats.totalTrials} ניסיונות)`,
    );
  }
  let neatCount = 0;
  let fastCount = 0;
  for (const g of Object.values(dnaStore.glyphs)) {
    if (!g.isUserLearned) continue;
    for (const v of g.variants) {
      if (v.dynamics?.pace === 'neat') neatCount += 1;
      else if (v.dynamics?.pace === 'fast') fastCount += 1;
    }
  }
  if (neatCount + fastCount >= 3) {
    const dominantPace =
      fastCount > neatCount
        ? isEn
          ? 'fast lecture-note pace'
          : 'קצב כתיבה מהיר (הרצאה)'
        : isEn
          ? 'neat deliberate pace'
          : 'קצב כתיבה מסודר';
    extraMetrics.push(dominantPace);
  }
  if (extraMetrics.length > 0) {
    lines.push(
      isEn
        ? `Measured Pen & Quality Telemetry: ${extraMetrics.join(' · ')}.`
        : `מדדי עט ואיכות אמיתיים: ${extraMetrics.join(' · ')}.`,
    );
  }

  // 2. Learned personal vocabulary & formula bank
  const learnedWords = Object.keys(dnaStore.wordUnits || {}).slice(0, 14);
  const learnedFormulas = Object.values(dnaStore.formulaUnits || {})
    .map((f) => f.label)
    .slice(0, 8);
  if (learnedWords.length > 0) {
    lines.push(
      isEn
        ? `Student's learned handwritten words: ${learnedWords.join(', ')}`
        : `מילים שנלמדו מכתב היד של הסטודנט: ${learnedWords.join(', ')}`,
    );
  }
  if (learnedFormulas.length > 0) {
    lines.push(
      isEn
        ? `Student's saved handwritten formulas: ${learnedFormulas.join(' | ')}`
        : `נוסחאות שנשמרו מכתב היד של הסטודנט: ${learnedFormulas.join(' | ')}`,
    );
  }

  // 3. Persistent Handwriting Recognition Memory (confirmed readings + confusion corrections)
  const memoryHints = buildHandwritingMemoryHints(mem, lang);
  if (memoryHints) {
    lines.push(memoryHints);
  }

  // 4. Spatial Handwriting Regions on Current Page ("where the handwriting is")
  if (pageStrokes.length > 0) {
    const regions = locateHandwritingRegionsOnPage(
      pageStrokes,
      dnaStore,
      contextWords,
      preferredDir,
      mem,
    );
    if (regions.length > 0) {
      const regionSummary = regions
        .map((r) => {
          const guessPart =
            r.tentativeText && r.confidence >= 35
              ? isEn
                ? ` · local DNA guess: "${r.tentativeText}" (${r.confidence}%)`
                : ` · זיהוי DNA מקומי: «${r.tentativeText}» (${r.confidence}%)`
              : '';
          return isEn
            ? `Region #${r.index} [${r.zoneLabelEn}, y:${r.yPctRange}, ${r.strokeCount} strokes${r.isMath ? ', math' : ''}${guessPart}]`
            : `אזור #${r.index} [${r.zoneLabelHe}, גובה ${r.yPctRange}, ${r.strokeCount} קווים${r.isMath ? ', מתמטיקה' : ''}${guessPart}]`;
        })
        .join('; ');
      lines.push(
        isEn
          ? `Handwritten Ink Map on Page (${pageStrokes.length} total strokes): ${regionSummary}`
          : `מיקום כתב היד של הסטודנט בדף (סה"כ ${pageStrokes.length} קווי דיו): ${regionSummary}`,
      );
    }
  }

  if (circledBbox) {
    const yStart = Math.round((circledBbox.y / 1157) * 100);
    const yEnd = Math.round(((circledBbox.y + circledBbox.height) / 1157) * 100);
    const xStart = Math.round((circledBbox.x / 818) * 100);
    lines.push(
      isEn
        ? `Active Circled Lasso Focus: page zone x:${xStart}%, y:${yStart}%–${yEnd}%${hasPdfBackground ? ' (handwritten ink drawn OVER a PDF slide — distinguish student pen strokes from printed PDF text!)' : ''}${circledLocalGuess ? ` · Local DNA preliminary reading: "${circledLocalGuess}"` : ''}.`
        : `אזור מוקף פעיל (לאסו): מיקום בדף x:${xStart}%, גובה ${yStart}%–${yEnd}%${hasPdfBackground ? ' (כתב יד מעל שקף PDF — הפרד בבירור בין כתב היד של הסטודנט לטקסט המודפס בשקף!)' : ''}${circledLocalGuess ? ` · קריאת DNA ראשונית: «${circledLocalGuess}»` : ''}.`,
    );
  } else if (hasPdfBackground && pageStrokes.length > 0) {
    lines.push(
      isEn
        ? 'Layer Hint: This page contains BOTH a printed PDF slide background AND student handwritten ink strokes on top. Separate printed slide content from the student’s own handwriting.'
        : 'רמז שכבות: בדף יש גם שקף PDF מודפס וגם כתב יד אישי של הסטודנט מעליו. הבדל בבירור בין השקף המודפס לבין ההערות שהסטודנט כתב ביד.',
    );
  }

  // 5. Visual Specimen Reference Sheet grounding instruction
  if (hasSpecimenImage) {
    lines.push(
      isEn
        ? 'VISUAL DNA REFERENCE ATTACHED: The final attached image is THIS student’s Personal Handwriting DNA Reference Sheet showing labeled examples of how they write individual letters, digits, symbols, and words. Actively compare unclear handwritten strokes against this reference sheet so you never misread their personal handwriting.'
        : 'מצורף דף ייחוס ויזואלי לטביעת כתב היד (DNA): התמונה האחרונה המצורפת היא טבלת הייחוס האישית של הסטודנט שמראה בדיוק איך הוא כותב כל אות, ספרה, סימן ומילה. השווה אותיות לא ברורות מול טבלה זו כדי לא להתבלבל בזיהוי כתב היד האישי שלו.',
    );
  }

  return lines.join('\n');
}

export function getHandwritingBridgeStats(
  dnaStore: HandwritingDNAStore,
  memoryOverride?: PersonalAiMemoryStore,
): HandwritingBridgeStats {
  const mem = memoryOverride ?? loadPersonalMemory();
  const learnedWords = Object.keys(dnaStore.wordUnits || {}).length;
  const learnedFormulas = Object.keys(dnaStore.formulaUnits || {}).length;
  return {
    overallKnowledge: dnaStore.overallKnowledge,
    fidelityScore: dnaStore.fidelityScore,
    learnedGlyphs: dnaStore.learnedCount,
    learnedWords,
    learnedFormulas,
    rememberedReadings: mem.handwritingReadings.length,
    rememberedCorrections: mem.handwritingConfusions.length,
    hasVisualSpecimen: dnaStore.learnedCount >= 3 || learnedWords > 0 || learnedFormulas > 0,
  };
}
