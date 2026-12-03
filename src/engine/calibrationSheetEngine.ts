import {
  learn2DCompositeFormulaSample,
  learnBoxedGlyphs,
  type HandwritingDNAStore,
  type RawStroke,
} from './handwritingDNA';
import { traceCellBinaryInkToStrokes } from './imageTracing';

export interface CalibrationCellSpec {
  id: string;
  label: string;
  kind: 'glyph' | 'formula2d';
  /** Normalized coordinates inside the fiducial quad `[0..1] x [0..1]` */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface FiducialPoint {
  x: number;
  y: number;
}

export interface FiducialQuad {
  topLeft: FiducialPoint;
  topRight: FiducialPoint;
  bottomRight: FiducialPoint;
  bottomLeft: FiducialPoint;
}

export const CALIBRATION_SHEET_WIDTH = 1240;
export const CALIBRATION_SHEET_HEIGHT = 1754;
/** Fiducial marker centers in canonical sheet coordinates */
export const FIDUCIAL_MARGIN_X = 74;
export const FIDUCIAL_MARGIN_Y = 74;
export const FIDUCIAL_SIZE = 44;

const HEBREW_GRID_CHARS = [
  // Row 0 (9)
  ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'],
  // Row 1 (9)
  ['י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'],
  // Row 2 (9)
  ['ק', 'ר', 'ש', 'ת', 'ך', 'ם', 'ן', 'ף', 'ץ'],
];

const ENGLISH_SEED_ROWS = [
  // 18 Super-Donor chars that unlock all 52 a-z/A-Z + Greek via morphological synthesis
  ['a', 'c', 'e', 'f', 'h', 'i', 'k', 'l', 'n'],
  ['o', 'p', 's', 'u', 'v', 'w', 'x', 'y', 'z'],
];

const DIGITS_AND_OPS_ROWS = [
  ['0', '1', '2', '3', '4', '5', '6', '7', '8'],
  ['9', '+', '-', '=', '/', '(', ')', 'π', 'θ'],
];

const FORMULA_2D_CELLS = ['a/b', 'x^2', '√x'];

/**
 * Builds the deterministic 66-cell calibration grid mapped inside normalized `[0..1] x [0..1]`
 * coordinates anchored to the 4 corner fiducial centers.
 */
export function getCalibrationSheetCells(): CalibrationCellSpec[] {
  const cells: CalibrationCellSpec[] = [];
  const cols = 9;
  const uStart = 0.045;
  const uEnd = 0.955;
  const colSpan = (uEnd - uStart) / cols;
  const padU = 0.006;

  const allGlyphRows = [
    ...HEBREW_GRID_CHARS, // rows 0..2
    ...ENGLISH_SEED_ROWS, // rows 3..4
    ...DIGITS_AND_OPS_ROWS, // rows 5..6
  ];

  // Vertical bands inside [0..1] quad
  const rowStarts = [0.11, 0.205, 0.30, 0.425, 0.52, 0.645, 0.74];
  const rowHeight = 0.078;

  for (let r = 0; r < allGlyphRows.length; r++) {
    const rowChars = allGlyphRows[r];
    const isHebrewRow = r < 3;
    const v0 = rowStarts[r];
    const v1 = v0 + rowHeight;
    for (let c = 0; c < rowChars.length; c++) {
      // Hebrew rows placed RTL visually across columns so right-to-left writing feels natural
      const visualCol = isHebrewRow ? cols - 1 - c : c;
      const u0 = uStart + visualCol * colSpan + padU;
      const u1 = uStart + (visualCol + 1) * colSpan - padU;
      const ch = rowChars[c];
      cells.push({
        id: `glyph-${r}-${c}-${ch}`,
        label: ch,
        kind: 'glyph',
        u0: Number(u0.toFixed(4)),
        v0: Number(v0.toFixed(4)),
        u1: Number(u1.toFixed(4)),
        v1: Number(v1.toFixed(4)),
      });
    }
  }

  // Bottom row: 3 wide 2D formula boxes
  const fV0 = 0.86;
  const fV1 = 0.955;
  const fSpan = (uEnd - uStart) / 3;
  for (let f = 0; f < FORMULA_2D_CELLS.length; f++) {
    const u0 = uStart + f * fSpan + 0.01;
    const u1 = uStart + (f + 1) * fSpan - 0.01;
    cells.push({
      id: `formula-${f}`,
      label: FORMULA_2D_CELLS[f],
      kind: 'formula2d',
      u0: Number(u0.toFixed(4)),
      v0: fV0,
      u1: Number(u1.toFixed(4)),
      v1: fV1,
    });
  }

  return cells;
}

/**
 * Detects the 4 dark corner fiducial squares in an RGBA image buffer (`width * height * 4`).
 * Works offline under mild rotation, scale, camera margin, or perspective skew.
 */
export function detectFiducialQuadFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): FiducialQuad | null {
  if (width < 120 || height < 120 || rgba.length < width * height * 4) return null;

  // Compute adaptive dark threshold
  let lumSum = 0;
  let samples = 0;
  const stride = Math.max(4, Math.floor((width * height) / 4000)) * 4;
  for (let i = 0; i < rgba.length; i += stride) {
    lumSum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    samples++;
  }
  const avgLum = samples > 0 ? lumSum / samples : 220;
  const darkThresh = Math.max(45, Math.min(155, avgLum * 0.52));

  // Search each corner quadrant (outer 28% x 28%) for dense dark fiducial block centroid
  const findCornerCentroid = (xStart: number, xEnd: number, yStart: number, yEnd: number): FiducialPoint | null => {
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(Math.max(1024, Math.ceil((xEnd - xStart) * (yEnd - yStart))));
    let bestScore = -1;
    let bestPt: FiducialPoint | null = null;

    const minArea = Math.max(20, Math.round(width * height * 0.00012));
    const maxArea = Math.round(width * height * 0.025);

    for (let y = yStart; y < yEnd; y += 2) {
      for (let x = xStart; x < xEnd; x += 2) {
        const startIdx = y * width + x;
        if (visited[startIdx]) continue;
        const p4 = startIdx * 4;
        const lum = 0.299 * rgba[p4] + 0.587 * rgba[p4 + 1] + 0.114 * rgba[p4 + 2];
        if (lum >= darkThresh) continue;

        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        visited[startIdx] = 1;

        let sumX = 0;
        let sumY = 0;
        let count = 0;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % width;
          const cy = (cur - cx) / width;
          sumX += cx;
          sumY += cy;
          count++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          const neighbors = [
            [cx + 1, cy],
            [cx - 1, cy],
            [cx, cy + 1],
            [cx, cy - 1],
          ];
          for (const [nx, ny] of neighbors) {
            if (nx < xStart || nx >= xEnd || ny < yStart || ny >= yEnd) continue;
            const nIdx = ny * width + nx;
            if (visited[nIdx]) continue;
            const np4 = nIdx * 4;
            const nLum = 0.299 * rgba[np4] + 0.587 * rgba[np4 + 1] + 0.114 * rgba[np4 + 2];
            if (nLum < darkThresh) {
              visited[nIdx] = 1;
              if (tail < queue.length) queue[tail++] = nIdx;
            }
          }
        }

        if (count < minArea || count > maxArea) continue;
        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const aspect = bw / Math.max(1, bh);
        if (aspect < 0.45 || aspect > 2.2) continue;
        const fillRatio = count / Math.max(1, bw * bh);
        if (fillRatio < 0.48) continue; // Fiducial square is solid filled!

        const score = count * fillRatio;
        if (score > bestScore) {
          bestScore = score;
          bestPt = { x: sumX / count, y: sumY / count };
        }
      }
    }
    return bestPt;
  };

  const qW = Math.floor(width * 0.28);
  const qH = Math.floor(height * 0.28);

  const topLeft = findCornerCentroid(0, qW, 0, qH);
  const topRight = findCornerCentroid(width - qW, width, 0, qH);
  const bottomRight = findCornerCentroid(width - qW, width, height - qH, height);
  const bottomLeft = findCornerCentroid(0, qW, height - qH, height);

  if (!topLeft || !topRight || !bottomRight || !bottomLeft) return null;
  return { topLeft, topRight, bottomRight, bottomLeft };
}

