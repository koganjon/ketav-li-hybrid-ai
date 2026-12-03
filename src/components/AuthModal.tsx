import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Trash2,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  deleteUserAccountAndAllCloudData,
  refreshCurrentAuthUser,
  registerWithEmailPassword,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithGoogle,
  signInWithIdentifierPassword,
  signOutCloud,
  translateFirebaseAuthError,
} from '../engine/cloudSync';
import { getAnalyticsConsent, setAnalyticsConsent } from '../firebase';
import { SparkIcon } from './KetavBrand';
import { useLanguage } from '../i18n/LanguageContext';

export interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'signup';
  cloudUser?: {
    displayName?: string | null;
    email?: string | null;
    emailVerified?: boolean;
  } | null;
  onClose: () => void;
  onAuthSuccess?: (opts: { displayName?: string | null; emailVerified?: boolean }) => void;
  onRefreshAuthUser?: () => Promise<void>;
  onContinueGuest?: () => void;
}

export function AuthModal({
  isOpen,
  initialMode = 'login',
  cloudUser,
  onClose,
  onAuthSuccess,
  onRefreshAuthUser,
  onContinueGuest,
}: AuthModalProps) {
  const { t, dir } = useLanguage();
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [analyticsOptIn, setAnalyticsOptIn] = useState<boolean>(
    () => getAnalyticsConsent() === 'granted',
  );

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMsg(null);
      setInfoMsg(null);
      setConfirmDeleteOpen(false);
      setAnalyticsOptIn(getAnalyticsConsent() === 'granted');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const isPendingVerification = Boolean(cloudUser && !cloudUser.emailVerified);
  const isSignedInVerified = Boolean(cloudUser && cloudUser.emailVerified);

  const handleDeleteAccount = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await deleteUserAccountAndAllCloudData();
      setConfirmDeleteOpen(false);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : translateFirebaseAuthError(err),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const user = await signInWithIdentifierPassword({
        identifier,
        password,
      });
      onAuthSuccess?.({
        displayName: user.displayName || identifier.trim(),
        emailVerified: user.emailVerified,
      });
      if (user.emailVerified) {
        onClose();
      } else {
        setInfoMsg(
          t(
            'התחברת בהצלחה! אשרו את הקישור שנשלח למייל כדי להפעיל סנכרון ענן מלא.',
            'Signed in! Please confirm the verification link sent to your email to enable full cloud sync.',
          ),
        );
      }
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!username.trim()) {
      setErrorMsg(t('נא להזין שם משתמש.', 'Please enter a username.'));
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg(t('נא להזין כתובת אימייל תקינה.', 'Please enter a valid email address.'));
      return;
    }
    if (password.length < 6) {
      setErrorMsg(
        t(
          'הסיסמה חייבת להכיל לפחות 6 תווים.',
          'Password must be at least 6 characters long.',
        ),
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(t('הסיסמאות אינן תואמות.', 'Passwords do not match.'));
      return;
    }

    setBusy(true);
    try {
      const { user, verificationEmailSent, verificationError } = await registerWithEmailPassword({
        username: username.trim(),
        email: email.trim(),
        password,
      });
      onAuthSuccess?.({
        displayName: username.trim(),
        emailVerified: user.emailVerified,
      });
      if (verificationEmailSent) {
        setInfoMsg(
          t(
            `החשבון נוצר! שלחנו קישור אימות לכתובת ${email.trim()} — לחצו עליו ולאחר מכן על "כבר אימתתי".`,
            `Account created! We sent a verification link to ${email.trim()} — click it and then press "I've verified".`,
          ),
        );
      } else {
        setInfoMsg(
          t(
            `החשבון נוצר בהצלחה עבור ${email.trim()}, אך שליחת מייל האימות נתקלה בעיכוב.`,
            `Account created for ${email.trim()}, though sending the verification email encountered a delay.`,
          ),
        );
        if (verificationError) {
          setErrorMsg(verificationError);
        }
      }
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const user = await signInWithGoogle();
      onAuthSuccess?.({
        displayName: user.displayName,
        emailVerified: user.emailVerified,
      });
      onClose();
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!identifier.trim()) {
      setErrorMsg(
        t(
          'הזינו קודם שם משתמש או אימייל כדי לקבל קישור לאיפוס סיסמה.',
          'Enter your username or email first to receive a password reset link.',
        ),
      );
      return;
    }
    setBusy(true);
    try {
      const sentTo = await requestPasswordReset(identifier);
      setInfoMsg(
        t(
          `נשלח אימייל לאיפוס סיסמה אל ${sentTo}.`,
          `Password reset email sent to ${sentTo}.`,
        ),
      );
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const refreshed = await refreshCurrentAuthUser();
      await onRefreshAuthUser?.();
      if (refreshed?.emailVerified) {
        setInfoMsg(
          t(
            'האימייל אומת בהצלחה! הסנכרון לענן פעיל כעת.',
            'Email verified! Cloud sync is now active.',
          ),
        );
        onAuthSuccess?.({
          displayName: refreshed.displayName,
          emailVerified: true,
        });
        window.setTimeout(() => onClose(), 550);
      } else {
        setErrorMsg(
          t(
            'האימייל עדיין לא סומן כמאומת. בדקו את תיבת הדואר (כולל ספאם) ולחצו על הקישור.',
            'Email is not verified yet. Check your inbox (including spam) and click the verification link.',
          ),
        );
      }
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendEmail = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await resendVerificationEmail();
      setInfoMsg(
        t(
          'שלחנו מייל אימות חדש לכתובת שלך.',
          'A new verification email has been sent to your address.',
        ),
      );
    } catch (err) {
      setErrorMsg(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={t('התחברות וסנכרון ענן', 'Sign in & cloud sync')}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#FAF8F3] rounded-3xl border border-[#DFD8CA] shadow-2xl overflow-hidden text-start"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Green Accent Header */}
        <div className="bg-[#093626] text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white/12 flex items-center justify-center">
              <SparkIcon className="w-4 h-4" color="#A3E635" />
            </span>
            <div>
              <h3 className="text-base font-bold leading-tight">
                {isPendingVerification
                  ? t('אימות חשבון לסנכרון ענן', 'Verify account for cloud sync')
                  : mode === 'login'
                    ? t('כניסה לחשבון כתב-לי', 'Sign in to Ketav-Li')
                    : t('יצירת חשבון חדש', 'Create a new account')}
              </h3>
              <p className="text-[11px] text-white/75">
                {t(
                  'שמירה בענן וסנכרון בין אייפד למחשב',
                  'Cloud backup and sync between iPad and desktop',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {isSignedInVerified ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#EEF4E8] border border-[#C6DDA8] space-y-1">
                <div className="text-sm font-bold text-[#093626]">
                  {cloudUser?.displayName || cloudUser?.email}
                </div>
                <div className="text-xs text-[#374B42] font-mono-num">{cloudUser?.email}</div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              {/* Privacy-First Analytics Opt-In Toggle */}
              <label className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-white border border-[#DFD8CA] cursor-pointer">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[#112A20]">
                    {t('סטטיסטיקות שימוש אנונימיות (אופציונלי)', 'Anonymous usage analytics (optional)')}
                  </div>
                  <div className="text-[11px] text-[#5C6B63]">
                    {t(
                      'כבוי כברירת מחדל. מאפשר לנו למדוד יציבות בלי לאסוף תוכן מחברות.',
                      'Off by default. Helps measure stability without collecting notebook content.',
                    )}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={analyticsOptIn}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAnalyticsOptIn(next);
                    setAnalyticsConsent(next);
                  }}
                  className="mt-1 h-4 w-4 accent-[#093626] cursor-pointer"
                />
              </label>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await signOutCloud();
                    onClose();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#F4F1EA] border border-[#DFD8CA] text-xs font-semibold text-[#112A20] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('התנתק מהחשבון', 'Sign out')}</span>
                </button>

                {!confirmDeleteOpen ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="w-full py-2 px-4 rounded-xl text-xs text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('מחיקת חשבון וכל הנתונים לצמיתות', 'Permanently delete account & all data')}</span>
                  </button>
                ) : (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-2.5">
                    <p className="text-xs text-red-800 leading-relaxed font-medium">
                      {t(
                        'פעולה זו תמחק לצמיתות את החשבון שלך, את כל הקורסים, הדפים וכתב היד מהענן ומהמכשיר. לא ניתן לשחזר זאת.',
                        'This will permanently delete your account, all courses, pages, and handwriting data from both cloud and this device. This cannot be undone.',
                      )}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleDeleteAccount}
                        className="flex-1 py-2 px-3 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        {busy
                          ? t('מוחק...', 'Deleting...')
                          : t('אשר מחיקה לצמיתות', 'Confirm permanent delete')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteOpen(false)}
                        className="py-2 px-3 rounded-lg bg-white border border-red-200 text-xs font-medium text-red-700 hover:bg-red-100/50 cursor-pointer"
                      >
                        {t('ביטול', 'Cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : isPendingVerification ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#EEF4E8] border border-[#C6DDA8] space-y-1.5">
                <div className="text-sm font-bold text-[#093626]">
                  {t('שלום', 'Hello')} {cloudUser?.displayName || cloudUser?.email}
                </div>
                <p className="text-xs text-[#374B42] leading-relaxed">
                  {t(
                    'החשבון מחובר מקומית. כדי לאבטח את הסנכרון לענן, לחצו על קישור האימות שנשלח אל ',
                    'Your account is signed in locally. To secure cloud sync, click the verification link sent to ',
                  )}
                  <span className="font-mono-num font-semibold">{cloudUser?.email}</span>
                  {t(' ולאחר מכן בדקו סטטוס כאן.', ' and then check status here.')}
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="p-3 rounded-xl bg-[#E9F2DD] border border-[#B8D78A] text-xs text-[#093626] font-medium">
                  {infoMsg}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCheckVerification}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#A3E635]" />
                  <span>
                    {busy
                      ? t('בודק...', 'Checking...')
                      : t('כבר אימתתי — הפעל סנכרון', "I've verified — Enable sync")}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResendEmail}
                  className="w-full py-2 px-4 rounded-xl bg-white hover:bg-[#F4F1EA] border border-[#DFD8CA] text-xs font-medium text-[#112A20] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('שלח מייל אימות שוב', 'Resend verification email')}</span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await signOutCloud();
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="w-full py-2 px-4 rounded-xl text-xs text-red-700 hover:bg-red-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('התנתק והחלף חשבון', 'Sign out and switch account')}</span>
                </button>

                {onContinueGuest && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onContinueGuest();
                    }}
                    className="w-full py-2 px-4 rounded-xl bg-white/70 hover:bg-white border border-dashed border-[#C7C0B0] text-xs font-medium text-[#374B42] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>
                      {t('המשך לעבוד מקומית בינתיים', 'Continue working locally meanwhile')}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Mode Switcher Tabs */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EFECE3] border border-[#DFD8CA]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[#093626] text-white shadow-xs'
                      : 'text-[#4B5E55] hover:text-[#093626]'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{t('כניסה', 'Sign In')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-[#093626] text-white shadow-xs'
                      : 'text-[#4B5E55] hover:text-[#093626]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{t('יצירת חשבון חדש', 'Create Account')}</span>
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                  {errorMsg}
                </div>
              )}
              {infoMsg && (
                <div className="p-3 rounded-xl bg-[#E9F2DD] border border-[#B8D78A] text-xs text-[#093626] font-medium leading-relaxed">
                  {infoMsg}
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#374B42]">
                      {t('שם משתמש או אימייל', 'Username or email')}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#6B7280] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={t('לדוגמה: noa או name@gmail.com', 'e.g. noa or name@gmail.com')}
                        className="w-full bg-white rounded-xl border border-[#D8D2C5] ps-9 pe-3 py-2.5 text-sm text-[#112A20] focus:outline-none focus:border-[#093626]"
                      />
                    </div>
                    <p className="text-[11px] text-[#586A61] leading-snug pt-0.5">
                      {t(
                        'במכשיר חדש יש להתחבר עם האימייל המלא או דרך Google (מטעמי פרטיות איננו חושפים כתובות אימייל לפי שם משתמש).',
                        'On a new device, sign in with your full email or Google (for privacy, we never expose email addresses by username).',
                      )}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-medium text-[#374B42]">
                        {t('סיסמה', 'Password')}
                      </label>
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        className="text-[11px] font-medium text-[#093626] hover:underline cursor-pointer"
                      >
                        {t('שכחתי סיסמה', 'Forgot password')}
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#6B7280] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t('הזינו סיסמה', 'Enter password')}
                        className="w-full bg-white rounded-xl border border-[#D8D2C5] ps-9 pe-9 py-2.5 text-sm text-[#112A20] focus:outline-none focus:border-[#093626]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#112A20] cursor-pointer"
                        title={
                          showPassword
                            ? t('הסתר סיסמה', 'Hide password')
                            : t('הצג סיסמה', 'Show password')
                        }
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {busy ? t('מתחבר...', 'Signing in...') : t('כניסה לחשבון', 'Sign in')}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleSignupSubmit} className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#374B42]">
                      {t('שם משתמש', 'Username')}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#6B7280] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={t('לדוגמה: נועה לוי או noa_l', 'e.g. Noa Levi or noa_l')}
                        className="w-full bg-white rounded-xl border border-[#D8D2C5] ps-9 pe-3 py-2 text-sm text-[#112A20] focus:outline-none focus:border-[#093626]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-[#374B42]">
                      {t('כתובת אימייל', 'Email address')}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#6B7280] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        dir="ltr"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full bg-white rounded-xl border border-[#D8D2C5] ps-9 pe-3 py-2 text-sm text-left text-[#112A20] focus:outline-none focus:border-[#093626]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-[#374B42]">
                        {t('סיסמה', 'Password')}
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t('מינימום 6 תווים', 'Min. 6 characters')}
                        className="w-full bg-white rounded-xl border border-[#D8D2C5] px-3 py-2 text-sm text-[#112A20] focus:outline-none focus:border-[#093626]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-[#374B42]">
                        {t('אימות סיסמה', 'Confirm password')}
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={t('הקלידו שוב', 'Re-enter password')}
                        className="w-full bg-white rounded-xl border border-[#D8D2C5] px-3 py-2 text-sm text-[#112A20] focus:outline-none focus:border-[#093626]"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#586A61] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPassword}
                      onChange={(e) => setShowPassword(e.target.checked)}
                      className="accent-[#093626]"
                    />
                    <span>{t('הצג סיסמה', 'Show password')}</span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {busy ? t('יוצר חשבון...', 'Creating account...') : t('צור חשבון חדש', 'Create account')}
                  </button>
                </form>
              )}

              <div className="relative py-1 flex items-center justify-center">
                <div className="border-t border-[#DFD8CA] w-full" />
                <span className="px-3 text-[11px] text-[#6B7280] bg-[#FAF8F3] shrink-0">
                  {t('או', 'or')}
                </span>
                <div className="border-t border-[#DFD8CA] w-full" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-[#F3EFE6] border border-[#D8D2C5] text-sm font-semibold text-[#112A20] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span className="w-4 h-4 rounded-full bg-[#093626] text-[#A3E635] text-[10px] font-extrabold flex items-center justify-center">
                  G
                </span>
                <span>{t('המשך עם Google', 'Continue with Google')}</span>
              </button>

              {onContinueGuest && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onContinueGuest();
                  }}
                  className="w-full text-center text-xs text-[#586A61] hover:text-[#093626] hover:underline pt-1 cursor-pointer"
                >
                  {t(
                    'המשך לעבוד מקומית כאורח ללא חשבון',
                    'Continue working locally as a guest',
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
