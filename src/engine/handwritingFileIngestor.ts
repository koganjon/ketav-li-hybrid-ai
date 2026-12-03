import {
  learn2DCompositeFormulaSample,
  learnFromScannedPage,
  learnWordOrLineSample,
  type HandwritingDNAStore,
} from './handwritingDNA';
import {
  diffLearnedCharacters,
  loadHandwritingMissingQueue,
  pruneLearnedFromMissingQueue,
  type LearnedDiffSummary,
} from './handwritingGapAnalyzer';
export { diffLearnedCharacters, type LearnedDiffSummary };
import { scanCalibrationSheetDataUrl } from './calibrationSheetEngine';
import { extractInkClustersFromImage, extractInkFromRegion } from './imageTracing';
import { has2DMathStructure } from './mathAST';
import {
  isPdfFile,
  MAX_HEAVY_PDF_BYTES,
  MAX_IMAGE_FILE_BYTES,
  renderPdfPageRangeAsBackgrounds,
} from './pdfProcessor';
import { fetchServerAiQuotaStatus, runServerScanHandwriting } from './apiClient';
import { getActiveDirectCredentials, runDirectScanHandwriting } from './userAiProviders';
import { runFirebaseHybridInference } from './firebaseHybridAi';
import {
  buildHandwritingDnaPromptContext,
  renderHandwritingDnaSpecimenSheet,
} from './handwritingInkBridge';
import { translateBilingual } from '../i18n/LanguageContext';

export interface ScannedRegionItem {
  id: string;
  text: string;
  kind: 'text' | 'number' | 'formula';
  box_2d: [number, number, number, number];
}

export interface HandwritingFileIngestReport extends LearnedDiffSummary {
  fileName: string;
  pagesProcessed: number;
  totalPdfPages: number;
  detectedCalibrationSheet: boolean;
  detectedRegionsCount: number;
  detectedRegions: ScannedRegionItem[];
  detectedTranscript: string;
  previewImageUrl: string;
  nextStore: HandwritingDNAStore;
  summaryNote: string;
}

export interface IngestHandwritingFileOptions {
  file: File;
  dnaStore: HandwritingDNAStore;
  lang: 'he' | 'en';
  transcriptHint?: string;
  maxPdfPages?: number;
  preNormalizedImageUrl?: string;
  onProgress?: (status: { currentPage: number; totalPages: number; label: string }) => void;
}

const MAX_IPAD_PHOTO_BYTES = 35 * 1024 * 1024; // 35MB for raw iPad camera HEIC/PNG photos

/**
 * Inspects binary magic bytes to detect true MIME type even when iPadOS Files / WhatsApp / Drive
 * reports `file.type === ""` or `application/octet-stream`.
 */
export function sniffFileMimeFromMagicBytes(bytes: Uint8Array, fallbackMime = '', fileName = ''): string {
  if (bytes.length >= 5) {
    if (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    ) {
      return 'application/pdf';
    }
  }
  if (bytes.length >= 8) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return 'image/gif';
    }
  }
  if (bytes.length >= 12) {
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
      if (brand === 'avif' || brand === 'avis') return 'image/avif';
      if (
        brand === 'heic' ||
        brand === 'heix' ||
        brand === 'hevc' ||
        brand === 'hevx' ||
        brand === 'mif1' ||
        brand === 'msf1'
      ) {
        return 'image/heic';
      }
    }
  }

  const cleanFallback = fallbackMime.trim().toLowerCase();
  if (cleanFallback && cleanFallback !== 'application/octet-stream') {
    return cleanFallback;
  }
  if (/\.pdf$/i.test(fileName)) return 'application/pdf';
  if (/\.png$/i.test(fileName)) return 'image/png';
  if (/\.webp$/i.test(fileName)) return 'image/webp';
  if (/\.(heic|heif)$/i.test(fileName)) return 'image/heic';
  return 'image/jpeg';
}

/**
 * Synchronously starts reading a browser `File` into JS RAM (`ArrayBuffer`) BEFORE React state updates
 * or `input.value = ''` can invalidate iPadOS Safari's security-scoped file handle.
 */
