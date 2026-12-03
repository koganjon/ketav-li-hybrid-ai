import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FileText,
  GitBranch,
  ListChecks,
  Move,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { HandwritingDNAStore, RawStroke } from '../engine/handwritingDNA';
import { getHandwritingBridgeStats } from '../engine/handwritingInkBridge';
import type { PaperPalette } from '../engine/paperStyles';
import type { HandDrawnDiagramSpec, PaperTone } from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import { InkCompanionAvatar } from './InkCompanionAvatar';
import { PersonalInkText } from './PersonalInkText';
import { HandDrawnDiagram } from './HandDrawnDiagram';

export type InkGestureContentKind = 'math' | 'text' | 'mixed';

export type InkGestureActionKind =
  | 'solve'
  | 'check'
  | 'explain'
  | 'example'
  | 'summarize'
  | 'visualize'
  | 'refine'
  | 'custom';

export interface InkGestureDraft {
  actionKind: InkGestureActionKind;
  actionLabel: string;
  title?: string;
  text: string;
  formula?: string;
  diagram?: HandDrawnDiagramSpec;
}

export interface InkGestureSession {
  id: string;
  phase: 'menu' | 'thinking' | 'draft' | 'error';
  sourceTool: 'pen' | 'lasso';
  bbox: { x: number; y: number; width: number; height: number };
  cropDataUrl: string | null;
  detectedText: string;
  contentKind: InkGestureContentKind;
  targetAnchor: { x: number; y: number; width: number };
  capturedStrokes?: RawStroke[];
  selectedStrokeIndices?: number[];
  isPdfRegion?: boolean;
  draft?: InkGestureDraft;
  isEditingDraft?: boolean;
  errorMsg?: string;
  engineLabel?: string;
}

interface InkGestureOverlayProps {
  session: InkGestureSession;
  dnaStore: HandwritingDNAStore;
  paperPalette: PaperPalette;
  paperTone: PaperTone;
  lineStepPx: number;
  inkSizePx: number;
  draftInkColor: string;
  zoomPct?: number;
  reducedMotion: boolean;
  inkFocusMode: boolean;
  onSelectAction: (action: InkGestureActionKind, customPrompt?: string) => void;
  onUpdateDetectedText?: (nextText: string) => void;
  onBeginMoveStrokes?: () => void;
  onMoveSelectedStrokes?: (dx: number, dy: number) => void;
  onRecolorSelectedStrokes?: (color: string) => void;
  onDuplicateSelectedStrokes?: () => void;
  onDeleteSelectedStrokes?: () => void;
  onScaleSelectedStrokes?: (factor: number) => void;
  onUpdateDraftText: (nextText: string) => void;
  onToggleEditDraft: () => void;
  onApproveDraft: () => void;
  onRetryLast?: () => void;
  onOpenModelPicker?: () => void;
  onCancel: () => void;
}

