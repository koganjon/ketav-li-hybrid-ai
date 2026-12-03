import { getCurrentLanguage, type AppLanguage } from '../i18n/LanguageContext';

export function getTodayLocaleLabel(langOverride?: AppLanguage): string {
  const active = langOverride ?? getCurrentLanguage();
  try {
    return new Date().toLocaleDateString(active === 'en' ? 'en-US' : 'he-IL', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return active === 'en' ? 'Today' : 'היום';
  }
}

export function getTodayHebrewLabel(langOverride?: AppLanguage): string {
  return getTodayLocaleLabel(langOverride);
}
