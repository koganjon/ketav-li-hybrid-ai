import { getCurrentLanguage, translateBilingual, type AppLanguage } from '../i18n/LanguageContext';
import {
  BASE_GLYPH_STROKES,
  COMMON_ENGLISH_PAIRS,
  ENGLISH_LOWERCASE,
  ENGLISH_UPPERCASE,
  ENGLISH_WORD_BANK,
  FORMULA_CHARS,
  HEBREW_LETTERS,
  HEBREW_WORD_BANK,
  NUMBER_CHARS,
  type NormalizedPoint,
  type NormalizedStroke,
} from './hebrewLetters';
import type { HandwritingCategory } from '../types';
import { idbGet, idbSet } from './indexedDbStorage';
import { summarizeStrokeDynamics } from './penCalibration';

export type RawPoint = { x: number; y: number; p?: number; t?: number; tx?: number; ty?: number };
export type RawStroke = RawPoint[];

export type MasteryLevel = 'חסרה' | 'חלשה' | 'בינונית' | 'חזקה';
export type SynthesisLayerMode = 'מילים שלמות' | 'זוגות' | 'אותיות' | 'חסר';

export function getMasteryLevelLabel(status: MasteryLevel | string, langOverride?: AppLanguage): string {
  const isEn = (langOverride ?? getCurrentLanguage()) === 'en';
  if (!isEn) return status;
  if (status === 'חסרה') return 'Missing';
  if (status === 'חלשה') return 'Weak';
  if (status === 'בינונית') return 'Moderate';
  if (status === 'חזקה') return 'Strong';
  return status;
}

export function getSynthesisModeLabel(mode: SynthesisLayerMode | string, langOverride?: AppLanguage): string {
  const isEn = (langOverride ?? getCurrentLanguage()) === 'en';
  if (!isEn) return mode;
  if (mode === 'מילים שלמות') return 'Whole Words';
  if (mode === 'זוגות') return 'Letter Pairs';
  if (mode === 'אותיות') return 'Individual Letters';
  if (mode === 'חסר') return 'Not Trained';
  return mode;
}

export interface GlyphVariantContext {
  prevChar?: string;
  nextChar?: string;
  position?: 'start' | 'middle' | 'end' | 'isolated';
}

export interface GlyphVariantDynamics {
  avgSpeedPxPerMs?: number;
  pace?: 'neat' | 'natural' | 'fast';
  avgTiltDeg?: number;
}

export interface GlyphVariant {
  strokes: NormalizedStroke[];
  aspectRatio: number;
  baselineRatio?: number;
  pointCount?: number;
  width?: number;
  height?: number;
  source?: 'box' | 'line-glyph' | 'line-pair' | 'line-word' | 'scan';
  context?: GlyphVariantContext;
  dynamics?: GlyphVariantDynamics;
  createdAt: number;
}

export interface GlyphDNA {
  char: string;
  score: number; // 0..100
  status: MasteryLevel;
  variants: GlyphVariant[];
  isUserLearned: boolean;
}

export interface PairUnitDNA {
  pair: string;
  score: number;
  variants: GlyphVariant[];
  createdAt: number;
}

export interface WordUnitDNA {
  word: string;
  score: number;
  variants: GlyphVariant[];
  createdAt: number;
}

export interface SavedHandwrittenFormula {
  key: string;
  label: string;
  variants: GlyphVariant[];
  createdAt: number;
}

export type WritingRegister = 'natural' | 'neat' | 'fast';

export interface MathStyleDNA {
  /** Personal superscript scale relative to base font size (0.50..0.78, default 0.64) */
  supScale?: number;
  /** Personal superscript upward raise in EM (0.28..0.52, default 0.38) */
  supRaiseEm?: number;
  /** Personal subscript scale relative to base font size (0.50..0.78, default 0.64) */
  subScale?: number;
  /** Personal subscript downward drop in EM (0.14..0.34, default 0.22) */
  subDropEm?: number;
  /** Personal horizontal overhang ratio on fraction bars (0.04..0.24, default 0.10) */
  fracBarOverhangRatio?: number;
}

export interface StyleDNA {
  slantDeg: number; // -8..8
  strokeWeight: number; // 0.72..1.55
  widthScale: number; // 0.78..1.25
  baselineJitter: number; // 0.2..1.2
  cornerSharpness?: number; // 0.3..1.4 (round vs angular strokes)
  /** Active synthesis register: natural flow, neat exam/submission, or fast lecture notes */
  writingRegister?: WritingRegister;
  /** Per-category opt-in/out for personal ink rendering (unchecked renders as crisp print) */
  includedCategories?: Partial<Record<HandwritingCategory, boolean>>;
  /** Enables continuous geodesic stroke morphing across multiple learned variants */
  enableShapeMorphing?: boolean;
  /** Enables subtle velocity-matched entry/exit micro-tails inside words */
  enableMomentumTails?: boolean;
  /** Freezes passive background learning from notebooks/practice when user locks their DNA */
  lockPassiveLearning?: boolean;
  /** Learned 2D mathematical layout proportions (superscripts, subscripts, fraction bars) */
  mathStyleDNA?: MathStyleDNA;
}

export interface SpacingMetrics {
  letterSpacing: number; // 1.2..8
  wordSpacing: number; // 16..42
  lineHeight: number; // 30..68
  confidence: number; // 0..100
}

export interface GlyphQualityReport {
  char: string;
  score: number;
  pointCount: number;
  width: number;
  height: number;
  issues: string[];
}

export interface ImprovementQueueItem {
  id: string;
  group: HandwritingCategory;
  title: string;
  sample: string;
  priority: number;
}

export interface PairCoverageReport {
  distinct: number;
  commonCovered: number;
  commonTotal: number;
  missingCommon: string[];
  englishCommonCovered?: number;
  englishCommonTotal?: number;
  missingEnglishCommon?: string[];
  joinReady: boolean;
}

export interface DnaVaultSnapshot {
  id: string;
  createdAt: number;
  reason: string;
  overallKnowledge: number;
  fidelityScore: number;
  learnedCount: number;
  wordCount: number;
  pairCount: number;
  synthesisModeLabel: SynthesisLayerMode;
  glyphs: Record<string, GlyphDNA>;
  pairUnits: Record<string, PairUnitDNA>;
  wordUnits: Record<string, WordUnitDNA>;
  styleDNA: StyleDNA;
  spacingMetrics: SpacingMetrics;
}

export interface CategoryProgress {
  learned: number;
  total: number;
  pct: number;
}

export interface LearningDeltaItem {
  char: string;
  from: MasteryLevel;
  to: MasteryLevel;
  delta: number;
}

export interface LearningTokenReport {
  token: string;
  status: 'learned' | 'rejected';
  reason?: string;
  learnedChars?: string[];
}

export interface CharPredictionError {
  char: string;
  errorScore: number; // 0 (exact match) .. 100 (large divergence)
  heightDeltaEm: number;
  aspectDelta: number;
  baselineDeltaEm: number;
}

export interface PredictionErrorReport {
  matchScore: number; // 0..100 empirical resemblance score
  comparedCharsCount: number;
  perCharErrors: CharPredictionError[];
  worstChars: string[];
  slantDeltaDeg?: number;
}

export interface PredictionFidelityState {
  score: number; // rolling EMA of real matchScore (0..100)
  sampleCount: number;
  worstChars: string[];
  lastReport?: PredictionErrorReport;
}

export interface LearningDeltaSummary {
  beforeKnowledge: number;
  afterKnowledge: number;
  overallDelta: number;
  items: LearningDeltaItem[];
  learnedChars?: string[];
  learnedWords?: string[];
  learnedPairs?: string[];
  tokenReports?: LearningTokenReport[];
  didLearnAnything?: boolean;
  predictionReport?: PredictionErrorReport;
  headline: string;
}

export interface BlindTestStats {
  totalTrials: number;
  fooledCount: number;
  foolRatePct: number; // 0..100 — percentage of blind trials where synthesis fooled the human eye
  flaggedChars: string[]; // telltale characters tapped when user spotted the synthesis
}

export interface BlindTestTrial {
  word: string;
  chars: string[];
  realVariant: GlyphVariant;
  realOnSide: 'A' | 'B';
}

export interface HandwritingDNAStore {
  glyphs: Record<string, GlyphDNA>;
  pairUnits: Record<string, PairUnitDNA>;
  wordUnits: Record<string, WordUnitDNA>;
  formulaUnits?: Record<string, SavedHandwrittenFormula>;
  styleDNA: StyleDNA;
  spacingMetrics: SpacingMetrics;
  overallKnowledge: number;
  fidelityScore: number;
  /** Empirical prediction-vs-actual ink resemblance tracker */
  predictionFidelity?: PredictionFidelityState;
  /** Human-eye blind test metrics (real ink vs. character-by-character synthesis) */
  blindTestStats?: BlindTestStats;
  learnedCount: number;
  totalTrackedCount: number;
  wordCount: number;
  referencePagesCount: number;
  taughtReferenceCharsCount: number;
  categoryProgress: Record<HandwritingCategory, CategoryProgress>;
  pairCoverage: PairCoverageReport;
  synthesisModeLabel: SynthesisLayerMode;
  weakLetters: string[];
  weakGlyphQuality: GlyphQualityReport[];
  improvementQueue: ImprovementQueueItem[];
  recommendedStep: string[];
  lastDelta: LearningDeltaSummary | null;
  dnaVault: DnaVaultSnapshot[];
  /** Schema version for non-destructive profile migration */
  version?: number;
  /** Last modification timestamp (ms) for conflict-safe storage & cloud sync */
  updatedAt?: number;
}

export const DNA_STORE_SCHEMA_VERSION = 3;

const STORAGE_KEY = 'ketavli_handwriting_dna_v4';
const LEGACY_STORAGE_KEY_V3 = 'ketavli_handwriting_dna_v3';

export const JOIN_READY_MIN_HEBREW_PAIRS = 12;
export const FIDELITY_READY_SCORE = 72;

export const COMMON_HEBREW_PAIRS = [
  'של', 'אל', 'את', 'על', 'לא', 'מה', 'זה', 'כי',
  'גם', 'יש', 'אין', 'כל', 'אם', 'עם', 'בן', 'רק',
  'עד', 'כך', 'פה', 'שם', 'לו', 'לה', 'בו', 'בה',
];

export const DEFAULT_STYLE_DNA: StyleDNA = {
  slantDeg: -1.5,
  strokeWeight: 1.0,
  widthScale: 1.0,
  baselineJitter: 0.65,
  cornerSharpness: 0.75,
};

export const DEFAULT_SPACING_METRICS: SpacingMetrics = {
  letterSpacing: 2.2,
  wordSpacing: 22,
  lineHeight: 40,
  confidence: 0,
};

const ALL_TRACKED_CHARS = Array.from(
  new Set([
    ...HEBREW_LETTERS.map((l) => l.char),
    ...ENGLISH_LOWERCASE,
    ...ENGLISH_UPPERCASE,
    ...NUMBER_CHARS,
    ...FORMULA_CHARS,
  ]),
);

const HEBREW_PAIR_REGEX = /^[\u0590-\u05FF]{2}$/u;
const PAIR_ELIGIBLE_REGEX = /^(?:[\u0590-\u05FF]{2}|[a-zA-Z]{2}|[0-9]{2})$/u;
const OUTER_PUNCT_TRIM_REGEX = /^[.,:;!?"'`׳״]+|[.,:;!?"'`׳״]+$/g;

function hasWrappingBracketPair(s: string, open: string, close: string): boolean {
  if (s.length < 2 || !s.startsWith(open) || !s.endsWith(close)) return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === open) depth++;
    else if (s[i] === close) {
      depth--;
      if (depth === 0 && i < s.length - 1) return false;
    }
  }
  return depth === 0;
}

