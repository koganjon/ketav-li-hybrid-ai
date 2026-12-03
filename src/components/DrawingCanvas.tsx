import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { NotebookCleanedShape, PersistedStroke } from '../types';
import type { RawPoint, RawStroke } from '../engine/handwritingDNA';
import { detectAndCleanShapes, type CleanedShape } from '../engine/notebookIntelligence';
import { findAudioOffsetForPoint, type AudioStrokeHit } from '../engine/audioInkSync';
import {
  computeDynamicStrokeWidth,
  extractQuantizedPenTilt,
  normalizeCalibratedPressure,
  recordPenPressureSample,
} from '../engine/penCalibration';
import {
  computeStrokeTaperFactor,
  createInkStrokeSmoother,
  type InkStabilizationLevel,
  type InkStrokeSmoother,
} from '../engine/smoothInk';

export type CanvasShapeTool = 'line' | 'rect' | 'circle' | null;

export interface DrawingCanvasHandle {
  clear: () => void;
  undo: () => void;
  redo: () => void;
  recordUndoSnapshot: () => void;
  exportImage: () => string | null;
  getStrokes: () => RawStroke[];
  getCleanWritingStrokes: () => RawStroke[];
  getPersistedStrokes: () => PersistedStroke[];
  getDimensions: () => { width: number; height: number };
  removeStrokes: (indicesToRemove: number[]) => void;
  replaceStrokes: (nextStrokes: RawStroke[]) => void;
  moveStrokes: (indices: number[], dx: number, dy: number) => void;
  recolorStrokes: (indices: number[], color: string) => void;
  duplicateStrokes: (indices: number[], dx: number, dy: number) => number[];
  scaleStrokes: (indices: number[], factor: number) => void;
  alignStrokesToRuledLines: (lineStepPx: number) => number;
}

export interface LassoSelectionResult {
  bbox: { x: number; y: number; width: number; height: number };
  strokeIndices: number[];
  strokes?: RawStroke[];
  cropDataUrl: string | null;
  sourceTool?: 'pen' | 'lasso';
}

interface DrawingCanvasProps {
  penColor: string;
  isEraser?: boolean;
  isHighlighter?: boolean;
  isLasso?: boolean;
  shapeTool?: CanvasShapeTool;
  palmRejection?: boolean;
  holdToSnapEnabled?: boolean;
  smartCircleGestureEnabled?: boolean;
  stabilizationLevel?: InkStabilizationLevel;
  hasContentInBox?: (bbox: { x: number; y: number; width: number; height: number }) => boolean;
  lineWidth?: number;
  className?: string;
  cleanedShapes?: CleanedShape[];
  initialStrokes?: PersistedStroke[];
  activeLassoBox?: { x: number; y: number; width: number; height: number } | null;
  highlightedStrokeIndices?: number[];
  audioSeekMode?: boolean;
  getAudioTag?: () => { recordingId: string; offsetMs: number } | null;
  onAudioSeekTap?: (hit: AudioStrokeHit) => void;
  pageKey?: string;
  onPenDetected?: () => void;
  onCanvasPointerDown?: () => void;
  onWritingStart?: () => void;
  onWritingEnd?: () => void;
  onTwoFingerUndo?: () => void;
  onThreeFingerRedo?: () => void;
  onNearBottomWriting?: () => void;
  onLassoSelect?: (result: LassoSelectionResult | null) => void;
  onShapeDrawn?: (shape: NotebookCleanedShape) => void;
  onShapesChange?: (shapes: NotebookCleanedShape[]) => void;
  onHistoryChange?: (info: { canUndo: boolean; canRedo: boolean; committedKind?: 'canvas' }) => void;
  onStrokeComplete?: (
    strokeCount: number,
    strokes: RawStroke[],
    persistedStrokes: PersistedStroke[],
  ) => void;
  canvasRefExternal?: React.MutableRefObject<DrawingCanvasHandle | null>;
}

/**
 * Snaps a line or arrow endpoint to exact 0°, 45°, 90°, 135°, or 180° when within ±8°
 * so hand-drawn underlines, fraction bars, and graph axes come out razor-straight.
 */
function snapLineToCardinalAngle(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  toleranceDeg = 8,
): { x2: number; y2: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 12) return { x2, y2 };
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const nearest45 = Math.round(angleDeg / 45) * 45;
  if (Math.abs(angleDeg - nearest45) <= toleranceDeg) {
    const rad = (nearest45 * Math.PI) / 180;
    return {
      x2: Number((x1 + Math.cos(rad) * len).toFixed(1)),
      y2: Number((y1 + Math.sin(rad) * len).toFixed(1)),
    };
  }
  return { x2, y2 };
}

interface CanvasHistorySnapshot {
  strokes: PersistedStroke[];
  shapes: CleanedShape[];
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function strokeHitsPoint(stroke: PersistedStroke, pt: RawPoint): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  const threshold = Math.max(18, (stroke.width || 2.4) * 0.72);
  if (pts.length === 1) {
    return Math.hypot(pts[0].x - pt.x, pts[0].y - pt.y) < threshold;
  }
  for (let i = 1; i < pts.length; i++) {
    if (pointToSegmentDist(pt.x, pt.y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) < threshold) {
      return true;
    }
  }
  return false;
}

function shapeHitsPoint(shape: CleanedShape, pt: RawPoint, threshold = 18): boolean {
  if (shape.kind === 'line' || shape.kind === 'arrow') {
    return pointToSegmentDist(pt.x, pt.y, shape.x1, shape.y1, shape.x2, shape.y2) < threshold;
  }
  if (shape.kind === 'circle') {
    const distFromCenter = Math.hypot(pt.x - shape.cx, pt.y - shape.cy);
    return Math.abs(distFromCenter - shape.r) < threshold || distFromCenter < Math.min(threshold, shape.r * 0.4);
  }
  if (shape.kind === 'rect') {
    const minX = Math.min(shape.x1, shape.x2);
    const maxX = Math.max(shape.x1, shape.x2);
    const minY = Math.min(shape.y1, shape.y2);
    const maxY = Math.max(shape.y1, shape.y2);
    const dTop = pointToSegmentDist(pt.x, pt.y, minX, minY, maxX, minY);
    const dBottom = pointToSegmentDist(pt.x, pt.y, minX, maxY, maxX, maxY);
    const dLeft = pointToSegmentDist(pt.x, pt.y, minX, minY, minX, maxY);
    const dRight = pointToSegmentDist(pt.x, pt.y, maxX, minY, maxX, maxY);
    return Math.min(dTop, dBottom, dLeft, dRight) < threshold;
  }
  if (shape.kind === 'triangle') {
    const minX = Math.min(shape.x1, shape.x2);
    const maxX = Math.max(shape.x1, shape.x2);
    const minY = Math.min(shape.y1, shape.y2);
    const maxY = Math.max(shape.y1, shape.y2);
    const topX = (minX + maxX) / 2;
    const d1 = pointToSegmentDist(pt.x, pt.y, topX, minY, maxX, maxY);
    const d2 = pointToSegmentDist(pt.x, pt.y, maxX, maxY, minX, maxY);
    const d3 = pointToSegmentDist(pt.x, pt.y, minX, maxY, topX, minY);
    return Math.min(d1, d2, d3) < threshold;
  }
  if (shape.kind === 'axes') {
    const minX = Math.min(shape.x1, shape.x2);
    const maxX = Math.max(shape.x1, shape.x2);
    const minY = Math.min(shape.y1, shape.y2);
    const maxY = Math.max(shape.y1, shape.y2);
    const dY = pointToSegmentDist(pt.x, pt.y, minX, minY, minX, maxY);
    const dX = pointToSegmentDist(pt.x, pt.y, minX, maxY, maxX, maxY);
    return Math.min(dY, dX) < threshold;
  }
  return false;
}

