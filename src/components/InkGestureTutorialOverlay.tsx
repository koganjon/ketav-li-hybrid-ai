import React, { useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Lasso,
  PenLine,
  Sparkles,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { InkCompanionAvatar } from './InkCompanionAvatar';

export type InkGestureTutorialStep = 'circle' | 'choose' | 'approve';

export const INK_GESTURE_TUTORIAL_STORAGE_KEY = 'ketavli_ink_gesture_tutorial_v1';

const STEP_ORDER: InkGestureTutorialStep[] = ['circle', 'choose', 'approve'];

interface InkGestureTutorialOverlayProps {
  step: InkGestureTutorialStep;
  hasActiveSelection: boolean;
  reducedMotion: boolean;
  onStepChange: (nextStep: InkGestureTutorialStep) => void;
  onDismiss: () => void;
  onComplete: () => void;
}

export function InkGestureTutorialOverlay({
  step,
  hasActiveSelection,
  reducedMotion,
  onStepChange,
  onDismiss,
  onComplete,
}: InkGestureTutorialOverlayProps) {
  const { t, dir, isRtl } = useLanguage();
  const stepIndex = STEP_ORDER.indexOf(step);
  const totalSteps = STEP_ORDER.length;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  const stepConfig = {
    circle: {
      title: t('הקף הערות להפעלת עזרת AI', 'Circle notes to trigger AI assistance'),
      body: t(
        'צייר לולאה עם כלי הלאסו סביב נוסחה, שורה בכתב יד או אזור משקף PDF — Ink יזהה את התוכן ויפתח תפריט עזרה ממוקד.',
        'Draw a loop around any handwritten note, formula, or PDF slide region with the Lasso tool — Ink reads it and wakes up contextual AI help.',
      ),
      hint: hasActiveSelection
        ? t('מעולה! האזור סומן — אפשר להמשיך לשלב הבא.', 'Selection captured — ready for the next step.')
        : t('נסה להקיף אזור בדף עכשיו, או לחץ "הבא" להמשך הסיור · קיצור מקלדת: L', 'Try circling directly on the page now, or tap Next · Shortcut: L'),
      avatarState: 'listening' as const,
      avatarBehavior: 'arrive' as const,
      icon: <Lasso className="w-4 h-4 text-[#4D7C0F] shrink-0" />,
    },
    choose: {
      title: t('בחר פעולת AI או דייק את הזיהוי', 'Pick an AI action or refine what was read'),
      body: t(
        'מתוך התפריט שלצד הסימון בחר פתרון שלב־אחר־שלב, הסבר, סיכום או תרשים. הקשה על שורת "זיהיתי" מאפשרת תיקון מהיר שגם מלמד את ה־DNA של כתב היד שלך.',
        'Use the menu beside your selection to Solve, Explain, Summarize, or Diagram. Tap the recognition line anytime to fix a word and train your Handwriting DNA.',
      ),
      hint: t('טיפ: אפשר גם לכתוב שאלה חופשית בשדה שבתחתית התפריט.', 'Tip: You can also type any custom question at the bottom of the menu.'),
      avatarState: 'thinking' as const,
      avatarBehavior: 'context' as const,
      icon: <Sparkles className="w-4 h-4 text-[#4D7C0F] shrink-0" />,
    },
    approve: {
      title: t('אשר — ו־Ink יכתוב ישירות בכתב היד שלך', 'Approve to write in your own handwriting'),
      body: t(
        'התשובה תופיע כטיוטה מיושרת על שורות המחברת בכתב היד האישי שלך. תוכל לערוך אותה בלחיצה ואז לאשר ישירות לדף עם תמיכה מלאה ב־Undo.',
        'Ink previews its response directly on your ruled lines in your personal handwriting. Edit inline if needed, then tap Approve to commit it with full Undo support.',
      ),
      hint: t('ניתן לחזור למדריך הזה בכל עת מתפריט "עוד" בסרגל הכלים.', 'Replay this guide anytime from the More menu in the floating rail.'),
      avatarState: 'complete' as const,
      avatarBehavior: 'nod' as const,
      icon: <PenLine className="w-4 h-4 text-[#4D7C0F] shrink-0" />,
    },
  }[step];

  const handlePrev = () => {
    if (stepIndex > 0) {
      onStepChange(STEP_ORDER[stepIndex - 1]);
    }
  };

  const handleNext = () => {
    if (stepIndex < totalSteps - 1) {
      onStepChange(STEP_ORDER[stepIndex + 1]);
    } else {
      onComplete();
    }
  };

  const NextIcon = isRtl ? ArrowLeft : ArrowRight;
  const PrevIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <div
      dir={dir}
      role="region"
      aria-label={t('מדריך כלי לאסו Ink Gesture', 'Ink Gesture Lasso Tutorial')}
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 top-3 z-45 flex justify-center px-3 sm:px-6 no-print"
    >
      <div
        className={`pointer-events-auto ketav-glass-pill w-full max-w-[540px] rounded-2xl p-4 text-start ${
          reducedMotion ? '' : 'ink-tutorial-pop'
        }`}
      >
        {/* Top Row: Clean Unboxed Step Metadata + Close */}
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 text-xs text-[#4B6156] min-w-0">
            {stepConfig.icon}
            <span className="font-semibold text-[#093626] truncate">
              {t('מדריך Ink Gesture', 'Ink Gesture Guide')}
            </span>
            <span aria-hidden="true" className="text-[#8CA095]">·</span>
            <span className="font-mono-num whitespace-nowrap shrink-0">
              {t(`שלב ${stepIndex + 1} מתוך ${totalSteps}`, `Step ${stepIndex + 1} of ${totalSteps}`)}
            </span>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('סגור מדריך', 'Dismiss tutorial')}
            title={t('סגור מדריך (Esc)', 'Dismiss tutorial (Esc)')}
            className="w-8 h-8 -me-1 rounded-lg flex items-center justify-center text-[#586A61] hover:text-[#093626] hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84CC16] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Segment Step Progress Track */}
        <div className="grid grid-cols-3 gap-1.5 mb-3" aria-hidden="true">
          {STEP_ORDER.map((id, idx) => (
            <div
              key={id}
              className={`h-1 rounded-full transition-colors duration-200 ${
                idx <= stepIndex ? 'bg-[#65A30D]' : 'bg-[#093626]/12'
              }`}
            />
          ))}
        </div>

        {/* Main Content Row: Living Ink Companion + Concise Instruction */}
        <div className="flex items-start gap-3">
          <div className="shrink-0 pt-0.5">
            <InkCompanionAvatar
              state={stepConfig.avatarState}
              behavior={stepConfig.avatarBehavior}
              size="sm"
              showAura={false}
              showPencil={step === 'approve'}
              reducedMotion={reducedMotion}
            />
          </div>

          <div className="flex-1 min-w-0 space-y-1.5">
            <h3 className="text-sm font-bold text-[#093626] leading-snug text-balance">
              {stepConfig.title}
            </h3>
            <p className="text-xs leading-relaxed text-[#354A41]">
              {stepConfig.body}
            </p>
            <p className="text-[11px] leading-snug text-[#5B7066] pt-0.5">
              {stepConfig.hint}
            </p>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="mt-3.5 pt-3 border-t border-[#093626]/10 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onDismiss}
            className="px-2.5 py-2 min-h-[38px] rounded-xl text-xs font-medium text-[#586A61] hover:text-[#093626] hover:bg-white/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84CC16] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('דלג על המדריך', 'Skip guide')}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-[#093626] bg-white/85 hover:bg-white border border-[#D9D1C0]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84CC16] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PrevIcon className="w-3.5 h-3.5" />
                <span>{t('הקודם', 'Back')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-xl text-xs font-bold text-white bg-[#093626] hover:bg-[#0D4A35] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84CC16] shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {stepIndex === totalSteps - 1 ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#A3E635]" />
                  <span>{t('הבנתי, בואו נתחיל', 'Got it, start writing')}</span>
                </>
              ) : (
                <>
                  <span>{t('הבא', 'Next')}</span>
                  <NextIcon className="w-3.5 h-3.5 text-[#A3E635]" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface InkGestureCanvasLoopCueProps {
  reducedMotion: boolean;
}

/**
 * Non-blocking animated dashed lasso loop rendered directly over the A4 page
 * during Step 1 of the tutorial so first-time users immediately visualize the
 * circling motion without blocking pointer or Apple Pencil input.
 */
export function InkGestureCanvasLoopCue({ reducedMotion }: InkGestureCanvasLoopCueProps) {
  const { t, dir } = useLanguage();

  return (
    <div
      dir={dir}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-35 flex items-start justify-center pt-[210px] no-print"
    >
      <div className="relative flex flex-col items-center">
        <svg
          width="310"
          height="136"
          viewBox="0 0 310 136"
          fill="none"
          className="overflow-visible drop-shadow-[0_2px_8px_rgba(101,163,13,0.16)]"
        >
          {/* Soft tinted interior showing the lasso capture zone */}
          <path
            d="M 46 68 C 44 26, 114 14, 166 18 C 228 22, 272 40, 266 74 C 260 108, 198 122, 136 118 C 76 114, 48 98, 46 68 Z"
            fill="rgba(163, 230, 53, 0.08)"
          />
          {/* Animated dashed lasso stroke tracing around a note area */}
          <path
            d="M 46 68 C 44 26, 114 14, 166 18 C 228 22, 272 40, 266 74 C 260 108, 198 122, 136 118 C 76 114, 48 98, 46 68 Z"
            stroke="#65A30D"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="8 7"
            className={reducedMotion ? '' : 'ink-lasso-trace'}
          />
          {/* Directional arrow cue along the loop */}
          <path
            d="M 255 56 L 266 72 L 274 56"
            stroke="#093626"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <span className="-mt-1 text-xs font-semibold text-[#093626]/85 bg-[#FAF8F2]/90 border border-[#84CC16]/45 rounded-lg px-2.5 py-1 shadow-xs">
          {t('הקף הערה או נוסחה כאן כדי להפעיל את Ink', 'Circle a note or formula here to wake Ink AI')}
        </span>
      </div>
    </div>
  );
}
