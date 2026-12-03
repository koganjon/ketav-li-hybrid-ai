import type { ConvertedDocContent } from '../types';
import { normalizeFormulaKey, type HandwritingDNAStore } from './handwritingDNA';

export type MissingCategory =
  | 'hebrew'
  | 'english'
  | 'digits'
  | 'math_symbol'
  | 'math_template';

export interface MissingCharItem {
  char: string;
  count: number;
  category: Exclude<MissingCategory, 'math_template'>;
}

export interface MissingMathTemplateItem {
  id: 'fraction' | 'superscript' | 'subscript' | 'sqrt' | 'summation' | 'integral';
  labelHe: string;
  labelEn: string;
  samplePrompt: string;
  occurrences: number;
}

export interface SmartWordPrompt {
  text: string;
  lang: 'he' | 'en' | 'math';
  coversChars: string[];
}

export interface DocumentHandwritingGapReport {
  /** Total non-whitespace trackable characters analyzed in the document */
  totalChars: number;
  /** Characters backed by genuinely user-learned glyph variants */
  authenticChars: number;
  /** Honest authenticity percentage (0–100) — never counts invented/synthetic glyphs */
  authenticityPct: number;
  missingHebrew: MissingCharItem[];
  missingEnglish: MissingCharItem[];
  missingDigitsAndPunct: MissingCharItem[];
  missingMathSymbols: MissingCharItem[];
  missingMathTemplates: MissingMathTemplateItem[];
  /** Unified list of all unique missing characters sorted by document frequency */
  allMissingChars: MissingCharItem[];
  /** Total distinct missing items (characters + templates) */
  totalMissingCount: number;
  /** Smart real words/formulas picked from the document to cover missing Hebrew, English & Math in minimal effort */
  smartPrompts: SmartWordPrompt[];
  /** Single combined short Hebrew line covering top missing Hebrew chars */
  microLineHe: string;
  /** Single combined short English line covering top missing English chars */
  microLineEn: string;
  /** Single combined short Math line covering top missing digits/math symbols */
  microLineMath: string;
  /** Estimated seconds to complete the top missing items */
  estimatedSeconds: number;
}

const HEBREW_RE = /^[\u05D0-\u05EA]$/;
const ENGLISH_RE = /^[A-Za-z]$/;
const DIGIT_PUNCT_RE = /^[0-9.,:;?!%()[\]]$/;
const MATH_SYMBOL_RE = /^[=+\-*/^×÷±≈≠≤≥√∑∫∞θπαβγΔλμσωφ°<>]$/;

const MISSING_QUEUE_KEY = 'ketavli_hw_missing_queue_v1';

/** True iff the character has at least one genuinely user-learned glyph variant (not synthetic/invented). */
export function isCharGenuinelyLearned(store: HandwritingDNAStore, ch: string): boolean {
  const direct = store.glyphs[ch];
  if (direct?.isUserLearned && Array.isArray(direct.variants) && direct.variants.length > 0) {
    return true;
  }
  // For ASCII letters, allow case-matched check only if exact case is learned;
  // don't pretend uppercase/lowercase was learned if only the other exists unless identical.
  return false;
}

function classifyTrackableChar(ch: string): Exclude<MissingCategory, 'math_template'> | null {
  if (HEBREW_RE.test(ch)) return 'hebrew';
  if (ENGLISH_RE.test(ch)) return 'english';
  if (DIGIT_PUNCT_RE.test(ch)) return 'digits';
  if (MATH_SYMBOL_RE.test(ch)) return 'math_symbol';
  return null;
}

