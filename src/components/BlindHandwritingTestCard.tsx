import React, { useMemo, useState } from 'react';
import { Eye, RefreshCw, Sparkles, Target } from 'lucide-react';
import {
  pickBlindTestTrial,
  recordBlindTestResult,
  type GlyphVariant,
  type HandwritingDNAStore,
} from '../engine/handwritingDNA';
import { PersonalInkText } from './PersonalInkText';
import { useLanguage } from '../i18n/LanguageContext';

interface BlindHandwritingTestCardProps {
  dnaStore: HandwritingDNAStore;
  inkColor?: string;
  onUpdateDNA: (next: HandwritingDNAStore) => void;
  onRefineChar?: (char: string) => void;
}

function renderRealWordSvg(variant: GlyphVariant, inkColor: string) {
  const w = Math.max(76, Math.round(36 * (variant.aspectRatio || 1.8)));
  const h = 44;
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="overflow-visible select-none"
      aria-hidden="true"
    >
      {variant.strokes.map((st, sIdx) => {
        if (!st || st.length === 0) return null;
        if (st.length === 1) {
          return (
            <circle
              key={sIdx}
              cx={st[0][0] * w}
              cy={st[0][1] * h}
              r={1.4}
              fill={inkColor}
            />
          );
        }
        const d = st
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(pt[0] * w).toFixed(1)} ${(pt[1] * h).toFixed(1)}`)
          .join(' ');
        return (
          <path
            key={sIdx}
            d={d}
            fill="none"
            stroke={inkColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}

export const BlindHandwritingTestCard: React.FC<BlindHandwritingTestCardProps> = ({
  dnaStore,
  inkColor = '#1E3A8A',
  onUpdateDNA,
  onRefineChar,
}) => {
  const { t } = useLanguage();
  const [trialSeed, setTrialSeed] = useState<number>(() => Date.now());
  const [pickedSide, setPickedSide] = useState<'A' | 'B' | null>(null);
  const [flaggedChar, setFlaggedChar] = useState<string | null>(null);

  const trial = useMemo(() => pickBlindTestTrial(dnaStore, trialSeed), [dnaStore, trialSeed]);

  // Strip wordUnits & pairUnits so the synthetic candidate is genuinely synthesized letter-by-letter
  const charOnlyDna = useMemo<HandwritingDNAStore>(
    () => ({
      ...dnaStore,
      wordUnits: {},
      pairUnits: {},
    }),
    [dnaStore],
  );

  if (!trial) return null;

  const isRevealed = pickedSide !== null;
  const fooledUser = isRevealed && pickedSide !== trial.realOnSide;
  const stats = dnaStore.blindTestStats;

  const handlePick = (side: 'A' | 'B') => {
    if (isRevealed) return;
    setPickedSide(side);
    const fooled = side !== trial.realOnSide;
    const updated = recordBlindTestResult(dnaStore, {
      word: trial.word,
      fooledUser: fooled,
    });
    onUpdateDNA(updated);
  };

  const handleFlagChar = (ch: string) => {
    setFlaggedChar(ch);
    const updated = recordBlindTestResult(dnaStore, {
      word: trial.word,
      fooledUser: false,
      telltaleChar: ch,
    });
    onUpdateDNA(updated);
    onRefineChar?.(ch);
  };

  const handleNextTrial = () => {
    setPickedSide(null);
    setFlaggedChar(null);
    setTrialSeed((s) => s + 1);
  };

  const renderOption = (side: 'A' | 'B') => {
    const isReal = trial.realOnSide === side;
    const isSelected = pickedSide === side;
    const borderClass = !isRevealed
      ? 'border-[#DDD6C7] dark:border-[#243D33] hover:border-[#84CC16] bg-white dark:bg-[#11201B]'
      : isReal
        ? 'border-[#16A34A] bg-[#F0FDF4] dark:bg-[#122D21]'
        : isSelected
          ? 'border-[#D97706] bg-[#FFFBEB] dark:bg-[#2B2314]'
          : 'border-[#DDD6C7]/70 dark:border-[#243D33]/70 bg-white/70 dark:bg-[#11201B]/70';

    return (
      <button
        type="button"
        disabled={isRevealed}
        onClick={() => handlePick(side)}
        className={`flex-1 min-h-[92px] rounded-2xl border-2 p-3 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer disabled:cursor-default ${borderClass}`}
      >
        <div className="min-h-[44px] flex items-center justify-center">
          {isReal ? (
            renderRealWordSvg(trial.realVariant, inkColor)
          ) : (
            <PersonalInkText
              text={trial.word}
              dna={charOnlyDna}
              sizePx={34}
              inkColor={inkColor}
              spacing="medium"
            />
          )}
        </div>
        <span className="text-[11px] font-medium text-[#586A61] dark:text-[#9AB1A6]">
          {!isRevealed
            ? t(side === 'A' ? 'אפשרות א׳ — זה שלי' : 'אפשרות ב׳ — זה שלי', side === 'A' ? 'Option A — Mine' : 'Option B — Mine')
            : isReal
              ? t('הדיו האמיתי שלך', 'Your real ink')
              : t('סינתזת המנוע', 'Engine synthesis')}
        </span>
      </button>
    );
  };

  return (
    <div className="bg-white/95 dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-2xl p-4 space-y-3 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-[#0F5132] dark:text-[#A3E635]" />
          <h4 className="text-sm font-bold text-[#093626] dark:text-[#F0F7F3]">
            {t('מבחן עיוור: מי הכתב האמיתי שלך?', 'Blind Test: Which one is your real handwriting?')}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {stats && stats.totalTrials > 0 && (
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#EFECE3] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]">
              {t(`שיעור הטעיה: ${stats.foolRatePct}% (${stats.fooledCount}/${stats.totalTrials})`, `Fool rate: ${stats.foolRatePct}% (${stats.fooledCount}/${stats.totalTrials})`)}
            </span>
          )}
          <button
            type="button"
            onClick={handleNextTrial}
            className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-lg bg-[#F4F1EA] dark:bg-[#1A3028] text-[#093626] dark:text-[#D9E9CF] hover:bg-[#E7E2D6] cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            {t('מילה אחרת', 'Next word')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {renderOption('A')}
        {renderOption('B')}
      </div>

      {isRevealed && (
        <div className="rounded-xl bg-[#F7F5EE] dark:bg-[#152721] px-3.5 py-2.5 text-xs space-y-2">
          {fooledUser ? (
            <div className="flex items-center gap-1.5 font-semibold text-[#15803D] dark:text-[#86EFAC]">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                {t(
                  'הסינתזה הצליחה להטעות אותך! הכתב של המנוע כבר נראה כמו הכתב האמיתי שלך.',
                  'The synthesis fooled you! The engine handwriting already looks like your own.',
                )}
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#92400E] dark:text-[#FCD34D]">
                <Target className="w-4 h-4 shrink-0" />
                <span>
                  {t(
                    'זיהית את הזיוף! לחצו על האות שהסגירה אותו כדי לשלוח אותה לשיפור מיידי:',
                    'You spotted the synthesis! Tap the telltale letter to refine it right away:',
                  )}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set(trial.chars)).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => handleFlagChar(ch)}
                    className={`px-2.5 py-1 rounded-lg font-hand-he text-sm border transition-colors cursor-pointer ${
                      flaggedChar === ch
                        ? 'bg-[#093626] text-white border-[#093626]'
                        : 'bg-white dark:bg-[#11201B] text-[#093626] dark:text-[#F0F7F3] border-[#DDD6C7] dark:border-[#243D33] hover:border-[#D97706]'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
