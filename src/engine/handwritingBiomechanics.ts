/**
 * Personal Handwriting Biomechanics & Living Synthesis Engine ("המנוע הביומכני החי").
 *
 * Implements 5 market-first personal handwriting innovations:
 *  1. Continuous Personal Shape-Space Morphing (Geodesic Arc-Length Stroke Interpolation)
 *  2. Dual-Register Pace Synthesis ('neat' Exam/Submission vs 'fast' Lecture + Natural Page Rhythm)
 *  3. Personal Biometric Stroke-Replay Timing (Ghost-Pen Live Playback at user's real velocity)
 *  4. Biometric Passport & Forgery "Spot-the-Tell" X-Ray Telemetry
 *  5. Adaptive Momentum Entry/Exit Tail Weaver inside multi-letter words
 */

import type { HandwritingCategory } from '../types';
import type {
  GlyphDNA,
  GlyphVariant,
  GlyphVariantContext,
  HandwritingDNAStore,
  StyleDNA,
  WritingRegister,
} from './handwritingDNA';
import { CORE_HEBREW_CHARS, selectBestGlyphVariant } from './handwritingDNA';
import type { NormalizedPoint, NormalizedStroke } from './hebrewLetters';
import { loadPenCalibration, type PenCalibrationProfile } from './penCalibration';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

const HEBREW_REGEX = /[\u0590-\u05FF]/;
const ENGLISH_REGEX = /[A-Za-z]/;
const DIGIT_REGEX = /[0-9]/;
const NO_TAIL_PUNCT_SET = new Set([
  '.', ',', ':', ';', '!', '?', "'", '"', '׳', '״', '-', '—', '(', ')', '[', ']', '{', '}', '°', '%',
]);

/**
 * Maps any character to its corresponding studio category (`hebrew`, `english`, `numbers`, `formulas`).
 */
export function classifyCharCategory(ch: string): HandwritingCategory {
  if (HEBREW_REGEX.test(ch)) return 'hebrew';
  if (ENGLISH_REGEX.test(ch)) return 'english';
  if (DIGIT_REGEX.test(ch)) return 'numbers';
  return 'formulas';
}

/**
 * Checks whether `ch`'s script category is enabled in `styleDNA.includedCategories`.
 * Defaults to `true` for all scripts when unspecified.
 */
export function isCharCategoryIncluded(ch: string, styleDNA?: StyleDNA): boolean {
  const inc = styleDNA?.includedCategories;
  if (!inc) return true;
  const cat = classifyCharCategory(ch);
  return inc[cat] !== false;
}

/**
 * Resamples a normalized stroke `[x, y, p?]` at evenly spaced arc-length positions so two
 * real strokes drawn at different speeds or point densities can be smoothly interpolated.
 */
export function resampleStrokeByArcLength(
  stroke: NormalizedStroke,
  targetPoints = 20,
): NormalizedStroke {
  const n = Math.max(2, Math.round(targetPoints));
  if (!stroke || stroke.length === 0) return [];
  if (stroke.length === 1) {
    const pt: NormalizedPoint = [
      stroke[0][0],
      stroke[0][1],
      typeof stroke[0][2] === 'number' ? stroke[0][2] : 0.65,
    ];
    return Array.from({ length: n }, () => [pt[0], pt[1], pt[2]]);
  }

  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < stroke.length; i++) {
    const seg = Math.hypot(stroke[i][0] - stroke[i - 1][0], stroke[i][1] - stroke[i - 1][1]);
    total += seg;
    cumLen.push(total);
  }

  if (total < 1e-4) {
    const mid = stroke[Math.floor(stroke.length / 2)];
    const p = typeof mid[2] === 'number' ? mid[2] : 0.65;
    return Array.from({ length: n }, () => [mid[0], mid[1], p]);
  }

  const out: NormalizedStroke = [];
  let cursor = 0;
  for (let k = 0; k < n; k++) {
    const targetDist = (k / (n - 1)) * total;
    while (cursor < cumLen.length - 2 && cumLen[cursor + 1] < targetDist) {
      cursor++;
    }
    const d0 = cumLen[cursor];
    const d1 = cumLen[cursor + 1];
    const t = d1 > d0 ? clamp((targetDist - d0) / (d1 - d0), 0, 1) : 0;
    const p0 = stroke[cursor];
    const p1 = stroke[cursor + 1];
    const pr0 = typeof p0[2] === 'number' ? p0[2] : 0.65;
    const pr1 = typeof p1[2] === 'number' ? p1[2] : 0.65;
    out.push([
      Number((p0[0] + (p1[0] - p0[0]) * t).toFixed(4)),
      Number((p0[1] + (p1[1] - p0[1]) * t).toFixed(4)),
      Number((pr0 + (pr1 - pr0) * t).toFixed(3)),
    ]);
  }
  return out;
}

