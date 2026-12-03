import React from 'react';
import {
  normalizeFormulaKey,
  normalizeWordToken,
  selectBestGlyphVariant,
  type GlyphVariant,
  type GlyphVariantContext,
  type HandwritingDNAStore,
} from '../engine/handwritingDNA';
import type { NormalizedPoint, NormalizedStroke } from '../engine/hebrewLetters';
import { useLanguage } from '../i18n/LanguageContext';
import {
  computeCharGapPx,
  computeGlyphRenderMetrics,
  computeOpticalKernPx,
  computePunctuationPausePx,
  computeWordGapPx,
  computeWordWristArcPx,
  getGlyphZoneSpec,
  splitBidirectionalRuns,
} from '../engine/handwritingLayout';
import { synthesizeCompositeMathGlyph } from '../engine/mathSymbolSynthesis';
import { synthesizeMissingHebrewGlyph } from '../engine/hebrewGlyphSynthesis';
import { synthesizeMissingEnglishGlyph } from '../engine/englishGlyphSynthesis';
import {
  collapseSpacedFractions,
  has2DMathStructure,
  parseMathExpression,
  type MathNode,
} from '../engine/mathAST';
import {
  computeBiometricPassport,
  computeBiometricReplaySchedule,
  computeRegisterModulation,
  isCharCategoryIncluded,
  synthesizeLivingGlyphVariant,
  synthesizeLivingMultiUnitVariant,
} from '../engine/handwritingBiomechanics';

interface PersonalInkTextProps {
  text: string;
  dna: HandwritingDNAStore;
  inkColor?: string;
  sizePx?: number;
  lineStepPx?: number;
  slantDeg?: number;
  spacing?: 'compact' | 'medium' | 'wide';
  className?: string;
  showLearnedHighlight?: boolean;
  highlightChars?: string[];
  selectedHighlightChar?: string | null;
  onSelectHighlightChar?: (char: string) => void;
  /** Plays live Biometric Ghost-Pen stroke-by-stroke animation at user's measured velocity */
  animateReplay?: boolean;
  /** Increment to re-trigger Ghost-Pen Replay animation */
  replayRunId?: number;
  /** When true, never invents/synthesizes unlearned glyphs — renders clickable placeholders instead */
  strictAuthenticMode?: boolean;
  /** Called when the user clicks an unlearned character to quickly train it */
  onClickMissingChar?: (char: string) => void;
}

const LTR_CHAR_REGEX =
  /[A-Za-z0-9=+\-*/^_()[\]{}.:,%<>~|°α-ωΑ-ΩΔθπ∑∫∮∂∇√∞∏≈≡∝×·÷±∓≠≤≥∈∉⊂⊆∪∩∅∀∃∧∨¬→←↔⇒⇔⁰-⁹₀-₉]/;
const HEBREW_CHAR_REGEX = /[\u0590-\u05FF]/;

/**
 * Applies user's measured round-vs-angular style (`cornerSharpness`) to fallback glyphs
 * that haven't been drawn manually yet so they blend smoothly with learned letters.
 */
function morphFallbackStrokes(
  strokes: NormalizedStroke[],
  cornerSharpness = 0.75,
): NormalizedStroke[] {
  if (Math.abs(cornerSharpness - 0.75) < 0.12) return strokes;
  const relax = cornerSharpness < 0.7 ? 0.22 : -0.06;
  return strokes.map((s) => {
    if (s.length < 3) return s;
    return s.map((pt, idx) => {
      if (idx === 0 || idx === s.length - 1) return pt;
      const prev = s[idx - 1];
      const next = s[idx + 1];
      const avgX = (prev[0] + next[0]) / 2;
      const avgY = (prev[1] + next[1]) / 2;
      return [
        Number(Math.max(0.02, Math.min(0.98, pt[0] + (avgX - pt[0]) * relax)).toFixed(3)),
        Number(Math.max(0.04, Math.min(0.96, pt[1] + (avgY - pt[1]) * relax)).toFixed(3)),
        pt[2],
      ];
    });
  });
}

