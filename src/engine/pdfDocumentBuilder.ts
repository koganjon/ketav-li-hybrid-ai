/**
 * Pure TypeScript PDF 1.4 binary writer for Ketav-Li.
 * Embeds high-resolution A4 page images (JPEG / DCTDecode) at exact A4 portrait
 * dimensions (595.28 x 841.89 pt = 210mm x 297mm) with UTF-16BE Hebrew/Unicode
 * metadata support and zero external runtime dependencies.
 */

export const A4_PT_WIDTH = 595.28;
export const A4_PT_HEIGHT = 841.89;

export interface PdfPageImageInput {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

export interface PdfDocumentMeta {
  title?: string;
  author?: string;
  creator?: string;
  createdAt?: Date;
}

const textEncoder = new TextEncoder();

function encodeAscii(str: string): Uint8Array {
  return textEncoder.encode(str);
}

/**
 * Encodes a Unicode string (including Hebrew) as a PDF UTF-16BE hex string `<FEFF...>`.
 */
export function encodePdfUnicodeHex(value: string): string {
  const safe = value.slice(0, 180);
  let hex = 'FEFF';
  for (let i = 0; i < safe.length; i++) {
    hex += safe.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return `<${hex}>`;
}

function formatPdfDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(
    date.getUTCHours(),
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

/**
 * Decodes a `data:image/jpeg;base64,...` data URL into raw JPEG bytes.
 */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  // Node.js fallback for tests
  return Uint8Array.from(Buffer.from(base64, 'base64'));
}

export function canvasToJpegBytes(canvas: HTMLCanvasElement, quality = 0.92): Uint8Array {
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrlToBytes(dataUrl);
}

export function sanitizePdfFilename(rawName: string, fallback = 'ketavli-notebook'): string {
  const cleaned = rawName
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^\w\u0590-\u05FF.-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 64);
  const base = cleaned || fallback;
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

/**
 * Builds a standards-compliant multi-page A4 PDF 1.4 binary from JPEG page images.
 */
export function buildMultiPagePdfBytes(
  pages: PdfPageImageInput[],
  meta: PdfDocumentMeta = {},
): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Cannot build PDF with zero pages.');
  }

  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    byteLength += bytes.length;
  };

  const pushStr = (str: string) => {
    pushBytes(encodeAscii(str));
  };

  // PDF 1.4 header + 4-byte binary marker comment
  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageObjIds: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(3 + i * 3);
  }
  const infoObjId = 3 + pages.length * 3;
  const totalObjects = infoObjId;

  // Byte offset index for xref table (1-indexed object numbers)
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  // 1: Catalog
  offsets[1] = byteLength;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages Tree
  offsets[2] = byteLength;
  const kidsList = pageObjIds.map((id) => `${id} 0 R`).join(' ');
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kidsList}] /Count ${pages.length} >>\nendobj\n`);

  // 3..N: Page + Content Stream + JPEG XObject per page
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const pageObjId = 3 + i * 3;
    const contentObjId = pageObjId + 1;
    const imageObjId = pageObjId + 2;

    const wPt = A4_PT_WIDTH.toFixed(2);
    const hPt = A4_PT_HEIGHT.toFixed(2);

    // Page object
    offsets[pageObjId] = byteLength;
    pushStr(
      `${pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] ` +
        `/Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>\nendobj\n`,
    );

    // Content stream drawing the A4 image full-bleed across the A4 portrait page
    const contentStream = `q\n${wPt} 0 0 ${hPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = encodeAscii(contentStream);
    offsets[contentObjId] = byteLength;
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`,
    );
    pushBytes(contentBytes);
    pushStr('endstream\nendobj\n');

    // JPEG Image XObject
    offsets[imageObjId] = byteLength;
    pushStr(
      `${imageObjId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image ` +
        `/Width ${Math.max(1, Math.round(page.widthPx))} ` +
        `/Height ${Math.max(1, Math.round(page.heightPx))} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
        `/Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`,
    );
    pushBytes(page.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  }

  // Info metadata object (supports Hebrew titles via UTF-16BE hex encoding)
  const titleHex = encodePdfUnicodeHex(meta.title || 'Ketav-Li Notebook');
  const creatorHex = encodePdfUnicodeHex(meta.creator || 'Ketav-Li');
  const authorHex = meta.author ? encodePdfUnicodeHex(meta.author) : null;
  const creationDate = formatPdfDate(meta.createdAt || new Date());

  offsets[infoObjId] = byteLength;
  pushStr(
    `${infoObjId} 0 obj\n<< /Title ${titleHex} ` +
      (authorHex ? `/Author ${authorHex} ` : '') +
      `/Creator ${creatorHex} /Producer (Ketav-Li PDF Engine) /CreationDate (${creationDate}) >>\nendobj\n`,
  );

  // Cross-reference table
  const xrefOffset = byteLength;
  pushStr(`xref\n0 ${totalObjects + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let objId = 1; objId <= totalObjects; objId++) {
    pushStr(`${String(offsets[objId]).padStart(10, '0')} 00000 n \n`);
  }

  // Trailer
  pushStr(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R /Info ${infoObjId} 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`,
  );

  // Concatenate chunks into a single Uint8Array
  const output = new Uint8Array(byteLength);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}

export function triggerPdfDownload(pdfBytes: Uint8Array, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizePdfFilename(filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4_000);
}