/**
 * Checks whether two variants of the same character share compatible stroke topology
 * (same stroke count, non-inverted stroke travel directions, compatible aspect ratios)
 * so geodesic blending produces 100% authentic personal shapes without artifacts.
 */
export function areVariantsMorphCompatible(vA: GlyphVariant, vB: GlyphVariant): boolean {
  if (!vA || !vB) return false;
  if (!vA.strokes?.length || vA.strokes.length !== vB.strokes?.length) return false;
  const arA = Math.max(0.12, vA.aspectRatio || 0.65);
  const arB = Math.max(0.12, vB.aspectRatio || 0.65);
  if (Math.max(arA, arB) / Math.min(arA, arB) > 2.15) return false;

  for (let i = 0; i < vA.strokes.length; i++) {
    const sA = vA.strokes[i];
    const sB = vB.strokes[i];
    if (!sA.length || !sB.length) return false;
    const dxA = sA[sA.length - 1][0] - sA[0][0];
    const dyA = sA[sA.length - 1][1] - sA[0][1];
    const dxB = sB[sB.length - 1][0] - sB[0][0];
    const dyB = sB[sB.length - 1][1] - sB[0][1];
    const lenA = Math.hypot(dxA, dyA);
    const lenB = Math.hypot(dxB, dyB);
    // Closed loops or dots have tiny start->end displacement; open strokes must travel in a compatible direction
    if (lenA > 0.18 && lenB > 0.18) {
      const cosAngle = (dxA * dxB + dyA * dyB) / (lenA * lenB);
      if (cosAngle < -0.25) return false;
    }
  }
  return true;
}

/**
 * Innovation #1 — Continuous Personal Shape-Space Morphing:
 * Interpolates smoothly between two authentic user variants `vA` and `vB` at weight `alpha` in [0..1].
 * Falls back cleanly to `vA` or `vB` if stroke topology differs.
 */
export function morphGlyphVariants(
  vA: GlyphVariant,
  vB: GlyphVariant,
  alpha: number,
): GlyphVariant {
  const w = clamp(alpha, 0, 1);
  if (w <= 0.01) return vA;
  if (w >= 0.99) return vB;
  if (!areVariantsMorphCompatible(vA, vB)) {
    return w < 0.5 ? vA : vB;
  }

  const keep = 1 - w;
  const blendedStrokes: NormalizedStroke[] = vA.strokes.map((sA, idx) => {
    const sB = vB.strokes[idx];
    const sampleCount = clamp(Math.max(sA.length, sB.length, 12), 8, 28);
    const rA = resampleStrokeByArcLength(sA, sampleCount);
    const rB = resampleStrokeByArcLength(sB, sampleCount);
    return rA.map((ptA, pIdx) => {
      const ptB = rB[pIdx];
      const prA = typeof ptA[2] === 'number' ? ptA[2] : 0.65;
      const prB = typeof ptB[2] === 'number' ? ptB[2] : 0.65;
      return [
        Number(clamp(ptA[0] * keep + ptB[0] * w, 0, 1).toFixed(4)),
        Number(clamp(ptA[1] * keep + ptB[1] * w, 0.02, 0.99).toFixed(4)),
        Number(clamp(prA * keep + prB * w, 0.05, 0.98).toFixed(3)),
      ] as NormalizedPoint;
    });
  });

  const baseA = typeof vA.baselineRatio === 'number' ? vA.baselineRatio : 0.74;
  const baseB = typeof vB.baselineRatio === 'number' ? vB.baselineRatio : 0.74;

  return {
    ...vA,
    strokes: blendedStrokes,
    aspectRatio: Number((vA.aspectRatio * keep + vB.aspectRatio * w).toFixed(3)),
    baselineRatio: Number((baseA * keep + baseB * w).toFixed(3)),
  };
}

