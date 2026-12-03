import {
  normalizeFormulaKey,
  normalizeWordToken,
  type HandwritingDNAStore,
  type SpacingMetrics,
  type StyleDNA,
} from './handwritingDNA';
import { collapseSpacedFractions, has2DMathStructure } from './mathAST';
import { synthesizeMissingHebrewGlyph } from './hebrewGlyphSynthesis';
import { synthesizeMissingEnglishGlyph } from './englishGlyphSynthesis';
import { synthesizeCompositeMathGlyph } from './mathSymbolSynthesis';

export type GlyphZoneKind =
  | 'baseline-dot'
  | 'descender-punct'
  | 'midline-operator'
  | 'top-mark'
  | 'full-punct'
  | 'descender-letter'
  | 'ascender-letter'
  | 'standard';

export interface GlyphZoneSpec {
  zone: GlyphZoneKind;
  /** Minimum width as a fraction of sizePx (prevents narrow punctuation from stretching). */
  minWRatio: number;
  /** Target baseline position in the 0..1 normalized EM box. */
  targetBaseline: number;
  /** Vertical scale adjustment for unlearned/normalized small punctuation marks. */
  verticalShiftRatio: number;
}

export interface DirectionalRun {
  dir: 'rtl' | 'ltr';
  tokens: string[];
}

export type SynthesisUnitLayer = 'formula' | 'word' | 'pair' | 'glyph' | 'fallback';

export interface SynthesisUnitBreakdown {
  text: string;
  layer: SynthesisUnitLayer;
}

export interface SentenceTokenAnalysis {
  token: string;
  dir: 'rtl' | 'ltr';
  units: SynthesisUnitBreakdown[];
  pauseAfterPx: number;
  wristArcPx: number;
}

export interface SentenceSynthesisReport {
  tokens: SentenceTokenAnalysis[];
  wordGapPx: number;
  charGapPx: number;
  counts: Record<SynthesisUnitLayer, number>;
  personalCoveragePct: number;
}

const BASELINE_DOT_CHARS = new Set(['.', '…']);
const DESCENDER_PUNCT_CHARS = new Set([',', ';']);
const MIDLINE_OPERATOR_CHARS = new Set([
  '-', '–', '—', '=', '+', '×', '·', '÷', '±', '≈', '≠', '≤', '≥', '<', '>', '~', '→', '←', '↔',
]);
const TOP_MARK_CHARS = new Set(["'", '"', '׳', '״', '°', '`', '′', '″']);
const FULL_PUNCT_CHARS = new Set(['!', '?', ':', '(', ')', '[', ']', '{', '}', '|', '/']);
const DESCENDER_LETTERS = new Set(['ק', 'ך', 'ן', 'ף', 'ץ', 'g', 'j', 'p', 'q', 'y']);
const ASCENDER_LETTERS = new Set(['ל', 'b', 'd', 'f', 'h', 'k', 't']);
const NARROW_RIGHT_EDGE_CHARS = new Set(['י', 'ו', 'ן', 'ז', 'ר', 'ד', 'ג']);
const CLOSING_PUNCT_CHARS = new Set(['.', ',', ';', ':', '!', '?', ')', ']', '}', '״', '׳']);
const OPENING_PUNCT_CHARS = new Set(['(', '[', '{', '"', "'"]);

export const HEBREW_CHAR_REGEX = /[\u0590-\u05FF]/;
/** Strong LTR characters (Latin letters, digits, math operators/symbols — excluding neutral punctuation/dashes). */
export const STRONG_LTR_CHAR_REGEX =
  /[A-Za-z0-9=+*/^_<>α-ωΑ-ΩΔθπ∑∫∮∂∇√∞∏≈≡∝×·÷±∓≠≤≥∈∉⊂⊆∪∩∅∀∃∧∨¬→←↔⇒⇔⁰-⁹₀-₉]/;