export function normalizeWordToken(token = ''): string {
  let cur = String(token).trim().replace(OUTER_PUNCT_TRIM_REGEX, '');
  let unwrapped = true;
  while (unwrapped && cur.length >= 2) {
    unwrapped = false;
    for (const [open, close] of [
      ['(', ')'],
      ['[', ']'],
      ['{', '}'],
    ] as const) {
      if (hasWrappingBracketPair(cur, open, close)) {
        cur = cur.slice(1, -1).replace(OUTER_PUNCT_TRIM_REGEX, '');
        unwrapped = true;
      }
    }
    // Strip unmatched single leading or trailing bracket on prose words (e.g. "(word" or "word)"),
    // while keeping balanced inner function calls like "f(x)" or "sin(θ)" intact!
    if (!unwrapped) {
      if ((cur.startsWith('(') && !cur.includes(')')) || (cur.startsWith('[') && !cur.includes(']'))) {
        cur = cur.slice(1).replace(OUTER_PUNCT_TRIM_REGEX, '');
        unwrapped = true;
      } else if ((cur.endsWith(')') && !cur.includes('(')) || (cur.endsWith(']') && !cur.includes('['))) {
        cur = cur.slice(0, -1).replace(OUTER_PUNCT_TRIM_REGEX, '');
        unwrapped = true;
      }
    }
  }
  return cur;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function median(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

export function scoreToStatus(score: number): MasteryLevel {
  if (score <= 0) return 'חסרה';
  if (score < 45) return 'חלשה';
  if (score < 75) return 'בינונית';
  return 'חזקה';
}

function estimateBaseAspect(char: string): number {
  if (['.', ',', ':', ';', "'", '׳', '°'].includes(char)) return 0.26;
  if (['ו', 'י', 'ן', 'i', 'l', '!', '1', '"', '״'].includes(char)) return 0.36;
  if (['(', ')', '[', ']', '|', '/', '∫'].includes(char)) return 0.42;
  if (['מ', 'ש', 'm', 'w', 'M', 'W', '∑', '—', '∞', '%'].includes(char)) return 0.86;
  if (['=', '+', '-', '*', '±', '≈', '≠', '≤', '≥', 'Δ', 'π'].includes(char)) return 0.72;
  return 0.68;
}

/**
 * Ported directly from `handwritingLearning.js` (`inspectGlyphQuality`):
 * Evaluates captured stroke geometry (point density, box width, box height, aspect ratio)
 * so weak or clipped slices enter the ordered improvement queue.
 */
export function inspectGlyphQuality(char: string, glyph?: GlyphDNA): GlyphQualityReport {
  const variant = glyph?.isUserLearned ? glyph.variants[0] : undefined;
  if (!variant || !variant.strokes || variant.strokes.length === 0) {
    return {
      char,
      score: glyph?.isUserLearned ? Math.min(76, glyph.score) : 0,
      pointCount: 0,
      width: 0,
      height: 0,
      issues: glyph?.isUserLearned ? ['image-only'] : ['missing'],
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;

  for (const stroke of variant.strokes) {
    for (const pt of stroke) {
      const x = pt[0] * 100 * (variant.aspectRatio || 0.7);
      const y = pt[1] * 100;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      count++;
    }
  }

  const width = variant.width ?? Math.max(0, maxX - minX);
  const height = variant.height ?? Math.max(0, maxY - minY);
  const pointCount = variant.pointCount ?? count;
  const issues: string[] = [];
  let score = 100;

  const isSmallPunct = [
    '.', ',', ':', ';', '-', '—', '־', "'", '"', '׳', '״', '·', '°', '^', '=', '≈', '±', '+', '*',
  ].includes(char);
  const isTallPunct = ['!', '?', '(', ')', '[', ']', '{', '}', '|', '/', '∫', '%'].includes(char);
  const isNarrowLetter = ['ו', 'י', 'ן', 'ז', 'ר', 'i', 'l', '1', 'j', 't', 'I'].includes(char);

  const minPoints = isSmallPunct ? 2 : isTallPunct || isNarrowLetter ? 3 : 6;
  const minWidth = isSmallPunct || isTallPunct || isNarrowLetter ? 2 : 8;
  const minHeight = isSmallPunct ? 1 : 10;

  if (pointCount < minPoints) {
    score -= 36;
    issues.push(translateBilingual('מעט נקודות מדי', 'Too few points'));
  }
  if (width < minWidth) {
    score -= 24;
    issues.push(translateBilingual('תו צר מדי', 'Character too narrow'));
  }
  if (height < minHeight) {
    score -= 24;
    issues.push(translateBilingual('גובה שטוח מדי', 'Height too flat'));
  }
  if (!isSmallPunct && !isTallPunct && !isNarrowLetter && width > 0 && height > 0) {
    const aspect = width / height;
    if (aspect < 0.12 || aspect > 4.5) {
      score -= 12;
      issues.push(translateBilingual('פרופורציה חריגה', 'Unusual proportion'));
    }
  }
  if (!isSmallPunct && !isTallPunct && !isNarrowLetter && variant.source === 'line-glyph' && pointCount < 8) {
    score -= 12;
    issues.push(translateBilingual('חיתוך חלש משורה', 'Weak line slice'));
  }

  return {
    char,
    score: clamp(Math.round(score), 0, 100),
    pointCount,
    width: Math.round(width),
    height: Math.round(height),
    issues,
  };
}

/**
 * Ported from `model.js` (`measurePairCoverage`, `isJoinReady`):
 * Counts distinct Hebrew pairs in the pair bank and tracks common frequent pairs.
 */
export function measurePairCoverage(
  pairUnits: Record<string, PairUnitDNA>,
  fidelityScore: number | null = null,
): PairCoverageReport {
  const learnedHebrew = new Set<string>();
  const learnedEnglish = new Set<string>();
  const learnedAllPairs = new Set<string>();
  for (const [key, entry] of Object.entries(pairUnits || {})) {
    if (Array.isArray(entry?.variants) && entry.variants.length > 0) {
      if (PAIR_ELIGIBLE_REGEX.test(key)) learnedAllPairs.add(key);
      if (HEBREW_PAIR_REGEX.test(key)) learnedHebrew.add(key);
      if (/^[a-zA-Z]{2}$/.test(key)) learnedEnglish.add(key.toLowerCase());
    }
  }
  const missingCommon = COMMON_HEBREW_PAIRS.filter((p) => !learnedHebrew.has(p));
  const commonCovered = COMMON_HEBREW_PAIRS.length - missingCommon.length;
  const missingEnglishCommon = COMMON_ENGLISH_PAIRS.filter((p) => !learnedEnglish.has(p));
  const englishCommonCovered = COMMON_ENGLISH_PAIRS.length - missingEnglishCommon.length;
  const distinct = learnedAllPairs.size;
  const joinReady =
    learnedHebrew.size >= JOIN_READY_MIN_HEBREW_PAIRS ||
    (fidelityScore !== null && distinct >= 4 && fidelityScore >= FIDELITY_READY_SCORE);

  return {
    distinct,
    commonCovered,
    commonTotal: COMMON_HEBREW_PAIRS.length,
    missingCommon,
    englishCommonCovered,
    englishCommonTotal: COMMON_ENGLISH_PAIRS.length,
    missingEnglishCommon,
    joinReady,
  };
}

/**
 * Ported from `model.js` (`formatSynthesisModeLabel`):
 */
export function formatSynthesisModeLabel(params: {
  wordCount: number;
  pairCount: number;
  glyphCount: number;
}): SynthesisLayerMode {
  if (params.wordCount > 0) return 'מילים שלמות';
  if (params.pairCount > 0) return 'זוגות';
  if (params.glyphCount > 0) return 'אותיות';
  return 'חסר';
}

/**
 * Leave-one-out inspired consistency / fidelity check across learned variants:
 * Measures whether captured characters have multiple crisp strokes, good density,
 * and consistent aspect ratios across variants.
 */
export function computeFidelityScore(
  glyphs: Record<string, GlyphDNA>,
  pairUnits: Record<string, PairUnitDNA>,
  wordUnits: Record<string, WordUnitDNA>,
): number {
  const learnedGlyphs = Object.values(glyphs).filter((g) => g.isUserLearned);
  if (learnedGlyphs.length === 0 && Object.keys(wordUnits).length === 0) return 0;

  let consistencySum = 0;
  let consistencyCount = 0;
  let qualitySum = 0;

  for (const g of learnedGlyphs) {
    const q = inspectGlyphQuality(g.char, g);
    qualitySum += q.score;

    if (g.variants.length >= 2) {
      let pairSimSum = 0;
      let pairCount = 0;
      for (let i = 0; i < g.variants.length; i++) {
        for (let j = i + 1; j < g.variants.length; j++) {
          const vA = g.variants[i];
          const vB = g.variants[j];
          const aspectDiff = Math.abs(vA.aspectRatio - vB.aspectRatio);
          const baseDiff = Math.abs((vA.baselineRatio ?? 0.74) - (vB.baselineRatio ?? 0.74));
          const strokeDiff = Math.abs(vA.strokes.length - vB.strokes.length);
          const sim = clamp(
            100 - aspectDiff * 95 - baseDiff * 60 - strokeDiff * 5,
            45,
            100,
          );
          pairSimSum += sim;
          pairCount++;
        }
      }
      consistencySum += pairCount > 0 ? pairSimSum / pairCount : q.score * 0.9;
      consistencyCount++;
    } else if (g.variants.length === 1) {
      consistencySum += q.score * 0.85;
      consistencyCount++;
    }
  }

  const avgQuality = learnedGlyphs.length > 0 ? qualitySum / learnedGlyphs.length : 0;
  const avgConsistency = consistencyCount > 0 ? consistencySum / consistencyCount : avgQuality;
  const multiLayerBonus = clamp(
    Object.keys(pairUnits).length * 1.4 + Object.keys(wordUnits).length * 1.6,
    0,
    18,
  );

  return clamp(Math.round(avgQuality * 0.55 + avgConsistency * 0.35 + multiLayerBonus), 0, 100);
}

/**
 * Estimates typographic spacing metrics (`letterSpacing`, `wordSpacing`, `lineHeight`, `confidence`)
 * from captured glyph/word dimensions + raw line geometry (`handwritingLearning.js#estimateSpacing`).
 */
export function estimateSpacingMetrics(
  glyphs: Record<string, GlyphDNA>,
  wordUnits: Record<string, WordUnitDNA>,
  prev: SpacingMetrics = DEFAULT_SPACING_METRICS,
  measuredLineGaps?: { letterGap?: number; wordGap?: number; lineHeight?: number },
): SpacingMetrics {
  const learnedWidths: number[] = [];
  for (const g of Object.values(glyphs)) {
    if (!g.isUserLearned || g.variants.length === 0) continue;
    const v = g.variants[0];
    if (typeof v.width === 'number' && v.width > 0) learnedWidths.push(v.width);
    else learnedWidths.push(Math.round(v.aspectRatio * 24));
  }

  const wordWidths: number[] = Object.values(wordUnits)
    .map((w) => w.variants[0]?.width ?? Math.round((w.variants[0]?.aspectRatio ?? 1.8) * 28))
    .filter((n) => n > 0);

  const baseGlyphW = median(learnedWidths) ?? 15;
  const computedLetter =
    typeof measuredLineGaps?.letterGap === 'number'
      ? prev.confidence >= 25
        ? clamp(Number((prev.letterSpacing * 0.55 + measuredLineGaps.letterGap * 0.45).toFixed(1)), 1.0, 8.0)
        : clamp(Number(measuredLineGaps.letterGap.toFixed(1)), 1.0, 8.0)
      : prev.confidence >= 20
        ? prev.letterSpacing
        : learnedWidths.length > 0
          ? clamp(Number((baseGlyphW * 0.16).toFixed(1)), 1.2, 8.0)
          : prev.letterSpacing;

  const computedWord =
    typeof measuredLineGaps?.wordGap === 'number'
      ? prev.confidence >= 25
        ? clamp(Math.round(prev.wordSpacing * 0.55 + measuredLineGaps.wordGap * 0.45), 14, 44)
        : clamp(Math.round(measuredLineGaps.wordGap), 14, 44)
      : prev.confidence >= 20
        ? prev.wordSpacing
        : wordWidths.length > 0 || learnedWidths.length > 0
          ? clamp(Math.round(baseGlyphW * 1.45), 16, 42)
          : prev.wordSpacing;

  const computedLineH =
    typeof measuredLineGaps?.lineHeight === 'number'
      ? clamp(Math.round(measuredLineGaps.lineHeight), 30, 68)
      : prev.lineHeight;

  const measuredBoost =
    (typeof measuredLineGaps?.letterGap === 'number' ? 14 : 0) +
    (typeof measuredLineGaps?.wordGap === 'number' ? 22 : 0);

  const confidence = clamp(
    Math.max(
      prev.confidence,
      Math.round((learnedWidths.length * 3 + wordWidths.length * 10 + measuredBoost) / 2),
    ),
    0,
    100,
  );

  return {
    letterSpacing: computedLetter,
    wordSpacing: computedWord,
    lineHeight: computedLineH,
    confidence,
  };
}

function buildImprovementQueue(
  glyphs: Record<string, GlyphDNA>,
  weakQuality: GlyphQualityReport[],
  pairCoverage: PairCoverageReport,
  referencePagesCount: number,
): ImprovementQueueItem[] {
  const queue: ImprovementQueueItem[] = [];
  const missingHeb = HEBREW_LETTERS.map((l) => l.char).filter((c) => !glyphs[c]?.isUserLearned);
  const weakHeb = weakQuality
    .filter((q) => HEBREW_LETTERS.some((l) => l.char === q.char))
    .map((q) => q.char);

  if (missingHeb.length > 0 || weakHeb.length > 0) {
    const sampleChars = Array.from(new Set([...weakHeb, ...missingHeb])).slice(0, 6).join(' ');
    queue.push({
      id: 'queue-hebrew',
      group: 'hebrew',
      title: translateBilingual(
        'חיזוק אותיות עבריות חסרות או חלשות',
        'Reinforce missing or weak Hebrew letters',
      ),
      sample: `${sampleChars}  שלום כיתה`,
      priority: 1,
    });
  }

  if (!pairCoverage.joinReady && pairCoverage.missingCommon.length > 0) {
    queue.push({
      id: 'queue-pairs',
      group: 'hebrew',
      title: translateBilingual(
        `חיבורי אותיות (${pairCoverage.distinct}/${JOIN_READY_MIN_HEBREW_PAIRS} זוגות)`,
        `Letter connections (${pairCoverage.distinct}/${JOIN_READY_MIN_HEBREW_PAIRS} pairs)`,
      ),
      sample: pairCoverage.missingCommon.slice(0, 4).join(' '),
      priority: 2,
    });
  }

  const missingEn = [...ENGLISH_LOWERCASE, ...ENGLISH_UPPERCASE].filter(
    (c) => !glyphs[c]?.isUserLearned,
  );
  if (missingEn.length > 0) {
    queue.push({
      id: 'queue-english',
      group: 'english',
      title: translateBilingual(
        'אותיות באנגלית (a–z / A–Z לשילוב מונחים במחברת)',
        'English letters (a–z / A–Z for terms & mixed notes)',
      ),
      sample: missingEn.slice(0, 5).join(''),
      priority: 3,
    });
  }

  const missingNums = [...NUMBER_CHARS, ...FORMULA_CHARS].filter((c) => !glyphs[c]?.isUserLearned);
  if (missingNums.length > 0) {
    queue.push({
      id: 'queue-math',
      group: 'formulas',
      title: translateBilingual(
        'ספרות, סימני פיסוק ומתמטיקה לחישובים',
        'Digits, punctuation & math symbols for equations',
      ),
      sample: missingNums.slice(0, 5).join(''),
      priority: 4,
    });
  }

  if (referencePagesCount === 0) {
    queue.push({
      id: 'queue-reference',
      group: 'hebrew',
      title: translateBilingual(
        'העלאת דף כתב יד קיים לשיפור סגנון',
        'Upload an existing handwritten page to refine style',
      ),
      sample: translateBilingual('סרוק דף כתב יד קיים', 'Scan existing handwritten page'),
      priority: 5,
    });
  }

  return queue.sort((a, b) => a.priority - b.priority).slice(0, 4);
}

export function createInitialDNAStore(): HandwritingDNAStore {
  const glyphs: Record<string, GlyphDNA> = {};

  for (const meta of HEBREW_LETTERS) {
    const base = BASE_GLYPH_STROKES[meta.char] || [];
    glyphs[meta.char] = {
      char: meta.char,
      score: 0,
      status: 'חסרה',
      variants: base.length ? [{ strokes: base, aspectRatio: estimateBaseAspect(meta.char), createdAt: 0 }] : [],
      isUserLearned: false,
    };
  }

  for (const [char, base] of Object.entries(BASE_GLYPH_STROKES)) {
    if (glyphs[char]) continue;
    glyphs[char] = {
      char,
      score: 0,
      status: 'חסרה',
      variants: [{ strokes: base, aspectRatio: estimateBaseAspect(char), createdAt: 0 }],
      isUserLearned: false,
    };
  }

  return recomputeAdaptiveMetrics({
    glyphs,
    pairUnits: {},
    wordUnits: {},
    styleDNA: { ...DEFAULT_STYLE_DNA },
    spacingMetrics: { ...DEFAULT_SPACING_METRICS },
    referencePagesCount: 0,
    taughtReferenceCharsCount: 0,
    lastDelta: null,
    dnaVault: [],
  });
}

export function createDemoDNAStore(): HandwritingDNAStore {
  const base = createInitialDNAStore();
  const demoScores: Record<string, number> = {
    'א': 88, 'ב': 85, 'ג': 78, 'ד': 82, 'ה': 86, 'ו': 90,
    'ז': 62, 'ח': 84, 'ט': 55, 'י': 92, 'כ': 76, 'ל': 80,
    'מ': 84, 'נ': 79, 'ס': 75, 'ע': 68, 'פ': 72, 'צ': 34,
    'ק': 66, 'ר': 88, 'ש': 28, 'ת': 82, 'ך': 60, 'ם': 38,
    'ן': 78, 'ף': 0, 'ץ': 0,
    '0': 85, '1': 90, '2': 84, '3': 80, '4': 82, '5': 88,
    '+': 92, '=': 90, 'x': 85, 'y': 80, 'a': 78, 'e': 82, 'n': 84,
  };

  for (const [ch, sc] of Object.entries(demoScores)) {
    if (!base.glyphs[ch]) continue;
    base.glyphs[ch] = {
      ...base.glyphs[ch],
      score: sc,
      status: scoreToStatus(sc),
      isUserLearned: sc > 0,
    };
  }

  const next = recomputeAdaptiveMetrics({
    glyphs: base.glyphs,
    pairUnits: {},
    wordUnits: {},
    styleDNA: { ...DEFAULT_STYLE_DNA, slantDeg: -2.1, strokeWeight: 1.08 },
    spacingMetrics: { letterSpacing: 2.3, wordSpacing: 22, lineHeight: 42, confidence: 76 },
    referencePagesCount: 0,
    taughtReferenceCharsCount: 0,
    lastDelta: {
      beforeKnowledge: 0,
      afterKnowledge: 48,
      overallDelta: 48,
      items: [],
      headline: translateBilingual(
        'נטען פרופיל הדגמה — האותיות והזוגות החסרים מוכנים לאימון',
        'Demo handwriting profile loaded — missing letters and pairs are ready for training',
      ),
    },
    dnaVault: [],
  });
  saveDNAStore(next);
  return next;
}

export function resetDNAStore(): HandwritingDNAStore {
  const clean = createInitialDNAStore();
  saveDNAStore(clean);
  return clean;
}

export function loadDNAStore(): HandwritingDNAStore {
  if (typeof window === 'undefined') return createInitialDNAStore();
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_STORAGE_KEY_V3);
    if (!raw) return createInitialDNAStore();
    const parsed = JSON.parse(raw) as Partial<HandwritingDNAStore>;
    if (!parsed || !parsed.glyphs) return createInitialDNAStore();

    const fresh = createInitialDNAStore();
    const mergedGlyphs: Record<string, GlyphDNA> = { ...fresh.glyphs };
    for (const [ch, g] of Object.entries(parsed.glyphs)) {
      if (g && Array.isArray(g.variants)) {
        mergedGlyphs[ch] = g;
      }
    }

    const hydrated = recomputeAdaptiveMetrics({
      glyphs: mergedGlyphs,
      pairUnits: parsed.pairUnits || {},
      wordUnits: parsed.wordUnits || {},
      formulaUnits: parsed.formulaUnits || {},
      styleDNA: parsed.styleDNA ? { ...DEFAULT_STYLE_DNA, ...parsed.styleDNA } : { ...DEFAULT_STYLE_DNA },
      spacingMetrics: parsed.spacingMetrics
        ? { ...DEFAULT_SPACING_METRICS, ...parsed.spacingMetrics }
        : { ...DEFAULT_SPACING_METRICS },
      referencePagesCount: Number(parsed.referencePagesCount || 0),
      taughtReferenceCharsCount: Number(parsed.taughtReferenceCharsCount || 0),
      lastDelta: parsed.lastDelta ?? null,
      dnaVault: Array.isArray(parsed.dnaVault) ? parsed.dnaVault.slice(0, 8) : [],
      predictionFidelity: parsed.predictionFidelity,
      blindTestStats: parsed.blindTestStats,
    });

    const parsedVersion = typeof parsed.version === 'number' ? parsed.version : 1;
    const withVersion: HandwritingDNAStore = {
      ...hydrated,
      version: parsedVersion,
      updatedAt: typeof parsed.updatedAt === 'number' && parsed.updatedAt > 0 ? parsed.updatedAt : hydrated.updatedAt,
    };
    return parsedVersion < HANDWRITING_METRICS_VERSION
      ? migrateGlyphVariantsToUnifiedXHeight(withVersion)
      : withVersion;
  } catch {
    return createInitialDNAStore();
  }
}

const VAULT_STORAGE_KEY = 'ketavli_handwriting_dna_vault_v1';

function hydrateParsedDNAStore(
  parsed: Partial<HandwritingDNAStore>,
  externalVault?: DnaVaultSnapshot[] | null,
): HandwritingDNAStore {
  const fresh = createInitialDNAStore();
  const mergedGlyphs: Record<string, GlyphDNA> = { ...fresh.glyphs };
  for (const [ch, g] of Object.entries(parsed.glyphs || {})) {
    if (g && Array.isArray(g.variants)) {
      mergedGlyphs[ch] = g;
    }
  }

  const vault =
    Array.isArray(externalVault) && externalVault.length > 0
      ? externalVault.slice(0, 8)
      : Array.isArray(parsed.dnaVault)
        ? parsed.dnaVault.slice(0, 8)
        : [];

  const hydrated = recomputeAdaptiveMetrics({
    glyphs: mergedGlyphs,
    pairUnits: parsed.pairUnits || {},
    wordUnits: parsed.wordUnits || {},
    formulaUnits: parsed.formulaUnits || {},
    styleDNA: parsed.styleDNA ? { ...DEFAULT_STYLE_DNA, ...parsed.styleDNA } : { ...DEFAULT_STYLE_DNA },
    spacingMetrics: parsed.spacingMetrics
      ? { ...DEFAULT_SPACING_METRICS, ...parsed.spacingMetrics }
      : { ...DEFAULT_SPACING_METRICS },
    referencePagesCount: Number(parsed.referencePagesCount || 0),
    taughtReferenceCharsCount: Number(parsed.taughtReferenceCharsCount || 0),
    lastDelta: parsed.lastDelta ?? null,
    dnaVault: vault,
    predictionFidelity: parsed.predictionFidelity,
    blindTestStats: parsed.blindTestStats,
  });

  // Preserve original persisted timestamp and version so conflict resolution & v3 migration run accurately
  const parsedVersion = typeof parsed.version === 'number' ? parsed.version : 1;
  const withVersion: HandwritingDNAStore = {
    ...hydrated,
    version: parsedVersion,
    updatedAt: typeof parsed.updatedAt === 'number' && parsed.updatedAt > 0 ? parsed.updatedAt : hydrated.updatedAt,
  };
  return parsedVersion < HANDWRITING_METRICS_VERSION
    ? migrateGlyphVariantsToUnifiedXHeight(withVersion)
    : withVersion;
}

/**
 * Conflict-safe comparator for IndexedDB hydration and Firestore cloud echo handling.
 * Prefers incoming store only when it is strictly newer by updatedAt (or equal timestamp with more learned glyphs).
 */
export function shouldPreferIncomingDNAStore(
  localStore: HandwritingDNAStore,
  incomingStore: HandwritingDNAStore,
): boolean {
  const localTs = typeof localStore.updatedAt === 'number' ? localStore.updatedAt : 0;
  const incomingTs = typeof incomingStore.updatedAt === 'number' ? incomingStore.updatedAt : 0;
  if (incomingTs > localTs) return true;
  if (incomingTs < localTs) return false;
  return incomingStore.learnedCount > localStore.learnedCount;
}

export async function loadDNAStoreFromIdb(): Promise<HandwritingDNAStore | null> {
  if (typeof window === 'undefined') return null;
  try {
    const [parsed, vault] = await Promise.all([
      idbGet<Partial<HandwritingDNAStore>>(STORAGE_KEY),
      idbGet<DnaVaultSnapshot[]>(VAULT_STORAGE_KEY),
    ]);
    if (!parsed || !parsed.glyphs) return null;
    return hydrateParsedDNAStore(parsed, vault);
  } catch {
    return null;
  }
}

export function saveDNAStore(store: HandwritingDNAStore): void {
  if (typeof window === 'undefined') return;
  const stamped: HandwritingDNAStore = {
    ...store,
    version: DNA_STORE_SCHEMA_VERSION,
    updatedAt: typeof store.updatedAt === 'number' && store.updatedAt > 0 ? store.updatedAt : Date.now(),
  };
  // Store vault snapshots under a separate IndexedDB key so the primary store & localStorage never bloat 9x
  const slimStore: HandwritingDNAStore = {
    ...stamped,
    dnaVault: [],
  };
  void idbSet(STORAGE_KEY, slimStore);
  if (Array.isArray(stamped.dnaVault) && stamped.dnaVault.length > 0) {
    void idbSet(VAULT_STORAGE_KEY, stamped.dnaVault.slice(0, 8));
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slimStore));
  } catch {
    // Remove stale localStorage copy on quota failure so an outdated copy never overrides IndexedDB on reload
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
  }
}

function calcCategoryProgress(chars: string[], glyphs: Record<string, GlyphDNA>): CategoryProgress {
  const learned = chars.filter((c) => glyphs[c]?.isUserLearned).length;
  const total = chars.length;
  const sum = chars.reduce((acc, c) => acc + (glyphs[c]?.score ?? 0), 0);
  return {
    learned,
    total,
    pct: Math.round(sum / Math.max(1, total)),
  };
}

interface RecomputeInput {
  glyphs: Record<string, GlyphDNA>;
  pairUnits: Record<string, PairUnitDNA>;
  wordUnits: Record<string, WordUnitDNA>;
  formulaUnits?: Record<string, SavedHandwrittenFormula>;
  styleDNA: StyleDNA;
  spacingMetrics: SpacingMetrics;
  referencePagesCount: number;
  taughtReferenceCharsCount: number;
  lastDelta: LearningDeltaSummary | null;
  dnaVault: DnaVaultSnapshot[];
  predictionFidelity?: PredictionFidelityState;
  blindTestStats?: BlindTestStats;
}

export function recomputeAdaptiveMetrics(input: RecomputeInput): HandwritingDNAStore {
  const {
    glyphs,
    pairUnits,
    wordUnits,
    formulaUnits,
    styleDNA,
    spacingMetrics,
    referencePagesCount,
    taughtReferenceCharsCount,
    lastDelta,
    dnaVault,
    predictionFidelity,
    blindTestStats,
  } = input;

  const hebrewChars = HEBREW_LETTERS.map((l) => l.char);
  const englishAllChars = [...ENGLISH_LOWERCASE, ...ENGLISH_UPPERCASE];
  const categoryProgress: Record<HandwritingCategory, CategoryProgress> = {
    hebrew: calcCategoryProgress(hebrewChars, glyphs),
    english: calcCategoryProgress(englishAllChars, glyphs),
    numbers: calcCategoryProgress(NUMBER_CHARS, glyphs),
    formulas: calcCategoryProgress(FORMULA_CHARS, glyphs),
  };

  const learnedAll = ALL_TRACKED_CHARS.filter((c) => glyphs[c]?.isUserLearned);
  const learnedCount = learnedAll.length;
  const totalTrackedCount = ALL_TRACKED_CHARS.length;

  const heuristicFidelity = computeFidelityScore(glyphs, pairUnits, wordUnits);
  const fidelityScore =
    predictionFidelity && predictionFidelity.sampleCount > 0
      ? clamp(
          Math.round(
            heuristicFidelity * (1 - Math.min(0.8, 0.35 + predictionFidelity.sampleCount * 0.12)) +
              predictionFidelity.score * Math.min(0.8, 0.35 + predictionFidelity.sampleCount * 0.12),
          ),
          0,
          100,
        )
      : heuristicFidelity;
  const pairCoverage = measurePairCoverage(pairUnits, fidelityScore);
  const wordCount = Object.keys(wordUnits).length;
  const synthesisModeLabel = formatSynthesisModeLabel({
    wordCount,
    pairCount: pairCoverage.distinct,
    glyphCount: learnedCount,
  });

  // Ported evidence-weighted profile percent from `model.js#calculateProfilePercent`
  const hasAnyEvidence =
    learnedCount > 0 || wordCount > 0 || pairCoverage.distinct > 0 || referencePagesCount > 0;
  let overallKnowledge = 0;
  if (hasAnyEvidence) {
    const coveragePart = Math.round((learnedAll.length / Math.max(1, totalTrackedCount)) * 56);
    const pairPart = Math.min(16, pairCoverage.distinct);
    const wordPart = Math.min(16, wordCount * 2);
    const refPart = Math.min(12, referencePagesCount * 5 + Math.min(7, taughtReferenceCharsCount));
    overallKnowledge = clamp(coveragePart + pairPart + wordPart + refPart, 1, 100);
  }

  const weakGlyphQuality = ALL_TRACKED_CHARS
    .filter((c) => glyphs[c]?.isUserLearned)
    .map((c) => inspectGlyphQuality(c, glyphs[c]))
    .filter((rep) => rep.score < 74)
    .sort((a, b) => a.score - b.score);

  const weakLetters = HEBREW_LETTERS.map((l) => ({
    char: l.char,
    score: glyphs[l.char]?.score ?? 0,
  }))
    .filter((x) => x.score < 60)
    .sort((a, b) => a.score - b.score)
    .map((x) => x.char);

  const baseRecommended = buildAdaptiveStep(weakLetters, glyphs, pairCoverage);
  const priorityFromEval = [
    ...(blindTestStats?.flaggedChars || []),
    ...(predictionFidelity?.worstChars || []),
  ].filter((c, idx, arr) => arr.indexOf(c) === idx && !baseRecommended.includes(c));
  const recommendedStep =
    priorityFromEval.length > 0
      ? [...priorityFromEval.slice(0, 2), ...baseRecommended].slice(0, 6)
      : baseRecommended;
  const improvementQueue = buildImprovementQueue(
    glyphs,
    weakGlyphQuality,
    pairCoverage,
    referencePagesCount,
  );

  return {
    glyphs,
    pairUnits,
    wordUnits,
    formulaUnits: formulaUnits || {},
    styleDNA,
    spacingMetrics,
    overallKnowledge,
    fidelityScore,
    ...(predictionFidelity ? { predictionFidelity } : {}),
    ...(blindTestStats ? { blindTestStats } : {}),
    learnedCount,
    totalTrackedCount,
    wordCount,
    referencePagesCount,
    taughtReferenceCharsCount,
    categoryProgress,
    pairCoverage,
    synthesisModeLabel,
    weakLetters,
    weakGlyphQuality,
    improvementQueue,
    recommendedStep,
    lastDelta,
    dnaVault,
    version: DNA_STORE_SCHEMA_VERSION,
    updatedAt: Date.now(),
  };
}

const VARIANT_SOURCE_WEIGHT: Record<NonNullable<GlyphVariant['source']>, number> = {
  box: 100,
  'line-glyph': 85,
  'line-pair': 80,
  'line-word': 75,
  scan: 45,
};

function computeVariantYBounds(v: GlyphVariant): { minY: number; maxY: number; span: number } {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of v.strokes || []) {
    for (const pt of s) {
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
  }
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
    return { minY: CANONICAL_TOP_Y, maxY: CANONICAL_BASELINE_Y, span: 0 };
  }
  return { minY, maxY, span: Math.max(0, maxY - minY) };
}

function computeVariantYSpan(v: GlyphVariant): number {
  return computeVariantYBounds(v).span;
}

/**
 * Selects a natural, high-quality variant weighted by capture source, stroke geometry,
 * and optional neighbor/word-position context (prevChar, nextChar, position).
 */
