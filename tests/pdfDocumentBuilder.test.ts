import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMultiPagePdfBytes,
  encodePdfUnicodeHex,
  sanitizePdfFilename,
} from '../src/engine/pdfDocumentBuilder';

const decoder = new TextDecoder('latin1');

// Minimal valid-looking JPEG header/footer bytes for structural PDF verification
const MOCK_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

describe('pdfDocumentBuilder', () => {
  it('builds a valid single-page A4 PDF 1.4 with accurate xref offsets and EOF marker', () => {
    const bytes = buildMultiPagePdfBytes(
      [{ jpegBytes: MOCK_JPEG, widthPx: 1240, heightPx: 1754 }],
      { title: 'אופטיקה — שיעור 1', createdAt: new Date('2026-11-21T10:00:00Z') },
    );

    const text = decoder.decode(bytes);
    assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF should start with %PDF-1.4 header');
    assert.ok(text.includes('/Type /Catalog'), 'PDF should contain Catalog');
    assert.ok(text.includes('/Count 1'), 'Single-page PDF should declare /Count 1');
    assert.ok(text.includes('/MediaBox [0 0 595.28 841.89]'), 'Page should use exact A4 MediaBox');
    assert.ok(text.includes('/Filter /DCTDecode'), 'Image stream should use DCTDecode');
    assert.ok(text.includes(`/Length ${MOCK_JPEG.length}`), 'Image stream length must match JPEG bytes');
    assert.ok(text.endsWith('%%EOF\n'), 'PDF must end with %%EOF');

    // Verify startxref points directly to "xref\n"
    const match = text.match(/startxref\n(\d+)\n%%EOF\n$/);
    assert.ok(match, 'startxref offset should be present');
    const xrefPos = Number(match[1]);
    assert.equal(decoder.decode(bytes.slice(xrefPos, xrefPos + 5)), 'xref\n');

    // Verify object 1 offset points directly to "1 0 obj"
    const obj1Match = text.slice(xrefPos).match(/0000000000 65535 f \n(\d{10}) 00000 n \n/);
    assert.ok(obj1Match, 'xref table should list object 1');
    const obj1Pos = Number(obj1Match[1]);
    assert.equal(decoder.decode(bytes.slice(obj1Pos, obj1Pos + 7)), '1 0 obj');
  });

  it('builds a multi-page PDF with sequential Kids references and matching Count', () => {
    const bytes = buildMultiPagePdfBytes([
      { jpegBytes: MOCK_JPEG, widthPx: 1240, heightPx: 1754 },
      { jpegBytes: MOCK_JPEG, widthPx: 1240, heightPx: 1754 },
      { jpegBytes: MOCK_JPEG, widthPx: 1240, heightPx: 1754 },
    ]);

    const text = decoder.decode(bytes);
    assert.ok(text.includes('/Kids [3 0 R 6 0 R 9 0 R] /Count 3'));
    assert.ok(text.includes('12 0 obj')); // Info object for 3 pages = 3 + 3*3 = 12
    assert.ok(text.includes('/Size 13'));
  });

  it('encodes Hebrew metadata titles as UTF-16BE hex strings', () => {
    const hex = encodePdfUnicodeHex('כתב-לי');
    assert.ok(hex.startsWith('<FEFF'));
    assert.ok(hex.endsWith('>'));
    // 'כ' is U+05DB -> 05DB
    assert.ok(hex.includes('05DB'));
  });

  it('sanitizes Hebrew and English filenames safely with .pdf extension', () => {
    assert.equal(sanitizePdfFilename('פיזיקה 1: שיעור 4 / אופטיקה'), 'פיזיקה_1_שיעור_4_אופטיקה.pdf');
    assert.equal(sanitizePdfFilename('   '), 'ketavli-notebook.pdf');
    assert.equal(sanitizePdfFilename('Summary.pdf'), 'Summary.pdf');
  });

  it('rejects empty page arrays cleanly', () => {
    assert.throws(() => buildMultiPagePdfBytes([]), /zero pages/i);
  });
});
