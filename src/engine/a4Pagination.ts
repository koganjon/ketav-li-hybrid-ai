import type {
  ConvertedDocBlock,
  ConvertedDocContent,
  DocumentVisualIntensity,
  DocumentVisualTheme,
  HandwritingSize,
  HandwritingSpacing,
  NotebookPage,
  PaperSettings,
} from '../types';
import { getLineStepPx } from './paperStyles';
import { ensureDocumentBlocks, summarizeBlocksToLegacyFields } from './smartLineBreaker';

/** Logical A4 Portrait sheet dimensions matching RealisticNotebookSheet (210mm x 297mm, 1:1.4142). */
export const A4_LOGICAL_WIDTH_PX = 818;
export const A4_LOGICAL_HEIGHT_PX = 1157;

export interface A4PaginationOptions {
  fontSize?: HandwritingSize;
  spacing?: HandwritingSpacing;
  hasHeaderSlot?: boolean;
  /** Cornell layout reserves 1/3 width for the cues column, reducing body column width. */
  isCornell?: boolean;
}

export interface A4PaginatedSheet {
  /** 1-based index across the entire paginated A4 document. */
  a4PageNumber: number;
  /** Total number of A4 sheets in the paginated document. */
  totalA4Pages: number;
  /** 1-based original PDF page number (if sourced from a PDF). */
  sourcePageNumber?: number;
  /** Total pages in the source PDF (if sourced from a PDF). */
  sourceTotalPages?: number;
  /** True when this A4 sheet is an overflow continuation of a dense source page. */
  isContinuation: boolean;
  /** Optional snapshot image of the original PDF page (attached to the first A4 sheet of that source page). */
  sourceSnapshotBase64?: string;
  /** Full ConvertedDocContent payload ready for RealisticNotebookSheet, export, or saving to notebook. */
  doc: ConvertedDocContent;
  /** Resolved blocks rendered on this A4 sheet. */
  blocks: ConvertedDocBlock[];
  /** Estimated ruled lines consumed on this A4 sheet. */
  estimatedLines: number;
  /** Maximum ruled lines available on this A4 sheet. */
  maxLinesPerPage: number;
}

function getInkSizePx(lineStepPx: number, fontSize: HandwritingSize = 'regular'): number {
  return Math.min(
    Math.round(lineStepPx * 0.96),
    fontSize === 'small' ? 27 : fontSize === 'large' ? 38 : 33,
  );
}

/**
 * Computes the usable ruled-line budget and characters-per-line estimate
 * for a genuine 818 x 1157 A4 portrait RealisticNotebookSheet.
 */
export function computeA4PageMetrics(
  paperSettings: PaperSettings,
  options?: A4PaginationOptions,
): { maxLinesPerPage: number; charsPerLine: number; lineStepPx: number } {
  const lineStepPx = getLineStepPx(paperSettings.density);
  const hasHeader = options?.hasHeaderSlot ?? true;
  const headerHeightPx = hasHeader ? 46 : 0;
  const verticalPaddingPx = lineStepPx * 2;
  const safetyBufferPx = Math.round(lineStepPx * 0.85);
  const usableHeightPx = Math.max(
    lineStepPx * 10,
    A4_LOGICAL_HEIGHT_PX - headerHeightPx - verticalPaddingPx - safetyBufferPx,
  );
  const maxLinesPerPage = Math.max(12, Math.floor(usableHeightPx / lineStepPx));

  const leftPad = paperSettings.showMarginAndRings !== false ? 88 : 40;
  const rightPad = 36;
  const rawContentWidth = A4_LOGICAL_WIDTH_PX - leftPad - rightPad;
  const isCornell = options?.isCornell ?? paperSettings.style === 'cornell';
  const usableWidthPx = isCornell ? Math.round(rawContentWidth * 0.64) : rawContentWidth;

  const inkSizePx = getInkSizePx(lineStepPx, options?.fontSize ?? 'regular');
  const spacingFactor =
    options?.spacing === 'compact' ? 0.42 : options?.spacing === 'wide' ? 0.56 : 0.48;
  const avgCharWidthPx = Math.max(9, inkSizePx * spacingFactor);
  const charsPerLine = Math.max(22, Math.floor(usableWidthPx / avgCharWidthPx));

  return { maxLinesPerPage, charsPerLine, lineStepPx };
}

/**
 * Estimates how many ruled lines a text string occupies at the given charsPerLine budget.
 */