export function selectBestGlyphVariant(
  variants: GlyphVariant[],
  seed = 0,
  context?: GlyphVariantContext,
): GlyphVariant {
  if (variants.length <= 1) return variants[0];
  let hasStrongContextMatch = false;
  const scored = variants.map((v, idx) => {
    const srcW = VARIANT_SOURCE_WEIGHT[v.source || 'box'] ?? 60;
    const ySpan = computeVariantYSpan(v);
    const flatPenalty = ySpan < 0.06 ? -55 : 0;
    const recencyBonus = Math.max(0, 6 - idx);
    let contextBonus = 0;
    if (context && v.context) {
      const prevMatch = Boolean(context.prevChar && v.context.prevChar === context.prevChar);
      const nextMatch = Boolean(context.nextChar && v.context.nextChar === context.nextChar);
      const posMatch = Boolean(context.position && v.context.position === context.position);
      if (prevMatch) contextBonus += 18;
      if (nextMatch) contextBonus += 18;
      if (posMatch) contextBonus += 8;
      if (prevMatch && nextMatch) contextBonus += 8;
      if (contextBonus >= 18) hasStrongContextMatch = true;
    }
    return { v, weight: srcW + flatPenalty + recencyBonus + contextBonus };
  });
  const maxW = Math.max(...scored.map((s) => s.weight));
  // Tighten selection window when a real contextual neighbor match exists
  const tierWindow = hasStrongContextMatch ? 12 : 20;
  const topTier = scored.filter((s) => s.weight >= maxW - tierWindow).map((s) => s.v);
  const pool = topTier.length > 0 ? topTier : variants;
  return pool[Math.abs(seed) % pool.length];
}

/**
 * Pre-write prediction vs. actual ink comparison: compares what the existing DNA model
 * would synthesize for each already-learned character against the newly written ink variant.
 */
export function evaluatePredictionAgainstObserved(
  priorStore: HandwritingDNAStore,
  observed: Array<{ char: string; actualVariant: GlyphVariant; context?: GlyphVariantContext }>,
  observedSlantDeg?: number | null,
): PredictionErrorReport | null {
  const perCharErrors: CharPredictionError[] = [];

  for (const item of observed) {
    const priorGlyph = priorStore.glyphs[item.char];
    if (!priorGlyph || !priorGlyph.isUserLearned || priorGlyph.variants.length === 0) continue;

    const predicted = selectBestGlyphVariant(priorGlyph.variants, 0, item.context);
    const predB = computeVariantYBounds(predicted);
    const actB = computeVariantYBounds(item.actualVariant);

    const heightDeltaEm = Number(Math.abs(actB.span - predB.span).toFixed(3));
    const predAspect = Math.max(0.2, predicted.aspectRatio || 0.45);
    const actAspect = item.actualVariant.aspectRatio || 0.45;
    const aspectDelta = Number((Math.abs(actAspect - predAspect) / predAspect).toFixed(3));
    const baselineDeltaEm = Number(Math.abs(actB.maxY - predB.maxY).toFixed(3));

    const errorScore = clamp(
      Math.round(heightDeltaEm * 220 + aspectDelta * 45 + baselineDeltaEm * 220),
      0,
      100,
    );
    perCharErrors.push({
      char: item.char,
      errorScore,
      heightDeltaEm,
      aspectDelta,
      baselineDeltaEm,
    });
  }

  if (perCharErrors.length === 0) return null;

  const avgCharError =
    perCharErrors.reduce((acc, e) => acc + e.errorScore, 0) / perCharErrors.length;
  const slantDeltaDeg =
    typeof observedSlantDeg === 'number' && Number.isFinite(observedSlantDeg)
      ? Number(Math.abs(observedSlantDeg - priorStore.styleDNA.slantDeg).toFixed(2))
      : undefined;
  const slantPenalty = slantDeltaDeg !== undefined ? Math.min(18, slantDeltaDeg * 2.2) : 0;

  const matchScore = clamp(Math.round(100 - avgCharError - slantPenalty * 0.5), 5, 100);

  // Aggregate worst characters by highest errorScore
  const worstByChar = new Map<string, number>();
  for (const e of perCharErrors) {
    if (e.errorScore >= 25) {
      worstByChar.set(e.char, Math.max(worstByChar.get(e.char) ?? 0, e.errorScore));
    }
  }
  const worstChars = Array.from(worstByChar.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([ch]) => ch);

  return {
    matchScore,
    comparedCharsCount: perCharErrors.length,
    perCharErrors,
    worstChars,
    ...(slantDeltaDeg !== undefined ? { slantDeltaDeg } : {}),
  };
}

export interface SuspiciousVariantFlag {
  char: string;
  variantIndex: number;
  source: string;
  reason: 'flat-y-span' | 'unverified-scan';
  ySpan: number;
}

const NATURALLY_FLAT_OR_COMPACT_CHARS = new Set([
  '.', ',', ':', ';', '-', '—', '־', '=', '≈', '±', "'", '"', '׳', '״', '°', '^', '·',
]);

/**
 * Non-destructive audit helper for existing user profiles: identifies potentially flat or
 * low-confidence variants for user review without ever deleting user data automatically.
 */
export function detectSuspiciousVariants(store: HandwritingDNAStore): SuspiciousVariantFlag[] {
  const flags: SuspiciousVariantFlag[] = [];
  for (const [char, g] of Object.entries(store.glyphs || {})) {
    if (!g.isUserLearned || !Array.isArray(g.variants)) continue;
    g.variants.forEach((v, idx) => {
      const ySpan = computeVariantYSpan(v);
      const isDotLike = NATURALLY_FLAT_OR_COMPACT_CHARS.has(char);
      if (!isDotLike && ySpan < 0.08) {
        flags.push({
          char,
          variantIndex: idx,
          source: v.source || 'unknown',
          reason: 'flat-y-span',
          ySpan: Number(ySpan.toFixed(3)),
        });
      } else if (v.source === 'scan' && g.variants.length === 1) {
        flags.push({
          char,
          variantIndex: idx,
          source: 'scan',
          reason: 'unverified-scan',
          ySpan: Number(ySpan.toFixed(3)),
        });
      }
    });
  }
  return flags;
}

/**
 * Removes only flat/degenerate variants (`ySpan < 0.08` on non-dot characters) while keeping
 * every healthy user-drawn variant untouched. If all variants of a glyph were flat, resets that
 * glyph cleanly to unlearned so the user can redraw it.
 */
export function pruneFlatSuspiciousVariants(store: HandwritingDNAStore): {
  store: HandwritingDNAStore;
  removedCount: number;
} {
  const fresh = createInitialDNAStore();
  const nextGlyphs: Record<string, GlyphDNA> = { ...store.glyphs };
  let removedCount = 0;

  for (const [char, g] of Object.entries(store.glyphs || {})) {
    if (!g.isUserLearned || !Array.isArray(g.variants)) continue;
    if (NATURALLY_FLAT_OR_COMPACT_CHARS.has(char)) continue;
    const healthy = g.variants.filter((v) => computeVariantYSpan(v) >= 0.08);
    if (healthy.length === g.variants.length) continue;
    removedCount += g.variants.length - healthy.length;
    if (healthy.length > 0) {
      nextGlyphs[char] = { ...g, variants: healthy };
    } else if (fresh.glyphs[char]) {
      nextGlyphs[char] = fresh.glyphs[char];
    } else {
      nextGlyphs[char] = { ...g, variants: [], isUserLearned: false, score: 0, status: 'חסרה' };
    }
  }

  if (removedCount === 0) return { store, removedCount: 0 };

  const updated = recomputeAdaptiveMetrics({
    glyphs: nextGlyphs,
    pairUnits: store.pairUnits,
    wordUnits: store.wordUnits,
    formulaUnits: store.formulaUnits,
    styleDNA: store.styleDNA,
    spacingMetrics: store.spacingMetrics,
    referencePagesCount: store.referencePagesCount,
    taughtReferenceCharsCount: store.taughtReferenceCharsCount,
    lastDelta: null,
    dnaVault: store.dnaVault,
    predictionFidelity: store.predictionFidelity,
    blindTestStats: store.blindTestStats,
  });
  saveDNAStore(updated);
  return { store: updated, removedCount };
}

export function buildAdaptiveStep(
  weakLetters: string[],
  glyphs: Record<string, GlyphDNA>,
  pairCoverage?: PairCoverageReport,
): string[] {
  const missingPairs = pairCoverage?.missingCommon || [];
  if (weakLetters.length === 0 && missingPairs.length === 0) {
    return ['אבא', 'גזר', 'ורד', 'הצלחה'];
  }

  const targetSet = new Set(weakLetters.slice(0, 8));
  const scoredWords = HEBREW_WORD_BANK.map((word) => {
    let gain = 0;
    const seen = new Set<string>();
    for (const ch of word) {
      if (seen.has(ch)) continue;
      seen.add(ch);
      const sc = glyphs[ch]?.score ?? 0;
      if (targetSet.has(ch)) gain += 120 - sc;
      else if (sc < 80) gain += 30;
    }
    for (const p of missingPairs.slice(0, 6)) {
      if (word.includes(p)) gain += 65;
    }
    return { word, gain };
  }).sort((a, b) => b.gain - a.gain);

  const chosen: string[] = [];
  const covered = new Set<string>();

  for (const item of scoredWords) {
    if (chosen.length >= 4) break;
    const addsNewWeak = Array.from(item.word).some((ch) => targetSet.has(ch) && !covered.has(ch));
    if (addsNewWeak || chosen.length < 4) {
      chosen.push(item.word);
      for (const ch of item.word) covered.add(ch);
    }
  }

  return chosen.length ? chosen : ['שלום', 'מחברת', 'תלמיד', 'הצלחה'];
}

/**
 * Adaptive Curriculum ("אימון חכם") — selects the single highest-value next step
 * across Hebrew, English (a-z + A-Z), Numbers, Formulas, and Punctuation.
 */
export function pickAdaptiveTrainingTarget(
  store: HandwritingDNAStore,
  preferredCategory: HandwritingCategory = 'hebrew',
): {
  mode: 'boxes' | 'line';
  category: HandwritingCategory;
  targetText: string;
  reason: string;
} {
  const pool =
    preferredCategory === 'hebrew'
      ? HEBREW_LETTERS.map((l) => l.char)
      : preferredCategory === 'english'
        ? [...ENGLISH_LOWERCASE, ...ENGLISH_UPPERCASE]
        : preferredCategory === 'numbers'
          ? NUMBER_CHARS
          : FORMULA_CHARS;

  const weakInPreferred = store.weakGlyphQuality.filter((q) => pool.includes(q.char));
  const activeWeak = weakInPreferred.length > 0 ? weakInPreferred : store.weakGlyphQuality;
  if (activeWeak.length > 0) {
    const weakChars = activeWeak.slice(0, 5).map((q) => q.char);
    return {
      mode: 'boxes',
      category: preferredCategory,
      targetText: weakChars.join(''),
      reason: translateBilingual(
        `חיזוק תווים שדורשים ליטוש (${weakChars.join(' ')})`,
        `Polish characters needing refinement (${weakChars.join(' ')})`,
      ),
    };
  }

  if (
    preferredCategory === 'hebrew' &&
    !store.pairCoverage.joinReady &&
    store.pairCoverage.missingCommon.length > 0
  ) {
    const pairs = store.pairCoverage.missingCommon.slice(0, 4).join(' ');
    return {
      mode: 'line',
      category: 'hebrew',
      targetText: pairs,
      reason: translateBilingual(
        `זוגות חיבור חסרים (${store.pairCoverage.distinct}/${JOIN_READY_MIN_HEBREW_PAIRS} מוכנים)`,
        `Missing letter connections (${store.pairCoverage.distinct}/${JOIN_READY_MIN_HEBREW_PAIRS} ready)`,
      ),
    };
  }

  const missing = pool.filter((c) => !store.glyphs[c]?.isUserLearned);
  if (missing.length > 0) {
    return {
      mode: 'boxes',
      category: preferredCategory,
      targetText: missing.slice(0, 5).join(''),
      reason: translateBilingual(
        `השלמת ${Math.min(5, missing.length)} תווים חסרים בקטגוריה`,
        `Complete ${Math.min(5, missing.length)} missing characters in this category`,
      ),
    };
  }

  if (preferredCategory === 'english') {
    const missingEnPairs = COMMON_ENGLISH_PAIRS.filter((p) => !store.pairUnits?.[p]);
    const words = ENGLISH_WORD_BANK.filter((w) =>
      missingEnPairs.some((p) => w.toLowerCase().includes(p)),
    );
    const chosenWords = (words.length >= 2 ? words : ENGLISH_WORD_BANK).slice(0, 3).join(' ');
    return {
      mode: 'line',
      category: 'english',
      targetText: chosenWords,
      reason: translateBilingual(
        'אימון שורה באנגלית לחיבורי אותיות וזרימה טבעית',
        'English line practice for letter pairs and natural flow',
      ),
    };
  }

  if (preferredCategory === 'numbers') {
    return {
      mode: 'line',
      category: 'numbers',
      targetText: '3.14  2026  100%  45°',
      reason: translateBilingual(
        'אימון מספרים עשרוניים, אחוזים ויחידות',
        'Practice decimals, percentages, and units',
      ),
    };
  }

  if (preferredCategory === 'formulas') {
    return {
      mode: 'line',
      category: 'formulas',
      targetText: 'f(x) = 2x + 3   α + β = π',
      reason: translateBilingual(
        'אימון משוואות, סוגריים וסימנים מתמטיים',
        'Practice equations, parentheses, and math symbols',
      ),
    };
  }

  return {
    mode: 'line',
    category: 'hebrew',
    targetText: store.recommendedStep.slice(0, 3).join(' '),
    reason: translateBilingual(
      'אימון שורה שלמה לזרימה, מילים שלמות וריווח טבעי',
      'Full-line practice for flow, whole words, and natural spacing',
    ),
  };
}

function smoothAndDecimateStroke(stroke: RawPoint[], minDist = 2.4): RawPoint[] {
  if (stroke.length <= 2) return stroke;
  const decimated: RawPoint[] = [stroke[0]];
  for (let i = 1; i < stroke.length - 1; i++) {
    const prev = decimated[decimated.length - 1];
    const curr = stroke[i];
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (dist >= minDist) decimated.push(curr);
  }
  decimated.push(stroke[stroke.length - 1]);
  if (decimated.length <= 2) return decimated;

  const smoothed: RawPoint[] = [decimated[0]];
  for (let i = 1; i < decimated.length - 1; i++) {
    const a = decimated[i - 1];
    const b = decimated[i];
    const c = decimated[i + 1];
    smoothed.push({
      ...b,
      x: a.x * 0.2 + b.x * 0.6 + c.x * 0.2,
      y: a.y * 0.2 + b.y * 0.6 + c.y * 0.2,
    });
  }
  smoothed.push(decimated[decimated.length - 1]);
  return smoothed;
}

export interface CaptureGeometry {
  /** Y coordinate (px) of the writing baseline in capture space */
  baselineY: number;
  /** X-height (px) of a standard body letter */
  xHeightPx: number;
  /** Full EM vertical size (px) corresponding to [0..1] normalized space */
  emSizePx: number;
}

export function createDefaultCaptureGeometry(boxHeight = 140): CaptureGeometry {
  const safeH = Math.max(60, boxHeight);
  return {
    baselineY: safeH * 0.7,
    xHeightPx: safeH * 0.36,
    emSizePx: safeH,
  };
}

export const CANONICAL_X_HEIGHT_EM = 0.4;
export const CANONICAL_TOP_Y = 0.34;
export const CANONICAL_MIDLINE_Y = 0.54;
export const CANONICAL_BASELINE_Y = 0.74;
export const HANDWRITING_METRICS_VERSION = DNA_STORE_SCHEMA_VERSION;

const ASCENDER_CHARS = new Set([
  'ל', 'b', 'd', 'f', 'h', 'k', 'l', 't',
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '(', ')', '[', ']', '{', '}', '?', '!', '/', '%', '√', '∑', 'Δ',
]);
const DESCENDER_CHARS = new Set([
  'ק', 'ך', 'ן', 'ף', 'ץ', 'g', 'j', 'p', 'q', 'y', 'β', 'γ', 'μ', '∫',
]);
const UPPER_ZONE_CHARS = new Set(['י', "'", '"', '׳', '״', '°', '^']);
const COMPACT_PUNCT_CHARS = new Set(['.', ',', ':', ';']);
const FLAT_MIDLINE_CHARS = new Set(['-', '—', '־']);
const MIDLINE_OPERATOR_BOX_CHARS = new Set(['+', '=', '*', '±', '≈', '≠', '≤', '≥', '∞']);

export function getTargetEmBoxForChar(char?: string): {
  targetH: number;
  anchor: 'baseline' | 'top' | 'midline';
} {
  if (!char) return { targetH: CANONICAL_X_HEIGHT_EM, anchor: 'baseline' };
  if (UPPER_ZONE_CHARS.has(char)) return { targetH: 0.18, anchor: 'top' };
  if (FLAT_MIDLINE_CHARS.has(char)) return { targetH: 0.08, anchor: 'midline' };
  if (MIDLINE_OPERATOR_BOX_CHARS.has(char)) return { targetH: 0.28, anchor: 'midline' };
  if (COMPACT_PUNCT_CHARS.has(char)) return { targetH: 0.14, anchor: 'baseline' };
  if (DESCENDER_CHARS.has(char)) return { targetH: 0.56, anchor: 'top' };
  if (ASCENDER_CHARS.has(char)) return { targetH: 0.56, anchor: 'baseline' };
  return { targetH: CANONICAL_X_HEIGHT_EM, anchor: 'baseline' };
}

export function normalizeBoxStrokesToVariant(
  rawStrokes: RawStroke[],
  boxWidth = 140,
  boxHeight = 140,
  source: GlyphVariant['source'] = 'box',
  geometry?: CaptureGeometry,
  targetChar?: string,
): GlyphVariant | null {
  const valid = rawStrokes
    .filter((s) => s.length >= 1)
    .map((s) =>
      s.length === 1
        ? [s[0], { ...s[0], x: s[0].x + 1.5, y: s[0].y + 1.5 }]
        : smoothAndDecimateStroke(s),
    );
  if (valid.length === 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pointCount = 0;

  for (const stroke of valid) {
    for (const pt of stroke) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
      pointCount++;
    }
  }

  const rawW = Math.max(0, maxX - minX);
  const rawH = Math.max(0, maxY - minY);
  const w = Math.max(8, rawW);
  const isFlatMidline = FLAT_MIDLINE_CHARS.has(targetChar || '');
  const h = isFlatMidline ? Math.max(3, rawH) : Math.max(8, rawH);
  void boxWidth;
  void boxHeight;

  // When a guided pad provides CaptureGeometry and the ink sits plausibly within its ruled band,
  // measure directly against the guide baseline & x-height so natural relative sizing (e.g. a 30%
  // taller ש) matches guided line capture 1:1. Otherwise normalize by own height to canonical EM.
  const spec = getTargetEmBoxForChar(targetChar);
  const hasUsableGuide =
    Boolean(geometry) &&
    geometry!.xHeightPx >= 12 &&
    geometry!.baselineY > 0;
  const guideTopY = hasUsableGuide ? geometry!.baselineY - geometry!.xHeightPx : 0;
  const guideFitsStrokes =
    hasUsableGuide &&
    maxY >= guideTopY - geometry!.xHeightPx * 0.45 &&
    minY <= geometry!.baselineY + geometry!.xHeightPx * 0.45 &&
    (rawH >= geometry!.xHeightPx * 0.22 ||
      UPPER_ZONE_CHARS.has(targetChar || '') ||
      COMPACT_PUNCT_CHARS.has(targetChar || '') ||
      FLAT_MIDLINE_CHARS.has(targetChar || '') ||
      MIDLINE_OPERATOR_BOX_CHARS.has(targetChar || ''));

  const emPx = guideFitsStrokes
    ? Math.max(24, geometry!.xHeightPx / CANONICAL_X_HEIGHT_EM)
    : isFlatMidline
      ? Math.max(32, rawW / 0.48)
      : Math.max(24, h / spec.targetH);
  const anchorRawY = guideFitsStrokes
    ? geometry!.baselineY
    : spec.anchor === 'top'
      ? minY
      : spec.anchor === 'midline'
        ? (minY + maxY) / 2
        : maxY;
  const anchorNormY = guideFitsStrokes
    ? CANONICAL_BASELINE_Y
    : spec.anchor === 'top'
      ? CANONICAL_TOP_Y
      : spec.anchor === 'midline'
        ? CANONICAL_MIDLINE_Y
        : CANONICAL_BASELINE_Y;

  const rawNyMin = anchorNormY + (minY - anchorRawY) / emPx;
  const rawNyMax = anchorNormY + (maxY - anchorRawY) / emPx;

  let yScale = 1;
  let yShift = 0;
  if (rawNyMin < 0.04 || rawNyMax > 0.96) {
    const span = Math.max(0.05, rawNyMax - rawNyMin);
    if (span > 0.92) {
      yScale = 0.92 / span;
      yShift = 0.04 - rawNyMin * yScale;
    } else if (rawNyMin < 0.04) {
      yShift = 0.04 - rawNyMin;
    } else if (rawNyMax > 0.96) {
      yShift = 0.96 - rawNyMax;
    }
  }

  const normalizedStrokes: NormalizedStroke[] = valid.map((s) =>
    s.map((pt): NormalizedPoint => {
      const nx = clamp((pt.x - minX) / w, 0.02, 0.98);
      const rawNy = anchorNormY + (pt.y - anchorRawY) / emPx;
      const ny = clamp(rawNy * yScale + yShift, 0.04, 0.97);
      const pf =
        typeof pt.p === 'number'
          ? Number(clamp(0.72 + pt.p * 0.9, 0.65, 1.45).toFixed(2))
          : 1;
      return [Number(nx.toFixed(3)), Number(ny.toFixed(3)), pf];
    }),
  );

  const trueAspect = (w / emPx) * yScale;
  const aspectRatio = clamp(trueAspect, 0.16, 2.8);
  const baselineRatio = Number(clamp(CANONICAL_BASELINE_Y * yScale + yShift, 0.55, 0.88).toFixed(3));
  const dyn = summarizeStrokeDynamics(rawStrokes);

  return {
    strokes: normalizedStrokes,
    aspectRatio: Number(aspectRatio.toFixed(3)),
    baselineRatio,
    pointCount,
    width: Math.round(rawW),
    height: Math.round(rawH),
    source,
    ...(dyn
      ? {
          dynamics: {
            avgSpeedPxPerMs: dyn.avgSpeedPxPerMs,
            pace: dyn.pace,
            ...(dyn.avgTiltDeg !== undefined ? { avgTiltDeg: dyn.avgTiltDeg } : {}),
          },
        }
      : {}),
    createdAt: Date.now(),
  };
}