function drawSingleShape(ctx: CanvasRenderingContext2D, shape: CleanedShape, highlight = false) {
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.lineWidth = highlight ? 2.4 : 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (highlight) {
    ctx.shadowColor = 'rgba(132, 204, 22, 0.55)';
    ctx.shadowBlur = 6;
  }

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
  } else if (shape.kind === 'triangle') {
    const minX = Math.min(shape.x1, shape.x2);
    const maxX = Math.max(shape.x1, shape.x2);
    const minY = Math.min(shape.y1, shape.y2);
    const maxY = Math.max(shape.y1, shape.y2);
    const topX = (minX + maxX) / 2;
    ctx.beginPath();
    ctx.moveTo(topX, minY);
    ctx.lineTo(maxX, maxY);
    ctx.lineTo(minX, maxY);
    ctx.closePath();
    ctx.stroke();
  } else if (shape.kind === 'axes') {
    const minX = Math.min(shape.x1, shape.x2);
    const maxX = Math.max(shape.x1, shape.x2);
    const minY = Math.min(shape.y1, shape.y2);
    const maxY = Math.max(shape.y1, shape.y2);
    // Vertical Y axis + Horizontal X axis meeting at (minX, maxY) with arrowheads
    ctx.beginPath();
    ctx.moveTo(minX, maxY);
    ctx.lineTo(minX, minY);
    ctx.moveTo(minX, maxY);
    ctx.lineTo(maxX, maxY);
    // Y arrowhead (pointing up)
    ctx.moveTo(minX, minY);
    ctx.lineTo(minX - 6, minY + 9);
    ctx.moveTo(minX, minY);
    ctx.lineTo(minX + 6, minY + 9);
    // X arrowhead (pointing right)
    ctx.moveTo(maxX, maxY);
    ctx.lineTo(maxX - 9, maxY - 6);
    ctx.moveTo(maxX, maxY);
    ctx.lineTo(maxX - 9, maxY + 6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSingleStroke(
  ctx: CanvasRenderingContext2D,
  stroke: PersistedStroke,
  predictedTail?: RawPoint[],
) {
  const pts = stroke.points;
  if (pts.length === 0) return;
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.globalAlpha = typeof stroke.opacity === 'number' ? stroke.opacity : 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const isHighlight = typeof stroke.opacity === 'number' && stroke.opacity < 0.6;
  const getPtWidth = (pVal?: number, speedPxPerMs?: number, taper = 1) => {
    if (isHighlight) return stroke.width;
    const pressure = typeof pVal === 'number' && pVal > 0 ? pVal : 0.5;
    return computeDynamicStrokeWidth(stroke.width, pressure, speedPxPerMs) * taper;
  };

  // Single tap / dot support (periods, nikud, etc.)
  if (pts.length === 1 && (!predictedTail || predictedTail.length === 0)) {
    const radius = getPtWidth(pts[0].p) / 2;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (isHighlight) {
    ctx.lineWidth = stroke.width;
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

  // Calligraphic per-segment variable pressure + velocity + subtle organic taper curve
  let prevMidX = pts[0].x;
  let prevMidY = pts[0].y;
  const totalPts = pts.length;
  for (let i = 1; i < totalPts; i++) {
    const curr = pts[i];
    const prev = pts[i - 1];
    const nextMidX = i < totalPts - 1 ? (prev.x + curr.x) / 2 : curr.x;
    const nextMidY = i < totalPts - 1 ? (prev.y + curr.y) / 2 : curr.y;

    let segSpeed: number | undefined;
    if (typeof curr.t === 'number' && typeof prev.t === 'number' && curr.t > prev.t) {
      segSpeed = Math.hypot(curr.x - prev.x, curr.y - prev.y) / (curr.t - prev.t);
    }

    const taper = computeStrokeTaperFactor(i, totalPts, false);
    ctx.beginPath();
    ctx.lineWidth = getPtWidth(((prev.p ?? 0.5) + (curr.p ?? 0.5)) / 2, segSpeed, taper);
    ctx.moveTo(prevMidX, prevMidY);
    ctx.quadraticCurveTo(prev.x, prev.y, nextMidX, nextMidY);
    ctx.stroke();

    prevMidX = nextMidX;
    prevMidY = nextMidY;
  }

  // Live wet-ink lookahead tip from getPredictedEvents() (rendered on activeCanvas only, never persisted)
  if (predictedTail && predictedTail.length > 0) {
    const anchor = pts[totalPts - 1];
    let lastX = anchor.x;
    let lastY = anchor.y;
    ctx.beginPath();
    ctx.lineWidth = getPtWidth(anchor.p ?? 0.5, undefined, 0.92);
    ctx.moveTo(lastX, lastY);
    for (let i = 0; i < predictedTail.length; i++) {
      const pred = predictedTail[i];
      const midX = (lastX + pred.x) / 2;
      const midY = (lastY + pred.y) / 2;
      ctx.quadraticCurveTo(lastX, lastY, midX, midY);
      lastX = pred.x;
      lastY = pred.y;
    }
    ctx.lineTo(lastX, lastY);
    ctx.stroke();
  }

  ctx.restore();
}

export function DrawingCanvas({
  penColor,
  isEraser = false,
  isHighlighter = false,
  isLasso = false,
  shapeTool = null,
  palmRejection = false,
  holdToSnapEnabled = true,
  smartCircleGestureEnabled = true,
  stabilizationLevel = 'smooth',
  hasContentInBox,
  lineWidth = 2.4,
  className = '',
  cleanedShapes = [],
  initialStrokes,
  activeLassoBox = null,
  highlightedStrokeIndices,
  audioSeekMode = false,
  getAudioTag,
  onAudioSeekTap,
  pageKey,
  onPenDetected,
  onCanvasPointerDown,
  onWritingStart,
  onWritingEnd,
  onTwoFingerUndo,
  onThreeFingerRedo,
  onNearBottomWriting,
  onLassoSelect,
  onShapeDrawn,
  onShapesChange,
  onHistoryChange,
  onStrokeComplete,
  canvasRefExternal,
}: DrawingCanvasProps) {
  // Double-buffered dual-canvas: static layer (committed strokes/shapes) + active layer (live 120Hz ink)
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const cachedCssSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const strokeMetricsRef = useRef<{
    left: number;
    top: number;
    scaleX: number;
    scaleY: number;
  } | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const isDrawingRef = useRef<boolean>(false);
  const activeSmootherRef = useRef<InkStrokeSmoother | null>(null);
  const predictedPointsRef = useRef<RawPoint[]>([]);
  const stabilizationLevelRef = useRef<InkStabilizationLevel>(stabilizationLevel);
  stabilizationLevelRef.current = stabilizationLevel;
  const multiTouchTapRef = useRef<{
    maxFingers: number;
    startTime: number;
    moved: boolean;
    startPoints: Array<{ x: number; y: number }>;
  } | null>(null);

  const strokesRef = useRef<PersistedStroke[]>([]);
  const historyStackRef = useRef<CanvasHistorySnapshot[]>([]);
  const redoStackRef = useRef<CanvasHistorySnapshot[]>([]);
  const perPageHistoryMapRef = useRef<
    Map<string, { history: CanvasHistorySnapshot[]; redo: CanvasHistorySnapshot[] }>
  >(new Map());
  const prevPageKeyRef = useRef<string | undefined>(undefined);
  const preEraserSnapshotRef = useRef<CanvasHistorySnapshot | null>(null);
  const eraserMutatedRef = useRef<boolean>(false);
  const activeStrokeRef = useRef<PersistedStroke | null>(null);
  const lassoPointsRef = useRef<RawPoint[]>([]);
  const activeLassoBoxRef = useRef<DrawingCanvasProps['activeLassoBox']>(activeLassoBox);
  activeLassoBoxRef.current = activeLassoBox;
  const draftShapeRef = useRef<CleanedShape | null>(null);
  const snappedHoldShapeRef = useRef<CleanedShape | null>(null);
  const shapeStartRef = useRef<RawPoint | null>(null);
  const isStylusEraserRef = useRef<boolean>(false);
  const lastPenContactTsRef = useRef<number>(0);
  const activeRafIdRef = useRef<number | null>(null);
  const staticRafIdRef = useRef<number | null>(null);
  const holdSnapTimerRef = useRef<number | null>(null);
  const holdAnchorRef = useRef<RawPoint | null>(null);
  const cleanedShapesRef = useRef<CleanedShape[]>(cleanedShapes);
  cleanedShapesRef.current = cleanedShapes;
  const onShapeDrawnRef = useRef(onShapeDrawn);
  onShapeDrawnRef.current = onShapeDrawn;
  const onShapesChangeRef = useRef(onShapesChange);
  onShapesChangeRef.current = onShapesChange;
  const onHistoryChangeRef = useRef(onHistoryChange);
  onHistoryChangeRef.current = onHistoryChange;
  const onLassoSelectRef = useRef(onLassoSelect);
  onLassoSelectRef.current = onLassoSelect;
  const hasContentInBoxRef = useRef(hasContentInBox);
  hasContentInBoxRef.current = hasContentInBox;
  const smartCircleGestureEnabledRef = useRef(smartCircleGestureEnabled);
  smartCircleGestureEnabledRef.current = smartCircleGestureEnabled;
  const penColorRef = useRef(penColor);
  penColorRef.current = penColor;
  const highlightedStrokeSetRef = useRef<Set<number>>(new Set());
  highlightedStrokeSetRef.current = new Set(highlightedStrokeIndices || []);
  const getAudioTagRef = useRef(getAudioTag);
  getAudioTagRef.current = getAudioTag;
  const onAudioSeekTapRef = useRef(onAudioSeekTap);
  onAudioSeekTapRef.current = onAudioSeekTap;

  const captureSnapshot = useCallback(
    (): CanvasHistorySnapshot => ({
      strokes: strokesRef.current.map((s) => ({ ...s, points: [...s.points] })),
      shapes: cleanedShapesRef.current.map((sh) => ({ ...sh })),
    }),
    [],
  );

  const notifyHistory = useCallback((committedKind?: 'canvas') => {
    onHistoryChangeRef.current?.({
      canUndo: historyStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
      committedKind,
    });
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    historyStackRef.current.push(captureSnapshot());
    if (historyStackRef.current.length > 50) {
      historyStackRef.current.shift();
    }
    redoStackRef.current = [];
    notifyHistory('canvas');
  }, [captureSnapshot, notifyHistory]);

  const cancelHoldSnapTimer = useCallback(() => {
    if (holdSnapTimerRef.current !== null) {
      window.clearTimeout(holdSnapTimerRef.current);
      holdSnapTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (activeRafIdRef.current !== null) {
        window.cancelAnimationFrame(activeRafIdRef.current);
      }
      if (staticRafIdRef.current !== null) {
        window.cancelAnimationFrame(staticRafIdRef.current);
      }
      cancelHoldSnapTimer();
    };
  }, [cancelHoldSnapTimer]);

  /** Redraws ONLY the committed bottom static layer (never called on normal pen pointermove). */
  const redrawStatic = useCallback(() => {
    const canvas = staticCanvasRef.current;
    if (!canvas) return;
    const ctx = staticCtxRef.current ?? canvas.getContext('2d');
    if (!ctx) return;
    staticCtxRef.current = ctx;

    const cached = cachedCssSizeRef.current;
    const cssWidth = cached.width > 0 ? cached.width : wrapperRef.current?.clientWidth || canvas.width;
    const cssHeight = cached.height > 0 ? cached.height : wrapperRef.current?.clientHeight || canvas.height;
    const scaleX = canvas.width / Math.max(1, cssWidth);
    const scaleY = canvas.height / Math.max(1, cssHeight);

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    for (const shape of cleanedShapesRef.current) {
      drawSingleShape(ctx, shape);
    }

    for (let sIdx = 0; sIdx < strokesRef.current.length; sIdx++) {
      const stroke = strokesRef.current[sIdx];
      if (highlightedStrokeSetRef.current.has(sIdx)) {
        drawSingleStroke(ctx, {
          ...stroke,
          color: '#A3E635',
          width: Math.max(10, (stroke.width || 2.4) * 3.4),
          opacity: 0.36,
        });
      }
      drawSingleStroke(ctx, stroke);
    }

    if (activeLassoBoxRef.current) {
      const box = activeLassoBoxRef.current;
      ctx.save();
      ctx.strokeStyle = '#65A30D';
      ctx.fillStyle = 'rgba(163, 230, 53, 0.08)';
      ctx.lineWidth = 1.75;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.width, box.height, 10);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, []);

  /** Redraws ONLY the top active overlay (zero layout reflow during 120-240Hz stylus writing). */
  const redrawActive = useCallback(() => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;
    const ctx = activeCtxRef.current ?? canvas.getContext('2d');
    if (!ctx) return;
    activeCtxRef.current = ctx;

    const cached = cachedCssSizeRef.current;
    const cssWidth = cached.width > 0 ? cached.width : wrapperRef.current?.clientWidth || canvas.width;
    const cssHeight = cached.height > 0 ? cached.height : wrapperRef.current?.clientHeight || canvas.height;
    const scaleX = canvas.width / Math.max(1, cssWidth);
    const scaleY = canvas.height / Math.max(1, cssHeight);

    ctx.save();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    if (snappedHoldShapeRef.current) {
      drawSingleShape(ctx, snappedHoldShapeRef.current, true);
    } else if (draftShapeRef.current) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      drawSingleShape(ctx, draftShapeRef.current);
      ctx.restore();
    } else if (activeStrokeRef.current) {
      drawSingleStroke(ctx, activeStrokeRef.current, predictedPointsRef.current);
    }

    if (lassoPointsRef.current.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#65A30D';
      ctx.fillStyle = 'rgba(163, 230, 53, 0.14)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(lassoPointsRef.current[0].x, lassoPointsRef.current[0].y);
      for (let i = 1; i < lassoPointsRef.current.length; i++) {
        ctx.lineTo(lassoPointsRef.current[i].x, lassoPointsRef.current[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }, []);

  const redrawAll = useCallback(() => {
    redrawStatic();
    redrawActive();
  }, [redrawStatic, redrawActive]);

  const scheduleActiveRedraw = useCallback(() => {
    if (activeRafIdRef.current !== null) return;
    activeRafIdRef.current = window.requestAnimationFrame(() => {
      activeRafIdRef.current = null;
      redrawActive();
    });
  }, [redrawActive]);

  const scheduleStaticRedraw = useCallback(() => {
    if (staticRafIdRef.current !== null) return;
    staticRafIdRef.current = window.requestAnimationFrame(() => {
      staticRafIdRef.current = null;
      redrawStatic();
    });
  }, [redrawStatic]);

  useEffect(() => {
    if (!pageKey) return;
    const prevKey = prevPageKeyRef.current;
    if (prevKey && prevKey !== pageKey) {
      if (perPageHistoryMapRef.current.size >= 16 && !perPageHistoryMapRef.current.has(prevKey)) {
        const oldest = perPageHistoryMapRef.current.keys().next().value;
        if (oldest) perPageHistoryMapRef.current.delete(oldest);
      }
      perPageHistoryMapRef.current.set(prevKey, {
        history: [...historyStackRef.current],
        redo: [...redoStackRef.current],
      });
    }
    prevPageKeyRef.current = pageKey;

    strokesRef.current = (initialStrokes || []).map((s) => ({
      points: s.points,
      color: s.color || penColor,
      width: s.width || lineWidth,
      opacity: s.opacity,
      audioRecordingId: s.audioRecordingId,
      audioOffsetMs: s.audioOffsetMs,
    }));
    const savedStacks = perPageHistoryMapRef.current.get(pageKey);
    historyStackRef.current = savedStacks ? [...savedStacks.history] : [];
    redoStackRef.current = savedStacks ? [...savedStacks.redo] : [];
    preEraserSnapshotRef.current = null;
    eraserMutatedRef.current = false;
    activeStrokeRef.current = null;
    draftShapeRef.current = null;
    snappedHoldShapeRef.current = null;
    cancelHoldSnapTimer();
    notifyHistory();
    redrawAll();
  }, [pageKey]);

  // Also sync incoming external stroke changes (e.g. from cloud sync or page restore while not actively drawing)
  useEffect(() => {
    if (isDrawing || !initialStrokes) return;
    if (initialStrokes.length !== strokesRef.current.length) {
      strokesRef.current = initialStrokes.map((s) => ({
        points: s.points,
        color: s.color || penColorRef.current,
        width: s.width || 2.4,
        opacity: s.opacity,
        audioRecordingId: s.audioRecordingId,
        audioOffsetMs: s.audioOffsetMs,
      }));
      redrawStatic();
    }
  }, [initialStrokes, isDrawing, redrawStatic]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const staticCanvas = staticCanvasRef.current;
    const activeCanvas = activeCanvasRef.current;
    if (!wrapper || !staticCanvas || !activeCanvas) return;

    const resize = () => {
      const rect = wrapper.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const cssW = wrapper.clientWidth || rect.width;
      const cssH = wrapper.clientHeight || rect.height;
      cachedCssSizeRef.current = { width: cssW, height: cssH };
      strokeMetricsRef.current = null;
      const zoomRatio = rect.width / Math.max(1, cssW);
      const dpr = Math.min(2, (window.devicePixelRatio || 1) * Math.max(1, zoomRatio));
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (
        staticCanvas.width !== targetW ||
        staticCanvas.height !== targetH ||
        activeCanvas.width !== targetW ||
        activeCanvas.height !== targetH
      ) {
        staticCanvas.width = targetW;
        staticCanvas.height = targetH;
        activeCanvas.width = targetW;
        activeCanvas.height = targetH;
        redrawAll();
      }
    };
    resize();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(wrapper);
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [redrawAll]);

  useEffect(() => {
    redrawStatic();
  }, [cleanedShapes, activeLassoBox, highlightedStrokeIndices, redrawStatic]);

  const emitChange = useCallback(() => {
    const raw = strokesRef.current.map((s) => s.points);
    onStrokeComplete?.(raw.length, raw, [...strokesRef.current]);
  }, [onStrokeComplete]);

  useEffect(() => {
    if (!canvasRefExternal) return;
    canvasRefExternal.current = {
      clear: () => {
        if (strokesRef.current.length > 0 || cleanedShapesRef.current.length > 0) {
          pushUndoSnapshot();
        }
        strokesRef.current = [];
        cleanedShapesRef.current = [];
        activeStrokeRef.current = null;
        draftShapeRef.current = null;
        snappedHoldShapeRef.current = null;
        cancelHoldSnapTimer();
        onShapesChangeRef.current?.([]);
        redrawAll();
        onStrokeComplete?.(0, [], []);
      },
      undo: () => {
        const prev = historyStackRef.current.pop();
        if (!prev) return;
        redoStackRef.current.push(captureSnapshot());
        strokesRef.current = prev.strokes;
        cleanedShapesRef.current = prev.shapes;
        onShapesChangeRef.current?.(prev.shapes as NotebookCleanedShape[]);
        redrawStatic();
        emitChange();
        notifyHistory();
      },
      redo: () => {
        const next = redoStackRef.current.pop();
        if (!next) return;
        historyStackRef.current.push(captureSnapshot());
        strokesRef.current = next.strokes;
        cleanedShapesRef.current = next.shapes;
        onShapesChangeRef.current?.(next.shapes as NotebookCleanedShape[]);
        redrawStatic();
        emitChange();
        notifyHistory();
      },
      recordUndoSnapshot: () => {
        pushUndoSnapshot();
      },
      exportImage: () => {
        const staticCanvas = staticCanvasRef.current;
        const activeCanvas = activeCanvasRef.current;
        if (!staticCanvas || staticCanvas.width === 0 || staticCanvas.height === 0) return null;
        const off = document.createElement('canvas');
        off.width = staticCanvas.width;
        off.height = staticCanvas.height;
        const octx = off.getContext('2d');
        if (!octx) return staticCanvas.toDataURL('image/png');
        octx.fillStyle = '#FBF8F1';
        octx.fillRect(0, 0, off.width, off.height);
        octx.drawImage(staticCanvas, 0, 0);
        if (activeCanvas) octx.drawImage(activeCanvas, 0, 0);
        return off.toDataURL('image/png');
      },
      getStrokes: () => strokesRef.current.map((s) => s.points),
      getCleanWritingStrokes: () =>
        strokesRef.current
          .filter((s) => typeof s.opacity !== 'number' || s.opacity >= 0.65)
          .map((s) => s.points),
      getPersistedStrokes: () => [...strokesRef.current],
      getDimensions: () => {
        const wrapper = wrapperRef.current;
        if (!wrapper) return { width: 140, height: 140 };
        const rect = wrapper.getBoundingClientRect();
        return {
          width: Math.max(40, rect.width || 140),
          height: Math.max(40, rect.height || 140),
        };
      },
      removeStrokes: (indicesToRemove: number[]) => {
        if (indicesToRemove.length === 0) return;
        pushUndoSnapshot();
        const removeSet = new Set(indicesToRemove);
        strokesRef.current = strokesRef.current.filter((_, idx) => !removeSet.has(idx));
        redrawStatic();
        emitChange();
      },
      replaceStrokes: (nextStrokes: RawStroke[]) => {
        pushUndoSnapshot();
        strokesRef.current = nextStrokes.map((pts) => ({
          points: pts,
          color: penColor,
          width: lineWidth,
        }));
        redrawStatic();
        emitChange();
      },
      moveStrokes: (indices: number[], dx: number, dy: number) => {
        if (indices.length === 0 || (dx === 0 && dy === 0)) return;
        const moveSet = new Set(indices);
        strokesRef.current = strokesRef.current.map((s, idx) => {
          if (!moveSet.has(idx)) return s;
          return {
            ...s,
            points: s.points.map((pt) => ({
              ...pt,
              x: Number((pt.x + dx).toFixed(1)),
              y: Number((pt.y + dy).toFixed(1)),
            })),
          };
        });
        redrawStatic();
        emitChange();
      },
      recolorStrokes: (indices: number[], color: string) => {
        if (indices.length === 0) return;
        pushUndoSnapshot();
        const targetSet = new Set(indices);
        strokesRef.current = strokesRef.current.map((s, idx) =>
          targetSet.has(idx) ? { ...s, color } : s,
        );
        redrawStatic();
        emitChange();
      },
      duplicateStrokes: (indices: number[], dx: number, dy: number) => {
        if (indices.length === 0) return [];
        pushUndoSnapshot();
        const startIdx = strokesRef.current.length;
        const clones: PersistedStroke[] = [];
        for (const idx of indices) {
          const orig = strokesRef.current[idx];
          if (!orig) continue;
          clones.push({
            ...orig,
            points: orig.points.map((pt) => ({
              ...pt,
              x: Number((pt.x + dx).toFixed(1)),
              y: Number((pt.y + dy).toFixed(1)),
            })),
          });
        }
        strokesRef.current = [...strokesRef.current, ...clones];
        redrawStatic();
        emitChange();
        return clones.map((_, i) => startIdx + i);
      },
      scaleStrokes: (indices: number[], factor: number) => {
        if (indices.length === 0 || !Number.isFinite(factor) || factor <= 0.2) return;
        const targetSet = new Set(indices);
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const idx of indices) {
          const s = strokesRef.current[idx];
          if (!s) continue;
          for (const pt of s.points) {
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
          }
        }
        if (!Number.isFinite(minX)) return;
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        pushUndoSnapshot();
        strokesRef.current = strokesRef.current.map((s, idx) => {
          if (!targetSet.has(idx)) return s;
          return {
            ...s,
            points: s.points.map((pt) => ({
              ...pt,
              x: Number((cx + (pt.x - cx) * factor).toFixed(1)),
              y: Number((cy + (pt.y - cy) * factor).toFixed(1)),
            })),
          };
        });
        redrawStatic();
        emitChange();
      },
      alignStrokesToRuledLines: (lineStepPx: number) => {
        if (lineStepPx < 16 || strokesRef.current.length === 0) return 0;
        // Group non-highlighter pen strokes into horizontal visual lines by vertical center
        const entries = strokesRef.current.map((s, idx) => {
          let minY = Infinity;
          let maxY = -Infinity;
          for (const pt of s.points) {
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
          }
          const h = Math.max(0, maxY - minY);
          const isHighlighterStroke = typeof s.opacity === 'number' && s.opacity < 0.7;
          // Skip tall diagrams/drawings (> 2.2 * lineStepPx) or highlighter marks
          return { idx, minY, maxY, cy: (minY + maxY) / 2, h, eligible: !isHighlighterStroke && h <= lineStepPx * 2.2 };
        });

        const eligible = entries.filter((e) => e.eligible).sort((a, b) => a.cy - b.cy);
        if (eligible.length === 0) return 0;

        // Cluster strokes into visual writing lines
        const bands: Array<typeof eligible> = [];
        for (const item of eligible) {
          const lastBand = bands[bands.length - 1];
          if (!lastBand) {
            bands.push([item]);
            continue;
          }
          const bandMeanCy = lastBand.reduce((acc, it) => acc + it.cy, 0) / lastBand.length;
          if (Math.abs(item.cy - bandMeanCy) <= lineStepPx * 0.55) {
            lastBand.push(item);
          } else {
            bands.push([item]);
          }
        }

        const deltaByIdx = new Map<number, number>();
        let alignedLines = 0;
        for (const band of bands) {
          const ys: number[] = [];
          for (const item of band) {
            for (const pt of strokesRef.current[item.idx].points) {
              ys.push(pt.y);
            }
          }
          ys.sort((a, b) => a - b);
          if (ys.length === 0) continue;
          // 82nd percentile Y approximates the true writing baseline (ignoring descender tails)
          const baselineY = ys[Math.min(ys.length - 1, Math.floor(ys.length * 0.82))];
          const nearestRuleY = Math.max(lineStepPx, Math.round(baselineY / lineStepPx) * lineStepPx) - 2;
          const dy = nearestRuleY - baselineY;
          if (Math.abs(dy) >= 1.5 && Math.abs(dy) <= lineStepPx * 0.65) {
            alignedLines++;
            for (const item of band) {
              deltaByIdx.set(item.idx, dy);
            }
          }
        }

        if (deltaByIdx.size === 0) return 0;
        pushUndoSnapshot();
        strokesRef.current = strokesRef.current.map((s, idx) => {
          const dy = deltaByIdx.get(idx);
          if (!dy) return s;
          return {
            ...s,
            points: s.points.map((pt) => ({ ...pt, y: Number((pt.y + dy).toFixed(1)) })),
          };
        });
        redrawStatic();
        emitChange();
        return alignedLines;
      },
    };
  }, [
    canvasRefExternal,
    cancelHoldSnapTimer,
    captureSnapshot,
    emitChange,
    lineWidth,
    onStrokeComplete,
    penColor,
    pushUndoSnapshot,
    redrawAll,
    redrawStatic,
  ]);

  const sessionOriginMsRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : Date.now());

  const captureStrokeMetrics = () => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const wrapper = wrapperRef.current;
    const localW = wrapper?.clientWidth || rect.width || 1;
    const localH = wrapper?.clientHeight || rect.height || 1;
    cachedCssSizeRef.current = { width: localW, height: localH };
    const metrics = {
      left: rect.left,
      top: rect.top,
      scaleX: rect.width > 0 ? localW / rect.width : 1,
      scaleY: rect.height > 0 ? localH / rect.height : 1,
    };
    strokeMetricsRef.current = metrics;
    return metrics;
  };

  const toPoint = (
    clientX: number,
    clientY: number,
    pointerType: string,
    pressure: number,
    metrics: { left: number; top: number; scaleX: number; scaleY: number },
    evMeta?: {
      timeStamp?: number;
      tiltX?: number;
      tiltY?: number;
      altitudeAngle?: number;
      azimuthAngle?: number;
      skipCalibrationSample?: boolean;
    },
  ): RawPoint => {
    let calibratedP = 0.5;
    if (pointerType === 'pen') {
      if (pressure > 0) {
        if (!evMeta?.skipCalibrationSample) {
          recordPenPressureSample(pressure);
        }
        calibratedP = normalizeCalibratedPressure(pressure);
      }
    }

    const nowMs =
      typeof evMeta?.timeStamp === 'number' && evMeta.timeStamp > 0
        ? evMeta.timeStamp
        : typeof performance !== 'undefined'
          ? performance.now()
          : Date.now();
    const relT = Math.max(0, Math.round(nowMs - sessionOriginMsRef.current));
    const tilt = evMeta ? extractQuantizedPenTilt({ pointerType, ...evMeta }) : {};

    return {
      x: (clientX - metrics.left) * metrics.scaleX,
      y: (clientY - metrics.top) * metrics.scaleY,
      p: calibratedP,
      t: relT,
      ...(tilt.tx !== undefined ? { tx: tilt.tx } : {}),
      ...(tilt.ty !== undefined ? { ty: tilt.ty } : {}),
    };
  };

  const getCoords = (
    e: React.PointerEvent<HTMLCanvasElement>,
    cachedMetrics?: { left: number; top: number; scaleX: number; scaleY: number } | null,
  ): RawPoint => {
    const metrics = cachedMetrics ?? captureStrokeMetrics();
    if (!metrics) return { x: 0, y: 0 };
    const native = e.nativeEvent as PointerEvent & { altitudeAngle?: number; azimuthAngle?: number };
    return toPoint(e.clientX, e.clientY, e.pointerType, e.pressure, metrics, {
      timeStamp: native.timeStamp,
      tiltX: native.tiltX,
      tiltY: native.tiltY,
      altitudeAngle: native.altitudeAngle,
      azimuthAngle: native.azimuthAngle,
    });
  };

  const buildShapeFromDrag = (start: RawPoint, end: RawPoint): NotebookCleanedShape => {
    const kind = shapeTool || 'line';
    const cx = (start.x + end.x) / 2;
    const cy = (start.y + end.y) / 2;
    const r = Math.max(8, Math.hypot(end.x - start.x, end.y - start.y) / 2);
    return {
      id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      cx,
      cy,
      r,
      color: penColor,
    };
  };

  const isStylusEraserEvent = (e: React.PointerEvent<HTMLCanvasElement>): boolean =>
    e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);

  const eraseAtPoint = (pt: RawPoint) => {
    const beforeStrokes = strokesRef.current.length;
    strokesRef.current = strokesRef.current.filter((s) => !strokeHitsPoint(s, pt));
    const strokesChanged = strokesRef.current.length !== beforeStrokes;

    const beforeShapes = cleanedShapesRef.current.length;
    const nextShapes = cleanedShapesRef.current.filter((sh) => !shapeHitsPoint(sh, pt, 18));
    const shapesChanged = nextShapes.length !== beforeShapes;
    if (shapesChanged) {
      cleanedShapesRef.current = nextShapes;
      onShapesChangeRef.current?.(nextShapes as NotebookCleanedShape[]);
    }

    if (strokesChanged || shapesChanged) {
      eraserMutatedRef.current = true;
    }
    return strokesChanged || shapesChanged;
  };

  const armHoldToSnap = useCallback(
    (anchor: RawPoint) => {
      if (!holdToSnapEnabled || !onShapeDrawnRef.current) return;
      cancelHoldSnapTimer();
      holdAnchorRef.current = anchor;
      holdSnapTimerRef.current = window.setTimeout(() => {
        holdSnapTimerRef.current = null;
        const active = activeStrokeRef.current;
        if (!active || active.points.length < 8) return;
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        let pathLen = 0;
        for (let i = 0; i < active.points.length; i++) {
          const p = active.points[i];
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
          if (i > 0) {
            pathLen += Math.hypot(p.x - active.points[i - 1].x, p.y - active.points[i - 1].y);
          }
        }
        const diag = Math.hypot(maxX - minX, maxY - minY);
        if (diag < 36 || pathLen < 42) return;
        const { cleaned } = detectAndCleanShapes([active.points], penColorRef.current);
        if (cleaned.length > 0) {
          const shape = cleaned[0];
          if (shape.kind === 'line' || shape.kind === 'arrow') {
            const snappedEnd = snapLineToCardinalAngle(shape.x1, shape.y1, shape.x2, shape.y2);
            snappedHoldShapeRef.current = { ...shape, ...snappedEnd };
          } else {
            snappedHoldShapeRef.current = shape;
          }
          activeStrokeRef.current = null;
          predictedPointsRef.current = [];
          redrawActive();
        }
      }, 650);
    },
    [cancelHoldSnapTimer, holdToSnapEnabled, redrawActive],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'pen') {
      lastPenContactTsRef.current = Date.now();
      onPenDetected?.();
    }
    // Strict iPad Palm Rejection: reject finger/palm touches when Palm Rejection is on,
    // OR within 650ms of active Apple Pencil / S-Pen contact, OR if contact area looks like a resting palm
    if (e.pointerType === 'touch') {
      const recentPen = Date.now() - lastPenContactTsRef.current < 650;
      const isBroadPalmContact = (e.width || 0) >= 34 || (e.height || 0) >= 34;
      if (palmRejection || recentPen || isBroadPalmContact) {
        return;
      }
    }

    onCanvasPointerDown?.();

    const canvas = activeCanvasRef.current;
    if (!canvas) return;
    // Capture layout metrics ONCE per stroke so pointermove performs zero layout reflows
    const metrics = captureStrokeMetrics();
    if (!metrics) return;
    const pt = getCoords(e, metrics);

    // Audio-to-Ink Sync: tap any audio-tagged stroke to seek lecture playback (never draw stray ink while in seek mode)
    if (audioSeekMode) {
      const hit = findAudioOffsetForPoint(strokesRef.current, pt.x, pt.y, 38);
      if (hit && onAudioSeekTapRef.current) {
        onAudioSeekTapRef.current(hit);
      }
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    snappedHoldShapeRef.current = null;
    predictedPointsRef.current = [];
    activeSmootherRef.current = null;
    cancelHoldSnapTimer();

    if (isLasso) {
      isDrawingRef.current = true;
      setIsDrawing(true);
      lassoPointsRef.current = [pt];
      redrawActive();
      return;
    }

    onWritingStart?.();

    const eraserActive = isEraser || isStylusEraserEvent(e);
    isStylusEraserRef.current = eraserActive;

    if (eraserActive) {
      preEraserSnapshotRef.current = captureSnapshot();
      eraserMutatedRef.current = false;
      if (eraseAtPoint(pt)) redrawStatic();
      isDrawingRef.current = true;
      setIsDrawing(true);
      return;
    }

    if (shapeTool) {
      isDrawingRef.current = true;
      setIsDrawing(true);
      shapeStartRef.current = pt;
      draftShapeRef.current = buildShapeFromDrag(pt, pt);
      redrawActive();
      return;
    }

    const audioTag = getAudioTagRef.current?.() || null;
    isDrawingRef.current = true;
    setIsDrawing(true);
    const smoother = isHighlighter
      ? null
      : createInkStrokeSmoother(stabilizationLevelRef.current);
    activeSmootherRef.current = smoother;
    const initialPt = smoother ? smoother.push(pt) ?? pt : pt;
    activeStrokeRef.current = {
      points: [initialPt],
      color: penColor,
      width: isHighlighter ? Math.max(6, lineWidth) : lineWidth,
      opacity: isHighlighter ? 0.34 : 1,
      ...(audioTag
        ? { audioRecordingId: audioTag.recordingId, audioOffsetMs: audioTag.offsetMs }
        : {}),
    };
    redrawActive();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    if (e.pointerType === 'pen') {
      lastPenContactTsRef.current = Date.now();
    }
    if (e.pointerType === 'touch' && (palmRejection || Date.now() - lastPenContactTsRef.current < 650)) {
      return;
    }
    const metrics = strokeMetricsRef.current ?? captureStrokeMetrics();
    if (!metrics) return;

    if (isLasso) {
      const pt = toPoint(e.clientX, e.clientY, e.pointerType, e.pressure, metrics);
      const last = lassoPointsRef.current[lassoPointsRef.current.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 3) {
        lassoPointsRef.current.push(pt);
        scheduleActiveRedraw();
      }
      return;
    }

    const eraserActive = isEraser || isStylusEraserRef.current || isStylusEraserEvent(e);
    if (eraserActive) {
      if (!preEraserSnapshotRef.current) {
        preEraserSnapshotRef.current = captureSnapshot();
      }
      const pt = toPoint(e.clientX, e.clientY, e.pointerType, e.pressure, metrics);
      if (eraseAtPoint(pt)) scheduleStaticRedraw();
      return;
    }

    if (shapeTool && shapeStartRef.current) {
      const pt = toPoint(e.clientX, e.clientY, e.pointerType, e.pressure, metrics);
      draftShapeRef.current = buildShapeFromDrag(shapeStartRef.current, pt);
      scheduleActiveRedraw();
      return;
    }

    // If pen already snapped via Hold-to-Snap, allow live resizing/stretching before lift
    if (snappedHoldShapeRef.current) {
      const pt = toPoint(e.clientX, e.clientY, e.pointerType, e.pressure, metrics);
      const s = snappedHoldShapeRef.current;
      if (s.kind === 'line' || s.kind === 'arrow') {
        const snappedEnd = snapLineToCardinalAngle(s.x1, s.y1, pt.x, pt.y);
        snappedHoldShapeRef.current = { ...s, ...snappedEnd };
      } else if (s.kind === 'rect' || s.kind === 'triangle' || s.kind === 'axes') {
        snappedHoldShapeRef.current = { ...s, x2: pt.x, y2: pt.y };
      } else if (s.kind === 'circle') {
        const nextR = Math.max(8, Math.hypot(pt.x - s.cx, pt.y - s.cy));
        snappedHoldShapeRef.current = { ...s, r: nextR };
      }
      scheduleActiveRedraw();
      return;
    }

    if (!activeStrokeRef.current) return;
    const nativeEv = e.nativeEvent as PointerEvent & {
      getPredictedEvents?: () => PointerEvent[];
    };
    const coalesced =
      typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : null;
    const eventsToProcess = coalesced && coalesced.length > 0 ? coalesced : [nativeEv];

    const smoother = activeSmootherRef.current;
    const pts = activeStrokeRef.current.points;
    let lastAdded: RawPoint | null = null;
    for (const ev of eventsToProcess) {
      const penEv = ev as PointerEvent & { altitudeAngle?: number; azimuthAngle?: number };
      const rawPt = toPoint(ev.clientX, ev.clientY, ev.pointerType || e.pointerType, ev.pressure, metrics, {
        timeStamp: penEv.timeStamp,
        tiltX: penEv.tiltX,
        tiltY: penEv.tiltY,
        altitudeAngle: penEv.altitudeAngle,
        azimuthAngle: penEv.azimuthAngle,
      });
      if (smoother) {
        const smoothed = smoother.push(rawPt);
        if (smoothed) {
          pts.push(smoothed);
          lastAdded = smoothed;
        }
      } else {
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(rawPt.x - last.x, rawPt.y - last.y) >= 0.75) {
          pts.push(rawPt);
          lastAdded = rawPt;
        }
      }
    }

    // Subtle 1-2 point wet-ink lookahead from getPredictedEvents() to cut perceived Apple Pencil latency
    if (!isHighlighter && typeof nativeEv.getPredictedEvents === 'function') {
      const predicted = nativeEv.getPredictedEvents();
      if (predicted && predicted.length > 0) {
        const tipList: RawPoint[] = [];
        const maxLookahead = Math.min(2, predicted.length);
        for (let i = 0; i < maxLookahead; i++) {
          const pev = predicted[i];
          tipList.push(
            toPoint(pev.clientX, pev.clientY, pev.pointerType || e.pointerType, pev.pressure, metrics, {
              skipCalibrationSample: true,
            }),
          );
        }
        predictedPointsRef.current = tipList;
      } else {
        predictedPointsRef.current = [];
      }
    } else {
      predictedPointsRef.current = [];
    }

    // Arm/reset Hold-to-Snap timer on regular pen strokes when stylus pauses steadily
    if (holdToSnapEnabled && !isHighlighter && lastAdded && onShapeDrawnRef.current) {
      const anchor = holdAnchorRef.current;
      if (!anchor || Math.hypot(lastAdded.x - anchor.x, lastAdded.y - anchor.y) > 4) {
        armHoldToSnap(lastAdded);
      }
    }

    scheduleActiveRedraw();
  };

  const buildSelectionResult = (
    bbox: { x: number; y: number; width: number; height: number },
    sourceTool: 'pen' | 'lasso',
  ): LassoSelectionResult => {
    const matchedIndices: number[] = [];
    const matchedStrokes: RawStroke[] = [];
    strokesRef.current.forEach((stroke, idx) => {
      const hits = stroke.points.some(
        (sp) =>
          sp.x >= bbox.x &&
          sp.x <= bbox.x + bbox.width &&
          sp.y >= bbox.y &&
          sp.y <= bbox.y + bbox.height,
      );
      if (hits) {
        matchedIndices.push(idx);
        matchedStrokes.push(stroke.points);
      }
    });

    let cropDataUrl: string | null = null;
    const staticCanvas = staticCanvasRef.current;
    const wrapper = wrapperRef.current;
    if (staticCanvas && staticCanvas.width > 0 && staticCanvas.height > 0) {
      const localW = wrapper?.clientWidth || staticCanvas.width;
      const pixelRatio = staticCanvas.width / Math.max(1, localW);
      const sx = Math.max(0, Math.floor(bbox.x * pixelRatio));
      const sy = Math.max(0, Math.floor(bbox.y * pixelRatio));
      const sw = Math.min(staticCanvas.width - sx, Math.max(20, Math.ceil(bbox.width * pixelRatio)));
      const sh = Math.min(staticCanvas.height - sy, Math.max(20, Math.ceil(bbox.height * pixelRatio)));
      if (sw > 0 && sh > 0) {
        const off = document.createElement('canvas');
        off.width = sw;
        off.height = sh;
        const octx = off.getContext('2d');
        if (octx) {
          octx.fillStyle = '#FBF8F1';
          octx.fillRect(0, 0, sw, sh);
          octx.drawImage(staticCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
          cropDataUrl = off.toDataURL('image/png');
        }
      }
    }
    return {
      bbox,
      strokeIndices: matchedIndices,
      strokes: matchedStrokes,
      cropDataUrl,
      sourceTool,
    };
  };

  const detectSmartCircleLoop = (
    pts: RawPoint[],
  ): { x: number; y: number; width: number; height: number } | null => {
    if (pts.length < 10) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let pathLen = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      if (i > 0) {
        pathLen += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
      }
    }
    const width = maxX - minX;
    const height = maxY - minY;
    const diag = Math.hypot(width, height);
    // Strict minimum size & loop circumference so small letters (ס, ם, O, 0) never false-trigger
    if (width < 48 || height < 40 || diag < 62 || pathLen < diag * 1.9) {
      return null;
    }

    // Check loop closure between first few points and last few points
    let minEndDist = Infinity;
    const headCount = Math.min(4, pts.length);
    const tailStart = Math.max(0, pts.length - 4);
    for (let i = 0; i < headCount; i++) {
      for (let j = tailStart; j < pts.length; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        if (d < minEndDist) minEndDist = d;
      }
    }
    if (minEndDist > Math.max(26, diag * 0.44)) {
      return null;
    }

    const pad = 8;
    const bbox = {
      x: Math.max(0, minX - pad),
      y: Math.max(0, minY - pad),
      width: width + pad * 2,
      height: height + pad * 2,
    };

    // Must enclose or intersect existing ink, shape, or rendered page content
    const coreMinX = minX + width * 0.08;
    const coreMaxX = maxX - width * 0.08;
    const coreMinY = minY + height * 0.08;
    const coreMaxY = maxY - height * 0.08;

    const hasInkInside = strokesRef.current.some((s) =>
      s.points.some(
        (sp) => sp.x >= coreMinX && sp.x <= coreMaxX && sp.y >= coreMinY && sp.y <= coreMaxY,
      ),
    );
    const hasShapeInside = cleanedShapesRef.current.some((sh) => {
      if (sh.kind === 'circle') {
        return sh.cx >= bbox.x && sh.cx <= bbox.x + bbox.width && sh.cy >= bbox.y && sh.cy <= bbox.y + bbox.height;
      }
      const midX = (sh.x1 + sh.x2) / 2;
      const midY = (sh.y1 + sh.y2) / 2;
      return midX >= bbox.x && midX <= bbox.x + bbox.width && midY >= bbox.y && midY <= bbox.y + bbox.height;
    });
    const hasDomContent = hasContentInBoxRef.current?.(bbox) ?? false;

    if (!hasInkInside && !hasShapeInside && !hasDomContent) {
      return null;
    }

    return bbox;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    setIsDrawing(false);
    strokeMetricsRef.current = null;
    predictedPointsRef.current = [];
    const smoother = activeSmootherRef.current;
    activeSmootherRef.current = null;
    cancelHoldSnapTimer();
    holdAnchorRef.current = null;
    const wasStylusEraser = isStylusEraserRef.current;
    isStylusEraserRef.current = false;

    const canvas = activeCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }

    if (isLasso) {
      const pts = lassoPointsRef.current;
      lassoPointsRef.current = [];
      if (pts.length >= 3) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        const width = maxX - minX;
        const height = maxY - minY;
        if (width >= 18 && height >= 14) {
          const pad = 10;
          const bbox = {
            x: Math.max(0, minX - pad),
            y: Math.max(0, minY - pad),
            width: width + pad * 2,
            height: height + pad * 2,
          };
          onLassoSelectRef.current?.(buildSelectionResult(bbox, 'lasso'));
          redrawAll();
          return;
        }
      }
      onLassoSelectRef.current?.(null);
      redrawAll();
      return;
    }

    onWritingEnd?.();

    if (isEraser || wasStylusEraser) {
      if (eraserMutatedRef.current && preEraserSnapshotRef.current) {
        historyStackRef.current.push(preEraserSnapshotRef.current);
        if (historyStackRef.current.length > 50) {
          historyStackRef.current.shift();
        }
        redoStackRef.current = [];
        notifyHistory('canvas');
      }
      preEraserSnapshotRef.current = null;
      eraserMutatedRef.current = false;
      redrawAll();
      emitChange();
      return;
    }

    if (snappedHoldShapeRef.current) {
      const snapped = snappedHoldShapeRef.current;
      snappedHoldShapeRef.current = null;
      pushUndoSnapshot();
      const createdShape: NotebookCleanedShape = {
        id: snapped.id || `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: snapped.kind,
        x1: snapped.x1,
        y1: snapped.y1,
        x2: snapped.x2,
        y2: snapped.y2,
        cx: snapped.cx,
        cy: snapped.cy,
        r: snapped.r,
        color: snapped.color,
      };
      cleanedShapesRef.current = [...cleanedShapesRef.current, createdShape];
      onShapeDrawn?.(createdShape);
      redrawAll();
      return;
    }

    if (shapeTool && shapeStartRef.current) {
      const pt = getCoords(e);
      const dist = Math.hypot(pt.x - shapeStartRef.current.x, pt.y - shapeStartRef.current.y);
      if (dist >= 10) {
        pushUndoSnapshot();
        const createdShape = buildShapeFromDrag(shapeStartRef.current, pt);
        cleanedShapesRef.current = [...cleanedShapesRef.current, createdShape];
        onShapeDrawn?.(createdShape);
      }
      shapeStartRef.current = null;
      draftShapeRef.current = null;
      redrawActive();
      return;
    }

    if (activeStrokeRef.current && smoother) {
      const tip = smoother.finish();
      if (tip) {
        activeStrokeRef.current.points.push(tip);
      }
    }

    if (
      activeStrokeRef.current &&
      !isHighlighter &&
      smartCircleGestureEnabledRef.current &&
      onLassoSelectRef.current
    ) {
      const smartBbox = detectSmartCircleLoop(activeStrokeRef.current.points);
      if (smartBbox) {
        // Consume the temporary circle loop cleanly instead of committing an ink scribble
        activeStrokeRef.current = null;
        onLassoSelectRef.current(buildSelectionResult(smartBbox, 'pen'));
        redrawAll();
        return;
      }
    }

    if (activeStrokeRef.current && activeStrokeRef.current.points.length >= 1) {
      const committed = activeStrokeRef.current;
      pushUndoSnapshot();
      strokesRef.current.push(committed);
      if (onNearBottomWriting && wrapperRef.current) {
        const rectH = wrapperRef.current.getBoundingClientRect().height;
        if (rectH > 320) {
          let maxY = 0;
          for (const pt of committed.points) {
            if (pt.y > maxY) maxY = pt.y;
          }
          if (maxY > rectH * 0.85) {
            onNearBottomWriting();
          }
        }
      }
    }
    activeStrokeRef.current = null;
    redrawAll();
    emitChange();
  };

  // Native iPad multi-finger quick tap gestures: 2-finger tap = Undo, 3-finger tap = Redo
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!onTwoFingerUndo && !onThreeFingerRedo) return;
    if (e.touches.length >= 2 && e.touches.length <= 3) {
      const pts = Array.from(e.touches).map((t) => ({ x: t.clientX, y: t.clientY }));
      if (!multiTouchTapRef.current) {
        multiTouchTapRef.current = {
          maxFingers: e.touches.length,
          startTime: Date.now(),
          moved: false,
          startPoints: pts,
        };
      } else {
        multiTouchTapRef.current.maxFingers = Math.max(
          multiTouchTapRef.current.maxFingers,
          e.touches.length,
        );
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const state = multiTouchTapRef.current;
    if (!state || state.moved) return;
    for (let i = 0; i < Math.min(e.touches.length, state.startPoints.length); i++) {
      const dx = e.touches[i].clientX - state.startPoints[i].x;
      const dy = e.touches[i].clientY - state.startPoints[i].y;
      if (Math.hypot(dx, dy) > 18) {
        state.moved = true;
        break;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const state = multiTouchTapRef.current;
    if (!state) return;
    if (e.touches.length === 0) {
      const elapsed = Date.now() - state.startTime;
      multiTouchTapRef.current = null;
      if (!state.moved && elapsed <= 280) {
        if (state.maxFingers === 2 && onTwoFingerUndo) {
          onTwoFingerUndo();
        } else if (state.maxFingers === 3 && onThreeFingerRedo) {
          onThreeFingerRedo();
        }
      }
    }
  };

  // iPadOS Safari native touch & gesture guard:
  // Prevents Scribble / text-selection magnifier / accidental browser zoom while writing with Apple Pencil,
  // while keeping 1-finger finger-scrolling smooth whenever Palm Rejection is active.
  useEffect(() => {
    const canvas = activeCanvasRef.current;
    if (!canvas) return;

    const isStylusTouch = (touch: Touch) =>
      (touch as Touch & { touchType?: string }).touchType === 'stylus';

    const onNativeTouch = (ev: TouchEvent) => {
      if (ev.touches.length === 0) return;
      const hasStylus = Array.from(ev.touches).some(isStylusTouch);
      if (hasStylus) {
        ev.preventDefault();
        return;
      }
      // When drawing with finger (!palmRejection) and 1 finger is down, prevent Safari scroll/magnifier
      if (!palmRejection && ev.touches.length === 1) {
        ev.preventDefault();
      }
    };

    const onNativeGesture = (ev: Event) => {
      ev.preventDefault();
    };

    canvas.addEventListener('touchstart', onNativeTouch, { passive: false });
    canvas.addEventListener('touchmove', onNativeTouch, { passive: false });
    canvas.addEventListener('gesturestart', onNativeGesture, { passive: false });
    canvas.addEventListener('gesturechange', onNativeGesture, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', onNativeTouch);
      canvas.removeEventListener('touchmove', onNativeTouch);
      canvas.removeEventListener('gesturestart', onNativeGesture);
      canvas.removeEventListener('gesturechange', onNativeGesture);
    };
  }, [palmRejection]);

  const wrapperPositionClass = /\b(absolute|fixed)\b/.test(className)
    ? className
    : `relative ${className}`;

  return (
    <div ref={wrapperRef} className={wrapperPositionClass}>
      <canvas
        ref={staticCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
      <canvas
        ref={activeCanvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
        className={`absolute inset-0 w-full h-full ${palmRejection ? 'ketav-ink-pen-only' : 'ketav-ink-draw'} cursor-crosshair`}
      />
    </div>
  );
}
