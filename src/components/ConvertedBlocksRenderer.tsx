import React, { useState } from 'react';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import type {
  ConvertedDocBlock,
  DocumentVisualIntensity,
  DocumentVisualTheme,
  OrganicHighlightColor,
  PaperTone,
  SemanticCalloutKind,
  SemanticInkTone,
} from '../types';
import { getPaperPalette } from '../engine/paperStyles';
import { formatSmartLineBreaks } from '../engine/smartLineBreaker';
import { resolveDocumentVisualPalette } from '../engine/documentVisualEnricher';
import { PersonalInkText } from './PersonalInkText';
import { HandDrawnDiagram } from './HandDrawnDiagram';

interface ConvertedBlocksRendererProps {
  blocks: ConvertedDocBlock[];
  dna: HandwritingDNAStore;
  paperTone: PaperTone;
  lineStepPx: number;
  inkSizePx: number;
  slantDeg?: number;
  spacing?: 'compact' | 'medium' | 'wide';
  useVectorInk?: boolean;
  visualTheme?: DocumentVisualTheme;
  visualIntensity?: DocumentVisualIntensity;
  lang?: 'he' | 'en';
  /** Optional click handler on formulas (used in NotebookScreen for AI assist) */
  onSelectFormula?: (formula: string) => void;
  /** Optional handlers so users can accept, edit, or remove optional AI/template additions */
  onAcceptAddition?: (blockId: string) => void;
  onDismissAddition?: (blockId: string) => void;
  onEditAddition?: (blockId: string, patch: { title?: string; text?: string }) => void;
  /** Optional direct editing handlers for regular converted blocks on the A4 preview */
  onEditBlock?: (
    blockId: string,
    patch: { text?: string; formula?: string; items?: string[] },
  ) => void;
  onDeleteBlock?: (blockId: string) => void;
  onSetBlockHighlight?: (
    blockId: string,
    color: OrganicHighlightColor | undefined,
  ) => void;
  /** When true, unlearned glyphs render as clickable placeholders instead of invented strokes */
  strictAuthenticMode?: boolean;
  /** Opens Quick-Fill modal on the clicked missing character */
  onClickMissingChar?: (char: string) => void;
}

const CALLOUT_HIGHLIGHT_MAP: Record<SemanticCalloutKind, OrganicHighlightColor> = {
  definition: 'amber',
  theorem: 'lavender',
  warning: 'coral',
  example: 'sky',
  'warm-tip': 'mint',
};

const CALLOUT_ICON_MAP: Record<SemanticCalloutKind, string> = {
  definition: '✦',
  theorem: '§',
  warning: '!',
  example: '→',
  'warm-tip': '★',
};

const HIGHLIGHT_SWATCHES: Array<{
  color: OrganicHighlightColor | undefined;
  dot: string;
  labelHe: string;
  labelEn: string;
}> = [
  { color: undefined, dot: 'transparent', labelHe: 'ללא מרקר', labelEn: 'No highlight' },
  { color: 'amber', dot: '#FACC15', labelHe: 'צהוב', labelEn: 'Amber' },
  { color: 'mint', dot: '#4ADE80', labelHe: 'מנטה', labelEn: 'Mint' },
  { color: 'sky', dot: '#38BDF8', labelHe: 'תכלת', labelEn: 'Sky' },
  { color: 'coral', dot: '#FB7185', labelHe: 'ורוד', labelEn: 'Coral' },
  { color: 'lavender', dot: '#C084FC', labelHe: 'סגול', labelEn: 'Lavender' },
];