export function analyzeStrokeSlant(rawStrokes: RawStroke[]): number | null {
  let dxSum = 0;
  let dySum = 0;
  for (const s of rawStrokes) {
    if (s.length < 2) continue;
    const first = s[0];
    const last = s[s.length - 1];
    const dy = last.y - first.y;
    const dx = last.x - first.x;
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 0.8) {
      // Orient every vertical stroke top-to-bottom so drawing upward measures the same slant as downward
      const normDx = dy < 0 ? -dx : dx;
      const normDy = Math.abs(dy);
      dxSum += normDx;
      dySum += normDy;
    }
  }
  if (dySum < 1) return null;
  const deg = (Math.atan2(dxSum, dySum) * 180) / Math.PI;
  return Number(clamp(deg * 0.48, -7, 7).toFixed(1));
}

function measureStyleFromStrokes(
  rawStrokes: RawStroke[],
  currentStyle: StyleDNA,
): StyleDNA {
  if (rawStrokes.length === 0) return currentStyle;
  const measuredSlant = analyzeStrokeSlant(rawStrokes);

  let pSum = 0;
  let pCount = 0;
  let totalW = 0;
  let totalH = 0;
  let countBoxes = 0;

  for (const s of rawStrokes) {
    if (s.length < 2) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of s) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
      if (typeof pt.p === 'number' && pt.p > 0) {
        pSum += pt.p;
        pCount++;
      }
    }
    if (maxY - minY > 8) {
      totalW += maxX - minX;
      totalH += maxY - minY;
      countBoxes++;
    }
  }

  let sharpAngles = 0;
  let angleSamples = 0;
  for (const s of rawStrokes) {
    if (s.length < 4) continue;
    for (let i = 1; i < s.length - 1; i++) {
      const dx1 = s[i].x - s[i - 1].x;
      const dy1 = s[i].y - s[i - 1].y;
      const dx2 = s[i + 1].x - s[i].x;
      const dy2 = s[i + 1].y - s[i].y;
      const m1 = Math.hypot(dx1, dy1);
      const m2 = Math.hypot(dx2, dy2);
      if (m1 > 1.5 && m2 > 1.5) {
        const dot = clamp((dx1 * dx2 + dy1 * dy2) / (m1 * m2), -1, 1);
        const angle = Math.acos(dot);
        if (angle > 0.65) sharpAngles++;
        angleSamples++;
      }
    }
  }
  const measuredSharpness =
    angleSamples > 0 ? clamp(0.45 + (sharpAngles / angleSamples) * 1.8, 0.35, 1.35) : 0.75;

  const avgP = pCount > 0 ? pSum / pCount : 0.5;
  const measuredWeight = clamp(0.72 + avgP * 0.72, 0.76, 1.42);
  const avgRatio = countBoxes > 0 ? Math.min(1.2, totalW / Math.max(12, totalH)) : 0.72;
  const measuredWidthScale = clamp((avgRatio / 0.72) * 0.5 + 0.5, 0.82, 1.22);

  // Evidence-weighted smoothing: 1 letter gently nudges style (0.12), while a large batch converges cleanly (up to 0.85)
  const alpha = clamp(Math.max(1, countBoxes) / 10, 0.12, 0.85);
  const keep = 1 - alpha;

  return {
    ...currentStyle,
    slantDeg:
      measuredSlant !== null
        ? Number((currentStyle.slantDeg * keep + measuredSlant * alpha).toFixed(1))
        : currentStyle.slantDeg,
    strokeWeight: Number((currentStyle.strokeWeight * keep + measuredWeight * alpha).toFixed(2)),
    widthScale: Number((currentStyle.strokeWeight ? currentStyle.widthScale * keep + measuredWidthScale * alpha : measuredWidthScale).toFixed(2)),
    baselineJitter: currentStyle.baselineJitter,
    cornerSharpness: Number(
      (((currentStyle.cornerSharpness ?? 0.75) * keep) + measuredSharpness * alpha).toFixed(2),
    ),
  };
}

export function learnBoxedGlyphs(
  store: HandwritingDNAStore,
  entries: Array<{
    char: string;
    strokes: RawStroke[];
    boxWidth?: number;
    boxHeight?: number;
    geometry?: CaptureGeometry;
  }>,
): HandwritingDNAStore {
  const validEntries = entries
    .map((e) => ({
      char: e.char,
      strokes: e.strokes,
      variant: normalizeBoxStrokesToVariant(
        e.strokes,
        e.boxWidth || 140,
        e.boxHeight || 140,
        'box',
        e.geometry,
        e.char,
      ),
    }))
    .filter((x): x is { char: string; strokes: RawStroke[]; variant: GlyphVariant } => x.variant !== null);

  if (validEntries.length === 0) return store;

  const nextGlyphs: Record<string, GlyphDNA> = { ...store.glyphs };
  const deltaItems: LearningDeltaItem[] = [];
  const beforeKnowledge = store.overallKnowledge;
  // Measure style once per batch across all strokes so a single final letter cannot skew a multi-letter batch
  const batchStrokes: RawStroke[] = validEntries.flatMap((e) => e.strokes);
  const nextStyle = measureStyleFromStrokes(batchStrokes, store.styleDNA);

  for (const { char, variant } of validEntries) {
    const applyForChar = (targetChar: string) => {
      const existing = nextGlyphs[targetChar] || {
        char: targetChar,
        score: 0,
        status: 'חסרה' as MasteryLevel,
        variants: [],
        isUserLearned: false,
      };
      const prevStatus = existing.status;
      const userVariants = existing.isUserLearned ? existing.variants : [];
      const nextVariants = [variant, ...userVariants].slice(0, 6);
      const quality = inspectGlyphQuality(targetChar, {
        ...existing,
        variants: [variant],
        isUserLearned: true,
      });
      // Real quality-driven score (no hardcoded 84 floor), with modest consistency bonus for multiple good variants
      const variantBonus = quality.score >= 55 ? Math.min(12, Math.max(0, nextVariants.length - 1) * 4) : 0;
      const candidateScore = clamp(Math.round(quality.score + variantBonus), 10, 99);
      const nextScore = existing.isUserLearned
        ? clamp(Math.round(existing.score * 0.4 + candidateScore * 0.6), 10, 99)
        : candidateScore;
      const nextStatus = scoreToStatus(nextScore);
      nextGlyphs[targetChar] = {
        char: targetChar,
        score: nextScore,
        status: nextStatus,
        variants: nextVariants,
        isUserLearned: true,
      };
      if (targetChar === char && (prevStatus !== nextStatus || !existing.isUserLearned)) {
        deltaItems.push({
          char: targetChar,
          from: prevStatus,
          to: nextStatus,
          delta: nextScore - existing.score,
        });
      }
    };

    // Only learn the exact drawn character (PersonalInkText already falls back cleanly for unlearned uppercase)
    applyForChar(char);
  }

  const nextSpacing = estimateSpacingMetrics(nextGlyphs, store.wordUnits, store.spacingMetrics);
  const interim = recomputeAdaptiveMetrics({
    glyphs: nextGlyphs,
    pairUnits: store.pairUnits,
    wordUnits: store.wordUnits,
    formulaUnits: store.formulaUnits,
    styleDNA: nextStyle,
    spacingMetrics: nextSpacing,
    referencePagesCount: store.referencePagesCount,
    taughtReferenceCharsCount: store.taughtReferenceCharsCount,
    lastDelta: null,
    dnaVault: store.dnaVault,
  });

  const deltaSummary: LearningDeltaSummary = {
    beforeKnowledge,
    afterKnowledge: interim.overallKnowledge,
    overallDelta: Math.max(0, interim.overallKnowledge - beforeKnowledge),
    items: deltaItems.slice(0, 6),
    headline: translateBilingual(
      `למדתי! המנוע מכיר ${beforeKnowledge}% → ${interim.overallKnowledge}% (${deltaItems.length > 0 ? `+${deltaItems.length} תווים` : `חוזקו ${validEntries.length} תווים`})`,
      `Learned! Engine knowledge ${beforeKnowledge}% → ${interim.overallKnowledge}% (${deltaItems.length > 0 ? `+${deltaItems.length} chars` : `strengthened ${validEntries.length} chars`})`,
    ),
  };

  const finalStore = recomputeAdaptiveMetrics({
    ...interim,
    lastDelta: deltaSummary,
    dnaVault: store.dnaVault,
  });
  saveDNAStore(finalStore);
  return finalStore;
}

interface StrokeCluster {
  strokes: RawStroke[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
}

function clusterStrokesHorizontally(
  rawStrokes: RawStroke[],
  direction: 'rtl' | 'ltr',
  gapThreshold = 14,
): StrokeCluster[] {
  const valid = rawStrokes.filter((s) => s.length >= 2).map((s) => smoothAndDecimateStroke(s));
  if (valid.length === 0) return [];

  const boxes = valid.map((stroke) => {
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
    return { stroke, minX, maxX, minY, maxY, cx: (minX + maxX) / 2 };
  });

  boxes.sort((a, b) => (direction === 'rtl' ? b.cx - a.cx : a.cx - b.cx));

  const clusters: StrokeCluster[] = [];
  for (const box of boxes) {
    const last = clusters[clusters.length - 1];
    if (!last) {
      clusters.push({
        strokes: [box.stroke],
        minX: box.minX,
        maxX: box.maxX,
        minY: box.minY,
        maxY: box.maxY,
        cx: box.cx,
      });
      continue;
    }
    const overlapsHoriz = box.maxX >= last.minX - gapThreshold && box.minX <= last.maxX + gapThreshold;
    if (overlapsHoriz) {
      last.strokes.push(box.stroke);
      last.minX = Math.min(last.minX, box.minX);
      last.maxX = Math.max(last.maxX, box.maxX);
      last.minY = Math.min(last.minY, box.minY);
      last.maxY = Math.max(last.maxY, box.maxY);
      last.cx = (last.minX + last.maxX) / 2;
    } else {
      clusters.push({
        strokes: [box.stroke],
        minX: box.minX,
        maxX: box.maxX,
        minY: box.minY,
        maxY: box.maxY,
        cx: box.cx,
      });
    }
  }
  return clusters;
}

function normalizeClusterToVariant(
  strokes: RawStroke[],
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  lineMinY: number,
  lineH: number,
  source: GlyphVariant['source'],
  isMultiChar = false,
  canvasHeight?: number,
  lineMetrics?: { xHeightPx: number; baselineY: number },
): GlyphVariant {
  const rawW = Math.max(0, bounds.maxX - bounds.minX);
  const rawH = Math.max(0, bounds.maxY - bounds.minY);
  const w = Math.max(4, rawW);
  const h = Math.max(6, rawH);

  let pointCount = 0;

  if (lineMetrics && lineMetrics.xHeightPx >= 10) {
    // Unified x-height & line-level baseline normalization:
    // Every glyph on the line is scaled by the SAME emPx = xHeightPx / 0.40
    // and anchored to the SAME line baseline (0.74), so י hangs cleanly at top
    // and ק descends cleanly below without per-glyph p85 baseline drift!
    const emPx = Math.max(24, lineMetrics.xHeightPx / CANONICAL_X_HEIGHT_EM);
    const normalizedStrokes: NormalizedStroke[] = strokes.map((s) =>
      s.map((pt): NormalizedPoint => {
        pointCount++;
        const nx = clamp((pt.x - bounds.minX) / w, 0.02, 0.98);
        const ny = clamp(CANONICAL_BASELINE_Y + (pt.y - lineMetrics.baselineY) / emPx, 0.04, 0.96);
        const pf =
          typeof pt.p === 'number'
            ? Number(clamp(0.72 + pt.p * 0.9, 0.65, 1.45).toFixed(2))
            : 1;
        return [Number(nx.toFixed(3)), Number(ny.toFixed(3)), pf];
      }),
    );

    const rawAspect = w / emPx;
    const aspectRatio = clamp(rawAspect, 0.08, isMultiChar ? 10.0 : 2.2);
    const dyn = summarizeStrokeDynamics(strokes);

    return {
      strokes: normalizedStrokes,
      aspectRatio: Number(aspectRatio.toFixed(3)),
      baselineRatio: CANONICAL_BASELINE_Y,
      pointCount,
      width: Math.round(rawW),
      height: Math.round(rawH),
      source,
      ...(dyn
        ? {
            dynamics: {
              avgSpeedPxPerMs: dyn.avgSpeedPxPerMs,
              pace: dyn.pace,
              ...(dyn.avgTiltDeg !== undefined ? { avgTiltDeg: dyn.avgTiltDeg } : {}),
            },
          }
        : {}),
      createdAt: Date.now(),
    };
  }

  // Fallback when lineMetrics is not supplied: preserve exact 1:1 aspect ratio against actual lineH
  void canvasHeight;
  const effectiveEmPx = Math.max(24, lineH / CANONICAL_X_HEIGHT_EM);
  const lineBaselineY = lineMinY + lineH;

  const normalizedStrokes: NormalizedStroke[] = strokes.map((s) =>
    s.map((pt): NormalizedPoint => {
      pointCount++;
      const nx = clamp((pt.x - bounds.minX) / w, 0.02, 0.98);
      const ny = clamp(CANONICAL_BASELINE_Y + (pt.y - lineBaselineY) / effectiveEmPx, 0.04, 0.96);
      const pf =
        typeof pt.p === 'number'
          ? Number(clamp(0.72 + pt.p * 0.9, 0.65, 1.45).toFixed(2))
          : 1;
      return [Number(nx.toFixed(3)), Number(ny.toFixed(3)), pf];
    }),
  );

  const rawAspect = w / effectiveEmPx;
  const aspectRatio = clamp(rawAspect, 0.16, isMultiChar ? 10.0 : 2.2);

  return {
    strokes: normalizedStrokes,
    aspectRatio: Number(aspectRatio.toFixed(3)),
    baselineRatio: CANONICAL_BASELINE_Y,
    pointCount,
    width: Math.round(rawW),
    height: Math.round(rawH),
    source,
    createdAt: Date.now(),
  };
}

/**
 * Splits a drawn line into gap-based horizontal segments (no equal-width blind slicing!)
 * for backward-compatible freehand preview or character extraction.
 */
export function segmentStrokesRTL(
  rawStrokes: RawStroke[],
  direction: 'rtl' | 'ltr' = 'rtl',
  canvasHeight = 260,
): GlyphVariant[] {
  const clusters = clusterStrokesHorizontally(rawStrokes, direction, 10);
  if (clusters.length === 0) return [];
  const lineMinY = Math.min(...clusters.map((c) => c.minY));
  const lineMaxY = Math.max(...clusters.map((c) => c.maxY));
  const lineH = Math.max(40, Math.min(canvasHeight, lineMaxY - lineMinY + 24));
  return clusters.map((c) =>
    normalizeClusterToVariant(c.strokes, c, lineMinY, lineH, 'line-glyph', false, canvasHeight),
  );
}

export const CORE_HEBREW_CHARS = ['א', 'ב', 'ה', 'ו', 'י', 'כ', 'ל', 'מ', 'נ', 'ר', 'ש', 'ת'] as const;

export function getCoreHebrewCoverage(store: HandwritingDNAStore): {
  learned: number;
  total: number;
  pct: number;
  missing: string[];
  isCoreReady: boolean;
} {
  const missing = CORE_HEBREW_CHARS.filter((ch) => !store.glyphs[ch]?.isUserLearned);
  const total = CORE_HEBREW_CHARS.length;
  const learned = total - missing.length;
  return {
    learned,
    total,
    pct: Math.round((learned / total) * 100),
    missing,
    isCoreReady: learned >= 10,
  };
}

/**
 * Splits raw strokes into visual horizontal writing lines using vertical (Y) bands
 * so multi-line sentences are read top-to-bottom instead of scrambling word order across lines.
 */
function splitStrokesIntoVisualLines(rawStrokes: RawStroke[]): RawStroke[][] {
  const valid = rawStrokes.filter((s) => s.length >= 2);
  if (valid.length <= 1) return valid.length ? [valid] : [];

  const items = valid.map((stroke, origIdx) => {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of stroke) {
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    return { stroke, origIdx, minY, maxY, cy: (minY + maxY) / 2, h: Math.max(8, maxY - minY) };
  });

  const medianH = median(items.map((it) => it.h)) ?? 28;
  const lineGapThreshold = Math.max(24, medianH * 1.15);

  const byY = [...items].sort((a, b) => a.cy - b.cy);
  const lines: Array<typeof items> = [];

  for (const item of byY) {
    let bestLine: typeof items | null = null;
    let bestDist = Infinity;
    for (const line of lines) {
      const lineMinY = Math.min(...line.map((x) => x.minY));
      const lineMaxY = Math.max(...line.map((x) => x.maxY));
      const lineCy = (lineMinY + lineMaxY) / 2;
      const overlapsY = item.maxY >= lineMinY - 6 && item.minY <= lineMaxY + 6;
      const dist = Math.abs(item.cy - lineCy);
      if ((overlapsY || dist <= lineGapThreshold) && dist < bestDist) {
        bestDist = dist;
        bestLine = line;
      }
    }
    if (bestLine) {
      bestLine.push(item);
    } else {
      lines.push([item]);
    }
  }

  // Sort lines top-to-bottom, and preserve original temporal stroke order within each line
  lines.sort((a, b) => {
    const ay = a.reduce((s, x) => s + x.cy, 0) / a.length;
    const by = b.reduce((s, x) => s + x.cy, 0) / b.length;
    return ay - by;
  });

  return lines.map((line) => line.sort((a, b) => a.origIdx - b.origIdx).map((x) => x.stroke));
}

/**
 * Outlier / DNA-Poisoning Guard:
 * Rejects wildly implausible sliced glyph variants (e.g. a wide multi-letter blob mapped to 'י'
 * or a tiny stray dot mapped to 'ש'/'מ') so automatic sentence segmentation never corrupts DNA.
 */
function isPlausibleGlyphVariant(char: string, variant: GlyphVariant): boolean {
  if (!variant.strokes || variant.strokes.length === 0) return false;
  if ((variant.pointCount ?? 0) < 2) return false;
  const expected = estimateBaseAspect(char);

  // Compact punctuation & upper marks have tiny ownH, so check raw aspectRatio directly
  if (['.', ',', ':', ';', "'", '"', '׳', '״', '°', '^', '·'].includes(char)) {
    return (variant.aspectRatio || 0) <= 0.85;
  }

  // Horizontal dashes & midline math operators naturally have wide aspect vs small height
  if (['-', '—', '־', '=', '≈', '±', '≠', '+', '*', '≤', '≥', '∞'].includes(char)) {
    return (variant.aspectRatio || 0) <= 1.95;
  }

  // Measure aspect ratio relative to the glyph's OWN height (rawW / rawH):
  // Since variant.aspectRatio = rawW / emSize and ownH = rawH / emSize,
  // dividing them cancels emSize and neighboring ascenders/descenders (e.g. ל, ק).
  let minY = Infinity;
  let maxY = -Infinity;
  for (const st of variant.strokes) {
    for (const pt of st) {
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
  }
  const ownH = Number.isFinite(minY) ? Math.max(0.08, maxY - minY) : 1;
  const ratio = (variant.aspectRatio || expected) / ownH;

  const isNarrow = ['ו', 'י', 'ן', 'i', 'l', 'I', '!', '1'].includes(char);
  if (isNarrow && ratio > 1.35) return false;

  const isWide = ['מ', 'ש', 'm', 'w', 'M', 'W', '∑'].includes(char);
  if (isWide && ratio < 0.24) return false;

  // General aspect-ratio sanity envelope relative to character prior
  if (ratio > expected * 2.95 || ratio < expected * 0.2) return false;
  return true;
}

/**
 * Temporal + Spatial stroke clustering:
 * Preserves chronological pen stroke order so consecutive strokes drawn in the same X-zone
 * (e.g. multi-stroke Hebrew letters ה, א, ת, ק) stay grouped while a deliberate jump to the
 * next letter splits cleanly even if adjacent letters slightly graze each other.
 */
function clusterStrokesByTemporalOrder(
  wordStrokes: RawStroke[],
  direction: 'rtl' | 'ltr',
  expectedCharCount: number,
): StrokeCluster[] | null {
  const valid = wordStrokes.filter((s) => s.length >= 2).map((s) => smoothAndDecimateStroke(s));
  if (valid.length < expectedCharCount || expectedCharCount < 2) return null;

  const boxes = valid.map((stroke) => {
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
    return { stroke, minX, maxX, minY, maxY, cx: (minX + maxX) / 2, w: Math.max(4, maxX - minX) };
  });

  // Compute forward-progression step between consecutive strokes in chronological order
  const stepScores: Array<{ idx: number; score: number }> = [];
  for (let i = 1; i < boxes.length; i++) {
    const prev = boxes[i - 1];
    const curr = boxes[i];
    const forwardDelta = direction === 'rtl' ? prev.cx - curr.cx : curr.cx - prev.cx;
    const horizGap = direction === 'rtl' ? prev.minX - curr.maxX : curr.minX - prev.maxX;
    // Only split between consecutive strokes that move forward in writing direction
    if (forwardDelta > 3) {
      stepScores.push({ idx: i, score: forwardDelta * 0.65 + horizGap * 0.85 });
    }
  }

  if (stepScores.length < expectedCharCount - 1) return null;

  // Pick the top (expectedCharCount - 1) strongest forward transitions as letter boundaries
  const splitIndices = stepScores
    .sort((a, b) => b.score - a.score)
    .slice(0, expectedCharCount - 1)
    .map((x) => x.idx)
    .sort((a, b) => a - b);

  const clusters: StrokeCluster[] = [];
  let start = 0;
  for (const splitAt of [...splitIndices, boxes.length]) {
    const slice = boxes.slice(start, splitAt);
    if (slice.length === 0) return null;
    const minX = Math.min(...slice.map((b) => b.minX));
    const maxX = Math.max(...slice.map((b) => b.maxX));
    const minY = Math.min(...slice.map((b) => b.minY));
    const maxY = Math.max(...slice.map((b) => b.maxY));
    clusters.push({
      strokes: slice.map((b) => b.stroke),
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) / 2,
    });
    start = splitAt;
  }

  // Verify clusters follow writing direction monotonically
  for (let i = 1; i < clusters.length; i++) {
    const ordered =
      direction === 'rtl'
        ? clusters[i - 1].cx >= clusters[i].cx - 4
        : clusters[i - 1].cx <= clusters[i].cx + 4;
    if (!ordered) return null;
  }

  return clusters;
}

/**
 * Finds the horizontal stroke-merge gap (within 0..13px) whose cluster count
 * matches expected char count — handling multi-stroke Hebrew letters (ה, ק, ת, א)
 * without blind equal-width slicing, with temporal stroke-order fallback for grazing letters.
 */
function findAdaptiveInnerClusters(
  wordStrokes: RawStroke[],
  direction: 'rtl' | 'ltr',
  expectedCharCount: number,
): StrokeCluster[] | null {
  for (const gap of [4, 7, 10, 2, 13, 0]) {
    const candidate = clusterStrokesHorizontally(wordStrokes, direction, gap);
    if (candidate.length === expectedCharCount) {
      return candidate;
    }
  }
  return clusterStrokesByTemporalOrder(wordStrokes, direction, expectedCharCount);
}

/**
 * Dynamic Valley-Seeking Width-Prior Alignment Fallback:
 * When adjacent letters touch (merged clusters) or multi-stroke letters split unevenly,
 * builds a vertical ink-density projection profile and snaps each width-prior cut boundary
 * to the nearest natural ink valley (minimum vertical stroke density) so wide letters (ש, מ)
 * are not sliced down the middle.
 */
function partitionWordStrokesByWidthPrior(
  wordStrokes: RawStroke[],
  tokenChars: string[],
  direction: 'rtl' | 'ltr',
): Array<StrokeCluster | null> | null {
  if (tokenChars.length < 2 || wordStrokes.length === 0) return null;

  let wMinX = Infinity;
  let wMaxX = -Infinity;
  for (const s of wordStrokes) {
    for (const pt of s) {
      if (pt.x < wMinX) wMinX = pt.x;
      if (pt.x > wMaxX) wMaxX = pt.x;
    }
  }
  if (!Number.isFinite(wMinX) || wMaxX <= wMinX) return null;

  const span = Math.max(12, wMaxX - wMinX);
  const weights = tokenChars.map((ch) => Math.max(0.32, estimateBaseAspect(ch)));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || tokenChars.length * 0.65;
  const tol = Math.min(4.5, span * 0.025);

  // Build 1D horizontal ink-density histogram (120 bins across word span) to find natural valleys
  const numBins = 120;
  const hist = new Array(numBins).fill(0);
  for (const s of wordStrokes) {
    for (let i = 0; i < s.length; i++) {
      const bIdx = clamp(Math.floor(((s[i].x - wMinX) / span) * (numBins - 1)), 0, numBins - 1);
      hist[bIdx] += 1;
      if (i > 0) {
        const midX = (s[i].x + s[i - 1].x) / 2;
        const mIdx = clamp(Math.floor(((midX - wMinX) / span) * (numBins - 1)), 0, numBins - 1);
        hist[mIdx] += 0.6;
      }
    }
  }

  // Compute cut X coordinates from index 0..tokenChars.length
  const cutXs: number[] = new Array(tokenChars.length + 1);
  cutXs[0] = direction === 'rtl' ? wMaxX : wMinX;
  cutXs[tokenChars.length] = direction === 'rtl' ? wMinX : wMaxX;

  let acc = 0;
  for (let i = 0; i < tokenChars.length - 1; i++) {
    acc += weights[i];
    const frac = acc / totalWeight;
    const expectedX = direction === 'rtl' ? wMaxX - frac * span : wMinX + frac * span;
    const expectedBin = clamp(
      Math.round(((expectedX - wMinX) / span) * (numBins - 1)),
      4,
      numBins - 5,
    );
    const searchRadius = Math.max(3, Math.round(numBins * (0.11 / tokenChars.length)));
    let bestBin = expectedBin;
    let bestCost = Infinity;

    for (
      let b = Math.max(2, expectedBin - searchRadius);
      b <= Math.min(numBins - 3, expectedBin + searchRadius);
      b++
    ) {
      const smoothedDensity = hist[b - 1] * 0.25 + hist[b] * 0.5 + hist[b + 1] * 0.25;
      const distPenalty = Math.abs(b - expectedBin) * 0.18;
      const cost = smoothedDensity + distPenalty;
      if (cost < bestCost) {
        bestCost = cost;
        bestBin = b;
      }
    }
    cutXs[i + 1] = wMinX + (bestBin / (numBins - 1)) * span;
  }

  const result: Array<StrokeCluster | null> = [];

  for (let i = 0; i < tokenChars.length; i++) {
    const rawEdgeA = cutXs[i];
    const rawEdgeB = cutXs[i + 1];
    const binMinX = Math.min(rawEdgeA, rawEdgeB) - tol;
    const binMaxX = Math.max(rawEdgeA, rawEdgeB) + tol;

    const slicedStrokes: RawStroke[] = [];
    for (const s of wordStrokes) {
      let currentRun: RawStroke = [];
      for (const pt of s) {
        if (pt.x >= binMinX && pt.x <= binMaxX) {
          currentRun.push(pt);
        } else {
          if (currentRun.length >= 2) {
            slicedStrokes.push(currentRun);
          }
          currentRun = [];
        }
      }
      if (currentRun.length >= 2 || (currentRun.length === 1 && s.length === 1)) {
        slicedStrokes.push(currentRun);
      }
    }

    if (slicedStrokes.length === 0) {
      result.push(null);
      continue;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of slicedStrokes) {
      for (const pt of s) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }

    result.push({
      strokes: slicedStrokes,
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) / 2,
    });
  }