function strokesToOrganicSegments(
  strokes: NormalizedStroke[],
  w: number,
  h: number,
  seed: number,
  baseStrokeW: number,
  jitterScale: number,
  sharpCorners = false,
  isLearned = false,
): Array<{ d: string; width: number }> {
  // For genuine user-drawn strokes, preserve 1:1 geometry without noisy per-point jitter;
  // only apply an occasional, ultra-subtle organic breath on every ~3rd occurrence.
  const applyOccasionalJitter = isLearned ? seed % 3 === 0 : true;
  const effectiveJitterAmp = isLearned ? (applyOccasionalJitter ? 0.045 : 0) : 0.14;
  const jitter = (idx: number) =>
    effectiveJitterAmp === 0
      ? 0
      : (((seed * 31 + idx * 17) % 7) - 3) * effectiveJitterAmp * jitterScale;

  const result: Array<{ d: string; width: number }> = [];

  for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
    const pts = strokes[sIdx];
    if (pts.length === 0) continue;

    const mapped: NormalizedPoint[] = pts.map(([nx, ny, pf], i) => [
      Number((nx * w + jitter(i + sIdx * 5)).toFixed(2)),
      Number((ny * h + jitter(i + 3 + sIdx * 7)).toFixed(2)),
      pf,
    ]);

    if (mapped.length === 1) {
      const [x, y, pf] = mapped[0];
      result.push({
        d: `M ${x} ${y} L ${x + 0.9} ${y + 0.9}`,
        width: Number((baseStrokeW * (pf ?? 1)).toFixed(2)),
      });
      continue;
    }

    const pressures = mapped.map((p) => p[2] ?? 1);
    const minW = Math.max(0.85, baseStrokeW * 0.62);
    const maxW = baseStrokeW * 1.45;
    const clampW = (val: number) =>
      Number(Math.max(minW, Math.min(maxW, val)).toFixed(2));

    if (mapped.length >= 4) {
      // Precompute segment lengths to model natural pen speed:
      // faster strokes thin out slightly; slower curves pool slightly fuller.
      const segLens: number[] = [];
      let totalLen = 0;
      for (let i = 0; i < mapped.length - 1; i++) {
        const dx = mapped[i + 1][0] - mapped[i][0];
        const dy = mapped[i + 1][1] - mapped[i][1];
        const len = Math.hypot(dx, dy);
        segLens.push(len);
        totalLen += len;
      }
      const meanLen = totalLen / Math.max(1, segLens.length);
      const lastSegIdx = mapped.length - 2;

      for (let i = 0; i <= lastSegIdx; i++) {
        const p0 = mapped[i];
        const p1 = mapped[i + 1];
        const midX = ((p0[0] + p1[0]) / 2).toFixed(2);
        const midY = ((p0[1] + p1[1]) / 2).toFixed(2);
        const segP = ((p0[2] ?? 1) + (p1[2] ?? 1)) / 2;

        const speedRatio = meanLen > 0.01 ? segLens[i] / meanLen : 1;
        const velocityFactor = Math.max(
          0.88,
          Math.min(1.14, 1.04 - (speedRatio - 1) * 0.14),
        );

        let taperFactor = 1;
        if (i === 0) {
          taperFactor = 0.8; // Gentle pen touchdown
        } else if (i === lastSegIdx) {
          taperFactor = sharpCorners ? 0.72 : 0.88;
        }

        const d =
          sharpCorners || i === 0
            ? `M ${p0[0]} ${p0[1]} L ${p1[0]} ${p1[1]}`
            : `M ${((mapped[i - 1][0] + p0[0]) / 2).toFixed(2)} ${((mapped[i - 1][1] + p0[1]) / 2).toFixed(2)} Q ${p0[0]} ${p0[1]} ${midX} ${midY}`;

        result.push({
          d,
          width: clampW(baseStrokeW * segP * velocityFactor * taperFactor),
        });
      }

      if (!sharpCorners) {
        const prev = mapped[mapped.length - 2];
        const last = mapped[mapped.length - 1];
        const exitP = last[2] ?? 1;
        result.push({
          d: `M ${((prev[0] + last[0]) / 2).toFixed(2)} ${((prev[1] + last[1]) / 2).toFixed(2)} L ${last[0]} ${last[1]}`,
          width: clampW(baseStrokeW * exitP * 0.72), // Crisp pen lift-off taper
        });
      }
    } else if (mapped.length === 2 || mapped.length === 3) {
      // Short 2-3 point strokes (e.g., י, ו, ר, ד, hyphens, dots) still get natural entry/exit pen taper
      const p0 = mapped[0];
      const pLast = mapped[mapped.length - 1];
      if (mapped.length === 2) {
        const mx = Number(((p0[0] + pLast[0]) / 2).toFixed(2));
        const my = Number(((p0[1] + pLast[1]) / 2).toFixed(2));
        result.push({
          d: `M ${p0[0]} ${p0[1]} L ${mx} ${my}`,
          width: clampW(baseStrokeW * (p0[2] ?? 1) * 0.84),
        });
        result.push({
          d: `M ${mx} ${my} L ${pLast[0]} ${pLast[1]}`,
          width: clampW(baseStrokeW * (((p0[2] ?? 1) + (pLast[2] ?? 1)) / 2) * 0.94),
        });
      } else {
        const pMid = mapped[1];
        const m01x = Number(((p0[0] + pMid[0]) / 2).toFixed(2));
        const m01y = Number(((p0[1] + pMid[1]) / 2).toFixed(2));
        const m12x = Number(((pMid[0] + pLast[0]) / 2).toFixed(2));
        const m12y = Number(((pMid[1] + pLast[1]) / 2).toFixed(2));
        result.push({
          d: `M ${p0[0]} ${p0[1]} L ${m01x} ${m01y}`,
          width: clampW(baseStrokeW * (p0[2] ?? 1) * 0.82),
        });
        result.push({
          d: sharpCorners
            ? `M ${m01x} ${m01y} L ${pMid[0]} ${pMid[1]} L ${m12x} ${m12y}`
            : `M ${m01x} ${m01y} Q ${pMid[0]} ${pMid[1]} ${m12x} ${m12y}`,
          width: clampW(baseStrokeW * (pMid[2] ?? 1) * 1.03),
        });
        result.push({
          d: `M ${m12x} ${m12y} L ${pLast[0]} ${pLast[1]}`,
          width: clampW(baseStrokeW * (pLast[2] ?? 1) * 0.76),
        });
      }
    } else {
      const avgP = pressures.reduce((a, b) => a + b, 0) / pressures.length;
      result.push({
        d: `M ${mapped[0][0]} ${mapped[0][1]} L ${mapped[0][0]} ${mapped[0][1]}`,
        width: clampW(baseStrokeW * avgP),
      });
    }
  }

  return result;
}

/**
 * 3-Layer Baseline-Locked Handwriting Synthesis:
 * 1. Whole Learned Words (`wordUnits`)
 * 2. Connected Hebrew 2-Letter Pairs (`pairUnits`)
 * 3. Style-Morphed Individual Glyphs (`glyphs`) with baseline alignment & optical kerning
 */