const NEUTRAL_PUNCT_ONLY_REGEX = /^[\s.,:;!?'"׳״()[\]{}\-–—…|]+$/;

/**
 * Splits a single line of text into clean directional (RTL / LTR) token runs.
 * - Normalizes tabs/multiple spaces without losing words.
 * - Keeps neutral punctuation/dashes ("—", "-", ":") attached to the surrounding directional run
 *   so Hebrew sentences like "שלום — עולם" are never fractured into LTR islands.
 */
export function splitBidirectionalRuns(text: string): DirectionalRun[] {
  const words = collapseSpacedFractions(text)
    .replace(/\r/g, '')
    .trim()
    .split(/[ \t]+/)
    .filter(Boolean);

  if (words.length === 0) return [];

  const lineHasHebrew = HEBREW_CHAR_REGEX.test(text);
  const defaultDir: 'rtl' | 'ltr' = lineHasHebrew ? 'rtl' : 'ltr';
  const runs: DirectionalRun[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const hasHebrew = HEBREW_CHAR_REGEX.test(word);
    const hasStrongLtr = STRONG_LTR_CHAR_REGEX.test(word);

    let dir: 'rtl' | 'ltr';
    if (hasHebrew) {
      dir = 'rtl';
    } else if (hasStrongLtr) {
      dir = 'ltr';
    } else if (NEUTRAL_PUNCT_ONLY_REGEX.test(word)) {
      // Neutral dash/punctuation inherits previous run direction (or line default)
      dir = runs.length > 0 ? runs[runs.length - 1].dir : defaultDir;
    } else {
      dir = defaultDir;
    }

    const last = runs[runs.length - 1];
    if (last && last.dir === dir) {
      last.tokens.push(word);
    } else {
      runs.push({ dir, tokens: [word] });
    }
  }
  return runs;
}

/**
 * Orders a line's tokens in visual Left-to-Right order while respecting base paragraph direction:
 * - For an LTR line: `[t0, t1, t2, ...]`
 * - For an RTL line (contains Hebrew): runs are placed Right-to-Left across the page,
 *   while tokens inside an `'ltr'` run (e.g. `"F = ma"` or `"Quick Study"`) keep their
 *   natural Left-to-Right order instead of being reversed!
 */
export function orderLineTokensVisualLtr(lineText: string): {
  isBaseRtl: boolean;
  visualLtrTokens: Array<{ token: string; runDir: 'rtl' | 'ltr'; runTransitionAfter: boolean }>;
} {
  const runs = splitBidirectionalRuns(lineText);
  if (runs.length === 0) return { isBaseRtl: false, visualLtrTokens: [] };
  const isBaseRtl = HEBREW_CHAR_REGEX.test(lineText);
  const orderedRuns = isBaseRtl ? [...runs].reverse() : runs;
  const out: Array<{ token: string; runDir: 'rtl' | 'ltr'; runTransitionAfter: boolean }> = [];
  for (let rIdx = 0; rIdx < orderedRuns.length; rIdx++) {
    const run = orderedRuns[rIdx];
    const visualRunTokens = run.dir === 'rtl' ? [...run.tokens].reverse() : run.tokens;
    for (let tIdx = 0; tIdx < visualRunTokens.length; tIdx++) {
      const isLastInRun = tIdx === visualRunTokens.length - 1;
      const hasNextRun = rIdx < orderedRuns.length - 1;
      out.push({
        token: visualRunTokens[tIdx],
        runDir: run.dir,
        runTransitionAfter: isLastInRun && hasNextRun,
      });
    }
  }
  return { isBaseRtl, visualLtrTokens: out };
}

export function getGlyphZoneSpec(label: string): GlyphZoneSpec {
  const chars = Array.from(label);
  if (chars.length === 1) {
    const ch = chars[0];
    if (BASELINE_DOT_CHARS.has(ch)) {
      return { zone: 'baseline-dot', minWRatio: 0.13, targetBaseline: 0.80, verticalShiftRatio: 0.04 };
    }
    if (DESCENDER_PUNCT_CHARS.has(ch)) {
      return { zone: 'descender-punct', minWRatio: 0.15, targetBaseline: 0.88, verticalShiftRatio: 0.08 };
    }
    if (MIDLINE_OPERATOR_CHARS.has(ch)) {
      return { zone: 'midline-operator', minWRatio: 0.24, targetBaseline: 0.62, verticalShiftRatio: -0.06 };
    }
    if (TOP_MARK_CHARS.has(ch)) {
      return { zone: 'top-mark', minWRatio: 0.13, targetBaseline: 0.40, verticalShiftRatio: -0.18 };
    }
    if (FULL_PUNCT_CHARS.has(ch)) {
      return { zone: 'full-punct', minWRatio: 0.16, targetBaseline: 0.74, verticalShiftRatio: 0 };
    }
    if (DESCENDER_LETTERS.has(ch)) {
      return { zone: 'descender-letter', minWRatio: 0.22, targetBaseline: 0.74, verticalShiftRatio: 0 };
    }
    if (ASCENDER_LETTERS.has(ch)) {
      return { zone: 'ascender-letter', minWRatio: 0.22, targetBaseline: 0.73, verticalShiftRatio: 0 };
    }
  }

  // Multi-char unit (whole word or pair): inspect all chars
  const hasDescender = chars.some((c) => DESCENDER_LETTERS.has(c));
  const hasAscender = chars.some((c) => ASCENDER_LETTERS.has(c));
  if (hasDescender) {
    return { zone: 'descender-letter', minWRatio: 0.56, targetBaseline: 0.74, verticalShiftRatio: 0 };
  }
  if (hasAscender) {
    return { zone: 'ascender-letter', minWRatio: 0.56, targetBaseline: 0.73, verticalShiftRatio: 0 };
  }
  return {
    zone: 'standard',
    minWRatio: chars.length > 1 ? 0.56 : 0.22,
    targetBaseline: 0.74,
    verticalShiftRatio: 0,
  };
}

export interface ProportionalWordSlot {
  token: string;
  weight: number;
  widthPct: number;
  minX: number;
  maxX: number;
}

/**
 * Single shared proportional word-slot layout used by BOTH the visual ghost slot guides
 * in `HandwritingSetupScreen` and `learnWordOrLineSample`'s slot-based word cutter.
 */
export function computeProportionalWordSlots(
  tokens: string[],
  canvasWidth: number,
  isRtl: boolean,
  padRatio = 0.04,
): ProportionalWordSlot[] {
  if (tokens.length === 0) return [];
  const safeW = Math.max(40, canvasWidth);
  const padX = safeW * padRatio;
  const usableW = Math.max(40, safeW - padX * 2);
  const weights = tokens.map((tok) => Math.max(2, Array.from(tok).length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let cursor = isRtl ? safeW - padX : padX;

  return tokens.map((token, idx) => {
    const weight = weights[idx];
    const ratio = weight / totalWeight;
    const slotW = ratio * usableW;
    let minX: number;
    let maxX: number;
    if (isRtl) {
      maxX = cursor;
      minX = cursor - slotW;
      cursor = minX;
    } else {
      minX = cursor;
      maxX = cursor + slotW;
      cursor = maxX;
    }
    return {
      token,
      weight,
      widthPct: Number((ratio * 100).toFixed(4)),
      minX,
      maxX,
    };
  });
}

/**
 * Computes natural proportional character (letter-to-letter) gap in pixels,
 * shared identically across screen SVG synthesis (PersonalInkText) and PDF/PNG Canvas export.
 */
export function computeCharGapPx(
  sizePx: number,
  spacing: 'compact' | 'medium' | 'wide',
  spacingMetrics?: Partial<SpacingMetrics>,
): number {
  const measured = typeof spacingMetrics?.letterSpacing === 'number' ? spacingMetrics.letterSpacing : 2.2;
  const scale = sizePx / 22;
  if (spacing === 'compact') {
    return Number(Math.max(-0.8, Math.min(2.2, (measured - 2.6) * 0.55 * scale)).toFixed(1));
  }
  if (spacing === 'wide') {
    return Number(Math.max(1.4, Math.min(7.5, measured * 0.95 * scale)).toFixed(1));
  }
  return Number(Math.max(-0.5, Math.min(6.0, (measured - 1.6) * 0.82 * scale)).toFixed(1));
}

export interface SharedGlyphRenderMetrics {
  widthPx: number;
  baselineShiftPx: number;
  effectiveSlantDeg: number;
  targetBaseline: number;
}

/**
 * Single shared glyph geometry & slant core used identically by BOTH
 * `PersonalInkText.tsx` (screen SVG) and `exportPage.ts` (PDF/PNG Canvas).
 * - Prevents double-slanting learned glyphs (which already carry the user's natural slant).
 * - Uses the same 0.72 baseline-locking factor & 7-Zone vertical nudge everywhere.
 */
export function computeGlyphRenderMetrics(params: {
  label: string;
  aspectRatio: number;
  baselineRatio?: number;
  sizePx: number;
  styleDNA: Pick<StyleDNA, 'widthScale' | 'slantDeg'>;
  isLearned: boolean;
  isMultiUnit?: boolean;
  baselineOffsetPx?: number;
  overrideSlantDeg?: number;
}): SharedGlyphRenderMetrics {
  const {
    label,
    aspectRatio,
    baselineRatio,
    sizePx,
    styleDNA,
    isLearned,
    isMultiUnit = false,
    baselineOffsetPx = 0,
    overrideSlantDeg,
  } = params;
  const zoneSpec = getGlyphZoneSpec(label);
  const widthMultiplier = isLearned ? 1 : styleDNA.widthScale;
  const minW = Math.max(
    2,
    Math.round(sizePx * (isMultiUnit ? Math.max(0.56, zoneSpec.minWRatio) : zoneSpec.minWRatio)),
  );
  const widthPx = Math.max(minW, Math.round(sizePx * aspectRatio * widthMultiplier));

  const isCanonicalLearned =
    isLearned && typeof baselineRatio === 'number' && Math.abs(baselineRatio - 0.74) <= 0.03;
  const effectiveTargetBaseline = isCanonicalLearned ? 0.74 : zoneSpec.targetBaseline;
  const varBaseline = baselineRatio ?? effectiveTargetBaseline;
  const zoneVerticalNudge = isCanonicalLearned ? 0 : zoneSpec.verticalShiftRatio * sizePx;
  const rawShift =
    (effectiveTargetBaseline - varBaseline) * sizePx * 0.72 + baselineOffsetPx + zoneVerticalNudge;
  const baselineShiftPx = Number(
    Math.max(-sizePx * 0.34, Math.min(sizePx * 0.4, rawShift)).toFixed(1),
  );

  // Learned glyphs already embody the user's natural slant; only apply delta if explicitly overridden
  const effectiveSlantDeg = isLearned
    ? overrideSlantDeg !== undefined
      ? Number((overrideSlantDeg - styleDNA.slantDeg).toFixed(2))
      : 0
    : overrideSlantDeg ?? styleDNA.slantDeg;

  return {
    widthPx,
    baselineShiftPx,
    effectiveSlantDeg,
    targetBaseline: zoneSpec.targetBaseline,
  };
}

/**
 * Computes natural proportional word spacing in pixels based on glyph size,
 * user's StyleDNA widthScale, spacing preset, and measured/tuned sentence spacing metrics.
 */
export function computeWordGapPx(
  sizePx: number,
  spacing: 'compact' | 'medium' | 'wide',
  styleDNA: Pick<StyleDNA, 'widthScale'>,
  spacingMetrics?: Partial<SpacingMetrics>,
): number {
  const widthScale = Math.max(0.78, Math.min(1.25, styleDNA.widthScale || 1));
  const avgCharW = sizePx * 0.62 * widthScale;

  const presetFactor = spacing === 'compact' ? 0.88 : spacing === 'wide' ? 1.54 : 1.22;
  let gap = avgCharW * presetFactor;

  // Blend measured/tuned wordSpacing when user has written sentences or adjusted spacing slider
  const measuredConfidence = spacingMetrics?.confidence ?? 0;
  if (measuredConfidence >= 15 && typeof spacingMetrics?.wordSpacing === 'number') {
    const presetScale = spacing === 'compact' ? 0.78 : spacing === 'wide' ? 1.28 : 1.0;
    const scaledMeasured = (spacingMetrics.wordSpacing / 22) * sizePx * 0.76 * presetScale;
    const blendWeight = Math.min(0.78, measuredConfidence / 115);
    gap = gap * (1 - blendWeight) + scaledMeasured * blendWeight;
  }

  const minGap = Math.max(6, Math.round(sizePx * (spacing === 'compact' ? 0.34 : 0.44)));
  const maxGap = Math.round(sizePx * (spacing === 'wide' ? 1.8 : 1.55));
  return Math.max(minGap, Math.min(maxGap, Math.round(gap)));
}

/**
 * Computes extra breathing space (marginInlineEnd) after punctuation marks
 * plus subtle deterministic human rhythm variation so sentences read like natural handwriting.
 */
export function computePunctuationPausePx(
  token: string,
  baseWordGapPx: number,
  wordIdx: number,
  baselineJitter = 0.65,
): number {
  const trimmed = token.trim();
  let extra = 0;

  if (/[.!?…]["'״׳)\]]*$/.test(trimmed)) {
    extra = Math.round(baseWordGapPx * 0.55);
  } else if (/[,;:]["'״׳)\]]*$/.test(trimmed)) {
    extra = Math.round(baseWordGapPx * 0.28);
  }

  // Deterministic pseudo-Gaussian micro-rhythm (-1.5px .. +1.5px)
  const wave = Math.sin(wordIdx * 2.17 + 0.4) * 0.6 + Math.cos(wordIdx * 1.13) * 0.4;
  const microRhythm = wave * 1.25 * Math.max(0.25, Math.min(1.2, baselineJitter));
  return Number(Math.max(-2, extra + microRhythm).toFixed(1));
}

/**
 * Asymmetric optical kerning for Hebrew/English letters and attached punctuation.
 */
export function computeOpticalKernPx(ch: string, nextCh: string | undefined, sizePx: number): number {
  if (!nextCh) return 0;
  // Pull closing punctuation slightly closer to preceding character
  if (CLOSING_PUNCT_CHARS.has(nextCh) && !CLOSING_PUNCT_CHARS.has(ch)) {
    return Number((-Math.max(1.0, sizePx * 0.065)).toFixed(1));
  }
  // Pull opening bracket/quote closer to following character
  if (OPENING_PUNCT_CHARS.has(ch) && !OPENING_PUNCT_CHARS.has(nextCh)) {
    return Number((-Math.max(0.8, sizePx * 0.05)).toFixed(1));
  }
  // Narrow Hebrew letters tuck gently toward neighbor
  if (NARROW_RIGHT_EDGE_CHARS.has(ch) || NARROW_RIGHT_EDGE_CHARS.has(nextCh)) {
    return Number((-Math.max(0.8, sizePx * 0.045)).toFixed(1));
  }
  return 0;
}

/**
 * Subtle organic wrist-arc vertical drift across consecutive words on a ruled line
 * (kept strictly within ±1.1px so words never drift off the ruled line).
 */
export function computeWordWristArcPx(wordIdx: number, baselineJitter = 0.65): number {
  const amp = Math.min(1.1, Math.max(0.25, baselineJitter * 0.9));
  return Number((Math.sin(wordIdx * 0.85) * amp).toFixed(2));
}

/**
 * Resolves how a single token will be synthesized across all 5 handwriting layers:
 * 1. Saved Personal Formula (`formulaUnits`) or 2D Math AST
 * 2. Learned Whole Word (`wordUnits`)
 * 3. Connected Hebrew Letter Pairs (`pairUnits`)
 * 4. Learned Individual Glyphs (`glyphs` with `isUserLearned`)
 * 5. Style-Morphed Base Fallback (`fallback`)
 */
export function resolveTokenSynthesisUnits(
  word: string,
  dna: HandwritingDNAStore,
): SynthesisUnitBreakdown[] {
  if (!word) return [];

  if (!HEBREW_CHAR_REGEX.test(word) && dna.formulaUnits) {
    const fKey = normalizeFormulaKey(word);
    if (dna.formulaUnits[fKey]?.variants?.length) {
      return [{ text: word, layer: 'formula' }];
    }
  }

  if (has2DMathStructure(word)) {
    return [{ text: word, layer: 'formula' }];
  }

  const classifySingleChar = (ch: string): SynthesisUnitLayer => {
    const g = dna.glyphs[ch];
    if (g?.isUserLearned && g.variants.length > 0) return 'glyph';
    if (synthesizeMissingHebrewGlyph(ch, dna) || synthesizeMissingEnglishGlyph(ch, dna)) {
      return 'glyph';
    }
    const mathSynth = synthesizeCompositeMathGlyph(ch, dna);
    if (mathSynth?.isDerivedFromUser) return 'glyph';
    return 'fallback';
  };

  const cleanCore = normalizeWordToken(word);
  const wordEntry = cleanCore ? dna.wordUnits?.[cleanCore] : undefined;
  if (cleanCore && wordEntry && wordEntry.variants.length > 0 && word.includes(cleanCore)) {
    const startIdx = word.indexOf(cleanCore);
    const units: SynthesisUnitBreakdown[] = [];
    for (const ch of Array.from(word.slice(0, startIdx))) {
      units.push({ text: ch, layer: classifySingleChar(ch) });
    }
    units.push({ text: cleanCore, layer: 'word' });
    for (const ch of Array.from(word.slice(startIdx + cleanCore.length))) {
      units.push({ text: ch, layer: classifySingleChar(ch) });
    }
    return units;
  }

  const chars = Array.from(word);
  const units: SynthesisUnitBreakdown[] = [];
  let i = 0;
  while (i < chars.length) {
    if (i + 1 < chars.length) {
      const pairStr = chars[i] + chars[i + 1];
      const pairEntry = dna.pairUnits?.[pairStr];
      if (pairEntry && pairEntry.variants.length > 0) {
        units.push({ text: pairStr, layer: 'pair' });
        i += 2;
        continue;
      }
    }
    units.push({ text: chars[i], layer: classifySingleChar(chars[i]) });
    i += 1;
  }
  return units;
}

/**
 * Full sentence synthesis audit: traces every token, its active layer(s), spacing metrics,
 * punctuation pauses, baseline wrist-arc drift, and overall personal-ink coverage %.
 */
export function analyzeSentenceSynthesis(
  text: string,
  dna: HandwritingDNAStore,
  options?: { sizePx?: number; spacing?: 'compact' | 'medium' | 'wide' },
): SentenceSynthesisReport {
  const sizePx = options?.sizePx ?? 22;
  const spacing = options?.spacing ?? 'medium';
  const styleDNA = dna.styleDNA || { widthScale: 1, baselineJitter: 0.65 };
  const wordGapPx = computeWordGapPx(sizePx, spacing, styleDNA, dna.spacingMetrics);
  const charGapPx = computeCharGapPx(sizePx, spacing, dna.spacingMetrics);

  const counts: Record<SynthesisUnitLayer, number> = {
    formula: 0,
    word: 0,
    pair: 0,
    glyph: 0,
    fallback: 0,
  };

  const tokens: SentenceTokenAnalysis[] = [];
  let totalChars = 0;
  let personalChars = 0;
  let globalWordIdx = 0;

  for (const para of text.split('\n')) {
    const runs = splitBidirectionalRuns(para);
    for (const run of runs) {
      for (const tok of run.tokens) {
        const units = resolveTokenSynthesisUnits(tok, dna);
        for (const u of units) {
          counts[u.layer] += 1;
          const charLen = Math.max(1, Array.from(u.text).length);
          totalChars += charLen;
          if (u.layer !== 'fallback') {
            personalChars += charLen;
          }
        }
        tokens.push({
          token: tok,
          dir: run.dir,
          units,
          pauseAfterPx: computePunctuationPausePx(tok, wordGapPx, globalWordIdx, styleDNA.baselineJitter),
          wristArcPx: computeWordWristArcPx(globalWordIdx, styleDNA.baselineJitter),
        });
        globalWordIdx += 1;
      }
    }
  }

  return {
    tokens,
    wordGapPx,
    charGapPx,
    counts,
    personalCoveragePct: totalChars > 0 ? Math.round((personalChars / totalChars) * 100) : 0,
  };
}