  return result;
}

/**
 * Full 3-layer learning from natural line/word writing (ported from `handwritingLearning.js` & `model.js`):
 * - Separates multi-line writing via vertical Y-bands before RTL/LTR ordering.
 * - Segments strokes by real horizontal word gaps into word tokens -> teaches WHOLE WORDS (`wordUnits`).
 * - Inside single tokens or character lines, extracts Hebrew 2-char PAIRS (`pairUnits`) and GLYPHS (`glyphs`).
 * - Uses adaptive spatial + temporal clustering first, then valley-seeking width-prior alignment,
 *   protected by an outlier/plausibility guard so mis-sliced strokes never poison the user's DNA.
 */
export interface LearnWordOrLineOptions {
  wordSlots?: Array<{ minX: number; maxX: number }>;
  captureGeometry?: CaptureGeometry;
}

function computeVisualLineMetrics(
  lineGlyphs: StrokeCluster[],
  guide?: CaptureGeometry,
  targetChars?: string[],
): {
  xHeightPx: number;
  baselineY: number;
} {
  const heights = lineGlyphs.map((c) => Math.max(4, c.maxY - c.minY));
  const maxH = Math.max(...heights, 16);
  const substantial = lineGlyphs.filter((c) => c.maxY - c.minY >= Math.max(12, maxH * 0.32));
  const pool = substantial.length > 0 ? substantial : lineGlyphs;

  const sortedTops = pool.map((c) => c.minY).sort((a, b) => a - b);
  const sortedBottoms = pool.map((c) => c.maxY).sort((a, b) => a - b);
  const topY = sortedTops[Math.floor(sortedTops.length / 2)];
  let baselineY = sortedBottoms[Math.floor((sortedBottoms.length - 1) / 2)];

  // When learning from an unguided line (e.g. freehand notebook) whose target text is
  // descender-heavy (ק, ך, ן, ף, ץ, g, j, p, q, y), excluding the descender tails keeps
  // the baseline anchored to normal letters instead of dropping down to the descender feet.
  if (!guide && targetChars && targetChars.length > 0 && sortedBottoms.length >= 2) {
    const descenderCount = targetChars.filter((ch) => DESCENDER_CHARS.has(ch)).length;
    const descenderRatio = descenderCount / targetChars.length;
    if (descenderRatio > 0.35) {
      const estimatedNonDescenders = Math.round(sortedBottoms.length * (1 - descenderRatio));
      if (estimatedNonDescenders >= 1) {
        const nonDescenderBottoms = sortedBottoms.slice(0, estimatedNonDescenders);
        baselineY = nonDescenderBottoms[Math.floor((nonDescenderBottoms.length - 1) / 2)];
      } else {
        // 100% descenders on this line: estimate x-height baseline above descender tails
        const rawSpan = Math.max(16, baselineY - topY);
        baselineY = topY + rawSpan * 0.66;
      }
    }
  }

  const xHeightPx = Math.max(16, baselineY - topY);

  // When ruled guide geometry is provided (single-line guided studio canvas) and the ink
  // sits within the ruled band, trust the guide baseline & x-height so descender-heavy
  // lines (e.g. ק ך ן ף ץ ב) never pull the baseline down and relative letter sizing is preserved.
  if (guide && guide.xHeightPx >= 12 && guide.baselineY > 0) {
    const guideTopY = guide.baselineY - guide.xHeightPx;
    const inkMidY = (topY + baselineY) / 2;
    const inGuideBand =
      inkMidY >= guideTopY - guide.xHeightPx * 0.35 &&
      inkMidY <= guide.baselineY + guide.xHeightPx * 0.55 &&
      xHeightPx >= guide.xHeightPx * 0.35 &&
      xHeightPx <= guide.xHeightPx * 2.5;
    if (inGuideBand) {
      return {
        xHeightPx: guide.xHeightPx,
        baselineY: guide.baselineY,
      };
    }
  }

  return { xHeightPx, baselineY };
}