/** Extracts all visible text segments and equations from a ConvertedDocContent. */
export function extractDocumentTextAndEquations(doc: ConvertedDocContent): {
  allText: string;
  equations: string[];
  words: string[];
} {
  if (doc.isBlank) {
    return { allText: '', equations: [], words: [] };
  }

  const textParts: string[] = [];
  const equations: string[] = [];

  if (doc.title) textParts.push(doc.title);
  if (doc.introParagraph) textParts.push(doc.introParagraph);
  if (doc.equation) {
    textParts.push(doc.equation);
    equations.push(doc.equation);
  }
  if (doc.detailParagraph) textParts.push(doc.detailParagraph);
  if (doc.diagramCaption) textParts.push(doc.diagramCaption);
  if (doc.cornellSummary) textParts.push(doc.cornellSummary);
  if (Array.isArray(doc.cornellCues)) {
    textParts.push(...doc.cornellCues);
  }

  if (Array.isArray(doc.blocks)) {
    for (const blk of doc.blocks) {
      if (blk.calloutTitle) textParts.push(blk.calloutTitle);
      if (blk.text) textParts.push(blk.text);
      if (blk.formula) {
        textParts.push(blk.formula);
        equations.push(blk.formula);
      }
      if (blk.formulaLabel) textParts.push(blk.formulaLabel);
      if (Array.isArray(blk.items)) textParts.push(...blk.items);
      if (blk.type === 'formula' && blk.text) {
        equations.push(blk.text);
      }
      if (Array.isArray(blk.headers)) textParts.push(...blk.headers);
      if (Array.isArray(blk.rows)) {
        for (const row of blk.rows) {
          if (Array.isArray(row)) textParts.push(...row);
        }
      }
      if (blk.diagram?.title) textParts.push(blk.diagram.title);
      if (blk.diagram?.caption) textParts.push(blk.diagram.caption);
    }
  }

  const allText = textParts.filter(Boolean).join('\n');
  const words = allText
    .split(/[\s\n\r,;:!?()[\]{}"'״׳]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && w.length <= 24);

  return { allText, equations, words };
}

function detectMissingMathTemplates(
  equations: string[],
  allText: string,
  store: HandwritingDNAStore,
): MissingMathTemplateItem[] {
  const combinedMath = `${equations.join('\n')}\n${allText}`;
  const learnedFormulaKeys = Object.keys(store.formulaUnits || {}).filter((k) => {
    const unit = store.formulaUnits?.[k];
    return Boolean(unit?.variants?.length);
  });
  const hasLearnedFormulaMatching = (re: RegExp) =>
    learnedFormulaKeys.some((k) => re.test(k));

  const templates: Array<{
    id: MissingMathTemplateItem['id'];
    labelHe: string;
    labelEn: string;
    samplePrompt: string;
    detectRe: RegExp;
    learnedRe: RegExp;
  }> = [
    {
      id: 'fraction',
      labelHe: 'תבנית שבר (a/b)',
      labelEn: 'Fraction (a/b)',
      samplePrompt: 'a/b = 1/2',
      detectRe: /\\frac\{|[A-Za-z0-9θπ]\s*\/\s*[A-Za-z0-9θπ]/g,
      learnedRe: /\//,
    },
    {
      id: 'superscript',
      labelHe: 'חזקה (x²)',
      labelEn: 'Exponent (x²)',
      samplePrompt: 'x^2 + y^2',
      detectRe: /\^[0-9A-Za-z{]|[²³⁴ⁿ]/g,
      learnedRe: /\^|[²³]/,
    },
    {
      id: 'subscript',
      labelHe: 'אינדקס תחתון (n₁)',
      labelEn: 'Subscript (n₁)',
      samplePrompt: 'n_1 sin θ_1',
      detectRe: /_[0-9A-Za-z{]|[₀₁₂₃₄₅₆₇₈₉]/g,
      learnedRe: /_|[₀₁₂]/,
    },
    {
      id: 'sqrt',
      labelHe: 'שורש (√x)',
      labelEn: 'Square Root (√x)',
      samplePrompt: '√(a^2 + b^2)',
      detectRe: /\\sqrt|√/g,
      learnedRe: /√|sqrt/i,
    },
    {
      id: 'summation',
      labelHe: 'סכום (∑)',
      labelEn: 'Summation (∑)',
      samplePrompt: '∑ i = 1',
      detectRe: /\\sum|∑/g,
      learnedRe: /∑|sum/i,
    },
    {
      id: 'integral',
      labelHe: 'אינטגרל (∫)',
      labelEn: 'Integral (∫)',
      samplePrompt: '∫ f(x) dx',
      detectRe: /\\int|∫/g,
      learnedRe: /∫|int/i,
    },
  ];

  const missing: MissingMathTemplateItem[] = [];
  for (const tpl of templates) {
    const matches = combinedMath.match(tpl.detectRe);
    if (!matches || matches.length === 0) continue;

    // Also check if the exact normalized equation containing this pattern was learned
    const exactLearned = equations.some((eq) => {
      if (!tpl.detectRe.test(eq)) return false;
      tpl.detectRe.lastIndex = 0;
      const key = normalizeFormulaKey(eq);
      return Boolean(store.formulaUnits?.[key]?.variants?.length);
    });
    tpl.detectRe.lastIndex = 0;

    if (!exactLearned && !hasLearnedFormulaMatching(tpl.learnedRe)) {
      missing.push({
        id: tpl.id,
        labelHe: tpl.labelHe,
        labelEn: tpl.labelEn,
        samplePrompt: tpl.samplePrompt,
        occurrences: matches.length,
      });
    }
  }
  return missing.sort((a, b) => b.occurrences - a.occurrences);
}

/**
 * Greedily selects the minimal set of real words from the document that cover the most missing characters.
 */
function pickSmartWords(
  words: string[],
  missingSet: Set<string>,
  lang: 'he' | 'en',
  maxWords = 4,
): SmartWordPrompt[] {
  if (missingSet.size === 0) return [];
  const charRe = lang === 'he' ? HEBREW_RE : ENGLISH_RE;
  const remaining = new Set([...missingSet].filter((c) => charRe.test(c)));
  if (remaining.size === 0) return [];

  const uniqueWords = Array.from(new Set(words)).filter((w) => {
    const chars = Array.from(w);
    return chars.some((c) => remaining.has(c)) && chars.every((c) => charRe.test(c) || c === '-' || c === "'");
  });

  const chosen: SmartWordPrompt[] = [];
  while (remaining.size > 0 && chosen.length < maxWords) {
    let bestWord = '';
    let bestCovered: string[] = [];
    for (const w of uniqueWords) {
      if (chosen.some((c) => c.text === w)) continue;
      const covered = Array.from(new Set(Array.from(w).filter((c) => remaining.has(c))));
      if (
        covered.length > bestCovered.length ||
        (covered.length === bestCovered.length && covered.length > 0 && w.length < bestWord.length)
      ) {
        bestWord = w;
        bestCovered = covered;
      }
    }
    if (!bestWord || bestCovered.length === 0) break;
    chosen.push({ text: bestWord, lang, coversChars: bestCovered });
    for (const ch of bestCovered) remaining.delete(ch);
  }
  return chosen;
}

/**
 * Analyzes a converted document against the user's real learned Handwriting DNA (Hebrew, English, Digits & Math).
 */
export function analyzeDocumentHandwritingGaps(
  doc: ConvertedDocContent,
  store: HandwritingDNAStore,
): DocumentHandwritingGapReport {
  const { allText, equations, words } = extractDocumentTextAndEquations(doc);

  let totalChars = 0;
  let authenticChars = 0;
  const missingMap = new Map<string, MissingCharItem>();

  for (const ch of Array.from(allText)) {
    const category = classifyTrackableChar(ch);
    if (!category) continue;
    totalChars += 1;
    if (isCharGenuinelyLearned(store, ch)) {
      authenticChars += 1;
    } else {
      const existing = missingMap.get(ch);
      if (existing) {
        existing.count += 1;
      } else {
        missingMap.set(ch, { char: ch, count: 1, category });
      }
    }
  }

  const allMissingChars = Array.from(missingMap.values()).sort((a, b) => b.count - a.count);
  const missingHebrew = allMissingChars.filter((m) => m.category === 'hebrew');
  const missingEnglish = allMissingChars.filter((m) => m.category === 'english');
  const missingDigitsAndPunct = allMissingChars.filter((m) => m.category === 'digits');
  const missingMathSymbols = allMissingChars.filter((m) => m.category === 'math_symbol');
  const missingMathTemplates = detectMissingMathTemplates(equations, allText, store);

  const missingSet = new Set(allMissingChars.map((m) => m.char));
  const hePrompts = pickSmartWords(words, missingSet, 'he', 4);
  const enPrompts = pickSmartWords(words, missingSet, 'en', 4);

  const mathPrompts: SmartWordPrompt[] = [];
  if (equations.length > 0 && (missingDigitsAndPunct.length > 0 || missingMathSymbols.length > 0 || missingMathTemplates.length > 0)) {
    const firstEq = equations[0].trim();
    if (firstEq.length > 0 && firstEq.length <= 42) {
      const covered = Array.from(new Set(Array.from(firstEq).filter((c) => missingSet.has(c))));
      mathPrompts.push({ text: firstEq, lang: 'math', coversChars: covered });
    }
  }
  if (mathPrompts.length === 0 && (missingDigitsAndPunct.length > 0 || missingMathSymbols.length > 0)) {
    const fallbackMath = [
      ...missingDigitsAndPunct.slice(0, 4).map((m) => m.char),
      ...missingMathSymbols.slice(0, 4).map((m) => m.char),
    ].join(' ');
    if (fallbackMath) {
      mathPrompts.push({
        text: fallbackMath,
        lang: 'math',
        coversChars: [...missingDigitsAndPunct.slice(0, 4), ...missingMathSymbols.slice(0, 4)].map((m) => m.char),
      });
    }
  }

  const microLineHe =
    hePrompts.length > 0
      ? hePrompts.map((p) => p.text).join(' ')
      : missingHebrew.slice(0, 8).map((m) => m.char).join(' ');

  const microLineEn =
    enPrompts.length > 0
      ? enPrompts.map((p) => p.text).join(' ')
      : missingEnglish.slice(0, 8).map((m) => m.char).join(' ');

  const microLineMath =
    mathPrompts.length > 0
      ? mathPrompts[0].text
      : missingMathTemplates[0]?.samplePrompt || '';

  const totalMissingCount = allMissingChars.length + missingMathTemplates.length;
  const authenticityPct =
    totalChars === 0 ? 100 : Math.round((authenticChars / totalChars) * 100);
  const estimatedSeconds = Math.min(90, Math.max(10, Math.ceil(totalMissingCount * 2.5)));

  return {
    totalChars,
    authenticChars,
    authenticityPct,
    missingHebrew,
    missingEnglish,
    missingDigitsAndPunct,
    missingMathSymbols,
    missingMathTemplates,
    allMissingChars,
    totalMissingCount,
    smartPrompts: [...hePrompts, ...enPrompts, ...mathPrompts],
    microLineHe,
    microLineEn,
    microLineMath,
    estimatedSeconds,
  };
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/** Loads the global priority queue of missing characters discovered across documents & courses. */
export function loadHandwritingMissingQueue(): string[] {
  const storage = getSafeLocalStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(MISSING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && x.length > 0) : [];
  } catch {
    return [];
  }
}

/** Merges newly discovered missing characters into the front of the global priority queue (capped at 40). */
export function recordMissingCharsToQueue(chars: string[]): string[] {
  const existing = loadHandwritingMissingQueue();
  const next = Array.from(new Set([...chars.filter(Boolean), ...existing])).slice(0, 40);
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(MISSING_QUEUE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

/** Removes any characters that are now genuinely learned in `store` from the global missing queue. */
export function pruneLearnedFromMissingQueue(store: HandwritingDNAStore): string[] {
  const existing = loadHandwritingMissingQueue();
  const remaining = existing.filter((ch) => !isCharGenuinelyLearned(store, ch));
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(MISSING_QUEUE_KEY, JSON.stringify(remaining));
    } catch {
      // ignore storage quota errors
    }
  }
  return remaining;
}

export interface LearnedDiffSummary {
  addedHebrew: string[];
  addedEnglish: string[];
  addedDigitsAndMath: string[];
  addedFormulas: string[];
  reinforcedChars: string[];
  totalAddedChars: number;
}

/**
 * Computes the exact set of newly learned characters (Hebrew, English, Digits/Math)
 * and 2D formulas between two DNA store snapshots.
 */
export function diffLearnedCharacters(
  beforeStore: HandwritingDNAStore,
  afterStore: HandwritingDNAStore,
): LearnedDiffSummary {
  const addedHebrew: string[] = [];
  const addedEnglish: string[] = [];
  const addedDigitsAndMath: string[] = [];
  const reinforcedChars: string[] = [];

  for (const [ch, entry] of Object.entries(afterStore.glyphs)) {
    if (!entry) continue;
    const wasLearned = isCharGenuinelyLearned(beforeStore, ch);
    const nowLearned = isCharGenuinelyLearned(afterStore, ch);
    if (!wasLearned && nowLearned) {
      if (HEBREW_RE.test(ch)) {
        addedHebrew.push(ch);
      } else if (ENGLISH_RE.test(ch)) {
        addedEnglish.push(ch);
      } else {
        addedDigitsAndMath.push(ch);
      }
    } else if (wasLearned && nowLearned) {
      const beforeVariants = beforeStore.glyphs[ch]?.variants?.length ?? 0;
      const afterVariants = entry.variants?.length ?? 0;
      if (afterVariants > beforeVariants) {
        reinforcedChars.push(ch);
      }
    }
  }

  const beforeFormulas = new Set(Object.keys(beforeStore.formulaUnits ?? {}));
  const addedFormulas = Object.keys(afterStore.formulaUnits ?? {}).filter(
    (k) => !beforeFormulas.has(k),
  );

  return {
    addedHebrew,
    addedEnglish,
    addedDigitsAndMath,
    addedFormulas,
    reinforcedChars,
    totalAddedChars:
      addedHebrew.length + addedEnglish.length + addedDigitsAndMath.length,
  };
}

