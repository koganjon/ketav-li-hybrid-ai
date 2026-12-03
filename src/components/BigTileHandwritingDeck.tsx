import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Hand,
  Lock,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DrawingCanvas, type DrawingCanvasHandle } from './DrawingCanvas';
import {
  createDefaultCaptureGeometry,
  learn2DCompositeFormulaSample,
  learnBoxedGlyphs,
  learnMultipleVariantsInBox,
  learnWordOrLineSample,
  normalizeFormulaKey,
  type HandwritingDNAStore,
} from '../engine/handwritingDNA';
import {
  isCharGenuinelyLearned,
  pruneLearnedFromMissingQueue,
} from '../engine/handwritingGapAnalyzer';
import { has2DMathStructure } from '../engine/mathAST';
import { useLanguage } from '../i18n/LanguageContext';

export type BigTileTabId =
  | 'smart_coach'
  | 'missing'
  | 'hebrew'
  | 'english'
  | 'digits'
  | 'formulas'
  | 'flow_word';

export interface BigTileDeckItem {
  label: string;
  mode: 'glyph' | 'variations' | 'pair' | 'formula2d' | 'word';
  hintHe?: string;
  hintEn?: string;
}

export interface HandwritingBrainCoverageDimension {
  id: 'hebrew_core' | 'english_core' | 'joins_and_pairs' | 'natural_variations' | 'digits_punct' | 'math_2d';
  labelHe: string;
  labelEn: string;
  pct: number;
  done: number;
  total: number;
}

const HEBREW_CHARS = [
  'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח',
  'ט', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע',
  'פ', 'צ', 'ק', 'ר', 'ש', 'ת', 'ך', 'ם',
  'ן', 'ף', 'ץ',
];

// High-leverage Hebrew & English "Super-Donor" seeds that unlock morphological synthesis + common text
const HEBREW_SUPER_SEEDS = ['י', 'ו', 'ה', 'ל', 'מ', 'ש', 'ת', 'א', 'ב', 'ר', 'כ', 'נ', 'ד', 'ע', 'פ', 'צ', 'ק', 'ג', 'ז', 'ח', 'ט', 'ס', 'ך', 'ם', 'ן', 'ף', 'ץ'];

const ENGLISH_PRIORITY_CHARS = [
  'a', 'e', 'i', 'o', 'u', 'n', 's', 't',
  'r', 'l', 'c', 'd', 'f', 'g', 'h', 'k',
  'm', 'p', 'b', 'v', 'w', 'x', 'y', 'z',
  'A', 'B', 'C', 'E', 'F', 'M', 'P', 'S',
];

const DIGITS_AND_PUNCT_CHARS = [
  '0', '1', '2', '3', '4', '5', '6', '7',
  '8', '9', '+', '-', '=', '(', ')', '?',
];

const HIGH_VALUE_PAIRS: Array<{ pair: string; hintHe: string; hintEn: string }> = [
  { pair: 'של', hintHe: 'זוג חיבור נפוץ בעברית', hintEn: 'Common Hebrew join' },
  { pair: 'אל', hintHe: 'חיבור א-ל טבעי', hintEn: 'Natural א-ל connection' },
  { pair: 'מה', hintHe: 'זרימה מ-ה', hintEn: 'Natural מ-ה flow' },
  { pair: 'יו', hintHe: 'אותיות צרות ברצף', hintEn: 'Narrow pair rhythm' },
  { pair: 'את', hintHe: 'זוג שכיח במשפט', hintEn: 'High-frequency pair' },
  { pair: 'כך', hintHe: 'מעבר לאות סופית', hintEn: 'Transition to final letter' },
  { pair: 'th', hintHe: 'חיבור th באנגלית', hintEn: 'English th ligature/join' },
  { pair: 'in', hintHe: 'חיבור in באנגלית', hintEn: 'English in join' },
  { pair: 'er', hintHe: 'זרימת er באנגלית', hintEn: 'English er flow' },
  { pair: 'on', hintHe: 'קצב on באנגלית', hintEn: 'English on spacing' },
];

const HIGH_VARIATION_CHARS = ['ה', 'ל', 'מ', 'ש', 'א', 'ת', 'e', 'a', 's', 't'];

