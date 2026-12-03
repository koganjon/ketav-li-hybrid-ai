/**
 * Adaptive Low-Latency Smooth Ink Engine for Apple Pencil & Stylus Writing.
 *
 * Eliminates glass-surface micro-jitter during slow Hebrew/math writing while
 * preserving instant responsiveness on fast strokes, smoothing noisy hardware
 * pressure spikes, and applying subtle organic start/end taper.
 */

import type { RawPoint } from './handwritingDNA';

export type InkStabilizationLevel = 'natural' | 'smooth' | 'calligraphy';

export const INK_STABILIZATION_STORAGE_KEY = 'ketavli_ink_stabilization_v1';

interface StabilizationParams {
  /** Minimum position filter weight at very slow writing speed (strongest jitter suppression). */
  minAlpha: number;
  /** Maximum position filter weight at fast writing speed (near-zero lag). */
  maxAlpha: number;
  /** Speed (px/ms) at which alpha reaches maxAlpha. */
  fastSpeedPxPerMs: number;
  /** Pressure EMA smoothing weight (lower = smoother width transitions). */
  pressureAlpha: number;
  /** Minimum point spacing (px) to avoid noisy micro-clusters. */
  minSpacingPx: number;
}

const STABILIZATION_PRESETS: Record<InkStabilizationLevel, StabilizationParams> = {
  natural: {
    minAlpha: 0.64,
    maxAlpha: 0.97,
    fastSpeedPxPerMs: 0.9,
    pressureAlpha: 0.45,
    minSpacingPx: 0.65,
  },
  smooth: {
    minAlpha: 0.38,
    maxAlpha: 0.93,
    fastSpeedPxPerMs: 1.05,
    pressureAlpha: 0.34,
    minSpacingPx: 0.8,
  },
  calligraphy: {
    minAlpha: 0.24,
    maxAlpha: 0.86,
    fastSpeedPxPerMs: 1.2,
    pressureAlpha: 0.25,
    minSpacingPx: 0.95,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function loadInkStabilizationLevel(): InkStabilizationLevel {
  if (typeof window === 'undefined') return 'smooth';
  try {
    const saved = window.localStorage.getItem(INK_STABILIZATION_STORAGE_KEY);
    if (saved === 'natural' || saved === 'smooth' || saved === 'calligraphy') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'smooth';
}

export function saveInkStabilizationLevel(level: InkStabilizationLevel): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INK_STABILIZATION_STORAGE_KEY, level);
  } catch {
    // Ignore storage errors
  }
}

export interface InkStrokeSmoother {
  /** Feeds a raw pointer sample and returns the smoothed point (or null if redundant micro-jitter). */
  push(raw: RawPoint): RawPoint | null;
  /** Optionally returns a final catch-up point on pointerup so stroke tips terminate cleanly. */
  finish(): RawPoint | null;
}

/**
 * Creates a stateful per-stroke adaptive velocity-aware smoother (lightweight 1-Euro style).
 * Zero allocations beyond the output RawPoint, safe for 240Hz Apple Pencil coalesced events.
 */
export function createInkStrokeSmoother(
  level: InkStabilizationLevel = 'smooth',
): InkStrokeSmoother {
  const params = STABILIZATION_PRESETS[level] ?? STABILIZATION_PRESETS.smooth;
  let lastSmoothed: RawPoint | null = null;
  let lastRaw: RawPoint | null = null;

  return {
    push(raw: RawPoint): RawPoint | null {
      lastRaw = raw;
      if (!lastSmoothed) {
        const first: RawPoint = {
          ...raw,
          p: typeof raw.p === 'number' && raw.p > 0 ? raw.p : 0.5,
        };
        lastSmoothed = first;
        return first;
      }

      const dx = raw.x - lastSmoothed.x;
      const dy = raw.y - lastSmoothed.y;
      const dist = Math.hypot(dx, dy);
      if (dist < params.minSpacingPx) {
        return null;
      }

      const rawDt =
        typeof raw.t === 'number' && typeof lastSmoothed.t === 'number'
          ? raw.t - lastSmoothed.t
          : 8;
      const dt = clamp(rawDt > 0 ? rawDt : 8, 2, 80);
      const speed = dist / dt;

      // Interpolate smoothly from minAlpha (slow/careful) to maxAlpha (fast/fluid)
      const speedRatio = clamp((speed - 0.04) / Math.max(0.2, params.fastSpeedPxPerMs - 0.04), 0, 1);
      const alphaPos = params.minAlpha + (params.maxAlpha - params.minAlpha) * speedRatio;

      const nextX = lastSmoothed.x + dx * alphaPos;
      const nextY = lastSmoothed.y + dy * alphaPos;

      const prevP = typeof lastSmoothed.p === 'number' ? lastSmoothed.p : 0.5;
      const currP = typeof raw.p === 'number' && raw.p > 0 ? raw.p : prevP;
      const nextP = Number((prevP + (currP - prevP) * params.pressureAlpha).toFixed(3));

      const smoothed: RawPoint = {
        x: Number(nextX.toFixed(2)),
        y: Number(nextY.toFixed(2)),
        p: nextP,
        ...(typeof raw.t === 'number' ? { t: raw.t } : {}),
        ...(typeof raw.tx === 'number' ? { tx: raw.tx } : {}),
        ...(typeof raw.ty === 'number' ? { ty: raw.ty } : {}),
      };
      lastSmoothed = smoothed;
      return smoothed;
    },

    finish(): RawPoint | null {
      if (!lastSmoothed || !lastRaw) return null;
      const dist = Math.hypot(lastRaw.x - lastSmoothed.x, lastRaw.y - lastSmoothed.y);
      if (dist < 1.5) return null;
      // Gently pull tip 65% toward final lift point so strokes land cleanly without sudden kinks
      const tip: RawPoint = {
        x: Number((lastSmoothed.x + (lastRaw.x - lastSmoothed.x) * 0.65).toFixed(2)),
        y: Number((lastSmoothed.y + (lastRaw.y - lastSmoothed.y) * 0.65).toFixed(2)),
        p: lastSmoothed.p,
        ...(typeof lastRaw.t === 'number' ? { t: lastRaw.t } : {}),
      };
      lastSmoothed = tip;
      return tip;
    },
  };
}

/**
 * Computes a subtle organic start/end taper multiplier for natural pen strokes.
 * Leaves highlighters and very short dots/nikud (< 6 points) untouched.
 */
export function computeStrokeTaperFactor(
  pointIndex: number,
  totalPoints: number,
  isHighlighter = false,
): number {
  if (isHighlighter || totalPoints < 6) return 1.0;
  if (pointIndex <= 0) return 0.78;
  if (pointIndex === 1) return 0.91;
  if (pointIndex >= totalPoints - 1) return 0.76;
  if (pointIndex === totalPoints - 2) return 0.89;
  return 1.0;
}
