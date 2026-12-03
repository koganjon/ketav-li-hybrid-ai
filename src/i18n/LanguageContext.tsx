import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { TopicTag } from '../types';

export type AppLanguage = 'he' | 'en';

interface LanguageContextValue {
  lang: AppLanguage;
  dir: 'rtl' | 'ltr';
  isRtl: boolean;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  t: (he: string, en: string) => string;
}

export const LANG_STORAGE_KEY = 'ketavli_ui_lang_v1';

export function getCurrentLanguage(): AppLanguage {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'he') return saved;
    } catch {
      // Ignore storage issues
    }
  }
  if (typeof document !== 'undefined') {
    const docLang = document.documentElement.lang;
    if (docLang === 'en' || docLang === 'he') return docLang;
  }
  return 'he';
}

export function translateBilingual(
  he: string,
  en: string,
  langOverride?: AppLanguage,
): string {
  const active = langOverride ?? getCurrentLanguage();
  return active === 'en' ? en : he;
}

export function getTopicTagLabel(
  tag: TopicTag | string,
  langOverride?: AppLanguage,
): string {
  const active = langOverride ?? getCurrentLanguage();
  if (active !== 'en') return tag;
  if (tag === 'בסיסי' || tag === 'Basic') return 'Basic';
  if (tag === 'חשוב' || tag === 'Important') return 'Important';
  if (tag === 'מתקדם' || tag === 'Advanced') return 'Advanced';
  return tag;
}

export function formatSemesterLabel(
  semester: string | undefined,
  langOverride?: AppLanguage,
): string {
  const val = (semester || '').trim();
  const active = langOverride ?? getCurrentLanguage();
  if (!val) return active === 'en' ? 'Sem A' : "סמסטר א'";
  if (active === 'en') {
    if (val === "סמסטר א'" || val === 'סמסטר א') return 'Fall · Sem A';
    if (val === "סמסטר ב'" || val === 'סמסטר ב') return 'Spring · Sem B';
    if (val === 'סמסטר קיץ') return 'Summer';
    if (val === 'שנתי') return 'Full Year';
    if (val === 'הכל') return 'All';
    return val;
  }
  if (val === 'Fall · Sem A' || val === 'Sem A') return "סמסטר א'";
  if (val === 'Spring · Sem B' || val === 'Sem B') return "סמסטר ב'";
  if (val === 'Summer') return 'סמסטר קיץ';
  if (val === 'Full Year') return 'שנתי';
  if (val === 'All') return 'הכל';
  return val;
}

export function formatRelativeDateLabel(
  label: string | undefined,
  langOverride?: AppLanguage,
): string {
  const val = (label || '').trim();
  const active = langOverride ?? getCurrentLanguage();
  if (!val) return active === 'en' ? 'Recently' : 'לאחרונה';
  if (active === 'en') {
    if (val === 'היום') return 'Today';
    if (val === 'אתמול') return 'Yesterday';
    if (val === 'לפני יומיים') return '2 days ago';
    if (val === 'לאחרונה') return 'Recently';
    if (val === 'מוכן לכתיבה') return 'Ready to write';
    return val;
  }
  if (val === 'Today') return 'היום';
  if (val === 'Yesterday') return 'אתמול';
  if (val === '2 days ago') return 'לפני יומיים';
  if (val === 'Recently') return 'לאחרונה';
  if (val === 'Ready to write') return 'מוכן לכתיבה';
  return val;
}

function loadInitialLanguage(): AppLanguage {
  return getCurrentLanguage();
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'he',
  dir: 'rtl',
  isRtl: true,
  setLang: () => {},
  toggleLang: () => {},
  t: (he) => he,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(() => loadInitialLanguage());

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, next);
      } catch {
        // Ignore storage issues
      }
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
      document.documentElement.dir = next === 'he' ? 'rtl' : 'ltr';
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'he' ? 'en' : 'he');
  }, [lang, setLang]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
    document.title =
      lang === 'en'
        ? 'Ketav-Li | AI that thinks with you. And writes like you.'
        : 'כתב-לי | ה-AI שחושב איתך. וכותב כמוך.';
  }, [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      dir: lang === 'he' ? 'rtl' : 'ltr',
      isRtl: lang === 'he',
      setLang,
      toggleLang,
      t: (he: string, en: string) => (lang === 'en' ? en : he),
    }),
    [lang, setLang, toggleLang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
