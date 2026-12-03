import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  FileText,
  PenLine,
  ShieldCheck,
  Sparkles,
  Tablet,
} from 'lucide-react';
import type { ScreenId } from '../types';
import { KetavWordmark, LimeUnderline } from '../components/KetavBrand';
import { LivingInkCompanion } from '../components/LivingInkCompanion';
import { PWAInstallButton } from '../components/PWAComponents';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';

interface LandingScreenProps {
  onNavigate: (screen: ScreenId) => void;
  cloudUser?: {
    displayName?: string | null;
    email?: string | null;
    emailVerified?: boolean;
  } | null;
  onOpenAuthModal?: (mode: 'login' | 'signup') => void;
  onOpenLegalGuide?: (tab: 'guide' | 'privacy' | 'terms') => void;
  /** True when launched as an installed iPad/mobile PWA — shows a crisp 1-screen native app welcome */
  appWelcomeMode?: boolean;
}

type WelcomeAct = 'arrive' | 'explore' | 'celebrate' | 'idle';

export function LandingScreen({
  onNavigate,
  cloudUser,
  onOpenAuthModal,
  onOpenLegalGuide,
  appWelcomeMode = false,
}: LandingScreenProps) {
  const { lang, dir, isRtl, toggleLang, t } = useLanguage();
  const { reducedMotion: prefersReducedMotion, inkFocusMode } = useInkPreferences();

  const [welcomeAct, setWelcomeAct] = useState<WelcomeAct>(() =>
    prefersReducedMotion || inkFocusMode ? 'idle' : 'arrive',
  );
  const [cardHovered, setCardHovered] = useState(false);

  // Natural 3-act living entrance for Ink (no fake 0-100% progress bar, no exposed scrubber):
  // 0-2.2s arrive -> 2.2-5.2s explore notebook w/ pencil -> 5.2-7.4s celebrate -> continuous alive idle
  useEffect(() => {
    if (prefersReducedMotion || inkFocusMode) {
      setWelcomeAct('idle');
      return;
    }

    setWelcomeAct('arrive');

    const toExploreTimer = window.setTimeout(() => {
      setWelcomeAct('explore');
    }, 2200);

    const toCelebrateTimer = window.setTimeout(() => {
      setWelcomeAct('celebrate');
    }, 5200);

    const toIdleTimer = window.setTimeout(() => {
      setWelcomeAct('idle');
    }, 7400);

    return () => {
      window.clearTimeout(toExploreTimer);
      window.clearTimeout(toCelebrateTimer);
      window.clearTimeout(toIdleTimer);
    };
  }, [prefersReducedMotion, inkFocusMode]);

  const isPeekingCard = !inkFocusMode && !prefersReducedMotion && (welcomeAct === 'explore' || (welcomeAct === 'idle' && cardHovered));

  const stageBubbleText =
    welcomeAct === 'arrive'
      ? t('היי! אני Ink', "Hi! I'm Ink")
      : isPeekingCard
        ? t('כך נראית מחברת בכתב יד אישי', 'See how a page looks in real ink')
        : welcomeAct === 'celebrate'
          ? t('מוכנים ללמד אותי את הכתב שלכם?', 'Ready to teach me your handwriting?')
          : t('בואו נלמד את כתב היד שלכם', "Let's learn your handwriting");

  const heroBehavior = inkFocusMode
    ? 'quiet'
    : isPeekingCard
      ? 'explore'
      : welcomeAct === 'arrive'
        ? 'arrive'
        : welcomeAct === 'celebrate'
          ? 'celebrate'
          : 'idle';

  const appQuickActions: Array<{
    id: ScreenId;
    title: string;
    subtitle: string;
    badge: string;
    icon: React.ReactNode;
    accent?: boolean;
  }> = [
    {
      id: 'handwriting',
      title: t('למד את כתב היד שלי', 'Teach My Handwriting'),
      subtitle: t('עברית, אנגלית ונוסחאות — ב-Apple Pencil או צילום דף', 'Hebrew, English & Math — with Apple Pencil or photo'),
      badge: t('מומלץ להתחלה', 'Best Start'),
      icon: <PenLine className="w-5 h-5" />,
      accent: true,
    },
    {
      id: 'notebook',
      title: t('פתח מחברת וכתוב עכשיו', 'Open Notebook & Write'),
      subtitle: t('דף מחברת מוכן ל-Apple Pencil עם דחיית כף יד ו-Ink', 'Apple Pencil canvas with palm rejection & Ink AI'),
      badge: t('כתיבה מיידית', 'Instant Write'),
      icon: <BookOpen className="w-5 h-5" />,
    },
    {
      id: 'convert',
      title: t('המר קובץ לכתב ידי', 'Convert File to My Ink'),
      subtitle: t('PDF, Word או סיכום — הופך לדף בכתב ידך האמיתי', 'PDF, Word or summary — rendered in your real ink'),
      badge: t('המרה חכמה', 'Smart Convert'),
      icon: <FileText className="w-5 h-5" />,
    },
  ];

  // Crisp 1-screen Native App Welcome for installed iPad / mobile PWA (no marketing scroll or web footer)
  if (appWelcomeMode) {
    return (
      <div
        dir={dir}
        className="min-h-[100dvh] flex flex-col justify-between bg-[#06271B] text-white relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 18%, rgba(27, 92, 67, 0.58) 0%, rgba(9, 54, 38, 0.32) 48%, rgba(6, 39, 27, 1) 86%)',
          }}
        />

        {/* Minimal App Top Bar with Safe-Area Support */}
        <header className="relative z-20 w-full max-w-3xl mx-auto px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-3">
          <KetavWordmark dark brandLabel="Ketav-Li" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLang}
              className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-[#A3E635] ketav-tactile cursor-pointer"
            >
              {lang === 'he' ? 'EN' : 'עב'}
            </button>
            {cloudUser ? (
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#A3E635] text-[#06271B] text-xs font-extrabold ketav-tactile cursor-pointer"
              >
                {t('הספרייה שלי', 'My Library')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => (onOpenAuthModal ? onOpenAuthModal('login') : onNavigate('home'))}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-semibold text-white ketav-tactile cursor-pointer"
              >
                {t('כניסה', 'Sign In')}
              </button>
            )}
          </div>
        </header>

        {/* Centered App Welcome Stage */}
        <main className="relative z-10 flex-1 w-full max-w-3xl mx-auto px-5 py-4 flex flex-col items-center justify-center gap-6">
          <div className="flex flex-col items-center text-center space-y-2">
            <LivingInkCompanion
              behavior={heroBehavior}
              inkState={welcomeAct === 'celebrate' ? 'complete' : 'idle'}
              size="lg"
              showAura
              message={t('היי! אני Ink — איך נתחיל?', "Hi! I'm Ink — how should we start?")}
              forceBubble={!inkFocusMode}
              onPrimaryClick={() => onNavigate('handwriting')}
            />
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              {t('ברוכים הבאים לכתב-לי', 'Welcome to Ketav-Li')}
            </h1>
            <p className="text-sm sm:text-base text-white/80 max-w-md">
              {t(
                'בחר איך תרצה להתחיל עכשיו — בלי הרשמה, מוכן לעבודה עם Apple Pencil.',
                'Choose how to start — no sign-up required, ready for Apple Pencil.',
              )}
            </p>
          </div>

          {/* 3 Large Touch-Friendly Action Cards */}
          <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-3">
            {appQuickActions.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => onNavigate(act.id)}
                className={`min-h-[104px] rounded-2xl p-4 text-start flex flex-col justify-between gap-2.5 border ketav-tactile cursor-pointer transition-all ${
                  act.accent
                    ? 'bg-[#A3E635] hover:bg-[#BEF264] text-[#06271B] border-[#BEF264] shadow-[0_12px_28px_rgba(163,230,53,0.28)]'
                    : 'bg-white/10 hover:bg-white/16 text-white border-white/15 backdrop-blur-md'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      act.accent ? 'bg-[#06271B]/12 text-[#06271B]' : 'bg-white/12 text-[#A3E635]'
                    }`}
                  >
                    {act.icon}
                  </span>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      act.accent ? 'bg-[#06271B]/12 text-[#06271B]' : 'bg-white/10 text-[#A3E635]'
                    }`}
                  >
                    {act.badge}
                  </span>
                </div>
                <div>
                  <div className="text-sm sm:text-base font-extrabold leading-snug">{act.title}</div>
                  <div
                    className={`text-xs mt-0.5 leading-relaxed ${
                      act.accent ? 'text-[#06271B]/80' : 'text-white/75'
                    }`}
                  >
                    {act.subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </main>

        {/* Bottom Library Entry with Safe Area */}
        <footer className="relative z-20 w-full max-w-3xl mx-auto px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-white/70">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#A3E635]" />
              <span>{t('נשמר במכשיר שלך', 'Saved on device')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Tablet className="w-3.5 h-3.5 text-[#A3E635]" />
              <span>{t('מותאם לאייפד', 'Built for iPad')}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-sm font-bold text-white flex items-center justify-center gap-2 ketav-tactile cursor-pointer"
          >
            <span>{t('כניסה לספריית הקורסים', 'Open Course Library')}</span>
            {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </footer>
      </div>
    );
  }

  return (
    <div dir={dir} className="min-h-[100dvh] flex flex-col bg-[#F5F2EB] dark:bg-[#0B1512] text-[#112A20] dark:text-[#EAF3EE]">
      {/* DEEP EMERALD WELCOME STAGE (Matching Meet Ink Storyboard + Ketav-Li Brand Identity) */}
      <div className="relative overflow-hidden bg-[#06271B] text-white">
        {/* Atmospheric Radial Emerald Glow & Subtle Luminous Lime Ribbons */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 72% 28%, rgba(27, 92, 67, 0.55) 0%, rgba(9, 54, 38, 0.32) 42%, rgba(6, 39, 27, 1) 82%)',
          }}
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 760"
          fill="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-55"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="welcomeRibbonGlow" x1="0" y1="220" x2="1440" y2="520" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#A3E635" stopOpacity="0" />
              <stop offset="35%" stopColor="#A3E635" stopOpacity="0.32" />
              <stop offset="68%" stopColor="#84CC16" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#A3E635" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M-60 290C240 160 520 340 840 175C1080 50 1280 110 1500 220"
            stroke="url(#welcomeRibbonGlow)"
            strokeWidth="2.4"
          />
          <path
            d="M-40 620C280 510 580 650 960 520C1190 442 1340 500 1500 585"
            stroke="url(#welcomeRibbonGlow)"
            strokeWidth="2"
          />
        </svg>

        {/* Strict 3-Zone Top Navigation Bar (+ iPad safe-area-inset-top) */}
        <header className="relative z-20 w-full max-w-[1320px] mx-auto px-5 sm:px-6 md:px-10 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3 md:pb-5">
          <div className="flex items-center justify-between gap-4 md:gap-8">
            <KetavWordmark dark brandLabel="Ketav-Li" onClick={() => onNavigate('landing')} />

            <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-white/80">
              <a
                href="#how-it-works"
                className="hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0"
              >
                {t('איך זה עובד', 'How it works')}
              </a>
              <button
                type="button"
                onClick={() => onNavigate('notebook')}
                className="hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('המחברת', 'Notebook')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('handwriting')}
                className="hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('כתב היד שלי', 'My Handwriting')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('convert')}
                className="hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t('המרת מסמך', 'Convert Doc')}
              </button>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={toggleLang}
                title={lang === 'he' ? 'Switch interface to English (LTR)' : 'החלף ממשק לעברית (RTL)'}
                aria-label={lang === 'he' ? 'Switch to English' : 'החלף לעברית'}
                className="px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-[#A3E635] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {lang === 'he' ? 'EN' : 'עב'}
              </button>

              {cloudUser ? (
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[#06271B] bg-[#A3E635] rounded-lg hover:bg-[#BEF264] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('כניסה לספרייה', 'Open Library')} ({cloudUser.displayName || cloudUser.email?.split('@')[0]})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => (onOpenAuthModal ? onOpenAuthModal('login') : onNavigate('home'))}
                  className="px-4 py-2 text-sm font-medium text-white bg-white/10 border border-white/20 rounded-lg hover:bg-white/18 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('כניסה', 'Sign In')}
                </button>
              )}
            </div>
          </div>

          {/* Mobile Quick-Access Navigation Strip (< 768px) */}
          <nav
            aria-label={t('ניווט ראשי', 'Primary navigation')}
            className="mt-3 pt-2.5 border-t border-white/10 flex md:hidden items-center gap-2 overflow-x-auto no-scrollbar text-xs font-medium text-white/85"
          >
            <a
              href="#how-it-works"
              className="px-3 py-1.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 whitespace-nowrap shrink-0 transition-colors"
            >
              {t('איך זה עובד', 'How it works')}
            </a>
            <button
              type="button"
              onClick={() => onNavigate('notebook')}
              className="px-3 py-1.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {t('המחברת', 'Notebook')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('handwriting')}
              className="px-3 py-1.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {t('כתב היד שלי', 'My Handwriting')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('convert')}
              className="px-3 py-1.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {t('המרת מסמך', 'Convert Doc')}
            </button>
          </nav>
        </header>

        {/* Main Asymmetric Welcome Split */}
        <main className="relative z-10 w-full max-w-[1320px] mx-auto px-6 md:px-10 pt-6 pb-16 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Headline (kept in English per brand preference, properly aligned in RTL & LTR) & Bilingual Onboarding Copy */}
          <div className="lg:col-span-5 space-y-6 text-start">
            <div dir="ltr" className={`space-y-1.5 ${isRtl ? 'text-right' : 'text-left'}`}>
              <h1
                className="font-extrabold leading-[1.06] tracking-tight text-white"
                style={{ fontSize: 'clamp(2.5rem, 4.4vw, 3.85rem)', textWrap: 'balance' }}
              >
                Meet Ink.
              </h1>
              <div className="inline-block">
                <div className="font-hand-en text-3xl sm:text-5xl font-bold text-[#A3E635] leading-tight">
                  Your handwriting, alive.
                </div>
                <LimeUnderline className="w-60 sm:w-72 h-3.5 mt-0.5" />
              </div>
            </div>

            <p className="text-base sm:text-lg text-white/85 leading-relaxed max-w-md">
              {t(
                'תנו ל-Ink ללמוד את כתב היד שלכם ולהפוך כל הרצאה, נוסחה וסיכום לדף מחברת שמרגיש לגמרי שלכם.',
                'Let Ink learn your handwriting and transform every lecture, formula, and summary into a notebook page that feels unmistakably yours.',
              )}
            </p>

            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('handwriting')}
                  className="px-7 py-3.5 rounded-full bg-[#A3E635] hover:bg-[#BEF264] text-[#06271B] font-extrabold text-base transition-all shadow-[0_12px_34px_rgba(163,230,53,0.34)] flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PenLine className="w-4 h-4" />
                  <span>{t('צור את כתב היד שלי', 'Create My Handwriting')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="px-4 py-3 text-sm font-medium text-white/85 hover:text-[#A3E635] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t('כניסה לספריית הקורסים', 'Open Course Library')}</span>
                  {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
              </div>

              {/* Trust Strip: Zero sign-up friction, local privacy & stylus support */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-white/70 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#A3E635]" />
                  <span>{t('בלי הרשמה', 'No sign-up required')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#A3E635]" />
                  <span>{t('נשמר במכשיר שלך', 'Saved on your device')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Tablet className="w-3.5 h-3.5 text-[#A3E635]" />
                  <span>{t('מותאם ל-Apple Pencil ו-S Pen', 'Built for Apple Pencil & S Pen')}</span>
                </span>
              </div>

              {/* 3 Clear App Quick-Start Shortcuts */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                {appQuickActions.map((act) => (
                  <button
                    key={`hero-qa-${act.id}`}
                    type="button"
                    onClick={() => onNavigate(act.id)}
                    className="min-h-[56px] rounded-xl px-3 py-2.5 bg-white/8 hover:bg-white/14 border border-white/12 text-start flex items-center gap-2.5 ketav-tactile cursor-pointer transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-white/10 text-[#A3E635] flex items-center justify-center shrink-0">
                      {act.icon}
                    </span>
                    <span className="text-xs font-bold text-white/95 leading-snug">{act.title}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Dominant Visual Focal Carrier: Living Ink Choreography + Localized Tilted Spiral Notebook Sample */}
          <div className="lg:col-span-7 flex flex-col items-center">
            <div className="relative w-full max-w-[580px] pt-2 pb-4 flex flex-col items-center">
              {/* Living Ink Companion: bounces in, glides to edge w/ animated pencil to inspect page, celebrates, then floats alive & reacts to card hover */}
              <div
                key={`ink-act-${welcomeAct}-${isPeekingCard ? 'peek' : 'rest'}`}
                className={`relative z-30 flex flex-col items-center transition-transform duration-700 ease-out ${
                  isPeekingCard
                    ? isRtl
                      ? '-translate-x-24 sm:-translate-x-40 translate-y-14 -mb-14'
                      : 'translate-x-24 sm:translate-x-40 translate-y-14 -mb-14'
                    : '-mb-6'
                }`}
              >
                <LivingInkCompanion
                  behavior={heroBehavior}
                  inkState={isPeekingCard ? 'thinking' : welcomeAct === 'celebrate' ? 'complete' : 'idle'}
                  size="xl"
                  showAura
                  showPencil={isPeekingCard}
                  peekDirection={isRtl ? 'right' : 'left'}
                  message={stageBubbleText}
                  forceBubble={!inkFocusMode}
                  onPrimaryClick={() => onNavigate('handwriting')}
                />
              </div>

              {/* Tilted Cream Spiral-Bound Handwriting Sample Card (Localized HE/EN) */}
              <div
                dir={dir}
                onMouseEnter={() => setCardHovered(true)}
                onMouseLeave={() => setCardHovered(false)}
                className={`relative w-full max-w-[470px] rounded-2xl bg-[#FBF8F1] text-[#112A20] border border-[#DFD8CA] shadow-[0_26px_64px_rgba(0,0,0,0.42)] px-8 sm:px-10 pt-8 pb-6 ${
                  isRtl ? 'rotate-[1.2deg]' : 'rotate-[-1.5deg]'
                } overflow-hidden transition-transform duration-500 hover:rotate-0`}
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(176,165,145,0.26) 31px, rgba(176,165,145,0.26) 32px)',
                  backgroundPosition: '0 14px',
                }}
              >
                {/* Spiral binder perforations on binding margin (right in RTL, left in LTR) */}
                <div
                  aria-hidden="true"
                  className={`absolute ${isRtl ? 'right-3' : 'left-3'} top-6 bottom-6 flex flex-col justify-between py-1`}
                >
                  {Array.from({ length: 7 }).map((_, idx) => (
                    <span
                      key={idx}
                      className="w-2.5 h-2.5 rounded-full bg-[#06271B]/80 ring-2 ring-[#D5CCB8]"
                    />
                  ))}
                </div>

                {/* Luminous Lime Scanning Beam while Ink inspects the page */}
                {isPeekingCard && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-[#A3E635]/40 to-transparent ink-scan-beam z-20"
                  />
                )}

                <div className={`${isRtl ? 'pr-3 text-right' : 'pl-3 text-left'} space-y-3 relative z-10`}>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#E9F4D6] text-[11px] font-semibold text-[#1E3B14]">
                    <PenLine className="w-3 h-3 text-[#4D7C0F]" />
                    <span>{t('דוגמת מחברת בכתב יד', 'Handwritten notebook preview')}</span>
                  </div>

                  <div
                    className={`${
                      isRtl ? 'font-hand-he text-2xl sm:text-[26px]' : 'font-hand-en text-2xl sm:text-[28px]'
                    } font-semibold text-[#0F2D21] leading-snug`}
                  >
                    {t('אור נשבר בגבול בין תווכים.', 'Light bends at a boundary.')}
                  </div>

                  {/* Crisp Handwritten Optical Refraction Sketch */}
                  <div className="pt-1 flex justify-center" dir="ltr">
                    <svg viewBox="0 0 320 142" fill="none" className="w-full max-w-[300px] h-auto">
                      {/* Lower medium subtle shading */}
                      <rect x="28" y="68" width="264" height="54" fill="#093626" fillOpacity="0.045" />
                      {/* Interface boundary */}
                      <line x1="28" y1="68" x2="292" y2="68" stroke="#334155" strokeWidth="1.4" />
                      {/* Normal line */}
                      <line
                        x1="152"
                        y1="12"
                        x2="152"
                        y2="130"
                        stroke="#64748B"
                        strokeWidth="1.2"
                        strokeDasharray="4 4"
                      />
                      {/* Incident ray */}
                      <line x1="88" y1="16" x2="152" y2="68" stroke="#1E3A8A" strokeWidth="2" />
                      <path
                        d="M119 36L127 48L113 44"
                        stroke="#1E3A8A"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Refracted ray */}
                      <line x1="152" y1="68" x2="196" y2="128" stroke="#1E3A8A" strokeWidth="2" />
                      <path
                        d="M188 122L196 128L196 118"
                        stroke="#1E3A8A"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Angle arcs */}
                      <path d="M135 54A22 22 0 0 1 152 46" stroke="#4D7C0F" strokeWidth="1.4" />
                      <path d="M152 92A24 24 0 0 0 166 87" stroke="#4D7C0F" strokeWidth="1.4" />
                      {/* Labels (localized HE / EN) */}
                      <text
                        x={isRtl ? 34 : 64}
                        y="24"
                        fontSize="11"
                        fill="#1E293B"
                        fontStyle={isRtl ? 'normal' : 'italic'}
                        className={isRtl ? 'font-hand-he' : 'font-hand-en'}
                      >
                        {t('קרן פוגעת', 'incident ray')}
                      </text>
                      <text
                        x="206"
                        y="132"
                        fontSize="11"
                        fill="#1E293B"
                        fontStyle={isRtl ? 'normal' : 'italic'}
                        className={isRtl ? 'font-hand-he' : 'font-hand-en'}
                      >
                        {t('קרן נשברת', 'refracted ray')}
                      </text>
                      <text x="157" y="54" fontSize="11" fill="#0F2D21" fontStyle="italic" className="font-math">
                        θᵢ
                      </text>
                      <text x="163" y="102" fontSize="11" fill="#0F2D21" fontStyle="italic" className="font-math">
                        θₜ
                      </text>
                      <text x="232" y="34" fontSize="11" fill="#1E293B" fontStyle={isRtl ? 'normal' : 'italic'} className={isRtl ? 'font-hand-he' : 'font-math'}>
                        {t('n₁ (אוויר)', 'n₁ (air)')}
                      </text>
                      <text x="226" y="96" fontSize="11" fill="#1E293B" fontStyle={isRtl ? 'normal' : 'italic'} className={isRtl ? 'font-hand-he' : 'font-math'}>
                        {t('n₂ (זכוכית)', 'n₂ (glass)')}
                      </text>
                    </svg>
                  </div>

                  {/* Honest Bottom Caption */}
                  <div className="pt-2 border-t border-[#EAE2D2] flex items-center justify-between text-xs font-medium text-[#374B42]">
                    <span>{t('עברית, אנגלית, נוסחאות ושרטוטים', 'Hebrew, English, formulas & sketches')}</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('handwriting')}
                      className="font-bold text-[#093626] hover:text-[#4D7C0F] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {t('נסו בכתב שלכם ←', 'Try in your ink →')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* CLEAN EDITORIAL 3-STEP BAND (Full Light & Dark Mode Support) */}
      <section
        id="how-it-works"
        className="bg-[#F5F2EB] dark:bg-[#0B1512] text-[#112A20] dark:text-[#EAF3EE] py-12 px-6 md:px-10 transition-colors"
      >
        <div className="max-w-[1320px] mx-auto space-y-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-center text-[#0B2A1E] dark:text-[#ECFDF5]">
            {t('הכל מתחיל בכתב שלך', 'Everything starts with your handwriting')}
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Step 01 */}
            <button
              type="button"
              onClick={() => onNavigate('handwriting')}
              className="flex items-center gap-4 p-5 rounded-2xl bg-white dark:bg-[#11221B] hover:bg-[#FAF8F2] dark:hover:bg-[#162C23] border border-[#E2DDD0] dark:border-white/10 transition-colors text-start cursor-pointer"
            >
              <div className="w-16 h-16 shrink-0 bg-[#F7F3E8] dark:bg-[#0B1914] border border-[#DFD8CA] dark:border-white/10 rounded-xl p-2 flex flex-col justify-center gap-1">
                <div className="h-1 w-10 bg-[#84CC16] rounded" />
                <div className="h-1 w-8 bg-[#093626]/40 dark:bg-white/30 rounded" />
                <div className="h-1 w-9 bg-[#093626]/40 dark:bg-white/30 rounded" />
                <div className="h-1 w-6 bg-[#093626]/40 dark:bg-white/30 rounded" />
              </div>
              <div className="space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono-num text-xl font-bold text-[#65A30D] dark:text-[#A3E635]">01</span>
                  <span className="text-base font-bold text-[#093626] dark:text-white">
                    {t('מלמדים את הכתב', 'Teach Your Handwriting')}
                  </span>
                </div>
                <p className="text-sm text-[#4B5E55] dark:text-[#B5C9BF] leading-relaxed">
                  {t(
                    'מעלים או כותבים כמה שורות בכתב ידכם, ו-Ink לומד את הסגנון האישי שלכם.',
                    'Upload or write a few lines in your own handwriting so Ink learns your personal style.',
                  )}
                </p>
              </div>
            </button>

            {/* Step 02 */}
            <button
              type="button"
              onClick={() => onNavigate('convert')}
              className="flex items-center gap-4 p-5 rounded-2xl bg-white dark:bg-[#11221B] hover:bg-[#FAF8F2] dark:hover:bg-[#162C23] border border-[#E2DDD0] dark:border-white/10 transition-colors text-start cursor-pointer"
            >
              <div className="w-16 h-16 shrink-0 bg-[#FAF8F2] dark:bg-[#0B1914] border border-[#DFD8CA] dark:border-white/10 rounded-xl p-2 flex flex-col justify-between">
                <div className="space-y-1">
                  <div className="h-1 w-9 bg-[#CBD5E1] dark:bg-white/25 rounded" />
                  <div className="h-1 w-11 bg-[#CBD5E1] dark:bg-white/25 rounded" />
                </div>
                <span className="self-end px-1.5 py-0.5 text-[10px] font-bold bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#06271B] rounded">
                  PDF
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono-num text-xl font-bold text-[#65A30D] dark:text-[#A3E635]">02</span>
                  <span className="text-base font-bold text-[#093626] dark:text-white">
                    {t('מעלים מסמך', 'Upload a Document')}
                  </span>
                </div>
                <p className="text-sm text-[#4B5E55] dark:text-[#B5C9BF] leading-relaxed">
                  {t(
                    'מעלים קובץ PDF, מצגת או סיכום הרצאה וכתב-לי מבין אותו מיד.',
                    'Drop a PDF, slide deck, or lecture transcript and Ketav-Li structures it right away.',
                  )}
                </p>
              </div>
            </button>

            {/* Step 03 */}
            <button
              type="button"
              onClick={() => onNavigate('notebook')}
              className="flex items-center gap-4 p-5 rounded-2xl bg-white dark:bg-[#11221B] hover:bg-[#FAF8F2] dark:hover:bg-[#162C23] border border-[#E2DDD0] dark:border-white/10 transition-colors text-start cursor-pointer"
            >
              <div className="w-16 h-16 shrink-0 bg-[#FBF8F1] dark:bg-[#0B1914] border border-[#DFD8CA] dark:border-white/10 rounded-xl p-2 flex flex-col justify-center gap-1.5">
                <div className="h-1 w-9 bg-[#093626]/65 dark:bg-white/40 rounded" />
                <div className="h-1 w-7 bg-[#84CC16] rounded" />
                <div className="h-1 w-10 bg-[#093626]/45 dark:bg-white/25 rounded" />
              </div>
              <div className="space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono-num text-xl font-bold text-[#65A30D] dark:text-[#A3E635]">03</span>
                  <span className="text-base font-bold text-[#093626] dark:text-white">
                    {t('כותבים עם AI', 'Study & Write with AI')}
                  </span>
                </div>
                <p className="text-sm text-[#4B5E55] dark:text-[#B5C9BF] leading-relaxed">
                  {t(
                    'מקבלים את התוכן בכתב היד שלכם — במחברת האישית או במסמך מוכן להורדה.',
                    'Get clear study notes in your own handwriting inside your personal notebook or ready to export.',
                  )}
                </p>
              </div>
            </button>
          </div>
        </div>
      </section>

      {onOpenLegalGuide && (
        <footer className="bg-[#06271B] text-white/75 py-4 px-6 md:px-10 border-t border-white/10">
          <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <span>
              {t(
                'Ketav-Li · כתב-לי · מחברת דיגיטלית חכמה בעברית ובאנגלית',
                'Ketav-Li · Smart bilingual academic notebook',
              )}
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenLegalGuide('guide')}
                className="hover:text-[#A3E635] transition-colors cursor-pointer"
              >
                {t('מדריך עט (אייפד, גלקסי ומחשב)', 'Stylus Guide (iPad, Galaxy & Desktop)')}
              </button>
              <button
                type="button"
                onClick={() => onOpenLegalGuide('privacy')}
                className="hover:text-[#A3E635] transition-colors cursor-pointer"
              >
                {t('מדיניות פרטיות ואבטחה', 'Privacy & Security Policy')}
              </button>
              <button
                type="button"
                onClick={() => onOpenLegalGuide('terms')}
                className="hover:text-[#A3E635] transition-colors cursor-pointer"
              >
                {t('תנאי שימוש וגיבוי', 'Terms of Use & Backup')}
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