function bilerpQuad(quad: FiducialQuad, u: number, v: number): FiducialPoint {
  const topX = quad.topLeft.x * (1 - u) + quad.topRight.x * u;
  const topY = quad.topLeft.y * (1 - u) + quad.topRight.y * u;
  const botX = quad.bottomLeft.x * (1 - u) + quad.bottomRight.x * u;
  const botY = quad.bottomLeft.y * (1 - u) + quad.bottomRight.y * u;
  return {
    x: topX * (1 - v) + botX * v,
    y: topY * (1 - v) + botY * v,
  };
}

export interface CalibrationScanResult {
  detectedFiducials: boolean;
  learnedGlyphChars: string[];
  learnedFormulas: string[];
  updatedStore: HandwritingDNAStore;
}

/**
 * Pure 100% offline Calibration Sheet Scanner (runs identically in browser & Node unit tests):
 * 1. Locates the 4 corner fiducial markers (`detectFiducialQuadFromRgba`).
 * 2. Perspective-unwarps every cell's inner writing zone (trimming printed border & hint header).
 * 3. Extracts handwritten strokes via Zhang-Suen + Chamfer Distance (`traceCellBinaryInkToStrokes`).
 * 4. Feeds all populated cells directly into `learnBoxedGlyphs` and `learn2DCompositeFormulaSample`.
 */
