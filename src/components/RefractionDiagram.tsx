import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';

interface RefractionDiagramProps {
  mode: 'typed' | 'handwritten' | 'interactive';
  angleDeg?: number;
  n1?: number;
  n2?: number;
  onAngleChange?: (angle: number) => void;
  compact?: boolean;
}

export function RefractionDiagram({
  mode,
  angleDeg = 45,
  n1 = 1.0,
  n2 = 1.5,
  onAngleChange,
  compact = false,
}: RefractionDiagramProps) {
  const { t } = useLanguage();
  const clampedAngle = Math.max(5, Math.min(82, angleDeg));
  const rad1 = (clampedAngle * Math.PI) / 180;
  const sin2 = (n1 / n2) * Math.sin(rad1);
  const isTotalReflection = Math.abs(sin2) > 1;
  const rad2 = isTotalReflection ? rad1 : Math.asin(sin2);
  const angle2Deg = Math.round((rad2 * 180) / Math.PI);

  // Center of interface
  const cx = 150;
  const cy = 92;
  const rayLen = 78;

  // Incident ray comes from top-left toward (cx, cy)
  const x1 = cx - rayLen * Math.sin(rad1);
  const y1 = cy - rayLen * Math.cos(rad1);

  // Refracted (or reflected) ray goes from (cx, cy) into medium 2 (or reflects up-right)
  const x2 = isTotalReflection
    ? cx + rayLen * Math.sin(rad1)
    : cx + rayLen * Math.sin(rad2);
  const y2 = isTotalReflection
    ? cy - rayLen * Math.cos(rad1)
    : cy + rayLen * Math.cos(rad2);

  // Midpoint arrows
  const mx1 = (x1 + cx) / 2;
  const my1 = (y1 + cy) / 2;
  const mx2 = (cx + x2) / 2;
  const my2 = (cy + y2) / 2;

  const isHand = mode === 'handwritten';
  const isInteractive = mode === 'interactive';
  const rayStroke = isInteractive ? '#22C55E' : '#1F2937';

  return (
    <div className="w-full">
      <div
        className={`flex ${isInteractive ? 'flex-col sm:flex-row items-center gap-4' : 'flex-col items-center'}`}
      >
        <div
          className={`relative w-full ${
            isInteractive
              ? 'max-w-[300px] rounded-xl border border-[#DCE4DC] bg-[#F7FAF6] overflow-hidden'
              : ''
          }`}
        >
          <svg
            viewBox="0 0 300 184"
            className={`w-full ${compact ? 'h-36' : 'h-44'} select-none`}
            aria-label={t('תרשים חוק סנל', "Snell's law diagram")}
          >
            {/* Medium 2 tint */}
            <defs>
              <linearGradient id={`glassGrad-${mode}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={isInteractive ? '#BFE0DC' : '#DCE4DF'} stopOpacity="0.6" />
                <stop offset="100%" stopColor={isInteractive ? '#DCECE8' : '#ECEBE5'} stopOpacity="0.35" />
              </linearGradient>
              <pattern
                id={`hatch-${mode}`}
                width="8"
                height="8"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line x1="0" y1="0" x2="0" y2="8" stroke="#9CA3AF" strokeWidth="0.9" opacity="0.45" />
              </pattern>
            </defs>

            {isInteractive ? (
              <rect x="0" y={cy} width="300" height={184 - cy} fill={`url(#glassGrad-${mode})`} />
            ) : (
              <rect x="44" y={cy} width="212" height="12" fill={`url(#hatch-${mode})`} />
            )}

            {/* Interface line */}
            <line
              x1={isInteractive ? 0 : 42}
              y1={cy}
              x2={isInteractive ? 300 : 258}
              y2={cy}
              stroke="#374151"
              strokeWidth={isHand ? '1.3' : '1.4'}
            />

            {/* Normal dashed line */}
            <line
              x1={cx}
              y1="22"
              x2={cx}
              y2="164"
              stroke="#6B7280"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />

            {/* Angle arcs */}
            <path
              d={`M ${cx} ${cy - 26} A 26 26 0 0 0 ${cx - 26 * Math.sin(rad1)} ${cy - 26 * Math.cos(rad1)}`}
              fill="none"
              stroke={isInteractive ? '#16A34A' : '#4B5563'}
              strokeWidth="1.3"
            />
            {!isTotalReflection && (
              <path
                d={`M ${cx} ${cy + 26} A 26 26 0 0 0 ${cx + 26 * Math.sin(rad2)} ${cy + 26 * Math.cos(rad2)}`}
                fill="none"
                stroke={isInteractive ? '#16A34A' : '#4B5563'}
                strokeWidth="1.3"
              />
            )}

            {/* Incident ray */}
            <line
              x1={x1}
              y1={y1}
              x2={cx}
              y2={cy}
              stroke={rayStroke}
              strokeWidth={isInteractive ? '2.2' : '1.7'}
              strokeLinecap="round"
            />
            {/* Arrowhead on incident ray */}
            <circle cx={mx1} cy={my1} r={isInteractive ? '2.5' : '0'} fill="#16A34A" />
            <path
              d={`M ${mx1 - 5 * Math.sin(rad1) - 4 * Math.cos(rad1)} ${mx1 ? my1 - 5 * Math.cos(rad1) + 4 * Math.sin(rad1) : 0} L ${mx1 + 3 * Math.sin(rad1)} ${my1 + 3 * Math.cos(rad1)} L ${mx1 - 5 * Math.sin(rad1) + 4 * Math.cos(rad1)} ${my1 - 5 * Math.cos(rad1) - 4 * Math.sin(rad1)}`}
              fill="none"
              stroke={rayStroke}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Refracted ray */}
            <line
              x1={cx}
              y1={cy}
              x2={x2}
              y2={y2}
              stroke={rayStroke}
              strokeWidth={isInteractive ? '2.2' : '1.7'}
              strokeLinecap="round"
            />
            <path
              d={`M ${mx2 - 5 * Math.sin(rad2) - 4 * Math.cos(rad2)} ${my2 - 5 * Math.cos(rad2) + 4 * Math.sin(rad2)} L ${mx2 + 3 * Math.sin(rad2)} ${my2 + 3 * Math.cos(rad2)} L ${mx2 - 5 * Math.sin(rad2) + 4 * Math.cos(rad2)} ${my2 - 5 * Math.cos(rad2) - 4 * Math.sin(rad2)}`}
              fill="none"
              stroke={rayStroke}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Interface dot */}
            {isInteractive && <circle cx={cx} cy={cy} r="4" fill="#22C55E" stroke="#FFFFFF" strokeWidth="1.5" />}

            {/* Labels */}
            {!isInteractive && (
              <text
                x={cx}
                y="16"
                textAnchor="middle"
                fill="#374151"
                fontSize="12"
                className={isHand ? 'font-hand-he' : ''}
              >
                {t('אנך', 'Normal')}
              </text>
            )}

            {/* Medium labels */}
            {isInteractive ? (
              <>
                <text x="18" y="54" fill="#1F2937" fontSize="13" fontWeight="600">
                  {t('אוויר', 'Air')}
                </text>
                <text x="18" y="72" fill="#374151" fontSize="12" className="font-math" fontStyle="italic">
                  n₁ = {n1.toFixed(2)}
                </text>
                <text x="18" y="124" fill="#1F2937" fontSize="13" fontWeight="600">
                  {t('זכוכית', 'Glass')}
                </text>
                <text x="18" y="142" fill="#374151" fontSize="12" className="font-math" fontStyle="italic">
                  n₂ = {n2.toFixed(2)}
                </text>
              </>
            ) : (
              <>
                <text x="220" y="78" fill="#1F2937" fontSize="14" className="font-math" fontStyle="italic">
                  n₁
                </text>
                <text x="220" y="124" fill="#1F2937" fontSize="14" className="font-math" fontStyle="italic">
                  n₂
                </text>
              </>
            )}

            {/* Ray / Angle labels */}
            <text
              x={cx - 28}
              y={cy - 34}
              fill="#112A20"
              fontSize="12.5"
              className="font-math"
              fontStyle="italic"
            >
              {isInteractive ? `θ₁ = ${clampedAngle}°` : 'θ₁'}
            </text>
            <text
              x={cx + 16}
              y={cy + 46}
              fill="#112A20"
              fontSize="12.5"
              className="font-math"
              fontStyle="italic"
            >
              {isInteractive
                ? isTotalReflection
                  ? t('החזרה מלאה', 'Total reflection')
                  : `θ₂ = ${angle2Deg}°`
                : 'θ₂'}
            </text>

            {!isInteractive && (
              <>
                <text
                  x="76"
                  y="32"
                  fill="#374151"
                  fontSize="11.5"
                  className={isHand ? 'font-hand-he' : ''}
                >
                  {t('קרן פוגעת', 'Incident ray')}
                </text>
                <text
                  x="212"
                  y="168"
                  fill="#374151"
                  fontSize="11.5"
                  className={isHand ? 'font-hand-he' : ''}
                >
                  {t('קרן נשברת', 'Refracted ray')}
                </text>
              </>
            )}
          </svg>
        </div>

        {isInteractive && onAngleChange && (
          <div className="flex-1 w-full px-2 py-2 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-[#1F2937]">
                <span>{t('זווית פגיעה', 'Incident angle')}</span>
                <span className="font-mono-num text-[#093626] font-semibold bg-[#E4EDE6] px-2.5 py-0.5 rounded-md">
                  {clampedAngle}°
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={80}
                value={clampedAngle}
                onChange={(e) => onAngleChange(Number(e.target.value))}
                className="ketav-slider w-full"
                aria-label={t('זווית פגיעה', 'Incident angle')}
              />
              <div className="flex justify-between text-[11px] text-[#6B7280] font-mono-num">
                <span>5°</span>
                <span>
                  {t('זווית שבירה:', 'Refracted angle:')}{' '}
                  {isTotalReflection ? t('החזרה מלאה', 'Total reflection') : `${angle2Deg}°`}
                </span>
                <span>80°</span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-1.5 text-[11px] text-[#4B5563]">
              <span>{t('נוצר עם AI', 'Generated with AI')}</span>
              <span className="text-[#84CC16] font-bold">✦</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
