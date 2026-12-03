import type { RawStroke } from './handwritingDNA';

interface InkComponent {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  pixels: Array<[number, number]>;
}

export interface TracedCluster {
  strokes: RawStroke[];
  boxWidth: number;
  boxHeight: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = dataUrl;
  });
}

/**
 * Zhang-Suen binary thinning algorithm on a padded 1D grid (gw x gh).
 * Preserves loops (e.g. ס, מ, ע, 0, o) and 8-connectivity while peeling outer ink thickness to a 1px centerline.
 */
function zhangSuenThin(grid: Uint8Array, gw: number, gh: number): void {
  const toClear = new Int32Array(gw * gh);
  for (let pass = 0; pass < 40; pass++) {
    let changed = false;

    for (let step = 0; step < 2; step++) {
      let clearCount = 0;
      for (let y = 1; y < gh - 1; y++) {
        const row = y * gw;
        for (let x = 1; x < gw - 1; x++) {
          const idx = row + x;
          if (!grid[idx]) continue;

          // P2..P9 clockwise starting North
          const p2 = grid[(y - 1) * gw + x];
          const p3 = grid[(y - 1) * gw + (x + 1)];
          const p4 = grid[row + (x + 1)];
          const p5 = grid[(y + 1) * gw + (x + 1)];
          const p6 = grid[(y + 1) * gw + x];
          const p7 = grid[(y + 1) * gw + (x - 1)];
          const p8 = grid[row + (x - 1)];
          const p9 = grid[(y - 1) * gw + (x - 1)];

          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;

          const a =
            (!p2 && p3 ? 1 : 0) +
            (!p3 && p4 ? 1 : 0) +
            (!p4 && p5 ? 1 : 0) +
            (!p5 && p6 ? 1 : 0) +
            (!p6 && p7 ? 1 : 0) +
            (!p7 && p8 ? 1 : 0) +
            (!p8 && p9 ? 1 : 0) +
            (!p9 && p2 ? 1 : 0);
          if (a !== 1) continue;

          if (step === 0) {
            if (p2 * p4 * p6 !== 0) continue;
            if (p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0) continue;
            if (p2 * p6 * p8 !== 0) continue;
          }

          toClear[clearCount++] = idx;
        }
      }

      if (clearCount > 0) {
        changed = true;
        for (let i = 0; i < clearCount; i++) {
          grid[toClear[i]] = 0;
        }
      }
    }

    if (!changed) break;
  }
}

const NEIGHBORS_8: ReadonlyArray<[number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];

/**
 * Fast 2-pass Chamfer Distance Transform (3-4 metric) on binary ink grid.
 * Measures half-stroke thickness at every ink pixel so traced skeleton strokes
 * recover authentic dynamic pen pressure instead of flat uniform width.
 */
function computeDistanceTransform(grid: Uint8Array, gw: number, gh: number): Float32Array {
  const dist = new Float32Array(gw * gh);
  const INF = 1e5;
  for (let i = 0; i < dist.length; i++) {
    dist[i] = grid[i] ? INF : 0;
  }

  // Forward pass (top-left -> bottom-right)
  for (let y = 1; y < gh - 1; y++) {
    const row = y * gw;
    const prevRow = (y - 1) * gw;
    for (let x = 1; x < gw - 1; x++) {
      const idx = row + x;
      if (dist[idx] === 0) continue;
      let d = dist[idx];
      const dTop = dist[prevRow + x] + 1;
      const dLeft = dist[row + x - 1] + 1;
      const dTL = dist[prevRow + x - 1] + 1.414;
      const dTR = dist[prevRow + x + 1] + 1.414;
      if (dTop < d) d = dTop;
      if (dLeft < d) d = dLeft;
      if (dTL < d) d = dTL;
      if (dTR < d) d = dTR;
      dist[idx] = d;
    }
  }

  // Backward pass (bottom-right -> top-left)
  for (let y = gh - 2; y >= 1; y--) {
    const row = y * gw;
    const nextRow = (y + 1) * gw;
    for (let x = gw - 2; x >= 1; x--) {
      const idx = row + x;
      if (dist[idx] === 0) continue;
      let d = dist[idx];
      const dBot = dist[nextRow + x] + 1;
      const dRight = dist[row + x + 1] + 1;
      const dBR = dist[nextRow + x + 1] + 1.414;
      const dBL = dist[nextRow + x - 1] + 1.414;
      if (dBot < d) d = dBot;
      if (dRight < d) d = dRight;
      if (dBR < d) d = dBR;
      if (dBL < d) d = dBL;
      dist[idx] = d;
    }
  }

  return dist;
}