export async function snapshotUploadFileToMemory(file: File): Promise<File> {
  const ab = await file.arrayBuffer();
  const header = new Uint8Array(ab, 0, Math.min(32, ab.byteLength));
  const trueMime = sniffFileMimeFromMagicBytes(header, file.type, file.name);
  return new File([ab], file.name || 'handwriting_upload', {
    type: trueMime,
    lastModified: file.lastModified || Date.now(),
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(
        new Error(
          translateBilingual(
            'לא ניתן לקרוא את הקובץ מהמכשיר.',
            'Could not read the file from your device.',
          ),
        ),
      );
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid file data'));
      }
    };
    reader.readAsDataURL(blob);
  });
}

function renderDrawableToJpegDataUrl(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxDim: number,
): string | null {
  const natW = Math.max(1, srcWidth);
  const natH = Math.max(1, srcHeight);
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const outW = Math.max(1, Math.round(natW * scale));
  const outH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(source, 0, 0, outW, outH);
  const out = canvas.toDataURL('image/jpeg', 0.9);
  canvas.width = 0;
  canvas.height = 0;
  return out;
}

/**
 * Converts any iPadOS / mobile / desktop camera or gallery image into a crisp, universally
 * supported `data:image/jpeg;base64,...` capped at `maxDim` (1600px).
 */