const FORMULA_ITEMS: BigTileDeckItem[] = [
  { label: 'a/b', mode: 'formula2d', hintHe: 'שבר (מונה / מכנה)', hintEn: 'Fraction (a over b)' },
  { label: 'x^2', mode: 'formula2d', hintHe: 'חזקה (x בריבוע)', hintEn: 'Superscript (x²)' },
  { label: '√x', mode: 'formula2d', hintHe: 'שורש ריבועי', hintEn: 'Square root' },
  { label: 'n_1', mode: 'formula2d', hintHe: 'אינדקס תחתון (n₁)', hintEn: 'Subscript (n₁)' },
  { label: '∑', mode: 'glyph', hintHe: 'סימן סכימה', hintEn: 'Summation ∑' },
  { label: '∫', mode: 'glyph', hintHe: 'סימן אינטגרל', hintEn: 'Integral ∫' },
  { label: 'π', mode: 'glyph', hintHe: 'פאי π', hintEn: 'Pi π' },
  { label: 'θ', mode: 'glyph', hintHe: 'תטא θ', hintEn: 'Theta θ' },
];

const FLOW_WORD_ITEMS: BigTileDeckItem[] = [
  { label: 'שלום', mode: 'word', hintHe: 'מילה אחת לזרימה ומרווחים בעברית', hintEn: 'Single Hebrew word for natural spacing' },
  { label: 'אור', mode: 'word', hintHe: 'מילה קצרה ומרווחת', hintEn: 'Short spacious Hebrew word' },
  { label: 'מחברת', mode: 'word', hintHe: 'חיבור אותיות טבעי', hintEn: 'Natural Hebrew letter flow' },
  { label: 'Vector', mode: 'word', hintHe: 'מילה אחת באנגלית לזרימה', hintEn: 'Single English word for natural spacing' },
  { label: 'Physics', mode: 'word', hintHe: 'מרווחים טבעיים באנגלית', hintEn: 'Natural English word spacing' },
  { label: '2x + 3', mode: 'word', hintHe: 'ביטוי קצר למרווח מתמטי', hintEn: 'Short math spacing sample' },
];

/**
 * Evaluates all 6 dimensions of the user's handwriting so both the user and the
 * Smart Brain Coach see what is truly covered vs missing (letters, English, joins,
 * natural multi-shape variations, digits/punct, and 2D math structures).
 */
export function computeHandwritingBrainDimensions(
  dnaStore: HandwritingDNAStore,
): HandwritingBrainCoverageDimension[] {
  const heDone = HEBREW_CHARS.filter((c) => isCharGenuinelyLearned(dnaStore, c)).length;
  const enDone = ENGLISH_PRIORITY_CHARS.filter((c) => isCharGenuinelyLearned(dnaStore, c)).length;
  const digDone = DIGITS_AND_PUNCT_CHARS.filter((c) => isCharGenuinelyLearned(dnaStore, c)).length;

  const pairKeys = Object.keys(dnaStore.pairUnits || {});
  const joinsDone = Math.min(HIGH_VALUE_PAIRS.length, pairKeys.length);

  const multiVarDone = HIGH_VARIATION_CHARS.filter(
    (ch) => (dnaStore.glyphs[ch]?.variants?.length ?? 0) >= 2,
  ).length;

  const formulaKeys = new Set(Object.keys(dnaStore.formulaUnits || {}));
  const mathTargets = ['a/b', 'x^2', '√x', 'n_1'];
  const math2dDone =
    mathTargets.filter((f) => formulaKeys.has(normalizeFormulaKey(f))).length +
    (['∑', '∫', 'π', 'θ'].filter((s) => isCharGenuinelyLearned(dnaStore, s)).length);

  const pct = (d: number, tot: number) => Math.min(100, Math.round((d / Math.max(1, tot)) * 100));

  return [
    {
      id: 'hebrew_core',
      labelHe: 'אותיות עברית וסופיות',
      labelEn: 'Hebrew & Finals',
      done: heDone,
      total: HEBREW_CHARS.length,
      pct: pct(heDone, HEBREW_CHARS.length),
    },
    {
      id: 'english_core',
      labelHe: 'אותיות English',
      labelEn: 'English Letters',
      done: enDone,
      total: ENGLISH_PRIORITY_CHARS.length,
      pct: pct(enDone, ENGLISH_PRIORITY_CHARS.length),
    },
    {
      id: 'joins_and_pairs',
      labelHe: 'חיבורי אותיות וזרימה',
      labelEn: 'Letter Joins & Flow',
      done: joinsDone,
      total: HIGH_VALUE_PAIRS.length,
      pct: pct(joinsDone, HIGH_VALUE_PAIRS.length),
    },
    {
      id: 'natural_variations',
      labelHe: 'וריאציות טבעיות לאות',
      labelEn: 'Natural Variations',
      done: multiVarDone,
      total: HIGH_VARIATION_CHARS.length,
      pct: pct(multiVarDone, HIGH_VARIATION_CHARS.length),
    },
    {
      id: 'digits_punct',
      labelHe: 'מספרים וסימנים',
      labelEn: 'Digits & Symbols',
      done: digDone,
      total: DIGITS_AND_PUNCT_CHARS.length,
      pct: pct(digDone, DIGITS_AND_PUNCT_CHARS.length),
    },
    {
      id: 'math_2d',
      labelHe: 'נוסחאות ותבניות 2D',
      labelEn: '2D Math Formulas',
      done: math2dDone,
      total: 8,
      pct: pct(math2dDone, 8),
    },
  ];
}

