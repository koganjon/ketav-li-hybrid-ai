import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, Palette } from 'lucide-react';
import type { PaperDensity, PaperSettings, PaperStyle, PaperTone } from '../types';
import {
  getPaperDensityOptions,
  getPaperStyleOptions,
  getPaperToneOptions,
  formatPaperSummaryLabel,
} from '../engine/paperStyles';
import { useLanguage } from '../i18n/LanguageContext';

interface PaperSettingsPickerProps {
  value: PaperSettings;
  onChange: (next: PaperSettings) => void;
  notebookTitle?: string;
  onApplyAsNotebookDefault?: (next: PaperSettings) => void;
  compact?: boolean;
  placement?: 'up' | 'down';
}

function renderMiniPatternPreview(style: PaperStyle, tone: PaperTone) {
  const bg = tone === 'night' ? '#131D18' : tone === 'white' ? '#FFFFFF' : '#FBF8F1';
  const stroke = tone === 'night' ? 'rgba(163, 230, 53, 0.45)' : 'rgba(120, 110, 92, 0.45)';
  const red = tone === 'night' ? 'rgba(224, 118, 108, 0.55)' : 'rgba(224, 130, 118, 0.65)';

  return (
    <svg viewBox="0 0 36 28" className="w-9 h-7 rounded-md border border-black/10 shrink-0">
      <rect width="36" height="28" fill={bg} />
      {(style === 'lined' || style === 'cornell') && (
        <>
          <line x1="2" y1="8" x2="34" y2="8" stroke={stroke} strokeWidth="0.9" />
          <line x1="2" y1="14" x2="34" y2="14" stroke={stroke} strokeWidth="0.9" />
          <line x1="2" y1="20" x2="34" y2="20" stroke={stroke} strokeWidth="0.9" />
          <line x1="29" y1="2" x2="29" y2="26" stroke={red} strokeWidth="1" />
        </>
      )}
      {style === 'cornell' && (
        <>
          <line x1="24" y1="2" x2="24" y2="22" stroke={red} strokeWidth="1" />
          <line x1="2" y1="22" x2="34" y2="22" stroke={red} strokeWidth="1" />
        </>
      )}
      {(style === 'grid' || style === 'millimeter') && (
        <>
          <line x1="9" y1="2" x2="9" y2="26" stroke={stroke} strokeWidth={style === 'millimeter' ? '0.6' : '0.8'} />
          <line x1="18" y1="2" x2="18" y2="26" stroke={stroke} strokeWidth="0.8" />
          <line x1="27" y1="2" x2="27" y2="26" stroke={stroke} strokeWidth={style === 'millimeter' ? '0.6' : '0.8'} />
          <line x1="2" y1="8" x2="34" y2="8" stroke={stroke} strokeWidth="0.8" />
          <line x1="2" y1="16" x2="34" y2="16" stroke={stroke} strokeWidth="0.8" />
          <line x1="2" y1="24" x2="34" y2="24" stroke={stroke} strokeWidth={style === 'millimeter' ? '0.6' : '0.8'} />
        </>
      )}
      {style === 'dotted' &&
        [7, 14, 21, 28].map((x) =>
          [7, 14, 21].map((y) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="1" fill={stroke} />
          )),
        )}
    </svg>
  );
}