const HIGH_EXIT_LATIN_CHARS = new Set(['o', 'v', 'w', 'r']);
const BASELINE_EXIT_LATIN_CHARS = new Set(['a', 'c', 'd', 'e', 'h', 'i', 'k', 'l', 'm', 'n', 't', 'u']);

/**
 * Innovation #5 — Adaptive Momentum Entry/Exit Tail Weaver + English Semi-Cursive Ligatures:
 * Adds subtle, pressure-tapered pen lead-in and exit tails aligned with the stroke's natural
 * tangent, reading flow direction, and English high-exit (`o,v,w,r`) vs baseline-exit (`a,c,d,e,i,l,m,n,t,u`)
 * ligature geometry when synthesizing adjacent letters inside a word.
 */
export function weaveMomentumTails(
  variant: GlyphVariant,
  opts: {
    char: string;
    prevChar?: string;
    nextChar?: string;
    isRtl: boolean;
    hasPrevInWord: boolean;
    hasNextInWord: boolean;
    register: WritingRegister;
  },
): GlyphVariant {
  if (!variant?.strokes?.length || NO_TAIL_PUNCT_SET.has(opts.char)) {
    return variant;
  }
  if (!opts.hasPrevInWord && !opts.hasNextInWord) {
    return variant;
  }
  const isLatinLower = /^[a-z]$/.test(opts.char);
  const tailScale =
    opts.register === 'neat'
      ? isLatinLower
        ? 0.018
        : 0
      : opts.register === 'fast'
        ? isLatinLower
          ? 0.068
          : 0.048
        : isLatinLower
          ? 0.042
          : 0.028;
  if (tailScale <= 0) return variant;

  const flowDirX = opts.isRtl ? -1 : 1;
  const nextStrokes = variant.strokes.map((st) => st.map((p) => [...p] as NormalizedPoint));

  // Lead-in micro-tail on first stroke when preceded by a letter in the same word
  if (opts.hasPrevInWord && nextStrokes[0].length >= 2) {
    const first = nextStrokes[0];
    const p0 = first[0];
    const p1 = first[1];
    const dx = p0[0] - p1[0];
    const dy = p0[1] - p1[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = (dx / len) * 0.55 + -flowDirX * 0.45;
    let targetLeadY = p0[1] + (dy / len) * 0.5 * tailScale * 0.65;
    if (!opts.isRtl && opts.prevChar) {
      if (HIGH_EXIT_LATIN_CHARS.has(opts.prevChar)) {
        targetLeadY = p0[1] * 0.72 + 0.38 * 0.28;
      } else if (BASELINE_EXIT_LATIN_CHARS.has(opts.prevChar)) {
        targetLeadY = p0[1] * 0.75 + 0.68 * 0.25;
      }
    }
    const leadX = clamp(p0[0] + ux * tailScale * 0.8, 0, 1);
    const leadY = clamp(targetLeadY, 0.06, 0.95);
    if (Math.hypot(leadX - p0[0], leadY - p0[1]) > 0.006) {
      first.unshift([Number(leadX.toFixed(4)), Number(leadY.toFixed(4)), 0.18]);
    }
  }

  // Exit momentum / semi-cursive bridge on last stroke when followed by a letter in the same word
  const lastIdx = nextStrokes.length - 1;
  if (opts.hasNextInWord && nextStrokes[lastIdx].length >= 2) {
    const last = nextStrokes[lastIdx];
    const pEnd = last[last.length - 1];
    const pPrev = last[last.length - 2];
    const dx = pEnd[0] - pPrev[0];
    const dy = pEnd[1] - pPrev[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = (dx / len) * 0.52 + flowDirX * 0.48;
    let uy = (dy / len) * 0.42 - 0.08;
    if (!opts.isRtl && isLatinLower) {
      if (HIGH_EXIT_LATIN_CHARS.has(opts.char)) {
        uy = (0.39 - pEnd[1]) * 1.4;
      } else if (BASELINE_EXIT_LATIN_CHARS.has(opts.char)) {
        uy = -0.35; // gentle upward cursive flick from baseline toward next x-height
      }
    }
    const exitX = clamp(pEnd[0] + ux * tailScale * 1.05, 0, 1);
    const exitY = clamp(pEnd[1] + uy * tailScale * 0.85, 0.06, 0.95);
    if (Math.hypot(exitX - pEnd[0], exitY - pEnd[1]) > 0.006) {
      last.push([Number(exitX.toFixed(4)), Number(exitY.toFixed(4)), 0.16]);
    }
  }

  return {
    ...variant,
    strokes: nextStrokes,
  };
}

/**
 * Applies Geodesic Shape Morphing + subtle occurrence-specific organic breathing to whole-word
 * (`wordUnits`) and letter-pair (`pairUnits`) variants so repeated words never look stamp-cloned.
 */
export function synthesizeLivingMultiUnitVariant(
  variants: GlyphVariant[],
  seed: number,
  styleDNA: StyleDNA,
): GlyphVariant {
  if (!variants || variants.length === 0) {
    return { strokes: [], aspectRatio: 1.2, baselineRatio: 0.74, createdAt: 0 };
  }
  const idx = Math.abs(seed) % variants.length;
  const primary = variants[idx];
  if (styleDNA.enableShapeMorphing === false) return primary;

  if (variants.length >= 2) {
    const partners = variants.filter((v) => v !== primary && areVariantsMorphCompatible(primary, v));
    if (partners.length > 0) {
      const partner = partners[Math.abs(seed * 17 + 3) % partners.length];
      const frac = (Math.abs((seed * 1664525 + 1013904223) >>> 0) % 1000) / 1000;
      const alpha = 0.18 + frac * 0.52;
      return morphGlyphVariants(primary, partner, alpha);
    }
  }

  // Single-variant subtle organic micro-breathing (±1.4% stretch + pressure modulation)
  const wave = (((Math.abs(seed * 7919 + 13) % 100) / 100) - 0.5) * 2; // [-1..1]
  const scaleX = 1 + wave * 0.014;
  const pShift = wave * 0.04;
  const breathed: NormalizedStroke[] = primary.strokes.map((st) =>
    st.map((pt): NormalizedPoint => [
      Number(clamp(0.5 + (pt[0] - 0.5) * scaleX, 0.01, 0.99).toFixed(4)),
      pt[1],
      typeof pt[2] === 'number' ? Number(clamp(pt[2] + pShift, 0.08, 1.45).toFixed(3)) : undefined,
    ]),
  );
  return {
    ...primary,
    strokes: breathed,
    aspectRatio: Number(((primary.aspectRatio || 1.2) * scaleX).toFixed(3)),
  };
}

/**
 * Innovation #2 — Dual-Register Pace & Natural Human Page Rhythm:
 * Computes subtle per-line / per-word biomechanical adjustments matching Neat Exam mode,
 * Fast Lecture mode, or Natural Page Rhythm.
 */
export function computeRegisterModulation(
  styleDNA: StyleDNA,
  wordIdx = 0,
  isRtl = true,
): {
  register: WritingRegister;
  slantDeltaDeg: number;
  widthMultiplier: number;
  jitterMultiplier: number;
  spacingMultiplier: number;
} {
  const register: WritingRegister = styleDNA.writingRegister || 'natural';
  if (register === 'neat') {
    return {
      register,
      slantDeltaDeg: 0,
      widthMultiplier: 0.97,
      jitterMultiplier: 0.62,
      spacingMultiplier: 0.96,
    };
  }
  if (register === 'fast') {
    const driftWave = Math.sin((wordIdx + 1) * 0.45) * 0.35;
    return {
      register,
      slantDeltaDeg: Number(((isRtl ? -1.4 : 1.4) + driftWave).toFixed(2)),
      widthMultiplier: 1.05,
      jitterMultiplier: 1.18,
      spacingMultiplier: 1.08,
    };
  }
  // 'natural': subtle human rhythm across words (~3% organic breathing)
  const wave = Math.max(0, Math.sin(wordIdx * 0.32));
  return {
    register: 'natural',
    slantDeltaDeg: Number(((isRtl ? -0.35 : 0.35) * wave).toFixed(2)),
    widthMultiplier: Number((1 + wave * 0.025).toFixed(3)),
    jitterMultiplier: Number((0.95 + wave * 0.1).toFixed(3)),
    spacingMultiplier: Number((1 + wave * 0.03).toFixed(3)),
  };
}

/**
 * Unified Living Glyph Selector shared 1:1 between `PersonalInkText` (screen) and `exportPage` (PDF/PNG):
 *  1. Scores variants by capture quality, contextual neighbors (`prevChar`, `nextChar`, `position`),
 *     and active writing register (`neat` vs `fast`).
 *  2. Performs deterministic Continuous Shape-Space Morphing across compatible user variants
 *     so repeated occurrences of a letter on a page are organically unique yet 100% authentic.
 *  3. Optionally weaves subtle entry/exit momentum tails inside multi-letter words.
 */
export function synthesizeLivingGlyphVariant(
  glyph: GlyphDNA,
  seed: number,
  opts: {
    char: string;
    context?: GlyphVariantContext;
    styleDNA: StyleDNA;
    isRtl?: boolean;
  },
): GlyphVariant {
  const variants = glyph.variants;
  if (!variants || variants.length === 0) {
    return { strokes: [], aspectRatio: 0.65, baselineRatio: 0.74, createdAt: 0 };
  }
  const register: WritingRegister = opts.styleDNA.writingRegister || 'natural';

  // Filter / rank candidates honoring register pace preference when multiple variants exist
  let orderedPool = variants;
  if (variants.length > 1 && register !== 'natural') {
    const targetPace = register === 'neat' ? 'neat' : 'fast';
    const paceMatched = variants.filter((v) => v.dynamics?.pace === targetPace);
    if (paceMatched.length > 0) {
      orderedPool = [...paceMatched, ...variants.filter((v) => v.dynamics?.pace !== targetPace)];
    }
  }

  const primary = selectBestGlyphVariant(orderedPool, seed, opts.context);
  let active = primary;

  const allowMorph =
    glyph.isUserLearned &&
    variants.length >= 2 &&
    opts.styleDNA.enableShapeMorphing !== false;

  if (allowMorph) {
    const partnerCandidates = orderedPool.filter(
      (v) => v !== primary && areVariantsMorphCompatible(primary, v),
    );
    if (partnerCandidates.length > 0) {
      const partner = partnerCandidates[Math.abs(seed * 31 + 7) % partnerCandidates.length];
      // Deterministic occurrence-specific blend weight in [0.20 .. 0.76]
      const rawFrac = (Math.abs((seed * 1103515245 + 12345) >>> 0) % 1000) / 1000;
      const alpha = register === 'neat' ? 0.16 + rawFrac * 0.34 : 0.2 + rawFrac * 0.56;
      active = morphGlyphVariants(primary, partner, alpha);
    }
  }

  if (glyph.isUserLearned && opts.styleDNA.enableMomentumTails !== false) {
    const pos = opts.context?.position;
    const hasPrevInWord = pos === 'middle' || pos === 'end';
    const hasNextInWord = pos === 'start' || pos === 'middle';
    if (hasPrevInWord || hasNextInWord) {
      active = weaveMomentumTails(active, {
        char: opts.char,
        prevChar: opts.context?.prevChar,
        nextChar: opts.context?.nextChar,
        isRtl: opts.isRtl ?? HEBREW_REGEX.test(opts.char),
        hasPrevInWord,
        hasNextInWord,
        register,
      });
    }
  }

  return active;
}

export interface TelltaleCharDiagnostic {
  char: string;
  severity: number; // 0..100
  reasonHe: string;
  reasonEn: string;
}

export interface BiometricPassportReport {
  avgSpeedPxPerMs: number | null;
  dominantPace: WritingRegister;
  neatVariantsCount: number;
  fastVariantsCount: number;
  avgTiltDeg: number | null;
  morphReadyGlyphCount: number;
  predictionFidelityPct: number | null;
  predictionSamplesCount: number;
  blindTestFoolRatePct: number | null;
  blindTestTrialsCount: number;
  pressureCalibration: {
    deviceKey: string;
    p10: number;
    p50: number;
    p90: number;
    sampleCount: number;
    isExplicitlyCalibrated: boolean;
    isReady: boolean;
  };
  telltaleChars: TelltaleCharDiagnostic[];
}

/**
 * Innovation #4 — Biometric Twin & "Spot-the-Tell" Forgery X-Ray:
 * Synthesizes a transparent biomechanical report from the user's real pen telemetry and quality tests.
 */
export function computeBiometricPassport(
  dnaStore: HandwritingDNAStore,
  calibrationOverride?: PenCalibrationProfile,
): BiometricPassportReport {
  const cal = calibrationOverride ?? loadPenCalibration();
  let speedSum = 0;
  let speedCount = 0;
  let tiltSum = 0;
  let tiltCount = 0;
  let neatVariantsCount = 0;
  let fastVariantsCount = 0;
  let morphReadyGlyphCount = 0;

  for (const g of Object.values(dnaStore.glyphs)) {
    if (!g.isUserLearned || g.variants.length === 0) continue;
    if (
      g.variants.length >= 2 &&
      g.variants.slice(1).some((v) => areVariantsMorphCompatible(g.variants[0], v))
    ) {
      morphReadyGlyphCount++;
    }
    for (const v of g.variants) {
      if (typeof v.dynamics?.avgSpeedPxPerMs === 'number' && v.dynamics.avgSpeedPxPerMs > 0) {
        speedSum += v.dynamics.avgSpeedPxPerMs;
        speedCount++;
      }
      if (typeof v.dynamics?.avgTiltDeg === 'number' && v.dynamics.avgTiltDeg > 0) {
        tiltSum += v.dynamics.avgTiltDeg;
        tiltCount++;
      }
      if (v.dynamics?.pace === 'neat') neatVariantsCount++;
      else if (v.dynamics?.pace === 'fast') fastVariantsCount++;
    }
  }

  const avgSpeedPxPerMs = speedCount > 0 ? Number((speedSum / speedCount).toFixed(2)) : null;
  const avgTiltDeg = tiltCount > 0 ? Number((tiltSum / tiltCount).toFixed(1)) : null;
  const dominantPace: WritingRegister =
    fastVariantsCount > neatVariantsCount + 1
      ? 'fast'
      : neatVariantsCount > fastVariantsCount + 1
        ? 'neat'
        : 'natural';

  // Rank "Spot-the-Tell" characters that most reveal synthesis vs real ink
  const tellMap = new Map<string, TelltaleCharDiagnostic>();
  for (const ch of dnaStore.blindTestStats?.flaggedChars || []) {
    tellMap.set(ch, {
      char: ch,
      severity: 95,
      reasonHe: 'זוהתה במבחן העיוור כאות מסגירה',
      reasonEn: 'Spotted in Blind Test as a telltale letter',
    });
  }
  for (const ch of dnaStore.predictionFidelity?.worstChars || []) {
    if (!tellMap.has(ch)) {
      tellMap.set(ch, {
        char: ch,
        severity: 86,
        reasonHe: 'פער מדיד בין החיזוי לדיו האמיתי שלך',
        reasonEn: 'Measured gap between prediction and your actual ink',
      });
    }
  }
  for (const q of dnaStore.weakGlyphQuality.slice(0, 4)) {
    if (!tellMap.has(q.char)) {
      tellMap.set(q.char, {
        char: q.char,
        severity: clamp(100 - q.score, 40, 82),
        reasonHe: `איכות דגימה נמוכה (${q.score}%)`,
        reasonEn: `Low sample quality (${q.score}%)`,
      });
    }
  }
  for (const ch of CORE_HEBREW_CHARS) {
    if (tellMap.size >= 5) break;
    const g = dnaStore.glyphs[ch];
    if (g?.isUserLearned && g.variants.length === 1 && !tellMap.has(ch)) {
      tellMap.set(ch, {
        char: ch,
        severity: 54,
        reasonHe: 'וריאנט בודד בלבד — הוסיפו עוד צורה למורפינג חי',
        reasonEn: 'Single variant — add 1 more sample to unlock live morphing',
      });
    }
  }

  const telltaleChars = Array.from(tellMap.values())
    .sort((a, b) => b.severity - a.severity)
    .slice(0, 4);

  return {
    avgSpeedPxPerMs,
    dominantPace,
    neatVariantsCount,
    fastVariantsCount,
    avgTiltDeg,
    morphReadyGlyphCount,
    predictionFidelityPct:
      dnaStore.predictionFidelity && dnaStore.predictionFidelity.sampleCount > 0
        ? dnaStore.predictionFidelity.score
        : null,
    predictionSamplesCount: dnaStore.predictionFidelity?.sampleCount ?? 0,
    blindTestFoolRatePct:
      dnaStore.blindTestStats && dnaStore.blindTestStats.totalTrials > 0
        ? dnaStore.blindTestStats.foolRatePct
        : null,
    blindTestTrialsCount: dnaStore.blindTestStats?.totalTrials ?? 0,
    pressureCalibration: {
      deviceKey: cal.deviceKey,
      p10: cal.explicitLevels?.light ?? cal.p10,
      p50: cal.explicitLevels?.medium ?? cal.p50,
      p90: cal.explicitLevels?.heavy ?? cal.p90,
      sampleCount: cal.sampleCount,
      isExplicitlyCalibrated: Boolean(cal.explicitLevels),
      isReady: Boolean(cal.explicitLevels) || cal.sampleCount >= 18,
    },
    telltaleChars,
  };
}

/**
 * Innovation #3 — Biometric Ghost-Pen Replay Timing:
 * Computes cumulative start delay (ms) and stroke duration (ms) for each character in `text`
 * paced to the user's real writing velocity (`avgSpeedPxPerMs`), including human pauses at
 * spaces and punctuation.
 */
export function computeBiometricReplaySchedule(
  text: string,
  avgSpeedPxPerMs?: number | null,
): {
  perCharTimings: Array<{ char: string; delayMs: number; durationMs: number }>;
  totalDurationMs: number;
} {
  const speed = clamp(avgSpeedPxPerMs && avgSpeedPxPerMs > 0 ? avgSpeedPxPerMs : 0.46, 0.18, 1.35);
  // Higher speed -> shorter per-character stroke duration (typical range 55ms .. 165ms)
  const baseCharMs = Math.round(clamp(54 / speed, 48, 175));
  const chars = Array.from(text || '');
  const perCharTimings: Array<{ char: string; delayMs: number; durationMs: number }> = [];
  let cursorMs = 0;

  for (const ch of chars) {
    if (/\s/.test(ch)) {
      perCharTimings.push({ char: ch, delayMs: cursorMs, durationMs: 0 });
      cursorMs += Math.round(baseCharMs * 0.72);
      continue;
    }
    const isMajorPunct = ch === '.' || ch === '?' || ch === '!';
    const isMinorPunct = ch === ',' || ch === ';' || ch === ':' || ch === '—';
    const dur = isMajorPunct || isMinorPunct ? Math.round(baseCharMs * 0.55) : baseCharMs;
    perCharTimings.push({ char: ch, delayMs: cursorMs, durationMs: dur });
    cursorMs +=
      dur +
      (isMajorPunct
        ? Math.round(baseCharMs * 1.65)
        : isMinorPunct
          ? Math.round(baseCharMs * 1.1)
          : Math.round(baseCharMs * 0.18));
  }

  return {
    perCharTimings,
    totalDurationMs: cursorMs,
  };
}