/**
 * Builds an intelligent, balanced queue of 4-tile cards that checks EVERY aspect of the user's
 * handwriting: Document Gaps -> Super-Donor Hebrew/English -> Letter Joins -> Multi-shape Variations -> Digits & 2D Math!
 */
export function buildSmartCoachQueue(
  dnaStore: HandwritingDNAStore,
  missingQueue: string[],
): BigTileDeckItem[][] {
  const queue: BigTileDeckItem[] = [];

  // 1. Immediate Document Gaps first (highest real-world urgency)
  for (const ch of missingQueue.slice(0, 6)) {
    if (!isCharGenuinelyLearned(dnaStore, ch)) {
      queue.push({
        label: ch,
        mode: has2DMathStructure(ch) ? 'formula2d' : 'glyph',
        hintHe: 'חסר במסמך שלך',
        hintEn: 'Missing in your doc',
      });
    }
  }

  // 2. Interleave unlearned Hebrew Super-Seeds, English seeds, Pairs, Variations, Digits, and 2D Math
  const missingHe = HEBREW_SUPER_SEEDS.filter((c) => !isCharGenuinelyLearned(dnaStore, c));
  const missingEn = ENGLISH_PRIORITY_CHARS.filter((c) => !isCharGenuinelyLearned(dnaStore, c));
  const missingDig = DIGITS_AND_PUNCT_CHARS.filter((c) => !isCharGenuinelyLearned(dnaStore, c));
  const missingPairs = HIGH_VALUE_PAIRS.filter((p) => !dnaStore.pairUnits?.[p.pair]);
  const singleVarChars = HIGH_VARIATION_CHARS.filter(
    (ch) => isCharGenuinelyLearned(dnaStore, ch) && (dnaStore.glyphs[ch]?.variants?.length ?? 0) < 2,
  );
  const formulaKeys = new Set(Object.keys(dnaStore.formulaUnits || {}));
  const missingFormulas = FORMULA_ITEMS.filter((f) =>
    f.mode === 'formula2d'
      ? !formulaKeys.has(normalizeFormulaKey(f.label))
      : !isCharGenuinelyLearned(dnaStore, f.label),
  );

  // Build smart mixed 4-packs so every round checks letters + joins + variations + math/digits!
  let hi = 0;
  let ei = 0;
  let pi = 0;
  let vi = 0;
  let di = 0;
  let fi = 0;

  for (let round = 0; round < 10; round++) {
    if (hi < missingHe.length) {
      queue.push({
        label: missingHe[hi++],
        mode: 'glyph',
        hintHe: 'אות תורמת בעברית',
        hintEn: 'Core Hebrew seed',
      });
    }
    if (hi < missingHe.length) {
      queue.push({
        label: missingHe[hi++],
        mode: 'glyph',
        hintHe: 'אות עברית',
        hintEn: 'Hebrew letter',
      });
    }
    if (ei < missingEn.length) {
      queue.push({
        label: missingEn[ei++],
        mode: 'glyph',
        hintHe: 'אות English תורמת',
        hintEn: 'English donor letter',
      });
    }
    if (pi < missingPairs.length) {
      const p = missingPairs[pi++];
      queue.push({
        label: p.pair,
        mode: 'pair',
        hintHe: p.hintHe,
        hintEn: p.hintEn,
      });
    }
    if (vi < singleVarChars.length) {
      const vc = singleVarChars[vi++];
      queue.push({
        label: vc,
        mode: 'variations',
        hintHe: `כתוב פעמיים (${vc} ${vc}) ללימוד וריאציה טבעית`,
        hintEn: `Write twice (${vc} ${vc}) for natural variation`,
      });
    }
    if (di < missingDig.length) {
      queue.push({
        label: missingDig[di++],
        mode: 'glyph',
        hintHe: 'ספרה / סימן',
        hintEn: 'Digit / symbol',
      });
    }
    if (fi < missingFormulas.length) {
      queue.push(missingFormulas[fi++]);
    }
  }

  // Fallback when user already learned everything: offer natural variation & pair polish
  if (queue.length === 0) {
    for (const ch of ['ה', 'ש', 'a', 'e']) {
      queue.push({
        label: ch,
        mode: 'variations',
        hintHe: `כתוב פעמיים (${ch} ${ch}) לגיוון טבעי`,
        hintEn: `Write twice (${ch} ${ch}) for natural variation`,
      });
    }
  }

  const batches: BigTileDeckItem[][] = [];
  for (let i = 0; i < queue.length; i += 4) {
    batches.push(queue.slice(i, i + 4));
  }
  return batches;
}

