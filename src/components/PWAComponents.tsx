import React, { useEffect, useState } from 'react';
import { CloudUpload, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { subscribeOfflineSyncQueue } from '../engine/offlineSyncQueue';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });

  const isIosDevice =
    typeof window !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const promptInstall = async (): Promise<'prompted' | 'ios' | 'unavailable'> => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') setIsInstalled(true);
      setDeferredPrompt(null);
      return 'prompted';
    }
    if (isIosDevice) return 'ios';
    return 'unavailable';
  };

  return {
    canPromptNative: Boolean(deferredPrompt),
    isIosDevice,
    isInstalled,
    promptInstall,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  useEffect(() => {
    const up = () => setIsOnline(true);
    const down = () => setIsOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return isOnline;
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { dir, t } = useLanguage();
  const { isInstalled, isIosDevice, canPromptNative, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGuide]);

  if (isInstalled) return null;
  if (!canPromptNative && !isIosDevice && compact) return null;

  const handleClick = async () => {
    const result = await promptInstall();
    if (result === 'ios' || result === 'unavailable') {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#A3E635] text-[#093626] text-xs font-bold shrink-0 cursor-pointer'
            : 'w-full flex items-center justify-between px-3 py-2 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-xs text-white transition-colors cursor-pointer'
        }
        title={t('התקן כתב-לי כאפליקציה באייפד או במחשב', 'Install Ketav-Li as an app on iPad or Desktop')}
      >
        <span className="flex items-center gap-2">
          <Download className={compact ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5 text-[#A3E635]'} />
          <span>{compact ? t('התקן', 'Install') : t('התקן כאפליקציה (iPad)', 'Install as App (iPad)')}</span>
        </span>
        {!compact && <Smartphone className="w-3.5 h-3.5 text-white/60" />}
      </button>

      {showGuide && (
        <div
          dir={dir}
          role="dialog"
          aria-modal="true"
          aria-label={t('התקנת כתב-לי כאפליקציה', 'Install Ketav-Li as an App')}
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 no-print"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#DFD8CA] shadow-2xl max-w-md w-full p-5 space-y-4 text-start text-[#112A20]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#093626]">
                {t('התקנת כתב-לי כאפליקציה', 'Install Ketav-Li as an App')}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg hover:bg-[#F4F1EA] text-[#586A61] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4B5E55] leading-relaxed">
              {t(
                'התקנה למסך הבית הופכת את כתב-לי לאפליקציית מחברת מלאה ללא שורת דפדפן, עם שמירת כתב היד גם באופליין ומניעת מחיקת נתונים בספארי.',
                'Adding Ketav-Li to your Home Screen turns it into a distraction-free fullscreen notebook app with reliable offline storage.',
              )}
            </p>
            <ol className="space-y-2.5 text-xs bg-[#FAF7F0] border border-[#E2DDD0] rounded-xl p-3.5 list-decimal ps-6">
              <li>
                {t('באייפד / אייפון (Safari): לחצו על כפתור השיתוף ', 'On iPad / iPhone (Safari): tap the Share button ')}
                <Share className="inline w-3.5 h-3.5 text-[#093626] mx-0.5" />
                {t(' בסרגל העליון/תחתון.', ' in the browser bar.')}
              </li>
              <li>
                {t('גללו למטה ובחרו ', 'Scroll down and choose ')}
                <strong>{t('״הוסף למסך הבית״ (Add to Home Screen)', '"Add to Home Screen"')}</strong>.
              </li>
              <li>
                {t(
                  'בדפדפן Chrome / Edge במחשב: לחצו על סמל ההתקנה בשורת הכתובת.',
                  'On Chrome / Edge desktop: click the Install icon in the address bar.',
                )}
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#093626] text-white text-xs font-semibold cursor-pointer"
            >
              {t('הבנתי', 'Got it')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const { dir, t } = useLanguage();
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    return subscribeOfflineSyncQueue((ids) => setPendingCount(ids.length));
  }, []);

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      dir={dir}
      className="fixed bottom-18 md:bottom-4 start-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#093626] text-white border border-[#A3E635]/60 shadow-lg text-xs no-print"
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3.5 h-3.5 text-[#A3E635] shrink-0" />
          <span>
            {pendingCount > 0
              ? t(
                  `מצב אופליין — ${pendingCount} שינויים נשמרו מקומית ויסונכרנו בחיבור`,
                  `Offline — ${pendingCount} changes saved locally, queued to sync`,
                )
              : t(
                  'מצב אופליין — המחברות וכתב היד שלך פועלים מקומית',
                  'Offline mode — your notebooks & handwriting work locally',
                )}
          </span>
        </>
      ) : (
        <>
          <CloudUpload className="w-3.5 h-3.5 text-[#A3E635] shrink-0" />
          <span>
            {t(
              `מסנכרן ${pendingCount} מחברות שנערכו באופליין...`,
              `Syncing ${pendingCount} offline-edited notebooks...`,
            )}
          </span>
        </>
      )}
    </div>
  );
}
