import React, { useRef, useState } from 'react';
import {
  Edit3,
  FileText,
  Mic,
  Move,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import type { PaperPalette } from '../engine/paperStyles';
import type { NotebookPageObject, PaperTone } from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import { PersonalInkText } from './PersonalInkText';
import { HandDrawnDiagram } from './HandDrawnDiagram';

interface NotebookObjectsLayerProps {
  objects: NotebookPageObject[];
  dnaStore: HandwritingDNAStore;
  paperPalette: PaperPalette;
  paperTone?: PaperTone;
  lineStepPx?: number;
  inkSizePx?: number;
  interactive: boolean;
  showCornerHandle?: boolean;
  zoomPct: number;
  selectedId: string | null;
  autoEditId?: string | null;
  onClearAutoEdit?: () => void;
  onBeginUndoAction?: () => void;
  onSelectObject: (id: string | null) => void;
  onUpdateObject: (id: string, patch: Partial<NotebookPageObject>) => void;
  onDeleteObject: (id: string) => void;
  onAskInkAboutObject?: (obj: NotebookPageObject) => void;
  onSwitchToPen?: () => void;
}

const MATH_SYMBOLS = ['θ', '∇', 'α', '√x', '∑', '∫', 'π', '→', '≤', '≠', 'L(θ)'];

export function NotebookObjectsLayer({
  objects,
  dnaStore,
  paperPalette,
  paperTone = 'cream',
  lineStepPx = 36,
  inkSizePx = 20,
  interactive,
  showCornerHandle = false,
  zoomPct,
  selectedId,
  autoEditId = null,
  onClearAutoEdit,
  onBeginUndoAction,
  onSelectObject,
  onUpdateObject,
  onDeleteObject,
  onAskInkAboutObject,
  onSwitchToPen,
}: NotebookObjectsLayerProps) {
  const { t } = useLanguage();
  const [editingId, setEditingId] = useState<string | null>(null);
  const effectiveEditingId = autoEditId || editingId;
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    pushedUndo: boolean;
  } | null>(null);

  if (!objects || objects.length === 0) return null;

  const scale = zoomPct / 100 || 1;

  const beginPointerOp = (
    e: React.PointerEvent,
    obj: NotebookPageObject,
    mode: 'move' | 'resize',
    forceAllow = false,
  ) => {
    if (!interactive && !forceAllow && selectedId !== obj.id) return;
    e.stopPropagation();
    onSelectObject(obj.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      id: obj.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: obj.x,
      origY: obj.y,
      origW: obj.width,
      origH: obj.height,
      pushedUndo: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const dx = (e.clientX - drag.startClientX) / scale;
    const dy = (e.clientY - drag.startClientY) / scale;
    if (!drag.pushedUndo && (Math.abs(dx) >= 3 || Math.abs(dy) >= 3)) {
      drag.pushedUndo = true;
      onBeginUndoAction?.();
    }
    if (drag.mode === 'move') {
      const nextX = Math.max(24, Math.min(818 - drag.origW - 24, Math.round(drag.origX + dx)));
      const nextY = Math.max(24, Math.min(1157 - drag.origH - 24, Math.round(drag.origY + dy)));
      onUpdateObject(drag.id, { x: nextX, y: nextY });
    } else {
      const nextW = Math.max(140, Math.min(760, Math.round(drag.origW + dx)));
      const nextH = Math.max(56, Math.min(620, Math.round(drag.origH + dy)));
      onUpdateObject(drag.id, { width: nextW, height: nextH });
    }
  };

  const endPointerOp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  };

  return (
    <div
      className="absolute inset-0 z-25 pointer-events-none"
      onPointerMove={handlePointerMove}
      onPointerUp={endPointerOp}
    >
      {objects.map((obj) => {
        const isSelected = selectedId === obj.id;
        const isEditing = effectiveEditingId === obj.id;
        const stopEditing = () => {
          setEditingId(null);
          if (autoEditId === obj.id) onClearAutoEdit?.();
        };

        return (
          <div
            key={obj.id}
            style={{
              left: `${obj.x}px`,
              top: `${obj.y}px`,
              width: `${obj.width}px`,
              height: `${obj.height}px`,
            }}
            onClick={(e) => {
              if (!interactive && !isSelected) return;
              e.stopPropagation();
              onSelectObject(obj.id);
              if (interactive && obj.kind === 'text' && !isEditing) {
                setEditingId(obj.id);
              }
            }}
            onDoubleClick={(e) => {
              if (!interactive && !isSelected) return;
              e.stopPropagation();
              setEditingId(obj.id);
            }}
            className={`group/obj absolute rounded-2xl transition-shadow ${
              interactive || isSelected ? 'pointer-events-auto' : 'pointer-events-none'
            } ${
              isSelected
                ? 'ring-2 ring-[#84CC16] shadow-[0_12px_30px_rgba(9,54,38,0.16)]'
                : interactive
                  ? 'hover:ring-1 hover:ring-[#84CC16]/60'
                  : ''
            }`}
          >
            {/* Compact Corner Handle (interactive even while Pen is active so user can always grab/edit an object) */}
            {showCornerHandle && !isSelected && (
              <button
                type="button"
                onPointerDown={(e) => beginPointerOp(e, obj, 'move', true)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectObject(obj.id);
                }}
                title={t('בחר או הזז אובייקט', 'Select or move object')}
                aria-label={t('בחר או הזז אובייקט', 'Select or move object')}
                className="touch-none pointer-events-auto absolute -top-2.5 start-2 z-40 h-6 px-2 rounded-full bg-white/95 border border-[#D9D1C0] shadow-xs flex items-center gap-1 text-[10px] font-semibold text-[#3B5247] opacity-75 hover:opacity-100 [@media(hover:none)]:opacity-95 hover:border-[#84CC16] hover:text-[#093626] transition-opacity cursor-grab active:cursor-grabbing no-print"
              >
                <Move className="w-2.5 h-2.5" />
              </button>
            )}

            {/* Selection Action Strip (hidden on print/export & while inactive) */}
            {isSelected && (interactive || showCornerHandle) && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute -top-9 end-0 z-40 flex items-center gap-1 rounded-xl bg-white/95 backdrop-blur-md border border-[#DFD8CA] shadow-md px-1.5 py-1 no-print"
              >
                <button
                  type="button"
                  onPointerDown={(e) => beginPointerOp(e, obj, 'move', true)}
                  title={t('גרור להזזה', 'Drag to move')}
                  className="touch-none p-1 rounded-lg hover:bg-[#F4F1EA] text-[#4B5E55] cursor-grab active:cursor-grabbing"
                >
                  <Move className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => (isEditing ? stopEditing() : setEditingId(obj.id))}
                  title={t('ערוך תוכן', 'Edit content')}
                  className={`p-1 rounded-lg cursor-pointer ${
                    isEditing ? 'bg-[#ECFCCB] text-[#093626]' : 'hover:bg-[#F4F1EA] text-[#4B5E55]'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                {onAskInkAboutObject && (
                  <button
                    type="button"
                    onClick={() => onAskInkAboutObject(obj)}
                    title={t('שאל את Ink על האובייקט', 'Ask Ink about this object')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ECFCCB] hover:bg-[#D9F99D] text-[11px] font-bold text-[#093626] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-[#65A30D]" />
                    <span>{t('Ink', 'Ink')}</span>
                  </button>
                )}
                {onSwitchToPen && (
                  <button
                    type="button"
                    onClick={() => {
                      stopEditing();
                      onSwitchToPen();
                    }}
                    title={t('חזור לכתיבה בעט', 'Back to Pen')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F4F1EA] hover:bg-[#E7E2D5] text-[11px] font-semibold text-[#093626] cursor-pointer"
                  >
                    <PenLine className="w-3 h-3" />
                    <span className="hidden sm:inline">{t('עט', 'Pen')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onBeginUndoAction?.();
                    onDeleteObject(obj.id);
                  }}
                  title={t('מחק מהדף', 'Delete object')}
                  className="p-1 rounded-lg hover:bg-red-50 text-red-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* 1. FORMULA OBJECT */}
            {obj.kind === 'formula' && (
              <div
                onPointerDown={(e) => {
                  if (!isEditing) beginPointerOp(e, obj, 'move', isSelected);
                }}
                style={{
                  backgroundColor: paperPalette.eqBoxBg,
                  borderColor: isSelected ? '#84CC16' : paperPalette.borderColor,
                }}
                className="w-full h-full rounded-2xl border px-4 py-2 flex flex-col justify-center cursor-move"
              >
                {isEditing ? (
                  <div className="space-y-1.5 no-print" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="text"
                      dir="ltr"
                      autoFocus
                      value={obj.formula || ''}
                      onChange={(e) => onUpdateObject(obj.id, { formula: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') stopEditing();
                      }}
                      className="w-full rounded-lg border border-[#84CC16] bg-white px-2.5 py-1 text-sm font-math text-[#093626] text-center focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {MATH_SYMBOLS.map((sym) => (
                        <button
                          key={sym}
                          type="button"
                          onClick={() =>
                            onUpdateObject(obj.id, { formula: `${obj.formula || ''} ${sym}`.trim() })
                          }
                          className="px-1.5 py-0.5 rounded bg-[#F4F1EA] hover:bg-[#ECFCCB] text-[11px] font-math text-[#093626] cursor-pointer"
                        >
                          {sym}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={stopEditing}
                        className="px-2 py-0.5 rounded bg-[#093626] text-white text-[10px] font-semibold cursor-pointer"
                      >
                        {t('סיום', 'Done')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div dir="ltr" className="text-center overflow-hidden">
                    <PersonalInkText
                      text={obj.formula || 'θ_{t+1} = θ_t − α∇L(θ_t)'}
                      dna={dnaStore}
                      sizePx={22}
                      lineStepPx={34}
                      inkColor={paperPalette.formulaInk}
                      className="justify-center"
                    />
                  </div>
                )}
              </div>
            )}

            {/* 2. IMAGE OBJECT */}
            {obj.kind === 'image' && (
              <div
                onPointerDown={(e) => beginPointerOp(e, obj, 'move', isSelected)}
                className="w-full h-full rounded-2xl overflow-hidden border border-[#DFD8CA] bg-white/80 flex flex-col cursor-move"
              >
                {obj.imageDataUrl ? (
                  <img
                    src={obj.imageDataUrl}
                    alt={obj.caption || t('תמונה במחברת', 'Notebook photo')}
                    className="w-full flex-1 object-contain min-h-0 pointer-events-none select-none"
                  />
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#6B7280]">
                    {t('תמונה', 'Image')}
                  </div>
                )}
              </div>
            )}

            {/* 3. TABLE OBJECT */}
            {obj.kind === 'table' && (
              <div
                onPointerDown={(e) => {
                  if (!isEditing) beginPointerOp(e, obj, 'move', isSelected);
                }}
                style={{
                  backgroundColor: paperPalette.isDark
                    ? 'rgba(20, 33, 27, 0.92)'
                    : 'rgba(255, 255, 255, 0.86)',
                  borderColor: paperPalette.borderColor,
                  color: paperPalette.ink,
                }}
                className="w-full h-full rounded-xl border overflow-hidden flex flex-col cursor-move"
              >
                <table className="w-full h-full border-collapse text-xs font-mono-num">
                  {obj.tableHeaders && obj.tableHeaders.length > 0 && (
                    <thead>
                      <tr style={{ backgroundColor: paperPalette.eqBoxBg }}>
                        {obj.tableHeaders.map((h, cIdx) => (
                          <th
                            key={cIdx}
                            className="border border-[#DFD8CA] px-1.5 py-1 font-bold text-center"
                          >
                            {isEditing ? (
                              <input
                                type="text"
                                value={h}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  const next = [...(obj.tableHeaders || [])];
                                  next[cIdx] = e.target.value;
                                  onUpdateObject(obj.id, { tableHeaders: next });
                                }}
                                className="w-full bg-transparent text-center focus:outline-none focus:bg-white rounded"
                              />
                            ) : (
                              h
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {(obj.tableRows || []).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="border border-[#DFD8CA] px-1.5 py-1 text-center"
                          >
                            {isEditing ? (
                              <input
                                type="text"
                                value={cell}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => {
                                  const nextRows = (obj.tableRows || []).map((r, ri) =>
                                    ri === rIdx
                                      ? r.map((cv, ci) => (ci === cIdx ? e.target.value : cv))
                                      : r,
                                  );
                                  onUpdateObject(obj.id, { tableRows: nextRows });
                                }}
                                className="w-full bg-transparent text-center focus:outline-none focus:bg-white rounded"
                              />
                            ) : (
                              cell
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {isEditing && interactive && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center justify-between px-2 py-1 bg-[#F4F1EA] border-t border-[#DFD8CA] text-[10px] no-print"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const cols = obj.tableHeaders?.length || obj.tableRows?.[0]?.length || 3;
                        onUpdateObject(obj.id, {
                          tableRows: [...(obj.tableRows || []), Array(cols).fill('—')],
                        });
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#093626] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      {t('שורה', 'Row')}
                    </button>
                    <button
                      type="button"
                      onClick={stopEditing}
                      className="px-2 py-0.5 rounded bg-[#093626] text-white font-semibold cursor-pointer"
                    >
                      {t('סיום', 'Done')}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 4. CHART / COORDINATE PLOT OBJECT */}
            {obj.kind === 'chart' && (
              <div
                onPointerDown={(e) => {
                  if (!isEditing) beginPointerOp(e, obj, 'move', isSelected);
                }}
                style={{ color: paperPalette.ink }}
                className="w-full h-full rounded-2xl bg-white/55 border border-[#DFD8CA]/80 p-2.5 flex flex-col cursor-move"
              >
                <div className="flex items-center justify-between gap-2 px-1 mb-1">
                  {isEditing && (interactive || showCornerHandle) ? (
                    <input
                      type="text"
                      dir="auto"
                      value={obj.chartTitle || ''}
                      placeholder="L(θ)"
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onUpdateObject(obj.id, { chartTitle: e.target.value })}
                      className="w-28 px-1.5 py-0.5 rounded bg-white border border-[#84CC16] font-math text-xs font-bold text-[#093626] focus:outline-none no-print"
                    />
                  ) : (
                    <span className="font-math italic font-bold text-sm" style={{ color: paperPalette.headingInk }}>
                      {obj.chartTitle || 'L(θ)'}
                    </span>
                  )}
                  {isEditing && (interactive || showCornerHandle) && (
                    <div className="flex items-center gap-1 no-print" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateObject(obj.id, {
                            chartType: obj.chartType === 'bar' ? 'curve' : 'bar',
                          })
                        }
                        className="px-2 py-0.5 rounded bg-[#ECFCCB] text-[10px] font-bold text-[#093626] cursor-pointer"
                      >
                        {obj.chartType === 'bar' ? t('קו', 'Curve') : t('עמודות', 'Bars')}
                      </button>
                      <button
                        type="button"
                        onClick={stopEditing}
                        className="px-2 py-0.5 rounded bg-[#093626] text-white text-[10px] font-semibold cursor-pointer"
                      >
                        {t('סיום', 'Done')}
                      </button>
                    </div>
                  )}
                </div>

                {(() => {
                  const pts = obj.chartPoints || [
                    { x: 0, y: 2.84 },
                    { x: 1, y: 1.67 },
                    { x: 2, y: 1.02 },
                    { x: 3, y: 0.96 },
                  ];
                  const maxY = Math.max(...pts.map((p) => p.y), 1) * 1.18;
                  const minX = Math.min(...pts.map((p) => p.x));
                  const maxX = Math.max(...pts.map((p) => p.x), minX + 1);
                  const w = 260;
                  const h = 150;
                  const padL = 22;
                  const padB = 20;
                  const padT = 10;
                  const padR = 16;
                  const pw = w - padL - padR;
                  const ph = h - padT - padB;
                  const coords = pts.map((pt) => ({
                    cx: padL + ((pt.x - minX) / (maxX - minX)) * (pw - 24) + 12,
                    cy: padT + ph - (pt.y / maxY) * (ph - 12) - 4,
                    raw: pt,
                  }));
                  const polylineStr = coords.map((c) => `${c.cx},${c.cy}`).join(' ');
                  return (
                    <svg viewBox={`0 0 ${w} ${h}`} className="w-full flex-1 min-h-0">
                      <rect
                        x={padL}
                        y={padT}
                        width={pw}
                        height={ph}
                        fill="rgba(220, 238, 194, 0.28)"
                        rx="4"
                      />
                      {[0.25, 0.5, 0.75].map((f) => (
                        <React.Fragment key={f}>
                          <line
                            x1={padL}
                            y1={padT + ph * f}
                            x2={padL + pw}
                            y2={padT + ph * f}
                            stroke="rgba(130, 120, 100, 0.2)"
                            strokeWidth="0.8"
                          />
                          <line
                            x1={padL + pw * f}
                            y1={padT}
                            x2={padL + pw * f}
                            y2={padT + ph}
                            stroke="rgba(130, 120, 100, 0.2)"
                            strokeWidth="0.8"
                          />
                        </React.Fragment>
                      ))}
                      {/* Axes */}
                      <line x1={padL} y1={padT + ph} x2={padL} y2={padT - 4} stroke={paperPalette.ink} strokeWidth="1.6" />
                      <line x1={padL} y1={padT + ph} x2={padL + pw + 4} y2={padT + ph} stroke={paperPalette.ink} strokeWidth="1.6" />
                      {obj.chartType === 'bar' ? (
                        coords.map((c, idx) => (
                          <rect
                            key={idx}
                            x={c.cx - 10}
                            y={c.cy}
                            width="20"
                            height={Math.max(4, padT + ph - c.cy)}
                            rx="4"
                            fill="#84CC16"
                            stroke="#093626"
                            strokeWidth="1.2"
                          />
                        ))
                      ) : (
                        <>
                          <polyline
                            fill="none"
                            stroke={paperPalette.headingInk}
                            strokeWidth="2.4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={polylineStr}
                          />
                          {coords.map((c, idx) => (
                            <circle
                              key={idx}
                              cx={c.cx}
                              cy={c.cy}
                              r="4.2"
                              fill="#84CC16"
                              stroke="#093626"
                              strokeWidth="1.5"
                            />
                          ))}
                        </>
                      )}
                      <text
                        x={padL + pw + 6}
                        y={padT + ph + 4}
                        fontSize="11"
                        fontStyle="italic"
                        fill={paperPalette.ink}
                      >
                        {obj.chartXLabel || 'θ'}
                      </text>
                    </svg>
                  );
                })()}
              </div>
            )}

            {/* 5. PERSONAL TEXT BOX */}
            {obj.kind === 'text' && (
              <div
                data-ink-object-id={obj.id}
                onPointerDown={(e) => {
                  if (!isEditing) beginPointerOp(e, obj, 'move', isSelected);
                }}
                style={{
                  backgroundColor: isEditing
                    ? 'rgba(255,255,255,0.92)'
                    : isSelected
                      ? 'rgba(255,255,255,0.72)'
                      : obj.inkAuthored
                        ? 'transparent'
                        : 'rgba(255,255,255,0.22)',
                  borderColor: isSelected
                    ? '#84CC16'
                    : obj.inkAuthored
                      ? 'transparent'
                      : 'rgba(180,170,150,0.4)',
                }}
                className={`w-full h-full rounded-xl border px-3 ${
                  obj.inkAuthored && !isEditing ? 'py-0' : 'py-1.5'
                } cursor-move overflow-hidden`}
              >
                {isEditing ? (
                  <div
                    className="h-full flex flex-col gap-1 no-print"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <textarea
                      autoFocus
                      dir="auto"
                      placeholder={t('כתוב כאן הערה בכתב ידך...', 'Write a note in your handwriting...')}
                      value={obj.text || ''}
                      onChange={(e) => onUpdateObject(obj.id, { text: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
                          stopEditing();
                        }
                      }}
                      className="w-full flex-1 bg-white rounded-lg border border-[#84CC16] p-1.5 text-xs text-[#112A20] resize-none focus:outline-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[#586A61]">
                        {t('יומר אוטומטית לכתב ידך', 'Renders in your ink')}
                      </span>
                      <button
                        type="button"
                        onClick={stopEditing}
                        className="px-2.5 py-0.5 rounded bg-[#093626] text-white text-[10px] font-semibold cursor-pointer"
                      >
                        {t('שמור', 'Save')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <PersonalInkText
                    text={obj.text || t('לחצו פעמיים לעריכה בכתב ידך', 'Double-click to edit in your handwriting')}
                    dna={dnaStore}
                    sizePx={obj.inkAuthored ? inkSizePx : Math.min(20, inkSizePx)}
                    lineStepPx={lineStepPx}
                    inkColor={obj.color || paperPalette.ink}
                  />
                )}
              </div>
            )}

            {/* 5b. DIAGRAM OBJECT (authored cleanly via Ink Gesture) */}
            {obj.kind === 'diagram' && obj.diagram && (
              <div
                onPointerDown={(e) => beginPointerOp(e, obj, 'move', isSelected)}
                className="w-full h-full rounded-2xl overflow-hidden cursor-move p-1 bg-white/40 border border-[#DFD8CA]/60"
              >
                <HandDrawnDiagram
                  spec={obj.diagram}
                  dna={dnaStore}
                  paperTone={paperTone}
                  lineStepPx={Math.max(24, Math.round(lineStepPx * 0.85))}
                  inkSizePx={Math.max(13, inkSizePx - 4)}
                />
              </div>
            )}

            {/* 6. ATTACHMENT / RECORDING CARD */}
            {(obj.kind === 'attachment' || obj.kind === 'recording') && (
              <div
                onPointerDown={(e) => beginPointerOp(e, obj, 'move', isSelected)}
                style={{
                  backgroundColor: paperPalette.noteCardBg,
                  borderColor: paperPalette.noteCardBorder,
                  color: paperPalette.ink,
                }}
                className="w-full h-full rounded-xl border px-3 py-2 flex items-center gap-2.5 cursor-move"
              >
                <div className="w-8 h-8 rounded-lg bg-[#093626] text-[#A3E635] flex items-center justify-center shrink-0">
                  {obj.kind === 'recording' ? <Mic className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate">
                    {obj.fileName || t('קובץ מצורף', 'Attachment')}
                  </div>
                  <div className="text-[10px] opacity-75 truncate">
                    {obj.fileSizeLabel || t('מצורף לדף A4', 'Attached to A4 page')}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom-End Resize Handle */}
            {isSelected && (interactive || showCornerHandle) && (
              <div
                onPointerDown={(e) => beginPointerOp(e, obj, 'resize', true)}
                title={t('שנה גודל', 'Resize')}
                className="touch-none pointer-events-auto absolute -bottom-2.5 -right-2.5 w-6 h-6 rounded-full bg-[#84CC16] border-2 border-white shadow-md cursor-nwse-resize flex items-center justify-center no-print"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
