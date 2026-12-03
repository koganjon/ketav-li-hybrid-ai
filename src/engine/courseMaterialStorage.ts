import { idbDelete, idbGet, idbSet } from './indexedDbStorage';
import {
  isPdfFile,
  renderPdfPageRangeAsBackgrounds,
  renderSinglePdfPageSnapshot,
  type PdfRenderedPageBackground,
  type SinglePdfPagePayload,
} from './pdfProcessor';

const MATERIAL_ASSET_KEY_PREFIX = 'ketavli_material_asset_v1:';

interface StoredMaterialRecord {
  id: string;
  fileName: string;
  mimeType: string;
  bytes?: Uint8Array;
  dataUrl?: string;
  savedAt: number;
}

const memorySlideCache = new Map<string, SinglePdfPagePayload>();
const MAX_SLIDE_CACHE_ENTRIES = 48;

function setSlideCache(key: string, payload: SinglePdfPagePayload): void {
  if (memorySlideCache.size >= MAX_SLIDE_CACHE_ENTRIES) {
    const oldestKey = memorySlideCache.keys().next().value;
    if (oldestKey) memorySlideCache.delete(oldestKey);
  }
  memorySlideCache.set(key, payload);
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file as data URL'));
    reader.readAsDataURL(file);
  });
}

function dataUrlToUint8Array(dataUrl: string): { bytes: Uint8Array; mimeType: string } | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;
  const header = dataUrl.slice(0, commaIdx);
  const b64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mimeType = mimeMatch?.[1] || 'application/octet-stream';
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { bytes, mimeType };
  } catch {
    return null;
  }
}

export async function saveCourseMaterialFile(materialId: string, file: File): Promise<boolean> {
  if (!materialId) return false;
  try {
    const mimeType =
      file.type || (isPdfFile(file) ? 'application/pdf' : 'application/octet-stream');
    let bytes: Uint8Array | undefined;
    let dataUrl: string | undefined;

    if (mimeType.startsWith('image/')) {
      dataUrl = await fileToDataUrl(file);
    } else {
      const ab = await file.arrayBuffer();
      bytes = new Uint8Array(ab);
    }

    const record: StoredMaterialRecord = {
      id: materialId,
      fileName: file.name || `${materialId}.pdf`,
      mimeType,
      bytes,
      dataUrl,
      savedAt: Date.now(),
    };
    return await idbSet(`${MATERIAL_ASSET_KEY_PREFIX}${materialId}`, record);
  } catch {
    return false;
  }
}

export async function loadCourseMaterialFile(materialId: string): Promise<File | null> {
  if (!materialId) return null;
  const record = await idbGet<StoredMaterialRecord>(`${MATERIAL_ASSET_KEY_PREFIX}${materialId}`);
  if (!record) return null;

  try {
    if (record.bytes && record.bytes.byteLength > 0) {
      const copy = new Uint8Array(record.bytes.byteLength);
      copy.set(record.bytes);
      return new File([copy.buffer], record.fileName, { type: record.mimeType });
    }
    if (record.dataUrl) {
      const decoded = dataUrlToUint8Array(record.dataUrl);
      if (!decoded) return null;
      const copy = new Uint8Array(decoded.bytes.byteLength);
      copy.set(decoded.bytes);
      return new File([copy.buffer], record.fileName, {
        type: record.mimeType || decoded.mimeType,
      });
    }
  } catch {
    return null;
  }
  return null;
}

export async function loadCourseMaterialImageUrl(materialId: string): Promise<string | null> {
  if (!materialId) return null;
  const record = await idbGet<StoredMaterialRecord>(`${MATERIAL_ASSET_KEY_PREFIX}${materialId}`);
  if (!record) return null;
  if (record.dataUrl) return record.dataUrl;
  if (record.bytes && record.mimeType.startsWith('image/')) {
    const copy = new Uint8Array(record.bytes.byteLength);
    copy.set(record.bytes);
    const blob = new Blob([copy.buffer], { type: record.mimeType });
    return await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
      r.onerror = () => resolve('');
      r.readAsDataURL(blob);
    });
  }
  return null;
}

export async function renderMaterialPdfSlide(
  materialId: string,
  pageNumber = 1,
  maxDim = 1360,
): Promise<SinglePdfPagePayload | null> {
  const cacheKey = `${materialId}::p${pageNumber}::d${maxDim}`;
  const cached = memorySlideCache.get(cacheKey);
  if (cached) return cached;

  const file = await loadCourseMaterialFile(materialId);
  if (!file || !isPdfFile(file)) return null;

  try {
    const rendered = await renderSinglePdfPageSnapshot(file, pageNumber, maxDim);
    setSlideCache(cacheKey, rendered);
    return rendered;
  } catch {
    return null;
  }
}

export async function renderMaterialPdfRange(
  materialId: string,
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
} | null> {
  const file = await loadCourseMaterialFile(materialId);
  if (!file || !isPdfFile(file)) return null;
  return renderPdfPageRangeAsBackgrounds(file, opts);
}

export async function deleteCourseMaterialFile(materialId: string): Promise<void> {
  if (!materialId) return;
  for (const key of Array.from(memorySlideCache.keys())) {
    if (key.startsWith(`${materialId}::`)) {
      memorySlideCache.delete(key);
    }
  }
  await idbDelete(`${MATERIAL_ASSET_KEY_PREFIX}${materialId}`);
}
