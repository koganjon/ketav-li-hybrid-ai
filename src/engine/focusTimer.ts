export type FocusTimerPresetId = '25-5' | '50-10';
export type FocusTimerPhase = 'focus' | 'break';

export interface FocusTimerPreset {
  id: FocusTimerPresetId;
  focusSeconds: number;
  breakSeconds: number;
  labelHe: string;
  labelEn: string;
}

export const FOCUS_TIMER_PRESETS: Record<FocusTimerPresetId, FocusTimerPreset> = {
  '25-5': {
    id: '25-5',
    focusSeconds: 25 * 60,
    breakSeconds: 5 * 60,
    labelHe: '25 / 5 דק׳',
    labelEn: '25 / 5 min',
  },
  '50-10': {
    id: '50-10',
    focusSeconds: 50 * 60,
    breakSeconds: 10 * 60,
    labelHe: '50 / 10 דק׳',
    labelEn: '50 / 10 min',
  },
};

export const FOCUS_SESSIONS_STORAGE_KEY = 'ketav_focus_sessions_daily_v1';

export interface DailyFocusSessionRecord {
  dateKey: string;
  completedFocusSessions: number;
  totalFocusMinutes: number;
}

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimerClock(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getNextFocusTimerPhase(
  currentPhase: FocusTimerPhase,
  presetId: FocusTimerPresetId,
): { phase: FocusTimerPhase; remainingSeconds: number } {
  const preset = FOCUS_TIMER_PRESETS[presetId] || FOCUS_TIMER_PRESETS['25-5'];
  if (currentPhase === 'focus') {
    return { phase: 'break', remainingSeconds: preset.breakSeconds };
  }
  return { phase: 'focus', remainingSeconds: preset.focusSeconds };
}

export function readDailyFocusSessions(
  storage?: Pick<Storage, 'getItem'> | null,
  now = new Date(),
): DailyFocusSessionRecord {
  const today = getTodayDateKey(now);
  const fallback: DailyFocusSessionRecord = {
    dateKey: today,
    completedFocusSessions: 0,
    totalFocusMinutes: 0,
  };
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return fallback;
  try {
    const raw = store.getItem(FOCUS_SESSIONS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DailyFocusSessionRecord>;
    if (parsed.dateKey !== today) return fallback;
    return {
      dateKey: today,
      completedFocusSessions: Math.max(0, Number(parsed.completedFocusSessions) || 0),
      totalFocusMinutes: Math.max(0, Number(parsed.totalFocusMinutes) || 0),
    };
  } catch {
    return fallback;
  }
}

export function recordCompletedFocusSession(
  focusMinutes: number,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
  now = new Date(),
): DailyFocusSessionRecord {
  const current = readDailyFocusSessions(storage, now);
  const updated: DailyFocusSessionRecord = {
    dateKey: current.dateKey,
    completedFocusSessions: current.completedFocusSessions + 1,
    totalFocusMinutes: current.totalFocusMinutes + Math.max(1, Math.round(focusMinutes)),
  };
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (store) {
    try {
      store.setItem(FOCUS_SESSIONS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore quota/private-mode errors
    }
  }
  return updated;
}