export function PersonalInkText({
  text,
  dna,
  inkColor = '#153528',
  sizePx = 22,
  lineStepPx,
  slantDeg,
  spacing = 'medium',
  className = '',
  showLearnedHighlight = false,
  highlightChars,
  selectedHighlightChar,
  onSelectHighlightChar,
  animateReplay = false,
  replayRunId = 0,
  strictAuthenticMode = false,
  onClickMissingChar,
}: PersonalInkTextProps) {
  const { t } = useLanguage();
  const styleDNA = dna.styleDNA || {
    slantDeg: -1.5,
    strokeWeight: 1,
    widthScale: 1,
    baselineJitter: 0.65,
    cornerSharpness: 0.75,
  };
  const spacingMetrics = dna.spacingMetrics || {
    letterSpacing: 2.2,
    wordSpacing: 22,
    lineHeight: 40,
    confidence: 0,
  };

  const isMostlyHebrew = HEBREW_CHAR_REGEX.test(text);
  const regMod = computeRegisterModulation(styleDNA, 0, isMostlyHebrew);
  const effectiveStyleDNA = {
    ...styleDNA,
    slantDeg: Number((styleDNA.slantDeg + regMod.slantDeltaDeg).toFixed(2)),
    widthScale: Number((styleDNA.widthScale * regMod.widthMultiplier).toFixed(3)),
    baselineJitter: Number((styleDNA.baselineJitter * regMod.jitterMultiplier).toFixed(3)),
  };

  const effectiveSlant = slantDeg ?? effectiveStyleDNA.slantDeg;
  const sharpCorners = (effectiveStyleDNA.cornerSharpness ?? 0.75) > 1.02;
  const paragraphs = text.split('\n');
  const highlightSet = new Set(highlightChars || []);

  const baseWordGapPx = Math.round(
    computeWordGapPx(sizePx, spacing, effectiveStyleDNA, spacingMetrics) * regMod.spacingMultiplier,
  );
  const charGapNum = computeCharGapPx(sizePx, spacing, spacingMetrics) * regMod.spacingMultiplier;
  const charGapPx = `${charGapNum.toFixed(1)}px`;

  // Biometric Ghost-Pen Replay schedule paced to the user's real measured stroke speed
  const replaySchedule = animateReplay
    ? computeBiometricReplaySchedule(text, computeBiometricPassport(dna).avgSpeedPxPerMs)
    : null;
  let replayCursor = 0;
  const nextReplaySlot = (charCount = 1) => {
    if (!replaySchedule) return null;
    // Skip whitespace slots
    while (
      replayCursor < replaySchedule.perCharTimings.length &&
      replaySchedule.perCharTimings[replayCursor].durationMs === 0
    ) {
      replayCursor++;
    }
    const startSlot = replaySchedule.perCharTimings[replayCursor];
    const delayMs = startSlot ? startSlot.delayMs : replayCursor * 85;
    let durationMs = 0;
    for (let k = 0; k < Math.max(1, charCount); k++) {
      const sl = replaySchedule.perCharTimings[replayCursor];
      if (sl) {
        durationMs += Math.max(48, sl.durationMs);
        replayCursor++;
      } else {
        durationMs += 80;
      }
    }
    return { delayMs, durationMs };
  };

  // In 0..1 EM boxes (hebrewLetters.ts), standard baseline sits at y = 0.74 (0.26 * sizePx above SVG bottom).
  // Pushing glyphs down by (0.26 * sizePx - 2) places the 0.74 baseline right onto the paper's ruled line!
  const baselineOffsetPx = lineStepPx
    ? Number((Math.max(1, sizePx * 0.26 - 2)).toFixed(1))
    : 0;

  const renderPrintedExcludedChar = (ch: string, key: React.Key) => {
    const slot = nextReplaySlot(1);
    const isMathOrNum = !HEBREW_CHAR_REGEX.test(ch) && !/[A-Za-z]/.test(ch);
    return (
      <span
        key={replayRunId ? `${String(key)}-r${replayRunId}` : key}
        className={`${isMathOrNum ? 'font-math' : 'font-sans'} inline-block font-medium`}
        style={{
          color: inkColor,
          fontSize: `${Math.round(sizePx * 0.68)}px`,
          lineHeight: `${Math.round(sizePx * 0.78)}px`,
          verticalAlign: 'baseline',
          ...(slot
            ? {
                animation: `ketavGhostPrintFade ${slot.durationMs}ms ease-out ${slot.delayMs}ms both`,
              }
            : {}),
        }}
      >
        {ch}
      </span>
    );
  };

  const renderVariantSvg = (
    variant: GlyphVariant,
    label: string,
    key: React.Key,
    seed: number,
    isLearned: boolean,
    isMultiUnit = false,
    opticalMarginPx = 0,
  ) => {
    const h = sizePx;
    const metrics = computeGlyphRenderMetrics({
      label,
      aspectRatio: variant.aspectRatio,
      baselineRatio: variant.baselineRatio,
      sizePx: h,
      styleDNA: effectiveStyleDNA,
      isLearned,
      isMultiUnit,
      baselineOffsetPx,
      overrideSlantDeg: slantDeg,
    });
    const w = metrics.widthPx;
    const baseStrokeW = Math.max(1.25, sizePx * 0.052 * effectiveStyleDNA.strokeWeight);

    const activeStrokes = isLearned
      ? variant.strokes
      : morphFallbackStrokes(variant.strokes, effectiveStyleDNA.cornerSharpness);

    const segments = strokesToOrganicSegments(
      activeStrokes,
      w,
      h,
      seed,
      baseStrokeW,
      effectiveStyleDNA.baselineJitter,
      !isLearned && sharpCorners,
      isLearned,
    );

    const baselineShiftPx = metrics.baselineShiftPx;
    const microTilt =
      isLearned && seed % 3 !== 0
        ? '0'
        : (((seed % 5) - 2) * (regMod.register === 'neat' ? 0.14 : 0.24)).toFixed(2);
    const glyphSkew = metrics.effectiveSlantDeg;

    const strokeColor = showLearnedHighlight && isLearned ? '#15803D' : inkColor;
    const replaySlot = nextReplaySlot(Array.from(label).length);
    const perSegMs =
      replaySlot && segments.length > 0
        ? Math.max(36, Math.round(replaySlot.durationMs / segments.length))
        : 0;

    return (
      <svg
        key={replayRunId ? `${String(key)}-r${replayRunId}` : key}
        width={w}
        height={h}
        viewBox={`-1.5 -1.5 ${w + 3} ${h + 3}`}
        style={{
          marginInlineEnd: opticalMarginPx !== 0 ? `${opticalMarginPx}px` : undefined,
          transform: `translateY(${baselineShiftPx}px) rotate(${microTilt}deg)${Math.abs(glyphSkew) > 0.15 ? ` skewX(${glyphSkew}deg)` : ''}`,
        }}
        className={`inline-block align-baseline overflow-visible ${
          showLearnedHighlight && isLearned
            ? 'drop-shadow-[0_0_2px_rgba(132,204,22,0.5)]'
            : ''
        }`}
        aria-label={label}
      >
        {segments.map((seg, idx) => (
          <path
            key={idx}
            d={seg.d}
            fill="none"
            stroke={strokeColor}
            strokeWidth={seg.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={replaySlot ? 100 : undefined}
            className={replaySlot ? 'ketav-ghost-pen-stroke' : undefined}
            style={
              replaySlot
                ? {
                    animationDuration: `${perSegMs}ms`,
                    animationDelay: `${replaySlot.delayMs + idx * Math.round(perSegMs * 0.82)}ms`,
                  }
                : undefined
            }
          />
        ))}
      </svg>
    );
  };

  let firstBadgeShown = false;

  const renderCharOrFallback = (
    ch: string,
    key: React.Key,
    seed: number,
    nextCh?: string,
    prevCh?: string,
    position?: GlyphVariantContext['position'],
  ) => {
    if (!isCharCategoryIncluded(ch, styleDNA)) {
      return renderPrintedExcludedChar(ch, key);
    }

    const glyph =
      dna.glyphs[ch] ||
      (/[A-Z]/.test(ch) ? dna.glyphs[ch.toLowerCase()] : undefined);

    const wrapHighlight = (node: React.ReactNode) => {
      if (!highlightSet.has(ch)) return node;
      const isSelected = selectedHighlightChar === ch;
      const showTag = isSelected || (!selectedHighlightChar && !firstBadgeShown);
      if (showTag) firstBadgeShown = true;
      return (
        <button
          key={key}
          type="button"
          onClick={() => onSelectHighlightChar?.(ch)}
          title={`${t('כדאי לשפר', 'Refine')}: ${ch}`}
          className={`relative inline-flex items-baseline rounded-xl px-1 transition-all cursor-pointer ${
            isSelected
              ? 'ring-2 ring-[#D97706] bg-[#FEF3C7]/75'
              : 'ring-2 ring-[#F59E0B]/85 bg-[#FEF3C7]/45 hover:bg-[#FEF3C7]/70'
          }`}
        >
          {showTag && (
            <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded bg-[#FEF3C7] border border-[#F59E0B]/70 text-[10px] font-sans font-bold text-[#92400E] shadow-2xs pointer-events-none">
              {t('כדאי לשפר', 'Refine')}
            </span>
          )}
          {node}
        </button>
      );
    };

    const isUnlearnedTrackable =
      (!glyph || !glyph.isUserLearned || glyph.variants.length === 0) &&
      !/^\s$/.test(ch);

    if (strictAuthenticMode && isUnlearnedTrackable) {
      return (
        <button
          key={key}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClickMissingChar?.(ch);
          }}
          title={t(
            `"${ch}" טרם נלמד בכתב ידך — לחץ להשלמה מהירה`,
            `"${ch}" not yet learned in your handwriting — click to train`,
          )}
          className="inline-flex items-center justify-center rounded border border-dashed border-amber-500/80 bg-amber-50/75 text-amber-900 font-sans font-semibold px-0.5 mx-[0.5px] hover:bg-amber-100 hover:border-amber-600 transition-colors cursor-pointer pointer-events-auto align-baseline"
          style={{ fontSize: `${Math.max(12, Math.round(sizePx * 0.78))}px`, lineHeight: 1.15 }}
        >
          {ch}
        </button>
      );
    }

    const wrapMissingCue = (node: React.ReactNode): React.ReactNode => {
      if (!isUnlearnedTrackable || !onClickMissingChar) return node;
      return (
        <span
          key={`${String(key)}-miss`}
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            onClickMissingChar(ch);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onClickMissingChar(ch);
            }
          }}
          title={t(
            `"${ch}" מסונתז זמנית — לחץ לכתוב אותו בכתב ידך האמיתי`,
            `"${ch}" is temporarily synthesized — click to write in your real handwriting`,
          )}
          className="inline-flex items-baseline border-b border-dashed border-amber-500/60 hover:bg-amber-100/50 rounded-xs cursor-pointer pointer-events-auto transition-colors"
        >
          {node}
        </span>
      );
    };

    // Synthesize missing Hebrew, English, or Greek/Math characters from the user's own learned donor strokes
    if (!glyph || !glyph.isUserLearned) {
      const personalSynth =
        synthesizeMissingHebrewGlyph(ch, dna) || synthesizeMissingEnglishGlyph(ch, dna);
      const mathDerived = !personalSynth ? synthesizeCompositeMathGlyph(ch, dna) : null;
      const derivedVariant = personalSynth?.variant || (mathDerived?.isDerivedFromUser ? mathDerived.variant : null);
      if (derivedVariant) {
        const kern = computeOpticalKernPx(ch, nextCh, sizePx);
        return wrapMissingCue(
          wrapHighlight(
            renderVariantSvg(
              derivedVariant,
              ch,
              highlightSet.has(ch) ? `${String(key)}-psynth` : key,
              seed,
              true,
              false,
              kern,
            ),
          ),
        );
      }
    }

    if (!glyph || glyph.variants.length === 0) {
      const synth = synthesizeCompositeMathGlyph(ch, dna);
      if (synth) {
        const kern = computeOpticalKernPx(ch, nextCh, sizePx);
        return wrapHighlight(
          renderVariantSvg(
            synth.variant,
            ch,
            highlightSet.has(ch) ? `${String(key)}-synth` : key,
            seed,
            synth.isDerivedFromUser,
            false,
            kern,
          ),
        );
      }
      return wrapHighlight(
        <span
          key={highlightSet.has(ch) ? undefined : key}
          className="font-hand-he inline-block overflow-visible"
          style={{
            color: inkColor,
            fontSize: `${Math.round(sizePx * 0.72)}px`,
            lineHeight: `${Math.round(sizePx * 0.78)}px`,
            verticalAlign: 'baseline',
            transform: `${baselineOffsetPx !== 0 ? `translateY(${baselineOffsetPx}px) ` : ''}${Math.abs(effectiveSlant) > 0.15 ? `skewX(${effectiveSlant}deg)` : ''}`.trim() || undefined,
          }}
        >
          {ch}
        </span>,
      );
    }

    // Living Synthesis: context-aware + register-paced + continuous geodesic shape-space morphing + momentum tails
    const hash = Math.abs((seed * 2654435761) ^ (ch.charCodeAt(0) * 97)) >>> 0;
    const variantContext: GlyphVariantContext | undefined =
      prevCh || nextCh || position
        ? {
            ...(prevCh ? { prevChar: prevCh } : {}),
            ...(nextCh ? { nextChar: nextCh } : {}),
            ...(position ? { position } : {}),
          }
        : undefined;
    const selectedVariant = synthesizeLivingGlyphVariant(
      glyph,
      nextCh === ch ? hash + 1 : hash,
      {
        char: ch,
        context: variantContext,
        styleDNA: effectiveStyleDNA,
        isRtl: HEBREW_CHAR_REGEX.test(ch),
      },
    );
    const kern = computeOpticalKernPx(ch, nextCh, sizePx);

    return wrapHighlight(
      renderVariantSvg(
        selectedVariant,
        ch,
        highlightSet.has(ch) ? `${String(key)}-svg` : key,
        seed,
        glyph.isUserLearned,
        false,
        kern,
      ),
    );
  };

  const renderCharsWithScale = (
    str: string,
    keyPrefix: string,
    seedBase: number,
    scale = 1,
  ): React.ReactNode => {
    const chars = Array.from(str);
    if (scale === 1) {
      return chars.map((ch, i) =>
        renderCharOrFallback(
          ch,
          `${keyPrefix}-c-${i}`,
          seedBase + i * 7,
          chars[i + 1],
          chars[i - 1],
          chars.length === 1 ? 'isolated' : i === 0 ? 'start' : i === chars.length - 1 ? 'end' : 'middle',
        ),
      );
    }
    const subSizePx = Math.max(10, Math.round(sizePx * scale));
    const subDna = dna;
    return (
      <span
        key={keyPrefix}
        className="inline-flex items-baseline flex-nowrap"
        style={{ gap: '0.5px' }}
      >
        {chars.map((ch, i) => {
          const glyph =
            subDna.glyphs[ch] ||
            (/[A-Z]/.test(ch) ? subDna.glyphs[ch.toLowerCase()] : undefined);
          const personalSynth =
            !glyph || !glyph.isUserLearned
              ? synthesizeMissingHebrewGlyph(ch, subDna) || synthesizeMissingEnglishGlyph(ch, subDna)
              : null;
          const synth =
            personalSynth || (!glyph || glyph.variants.length === 0 ? synthesizeCompositeMathGlyph(ch, subDna) : null);
          if ((!glyph || glyph.variants.length === 0) && !synth) {
            return (
              <span
                key={`${keyPrefix}-sc-${i}`}
                className="font-hand-he inline-block"
                style={{ color: inkColor, fontSize: `${Math.round(subSizePx * 0.86)}px`, lineHeight: 1 }}
              >
                {ch}
              </span>
            );
          }
          const v = synth ? synth.variant : selectBestGlyphVariant(glyph!.variants, seedBase + i);
          const isLearnedStroke = synth ? synth.isDerivedFromUser : glyph!.isUserLearned;
          const zoneSpec = getGlyphZoneSpec(ch);
          const w = Math.max(
            Math.max(2, Math.round(subSizePx * zoneSpec.minWRatio)),
            Math.round(subSizePx * v.aspectRatio),
          );
          const baseStrokeW = Math.max(1.1, subSizePx * 0.08 * styleDNA.strokeWeight);
          const segments = strokesToOrganicSegments(
            isLearnedStroke ? v.strokes : morphFallbackStrokes(v.strokes, styleDNA.cornerSharpness),
            w,
            subSizePx,
            seedBase + i * 11,
            baseStrokeW,
            styleDNA.baselineJitter,
            !isLearnedStroke && sharpCorners,
          );
          return (
            <svg
              key={`${keyPrefix}-sv-${i}`}
              width={w}
              height={subSizePx}
              viewBox={`-1.5 -1.5 ${w + 3} ${subSizePx + 3}`}
              className="inline-block align-baseline overflow-visible"
              aria-label={ch}
            >
              {segments.map((seg, sIdx) => (
                <path
                  key={sIdx}
                  d={seg.d}
                  fill="none"
                  stroke={inkColor}
                  strokeWidth={seg.width}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </svg>
          );
        })}
      </span>
    );
  };

  const estimateNodesCharLen = (nodes: MathNode[]): number =>
    nodes.reduce((sum, n) => {
      if (n.type === 'text') return sum + n.value.length;
      if (n.type === 'fraction') return sum + Math.max(estimateNodesCharLen(n.num), estimateNodesCharLen(n.den));
      if (n.type === 'sqrt') return sum + 1 + estimateNodesCharLen(n.content);
      if (n.type === 'script') return sum + estimateNodesCharLen(n.base) + 1;
      if (n.type === 'bigop') return sum + 2;
      return sum + 1;
    }, 0);

  const renderMathNodes = (
    nodes: MathNode[],
    keyPrefix: string,
    wordIdx: number,
    scale = 1,
  ): React.ReactNode => {
    return (
      <span key={keyPrefix} className="inline-flex items-baseline flex-nowrap overflow-visible">
        {nodes.map((node, idx) => {
          const nKey = `${keyPrefix}-m-${idx}`;
          if (node.type === 'text') {
            return renderCharsWithScale(node.value, nKey, wordIdx * 13 + idx * 5, scale);
          }
          if (node.type === 'fraction') {
            const maxLen = Math.max(1, estimateNodesCharLen(node.num), estimateNodesCharLen(node.den));
            const fracScale = Math.max(0.46, scale * (lineStepPx ? 0.56 : 0.72));
            const overhangMul = 1 + (styleDNA.mathStyleDNA?.fracBarOverhangRatio ?? 0.1) * 1.4;
            const barW = Math.max(
              20,
              Math.round(maxLen * sizePx * scale * (lineStepPx ? 0.36 : 0.44) * overhangMul + 6),
            );
            return (
              <span
                key={nKey}
                className="inline-flex flex-col items-center leading-none align-middle mx-0.5 overflow-visible"
              >
                <span className={lineStepPx ? 'pb-0' : 'pb-0.5'}>
                  {renderMathNodes(node.num, `${nKey}-num`, wordIdx + idx, fracScale)}
                </span>
                <svg
                  width={barW}
                  height={4}
                  viewBox={`0 0 ${barW} 4`}
                  className="overflow-visible"
                  aria-hidden="true"
                >
                  <path
                    d={`M 1 2.2 Q ${Math.round(barW / 2)} 1.5 ${barW - 1} 2.0`}
                    fill="none"
                    stroke={inkColor}
                    strokeWidth={Math.max(1.3, sizePx * scale * 0.06 * styleDNA.strokeWeight)}
                    strokeLinecap="round"
                  />
                </svg>
                <span className={lineStepPx ? 'pt-0' : 'pt-0.5'}>
                  {renderMathNodes(node.den, `${nKey}-den`, wordIdx + idx + 3, fracScale)}
                </span>
              </span>
            );
          }
          if (node.type === 'sqrt') {
            const innerScale = Math.max(0.62, scale * 0.88);
            const h = Math.max(14, Math.round(sizePx * scale));
            const sw = Math.max(1.35, sizePx * scale * 0.068 * styleDNA.strokeWeight);
            return (
              <span key={nKey} className="inline-flex items-end mx-0.5 overflow-visible">
                <svg
                  width={Math.round(h * 0.48)}
                  height={h}
                  viewBox="0 0 14 24"
                  className="shrink-0 overflow-visible -me-0.5"
                  aria-hidden="true"
                >
                  <path
                    d="M 1 13 L 4 12 L 7 22 L 13 2.5"
                    fill="none"
                    stroke={inkColor}
                    strokeWidth={sw}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="relative inline-flex flex-col items-stretch px-1 pt-1 overflow-visible">
                  <svg
                    width="100%"
                    height={5}
                    viewBox="0 0 100 5"
                    preserveAspectRatio="none"
                    className="w-full h-[4px] overflow-visible -mb-0.5"
                    aria-hidden="true"
                  >
                    <path
                      d="M 0 2.6 Q 52 1.4 99 2.4 L 100 4.2"
                      fill="none"
                      stroke={inkColor}
                      strokeWidth={sw}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  <span className="inline-flex items-baseline">
                    {renderMathNodes(node.content, `${nKey}-rad`, wordIdx + idx + 2, innerScale)}
                  </span>
                </span>
              </span>
            );
          }
          if (node.type === 'bigop') {
            const limitScale = Math.max(0.45, scale * 0.56);
            const symScale = node.symbol === 'lim' ? scale * 0.92 : scale * 1.08;
            return (
              <span
                key={nKey}
                className="inline-flex flex-col items-center leading-none align-middle mx-0.5 overflow-visible"
              >
                {node.sup && (
                  <span className="-mb-0.5">
                    {renderMathNodes(node.sup, `${nKey}-sup`, wordIdx + idx + 1, limitScale)}
                  </span>
                )}
                <span>{renderCharsWithScale(node.symbol, `${nKey}-sym`, wordIdx * 11 + idx, symScale)}</span>
                {node.sub && (
                  <span className="-mt-0.5">
                    {renderMathNodes(node.sub, `${nKey}-sub`, wordIdx + idx + 2, limitScale)}
                  </span>
                )}
              </span>
            );
          }
          if (node.type === 'script') {
            const supScaleRatio = styleDNA.mathStyleDNA?.supScale ?? 0.64;
            const subScaleRatio = styleDNA.mathStyleDNA?.subScale ?? 0.64;
            const supRaise = styleDNA.mathStyleDNA?.supRaiseEm ?? 0.38;
            const subDrop = styleDNA.mathStyleDNA?.subDropEm ?? 0.22;
            const supScale = Math.max(0.5, scale * supScaleRatio);
            const subScale = Math.max(0.5, scale * subScaleRatio);
            return (
              <span key={nKey} className="inline-flex items-baseline flex-nowrap overflow-visible">
                {renderMathNodes(node.base, `${nKey}-base`, wordIdx + idx, scale)}
                {node.sup && node.sub ? (
                  <span className="inline-flex flex-col justify-between leading-none -ms-0.5 overflow-visible">
                    <span style={{ transform: `translateY(-${(supRaise * 0.62).toFixed(2)}em)` }}>
                      {renderMathNodes(node.sup, `${nKey}-sup`, wordIdx + idx + 1, supScale)}
                    </span>
                    <span style={{ transform: `translateY(${(subDrop * 0.75).toFixed(2)}em)` }}>
                      {renderMathNodes(node.sub, `${nKey}-sub`, wordIdx + idx + 2, subScale)}
                    </span>
                  </span>
                ) : node.sup ? (
                  <span
                    className="inline-flex items-baseline overflow-visible"
                    style={{ transform: `translateY(-${supRaise.toFixed(2)}em)` }}
                  >
                    {renderMathNodes(node.sup, `${nKey}-sup`, wordIdx + idx + 1, supScale)}
                  </span>
                ) : node.sub ? (
                  <span
                    className="inline-flex items-baseline overflow-visible"
                    style={{ transform: `translateY(${subDrop.toFixed(2)}em)` }}
                  >
                    {renderMathNodes(node.sub, `${nKey}-sub`, wordIdx + idx + 2, subScale)}
                  </span>
                ) : null}
              </span>
            );
          }
          return null;
        })}
      </span>
    );
  };

  const renderWord = (word: string, keyPrefix: string, wordIdx: number) => {
    // 0. Check user's Personal Formula Vault (`formulaUnits`) for exact saved 2D handwritten formulas
    if (!HEBREW_CHAR_REGEX.test(word) && dna.formulaUnits) {
      const fKey = normalizeFormulaKey(word);
      const savedFormula = dna.formulaUnits[fKey];
      if (savedFormula && savedFormula.variants.length > 0) {
        const morphedFormula = synthesizeLivingMultiUnitVariant(
          savedFormula.variants,
          wordIdx * 19 + 3,
          styleDNA,
        );
        return (
          <span key={keyPrefix} className="inline-flex items-center align-middle overflow-visible">
            {renderVariantSvg(
              morphedFormula,
              word,
              `${keyPrefix}-fvault`,
              wordIdx * 19,
              true,
              true,
            )}
          </span>
        );
      }
    }

    // 1. 2D Math AST (fractions including spaced "3 / 7", roots √(...), big ops ∫_0^∞, scripts x^2 / θ_1 / x²)
    if (has2DMathStructure(word)) {
      const punctMatch = word.match(/^(.+?)([.,:;!?]+)$/);
      const mathCore = punctMatch ? punctMatch[1] : word;
      const trailingPunct = punctMatch ? punctMatch[2] : '';
      const astNodes = parseMathExpression(mathCore);
      return (
        <span
          key={keyPrefix}
          className="inline-flex items-center gap-0.5 align-middle overflow-visible"
          style={lineStepPx ? { height: `${lineStepPx}px` } : undefined}
        >
          {renderMathNodes(astNodes, `${keyPrefix}-ast`, wordIdx, 1)}
          {trailingPunct && renderCharsWithScale(trailingPunct, `${keyPrefix}-mp`, wordIdx + 7, 1)}
        </span>
      );
    }

    const cleanCore = normalizeWordToken(word);
    const allWordCharsIncluded = Array.from(cleanCore || word).every((c) =>
      isCharCategoryIncluded(c, styleDNA),
    );
    const wordContainsHighlight =
      highlightSet.size > 0 && Array.from(word).some((c) => highlightSet.has(c));
    const wordEntry =
      allWordCharsIncluded && !wordContainsHighlight && cleanCore
        ? dna.wordUnits?.[cleanCore]
        : undefined;

    if (cleanCore && wordEntry && wordEntry.variants.length > 0 && word === cleanCore) {
      const morphedWord = synthesizeLivingMultiUnitVariant(wordEntry.variants, wordIdx * 17 + 5, styleDNA);
      return (
        <span key={keyPrefix} className="inline-flex items-baseline flex-nowrap">
          {renderVariantSvg(
            morphedWord,
            word,
            `${keyPrefix}-whole`,
            wordIdx * 17,
            true,
            true,
          )}
        </span>
      );
    }

    if (cleanCore && wordEntry && wordEntry.variants.length > 0 && word.includes(cleanCore)) {
      const startIdx = word.indexOf(cleanCore);
      const leading = Array.from(word.slice(0, startIdx));
      const trailing = Array.from(word.slice(startIdx + cleanCore.length));
      const morphedCore = synthesizeLivingMultiUnitVariant(wordEntry.variants, wordIdx * 17 + 7, styleDNA);
      return (
        <span
          key={keyPrefix}
          className="inline-flex items-baseline flex-nowrap"
          style={{ gap: charGapPx }}
        >
          {leading.map((ch, i) => renderCharOrFallback(ch, `lead-${i}`, wordIdx * 11 + i))}
          {renderVariantSvg(
            morphedCore,
            cleanCore,
            `${keyPrefix}-core`,
            wordIdx * 17,
            true,
            true,
          )}
          {trailing.map((ch, i) => renderCharOrFallback(ch, `trail-${i}`, wordIdx * 19 + i))}
        </span>
      );
    }

    const chars = Array.from(word);
    const nodes: React.ReactNode[] = [];
    let cIdx = 0;

    while (cIdx < chars.length) {
      if (
        cIdx + 1 < chars.length &&
        isCharCategoryIncluded(chars[cIdx], styleDNA) &&
        isCharCategoryIncluded(chars[cIdx + 1], styleDNA)
      ) {
        const pairStr = chars[cIdx] + chars[cIdx + 1];
        const pairHasHighlight = highlightSet.has(chars[cIdx]) || highlightSet.has(chars[cIdx + 1]);
        const pairEntry = !pairHasHighlight ? dna.pairUnits?.[pairStr] : undefined;
        if (pairEntry && pairEntry.variants.length > 0) {
          const morphedPair = synthesizeLivingMultiUnitVariant(
            pairEntry.variants,
            wordIdx * 13 + cIdx * 5,
            styleDNA,
          );
          nodes.push(
            renderVariantSvg(
              morphedPair,
              pairStr,
              `pair-${cIdx}`,
              wordIdx * 13 + cIdx,
              true,
              true,
            ),
          );
          cIdx += 2;
          continue;
        }
      }

      nodes.push(
        renderCharOrFallback(
          chars[cIdx],
          `ch-${cIdx}`,
          wordIdx * 13 + cIdx * 7,
          chars[cIdx + 1],
          chars[cIdx - 1],
          chars.length === 1 ? 'isolated' : cIdx === 0 ? 'start' : cIdx === chars.length - 1 ? 'end' : 'middle',
        ),
      );
      cIdx += 1;
    }

    return (
      <span
        key={keyPrefix}
        className="inline-flex items-baseline flex-nowrap"
        style={{ gap: charGapPx }}
      >
        {nodes}
      </span>
    );
  };

  const lockedWordBoxStyle: React.CSSProperties | undefined = lineStepPx
    ? {
        height: `${lineStepPx}px`,
        display: 'inline-flex',
        alignItems: 'flex-end',
        paddingBottom: '0px',
      }
    : undefined;

  const wrapInLineBox = (
    node: React.ReactNode,
    key: React.Key,
    tok: string,
    wordIdx: number,
  ) => {
    const pausePx = computePunctuationPausePx(tok, baseWordGapPx, wordIdx, styleDNA.baselineJitter);
    const wristArcPx = computeWordWristArcPx(wordIdx, styleDNA.baselineJitter);
    // Subtle deterministic per-word wrist rotation (±0.5deg) for organic handwritten rhythm
    const jitterScale = Math.max(0.25, Math.min(1.5, styleDNA.baselineJitter || 0.7));
    const microTiltDeg =
      tok.length >= 2
        ? Number((Math.sin(wordIdx * 2.13 + tok.length * 0.7) * 0.42 * jitterScale).toFixed(2))
        : 0;
    const transformParts: string[] = [];
    if (wristArcPx !== 0) transformParts.push(`translateY(${wristArcPx}px)`);
    if (Math.abs(microTiltDeg) >= 0.08) transformParts.push(`rotate(${microTiltDeg}deg)`);
    const wordTransform = transformParts.length > 0 ? transformParts.join(' ') : undefined;

    if (!lineStepPx) {
      if (pausePx === 0 && !wordTransform) return node;
      return (
        <span
          key={key}
          style={{
            marginInlineEnd: pausePx !== 0 ? `${pausePx}px` : undefined,
            transform: wordTransform,
          }}
          className="inline-flex items-baseline"
        >
          {node}
        </span>
      );
    }
    return (
      <span
        key={key}
        style={{
          ...lockedWordBoxStyle,
          marginInlineEnd: pausePx !== 0 ? `${pausePx}px` : undefined,
          transform: wordTransform,
        }}
        className="shrink-0 overflow-visible"
      >
        {node}
      </span>
    );
  };

  if (lineStepPx) {
    const isCentered = className.includes('justify-center');
    return (
      <span className={`flex flex-col w-full ${className}`}>
        {paragraphs.map((para, pIdx) => {
          const paraRuns = splitBidirectionalRuns(para);
          if (paraRuns.length === 0) {
            return (
              <span
                key={`empty-${pIdx}`}
                className="block w-full"
                style={{ height: `${lineStepPx}px` }}
                aria-hidden="true"
              />
            );
          }
          return (
            <span
              key={`para-${pIdx}`}
              className={`flex flex-wrap items-end w-full ${isCentered ? 'justify-center' : ''}`}
              style={{
                columnGap: `${baseWordGapPx}px`,
                rowGap: 0,
              }}
            >
              {paraRuns.map((run, rIdx) => {
                if (run.dir === 'ltr') {
                  return (
                    <span
                      key={`run-${pIdx}-${rIdx}`}
                      dir="ltr"
                      className="inline-flex flex-wrap items-end max-w-full"
                      style={{ columnGap: `${baseWordGapPx}px`, rowGap: 0 }}
                    >
                      {run.tokens.map((tok, tIdx) => {
                        const wIdx = pIdx * 37 + rIdx * 10 + tIdx;
                        return wrapInLineBox(
                          renderWord(tok, `${pIdx}-${rIdx}-${tIdx}`, wIdx),
                          `wbox-${pIdx}-${rIdx}-${tIdx}`,
                          tok,
                          wIdx,
                        );
                      })}
                    </span>
                  );
                }
                return (
                  <React.Fragment key={`run-${pIdx}-${rIdx}`}>
                    {run.tokens.map((tok, tIdx) => {
                      const wIdx = pIdx * 37 + rIdx * 10 + tIdx;
                      return wrapInLineBox(
                        renderWord(tok, `${pIdx}-${rIdx}-${tIdx}`, wIdx),
                        `wbox-${pIdx}-${rIdx}-${tIdx}`,
                        tok,
                        wIdx,
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </span>
          );
        })}
      </span>
    );
  }

  const runs = splitBidirectionalRuns(text);

  return (
    <span
      className={`inline-flex flex-wrap items-baseline gap-y-1.5 ${className}`}
      style={{
        columnGap: `${baseWordGapPx}px`,
      }}
    >
      {runs.map((run, rIdx) => {
        if (run.dir === 'ltr') {
          return (
            <span
              key={`run-${rIdx}`}
              dir="ltr"
              className="inline-flex flex-wrap items-baseline"
              style={{ columnGap: `${baseWordGapPx}px` }}
            >
              {run.tokens.map((tok, tIdx) => {
                const wIdx = rIdx * 10 + tIdx;
                return wrapInLineBox(
                  renderWord(tok, `${rIdx}-${tIdx}`, wIdx),
                  `iwbox-${rIdx}-${tIdx}`,
                  tok,
                  wIdx,
                );
              })}
            </span>
          );
        }
        return (
          <React.Fragment key={`run-${rIdx}`}>
            {run.tokens.map((tok, tIdx) => {
              const wIdx = rIdx * 10 + tIdx;
              return wrapInLineBox(
                renderWord(tok, `${rIdx}-${tIdx}`, wIdx),
                `iwbox-${rIdx}-${tIdx}`,
                tok,
                wIdx,
              );
            })}
          </React.Fragment>
        );
      })}
    </span>
  );
}