export function scanCalibrationSheetRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  store: HandwritingDNAStore,
): CalibrationScanResult {
  const quad = detectFiducialQuadFromRgba(rgba, width, height);
  if (!quad) {
    return {
      detectedFiducials: false,
      learnedGlyphChars: [],
      learnedFormulas: [],
      updatedStore: store,
    };
  }

  const cells = getCalibrationSheetCells();
  const boxedItems: Array<{ char: string; strokes: RawStroke[]; boxWidth: number; boxHeight: number }> = [];
  const formulaItems: Array<{ label: string; strokes: RawStroke[]; width: number; height: number }> = [];

  for (const cell of cells) {
    // Crop strictly inside the writing area (skip top 24% where light-gray hint label sits & 9% border inset)
    const insetU = (cell.u1 - cell.u0) * 0.09;
    const topSkipV = (cell.v1 - cell.v0) * 0.24;
    const botInsetV = (cell.v1 - cell.v0) * 0.08;

    const uA = cell.u0 + insetU;
    const uB = cell.u1 - insetU;
    const vA = cell.v0 + topSkipV;
    const vB = cell.v1 - botInsetV;

    const sampleW = cell.kind === 'formula2d' ? 180 : 84;
    const sampleH = 84;
    const lumGrid = new Float32Array(sampleW * sampleH);
    let lumSum = 0;

    for (let sy = 0; sy < sampleH; sy++) {
      const v = vA + (sy / (sampleH - 1)) * (vB - vA);
      for (let sx = 0; sx < sampleW; sx++) {
        const u = uA + (sx / (sampleW - 1)) * (uB - uA);
        const pt = bilerpQuad(quad, u, v);
        const px = Math.max(0, Math.min(width - 1, Math.round(pt.x)));
        const py = Math.max(0, Math.min(height - 1, Math.round(pt.y)));
        const idx4 = (py * width + px) * 4;
        // Ignore faint cyan/green guide lines by weighting red channel higher (red channel stays bright on cyan/green guides, dark on dark/blue/black pen ink!)
        const r = rgba[idx4];
        const g = rgba[idx4 + 1];
        const b = rgba[idx4 + 2];
        const lum = 0.45 * r + 0.4 * g + 0.15 * b;
        lumGrid[sy * sampleW + sx] = lum;
        lumSum += lum;
      }
    }

    const meanLum = lumSum / (sampleW * sampleH);
    const inkThresh = Math.max(45, Math.min(185, meanLum - 32));
    const binary = new Uint8Array(sampleW * sampleH);
    let inkPixels = 0;
    for (let i = 0; i < lumGrid.length; i++) {
      if (lumGrid[i] < inkThresh) {
        binary[i] = 1;
        inkPixels++;
      }
    }

    // Empty cell check
    if (inkPixels < 12) continue;

    const strokes = traceCellBinaryInkToStrokes(binary, sampleW, sampleH);
    if (strokes.length === 0) continue;

    if (cell.kind === 'glyph') {
      boxedItems.push({
        char: cell.label,
        strokes,
        boxWidth: sampleW,
        boxHeight: sampleH,
      });
    } else {
      formulaItems.push({
        label: cell.label,
        strokes,
        width: sampleW,
        height: sampleH,
      });
    }
  }

  let nextStore = store;
  const learnedGlyphChars: string[] = [];
  const learnedFormulas: string[] = [];

  if (boxedItems.length > 0) {
    nextStore = learnBoxedGlyphs(nextStore, boxedItems);
    for (const item of boxedItems) {
      if (nextStore.glyphs[item.char]?.isUserLearned) {
        learnedGlyphChars.push(item.char);
      }
    }
  }

  for (const fItem of formulaItems) {
    nextStore = learn2DCompositeFormulaSample(
      nextStore,
      fItem.label,
      fItem.strokes,
      fItem.width,
      fItem.height,
    );
    learnedFormulas.push(fItem.label);
  }

  return {
    detectedFiducials: true,
    learnedGlyphChars,
    learnedFormulas,
    updatedStore: nextStore,
  };
}

/**
 * Renders the printable / iPad-ready A4 Calibration Sheet onto an HTMLCanvasElement
 * with crisp fiducial corner squares, faint cyan baseline guides (invisible to ink threshold),
 * and small header labels in each cell.
 */
