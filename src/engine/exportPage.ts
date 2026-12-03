import { getCurrentLanguage, translateBilingual } from '../i18n/LanguageContext';
import {
  normalizeFormulaKey,
  normalizeWordToken,
  selectBestGlyphVariant,
  type GlyphVariant,
  type GlyphVariantContext,
  type HandwritingDNAStore,
} from './handwritingDNA';
import {
  computeCharGapPx,
  computeGlyphRenderMetrics,
  computeOpticalKernPx,
  computeWordGapPx,
  orderLineTokensVisualLtr,
} from './handwritingLayout';
import {
  collapseSpacedFractions,
  has2DMathStructure,
  parseMathExpression,
  type MathNode,
} from './mathAST';
import { synthesizeCompositeMathGlyph } from './mathSymbolSynthesis';
import { synthesizeMissingHebrewGlyph } from './hebrewGlyphSynthesis';
import { synthesizeMissingEnglishGlyph } from './englishGlyphSynthesis';
import {
  computeRegisterModulation,
  isCharCategoryIncluded,
  synthesizeLivingGlyphVariant,
  synthesizeLivingMultiUnitVariant,
} from './handwritingBiomechanics';
import type { NormalizedStroke } from './hebrewLetters';
import type {
  ConvertedDocBlock,
  ConvertedDocContent,
  DocumentVisualTheme,
  NotebookPage,
  PaperDensity,
  PaperSettings,
} from '../types';
import { DEFAULT_PAPER_SETTINGS, getPaperPalette, resolvePaperSettings } from './paperStyles';
import { resolveDocumentVisualPalette } from './documentVisualEnricher';
import { drawDiagramPrimitivesOnCanvas, getDiagramStrokeColor } from './diagramCanvas';
import { formatSmartLineBreaks } from './smartLineBreaker';
import {
  buildMultiPagePdfBytes,
  canvasToJpegBytes,
  sanitizePdfFilename,
  triggerPdfDownload,
  type PdfPageImageInput,
} from './pdfDocumentBuilder';

const A4_WIDTH = 1240;
const A4_HEIGHT = 1754;
const TOP_MARGIN_Y = 128;
const RIGHT_PAD = 115;
const LEFT_PAD = 80;

const HEBREW_CHAR = /[\u0590-\u05FF]/;
const LTR_CHAR = /[A-Za-z0-9=+\-*/^()[\].:,%θπΔ∑√αβ]/;

function getExportLineStep(density: PaperDensity = 'standard'): number {
  if (density === 'tight') return 38;
  if (density === 'wide') return 58;
  return 48;
}

