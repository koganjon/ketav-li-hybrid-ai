import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FilePlus2,
  FileUp,
  LayoutGrid,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { NotebookPage, PaperSettings, PaperStyle } from '../types';
import { useLanguage } from '../i18n/LanguageContext';

interface PageThumbnailsDrawerProps {
  open: boolean;
  onClose: () => void;
  pages: NotebookPage[];
  activeIndex: number;
  defaultPaper: PaperSettings;
  onSelectPage: (index: number) => void;
  onCreatePageWithTemplate: (style: PaperStyle) => void;
  onApplyTemplateToCurrent: (style: PaperStyle) => void;
  onDuplicatePage: (index: number) => void;
  onMovePage: (fromIndex: number, toIndex: number) => void;
  onDeletePage: (index: number) => void;
  onImportPdfPages?: () => void;
  isImportingPdf?: boolean;
}

const TEMPLATE_CARDS: Array<{
  style: PaperStyle;
  labelHe: string;
  labelEn: string;
}> = [
  { style: 'lined', labelHe: 'שורות', labelEn: 'Lined' },
  { style: 'grid', labelHe: 'משבצות', labelEn: 'Grid' },
  { style: 'dotted', labelHe: 'נקודות', labelEn: 'Dotted' },
  { style: 'cornell', labelHe: 'קורנל', labelEn: 'Cornell' },
  { style: 'millimeter', labelHe: 'מילימטרי', labelEn: 'Millimeter' },
  { style: 'blank', labelHe: 'חלק', labelEn: 'Blank' },
];

function getToneBg(tone?: PaperSettings['tone']): string {
  if (tone === 'night') return '#15221D';
  if (tone === 'white') return '#FFFFFF';
  return '#FDFBF5';
}