/**
 * Removes tiny 1..maxSpurLen pixel endpoint branches ("spurs") created at stroke junctions
 * during Zhang-Suen thinning while preserving real strokes and closed loops.
 */
function pruneSkeletonSpurs(grid: Uint8Array, gw: number, gh: number, maxSpurLen = 3): void {
  const degreeOf = (x: number, y: number): number => {
    let deg = 0;
    for (const [dx, dy] of NEIGHBORS_8) {
      if (grid[(y + dy) * gw + (x + dx)]) deg++;
    }
    return deg;
  };

  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const startIdx = y * gw + x;
      if (!grid[startIdx] || degreeOf(x, y) !== 1) continue;

      const branch: number[] = [startIdx];
      let cx = x;
      let cy = y;
      let prevIdx = -1;
      let hitJunction = false;

      for (let step = 0; step < maxSpurLen; step++) {
        let nextX = -1;
        let nextY = -1;
        for (const [dx, dy] of NEIGHBORS_8) {
          const nx = cx + dx;
          const ny = cy + dy;
          const nIdx = ny * gw + nx;
          if (nIdx !== prevIdx && grid[nIdx]) {
            nextX = nx;
            nextY = ny;
            break;
          }
        }
        if (nextX === -1) break;
        const nDeg = degreeOf(nextX, nextY);
        if (nDeg >= 3) {
          hitJunction = true;
          break;
        }
        if (nDeg === 1) {
          // Isolated tiny segment, don't erase whole stroke
          break;
        }
        prevIdx = cy * gw + cx;
        cx = nextX;
        cy = nextY;
        branch.push(cy * gw + cx);
      }

      if (hitJunction && branch.length <= maxSpurLen) {
        for (const idx of branch) {
          grid[idx] = 0;
        }
      }
    }
  }
}

function smoothAndSamplePolyline(
  pts: Array<[number, number]>,
  scaleX: number,
  scaleY: number,
  offsetX: number,
  offsetY: number,
  distMap?: Float32Array,
  gw?: number,
  maxDist?: number,
): RawStroke {
  const n = pts.length;
  if (n === 0) return [];

  const pressureAt = (gx: number, gy: number): number => {
    if (!distMap || !gw || !maxDist || maxDist <= 0.5) return 0.6;
    const ix = Math.max(1, Math.round(gx) + 1);
    const iy = Math.max(1, Math.round(gy) + 1);
    const d = distMap[iy * gw + ix] || 0;
    const norm = Math.max(0, Math.min(1, d / maxDist));
    return Number((0.36 + norm * 0.56).toFixed(2));
  };

  if (n <= 2) {
    return pts.map(([gx, gy]) => ({
      x: offsetX + gx * scaleX,
      y: offsetY + gy * scaleY,
      p: pressureAt(gx, gy),
    }));
  }

  // Light weighted centerline smoothing preserving exact endpoints
  const smoothed: Array<[number, number]> = [pts[0]];
  for (let i = 1; i < n - 1; i++) {
    smoothed.push([
      0.25 * pts[i - 1][0] + 0.5 * pts[i][0] + 0.25 * pts[i + 1][0],
      0.25 * pts[i - 1][1] + 0.5 * pts[i][1] + 0.25 * pts[i + 1][1],
    ]);
  }
  smoothed.push(pts[n - 1]);

  const step = Math.max(1, Math.floor(smoothed.length / 22));
  const stroke: RawStroke = [];
  for (let i = 0; i < smoothed.length; i += step) {
    stroke.push({
      x: offsetX + smoothed[i][0] * scaleX,
      y: offsetY + smoothed[i][1] * scaleY,
      p: pressureAt(smoothed[i][0], smoothed[i][1]),
    });
  }
  const last = smoothed[smoothed.length - 1];
  const lastOut = stroke[stroke.length - 1];
  const lx = offsetX + last[0] * scaleX;
  const ly = offsetY + last[1] * scaleY;
  if (!lastOut || Math.hypot(lastOut.x - lx, lastOut.y - ly) > 0.5) {
    stroke.push({ x: lx, y: ly, p: pressureAt(last[0], last[1]) });
  }
  return stroke;
}