export function buildBigTileBatches(
  tab: BigTileTabId,
  missingQueue: string[],
  dnaStore: HandwritingDNAStore,
): BigTileDeckItem[][] {
  if (tab === 'smart_coach') {
    return buildSmartCoachQueue(dnaStore, missingQueue);
  }

  if (tab === 'formulas') {
    const out: BigTileDeckItem[][] = [];
    for (let i = 0; i < FORMULA_ITEMS.length; i += 2) {
      out.push(FORMULA_ITEMS.slice(i, i + 2));
    }
    return out;
  }

  if (tab === 'flow_word') {
    return FLOW_WORD_ITEMS.map((item) => [item]);
  }

  const rawPool =
    tab === 'missing' && missingQueue.length > 0
      ? missingQueue
      : tab === 'hebrew'
        ? HEBREW_CHARS
        : tab === 'english'
          ? ENGLISH_PRIORITY_CHARS
          : DIGITS_AND_PUNCT_CHARS;

  const unlearned = rawPool.filter((c) => !isCharGenuinelyLearned(dnaStore, c));
  const learned = rawPool.filter((c) => isCharGenuinelyLearned(dnaStore, c));
  const ordered = [...unlearned, ...learned];

  const batches: BigTileDeckItem[][] = [];
  for (let i = 0; i < ordered.length; i += 4) {
    batches.push(
      ordered.slice(i, i + 4).map((ch) => ({
        label: ch,
        mode: has2DMathStructure(ch) ? 'formula2d' : 'glyph',
      })),
    );
  }
  return batches.length > 0 ? batches : [[{ label: 'א', mode: 'glyph' }]];
}

interface BigTileHandwritingDeckProps {
  dnaStore: HandwritingDNAStore;
  missingQueueChars: string[];
  penColor: string;
  lineWidth: number;
  isEraser: boolean;
  palmRejection: boolean;
  onTogglePalmRejection: () => void;
  onToggleEraser: () => void;
  onPenDetected: () => void;
  onSaveUpdatedStore: (nextStore: HandwritingDNAStore, summaryText: string) => void;
  onSwitchToAdvancedLineMode: () => void;
}