export function PaperSettingsPicker({
  value,
  onChange,
  notebookTitle,
  onApplyAsNotebookDefault,
  compact = false,
  placement = 'up',
}: PaperSettingsPickerProps) {
  const { t, lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [savedDefaultToast, setSavedDefaultToast] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [open]);

  const summary = formatPaperSummaryLabel(value, lang);
  const styleOptions = getPaperStyleOptions(lang);
  const densityOptions = getPaperDensityOptions(lang);
  const toneOptions = getPaperToneOptions(lang);

  return (
    <div ref={containerRef} className="relative inline-block text-start">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2 rounded-xl border border-[#DFD8CA] dark:border-[#243D33] bg-[#FAF8F2] dark:bg-[#152721] hover:bg-white dark:hover:bg-[#1C332B] text-xs font-medium text-[#112A20] dark:text-[#EAF3EE] transition-colors cursor-pointer min-h-[38px] ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-1.5'
        }`}
        aria-expanded={open}
        aria-label={t('התאמת סוג מחברת ודף', 'Customize notebook paper style')}
      >
        <Palette className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
        <span className="whitespace-nowrap">{summary}</span>
        <ChevronDown className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6] shrink-0" />
      </button>

      {open && (
        <div
          className={`absolute z-50 w-[330px] sm:w-[370px] max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-[0_18px_42px_rgba(9,54,38,0.16)] dark:shadow-[0_18px_42px_rgba(0,0,0,0.45)] p-4 space-y-4 text-start ${
            placement === 'down'
              ? 'top-full mt-2 end-0'
              : 'bottom-full mb-2 start-0 sm:start-auto sm:end-0'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 1. Paper Style Grid */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
              {t('סוג דף ותבנית מחברת', 'Page style & notebook template')}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {styleOptions.map((opt) => {
                const active = value.style === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChange({ ...value, style: opt.id })}
                    className={`flex items-center gap-2 p-2 rounded-xl border text-start transition-colors cursor-pointer min-h-[44px] ${
                      active
                        ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] dark:border-[#84CC16] text-[#093626] dark:text-[#ECFDF5]'
                        : 'bg-[#FAF8F2] dark:bg-[#152721] hover:bg-white dark:hover:bg-[#1C332B] border-[#E5DEC9] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE]'
                    }`}
                  >
                    {renderMiniPatternPreview(opt.id, value.tone)}
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight">{opt.label}</div>
                      <div className="text-[10px] text-[#586A61] dark:text-[#9AB1A6] truncate">{opt.shortDesc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Ruling Density */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
              {t('צפיפות שורות / משבצות', 'Line / grid spacing')}
            </div>
            <div className="grid grid-cols-3 gap-1.5 bg-[#F4F1EA] dark:bg-[#0D1A15] p-1 rounded-xl border border-[#DFD8CA] dark:border-[#243D33]">
              {densityOptions.map((opt) => {
                const active = value.density === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChange({ ...value, density: opt.id as PaperDensity })}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer min-h-[36px] ${
                      active
                        ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] shadow-2xs font-bold'
                        : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Paper Tone + Realistic Chrome Toggle */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
              {t('גוון נייר', 'Paper tone')}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {toneOptions.map((toneOpt) => {
                const active = value.tone === toneOpt.id;
                return (
                  <button
                    key={toneOpt.id}
                    type="button"
                    onClick={() => onChange({ ...value, tone: toneOpt.id })}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border text-[11px] font-semibold cursor-pointer min-h-[38px] ${
                      active
                        ? 'border-[#84CC16] bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5]'
                        : 'border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] text-[#374B42] dark:text-[#C4D6CD] hover:bg-[#FAF8F2] dark:hover:bg-[#1C332B]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border shrink-0"
                      style={{
                        backgroundColor: toneOpt.swatchHex,
                        borderColor: toneOpt.swatchBorder,
                      }}
                    />
                    <span className="truncate">{toneOpt.label}</span>
                  </button>
                );
              })}
            </div>

            <label className="flex items-center justify-between gap-2 pt-1 text-xs text-[#374B42] dark:text-[#C4D6CD] cursor-pointer">
              <span>
                {t('כריכת ספירלה ופס שוליים אדום', 'Spiral rings & red margin line')}
              </span>
              <input
                type="checkbox"
                checked={value.showMarginAndRings !== false}
                onChange={(e) =>
                  onChange({ ...value, showMarginAndRings: e.target.checked })
                }
                className="accent-[#093626] dark:accent-[#A3E635] w-4 h-4 rounded"
              />
            </label>
          </div>

          {/* 4. Save as default for entire sub-notebook */}
          {onApplyAsNotebookDefault && (
            <div className="pt-2 border-t border-[#EFECE4] dark:border-[#233B32]">
              <button
                type="button"
                onClick={() => {
                  onApplyAsNotebookDefault(value);
                  setSavedDefaultToast(true);
                  window.setTimeout(() => setSavedDefaultToast(false), 2200);
                }}
                className="w-full py-2 px-3 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[40px]"
              >
                {savedDefaultToast ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                    <span>{t('נשמר כברירת המחדל למחברת', 'Saved as notebook default')}</span>
                  </>
                ) : (
                  <>
                    <BookOpen className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                    <span>
                      {t('קבע כסגנון הקבוע', 'Set as default style')}
                      {notebookTitle
                        ? t(` עבור "${notebookTitle}"`, ` for "${notebookTitle}"`)
                        : t(' למחברת זו', ' for this notebook')}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