/**
 * Traces 1px Zhang-Suen skeleton pixels into clean ordered centerline strokes.
 * Visits endpoints first, then branches, then closed loops.
 */
function traceSkeletonToStrokes(
  comp: InkComponent,
  offsetX: number,
  offsetY: number,
): RawStroke[] {
  const bw = Math.max(4, comp.maxX - comp.minX + 1);
  const bh = Math.max(4, comp.maxY - comp.minY + 1);
  const maxDim = Math.max(bw, bh);
  const gridScale = maxDim > 80 ? 80 / maxDim : 1;

  const cw = Math.max(4, Math.ceil(bw * gridScale));
  const ch = Math.max(4, Math.ceil(bh * gridScale));
  const gw = cw + 2;
  const gh = ch + 2;
  const grid = new Uint8Array(gw * gh);

  for (const [px, py] of comp.pixels) {
    const gx = Math.min(cw, Math.max(1, 1 + Math.round((px - comp.minX) * gridScale)));
    const gy = Math.min(ch, Math.max(1, 1 + Math.round((py - comp.minY) * gridScale)));
    grid[gy * gw + gx] = 1;
  }

  // Fill tiny isolated 1px interior holes before thinning to prevent micro-loops
  const filled = new Uint8Array(grid);
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const idx = y * gw + x;
      if (!grid[idx]) {
        const card =
          grid[(y - 1) * gw + x] +
          grid[(y + 1) * gw + x] +
          grid[y * gw + (x - 1)] +
          grid[y * gw + (x + 1)];
        if (card === 4) filled[idx] = 1;
      }
    }
  }

  // Measure ink thickness via Chamfer Distance Transform BEFORE thinning to recover real pen pressure
  const distMap = computeDistanceTransform(filled, gw, gh);
  let maxDist = 1;
  for (let i = 0; i < distMap.length; i++) {
    if (distMap[i] > maxDist) maxDist = distMap[i];
  }

  zhangSuenThin(filled, gw, gh);
  pruneSkeletonSpurs(filled, gw, gh, 3);

  const skelPixels: Array<[number, number]> = [];
  const degAt = new Uint8Array(gw * gh);
  for (let y = 1; y < gh - 1; y++) {
    for (let x = 1; x < gw - 1; x++) {
      const idx = y * gw + x;
      if (!filled[idx]) continue;
      skelPixels.push([x, y]);
      let deg = 0;
      for (const [dx, dy] of NEIGHBORS_8) {
        if (filled[(y + dy) * gw + (x + dx)]) deg++;
      }
      degAt[idx] = deg;
    }
  }

  if (skelPixels.length === 0) {
    return [
      [
        {
          x: offsetX + bw * 0.5,
          y: offsetY + bh * 0.5,
          p: 0.55,
        },
      ],
    ];
  }

  const visited = new Uint8Array(gw * gh);
  const rawPaths: Array<Array<[number, number]>> = [];

  const traceFrom = (sx: number, sy: number) => {
    const path: Array<[number, number]> = [[sx - 1, sy - 1]];
    visited[sy * gw + sx] = 1;
    let cx = sx;
    let cy = sy;
    let prevDx = 0;
    let prevDy = 0;

    while (true) {
      let bestX = -1;
      let bestY = -1;
      let bestScore = -1e9;

      for (const [dx, dy] of NEIGHBORS_8) {
        const nx = cx + dx;
        const ny = cy + dy;
        const nIdx = ny * gw + nx;
        if (!filled[nIdx] || visited[nIdx]) continue;
        // Prefer smooth direction continuation & cardinal 4-neighbors
        const dirDot = prevDx * dx + prevDy * dy;
        const cardinalBonus = dx === 0 || dy === 0 ? 0.5 : 0;
        const score = dirDot * 2 + cardinalBonus;
        if (score > bestScore) {
          bestScore = score;
          bestX = nx;
          bestY = ny;
        }
      }

      if (bestX === -1) break;
      visited[bestY * gw + bestX] = 1;
      path.push([bestX - 1, bestY - 1]);
      prevDx = bestX - cx;
      prevDy = bestY - cy;
      cx = bestX;
      cy = bestY;
    }

    // Close loop back to starting point if adjacent to trace start
    if (path.length >= 5) {
      const dxEnd = Math.abs(cx - sx);
      const dyEnd = Math.abs(cy - sy);
      if (dxEnd <= 1 && dyEnd <= 1) {
        path.push([sx - 1, sy - 1]);
      }
    }

    if (path.length >= 2) {
      rawPaths.push(path);
    }
  };

  // Pass 1: Trace starting from endpoints (degree === 1)
  for (const [x, y] of skelPixels) {
    const idx = y * gw + x;
    if (!visited[idx] && degAt[idx] === 1) {
      traceFrom(x, y);
    }
  }
  // Pass 2: Trace starting from junctions (degree >= 3)
  for (const [x, y] of skelPixels) {
    const idx = y * gw + x;
    if (!visited[idx] && degAt[idx] >= 3) {
      traceFrom(x, y);
    }
  }
  // Pass 3: Trace closed loops & isolated remaining segments (e.g. ס, 0, o)
  for (const [x, y] of skelPixels) {
    const idx = y * gw + x;
    if (!visited[idx]) {
      traceFrom(x, y);
    }
  }

  // Prune tiny <3px spurs only if substantial main strokes exist
  const hasLong = rawPaths.some((p) => p.length >= 4);
  const filteredPaths = hasLong ? rawPaths.filter((p) => p.length >= 3) : rawPaths;

  const invScaleX = bw / Math.max(1, cw);
  const invScaleY = bh / Math.max(1, ch);
  const strokes = filteredPaths
    .map((p) => smoothAndSamplePolyline(p, invScaleX, invScaleY, offsetX, offsetY, distMap, gw, maxDist))
    .filter((s) => s.length >= 2);

  if (strokes.length === 0) {
    strokes.push([
      { x: offsetX + bw * 0.5, y: offsetY + bh * 0.5, p: 0.55 },
    ]);
  }
  return strokes;
}

