import React from 'react';
import { Cloud, CloudOff, LogIn, LogOut, MailWarning, RefreshCw } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export interface CloudSyncControlProps {
  user: {
    displayName?: string | null;
    email?: string | null;
    emailVerified?: boolean;
  } | null;
  syncState: 'idle' | 'syncing' | 'synced' | 'error';
  onSignIn: () => void;
  onSignOut: () => void;
  compact?: boolean;
}

export function CloudSyncControl({
  user,
  syncState,
  onSignIn,
  onSignOut,
  compact = false,
}: CloudSyncControlProps) {
  const { t } = useLanguage();

  if (!user) {
    return (
      <button
        type="button"
        onClick={onSignIn}
        className={
          compact
            ? 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium shrink-0 cursor-pointer'
            : 'w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#A3E635] hover:bg-[#B4EE4C] text-xs font-bold text-[#093626] transition-colors cursor-pointer'
        }
        title={t('כניסה עם שם משתמש / אימייל וסיסמה או Google', 'Sign in with email/password or Google')}
      >
        <span className="flex items-center gap-2">
          <LogIn className="w-3.5 h-3.5" />
          <span>{compact ? t('כניסה', 'Sign In') : t('כניסה / יצירת חשבון', 'Sign In / Create Account')}</span>
        </span>
        {!compact && <Cloud className="w-3.5 h-3.5 opacity-80" />}
      </button>
    );
  }

  const label = user.displayName || user.email?.split('@')[0] || t('מחובר', 'Signed In');
  const unverified = user.emailVerified === false;

  if (compact) {
    return (
      <button
        type="button"
        onClick={unverified ? onSignIn : onSignOut}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/12 text-white text-xs shrink-0 cursor-pointer"
        title={
          unverified
            ? `${label} · ${t('לחצו לאימות מייל והפעלת סנכרון', 'Click to verify email and enable sync')}`
            : `${label} · ${t('לחץ להתנתקות', 'Click to sign out')}`
        }
      >
        {unverified ? (
          <MailWarning className="w-3 h-3 text-amber-300" />
        ) : syncState === 'syncing' ? (
          <RefreshCw className="w-3 h-3 text-[#A3E635] animate-spin" />
        ) : syncState === 'error' ? (
          <CloudOff className="w-3 h-3 text-amber-300" />
        ) : (
          <Cloud className="w-3 h-3 text-[#A3E635]" />
        )}
        <span className="max-w-[70px] truncate">{label}</span>
      </button>
    );
  }

  return (
    <div className="rounded-lg bg-white/8 border border-white/12 px-3 py-2 space-y-1.5 text-xs text-white">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium truncate">
          {unverified ? (
            <MailWarning className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          ) : syncState === 'syncing' ? (
            <RefreshCw className="w-3.5 h-3.5 text-[#A3E635] animate-spin shrink-0" />
          ) : syncState === 'error' ? (
            <CloudOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          ) : (
            <Cloud className="w-3.5 h-3.5 text-[#A3E635] shrink-0" />
          )}
          <span className="truncate">{label}</span>
        </span>
        <button
          type="button"
          onClick={onSignOut}
          className="text-white/60 hover:text-white p-1 rounded cursor-pointer"
          title={t('התנתק מהחשבון', 'Sign out')}
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
      {unverified ? (
        <button
          type="button"
          onClick={onSignIn}
          className="text-[10px] text-amber-200 hover:underline text-start block cursor-pointer"
        >
          {t(
            'נשלח מייל אימות — לחצו כאן לבדיקה והפעלת סנכרון',
            'Verification email sent — click here to check & enable sync',
          )}
        </button>
      ) : (
        <div className="text-[10px] text-white/65">
          {syncState === 'syncing'
            ? t('מסנכרן לענן...', 'Syncing to cloud...')
            : syncState === 'error'
              ? t('שגיאת סנכרון — נשמר מקומית', 'Sync error — saved locally')
              : t('מסונכרן בזמן אמת (iPad ↔ מחשב)', 'Synced live (iPad ↔ Desktop)')}
        </div>
      )}
    </div>
  );
}
