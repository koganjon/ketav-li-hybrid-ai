/**
 * Passive & Explicit Per-Device Stylus Pressure Calibration + Pen Dynamics helpers.
 *
 * Apple Pencil and Samsung S Pen report very different raw pressure curves in Web PointerEvents.
 * By tracking a compact 64-bin pressure histogram per device class, raw hardware pressure is
 * mapped to a personal percentile [0.05 .. 0.98] without hitting an artificial ceiling at 0.8.
 */

export interface PenCalibrationProfile {
  deviceKey: string;
  sampleCount: number;
  bins: number[]; // 64 bins across (0, 1]
  p10: number;
  p50: number;
  p90: number;
  explicitLevels?: { light: number; medium: number; heavy: number };
  updatedAt: number;
}

export interface PenTiltSnapshot {
  tx?: number; // quantized integer degrees -90..90
  ty?: number; // quantized integer degrees -90..90
}

export interface StrokeDynamicsSummary {
  avgSpeedPxPerMs: number;
  pace: 'neat' | 'natural' | 'fast';
  durationMs: number;
  avgTiltDeg?: number;
}

const STORAGE_KEY = 'ketavli_pen_calibration_v1';
const BIN_COUNT = 64;
const MIN_PASSIVE_SAMPLES = 24;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function detectDeviceStylusKey(): string {
  if (typeof navigator === 'undefined') return 'generic-pen';
  const ua = navigator.userAgent || '';
  if (/iPad|Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1) {
    return 'ipad-apple-pencil';
  }
  if (/Samsung|SM-[A-Z0-9]+/i.test(ua)) {
    return 'galaxy-s-pen';
  }
  if (/Android/i.test(ua)) {
    return 'android-stylus';
  }
  return 'desktop-pen';
}

export function createEmptyPenCalibration(deviceKey = detectDeviceStylusKey()): PenCalibrationProfile {
  return {
    deviceKey,
    sampleCount: 0,
    bins: new Array(BIN_COUNT).fill(0),
    p10: 0.15,
    p50: 0.5,
    p90: 0.85,
    updatedAt: Date.now(),
  };
}

function computeQuantileFromBins(bins: number[], total: number, q: number): number {
  if (total <= 0) return q;
  const target = total * q;
  let acc = 0;
  for (let i = 0; i < bins.length; i++) {
    acc += bins[i];
    if (acc >= target) {
      return Number(((i + 0.5) / bins.length).toFixed(3));
    }
  }
  return 0.95;
}

let cachedProfile: PenCalibrationProfile | null = null;
let persistCounter = 0;