export function estimateWrappedTextLines(text: string, charsPerLine: number): number {
  const clean = (text || '').trim();
  if (!clean) return 0;
  const safeWidth = Math.max(16, charsPerLine);
  const paragraphs = clean.split(/\r?\n/);
  let total = 0;
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      total += 1;
      continue;
    }
    total += Math.max(1, Math.ceil(trimmed.length / safeWidth));
  }
  return total;
}

/**
 * Estimates how many ruled lines a single ConvertedDocBlock consumes inside ConvertedBlocksRenderer.
 */
export function estimateBlockLines(block: ConvertedDocBlock, charsPerLine: number): number {
  switch (block.type) {
    case 'heading':
      return Math.max(2, estimateWrappedTextLines(block.text || '', Math.max(18, Math.floor(charsPerLine * 0.76))) + 1);
    case 'subheading':
      return Math.max(1, estimateWrappedTextLines(block.text || '', Math.max(20, Math.floor(charsPerLine * 0.85))));
    case 'paragraph':
      return Math.max(1, estimateWrappedTextLines(block.text || '', charsPerLine));
    case 'bullets':
    case 'numbered': {
      const items = (block.items || []).filter((it) => it && it.trim());
      if (items.length === 0) return 0;
      const itemWidth = Math.max(18, charsPerLine - 4);
      return items.reduce((sum, item) => sum + Math.max(1, estimateWrappedTextLines(item, itemWidth)), 0);
    }
    case 'formula':
      return block.formula?.trim() ? 2 : 0;
    case 'table': {
      const headers = Array.isArray(block.headers) ? block.headers : [];
      const rows = Array.isArray(block.rows) ? block.rows : [];
      if (headers.length === 0 && rows.length === 0) return 0;
      const colCount = Math.max(headers.length, ...rows.map((r) => (Array.isArray(r) ? r.length : 0)), 1);
      const cellChars = Math.max(10, Math.floor(charsPerLine / colCount));
      let total = headers.length > 0 ? 1 : 0;
      for (const row of rows) {
        const rowLines = Math.max(
          1,
          ...(Array.isArray(row) ? row.map((cell) => estimateWrappedTextLines(String(cell || ''), cellChars)) : [1]),
        );
        total += rowLines;
      }
      return total;
    }
    case 'callout': {
      const titleLines = block.calloutTitle?.trim() ? 1 : 0;
      const bodyLines = estimateWrappedTextLines(block.text || '', Math.max(18, charsPerLine - 4));
      return Math.max(1, titleLines + bodyLines);
    }
    case 'diagram':
      return block.diagram ? 8 : 0;
    default:
      return 1;
  }
}

function splitLongParagraphBlock(
  block: ConvertedDocBlock,
  firstBudgetLines: number,
  fullPageBudgetLines: number,
  charsPerLine: number,
): ConvertedDocBlock[] {
  const text = (block.text || '').trim();
  if (!text) return [];
  const rawLines = text.split(/\r?\n/);

  // Flatten into logical segments (explicit lines or sentence chunks) that can be packed cleanly
  const segments: string[] = [];
  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (estimateWrappedTextLines(trimmed, charsPerLine) <= Math.max(2, fullPageBudgetLines - 2)) {
      segments.push(trimmed);
    } else {
      // Split very long unbroken paragraphs by words
      const words = trimmed.split(/\s+/);
      let chunk = '';
      for (const w of words) {
        const next = chunk ? `${chunk} ${w}` : w;
        if (next.length > charsPerLine * 2 && chunk) {
          segments.push(chunk);
          chunk = w;
        } else {
          chunk = next;
        }
      }
      if (chunk) segments.push(chunk);
    }
  }

  const out: ConvertedDocBlock[] = [];
  let currentParts: string[] = [];
  let currentLines = 0;
  let budget = Math.max(2, firstBudgetLines);

  for (const seg of segments) {
    const segLines = Math.max(1, estimateWrappedTextLines(seg, charsPerLine));
    if (currentParts.length > 0 && currentLines + segLines > budget) {
      out.push({
        ...block,
        id: `${block.id}-p${out.length + 1}`,
        text: currentParts.join('\n'),
      });
      currentParts = [seg];
      currentLines = segLines;
      budget = Math.max(4, fullPageBudgetLines);
    } else {
      currentParts.push(seg);
      currentLines += segLines;
    }
  }
  if (currentParts.length > 0) {
    out.push({
      ...block,
      id: out.length === 0 ? block.id : `${block.id}-p${out.length + 1}`,
      text: currentParts.join('\n'),
    });
  }
  return out;
}

