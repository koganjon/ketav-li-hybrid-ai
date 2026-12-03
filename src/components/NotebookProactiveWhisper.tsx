import React from 'react';
import {
  BellOff,
  Calendar,
  Clock,
  FileWarning,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type { ProactiveInsight } from '../engine/proactiveIntelligence';
import { useLanguage } from '../i18n/LanguageContext';

interface NotebookProactiveWhisperProps {
  whisper: ProactiveInsight;
  onEnrichWithAi: (whisper: ProactiveInsight) => void;
  onRunLocalAction?: (whisper: ProactiveInsight) => void;
  onSnooze: (insightId: string) => void;
  onDismiss: (insightId: string) => void;
  onMuteNotebookWhispers: () => void;
}

export function NotebookProactiveWhisper({
  whisper,
  onEnrichWithAi,
  onRunLocalAction,
  onSnooze,
  onDismiss,
  onMuteNotebookWhispers,
}: NotebookProactiveWhisperProps) {
  const { dir, t } = useLanguage();

  const categoryMeta =
    whisper.category === 'notebook-gap'
      ? {
          icon: <FileWarning className="w-3.5 h-3.5 text-[#9A5B13] dark:text-amber-300 shrink-0" />,
          label: t('פער בדף הנוכחי', 'Current page gap'),
        }
      : whisper.category === 'exam-prep'
        ? {
            icon: <Calendar className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635] shrink-0" />,
            label: t('הכנה למבחן', 'Upcoming exam'),
          }
        : {
            icon: <Target className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />,
            label: t('חזרה מרווחת', 'Spaced review'),
          };

  const showSecondaryLocalBtn =
    Boolean(onRunLocalAction) && whisper.primaryActionKind !== 'notebook';

  return (
    <aside
      dir={dir}
      aria-label={t('רמז פרואקטיבי מ-Ink', 'Proactive hint from Ink')}
      className="w-[272px] sm:w-[292px] rounded-2xl bg-[#FAF8F2]/96 dark:bg-[#11201B]/96 backdrop-blur-sm border border-[#D4DEC6] dark:border-[#2C4C3D] shadow-[0_10px_28px_rgba(9,54,38,0.12)] dark:shadow-[0_14px_32px_rgba(0,0,0,0.45)] p-3.5 text-start space-y-2.5"
    >
      {/* Top quiet header row */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-[#435B4D] dark:text-[#A9BEB3] font-semibold min-w-0">
          {categoryMeta.icon}
          <span className="truncate">{categoryMeta.label}</span>
        </div>
        <button
          type="button"
          onClick={() => onDismiss(whisper.id)}
          title={t('הסתר רמז זה', 'Dismiss this hint')}
          aria-label={t('הסתר רמז', 'Dismiss hint')}
          className="p-1 rounded-md text-[#6B7280] dark:text-[#9AB1A6] hover:text-[#0B2A1E] dark:hover:text-[#F0F7F3] hover:bg-[#EFECE3] dark:hover:bg-[#1C332B] transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Concise title & rationale */}
      <div className="space-y-1">
        <div className="text-xs font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] leading-snug">
          {whisper.title}
        </div>
        <p className="text-[11px] text-[#4B5E55] dark:text-[#B4C8BE] leading-relaxed line-clamp-2">
          {whisper.reason}
        </p>
      </div>

      {/* Explicit Click-Triggered Actions */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={() => onEnrichWithAi(whisper)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
        >
          <Sparkles className="w-3 h-3 text-[#A3E635] dark:text-[#093626]" />
          <span>{whisper.aiEnrichLabel}</span>
        </button>

        {showSecondaryLocalBtn && onRunLocalAction && (
          <button
            type="button"
            onClick={() => onRunLocalAction(whisper)}
            className="px-2.5 py-1.5 rounded-lg bg-[#E9F2DD] dark:bg-[#1B312A] hover:bg-[#DCEBC8] dark:hover:bg-[#234136] text-[#093626] dark:text-[#EAF3EE] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {whisper.primaryActionLabel}
          </button>
        )}
      </div>

      {/* Quiet Snooze & Mute Row */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#ECE7DC] dark:border-[#20382F] text-[10px] text-[#586A61] dark:text-[#9AB1A6]">
        <button
          type="button"
          onClick={() => onSnooze(whisper.id)}
          className="inline-flex items-center gap-1 hover:text-[#093626] dark:hover:text-[#A3E635] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Clock className="w-3 h-3" />
          <span>{t("נדניק 24ש'", 'Snooze 24h')}</span>
        </button>

        <button
          type="button"
          onClick={onMuteNotebookWhispers}
          className="inline-flex items-center gap-1 hover:text-[#093626] dark:hover:text-[#A3E635] transition-colors cursor-pointer whitespace-nowrap"
        >
          <BellOff className="w-3 h-3" />
          <span>{t('השתק במחברת', 'Mute in notebook')}</span>
        </button>
      </div>
    </aside>
  );
}