export function learnWordOrLineSample(
  store: HandwritingDNAStore,
  targetText: string,
  rawStrokes: RawStroke[],
  canvasHeight = 250,
  explicitDirection?: 'rtl' | 'ltr',
  options?: LearnWordOrLineOptions,
): HandwritingDNAStore {
  const rawTokenEntries = String(targetText)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => {
      const rawChars = Array.from(raw);
      // Preserve any standalone single-character token (punctuation, operator, bracket, digit, letter)
      if (rawChars.length === 1) {
        return { raw, core: raw, leadingPunct: '', trailingPunct: '' };
      }
      const core = normalizeWordToken(raw);
      if (!core) {
        // Pure multi-punctuation token (e.g. "?!" or "...") -> keep first mark as standalone glyph target
        return { raw, core: rawChars[0], leadingPunct: '', trailingPunct: '' };
      }
      const coreIdx = raw.indexOf(core);
      const leadSlice = coreIdx > 0 ? raw.slice(0, coreIdx) : '';
      const trailSlice =
        coreIdx >= 0 && coreIdx + core.length < raw.length
          ? raw.slice(coreIdx + core.length)
          : '';
      const leadingPunct = leadSlice ? Array.from(leadSlice)[0] : '';
      const trailingPunct = trailSlice ? Array.from(trailSlice).slice(-1)[0] : '';
      return {
        raw,
        core,
        leadingPunct,
        trailingPunct,
      };
    })
    .filter((entry) => entry.core.length > 0 || entry.trailingPunct.length > 0);

  const cleanTokens = rawTokenEntries.map((e) => e.core || e.trailingPunct);

  // Expand single-point tap strokes (e.g. tapping a period ".") into a 2-point micro-dot so they are never dropped
  const normalizedRawStrokes: RawStroke[] = rawStrokes
    .filter((s) => s.length >= 1)
    .map((s) =>
      s.length === 1
        ? [s[0], { ...s[0], x: s[0].x + 1.5, y: s[0].y + 1.5 }]
        : s,
    );

  if (cleanTokens.length === 0 || normalizedRawStrokes.length === 0) return store;

  const isHebrew = /[\u0590-\u05FF]/.test(targetText);
  const direction: 'rtl' | 'ltr' = explicitDirection ?? (isHebrew ? 'rtl' : 'ltr');

  // Separate visual Y-lines so writing across 2+ lines never scrambles RTL/LTR word order
  const visualLines = splitStrokesIntoVisualLines(normalizedRawStrokes);
  if (visualLines.length === 0) return store;

  const glyphClusters: StrokeCluster[] = [];
  const wordClusters: StrokeCluster[] = [];
  const lineBoundsMap = new Map<
    StrokeCluster,
    { lineMinY: number; lineH: number; xHeightPx: number; baselineY: number }
  >();

  const perLineGlyphs = visualLines.map((lineStrokes) =>
    clusterStrokesHorizontally(lineStrokes, direction, 8),
  );
  const allGaps: number[] = [];
  for (const lineCl of perLineGlyphs) {
    for (let i = 1; i < lineCl.length; i++) {
      const prev = lineCl[i - 1];
      const curr = lineCl[i];
      const gap = direction === 'rtl' ? prev.minX - curr.maxX : curr.minX - prev.maxX;
      if (gap > 0) allGaps.push(gap);
    }
  }
  const expectedIntraLineSplits = Math.max(0, cleanTokens.length - visualLines.length);
  const sortedGapsDesc = [...allGaps].sort((a, b) => b - a);
  const splitGapThreshold =
    expectedIntraLineSplits > 0 && sortedGapsDesc.length >= expectedIntraLineSplits
      ? Math.max(18, sortedGapsDesc[expectedIntraLineSplits - 1] * 0.85)
      : 32;

  // Slot-based word cutting when visual guide slots are active & match token count
  const useWordSlots =
    Array.isArray(options?.wordSlots) &&
    options.wordSlots.length === cleanTokens.length &&
    cleanTokens.length >= 2 &&
    visualLines.length === 1;
  const activeGuide = visualLines.length === 1 ? options?.captureGeometry : undefined;
  const singleLineTargetChars =
    visualLines.length === 1 ? cleanTokens.flatMap((tok) => Array.from(tok)) : undefined;

  for (let lIdx = 0; lIdx < visualLines.length; lIdx++) {
    const lineStrokes = visualLines[lIdx];
    const lineGlyphs = perLineGlyphs[lIdx];
    if (lineGlyphs.length === 0) continue;

    const lMinY = Math.min(...lineGlyphs.map((c) => c.minY));
    const lMaxY = Math.max(...lineGlyphs.map((c) => c.maxY));
    const lH = Math.max(40, Math.min(canvasHeight, lMaxY - lMinY + 24));
    const metrics = computeVisualLineMetrics(lineGlyphs, activeGuide, singleLineTargetChars);
    const boundsMeta = { lineMinY: lMinY, lineH: lH, ...metrics };

    for (const gc of lineGlyphs) {
      glyphClusters.push(gc);
      lineBoundsMap.set(gc, boundsMeta);
    }

    if (useWordSlots && options?.wordSlots) {
      const slots = options.wordSlots;
      const buckets: RawStroke[][] = slots.map(() => []);
      for (const st of lineStrokes) {
        const b = getStrokeBBox(st);
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let si = 0; si < slots.length; si++) {
          const slot = slots[si];
          const dist =
            b.cx >= slot.minX && b.cx <= slot.maxX
              ? 0
              : Math.min(Math.abs(b.cx - slot.minX), Math.abs(b.cx - slot.maxX));
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = si;
          }
        }
        buckets[bestIdx].push(st);
      }
      for (const bStrokes of buckets) {
        if (bStrokes.length === 0) continue;
        const boxes = bStrokes.map((st) => getStrokeBBox(st));
        const minX = Math.min(...boxes.map((x) => x.minX));
        const maxX = Math.max(...boxes.map((x) => x.maxX));
        const minY = Math.min(...boxes.map((x) => x.minY));
        const maxY = Math.max(...boxes.map((x) => x.maxY));
        const wc: StrokeCluster = {
          strokes: bStrokes,
          minX,
          maxX,
          minY,
          maxY,
          cx: (minX + maxX) / 2,
        };
        wordClusters.push(wc);
        lineBoundsMap.set(wc, boundsMeta);
      }
    } else {
      // When each visual line holds a single word (e.g. 1 word total, or 2 words on 2 lines), merge all strokes on that line
      const lineWords =
        cleanTokens.length <= visualLines.length
          ? clusterStrokesHorizontally(lineStrokes, direction, 1e6)
          : clusterStrokesHorizontally(lineStrokes, direction, splitGapThreshold);
      for (const wc of lineWords) {
        wordClusters.push(wc);
        lineBoundsMap.set(wc, boundsMeta);
      }
    }
  }

  if (glyphClusters.length === 0) return store;

  const globalMinY = Math.min(...glyphClusters.map((c) => c.minY));
  const globalMaxY = Math.max(...glyphClusters.map((c) => c.maxY));
  const globalLineH = Math.max(40, Math.min(canvasHeight, globalMaxY - globalMinY + 24));

  const nextGlyphs: Record<string, GlyphDNA> = { ...store.glyphs };
  const nextPairs: Record<string, PairUnitDNA> = { ...store.pairUnits };
  const nextWords: Record<string, WordUnitDNA> = { ...store.wordUnits };
  const deltaItems: LearningDeltaItem[] = [];
  const learnedCharsSet = new Set<string>();
  const learnedWords: string[] = [];
  const learnedPairs: string[] = [];
  const tokenReports: LearningTokenReport[] = [];
  const observedForPrediction: Array<{
    char: string;
    actualVariant: GlyphVariant;
    context?: GlyphVariantContext;
  }> = [];
  const beforeKnowledge = store.overallKnowledge;
  const nextStyle = measureStyleFromStrokes(normalizedRawStrokes, store.styleDNA);

  const TINY_ALLOWED_CHARS = new Set([
    '.', ',', ':', ';', '!', '?', '-', '—', '־', '׳', '״', "'", '"',
    '(', ')', '[', ']', '{', '}', '=', '+', '*', '/', '%', '°', '^',
    '±', '≈', '≠', '≤', '≥', '∞', 'י', 'ו', 'i', 'l', 'I', '1',
  ]);
  const computeRealLineGlyphScore = (
    ch: string,
    variant: GlyphVariant,
    rawCluster: StrokeCluster,
    existing: GlyphDNA,
    nextVariantsCount: number,
  ): number => {
    const quality = inspectGlyphQuality(ch, {
      ...existing,
      variants: [variant],
      isUserLearned: true,
    });
    let baseQuality = quality.score;
    const rawW = Math.max(0, rawCluster.maxX - rawCluster.minX);
    const rawH = Math.max(0, rawCluster.maxY - rawCluster.minY);
    if (!TINY_ALLOWED_CHARS.has(ch) && rawW < 15 && rawH < 16) {
      baseQuality = Math.min(baseQuality, 34);
    } else if (!TINY_ALLOWED_CHARS.has(ch) && (variant.pointCount ?? 0) <= 4 && rawH < 20) {
      baseQuality = Math.min(baseQuality, 44);
    }
    const variantBonus = baseQuality >= 55 ? Math.min(12, Math.max(0, nextVariantsCount - 1) * 4) : 0;
    const candidateScore = clamp(Math.round(baseQuality + variantBonus), 10, 98);
    return existing.isUserLearned
      ? clamp(Math.round(existing.score * 0.4 + candidateScore * 0.6), 10, 98)
      : candidateScore;
  };

  const singleCharCount = cleanTokens.filter((t) => Array.from(t).length === 1).length;
  const isGlyphLine = cleanTokens.length >= 2 && singleCharCount / cleanTokens.length >= 0.7;

  if (isGlyphLine) {
    // Require exact cluster-to-character count match so a split glyph never shifts every subsequent character
    let alignedGlyphClusters = glyphClusters;
    if (alignedGlyphClusters.length !== cleanTokens.length) {
      const retryThresholds = [14, 20, 6, 26, 4, 34];
      for (const th of retryThresholds) {
        const candidate: StrokeCluster[] = [];
        for (const lineStrokes of visualLines) {
          const cls = clusterStrokesHorizontally(lineStrokes, direction, th);
          for (const c of cls) {
            candidate.push(c);
            const lMinY = Math.min(...cls.map((x) => x.minY));
            const lMaxY = Math.max(...cls.map((x) => x.maxY));
            const retryMetrics = computeVisualLineMetrics(cls, activeGuide, singleLineTargetChars);
            lineBoundsMap.set(c, {
              lineMinY: lMinY,
              lineH: Math.max(40, Math.min(canvasHeight, lMaxY - lMinY + 24)),
              ...retryMetrics,
            });
          }
        }
        if (candidate.length === cleanTokens.length) {
          alignedGlyphClusters = candidate;
          break;
        }
      }
    }

    if (alignedGlyphClusters.length === cleanTokens.length) {
      for (let i = 0; i < cleanTokens.length; i++) {
        const ch = cleanTokens[i];
        if (Array.from(ch).length !== 1) continue;
        const cl = alignedGlyphClusters[i];
        const lb = lineBoundsMap.get(cl) || {
          lineMinY: globalMinY,
          lineH: globalLineH,
          xHeightPx: Math.max(16, globalMaxY - globalMinY),
          baselineY: globalMaxY,
        };
        const variant = normalizeClusterToVariant(
          cl.strokes,
          cl,
          lb.lineMinY,
          lb.lineH,
          'line-glyph',
          false,
          visualLines.length === 1 ? canvasHeight : undefined,
          { xHeightPx: lb.xHeightPx, baselineY: lb.baselineY },
        );
        if (!isPlausibleGlyphVariant(ch, variant)) {
          tokenReports.push({
            token: ch,
            status: 'rejected',
            reason: translateBilingual('צורת האות לא תאמה לתו הצפוי', 'Stroke shape did not match expected character'),
          });
          continue;
        }
        variant.context = { position: 'isolated' };
        observedForPrediction.push({ char: ch, actualVariant: variant, context: variant.context });
        const existing = nextGlyphs[ch] || {
          char: ch,
          score: 0,
          status: 'חסרה' as MasteryLevel,
          variants: [],
          isUserLearned: false,
        };
        const prevStatus = existing.status;
        const userVariants = existing.isUserLearned ? existing.variants : [];
        const boxVars = userVariants.filter((v) => v.source === 'box');
        const otherVars = userVariants.filter((v) => v.source !== 'box');
        const nextVariants = [...boxVars, variant, ...otherVars].slice(0, 6);
        const nextScore = computeRealLineGlyphScore(ch, variant, cl, existing, nextVariants.length);
        const nextStatus = scoreToStatus(nextScore);
        nextGlyphs[ch] = {
          char: ch,
          score: nextScore,
          status: nextStatus,
          variants: nextVariants,
          isUserLearned: true,
        };
        learnedCharsSet.add(ch);
        tokenReports.push({ token: ch, status: 'learned', learnedChars: [ch] });
        if (prevStatus !== nextStatus || !existing.isUserLearned) {
          deltaItems.push({ char: ch, from: prevStatus, to: nextStatus, delta: nextScore - existing.score });
        }
      }
    } else {
      const reason = translateBilingual(
        `זוהו ${alignedGlyphClusters.length} אותיות במקום ${cleanTokens.length} — השאירו רווח ברור בין כל אות`,
        `Detected ${alignedGlyphClusters.length} letters instead of ${cleanTokens.length} — leave clear space between letters`,
      );
      for (const tok of cleanTokens) {
        tokenReports.push({ token: tok, status: 'rejected', reason });
      }
    }
  } else {
    // Require exact word-count match (no 1-word tolerance that maps 2 merged words onto 1 token)
    const wordAlignmentReliable =
      cleanTokens.length === 1 || wordClusters.length === cleanTokens.length;
    const matchedWordsCount = wordAlignmentReliable
      ? Math.min(cleanTokens.length, wordClusters.length)
      : 0;
    if (!wordAlignmentReliable) {
      const reason = translateBilingual(
        `זוהו ${wordClusters.length} קבוצות דיו במקום ${cleanTokens.length} מילים — הפרידו מעט יותר בין המילים`,
        `Detected ${wordClusters.length} ink groups instead of ${cleanTokens.length} words — leave slightly wider spaces between words`,
      );
      for (const tok of cleanTokens) {
        tokenReports.push({ token: tok, status: 'rejected', reason });
      }
    }
    for (let wIdx = 0; wIdx < matchedWordsCount; wIdx++) {
      const token = cleanTokens[wIdx];
      const leadingPunct = rawTokenEntries[wIdx]?.leadingPunct || '';
      const trailingPunct = rawTokenEntries[wIdx]?.trailingPunct || '';
      let wCluster = wordClusters[wIdx];
      const lb = lineBoundsMap.get(wCluster) || {
        lineMinY: globalMinY,
        lineH: globalLineH,
        xHeightPx: Math.max(16, globalMaxY - globalMinY),
        baselineY: globalMaxY,
      };
      const lineMinY = lb.lineMinY;
      const lineH = lb.lineH;
      const lineMetrics = { xHeightPx: lb.xHeightPx, baselineY: lb.baselineY };
      const effectiveCanvasH = visualLines.length === 1 ? canvasHeight : undefined;
      const tokenChars = Array.from(token);

      // Helper to peel leading or trailing punctuation sub-cluster (groups multi-stroke !, ?, :, ;, ", ״ cleanly)
      // ONLY when sub-cluster count & vertical geometry truly match punctuation (never steals a Hebrew י or letter).
      const peelEdgePunctSubcluster = (punctChar: string, edge: 'leading' | 'trailing') => {
        if (!punctChar || tokenChars.length < 1) return;
        const subClusters = clusterStrokesHorizontally(wCluster.strokes, direction, 3);
        const isLowDotOrComma = punctChar === '.' || punctChar === ',';
        const isUpperQuote = punctChar === "'" || punctChar === '"' || punctChar === '׳' || punctChar === '״';
        const adjacentCoreChar =
          edge === 'leading' ? tokenChars[0] : tokenChars[tokenChars.length - 1];
        const coreEdgeLooksLikePunct = ['ו', 'ן', 'י', 'i', 'l', 'I', '1', '|'].includes(
          adjacentCoreChar,
        );
        const minSubClustersNeeded =
          !isLowDotOrComma && coreEdgeLooksLikePunct
            ? Math.max(2, tokenChars.length + 1)
            : 2;
        if (subClusters.length < minSubClustersNeeded) return;

        const targetSubIdx = edge === 'leading' ? 0 : subClusters.length - 1;
        const edgeCluster = subClusters[targetSubIdx];
        const wordSpanW = Math.max(1, wCluster.maxX - wCluster.minX);
        const wordSpanH = Math.max(1, wCluster.maxY - wCluster.minY);
        const edgeW = Math.max(0, edgeCluster.maxX - edgeCluster.minX);
        const edgeH = Math.max(0, edgeCluster.maxY - edgeCluster.minY);
        const edgeCy = (edgeCluster.minY + edgeCluster.maxY) / 2;

        const maxWidthRatio = subClusters.length >= tokenChars.length + 1 ? 0.38 : 0.28;
        const fitsGeometry =
          edgeW <= wordSpanW * maxWidthRatio &&
          (!isLowDotOrComma ||
            (edgeH <= Math.max(14, wordSpanH * 0.48) &&
              edgeCy >= wCluster.minY + wordSpanH * 0.48)) &&
          (!isUpperQuote ||
            (edgeH <= Math.max(22, wordSpanH * 0.56) &&
              edgeCy <= wCluster.minY + wordSpanH * 0.56));

        if (!fitsGeometry) return;

        const punctVar = normalizeClusterToVariant(
          edgeCluster.strokes,
          edgeCluster,
          lineMinY,
          lineH,
          'line-glyph',
          false,
          effectiveCanvasH,
          lineMetrics,
        );
        if (!punctVar || !isPlausibleGlyphVariant(punctChar, punctVar)) return;

        const prevP = nextGlyphs[punctChar] || {
          char: punctChar,
          score: 0,
          status: 'חסרה' as MasteryLevel,
          variants: [],
          isUserLearned: false,
        };
        const nextPScore = clamp(Math.max(prevP.score + 32, 78), 55, 98);
        const userVars = prevP.isUserLearned ? prevP.variants : [];
        nextGlyphs[punctChar] = {
          char: punctChar,
          score: nextPScore,
          status: scoreToStatus(nextPScore),
          variants: [punctVar, ...userVars].slice(0, 6),
          isUserLearned: true,
        };
        learnedCharsSet.add(punctChar);
        if (prevP.status !== scoreToStatus(nextPScore) || !prevP.isUserLearned) {
          deltaItems.push({
            char: punctChar,
            from: prevP.status,
            to: scoreToStatus(nextPScore),
            delta: nextPScore - prevP.score,
          });
        }

        const remSubs = subClusters.filter((_, idx) => idx !== targetSubIdx);
        const remStrokes = remSubs.flatMap((sc) => sc.strokes);
        if (remStrokes.length > 0) {
          const rMinX = Math.min(...remSubs.map((b) => b.minX));
          const rMaxX = Math.max(...remSubs.map((b) => b.maxX));
          wCluster = {
            strokes: remStrokes,
            minX: rMinX,
            maxX: rMaxX,
            minY: Math.min(...remSubs.map((b) => b.minY)),
            maxY: Math.max(...remSubs.map((b) => b.maxY)),
            cx: (rMinX + rMaxX) / 2,
          };
        }
      };

      if (leadingPunct) peelEdgePunctSubcluster(leadingPunct, 'leading');
      if (trailingPunct) peelEdgePunctSubcluster(trailingPunct, 'trailing');

      if (tokenChars.length >= 2) {
        const wordVariant = normalizeClusterToVariant(
          wCluster.strokes,
          wCluster,
          lineMinY,
          lineH,
          'line-word',
          true,
          effectiveCanvasH,
          lineMetrics,
        );

        if (wordAlignmentReliable && PAIR_ELIGIBLE_REGEX.test(token)) {
          const prevPair = nextPairs[token];
          nextPairs[token] = {
            pair: token,
            score: 90,
            variants: [wordVariant, ...(prevPair?.variants || [])].slice(0, 4),
            createdAt: Date.now(),
          };
          learnedPairs.push(token);
        }

        if (wordAlignmentReliable) {
          const prevWord = nextWords[token];
          nextWords[token] = {
            word: token,
            score: 92,
            variants: [wordVariant, ...(prevWord?.variants || [])].slice(0, 4),
            createdAt: Date.now(),
          };
          learnedWords.push(token);
        }

        const exactClusters = findAdaptiveInnerClusters(
          wCluster.strokes,
          direction,
          tokenChars.length,
        );
        const partitionedClusters: Array<StrokeCluster | null> | null = exactClusters
          ? exactClusters
          : wordAlignmentReliable
            ? partitionWordStrokesByWidthPrior(wCluster.strokes, tokenChars, direction)
            : null;

        const wordLearnedChars: string[] = [];
        if (partitionedClusters) {
          for (let cIdx = 0; cIdx < tokenChars.length; cIdx++) {
            const ch = tokenChars[cIdx];
            const ic = partitionedClusters[cIdx];
            if (!ic) continue;
            const gVar = normalizeClusterToVariant(
              ic.strokes,
              ic,
              lineMinY,
              lineH,
              'line-glyph',
              false,
              effectiveCanvasH,
              lineMetrics,
            );
            // Outlier guard: skip suspiciously deformed slices so they never poison glyph DNA
            if (!isPlausibleGlyphVariant(ch, gVar)) continue;
            const charContext: GlyphVariantContext = {
              ...(cIdx > 0 ? { prevChar: tokenChars[cIdx - 1] } : {}),
              ...(cIdx < tokenChars.length - 1 ? { nextChar: tokenChars[cIdx + 1] } : {}),
              position:
                tokenChars.length === 1
                  ? 'isolated'
                  : cIdx === 0
                    ? 'start'
                    : cIdx === tokenChars.length - 1
                      ? 'end'
                      : 'middle',
            };
            gVar.context = charContext;
            observedForPrediction.push({ char: ch, actualVariant: gVar, context: charContext });
            const existing = nextGlyphs[ch] || {
              char: ch,
              score: 0,
              status: 'חסרה' as MasteryLevel,
              variants: [],
              isUserLearned: false,
            };
            const prevStatus = existing.status;
            const userVars = existing.isUserLearned ? existing.variants : [];
            const boxVars = userVars.filter((v) => v.source === 'box');
            const otherVars = userVars.filter((v) => v.source !== 'box');
            const orderedVariants = exactClusters
              ? [...boxVars, gVar, ...otherVars].slice(0, 6)
              : boxVars.length > 0
                ? [...boxVars, ...otherVars, gVar].slice(0, 6)
                : [gVar, ...otherVars].slice(0, 6);
            const nextScore = computeRealLineGlyphScore(ch, gVar, ic, existing, orderedVariants.length);
            const nextStatus = scoreToStatus(nextScore);

            nextGlyphs[ch] = {
              char: ch,
              score: nextScore,
              status: nextStatus,
              variants: orderedVariants,
              isUserLearned: true,
            };
            learnedCharsSet.add(ch);
            wordLearnedChars.push(ch);
            if (prevStatus !== nextStatus || !existing.isUserLearned) {
              deltaItems.push({ char: ch, from: prevStatus, to: nextStatus, delta: nextScore - existing.score });
            }

            if (cIdx < tokenChars.length - 1) {
              const pairStr = tokenChars[cIdx] + tokenChars[cIdx + 1];
              const nextIc = partitionedClusters[cIdx + 1];
              if (nextIc && PAIR_ELIGIBLE_REGEX.test(pairStr)) {
                const pairVariant = normalizeClusterToVariant(
                  [...ic.strokes, ...nextIc.strokes],
                  {
                    minX: Math.min(ic.minX, nextIc.minX),
                    maxX: Math.max(ic.maxX, nextIc.maxX),
                    minY: Math.min(ic.minY, nextIc.minY),
                    maxY: Math.max(ic.maxY, nextIc.maxY),
                  },
                  lineMinY,
                  lineH,
                  'line-pair',
                  true,
                  effectiveCanvasH,
                  lineMetrics,
                );
                const prevP = nextPairs[pairStr];
                nextPairs[pairStr] = {
                  pair: pairStr,
                  score: exactClusters ? 86 : 80,
                  variants: [pairVariant, ...(prevP?.variants || [])].slice(0, 4),
                  createdAt: Date.now(),
                };
                if (!learnedPairs.includes(pairStr)) learnedPairs.push(pairStr);
              }
            }
          }
        }
        tokenReports.push(
          wordLearnedChars.length > 0 || learnedWords.includes(token)
            ? { token, status: 'learned', learnedChars: wordLearnedChars }
            : {
                token,
                status: 'rejected',
                reason: translateBilingual('לא זוהו אותיות ברורות במילה זו', 'No clear characters detected in this word'),
              },
        );
      } else if (tokenChars.length === 1) {
        const ch = tokenChars[0];
        const gVar = normalizeClusterToVariant(
          wCluster.strokes,
          wCluster,
          lineMinY,
          lineH,
          'line-glyph',
          false,
          effectiveCanvasH,
          lineMetrics,
        );
        if (!isPlausibleGlyphVariant(ch, gVar)) {
          tokenReports.push({
            token: ch,
            status: 'rejected',
            reason: translateBilingual('צורת האות לא תאמה לתו הצפוי', 'Stroke shape did not match expected character'),
          });
          continue;
        }
        const existing = nextGlyphs[ch] || {
          char: ch,
          score: 0,
          status: 'חסרה' as MasteryLevel,
          variants: [],
          isUserLearned: false,
        };
        const prevStatus = existing.status;
        const userVars = existing.isUserLearned ? existing.variants : [];
        const boxVars = userVars.filter((v) => v.source === 'box');
        const otherVars = userVars.filter((v) => v.source !== 'box');
        const nextVariants = [...boxVars, gVar, ...otherVars].slice(0, 6);
        const nextScore = computeRealLineGlyphScore(ch, gVar, wCluster, existing, nextVariants.length);
        const nextStatus = scoreToStatus(nextScore);
        nextGlyphs[ch] = {
          char: ch,
          score: nextScore,
          status: nextStatus,
          variants: nextVariants,
          isUserLearned: true,
        };
        learnedCharsSet.add(ch);
        tokenReports.push({ token: ch, status: 'learned', learnedChars: [ch] });
        if (prevStatus !== nextStatus || !existing.isUserLearned) {
          deltaItems.push({ char: ch, from: prevStatus, to: nextStatus, delta: nextScore - existing.score });
        }
      }
    }
  }

  // Measure true intra-word letter gaps & inter-word gaps normalized to canonical EM height (30px)
  // so writing large or small on any canvas size learns accurate, proportional spacing!
  const canonicalEmPx = 30;
  const wordHeights = wordClusters.map((wc) => Math.max(12, wc.maxY - wc.minY));
  const refGlyphH = Math.max(18, median(wordHeights) ?? Math.max(24, globalLineH * 0.62));
  const normScale = canonicalEmPx / refGlyphH;

  const intraLetterGaps: number[] = [];
  const trueInterWordGaps: number[] = [];
  const wordBaselineOffsets: number[] = [];

  for (let lIdx = 0; lIdx < visualLines.length; lIdx++) {
    const lineStrokes = visualLines[lIdx];
    const lineWords = clusterStrokesHorizontally(lineStrokes, direction, splitGapThreshold);
    const lineMeanMidY =
      lineWords.length > 0
        ? lineWords.reduce((s, wc) => s + (wc.minY + wc.maxY) / 2, 0) / lineWords.length
        : 0;

    for (let i = 0; i < lineWords.length; i++) {
      const wc = lineWords[i];
      if (lineWords.length >= 2) {
        wordBaselineOffsets.push(Math.abs((wc.minY + wc.maxY) / 2 - lineMeanMidY) * normScale);
      }
      // Measure true inter-word gap between consecutive words on the same visual line
      if (i > 0) {
        const prevW = lineWords[i - 1];
        const wGap = direction === 'rtl' ? prevW.minX - wc.maxX : wc.minX - prevW.maxX;
        if (wGap > 4) {
          trueInterWordGaps.push(wGap * normScale);
        }
      }
      // Measure true intra-word letter gaps using tight clustering (gap=2) inside each word
      const tightLetters = clusterStrokesHorizontally(wc.strokes, direction, 2);
      for (let li = 1; li < tightLetters.length; li++) {
        const prevL = tightLetters[li - 1];
        const currL = tightLetters[li];
        const lGap = direction === 'rtl' ? prevL.minX - currL.maxX : currL.minX - prevL.maxX;
        if (lGap > 0 && lGap < splitGapThreshold * 0.75) {
          intraLetterGaps.push(lGap * normScale);
        }
      }
    }
  }

  const measuredLetterGap = median(intraLetterGaps);
  const measuredWordGap =
    cleanTokens.length > 1
      ? (median(trueInterWordGaps) ??
        (sortedGapsDesc.length > 0 ? sortedGapsDesc[0] * normScale : undefined))
      : undefined;

  // Track real sentence baseline natural variation (jitter) across words on the line
  const measuredBaselineDrift = median(wordBaselineOffsets);
  const refinedStyle: StyleDNA =
    typeof measuredBaselineDrift === 'number' && cleanTokens.length >= 2
      ? {
          ...nextStyle,
          baselineJitter: Number(
            clamp(
              nextStyle.baselineJitter * 0.65 + clamp(measuredBaselineDrift / 4.2, 0.2, 1.2) * 0.35,
              0.2,
              1.2,
            ).toFixed(2),
          ),
        }
      : nextStyle;

  const normalizedEmLineHeight = clamp(
    Math.round((globalLineH / Math.max(28, canvasHeight * 0.55)) * 38),
    32,
    56,
  );
  const nextSpacing = estimateSpacingMetrics(nextGlyphs, nextWords, store.spacingMetrics, {
    letterGap: measuredLetterGap ?? undefined,
    wordGap: measuredWordGap,
    lineHeight: normalizedEmLineHeight,
  });

  const predictionReport = evaluatePredictionAgainstObserved(
    store,
    observedForPrediction,
    analyzeStrokeSlant(normalizedRawStrokes),
  );
  const prevPred = store.predictionFidelity;
  const nextPredictionFidelity: PredictionFidelityState | undefined = predictionReport
    ? {
        score:
          prevPred && prevPred.sampleCount > 0
            ? clamp(Math.round(prevPred.score * 0.65 + predictionReport.matchScore * 0.35), 0, 100)
            : predictionReport.matchScore,
        sampleCount: (prevPred?.sampleCount ?? 0) + 1,
        worstChars: predictionReport.worstChars,
        lastReport: predictionReport,
      }
    : prevPred;

  const interim = recomputeAdaptiveMetrics({
    glyphs: nextGlyphs,
    pairUnits: nextPairs,
    wordUnits: nextWords,
    formulaUnits: store.formulaUnits,
    styleDNA: refinedStyle,
    spacingMetrics: nextSpacing,
    referencePagesCount: store.referencePagesCount,
    taughtReferenceCharsCount: store.taughtReferenceCharsCount,
    lastDelta: null,
    dnaVault: store.dnaVault,
    predictionFidelity: nextPredictionFidelity,
  });

  const learnedChars = Array.from(learnedCharsSet);
  const didLearnAnything =
    learnedChars.length > 0 || learnedWords.length > 0 || learnedPairs.length > 0;
  const firstRejectionReason = tokenReports.find((r) => r.status === 'rejected')?.reason;

  const parts: string[] = [];
  if (learnedWords.length > 0) {
    parts.push(
      translateBilingual(`${learnedWords.length} מילים שלמות`, `${learnedWords.length} whole words`),
    );
  }
  if (learnedPairs.length > 0) {
    parts.push(
      translateBilingual(`${learnedPairs.length} זוגות חיבור`, `${learnedPairs.length} letter pairs`),
    );
  }
  if (learnedChars.length > 0) {
    parts.push(
      translateBilingual(`${learnedChars.length} תווים`, `${learnedChars.length} characters`),
    );
  }

  const deltaSummary: LearningDeltaSummary = {
    beforeKnowledge,
    afterKnowledge: interim.overallKnowledge,
    overallDelta: Math.max(0, interim.overallKnowledge - beforeKnowledge),
    items: deltaItems.slice(0, 6),
    learnedChars,
    learnedWords,
    learnedPairs,
    tokenReports,
    didLearnAnything,
    ...(predictionReport ? { predictionReport } : {}),
    headline: didLearnAnything
      ? translateBilingual(
          `למדתי! המנוע מכיר ${beforeKnowledge}% → ${interim.overallKnowledge}%${parts.length ? ` (${parts.join(' · ')})` : ''}`,
          `Learned! Engine knowledge ${beforeKnowledge}% → ${interim.overallKnowledge}%${parts.length ? ` (${parts.join(' · ')})` : ''}`,
        )
      : translateBilingual(
          `לא נלמדו תווים מהדוגמה הזו${firstRejectionReason ? ` — ${firstRejectionReason}` : ' — כתבו עם רווח ברור בין מילים ונסו שוב.'}`,
          `Nothing learned from this sample${firstRejectionReason ? ` — ${firstRejectionReason}` : ' — leave clear space between words and try again.'}`,
        ),
  };

  const finalStore = recomputeAdaptiveMetrics({
    ...interim,
    lastDelta: deltaSummary,
    dnaVault: store.dnaVault,
    predictionFidelity: nextPredictionFidelity,
  });
  saveDNAStore(finalStore);
  return finalStore;
}

/**
 * Removes the most recently learned variant for a single character (1-click undo after a sample).
 * If no user variants remain, resets the glyph back to unlearned default state.
 */
export function removeLatestVariantForChar(
  store: HandwritingDNAStore,
  char: string,
): HandwritingDNAStore {
  const existing = store.glyphs[char];
  if (!existing || !existing.isUserLearned) return store;

  const remaining = existing.variants.slice(1);
  const nextGlyphs: Record<string, GlyphDNA> = { ...store.glyphs };
  if (remaining.length === 0) {
    const fresh = createInitialDNAStore();
    if (fresh.glyphs[char]) {
      nextGlyphs[char] = fresh.glyphs[char];
    } else {
      delete nextGlyphs[char];
    }
  } else {
    const quality = inspectGlyphQuality(char, {
      ...existing,
      variants: remaining,
      isUserLearned: true,
    });
    const nextScore = clamp(Math.round(quality.score), 10, 98);
    nextGlyphs[char] = {
      ...existing,
      variants: remaining,
      score: nextScore,
      status: scoreToStatus(nextScore),
      isUserLearned: true,
    };
  }

  const nextStore = recomputeAdaptiveMetrics({
    ...store,
    glyphs: nextGlyphs,
    lastDelta: store.lastDelta
      ? {
          ...store.lastDelta,
          learnedChars: (store.lastDelta.learnedChars || []).filter((c) => c !== char),
        }
      : null,
    dnaVault: store.dnaVault,
  });
  saveDNAStore(nextStore);
  return nextStore;
}