function splitListBlock(
  block: ConvertedDocBlock,
  firstBudgetLines: number,
  fullPageBudgetLines: number,
  charsPerLine: number,
): ConvertedDocBlock[] {
  const validItems = (block.items || []).filter((it) => it && it.trim());
  if (validItems.length === 0) return [];
  const itemWidth = Math.max(18, charsPerLine - 4);
  const out: ConvertedDocBlock[] = [];
  let currentItems: string[] = [];
  let currentLines = 0;
  let budget = Math.max(2, firstBudgetLines);

  for (const item of validItems) {
    const lines = Math.max(1, estimateWrappedTextLines(item, itemWidth));
    if (currentItems.length > 0 && currentLines + lines > budget) {
      out.push({
        ...block,
        id: `${block.id}-l${out.length + 1}`,
        items: currentItems,
      });
      currentItems = [item];
      currentLines = lines;
      budget = Math.max(4, fullPageBudgetLines);
    } else {
      currentItems.push(item);
      currentLines += lines;
    }
  }
  if (currentItems.length > 0) {
    out.push({
      ...block,
      id: out.length === 0 ? block.id : `${block.id}-l${out.length + 1}`,
      items: currentItems,
    });
  }
  return out;
}

function splitTableBlock(
  block: ConvertedDocBlock,
  firstBudgetLines: number,
  fullPageBudgetLines: number,
  charsPerLine: number,
): ConvertedDocBlock[] {
  const headers = Array.isArray(block.headers) ? block.headers : [];
  const rows = Array.isArray(block.rows) ? block.rows : [];
  if (rows.length === 0) return [block];

  const colCount = Math.max(headers.length, ...rows.map((r) => (Array.isArray(r) ? r.length : 0)), 1);
  const cellChars = Math.max(10, Math.floor(charsPerLine / colCount));
  const headerCost = headers.length > 0 ? 1 : 0;

  const out: ConvertedDocBlock[] = [];
  let currentRows: string[][] = [];
  let currentLines = headerCost;
  let budget = Math.max(headerCost + 2, firstBudgetLines);

  for (const row of rows) {
    const rowLines = Math.max(
      1,
      ...(Array.isArray(row) ? row.map((cell) => estimateWrappedTextLines(String(cell || ''), cellChars)) : [1]),
    );
    if (currentRows.length > 0 && currentLines + rowLines > budget) {
      out.push({
        ...block,
        id: `${block.id}-t${out.length + 1}`,
        headers: headers.length > 0 ? [...headers] : undefined,
        rows: currentRows,
      });
      currentRows = [row];
      currentLines = headerCost + rowLines;
      budget = Math.max(headerCost + 3, fullPageBudgetLines);
    } else {
      currentRows.push(row);
      currentLines += rowLines;
    }
  }
  if (currentRows.length > 0) {
    out.push({
      ...block,
      id: out.length === 0 ? block.id : `${block.id}-t${out.length + 1}`,
      headers: headers.length > 0 ? [...headers] : undefined,
      rows: currentRows,
    });
  }
  return out;
}

/**
 * Paginates a single ConvertedDocContent into 1 or more true A4 sheets
 * so content never overflows or gets squashed/clipped.
 */
