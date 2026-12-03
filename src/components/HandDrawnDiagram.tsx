import React from 'react';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import type { HandDrawnDiagramSpec, PaperTone } from '../types';
import { getPaperPalette } from '../engine/paperStyles';
import {
  buildArrowheadPaths,
  buildHandLinePath,
  clampCoord,
  getDiagramFillTint,
  getDiagramStrokeColor,
} from '../engine/diagramCanvas';
import { PersonalInkText } from './PersonalInkText';
import { useLanguage } from '../i18n/LanguageContext';

interface HandDrawnDiagramProps {
  spec: HandDrawnDiagramSpec;
  dna: HandwritingDNAStore;
  paperTone: PaperTone;
  lineStepPx: number;
  inkSizePx?: number;
  slantDeg?: number;
  useVectorInk?: boolean;
}

export function HandDrawnDiagram({
  spec,
  dna,
  paperTone,
  lineStepPx,
  inkSizePx = 15,
  slantDeg = -1.5,
  useVectorInk = true,
}: HandDrawnDiagramProps) {
  const { t } = useLanguage();
  const palette = getPaperPalette(paperTone);
  const shapes = Array.isArray(spec.shapes) ? spec.shapes : [];
  const labels = Array.isArray(spec.labels) ? spec.labels : [];

  // Lock diagram height to an integer multiple of lineStepPx so subsequent lines align cleanly
  const targetRows =
    spec.aspectRatio === 'tall' ? 7 : spec.aspectRatio === 'square' ? 6 : 5;
  const canvasRows = Math.max(4, targetRows);
  const svgHeightPx = canvasRows * lineStepPx;

  const vw = 440;
  const vh = 240;
  const pxX = (p: number) => (clampCoord(p) / 100) * vw;
  const pxY = (p: number) => (clampCoord(p) / 100) * vh;

  return (
    <div className="w-full" style={{ margin: 0 }}>
      {spec.title?.trim() && (
        <div
          className="flex items-end justify-between"
          style={{ height: `${lineStepPx}px`, paddingBottom: '2px' }}
        >
          {useVectorInk ? (
            <PersonalInkText
              text={spec.title}
              dna={dna}
              sizePx={Math.max(13, inkSizePx - 1)}
              lineStepPx={lineStepPx}
              slantDeg={slantDeg}
              inkColor={palette.headingInk}
            />
          ) : (
            <span
              className="font-hand-he text-sm font-semibold"
              style={{ color: palette.headingInk, lineHeight: `${lineStepPx}px` }}
            >
              {spec.title}
            </span>
          )}
        </div>
      )}

      <div
        className="relative w-full rounded-xl border border-dashed overflow-hidden"
        style={{
          height: `${svgHeightPx}px`,
          borderColor: palette.borderColor,
          backgroundColor: palette.noteCardBg,
        }}
      >
        <svg
          viewBox={`0 0 ${vw} ${vh}`}
          preserveAspectRatio="none"
          className="w-full h-full block"
          aria-label={spec.title || t('שרטוט בכתב יד', 'Hand-drawn diagram')}
        >
          {shapes.map((shape, idx) => {
            const strokeColor = getDiagramStrokeColor(shape.tone, paperTone);
            const fillTint = getDiagramFillTint(shape.tone, paperTone);
            const dashArray = shape.dashed ? '6 5' : undefined;
            const commonProps = {
              stroke: strokeColor,
              strokeWidth: 2.1,
              strokeLinecap: 'round' as const,
              strokeLinejoin: 'round' as const,
              strokeDasharray: dashArray,
            };

            const x1 = pxX(shape.x1 ?? 15);
            const y1 = pxY(shape.y1 ?? 50);
            const x2 = pxX(shape.x2 ?? 85);
            const y2 = pxY(shape.y2 ?? 50);

            if (shape.kind === 'axes') {
              const ox = pxX(shape.x1 ?? 14);
              const oy = pxY(shape.y1 ?? 84);
              const ex = pxX(shape.x2 ?? 90);
              const ey = pxY(shape.y2 ?? 12);
              const xHeads = buildArrowheadPaths(ox, oy, ex, oy, 8);
              const yHeads = buildArrowheadPaths(ox, oy, ox, ey, 8);
              return (
                <g key={idx}>
                  <path d={buildHandLinePath(ox, oy, ex, oy, idx * 17 + 1)} fill="none" {...commonProps} />
                  {xHeads.map((hd, hi) => (
                    <path key={`xh-${hi}`} d={hd} fill="none" {...commonProps} strokeDasharray={undefined} />
                  ))}
                  <path d={buildHandLinePath(ox, oy, ox, ey, idx * 17 + 5)} fill="none" {...commonProps} />
                  {yHeads.map((hd, hi) => (
                    <path key={`yh-${hi}`} d={hd} fill="none" {...commonProps} strokeDasharray={undefined} />
                  ))}
                </g>
              );
            }

            if (shape.kind === 'line') {
              return (
                <path
                  key={idx}
                  d={buildHandLinePath(x1, y1, x2, y2, idx * 19 + 3)}
                  fill="none"
                  {...commonProps}
                />
              );
            }

            if (shape.kind === 'arrow') {
              const heads = buildArrowheadPaths(x1, y1, x2, y2, 8.5);
              return (
                <g key={idx}>
                  <path
                    d={buildHandLinePath(x1, y1, x2, y2, idx * 23 + 3)}
                    fill="none"
                    {...commonProps}
                  />
                  {heads.map((hd, hi) => (
                    <path key={hi} d={hd} fill="none" {...commonProps} strokeDasharray={undefined} />
                  ))}
                </g>
              );
            }

            if (shape.kind === 'curve') {
              const cx = pxX(shape.cx ?? (clampCoord(shape.x1, 15) + clampCoord(shape.x2, 85)) / 2);
              const cy = pxY(shape.cy ?? 20);
              return (
                <path
                  key={idx}
                  d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`}
                  fill="none"
                  {...commonProps}
                />
              );
            }

            if (shape.kind === 'rect') {
              const left = Math.min(x1, x2);
              const top = Math.min(y1, y2);
              const w = Math.max(12, Math.abs(x2 - x1));
              const h = Math.max(12, Math.abs(y2 - y1));
              const borderPath = [
                buildHandLinePath(left, top, left + w, top, idx * 31 + 1),
                buildHandLinePath(left + w, top, left + w, top + h, idx * 31 + 2),
                buildHandLinePath(left + w, top + h, left, top + h, idx * 31 + 3),
                buildHandLinePath(left, top + h, left, top, idx * 31 + 4),
              ].join(' ');
              return (
                <g key={idx}>
                  <rect x={left} y={top} width={w} height={h} rx={4} fill={fillTint} stroke="none" />
                  <path d={borderPath} fill="none" {...commonProps} />
                </g>
              );
            }

            if (shape.kind === 'circle' || shape.kind === 'ellipse') {
              const cx = pxX(shape.cx ?? 50);
              const cy = pxY(shape.cy ?? 50);
              const rx =
                shape.kind === 'circle'
                  ? (clampCoord(shape.r, 15) / 100) * Math.min(vw, vh)
                  : (clampCoord(shape.rx ?? shape.r, 20) / 100) * vw;
              const ry =
                shape.kind === 'circle'
                  ? rx
                  : (clampCoord(shape.ry ?? shape.r, 14) / 100) * vh;
              return (
                <ellipse
                  key={idx}
                  cx={cx}
                  cy={cy}
                  rx={Math.max(6, rx)}
                  ry={Math.max(6, ry)}
                  fill={fillTint}
                  {...commonProps}
                />
              );
            }

            if (shape.kind === 'polyline' && Array.isArray(shape.points) && shape.points.length >= 2) {
              const segs = shape.points.slice(0, -1).map((p0, pIdx) => {
                const p1 = shape.points![pIdx + 1];
                return buildHandLinePath(
                  pxX(p0.x),
                  pxY(p0.y),
                  pxX(p1.x),
                  pxY(p1.y),
                  idx * 41 + pIdx,
                );
              });
              return <path key={idx} d={segs.join(' ')} fill="none" {...commonProps} />;
            }

            return null;
          })}
        </svg>

        {/* Diagram Labels rendered in user's own handwriting */}
        {labels.map((lbl, idx) => {
          const leftPct = Math.max(4, Math.min(94, Number(lbl.x) || 50));
          const topPct = Math.max(6, Math.min(90, Number(lbl.y) || 50));
          const color =
            lbl.tone === 'accent'
              ? getDiagramStrokeColor('accent', paperTone)
              : lbl.tone === 'secondary'
                ? getDiagramStrokeColor('secondary', paperTone)
                : lbl.tone === 'muted'
                  ? palette.mutedText
                  : palette.ink;
          const translateX =
            lbl.align === 'left' ? '0%' : lbl.align === 'right' ? '-100%' : '-50%';

          return (
            <div
              key={idx}
              dir="auto"
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                transform: `translate(${translateX}, -50%)`,
                color,
              }}
              className="absolute pointer-events-none px-1 rounded leading-none whitespace-nowrap"
            >
              {useVectorInk ? (
                <PersonalInkText
                  text={lbl.text}
                  dna={dna}
                  sizePx={Math.max(11, Math.min(15, inkSizePx - 3))}
                  slantDeg={slantDeg}
                  inkColor={color}
                  spacing="compact"
                />
              ) : (
                <span className="font-hand-he text-xs font-semibold" style={{ color }}>
                  {lbl.text}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {spec.caption?.trim() && (
        <div
          className="text-center text-xs"
          style={{
            height: `${lineStepPx}px`,
            lineHeight: `${lineStepPx}px`,
            color: palette.mutedText,
          }}
        >
          {spec.caption}
        </div>
      )}
    </div>
  );
}
