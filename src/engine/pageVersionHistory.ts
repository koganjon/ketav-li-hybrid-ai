import { idbGet, idbSet } from './indexedDbStorage';
import type { AppLanguage } from '../i18n/LanguageContext';
import type { NotebookPage } from '../types';

export type PageVersionTrigger =
  | 'manual'
  | 'auto'
  | 'before-clear'
  | 'before-restore'
  | 'before-ink-insert';

export interface PageVersionStats {
  strokeCount: number;
  objectCount: number;
  noteCount: number;
  shapeCount: number;
}

export interface PageVersionSnapshot {
  id: string;
  pageId: string;
  courseId: string;
  createdAt: number;
  trigger: PageVersionTrigger;
  label?: string;
  title: string;
  fingerprint: string;
  stats: PageVersionStats;
  snapshot: NotebookPage;
}

export const MAX_VERSIONS_PER_PAGE = 15;
export const AUTO_CAPTURE_MIN_INTERVAL_MS = 25_000;

const STORAGE_PREFIX = 'ketavli_page_versions_v1';
const memoryCache = new Map<string, PageVersionSnapshot[]>();

function makeStorageKey(courseId: string, pageId: string): string {
  return `${STORAGE_PREFIX}:${courseId}:${pageId}`;
}

function cloneDiagramSpec(
  diagram?: NonNullable<NotebookPage['objects']>[number]['diagram'],
) {
  if (!diagram) return undefined;
  return {
    ...diagram,
    shapes: diagram.shapes.map((shape) => ({
      ...shape,
      points: shape.points ? shape.points.map((pt) => ({ ...pt })) : undefined,
    })),
    labels: diagram.labels.map((label) => ({ ...label })),
  };
}

export function cloneNotebookPage(page: NotebookPage): NotebookPage {
  return {
    ...page,
    bullets: [...(page.bullets || [])],
    afterBullets: [...(page.afterBullets || [])],
    insertedNotes: [...(page.insertedNotes || [])],
    blocks: page.blocks
      ? page.blocks.map((block) => ({
          ...block,
          items: block.items ? [...block.items] : undefined,
          headers: block.headers ? [...block.headers] : undefined,
          rows: block.rows ? block.rows.map((r) => [...r]) : undefined,
          diagram: cloneDiagramSpec(block.diagram),
        }))
      : undefined,
    objects: page.objects
      ? page.objects.map((obj) => ({
          ...obj,
          tableHeaders: obj.tableHeaders ? [...obj.tableHeaders] : undefined,
          tableRows: obj.tableRows ? obj.tableRows.map((r) => [...r]) : undefined,
          chartPoints: obj.chartPoints ? obj.chartPoints.map((pt) => ({ ...pt })) : undefined,
          diagram: cloneDiagramSpec(obj.diagram),
        }))
      : [],
    strokes: (page.strokes || []).map((stroke) => ({
      ...stroke,
      points: stroke.points.map((pt) => ({ ...pt })),
    })),
    cleanedShapes: (page.cleanedShapes || []).map((shape) => ({ ...shape })),
    paperSettings: page.paperSettings ? { ...page.paperSettings } : undefined,
  };
}

export function computePageVersionStats(page: NotebookPage): PageVersionStats {
  const noteCount =
    (page.bullets?.length || 0) +
    (page.afterBullets?.length || 0) +
    (page.insertedNotes?.length || 0) +
    (page.blocks?.length || 0) +
    (page.formula?.trim() ? 1 : 0) +
    (page.cornellCue?.trim() ? 1 : 0) +
    (page.cornellSummary?.trim() ? 1 : 0);

  return {
    strokeCount: page.strokes?.length || 0,
    objectCount: page.objects?.length || 0,
    noteCount,
    shapeCount: page.cleanedShapes?.length || 0,
  };
}

export function isPageMeaningfullyPopulated(page: NotebookPage): boolean {
  const stats = computePageVersionStats(page);
  return (
    stats.strokeCount > 0 ||
    stats.objectCount > 0 ||
    stats.noteCount > 0 ||
    stats.shapeCount > 0 ||
    Boolean(page.hasSimulation) ||
    Boolean(page.pdfBackgroundDataUrl)
  );
}