export function ConvertedBlocksRenderer({
  blocks,
  dna,
  paperTone,
  lineStepPx,
  inkSizePx,
  slantDeg = -1.5,
  spacing = 'medium',
  useVectorInk = true,
  visualTheme = 'warm-editorial',
  visualIntensity = 'balanced',
  lang = 'he',
  onSelectFormula,
  onAcceptAddition,
  onDismissAddition,
  onEditAddition,
  onEditBlock,
  onDeleteBlock,
  onSetBlockHighlight,
  strictAuthenticMode = false,
  onClickMissingChar,
}: ConvertedBlocksRendererProps) {
  const palette = getPaperPalette(paperTone);
  const visual = resolveDocumentVisualPalette(visualTheme, paperTone);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState('');
  const [editDraftTitle, setEditDraftTitle] = useState('');
  const [editingSourceBlockId, setEditingSourceBlockId] = useState<string | null>(null);
  const [sourceDraft, setSourceDraft] = useState('');
  const canEditBlocks = Boolean(onEditBlock || onDeleteBlock || onSetBlockHighlight);

  const resolveInkColor = (tone?: SemanticInkTone, fallback?: string): string => {
    if (tone && visual.inks[tone]) return visual.inks[tone];
    return fallback ?? visual.inks.default ?? palette.ink;
  };

  const renderInkOrFont = (
    text: string,
    opts?: {
      sizePx?: number;
      color?: string;
      centered?: boolean;
      boldFontFallback?: boolean;
    },
  ) => {
    const cleanText = formatSmartLineBreaks(text, lang !== 'en');
    const sz = opts?.sizePx ?? inkSizePx;
    const clr = opts?.color ?? visual.inks.default ?? palette.ink;

    if (useVectorInk) {
      return (
        <PersonalInkText
          text={cleanText}
          dna={dna}
          sizePx={sz}
          lineStepPx={lineStepPx}
          strictAuthenticMode={strictAuthenticMode}
          onClickMissingChar={onClickMissingChar}
          slantDeg={slantDeg}
          spacing={spacing}
          inkColor={clr}
          className={opts?.centered ? 'justify-center' : ''}
        />
      );
    }

    return (
      <div
        className={`font-hand-he whitespace-pre-line ${opts?.centered ? 'text-center' : 'text-start'} ${
          opts?.boldFontFallback ? 'font-bold' : ''
        }`}
        style={{
          color: clr,
          fontSize: `${Math.max(14, sz)}px`,
          lineHeight: `${lineStepPx}px`,
          transform: `skewX(${slantDeg}deg)`,
        }}
      >
        {cleanText}
      </div>
    );
  };

  const renderEditableSourceShell = (
    block: ConvertedDocBlock,
    key: string | number,
    children: React.ReactNode,
  ) => {
    if (!canEditBlocks || block.isGeneratedAddition) {
      return <React.Fragment key={key}>{children}</React.Fragment>;
    }
    const isEditing = editingSourceBlockId === block.id;
    const isList = block.type === 'bullets' || block.type === 'numbered';
    const isFormula = block.type === 'formula';
    const isEditableText =
      block.type === 'heading' ||
      block.type === 'subheading' ||
      block.type === 'paragraph' ||
      isList ||
      isFormula;

    const openEditor = () => {
      setEditingSourceBlockId(block.id);
      if (isFormula) {
        setSourceDraft(block.formula || '');
      } else if (isList) {
        setSourceDraft((block.items || []).join('\n'));
      } else {
        setSourceDraft(block.text || '');
      }
    };

    const saveEditor = () => {
      if (!onEditBlock) {
        setEditingSourceBlockId(null);
        return;
      }
      if (isFormula) {
        onEditBlock(block.id, { formula: sourceDraft.trim() });
      } else if (isList) {
        const nextItems = sourceDraft
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        onEditBlock(block.id, { items: nextItems });
      } else {
        onEditBlock(block.id, { text: sourceDraft.trim() });
      }
      setEditingSourceBlockId(null);
    };

    return (
      <div key={key} className="group/blk relative w-full">
        {isEditing ? (
          <div className="my-1 p-2.5 rounded-xl border border-[#84CC16] bg-white/95 dark:bg-[#0D1A15]/95 shadow-md space-y-2 no-print pointer-events-auto">
            {isFormula ? (
              <input
                type="text"
                dir="ltr"
                autoFocus
                value={sourceDraft}
                onChange={(e) => setSourceDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEditor();
                  if (e.key === 'Escape') setEditingSourceBlockId(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#11201B] text-xs font-mono-num text-[#112A20] dark:text-[#EAF3EE] focus:outline-none"
              />
            ) : (
              <textarea
                rows={isList ? Math.min(6, Math.max(2, (block.items?.length || 2))) : 2}
                autoFocus
                value={sourceDraft}
                onChange={(e) => setSourceDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingSourceBlockId(null);
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') saveEditor();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#11201B] text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none"
              />
            )}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-[#586A61] dark:text-[#9AB1A6]">
                {isList
                  ? lang === 'en'
                    ? 'One bullet per line'
                    : 'שורה לכל סעיף'
                  : lang === 'en'
                    ? 'Updates live in your handwriting'
                    : 'מתעדכן מיד בכתב היד שלך'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditingSourceBlockId(null)}
                  className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/10 text-[#4B5E55] dark:text-[#B4C8BE] cursor-pointer"
                >
                  {lang === 'en' ? 'Cancel' : 'ביטול'}
                </button>
                <button
                  type="button"
                  onClick={saveEditor}
                  className="px-2.5 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] font-semibold cursor-pointer"
                >
                  {lang === 'en' ? 'Save' : 'שמור'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="absolute -top-2.5 end-1 z-30 opacity-0 group-hover/blk:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/95 dark:bg-[#11201B]/95 border border-[#DFD8CA] dark:border-[#2A453B] shadow-md no-print pointer-events-auto">
              {onEditBlock && isEditableText && (
                <button
                  type="button"
                  onClick={openEditor}
                  title={lang === 'en' ? 'Edit block text' : 'ערוך טקסט'}
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-[#093626] dark:text-[#A3E635] hover:bg-[#E9F2DD] dark:hover:bg-[#193529] cursor-pointer"
                >
                  ✎ {lang === 'en' ? 'Edit' : 'ערוך'}
                </button>
              )}
              {onSetBlockHighlight && (
                <div className="flex items-center gap-0.5 px-1 border-s border-black/10 dark:border-white/10">
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.color || 'none'}
                      type="button"
                      onClick={() => onSetBlockHighlight(block.id, sw.color)}
                      title={lang === 'en' ? sw.labelEn : sw.labelHe}
                      className={`w-3.5 h-3.5 rounded-full border cursor-pointer transition-transform hover:scale-115 ${
                        block.highlightColor === sw.color
                          ? 'ring-1 ring-offset-1 ring-[#093626] dark:ring-[#A3E635]'
                          : 'border-black/25 dark:border-white/30'
                      }`}
                      style={{
                        backgroundColor: sw.dot,
                        backgroundImage: !sw.color
                          ? 'linear-gradient(135deg, transparent 42%, #DC2626 45%, #DC2626 55%, transparent 58%)'
                          : undefined,
                      }}
                    />
                  ))}
                </div>
              )}
              {onDeleteBlock && (
                <button
                  type="button"
                  onClick={() => onDeleteBlock(block.id)}
                  title={lang === 'en' ? 'Remove block' : 'מחק בלוק'}
                  className="px-1 py-0.5 rounded-full text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            {children}
          </>
        )}
      </div>
    );
  };

  /**
   * Renders an organic hand-drawn highlighter swipe behind key text blocks
   * while preserving strict lineStepPx alignment and legibility on both light & dark paper.
   */
  const renderOrganicHighlightWrap = (
    highlightColor: OrganicHighlightColor | undefined,
    marginTag: string | undefined,
    children: React.ReactNode,
  ) => {
    if (!highlightColor) return <>{children}</>;
    const hl = visual.highlights[highlightColor];
    return (
      <div
        className="relative w-full rounded-lg px-2.5 transition-colors"
        style={{
          backgroundImage: `linear-gradient(104deg, transparent 0%, ${hl.fill} 2.5%, ${hl.fill} 97%, transparent 100%)`,
          boxShadow: `inset 3px 0 0 ${hl.border}`,
        }}
      >
        {marginTag && visualIntensity !== 'minimal' && (
          <div className="flex items-center justify-end pointer-events-none" style={{ height: '0px' }}>
            <span
              className="relative -top-2.5 text-[10px] font-bold tracking-tight px-1.5 py-0.5 rounded-full select-none shadow-2xs"
              style={{
                backgroundColor: hl.badgeBg,
                color: hl.badgeText,
                border: `1px solid ${hl.border}`,
              }}
            >
              {marginTag}
            </span>
          </div>
        )}
        {children}
      </div>
    );
  };

  /**
   * Non-intrusive accept / edit / remove bar shown ONLY on optional generated additions
   * so students always remain in full control of what is source vs. addition.
   */
  const renderAdditionControls = (block: ConvertedDocBlock) => {
    if (!block.isGeneratedAddition) return null;
    if (!onAcceptAddition && !onDismissAddition && !onEditAddition) return null;
    const isEn = lang === 'en';
    const originLabel =
      block.additionOrigin === 'verified-template-diagram'
        ? isEn
          ? 'Verified sketch addition'
          : 'תוספת תרשים מאומת'
        : isEn
          ? 'Optional study note'
          : 'הערת למידה אופציונלית';

    return (
      <div className="flex items-center justify-between gap-2 px-2 py-1 text-[10px] border-b border-dashed border-black/10 dark:border-white/10 no-print">
        <span className="font-semibold opacity-75">
          ✦ {originLabel}
          {block.additionAccepted ? (isEn ? ' · Saved' : ' · אושר') : ''}
        </span>
        <div className="flex items-center gap-1.5">
          {onAcceptAddition && !block.additionAccepted && (
            <button
              type="button"
              onClick={() => onAcceptAddition(block.id)}
              className="px-1.5 py-0.5 rounded bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-800 dark:text-emerald-200 font-semibold cursor-pointer"
            >
              {isEn ? 'Accept' : 'אשר'}
            </button>
          )}
          {onEditAddition && editingId !== block.id && (
            <button
              type="button"
              onClick={() => {
                setEditingId(block.id);
                setEditDraftTitle(block.calloutTitle || block.diagram?.title || '');
                setEditDraftText(block.text || '');
              }}
              className="px-1.5 py-0.5 rounded bg-amber-600/15 hover:bg-amber-600/25 text-amber-900 dark:text-amber-200 font-semibold cursor-pointer"
            >
              {isEn ? 'Edit' : 'ערוך'}
            </button>
          )}
          {onDismissAddition && (
            <button
              type="button"
              onClick={() => onDismissAddition(block.id)}
              className="px-1.5 py-0.5 rounded bg-rose-600/15 hover:bg-rose-600/25 text-rose-800 dark:text-rose-200 font-semibold cursor-pointer"
            >
              {isEn ? 'Remove' : 'הסר'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full text-start">
      {blocks.map((block, bIdx) => {
        if (block.type === 'heading' && block.text?.trim()) {
          const headingColor = resolveInkColor(block.inkTone || 'indigo', palette.headingInk);
          return renderEditableSourceShell(
            block,
            block.id || bIdx,
            <div data-ink-content={block.text.trim()} className="w-full">
              <div
                className="flex flex-col items-center justify-end overflow-visible"
                style={{ minHeight: `${lineStepPx}px` }}
              >
                {renderInkOrFont(block.text, {
                  sizePx: Math.min(Math.round(lineStepPx * 1.12), inkSizePx + 6),
                  color: headingColor,
                  centered: true,
                  boldFontFallback: true,
                })}
              </div>
              <div
                className="flex items-start justify-center"
                style={{ height: `${lineStepPx}px` }}
                aria-hidden="true"
              >
                <svg viewBox="0 0 210 14" className="w-44 h-3.5 overflow-visible mt-0.5">
                  <path
                    d="M 8 6 Q 105 1 202 6"
                    fill="none"
                    stroke={visual.headingUnderlinePrimary}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  {visualTheme !== 'classic-ink' && (
                    <path
                      d="M 38 11 Q 105 7.5 172 11"
                      fill="none"
                      stroke={visual.headingUnderlineSecondary}
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      opacity="0.72"
                    />
                  )}
                </svg>
              </div>
            </div>,
          );
        }

        if (block.type === 'subheading' && block.text?.trim()) {
          const subColor = resolveInkColor(block.inkTone || 'terracotta', palette.headingInk);
          const subHighlight =
            block.highlightColor ||
            (visualTheme !== 'classic-ink' && visualIntensity === 'rich' ? 'amber' : undefined);
          return renderEditableSourceShell(
            block,
            block.id || bIdx,
            <div
              data-ink-content={block.text.trim()}
              className="w-full"
              style={{
                boxShadow: subHighlight ? undefined : `inset 0 -1.5px 0 ${palette.borderColor}`,
                minHeight: `${lineStepPx}px`,
              }}
            >
              {renderOrganicHighlightWrap(
                subHighlight,
                block.marginTag,
                renderInkOrFont(block.text, {
                  sizePx: Math.min(Math.round(lineStepPx * 1.02), inkSizePx + 2),
                  color: subColor,
                  boldFontFallback: true,
                }),
              )}
            </div>,
          );
        }

        if (block.type === 'paragraph' && block.text?.trim()) {
          const pColor = resolveInkColor(block.inkTone, visual.inks.default);
          return renderEditableSourceShell(
            block,
            block.id || bIdx,
            <div data-ink-content={block.text.trim()} className="w-full">
              {renderOrganicHighlightWrap(
                block.highlightColor,
                block.marginTag,
                renderInkOrFont(block.text, { color: pColor }),
              )}
            </div>,
          );
        }

        if ((block.type === 'bullets' || block.type === 'numbered') && Array.isArray(block.items)) {
          const validItems = block.items.filter((it) => it && it.trim());
          if (validItems.length === 0) return null;
          const itemColor = resolveInkColor(block.inkTone, visual.inks.default);
          return renderEditableSourceShell(
            block,
            block.id || bIdx,
            <div className="w-full">
              {renderOrganicHighlightWrap(
                block.highlightColor,
                block.marginTag,
                <>
                  {validItems.map((item, idx) => (
                    <div
                      key={idx}
                      data-ink-content={item.trim()}
                      className="flex items-start gap-2 w-full"
                    >
                      <span
                        className="shrink-0 font-hand-he font-bold select-none flex items-end pb-[3px]"
                        style={{
                          height: `${lineStepPx}px`,
                          lineHeight: `${Math.round(lineStepPx * 0.65)}px`,
                          color: visual.bulletCycle[idx % visual.bulletCycle.length],
                          minWidth: block.type === 'numbered' ? '20px' : '12px',
                        }}
                      >
                        {block.type === 'numbered' ? `${idx + 1}.` : '•'}
                      </span>
                      <div className="flex-1 min-w-0">
                        {renderInkOrFont(item, { color: itemColor })}
                      </div>
                    </div>
                  ))}
                </>,
              )}
            </div>,
          );
        }

        if (block.type === 'formula' && block.formula?.trim()) {
          const hlKey = block.highlightColor || 'mint';
          const hl = visual.highlights[hlKey];
          const formulaInkColor = resolveInkColor(block.inkTone || 'cobalt', palette.formulaInk);
          return renderEditableSourceShell(
            block,
            block.id || bIdx,
            <div
              className="w-full flex items-center justify-center relative"
              style={{ height: `${lineStepPx * 2}px` }}
            >
              <div
                dir="ltr"
                data-ink-content={block.formula.trim()}
                onClick={
                  onSelectFormula ? () => onSelectFormula(block.formula || '') : undefined
                }
                style={{
                  height: `${Math.max(42, Math.round(lineStepPx * 1.48))}px`,
                  backgroundColor: block.highlightColor ? hl.fill : palette.eqBoxBg,
                  borderColor: block.highlightColor ? hl.border : palette.eqBoxBorder,
                }}
                className={`border-2 rounded-xl px-5 flex items-center justify-center max-w-full overflow-x-auto transition-colors ${
                  onSelectFormula ? 'cursor-pointer hover:border-[#84CC16]' : ''
                }`}
              >
                <PersonalInkText
                  text={block.formula.trim()}
                  dna={dna}
                  sizePx={Math.min(Math.round(lineStepPx * 0.96), inkSizePx + 2)}
                  lineStepPx={lineStepPx}
                  strictAuthenticMode={strictAuthenticMode}
                  onClickMissingChar={onClickMissingChar}
                  slantDeg={slantDeg}
                  spacing={spacing}
                  inkColor={formulaInkColor}
                  className="justify-center"
                />
              </div>
              {block.formulaLabel?.trim() && (
                <span
                  className="font-mono-num text-xs ms-2 shrink-0 px-1.5 py-0.5 rounded-md"
                  style={{
                    color: hl.badgeText,
                    backgroundColor: hl.badgeBg,
                  }}
                >
                  {block.formulaLabel}
                </span>
              )}
            </div>,
          );
        }

        if (block.type === 'table' && (block.headers?.length || block.rows?.length)) {
          const headers = Array.isArray(block.headers) ? block.headers : [];
          const rows = Array.isArray(block.rows) ? block.rows : [];
          const colCount = Math.max(
            headers.length,
            ...rows.map((r) => (Array.isArray(r) ? r.length : 0)),
            1,
          );
          return (
            <div key={block.id || bIdx} className="w-full overflow-x-auto">
              <table
                className="w-full border-collapse text-start rounded-lg overflow-hidden"
                style={{ borderColor: palette.borderColor }}
              >
                {headers.length > 0 && (
                  <thead>
                    <tr
                      style={{
                        backgroundColor:
                          visualTheme === 'classic-ink'
                            ? palette.eqBoxBg
                            : visual.highlights.amber.fill,
                        boxShadow: `inset 0 -1.5px 0 ${palette.borderColor}`,
                      }}
                    >
                      {Array.from({ length: colCount }).map((_, cIdx) => (
                        <th
                          key={cIdx}
                          className="px-2.5 align-bottom font-semibold p-0"
                          style={{
                            minHeight: `${lineStepPx}px`,
                            boxShadow:
                              cIdx > 0 ? `inset 1px 0 0 ${palette.borderColor}` : undefined,
                          }}
                        >
                          {renderInkOrFont(headers[cIdx] || '', {
                            sizePx: Math.max(13, inkSizePx - 2),
                            color: resolveInkColor('indigo', palette.headingInk),
                            boldFontFallback: true,
                          })}
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      style={{
                        boxShadow: `inset 0 -1px 0 ${palette.borderColor}`,
                      }}
                    >
                      {Array.from({ length: colCount }).map((_, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-2.5 align-bottom p-0"
                          style={{
                            minHeight: `${lineStepPx}px`,
                            boxShadow:
                              cIdx > 0 ? `inset 1px 0 0 ${palette.borderColor}` : undefined,
                          }}
                        >
                          {renderInkOrFont((Array.isArray(row) ? row[cIdx] : '') || '', {
                            sizePx: Math.max(13, inkSizePx - 2),
                            color: visual.inks.default,
                          })}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'callout' && (block.text?.trim() || block.calloutTitle?.trim())) {
          const kind: SemanticCalloutKind = block.calloutKind || 'definition';
          const hlKey = block.highlightColor || CALLOUT_HIGHLIGHT_MAP[kind];
          const hl = visual.highlights[hlKey];
          const calloutTitleColor = resolveInkColor(block.inkTone || 'indigo', palette.headingInk);
          const isEditingThis = editingId === block.id;

          return (
            <div
              key={block.id || bIdx}
              data-ink-content={[block.calloutTitle, block.text].filter(Boolean).join(' — ')}
              className="w-full rounded-xl ring-1 ring-inset overflow-hidden"
              style={{
                backgroundColor: visualTheme === 'classic-ink' ? palette.noteCardBg : hl.fill,
                ['--tw-ring-color' as string]:
                  visualTheme === 'classic-ink' ? palette.noteCardBorder : hl.border,
                boxShadow: `inset 4px 0 0 ${hl.border}`,
              }}
            >
              {renderAdditionControls(block)}
              <div className="px-3.5">
                {isEditingThis ? (
                  <div className="py-2 space-y-1.5 no-print">
                    <input
                      type="text"
                      value={editDraftTitle}
                      onChange={(e) => setEditDraftTitle(e.target.value)}
                      className="w-full px-2 py-1 text-xs rounded border border-black/20 bg-white/90 text-slate-900"
                      placeholder={lang === 'en' ? 'Title' : 'כותרת'}
                    />
                    <textarea
                      rows={2}
                      value={editDraftText}
                      onChange={(e) => setEditDraftText(e.target.value)}
                      className="w-full px-2 py-1 text-xs rounded border border-black/20 bg-white/90 text-slate-900"
                    />
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-0.5 text-[11px] rounded bg-black/10 cursor-pointer"
                      >
                        {lang === 'en' ? 'Cancel' : 'ביטול'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onEditAddition?.(block.id, {
                            title: editDraftTitle.trim(),
                            text: editDraftText.trim(),
                          });
                          setEditingId(null);
                        }}
                        className="px-2 py-0.5 text-[11px] rounded bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        {lang === 'en' ? 'Save' : 'שמור'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {block.calloutTitle?.trim() && (
                      <div
                        className="flex items-end justify-between gap-2"
                        style={{ minHeight: `${lineStepPx}px` }}
                      >
                        <div className="flex items-end gap-1.5 min-w-0 flex-1">
                          <span
                            className="shrink-0 text-xs font-bold pb-[4px] select-none"
                            style={{ color: hl.badgeText }}
                            aria-hidden="true"
                          >
                            {CALLOUT_ICON_MAP[kind]}
                          </span>
                          <div className="min-w-0 flex-1">
                            {renderInkOrFont(block.calloutTitle, {
                              sizePx: Math.max(14, inkSizePx),
                              color: calloutTitleColor,
                              boldFontFallback: true,
                            })}
                          </div>
                        </div>
                        {block.marginTag && (
                          <span
                            className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 mb-1 rounded-full select-none"
                            style={{ backgroundColor: hl.badgeBg, color: hl.badgeText }}
                          >
                            {block.marginTag}
                          </span>
                        )}
                      </div>
                    )}
                    {block.text?.trim() && (
                      <div>{renderInkOrFont(block.text, { color: visual.inks.default })}</div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        }

        if (block.type === 'diagram' && block.diagram) {
          const isEditingThis = editingId === block.id;
          return (
            <div
              key={block.id || bIdx}
              className={`w-full ${
                block.isGeneratedAddition
                  ? 'rounded-xl ring-1 ring-inset ring-amber-500/30 bg-amber-50/25 dark:bg-amber-950/15 overflow-hidden'
                  : ''
              }`}
            >
              {renderAdditionControls(block)}
              {isEditingThis && (
                <div className="px-3 py-2 flex items-center gap-2 no-print">
                  <input
                    type="text"
                    value={editDraftTitle}
                    onChange={(e) => setEditDraftTitle(e.target.value)}
                    className="flex-1 px-2 py-1 text-xs rounded border border-black/20 bg-white/90 text-slate-900"
                    placeholder={lang === 'en' ? 'Diagram title' : 'כותרת התרשים'}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onEditAddition?.(block.id, { title: editDraftTitle.trim() });
                      setEditingId(null);
                    }}
                    className="px-2 py-0.5 text-[11px] rounded bg-emerald-700 text-white font-semibold cursor-pointer"
                  >
                    {lang === 'en' ? 'Save' : 'שמור'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="px-2 py-0.5 text-[11px] rounded bg-black/10 cursor-pointer"
                  >
                    {lang === 'en' ? 'Cancel' : 'ביטול'}
                  </button>
                </div>
              )}
              <div className={block.isGeneratedAddition ? 'px-2 pb-1' : ''}>
                <HandDrawnDiagram
                  spec={block.diagram}
                  dna={dna}
                  paperTone={paperTone}
                  lineStepPx={lineStepPx}
                  inkSizePx={inkSizePx}
                  slantDeg={slantDeg}
                  useVectorInk={useVectorInk}
                />
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