function getTargetEmBoxForToken(token: string): {
  targetH: number;
  anchor: 'baseline' | 'top' | 'midline';
  anchorNewY: number;
} {
  const chars = Array.from(token);
  if (chars.length <= 1) {
    const spec = getTargetEmBoxForChar(chars[0]);
    return {
      targetH: spec.targetH,
      anchor: spec.anchor,
      anchorNewY:
        spec.anchor === 'top'
          ? CANONICAL_TOP_Y
          : spec.anchor === 'midline'
            ? CANONICAL_MIDLINE_Y
            : CANONICAL_BASELINE_Y,
    };
  }
  const hasAscender = chars.some((c) => ASCENDER_CHARS.has(c));
  const hasDescender = chars.some((c) => DESCENDER_CHARS.has(c));
  if (hasAscender && hasDescender) {
    return { targetH: 0.72, anchor: 'top', anchorNewY: 0.18 };
  }
  if (hasAscender) {
    return { targetH: 0.56, anchor: 'baseline', anchorNewY: CANONICAL_BASELINE_Y };
  }
  if (hasDescender) {
    return { targetH: 0.56, anchor: 'top', anchorNewY: CANONICAL_TOP_Y };
  }
  return { targetH: CANONICAL_X_HEIGHT_EM, anchor: 'baseline', anchorNewY: CANONICAL_BASELINE_Y };
}

function rescaleVariantForMigration(
  v: GlyphVariant,
  spec: { targetH: number; anchor: 'baseline' | 'top' | 'midline'; anchorNewY: number },
  maxAspect: number,
): GlyphVariant {
  if (!v.strokes || v.strokes.length === 0) return v;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const st of v.strokes) {
    for (const pt of st) {
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
  }
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return v;
  const curH = Math.max(0.06, maxY - minY);
  const scaleY = clamp(spec.targetH / curH, 0.45, 2.4);
  const anchorOldY =
    spec.anchor === 'top' ? minY : spec.anchor === 'midline' ? (minY + maxY) / 2 : maxY;

  const rescaledStrokes: NormalizedStroke[] = v.strokes.map((st) =>
    st.map((pt): NormalizedPoint => {
      const ny = clamp(spec.anchorNewY + (pt[1] - anchorOldY) * scaleY, 0.04, 0.96);
      return [pt[0], Number(ny.toFixed(3)), pt[2]];
    }),
  );
  const nextAspect = Number(clamp((v.aspectRatio || 0.5) * scaleY, 0.16, maxAspect).toFixed(3));
  return {
    ...v,
    strokes: rescaledStrokes,
    aspectRatio: nextAspect,
    baselineRatio: CANONICAL_BASELINE_Y,
  };
}

/**
 * Safe, idempotent migration (v3) that rescales existing user-learned glyph, pair, and word variants
 * to unified x-height (0.40 EM) and canonical baseline (0.74) by character class.
 * Automatically saves a single restore snapshot in `dnaVault` before making any changes.
 */
export function migrateGlyphVariantsToUnifiedXHeight(
  store: HandwritingDNAStore,
): HandwritingDNAStore {
  if ((store.version ?? 0) >= HANDWRITING_METRICS_VERSION) {
    return store;
  }

  const hasUserGlyphs = Object.values(store.glyphs).some(
    (g) => g.isUserLearned && g.variants.length > 0,
  );
  const hasPairs = Object.values(store.pairUnits || {}).some((p) => p.variants.length > 0);
  const hasWords = Object.values(store.wordUnits || {}).some((w) => w.variants.length > 0);

  if (!hasUserGlyphs && !hasPairs && !hasWords) {
    return {
      ...store,
      version: HANDWRITING_METRICS_VERSION,
      updatedAt: store.updatedAt || Date.now(),
    };
  }

  // Backup existing profile into dnaVault before rescaling
  const backedUp = saveSnapshotToVault(
    store,
    translateBilingual(
      'גיבוי אוטומטי לפני איחוד גדלי כתב היד (v3)',
      'Auto-backup before unified x-height migration (v3)',
    ),
  );

  const nextGlyphs: Record<string, GlyphDNA> = { ...backedUp.glyphs };
  for (const [ch, glyph] of Object.entries(backedUp.glyphs)) {
    if (!glyph.isUserLearned || glyph.variants.length === 0) continue;
    const spec = getTargetEmBoxForToken(ch);
    nextGlyphs[ch] = {
      ...glyph,
      variants: glyph.variants.map((v) => rescaleVariantForMigration(v, spec, 2.8)),
    };
  }

  const nextPairUnits: Record<string, PairUnitDNA> = { ...(backedUp.pairUnits || {}) };
  for (const [pairKey, unit] of Object.entries(nextPairUnits)) {
    if (!unit?.variants || unit.variants.length === 0) continue;
    const spec = getTargetEmBoxForToken(unit.pair || pairKey);
    nextPairUnits[pairKey] = {
      ...unit,
      variants: unit.variants.map((v) => rescaleVariantForMigration(v, spec, 8.5)),
    };
  }

  const nextWordUnits: Record<string, WordUnitDNA> = { ...(backedUp.wordUnits || {}) };
  for (const [wordKey, unit] of Object.entries(nextWordUnits)) {
    if (!unit?.variants || unit.variants.length === 0) continue;
    const spec = getTargetEmBoxForToken(unit.word || wordKey);
    nextWordUnits[wordKey] = {
      ...unit,
      variants: unit.variants.map((v) => rescaleVariantForMigration(v, spec, 8.5)),
    };
  }

  const migrated: HandwritingDNAStore = {
    ...recomputeAdaptiveMetrics({
      ...backedUp,
      glyphs: nextGlyphs,
      pairUnits: nextPairUnits,
      wordUnits: nextWordUnits,
      dnaVault: backedUp.dnaVault,
    }),
    version: HANDWRITING_METRICS_VERSION,
    updatedAt: Date.now(),
  };
  saveDNAStore(migrated);
  return migrated;
}

export function learnFromCapturedGlyphs(
  store: HandwritingDNAStore,
  targetChars: string[],
  capturedVariants: GlyphVariant[],
  rawStrokes: RawStroke[] = [],
): HandwritingDNAStore {
  const cleanTargets = targetChars.filter((c) => c.trim().length > 0);
  if (capturedVariants.length === 0 || cleanTargets.length === 0) return store;
  return learnWordOrLineSample(store, cleanTargets.join(' '), rawStrokes);
}

export function createPreviewVariantFromCluster(cluster: {
  strokes: RawStroke[];
  boxWidth: number;
  boxHeight: number;
}): GlyphVariant | null {
  return normalizeBoxStrokesToVariant(cluster.strokes, cluster.boxWidth, cluster.boxHeight, 'scan');
}

export interface ScanConfirmedItem {
  char: string;
  cluster?: { strokes: RawStroke[]; boxWidth: number; boxHeight: number };
}

export function learnFromScannedPage(
  store: HandwritingDNAStore,
  taughtChars: string[],
  scannedStyle?: Partial<StyleDNA>,
  transcriptWords: string[] = [],
  extractedClusters: Array<{ strokes: RawStroke[]; boxWidth: number; boxHeight: number }> = [],
  options?: {
    overwriteProtected?: boolean;
    confirmedPairs?: ScanConfirmedItem[];
  },
): HandwritingDNAStore {
  const nextGlyphs: Record<string, GlyphDNA> = { ...store.glyphs };
  const nextPairs: Record<string, PairUnitDNA> = { ...store.pairUnits };
  const beforeKnowledge = store.overallKnowledge;
  const items: LearningDeltaItem[] = [];
  const overwriteProtected = Boolean(options?.overwriteProtected);

  const pairsToLearn: ScanConfirmedItem[] = options?.confirmedPairs
    ? options.confirmedPairs.filter((p) => p.char.trim().length > 0)
    : Array.from(new Set(taughtChars))
        .filter((c) => c.trim().length > 0)
        .map((c, idx) => ({ char: c, cluster: extractedClusters[idx] }));

  for (const entry of pairsToLearn) {
    const ch = Array.from(entry.char.trim())[0] || '';
    if (!ch) continue;
    const scannedVariant = entry.cluster
      ? normalizeBoxStrokesToVariant(
          entry.cluster.strokes,
          entry.cluster.boxWidth,
          entry.cluster.boxHeight,
          'scan',
          undefined,
          ch,
        )
      : null;

    const existing = nextGlyphs[ch] || {
      char: ch,
      score: 0,
      status: 'חסרה' as MasteryLevel,
      variants: BASE_GLYPH_STROKES[ch]
        ? [{ strokes: BASE_GLYPH_STROKES[ch], aspectRatio: estimateBaseAspect(ch), source: 'scan', createdAt: Date.now() }]
        : [],
      isUserLearned: false,
    };

    const hasProtectedDrawing =
      existing.isUserLearned &&
      existing.variants.some(
        (v) => v.source === 'box' || v.source === 'line-glyph' || v.source === 'line-word',
      );

    // Protect precision-drawn glyphs from accidental overwrite by scan blobs
    // Never mark a character as user-learned without actual extracted ink (prevents built-in font from polluting DNA)
    if (!scannedVariant) {
      continue;
    }

    if (hasProtectedDrawing && !overwriteProtected) {
      if (existing.variants.length < 6) {
        nextGlyphs[ch] = {
          ...existing,
          variants: [...existing.variants, scannedVariant].slice(0, 6),
        };
      }
      continue;
    }

    const prevStatus = existing.status;
    const nextScore = clamp(Math.max(existing.score + 34, 80), 45, 92);
    const nextStatus = scoreToStatus(nextScore);
    const userVars = existing.isUserLearned ? existing.variants : [];
    const mergedVariants = [scannedVariant, ...userVars].slice(0, 6);

    nextGlyphs[ch] = {
      ...existing,
      score: nextScore,
      status: nextStatus,
      variants: mergedVariants,
      isUserLearned: true,
    };
    if (prevStatus !== nextStatus || !existing.isUserLearned) {
      items.push({ char: ch, from: prevStatus, to: nextStatus, delta: nextScore - existing.score });
    }
  }
  const uniqueChars = Array.from(
    new Set(
      pairsToLearn
        .filter((p) => Boolean(p.cluster && p.cluster.strokes.length > 0))
        .map((p) => Array.from(p.char.trim())[0])
        .filter(Boolean),
    ),
  );

  // Harvest authentic adjacent letter pairs (`pairUnits`) from scanned clusters matching transcriptWords
  const nextWordUnits: Record<string, WordUnitDNA> = { ...store.wordUnits };
  if (transcriptWords.length > 0 && pairsToLearn.length >= 2) {
    const cleanWords = transcriptWords.map((w) => normalizeWordToken(w)).filter((w) => w.length >= 2);
    const validPairsSet = new Set<string>();
    for (const w of cleanWords) {
      const chars = Array.from(w);
      for (let k = 0; k + 1 < chars.length; k++) {
        const pKey = chars[k] + chars[k + 1];
        if (PAIR_ELIGIBLE_REGEX.test(pKey)) validPairsSet.add(pKey);
      }
    }
    for (let idx = 0; idx + 1 < pairsToLearn.length; idx++) {
      const a = pairsToLearn[idx];
      const b = pairsToLearn[idx + 1];
      if (!a.cluster || !b.cluster) continue;
      const chA = Array.from(a.char.trim())[0];
      const chB = Array.from(b.char.trim())[0];
      if (!chA || !chB) continue;
      const candidateKey = chA + chB;
      if (!validPairsSet.has(candidateKey)) continue;

      const cA = a.cluster as {
        strokes: RawStroke[];
        boxWidth: number;
        boxHeight: number;
        minX?: number;
        maxX?: number;
        minY?: number;
        maxY?: number;
      };
      const cB = b.cluster as {
        strokes: RawStroke[];
        boxWidth: number;
        boxHeight: number;
        minX?: number;
        maxX?: number;
        minY?: number;
        maxY?: number;
      };

      if (typeof cA.minY === 'number' && typeof cB.minY === 'number') {
        const maxBoxH = Math.max(cA.boxHeight, cB.boxHeight, 14);
        if (Math.abs(cA.minY - cB.minY) > maxBoxH * 0.85) continue;
      }

      const vA = normalizeBoxStrokesToVariant(cA.strokes, cA.boxWidth, cA.boxHeight, 'scan', undefined, chA);
      const vB = normalizeBoxStrokesToVariant(cB.strokes, cB.boxWidth, cB.boxHeight, 'scan', undefined, chB);
      if (!vA || !vB) continue;

      const isRtlPair = /[\u0590-\u05FF]/.test(chA);
      const leftVar = isRtlPair ? vB : vA;
      const rightVar = isRtlPair ? vA : vB;

      const combinedStrokes: NormalizedStroke[] = [
        ...leftVar.strokes.map((st) =>
          st.map(([nx, ny, p]): NormalizedPoint => [
            Number(clamp(0.04 + nx * 0.43, 0.02, 0.98).toFixed(3)),
            ny,
            p,
          ]),
        ),
        ...rightVar.strokes.map((st) =>
          st.map(([nx, ny, p]): NormalizedPoint => [
            Number(clamp(0.53 + nx * 0.43, 0.02, 0.98).toFixed(3)),
            ny,
            p,
          ]),
        ),
      ];

      if (combinedStrokes.length > 0) {
        const pairAspect = Number(
          clamp((leftVar.aspectRatio || 0.55) + (rightVar.aspectRatio || 0.55) + 0.08, 0.65, 2.5).toFixed(3),
        );
        const pairVariant: GlyphVariant = {
          strokes: combinedStrokes,
          aspectRatio: pairAspect,
          baselineRatio: CANONICAL_BASELINE_Y,
          source: 'scan',
          createdAt: Date.now(),
        };
        const prevEntry = nextPairs[candidateKey];
        nextPairs[candidateKey] = {
          pair: candidateKey,
          score: Math.min(95, (prevEntry?.score || 76) + 4),
          variants: [pairVariant, ...(prevEntry?.variants || [])].slice(0, 4),
          createdAt: prevEntry?.createdAt || Date.now(),
        };
      }
    }
  }

  const nextStyle: StyleDNA = {
    ...store.styleDNA,
    slantDeg: typeof scannedStyle?.slantDeg === 'number' ? scannedStyle.slantDeg : store.styleDNA.slantDeg,
    strokeWeight:
      typeof scannedStyle?.strokeWeight === 'number' ? scannedStyle.strokeWeight : store.styleDNA.strokeWeight,
    widthScale:
      typeof scannedStyle?.widthScale === 'number' ? scannedStyle.widthScale : store.styleDNA.widthScale,
    baselineJitter: store.styleDNA.baselineJitter,
    cornerSharpness: store.styleDNA.cornerSharpness ?? 0.75,
  };

  const nextRefPages = uniqueChars.length > 0 ? store.referencePagesCount + 1 : store.referencePagesCount;
  const nextRefChars = store.taughtReferenceCharsCount + uniqueChars.length;

  const interim = recomputeAdaptiveMetrics({
    glyphs: nextGlyphs,
    pairUnits: nextPairs,
    wordUnits: nextWordUnits,
    formulaUnits: store.formulaUnits,
    styleDNA: nextStyle,
    spacingMetrics: store.spacingMetrics,
    referencePagesCount: nextRefPages,
    taughtReferenceCharsCount: nextRefChars,
    lastDelta: null,
    dnaVault: store.dnaVault,
  });

  const summary: LearningDeltaSummary = {
    beforeKnowledge,
    afterKnowledge: interim.overallKnowledge,
    overallDelta: Math.max(0, interim.overallKnowledge - beforeKnowledge),
    items: items.slice(0, 6),
    headline: translateBilingual(
      `דף ההתייחסות נסרק! המנוע מכיר ${beforeKnowledge}% → ${interim.overallKnowledge}% (${uniqueChars.length} תווים)`,
      `Reference page scanned! Engine knowledge ${beforeKnowledge}% → ${interim.overallKnowledge}% (${uniqueChars.length} characters)`,
    ),
  };

  const finalStore = recomputeAdaptiveMetrics({
    ...interim,
    formulaUnits: store.formulaUnits,
    lastDelta: summary,
    dnaVault: store.dnaVault,
  });
  saveDNAStore(finalStore);
  return finalStore;
}

/**
 * Ported from `model.js` (`createDnaSnapshot`, `pushDnaSnapshot`):
 * Saves up to 8 versioned handwriting snapshots in the local DNA Vault.
 */