export function loadPenCalibration(deviceKey = detectDeviceStylusKey()): PenCalibrationProfile {
  if (cachedProfile && cachedProfile.deviceKey === deviceKey) {
    return cachedProfile;
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${STORAGE_KEY}:${deviceKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PenCalibrationProfile>;
        if (parsed && Array.isArray(parsed.bins) && parsed.bins.length === BIN_COUNT) {
          cachedProfile = {
            deviceKey,
            sampleCount: Number(parsed.sampleCount || 0),
            bins: parsed.bins.map((n) => Math.max(0, Number(n || 0))),
            p10: Number(parsed.p10 ?? 0.15),
            p50: Number(parsed.p50 ?? 0.5),
            p90: Number(parsed.p90 ?? 0.85),
            explicitLevels: parsed.explicitLevels,
            updatedAt: Number(parsed.updatedAt || Date.now()),
          };
          return cachedProfile;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  cachedProfile = createEmptyPenCalibration(deviceKey);
  return cachedProfile;
}

function persistPenCalibration(profile: PenCalibrationProfile): void {
  cachedProfile = profile;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY}:${profile.deviceKey}`, JSON.stringify(profile));
  } catch {
    // Ignore quota errors
  }
}

export function resetPenCalibration(deviceKey = detectDeviceStylusKey()): PenCalibrationProfile {
  const fresh = createEmptyPenCalibration(deviceKey);
  persistPenCalibration(fresh);
  return fresh;
}

/**
 * Passively records a real stylus pressure sample into the 64-bin histogram and refreshes
 * personal p10/p50/p90 percentiles. Persists periodically to avoid localStorage thrash.
 */
export function recordPenPressureSample(
  rawPressure: number,
  profile?: PenCalibrationProfile,
): PenCalibrationProfile {
  const target = profile ?? loadPenCalibration();
  if (!Number.isFinite(rawPressure) || rawPressure <= 0.01 || rawPressure > 1) {
    return target;
  }
  const idx = clamp(Math.floor(rawPressure * BIN_COUNT), 0, BIN_COUNT - 1);
  target.bins[idx] = (target.bins[idx] || 0) + 1;
  target.sampleCount += 1;

  // Gentle decay above 4000 samples so calibration adapts if user changes nib/grip
  if (target.sampleCount > 4000) {
    let nextTotal = 0;
    for (let i = 0; i < BIN_COUNT; i++) {
      target.bins[i] = Math.floor(target.bins[i] * 0.5);
      nextTotal += target.bins[i];
    }
    target.sampleCount = nextTotal;
  }

  if (target.sampleCount >= MIN_PASSIVE_SAMPLES) {
    target.p10 = computeQuantileFromBins(target.bins, target.sampleCount, 0.1);
    target.p50 = computeQuantileFromBins(target.bins, target.sampleCount, 0.5);
    target.p90 = computeQuantileFromBins(target.bins, target.sampleCount, 0.9);
  }
  target.updatedAt = Date.now();

  if (!profile) {
    persistCounter++;
    if (persistCounter % 30 === 0) {
      persistPenCalibration(target);
    }
  }
  return target;
}

/**
 * Explicit 3-level calibration (light, medium, heavy strokes) for users who want immediate
 * device parity without waiting for passive samples.
 */
export function applyExplicitPenCalibration(
  light: number,
  medium: number,
  heavy: number,
  profile?: PenCalibrationProfile,
): PenCalibrationProfile {
  const target = profile ? { ...profile, bins: [...profile.bins] } : loadPenCalibration();
  const l = clamp(light, 0.03, 0.85);
  const h = clamp(Math.max(heavy, l + 0.12), 0.2, 1.0);
  const m = clamp(medium, l + 0.04, h - 0.04);
  target.explicitLevels = { light: Number(l.toFixed(3)), medium: Number(m.toFixed(3)), heavy: Number(h.toFixed(3)) };
  target.p10 = target.explicitLevels.light;
  target.p50 = target.explicitLevels.medium;
  target.p90 = target.explicitLevels.heavy;
  target.updatedAt = Date.now();
  if (!profile) {
    persistPenCalibration(target);
  }
  return target;
}

/**
 * Maps raw hardware pressure (0..1) into a normalized personal percentile [0.05..0.98]
 * using explicit calibration if set, otherwise passive p10/p50/p90 once warmed up.
 */
export function normalizeCalibratedPressure(
  rawPressure: number,
  profile?: PenCalibrationProfile,
): number {
  if (!Number.isFinite(rawPressure) || rawPressure <= 0) return 0.5;
  const cal = profile ?? loadPenCalibration();
  const isReady = Boolean(cal.explicitLevels) || cal.sampleCount >= MIN_PASSIVE_SAMPLES;
  if (!isReady) {
    return Number(clamp(rawPressure, 0.05, 0.98).toFixed(3));
  }
  const p10 = cal.explicitLevels?.light ?? cal.p10;
  const p50 = cal.explicitLevels?.medium ?? cal.p50;
  const p90 = cal.explicitLevels?.heavy ?? cal.p90;

  const lowSpan = Math.max(0.05, p50 - p10);
  const highSpan = Math.max(0.05, p90 - p50);

  let mapped: number;
  if (rawPressure <= p50) {
    // Map [p10 .. p50] -> [0.15 .. 0.50] smoothly
    mapped = 0.5 - ((p50 - rawPressure) / lowSpan) * 0.35;
  } else {
    // Map [p50 .. p90] -> [0.50 .. 0.88] smoothly, leaving headroom up to 0.98 for extra-heavy strokes
    mapped = 0.5 + ((rawPressure - p50) / highSpan) * 0.38;
  }
  return Number(clamp(mapped, 0.05, 0.98).toFixed(3));
}

/**
 * Extracts quantized integer tilt degrees (-90..90) from a PointerEvent, supporting both
 * W3C tiltX/tiltY (S Pen / Chrome) and Safari/Apple Pencil altitudeAngle/azimuthAngle.
 */
export function extractQuantizedPenTilt(ev: {
  pointerType?: string;
  tiltX?: number;
  tiltY?: number;
  altitudeAngle?: number;
  azimuthAngle?: number;
}): PenTiltSnapshot {
  if (ev.pointerType !== 'pen') return {};

  let tx = typeof ev.tiltX === 'number' && Number.isFinite(ev.tiltX) ? ev.tiltX : 0;
  let ty = typeof ev.tiltY === 'number' && Number.isFinite(ev.tiltY) ? ev.tiltY : 0;

  if (
    tx === 0 &&
    ty === 0 &&
    typeof ev.altitudeAngle === 'number' &&
    typeof ev.azimuthAngle === 'number' &&
    ev.altitudeAngle > 0 &&
    ev.altitudeAngle < Math.PI / 2 - 0.01
  ) {
    const tanAlt = Math.tan(ev.altitudeAngle);
    tx = (Math.atan(Math.cos(ev.azimuthAngle) / Math.max(0.05, tanAlt)) * 180) / Math.PI;
    ty = (Math.atan(Math.sin(ev.azimuthAngle) / Math.max(0.05, tanAlt)) * 180) / Math.PI;
  }

  const qx = clamp(Math.round(tx), -90, 90);
  const qy = clamp(Math.round(ty), -90, 90);
  if (qx === 0 && qy === 0) return {};
  return { tx: qx, ty: qy };
}

/**
 * Computes calligraphic stroke width using calibrated pressure and optional instantaneous
 * velocity (px/ms): faster strokes thin subtly, slower/deliberate strokes feel fuller,
 * with no premature saturation at pressure >= 0.8.
 */
export function computeDynamicStrokeWidth(
  baseWidth: number,
  calibratedPressure = 0.5,
  speedPxPerMs?: number,
): number {
  const p = clamp(calibratedPressure, 0.05, 1.0);
  // Comfortable, forgiving pressure curve across [0.05 .. 1.0]: light touch writes clearly without pressing hard on glass
  const pressureFactor = 0.68 + Math.pow(p, 0.86) * 0.78;
  // Subtle velocity modulation: fast flicks (>1.2 px/ms) taper up to -14%; slow careful strokes +6%
  const velocityFactor =
    typeof speedPxPerMs === 'number' && Number.isFinite(speedPxPerMs) && speedPxPerMs >= 0
      ? clamp(1.06 - speedPxPerMs * 0.14, 0.84, 1.06)
      : 1.0;
  return Math.max(0.85, baseWidth * pressureFactor * velocityFactor);
}

/**
 * Summarizes writing dynamics (average speed, pace tier, duration, average tilt) from raw strokes
 * containing optional timestamps (`t` in ms) and tilt (`tx`/`ty` in deg).
 */
export function summarizeStrokeDynamics(
  strokes: Array<Array<{ x: number; y: number; t?: number; tx?: number; ty?: number }>>,
): StrokeDynamicsSummary | null {
  let totalDist = 0;
  let totalTime = 0;
  let tiltSum = 0;
  let tiltCount = 0;

  for (const st of strokes) {
    for (let i = 0; i < st.length; i++) {
      const pt = st[i];
      if (typeof pt.tx === 'number' || typeof pt.ty === 'number') {
        tiltSum += Math.hypot(pt.tx ?? 0, pt.ty ?? 0);
        tiltCount++;
      }
      if (i > 0) {
        const prev = st[i - 1];
        if (typeof pt.t === 'number' && typeof prev.t === 'number') {
          const dt = pt.t - prev.t;
          if (dt > 0 && dt < 2000) {
            totalDist += Math.hypot(pt.x - prev.x, pt.y - prev.y);
            totalTime += dt;
          }
        }
      }
    }
  }

  if (totalTime <= 0) return null;
  const avgSpeedPxPerMs = Number((totalDist / totalTime).toFixed(3));
  const pace: StrokeDynamicsSummary['pace'] =
    avgSpeedPxPerMs < 0.28 ? 'neat' : avgSpeedPxPerMs > 0.72 ? 'fast' : 'natural';

  return {
    avgSpeedPxPerMs,
    pace,
    durationMs: Math.round(totalTime),
    ...(tiltCount > 0 ? { avgTiltDeg: Number((tiltSum / tiltCount).toFixed(1)) } : {}),
  };
}
