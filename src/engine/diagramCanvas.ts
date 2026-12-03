import type {
  DiagramShapePrimitive,
  DiagramTone,
  HandDrawnDiagramSpec,
  PaperTone,
} from '../types';
import { getPaperPalette } from './paperStyles';

export function getDiagramStrokeColor(
  tone: DiagramTone | undefined,
  paperTone: PaperTone,
): string {
  const palette = getPaperPalette(paperTone);
  if (tone === 'accent') return palette.isDark ? '#A3E635' : '#4D7C0F';
  if (tone === 'secondary') return palette.isDark ? '#38BDF8' : '#0284C7';
  if (tone === 'highlight') return palette.isDark ? '#FB923C' : '#C2410C';
  return palette.ink;
}

export function getDiagramFillTint(
  tone: DiagramTone | undefined,
  paperTone: PaperTone,
): string {
  const palette = getPaperPalette(paperTone);
  if (tone === 'accent') return palette.isDark ? 'rgba(163, 230, 53, 0.10)' : 'rgba(132, 204, 22, 0.12)';
  if (tone === 'secondary') return palette.isDark ? 'rgba(56, 189, 248, 0.10)' : 'rgba(2, 132, 199, 0.08)';
  if (tone === 'highlight') return palette.isDark ? 'rgba(251, 146, 60, 0.12)' : 'rgba(234, 88, 12, 0.09)';
  return palette.isDark ? 'rgba(232, 245, 233, 0.04)' : 'rgba(17, 42, 32, 0.035)';
}

function wobbleOffset(seed: number, amplitude = 1.4): number {
  return (Math.sin(seed * 12.9898) * 43758.5453 - Math.floor(Math.sin(seed * 12.9898) * 43758.5453) - 0.5) * 2 * amplitude;
}

/**
 * Generates an organic hand-drawn SVG quadratic path between two pixel points.
 */
export function buildHandLinePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  const amp = Math.min(2.2, Math.max(0.5, len * 0.014));
  const nx = -dy / len;
  const ny = dx / len;
  const w1 = wobbleOffset(seed + 1, amp);
  const w2 = wobbleOffset(seed + 7, amp);
  const mx = (x1 + x2) / 2 + nx * w1;
  const my = (y1 + y2) / 2 + ny * w1;
  const endX = x2 + wobbleOffset(seed + 13, 0.6);
  const endY = y2 + wobbleOffset(seed + 19, 0.6);
  return `M ${(x1 + wobbleOffset(seed, 0.5)).toFixed(1)} ${(y1 + wobbleOffset(seed + 3, 0.5)).toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${(endX + nx * w2 * 0.25).toFixed(1)} ${(endY + ny * w2 * 0.25).toFixed(1)}`;
}

export function buildArrowheadPaths(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  size = 9,
): string[] {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const spread = 0.45;
  const ax1 = x2 - size * Math.cos(angle - spread);
  const ay1 = y2 - size * Math.sin(angle - spread);
  const ax2 = x2 - size * Math.cos(angle + spread);
  const ay2 = y2 - size * Math.sin(angle + spread);
  return [
    `M ${ax1.toFixed(1)} ${ay1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    `M ${ax2.toFixed(1)} ${ay2.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
  ];
}

export function clampCoord(v: unknown, fallback = 50): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(98, n));
}

/**
 * Draws a HandDrawnDiagramSpec onto a 2D HTMLCanvasElement (used by PNG export)
 * with authentic organic wobble strokes and directional arrowheads.
 */