function drawNotebookSheetBackground(ctx: CanvasRenderingContext2D, settings: PaperSettings) {
  const palette = getPaperPalette(settings.tone);
  const step = getExportLineStep(settings.density);
  const showChrome = settings.showMarginAndRings !== false;

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);

  // Subtle horizontal / grid / dot patterns aligned to TOP_MARGIN_Y + k * step
  if (settings.style === 'lined' || settings.style === 'cornell') {
    ctx.strokeStyle = palette.ruleColor;
    ctx.lineWidth = 1.5;
    for (let y = TOP_MARGIN_Y; y < A4_HEIGHT - 80; y += step) {
      ctx.beginPath();
      ctx.moveTo(42, y);
      ctx.lineTo(A4_WIDTH - (showChrome ? 58 : 42), y);
      ctx.stroke();
    }
  } else if (settings.style === 'grid' || settings.style === 'millimeter') {
    if (settings.style === 'millimeter') {
      const sub = step / 4;
      ctx.strokeStyle = palette.minorRuleColor;
      ctx.lineWidth = 0.8;
      for (let x = 42; x <= A4_WIDTH - 42; x += sub) {
        ctx.beginPath();
        ctx.moveTo(x, 60);
        ctx.lineTo(x, A4_HEIGHT - 70);
        ctx.stroke();
      }
      for (let y = TOP_MARGIN_Y; y < A4_HEIGHT - 70; y += sub) {
        ctx.beginPath();
        ctx.moveTo(42, y);
        ctx.lineTo(A4_WIDTH - 42, y);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = palette.ruleColor;
    ctx.lineWidth = 1.4;
    for (let x = 42; x <= A4_WIDTH - 42; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x, A4_HEIGHT - 70);
      ctx.stroke();
    }
    for (let y = TOP_MARGIN_Y; y < A4_HEIGHT - 70; y += step) {
      ctx.beginPath();
      ctx.moveTo(42, y);
      ctx.lineTo(A4_WIDTH - 42, y);
      ctx.stroke();
    }
  } else if (settings.style === 'dotted') {
    const dotStepX = step / 2;
    ctx.fillStyle = palette.dotColor;
    for (let y = TOP_MARGIN_Y; y < A4_HEIGHT - 80; y += step) {
      for (let x = 56; x <= A4_WIDTH - 96; x += dotStepX) {
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const isEn = getCurrentLanguage() === 'en';
  // Cornell Academic Layout vertical cue separator & bottom summary band
  if (settings.style === 'cornell') {
    const cueX = isEn ? 340 : A4_WIDTH - 340;
    ctx.save();
    ctx.strokeStyle = palette.cornellBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cueX, 82);
    ctx.lineTo(cueX, A4_HEIGHT - 270);
    ctx.moveTo(42, A4_HEIGHT - 270);
    ctx.lineTo(A4_WIDTH - 56, A4_HEIGHT - 270);
    ctx.stroke();
    ctx.restore();
  }

  if (showChrome) {
    // Classic red notebook margin line (right for RTL, left for LTR)
    if (
      settings.style === 'lined' ||
      settings.style === 'cornell' ||
      settings.style === 'grid'
    ) {
      const marginX = isEn ? 88 : A4_WIDTH - 88;
      ctx.strokeStyle = palette.marginColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(marginX, 0);
      ctx.lineTo(marginX, A4_HEIGHT);
      ctx.stroke();
    }

    // Punched paper holes along spiral spine
    const holeX = isEn ? 32 : A4_WIDTH - 32;
    for (let y = 110; y < A4_HEIGHT - 90; y += 116) {
      ctx.save();
      ctx.fillStyle = palette.holeBg;
      ctx.strokeStyle = palette.holeBorder;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(holeX, y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

function morphStrokes(strokes: NormalizedStroke[], cornerSharpness = 0.75): NormalizedStroke[] {
  if (Math.abs(cornerSharpness - 0.75) < 0.12) return strokes;
  const relax = cornerSharpness < 0.7 ? 0.22 : -0.06;
  return strokes.map((s) => {
    if (s.length < 3) return s;
    return s.map((pt, idx) => {
      if (idx === 0 || idx === s.length - 1) return pt;
      const prev = s[idx - 1];
      const next = s[idx + 1];
      return [
        Math.max(0.02, Math.min(0.98, pt[0] + ((prev[0] + next[0]) / 2 - pt[0]) * relax)),
        Math.max(0.04, Math.min(0.96, pt[1] + ((prev[1] + next[1]) / 2 - pt[1]) * relax)),
        pt[2],
      ];
    });
  });
}

function drawVariantAt(
  ctx: CanvasRenderingContext2D,
  variant: GlyphVariant,
  label: string,
  xLeft: number,
  yTop: number,
  sizePx: number,
  dna: HandwritingDNAStore,
  inkColor: string,
  isLearned: boolean,
  isMultiUnit: boolean,
  seed: number,
): number {
  const style = dna.styleDNA;
  const metrics = computeGlyphRenderMetrics({
    label,
    aspectRatio: variant.aspectRatio,
    baselineRatio: variant.baselineRatio,
    sizePx,
    styleDNA: style,
    isLearned,
    isMultiUnit,
  });
  const w = metrics.widthPx;
  const baseStrokeW = Math.max(2.0, sizePx * 0.075 * style.strokeWeight);
  const baselineShift = metrics.baselineShiftPx;
  const slantTan = Math.tan((metrics.effectiveSlantDeg * Math.PI) / 180);

  const strokes = isLearned ? variant.strokes : morphStrokes(variant.strokes, style.cornerSharpness);

  ctx.save();
  ctx.strokeStyle = inkColor;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const jitter = (idx: number) => (((seed * 31 + idx * 17) % 7) - 3) * 0.14 * style.baselineJitter;

  const minStrokeW = Math.max(1.1, baseStrokeW * 0.62);
  const maxStrokeW = baseStrokeW * 1.45;
  const clampW = (val: number) => Math.max(minStrokeW, Math.min(maxStrokeW, val));

  for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
    const pts = strokes[sIdx];
    if (pts.length === 0) continue;

    const mapped = pts.map(([nx, ny, pf], i) => {
      const py = yTop + ny * sizePx + baselineShift + jitter(i + 3 + sIdx * 7);
      const px =
        xLeft +
        nx * w +
        (0.74 - ny) * sizePx * slantTan * 0.5 +
        jitter(i + sIdx * 5);
      return { x: px, y: py, p: pf ?? 1 };
    });

    if (mapped.length === 1) {
      ctx.lineWidth = clampW(baseStrokeW * mapped[0].p);
      ctx.beginPath();
      ctx.moveTo(mapped[0].x, mapped[0].y);
      ctx.lineTo(mapped[0].x + 0.9, mapped[0].y + 0.9);
      ctx.stroke();
      continue;
    }

    // Compute segment lengths for natural pen velocity & entry/exit pressure taper
    const segLens: number[] = [];
    let totalLen = 0;
    for (let i = 0; i < mapped.length - 1; i++) {
      const len = Math.hypot(mapped[i + 1].x - mapped[i].x, mapped[i + 1].y - mapped[i].y);
      segLens.push(len);
      totalLen += len;
    }
    const meanLen = totalLen / Math.max(1, segLens.length);
    const lastSegIdx = mapped.length - 2;

    if (mapped.length === 2) {
      const p0 = mapped[0];
      const p1 = mapped[1];
      const mx = (p0.x + p1.x) / 2;
      const my = (p0.y + p1.y) / 2;
      ctx.lineWidth = clampW(baseStrokeW * p0.p * 0.84);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(mx, my);
      ctx.stroke();

      ctx.lineWidth = clampW(baseStrokeW * ((p0.p + p1.p) / 2) * 0.96);
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      continue;
    }

    for (let i = 0; i <= lastSegIdx; i++) {
      const p0 = mapped[i];
      const p1 = mapped[i + 1];
      const mx = (p0.x + p1.x) / 2;
      const my = (p0.y + p1.y) / 2;
      const segP = (p0.p + p1.p) / 2;
      const speedRatio = meanLen > 0.01 ? segLens[i] / meanLen : 1;
      const velocityFactor = Math.max(0.88, Math.min(1.14, 1.04 - (speedRatio - 1) * 0.14));
      const taperFactor = i === 0 ? 0.8 : i === lastSegIdx ? 0.84 : 1;

      ctx.lineWidth = clampW(baseStrokeW * segP * velocityFactor * taperFactor);
      ctx.beginPath();
      if (i === 0) {
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(mx, my);
      } else {
        const prev = mapped[i - 1];
        const prevMx = (prev.x + p0.x) / 2;
        const prevMy = (prev.y + p0.y) / 2;
        ctx.moveTo(prevMx, prevMy);
        ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
      }
      ctx.stroke();
    }

    const prev = mapped[mapped.length - 2];
    const last = mapped[mapped.length - 1];
    ctx.lineWidth = clampW(baseStrokeW * last.p * 0.72);
    ctx.beginPath();
    ctx.moveTo((prev.x + last.x) / 2, (prev.y + last.y) / 2);
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }

  ctx.restore();
  return w;
}

export interface ExportTokenGlyphLayout {
  label: string;
  widthPx: number;
  baselineShiftPx: number;
  effectiveSlantDeg: number;
  isLearned: boolean;
  isMultiUnit: boolean;
  kernPx: number;
}

export interface ExportTokenLayoutSummary {
  isLtr: boolean;
  totalWidthPx: number;
  charGapPx: number;
  glyphs: ExportTokenGlyphLayout[];
}

interface InternalExportTokenItem extends ExportTokenGlyphLayout {
  variant: GlyphVariant | null;
  seed: number;
}

function layoutExportToken(
  token: string,
  sizePx: number,
  dna: HandwritingDNAStore,
  seed: number,
): { isLtr: boolean; totalWidthPx: number; charGapPx: number; items: InternalExportTokenItem[] } {
  const isLtr = !HEBREW_CHAR.test(token) && LTR_CHAR.test(token);
  const regMod = computeRegisterModulation(dna.styleDNA, 0, !isLtr);
  const effectiveStyleDNA = {
    ...dna.styleDNA,
    slantDeg: Number((dna.styleDNA.slantDeg + regMod.slantDeltaDeg).toFixed(2)),
    widthScale: Number((dna.styleDNA.widthScale * regMod.widthMultiplier).toFixed(3)),
    baselineJitter: Number((dna.styleDNA.baselineJitter * regMod.jitterMultiplier).toFixed(3)),
  };
  const charGapPx = Number(
    (computeCharGapPx(sizePx, 'medium', dna.spacingMetrics) * regMod.spacingMultiplier).toFixed(2),
  );
  const allTokenCharsIncluded = Array.from(token).every((c) =>
    isCharCategoryIncluded(c, dna.styleDNA),
  );

  // 0. Personal Formula Vault (`formulaUnits`) parity with PersonalInkText
  if (allTokenCharsIncluded && !HEBREW_CHAR.test(token) && dna.formulaUnits) {
    const fKey = normalizeFormulaKey(token);
    const savedFormula = dna.formulaUnits[fKey];
    if (savedFormula && savedFormula.variants.length > 0) {
      const v = selectBestGlyphVariant(savedFormula.variants, seed);
      const metrics = computeGlyphRenderMetrics({
        label: token,
        aspectRatio: v.aspectRatio,
        baselineRatio: v.baselineRatio,
        sizePx,
        styleDNA: effectiveStyleDNA,
        isLearned: true,
        isMultiUnit: true,
      });
      return {
        isLtr: true,
        totalWidthPx: metrics.widthPx,
        charGapPx,
        items: [
          {
            label: token,
            variant: v,
            widthPx: metrics.widthPx,
            baselineShiftPx: metrics.baselineShiftPx,
            effectiveSlantDeg: metrics.effectiveSlantDeg,
            isLearned: true,
            isMultiUnit: true,
            kernPx: 0,
            seed,
          },
        ],
      };
    }
  }

  const cleanCore = normalizeWordToken(token);
  const wordEntry =
    allTokenCharsIncluded && cleanCore ? dna.wordUnits?.[cleanCore] : undefined;
  if (cleanCore && wordEntry && wordEntry.variants.length > 0 && token === cleanCore) {
    const v = synthesizeLivingMultiUnitVariant(wordEntry.variants, seed, effectiveStyleDNA);
    const metrics = computeGlyphRenderMetrics({
      label: token,
      aspectRatio: v.aspectRatio,
      baselineRatio: v.baselineRatio,
      sizePx,
      styleDNA: effectiveStyleDNA,
      isLearned: true,
      isMultiUnit: true,
    });
    return {
      isLtr,
      totalWidthPx: metrics.widthPx,
      charGapPx,
      items: [
        {
          label: token,
          variant: v,
          widthPx: metrics.widthPx,
          baselineShiftPx: metrics.baselineShiftPx,
          effectiveSlantDeg: metrics.effectiveSlantDeg,
          isLearned: true,
          isMultiUnit: true,
          kernPx: 0,
          seed,
        },
      ],
    };
  }

  const chars = Array.from(token);
  const items: InternalExportTokenItem[] = [];
  let i = 0;
  while (i < chars.length) {
    if (
      i + 1 < chars.length &&
      isCharCategoryIncluded(chars[i], dna.styleDNA) &&
      isCharCategoryIncluded(chars[i + 1], dna.styleDNA)
    ) {
      const pairStr = chars[i] + chars[i + 1];
      const pairEntry = dna.pairUnits?.[pairStr];
      if (pairEntry && pairEntry.variants.length > 0) {
        const v = synthesizeLivingMultiUnitVariant(pairEntry.variants, seed + i, effectiveStyleDNA);
        const metrics = computeGlyphRenderMetrics({
          label: pairStr,
          aspectRatio: v.aspectRatio,
          baselineRatio: v.baselineRatio,
          sizePx,
          styleDNA: effectiveStyleDNA,
          isLearned: true,
          isMultiUnit: true,
        });
        items.push({
          label: pairStr,
          variant: v,
          widthPx: metrics.widthPx,
          baselineShiftPx: metrics.baselineShiftPx,
          effectiveSlantDeg: metrics.effectiveSlantDeg,
          isLearned: true,
          isMultiUnit: true,
          kernPx: 0,
          seed: seed + i,
        });
        i += 2;
        continue;
      }
    }

    const ch = chars[i];
    if (!isCharCategoryIncluded(ch, dna.styleDNA)) {
      items.push({
        label: ch,
        variant: null,
        widthPx: Number((sizePx * 0.54).toFixed(2)),
        baselineShiftPx: 0,
        effectiveSlantDeg: 0,
        isLearned: false,
        isMultiUnit: false,
        kernPx: 0,
        seed: seed + i,
      });
      i++;
      continue;
    }

    const prevCh = chars[i - 1];
    const nextCh = chars[i + 1];
    const position: GlyphVariantContext['position'] =
      chars.length === 1 ? 'isolated' : i === 0 ? 'start' : i === chars.length - 1 ? 'end' : 'middle';
    const g = dna.glyphs[ch] || (/[A-Z]/.test(ch) ? dna.glyphs[ch.toLowerCase()] : undefined);
    const personalSynth =
      !g || !g.isUserLearned
        ? synthesizeMissingHebrewGlyph(ch, dna) || synthesizeMissingEnglishGlyph(ch, dna)
        : null;
    const mathCandidate = !personalSynth && (!g || !g.isUserLearned) ? synthesizeCompositeMathGlyph(ch, dna) : null;
    const mathSynth =
      mathCandidate && (mathCandidate.isDerivedFromUser || !g || g.variants.length === 0)
        ? mathCandidate
        : null;
    const synth = personalSynth || mathSynth;
    if ((g && g.variants.length > 0) || synth) {
      const variantContext: GlyphVariantContext = {
        ...(prevCh ? { prevChar: prevCh } : {}),
        ...(nextCh ? { nextChar: nextCh } : {}),
        position,
      };
      const hash = Math.abs(((seed + i) * 2654435761) ^ (ch.charCodeAt(0) * 97)) >>> 0;
      const v = synth
        ? synth.variant
        : synthesizeLivingGlyphVariant(g!, nextCh === ch ? hash + 1 : hash, {
            char: ch,
            context: variantContext,
            styleDNA: effectiveStyleDNA,
            isRtl: HEBREW_CHAR.test(ch),
          });
      const isLearned = synth ? synth.isDerivedFromUser : g!.isUserLearned;
      const metrics = computeGlyphRenderMetrics({
        label: ch,
        aspectRatio: v.aspectRatio,
        baselineRatio: v.baselineRatio,
        sizePx,
        styleDNA: effectiveStyleDNA,
        isLearned,
        isMultiUnit: false,
      });
      items.push({
        label: ch,
        variant: v,
        widthPx: metrics.widthPx,
        baselineShiftPx: metrics.baselineShiftPx,
        effectiveSlantDeg: metrics.effectiveSlantDeg,
        isLearned,
        isMultiUnit: false,
        kernPx: computeOpticalKernPx(ch, nextCh, sizePx),
        seed: seed + i,
      });
    } else {
      items.push({
        label: ch,
        variant: null,
        widthPx: Number((sizePx * 0.54).toFixed(2)),
        baselineShiftPx: 0,
        effectiveSlantDeg: effectiveStyleDNA.slantDeg,
        isLearned: false,
        isMultiUnit: false,
        kernPx: 0,
        seed: seed + i,
      });
    }
    i++;
  }

  let totalWidthPx = 0;
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const hasNext = idx < items.length - 1;
    totalWidthPx += item.widthPx + (hasNext ? charGapPx + item.kernPx : 0);
  }

  return {
    isLtr,
    totalWidthPx: Number(Math.max(0, totalWidthPx).toFixed(2)),
    charGapPx,
    items,
  };
}

/**
 * Pure layout inspector for export tokens so automated tests can assert 1:1 parity
 * between screen SVG synthesis (`PersonalInkText`) and PDF/PNG Canvas export (`exportPage`).
 */
export function layoutExportTokenForParity(
  token: string,
  sizePx: number,
  dna: HandwritingDNAStore,
  seed = 0,
): ExportTokenLayoutSummary {
  const layout = layoutExportToken(token, sizePx, dna, seed);
  return {
    isLtr: layout.isLtr,
    totalWidthPx: layout.totalWidthPx,
    charGapPx: layout.charGapPx,
    glyphs: layout.items.map(({ variant: _variant, seed: _seed, ...summary }) => summary),
  };
}

function hasSavedFormulaUnit(token: string, dna: HandwritingDNAStore): boolean {
  if (HEBREW_CHAR.test(token) || !dna.formulaUnits) return false;
  const fKey = normalizeFormulaKey(token);
  return Boolean(dna.formulaUnits[fKey]?.variants?.length);
}

function measureFlatTokenWidth(token: string, sizePx: number, dna: HandwritingDNAStore): number {
  return layoutExportToken(token, sizePx, dna, 0).totalWidthPx;
}

function measureMathNodesWidth(
  nodes: MathNode[],
  baseSizePx: number,
  dna: HandwritingDNAStore,
  scale = 1,
): number {
  let total = 0;
  const mathStyle = dna.styleDNA?.mathStyleDNA;
  for (const node of nodes) {
    if (node.type === 'text') {
      total += measureFlatTokenWidth(node.value, baseSizePx * scale, dna);
    } else if (node.type === 'fraction') {
      const fScale = Math.max(0.5, scale * 0.68);
      const numW = measureMathNodesWidth(node.num, baseSizePx, dna, fScale);
      const denW = measureMathNodesWidth(node.den, baseSizePx, dna, fScale);
      const overhangMul = 1 + (mathStyle?.fracBarOverhangRatio ?? 0.1) * 1.4;
      total += Math.max(22, Math.max(numW, denW) * overhangMul + 10);
    } else if (node.type === 'sqrt') {
      const innerScale = Math.max(0.6, scale * 0.86);
      const innerW = measureMathNodesWidth(node.content, baseSizePx, dna, innerScale);
      const hookW = Math.round(baseSizePx * scale * 0.48);
      total += hookW + innerW + 8;
    } else if (node.type === 'bigop') {
      const limScale = Math.max(0.45, scale * 0.56);
      const symScale = node.symbol === 'lim' ? scale * 0.92 : scale * 1.08;
      const symW = measureFlatTokenWidth(node.symbol, baseSizePx * symScale, dna);
      const subW = node.sub ? measureMathNodesWidth(node.sub, baseSizePx, dna, limScale) : 0;
      const supW = node.sup ? measureMathNodesWidth(node.sup, baseSizePx, dna, limScale) : 0;
      total += Math.max(symW, subW, supW) + 6;
    } else if (node.type === 'script') {
      const supScale = Math.max(0.5, scale * (mathStyle?.supScale ?? 0.64));
      const subScale = Math.max(0.5, scale * (mathStyle?.subScale ?? 0.64));
      const baseW = measureMathNodesWidth(node.base, baseSizePx, dna, scale);
      const supW = node.sup ? measureMathNodesWidth(node.sup, baseSizePx, dna, supScale) : 0;
      const subW = node.sub ? measureMathNodesWidth(node.sub, baseSizePx, dna, subScale) : 0;
      total += baseW + Math.max(supW, subW) + 2;
    }
  }
  return total;
}

function drawFlatTokenAtLeft(
  ctx: CanvasRenderingContext2D,
  token: string,
  leftX: number,
  yTop: number,
  sizePx: number,
  dna: HandwritingDNAStore,
  inkColor: string,
  seed: number,
): number {
  const layout = layoutExportToken(token, sizePx, dna, seed);
  let cursorX = leftX;
  for (let idx = 0; idx < layout.items.length; idx++) {
    const item = layout.items[idx];
    const hasNext = idx < layout.items.length - 1;
    if (item.variant) {
      drawVariantAt(
        ctx,
        item.variant,
        item.label,
        cursorX,
        yTop,
        sizePx,
        dna,
        inkColor,
        item.isLearned,
        item.isMultiUnit,
        item.seed,
      );
    } else {
      ctx.fillStyle = inkColor;
      ctx.font = `${Math.round(sizePx * 0.8)}px "Heebo", sans-serif`;
      ctx.fillText(item.label, cursorX, yTop + sizePx * 0.74);
    }
    cursorX += item.widthPx + (hasNext ? layout.charGapPx + item.kernPx : 0);
  }
  return layout.totalWidthPx;
}

function drawMathNodesAtLeft(
  ctx: CanvasRenderingContext2D,
  nodes: MathNode[],
  leftX: number,
  baselineY: number,
  baseSizePx: number,
  dna: HandwritingDNAStore,
  inkColor: string,
  seed: number,
  scale = 1,
): number {
  let cursorX = leftX;
  const mathStyle = dna.styleDNA?.mathStyleDNA;
  const weight = dna.styleDNA?.strokeWeight ?? 1;

  for (let idx = 0; idx < nodes.length; idx++) {
    const node = nodes[idx];
    const curSize = baseSizePx * scale;

    if (node.type === 'text') {
      const yTop = baselineY - curSize * 0.74;
      cursorX += drawFlatTokenAtLeft(ctx, node.value, cursorX, yTop, curSize, dna, inkColor, seed + idx * 7);
      continue;
    }

    if (node.type === 'fraction') {
      const fScale = Math.max(0.5, scale * 0.68);
      const fSize = baseSizePx * fScale;
      const numW = measureMathNodesWidth(node.num, baseSizePx, dna, fScale);
      const denW = measureMathNodesWidth(node.den, baseSizePx, dna, fScale);
      const overhangMul = 1 + (mathStyle?.fracBarOverhangRatio ?? 0.1) * 1.4;
      const boxW = Math.max(22, Math.max(numW, denW) * overhangMul + 10);
      const barY = baselineY - curSize * 0.28;

      // Numerator above bar
      drawMathNodesAtLeft(
        ctx,
        node.num,
        cursorX + (boxW - numW) * 0.5,
        barY - fSize * 0.22,
        baseSizePx,
        dna,
        inkColor,
        seed + idx * 11 + 1,
        fScale,
      );

      // Organic hand-drawn fraction bar
      ctx.save();
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = Math.max(1.5, curSize * 0.062 * weight);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cursorX + 2, barY + 0.4);
      ctx.quadraticCurveTo(cursorX + boxW * 0.5, barY - 0.8, cursorX + boxW - 2, barY + 0.2);
      ctx.stroke();
      ctx.restore();

      // Denominator below bar
      drawMathNodesAtLeft(
        ctx,
        node.den,
        cursorX + (boxW - denW) * 0.5,
        barY + fSize * 0.82,
        baseSizePx,
        dna,
        inkColor,
        seed + idx * 13 + 2,
        fScale,
      );

      cursorX += boxW;
      continue;
    }

    if (node.type === 'sqrt') {
      const innerScale = Math.max(0.6, scale * 0.86);
      const innerW = measureMathNodesWidth(node.content, baseSizePx, dna, innerScale);
      const hookW = Math.round(curSize * 0.48);
      const topRoofY = baselineY - curSize * 0.68;

      ctx.save();
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = Math.max(1.5, curSize * 0.068 * weight);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cursorX + 1, baselineY - curSize * 0.28);
      ctx.lineTo(cursorX + hookW * 0.28, baselineY - curSize * 0.34);
      ctx.lineTo(cursorX + hookW * 0.55, baselineY + curSize * 0.04);
      ctx.lineTo(cursorX + hookW, topRoofY);
      ctx.quadraticCurveTo(cursorX + hookW + innerW * 0.5, topRoofY - 1.2, cursorX + hookW + innerW + 5, topRoofY + 0.4);
      ctx.lineTo(cursorX + hookW + innerW + 6, topRoofY + curSize * 0.1);
      ctx.stroke();
      ctx.restore();

      drawMathNodesAtLeft(
        ctx,
        node.content,
        cursorX + hookW + 3,
        baselineY,
        baseSizePx,
        dna,
        inkColor,
        seed + idx * 17 + 3,
        innerScale,
      );

      cursorX += hookW + innerW + 8;
      continue;
    }

    if (node.type === 'bigop') {
      const limScale = Math.max(0.45, scale * 0.56);
      const symScale = node.symbol === 'lim' ? scale * 0.92 : scale * 1.08;
      const symSize = baseSizePx * symScale;
      const limSize = baseSizePx * limScale;
      const symW = measureFlatTokenWidth(node.symbol, symSize, dna);
      const subW = node.sub ? measureMathNodesWidth(node.sub, baseSizePx, dna, limScale) : 0;
      const supW = node.sup ? measureMathNodesWidth(node.sup, baseSizePx, dna, limScale) : 0;
      const colW = Math.max(symW, subW, supW) + 6;

      drawFlatTokenAtLeft(
        ctx,
        node.symbol,
        cursorX + (colW - symW) * 0.5,
        baselineY - symSize * 0.74,
        symSize,
        dna,
        inkColor,
        seed + idx * 19,
      );

      if (node.sup) {
        drawMathNodesAtLeft(
          ctx,
          node.sup,
          cursorX + (colW - supW) * 0.5,
          baselineY - symSize * 0.78,
          baseSizePx,
          dna,
          inkColor,
          seed + idx * 23 + 1,
          limScale,
        );
      }
      if (node.sub) {
        drawMathNodesAtLeft(
          ctx,
          node.sub,
          cursorX + (colW - subW) * 0.5,
          baselineY + limSize * 0.72,
          baseSizePx,
          dna,
          inkColor,
          seed + idx * 29 + 2,
          limScale,
        );
      }

      cursorX += colW;
      continue;
    }

    if (node.type === 'script') {
      const supScale = Math.max(0.5, scale * (mathStyle?.supScale ?? 0.64));
      const subScale = Math.max(0.5, scale * (mathStyle?.subScale ?? 0.64));
      const supRaise = mathStyle?.supRaiseEm ?? 0.38;
      const subDrop = mathStyle?.subDropEm ?? 0.22;

      const baseW = drawMathNodesAtLeft(
        ctx,
        node.base,
        cursorX,
        baselineY,
        baseSizePx,
        dna,
        inkColor,
        seed + idx * 31,
        scale,
      );
      cursorX += baseW + 1;

      const supW = node.sup
        ? drawMathNodesAtLeft(
            ctx,
            node.sup,
            cursorX,
            baselineY - curSize * supRaise,
            baseSizePx,
            dna,
            inkColor,
            seed + idx * 37 + 1,
            supScale,
          )
        : 0;
      const subW = node.sub
        ? drawMathNodesAtLeft(
            ctx,
            node.sub,
            cursorX,
            baselineY + curSize * subDrop,
            baseSizePx,
            dna,
            inkColor,
            seed + idx * 41 + 2,
            subScale,
          )
        : 0;

      cursorX += Math.max(supW, subW) + 1;
    }
  }

  return cursorX - leftX;
}

function measureTokenWidth(token: string, sizePx: number, dna: HandwritingDNAStore): number {
  if (!hasSavedFormulaUnit(token, dna) && has2DMathStructure(token)) {
    const punctMatch = token.match(/^(.+?)([.,:;!?]+)$/);
    const mathCore = punctMatch ? punctMatch[1] : token;
    const trailing = punctMatch ? punctMatch[2] : '';
    const ast = parseMathExpression(mathCore);
    if (ast.some((n) => n.type !== 'text')) {
      const astW = measureMathNodesWidth(ast, sizePx, dna, 1);
      const trailW = trailing ? measureFlatTokenWidth(trailing, sizePx, dna) : 0;
      return Number((astW + trailW).toFixed(2));
    }
  }
  return layoutExportToken(token, sizePx, dna, 0).totalWidthPx;
}

function drawTokenAt(
  ctx: CanvasRenderingContext2D,
  token: string,
  rightEdgeX: number,
  yTop: number,
  sizePx: number,
  dna: HandwritingDNAStore,
  inkColor: string,
  seed: number,
): number {
  if (!hasSavedFormulaUnit(token, dna) && has2DMathStructure(token)) {
    const punctMatch = token.match(/^(.+?)([.,:;!?]+)$/);
    const mathCore = punctMatch ? punctMatch[1] : token;
    const trailing = punctMatch ? punctMatch[2] : '';
    const ast = parseMathExpression(mathCore);
    if (ast.some((n) => n.type !== 'text')) {
      const totalW = measureTokenWidth(token, sizePx, dna);
      const startLeftX = rightEdgeX - totalW;
      const baselineY = yTop + sizePx * 0.74;
      const drawnMathW = drawMathNodesAtLeft(ctx, ast, startLeftX, baselineY, sizePx, dna, inkColor, seed, 1);
      if (trailing) {
        drawFlatTokenAtLeft(ctx, trailing, startLeftX + drawnMathW + 1, yTop, sizePx, dna, inkColor, seed + 9);
      }
      return totalW;
    }
  }

  const layout = layoutExportToken(token, sizePx, dna, seed);
  const startLeftX = rightEdgeX - layout.totalWidthPx;

  if (layout.isLtr) {
    let cursorX = startLeftX;
    for (let idx = 0; idx < layout.items.length; idx++) {
      const item = layout.items[idx];
      const hasNext = idx < layout.items.length - 1;
      if (item.variant) {
        drawVariantAt(
          ctx,
          item.variant,
          item.label,
          cursorX,
          yTop,
          sizePx,
          dna,
          inkColor,
          item.isLearned,
          item.isMultiUnit,
          item.seed,
        );
      } else {
        ctx.fillStyle = inkColor;
        ctx.font = `${Math.round(sizePx * 0.8)}px "Heebo", sans-serif`;
        ctx.fillText(item.label, cursorX, yTop + sizePx * 0.74);
      }
      cursorX += item.widthPx + (hasNext ? layout.charGapPx + item.kernPx : 0);
    }
  } else {
    let cursorRight = rightEdgeX;
    for (let idx = 0; idx < layout.items.length; idx++) {
      const item = layout.items[idx];
      const hasNext = idx < layout.items.length - 1;
      if (item.variant) {
        drawVariantAt(
          ctx,
          item.variant,
          item.label,
          cursorRight - item.widthPx,
          yTop,
          sizePx,
          dna,
          inkColor,
          item.isLearned,
          item.isMultiUnit,
          item.seed,
        );
      } else {
        ctx.fillStyle = inkColor;
        ctx.font = `${Math.round(sizePx * 0.78)}px "Heebo", sans-serif`;
        ctx.fillText(item.label, cursorRight - sizePx * 0.5, yTop + sizePx * 0.74);
      }
      cursorRight -= item.widthPx + (hasNext ? layout.charGapPx + item.kernPx : 0);
    }
  }
  return layout.totalWidthPx;
}

function drawWrappedInkParagraph(
  ctx: CanvasRenderingContext2D,
  text: string,
  startRowIdx: number,
  sizePx: number,
  dna: HandwritingDNAStore,
  lineStep = 48,
  inkColor = '#153528',
  centered = false,
  customRightPad = RIGHT_PAD,
  customLeftPad = LEFT_PAD,
): number {
  if (!text.trim()) return startRowIdx;
  const maxWidth = A4_WIDTH - customRightPad - customLeftPad;
  const rawParagraphs = text.split('\n');
  const wordGap = computeWordGapPx(sizePx, 'medium', dna.styleDNA, dna.spacingMetrics);

  const lines: string[][] = [];
  for (const para of rawParagraphs) {
    const words = collapseSpacedFractions(para).trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push([]);
      continue;
    }
    let currentLine: string[] = [];
    let currentW = 0;

    for (const w of words) {
      const ww = measureTokenWidth(w, sizePx, dna);
      if (currentLine.length > 0 && currentW + wordGap + ww > maxWidth) {
        lines.push(currentLine);
        currentLine = [w];
        currentW = ww;
      } else {
        currentLine.push(w);
        currentW += (currentLine.length > 1 ? wordGap : 0) + ww;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);
  }

  let row = startRowIdx;
  for (let lIdx = 0; lIdx < lines.length; lIdx++) {
    const lineTokens = lines[lIdx];
    const lineYBottom = TOP_MARGIN_Y + row * lineStep;
    const yTop = lineYBottom - sizePx * 0.76;
    if (yTop > A4_HEIGHT - 120) break;

    if (lineTokens.length > 0) {
      const lineText = lineTokens.join(' ');
      const { isBaseRtl, visualLtrTokens } = orderLineTokensVisualLtr(lineText);
      const bidiTransitionBonus = Math.round(sizePx * 0.14);

      let totalLineW = 0;
      const measuredWidths = visualLtrTokens.map((entry, idx) => {
        const w = measureTokenWidth(entry.token, sizePx, dna);
        const gapAfter =
          idx < visualLtrTokens.length - 1
            ? wordGap + (entry.runTransitionAfter ? bidiTransitionBonus : 0)
            : 0;
        totalLineW += w + gapAfter;
        return { w, gapAfter };
      });

      const isLtrLine = !isBaseRtl && (getCurrentLanguage() === 'en' || LTR_CHAR.test(lineText));
      let cursorLeft = centered
        ? customLeftPad + maxWidth / 2 - totalLineW / 2
        : isLtrLine
          ? customLeftPad
          : A4_WIDTH - customRightPad - totalLineW;

      for (let tIdx = 0; tIdx < visualLtrTokens.length; tIdx++) {
        const { w, gapAfter } = measuredWidths[tIdx];
        drawTokenAt(
          ctx,
          visualLtrTokens[tIdx].token,
          cursorLeft + w,
          yTop,
          sizePx,
          dna,
          inkColor,
          row * 31 + tIdx * 11,
        );
        cursorLeft += w + gapAfter;
      }
    }
    row += sizePx >= lineStep * 0.78 ? 2 : 1;
  }

  return row;
}

function drawEquationBox(
  ctx: CanvasRenderingContext2D,
  equation: string,
  rowIdx: number,
  dna: HandwritingDNAStore,
  lineStep = 48,
  settings: PaperSettings = DEFAULT_PAPER_SETTINGS,
): number {
  if (!equation.trim()) return rowIdx;
  const palette = getPaperPalette(settings.tone);
  const boxTop = TOP_MARGIN_Y + rowIdx * lineStep - 26;
  const boxH = 74;
  const boxW = Math.min(760, Math.max(340, measureTokenWidth(equation, 34, dna) + 120));
  const boxLeft = (A4_WIDTH - boxW) / 2;

  ctx.save();
  ctx.fillStyle = palette.eqBoxBg;
  ctx.strokeStyle = palette.eqBoxBorder;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(boxLeft, boxTop, boxW, boxH, 18);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const eqWidth = measureTokenWidth(equation, 34, dna);
  drawTokenAt(
    ctx,
    equation,
    A4_WIDTH / 2 + eqWidth / 2,
    boxTop + 18,
    34,
    dna,
    palette.formulaInk,
    77,
  );
  return rowIdx + 2;
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  subtitle: string,
  settings: PaperSettings = DEFAULT_PAPER_SETTINGS,
  pageNumberLabel?: string,
) {
  const palette = getPaperPalette(settings.tone);
  const lang = getCurrentLanguage();
  const brand = translateBilingual('כתב-לי', 'Ketav-Li', lang);
  ctx.save();
  ctx.fillStyle = palette.mutedText;
  ctx.font = '500 18px "Heebo", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${brand} · ${subtitle}`.slice(0, 62), LEFT_PAD, A4_HEIGHT - 36);
  if (pageNumberLabel) {
    ctx.textAlign = 'center';
    ctx.font = '600 17px "Heebo", sans-serif';
    ctx.fillText(pageNumberLabel, A4_WIDTH / 2, A4_HEIGHT - 36);
    ctx.font = '500 18px "Heebo", sans-serif';
  }
  ctx.textAlign = 'right';
  ctx.fillText(
    new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'he-IL'),
    A4_WIDTH - RIGHT_PAD,
    A4_HEIGHT - 36,
  );
  ctx.restore();
}

function triggerPngDownload(canvas: HTMLCanvasElement, filename: string) {
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function drawBlocksSequenceOnCanvas(
  ctx: CanvasRenderingContext2D,
  blocks: ConvertedDocBlock[],
  startRowIdx: number,
  dna: HandwritingDNAStore,
  step: number,
  settings: PaperSettings,
  contentRightPad: number,
  contentLeftPad: number,
  visualTheme: DocumentVisualTheme = 'warm-editorial',
): number {
  const palette = getPaperPalette(settings.tone);
  const visualPalette = resolveDocumentVisualPalette(visualTheme, settings.tone);
  let row = startRowIdx;
  const maxContentW = A4_WIDTH - contentRightPad - contentLeftPad;

  const resolveBlockInk = (block: ConvertedDocBlock, fallback: string) =>
    block.inkTone && visualPalette.inks[block.inkTone] ? visualPalette.inks[block.inkTone] : fallback;

  const drawOrganicHighlightBand = (fromRow: number, toRow: number, colorKey?: ConvertedDocBlock['highlightColor']) => {
    if (!colorKey) return;
    const hl = visualPalette.highlights[colorKey];
    if (!hl) return;
    const rowsCount = Math.max(1, toRow - fromRow);
    ctx.save();
    ctx.fillStyle = hl.fill;
    for (let i = 0; i < rowsCount; i += 1) {
      const bandTop = TOP_MARGIN_Y + (fromRow + i - 1) * step + step * 0.24;
      const bandH = step * 0.68;
      ctx.beginPath();
      ctx.roundRect(contentLeftPad + 4, bandTop, maxContentW - 8, bandH, 10);
      ctx.fill();
    }
    ctx.restore();
  };

  for (const block of blocks) {
    if (TOP_MARGIN_Y + row * step > A4_HEIGHT - 130) break;

    if (block.type === 'heading' && block.text?.trim()) {
      row = drawWrappedInkParagraph(
        ctx,
        block.text.trim(),
        row,
        38,
        dna,
        step,
        resolveBlockInk(block, visualPalette.inks.indigo),
        true,
        contentRightPad,
        contentLeftPad,
      );
      ctx.save();
      ctx.strokeStyle = visualPalette.headingUnderlinePrimary;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const lineY = TOP_MARGIN_Y + (row - 1) * step + 10;
      const centerX = contentLeftPad + maxContentW / 2;
      ctx.moveTo(centerX - 135, lineY);
      ctx.lineTo(centerX + 135, lineY - 3);
      ctx.stroke();
      ctx.restore();
      row += 1;
    } else if (block.type === 'subheading' && block.text?.trim()) {
      const startRow = row;
      row = drawWrappedInkParagraph(
        ctx,
        block.text.trim(),
        row,
        30,
        dna,
        step,
        resolveBlockInk(block, visualPalette.inks.emerald),
        false,
        contentRightPad,
        contentLeftPad,
      );
      if (block.highlightColor) {
        ctx.save();
        ctx.globalCompositeOperation = settings.tone === 'night' ? 'screen' : 'multiply';
        drawOrganicHighlightBand(startRow, row, block.highlightColor);
        ctx.restore();
      }
    } else if (block.type === 'paragraph' && block.text?.trim()) {
      const startRow = row;
      row = drawWrappedInkParagraph(
        ctx,
        formatSmartLineBreaks(block.text, true),
        row,
        26,
        dna,
        step,
        resolveBlockInk(block, visualPalette.inks.default),
        false,
        contentRightPad,
        contentLeftPad,
      );
      if (block.highlightColor) {
        ctx.save();
        ctx.globalCompositeOperation = settings.tone === 'night' ? 'screen' : 'multiply';
        drawOrganicHighlightBand(startRow, row, block.highlightColor);
        ctx.restore();
      }
    } else if ((block.type === 'bullets' || block.type === 'numbered') && Array.isArray(block.items)) {
      const bulletInk = resolveBlockInk(block, visualPalette.inks.default);
      block.items.forEach((item, idx) => {
        if (!item?.trim()) return;
        const prefix = block.type === 'numbered' ? `${idx + 1}. ` : '• ';
        row = drawWrappedInkParagraph(
          ctx,
          `${prefix}${formatSmartLineBreaks(item, true)}`,
          row,
          25,
          dna,
          step,
          bulletInk,
          false,
          contentRightPad,
          contentLeftPad,
        );
      });
    } else if (block.type === 'formula' && block.formula?.trim()) {
      row = drawEquationBox(ctx, block.formula.trim(), row, dna, step, settings);
    } else if (block.type === 'callout' && (block.text?.trim() || block.calloutTitle?.trim())) {
      const startRow = row;
      const calloutInk = resolveBlockInk(block, visualPalette.inks.indigo);
      if (block.calloutTitle?.trim()) {
        row = drawWrappedInkParagraph(
          ctx,
          block.calloutTitle.trim(),
          row,
          26,
          dna,
          step,
          calloutInk,
          false,
          contentRightPad + 16,
          contentLeftPad + 16,
        );
      }
      if (block.text?.trim()) {
        row = drawWrappedInkParagraph(
          ctx,
          formatSmartLineBreaks(block.text, true),
          row,
          24,
          dna,
          step,
          visualPalette.inks.default,
          false,
          contentRightPad + 16,
          contentLeftPad + 16,
        );
      }
      const boxTop = TOP_MARGIN_Y + (startRow - 1) * step + 10;
      const boxH = Math.max(step, (row - startRow) * step + 8);
      const hl = block.highlightColor ? visualPalette.highlights[block.highlightColor] : undefined;
      ctx.save();
      ctx.strokeStyle = hl?.border || palette.noteCardBorder;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(contentLeftPad, boxTop, maxContentW, boxH);
      ctx.restore();
    } else if (block.type === 'table' && (block.headers?.length || block.rows?.length)) {
      const headers = Array.isArray(block.headers) ? block.headers : [];
      const rows = Array.isArray(block.rows) ? block.rows : [];
      const colCount = Math.max(headers.length, ...rows.map((r) => r?.length || 0), 1);
      const colW = maxContentW / colCount;
      const allRows = headers.length > 0 ? [headers, ...rows] : rows;

      for (let rIdx = 0; rIdx < allRows.length; rIdx++) {
        const tableY = TOP_MARGIN_Y + row * step;
        if (tableY > A4_HEIGHT - 120) break;
        const rowTop = tableY - step + 6;
        if (headers.length > 0 && rIdx === 0) {
          ctx.save();
          ctx.fillStyle = palette.eqBoxBg;
          ctx.fillRect(contentLeftPad, rowTop, maxContentW, step);
          ctx.restore();
        }
        ctx.save();
        ctx.strokeStyle = palette.borderColor;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(contentLeftPad, rowTop, maxContentW, step);
        ctx.restore();

        const cells = allRows[rIdx] || [];
        for (let cIdx = 0; cIdx < colCount; cIdx++) {
          const cellText = String(cells[cIdx] ?? '').trim();
          const cellRight = A4_WIDTH - contentRightPad - cIdx * colW - 12;
          if (cellText) {
            drawTokenAt(
              ctx,
              cellText.slice(0, 26),
              cellRight,
              rowTop + Math.max(6, (step - 24) * 0.45),
              21,
              dna,
              headers.length > 0 && rIdx === 0 ? palette.headingInk : palette.ink,
              row * 17 + cIdx,
            );
          }
        }
        row += 1;
      }
      row += 1;
    } else if (block.type === 'diagram' && block.diagram) {
      if (block.diagram.title?.trim()) {
        row = drawWrappedInkParagraph(
          ctx,
          block.diagram.title.trim(),
          row,
          24,
          dna,
          step,
          palette.headingInk,
          false,
          contentRightPad,
          contentLeftPad,
        );
      }
      const diagBoxH = step * 5;
      const diagBoxTop = TOP_MARGIN_Y + (row - 1) * step + 10;
      const diagBoxLeft = contentLeftPad + 16;
      const diagBoxW = maxContentW - 32;

      if (diagBoxTop + diagBoxH < A4_HEIGHT - 90) {
        ctx.save();
        ctx.fillStyle = palette.noteCardBg;
        ctx.strokeStyle = palette.borderColor;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 5]);
        ctx.fillRect(diagBoxLeft, diagBoxTop, diagBoxW, diagBoxH);
        ctx.strokeRect(diagBoxLeft, diagBoxTop, diagBoxW, diagBoxH);
        ctx.restore();

        drawDiagramPrimitivesOnCanvas(
          ctx,
          block.diagram,
          diagBoxLeft,
          diagBoxTop,
          diagBoxW,
          diagBoxH,
          settings.tone,
        );

        for (let lIdx = 0; lIdx < (block.diagram.labels || []).length; lIdx++) {
          const lbl = block.diagram.labels[lIdx];
          const lx = diagBoxLeft + (Math.max(5, Math.min(95, lbl.x)) / 100) * diagBoxW;
          const ly = diagBoxTop + (Math.max(8, Math.min(92, lbl.y)) / 100) * diagBoxH - 12;
          const lColor =
            lbl.tone === 'accent'
              ? getDiagramStrokeColor('accent', settings.tone)
              : lbl.tone === 'secondary'
                ? getDiagramStrokeColor('secondary', settings.tone)
                : lbl.tone === 'muted'
                  ? palette.mutedText
                  : palette.ink;
          const tw = measureTokenWidth(lbl.text, 20, dna);
          const rightEdge =
            lbl.align === 'left' ? lx + tw : lbl.align === 'right' ? lx : lx + tw / 2;
          drawTokenAt(ctx, lbl.text, rightEdge, ly, 20, dna, lColor, lIdx * 13);
        }
        row += 5;
        if (block.diagram.caption?.trim()) {
          row = drawWrappedInkParagraph(
            ctx,
            block.diagram.caption.trim(),
            row,
            21,
            dna,
            step,
            palette.mutedText,
            true,
            contentRightPad,
            contentLeftPad,
          );
        }
      }
    }
  }

  return row;
}

