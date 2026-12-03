import React, { useState } from 'react';
import { Eye, EyeOff, PauseCircle, Sparkles } from 'lucide-react';
import type { InkAgentState } from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';
import { InkCompanionAvatar, type InkLivingBehavior } from './InkCompanionAvatar';

export interface InkQuickAction {
  id: string;
  label: string;
  onClick: () => void;
  primary?: boolean;
  icon?: React.ReactNode;
}

interface LivingInkCompanionProps {
  behavior?: InkLivingBehavior;
  inkState?: InkAgentState;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  peekDirection?: 'left' | 'right';
  showAura?: boolean;
  showPencil?: boolean;
  message?: string | null;
  subMessage?: string | null;
  forceBubble?: boolean;
  bubblePlacement?: 'top' | 'side';
  actions?: InkQuickAction[];
  onPrimaryClick?: () => void;
  showQuickControls?: boolean;
  className?: string;
}

export function LivingInkCompanion({
  behavior = 'idle',
  inkState = 'idle',
  size = 'md',
  peekDirection = 'left',
  showAura = false,
  showPencil = false,
  message,
  subMessage,
  forceBubble = false,
  bubblePlacement = 'top',
  actions,
  onPrimaryClick,
  showQuickControls = true,
  className = '',
}: LivingInkCompanionProps) {
  const { t, dir } = useLanguage();
  const {
    reducedMotion,
    toggleReducedMotion,
    inkFocusMode,
    toggleInkFocusMode,
  } = useInkPreferences();

  const [hovered, setHovered] = useState(false);
  const [controlsPinned, setControlsPinned] = useState(false);

  const effectiveBehavior: InkLivingBehavior = inkFocusMode ? 'quiet' : behavior;
  const effectiveState: InkAgentState = inkFocusMode ? 'paused' : inkState;

  const isMenuVisible = hovered || controlsPinned;
  const hasMessage = Boolean(message && message.trim().length > 0);
  const showSpeechCard =
    (!inkFocusMode && (forceBubble || (hasMessage && isMenuVisible) || effectiveBehavior === 'celebrate' || effectiveBehavior === 'context' || effectiveBehavior === 'arrive')) ||
    (inkFocusMode && isMenuVisible);

  const handleAvatarClick = () => {
    if (onPrimaryClick && !inkFocusMode) {
      onPrimaryClick();
      return;
    }
    setControlsPinned((v) => !v);
  };

  return (
    <div
      dir={dir}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
      }}
      className={`relative inline-flex flex-col items-center select-none ${className}`}
    >
      {/* Contextual Cream & Lime Speech Bubble */}
      {showSpeechCard && (
        <div
          className={`ink-anim-bubble z-40 rounded-2xl bg-[#FAF8F2]/98 backdrop-blur-sm border-2 border-[#84CC16] shadow-[0_12px_28px_rgba(9,54,38,0.14)] px-3.5 py-2.5 text-start min-w-[164px] max-w-[260px] ${
            bubblePlacement === 'side'
              ? 'mb-1.5 sm:mb-2'
              : 'mb-2'
          }`}
        >
          {inkFocusMode ? (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#093626]">
                {t('מצב מיקוד שקט פעיל', 'Quiet Focus Mode Active')}
              </div>
              <p className="text-[11px] text-[#4B5E55] leading-snug">
                {t('Ink נח בשקט בצד כדי לא להסיח את הדעת.', 'Ink is resting quietly out of your way.')}
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {hasMessage && (
                <div className="text-xs font-extrabold text-[#0B2A1E] leading-snug">
                  {message}
                </div>
              )}
              {subMessage && (
                <div className="text-[11px] text-[#4B5E55] leading-snug">
                  {subMessage}
                </div>
              )}
            </div>
          )}

          {/* Contextual Action Buttons (e.g., Explain / Check) */}
          {!inkFocusMode && actions && actions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2">
              {actions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    act.onClick();
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    act.primary
                      ? 'bg-[#093626] hover:bg-[#0D4A35] text-white'
                      : 'bg-[#E9F2DD] hover:bg-[#DCEBC8] text-[#093626]'
                  }`}
                >
                  {act.icon}
                  <span>{act.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* Quick Comfort Controls on Hover / Tap (Focus Mode & Reduced Motion) */}
          {showQuickControls && (isMenuVisible || inkFocusMode) && (
            <div className="mt-2 pt-1.5 border-t border-[#E6E0D2] flex items-center justify-between gap-1.5 text-[10px]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleInkFocusMode();
                }}
                title={t('השתק או הפעל את תנועת Ink בממשק', 'Quiet or resume Ink companion motion')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  inkFocusMode
                    ? 'bg-[#093626] text-[#A3E635]'
                    : 'bg-white hover:bg-[#EFF5E7] text-[#364A40] border border-[#DFD8CA]'
                }`}
              >
                {inkFocusMode ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>{inkFocusMode ? t('הפעל את Ink', 'Wake Ink') : t('מצב מיקוד', 'Focus Mode')}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleReducedMotion();
                }}
                title={t('הפחתת תנועה ואנימציות', 'Reduce companion animations')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  reducedMotion
                    ? 'bg-[#093626] text-[#A3E635]'
                    : 'bg-white hover:bg-[#EFF5E7] text-[#364A40] border border-[#DFD8CA]'
                }`}
              >
                {reducedMotion ? <Sparkles className="w-3 h-3" /> : <PauseCircle className="w-3 h-3" />}
                <span>{reducedMotion ? t('תנועה מלאה', 'Full Motion') : t('הפחת תנועה', 'Reduce Motion')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Interactive Living Avatar Trigger */}
      <button
        type="button"
        onClick={handleAvatarClick}
        aria-expanded={controlsPinned}
        aria-label={message || t('Ink — המלווה החכם שלך', 'Ink — your living study companion')}
        className={`relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#84CC16] cursor-pointer transition-opacity ${
          inkFocusMode ? 'opacity-65 hover:opacity-100' : 'opacity-100'
        }`}
      >
        <InkCompanionAvatar
          state={effectiveState}
          behavior={effectiveBehavior}
          peekDirection={peekDirection}
          size={size}
          showAura={showAura && !inkFocusMode}
          showPencil={showPencil && !inkFocusMode}
          hovered={hovered}
          reducedMotion={reducedMotion}
        />
      </button>
    </div>
  );
}
