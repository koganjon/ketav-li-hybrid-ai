import type { CourseNotebook, NotebookPage } from '../types';

export const OFFLINE_SYNC_QUEUE_KEY = 'ketavli_offline_sync_queue_v1';

interface QueueEntry {
  courseId: string;
  queuedAt: number;
}

type QueueListener = (pendingCourseIds: string[]) => void;

const listeners = new Set<QueueListener>();

function readRawQueue(): QueueEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueueEntry =>
        Boolean(item && typeof item.courseId === 'string' && typeof item.queuedAt === 'number'),
    );
  } catch {
    return [];
  }
}

function writeRawQueue(entries: QueueEntry[]): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(OFFLINE_SYNC_QUEUE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore storage quota errors
    }
  }
  const ids = entries.map((e) => e.courseId);
  for (const listener of listeners) {
    try {
      listener(ids);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getDirtyCourseIds(): string[] {
  return readRawQueue().map((e) => e.courseId);
}

export function enqueueDirtyCourse(courseId: string): string[] {
  if (!courseId) return getDirtyCourseIds();
  const existing = readRawQueue();
  const filtered = existing.filter((e) => e.courseId !== courseId);
  filtered.push({ courseId, queuedAt: Date.now() });
  writeRawQueue(filtered);
  return filtered.map((e) => e.courseId);
}

export function clearDirtyCourse(courseId: string): string[] {
  const next = readRawQueue().filter((e) => e.courseId !== courseId);
  writeRawQueue(next);
  return next.map((e) => e.courseId);
}

export function clearAllDirtyCourses(): void {
  writeRawQueue([]);
}

export function subscribeOfflineSyncQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  listener(getDirtyCourseIds());
  return () => {
    listeners.delete(listener);
  };
}

type PageStroke = NotebookPage['strokes'][number];

/**
 * Deterministic fingerprint for a handwritten stroke based on geometry, color, and width
 * so concurrent edits across devices can be merged without duplicating strokes.
 */
export function computeStrokeFingerprint(stroke: PageStroke): string {
  const pts = Array.isArray(stroke?.points) ? stroke.points : [];
  if (pts.length === 0) return `empty|${stroke?.color || ''}|${stroke?.width || 0}`;
  const first = pts[0];
  const mid = pts[Math.floor(pts.length / 2)];
  const last = pts[pts.length - 1];
  const r = (n: number) => Math.round(Number(n || 0) * 2) / 2;
  return `${pts.length}|${r(first.x)},${r(first.y)}|${r(mid.x)},${r(mid.y)}|${r(last.x)},${r(last.y)}|${stroke.color || ''}|${r(stroke.width || 0)}`;
}

/**
 * Unions strokes from a primary copy and a secondary copy without duplicating identical strokes.
 */
export function mergeStrokesConflictSafe(
  primaryStrokes: NotebookPage['strokes'] | undefined,
  secondaryStrokes: NotebookPage['strokes'] | undefined,
): NotebookPage['strokes'] {
  const primary = Array.isArray(primaryStrokes) ? primaryStrokes : [];
  const secondary = Array.isArray(secondaryStrokes) ? secondaryStrokes : [];
  if (secondary.length === 0) return primary;
  if (primary.length === 0) return secondary;

  const seen = new Set<string>();
  const out: NotebookPage['strokes'] = [];
  for (const s of primary) {
    const fp = computeStrokeFingerprint(s);
    seen.add(fp);
    out.push(s);
  }
  for (const s of secondary) {
    const fp = computeStrokeFingerprint(s);
    if (!seen.has(fp)) {
      seen.add(fp);
      out.push(s);
    }
  }
  return out;
}

function preserveLocalHeavyMedia(winner: NotebookPage, fallback: NotebookPage): NotebookPage {
  let next = winner;
  // Preserve PDF background if the winning cloud snapshot dropped it (>420KB limit)
  if (!next.pdfBackgroundDataUrl && fallback.pdfBackgroundDataUrl) {
    next = { ...next, pdfBackgroundDataUrl: fallback.pdfBackgroundDataUrl };
  }
  // Preserve high-res embedded object images if the winning cloud snapshot omitted imageDataUrl (>180KB limit)
  if (Array.isArray(next.objects) && Array.isArray(fallback.objects) && fallback.objects.length > 0) {
    const fallbackImgById = new Map<string, string>();
    for (const obj of fallback.objects) {
      if (obj.id && obj.imageDataUrl) {
        fallbackImgById.set(obj.id, obj.imageDataUrl);
      }
    }
    if (fallbackImgById.size > 0) {
      let restoredAny = false;
      const mergedObjects = next.objects.map((obj) => {
        if (!obj.imageDataUrl && obj.id && fallbackImgById.has(obj.id)) {
          restoredAny = true;
          return { ...obj, imageDataUrl: fallbackImgById.get(obj.id) };
        }
        return obj;
      });
      if (restoredAny) {
        next = { ...next, objects: mergedObjects };
      }
    }
  }
  return next;
}

/**
 * Conflict-safe page merge:
 * 1. Preserves whichever version has the newer `updatedAt` timestamp for metadata.
 * 2. NEVER allows a legacy truncated cloud snapshot (<= 450 strokes) to wipe out a richer
 *    local page's strokes — unions unique strokes via `mergeStrokesConflictSafe`.
 * 3. Preserves local-only heavy media (`pdfBackgroundDataUrl` > 420KB, object `imageDataUrl` > 180KB)
 *    when the newer cloud copy omitted them due to Firestore document limits.
 * 4. On equal/near-simultaneous timestamps (<= 5s), unions strokes from both devices.
 */
export function mergePagesPreferNewer(
  localPages: NotebookPage[] | undefined,
  remotePages: NotebookPage[] | undefined,
): NotebookPage[] {
  const localList = Array.isArray(localPages) ? localPages : [];
  const remoteList = Array.isArray(remotePages) ? remotePages : [];
  if (localList.length === 0) return remoteList;
  if (remoteList.length === 0) return localList;

  const localById = new Map<string, NotebookPage>();
  for (const p of localList) {
    localById.set(p.id, p);
  }

  const seenIds = new Set<string>();
  const merged: NotebookPage[] = [];

  for (const remote of remoteList) {
    seenIds.add(remote.id);
    const local = localById.get(remote.id);
    if (!local) {
      merged.push(remote);
      continue;
    }
    const localTs = Number(local.updatedAt || 0);
    const remoteTs = Number(remote.updatedAt || 0);
    const localStrokes = Array.isArray(local.strokes) ? local.strokes : [];
    const remoteStrokes = Array.isArray(remote.strokes) ? remote.strokes : [];

    // Guard against legacy 450-stroke cloud truncation clobbering a full local page
    const remoteLooksTruncated =
      localStrokes.length > 450 && remoteStrokes.length > 0 && remoteStrokes.length <= 450;
    const isConcurrentEdit = Math.abs(localTs - remoteTs) <= 5_000;

    if (localTs > remoteTs) {
      let winner = preserveLocalHeavyMedia(local, remote);
      if (isConcurrentEdit && remoteStrokes.length > 0) {
        winner = {
          ...winner,
          strokes: mergeStrokesConflictSafe(localStrokes, remoteStrokes),
        };
      }
      merged.push(winner);
    } else if (remoteTs > localTs) {
      let winner = preserveLocalHeavyMedia(remote, local);
      if (remoteLooksTruncated || isConcurrentEdit) {
        winner = {
          ...winner,
          strokes: mergeStrokesConflictSafe(localStrokes, remoteStrokes),
        };
      }
      merged.push(winner);
    } else {
      // Equal timestamps: union strokes and preserve richer media/objects
      const localWeight =
        localStrokes.length * 2 +
        (local.objects?.length || 0) * 3 +
        (local.insertedNotes?.length || 0);
      const remoteWeight =
        remoteStrokes.length * 2 +
        (remote.objects?.length || 0) * 3 +
        (remote.insertedNotes?.length || 0);
      const base =
        localWeight >= remoteWeight
          ? preserveLocalHeavyMedia(local, remote)
          : preserveLocalHeavyMedia(remote, local);
      merged.push({
        ...base,
        strokes: mergeStrokesConflictSafe(
          localWeight >= remoteWeight ? localStrokes : remoteStrokes,
          localWeight >= remoteWeight ? remoteStrokes : localStrokes,
        ),
      });
    }
  }

  // Keep any pages created strictly offline that do not yet exist in the cloud snapshot
  for (const local of localList) {
    if (!seenIds.has(local.id)) {
      merged.push(local);
    }
  }

  return merged;
}

/**
 * Merges a locally edited course with a remote cloud course while preserving
 * newer local page edits (e.g., pages written offline on an iPad in a lecture hall).
 */
export function mergeCoursePreferNewer(
  localCourse: CourseNotebook | undefined,
  remoteCourse: CourseNotebook,
): CourseNotebook {
  if (!localCourse) return remoteCourse;

  const localNbById = new Map((localCourse.notebooks || []).map((nb) => [nb.id, nb]));
  const remoteNotebooks = remoteCourse.notebooks || [];
  const seenNbIds = new Set<string>();

  const mergedNotebooks = remoteNotebooks.map((remoteNb) => {
    seenNbIds.add(remoteNb.id);
    const localNb = localNbById.get(remoteNb.id);
    if (!localNb) return remoteNb;

    const localTopicById = new Map((localNb.topics || []).map((tp) => [tp.id, tp]));
    const seenTopicIds = new Set<string>();
    const mergedTopics = (remoteNb.topics || []).map((remoteTp) => {
      seenTopicIds.add(remoteTp.id);
      const localTp = localTopicById.get(remoteTp.id);
      if (!localTp) return remoteTp;
      return {
        ...remoteTp,
        pages: mergePagesPreferNewer(localTp.pages, remoteTp.pages),
      };
    });

    for (const localTp of localNb.topics || []) {
      if (!seenTopicIds.has(localTp.id)) {
        mergedTopics.push(localTp);
      }
    }

    return {
      ...remoteNb,
      topics: mergedTopics,
    };
  });

  for (const localNb of localCourse.notebooks || []) {
    if (!seenNbIds.has(localNb.id)) {
      mergedNotebooks.push(localNb);
    }
  }

  return {
    ...remoteCourse,
    pages: mergePagesPreferNewer(localCourse.pages, remoteCourse.pages),
    notebooks: mergedNotebooks,
  };
}
