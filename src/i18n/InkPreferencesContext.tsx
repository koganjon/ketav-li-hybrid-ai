import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ScreenId } from '../types';

export type InkMotionMode = 'system' | 'full' | 'reduced';

export interface InkCelebrationSignal {
  id: number;
  message?: string;
  screen?: ScreenId;
}

interface InkPreferencesContextValue {
  motionMode: InkMotionMode;
  setMotionMode: (mode: InkMotionMode) => void;
  reducedMotion: boolean;
  osReducedMotion: boolean;
  toggleReducedMotion: () => void;
  inkFocusMode: boolean;
  setInkFocusMode: (next: boolean) => void;
  toggleInkFocusMode: () => void;
  celebration: InkCelebrationSignal | null;
  triggerCelebration: (opts?: { message?: string; screen?: ScreenId; durationMs?: number }) => void;
}

const MOTION_STORAGE_KEY = 'ketavli_ink_motion_v1';
const FOCUS_STORAGE_KEY = 'ketavli_ink_focus_v1';

function readStoredMotionMode(): InkMotionMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = window.localStorage.getItem(MOTION_STORAGE_KEY);
    if (val === 'system' || val === 'full' || val === 'reduced') return val;
  } catch {
    // ignore storage access issues
  }
  return 'system';
}

function readStoredFocusMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(FOCUS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const InkPreferencesContext = createContext<InkPreferencesContextValue>({
  motionMode: 'system',
  setMotionMode: () => {},
  reducedMotion: false,
  osReducedMotion: false,
  toggleReducedMotion: () => {},
  inkFocusMode: false,
  setInkFocusMode: () => {},
  toggleInkFocusMode: () => {},
  celebration: null,
  triggerCelebration: () => {},
});

export function InkPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [motionMode, setMotionModeState] = useState<InkMotionMode>(() => readStoredMotionMode());
  const [inkFocusMode, setInkFocusModeState] = useState<boolean>(() => readStoredFocusMode());
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [celebration, setCelebration] = useState<InkCelebrationSignal | null>(null);
  const celebrationTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    setOsReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setMotionMode = useCallback((mode: InkMotionMode) => {
    setMotionModeState(mode);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MOTION_STORAGE_KEY, mode);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const reducedMotion =
    motionMode === 'reduced' || (motionMode === 'system' && osReducedMotion);

  const toggleReducedMotion = useCallback(() => {
    setMotionMode(reducedMotion ? 'full' : 'reduced');
  }, [reducedMotion, setMotionMode]);

  const setInkFocusMode = useCallback((next: boolean) => {
    setInkFocusModeState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(FOCUS_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const toggleInkFocusMode = useCallback(() => {
    setInkFocusModeState((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(FOCUS_STORAGE_KEY, next ? '1' : '0');
        } catch {
          // ignore storage errors
        }
      }
      return next;
    });
  }, []);

  const triggerCelebration = useCallback(
    (opts?: { message?: string; screen?: ScreenId; durationMs?: number }) => {
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
      const nextId = Date.now() + Math.floor(Math.random() * 1000);
      setCelebration({
        id: nextId,
        message: opts?.message,
        screen: opts?.screen,
      });
      const duration = opts?.durationMs ?? 2900;
      celebrationTimerRef.current = window.setTimeout(() => {
        setCelebration((cur) => (cur?.id === nextId ? null : cur));
      }, duration);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    };
  }, []);

  const value = useMemo<InkPreferencesContextValue>(
    () => ({
      motionMode,
      setMotionMode,
      reducedMotion,
      osReducedMotion,
      toggleReducedMotion,
      inkFocusMode,
      setInkFocusMode,
      toggleInkFocusMode,
      celebration,
      triggerCelebration,
    }),
    [
      motionMode,
      setMotionMode,
      reducedMotion,
      osReducedMotion,
      toggleReducedMotion,
      inkFocusMode,
      setInkFocusMode,
      toggleInkFocusMode,
      celebration,
      triggerCelebration,
    ],
  );

  return (
    <InkPreferencesContext.Provider value={value}>
      {children}
    </InkPreferencesContext.Provider>
  );
}

export function useInkPreferences(): InkPreferencesContextValue {
  return useContext(InkPreferencesContext);
}
