import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  convertedSheetsToNotebookPages,
  paginateDocumentPagesToA4,
} from '../src/engine/a4Pagination';
import { DEFAULT_PAPER_SETTINGS } from '../src/engine/paperStyles';
import { extractDocxText } from '../src/engine/docxExtractor';
import { convertDocumentLocally } from '../src/engine/userAiProviders';
import type { ConvertedDocContent } from '../src/types';

/**
 * Builds a minimal valid uncompressed ZIP (.docx) containing `word/document.xml`
 * so we can test `extractDocxText` deterministically in Node without external libs.
 */
function buildMinimalStoredDocxFile(xmlContent: string): File {
  const encoder = new TextEncoder();
  const fileNameBytes = encoder.encode('word/document.xml');
  const dataBytes = encoder.encode(xmlContent);

  const localHeader = new Uint8Array(30 + fileNameBytes.length);
  const lv = new DataView(localHeader.buffer);
  lv.setUint32(0, 0x04034b50, true); // Local file header signature
  lv.setUint16(4, 20, true); // version
  lv.setUint16(8, 0, true); // stored (no compression)
  lv.setUint32(18, dataBytes.length, true);
  lv.setUint32(22, dataBytes.length, true);
  lv.setUint16(26, fileNameBytes.length, true);
  localHeader.set(fileNameBytes, 30);

  const cdOffset = localHeader.length + dataBytes.length;
  const centralDir = new Uint8Array(46 + fileNameBytes.length);
  const cv = new DataView(centralDir.buffer);
  cv.setUint32(0, 0x02014b50, true); // Central directory header signature
  cv.setUint16(10, 0, true); // stored
  cv.setUint32(20, dataBytes.length, true);
  cv.setUint32(24, dataBytes.length, true);
  cv.setUint16(28, fileNameBytes.length, true);
  cv.setUint32(42, 0, true); // local header offset
  centralDir.set(fileNameBytes, 46);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, centralDir.length, true);
  ev.setUint32(16, cdOffset, true);

  const combined = new Uint8Array(cdOffset + centralDir.length + eocd.length);
  combined.set(localHeader, 0);
  combined.set(dataBytes, localHeader.length);
  combined.set(centralDir, cdOffset);
  combined.set(eocd, cdOffset + centralDir.length);

  return new File([combined], 'lecture_notes.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

describe('Document Conversion Modes & Cornell Preservation', () => {
  const sampleText = `
אופטיקה גיאומטרית — שבירת אור
הגדרה: מקדם השבירה של תווך הוא היחס בין מהירות האור בריק למהירות האור בתווך.
n1 * sin(θ1) = n2 * sin(θ2)
• במעבר לתווך צפוף יותר הקרן מתקרבת לאנך
• זווית קריטית מתקיימת רק במעבר מצפוף לדליל
sin(θc) = n2 / n1
שים לב: אם הזווית גדולה מהזווית הקריטית מתרחשת החזרה גמורה.
מסקנה: סיבים אופטיים מבוססים על עקרון ההחזרה הגמורה.
  `.trim();

  it('supports faithful, study-summary, formula-sheet, and cornell-smart modes locally', () => {
    const faithful = convertDocumentLocally('optics.pdf', sampleText, 'he', 'faithful');
    assert.ok(faithful.blocks.length >= 5);
    assert.ok(faithful.cornellCues.length >= 2);
    assert.ok(faithful.cornellSummary.length > 10);

    const formulaSheet = convertDocumentLocally('optics.pdf', sampleText, 'he', 'formula-sheet');
    assert.ok(formulaSheet.blocks.some((b) => b.type === 'formula'));
    assert.ok(formulaSheet.blocks[0].text?.includes('דף נוסחאות'));

    const summary = convertDocumentLocally('optics.pdf', sampleText, 'he', 'study-summary');
    assert.ok(summary.blocks[0].text?.includes('סיכום למבחן'));
    assert.ok(summary.blocks.some((b) => b.type === 'formula'));
  });

  it('preserves cornellCues and cornellSummary when saving A4 sheets to NotebookPage[]', () => {
    const local = convertDocumentLocally('optics.pdf', sampleText, 'he', 'cornell-smart');
    const doc: ConvertedDocContent = {
      fileName: 'optics.pdf',
      title: local.title,
      introParagraph: local.introParagraph,
      equation: local.equation,
      detailParagraph: local.detailParagraph,
      hasRefractionDiagram: false,
      diagramCaption: '',
      blocks: local.blocks,
      cornellCues: local.cornellCues,
      cornellSummary: local.cornellSummary,
      conversionMode: 'cornell-smart',
      isBlank: false,
    };

    const sheets = paginateDocumentPagesToA4(
      [doc],
      { ...DEFAULT_PAPER_SETTINGS, style: 'cornell' },
      { isCornell: true },
    );
    assert.ok(sheets.length >= 1);

    const notebookPages = convertedSheetsToNotebookPages(
      sheets,
      { ...DEFAULT_PAPER_SETTINGS, style: 'cornell' },
      'he',
    );
    assert.ok(notebookPages[0].cornellCue && notebookPages[0].cornellCue.length > 5);
    assert.ok(notebookPages[0].cornellSummary && notebookPages[0].cornellSummary.length > 5);
  });

  it('extracts paragraphs and decodes XML entities from .docx files locally', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>חוק אוהם &amp; מעגלים חשמליים</w:t></w:r></w:p>
          <w:p><w:r><w:t>V = I * R</w:t></w:r></w:p>
        </w:body>
      </w:document>`;
    const file = buildMinimalStoredDocxFile(xml);
    const extracted = await extractDocxText(file);
    assert.ok(extracted.includes('חוק אוהם & מעגלים חשמליים'));
    assert.ok(extracted.includes('V = I * R'));
  });
});
