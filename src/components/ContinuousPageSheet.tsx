import React, { useEffect, useRef } from 'react';
import type {
  CourseNotebook,
  NotebookCleanedShape,
  NotebookPage,
  PaperSettings,
  PersistedStroke,
} from '../types';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import {
  getInkSizeForDensity,
  getLineStepPx,
  getPaperBackgroundCss,
  getPaperPalette,
} from '../engine/paperStyles';
import { useLanguage } from '../i18n/LanguageContext';
import { PersonalInkText } from './PersonalInkText';
import { ConvertedBlocksRenderer } from './ConvertedBlocksRenderer';
import { NotebookObjectsLayer } from './NotebookObjectsLayer';
import { LimeUnderline } from './KetavBrand';

interface ContinuousPageSheetProps {
  page: NotebookPage;
  course: CourseNotebook;
  activeTopicTitle?: string;
  dnaStore: HandwritingDNAStore;
  paperSettings: PaperSettings;
  zoomPct: number;
  penCaptureEnabled?: boolean;
  penColor?: string;
  penWidth?: number;
  isHighlighter?: boolean;
  onPenDetected?: () => void;
  onActivate: () => void;
  onActivateWithStroke?: (stroke: PersistedStroke) => void;
}

const LOGICAL_A4_WIDTH = 818;
const LOGICAL_A4_HEIGHT = 1157;

function drawShapePreview(
  ctx: CanvasRenderingContext2D,
  shape: NotebookCleanedShape,
) {
  ctx.save();
  ctx.strokeStyle = shape.color || '#0D2B20';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (shape.kind === 'line' || shape.kind === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(shape.x1, shape.y1);
    ctx.lineTo(shape.x2, shape.y2);
    ctx.stroke();

    if (shape.kind === 'arrow') {
      const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
      const headLen = 11;
      ctx.beginPath();
      ctx.moveTo(shape.x2, shape.y2);
      ctx.lineTo(
        shape.x2 - headLen * Math.cos(angle - Math.PI / 6),
        shape.y2 - headLen * Math.sin(angle - Math.PI / 6),
      );
      ctx.moveTo(shape.x2, shape.y2);
      ctx.lineTo(
        shape.x2 - headLen * Math.cos(angle + Math.PI / 6),
        shape.y2 - headLen * Math.sin(angle + Math.PI / 6),
      );
      ctx.stroke();
    }
  } else if (shape.kind === 'rect') {
    ctx.strokeRect(
      Math.min(shape.x1, shape.x2),
      Math.min(shape.y1, shape.y2),
      Math.abs(shape.x2 - shape.x1),
      Math.abs(shape.y2 - shape.y1),
    );
  } else if (shape.kind === 'circle') {
    ctx.beginPath();
    ctx.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStrokePreview(
  ctx: CanvasRenderingContext2D,
  stroke: PersistedStroke,
) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.strokeStyle = stroke.color || '#0D2B20';
  ctx.fillStyle = stroke.color || '#0D2B20';
  ctx.globalAlpha = typeof stroke.opacity === 'number' ? stroke.opacity : 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const isHighlight = typeof stroke.opacity === 'number' && stroke.opacity < 0.6;
  const getWidth = (p?: number) => {
    if (isHighlight) return stroke.width || 16;
    const pressure = typeof p === 'number' && p > 0 ? p : 0.5;
    return Math.max(0.9, (stroke.width || 2.4) * (0.62 + pressure * 0.72));
  };

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, getWidth(pts[0].p) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (isHighlight) {
    ctx.lineWidth = stroke.width || 16;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i].x + pts[i + 1].x) / 2;
      const yc = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  let prevMidX = pts[0].x;
  let prevMidY = pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    const curr = pts[i];
    const prev = pts[i - 1];
    const nextMidX = i < pts.length - 1 ? (prev.x + curr.x) / 2 : curr.x;
    const nextMidY = i < pts.length - 1 ? (prev.y + curr.y) / 2 : curr.y;

    ctx.beginPath();
    ctx.lineWidth = getWidth(((prev.p ?? 0.5) + (curr.p ?? 0.5)) / 2);
    ctx.moveTo(prevMidX, prevMidY);
    ctx.quadraticCurveTo(prev.x, prev.y, nextMidX, nextMidY);
    ctx.stroke();

    prevMidX = nextMidX;
    prevMidY = nextMidY;
  }
  ctx.restore();
}

