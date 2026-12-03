import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  A4_LOGICAL_HEIGHT_PX,
  A4_LOGICAL_WIDTH_PX,
  computeA4PageMetrics,
  convertedSheetsToNotebookPages,
  paginateDocumentPagesToA4,
  paginateSingleDocToA4Pages,
} from '../src/engine/a4Pagination';
import { DEFAULT_PAPER_SETTINGS } from '../src/engine/paperStyles';
import type { ConvertedDocContent } from '../src/types';

describe('A4 Multi-Page Document Conversion & Pagination Engine', () => {
  it('maintains authentic 210x297mm A4 portrait aspect ratio (1 : 1.414)', () => {
    const ratio = A4_LOGICAL_HEIGHT_PX / A4_LOGICAL_WIDTH_PX;
    assert.ok(Math.abs(ratio - 297 / 210) < 0.01, `Expected A4 ratio ~1.414, got ${ratio}`);
  });

  it('computes sensible ruled-line budgets across paper densities', () => {
    const tight = computeA4PageMetrics({ ...DEFAULT_PAPER_SETTINGS, density: 'tight' });
    const standard = computeA4PageMetrics({ ...DEFAULT_PAPER_SETTINGS, density: 'standard' });
    const wide = computeA4PageMetrics({ ...DEFAULT_PAPER_SETTINGS, density: 'wide' });

    assert.ok(tight.maxLinesPerPage > standard.maxLinesPerPage);
    assert.ok(standard.maxLinesPerPage > wide.maxLinesPerPage);
    assert.ok(standard.maxLinesPerPage >= 20 && standard.maxLinesPerPage <= 34);
  });

  it('keeps a concise single-page document on exactly 1 full A4 sheet', () => {
    const shortDoc: ConvertedDocContent = {
      fileName: 'lecture1.pdf',
      title: 'מכניקה קלאסית — חוקי ניוטון',
      introParagraph: 'החוק הראשון של ניוטון קובע שגוף שומר על מצב התנועה שלו כל עוד שקול הכוחות אפס.',
      equation: 'ΣF = m · a',
      detailParagraph: 'החוק השני מקשר בין שקול הכוחות לבין תאוצת הגוף.',
      hasRefractionDiagram: false,
      diagramCaption: '',
      blocks: [
        { id: 'h1', type: 'heading', text: 'מכניקה קלאסית — חוקי ניוטון' },
        { id: 'p1', type: 'paragraph', text: 'החוק הראשון קובע התמדה בהיעדר כוח שקול.' },
        { id: 'f1', type: 'formula', formula: 'ΣF = m · a' },
        { id: 'b1', type: 'bullets', items: ['חוק ההתמדה', 'חוק הכוח והתאוצה', 'חוק הפעולה והתגובה'] },
      ],
      isBlank: false,
    };

    const sheets = paginateDocumentPagesToA4([shortDoc], DEFAULT_PAPER_SETTINGS);
    assert.equal(sheets.length, 1);
    assert.equal(sheets[0].a4PageNumber, 1);
    assert.equal(sheets[0].totalA4Pages, 1);
    assert.equal(sheets[0].isContinuation, false);
    assert.equal(sheets[0].blocks.length, 4);
  });

  it('strictly converts a 2-page PDF into 2 separate full A4 sheets without merging or squeezing', () => {
    const page1: ConvertedDocContent = {
      fileName: 'homework.pdf',
      title: 'תרגיל 1 — עמוד 1',
      introParagraph: 'שאלה 1: חשבו את השדה החשמלי בנקודה P.',
      equation: 'E = k · Q / r²',
      detailParagraph: 'נתון מטען נקודתי Q=5μC במרחק 2 מטר.',
      hasRefractionDiagram: false,
      diagramCaption: '',
      pageNumber: 1,
      totalPages: 2,
      sourceSnapshotBase64: 'data:image/jpeg;base64,PAGE1',
      blocks: [
        { id: 'p1-h', type: 'heading', text: 'תרגיל 1 — שאלה 1' },
        { id: 'p1-p', type: 'paragraph', text: 'חשבו את השדה החשמלי בנקודה P.' },
        { id: 'p1-f', type: 'formula', formula: 'E = k · Q / r²' },
      ],
      isBlank: false,
    };

    const page2: ConvertedDocContent = {
      fileName: 'homework.pdf',
      title: 'תרגיל 1 — עמוד 2',
      introParagraph: 'שאלה 2: מצאו את הפוטנציאל החשמלי ואת העבודה הנדרשת.',
      equation: 'V = k · Q / r',
      detailParagraph: 'השוו בין נקודה A לנקודה B.',
      hasRefractionDiagram: false,
      diagramCaption: '',
      pageNumber: 2,
      totalPages: 2,
      sourceSnapshotBase64: 'data:image/jpeg;base64,PAGE2',
      blocks: [
        { id: 'p2-h', type: 'heading', text: 'תרגיל 1 — שאלה 2' },
        { id: 'p2-p', type: 'paragraph', text: 'מצאו את הפוטנציאל החשמלי ואת העבודה.' },
        { id: 'p2-f', type: 'formula', formula: 'V = k · Q / r' },
      ],
      isBlank: false,
    };

    const sheets = paginateDocumentPagesToA4([page1, page2], DEFAULT_PAPER_SETTINGS);
    assert.equal(sheets.length, 2, '2-page PDF must produce 2 separate A4 pages');
    assert.equal(sheets[0].a4PageNumber, 1);
    assert.equal(sheets[0].sourcePageNumber, 1);
    assert.equal(sheets[0].sourceSnapshotBase64, 'data:image/jpeg;base64,PAGE1');
    assert.equal(sheets[1].a4PageNumber, 2);
    assert.equal(sheets[1].sourcePageNumber, 2);
    assert.equal(sheets[1].sourceSnapshotBase64, 'data:image/jpeg;base64,PAGE2');
    assert.equal(sheets[0].totalA4Pages, 2);
    assert.equal(sheets[1].totalA4Pages, 2);
  });

  it('automatically flows a dense single document across multiple A4 sheets without dropping content', () => {
    const manyItems = Array.from({ length: 42 }, (_, idx) => `סעיף ${idx + 1}: הסבר מפורט של נושא הלימוד בחומר.`);
    const denseDoc: ConvertedDocContent = {
      fileName: 'long_summary.txt',
      title: 'סיכום מלא לבחינה',
      introParagraph: manyItems[0],
      equation: '',
      detailParagraph: manyItems[1],
      hasRefractionDiagram: false,
      diagramCaption: '',
      blocks: [
        { id: 'h-dense', type: 'heading', text: 'סיכום מלא לבחינה' },
        { id: 'list-dense', type: 'numbered', items: manyItems },
      ],
      isBlank: false,
    };

    const pages = paginateSingleDocToA4Pages(denseDoc, DEFAULT_PAPER_SETTINGS);
    assert.ok(pages.length >= 2, `Expected >= 2 A4 pages for 42 items, got ${pages.length}`);
    assert.equal(pages[0].isContinuation, false);
    assert.equal(pages[1].isContinuation, true);

    const reconstructedItems = pages.flatMap((pg) =>
      pg.blocks.flatMap((b) => (b.items ? b.items : [])),
    );
    assert.deepEqual(reconstructedItems, manyItems, 'Every single list item must be preserved across A4 pages');
  });

  it('converts paginated A4 sheets into NotebookPage[] preserving blocks and paper settings', () => {
    const docs: ConvertedDocContent[] = [1, 2].map((n) => ({
      fileName: 'two_pages.pdf',
      title: `הרצאה 4`,
      introParagraph: `תוכן עמוד ${n}`,
      equation: n === 1 ? 'a² + b² = c²' : 'E = mc²',
      detailParagraph: '',
      hasRefractionDiagram: false,
      diagramCaption: '',
      pageNumber: n,
      totalPages: 2,
      blocks: [
        { id: `h-${n}`, type: 'heading', text: `הרצאה 4 — עמוד ${n}` },
        { id: `f-${n}`, type: 'formula', formula: n === 1 ? 'a² + b² = c²' : 'E = mc²' },
      ],
      isBlank: false,
    }));

    const sheets = paginateDocumentPagesToA4(docs, DEFAULT_PAPER_SETTINGS);
    const notebookPages = convertedSheetsToNotebookPages(sheets, DEFAULT_PAPER_SETTINGS, 'he');
    assert.equal(notebookPages.length, 2);
    assert.equal(notebookPages[0].blocks?.length, 2);
    assert.equal(notebookPages[1].blocks?.length, 2);
    assert.equal(notebookPages[0].formula, 'a² + b² = c²');
    assert.equal(notebookPages[1].formula, 'E = mc²');
    assert.deepEqual(notebookPages[0].paperSettings, DEFAULT_PAPER_SETTINGS);
  });
});