export function InkGestureOverlay({
  session,
  dnaStore,
  paperPalette,
  paperTone,
  lineStepPx,
  inkSizePx,
  draftInkColor,
  zoomPct = 100,
  reducedMotion,
  inkFocusMode,
  onSelectAction,
  onUpdateDetectedText,
  onBeginMoveStrokes,
  onMoveSelectedStrokes,
  onRecolorSelectedStrokes,
  onDuplicateSelectedStrokes,
  onDeleteSelectedStrokes,
  onScaleSelectedStrokes,
  onUpdateDraftText,
  onToggleEditDraft,
  onApproveDraft,
  onRetryLast,
  onOpenModelPicker,
  onCancel,
}: InkGestureOverlayProps) {
  const { t, dir, isRtl } = useLanguage();
  const [customPrompt, setCustomPrompt] = useState('');
  const [isEditingDetected, setIsEditingDetected] = useState(false);
  const [detectedDraft, setDetectedDraft] = useState(session.detectedText || '');
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number; undoPushed: boolean } | null>(null);

  const hasSelectedInk = (session.selectedStrokeIndices?.length ?? 0) > 0;
  const LASSO_SWATCHES = ['#093626', '#1D4ED8', '#DC2626', '#D97706', '#6D28D9'];

  useEffect(() => {
    setIsEditingDetected(false);
    setDetectedDraft(session.detectedText || '');
  }, [session.id, session.detectedText]);

  const { bbox, phase, contentKind, detectedText, targetAnchor, draft, isEditingDraft } = session;

  // Smart positioning beside the circled region (keeps ruled lines below bbox completely unobstructed!)
  const inkHudPosition = useMemo(() => {
    const cardW = phase === 'draft' ? 236 : 276;
    const rightSpace = 818 - (bbox.x + bbox.width + 12);
    const leftSpace = bbox.x - 12;

    let left = 24;
    let peek: 'left' | 'right' = 'left';

    if (rightSpace >= cardW + 4 && rightSpace >= leftSpace) {
      left = Math.min(818 - cardW - 14, bbox.x + bbox.width + 12);
      peek = 'left';
    } else if (leftSpace >= cardW + 4) {
      left = Math.max(14, bbox.x - cardW - 12);
      peek = 'right';
    } else if (rightSpace >= leftSpace) {
      left = Math.max(14, Math.min(818 - cardW - 14, bbox.x + bbox.width + 8));
      peek = 'left';
    } else {
      left = Math.max(14, Math.min(818 - cardW - 14, bbox.x - cardW + 24));
      peek = 'right';
    }

    // Vertically align beside the circled center, clamped cleanly away from page edges
    const estH = phase === 'menu' ? 198 : 112;
    const preferredTop = bbox.y + Math.max(-18, bbox.height / 2 - estH / 2);
    const top = Math.max(16, Math.min(1157 - estH - 24, preferredTop));

    // Direction vector for Ink's smooth arrival glide from the resting corner
    const deskAnchorX = isRtl ? 740 : 78;
    const deskAnchorY = 1040;
    const fromDx = Math.max(-150, Math.min(150, Math.round((deskAnchorX - left) * 0.28)));
    const fromDy = Math.max(-120, Math.min(140, Math.round((deskAnchorY - top) * 0.22)));

    return { left, top, cardW, peek, fromDx, fromDy };
  }, [bbox, isRtl, phase]);

  const actions = useMemo(() => {
    if (contentKind === 'math') {
      return [
        {
          id: 'solve' as const,
          label: t('פתור שלב־אחר־שלב', 'Solve Step-by-Step'),
          primary: true,
          icon: <Wand2 className="w-3.5 h-3.5 text-[#A3E635]" />,
        },
        {
          id: 'check' as const,
          label: t('בדוק פתרון', 'Check'),
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#093626]" />,
        },
        {
          id: 'explain' as const,
          label: t('הסבר נוסחה', 'Explain'),
          icon: <Sparkles className="w-3.5 h-3.5 text-[#65A30D]" />,
        },
        {
          id: 'example' as const,
          label: t('דוגמה מספרית', 'Example'),
          icon: <ListChecks className="w-3.5 h-3.5 text-[#093626]" />,
        },
      ];
    }

    return [
      {
        id: 'summarize' as const,
        label: t('סכם לנקודות', 'Summarize'),
        primary: true,
        icon: <ListChecks className="w-3.5 h-3.5 text-[#A3E635]" />,
      },
      {
        id: 'explain' as const,
        label: t('הסבר מושג', 'Explain'),
        icon: <Sparkles className="w-3.5 h-3.5 text-[#65A30D]" />,
      },
      {
        id: 'visualize' as const,
        label: t('שרטט תרשים', 'Diagram'),
        icon: <GitBranch className="w-3.5 h-3.5 text-[#093626]" />,
      },
      {
        id: 'refine' as const,
        label: t('נסח ודייק', 'Refine'),
        icon: <Edit3 className="w-3.5 h-3.5 text-[#093626]" />,
      },
    ];
  }, [contentKind, t]);

  const kindLabel =
    contentKind === 'math'
      ? t('נוסחה / חישוב', 'Formula / Math')
      : contentKind === 'mixed'
        ? t('הסבר + נוסחה', 'Concept + Formula')
        : t('משפט / טקסט', 'Text / Concept');

  const composedDraftText = useMemo(() => {
    if (!draft) return '';
    return draft.text;
  }, [draft]);

  const estimatedDraftHeight = useMemo(() => {
    const linesCount = Math.max(
      2,
      composedDraftText
        .split('\n')
        .reduce((acc, ln) => acc + Math.max(1, Math.ceil(ln.length / 44)), 0),
    );
    return Math.max(lineStepPx * 2, Math.min(lineStepPx * 9, linesCount * lineStepPx));
  }, [composedDraftText, lineStepPx]);

  return (
    <div
      dir={dir}
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-0 z-45 pointer-events-none no-print"
    >
      {/* 1. Smart Circled Area Aura (Draggable when strokes are selected!) */}
      <div
        style={{
          left: `${bbox.x}px`,
          top: `${bbox.y}px`,
          width: `${bbox.width}px`,
          height: `${bbox.height}px`,
        }}
        onPointerDown={(e) => {
          if (!hasSelectedInk || !onMoveSelectedStrokes || phase !== 'menu') return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragOrigin({ x: e.clientX, y: e.clientY, undoPushed: false });
        }}
        onPointerMove={(e) => {
          if (!dragOrigin || !onMoveSelectedStrokes) return;
          e.stopPropagation();
          const scale = Math.max(0.25, zoomPct / 100);
          const dx = (e.clientX - dragOrigin.x) / scale;
          const dy = (e.clientY - dragOrigin.y) / scale;
          if (Math.abs(dx) >= 1.5 || Math.abs(dy) >= 1.5) {
            if (!dragOrigin.undoPushed) {
              onBeginMoveStrokes?.();
            }
            onMoveSelectedStrokes(dx, dy);
            setDragOrigin({ x: e.clientX, y: e.clientY, undoPushed: true });
          }
        }}
        onPointerUp={(e) => {
          if (!dragOrigin) return;
          e.stopPropagation();
          setDragOrigin(null);
        }}
        onPointerCancel={() => setDragOrigin(null)}
        className={`absolute rounded-xl border-2 border-[#84CC16] bg-[#A3E635]/10 shadow-[0_0_0_4px_rgba(163,230,53,0.12)] ${
          hasSelectedInk && phase === 'menu' ? 'pointer-events-auto cursor-grab active:cursor-grabbing' : ''
        } ${reducedMotion ? '' : 'ink-gesture-ring'}`}
      >
        {/* Top Tag Pill */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute -top-7 start-0 flex items-center gap-1.5 rounded-full bg-[#093626] text-white px-2.5 py-0.5 text-[10px] font-bold shadow-md"
        >
          {hasSelectedInk && phase === 'menu' ? (
            <Move className="w-3 h-3 text-[#A3E635]" />
          ) : (
            <Sparkles className="w-3 h-3 text-[#A3E635]" />
          )}
          <span>
            {hasSelectedInk && phase === 'menu'
              ? `${kindLabel} · ${t('גרור להזזה', 'Drag to move')}`
              : kindLabel}
          </span>
          {session.isPdfRegion && (
            <span className="inline-flex items-center gap-0.5 rounded bg-white/15 px-1 py-0.2 text-[9px] font-extrabold text-[#ECFCCB]">
              <FileText className="w-2.5 h-2.5" />
              PDF
            </span>
          )}
          <button
            type="button"
            onClick={onCancel}
            title={t('בטל סימון', 'Cancel selection')}
            className="ms-1 text-white/75 hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 2. Gliding Living Ink Companion + Contextual Action Card Beside Selection */}
      {(phase !== 'draft' || !inkFocusMode) && (
        <div
          key={session.id}
          style={
            {
              left: `${inkHudPosition.left}px`,
              top: `${inkHudPosition.top}px`,
              width: `${inkHudPosition.cardW}px`,
              '--ink-from-x': `${inkHudPosition.fromDx}px`,
              '--ink-from-y': `${inkHudPosition.fromDy}px`,
            } as React.CSSProperties
          }
          className={`pointer-events-auto absolute flex items-start gap-2 ${
            reducedMotion ? '' : 'ink-gesture-glide'
          }`}
        >
          {/* Animated Living Ink Character */}
          <div className="shrink-0 -mt-1 drop-shadow-md">
            <InkCompanionAvatar
              state={
                phase === 'thinking'
                  ? 'thinking'
                  : phase === 'draft'
                    ? 'complete'
                    : 'listening'
              }
              behavior={
                phase === 'thinking'
                  ? 'context'
                  : phase === 'draft'
                    ? 'nod'
                    : 'arrive'
              }
              peekDirection={inkHudPosition.peek}
              size="sm"
              showAura={!inkFocusMode}
              showPencil={phase === 'draft'}
              reducedMotion={reducedMotion}
            />
          </div>

          {/* Frosted Glass Contextual Card */}
          <div className="ketav-glass-pill flex-1 min-w-0 rounded-2xl p-2.5 text-start">
            {phase === 'menu' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-extrabold text-[#093626] truncate">
                      {t('איך תרצה שאעזור כאן?', 'What should I write here?')}
                    </span>
                    {(() => {
                      const bridge = getHandwritingBridgeStats(dnaStore);
                      if (!bridge.hasVisualSpecimen) return null;
                      return (
                        <span
                          title={t(
                            `טביעת כתב היד שלך (${bridge.learnedGlyphs} תווים, ${bridge.rememberedReadings} קריאות זכורות) משודרת ל-Ink למניעת בלבול.`,
                            `Your Handwriting DNA (${bridge.learnedGlyphs} glyphs, ${bridge.rememberedReadings} remembered readings) guides Ink here.`,
                          )}
                          className="inline-flex items-center px-1.5 py-0.2 rounded bg-[#ECFCCB] border border-[#B8D78A] text-[9px] font-extrabold text-[#093626] shrink-0"
                        >
                          DNA {bridge.overallKnowledge}%
                        </span>
                      );
                    })()}
                  </div>
                  <button
                    type="button"
                    onClick={onCancel}
                    aria-label={t('סגור', 'Close')}
                    className="p-0.5 rounded-md text-[#586A61] hover:bg-white/70 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isEditingDetected ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cleaned = detectedDraft.trim();
                      onUpdateDetectedText?.(cleaned);
                      setIsEditingDetected(false);
                    }}
                    className="flex items-center gap-1 bg-white/90 border border-[#84CC16] rounded-lg px-1.5 py-1"
                  >
                    <input
                      type="text"
                      dir="auto"
                      autoFocus
                      value={detectedDraft}
                      onChange={(e) => setDetectedDraft(e.target.value)}
                      placeholder={t('תקן את הזיהוי (גם מלמד את הכתב שלך)...', 'Fix recognition (also trains your DNA)...')}
                      className="flex-1 min-w-0 bg-transparent text-[10.5px] font-semibold text-[#093626] outline-none placeholder:text-[#788880]"
                    />
                    <button
                      type="submit"
                      title={t('אשר תיקון', 'Save correction')}
                      className="p-1 rounded-md bg-[#093626] text-[#A3E635] hover:bg-[#0D4A35] cursor-pointer shrink-0"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDetectedDraft(detectedText || '');
                        setIsEditingDetected(false);
                      }}
                      title={t('בטל', 'Cancel')}
                      className="p-1 rounded-md text-[#586A61] hover:bg-[#EFECE4] cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setDetectedDraft(detectedText || '');
                      setIsEditingDetected(true);
                    }}
                    title={
                      detectedText
                        ? t('לחץ לתיקון מהיר של הזיהוי (משפר גם את למידת הכתב)', 'Click to edit recognized text (also teaches your handwriting DNA)')
                        : t('הוסף תיאור או נוסחה למה שסומן', 'Type or clarify what was circled')
                    }
                    className="w-full flex items-center justify-between gap-1.5 text-start text-[10.5px] text-[#354A41] bg-white/75 hover:bg-white border border-white/90 hover:border-[#84CC16]/60 rounded-lg px-2 py-1 transition-colors cursor-pointer group"
                  >
                    <span dir="auto" className="truncate font-medium">
                      {detectedText ? (
                        <>
                          <span className="font-extrabold text-[#4D7C0F] me-1">
                            {t('זיהיתי:', 'Read:')}
                          </span>
                          {detectedText}
                        </>
                      ) : (
                        <span className="text-[#5C7066]">
                          {session.isPdfRegion
                            ? t('קורא אזור משקף ה־PDF (לחץ לדיוק טקסט)', 'Reading PDF region (tap to clarify)')
                            : t('לחץ להזנת/דיוק מה שסומן...', 'Tap to refine what was circled...')}
                        </span>
                      )}
                    </span>
                    <Edit3 className="w-3 h-3 text-[#65A30D] opacity-75 group-hover:opacity-100 shrink-0" />
                  </button>
                )}

                {/* Smart Lasso Direct Ink Manipulation Strip (Recolor, Scale, Duplicate, Delete) */}
                {hasSelectedInk && (
                  <div className="flex items-center justify-between gap-1.5 rounded-xl bg-white/80 border border-[#DFD8CA]/90 px-2 py-1">
                    <div className="flex items-center gap-1">
                      {LASSO_SWATCHES.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => onRecolorSelectedStrokes?.(swatch)}
                          title={t('שנה צבע לכתב הנבחר', 'Recolor selected ink')}
                          className="w-4 h-4 rounded-full border border-white shadow-xs hover:scale-110 transition-transform cursor-pointer"
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-0.5">
                      {onScaleSelectedStrokes && (
                        <>
                          <button
                            type="button"
                            onClick={() => onScaleSelectedStrokes(1.12)}
                            title={t('הגדל כתב נבחר', 'Scale up selection')}
                            className="p-1 rounded-md text-[#093626] hover:bg-[#ECFCCB] cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onScaleSelectedStrokes(0.88)}
                            title={t('הקטן כתב נבחר', 'Scale down selection')}
                            className="p-1 rounded-md text-[#093626] hover:bg-[#ECFCCB] cursor-pointer"
                          >
                            <ZoomOut className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {onDuplicateSelectedStrokes && (
                        <button
                          type="button"
                          onClick={onDuplicateSelectedStrokes}
                          title={t('שכפל בחירה', 'Duplicate selected ink')}
                          className="p-1 rounded-md text-[#093626] hover:bg-[#ECFCCB] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onDeleteSelectedStrokes && (
                        <button
                          type="button"
                          onClick={onDeleteSelectedStrokes}
                          title={t('מחק בחירה', 'Delete selected ink')}
                          className="p-1 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {actions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => onSelectAction(act.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                        act.primary
                          ? 'bg-[#093626] hover:bg-[#0D4A35] text-white shadow-xs'
                          : 'bg-white/85 hover:bg-[#ECFCCB] text-[#093626] border border-[#D9D1C0]/80'
                      }`}
                    >
                      {act.icon}
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = customPrompt.trim();
                    if (!trimmed) return;
                    onSelectAction('custom', trimmed);
                    setCustomPrompt('');
                  }}
                  className="flex items-center gap-1 pt-0.5"
                >
                  <input
                    type="text"
                    dir="auto"
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder={t('בקשה חופשית ל-Ink...', 'Ask Ink something specific...')}
                    className="flex-1 min-w-0 rounded-lg border border-[#D4DDD6] bg-white/90 px-2 py-1 text-[11px] text-[#112A20] placeholder:text-[#7A8C83] focus:outline-none focus:border-[#84CC16]"
                  />
                  <button
                    type="submit"
                    disabled={!customPrompt.trim()}
                    aria-label={t('שלח בקשה', 'Send request')}
                    className="p-1.5 rounded-lg bg-[#093626] disabled:opacity-40 text-[#A3E635] hover:bg-[#0D4A35] cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                </form>
              </div>
            )}

            {phase === 'thinking' && (
              <div className="space-y-1.5 py-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#093626]">
                    {t('Ink קורא ומנסח בכתב ידך...', 'Ink is reading & drafting...')}
                  </span>
                  <button
                    type="button"
                    onClick={onCancel}
                    className="text-[10px] text-[#586A61] hover:text-[#112A20] cursor-pointer"
                  >
                    {t('בטל', 'Cancel')}
                  </button>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#DCE6D8] overflow-hidden">
                  <div className="h-full w-1/2 rounded-full bg-[#84CC16] ink-scan-beam" />
                </div>
              </div>
            )}

            {phase === 'draft' && (
              <div className="space-y-1">
                <div className="text-[11px] font-extrabold text-[#093626]">
                  {t('טיוטה מוכנה בכתב ידך ↓', 'Live handwriting draft ready ↓')}
                </div>
                <p className="text-[10.5px] text-[#4B5E55] leading-snug">
                  {t(
                    'בדוק את הכתיבה על השורות מתחת לסימון ואשר להטמעה במחברת.',
                    'Review the ruled draft directly below and approve to commit.',
                  )}
                </p>
              </div>
            )}

            {phase === 'error' && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-red-700 leading-snug">
                  {session.errorMsg || t('לא ניתן היה להשלים את הפעולה כרגע.', 'Could not complete this request right now.')}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onRetryLast && (
                    <button
                      type="button"
                      onClick={onRetryLast}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#093626] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t('נסה שוב', 'Retry')}</span>
                    </button>
                  )}
                  {onOpenModelPicker && (
                    <button
                      type="button"
                      onClick={onOpenModelPicker}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#ECFCCB] border border-[#B8D78A] text-[#093626] text-[11px] font-bold cursor-pointer hover:bg-[#D9F99D]"
                    >
                      <Sparkles className="w-3 h-3 text-[#4D7C0F]" />
                      <span>{t('חבר Claude / מודל', 'Switch Model')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onCancel}
                    className="px-2 py-1 rounded-lg bg-white/80 text-[#4B5E55] text-[11px] font-semibold cursor-pointer"
                  >
                    {t('סגור', 'Close')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Live Line-Aligned Personal Handwriting Draft Directly Below Circled Area */}
      {phase === 'draft' && draft && (
        <div
          style={{
            left: `${targetAnchor.x}px`,
            top: `${targetAnchor.y}px`,
            width: `${targetAnchor.width}px`,
          }}
          className={`pointer-events-auto absolute ${reducedMotion ? '' : 'ink-draft-reveal'}`}
        >
          {/* Floating Approval Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1 px-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFCCB] border border-[#84CC16]/70 text-[10px] font-bold text-[#093626] shadow-2xs">
              <Sparkles className="w-3 h-3 text-[#65A30D]" />
              <span>{draft.actionLabel}</span>
              {session.engineLabel && (
                <span className="opacity-70 font-normal">· {session.engineLabel}</span>
              )}
            </span>

            <div className="flex items-center gap-1.5 bg-white/95 backdrop-blur-md border border-[#D7D0C0] rounded-xl p-1 shadow-md">
              <button
                type="button"
                onClick={onApproveDraft}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#093626] hover:bg-[#0D4A35] text-white text-[11px] font-extrabold cursor-pointer shadow-xs"
              >
                <Check className="w-3.5 h-3.5 text-[#A3E635]" />
                <span>{t('אשר וכתוב', 'Approve & Write')}</span>
              </button>
              <button
                type="button"
                onClick={onToggleEditDraft}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  isEditingDraft
                    ? 'bg-[#ECFCCB] text-[#093626]'
                    : 'hover:bg-[#F4F1EA] text-[#364A40]'
                }`}
              >
                <Edit3 className="w-3 h-3" />
                <span>{isEditingDraft ? t('תצוגת כתב יד', 'Preview Ink') : t('ערוך', 'Edit')}</span>
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-red-50 text-[#586A61] hover:text-red-700 text-[11px] font-semibold cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>{t('בטל', 'Cancel')}</span>
              </button>
            </div>
          </div>

          {/* Ruled-Grid Aligned Handwriting Draft Preview */}
          <div
            style={{
              minHeight: `${estimatedDraftHeight}px`,
              backgroundColor: paperPalette.isDark
                ? 'rgba(20, 34, 27, 0.72)'
                : 'rgba(251, 248, 241, 0.78)',
            }}
            className="rounded-xl border border-dashed border-[#84CC16] px-3 py-0 shadow-[0_10px_28px_rgba(9,54,38,0.1)]"
          >
            {isEditingDraft ? (
              <div className="py-2 space-y-1.5">
                <textarea
                  autoFocus
                  dir="auto"
                  rows={Math.max(3, Math.min(7, composedDraftText.split('\n').length + 1))}
                  value={draft.text}
                  onChange={(e) => onUpdateDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      onApproveDraft();
                    }
                  }}
                  className="w-full rounded-lg border border-[#84CC16] bg-white px-2.5 py-1.5 text-xs text-[#112A20] leading-relaxed focus:outline-none resize-y"
                />
                <div className="text-[10px] text-[#586A61] flex items-center justify-between">
                  <span>
                    {t('כל שורה תתורגם לכתב ידך ותונח על קווי הדף.', 'Each line maps to your handwriting on the ruled lines.')}
                  </span>
                  <button
                    type="button"
                    onClick={onToggleEditDraft}
                    className="font-bold text-[#093626] underline cursor-pointer"
                  >
                    {t('צפה בכתב ידך', 'View in my ink')}
                  </button>
                </div>
              </div>
            ) : (
              <div dir="auto" className="w-full overflow-hidden">
                <PersonalInkText
                  text={composedDraftText}
                  dna={dnaStore}
                  sizePx={inkSizePx}
                  lineStepPx={lineStepPx}
                  inkColor={draftInkColor}
                />
              </div>
            )}

            {draft.diagram && (
              <div className="mt-2 mb-2 rounded-xl overflow-hidden bg-white/70 border border-[#DFD8CA] p-1.5">
                <HandDrawnDiagram
                  spec={draft.diagram}
                  dna={dnaStore}
                  paperTone={paperTone}
                  lineStepPx={Math.max(24, Math.round(lineStepPx * 0.85))}
                  inkSizePx={Math.max(13, inkSizePx - 4)}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
