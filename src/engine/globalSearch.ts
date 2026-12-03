import type { CourseNotebook, NotebookPage } from '../types';
import { serializePageText } from './notebookIntelligence';

export type SearchFilterCategory = 'all' | 'handwriting' | 'formula' | 'pdf' | 'notes' | 'course';

export type GlobalSearchHitKind =
  | 'course'
  | 'topic'
  | 'handwriting'
  | 'formula'
  | 'pdf'
  | 'page'
  | 'material';

export interface GlobalSearchHit {
  id: string;
  kind: GlobalSearchHitKind;
  title: string;
  breadcrumb: string;
  snippet: string;
  matchTerm: string;
  score: number;
  courseId: string;
  notebookId?: string;
  topicId?: string;
  pageIndex?: number;
  materialId?: string;
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u0591-\u05C7]/g, '') // strip Hebrew niqqud
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSnippet(source: string, query: string, maxLen = 110): string {
  const clean = source.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (!query) return clean.slice(0, maxLen);

  const lower = clean.toLowerCase();
  const qLower = query.toLowerCase();
  const idx = lower.indexOf(qLower);
  if (idx === -1) return clean.slice(0, maxLen);

  const radius = Math.floor((maxLen - qLower.length) / 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

function collectPageFormulas(page: NotebookPage): string[] {
  const out: string[] = [];
  if (page.formula?.trim()) out.push(page.formula.trim());
  for (const b of page.blocks || []) {
    if (b.formula?.trim()) out.push(b.formula.trim());
  }
  for (const o of page.objects || []) {
    if (o.formula?.trim()) out.push(o.formula.trim());
  }
  const allText = [
    ...(page.bullets || []),
    ...(page.afterBullets || []),
    ...(page.insertedNotes || []),
    page.recognizedInkText || '',
  ].join('\n');
  for (const line of allText.split('\n')) {
    const trimmed = line.trim();
    if (
      trimmed.length >= 3 &&
      trimmed.length <= 140 &&
      (/[=≈≠≤≥∫∑√ΔθλμΩπ→]|sin\(|cos\(|tan\(|log\(|ln\(/i.test(trimmed))
    ) {
      out.push(trimmed);
    }
  }
  return Array.from(new Set(out));
}

function matchesFilter(kind: GlobalSearchHitKind, filter: SearchFilterCategory): boolean {
  if (filter === 'all') return true;
  if (filter === 'handwriting') return kind === 'handwriting';
  if (filter === 'formula') return kind === 'formula';
  if (filter === 'pdf') return kind === 'pdf' || kind === 'material';
  if (filter === 'notes') return kind === 'page' || kind === 'topic';
  if (filter === 'course') return kind === 'course' || kind === 'topic';
  return true;
}

/**
 * Global ranked search across all courses, sub-notebooks, topics, handwritten ink
 * (`recognizedInkText`), formulas, annotated PDF worksheets (`pdfExtractedText`),
 * regular notes, and uploaded course materials.
 */
export function searchAllNotebooks(
  courses: CourseNotebook[],
  rawQuery: string,
  filter: SearchFilterCategory = 'all',
  limit = 28,
): GlobalSearchHit[] {
  const q = normalizeForMatch(rawQuery);
  const tokens = q ? q.split(' ').filter((tok) => tok.length >= 1) : [];
  const hits: GlobalSearchHit[] = [];

  const matchesAllTokens = (haystack: string): boolean => {
    if (tokens.length === 0) return true;
    const norm = normalizeForMatch(haystack);
    return tokens.every((tok) => norm.includes(tok));
  };

  for (const course of courses) {
    // 1. Course match
    const courseHay = `${course.title} ${course.subtitle || ''} ${course.code || ''}`;
    if (matchesFilter('course', filter) && (!q || matchesAllTokens(courseHay))) {
      const exactTitle = q && normalizeForMatch(course.title).includes(q);
      hits.push({
        id: `course-${course.id}`,
        kind: 'course',
        title: course.title,
        breadcrumb: [course.code, course.semester].filter(Boolean).join(' · ') || course.subtitle,
        snippet: course.subtitle || '',
        matchTerm: rawQuery.trim(),
        score: exactTitle ? 110 : q ? 80 : 65,
        courseId: course.id,
      });
    }

    // 2. Course materials (PDFs / slides)
    for (const mat of course.materials || []) {
      if (!matchesFilter('material', filter)) continue;
      const matHay = `${mat.title} ${mat.summary} ${mat.fullExtractedText || ''}`;
      if (q && matchesAllTokens(matHay)) {
        const snippetSource =
          mat.fullExtractedText && normalizeForMatch(mat.fullExtractedText).includes(tokens[0] || '')
            ? mat.fullExtractedText
            : mat.summary || mat.title;
        hits.push({
          id: `mat-${course.id}-${mat.id}`,
          kind: 'material',
          title: mat.title,
          breadcrumb: `${course.title} · PDF`,
          snippet: buildSnippet(snippetSource, tokens[0] || rawQuery.trim()),
          matchTerm: rawQuery.trim(),
          score: normalizeForMatch(mat.title).includes(q) ? 92 : 70,
          courseId: course.id,
          materialId: mat.id,
        });
      }
    }

    // 3. Sub-notebooks -> Topics -> Pages
    for (const nb of course.notebooks || []) {
      for (const topic of nb.topics || []) {
        if (matchesFilter('topic', filter) && q && matchesAllTokens(`${topic.title} ${nb.title}`)) {
          hits.push({
            id: `topic-${course.id}-${nb.id}-${topic.id}`,
            kind: 'topic',
            title: topic.title,
            breadcrumb: `${course.title} · ${nb.title}`,
            snippet: `${topic.pages.length} עמודים`,
            matchTerm: rawQuery.trim(),
            score: normalizeForMatch(topic.title).includes(q) ? 98 : 75,
            courseId: course.id,
            notebookId: nb.id,
            topicId: topic.id,
            pageIndex: topic.activePageIndex ?? 0,
          });
        }

        (topic.pages || []).forEach((page, pageIndex) => {
          const baseBreadcrumb = `${course.title} · ${nb.title} · ${topic.title} · #${pageIndex + 1}`;
          const pageTitle = page.title || `${topic.title} (${pageIndex + 1})`;

          // 3a. Formulas on this page
          const formulas = collectPageFormulas(page);
          if (matchesFilter('formula', filter)) {
            const matchedFormula = q
              ? formulas.find((f) => matchesAllTokens(f))
              : filter === 'formula'
                ? formulas[0]
                : undefined;
            if (matchedFormula) {
              hits.push({
                id: `formula-${course.id}-${topic.id}-${page.id}`,
                kind: 'formula',
                title: matchedFormula,
                breadcrumb: baseBreadcrumb,
                snippet: pageTitle,
                matchTerm: rawQuery.trim(),
                score: q ? 105 : 78,
                courseId: course.id,
                notebookId: nb.id,
                topicId: topic.id,
                pageIndex,
              });
            }
          }

          // 3b. Recognized Handwritten Ink
          const inkText = (page.recognizedInkText || '').trim();
          if (matchesFilter('handwriting', filter) && inkText) {
            if (!q ? filter === 'handwriting' : matchesAllTokens(inkText)) {
              hits.push({
                id: `ink-${course.id}-${topic.id}-${page.id}`,
                kind: 'handwriting',
                title: pageTitle,
                breadcrumb: baseBreadcrumb,
                snippet: buildSnippet(inkText, tokens[0] || rawQuery.trim()),
                matchTerm: rawQuery.trim(),
                score: q ? 102 : 76,
                courseId: course.id,
                notebookId: nb.id,
                topicId: topic.id,
                pageIndex,
              });
            }
          }

          // 3c. Annotated PDF Worksheet page
          const pdfText = (page.pdfExtractedText || '').trim();
          const pdfTitle = (page.pdfSourceTitle || '').trim();
          if (matchesFilter('pdf', filter) && (page.pdfBackgroundDataUrl || pdfText || pdfTitle)) {
            const pdfHay = `${pdfTitle} ${pdfText} ${pageTitle}`;
            if (!q ? filter === 'pdf' : matchesAllTokens(pdfHay)) {
              hits.push({
                id: `pdf-${course.id}-${topic.id}-${page.id}`,
                kind: 'pdf',
                title: pdfTitle
                  ? `${pdfTitle}${page.pdfPageNumber ? ` (עמ' ${page.pdfPageNumber})` : ''}`
                  : pageTitle,
                breadcrumb: baseBreadcrumb,
                snippet: buildSnippet(pdfText || pageTitle, tokens[0] || rawQuery.trim()),
                matchTerm: rawQuery.trim(),
                score: q ? 94 : 74,
                courseId: course.id,
                notebookId: nb.id,
                topicId: topic.id,
                pageIndex,
              });
            }
          }

          // 3d. General page text (title, bullets, insertedNotes, blocks, objects, Cornell)
          if (matchesFilter('page', filter)) {
            const fullText = serializePageText(page, page.recognizedInkText);
            if (!q) {
              if (hits.length < 12) {
                hits.push({
                  id: `page-${course.id}-${topic.id}-${page.id}`,
                  kind: 'page',
                  title: pageTitle,
                  breadcrumb: baseBreadcrumb,
                  snippet: buildSnippet(fullText, ''),
                  matchTerm: '',
                  score: 55,
                  courseId: course.id,
                  notebookId: nb.id,
                  topicId: topic.id,
                  pageIndex,
                });
              }
            } else if (matchesAllTokens(fullText)) {
              const titleExact = normalizeForMatch(pageTitle).includes(q);
              hits.push({
                id: `page-${course.id}-${topic.id}-${page.id}`,
                kind: 'page',
                title: pageTitle,
                breadcrumb: baseBreadcrumb,
                snippet: buildSnippet(fullText, tokens[0] || rawQuery.trim()),
                matchTerm: rawQuery.trim(),
                score: titleExact ? 96 : 82,
                courseId: course.id,
                notebookId: nb.id,
                topicId: topic.id,
                pageIndex,
              });
            }
          }
        });
      }
    }
  }

  // Deduplicate exact same (kind, courseId, topicId, pageIndex) and sort by score desc
  const seen = new Set<string>();
  return hits
    .sort((a, b) => b.score - a.score)
    .filter((hit) => {
      if (seen.has(hit.id)) return false;
      seen.add(hit.id);
      return true;
    })
    .slice(0, limit);
}

/**
 * Appends newly recognized handwritten text onto a page's searchable `recognizedInkText`
 * cache without duplicating existing phrases.
 */
export function mergeRecognizedInkText(existing: string | undefined, addition: string): string {
  const cleanAdd = addition.trim();
  if (!cleanAdd) return existing || '';
  const prev = (existing || '').trim();
  if (!prev) return cleanAdd;
  if (normalizeForMatch(prev).includes(normalizeForMatch(cleanAdd))) {
    return prev;
  }
  const combined = `${prev}\n${cleanAdd}`;
  return combined.length > 4000 ? combined.slice(combined.length - 4000) : combined;
}