export function exportDocumentAsPng(
  doc: ConvertedDocContent,
  dna: HandwritingDNAStore,
  paperSettings: PaperSettings = DEFAULT_PAPER_SETTINGS,
) {
  const canvas = document.createElement('canvas');
  canvas.width = A4_WIDTH;
  canvas.height = A4_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isEn = getCurrentLanguage() === 'en';
  const palette = getPaperPalette(paperSettings.tone);
  const step = getExportLineStep(paperSettings.density);
  const contentRightPad = !isEn && paperSettings.style === 'cornell' ? 375 : isEn ? LEFT_PAD : RIGHT_PAD;
  const contentLeftPad = isEn && paperSettings.style === 'cornell' ? 375 : isEn ? RIGHT_PAD : LEFT_PAD;

  drawNotebookSheetBackground(ctx, paperSettings);

  let row = 1;
  if (Array.isArray(doc.blocks) && doc.blocks.length > 0) {
    drawBlocksSequenceOnCanvas(ctx, doc.blocks, row, dna, step, paperSettings, contentRightPad, contentLeftPad);
  } else {
    row = drawWrappedInkParagraph(
      ctx,
      doc.title || translateBilingual('סיכום מסמך', 'Document Summary'),
      row,
      40,
      dna,
      step,
      palette.headingInk,
      true,
      contentRightPad,
      contentLeftPad,
    );
    ctx.save();
    ctx.strokeStyle = '#84CC16';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(A4_WIDTH / 2 - 140, TOP_MARGIN_Y + (row - 1) * step + 10);
    ctx.lineTo(A4_WIDTH / 2 + 140, TOP_MARGIN_Y + (row - 1) * step + 6);
    ctx.stroke();
    ctx.restore();

    row += 1;
    if (doc.introParagraph) {
      row = drawWrappedInkParagraph(
        ctx,
        formatSmartLineBreaks(doc.introParagraph, true),
        row,
        27,
        dna,
        step,
        palette.ink,
        false,
        contentRightPad,
        contentLeftPad,
      );
      row += 1;
    }
    if (doc.equation) {
      row = drawEquationBox(ctx, doc.equation, row, dna, step, paperSettings);
    }
    if (doc.detailParagraph) {
      row = drawWrappedInkParagraph(
        ctx,
        formatSmartLineBreaks(doc.detailParagraph, true),
        row,
        27,
        dna,
        step,
        palette.ink,
        false,
        contentRightPad,
        contentLeftPad,
      );
    }
    if (doc.diagramCaption) {
      row += 1;
      drawWrappedInkParagraph(
        ctx,
        `${translateBilingual('תרשים', 'Diagram')}: ${doc.diagramCaption}`,
        row,
        24,
        dna,
        step,
        palette.mutedText,
        false,
        contentRightPad,
        contentLeftPad,
      );
    }
  }

  drawFooter(ctx, doc.title || translateBilingual('מסמך בכתב יד אישי', 'Personal Handwritten Document'), paperSettings);
  const slug = (doc.title || 'document').replace(/[^\w\u0590-\u05FF-]+/g, '_').slice(0, 30);
  triggerPngDownload(canvas, `ketavli-${slug}.png`);
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCleanedShapesOnExportCanvas(
  ctx: CanvasRenderingContext2D,
  shapes: NotebookPage['cleanedShapes'],
  scaleX: number,
  scaleY: number,
  palette: ReturnType<typeof getPaperPalette>,
  hasPdfBackground: boolean,
) {
  if (!Array.isArray(shapes) || shapes.length === 0) return;
  const strokeScale = (scaleX + scaleY) / 2;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const shape of shapes) {
    const color =
      !hasPdfBackground && palette.isDark && shape.color === '#0D2B20'
        ? palette.ink
        : shape.color || palette.ink;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1 * strokeScale;

    if (shape.kind === 'line' || shape.kind === 'arrow') {
      const x1 = shape.x1 * scaleX;
      const y1 = shape.y1 * scaleY;
      const x2 = shape.x2 * scaleX;
      const y2 = shape.y2 * scaleY;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      if (shape.kind === 'arrow') {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = 11 * strokeScale;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLen * Math.cos(angle - Math.PI / 6),
          y2 - headLen * Math.sin(angle - Math.PI / 6),
        );
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLen * Math.cos(angle + Math.PI / 6),
          y2 - headLen * Math.sin(angle + Math.PI / 6),
        );
        ctx.stroke();
      }
    } else if (shape.kind === 'rect') {
      const rx = Math.min(shape.x1, shape.x2) * scaleX;
      const ry = Math.min(shape.y1, shape.y2) * scaleY;
      const rw = Math.abs(shape.x2 - shape.x1) * scaleX;
      const rh = Math.abs(shape.y2 - shape.y1) * scaleY;
      ctx.strokeRect(rx, ry, rw, rh);
    } else if (shape.kind === 'circle') {
      ctx.beginPath();
      ctx.ellipse(
        shape.cx * scaleX,
        shape.cy * scaleY,
        Math.max(2, shape.r * scaleX),
        Math.max(2, shape.r * scaleY),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCalligraphicStrokesOnExportCanvas(
  ctx: CanvasRenderingContext2D,
  strokes: NotebookPage['strokes'],
  palette: ReturnType<typeof getPaperPalette>,
  hasPdfBackground: boolean,
) {
  if (!Array.isArray(strokes) || strokes.length === 0) return;

  let maxX = 0;
  let maxY = 0;
  for (const st of strokes) {
    for (const pt of st.points) {
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  // NotebookScreen canvas uses the exact 818 x 1157 A4 logical coordinate frame.
  // Only fall back to dynamic bounding-box scaling if legacy strokes exceed sheet bounds.
  const fitsA4LogicalFrame = hasPdfBackground || (maxX <= 860 && maxY <= 1220);
  let scaleX = A4_WIDTH / 818;
  let scaleY = A4_HEIGHT / 1157;
  let offsetX = 0;
  let offsetY = 0;

  if (!fitsA4LogicalFrame) {
    const fit = Math.min(
      (A4_WIDTH - 120) / Math.max(800, maxX),
      (A4_HEIGHT - 160) / Math.max(520, maxY),
    );
    scaleX = fit;
    scaleY = fit;
    offsetX = 60;
    offsetY = 90;
  }

  const strokeScale = (scaleX + scaleY) / 2;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const st of strokes) {
    const pts = st.points;
    if (pts.length === 0) continue;

    const strokeColor =
      !hasPdfBackground && palette.isDark && st.color === '#0D2B20'
        ? palette.ink
        : st.color || palette.ink;
    const opacity = typeof st.opacity === 'number' ? st.opacity : 1;
    const isHighlight = opacity < 0.6;
    const baseW = (st.width || 2.4) * strokeScale;

    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.globalAlpha = opacity;

    const mapX = (x: number) => offsetX + x * scaleX;
    const mapY = (y: number) => offsetY + y * scaleY;
    const getPtWidth = (pVal?: number) => {
      if (isHighlight) return baseW;
      const pressure = typeof pVal === 'number' && pVal > 0 ? pVal : 0.5;
      return Math.max(1.2, baseW * (0.62 + pressure * 0.72));
    };

    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(mapX(pts[0].x), mapY(pts[0].y), getPtWidth(pts[0].p) / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    if (isHighlight) {
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(mapX(pts[0].x), mapY(pts[0].y));
      for (let i = 1; i < pts.length - 1; i++) {
        const xc = mapX((pts[i].x + pts[i + 1].x) / 2);
        const yc = mapY((pts[i].y + pts[i + 1].y) / 2);
        ctx.quadraticCurveTo(mapX(pts[i].x), mapY(pts[i].y), xc, yc);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(mapX(last.x), mapY(last.y));
      ctx.stroke();
      continue;
    }

    let prevMidX = mapX(pts[0].x);
    let prevMidY = mapY(pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const curr = pts[i];
      const prev = pts[i - 1];
      const nextMidX = i < pts.length - 1 ? mapX((prev.x + curr.x) / 2) : mapX(curr.x);
      const nextMidY = i < pts.length - 1 ? mapY((prev.y + curr.y) / 2) : mapY(curr.y);

      ctx.beginPath();
      ctx.lineWidth = getPtWidth(((prev.p ?? 0.5) + (curr.p ?? 0.5)) / 2);
      ctx.moveTo(prevMidX, prevMidY);
      ctx.quadraticCurveTo(mapX(prev.x), mapY(prev.y), nextMidX, nextMidY);
      ctx.stroke();

      prevMidX = nextMidX;
      prevMidY = nextMidY;
    }
  }

  ctx.restore();
}

export async function renderNotebookPageToCanvas(
  courseTitle: string,
  page: NotebookPage,
  dna: HandwritingDNAStore,
  paperOverride?: PaperSettings,
  pageMeta?: { pageNumber?: number; totalPages?: number },
): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement('canvas');
  canvas.width = A4_WIDTH;
  canvas.height = A4_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const settings = paperOverride || resolvePaperSettings(page);
  const palette = getPaperPalette(settings.tone);
  const step = getExportLineStep(settings.density);
  const contentRightPad = settings.style === 'cornell' ? 375 : RIGHT_PAD;

  const hasPdfBackground = Boolean(page.pdfBackgroundDataUrl);
  if (hasPdfBackground && page.pdfBackgroundDataUrl) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);
    const pdfBgImg = await loadHtmlImage(page.pdfBackgroundDataUrl);
    if (pdfBgImg && pdfBgImg.width > 0 && pdfBgImg.height > 0) {
      const fitScale = Math.min(A4_WIDTH / pdfBgImg.width, A4_HEIGHT / pdfBgImg.height);
      const drawW = pdfBgImg.width * fitScale;
      const drawH = pdfBgImg.height * fitScale;
      const offsetX = (A4_WIDTH - drawW) / 2;
      const offsetY = (A4_HEIGHT - drawH) / 2;
      ctx.drawImage(pdfBgImg, offsetX, offsetY, drawW, drawH);
    } else {
      drawNotebookSheetBackground(ctx, settings);
    }
  } else {
    drawNotebookSheetBackground(ctx, settings);
  }

  const hasStructuredText =
    (Array.isArray(page.blocks) && page.blocks.length > 0) ||
    page.bullets.length > 0 ||
    Boolean(page.formula) ||
    page.afterBullets.length > 0;

  let row = 1;
  if (Array.isArray(page.blocks) && page.blocks.length > 0) {
    row = drawBlocksSequenceOnCanvas(
      ctx,
      page.blocks,
      row,
      dna,
      step,
      settings,
      contentRightPad,
      LEFT_PAD,
      page.visualTheme,
    );
  } else if (!hasPdfBackground || hasStructuredText) {
    row = drawWrappedInkParagraph(
      ctx,
      page.title || courseTitle,
      row,
      40,
      dna,
      step,
      palette.headingInk,
      true,
      contentRightPad,
      LEFT_PAD,
    );
    row += 1;

    for (const b of page.bullets) {
      row = drawWrappedInkParagraph(
        ctx,
        `• ${b}`,
        row,
        27,
        dna,
        step,
        palette.ink,
        false,
        contentRightPad,
        LEFT_PAD,
      );
    }
    if (page.formula) {
      row += 1;
      row = drawEquationBox(ctx, page.formula, row, dna, step, settings);
    }
    for (const b of page.afterBullets) {
      row = drawWrappedInkParagraph(
        ctx,
        `• ${b}`,
        row,
        26,
        dna,
        step,
        palette.ink,
        false,
        contentRightPad,
        LEFT_PAD,
      );
    }
  }

  for (const note of page.insertedNotes) {
    row = drawWrappedInkParagraph(
      ctx,
      `✦ ${note}`,
      row,
      25,
      dna,
      step,
      palette.ink,
      false,
      contentRightPad,
      LEFT_PAD,
    );
  }

  // Render Cornell Cue & Summary zones if filled
  if (settings.style === 'cornell') {
    if (page.cornellCue?.trim()) {
      drawWrappedInkParagraph(
        ctx,
        page.cornellCue.trim(),
        2,
        22,
        dna,
        step,
        palette.mutedText,
        false,
        RIGHT_PAD,
        A4_WIDTH - 325,
      );
    }
    if (page.cornellSummary?.trim()) {
      ctx.save();
      ctx.fillStyle = palette.mutedText;
      ctx.font = 'bold 20px "Heebo", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(page.cornellSummary.trim().slice(0, 120), A4_WIDTH - RIGHT_PAD, A4_HEIGHT - 210);
      ctx.restore();
    }
  }

  // Render inserted Ink Orbit draggable objects cleanly (no UI handles or mascot overlays)
  const a4ScaleX = A4_WIDTH / 818;
  const a4ScaleY = A4_HEIGHT / 1157;

  if (Array.isArray(page.objects) && page.objects.length > 0) {
    for (const obj of page.objects) {
      const ox = obj.x * a4ScaleX;
      const oy = obj.y * a4ScaleY;
      const ow = obj.width * a4ScaleX;
      const oh = obj.height * a4ScaleY;

      if (obj.kind === 'image' && obj.imageDataUrl) {
        const img = await loadHtmlImage(obj.imageDataUrl);
        if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
          const ratio = Math.min(ow / img.naturalWidth, oh / img.naturalHeight);
          const dw = img.naturalWidth * ratio;
          const dh = img.naturalHeight * ratio;
          const dx = ox + (ow - dw) / 2;
          const dy = oy + (oh - dh) / 2;
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(ox, oy, ow, oh, 16);
          ctx.clip();
          ctx.drawImage(img, dx, dy, dw, dh);
          ctx.restore();
        }
      } else if (obj.kind === 'formula' && obj.formula?.trim()) {
        ctx.save();
        ctx.fillStyle = palette.eqBoxBg;
        ctx.strokeStyle = palette.borderColor;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(ox, oy, ow, oh, 20);
        ctx.fill();
        ctx.stroke();
        const eqW = measureTokenWidth(obj.formula, 30, dna);
        drawTokenAt(
          ctx,
          obj.formula,
          ox + ow / 2 + Math.min(ow * 0.44, eqW / 2),
          oy + Math.max(12, (oh - 34) / 2),
          30,
          dna,
          palette.formulaInk,
          91,
        );
        ctx.restore();
      } else if (obj.kind === 'diagram' && obj.diagram) {
        ctx.save();
        ctx.fillStyle = palette.noteCardBg;
        ctx.strokeStyle = palette.borderColor;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.roundRect(ox, oy, ow, oh, 16);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        drawDiagramPrimitivesOnCanvas(ctx, obj.diagram, ox, oy, ow, oh, settings.tone);

        for (let lIdx = 0; lIdx < (obj.diagram.labels || []).length; lIdx++) {
          const lbl = obj.diagram.labels[lIdx];
          const lx = ox + (Math.max(5, Math.min(95, lbl.x)) / 100) * ow;
          const ly = oy + (Math.max(8, Math.min(92, lbl.y)) / 100) * oh - 12;
          const lColor =
            lbl.tone === 'accent'
              ? getDiagramStrokeColor('accent', settings.tone)
              : lbl.tone === 'secondary'
                ? getDiagramStrokeColor('secondary', settings.tone)
                : lbl.tone === 'muted'
                  ? palette.mutedText
                  : palette.ink;
          const tw = measureTokenWidth(lbl.text, 19, dna);
          const rightEdge =
            lbl.align === 'left' ? lx + tw : lbl.align === 'right' ? lx : lx + tw / 2;
          drawTokenAt(ctx, lbl.text, rightEdge, ly, 19, dna, lColor, lIdx * 13);
        }
      } else if (obj.kind === 'table' && (obj.tableHeaders?.length || obj.tableRows?.length)) {
        const headers = obj.tableHeaders || [];
        const rowsData = obj.tableRows || [];
        const allRows = headers.length > 0 ? [headers, ...rowsData] : rowsData;
        const rCount = Math.max(1, allRows.length);
        const cCount = Math.max(1, ...allRows.map((r) => r.length));
        const rowH = oh / rCount;
        const colW = ow / cCount;

        ctx.save();
        ctx.fillStyle = palette.isDark ? 'rgba(20,34,27,0.9)' : 'rgba(255,255,255,0.85)';
        ctx.strokeStyle = palette.borderColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(ox, oy, ow, oh, 12);
        ctx.fill();
        ctx.stroke();

        for (let r = 0; r < rCount; r++) {
          const ry = oy + r * rowH;
          if (headers.length > 0 && r === 0) {
            ctx.fillStyle = palette.eqBoxBg;
            ctx.fillRect(ox + 1, ry + 1, ow - 2, rowH - 2);
          }
          if (r > 0) {
            ctx.beginPath();
            ctx.moveTo(ox, ry);
            ctx.lineTo(ox + ow, ry);
            ctx.stroke();
          }
          for (let c = 0; c < cCount; c++) {
            const cx = ox + c * colW;
            if (c > 0) {
              ctx.beginPath();
              ctx.moveTo(cx, oy);
              ctx.lineTo(cx, oy + oh);
              ctx.stroke();
            }
            const val = String(allRows[r]?.[c] ?? '').trim();
            if (val) {
              ctx.fillStyle = palette.ink;
              ctx.font = `${r === 0 ? 'bold' : '500'} 18px "Heebo", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(val.slice(0, 14), cx + colW / 2, ry + rowH / 2);
            }
          }
        }
        ctx.restore();
      } else if (obj.kind === 'chart') {
        const pts = obj.chartPoints || [
          { x: 0, y: 2.84 },
          { x: 1, y: 1.67 },
          { x: 2, y: 1.02 },
          { x: 3, y: 0.96 },
        ];
        ctx.save();
        ctx.fillStyle = palette.isDark ? 'rgba(22,36,29,0.72)' : 'rgba(236,245,220,0.42)';
        ctx.strokeStyle = palette.ruleColor;
        ctx.lineWidth = 1.2;
        const pad = 34;
        const gx = ox + pad;
        const gy = oy + pad;
        const gw = Math.max(40, ow - pad * 2);
        const gh = Math.max(40, oh - pad * 2);
        ctx.fillRect(gx, gy, gw, gh);
        for (let i = 1; i < 6; i++) {
          const lx = gx + (gw * i) / 6;
          const ly = gy + (gh * i) / 6;
          ctx.beginPath();
          ctx.moveTo(lx, gy);
          ctx.lineTo(lx, gy + gh);
          ctx.moveTo(gx, ly);
          ctx.lineTo(gx + gw, ly);
          ctx.stroke();
        }
        // Axes
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(gx, gy + gh);
        ctx.lineTo(gx, gy - 8);
        ctx.moveTo(gx, gy + gh);
        ctx.lineTo(gx + gw + 10, gy + gh);
        ctx.stroke();

        const maxY = Math.max(...pts.map((p) => p.y), 1) * 1.15;
        const minX = Math.min(...pts.map((p) => p.x));
        const maxX = Math.max(...pts.map((p) => p.x), minX + 1);
        const mapPt = (p: { x: number; y: number }) => ({
          px: gx + ((p.x - minX) / (maxX - minX)) * (gw - 24) + 12,
          py: gy + gh - (p.y / maxY) * (gh - 20) - 8,
        });
        const mapped = pts.map(mapPt);
        if (obj.chartType === 'bar') {
          for (const m of mapped) {
            const barH = Math.max(6, gy + gh - m.py);
            ctx.fillStyle = '#84CC16';
            ctx.strokeStyle = palette.headingInk;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.roundRect(m.px - 14, m.py, 28, barH, 6);
            ctx.fill();
            ctx.stroke();
          }
        } else if (mapped.length > 0) {
          ctx.strokeStyle = palette.headingInk;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(mapped[0].px, mapped[0].py);
          for (let i = 1; i < mapped.length; i++) {
            ctx.lineTo(mapped[i].px, mapped[i].py);
          }
          ctx.stroke();
          for (const m of mapped) {
            ctx.fillStyle = '#84CC16';
            ctx.beginPath();
            ctx.arc(m.px, m.py, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = palette.headingInk;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
        if (obj.chartTitle) {
          ctx.fillStyle = palette.headingInk;
          ctx.font = 'italic bold 20px "STIX Two Text", serif';
          ctx.textAlign = 'left';
          ctx.fillText(obj.chartTitle, gx + 4, gy - 12);
        }
        ctx.restore();
      } else if (obj.kind === 'text' && obj.text?.trim()) {
        drawWrappedInkParagraph(
          ctx,
          obj.text.trim(),
          Math.max(1, Math.round((oy - TOP_MARGIN_Y) / step)),
          24,
          dna,
          step,
          obj.color || palette.ink,
          false,
          Math.max(60, A4_WIDTH - (ox + ow)),
          Math.max(60, ox),
        );
      } else if ((obj.kind === 'attachment' || obj.kind === 'recording') && obj.fileName) {
        ctx.save();
        ctx.fillStyle = palette.noteCardBg;
        ctx.strokeStyle = palette.noteCardBorder;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(ox, oy, ow, oh, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = palette.ink;
        ctx.font = 'bold 18px "Heebo", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(obj.fileName.slice(0, 34), ox + 18, oy + oh / 2);
        ctx.restore();
      }
    }
  }

  // Render snapped geometric shapes + calligraphic freehand ink strokes
  drawCleanedShapesOnExportCanvas(ctx, page.cleanedShapes, a4ScaleX, a4ScaleY, palette, hasPdfBackground);
  drawCalligraphicStrokesOnExportCanvas(ctx, page.strokes, palette, hasPdfBackground);

  const lang = getCurrentLanguage();
  const pageNumberLabel =
    pageMeta?.pageNumber && pageMeta?.totalPages
      ? lang === 'en'
        ? `Page ${pageMeta.pageNumber} of ${pageMeta.totalPages}`
        : `עמוד ${pageMeta.pageNumber} מתוך ${pageMeta.totalPages}`
      : undefined;

  drawFooter(ctx, `${courseTitle} · ${page.title}`, settings, pageNumberLabel);
  return canvas;
}

function renderNotebookCoverToCanvas(
  courseTitle: string,
  courseSubtitle: string | undefined,
  pages: NotebookPage[],
  dna: HandwritingDNAStore,
): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = A4_WIDTH;
  canvas.height = A4_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const lang = getCurrentLanguage();
  const isRtl = lang !== 'en';

  // Warm academic parchment base
  ctx.fillStyle = '#FAF8F2';
  ctx.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);

  // Subtle architectural grid watermark in the lower half
  ctx.save();
  ctx.strokeStyle = 'rgba(9, 54, 38, 0.045)';
  ctx.lineWidth = 1;
  for (let x = 80; x <= A4_WIDTH - 80; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 420);
    ctx.lineTo(x, A4_HEIGHT - 120);
    ctx.stroke();
  }
  for (let y = 420; y <= A4_HEIGHT - 120; y += 48) {
    ctx.beginPath();
    ctx.moveTo(80, y);
    ctx.lineTo(A4_WIDTH - 80, y);
    ctx.stroke();
  }
  ctx.restore();

  // Deep emerald spine band + crisp lime accent stripe
  const spineW = 46;
  const spineX = isRtl ? A4_WIDTH - spineW : 0;
  ctx.fillStyle = '#093626';
  ctx.fillRect(spineX, 0, spineW, A4_HEIGHT);
  ctx.fillStyle = '#A3E635';
  ctx.fillRect(isRtl ? spineX - 8 : spineW, 0, 8, A4_HEIGHT);

  // Header brand stamp
  const contentLeft = isRtl ? 105 : 120;
  const contentRight = isRtl ? 120 : 105;
  const anchorX = isRtl ? A4_WIDTH - contentRight : contentLeft;

  ctx.save();
  ctx.fillStyle = '#093626';
  ctx.font = '800 26px "Heebo", sans-serif';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillText(lang === 'en' ? 'KETAV-LI · PERSONAL NOTEBOOK' : 'כתב-לי · מחברת אקדמית אישית', anchorX, 140);

  ctx.fillStyle = '#65A30D';
  ctx.fillRect(isRtl ? anchorX - 180 : anchorX, 162, 180, 5);
  ctx.restore();

  // Course / Notebook title rendered in the user's own Personal Handwriting DNA
  drawWrappedInkParagraph(
    ctx,
    courseTitle || (lang === 'en' ? 'My Notebook' : 'המחברת שלי'),
    3,
    58,
    dna,
    66,
    '#093626',
    false,
    contentRight,
    contentLeft,
  );

  if (courseSubtitle?.trim()) {
    ctx.save();
    ctx.fillStyle = '#4B5E55';
    ctx.font = '500 24px "Heebo", sans-serif';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.fillText(courseSubtitle.trim().slice(0, 72), anchorX, 415);
    ctx.restore();
  }

  // Metadata card (pages count & export date)
  const cardTop = 475;
  const cardW = A4_WIDTH - contentLeft - contentRight;
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#DFD8CA';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(contentLeft, cardTop, cardW, 108, 22);
  ctx.fill();
  ctx.stroke();

  const dateLabel = new Date().toLocaleDateString(lang === 'en' ? 'en-US' : 'he-IL', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const countLabel =
    lang === 'en'
      ? `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`
      : `${pages.length} ${pages.length === 1 ? 'עמוד' : 'עמודים'}`;

  ctx.fillStyle = '#093626';
  ctx.font = '700 24px "Heebo", sans-serif';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillText(countLabel, anchorX + (isRtl ? -32 : 32), cardTop + 48);

  ctx.fillStyle = '#5C6F65';
  ctx.font = '500 20px "Heebo", sans-serif';
  ctx.fillText(
    lang === 'en' ? `Exported on ${dateLabel}` : `יוצא בתאריך ${dateLabel}`,
    anchorX + (isRtl ? -32 : 32),
    cardTop + 82,
  );
  ctx.restore();

  // Table of contents
  const tocTop = 645;
  ctx.save();
  ctx.fillStyle = '#093626';
  ctx.font = '800 24px "Heebo", sans-serif';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillText(lang === 'en' ? 'Table of Contents' : 'תוכן עניינים', anchorX, tocTop);

  ctx.strokeStyle = '#DFD8CA';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(contentLeft, tocTop + 20);
  ctx.lineTo(A4_WIDTH - contentRight, tocTop + 20);
  ctx.stroke();

  const maxTocRows = 16;
  const visiblePages = pages.slice(0, maxTocRows);
  for (let i = 0; i < visiblePages.length; i++) {
    const rowY = tocTop + 66 + i * 54;
    const title =
      visiblePages[i].title?.trim() ||
      (lang === 'en' ? `Page ${i + 1}` : `עמוד ${i + 1}`);

    ctx.fillStyle = '#112A20';
    ctx.font = '600 21px "Heebo", sans-serif';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.fillText(`${i + 1}.  ${title.slice(0, 52)}`, anchorX, rowY);

    ctx.fillStyle = '#4D7C0F';
    ctx.font = '700 20px "Heebo", sans-serif';
    ctx.textAlign = isRtl ? 'left' : 'right';
    ctx.fillText(
      lang === 'en' ? `p. ${i + 1}` : `עמ׳ ${i + 1}`,
      isRtl ? contentLeft : A4_WIDTH - contentRight,
      rowY,
    );

    ctx.strokeStyle = '#EFECE4';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(contentLeft, rowY + 18);
    ctx.lineTo(A4_WIDTH - contentRight, rowY + 18);
    ctx.stroke();
  }

  if (pages.length > maxTocRows) {
    const moreY = tocTop + 66 + maxTocRows * 54;
    ctx.fillStyle = '#6E7D75';
    ctx.font = '500 18px "Heebo", sans-serif';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.fillText(
      lang === 'en'
        ? `+ ${pages.length - maxTocRows} more pages`
        : `+ עוד ${pages.length - maxTocRows} עמודים נוספים`,
      anchorX,
      moreY,
    );
  }
  ctx.restore();

  drawFooter(
    ctx,
    courseTitle || translateBilingual('מחברת כתב-לי', 'Ketav-Li Notebook'),
    DEFAULT_PAPER_SETTINGS,
  );
  return canvas;
}

export async function exportNotebookPageAsPng(
  courseTitle: string,
  page: NotebookPage,
  dna: HandwritingDNAStore,
  paperOverride?: PaperSettings,
) {
  const canvas = await renderNotebookPageToCanvas(courseTitle, page, dna, paperOverride);
  if (!canvas) return;
  const slug = (page.title || 'page').replace(/[^\w\u0590-\u05FF-]+/g, '_').slice(0, 30);
  triggerPngDownload(canvas, `ketavli-${slug}.png`);
}

/**
 * Exports a single notebook page as a styled, downloadable true-to-size A4 PDF file,
 * preserving paper ruling/tone, personal Handwriting DNA glyphs, ink strokes, diagrams, and objects.
 */
export async function exportNotebookPageAsStyledPdf(
  courseTitle: string,
  page: NotebookPage,
  dna: HandwritingDNAStore,
  paperOverride?: PaperSettings,
  pageMeta?: { pageNumber?: number; totalPages?: number },
): Promise<boolean> {
  const canvas = await renderNotebookPageToCanvas(courseTitle, page, dna, paperOverride, pageMeta);
  if (!canvas) return false;

  const jpegBytes = canvasToJpegBytes(canvas, 0.92);
  const title = `${courseTitle}${page.title ? ` — ${page.title}` : ''}`;
  const pdfBytes = buildMultiPagePdfBytes(
    [{ jpegBytes, widthPx: canvas.width, heightPx: canvas.height }],
    { title, creator: 'Ketav-Li' },
  );

  const filename = sanitizePdfFilename(`ketavli-${page.title || courseTitle || 'page'}`);
  triggerPdfDownload(pdfBytes, filename);
  return true;
}

export interface ExportNotebookPdfOptions {
  courseTitle: string;
  courseSubtitle?: string;
  pages: NotebookPage[];
  dna: HandwritingDNAStore;
  defaultPaperSettings?: PaperSettings;
  includeCoverPage?: boolean;
  onProgress?: (current: number, total: number) => void;
}

/**
 * Exports an entire multi-page notebook as a single styled A4 PDF document,
 * preserving each page's paper style, handwriting DNA, ink strokes, diagrams, and structure.
 */
export async function exportNotebookAsStyledPdf({
  courseTitle,
  courseSubtitle,
  pages,
  dna,
  defaultPaperSettings,
  includeCoverPage = true,
  onProgress,
}: ExportNotebookPdfOptions): Promise<boolean> {
  if (!Array.isArray(pages) || pages.length === 0) return false;

  const pageImages: PdfPageImageInput[] = [];
  const totalSteps = pages.length + (includeCoverPage && pages.length > 1 ? 1 : 0);
  let completedSteps = 0;

  const yieldToUi = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));

  if (includeCoverPage && pages.length > 1) {
    onProgress?.(1, totalSteps);
    const coverCanvas = renderNotebookCoverToCanvas(courseTitle, courseSubtitle, pages, dna);
    if (coverCanvas) {
      pageImages.push({
        jpegBytes: canvasToJpegBytes(coverCanvas, 0.9),
        widthPx: coverCanvas.width,
        heightPx: coverCanvas.height,
      });
    }
    completedSteps += 1;
    await yieldToUi();
  }

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(completedSteps + 1, totalSteps);
    const page = pages[i];
    const resolvedSettings = resolvePaperSettings(
      page,
      defaultPaperSettings ? { defaultPaperSettings } : undefined,
    );
    const canvas = await renderNotebookPageToCanvas(
      courseTitle,
      page,
      dna,
      resolvedSettings,
      { pageNumber: i + 1, totalPages: pages.length },
    );
    if (canvas) {
      pageImages.push({
        jpegBytes: canvasToJpegBytes(canvas, 0.9),
        widthPx: canvas.width,
        heightPx: canvas.height,
      });
    }
    completedSteps += 1;
    await yieldToUi();
  }

  if (pageImages.length === 0) return false;

  const pdfBytes = buildMultiPagePdfBytes(pageImages, {
    title: courseTitle || 'Ketav-Li Notebook',
    creator: 'Ketav-Li',
  });
  const filename = sanitizePdfFilename(`ketavli-${courseTitle || 'notebook'}`);
  triggerPdfDownload(pdfBytes, filename);
  return true;
}

/**
 * Flattens every lecture/recitation inside a CourseSubNotebook into a continuous
 * ordered list of pages with section-prefixed titles for unified Course PDF export.
 */
export function collectSubNotebookPagesForPdf(subNotebook: {
  title: string;
  topics: Array<{ title: string; pages: NotebookPage[] }>;
}): NotebookPage[] {
  const out: NotebookPage[] = [];
  for (const topic of subNotebook.topics || []) {
    const topicTitle = (topic.title || '').trim();
    const pages = topic.pages || [];
    pages.forEach((pg, idx) => {
      const baseTitle = (pg.title || '').trim();
      const labeledTitle =
        topicTitle && !baseTitle.startsWith(topicTitle)
          ? `${topicTitle} · ${baseTitle || `עמוד ${idx + 1}`}`
          : baseTitle || `${topicTitle || subNotebook.title} · ${idx + 1}`;
      out.push({ ...pg, title: labeledTitle });
    });
  }
  return out;
}

/**
 * Exports an entire Course Sub-Notebook (e.g., ALL Lectures or ALL Recitations combined)
 * into a single styled A4 PDF with cover page, Table of Contents, and continuous page numbers.
 */
export async function exportCourseSubNotebookAsStyledPdf(options: {
  courseTitle: string;
  subNotebook: {
    title: string;
    defaultPaperSettings?: PaperSettings;
    topics: Array<{ title: string; pages: NotebookPage[] }>;
  };
  dna: HandwritingDNAStore;
  includeCoverPage?: boolean;
  onProgress?: (current: number, total: number) => void;
}): Promise<boolean> {
  const allPages = collectSubNotebookPagesForPdf(options.subNotebook);
  if (allPages.length === 0) return false;
  return exportNotebookAsStyledPdf({
    courseTitle: `${options.courseTitle} — ${options.subNotebook.title}`,
    courseSubtitle: `${options.subNotebook.topics.length} ${translateBilingual('שיעורים / מחברות', 'lectures / notebooks')}`,
    pages: allPages,
    dna: options.dna,
    defaultPaperSettings: options.subNotebook.defaultPaperSettings,
    includeCoverPage: options.includeCoverPage ?? true,
    onProgress: options.onProgress,
  });
}

/**
 * Triggers a clean true-to-size A4 (210mm x 297mm / 595.28 x 841.89 pt) browser print dialog
 * with all UI rails, trays, and mascot overlays hidden via CSS @media print (.no-print).
 */
export function exportNotebookPageAsPdf() {
  if (typeof window === 'undefined') return;
  window.print();
}
