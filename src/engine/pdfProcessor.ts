import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { translateBilingual } from '../i18n/LanguageContext';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export const MAX_HEAVY_PDF_BYTES = 100 * 1024 * 1024; // 100MB
export const MAX_IMAGE_FILE_BYTES = 12 * 1024 * 1024; // 12MB

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export interface PdfInspectionResult {
  numPages: number;
  fileSizeMB: number;
  sampleHasText: boolean;
}

async function withPdfDocument<T>(
  file: File,
  fn: (pdfDoc: pdfjsLib.PDFDocumentProxy) => Promise<T>,
): Promise<T> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    return await fn(pdfDoc);
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err);
    if (name === 'PasswordException' || /password/i.test(msg)) {
      throw new Error(
        translateBilingual(
          'קובץ ה-PDF מוגן בסיסמה. הסירו את הסיסמה ונסו להעלות שוב.',
          'This PDF is password-protected. Please unlock it and upload again.',
        ),
      );
    }
    if (name === 'InvalidPDFException' || /invalid pdf/i.test(msg)) {
      throw new Error(
        translateBilingual(
          'הקובץ אינו קובץ PDF תקין או שהוא פגום.',
          'The file is not a valid or readable PDF document.',
        ),
      );
    }
    throw err;
  } finally {
    if (pdfDoc) {
      await pdfDoc.cleanup(false).catch(() => {});
    }
    await loadingTask.destroy().catch(() => {});
  }
}

async function extractPageText(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
): Promise<string> {
  const page = await pdfDoc.getPage(pageNum);
  try {
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const rawItem of content.items) {
      if (!('str' in rawItem)) continue;
      const str = rawItem.str;
      const y = Array.isArray(rawItem.transform) ? Number(rawItem.transform[5]) : null;
      const hasEol = 'hasEOL' in rawItem && Boolean(rawItem.hasEOL);

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = str;
      } else {
        if (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ')) {
          currentLine += ' ';
        }
        currentLine += str;
      }

      if (hasEol) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = '';
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }
    return lines.join('\n');
  } finally {
    page.cleanup();
  }
}

export async function inspectPdfFile(file: File): Promise<PdfInspectionResult> {
  return withPdfDocument(file, async (pdfDoc) => {
    const numPages = pdfDoc.numPages;
    let sampleNonWs = 0;
    const sampleLimit = Math.min(2, numPages);
    for (let p = 1; p <= sampleLimit; p += 1) {
      const txt = await extractPageText(pdfDoc, p);
      sampleNonWs += txt.replace(/\s+/g, '').length;
    }
    return {
      numPages,
      fileSizeMB: Math.round((file.size / (1024 * 1024)) * 10) / 10,
      sampleHasText: sampleNonWs >= 60,
    };
  });
}

export async function extractPdfTextRange(
  file: File,
  startPage = 1,
  endPage?: number,
  maxChars = 16000,
): Promise<{
  text: string;
  rawCharsCount: number;
  numPages: number;
  usedStartPage: number;
  usedEndPage: number;
  processedPages: number;
}> {
  return withPdfDocument(file, async (pdfDoc) => {
    const numPages = pdfDoc.numPages;
    const safeStart = Math.max(1, Math.min(numPages, Math.floor(startPage)));
    const requestedEnd = endPage ? Math.floor(endPage) : Math.min(numPages, safeStart + 9);
    const safeEnd = Math.max(safeStart, Math.min(numPages, safeStart + 24, requestedEnd));

    const parts: string[] = [];
    let rawCharsCount = 0;
    let totalLen = 0;
    let processedPages = 0;

    for (let p = safeStart; p <= safeEnd; p += 1) {
      const pageText = await extractPageText(pdfDoc, p);
      rawCharsCount += pageText.replace(/\s+/g, '').length;
      const chunk = `${translateBilingual(`--- עמוד ${p} ---`, `--- Page ${p} ---`)}\n${pageText.trim()}`;
      if (totalLen + chunk.length > maxChars) {
        const remaining = maxChars - totalLen;
        if (remaining > 80) {
          parts.push(chunk.slice(0, remaining));
          processedPages += 1;
        }
        break;
      }
      parts.push(chunk);
      totalLen += chunk.length + 2;
      processedPages += 1;
    }

    return {
      text: parts.join('\n\n').trim(),
      rawCharsCount,
      numPages,
      usedStartPage: safeStart,
      usedEndPage: Math.min(safeEnd, safeStart + Math.max(0, processedPages - 1)),
      processedPages,
    };
  });
}