export function BigTileHandwritingDeck({
  dnaStore,
  missingQueueChars,
  penColor,
  lineWidth,
  isEraser,
  palmRejection,
  onTogglePalmRejection,
  onToggleEraser,
  onPenDetected,
  onSaveUpdatedStore,
  onSwitchToAdvancedLineMode,
}: BigTileHandwritingDeckProps) {
  const { isRtl, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<BigTileTabId>('smart_coach');
  const [batchIdx, setBatchIdx] = useState(0);
  const [tileStrokeCounts, setTileStrokeCounts] = useState<Record<number, number>>({});
  const [justSavedToast, setJustSavedToast] = useState<string | null>(null);

  const canvasRef0 = useRef<DrawingCanvasHandle | null>(null);
  const canvasRef1 = useRef<DrawingCanvasHandle | null>(null);
  const canvasRef2 = useRef<DrawingCanvasHandle | null>(null);
  const canvasRef3 = useRef<DrawingCanvasHandle | null>(null);
  const tileRefs = [canvasRef0, canvasRef1, canvasRef2, canvasRef3];

  const brainDimensions = useMemo(
    () => computeHandwritingBrainDimensions(dnaStore),
    [dnaStore],
  );

  const batches = useMemo(
    () => buildBigTileBatches(activeTab, missingQueueChars, dnaStore),
    [activeTab, missingQueueChars, dnaStore],
  );

  const safeBatchIdx = Math.min(batchIdx, Math.max(0, batches.length - 1));
  const currentTiles = batches[safeBatchIdx] || [];

  useEffect(() => {
    if (activeTab === 'missing' && missingQueueChars.length === 0) {
      setActiveTab('smart_coach');
      setBatchIdx(0);
    }
  }, [activeTab, missingQueueChars.length]);

  const clearAllTiles = () => {
    for (const ref of tileRefs) {
      ref.current?.clear();
    }
    setTileStrokeCounts({});
  };

  const selectTab = (nextTab: BigTileTabId) => {
    clearAllTiles();
    setActiveTab(nextTab);
    setBatchIdx(0);
    setJustSavedToast(null);
  };

  const filledTilesCount = Object.values(tileStrokeCounts).filter((c) => c > 0).length;

  const handleSaveBatchAndNext = () => {
    let working = dnaStore;
    const savedLabels: string[] = [];
    const boxedBatch: Array<{
      char: string;
      strokes: ReturnType<DrawingCanvasHandle['getCleanWritingStrokes']>;
      boxWidth: number;
      boxHeight: number;
    }> = [];

    currentTiles.forEach((tile, idx) => {
      const handle = tileRefs[idx]?.current;
      if (!handle) return;
      const strokes = handle.getCleanWritingStrokes();
      if (!strokes || strokes.length === 0) return;
      const dims = handle.getDimensions();
      const w = Math.max(120, dims.width || 240);
      const h = Math.max(120, dims.height || 165);

      if (tile.mode === 'formula2d') {
        working = learn2DCompositeFormulaSample(working, tile.label, strokes, w, h);
        savedLabels.push(tile.label);
      } else if (tile.mode === 'variations') {
        const beforeCount = working.glyphs[tile.label]?.variants?.length ?? 0;
        working = learnMultipleVariantsInBox(working, tile.label, strokes, w, h);
        const afterCount = working.glyphs[tile.label]?.variants?.length ?? 0;
        const added = Math.max(1, afterCount - beforeCount);
        savedLabels.push(`${tile.label} (×${added})`);
      } else if (tile.mode === 'pair' || tile.mode === 'word') {
        // Measure natural drawn x-height & baseline directly from the user's strokes (no rigid box shrinkage)
        working = learnWordOrLineSample(working, tile.label, strokes, h);
        savedLabels.push(tile.label);
      } else {
        // Normalize by the letter's own natural drawn height with exact 1:1 aspect ratio
        // while still automatically respecting special vertical zones (י, ל, ק, ך, punctuation)
        boxedBatch.push({
          char: tile.label,
          strokes,
          boxWidth: w,
          boxHeight: h,
        });
        savedLabels.push(tile.label);
      }
    });

    if (boxedBatch.length > 0) {
      working = learnBoxedGlyphs(working, boxedBatch);
    }

    if (savedLabels.length === 0) return;

    pruneLearnedFromMissingQueue(working);
    const summary = t(
      `המוח למד ועדכן את כל האפשרויות: ${savedLabels.join(' · ')}`,
      `Handwriting Brain learned & updated: ${savedLabels.join(' · ')}`,
    );
    onSaveUpdatedStore(working, summary);
    setJustSavedToast(summary);
    clearAllTiles();

    if (activeTab === 'smart_coach') {
      // Smart Coach dynamically recalculates the next highest-leverage gaps!
      setBatchIdx(0);
    } else if (safeBatchIdx + 1 < batches.length) {
      setBatchIdx(safeBatchIdx + 1);
    } else {
      setBatchIdx(0);
    }
  };

  const tabs: Array<{ id: BigTileTabId; label: string; badge?: number; smart?: boolean }> = [
    {
      id: 'smart_coach',
      label: t('✦ אימון מוח חכם (כל האפשרויות)', '✦ Smart Brain Coach (All Aspects)'),
      smart: true,
    },
    ...(missingQueueChars.length > 0
      ? [
          {
            id: 'missing' as const,
            label: t('חוסרים למסמכים', 'Document Gaps'),
            badge: missingQueueChars.length,
          },
        ]
      : []),
    { id: 'hebrew', label: t('עברית', 'Hebrew') },
    { id: 'english', label: 'English' },
    { id: 'digits', label: t('0–9 וסימנים', '0–9 & Punct') },
    { id: 'formulas', label: t('נוסחאות', 'Formulas') },
    { id: 'flow_word', label: t('מילה בודדת', 'Single Word') },
  ];

  const isWideMode = activeTab === 'flow_word' || activeTab === 'formulas';

  return (
    <div className="bg-lined-paper rounded-2xl border border-[#DDD6C7] dark:border-[#243D33] shadow-[0_14px_32px_rgba(9,54,38,0.08)] p-4 sm:p-5 space-y-4">
      {/* 6-Dimension Live Handwriting Brain Radar Strip */}
      <div className="rounded-2xl bg-[#093626] text-white p-3.5 space-y-2.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#A3E635]">
            <Brain className="w-4 h-4 shrink-0" />
            <span>
              {t(
                'רדאר מוח כתב היד — בודק אותיות, חיבורים, וריאציות טבעיות, מספרים ונוסחאות:',
                'Handwriting Brain Radar — tracks letters, joins, natural variations, digits & 2D math:',
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onSwitchToAdvancedLineMode}
            className="text-[11px] font-semibold text-white/80 hover:text-[#A3E635] underline underline-offset-2 cursor-pointer"
          >
            {t('מעבר לכתיבת משפט חופשי', 'Free-sentence mode')}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {brainDimensions.map((dim) => (
            <button
              key={dim.id}
              type="button"
              onClick={() => {
                if (dim.id === 'hebrew_core') selectTab('hebrew');
                else if (dim.id === 'english_core') selectTab('english');
                else if (dim.id === 'digits_punct') selectTab('digits');
                else if (dim.id === 'math_2d') selectTab('formulas');
                else selectTab('smart_coach');
              }}
              className="rounded-xl bg-white/10 hover:bg-white/16 border border-white/12 p-2 text-start cursor-pointer ketav-tactile transition-colors"
            >
              <div className="flex items-center justify-between text-[10px] font-bold text-white/90 mb-1">
                <span className="truncate">{t(dim.labelHe, dim.labelEn)}</span>
                <span className="font-mono-num text-[#A3E635] ms-1">{dim.pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  style={{ width: `${Math.max(4, dim.pct)}%` }}
                  className="h-full rounded-full bg-[#A3E635] transition-all duration-300"
                />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Category & Smart Coach Selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectTab(tab.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ketav-tactile transition-colors ${
                active
                  ? tab.smart
                    ? 'bg-[#A3E635] text-[#06271B] shadow-xs border border-[#84CC16]'
                    : 'bg-[#093626] text-[#ECFDF5] shadow-xs'
                  : 'bg-white/90 hover:bg-white text-[#364A40] border border-[#DFD8CA]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-num ${
                    active ? 'bg-[#093626] text-[#A3E635]' : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Clear, Calm Instruction Header + Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white/85 rounded-xl px-3.5 py-2.5 border border-[#E5DFD2]">
        <div className="flex items-center gap-2 text-xs text-[#112A20]">
          <Sparkles className="w-4 h-4 text-[#65A30D] shrink-0" />
          <span className="font-bold">
            {activeTab === 'smart_coach'
              ? t(
                  'המאמן החכם בחר עבורך את 4 הדגימות הכי חשובות כרגע (אותיות תורמות, זוגות חיבור, וריאציות ונוסחאות):',
                  'Smart Coach picked your 4 highest-impact items right now (donor letters, joins, variations & math):',
                )
              : activeTab === 'flow_word'
                ? t(
                    'כתבו רק מילה אחת בגדול וברוגע — המוח לומד ממנה את המרווחים הטבעיים שלכם!',
                    'Write just ONE word comfortably — teaches your natural letter spacing!',
                  )
                : t(
                    'כתבו במשבצות הגדולות — 100% דיוק למוח האישי (אפשר למלא חלק וללחוץ שמור).',
                    'Write inside the big tiles — 100% accuracy for your Handwriting Brain.',
                  )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs font-mono-num">
          <button
            type="button"
            disabled={safeBatchIdx <= 0}
            onClick={() => {
              clearAllTiles();
              setBatchIdx((i) => Math.max(0, i - 1));
            }}
            className="w-8 h-8 rounded-lg bg-[#F4F1EA] hover:bg-[#EAE4D8] disabled:opacity-35 flex items-center justify-center cursor-pointer ketav-tactile"
            aria-label={t('סט קודם', 'Previous set')}
          >
            {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <span className="px-2 font-bold text-[#093626]">
            {safeBatchIdx + 1} / {batches.length}
          </span>
          <button
            type="button"
            disabled={safeBatchIdx >= batches.length - 1}
            onClick={() => {
              clearAllTiles();
              setBatchIdx((i) => Math.min(batches.length - 1, i + 1));
            }}
            className="w-8 h-8 rounded-lg bg-[#F4F1EA] hover:bg-[#EAE4D8] disabled:opacity-35 flex items-center justify-center cursor-pointer ketav-tactile"
            aria-label={t('סט הבא', 'Next set')}
          >
            {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Spacious Big Tiles Grid */}
      <div
        className={`grid gap-3.5 ${
          currentTiles.length === 1
            ? 'grid-cols-1'
            : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {currentTiles.map((tile, idx) => {
          const alreadyLearned =
            tile.mode === 'glyph'
              ? isCharGenuinelyLearned(dnaStore, tile.label)
              : tile.mode === 'pair'
                ? Boolean(dnaStore.pairUnits?.[tile.label])
                : false;
          const hasInk = (tileStrokeCounts[idx] ?? 0) > 0;
          const watermarkText =
            tile.mode === 'variations' ? `${tile.label}   ${tile.label}` : tile.label;

          return (
            <div
              key={`${activeTab}-${safeBatchIdx}-${tile.label}-${tile.mode}-${idx}`}
              className={`relative rounded-2xl bg-[#FCFBF7] border-2 transition-colors overflow-hidden ${
                hasInk
                  ? 'border-[#65A30D] shadow-[0_6px_20px_rgba(101,163,13,0.12)]'
                  : 'border-[#D8D1C2]'
              } ${isWideMode ? 'h-[195px]' : 'h-[175px]'}`}
            >
              {/* Top Corner Target Pill + Hint + Individual Clear */}
              <div className="absolute top-2.5 inset-x-3 z-20 flex items-center justify-between gap-1.5 pointer-events-none">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#093626] text-white shadow-xs">
                  <span className="text-base font-extrabold leading-none" dir="auto">
                    {tile.mode === 'variations' ? `${tile.label} ×2` : tile.label}
                  </span>
                  {alreadyLearned && (
                    <span
                      title={t('כבר נלמד — כתיבה נוספת תחזק וריאציה', 'Already learned — writing adds a natural variation')}
                      className="w-4 h-4 rounded-full bg-[#A3E635] text-[#093626] flex items-center justify-center"
                    >
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 pointer-events-auto">
                  {(tile.hintHe || tile.hintEn) && (
                    <span className="text-[10px] font-bold text-[#364A40] bg-[#ECFCCB]/85 px-2 py-0.5 rounded-lg border border-[#B8D78A] truncate max-w-[180px]">
                      {t(tile.hintHe || '', tile.hintEn || '')}
                    </span>
                  )}
                  {hasInk && (
                    <button
                      type="button"
                      onClick={() => {
                        tileRefs[idx]?.current?.clear();
                        setTileStrokeCounts((prev) => ({ ...prev, [idx]: 0 }));
                      }}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/95 hover:bg-red-50 border border-[#DFD8CA] text-xs font-bold text-[#6B7280] hover:text-red-700 cursor-pointer ketav-tactile"
                    >
                      {t('נקה', 'Clear')}
                    </button>
                  )}
                </div>
              </div>

              {/* Writing Baseline + x-height Guides */}
              <div
                aria-hidden="true"
                className="absolute inset-x-5 top-[38%] border-t border-dotted border-[#84CC16]/35 pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-5 top-[74%] border-t-2 border-[#84CC16]/60 pointer-events-none"
              />

              {/* Subtle Watermark Guide in Center */}
              <div
                aria-hidden="true"
                dir="auto"
                className="absolute inset-0 flex items-center justify-center pointer-events-none select-none opacity-[0.11] text-4xl sm:text-5xl font-bold text-[#093626]"
              >
                {watermarkText}
              </div>

              <DrawingCanvas
                canvasRefExternal={tileRefs[idx]}
                penColor={penColor}
                lineWidth={lineWidth}
                isEraser={isEraser}
                palmRejection={palmRejection}
                pageKey={`bigtile-${activeTab}-${safeBatchIdx}-${idx}-${tile.label}-${tile.mode}`}
                onPenDetected={onPenDetected}
                onStrokeComplete={(count) =>
                  setTileStrokeCounts((prev) => ({ ...prev, [idx]: count }))
                }
                className="absolute inset-0 w-full h-full z-10"
              />
            </div>
          );
        })}
      </div>

      {justSavedToast && (
        <div className="rounded-xl bg-[#E9F2DD] border border-[#B8D78A] px-3.5 py-2 text-xs font-bold text-[#093626] flex items-center gap-2">
          <Check className="w-4 h-4 text-[#4D7C0F] shrink-0" />
          <span>{justSavedToast}</span>
        </div>
      )}

      {/* Bottom Ergonomic Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePalmRejection}
            aria-pressed={palmRejection}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ketav-tactile border ${
              palmRejection
                ? 'bg-[#093626] text-[#A3E635] border-[#093626]'
                : 'bg-white text-[#364A40] border-[#DFD8CA]'
            }`}
          >
            {palmRejection ? <Lock className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
            <span>
              {palmRejection
                ? t('דחיית כף יד פעילה (Apple Pencil)', 'Palm Rejection ON')
                : t('עט + מגע אצבע', 'Pen + Finger')}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleEraser}
            aria-pressed={isEraser}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ketav-tactile border ${
              isEraser
                ? 'bg-amber-100 text-amber-950 border-amber-400'
                : 'bg-white text-[#364A40] border-[#DFD8CA]'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>{t('מחק', 'Eraser')}</span>
          </button>

          {filledTilesCount > 0 && (
            <button
              type="button"
              onClick={clearAllTiles}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-red-50 border border-[#DFD8CA] text-xs font-bold text-[#586A61] hover:text-red-700 flex items-center gap-1.5 cursor-pointer ketav-tactile"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('נקה משבצות', 'Clear All')}</span>
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={filledTilesCount === 0}
          onClick={handleSaveBatchAndNext}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#093626] hover:bg-[#0E4A34] disabled:opacity-40 text-white text-sm font-extrabold flex items-center gap-2 shadow-sm cursor-pointer ketav-tactile"
        >
          <Check className="w-4 h-4 text-[#A3E635]" />
          <span>
            {t(
              `שמור (${filledTilesCount}) והבא מהמאמן החכם`,
              `Save (${filledTilesCount}) & Next Smart Step`,
            )}
          </span>
        </button>
      </div>
    </div>
  );
}
