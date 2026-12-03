import React from 'react';
import { getCurrentLanguage, translateBilingual } from '../i18n/LanguageContext';
import { reportClientError } from '../engine/errorMonitor';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const lang = getCurrentLanguage();
    let rawMsg =
      error.message ||
      translateBilingual('אירעה שגיאה לא צפויה.', 'An unexpected error occurred.', lang);
    if (rawMsg.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(rawMsg) as { error?: string };
        rawMsg = parsed.error
          ? translateBilingual(
              'אירעה שגיאה בתקשורת עם מסד הנתונים. בדקו את החיבור לרשת ונסו שוב.',
              'A database communication error occurred. Check your connection and try again.',
              lang,
            )
          : translateBilingual(
              'אירעה שגיאה לא צפויה בטעינת הסביבה.',
              'An unexpected error occurred while loading the workspace.',
              lang,
            );
      } catch {
        rawMsg = translateBilingual(
          'אירעה שגיאה לא צפויה בטעינת הסביבה.',
          'An unexpected error occurred while loading the workspace.',
          lang,
        );
      }
    }
    return {
      hasError: true,
      message: rawMsg,
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
    reportClientError('error-boundary', error);
  }

  render() {
    if (this.state.hasError) {
      const lang = getCurrentLanguage();
      const dir = lang === 'he' ? 'rtl' : 'ltr';
      return (
        <div
          dir={dir}
          className="min-h-screen bg-[#F4F1EA] flex items-center justify-center p-6 text-start"
        >
          <div className="bg-white rounded-2xl border border-[#DFD8CA] shadow-xl max-w-md w-full p-6 space-y-4">
            <h1 className="text-lg font-bold text-[#093626]">
              {translateBilingual(
                'אירעה שגיאה בסנכרון או בטעינה',
                'A sync or loading error occurred',
                lang,
              )}
            </h1>
            <p className="text-xs text-[#586A61] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-xl bg-[#093626] text-white text-xs font-semibold cursor-pointer"
            >
              {translateBilingual('טען מחדש את כתב-לי', 'Reload Ketav-Li', lang)}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