export function paginateSingleDocToA4Pages(
  doc: ConvertedDocContent,
  paperSettings: PaperSettings,
  options?: A4PaginationOptions,
): Array<{
  blocks: ConvertedDocBlock[];
  estimatedLines: number;
  maxLinesPerPage: number;
  isContinuation: boolean;
}> {
  const { maxLinesPerPage, charsPerLine } = computeA4PageMetrics(paperSettings, options);
  const sourceBlocks = ensureDocumentBlocks(doc);

  if (sourceBlocks.length === 0) {
    return [{ blocks: [], estimatedLines: 0, maxLinesPerPage, isContinuation: false }];
  }

  const pages: Array<{ blocks: ConvertedDocBlock[]; estimatedLines: number }> = [];
  let currentBlocks: ConvertedDocBlock[] = [];
  let currentLines = 0;

  const commitPage = () => {
    if (currentBlocks.length > 0) {
      pages.push({ blocks: currentBlocks, estimatedLines: currentLines });
      currentBlocks = [];
      currentLines = 0;
    }
  };

  for (let i = 0; i < sourceBlocks.length; i++) {
    const block = sourceBlocks[i];
    const blockLines = estimateBlockLines(block, charsPerLine);
    if (blockLines === 0) continue;

    const remaining = maxLinesPerPage - currentLines;

    // Avoid orphan subheadings at the very bottom of an A4 page
    if (block.type === 'subheading' && currentBlocks.length > 0 && remaining < 3) {
      commitPage();
    }

    const updatedRemaining = maxLinesPerPage - currentLines;
    if (blockLines <= updatedRemaining) {
      currentBlocks.push(block);
      currentLines += blockLines;
      continue;
    }

    // Try splitting splittable blocks cleanly if we have meaningful space left or if block > full page
    if (block.type === 'paragraph' && (updatedRemaining >= 3 || blockLines > maxLinesPerPage)) {
      const startBudget = updatedRemaining >= 3 ? updatedRemaining : maxLinesPerPage;
      if (updatedRemaining < 3 && currentBlocks.length > 0) {
        commitPage();
      }
      const chunks = splitLongParagraphBlock(block, startBudget, maxLinesPerPage, charsPerLine);
      chunks.forEach((chunk, idx) => {
        const chunkLines = estimateBlockLines(chunk, charsPerLine);
        if (idx > 0 || (currentBlocks.length > 0 && currentLines + chunkLines > maxLinesPerPage)) {
          commitPage();
        }
        currentBlocks.push(chunk);
        currentLines += chunkLines;
      });
      continue;
    }

    if ((block.type === 'bullets' || block.type === 'numbered') && (updatedRemaining >= 2 || blockLines > maxLinesPerPage)) {
      const startBudget = updatedRemaining >= 2 ? updatedRemaining : maxLinesPerPage;
      if (updatedRemaining < 2 && currentBlocks.length > 0) {
        commitPage();
      }
      const chunks = splitListBlock(block, startBudget, maxLinesPerPage, charsPerLine);
      chunks.forEach((chunk, idx) => {
        const chunkLines = estimateBlockLines(chunk, charsPerLine);
        if (idx > 0 || (currentBlocks.length > 0 && currentLines + chunkLines > maxLinesPerPage)) {
          commitPage();
        }
        currentBlocks.push(chunk);
        currentLines += chunkLines;
      });
      continue;
    }

    if (block.type === 'table' && (updatedRemaining >= 3 || blockLines > maxLinesPerPage)) {
      const startBudget = updatedRemaining >= 3 ? updatedRemaining : maxLinesPerPage;
      if (updatedRemaining < 3 && currentBlocks.length > 0) {
        commitPage();
      }
      const chunks = splitTableBlock(block, startBudget, maxLinesPerPage, charsPerLine);
      chunks.forEach((chunk, idx) => {
        const chunkLines = estimateBlockLines(chunk, charsPerLine);
        if (idx > 0 || (currentBlocks.length > 0 && currentLines + chunkLines > maxLinesPerPage)) {
          commitPage();
        }
        currentBlocks.push(chunk);
        currentLines += chunkLines;
      });
      continue;
    }

    // Non-splittable block (formula, diagram, short callout, heading) -> move cleanly to next A4 page
    if (currentBlocks.length > 0) {
      commitPage();
    }
    currentBlocks.push(block);
    currentLines += blockLines;
  }

  commitPage();

  if (pages.length === 0) {
    return [{ blocks: [], estimatedLines: 0, maxLinesPerPage, isContinuation: false }];
  }

  return pages.map((pg, idx) => ({
    blocks: pg.blocks,
    estimatedLines: pg.estimatedLines,
    maxLinesPerPage,
    isContinuation: idx > 0,
  }));
}

/**
 * Paginates an ordered array of converted source pages (e.g. a 2-page PDF -> [page1Doc, page2Doc])
 * into full A4 sheets. Strictly preserves source PDF page breaks so 2 PDF pages NEVER merge
 * or shrink into 1 sheet, while automatically spilling overflowing pages onto extra A4 sheets.
 */
