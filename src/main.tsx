import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import {LanguageProvider} from './i18n/LanguageContext.tsx';
import {InkPreferencesProvider} from './i18n/InkPreferencesContext.tsx';
import {ThemeProvider} from './i18n/ThemeContext.tsx';
import {installGlobalErrorMonitor} from './engine/errorMonitor.ts';
import './index.css';

installGlobalErrorMonitor();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <InkPreferencesProvider>
          <App />
        </InkPreferencesProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>,
);