function getTemplatePreviewBgStyle(
  style: PaperStyle,
  tone: PaperSettings['tone'] = 'cream',
): React.CSSProperties {
  const isNight = tone === 'night';
  const lineColor = isNight ? 'rgba(180,210,196,0.2)' : 'rgba(110,132,120,0.22)';
  const accentColor = isNight ? 'rgba(248,113,113,0.45)' : 'rgba(217,119,108,0.45)';
  const baseBg = getToneBg(tone);

  if (style === 'blank') {
    return { backgroundColor: baseBg };
  }
  if (style === 'grid') {
    return {
      backgroundColor: baseBg,
      backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
      backgroundSize: '12px 12px',
    };
  }
  if (style === 'millimeter') {
    return {
      backgroundColor: baseBg,
      backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
      backgroundSize: '6px 6px',
    };
  }
  if (style === 'dotted') {
    return {
      backgroundColor: baseBg,
      backgroundImage: `radial-gradient(${isNight ? 'rgba(180,210,196,0.35)' : 'rgba(92,115,104,0.35)'} 1px, transparent 1px)`,
      backgroundSize: '10px 10px',
    };
  }
  if (style === 'cornell') {
    return {
      backgroundColor: baseBg,
      backgroundImage: `linear-gradient(to right, transparent 28%, ${accentColor} 28%, ${accentColor} 29%, transparent 29%), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
      backgroundSize: '100% 100%, 100% 11px',
    };
  }
  // lined
  return {
    backgroundColor: baseBg,
    backgroundImage: `linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
    backgroundSize: '100% 11px',
  };
}

export function PageThumbnailsDrawer({
  open,
  onClose,
  pages,
  activeIndex,
  defaultPaper,
  onSelectPage,
  onCreatePageWithTemplate,
  onApplyTemplateToCurrent,
  onDuplicatePage,
  onMovePage,
  onDeletePage,
  onImportPdfPages,
  isImportingPdf = false,
}: PageThumbnailsDrawerProps) {
  const { isRtl, dir, t } = useLanguage();
  const [templateActionMode, setTemplateActionMode] = useState<'new' | 'current'>('new');

  if (!open) return null;

  return (
    <div
      dir={dir}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#091F16]/45 dark:bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5 no-print"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[86dvh] bg-[#FAF8F2] dark:bg-[#0F1E18] border border-[#DFD8CA] dark:border-[#243D33] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E5DEC9] dark:border-[#243D33] bg-white/85 dark:bg-[#14251F] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                {t('דפי המחברת ותבניות דף', 'Notebook Pages & Templates')}
              </h2>
              <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                {t(
                  `${pages.length} דפים · לחצו לקפיצה מהירה, שכפול או שינוי סדר`,
                  `${pages.length} pages · tap to jump, duplicate, or reorder`,
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onImportPdfPages && (
              <button
                type="button"
                disabled={isImportingPdf}
                onClick={() => {
                  onClose();
                  onImportPdfPages();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-[#093626] hover:bg-[#0E4A34] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
              >
                <FileUp className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                <span>
                  {isImportingPdf
                    ? t('מייבא PDF...', 'Importing PDF...')
                    : t('ייבא PDF לכתיבה', 'Import PDF Slides')}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('סגור מגירת דפים', 'Close pages drawer')}
              className="w-9 h-9 rounded-xl hover:bg-[#EFECE3] dark:hover:bg-[#1C332B] text-[#4B5E55] dark:text-[#B4C8BE] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visual Template Strip */}
        <div className="px-5 py-3 border-b border-[#E8E2D4] dark:border-[#243D33] bg-[#F5F2EA]/80 dark:bg-[#12221C] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#093626] dark:text-[#ECFDF5]">
              <FilePlus2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>
                {templateActionMode === 'new'
                  ? t('הוסף דף חדש לפי תבנית:', 'Add new page with template:')
                  : t('החלף תבנית בדף הנוכחי:', 'Change current page template:')}
              </span>
            </div>
            <div className="inline-flex rounded-xl bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#2A453B] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setTemplateActionMode('new')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                  templateActionMode === 'new'
                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                    : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-white'
                }`}
              >
                {t('+ דף חדש', '+ New Page')}
              </button>
              <button
                type="button"
                onClick={() => setTemplateActionMode('current')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                  templateActionMode === 'current'
                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                    : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-white'
                }`}
              >
                {t('לדף הנוכחי', 'Current Page')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {TEMPLATE_CARDS.map((tpl) => {
              const currentStyle = pages[activeIndex]?.paperSettings?.style ?? pages[activeIndex]?.paperStyle ?? defaultPaper.style;
              const isCurrentActive = templateActionMode === 'current' && currentStyle === tpl.style;
              return (
                <button
                  key={tpl.style}
                  type="button"
                  onClick={() => {
                    if (templateActionMode === 'new') {
                      onCreatePageWithTemplate(tpl.style);
                      onClose();
                    } else {
                      onApplyTemplateToCurrent(tpl.style);
                    }
                  }}
                  className={`group flex flex-col items-center gap-1.5 p-2 rounded-2xl border bg-white dark:bg-[#152721] hover:border-[#84CC16] hover:shadow-xs transition-all cursor-pointer ${
                    isCurrentActive
                      ? 'border-[#093626] dark:border-[#A3E635] ring-2 ring-[#84CC16]/50'
                      : 'border-[#DFD8CA] dark:border-[#2A453B]'
                  }`}
                >
                  <div
                    className="w-full h-11 rounded-lg border border-[#E2DBC9] dark:border-[#2A453B] overflow-hidden relative"
                    style={getTemplatePreviewBgStyle(tpl.style, defaultPaper.tone)}
                  >
                    {templateActionMode === 'new' && (
                      <span className="absolute bottom-1 end-1 w-4 h-4 rounded-full bg-[#093626]/85 text-[#A3E635] flex items-center justify-center opacity-80 group-hover:opacity-100">
                        <Plus className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-[#112A20] dark:text-[#EAF3EE]">
                    {t(tpl.labelHe, tpl.labelEn)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pages Thumbnail Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {pages.map((page, idx) => {
              const isActive = idx === activeIndex;
              const pagePaperStyle: PaperStyle =
                page.paperSettings?.style ?? page.paperStyle ?? defaultPaper.style;
              const pageTone = page.paperSettings?.tone ?? defaultPaper.tone;
              const isNight = pageTone === 'night';
              const strokeCount = page.strokes?.length || 0;
              const textItemCount =
                (page.bullets?.length || 0) +
                (page.insertedNotes?.length || 0) +
                (page.objects?.length || 0) +
                (page.formula ? 1 : 0);

              return (
                <div
                  key={page.id}
                  className={`group flex flex-col rounded-2xl border bg-white dark:bg-[#152721] p-2 transition-all ${
                    isActive
                      ? 'border-[#093626] dark:border-[#A3E635] ring-2 ring-[#84CC16]/60 shadow-md'
                      : 'border-[#DFD8CA] dark:border-[#2A453B] hover:border-[#9EB5A4] dark:hover:border-[#497562] hover:shadow-xs'
                  }`}
                >
                  {/* Miniature A4 Preview */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPage(idx);
                      onClose();
                    }}
                    className="relative w-full aspect-[818/1157] rounded-xl border border-[#E2DBC9] dark:border-[#2A453B] overflow-hidden text-start cursor-pointer"
                    style={
                      page.pdfBackgroundDataUrl
                        ? { backgroundColor: '#FFFFFF' }
                        : getTemplatePreviewBgStyle(pagePaperStyle, pageTone)
                    }
                  >
                    {/* Write-on-PDF Slide Background Preview */}
                    {page.pdfBackgroundDataUrl && (
                      <img
                        src={page.pdfBackgroundDataUrl}
                        alt=""
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
                      />
                    )}

                    {/* Page Number Pill */}
                    <span
                      className={`absolute top-1.5 start-1.5 z-10 px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold ${
                        isActive
                          ? 'bg-[#093626] text-[#A3E635]'
                          : 'bg-[#093626]/75 text-white'
                      }`}
                    >
                      {idx + 1}
                    </span>

                    {page.pdfBackgroundDataUrl && (
                      <span className="absolute top-1.5 end-1.5 z-10 px-1.5 py-0.5 rounded-md bg-red-600/90 text-white text-[9px] font-bold tracking-wide">
                        PDF
                      </span>
                    )}

                    {/* Miniature text/formula content hint */}
                    {textItemCount > 0 && !page.pdfBackgroundDataUrl && (
                      <div className="absolute inset-x-2.5 top-7 space-y-1.5 pointer-events-none opacity-65">
                        {Array.from({ length: Math.min(5, textItemCount) }).map((_, lineIdx) => (
                          <div
                            key={lineIdx}
                            className={`h-1 rounded-full ${
                              isNight ? 'bg-[#C8DFD4]' : 'bg-[#2C473C]'
                            }`}
                            style={{ width: `${88 - ((lineIdx * 13) % 34)}%` }}
                          />
                        ))}
                      </div>
                    )}

                    {/* Real SVG Vector Preview of Handwritten Strokes */}
                    {strokeCount > 0 && (
                      <svg
                        viewBox="0 0 818 1157"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                        preserveAspectRatio="xMidYMid meet"
                      >
                        {page.strokes?.slice(0, 120).map((stroke, sIdx) => {
                          if (!stroke.points || stroke.points.length < 2) return null;
                          const d = stroke.points
                            .map((pt, pIdx) => `${pIdx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                            .join(' ');
                          return (
                            <path
                              key={sIdx}
                              d={d}
                              fill="none"
                              stroke={stroke.color || (isNight ? '#E2F2EA' : '#112A20')}
                              strokeWidth={Math.max(4, (stroke.width || 2.5) * 2.2)}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              opacity={stroke.opacity ?? 0.92}
                            />
                          );
                        })}
                      </svg>
                    )}

                    {strokeCount === 0 && textItemCount === 0 && !page.pdfBackgroundDataUrl && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            isNight
                              ? 'bg-white/10 text-white/60'
                              : 'bg-[#093626]/5 text-[#6D7D74]'
                          }`}
                        >
                          {t('דף ריק', 'Blank')}
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Title + Actions Footer */}
                  <div className="mt-2 px-0.5 flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPage(idx);
                        onClose();
                      }}
                      className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate text-start hover:text-[#093626] dark:hover:text-[#A3E635] cursor-pointer"
                      title={page.title}
                    >
                      {page.title || t(`דף ${idx + 1}`, `Page ${idx + 1}`)}
                    </button>

                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#F0ECE2] dark:border-[#243D33]">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMovePage(idx, idx - 1)}
                          title={t('הזז דף אחורה', 'Move page earlier')}
                          className="w-7 h-7 rounded-lg hover:bg-[#F2EFE7] dark:hover:bg-[#1C332B] text-[#4B5E55] dark:text-[#9AB1A6] disabled:opacity-30 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                        >
                          {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => onMovePage(idx, idx + 1)}
                          title={t('הזז דף קדימה', 'Move page later')}
                          className="w-7 h-7 rounded-lg hover:bg-[#F2EFE7] dark:hover:bg-[#1C332B] text-[#4B5E55] dark:text-[#9AB1A6] disabled:opacity-30 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                        >
                          {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onDuplicatePage(idx)}
                          title={t('שכפל דף', 'Duplicate page')}
                          className="w-7 h-7 rounded-lg hover:bg-[#ECFCCB]/70 dark:hover:bg-[#1E3B2E] text-[#093626] dark:text-[#A3E635] flex items-center justify-center cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {pages.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeletePage(idx)}
                            title={t('מחק דף', 'Delete page')}
                            className="w-7 h-7 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/45 text-red-600 dark:text-red-400 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