async function renderPageOntoCanvas(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  maxDim: number,
): Promise<HTMLCanvasElement> {
  const page = await pdfDoc.getPage(pageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
    const scale = Math.min(2.4, Math.max(0.5, maxDim / longestSide));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(
        translateBilingual(
          'לא ניתן ליצור משטח ציור לעיבוד עמוד ה-PDF',
          'Unable to create drawing canvas for PDF page rendering',
        ),
      );
    }

    // Solid white background so transparent PDFs convert cleanly for vision & ink tracing
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    return canvas;
  } finally {
    page.cleanup();
  }
}

export async function renderPdfPageToImage(
  file: File,
  pageNumber = 1,
  opts?: {
    maxDim?: number;
    mimeType?: 'image/png' | 'image/jpeg';
    quality?: number;
  },
): Promise<{
  dataUrl: string;
  numPages: number;
  pageNumber: number;
  width: number;
  height: number;
}> {
  const maxDim = opts?.maxDim ?? 1600;
  const mimeType = opts?.mimeType ?? 'image/png';
  const quality = opts?.quality ?? 0.9;

  return withPdfDocument(file, async (pdfDoc) => {
    let canvas: HTMLCanvasElement | null = null;
    try {
      const numPages = pdfDoc.numPages;
      const safePage = Math.max(1, Math.min(numPages, Math.floor(pageNumber)));
      canvas = await renderPageOntoCanvas(pdfDoc, safePage, maxDim);
      const dataUrl =
        mimeType === 'image/jpeg'
          ? canvas.toDataURL('image/jpeg', quality)
          : canvas.toDataURL('image/png');
      return {
        dataUrl,
        numPages,
        pageNumber: safePage,
        width: canvas.width,
        height: canvas.height,
      };
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  });
}

export interface SinglePdfPagePayload {
  numPages: number;
  pageNumber: number;
  pageText: string;
  imageDataUrl: string;
  width: number;
  height: number;
}

/**
 * Extracts BOTH layout-preserved text AND a crisp visual snapshot of a single PDF page.
 * Sending both lets the AI see diagrams, tables, graphs, and line breaks faithfully.
 */
export async function renderSinglePdfPageSnapshot(
  file: File,
  pageNumber = 1,
  maxDim = 1500,
): Promise<SinglePdfPagePayload> {
  return withPdfDocument(file, async (pdfDoc) => {
    let canvas: HTMLCanvasElement | null = null;
    try {
      const numPages = pdfDoc.numPages;
      const safePage = Math.max(1, Math.min(numPages, Math.floor(pageNumber)));
      // Run sequentially: pdfDoc.getPage(safePage) returns the same PDFPageProxy instance,
      // so calling extractPageText + renderPageOntoCanvas concurrently caused page.cleanup()
      // to abort page.render() mid-flight.
      const pageText = await extractPageText(pdfDoc, safePage).catch(() => '');
      let imageDataUrl = '';
      let width = 0;
      let height = 0;
      try {
        canvas = await renderPageOntoCanvas(pdfDoc, safePage, maxDim);
        imageDataUrl = canvas.toDataURL('image/jpeg', 0.86);
        width = canvas.width;
        height = canvas.height;
      } catch (renderErr) {
        // If text was extracted cleanly, continue without visual snapshot instead of failing the upload
        if (!pageText.trim()) {
          throw renderErr;
        }
      }
      return {
        numPages,
        pageNumber: safePage,
        pageText: pageText.trim(),
        imageDataUrl,
        width,
        height,
      };
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  });
}

/**
 * Opens a PDF ONCE and sequentially extracts text + visual snapshot for a range of pages,
 * calling `onPageReady` after each page and honoring `signal` for instant cancellation.
 */
export async function renderPdfPageBatchSnapshots(
  file: File,
  startPage: number,
  endPage: number,
  opts?: {
    maxDim?: number;
    signal?: AbortSignal;
    onPageReady?: (payload: SinglePdfPagePayload) => Promise<boolean | void> | boolean | void;
  },
): Promise<{ numPages: number; processedCount: number; aborted: boolean }> {
  const maxDim = opts?.maxDim ?? 1500;
  return withPdfDocument(file, async (pdfDoc) => {
    const numPages = pdfDoc.numPages;
    const safeStart = Math.max(1, Math.min(numPages, Math.floor(startPage)));
    const safeEnd = Math.max(safeStart, Math.min(numPages, Math.floor(endPage)));
    let processedCount = 0;
    let aborted = false;

    for (let p = safeStart; p <= safeEnd; p += 1) {
      if (opts?.signal?.aborted) {
        aborted = true;
        break;
      }
      const pageText = await extractPageText(pdfDoc, p).catch(() => '');
      let canvas: HTMLCanvasElement | null = null;
      let imageDataUrl = '';
      let width = 0;
      let height = 0;
      try {
        canvas = await renderPageOntoCanvas(pdfDoc, p, maxDim);
        imageDataUrl = canvas.toDataURL('image/jpeg', 0.86);
        width = canvas.width;
        height = canvas.height;
      } catch (renderErr) {
        if (!pageText.trim()) {
          throw renderErr;
        }
      } finally {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      }

      if (opts?.signal?.aborted) {
        aborted = true;
        break;
      }

      const payload: SinglePdfPagePayload = {
        numPages,
        pageNumber: p,
        pageText: pageText.trim(),
        imageDataUrl,
        width,
        height,
      };
      const shouldContinue = await opts?.onPageReady?.(payload);
      processedCount += 1;
      if (shouldContinue === false || opts?.signal?.aborted) {
        aborted = Boolean(opts?.signal?.aborted);
        break;
      }
    }

    return { numPages, processedCount, aborted };
  });
}

export async function preparePdfForAiConversion(
  file: File,
  opts?: {
    startPage?: number;
    endPage?: number;
    maxChars?: number;
  },
): Promise<{
  numPages: number;
  usedStartPage: number;
  usedEndPage: number;
  mode: 'text' | 'image';
  documentText: string;
  imageBase64?: string;
}> {
  const extracted = await extractPdfTextRange(
    file,
    opts?.startPage ?? 1,
    opts?.endPage,
    opts?.maxChars ?? 16000,
  );

  // If the selected range has selectable text, send lightweight clean text (supports 100MB+ PDFs instantaneously)
  if (extracted.rawCharsCount >= 120) {
    return {
      numPages: extracted.numPages,
      usedStartPage: extracted.usedStartPage,
      usedEndPage: extracted.usedEndPage,
      mode: 'text',
      documentText: extracted.text,
    };
  }

  // Scanned / image-only PDF: render up to 2 pages in range to a compact JPEG sheet for Gemini Vision
  return withPdfDocument(file, async (pdfDoc) => {
    const renderedCanvases: HTMLCanvasElement[] = [];
    let stitchedCanvas: HTMLCanvasElement | null = null;
    try {
      const firstPage = extracted.usedStartPage;
      const secondPage = extracted.usedEndPage > firstPage ? firstPage + 1 : null;
      const c1 = await renderPageOntoCanvas(pdfDoc, firstPage, secondPage ? 1200 : 1500);
      renderedCanvases.push(c1);

      let dataUrl = '';
      if (secondPage) {
        const c2 = await renderPageOntoCanvas(pdfDoc, secondPage, 1200);
        renderedCanvases.push(c2);
        stitchedCanvas = document.createElement('canvas');
        stitchedCanvas.width = Math.max(c1.width, c2.width);
        stitchedCanvas.height = c1.height + c2.height + 16;
        const sCtx = stitchedCanvas.getContext('2d');
        if (sCtx) {
          sCtx.fillStyle = '#FFFFFF';
          sCtx.fillRect(0, 0, stitchedCanvas.width, stitchedCanvas.height);
          sCtx.drawImage(c1, 0, 0);
          sCtx.drawImage(c2, 0, c1.height + 16);
          dataUrl = stitchedCanvas.toDataURL('image/jpeg', 0.84);
        }
      }

      if (!dataUrl) {
        dataUrl = c1.toDataURL('image/jpeg', 0.86);
      }

      const pageNote = secondPage
        ? translateBilingual(`עמודים ${firstPage}–${secondPage}`, `pages ${firstPage}–${secondPage}`)
        : translateBilingual(`עמוד ${firstPage}`, `page ${firstPage}`);
      return {
        numPages: extracted.numPages,
        usedStartPage: firstPage,
        usedEndPage: secondPage ?? firstPage,
        mode: 'image' as const,
        documentText:
          extracted.text.length > 20
            ? `${extracted.text}\n\n${translateBilingual(
                `(המסמך מכיל סריקה חזותית ב-${pageNote} מתוך ${extracted.numPages})`,
                `(This document contains a scanned image on ${pageNote} of ${extracted.numPages})`,
              )}`
            : translateBilingual(
                `נא לחלץ במדויק את הכותרת, הטקסט המלא, הנוסחאות והסבר התרשים מתוך הקובץ הסרוק "${file.name}" (${pageNote} מתוך ${extracted.numPages}).`,
                `Accurately extract the title, full text, formulas, and diagram explanation from the scanned file "${file.name}" (${pageNote} of ${extracted.numPages}).`,
              ),
        imageBase64: dataUrl,
      };
    } finally {
      for (const c of renderedCanvases) {
        c.width = 0;
        c.height = 0;
      }
      if (stitchedCanvas) {
        stitchedCanvas.width = 0;
        stitchedCanvas.height = 0;
      }
    }
  });
}

export interface PdfRenderedPageBackground {
  pageNumber: number;
  dataUrl: string;
  extractedText: string;
  width: number;
  height: number;
}

/**
 * Renders PDF slides/worksheets into crisp JPEG page backgrounds (with extracted text)
 * so students can write, highlight, and lasso-ask AI directly on top of them in the notebook.
 */
export async function renderPdfPageRangeAsBackgrounds(
  file: File,
  opts?: {
    startPage?: number;
    endPage?: number;
    maxPages?: number;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<{
  pages: PdfRenderedPageBackground[];
  totalPdfPages: number;
  usedStartPage: number;
  usedEndPage: number;
  truncated: boolean;
}> {
  if (file.size > MAX_HEAVY_PDF_BYTES) {
    throw new Error(
      translateBilingual(
        'קובץ ה-PDF גדול מדי (מעל 100MB). נא לבחור קובץ קטן יותר.',
        'PDF file is too large (over 100MB). Please choose a smaller file.',
      ),
    );
  }

  return withPdfDocument(file, async (pdfDoc) => {
    const totalPdfPages = pdfDoc.numPages;
    const maxPages = Math.max(1, opts?.maxPages ?? 25);
    const safeStart = Math.max(1, Math.min(totalPdfPages, Math.floor(opts?.startPage ?? 1)));
    const requestedEnd = opts?.endPage
      ? Math.max(safeStart, Math.min(totalPdfPages, Math.floor(opts.endPage)))
      : totalPdfPages;
    const safeEnd = Math.min(requestedEnd, safeStart + maxPages - 1);
    const count = Math.max(1, safeEnd - safeStart + 1);
    const rendered: PdfRenderedPageBackground[] = [];

    for (let pageNum = safeStart; pageNum <= safeEnd; pageNum += 1) {
      opts?.onProgress?.(pageNum - safeStart + 1, count);
      const page = await pdfDoc.getPage(pageNum);
      const canvas = document.createElement('canvas');
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = 1080;
        const scale = Math.min(2.0, Math.max(1.0, targetWidth / Math.max(1, baseViewport.width)));
        const viewport = page.getViewport({ scale });

        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D context unavailable');
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const extractedText = await extractPageText(pdfDoc, pageNum).catch(() => '');

        rendered.push({
          pageNumber: pageNum,
          dataUrl,
          extractedText: extractedText.slice(0, 3200),
          width: canvas.width,
          height: canvas.height,
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    }

    return {
      pages: rendered,
      totalPdfPages,
      usedStartPage: safeStart,
      usedEndPage: safeEnd,
      truncated: safeEnd < totalPdfPages || safeStart > 1,
    };
  });
}

/**
 * Renders PDF slides/worksheets into crisp JPEG page backgrounds (with extracted text)
 * so students can write, highlight, and lasso-ask AI directly on top of them in the notebook.
 */
export async function renderPdfPagesAsBackgrounds(
  file: File,
  maxPages = 20,
  onProgress?: (current: number, total: number) => void,
): Promise<{
  pages: PdfRenderedPageBackground[];
  totalPdfPages: number;
  truncated: boolean;
}> {
  const res = await renderPdfPageRangeAsBackgrounds(file, {
    startPage: 1,
    maxPages,
    onProgress,
  });
  return {
    pages: res.pages,
    totalPdfPages: res.totalPdfPages,
    truncated: res.totalPdfPages > res.pages.length,
  };
}

export { isDocxFile, extractDocxText } from './docxExtractor';

/**
 * Downscales large mobile/camera image uploads to a crisp JPEG data URL (max 1600px)
 * so Vision AI providers never reject the upload for exceeding payload limits.
 */
export async function downscaleImageFileToDataUrl(
  file: File,
  maxDim = 1600,
  quality = 0.85,
): Promise<string> {
  // Snapshot file bytes into JS memory immediately so iOS/iPadOS security-scoped handles never expire
  const ab = await file.arrayBuffer();
  const safeMime = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg';
  const memBlob = new Blob([ab], { type: safeMime });

  if (typeof document !== 'undefined' && typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(memBlob);
      try {
        const w = Math.max(1, bmp.width);
        const h = Math.max(1, bmp.height);
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
          const out = canvas.toDataURL('image/jpeg', quality);
          canvas.width = 0;
          canvas.height = 0;
          return out;
        }
      } finally {
        bmp.close?.();
      }
    } catch {
      // Fall through to FileReader + HTMLImageElement
    }
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image file'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(memBlob);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  if (rawDataUrl.length < 600_000 && /^data:image\/(jpeg|png|webp);/i.test(rawDataUrl)) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const longest = Math.max(w, h, 1);
        const scale = longest > maxDim ? maxDim / longest : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        canvas.width = 0;
        canvas.height = 0;
        resolve(compressed);
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

