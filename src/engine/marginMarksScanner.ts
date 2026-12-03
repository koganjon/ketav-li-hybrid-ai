import type {
  CourseNotebook,
  MarginMarkKind,
  NotebookPage,
  PersistedStroke,
} from '../types';

export interface DetectedMarginMark {
  id: string;
  kind: MarginMarkKind;
  y: number;
  excerpt: string;
  source: 'pin' | 'ink' | 'text';
  resolved: boolean;
}

export interface CourseMarginMarkEntry extends DetectedMarginMark {
  courseId: string;
  courseTitle: string;
  notebookId: string;
  notebookTitle: string;
  topicId: string;
  topicTitle: string;
  pageIndex: number;
  pageId: string;
  pageTitle: string;
}

const QUESTION_TEXT_PATTERNS: RegExp[] = [
  /(?:\?\s*$|\?!)/,
  /\b(?:todo|tbd|fixme|unclear|missing\s+proof|ask\s+ta|ask\s+prof)\b/i,
  /(?:לא\s+ברור|לברר|להשלים|חסר\s+הוכחה|חסרה\s+הוכחה|לשאול\s+במתרגל|לשאול\s+בשעות\s+קבלה|סימן\s+שאלה)/,
];

const STAR_TEXT_PATTERNS: RegExp[] = [
  /[★⭐✦]/,
  /\b(?:on\s+the\s+exam|exam\s+question|must\s+memorize|key\s+theorem)\b/i,
  /(?:חשוב\s+למבחן|יופיע\s+במבחן|שאלת\s+מבחן|לזכור\s+בעל\s+פה|משפט\s+מרכזי)/,
];

const IMPORTANT_TEXT_PATTERNS: RegExp[] = [
  /(?:!!+|!+\s*$)/,
  /\b(?:important|warning|watch\s+out|crucial|pitfall)\b/i,
  /(?:שים\s+לב|שימו\s+לב|זהירות|קריטי|טעות\s+נפוצה)/,
];

function classifyTextLineMarginMark(line: string): MarginMarkKind | null {
  const trimmed = line.trim();
  if (trimmed.length < 2) return null;
  for (const pat of STAR_TEXT_PATTERNS) {
    if (pat.test(trimmed)) return 'star';
  }
  for (const pat of QUESTION_TEXT_PATTERNS) {
    if (pat.test(trimmed)) return 'question';
  }
  for (const pat of IMPORTANT_TEXT_PATTERNS) {
    if (pat.test(trimmed)) return 'important';
  }
  return null;
}

interface StrokeBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  pathLen: number;
  turns: number;
}

function measureStroke(stroke: PersistedStroke): StrokeBounds | null {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pathLen = 0;
  let turns = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    }
    if (i >= 2) {
      const a1 = Math.atan2(pts[i - 1].y - pts[i - 2].y, pts[i - 1].x - pts[i - 2].x);
      const a2 = Math.atan2(p.y - pts[i - 1].y, p.x - pts[i - 1].x);
      let diff = Math.abs(a2 - a1);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff > 1.75) turns += 1;
    }
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    pathLen,
    turns,
  };
}

/**
 * Detects handwritten margin symbols (`?`, `!`, `★`) drawn in the outer/spine margins
 * of the 818x1157 A4 sheet (ignoring wide highlighter strokes).
 */
function detectInkMarginSymbols(
  strokes: PersistedStroke[],
  isRtl: boolean,
  fallbackExcerpt: string,
): Array<{ id: string; kind: MarginMarkKind; y: number; excerpt: string }> {
  const results: Array<{ id: string; kind: MarginMarkKind; y: number; excerpt: string }> = [];
  if (!Array.isArray(strokes) || strokes.length === 0) return results;

  const nonHighlighter = strokes
    .map((s, idx) => ({ s, idx, b: measureStroke(s) }))
    .filter(
      (item): item is { s: PersistedStroke; idx: number; b: StrokeBounds } =>
        Boolean(item.b) && (typeof item.s.opacity !== 'number' || item.s.opacity >= 0.65),
    );

  const isInMarginBand = (b: StrokeBounds): boolean => {
    const centerX = (b.minX + b.maxX) / 2;
    // Spine margin (~52-68px) or outer margin (<95px / >720px)
    if (isRtl) {
      return centerX >= 712 || centerX <= 86;
    }
    return centerX <= 106 || centerX >= 728;
  };

  const usedIndices = new Set<number>();

  for (let i = 0; i < nonHighlighter.length; i++) {
    if (usedIndices.has(i)) continue;
    const curr = nonHighlighter[i];
    if (!isInMarginBand(curr.b)) continue;

    // 1. Single-stroke 5-point star (★): compact square-ish bounds with >= 3 sharp turns & high path-to-size ratio
    if (
      curr.b.width >= 14 &&
      curr.b.width <= 72 &&
      curr.b.height >= 14 &&
      curr.b.height <= 72 &&
      curr.b.turns >= 3 &&
      curr.b.pathLen >= (curr.b.width + curr.b.height) * 1.65
    ) {
      usedIndices.add(i);
      results.push({
        id: `ink-star-${curr.idx}`,
        kind: 'star',
        y: Math.round((curr.b.minY + curr.b.maxY) / 2),
        excerpt: fallbackExcerpt,
      });
      continue;
    }

    // 2. Stem + dot below (`?` or `!` in the margin)
    const isStem = curr.b.height >= 16 && curr.b.height <= 76 && curr.b.width <= 54;
    if (!isStem) continue;

    const dotIdx = nonHighlighter.findIndex((other, j) => {
      if (j === i || usedIndices.has(j)) return false;
      const ob = other.b;
      const isDot = ob.width <= 14 && ob.height <= 14 && ob.pathLen <= 32;
      if (!isDot) return false;
      const stemCenterX = (curr.b.minX + curr.b.maxX) / 2;
      const dotCenterX = (ob.minX + ob.maxX) / 2;
      const verticalGap = ob.minY - curr.b.maxY;
      return Math.abs(dotCenterX - stemCenterX) <= 22 && verticalGap >= -4 && verticalGap <= 28;
    });

    if (dotIdx >= 0) {
      usedIndices.add(i);
      usedIndices.add(dotIdx);
      const isCurvedQuestionHook =
        curr.b.width >= curr.b.height * 0.34 || curr.b.pathLen >= curr.b.height * 1.32;
      results.push({
        id: `ink-${isCurvedQuestionHook ? 'q' : 'imp'}-${curr.idx}`,
        kind: isCurvedQuestionHook ? 'question' : 'important',
        y: Math.round(curr.b.minY + curr.b.height * 0.5),
        excerpt: fallbackExcerpt,
      });
    }
  }

  return results;
}

