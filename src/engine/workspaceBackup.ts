import type { CourseNotebook } from '../types';
import { normalizeCourseHierarchy } from '../data/initialData';
import type { HandwritingDNAStore } from './handwritingDNA';
import type { StudyMasteryStore } from './studyMastery';
import type { PersonalAiMemoryStore } from './personalAiMemory';
import { APP_VERSION } from './errorMonitor';

export const WORKSPACE_BACKUP_SCHEMA = 'ketavli-workspace-backup-v1';
export const SINGLE_COURSE_BACKUP_SCHEMA = 'ketavli-course-backup-v1';

export interface StoragePersistenceReport {
  supported: boolean;
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  isQuotaNearLimit: boolean;
}

/**
 * Requests durable browser storage (`navigator.storage.persist()`) so Safari/Chrome
 * won't silently evict IndexedDB / localStorage notebooks under disk pressure,
 * and returns a quota health estimate.
 */
export async function requestPersistentStorageAndEstimate(): Promise<StoragePersistenceReport> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      supported: false,
      persisted: false,
      usageBytes: 0,
      quotaBytes: 0,
      usagePercent: 0,
      isQuotaNearLimit: false,
    };
  }

  let persisted = false;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && typeof navigator.storage.persist === 'function') {
      persisted = await navigator.storage.persist();
    }
  } catch {
    persisted = false;
  }

  let usageBytes = 0;
  let quotaBytes = 0;
  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      usageBytes = typeof est.usage === 'number' ? est.usage : 0;
      quotaBytes = typeof est.quota === 'number' ? est.quota : 0;
    }
  } catch {
    // Ignore estimate failure
  }

  const usagePercent =
    quotaBytes > 0 ? Math.min(100, Number(((usageBytes / quotaBytes) * 100).toFixed(1))) : 0;

  return {
    supported: true,
    persisted,
    usageBytes,
    quotaBytes,
    usagePercent,
    isQuotaNearLimit: usagePercent >= 80,
  };
}

export interface WorkspaceBackupPayload {
  schema: typeof WORKSPACE_BACKUP_SCHEMA;
  appVersion: string;
  exportedAt: string;
  courses: CourseNotebook[];
  handwritingDna?: HandwritingDNAStore;
  studyMastery?: StudyMasteryStore;
  personalMemory?: PersonalAiMemoryStore;
}

export function buildWorkspaceBackupPayload(params: {
  courses: CourseNotebook[];
  handwritingDna?: HandwritingDNAStore;
  studyMastery?: StudyMasteryStore;
  personalMemory?: PersonalAiMemoryStore;
}): WorkspaceBackupPayload {
  return {
    schema: WORKSPACE_BACKUP_SCHEMA,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    courses: params.courses,
    ...(params.handwritingDna ? { handwritingDna: params.handwritingDna } : {}),
    ...(params.studyMastery ? { studyMastery: params.studyMastery } : {}),
    ...(params.personalMemory ? { personalMemory: params.personalMemory } : {}),
  };
}

export interface ParsedBackupImportResult {
  kind: 'workspace' | 'single-course';
  exportedAt?: string;
  courses: CourseNotebook[];
  handwritingDna?: HandwritingDNAStore;
  studyMastery?: StudyMasteryStore;
  personalMemory?: PersonalAiMemoryStore;
}

function isValidCourseLike(obj: unknown): obj is CourseNotebook {
  if (!obj || typeof obj !== 'object') return false;
  const c = obj as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    c.id.trim().length > 0 &&
    typeof c.title === 'string' &&
    c.title.trim().length > 0 &&
    (Array.isArray(c.pages) || Array.isArray(c.notebooks))
  );
}

/**
 * Parses and validates either a full workspace backup (`ketavli-workspace-backup-v1`)
 * or a single-course backup (`ketavli-course-backup-v1`), normalizing course hierarchies
 * so imported notebooks work immediately.
 */
export function parseAndValidateBackupPayload(rawJson: string): ParsedBackupImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('קובץ הגיבוי אינו JSON תקין (Invalid backup JSON file).');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('מבנה קובץ הגיבוי אינו תקין (Invalid backup structure).');
  }

  const rec = parsed as Record<string, unknown>;
  const schema = rec.schema;

  if (schema === WORKSPACE_BACKUP_SCHEMA) {
    if (!Array.isArray(rec.courses) || rec.courses.length === 0) {
      throw new Error('קובץ הגיבוי אינו מכיל קורסים לשחזור (Backup contains no courses).');
    }
    const validCourses = rec.courses.filter(isValidCourseLike);
    if (validCourses.length === 0) {
      throw new Error('לא נמצאו קורסים תקינים בקובץ הגיבוי (No valid courses found in backup).');
    }

    const normalized = validCourses.map((c) => normalizeCourseHierarchy(c));
    const dna =
      rec.handwritingDna &&
      typeof rec.handwritingDna === 'object' &&
      'glyphs' in (rec.handwritingDna as Record<string, unknown>)
        ? (rec.handwritingDna as HandwritingDNAStore)
        : undefined;
    const mastery =
      rec.studyMastery &&
      typeof rec.studyMastery === 'object' &&
      ('weakConcepts' in (rec.studyMastery as Record<string, unknown>) ||
        'courses' in (rec.studyMastery as Record<string, unknown>))
        ? (rec.studyMastery as StudyMasteryStore)
        : undefined;
    const memory =
      rec.personalMemory &&
      typeof rec.personalMemory === 'object' &&
      'pinnedFacts' in (rec.personalMemory as Record<string, unknown>)
        ? (rec.personalMemory as PersonalAiMemoryStore)
        : undefined;

    return {
      kind: 'workspace',
      exportedAt: typeof rec.exportedAt === 'string' ? rec.exportedAt : undefined,
      courses: normalized,
      handwritingDna: dna,
      studyMastery: mastery,
      personalMemory: memory,
    };
  }

  if (schema === SINGLE_COURSE_BACKUP_SCHEMA) {
    if (!isValidCourseLike(rec.course)) {
      throw new Error('קובץ גיבוי הקורס פגום או חסר (Invalid single-course backup).');
    }
    return {
      kind: 'single-course',
      exportedAt: typeof rec.exportedAt === 'string' ? rec.exportedAt : undefined,
      courses: [normalizeCourseHierarchy(rec.course)],
    };
  }

  throw new Error(
    'פורמט קובץ הגיבוי אינו נתמך. נדרש קובץ מסוג ketavli-workspace-backup-v1 או ketavli-course-backup-v1.',
  );
}

/**
 * Merges imported courses into an existing course list without clobbering unrelated courses.
 * Matching course IDs are replaced with the restored backup version; new IDs are appended.
 */
export function mergeImportedCourses(
  existing: CourseNotebook[],
  imported: CourseNotebook[],
): CourseNotebook[] {
  const byId = new Map<string, CourseNotebook>();
  for (const c of existing) byId.set(c.id, c);
  for (const c of imported) byId.set(c.id, c);
  return Array.from(byId.values());
}