export function drawDiagramPrimitivesOnCanvas(
  ctx: CanvasRenderingContext2D,
  spec: HandDrawnDiagramSpec,
  boxLeft: number,
  boxTop: number,
  boxW: number,
  boxH: number,
  paperTone: PaperTone,
) {
  const sx = (p: number) => boxLeft + (clampCoord(p) / 100) * boxW;
  const sy = (p: number) => boxTop + (clampCoord(p) / 100) * boxH;

  const drawOrganicLine = (x1: number, y1: number, x2: number, y2: number, seed: number) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const amp = Math.min(2.6, Math.max(0.6, len * 0.012));
    const nx = -dy / len;
    const ny = dx / len;
    const w = wobbleOffset(seed + 1, amp);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + nx * w, (y1 + y2) / 2 + ny * w, x2, y2);
    ctx.stroke();
  };

  const drawArrowhead = (x1: number, y1: number, x2: number, y2: number, size = 12) => {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const spread = 0.45;
    ctx.beginPath();
    ctx.moveTo(x2 - size * Math.cos(angle - spread), y2 - size * Math.sin(angle - spread));
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - size * Math.cos(angle + spread), y2 - size * Math.sin(angle + spread));
    ctx.stroke();
  };

  spec.shapes.forEach((shape: DiagramShapePrimitive, idx: number) => {
    const strokeColor = getDiagramStrokeColor(shape.tone, paperTone);
    const fillTint = getDiagramFillTint(shape.tone, paperTone);

    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = fillTint;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (shape.dashed) {
      ctx.setLineDash([8, 6]);
    }

    const x1 = sx(shape.x1 ?? 15);
    const y1 = sy(shape.y1 ?? 50);
    const x2 = sx(shape.x2 ?? 85);
    const y2 = sy(shape.y2 ?? 50);

    if (shape.kind === 'axes') {
      const originX = sx(shape.x1 ?? 14);
      const originY = sy(shape.y1 ?? 84);
      const endX = sx(shape.x2 ?? 90);
      const endY = sy(shape.y2 ?? 12);
      drawOrganicLine(originX, originY, endX, originY, idx * 17 + 1);
      drawArrowhead(originX, originY, endX, originY, 12);
      drawOrganicLine(originX, originY, originX, endY, idx * 17 + 5);
      drawArrowhead(originX, originY, originX, endY, 12);
    } else if (shape.kind === 'line') {
      drawOrganicLine(x1, y1, x2, y2, idx * 19 + 3);
    } else if (shape.kind === 'arrow') {
      drawOrganicLine(x1, y1, x2, y2, idx * 23 + 3);
      ctx.setLineDash([]);
      drawArrowhead(x1, y1, x2, y2, 12);
    } else if (shape.kind === 'curve') {
      const cx = sx(shape.cx ?? (clampCoord(shape.x1, 15) + clampCoord(shape.x2, 85)) / 2);
      const cy = sy(shape.cy ?? 20);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(cx, cy, x2, y2);
      ctx.stroke();
    } else if (shape.kind === 'rect') {
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const w = Math.max(16, Math.abs(x2 - x1));
      const h = Math.max(16, Math.abs(y2 - y1));
      ctx.fillRect(left, top, w, h);
      drawOrganicLine(left, top, left + w, top, idx * 31 + 1);
      drawOrganicLine(left + w, top, left + w, top + h, idx * 31 + 2);
      drawOrganicLine(left + w, top + h, left, top + h, idx * 31 + 3);
      drawOrganicLine(left, top + h, left, top, idx * 31 + 4);
    } else if (shape.kind === 'circle' || shape.kind === 'ellipse') {
      const cx = sx(shape.cx ?? 50);
      const cy = sy(shape.cy ?? 50);
      const rx =
        shape.kind === 'circle'
          ? (clampCoord(shape.r, 16) / 100) * Math.min(boxW, boxH)
          : (clampCoord(shape.rx ?? shape.r, 20) / 100) * boxW;
      const ry =
        shape.kind === 'circle'
          ? rx
          : (clampCoord(shape.ry ?? shape.r, 14) / 100) * boxH;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(8, rx), Math.max(8, ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (shape.kind === 'polyline' && Array.isArray(shape.points) && shape.points.length >= 2) {
      for (let i = 0; i < shape.points.length - 1; i++) {
        const p0 = shape.points[i];
        const p1 = shape.points[i + 1];
        drawOrganicLine(sx(p0.x), sy(p0.y), sx(p1.x), sy(p1.y), idx * 41 + i);
      }
    }

    ctx.restore();
  });
}