/**
 * Pure cell-level stroke tracer (zero DOM required — runs identically in browser & Node tests):
 * Given a binary ink mask `binary` (`w * h`, 1 = ink, 0 = paper) of a single calibration cell,
 * extracts connected ink strokes in cell-local pixel coordinates `[0..w] x [0..h]` with
 * recovered Chamfer Distance pen pressure.
 */
export function traceCellBinaryInkToStrokes(
  binary: Uint8Array,
  w: number,
  h: number,
): RawStroke[] {
  if (w < 8 || h < 8 || binary.length < w * h) return [];
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const allStrokes: RawStroke[] = [];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const start = y * w + x;
      if (!binary[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      const pixels: Array<[number, number]> = [];

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        pixels.push([cx, cy]);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 1 || nx >= w - 1 || ny < 1 || ny >= h - 1) continue;
            const nIdx = ny * w + nx;
            if (binary[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      // Ignore tiny dust specks (<6px) or cell border artifacts touching >=92% of cell span
      if (pixels.length < 6 || (bw >= w * 0.92 && bh >= h * 0.92)) continue;

      const compStrokes = traceSkeletonToStrokes(
        { minX, maxX, minY, maxY, pixels },
        minX,
        minY,
      );
      for (const st of compStrokes) {
        if (st.length >= 2 || (st.length === 1 && pixels.length >= 8)) {
          allStrokes.push(st);
        }
      }
    }
  }

  return allStrokes;
}

function extractClustersFromCanvas(
  canvas: HTMLCanvasElement,
  maxCount: number,
  rtl: boolean,
  offsetX = 0,
  offsetY = 0,
): TracedCluster[] {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || w < 8 || h < 8) return [];

  const { data } = ctx.getImageData(0, 0, w, h);

  // Sample luminance to compute adaptive paper threshold
  let lumSum = 0;
  let lumCount = 0;
  for (let i = 0; i < data.length; i += 16) {
    lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    lumCount++;
  }
  const avgLum = lumCount > 0 ? lumSum / lumCount : 200;
  const inkThreshold = Math.max(55, Math.min(188, avgLum - 34));

  const binary = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = (y * w + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < inkThreshold) {
        binary[y * w + x] = 1;
      }
    }
  }

  const visited = new Uint8Array(w * h);
  const components: InkComponent[] = [];
  const queue = new Int32Array(w * h);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const start = y * w + x;
      if (!binary[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      const pixels: Array<[number, number]> = [];

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        pixels.push([cx, cy]);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 1 || nx >= w - 1 || ny < 1 || ny >= h - 1) continue;
            const nIdx = ny * w + nx;
            if (binary[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (
        pixels.length >= 10 &&
        bw >= 5 &&
        bh >= 7 &&
        bw <= w * 0.45 &&
        bh <= h * 0.65
      ) {
        components.push({ minX, maxX, minY, maxY, pixels });
      }
    }
  }

  if (components.length === 0) return [];

  components.sort((a, b) => {
    const rowDiff = Math.round(a.minY / 28) - Math.round(b.minY / 28);
    if (rowDiff !== 0) return rowDiff;
    return rtl ? b.minX - a.minX : a.minX - b.minX;
  });

  return components.slice(0, maxCount).map((comp) => {
    const bw = Math.max(8, comp.maxX - comp.minX + 1);
    const bh = Math.max(10, comp.maxY - comp.minY + 1);
    const strokes = traceSkeletonToStrokes(comp, offsetX, offsetY);

    return {
      strokes,
      boxWidth: Math.max(bw, 22),
      boxHeight: Math.max(bh, 24),
      minX: comp.minX,
      maxX: comp.maxX,
      minY: comp.minY,
      maxY: comp.maxY,
    };
  });
}

