import type { CourseNotebook } from '../types';

export type CommandQuickActionIcon =
  | 'convert'
  | 'handwriting'
  | 'exam'
  | 'scan'
  | 'practice'
  | 'theme'
  | 'create-course';

export interface CommandQuickAction {
  id: string;
  title: string;
  subtitle: string;
  keywords: string[];
  icon: CommandQuickActionIcon;
}

export interface RecentNotebookEntry {
  courseId: string;
  courseTitle: string;
  notebookId: string;
  folderTitle: string;
  topicId: string;
  topicTitle: string;
  pageIndex: number;
  updatedAt: number;
}

/**
 * Filters bilingual quick actions by substring match across title, subtitle, and keywords.
 * When query is empty, returns all actions.
 */
export function filterCommandQuickActions(
  actions: CommandQuickAction[],
  query: string,
): CommandQuickAction[] {
  const q = query.trim().toLowerCase();
  if (!q) return actions;
  const tokens = q.split(/\s+/).filter(Boolean);
  return actions.filter((action) => {
    const haystack = [action.title, action.subtitle, ...action.keywords]
      .join(' ')
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

/**
 * Extracts up to `limit` most recently opened/updated notebooks across all courses
 * for instant 1-keystroke jumping inside the Command Palette.
 */
export function extractRecentNotebooks(
  courses: CourseNotebook[],
  limit = 3,
): RecentNotebookEntry[] {
  const entries: RecentNotebookEntry[] = [];
  for (const course of courses) {
    if (course.archived) continue;
    const folders = course.notebooks || [];
    for (const folder of folders) {
      for (const topic of folder.topics || []) {
        const ts =
          topic.updatedAt ||
          folder.updatedAt ||
          course.lastOpenedAt ||
          course.updatedAt ||
          0;
        entries.push({
          courseId: course.id,
          courseTitle: course.title,
          notebookId: folder.id,
          folderTitle: folder.title,
          topicId: topic.id,
          topicTitle: topic.title,
          pageIndex: topic.activePageIndex ?? 0,
          updatedAt: ts,
        });
      }
    }
  }
  entries.sort((a, b) => b.updatedAt - a.updatedAt);
  return entries.slice(0, Math.max(0, limit));
}