export function scanPageMarginMarks(page: NotebookPage, isRtl = true): DetectedMarginMark[] {
  const detected: DetectedMarginMark[] = [];
  const resolvedMap = new Map<string, boolean>();

  // 1. Explicit pinned margin marks on the page
  for (const pin of page.marginMarks || []) {
    resolvedMap.set(pin.id, Boolean(pin.resolved));
    detected.push({
      id: pin.id,
      kind: pin.kind,
      y: pin.y,
      excerpt: pin.excerpt || page.title || '',
      source: 'pin',
      resolved: Boolean(pin.resolved),
    });
  }

  // 2. Structured & recognized text lines on the page
  const candidateLines: Array<{ text: string; approxY: number }> = [];
  let runningY = 120;
  for (const b of page.bullets || []) {
    candidateLines.push({ text: b, approxY: runningY });
    runningY += 38;
  }
  if (page.formula?.trim()) {
    candidateLines.push({ text: page.formula, approxY: runningY });
    runningY += 54;
  }
  for (const ab of page.afterBullets || []) {
    candidateLines.push({ text: ab, approxY: runningY });
    runningY += 38;
  }
  for (const note of page.insertedNotes || []) {
    candidateLines.push({ text: note, approxY: runningY });
    runningY += 42;
  }
  for (const blk of page.blocks || []) {
    if (blk.text) {
      candidateLines.push({ text: blk.text, approxY: runningY });
      runningY += 38;
    }
    for (const item of blk.items || []) {
      candidateLines.push({ text: item, approxY: runningY });
      runningY += 34;
    }
  }
  for (const obj of page.objects || []) {
    if (obj.text) {
      candidateLines.push({ text: obj.text, approxY: obj.y });
    }
  }
  if (page.cornellCue?.trim()) {
    for (const ln of page.cornellCue.split(/\r?\n/)) {
      if (ln.trim()) candidateLines.push({ text: ln, approxY: 160 });
    }
  }
  if (page.recognizedInkText?.trim()) {
    for (const ln of page.recognizedInkText.split(/\r?\n/)) {
      if (ln.trim()) candidateLines.push({ text: ln, approxY: 260 });
    }
  }

  candidateLines.forEach((entry, idx) => {
    const kind = classifyTextLineMarginMark(entry.text);
    if (!kind) return;
    const id = `txt-${page.id}-${idx}-${kind}`;
    const nearExisting = detected.some(
      (d) => d.kind === kind && (d.excerpt === entry.text.slice(0, 84) || Math.abs(d.y - entry.approxY) <= 28),
    );
    if (!nearExisting) {
      detected.push({
        id,
        kind,
        y: Math.min(1080, entry.approxY),
        excerpt: entry.text.trim().slice(0, 84),
        source: 'text',
        resolved: resolvedMap.get(id) ?? false,
      });
    }
  });

  // 3. Handwritten margin symbols (`?`, `!`, `★`) in `page.strokes`
  const fallbackExcerpt =
    page.recognizedInkText?.trim().slice(0, 72) ||
    page.bullets?.[0]?.slice(0, 72) ||
    page.title ||
    '';
  const inkHits = detectInkMarginSymbols(page.strokes || [], isRtl, fallbackExcerpt);
  for (const hit of inkHits) {
    const nearExisting = detected.some((d) => Math.abs(d.y - hit.y) <= 40 && d.kind === hit.kind);
    if (!nearExisting) {
      detected.push({
        id: `${page.id}-${hit.id}`,
        kind: hit.kind,
        y: hit.y,
        excerpt: hit.excerpt,
        source: 'ink',
        resolved: resolvedMap.get(`${page.id}-${hit.id}`) ?? false,
      });
    }
  }

  return detected.sort((a, b) => a.y - b.y);
}

export function scanCourseMarginMarks(
  course: CourseNotebook,
  isRtl = true,
): CourseMarginMarkEntry[] {
  const entries: CourseMarginMarkEntry[] = [];
  for (const nb of course.notebooks || []) {
    for (const topic of nb.topics || []) {
      (topic.pages || []).forEach((page, pageIndex) => {
        const pageMarks = scanPageMarginMarks(page, isRtl);
        for (const mark of pageMarks) {
          entries.push({
            ...mark,
            courseId: course.id,
            courseTitle: course.title,
            notebookId: nb.id,
            notebookTitle: nb.title,
            topicId: topic.id,
            topicTitle: topic.title,
            pageIndex,
            pageId: page.id,
            pageTitle: page.title || topic.title,
          });
        }
      });
    }
  }
  return entries;
}