function StaticPageInkCanvas({
  strokes,
  cleanedShapes,
}: {
  strokes: PersistedStroke[];
  cleanedShapes: NotebookCleanedShape[];
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(LOGICAL_A4_WIDTH * dpr);
    const targetH = Math.round(LOGICAL_A4_HEIGHT * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, LOGICAL_A4_WIDTH, LOGICAL_A4_HEIGHT);
    for (const shape of cleanedShapes) {
      drawShapePreview(ctx, shape);
    }
    for (const stroke of strokes) {
      drawStrokePreview(ctx, stroke);
    }
    ctx.restore();
  }, [strokes, cleanedShapes]);

  if (strokes.length === 0 && cleanedShapes.length === 0) return null;

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none select-none z-20"
    />
  );
}

/**
 * High-fidelity non-active A4 page rendered inside NotebookScreen's continuous
 * vertical multi-page scroll stack. Matches RealisticNotebookSheet's exact
 * 818 x 1157 geometry so activating any page produces zero scroll jump.
 */
export const ContinuousPageSheet = React.memo(function ContinuousPageSheet({
  page,
  course,
  activeTopicTitle,
  dnaStore,
  paperSettings,
  zoomPct,
  penCaptureEnabled = false,
  penColor = '#0D2B20',
  penWidth = 2.4,
  isHighlighter = false,
  onPenDetected,
  onActivate,
  onActivateWithStroke,
}: ContinuousPageSheetProps) {
  const { lang, isRtl, t } = useLanguage();
  const scaleFactor = zoomPct / 100;
  const lineStepPx = getLineStepPx(paperSettings.density);
  const inkSizePx = getInkSizeForDensity(paperSettings.density);
  const palette = getPaperPalette(paperSettings.tone);
  const paperBgCss = getPaperBackgroundCss(paperSettings);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveStrokeRef = useRef<{
    pointerId: number;
    startedAt: number;
    points: PersistedStroke['points'];
  } | null>(null);

  const showChrome = paperSettings.showMarginAndRings !== false;
  const showRedMargin =
    showChrome &&
    !page.pdfBackgroundDataUrl &&
    (paperSettings.style === 'lined' ||
      paperSettings.style === 'cornell' ||
      paperSettings.style === 'grid');

  const spinePaddingPx = showRedMargin ? 68 : 32;
  const outerPaddingPx = 32;
  const rightPaddingPx = isRtl ? spinePaddingPx : outerPaddingPx;
  const leftPaddingPx = isRtl ? outerPaddingPx : spinePaddingPx;

  const mapPointerPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = rect.width > 0 ? LOGICAL_A4_WIDTH / rect.width : 1;
    const sy = rect.height > 0 ? LOGICAL_A4_HEIGHT / rect.height : 1;
    return {
      x: Number(((e.clientX - rect.left) * sx).toFixed(1)),
      y: Number(((e.clientY - rect.top) * sy).toFixed(1)),
      p: typeof e.pressure === 'number' && e.pressure > 0 ? Number(e.pressure.toFixed(3)) : 0.5,
      t: 0,
    };
  };

  const renderLiveStroke = () => {
    const canvas = liveCanvasRef.current;
    const active = liveStrokeRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(LOGICAL_A4_WIDTH * dpr);
    const targetH = Math.round(LOGICAL_A4_HEIGHT * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);
    if (!active || active.points.length === 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStrokePreview(ctx, {
      points: active.points,
      color: penColor,
      width: isHighlighter ? Math.max(14, penWidth) : penWidth,
      opacity: isHighlighter ? 0.34 : 1,
    });
  };

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'pen') {
      onPenDetected?.();
    }
    // Let finger touch scroll naturally; clean finger taps activate via onClick
    if (e.pointerType === 'touch') {
      return;
    }
    if (!penCaptureEnabled || !onActivateWithStroke || e.button !== 0) {
      onActivate();
      return;
    }

    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = mapPointerPoint(e);
    liveStrokeRef.current = {
      pointerId: e.pointerId,
      startedAt: Date.now(),
      points: [pt],
    };
    renderLiveStroke();
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = liveStrokeRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    const pt = mapPointerPoint(e);
    pt.t = Math.max(0, Date.now() - active.startedAt);
    const last = active.points[active.points.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.2) {
      active.points.push(pt);
      renderLiveStroke();
    }
  };

  const finalizeLiveStroke = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = liveStrokeRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    liveStrokeRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    renderLiveStroke();
    if (active.points.length >= 2 && onActivateWithStroke) {
      onActivateWithStroke({
        points: active.points,
        color: penColor,
        width: isHighlighter ? Math.max(14, penWidth) : penWidth,
        opacity: isHighlighter ? 0.34 : undefined,
      });
    } else {
      onActivate();
    }
  };

  return (
    <div
      onPointerDown={handleSheetPointerDown}
      onPointerMove={handleSheetPointerMove}
      onPointerUp={finalizeLiveStroke}
      onPointerCancel={finalizeLiveStroke}
      onClick={() => {
        if (!liveStrokeRef.current) onActivate();
      }}
      style={{
        width: `${Math.round(LOGICAL_A4_WIDTH * scaleFactor)}px`,
        height: `${Math.round(LOGICAL_A4_HEIGHT * scaleFactor)}px`,
        touchAction: penCaptureEnabled ? 'pan-x pan-y' : undefined,
      }}
      className="relative shrink-0 cursor-pointer group"
    >
      <div
        style={{
          width: `${LOGICAL_A4_WIDTH}px`,
          height: `${LOGICAL_A4_HEIGHT}px`,
          transform: scaleFactor !== 1 ? `scale(${scaleFactor})` : undefined,
          transformOrigin: 'top left',
          backgroundColor: palette.bg,
          borderColor: palette.borderColor,
          boxShadow: palette.isDark
            ? '0 16px 38px rgba(0, 0, 0, 0.36)'
            : '0 14px 36px rgba(9, 54, 38, 0.08), 0 2px 8px rgba(9, 54, 38, 0.04)',
        }}
        className="absolute top-0 left-0 rounded-[14px] border flex flex-col overflow-hidden group-hover:ring-2 group-hover:ring-[#84CC16]/50 transition-shadow"
      >
        <div
          className="relative flex-1 overflow-hidden"
          style={page.pdfBackgroundDataUrl ? { backgroundColor: '#FFFFFF' } : paperBgCss}
        >
          {page.pdfBackgroundDataUrl && (
            <img
              src={page.pdfBackgroundDataUrl}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none z-0"
            />
          )}

          {showRedMargin && (
            <div
              aria-hidden="true"
              className="absolute inset-y-0 pointer-events-none select-none z-10"
              style={{
                ...(isRtl ? { right: '52px' } : { left: '52px' }),
                width: '1px',
                backgroundColor: palette.marginColor,
                opacity: 0.72,
              }}
            />
          )}

          <div
            className="relative z-10 h-full pointer-events-none select-none"
            style={{
              paddingTop: `${lineStepPx}px`,
              paddingBottom: `${lineStepPx * 2}px`,
              paddingRight: `${rightPaddingPx}px`,
              paddingLeft: `${leftPaddingPx}px`,
            }}
          >
            <div className="flex flex-col justify-between min-h-full">
              <div
                className={
                  paperSettings.style === 'cornell'
                    ? 'grid grid-cols-12 gap-5'
                    : 'w-full'
                }
              >
                {paperSettings.style === 'cornell' && (
                  <div
                    className="col-span-4 border-e pe-4"
                    style={{ borderColor: palette.cornellBorder }}
                  >
                    <div
                      className="flex items-end pb-[3px] text-[11px] font-bold"
                      style={{ height: `${lineStepPx}px`, color: palette.mutedText }}
                    >
                      <span>{t('מילות מפתח ושאלות', 'Cues & Key Questions')}</span>
                    </div>
                    {page.cornellCue?.trim() && (
                      <PersonalInkText
                        text={page.cornellCue.trim()}
                        dna={dnaStore}
                        sizePx={Math.max(14, inkSizePx - 2)}
                        lineStepPx={lineStepPx}
                        inkColor={palette.mutedText}
                      />
                    )}
                  </div>
                )}

                <div className={paperSettings.style === 'cornell' ? 'col-span-8' : 'w-full'}>
                  {Array.isArray(page.blocks) && page.blocks.length > 0 ? (
                    <ConvertedBlocksRenderer
                      blocks={page.blocks}
                      dna={dnaStore}
                      paperTone={paperSettings.tone}
                      lineStepPx={lineStepPx}
                      inkSizePx={inkSizePx}
                      useVectorInk={true}
                      visualTheme={page.visualTheme}
                      visualIntensity={page.visualIntensity}
                      lang={lang}
                    />
                  ) : (
                    <>
                      <div
                        className="flex flex-col items-center"
                        style={{ height: `${lineStepPx * 2}px` }}
                      >
                        <div
                          className="w-full flex items-end justify-center gap-2.5"
                          style={{ height: `${lineStepPx}px` }}
                        >
                          <span
                            className="text-[11px] font-mono-num pb-[4px] shrink-0"
                            style={{ color: palette.mutedText }}
                          >
                            {new Date(page.updatedAt || Date.now()).toLocaleDateString(
                              lang === 'en' ? 'en-US' : 'he-IL',
                              { day: 'numeric', month: 'short', year: 'numeric' },
                            )}
                          </span>
                          <span
                            aria-hidden="true"
                            className="text-xs pb-[4px] opacity-40 shrink-0"
                            style={{ color: palette.mutedText }}
                          >
                            |
                          </span>
                          <PersonalInkText
                            text={page.title || activeTopicTitle || course.title}
                            dna={dnaStore}
                            sizePx={Math.min(Math.round(lineStepPx * 0.76), inkSizePx + 5)}
                            lineStepPx={lineStepPx}
                            inkColor={palette.headingInk}
                            className="justify-center"
                          />
                        </div>
                        <div
                          className="w-full flex items-start justify-center pt-0.5"
                          style={{ height: `${lineStepPx}px` }}
                        >
                          <LimeUnderline className="w-36 h-2.5" />
                        </div>
                      </div>

                      {page.bullets.map((b, bIdx) => (
                        <PersonalInkText
                          key={`b-${bIdx}`}
                          text={`• ${b}`}
                          dna={dnaStore}
                          sizePx={inkSizePx}
                          lineStepPx={lineStepPx}
                          inkColor={palette.ink}
                        />
                      ))}

                      {page.formula?.trim() && (
                        <div
                          className="my-2 mx-auto w-fit max-w-full rounded-2xl border px-6 py-2"
                          style={{
                            backgroundColor: palette.eqBoxBg,
                            borderColor: palette.borderColor,
                          }}
                        >
                          <PersonalInkText
                            text={page.formula}
                            dna={dnaStore}
                            sizePx={inkSizePx + 2}
                            lineStepPx={lineStepPx}
                            inkColor={palette.formulaInk}
                          />
                        </div>
                      )}

                      {page.afterBullets.map((b, bIdx) => (
                        <PersonalInkText
                          key={`ab-${bIdx}`}
                          text={`• ${b}`}
                          dna={dnaStore}
                          sizePx={inkSizePx}
                          lineStepPx={lineStepPx}
                          inkColor={palette.ink}
                        />
                      ))}
                    </>
                  )}

                  {page.insertedNotes.map((note, nIdx) => (
                    <PersonalInkText
                      key={`n-${nIdx}`}
                      text={`✦ ${note}`}
                      dna={dnaStore}
                      sizePx={Math.max(15, inkSizePx - 1)}
                      lineStepPx={lineStepPx}
                      inkColor={palette.ink}
                    />
                  ))}
                </div>
              </div>

              {paperSettings.style === 'cornell' && page.cornellSummary?.trim() && (
                <div
                  className="border-t-2 pt-2 mt-4 px-2"
                  style={{
                    borderColor: palette.cornellBorder,
                    backgroundColor: palette.cornellBg,
                    minHeight: `${lineStepPx * 3}px`,
                  }}
                >
                  <PersonalInkText
                    text={page.cornellSummary.trim()}
                    dna={dnaStore}
                    sizePx={Math.max(14, inkSizePx - 2)}
                    lineStepPx={lineStepPx}
                    inkColor={palette.ink}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Static preview of page objects + ink strokes + cleaned shapes */}
          <div className="absolute inset-0 pointer-events-none">
            {Array.isArray(page.objects) && page.objects.length > 0 && (
              <NotebookObjectsLayer
                objects={page.objects}
                dnaStore={dnaStore}
                paperPalette={palette}
                paperTone={paperSettings.tone}
                lineStepPx={lineStepPx}
                inkSizePx={inkSizePx}
                interactive={false}
                showCornerHandle={false}
                zoomPct={zoomPct}
                selectedId={null}
                autoEditId={null}
                onSelectObject={() => {}}
                onUpdateObject={() => {}}
                onDeleteObject={() => {}}
              />
            )}
            <StaticPageInkCanvas
              strokes={page.strokes || []}
              cleanedShapes={page.cleanedShapes || []}
            />
            <canvas
              ref={liveCanvasRef}
              className="absolute inset-0 w-full h-full pointer-events-none select-none z-25"
            />
          </div>
        </div>
      </div>
    </div>
  );
});