/**
 * Extracts real handwritten ink strokes from a full scanned notebook photo.
 */
export async function extractInkClustersFromImage(
  dataUrl: string,
  maxCount = 24,
  rtl = true,
): Promise<Array<{ strokes: RawStroke[]; boxWidth: number; boxHeight: number }>> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:image')) {
    return [];
  }

  const img = await loadImageElement(dataUrl);
  if (!img || img.width === 0 || img.height === 0) return [];

  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const w = Math.max(40, Math.round(img.width * scale));
  const h = Math.max(40, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  ctx.drawImage(img, 0, 0, w, h);
  return extractClustersFromCanvas(canvas, maxCount, rtl);
}

/**
 * Crops precisely to a Gemini Vision `box_2d` ([ymin, xmin, ymax, xmax] in 0..1000),
 * computes a local paper/ink contrast threshold, and returns BOTH region-aligned line strokes
 * (for `learnWordOrLineSample`) and per-glyph clusters (for glyph-level fallback/review).
 */
export async function extractInkFromRegion(
  dataUrl: string,
  box_2d: [number, number, number, number],
  rtl = true,
): Promise<{
  rawStrokes: RawStroke[];
  clusters: Array<{ strokes: RawStroke[]; boxWidth: number; boxHeight: number }>;
  canvasHeight: number;
}> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:image')) {
    return { rawStrokes: [], clusters: [], canvasHeight: 120 };
  }

  const img = await loadImageElement(dataUrl);
  if (!img || img.width === 0 || img.height === 0) {
    return { rawStrokes: [], clusters: [], canvasHeight: 120 };
  }

  const [ymin, xmin, ymax, xmax] = box_2d;
  const pad = 12; // 1.2% margin around box_2d
  const sx = Math.max(0, Math.floor(((xmin - pad) / 1000) * img.width));
  const sy = Math.max(0, Math.floor(((ymin - pad) / 1000) * img.height));
  const ex = Math.min(img.width, Math.ceil(((xmax + pad) / 1000) * img.width));
  const ey = Math.min(img.height, Math.ceil(((ymax + pad) / 1000) * img.height));

  const cropW = Math.max(24, ex - sx);
  const cropH = Math.max(24, ey - sy);

  const scale = Math.min(2, 320 / Math.max(cropH, 80));
  const targetW = Math.max(40, Math.round(cropW * scale));
  const targetH = Math.max(36, Math.round(cropH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { rawStrokes: [], clusters: [], canvasHeight: targetH };

  ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, targetW, targetH);

  // Extract canvas-local clusters cleanly
  const localClusters = extractClustersFromCanvas(canvas, 32, rtl, 0, 0);

  // Rebase each cluster's strokes onto its real horizontal position within the cropped box
  // so `learnWordOrLineSample` sees authentic inter-letter and inter-word gaps!
  const rawStrokes: RawStroke[] = [];
  for (const cl of localClusters) {
    for (const s of cl.strokes) {
      rawStrokes.push(
        s.map((pt) => ({
          x: pt.x + cl.minX,
          y: pt.y + cl.minY,
          p: pt.p,
        })),
      );
    }
  }

  return {
    rawStrokes,
    clusters: localClusters.map((c) => ({
      strokes: c.strokes,
      boxWidth: c.boxWidth,
      boxHeight: c.boxHeight,
    })),
    canvasHeight: targetH,
  };
}
