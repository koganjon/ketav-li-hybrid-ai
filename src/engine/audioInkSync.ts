import type { PersistedStroke } from '../types';
import { idbDelete, idbGet, idbSet } from './indexedDbStorage';

const AUDIO_BLOB_PREFIX = 'ketavli_audio_blob_v1::';

export interface StoredAudioRecord {
  mimeType: string;
  buffer: ArrayBuffer;
}

export interface AudioStrokeHit {
  recordingId: string;
  offsetMs: number;
  strokeIndex: number;
  distancePx: number;
}

/**
 * Persists a recorded lecture audio Blob in IndexedDB as an ArrayBuffer + mimeType
 * so Safari / iPad / Chrome reliably reconstruct it across reloads.
 */
export async function saveAudioRecordingBlob(recordingId: string, blob: Blob): Promise<boolean> {
  try {
    const buffer = await blob.arrayBuffer();
    return await idbSet(`${AUDIO_BLOB_PREFIX}${recordingId}`, {
      mimeType: blob.type || 'audio/webm',
      buffer,
    } satisfies StoredAudioRecord);
  } catch {
    return false;
  }
}

export async function loadAudioRecordingBlob(recordingId: string): Promise<Blob | null> {
  try {
    const stored = await idbGet<StoredAudioRecord>(`${AUDIO_BLOB_PREFIX}${recordingId}`);
    if (!stored || !stored.buffer) return null;
    return new Blob([stored.buffer], { type: stored.mimeType || 'audio/webm' });
  } catch {
    return null;
  }
}

export async function deleteAudioRecordingBlob(recordingId: string): Promise<void> {
  await idbDelete(`${AUDIO_BLOB_PREFIX}${recordingId}`);
}

function pointToSegDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Finds the nearest audio-synced stroke to a tapped point (x, y) on the canvas
 * so tapping handwritten notes jumps audio playback to the exact moment it was written.
 */
export function findAudioOffsetForPoint(
  strokes: PersistedStroke[],
  x: number,
  y: number,
  maxDistPx = 28,
  preferredRecordingId?: string,
): AudioStrokeHit | null {
  let best: AudioStrokeHit | null = null;

  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (!s.audioRecordingId || typeof s.audioOffsetMs !== 'number') continue;
    if (preferredRecordingId && s.audioRecordingId !== preferredRecordingId) continue;

    const pts = s.points;
    if (!pts || pts.length === 0) continue;

    let minDist = Infinity;
    if (pts.length === 1) {
      minDist = Math.hypot(pts[0].x - x, pts[0].y - y);
    } else {
      for (let j = 1; j < pts.length; j++) {
        const d = pointToSegDist(x, y, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y);
        if (d < minDist) minDist = d;
      }
    }

    if (minDist <= maxDistPx && (!best || minDist < best.distancePx)) {
      best = {
        recordingId: s.audioRecordingId,
        offsetMs: Math.max(0, s.audioOffsetMs),
        strokeIndex: i,
        distancePx: minDist,
      };
    }
  }

  return best;
}

/**
 * Returns the indices of strokes written within `windowMs` of the current playback time
 * so the canvas can subtly illuminate the ink as the lecture audio plays back.
 */
export function getActiveStrokeIndicesAtTime(
  strokes: PersistedStroke[],
  recordingId: string,
  currentTimeMs: number,
  windowMs = 2400,
): number[] {
  const active: number[] = [];
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (s.audioRecordingId !== recordingId || typeof s.audioOffsetMs !== 'number') continue;
    const diff = currentTimeMs - s.audioOffsetMs;
    if (diff >= -450 && diff <= windowMs) {
      active.push(i);
    }
  }
  return active;
}

/**
 * Computes deduplicated normalized timeline marker positions [0..1] for where
 * ink strokes were written during a lecture recording.
 */
export function getStrokeTimelineMarkers(
  strokes: PersistedStroke[],
  recordingId: string,
  durationMs: number,
  maxMarkers = 36,
): number[] {
  if (durationMs <= 0) return [];
  const raw = strokes
    .filter((s) => s.audioRecordingId === recordingId && typeof s.audioOffsetMs === 'number')
    .map((s) => Math.max(0, Math.min(1, (s.audioOffsetMs as number) / durationMs)))
    .sort((a, b) => a - b);

  if (raw.length === 0) return [];
  const deduped: number[] = [];
  const minGap = 1 / Math.max(12, maxMarkers);
  for (const pos of raw) {
    if (deduped.length === 0 || pos - deduped[deduped.length - 1] >= minGap) {
      deduped.push(pos);
    }
  }
  return deduped;
}

export function formatAudioTimestamp(ms: number): string {
  const safeSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(safeSec / 60);
  const s = safeSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