export function renderCalibrationTemplateCanvas(lang: 'he' | 'en' = 'he'): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = CALIBRATION_SHEET_WIDTH;
  canvas.height = CALIBRATION_SHEET_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Clean white paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CALIBRATION_SHEET_WIDTH, CALIBRATION_SHEET_HEIGHT);

  const quad: FiducialQuad = {
    topLeft: { x: FIDUCIAL_MARGIN_X, y: FIDUCIAL_MARGIN_Y },
    topRight: { x: CALIBRATION_SHEET_WIDTH - FIDUCIAL_MARGIN_X, y: FIDUCIAL_MARGIN_Y },
    bottomRight: {
      x: CALIBRATION_SHEET_WIDTH - FIDUCIAL_MARGIN_X,
      y: CALIBRATION_SHEET_HEIGHT - FIDUCIAL_MARGIN_Y,
    },
    bottomLeft: { x: FIDUCIAL_MARGIN_X, y: CALIBRATION_SHEET_HEIGHT - FIDUCIAL_MARGIN_Y },
  };

  // Draw 4 solid black fiducial squares
  ctx.fillStyle = '#000000';
  for (const pt of [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft]) {
    ctx.fillRect(
      Math.round(pt.x - FIDUCIAL_SIZE / 2),
      Math.round(pt.y - FIDUCIAL_SIZE / 2),
      FIDUCIAL_SIZE,
      FIDUCIAL_SIZE,
    );
  }

  // Header instructions (between top fiducials, outside cell grid v >= 0.11)
  ctx.fillStyle = '#093626';
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px "Heebo", system-ui, sans-serif';
  ctx.fillText(
    lang === 'en'
      ? 'Ketav-Li · 60-Second Smart Handwriting Calibration Sheet'
      : 'כתב-לי · דף כיול כתב יד חכם (הדפסה / אייפד ← צילום אחד)',
    CALIBRATION_SHEET_WIDTH / 2,
    82,
  );
  ctx.fillStyle = '#4B5E55';
  ctx.font = '16px "Heebo", system-ui, sans-serif';
  ctx.fillText(
    lang === 'en'
      ? 'Write inside each box with dark/blue pen (keep the 4 black corner squares visible when photographing)'
      : 'כתבו בתוך כל משבצת בעט כהה או באייפד וצלמו את הדף כולו כולל 4 הריבועים השחורים בפינות',
    CALIBRATION_SHEET_WIDTH / 2,
    112,
  );

  // Section titles
  const drawSectionLabel = (v: number, textHe: string, textEn: string) => {
    const p = bilerpQuad(quad, 0.5, v);
    ctx.fillStyle = '#3F6212';
    ctx.font = 'bold 15px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(lang === 'en' ? textEn : textHe, p.x, p.y);
  };
  drawSectionLabel(0.095, 'אותיות עברית (א–ת + סופיות)', 'Hebrew Letters');
  drawSectionLabel(0.41, 'אבני יסוד באנגלית (מכסות אוטומטית את כל ה-ABC ויוונית)', 'English Core Seeds (Unlocks Full ABC & Greek)');
  drawSectionLabel(0.63, 'ספרות וסמלים מתמטיים', 'Digits & Math Operators');
  drawSectionLabel(0.845, 'נוסחאות דו-ממדיות (שבר · חזקה · שורש)', '2D Formulas (Fraction · Power · Root)');

  // Draw cells
  const cells = getCalibrationSheetCells();
  for (const cell of cells) {
    const p0 = bilerpQuad(quad, cell.u0, cell.v0);
    const p1 = bilerpQuad(quad, cell.u1, cell.v1);
    const cw = p1.x - p0.x;
    const ch = p1.y - p0.y;

    // Very light cyan-tinted border & baseline (ignored by red-weighted ink threshold)
    ctx.strokeStyle = '#CBE4DE';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p0.x, p0.y, cw, ch);

    // Baseline guide inside writing area
    const baseY = p0.y + ch * 0.78;
    ctx.strokeStyle = '#E1F2EE';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p0.x + 6, baseY);
    ctx.lineTo(p1.x - 6, baseY);
    ctx.stroke();

    // Small prompt label in top-right/left header band (top 22% skipped during scan)
    ctx.fillStyle = '#6B7F75';
    ctx.font = 'bold 15px "Heebo", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cell.label, p0.x + cw / 2, p0.y + 18);
  }

  return canvas;
}

export function downloadCalibrationTemplateSheet(lang: 'he' | 'en' = 'he'): boolean {
  const canvas = renderCalibrationTemplateCanvas(lang);
  if (!canvas || typeof document === 'undefined') return false;
  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = lang === 'en' ? 'ketavli-calibration-sheet.png' : 'ketavli-calibration-sheet-he.png';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

export async function scanCalibrationSheetDataUrl(
  dataUrl: string,
  store: HandwritingDNAStore,
): Promise<CalibrationScanResult | null> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:image')) return null;
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = dataUrl;
  });
  if (!img || img.width < 120 || img.height < 120) return null;

  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return scanCalibrationSheetRgba(data, w, h, store);
}
