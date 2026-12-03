import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  PenLine,
  RotateCcw,
  Sigma,
  Sparkles,
  X,
} from 'lucide-react';
import { DrawingCanvas, type DrawingCanvasHandle } from './DrawingCanvas';
import {
  createDefaultCaptureGeometry,
  learnBoxedGlyphs,
  learnWordOrLineSample,
  type HandwritingDNAStore,
} from '../engine/handwritingDNA';
import {
  pruneLearnedFromMissingQueue,
  type DocumentHandwritingGapReport,
} from '../engine/handwritingGapAnalyzer';
import { useLanguage } from '../i18n/LanguageContext';

interface MissingGlyphsQuickFillModalProps {
  open: boolean;
  onClose: () => void;
  dnaStore: HandwritingDNAStore;
  onUpdateDNA: (next: HandwritingDNAStore) => void;
  gapReport: DocumentHandwritingGapReport;
  initialFocusChar?: string | null;
}

type QuickFillTab = 'smart-lines' | 'single-char';

export function MissingGlyphsQuickFillModal({
  open,
  onClose,
  dnaStore,
  onUpdateDNA,
  gapReport,
  initialFocusChar,
}: MissingGlyphsQuickFillModalProps) {
  const { t, dir } = useLanguage();
  const [tab, setTab] = useState<QuickFillTab>(initialFocusChar ? 'single-char' : 'smart-lines');
  const [selectedLangGroup, setSelectedLangGroup] = useState<'he' | 'en' | 'math'>('he');
  const [selectedChar, setSelectedChar] = useState<string>(
    initialFocusChar || gapReport.allMissingChars[0]?.char || '',
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const canvasRef = useRef<DrawingCanvasHandle | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialFocusChar) {
      setTab('single-char');
      setSelectedChar(initialFocusChar);
      setSelectedTemplateId(null);
    } else {
      setTab('smart-lines');
      if (gapReport.microLineHe) setSelectedLangGroup('he');
      else if (gapReport.microLineEn) setSelectedLangGroup('en');
      else if (gapReport.microLineMath) setSelectedLangGroup('math');
    }
    setStrokeCount(0);
    setSavedToast(null);
    canvasRef.current?.clear();
  }, [open, initialFocusChar]);

  // Keep selectedChar pointing to an actual remaining missing char when possible
  useEffect(() => {
    if (!open || selectedTemplateId) return;
    const stillMissing = gapReport.allMissingChars.some((m) => m.char === selectedChar);
    if (!stillMissing && gapReport.allMissingChars.length > 0) {
      setSelectedChar(gapReport.allMissingChars[0].char);
    }
  }, [open, gapReport.allMissingChars, selectedChar, selectedTemplateId]);

  const activeSmartLine = useMemo(() => {
    if (selectedLangGroup === 'he' && gapReport.microLineHe) {
      return { text: gapReport.microLineHe, dir: 'rtl' as const };
    }
    if (selectedLangGroup === 'en' && gapReport.microLineEn) {
      return { text: gapReport.microLineEn, dir: 'ltr' as const };
    }
    if (selectedLangGroup === 'math' && gapReport.microLineMath) {
      return { text: gapReport.microLineMath, dir: 'ltr' as const };
    }
    if (gapReport.microLineHe) return { text: gapReport.microLineHe, dir: 'rtl' as const };
    if (gapReport.microLineEn) return { text: gapReport.microLineEn, dir: 'ltr' as const };
    return { text: gapReport.microLineMath, dir: 'ltr' as const };
  }, [selectedLangGroup, gapReport.microLineHe, gapReport.microLineEn, gapReport.microLineMath]);

  const activeTemplate = useMemo(
    () => gapReport.missingMathTemplates.find((tpl) => tpl.id === selectedTemplateId) || null,
    [gapReport.missingMathTemplates, selectedTemplateId],
  );

  if (!open) return null;

  const handleSaveCurrent = () => {
    const strokes = canvasRef.current?.getStrokes() || [];
    if (strokes.length === 0) return;

    let nextStore = dnaStore;
    if (tab === 'smart-lines') {
      const targetText = activeSmartLine.text.trim();
      if (!targetText) return;
      nextStore = learnWordOrLineSample(
        dnaStore,
        targetText,
        strokes,
        160,
        activeSmartLine.dir,
      );
      setSavedToast(
        t(`נלמדה השורה «${targetText}» — דף ה-A4 עודכן!`, `Learned "${targetText}" — A4 sheet updated!`),
      );
    } else if (activeTemplate) {
      nextStore = learnWordOrLineSample(
        dnaStore,
        activeTemplate.samplePrompt,
        strokes,
        160,
        'ltr',
      );
      setSavedToast(
        t(`נלמדה תבנית ${activeTemplate.labelHe}!`, `Learned ${activeTemplate.labelEn}!`),
      );
      setSelectedTemplateId(null);
    } else if (selectedChar) {
      nextStore = learnBoxedGlyphs(dnaStore, [
        {
          char: selectedChar,
          strokes,
          boxWidth: 260,
          boxHeight: 160,
        },
      ]);
      setSavedToast(
        t(`נלמד התו «${selectedChar}» בכתב ידך האמיתי!`, `Learned "${selectedChar}" in your real handwriting!`),
      );
    }

    onUpdateDNA(nextStore);
    pruneLearnedFromMissingQueue(nextStore);
    canvasRef.current?.clear();
    setStrokeCount(0);
  };

  return (
    <div
      dir={dir}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#FAF8F2] dark:bg-[#101F1A] border border-[#DDD6C7] dark:border-[#243D33] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E5DEC9] dark:border-[#243D33] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <h2 className="text-sm sm:text-base font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('השלמת חוסרים לכתב היד האמיתי שלך', 'Quick-Fill Missing Handwriting')}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] text-[11px] font-mono-num font-bold">
                {gapReport.authenticityPct}% {t('אותנטי', 'authentic')}
              </span>
            </div>
            <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] mt-0.5">
              {gapReport.totalMissingCount > 0
                ? t(
                    `כתבו רק את מה שחסר למסמך הזה (עברית, אנגלית ונוסחאות) — בלי להמציא תווים.`,
                    `Write only what this document is missing (Hebrew, English & Math) — zero invented glyphs.`,
                  )
                : t(
                    'כל תווי המסמך הזה כבר קיימים בכתב היד האמיתי שלך! 🎉',
                    'Every character in this document is now in your real handwriting! 🎉',
                  )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('סגור', 'Close')}
            className="p-1.5 rounded-xl text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 rounded-xl bg-[#EFECE3] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33]">
            <button
              type="button"
              onClick={() => {
                setTab('smart-lines');
                canvasRef.current?.clear();
                setStrokeCount(0);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                tab === 'smart-lines'
                  ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                  : 'text-[#4B5E55] dark:text-[#9AB1A6]'
              }`}
            >
              {t('מילים מהמסמך (הכי מהיר)', 'Words from Document (Fastest)')}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('single-char');
                canvasRef.current?.clear();
                setStrokeCount(0);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                tab === 'single-char'
                  ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                  : 'text-[#4B5E55] dark:text-[#9AB1A6]'
              }`}
            >
              {t('תו-אחר-תו / נוסחה', 'Single Char / Math Template')}
            </button>
          </div>

          {tab === 'smart-lines' && (
            <div className="flex items-center gap-1">
              {gapReport.microLineHe && (
                <button
                  type="button"
                  onClick={() => setSelectedLangGroup('he')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    selectedLangGroup === 'he'
                      ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                      : 'bg-white dark:bg-[#152721] text-[#586A61] dark:text-[#9AB1A6] border border-[#E2DDD0] dark:border-[#243D33]'
                  }`}
                >
                  {t(`עברית (${gapReport.missingHebrew.length})`, `Hebrew (${gapReport.missingHebrew.length})`)}
                </button>
              )}
              {gapReport.microLineEn && (
                <button
                  type="button"
                  onClick={() => setSelectedLangGroup('en')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    selectedLangGroup === 'en'
                      ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                      : 'bg-white dark:bg-[#152721] text-[#586A61] dark:text-[#9AB1A6] border border-[#E2DDD0] dark:border-[#243D33]'
                  }`}
                >
                  {t(`אנגלית (${gapReport.missingEnglish.length})`, `English (${gapReport.missingEnglish.length})`)}
                </button>
              )}
              {gapReport.microLineMath && (
                <button
                  type="button"
                  onClick={() => setSelectedLangGroup('math')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                    selectedLangGroup === 'math'
                      ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                      : 'bg-white dark:bg-[#152721] text-[#586A61] dark:text-[#9AB1A6] border border-[#E2DDD0] dark:border-[#243D33]'
                  }`}
                >
                  <Sigma className="w-3 h-3" />
                  <span>
                    {t(
                      `נוסחאות ומספרים (${gapReport.missingDigitsAndPunct.length + gapReport.missingMathSymbols.length})`,
                      `Math & Digits (${gapReport.missingDigitsAndPunct.length + gapReport.missingMathSymbols.length})`,
                    )}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {gapReport.totalMissingCount === 0 ? (
            <div className="rounded-2xl bg-[#E9F2DD] dark:bg-[#193529] border border-[#B8D78A] dark:border-[#34614A] p-6 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] flex items-center justify-center mx-auto">
                <Check className="w-5 h-5" />
              </div>
              <p className="text-sm font-extrabold text-[#093626] dark:text-[#ECFDF5]">
                {t('100% מכתב היד שלך למסמך הזה הושלם!', '100% of this document is now in your real handwriting!')}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
              >
                {t('חזור לדף ה-A4', 'Back to A4 Sheet')}
              </button>
            </div>
          ) : (
            <>
              {tab === 'smart-lines' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#4B5E55] dark:text-[#9AB1A6]">
                    <span>{t('כתבו את השורה הזו פעם אחת בכתב ידכם:', 'Write this short line once in your handwriting:')}</span>
                  </div>
                  <div
                    dir={activeSmartLine.dir}
                    className="rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] px-4 py-2.5 text-center text-lg sm:text-xl font-extrabold text-[#093626] dark:text-[#ECFDF5] tracking-wide"
                  >
                    {activeSmartLine.text}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Pickable Missing Chars */}
                  <div className="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto">
                    {gapReport.allMissingChars.slice(0, 28).map((item) => {
                      const active = !selectedTemplateId && selectedChar === item.char;
                      return (
                        <button
                          key={item.char}
                          type="button"
                          onClick={() => {
                            setSelectedTemplateId(null);
                            setSelectedChar(item.char);
                            canvasRef.current?.clear();
                            setStrokeCount(0);
                          }}
                          className={`min-w-[34px] h-8 px-2 rounded-lg text-sm font-extrabold border cursor-pointer transition-all ${
                            active
                              ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635] scale-105'
                              : 'bg-white dark:bg-[#152721] text-[#093626] dark:text-[#ECFDF5] border-[#DFD8CA] dark:border-[#243D33] hover:border-[#84CC16]'
                          }`}
                          title={t(`מופיע ${item.count} פעמים במסמך`, `Appears ${item.count}× in document`)}
                        >
                          {item.char}
                        </button>
                      );
                    })}
                    {gapReport.missingMathTemplates.map((tpl) => {
                      const active = selectedTemplateId === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setSelectedTemplateId(tpl.id);
                            canvasRef.current?.clear();
                            setStrokeCount(0);
                          }}
                          className={`h-8 px-2.5 rounded-lg text-xs font-bold border cursor-pointer transition-all inline-flex items-center gap-1 ${
                            active
                              ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626]'
                              : 'bg-[#FAF4E4] dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300/70 dark:border-amber-700/60'
                          }`}
                        >
                          <Sigma className="w-3 h-3" />
                          <span>{t(tpl.labelHe, tpl.labelEn)}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-center text-sm font-bold text-[#093626] dark:text-[#ECFDF5]">
                    {activeTemplate
                      ? t(`כתבו את התבנית: ${activeTemplate.samplePrompt}`, `Write template: ${activeTemplate.samplePrompt}`)
                      : t(`כתבו את התו «${selectedChar}» במרכז התיבה:`, `Write "${selectedChar}" in the pad below:`)}
                  </div>
                </div>
              )}

              {/* Writing Pad */}
              <div className="relative h-44 rounded-2xl bg-[#FBF8F1] border-2 border-[#C5DCA4] overflow-hidden shadow-inner">
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-[#C9BFA8]/70 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-9 h-px bg-[#84CC16]/55 pointer-events-none"
                />
                <DrawingCanvas
                  canvasRefExternal={canvasRef}
                  penColor="#153528"
                  lineWidth={2.6}
                  className="w-full h-full"
                  onStrokeComplete={(count) => setStrokeCount(count)}
                />
              </div>

              {savedToast && (
                <div className="rounded-xl bg-[#E9F2DD] dark:bg-[#193529] border border-[#B8D78A] dark:border-[#34614A] px-3 py-2 text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                  <span>{savedToast}</span>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => canvasRef.current?.undo()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-semibold text-[#4B5E55] dark:text-[#C4D6CD] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('בטל', 'Undo')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      canvasRef.current?.clear();
                      setStrokeCount(0);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-semibold text-[#4B5E55] dark:text-[#C4D6CD] cursor-pointer"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>{t('נקה', 'Clear')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={strokeCount === 0}
                  onClick={handleSaveCurrent}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-extrabold cursor-pointer disabled:opacity-45 transition-colors"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>
                    {tab === 'smart-lines'
                      ? t('שמור ולמד שורה זו', 'Save & Learn Line')
                      : t('שמור והבא', 'Save & Next')}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