export function saveSnapshotToVault(
  store: HandwritingDNAStore,
  reason = translateBilingual('שמירה ידנית', 'Manual backup'),
): HandwritingDNAStore {
  const snapshot: DnaVaultSnapshot = {
    id: `dna-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    reason,
    overallKnowledge: store.overallKnowledge,
    fidelityScore: store.fidelityScore,
    learnedCount: store.learnedCount,
    wordCount: store.wordCount,
    pairCount: store.pairCoverage.distinct,
    synthesisModeLabel: store.synthesisModeLabel,
    glyphs: JSON.parse(JSON.stringify(store.glyphs)),
    pairUnits: JSON.parse(JSON.stringify(store.pairUnits)),
    wordUnits: JSON.parse(JSON.stringify(store.wordUnits)),
    styleDNA: { ...store.styleDNA },
    spacingMetrics: { ...store.spacingMetrics },
  };

  const nextVault = [snapshot, ...store.dnaVault].slice(0, 8);
  const nextStore = { ...store, dnaVault: nextVault };
  saveDNAStore(nextStore);
  return nextStore;
}

export function restoreSnapshotFromVault(
  store: HandwritingDNAStore,
  snapshotId: string,
): HandwritingDNAStore {
  const snap = store.dnaVault.find((s) => s.id === snapshotId);
  if (!snap) return store;

  const lang = getCurrentLanguage();
  const timeStr = new Date(snap.createdAt).toLocaleTimeString(lang === 'en' ? 'en-US' : 'he-IL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const restored = recomputeAdaptiveMetrics({
    glyphs: JSON.parse(JSON.stringify(snap.glyphs)),
    pairUnits: JSON.parse(JSON.stringify(snap.pairUnits)),
    wordUnits: JSON.parse(JSON.stringify(snap.wordUnits)),
    formulaUnits: store.formulaUnits,
    styleDNA: { ...snap.styleDNA },
    spacingMetrics: { ...snap.spacingMetrics },
    referencePagesCount: store.referencePagesCount,
    taughtReferenceCharsCount: store.taughtReferenceCharsCount,
    lastDelta: {
      beforeKnowledge: store.overallKnowledge,
      afterKnowledge: snap.overallKnowledge,
      overallDelta: snap.overallKnowledge - store.overallKnowledge,
      items: [],
      headline: translateBilingual(
        `שוחזרה גרסת DNA מ-${timeStr}`,
        `Restored DNA snapshot from ${timeStr}`,
        lang,
      ),
    },
    dnaVault: store.dnaVault,
  });

  saveDNAStore(restored);
  return restored;
}

export function exportDNAStoreToJson(store: HandwritingDNAStore): string {
  return JSON.stringify(
    {
      schema: 'ketavli-dna-v4',
      exportedAt: new Date().toISOString(),
      overallKnowledge: store.overallKnowledge,
      fidelityScore: store.fidelityScore,
      synthesisModeLabel: store.synthesisModeLabel,
      glyphs: store.glyphs,
      pairUnits: store.pairUnits,
      wordUnits: store.wordUnits,
      formulaUnits: store.formulaUnits || {},
      styleDNA: store.styleDNA,
      spacingMetrics: store.spacingMetrics,
      referencePagesCount: store.referencePagesCount,
      taughtReferenceCharsCount: store.taughtReferenceCharsCount,
      dnaVault: store.dnaVault,
      version: store.version ?? HANDWRITING_METRICS_VERSION,
    },
    null,
    2,
  );
}

export function importDNAStoreFromJson(rawJson: string): HandwritingDNAStore | null {
  try {
    const parsed = JSON.parse(rawJson) as Partial<HandwritingDNAStore>;
    if (!parsed || !parsed.glyphs) return null;
    const fresh = createInitialDNAStore();
    const mergedGlyphs: Record<string, GlyphDNA> = { ...fresh.glyphs };
    for (const [ch, g] of Object.entries(parsed.glyphs)) {
      if (g && Array.isArray(g.variants)) {
        mergedGlyphs[ch] = g;
      }
    }
    const hydrated = recomputeAdaptiveMetrics({
      glyphs: mergedGlyphs,
      pairUnits: parsed.pairUnits || {},
      wordUnits: parsed.wordUnits || {},
      formulaUnits: parsed.formulaUnits || {},
      styleDNA: parsed.styleDNA ? { ...DEFAULT_STYLE_DNA, ...parsed.styleDNA } : { ...DEFAULT_STYLE_DNA },
      spacingMetrics: parsed.spacingMetrics
        ? { ...DEFAULT_SPACING_METRICS, ...parsed.spacingMetrics }
        : { ...DEFAULT_SPACING_METRICS },
      referencePagesCount: Number(parsed.referencePagesCount || 0),
      taughtReferenceCharsCount: Number(parsed.taughtReferenceCharsCount || 0),
      lastDelta: {
        beforeKnowledge: 0,
        afterKnowledge: Number(parsed.overallKnowledge || 0),
        overallDelta: Number(parsed.overallKnowledge || 0),
        items: [],
        headline: translateBilingual(
          'פרופיל ה-DNA יובא בהצלחה והוחל על כל המחברות!',
          'DNA profile imported successfully and applied to all notebooks!',
        ),
      },
      dnaVault: Array.isArray(parsed.dnaVault) ? parsed.dnaVault.slice(0, 8) : [],
    });
    const parsedVersion = typeof parsed.version === 'number' ? parsed.version : 1;
    const next =
      parsedVersion < HANDWRITING_METRICS_VERSION
        ? migrateGlyphVariantsToUnifiedXHeight({ ...hydrated, version: parsedVersion })
        : hydrated;
    saveDNAStore(next);
    return next;
  } catch {
    return null;
  }
}

export function updateStyleAndSpacingTuning(
  store: HandwritingDNAStore,
  tuning: {
    letterSpacing?: number;
    wordSpacing?: number;
    baselineJitter?: number;
    slantDeg?: number;
    strokeWeight?: number;
    writingRegister?: WritingRegister;
    includedCategories?: Partial<Record<HandwritingCategory, boolean>>;
    enableShapeMorphing?: boolean;
    enableMomentumTails?: boolean;
    lockPassiveLearning?: boolean;
  },
): HandwritingDNAStore {
  const nextStyle: StyleDNA = {
    ...store.styleDNA,
    baselineJitter:
      typeof tuning.baselineJitter === 'number'
        ? clamp(Number(tuning.baselineJitter.toFixed(2)), 0.1, 1.4)
        : store.styleDNA.baselineJitter,
    slantDeg:
      typeof tuning.slantDeg === 'number'
        ? clamp(Number(tuning.slantDeg.toFixed(1)), -8, 8)
        : store.styleDNA.slantDeg,
    strokeWeight:
      typeof tuning.strokeWeight === 'number'
        ? clamp(Number(tuning.strokeWeight.toFixed(2)), 0.72, 1.55)
        : store.styleDNA.strokeWeight,
    ...(tuning.writingRegister ? { writingRegister: tuning.writingRegister } : {}),
    ...(tuning.includedCategories
      ? {
          includedCategories: {
            hebrew: true,
            english: true,
            numbers: true,
            formulas: true,
            ...store.styleDNA.includedCategories,
            ...tuning.includedCategories,
          },
        }
      : {}),
    ...(typeof tuning.enableShapeMorphing === 'boolean'
      ? { enableShapeMorphing: tuning.enableShapeMorphing }
      : {}),
    ...(typeof tuning.enableMomentumTails === 'boolean'
      ? { enableMomentumTails: tuning.enableMomentumTails }
      : {}),
    ...(typeof tuning.lockPassiveLearning === 'boolean'
      ? { lockPassiveLearning: tuning.lockPassiveLearning }
      : {}),
  };

  const hasSpacingTune =
    typeof tuning.letterSpacing === 'number' || typeof tuning.wordSpacing === 'number';

  const nextSpacing: SpacingMetrics = {
    ...store.spacingMetrics,
    letterSpacing:
      typeof tuning.letterSpacing === 'number'
        ? clamp(Number(tuning.letterSpacing.toFixed(1)), 0.8, 8)
        : store.spacingMetrics.letterSpacing,
    wordSpacing:
      typeof tuning.wordSpacing === 'number'
        ? clamp(Math.round(tuning.wordSpacing), 12, 46)
        : store.spacingMetrics.wordSpacing,
    confidence: hasSpacingTune
      ? Math.max(store.spacingMetrics.confidence, 85)
      : store.spacingMetrics.confidence,
  };

  const next: HandwritingDNAStore = {
    ...store,
    styleDNA: nextStyle,
    spacingMetrics: nextSpacing,
    updatedAt: Date.now(),
  };
  saveDNAStore(next);
  return next;
}

/**
 * Splits a single-letter variation pad horizontally when the user draws 2–4 distinct
 * shapes side by side, learning each shape as a natural `GlyphVariant` in one action.
 */
export function learnMultipleVariantsInBox(
  store: HandwritingDNAStore,
  char: string,
  rawStrokes: RawStroke[],
  boxWidth = 180,
  boxHeight = 96,
  geometry?: CaptureGeometry,
): HandwritingDNAStore {
  if (!char || rawStrokes.length === 0) return store;
  const splitThreshold = Math.max(14, Math.round(boxWidth * 0.085));
  const clusters = clusterStrokesHorizontally(rawStrokes, 'rtl', splitThreshold);

  if (clusters.length <= 1) {
    return learnBoxedGlyphs(store, [
      { char, strokes: rawStrokes, boxWidth, boxHeight, ...(geometry ? { geometry } : {}) },
    ]);
  }

  let updated = store;
  for (const cl of clusters.slice(0, 4)) {
    const clusterW = Math.max(40, cl.maxX - cl.minX + 16);
    const shifted = cl.strokes.map((s) =>
      s.map((pt) => ({
        ...pt,
        x: pt.x - cl.minX + 8,
      })),
    );
    updated = learnBoxedGlyphs(updated, [
      { char, strokes: shifted, boxWidth: clusterW, boxHeight, ...(geometry ? { geometry } : {}) },
    ]);
  }
  return updated;
}

/**
 * Deletes a single captured variant for `char` without resetting the entire letter.
 * If all user variants are removed, restores default unlearned glyph fallback cleanly.
 */
export function removeGlyphVariant(
  store: HandwritingDNAStore,
  char: string,
  variantIndex: number,
): HandwritingDNAStore {
  const existing = store.glyphs[char];
  if (!existing || !existing.isUserLearned || existing.variants.length === 0) return store;

  const remaining = existing.variants.filter((_, idx) => idx !== variantIndex);
  const nextGlyphs: Record<string, GlyphDNA> = { ...store.glyphs };

  if (remaining.length === 0) {
    const base = BASE_GLYPH_STROKES[char] || [];
    nextGlyphs[char] = {
      char,
      score: 0,
      status: 'חסרה',
      variants: base.length ? [{ strokes: base, aspectRatio: estimateBaseAspect(char), createdAt: 0 }] : [],
      isUserLearned: false,
    };
  } else {
    const q = inspectGlyphQuality(char, { ...existing, variants: remaining, isUserLearned: true });
    const nextScore = clamp(q.score, 40, 99);
    nextGlyphs[char] = {
      char,
      score: nextScore,
      status: scoreToStatus(nextScore),
      variants: remaining,
      isUserLearned: true,
    };
  }

  const next = recomputeAdaptiveMetrics({
    glyphs: nextGlyphs,
    pairUnits: store.pairUnits,
    wordUnits: store.wordUnits,
    formulaUnits: store.formulaUnits,
    styleDNA: store.styleDNA,
    spacingMetrics: store.spacingMetrics,
    referencePagesCount: store.referencePagesCount,
    taughtReferenceCharsCount: store.taughtReferenceCharsCount,
    lastDelta: {
      beforeKnowledge: store.overallKnowledge,
      afterKnowledge: store.overallKnowledge,
      overallDelta: 0,
      items: [],
      headline: translateBilingual(
        `הוסרה וריאציה אחת מהאות «${char}»`,
        `Removed one variant of character "${char}"`,
      ),
    },
    dnaVault: store.dnaVault,
  });
  saveDNAStore(next);
  return next;
}

/**
 * Normalizes a mathematical formula string into a canonical vault lookup key
 * (collapses whitespace around operators/slashes so "3 / 7" and "3/7" match).
 */
export function normalizeFormulaKey(formula: string): string {
  return formula
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*([=+\-*/^_(),])\s*/g, '$1');
}

function getStrokeBBox(stroke: RawStroke) {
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
    minX,
    maxX,
    minY,
    maxY,
    w: Math.max(0, maxX - minX),
    h: Math.max(0, maxY - minY),
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

/**
 * 2D Spatial Formula Learner & Personal Formula Vault:
 * - Detects 2D stacked fractions (e.g. "3 / 7", "(a+b)/c") by locating the horizontal fraction bar
 *   and spatially separating numerator strokes (above bar) and denominator strokes (below bar)
 *   so 1D horizontal slicing never merges them together.
 * - Learns constituent symbols into `glyphs` AND saves the full 2D formula into `formulaUnits`.
 */
export function learn2DCompositeFormulaSample(
  store: HandwritingDNAStore,
  formulaText: string,
  rawStrokes: RawStroke[],
  canvasWidth = 420,
  canvasHeight = 150,
): HandwritingDNAStore {
  const cleanFormula = formulaText.trim();
  const validStrokes = rawStrokes.filter((s) => s.length >= 2);
  if (!cleanFormula || validStrokes.length === 0) return store;

  let workingStore = store;

  // 1. Check if this is a 2D fraction (e.g. "3 / 7" or "a/b")
  const slashIdx = cleanFormula.indexOf('/');
  const isSimpleFraction =
    slashIdx > 0 &&
    slashIdx < cleanFormula.length - 1 &&
    !cleanFormula.includes('://') &&
    cleanFormula.indexOf('/', slashIdx + 1) === -1;

  if (isSimpleFraction && validStrokes.length >= 3) {
    const numText = cleanFormula.slice(0, slashIdx).trim().replace(/^\((.+)\)$/, '$1');
    const denText = cleanFormula.slice(slashIdx + 1).trim().replace(/^\((.+)\)$/, '$1');
    const boxes = validStrokes.map((s) => getStrokeBBox(s));

    // Find the best horizontal bar candidate: wide (w > h * 2.2) with strokes both above & below it
    let barIdx = -1;
    let bestBarScore = -1;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.w < 16 || b.w < b.h * 2.0) continue;
      let aboveCount = 0;
      let belowCount = 0;
      for (let j = 0; j < boxes.length; j++) {
        if (j === i) continue;
        if (boxes[j].cy < b.cy - 4) aboveCount++;
        else if (boxes[j].cy > b.cy + 4) belowCount++;
      }
      if (aboveCount > 0 && belowCount > 0) {
        const score = b.w * (1 + Math.min(aboveCount, belowCount));
        if (score > bestBarScore) {
          bestBarScore = score;
          barIdx = i;
        }
      }
    }

    if (barIdx >= 0) {
      const barBox = boxes[barIdx];
      const barY = barBox.cy;
      const numStrokes = validStrokes.filter((_, idx) => idx !== barIdx && boxes[idx].cy < barY);
      const denStrokes = validStrokes.filter((_, idx) => idx !== barIdx && boxes[idx].cy > barY);
      if (numText && numStrokes.length > 0) {
        workingStore = learnWordOrLineSample(workingStore, numText, numStrokes, canvasHeight);
      }
      if (denText && denStrokes.length > 0) {
        workingStore = learnWordOrLineSample(workingStore, denText, denStrokes, canvasHeight);
      }
      // Measure personal fraction bar overhang ratio
      const contentBoxes = boxes.filter((_, idx) => idx !== barIdx);
      if (contentBoxes.length > 0) {
        const minContentX = Math.min(...contentBoxes.map((b) => b.minX));
        const maxContentX = Math.max(...contentBoxes.map((b) => b.maxX));
        const contentW = Math.max(12, maxContentX - minContentX);
        const overhang = clamp((barBox.w - contentW) / (2 * contentW), 0.04, 0.24);
        workingStore = {
          ...workingStore,
          styleDNA: {
            ...workingStore.styleDNA,
            mathStyleDNA: {
              ...workingStore.styleDNA.mathStyleDNA,
              fracBarOverhangRatio: Number(overhang.toFixed(3)),
            },
          },
        };
      }
    } else {
      workingStore = learnWordOrLineSample(workingStore, cleanFormula, validStrokes, canvasHeight);
    }
  } else if ((cleanFormula.includes('^') || /[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(cleanFormula) || cleanFormula.includes('_') || /[₀₁₂₃₄₅₆₇₈₉]/.test(cleanFormula)) && validStrokes.length >= 2) {
    // 1b. Superscript / Subscript 2D spatial separation & mathStyleDNA measurement
    const boxes = validStrokes.map((s) => getStrokeBBox(s));
    const sortedByX = boxes.map((b, idx) => ({ b, idx })).sort((a, b) => a.b.minX - b.b.minX);
    const hasSup = cleanFormula.includes('^') || /[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(cleanFormula);
    const baseEntry = sortedByX[0];
    const scriptEntry = sortedByX[sortedByX.length - 1];
    if (baseEntry && scriptEntry && baseEntry.idx !== scriptEntry.idx && baseEntry.b.h >= 12) {
      const ratio = clamp(scriptEntry.b.h / Math.max(12, baseEntry.b.h), 0.5, 0.78);
      const prevMath = workingStore.styleDNA.mathStyleDNA || {};
      const nextMath: MathStyleDNA = hasSup
        ? {
            ...prevMath,
            supScale: Number(ratio.toFixed(3)),
            supRaiseEm: Number(clamp((baseEntry.b.cy - scriptEntry.b.cy) / Math.max(16, baseEntry.b.h) * 0.45, 0.28, 0.52).toFixed(3)),
          }
        : {
            ...prevMath,
            subScale: Number(ratio.toFixed(3)),
            subDropEm: Number(clamp((scriptEntry.b.cy - baseEntry.b.cy) / Math.max(16, baseEntry.b.h) * 0.35, 0.14, 0.34).toFixed(3)),
          };
      workingStore = {
        ...workingStore,
        styleDNA: {
          ...workingStore.styleDNA,
          mathStyleDNA: nextMath,
        },
      };
      // Learn clean base and script tokens separately without '^' / '_'
      const normalized = cleanFormula
        .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (m) => `^${'⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(m)}`)
        .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (m) => `_${'₀₁₂₃₄₅₆₇₈₉'.indexOf(m)}`);
      const markerIdx = normalized.search(/[\^_]/);
      if (markerIdx > 0) {
        const baseTxt = normalized.slice(0, markerIdx).replace(/[()]/g, '').trim();
        const scrTxt = normalized.slice(markerIdx + 1).replace(/[(){}]/g, '').trim();
        const splitX = (baseEntry.b.maxX + scriptEntry.b.minX) * 0.5;
        const leftStrokes = validStrokes.filter((_, idx) => boxes[idx].cx <= splitX);
        const rightStrokes = validStrokes.filter((_, idx) => boxes[idx].cx > splitX);
        if (baseTxt && leftStrokes.length > 0) {
          workingStore = learnWordOrLineSample(workingStore, baseTxt, leftStrokes, canvasHeight);
        }
        if (scrTxt && rightStrokes.length > 0) {
          workingStore = learnWordOrLineSample(workingStore, scrTxt, rightStrokes, canvasHeight);
        }
      }
    } else {
      workingStore = learnWordOrLineSample(workingStore, cleanFormula, validStrokes, canvasHeight);
    }
  } else if ((cleanFormula.startsWith('√') || cleanFormula.startsWith('sqrt(')) && validStrokes.length >= 2) {
    // 1c. Radical √x: learn leftmost/widest roof stroke as '√' and inner strokes as radicand
    const boxes = validStrokes.map((s) => getStrokeBBox(s));
    let radIdx = 0;
    let minLeft = Infinity;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].minX < minLeft) {
        minLeft = boxes[i].minX;
        radIdx = i;
      }
    }
    workingStore = learnBoxedGlyphs(workingStore, [
      { char: '√', strokes: [validStrokes[radIdx]], boxWidth: canvasWidth, boxHeight: canvasHeight },
    ]);
    const innerTxt = cleanFormula.replace(/^√|^sqrt/, '').replace(/^\((.+)\)$/, '$1').trim();
    const innerStrokes = validStrokes.filter((_, idx) => idx !== radIdx);
    if (innerTxt && innerStrokes.length > 0) {
      workingStore = learnWordOrLineSample(workingStore, innerTxt, innerStrokes, canvasHeight);
    }
  } else {
    workingStore = learnWordOrLineSample(workingStore, cleanFormula, validStrokes, canvasHeight);
  }

  // 2. Save full 2D handwritten formula into the user's Formula Vault (`formulaUnits`)
  const fullVariant = normalizeBoxStrokesToVariant(validStrokes, canvasWidth, canvasHeight, 'line-word');
  if (!fullVariant) return workingStore;

  const key = normalizeFormulaKey(cleanFormula);
  const prevUnits = workingStore.formulaUnits || {};
  const existing = prevUnits[key];
  const nextVariants = [fullVariant, ...(existing?.variants || [])].slice(0, 4);
  const nextFormulaUnits: Record<string, SavedHandwrittenFormula> = {
    ...prevUnits,
    [key]: {
      key,
      label: cleanFormula,
      variants: nextVariants,
      createdAt: Date.now(),
    },
  };

  const next = recomputeAdaptiveMetrics({
    glyphs: workingStore.glyphs,
    pairUnits: workingStore.pairUnits,
    wordUnits: workingStore.wordUnits,
    formulaUnits: nextFormulaUnits,
    styleDNA: workingStore.styleDNA,
    spacingMetrics: workingStore.spacingMetrics,
    referencePagesCount: workingStore.referencePagesCount,
    taughtReferenceCharsCount: workingStore.taughtReferenceCharsCount,
    lastDelta: {
      beforeKnowledge: store.overallKnowledge,
      afterKnowledge: workingStore.overallKnowledge,
      overallDelta: workingStore.overallKnowledge - store.overallKnowledge,
      items: workingStore.lastDelta?.items || [],
      didLearnAnything: true,
      headline: translateBilingual(
        `הנוסחה «${cleanFormula}» נשמרה בכספת הנוסחאות האישיות`,
        `Formula "${cleanFormula}" saved to your Personal Formula Vault`,
      ),
    },
    dnaVault: workingStore.dnaVault,
    predictionFidelity: workingStore.predictionFidelity,
    blindTestStats: workingStore.blindTestStats,
  });
  saveDNAStore(next);
  return next;
}

/**
 * Unlabeled Passive Biomechanics Harvester ("Shadow DNA"):
 * Gently refines the user's slant angle, pressure stroke weight, and corner sharpness from
 * everyday freehand notebook/practice strokes even when text OCR has not run yet.
 * Honors `styleDNA.lockPassiveLearning` so users who lock their handwriting remain untouched.
 */
export function harvestPassiveBiomechanics(
  store: HandwritingDNAStore,
  rawStrokes: RawStroke[],
): HandwritingDNAStore {
  if (store.styleDNA?.lockPassiveLearning) return store;
  const clean = rawStrokes.filter((s) => s.length >= 4);
  if (clean.length < 4) return store;

  // Trigger passive pen pressure calibration side-effect via summarizeStrokeDynamics
  summarizeStrokeDynamics(clean);
  const measured = measureStyleFromStrokes(clean, store.styleDNA);

  // Conservative exponential moving average (12% weight) so stray doodles never jerk style
  const blend = 0.12;
  const nextStyle: StyleDNA = {
    ...store.styleDNA,
    slantDeg: Number((store.styleDNA.slantDeg * (1 - blend) + measured.slantDeg * blend).toFixed(2)),
    strokeWeight: Number((store.styleDNA.strokeWeight * (1 - blend) + measured.strokeWeight * blend).toFixed(2)),
    cornerSharpness:
      typeof measured.cornerSharpness === 'number'
        ? Number(((store.styleDNA.cornerSharpness ?? 0.75) * (1 - blend) + measured.cornerSharpness * blend).toFixed(2))
        : store.styleDNA.cornerSharpness,
  };

  const next: HandwritingDNAStore = {
    ...store,
    styleDNA: nextStyle,
    updatedAt: Date.now(),
  };
  saveDNAStore(next);
  return next;
}

/**
 * Pure read-only Leave-One-Out (LOO) Holdout helper for authentic user handwriting evaluation:
 * Returns a shallow clone of `store` where variant `holdoutVariantIdx` of `char` is removed
 * so recognition can be evaluated on that held-out authentic user variant without data leakage
 * and without mutating any stored generation data.
 */
export function buildLeaveOneOutDNAStore(
  store: HandwritingDNAStore,
  char: string,
  holdoutVariantIdx: number,
): { heldOutVariant: GlyphVariant | null; trainStore: HandwritingDNAStore } {
  const dna = store.glyphs[char];
  if (!dna || !dna.variants[holdoutVariantIdx] || dna.variants.length < 2) {
    return { heldOutVariant: null, trainStore: store };
  }
  const heldOutVariant = dna.variants[holdoutVariantIdx];
  const remainingVariants = dna.variants.filter((_, idx) => idx !== holdoutVariantIdx);
  const trainStore: HandwritingDNAStore = {
    ...store,
    glyphs: {
      ...store.glyphs,
      [char]: {
        ...dna,
        variants: remainingVariants,
      },
    },
  };
  return { heldOutVariant, trainStore };
}

/**
 * Converts a stored GlyphVariant back into raw canvas strokes at `(offsetX, offsetY)`
 * for authentic holdout recognition testing (read-only).
 */
export function variantToRawCanvasStrokes(
  variant: GlyphVariant,
  offsetX = 120,
  offsetY = 45,
  boxW = 38,
  boxH = 140,
): RawStroke[] {
  return variant.strokes.map((st) =>
    st.map(([nx, ny, p]) => ({
      x: offsetX + nx * boxW,
      y: offsetY + ny * boxH,
      p: typeof p === 'number' ? p : 0.75,
    })),
  );
}

/**
 * Picks a blind A/B test trial from words the user actually wrote (`wordUnits`) whose
 * constituent characters are also learned in `glyphs`, so the user can compare their
 * authentic word ink against character-by-character synthesis.
 */
export function pickBlindTestTrial(
  store: HandwritingDNAStore,
  seed = Date.now(),
): BlindTestTrial | null {
  const candidates = Object.values(store.wordUnits || {}).filter((wu) => {
    if (!wu || !wu.variants || wu.variants.length === 0) return false;
    const chars = Array.from(wu.word || '').filter((c) => !/\s/.test(c));
    if (chars.length < 2) return false;
    return chars.every((ch) => store.glyphs[ch]?.isUserLearned && store.glyphs[ch].variants.length > 0);
  });
  if (candidates.length === 0) return null;

  const idx = Math.abs(Math.floor(seed)) % candidates.length;
  const chosen = candidates[idx];
  const realVariant = selectBestGlyphVariant(chosen.variants, idx);
  const realOnSide: 'A' | 'B' = Math.abs(Math.floor(seed * 7 + idx)) % 2 === 0 ? 'A' : 'B';

  return {
    word: chosen.word,
    chars: Array.from(chosen.word),
    realVariant,
    realOnSide,
  };
}

/**
 * Records the outcome of a blind A/B test trial ("מבחן עיוור").
 * Updates human-eye fool rate (`blindTestStats.foolRatePct`), and when the user spots
 * the synthesis and taps a telltale character, lowers its score slightly and queues it
 * at the front of `recommendedStep` for immediate re-learning.
 */
export function recordBlindTestResult(
  store: HandwritingDNAStore,
  result: {
    word: string;
    fooledUser: boolean;
    telltaleChar?: string;
  },
): HandwritingDNAStore {
  const prev = store.blindTestStats ?? {
    totalTrials: 0,
    fooledCount: 0,
    foolRatePct: 0,
    flaggedChars: [],
  };
  const totalTrials = prev.totalTrials + 1;
  const fooledCount = prev.fooledCount + (result.fooledUser ? 1 : 0);
  const foolRatePct = Math.round((fooledCount / totalTrials) * 100);

  const nextGlyphs = { ...store.glyphs };
  let flaggedChars = [...prev.flaggedChars];

  if (!result.fooledUser && result.telltaleChar) {
    const ch = result.telltaleChar;
    flaggedChars = [ch, ...flaggedChars.filter((c) => c !== ch)].slice(0, 8);
    const existing = nextGlyphs[ch];
    if (existing && existing.isUserLearned) {
      const loweredScore = clamp(existing.score - 14, 20, 72);
      nextGlyphs[ch] = {
        ...existing,
        score: loweredScore,
        status: scoreToStatus(loweredScore),
      };
    }
  }

  const nextStats: BlindTestStats = {
    totalTrials,
    fooledCount,
    foolRatePct,
    flaggedChars,
  };

  const nextStore = recomputeAdaptiveMetrics({
    ...store,
    glyphs: nextGlyphs,
    blindTestStats: nextStats,
    dnaVault: store.dnaVault,
  });
  saveDNAStore(nextStore);
  return nextStore;
}




