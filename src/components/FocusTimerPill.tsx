import React, { useEffect, useRef, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, SkipForward, Timer } from 'lucide-react';
import {
  FOCUS_TIMER_PRESETS,
  formatTimerClock,
  getNextFocusTimerPhase,
  readDailyFocusSessions,
  recordCompletedFocusSession,
  type DailyFocusSessionRecord,
  type FocusTimerPhase,
  type FocusTimerPresetId,
} from '../engine/focusTimer';
import { useLanguage } from '../i18n/LanguageContext';

interface FocusTimerPillProps {
  onFocusRunningChange?: (running: boolean) => void;
}

export function FocusTimerPill({ onFocusRunningChange }: FocusTimerPillProps) {
  const { t, lang } = useLanguage();
  const [presetId, setPresetId] = useState<FocusTimerPresetId>('25-5');
  const [phase, setPhase] = useState<FocusTimerPhase>('focus');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    FOCUS_TIMER_PRESETS['25-5'].focusSeconds,
  );
  const [isRunning, setIsRunning] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [justFinishedToast, setJustFinishedToast] = useState<string | null>(null);
  const [dailyStats, setDailyStats] = useState<DailyFocusSessionRecord>(() =>
    readDailyFocusSessions(),
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onFocusRunningChange?.(isRunning && phase === 'focus');
  }, [isRunning, phase, onFocusRunningChange]);

  useEffect(() => {
    return () => {
      onFocusRunningChange?.(false);
    };
  }, [onFocusRunningChange]);

  useEffect(() => {
    const onExternalStart = (e: Event) => {
      const detail = (e as CustomEvent<{ minutes?: 25 | 50 }>).detail;
      const nextPreset: FocusTimerPresetId = detail?.minutes === 50 ? '50-10' : '25-5';
      setPresetId(nextPreset);
      setPhase('focus');
      setRemainingSeconds(FOCUS_TIMER_PRESETS[nextPreset].focusSeconds);
      setIsRunning(true);
    };
    window.addEventListener('ketavli:start-focus-timer', onExternalStart);
    return () => window.removeEventListener('ketavli:start-focus-timer', onExternalStart);
  }, []);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [popoverOpen]);

  useEffect(() => {
    if (!isRunning) return;
    const interval = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev > 1) return prev - 1;
        // Phase complete
        if (phase === 'focus') {
          const mins = Math.round(FOCUS_TIMER_PRESETS[presetId].focusSeconds / 60);
          setDailyStats(recordCompletedFocusSession(mins));
          setJustFinishedToast(
            t('כל הכבוד! סשן הושלם — זמן להפסקה קצרה', 'Session complete — time for a short break!'),
          );
        } else {
          setJustFinishedToast(
            t('ההפסקה הסתיימה — מוכנים לסשן הבא', 'Break finished — ready for next focus block'),
          );
        }
        const next = getNextFocusTimerPhase(phase, presetId);
        setPhase(next.phase);
        setIsRunning(false);
        return next.remainingSeconds;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isRunning, phase, presetId, t]);

  useEffect(() => {
    if (!justFinishedToast) return;
    const timer = window.setTimeout(() => setJustFinishedToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [justFinishedToast]);

  const handleSelectPreset = (nextId: FocusTimerPresetId) => {
    setPresetId(nextId);
    setPhase('focus');
    setIsRunning(false);
    setRemainingSeconds(FOCUS_TIMER_PRESETS[nextId].focusSeconds);
  };

  const handleReset = () => {
    setIsRunning(false);
    const preset = FOCUS_TIMER_PRESETS[presetId];
    setRemainingSeconds(phase === 'focus' ? preset.focusSeconds : preset.breakSeconds);
  };

  const handleSkipPhase = () => {
    setIsRunning(false);
    const next = getNextFocusTimerPhase(phase, presetId);
    setPhase(next.phase);
    setRemainingSeconds(next.remainingSeconds);
  };

  const isBreak = phase === 'break';

  return (
    <div ref={containerRef} className="relative no-print">
      <button
        type="button"
        onClick={() => setPopoverOpen((v) => !v)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
          isRunning
            ? isBreak
              ? 'bg-[#EEF6E6] dark:bg-[#193529] border-[#84CC16] text-[#28501F] dark:text-[#A3E635]'
              : 'bg-[#093626] dark:bg-[#A3E635] border-[#093626] dark:border-[#A3E635] text-white dark:text-[#093626] shadow-xs'
            : 'bg-[#FCFAF4] dark:bg-[#14251F] border-[#DFD8CA] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE] hover:border-[#84CC16]'
        }`}
        title={t('טיימר מיקוד פומודורו', 'Pomodoro focus timer')}
      >
        {isBreak ? (
          <Coffee className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Timer className={`w-3.5 h-3.5 shrink-0 ${isRunning ? 'animate-pulse' : ''}`} />
        )}
        <span className="font-mono-num tabular-nums">{formatTimerClock(remainingSeconds)}</span>
        {dailyStats.completedFocusSessions > 0 && !isRunning && (
          <span className="hidden sm:inline text-[10px] px-1.5 py-0.2 rounded-full bg-[#E9F2DD] dark:bg-[#1E3B2E] text-[#28501F] dark:text-[#A3E635] font-mono-num">
            {dailyStats.completedFocusSessions}
          </span>
        )}
      </button>

      {justFinishedToast && (
        <div className="absolute end-0 top-full mt-2 z-50 w-64 rounded-xl bg-[#093626] dark:bg-[#193529] text-white border border-[#A3E635]/40 shadow-xl px-3 py-2 text-[11px] font-medium">
          {justFinishedToast}
        </div>
      )}

      {popoverOpen && (
        <div className="absolute end-0 top-full mt-2 z-50 w-64 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-3.5 space-y-3 text-start">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {isBreak ? (
                <Coffee className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              ) : (
                <Timer className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              )}
              <span className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {isBreak ? t('זמן הפסקה', 'Short Break') : t('סשן מיקוד', 'Focus Session')}
              </span>
            </div>
            <span className="text-[10px] font-medium text-[#586A61] dark:text-[#9AB1A6]">
              {isRunning && !isBreak
                ? t('התראות מושתקות', 'Quiet mode on')
                : t('פומודורו', 'Pomodoro')}
            </span>
          </div>

          <div className="text-center py-2 rounded-xl bg-[#F8F6F0] dark:bg-[#0D1A15] border border-[#EAE5D9] dark:border-[#20362D]">
            <div className="text-2xl font-extrabold font-mono-num tabular-nums text-[#093626] dark:text-[#A3E635]">
              {formatTimerClock(remainingSeconds)}
            </div>
            <div className="text-[10px] text-[#586A61] dark:text-[#9AB1A6] mt-0.5">
              {dailyStats.completedFocusSessions > 0
                ? t(
                    `הושלמו היום: ${dailyStats.completedFocusSessions} סשנים (${dailyStats.totalFocusMinutes} דק׳)`,
                    `Today: ${dailyStats.completedFocusSessions} sessions (${dailyStats.totalFocusMinutes}m)`,
                  )
                : t('מוכן להתחיל סשן למידה ממוקד', 'Ready to start a focused study block')}
            </div>
          </div>

          {/* Preset switcher */}
          <div className="grid grid-cols-2 gap-1.5">
            {(['25-5', '50-10'] as const).map((id) => {
              const preset = FOCUS_TIMER_PRESETS[id];
              const selected = presetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectPreset(id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#A3E635]'
                      : 'bg-transparent border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                  }`}
                >
                  {lang === 'en' ? preset.labelEn : preset.labelHe}
                </button>
              );
            })}
          </div>

          {/* Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsRunning((r) => !r)}
              className="flex-1 py-2 px-3 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isRunning ? t('השהה', 'Pause') : t('התחל', 'Start')}</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="p-2 rounded-xl border border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              title={t('אפס טיימר', 'Reset timer')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleSkipPhase}
              className="p-2 rounded-xl border border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              title={t('דלג לשלב הבא', 'Skip to next phase')}
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