export async function normalizeImageFileForIpad(file: File, maxDim = 1600): Promise<string> {
  const memFile = await snapshotUploadFileToMemory(file);
  if (memFile.size === 0) {
    throw new Error(
      translateBilingual(
        'הקובץ שנבחר ריק (ייתכן שהוא עדיין בענן iCloud). הורידו אותו למכשיר ונסו שוב.',
        'The selected file is empty (it may still be in iCloud). Download it to your device and try again.',
      ),
    );
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return await readBlobAsDataUrl(memFile);
  }

  // Stage 1: createImageBitmap (handles EXIF orientation & wide formats natively in Safari/Chrome)
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(memFile);
      try {
        const jpeg = renderDrawableToJpegDataUrl(bmp, bmp.width, bmp.height, maxDim);
        if (jpeg) return jpeg;
      } finally {
        bmp.close?.();
      }
    } catch {
      // Continue to Stage 2
    }
  }

  // Stage 2: Decode via Data URL + HTMLImageElement (immune to blob URL revocation timing in WKWebView)
  const rawDataUrl = await readBlobAsDataUrl(memFile);
  try {
    const imgFromDataUrl = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('DataURL image decode failed'));
      el.src = rawDataUrl;
    });
    const jpeg = renderDrawableToJpegDataUrl(
      imgFromDataUrl,
      imgFromDataUrl.naturalWidth || imgFromDataUrl.width,
      imgFromDataUrl.naturalHeight || imgFromDataUrl.height,
      maxDim,
    );
    if (jpeg) return jpeg;
  } catch {
    // Continue to Stage 3
  }

  // Stage 3: Decode via Object URL + HTMLImageElement (properly awaited before revoking!)
  const objectUrl = URL.createObjectURL(memFile);
  try {
    const imgFromObjUrl = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ObjectURL image decode failed'));
      el.src = objectUrl;
    });
    const jpeg = renderDrawableToJpegDataUrl(
      imgFromObjUrl,
      imgFromObjUrl.naturalWidth || imgFromObjUrl.width,
      imgFromObjUrl.naturalHeight || imgFromObjUrl.height,
      maxDim,
    );
    if (jpeg) return jpeg;
  } catch {
    if (memFile.type === 'image/heic' || /\.(heic|heif)$/i.test(memFile.name)) {
      throw new Error(
        translateBilingual(
          'קובץ HEIC זה לא ניתן לפענוח בדפדפן הנוכחי. באייפד בחרו מתוך "ספריית התמונות", או המירו ל-JPG / PNG / PDF.',
          'This HEIC file cannot be decoded in this browser. On iPad choose from Photo Library, or save as JPG / PNG / PDF.',
        ),
      );
    }
    throw new Error(
      translateBilingual(
        'קובץ התמונה שנבחר אינו בפורמט נתמך. נסו לבחור תמונת JPG / PNG או קובץ PDF.',
        'The selected image format is not supported. Please choose a JPG / PNG photo or a PDF file.',
      ),
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  return rawDataUrl;
}

function parseDataUrlBase64(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  const rawMime = (m[1] || 'image/jpeg').toLowerCase();
  const safeMime =
    rawMime === 'image/png' || rawMime === 'image/webp' || rawMime === 'image/jpeg'
      ? rawMime
      : 'image/jpeg';
  return { mimeType: safeMime, base64: m[2] };
}

function extractFirstJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  if (!cleaned) return null;
  try {
    const direct = JSON.parse(cleaned) as Record<string, unknown>;
    if (direct && typeof direct === 'object') return direct;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
        if (sliced && typeof sliced === 'object') return sliced;
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function runFirebaseVisionHandwritingScan(
  dataUrl: string,
  fileName: string,
  lang: 'he' | 'en',
  dnaStore?: HandwritingDNAStore,
): Promise<Record<string, unknown> | null> {
  const parsedPage = parseDataUrlBase64(dataUrl);
  if (!parsedPage) return null;
  try {
    const parsedImages: Array<{ mimeType: string; base64: string }> = [parsedPage];

    // Feed the user's personal Handwriting Brain (DNA context + Visual Specimen Sheet + Missing Queue)
    let dnaContextBlock = '';
    if (dnaStore) {
      const specimenUrl = renderHandwritingDnaSpecimenSheet(dnaStore);
      const parsedSpecimen = specimenUrl ? parseDataUrlBase64(specimenUrl) : null;
      if (parsedSpecimen) {
        parsedImages.push(parsedSpecimen);
      }
      const ctx = buildHandwritingDnaPromptContext({
        dnaStore,
        lang,
        hasSpecimenImage: Boolean(parsedSpecimen),
      });
      if (ctx) {
        dnaContextBlock += `\n\n--- USER PERSONAL HANDWRITING DNA BRAIN ---\n${ctx}\n`;
      }
      if (parsedSpecimen) {
        dnaContextBlock +=
          '\nIMAGE 1 is the new handwritten page to transcribe. IMAGE 2 is the user\'s personal Handwriting DNA Specimen Sheet showing how this exact student writes their letters, digits, and formulas — use IMAGE 2 to disambiguate personal letterforms!\n';
      }
    }

    const missingQueue = loadHandwritingMissingQueue();
    if (missingQueue.length > 0) {
      dnaContextBlock += `\nPRIORITY MISSING CHARACTERS TO WATCH FOR: ${missingQueue.slice(0, 20).join(' ')}\n`;
    }

    const prompt = [
      'You are an expert OCR and handwriting analysis engine for Hebrew, English, digits, and math formulas.',
      `Inspect IMAGE 1 ("${fileName}") and extract every handwritten word, short phrase, or math formula.`,
      dnaContextBlock,
      'Return ONLY valid JSON with this exact shape:',
      '{',
      '  "detectedRegions": [',
      '    { "text": "exact word or short formula", "kind": "text" | "number" | "formula", "box_2d": [ymin, xmin, ymax, xmax] }',
      '  ],',
      '  "detectedChars": ["unique", "non-space", "characters", "seen"],',
      '  "styleLabel": "short handwriting style description",',
      '  "summary": "short 1-sentence summary"',
      '}',
      'Coordinates box_2d must be integers in 0..1000 normalized to IMAGE 1.',
      lang === 'he'
        ? 'Preserve Hebrew letters accurately (including final letters ך ם ן ף ץ), English letters, digits, and math symbols.'
        : 'Preserve English letters, Hebrew letters if present, digits, and math symbols accurately.',
    ].join('\n');

    const res = await runFirebaseHybridInference({
      systemPrompt:
        'You are a personalized handwriting recognition brain for Hebrew, English, digits, and math formulas. Use the user\'s Handwriting DNA specimen and memory hints when provided. Respond ONLY with strict valid JSON.',
      userPrompt: prompt,
      parsedImages,
      expectJson: true,
      maxTokens: 2048,
    });
    return extractFirstJsonObject(res.text || '');
  } catch (err) {
    console.warn('[Ketav-Li Handwriting Vision] Firebase Vision scan error:', err);
    return null;
  }
}

export async function runPageVisionOcr(
  dataUrl: string,
  fileName: string,
  lang: 'he' | 'en',
  dnaStore?: HandwritingDNAStore,
): Promise<Record<string, unknown> | null> {
  const directCreds = getActiveDirectCredentials();
  if (directCreds) {
    try {
      const directRes = (await runDirectScanHandwriting({
        creds: directCreds,
        fileBase64: dataUrl,
        fileName,
        lang,
      })) as Record<string, unknown>;
      if (directRes) return directRes;
    } catch {
      // Fall through to Firebase Hybrid AI Vision
    }
  }

  // Firebase Hybrid AI Vision powered by the user's personal Handwriting DNA Brain
  const firebaseRes = await runFirebaseVisionHandwritingScan(dataUrl, fileName, lang, dnaStore);
  if (firebaseRes) {
    return firebaseRes;
  }

  try {
    const quota = await fetchServerAiQuotaStatus();
    if (
      quota.serverEnabled &&
      quota.hasApiKey &&
      !quota.globalCapReached &&
      quota.remaining > 0
    ) {
      return await runServerScanHandwriting({
        fileBase64: dataUrl,
        fileName,
        lang,
      });
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Smart Multi-Page Handwriting File Ingestor:
 * Accepts an Image or Multi-Page PDF, automatically detects Smart Calibration Sheets,
 * extracts Hebrew, English, Digits, and 2D Math Formulas per page, protects existing
 * high-confidence letters, and prunes learned characters from the global Missing Queue.
 */
export async function ingestHandwritingFile(
  opts: IngestHandwritingFileOptions,
): Promise<HandwritingFileIngestReport> {
  const {
    file,
    dnaStore,
    lang,
    transcriptHint = '',
    maxPdfPages = 5,
    preNormalizedImageUrl,
    onProgress,
  } = opts;
  const memFile = await snapshotUploadFileToMemory(file);
  const pdf = isPdfFile(memFile) || memFile.type === 'application/pdf';
  const maxBytes = pdf ? MAX_HEAVY_PDF_BYTES : Math.max(MAX_IMAGE_FILE_BYTES, MAX_IPAD_PHOTO_BYTES);
  if (memFile.size > maxBytes) {
    throw new Error(
      pdf
        ? translateBilingual(
            'קובץ ה-PDF גדול מדי (מעל 100MB).',
            'PDF file is too large (over 100MB).',
          )
        : translateBilingual(
            'התמונה גדולה מדי (מעל 35MB).',
            'Image file is too large (over 35MB).',
          ),
    );
  }

  const pageEntries: Array<{ dataUrl: string; pageNumber: number; embeddedText: string }> = [];
  let totalPdfPages = 1;

  if (pdf) {
    onProgress?.({
      currentPage: 1,
      totalPages: maxPdfPages,
      label: translateBilingual('מכין עמודי PDF ללמידה...', 'Rendering PDF pages for learning...'),
    });
    const rendered = await renderPdfPageRangeAsBackgrounds(memFile, {
      startPage: 1,
      maxPages: maxPdfPages,
      onProgress: (cur, tot) => {
        onProgress?.({
          currentPage: cur,
          totalPages: tot,
          label: translateBilingual(
            `מעבד עמוד ${cur} מתוך ${tot}...`,
            `Rendering page ${cur} of ${tot}...`,
          ),
        });
      },
    });
    totalPdfPages = rendered.totalPdfPages;
    for (const p of rendered.pages) {
      pageEntries.push({
        dataUrl: p.dataUrl,
        pageNumber: p.pageNumber,
        embeddedText: p.extractedText || '',
      });
    }
  } else {
    onProgress?.({
      currentPage: 1,
      totalPages: 1,
      label: translateBilingual('קורא ומכין תמונת כתב יד...', 'Preparing handwriting photo...'),
    });
    const dataUrl = preNormalizedImageUrl || (await normalizeImageFileForIpad(memFile));
    pageEntries.push({ dataUrl, pageNumber: 1, embeddedText: '' });
  }

  let workingStore = dnaStore;
  let detectedCalibrationSheet = false;
  let detectedRegionsCount = 0;
  let firstPageRegions: ScannedRegionItem[] = [];
  const collectedLines: string[] = [];

  for (let i = 0; i < pageEntries.length; i += 1) {
    const page = pageEntries[i];
    onProgress?.({
      currentPage: i + 1,
      totalPages: pageEntries.length,
      label: translateBilingual(
        `לומד כתב יד מעמוד ${page.pageNumber} מתוך ${pageEntries.length}...`,
        `Learning handwriting from page ${page.pageNumber} of ${pageEntries.length}...`,
      ),
    });

    // 1. Offline Smart Fiducial Calibration Sheet check first (instant, 100% accurate)
    try {
      const calScan = await scanCalibrationSheetDataUrl(page.dataUrl, workingStore);
      if (
        calScan &&
        calScan.detectedFiducials &&
        (calScan.learnedGlyphChars.length >= 4 || calScan.learnedFormulas.length >= 1)
      ) {
        workingStore = calScan.updatedStore;
        detectedCalibrationSheet = true;
        detectedRegionsCount += calScan.learnedGlyphChars.length + calScan.learnedFormulas.length;
        continue;
      }
    } catch {
      // Fall through to standard page extraction
    }

    // 2. Try Vision OCR for line-by-line region extraction (Hebrew, English, Digits, 2D Formulas)
    const aiData = await runPageVisionOcr(
      page.dataUrl,
      `${memFile.name}#p${page.pageNumber}`,
      lang,
      workingStore,
    );

    const apiRegions: ScannedRegionItem[] = Array.isArray(aiData?.detectedRegions)
      ? (aiData.detectedRegions as Array<Partial<ScannedRegionItem>>)
          .map((r, idx) => ({
            id: `reg-p${page.pageNumber}-${idx}-${Date.now()}`,
            text: String(r.text || '').trim(),
            kind: (r.kind === 'number' || r.kind === 'formula' ? r.kind : 'text') as
              | 'text'
              | 'number'
              | 'formula',
            box_2d:
              Array.isArray(r.box_2d) && r.box_2d.length === 4
                ? ([
                    Number(r.box_2d[0]) || 120 + idx * 120,
                    Number(r.box_2d[1]) || 120,
                    Number(r.box_2d[2]) || 220 + idx * 120,
                    Number(r.box_2d[3]) || 880,
                  ] as [number, number, number, number])
                : ([120 + idx * 120, 120, 220 + idx * 120, 880] as [
                    number,
                    number,
                    number,
                    number,
                  ]),
          }))
          .filter((r) => r.text.length > 0)
      : [];

    if (i === 0) {
      firstPageRegions = apiRegions;
    }
    detectedRegionsCount += apiRegions.length;

    let learnedFromRegions = false;
    if (apiRegions.length > 0) {
      for (const reg of apiRegions) {
        const isRtl = /[\u0590-\u05FF]/.test(reg.text);
        const extracted = await extractInkFromRegion(page.dataUrl, reg.box_2d, isRtl);
        if (extracted.rawStrokes.length === 0) continue;

        if (reg.kind === 'formula' || has2DMathStructure(reg.text)) {
          const estimatedWidth = Math.max(
            120,
            Math.round(
              extracted.clusters.reduce((acc, c) => acc + c.boxWidth, 0) ||
                extracted.canvasHeight * 2.2,
            ),
          );
          workingStore = learn2DCompositeFormulaSample(
            workingStore,
            reg.text,
            extracted.rawStrokes,
            estimatedWidth,
            extracted.canvasHeight,
          );
          learnedFromRegions = true;
        } else {
          workingStore = learnWordOrLineSample(
            workingStore,
            reg.text,
            extracted.rawStrokes,
            extracted.canvasHeight,
          );
          learnedFromRegions = true;
        }
      }
    }

    // 3. Fallback / Supplemental cluster-level scan using transcriptHint or PDF text
    const fallbackText = `${transcriptHint} ${page.embeddedText} ${apiRegions.map((r) => r.text).join(' ')}`.trim();
    const detectedCharsFromAi = Array.isArray(aiData?.detectedChars)
      ? (aiData.detectedChars as string[]).filter((c) => typeof c === 'string' && c.trim().length > 0)
      : [];
    const fallbackChars = Array.from(
      new Set([
        ...detectedCharsFromAi,
        ...Array.from(fallbackText.replace(/\s+/g, '')),
      ]),
    );

    if (!learnedFromRegions && fallbackChars.length > 0) {
      const clusters = await extractInkClustersFromImage(
        page.dataUrl,
        fallbackChars.length,
        /[\u0590-\u05FF]/.test(fallbackChars.join('')),
      );
      const paired = fallbackChars
        .map((ch, idx) => ({ char: ch, cluster: clusters[idx] }))
        .filter((item) => Boolean(item.cluster));

      if (paired.length > 0) {
        workingStore = learnFromScannedPage(
          workingStore,
          paired.map((p) => p.char),
          {
            slantDeg: typeof aiData?.slantDeg === 'number' ? aiData.slantDeg : undefined,
            strokeWeight: typeof aiData?.strokeWeight === 'number' ? aiData.strokeWeight : undefined,
            widthScale: typeof aiData?.widthScale === 'number' ? aiData.widthScale : undefined,
          },
          fallbackText.split(/\s+/).filter(Boolean),
          [],
          {
            overwriteProtected: false,
            confirmedPairs: paired,
          },
        );
      }
    }
    if (apiRegions.length > 0) {
      for (const r of apiRegions) {
        if (r.text) collectedLines.push(r.text);
      }
    }
  }

  // Prune any newly learned characters from the global Missing Queue
  pruneLearnedFromMissingQueue(workingStore);

  const diff = diffLearnedCharacters(dnaStore, workingStore);
  const detectedTranscript = collectedLines.join(' · ').slice(0, 260);
  const summaryNote = detectedCalibrationSheet
    ? translateBilingual(
        `דף כיול חכם נסרק! נוספו ${diff.totalAddedChars} תווים ו-${diff.addedFormulas.length} נוסחאות.`,
        `Smart Calibration Sheet scanned! Added ${diff.totalAddedChars} chars & ${diff.addedFormulas.length} formulas.`,
      )
    : diff.totalAddedChars > 0 || diff.addedFormulas.length > 0 || diff.reinforcedChars.length > 0
      ? translateBilingual(
          `נלמדו אוטומטית ${diff.totalAddedChars} תווים חדשים, חוזקו ${diff.reinforcedChars.length} תווים ונוספו ${diff.addedFormulas.length} נוסחאות! אפשר גם לסמן בעט כל מילה בדף למטה.`,
          `Automatically learned ${diff.totalAddedChars} new chars, reinforced ${diff.reinforcedChars.length} chars, and added ${diff.addedFormulas.length} formulas! You can also crop any word below.`,
        )
      : translateBilingual(
          `הדף נטען בהצלחה! סמנו עם ה-Apple Pencil או האצבע מלבן סביב כל אות/מילה בדף למטה, או הקלידו שורה קצרה ממה שכתוב בדף.`,
          `Page loaded! Drag a box with Apple Pencil or finger around any word on the page below, or type a short line written on the page.`,
        );

  return {
    ...diff,
    fileName: memFile.name,
    pagesProcessed: pageEntries.length,
    totalPdfPages,
    detectedCalibrationSheet,
    detectedRegionsCount,
    detectedRegions: firstPageRegions,
    detectedTranscript,
    previewImageUrl: pageEntries[0]?.dataUrl || '',
    nextStore: workingStore,
    summaryNote,
  };
}