export function computePageVersionFingerprint(page: NotebookPage): string {
  const strokeSig = (page.strokes || [])
    .map((s) => {
      const len = s.points.length;
      const first = len > 0 ? s.points[0] : null;
      const last = len > 0 ? s.points[len - 1] : null;
      return `${len}:${s.color}:${s.width}:${first ? Math.round(first.x) : 0},${first ? Math.round(first.y) : 0}:${last ? Math.round(last.x) : 0},${last ? Math.round(last.y) : 0}`;
    })
    .join(';');

  const objectsSig = (page.objects || [])
    .map(
      (o) =>
        `${o.id}:${o.kind}:${Math.round(o.x)},${Math.round(o.y)},${Math.round(o.width)},${Math.round(o.height)}:${o.text || ''}:${o.formula || ''}:${o.caption || ''}`,
    )
    .join(';');

  const shapesSig = (page.cleanedShapes || [])
    .map((sh) => `${sh.kind}:${sh.color}:${JSON.stringify(sh)}`)
    .join(';');

  const payload = JSON.stringify({
    title: page.title || '',
    bullets: page.bullets || [],
    formula: page.formula || '',
    afterBullets: page.afterBullets || [],
    insertedNotes: page.insertedNotes || [],
    blocks: page.blocks || [],
    hasSimulation: Boolean(page.hasSimulation),
    paperStyle: page.paperStyle || '',
    paperSettings: page.paperSettings || null,
    cornellCue: page.cornellCue || '',
    cornellSummary: page.cornellSummary || '',
    strokeSig,
    objectsSig,
    shapesSig,
  });

  // Fast deterministic 32-bit FNV-1a hash + payload length
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(36)}-${payload.length.toString(36)}`;
}

function readFromLocalStorage(key: string): PageVersionSnapshot[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PageVersionSnapshot =>
        Boolean(item && typeof item.id === 'string' && item.snapshot && typeof item.createdAt === 'number'),
    );
  } catch {
    return [];
  }
}

function stripHeavyMediaForLocalFallback(versions: PageVersionSnapshot[]): PageVersionSnapshot[] {
  return versions.map((v) => ({
    ...v,
    snapshot: {
      ...v.snapshot,
      pdfBackgroundDataUrl: undefined,
      objects: (v.snapshot.objects || []).map((obj) =>
        obj.imageDataUrl && obj.imageDataUrl.length > 40_000
          ? { ...obj, imageDataUrl: undefined }
          : obj,
      ),
    },
  }));
}

function persistVersions(key: string, versions: PageVersionSnapshot[]): void {
  memoryCache.set(key, versions);

  // Primary high-capacity persistence (IndexedDB)
  void idbSet(key, versions);

  // Sync fallback (localStorage)
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(key, JSON.stringify(versions));
    } catch {
      try {
        localStorage.setItem(key, JSON.stringify(stripHeavyMediaForLocalFallback(versions.slice(0, 8))));
      } catch {
        // IndexedDB + memory cache remain authoritative when localStorage quota is tight
      }
    }
  }
}

function pruneVersions(versions: PageVersionSnapshot[], maxCount = MAX_VERSIONS_PER_PAGE): PageVersionSnapshot[] {
  if (versions.length <= maxCount) return versions;

  const result = [...versions];
  while (result.length > maxCount) {
    // Prefer pruning the oldest non-manual snapshot first so user bookmarks survive longer
    let removeIdx = -1;
    for (let i = result.length - 1; i >= 0; i--) {
      if (result[i].trigger !== 'manual') {
        removeIdx = i;
        break;
      }
    }
    if (removeIdx === -1) {
      removeIdx = result.length - 1;
    }
    result.splice(removeIdx, 1);
  }
  return result;
}

export function loadPageVersions(courseId: string, pageId: string): PageVersionSnapshot[] {
  const key = makeStorageKey(courseId, pageId);
  const cached = memoryCache.get(key);
  if (cached) return [...cached];

  const fromLs = readFromLocalStorage(key);
  memoryCache.set(key, fromLs);
  return [...fromLs];
}

export async function hydratePageVersions(courseId: string, pageId: string): Promise<PageVersionSnapshot[]> {
  const key = makeStorageKey(courseId, pageId);
  const fromIdb = await idbGet<PageVersionSnapshot[]>(key);
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    const valid = fromIdb.filter(
      (item): item is PageVersionSnapshot =>
        Boolean(item && typeof item.id === 'string' && item.snapshot && typeof item.createdAt === 'number'),
    );
    const cached = memoryCache.get(key) || [];
    // Merge by id in case a snapshot was saved before IDB finished resolving
    const mergedMap = new Map<string, PageVersionSnapshot>();
    for (const item of valid) mergedMap.set(item.id, item);
    for (const item of cached) mergedMap.set(item.id, item);
    const merged = pruneVersions(
      Array.from(mergedMap.values()).sort((a, b) => b.createdAt - a.createdAt),
    );
    memoryCache.set(key, merged);
    return [...merged];
  }
  return loadPageVersions(courseId, pageId);
}

export interface CapturePageVersionOptions {
  label?: string;
  now?: number;
  minAutoIntervalMs?: number;
}

export function capturePageVersion(
  courseId: string,
  page: NotebookPage,
  trigger: PageVersionTrigger,
  options: CapturePageVersionOptions = {},
): { versions: PageVersionSnapshot[]; captured: PageVersionSnapshot | null } {
  const key = makeStorageKey(courseId, page.id);
  const existing = loadPageVersions(courseId, page.id);
  const now = options.now ?? Date.now();
  const minAutoIntervalMs = options.minAutoIntervalMs ?? AUTO_CAPTURE_MIN_INTERVAL_MS;

  // Skip automatic checkpoints for completely blank pages
  if (trigger === 'auto' && !isPageMeaningfullyPopulated(page)) {
    return { versions: existing, captured: null };
  }

  // Throttle automatic snapshots first so rapid pen strokes skip heavy fingerprinting
  if (trigger === 'auto') {
    const latestAuto = existing.find((v) => v.trigger === 'auto');
    if (latestAuto && now - latestAuto.createdAt < minAutoIntervalMs) {
      return { versions: existing, captured: null };
    }
  }

  const fingerprint = computePageVersionFingerprint(page);
  const latest = existing[0];

  // Avoid duplicate snapshots back-to-back (unless manual with a custom label)
  const trimmedLabel = options.label?.trim() || undefined;
  if (latest && latest.fingerprint === fingerprint) {
    if (trigger !== 'manual' || !trimmedLabel) {
      return { versions: existing, captured: null };
    }
  }

  const cloned = cloneNotebookPage(page);
  const entry: PageVersionSnapshot = {
    id: `ver-${now}-${Math.random().toString(36).slice(2, 7)}`,
    pageId: page.id,
    courseId,
    createdAt: now,
    trigger,
    label: trimmedLabel,
    title: cloned.title || '',
    fingerprint,
    stats: computePageVersionStats(cloned),
    snapshot: cloned,
  };

  const next = pruneVersions([entry, ...existing]);
  persistVersions(key, next);
  return { versions: next, captured: entry };
}

export function deletePageVersion(
  courseId: string,
  pageId: string,
  versionId: string,
): PageVersionSnapshot[] {
  const key = makeStorageKey(courseId, pageId);
  const existing = loadPageVersions(courseId, pageId);
  const next = existing.filter((v) => v.id !== versionId);
  persistVersions(key, next);
  return [...next];
}

export function clearPageVersionCacheForTests(): void {
  memoryCache.clear();
}

export function buildRestoredPage(
  snapshot: NotebookPage,
  currentPage: NotebookPage,
  now = Date.now(),
): NotebookPage {
  const restored = cloneNotebookPage(snapshot);
  restored.id = currentPage.id;
  restored.updatedAt = now;

  // If the snapshot came from a stripped localStorage fallback, preserve matching PDF background
  if (
    !restored.pdfBackgroundDataUrl &&
    currentPage.pdfBackgroundDataUrl &&
    restored.pdfSourceTitle &&
    restored.pdfSourceTitle === currentPage.pdfSourceTitle &&
    restored.pdfPageNumber === currentPage.pdfPageNumber
  ) {
    restored.pdfBackgroundDataUrl = currentPage.pdfBackgroundDataUrl;
  }

  return restored;
}

export function formatVersionTriggerLabel(trigger: PageVersionTrigger, lang: AppLanguage): string {
  switch (trigger) {
    case 'manual':
      return lang === 'he' ? 'שמירה ידנית' : 'Manual save';
    case 'before-clear':
      return lang === 'he' ? 'לפני ניקוי דף' : 'Before clear';
    case 'before-restore':
      return lang === 'he' ? 'גיבוי לפני שחזור' : 'Before restore';
    case 'before-ink-insert':
      return lang === 'he' ? 'לפני הוספת Ink' : 'Before Ink insert';
    case 'auto':
    default:
      return lang === 'he' ? 'שמירה אוטומטית' : 'Auto snapshot';
  }
}

export function formatVersionTimestamp(timestamp: number, lang: AppLanguage, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  const date = new Date(timestamp);
  const timeStr = date.toLocaleTimeString(lang === 'he' ? 'he-IL' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  if (diffSec < 45) {
    return lang === 'he' ? `הרגע · ${timeStr}` : `Just now · ${timeStr}`;
  }
  if (diffSec < 3600) {
    const mins = Math.max(1, Math.floor(diffSec / 60));
    return lang === 'he' ? `לפני ${mins} דק׳ · ${timeStr}` : `${mins}m ago · ${timeStr}`;
  }
  const nowDate = new Date(now);
  const sameDay =
    nowDate.getFullYear() === date.getFullYear() &&
    nowDate.getMonth() === date.getMonth() &&
    nowDate.getDate() === date.getDate();

  if (sameDay) {
    return lang === 'he' ? `היום · ${timeStr}` : `Today · ${timeStr}`;
  }

  const dayLabel = date.toLocaleDateString(lang === 'he' ? 'he-IL' : 'en-US', {
    day: 'numeric',
    month: 'short',
  });
  return `${dayLabel} · ${timeStr}`;
}