export function paginateDocumentPagesToA4(
  sourceDocs: ConvertedDocContent[],
  paperSettings: PaperSettings,
  options?: A4PaginationOptions,
): A4PaginatedSheet[] {
  const validDocs = sourceDocs.filter((d) => d && !d.isBlank);
  if (validDocs.length === 0) return [];

  const rawSheets: Array<{
    sourceDoc: ConvertedDocContent;
    sourceIndex: number;
    blocks: ConvertedDocBlock[];
    estimatedLines: number;
    maxLinesPerPage: number;
    isContinuation: boolean;
  }> = [];

  validDocs.forEach((srcDoc, srcIdx) => {
    const splitPages = paginateSingleDocToA4Pages(srcDoc, paperSettings, options);
    splitPages.forEach((sp) => {
      rawSheets.push({
        sourceDoc: srcDoc,
        sourceIndex: srcIdx,
        blocks: sp.blocks,
        estimatedLines: sp.estimatedLines,
        maxLinesPerPage: sp.maxLinesPerPage,
        isContinuation: sp.isContinuation,
      });
    });
  });

  const totalA4Pages = rawSheets.length;
  return rawSheets.map((item, idx) => {
    const a4PageNumber = idx + 1;
    const legacy = summarizeBlocksToLegacyFields(item.blocks, item.sourceDoc.title);
    const hasDiagramInBlocks = item.blocks.some((b) => b.type === 'diagram' && b.diagram);

    const sheetDoc: ConvertedDocContent = {
      ...item.sourceDoc,
      title: item.sourceDoc.title || legacy.title,
      introParagraph: legacy.introParagraph,
      equation: legacy.equation,
      detailParagraph: legacy.detailParagraph,
      diagramCaption: legacy.diagramCaption || item.sourceDoc.diagramCaption,
      hasRefractionDiagram: !item.isContinuation && Boolean(item.sourceDoc.hasRefractionDiagram) && !hasDiagramInBlocks,
      blocks: item.blocks,
      pageNumber: a4PageNumber,
      totalPages: totalA4Pages,
      sourceSnapshotBase64: item.isContinuation ? undefined : item.sourceDoc.sourceSnapshotBase64,
      isBlank: false,
    };

    return {
      a4PageNumber,
      totalA4Pages,
      sourcePageNumber: item.sourceDoc.pageNumber ?? (validDocs.length > 1 ? item.sourceIndex + 1 : undefined),
      sourceTotalPages: item.sourceDoc.totalPages ?? (validDocs.length > 1 ? validDocs.length : undefined),
      isContinuation: item.isContinuation,
      sourceSnapshotBase64: item.sourceDoc.sourceSnapshotBase64,
      doc: sheetDoc,
      blocks: item.blocks,
      estimatedLines: item.estimatedLines,
      maxLinesPerPage: item.maxLinesPerPage,
    };
  });
}

/**
 * Converts paginated A4 ConvertedDocContent sheets into NotebookPage[]
 * ready for styled multi-page A4 PDF export or saving into a notebook.
 */
export function convertedSheetsToNotebookPages(
  sheets: A4PaginatedSheet[],
  paperSettings: PaperSettings,
  lang: 'he' | 'en' = 'he',
  visualStyle?: {
    visualTheme?: DocumentVisualTheme;
    visualIntensity?: DocumentVisualIntensity;
  },
): NotebookPage[] {
  const defaultTitle = lang === 'en' ? 'Converted Document' : 'מסמך מומר';
  const pagePrefix = lang === 'en' ? 'p.' : 'עמ׳';
  const now = Date.now();

  return sheets.map((sheet, idx) => {
    const d = sheet.doc;
    const baseTitle = d.title || defaultTitle;
    const title =
      sheets.length > 1 ? `${baseTitle} (${pagePrefix} ${sheet.a4PageNumber})` : baseTitle;
    return {
      id: `a4-converted-${now}-${idx}`,
      title,
      bullets: d.introParagraph ? [d.introParagraph] : [],
      formula: d.equation || '',
      afterBullets: d.detailParagraph ? [d.detailParagraph] : [],
      insertedNotes: [],
      blocks: sheet.blocks.length > 0 ? sheet.blocks : undefined,
      strokes: [],
      cleanedShapes: [],
      hasSimulation: Boolean(d.hasRefractionDiagram),
      isBlankReady: false,
      paperStyle: paperSettings.style,
      paperSettings: { ...paperSettings },
      cornellCue:
        Array.isArray(d.cornellCues) && d.cornellCues.length > 0
          ? d.cornellCues.join('\n')
          : undefined,
      cornellSummary: d.cornellSummary?.trim() || undefined,
      visualTheme: visualStyle?.visualTheme,
      visualIntensity: visualStyle?.visualIntensity,
      updatedAt: now + idx,
    };
  });
}
