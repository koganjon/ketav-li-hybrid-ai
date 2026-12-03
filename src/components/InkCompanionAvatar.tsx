import React, { useEffect, useId, useRef, useState } from 'react';
import type { InkAgentState } from '../types';
import { translateBilingual, type AppLanguage } from '../i18n/LanguageContext';

export type InkLivingBehavior =
  | 'idle'
  | 'arrive'
  | 'explore'
  | 'context'
  | 'nod'
  | 'celebrate'
  | 'quiet';

interface InkCompanionAvatarProps {
  state?: InkAgentState;
  behavior?: InkLivingBehavior;
  peekDirection?: 'left' | 'right';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'drop' | 'launcher';
  showAura?: boolean;
  showPencil?: boolean;
  hovered?: boolean;
  reducedMotion?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<InkCompanionAvatarProps['size']>, number> = {
  xs: 24,
  sm: 34,
  md: 44,
  lg: 76,
  xl: 94,
};

export function getInkStateLabel(
  state: InkAgentState,
  customText?: string | null,
  langOverride?: AppLanguage,
): string {
  if (customText && customText.trim()) return customText.trim();
  switch (state) {
    case 'paused':
      return translateBilingual('שקט בזמן כתיבה', 'Quiet while writing', langOverride);
    case 'listening':
      return translateBilingual('מקשיב לשאלה...', 'Listening to your question...', langOverride);
    case 'thinking':
      return translateBilingual('קורא את המקורות שנבחרו...', 'Reading selected sources...', langOverride);
    case 'writing':
      return translateBilingual('מכין תצוגה בכתב ידך...', 'Preparing handwriting preview...', langOverride);
    case 'complete':
      return translateBilingual('מוכן לסקירה', 'Ready to review', langOverride);
    case 'error':
      return translateBilingual(
        'לא הצלחתי לקרוא מקור — נסה שוב',
        'Could not read source — try again',
        langOverride,
      );
    case 'idle':
    default:
      return translateBilingual('מוכן לעזור', 'Ready to help', langOverride);
  }
}

export function InkCompanionAvatar({
  state = 'idle',
  behavior,
  peekDirection = 'left',
  size = 'md',
  variant = 'drop',
  showAura = false,
  showPencil = false,
  hovered = false,
  reducedMotion = false,
  className = '',
}: InkCompanionAvatarProps) {
  const uid = useId().replace(/:/g, '');
  const bodyGradId = `inkDropBody_${uid}`;
  const coreGlowId = `inkCoreGlow_${uid}`;
  const auraGradId = `inkAuraGlow_${uid}`;
  const pawGradId = `inkPawGrad_${uid}`;
  const irisGradId = `inkIrisGrad_${uid}`;
  const px = SIZE_MAP[size];

  const rootRef = useRef<HTMLSpanElement | null>(null);
  const [pointerOffset, setPointerOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const effectiveBehavior: InkLivingBehavior =
    behavior ??
    (state === 'paused'
      ? 'quiet'
      : state === 'complete'
        ? 'celebrate'
        : 'idle');

  const isQuiet = effectiveBehavior === 'quiet' || state === 'paused';

  // Subtle pointer/pen gaze tracking (throttled via requestAnimationFrame, disabled in reducedMotion or xs size)
  useEffect(() => {
    if (reducedMotion || isQuiet || size === 'xs' || typeof window === 'undefined') {
      setPointerOffset({ x: 0, y: 0 });
      return;
    }
    let rafId: number | null = null;
    let latestX = 0;
    let latestY = 0;

    const updateGaze = () => {
      rafId = null;
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = latestX - cx;
      const dy = latestY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const strength = Math.min(1, dist / 260);
      setPointerOffset({
        x: Number(((dx / dist) * 2.2 * strength).toFixed(2)),
        y: Number(((dy / dist) * 1.7 * strength).toFixed(2)),
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateGaze);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, isQuiet, size]);

  const wrapperAnimClass = (() => {
    if (reducedMotion || state === 'error' || isQuiet) return '';
    if (effectiveBehavior === 'celebrate') return 'ink-anim-celebrate';
    if (effectiveBehavior === 'nod') return 'ink-anim-nod';
    if (effectiveBehavior === 'arrive') return 'ink-anim-arrive';
    if (effectiveBehavior === 'explore') {
      return peekDirection === 'right' ? 'ink-anim-explore-end' : 'ink-anim-explore-start';
    }
    if (state === 'listening') return 'ink-anim-listen';
    if (state === 'writing') return 'ink-anim-write';
    return 'ink-anim-liquid-breathe';
  })();

  const sparkleAnimClass =
    !reducedMotion &&
    !isQuiet &&
    (state === 'thinking' ||
      state === 'writing' ||
      state === 'complete' ||
      effectiveBehavior === 'nod' ||
      effectiveBehavior === 'celebrate' ||
      effectiveBehavior === 'arrive' ||
      hovered)
      ? 'ink-sparkle-active'
      : '';

  // State-reactive bioluminescent core palette
  const palette = (() => {
    if (state === 'thinking') {
      return {
        top: '#176B5B',
        mid: '#0C4639',
        bot: '#06261E',
        glow: '#2DD4BF',
        accent: '#A3E635',
      };
    }
    if (state === 'writing') {
      return {
        top: '#1F6341',
        mid: '#0E422B',
        bot: '#062418',
        glow: '#BEF264',
        accent: '#FACC15',
      };
    }
    if (state === 'listening') {
      return {
        top: '#1B5E49',
        mid: '#0D4030',
        bot: '#06241B',
        glow: '#34D399',
        accent: '#A3E635',
      };
    }
    if (state === 'error') {
      return {
        top: '#3B4230',
        mid: '#232B1E',
        bot: '#141A12',
        glow: '#FBBF24',
        accent: '#FBBF24',
      };
    }
    return {
      top: '#1E684B',
      mid: '#0D422E',
      bot: '#062519',
      glow: '#84CC16',
      accent: '#A3E635',
    };
  })();

  const baseGazeX =
    effectiveBehavior === 'explore' || effectiveBehavior === 'context' || effectiveBehavior === 'nod'
      ? peekDirection === 'right'
        ? 1.3
        : -1.3
      : state === 'listening'
        ? -0.9
        : state === 'writing'
          ? 1.0
          : 0;
  const baseGazeY =
    state === 'thinking'
      ? -1.5
      : effectiveBehavior === 'nod'
        ? 0.9
        : effectiveBehavior === 'context'
          ? 0.35
          : state === 'listening'
            ? -0.35
            : 0;

  const gazeShiftX = Math.max(-2.5, Math.min(2.5, baseGazeX + pointerOffset.x));
  const gazeShiftY = Math.max(-2.1, Math.min(2.1, baseGazeY + pointerOffset.y));

  // Tactile Living Medallion Launcher
  if (variant === 'launcher') {
    return (
      <span
        ref={rootRef}
        className={`relative inline-flex items-center justify-center shrink-0 select-none rounded-full bg-gradient-to-br from-[#16593F] via-[#093626] to-[#051F16] shadow-[0_10px_28px_rgba(9,54,38,0.32)] ring-2 ring-[#A3E635]/70 ${wrapperAnimClass} ${className}`}
        style={{ width: px, height: px }}
        aria-hidden="true"
      >
        <svg
          width={Math.round(px * 0.78)}
          height={Math.round(px * 0.78)}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M16 24C19 17 26 13 33 13"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {isQuiet ? (
            <>
              <path d="M19.5 34.5C21 37 26.8 37 28.3 34.5" stroke="#FAF8F2" strokeWidth="3" strokeLinecap="round" />
              <path d="M35.7 34.5C37.2 37 43 37 44.5 34.5" stroke="#FAF8F2" strokeWidth="3" strokeLinecap="round" />
            </>
          ) : effectiveBehavior === 'celebrate' || state === 'complete' ? (
            <>
              <path d="M19.5 34.5C21 30.2 26.8 30.2 28.3 34.5" stroke="#FAF8F2" strokeWidth="3.4" strokeLinecap="round" />
              <path d="M35.7 34.5C37.2 30.2 43 30.2 44.5 34.5" stroke="#FAF8F2" strokeWidth="3.4" strokeLinecap="round" />
            </>
          ) : (
            <g className={!reducedMotion ? 'ink-anim-double-blink' : ''}>
              <ellipse cx="23.5" cy="34" rx="4.3" ry="4.9" fill="#FAF8F2" />
              <ellipse cx="40.5" cy="34" rx="4.3" ry="4.9" fill="#FAF8F2" />
              <circle cx={23.5 + gazeShiftX * 0.75} cy={34.2 + gazeShiftY * 0.75} r="2.2" fill="#062419" />
              <circle cx={40.5 + gazeShiftX * 0.75} cy={34.2 + gazeShiftY * 0.75} r="2.2" fill="#062419" />
              <circle cx={24.3 + gazeShiftX * 0.75} cy={33 + gazeShiftY * 0.75} r="0.85" fill="#FFFFFF" />
              <circle cx={41.3 + gazeShiftX * 0.75} cy={33 + gazeShiftY * 0.75} r="0.85" fill="#FFFFFF" />
              <path d="M29.2 42.5C31 44.2 33 44.2 34.8 42.5" stroke="#A3E635" strokeWidth="2" strokeLinecap="round" />
            </g>
          )}
          <g className={sparkleAnimClass}>
            <path
              d="M49 11L50.8 15.2L55 17L50.8 18.8L49 23L47.2 18.8L43 17L47.2 15.2L49 11Z"
              fill={palette.accent}
            />
          </g>
        </svg>
      </span>
    );
  }

  // Happy crescents appear during joyful bursts (`celebrate` / `complete`), `nod`, or warm hover squint
  const useHappyCrescents =
    effectiveBehavior === 'celebrate' ||
    state === 'complete' ||
    effectiveBehavior === 'nod';

  const showExplorePencil = showPencil || effectiveBehavior === 'explore' || state === 'writing';
  const showWaveArm = effectiveBehavior === 'arrive' && !isQuiet;
  const showCelebrateArms = effectiveBehavior === 'celebrate' && !isQuiet;
  const showOrbitingDroplets =
    !isQuiet &&
    (state === 'thinking' || state === 'writing' || hovered || showAura);

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex items-center justify-center shrink-0 select-none transition-transform duration-200 ${
        hovered && !reducedMotion ? 'scale-108' : ''
      } ${wrapperAnimClass} ${className}`}
      style={{ width: px, height: px }}
      aria-hidden="true"
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 72 72"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id={bodyGradId} cx="36%" cy="30%" r="72%">
            <stop offset="0%" stopColor={palette.top} />
            <stop offset="56%" stopColor={palette.mid} />
            <stop offset="100%" stopColor={palette.bot} />
          </radialGradient>
          <radialGradient id={coreGlowId} cx="50%" cy="68%" r="44%">
            <stop offset="0%" stopColor={palette.glow} stopOpacity="0.46" />
            <stop offset="100%" stopColor={palette.glow} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={auraGradId} cx="50%" cy="54%" r="50%">
            <stop offset="0%" stopColor={palette.glow} stopOpacity="0.48" />
            <stop offset="65%" stopColor="#DCEAC8" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#DCEAC8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={pawGradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#A3E635" />
            <stop offset="100%" stopColor="#0D402D" />
          </linearGradient>
          <radialGradient id={irisGradId} cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#14533B" />
            <stop offset="100%" stopColor="#051E14" />
          </radialGradient>
        </defs>

        {/* Soft bioluminescent ambient halo */}
        {(showAura || state === 'thinking' || state === 'listening' || hovered) && !isQuiet && (
          <>
            <circle cx="36" cy="39" r="32" fill={`url(#${auraGradId})`} />
            <circle cx="36" cy="40" r="23" fill="#E3F0D1" fillOpacity="0.38" />
          </>
        )}

        {/* Voice-listening concentric sound ripples */}
        {state === 'listening' && !isQuiet && (
          <g className={!reducedMotion ? 'ink-anim-voice-ripple' : ''}>
            <circle cx="36" cy="41" r="25" stroke="#A3E635" strokeOpacity="0.55" strokeWidth="1.4" />
            <circle cx="36" cy="41" r="30" stroke="#34D399" strokeOpacity="0.3" strokeWidth="1.1" />
          </g>
        )}

        {/* Orbiting satellite micro-ink droplets */}
        {showOrbitingDroplets && (
          <g className={!reducedMotion ? 'ink-anim-droplet-orbit' : ''}>
            <circle cx="15.5" cy="24" r="2.1" fill={palette.glow} fillOpacity="0.85" />
            <circle cx="56.5" cy="31" r="1.5" fill={palette.accent} fillOpacity="0.75" />
          </g>
        )}

        {/* Celebration burst motion rays */}
        {showCelebrateArms && (
          <g className={!reducedMotion ? 'ink-anim-burst' : ''}>
            <path
              d="M14 20L15.4 23.2L18.6 24.6L15.4 26L14 29.2L12.6 26L9.4 24.6L12.6 23.2L14 20Z"
              fill="#A3E635"
            />
            <path
              d="M58 17L59.4 20.2L62.6 21.6L59.4 23L58 26.2L56.6 23L53.4 21.6L56.6 20.2L58 17Z"
              fill="#FBBF24"
            />
            <path d="M20 13C22 10.5 25 9.5 27.5 10" stroke="#A3E635" strokeWidth="2" strokeLinecap="round" />
            <path d="M52 13C50 10.5 47 9.5 44.5 10" stroke="#A3E635" strokeWidth="2" strokeLinecap="round" />
          </g>
        )}

        {/* Waving hand (Arrival) */}
        {showWaveArm && (
          <g className={!reducedMotion ? 'ink-anim-hand-wave' : ''}>
            <path d="M21 43C15.5 40 12.5 34.5 13 30.5" stroke="#124E38" strokeWidth="4.2" strokeLinecap="round" />
            <circle
              cx="12.8"
              cy="29.5"
              r="3.8"
              fill={`url(#${pawGradId})`}
              stroke="#A3E635"
              strokeOpacity="0.65"
              strokeWidth="1.2"
            />
            <path d="M8.5 24.5C9.5 22.5 11.2 21.2 13.5 20.8" stroke="#A3E635" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        )}

        {/* Celebratory raised arms */}
        {showCelebrateArms && (
          <>
            <path d="M21 41C16.5 36.5 14 31.5 14.5 27.5" stroke="#124E38" strokeWidth="4" strokeLinecap="round" />
            <circle cx="14.5" cy="27" r="3.5" fill={`url(#${pawGradId})`} stroke="#A3E635" strokeWidth="1" />
            <path d="M51 41C55.5 36.5 58 31.5 57.5 27.5" stroke="#124E38" strokeWidth="4" strokeLinecap="round" />
            <circle cx="57.5" cy="27" r="3.5" fill={`url(#${pawGradId})`} stroke="#A3E635" strokeWidth="1" />
          </>
        )}

        {/* Ground contact shadow */}
        <ellipse cx="36" cy="62.2" rx="11.5" ry="2.2" fill="#093626" fillOpacity="0.14" />

        {/* Live calligraphy ink wave drawn below when writing */}
        {state === 'writing' && !isQuiet && (
          <path
            d="M17 63.5C23 60.5 29 65.5 36 62.5C43 59.5 49 64.5 55 61.5"
            stroke="#84CC16"
            strokeWidth="2.1"
            strokeLinecap="round"
            className={!reducedMotion ? 'ink-anim-calligraphy-wave' : ''}
          />
        )}

        {/* Plump, organic liquid-ink drop silhouette */}
        <path
          d="M36 10.8C38.6 17.8 53.2 30.4 53.2 43.2C53.2 53.1 45.5 59.8 36 59.8C26.5 59.8 18.8 53.1 18.8 43.2C18.8 30.4 33.4 17.8 36 10.8Z"
          fill={`url(#${bodyGradId})`}
        />

        {/* Inner bioluminescent core glow */}
        <ellipse cx="36" cy="48.5" rx="13.5" ry="9.5" fill={`url(#${coreGlowId})`} />

        {/* Dual liquid-glass specular highlights */}
        <path
          d="M27.8 27.2C24.8 32.2 23.1 37.2 23.2 42.2"
          stroke="rgba(255, 255, 255, 0.34)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx="29.4" cy="23.2" r="1.35" fill="rgba(255, 255, 255, 0.42)" />

        {/* Expressive Eyes, Brows & Mouth */}
        {isQuiet ? (
          <>
            <path d="M26.2 42.5C27.7 44.4 31.5 44.4 33 42.5" stroke="#FAF8F2" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M39 42.5C40.5 44.4 44.3 44.4 45.8 42.5" stroke="#FAF8F2" strokeWidth="2.5" strokeLinecap="round" />
            {/* Cozy floating zZz */}
            <g className={!reducedMotion ? 'ink-anim-sleep-zzz' : ''} opacity="0.78">
              <text x="49" y="24" fill="#84CC16" fontSize="7.5" fontWeight="800" fontFamily="sans-serif">
                z
              </text>
              <text x="54" y="18" fill="#A3E635" fontSize="6" fontWeight="800" fontFamily="sans-serif">
                z
              </text>
            </g>
          </>
        ) : useHappyCrescents ? (
          <g className={!reducedMotion ? 'ink-anim-double-blink' : ''}>
            <path d="M25.6 42.8C27.1 38.6 32.1 38.6 33.6 42.8" stroke="#FAF8F2" strokeWidth="3.1" strokeLinecap="round" />
            <path d="M38.4 42.8C39.9 38.6 44.9 38.6 46.4 42.8" stroke="#FAF8F2" strokeWidth="3.1" strokeLinecap="round" />
            {/* Rosy lime cheek glow */}
            <ellipse cx="24.2" cy="46.2" rx="2.3" ry="1.2" fill="#A3E635" fillOpacity="0.34" />
            <ellipse cx="47.8" cy="46.2" rx="2.3" ry="1.2" fill="#A3E635" fillOpacity="0.34" />
            <path d="M31.5 48.2C33.5 51.2 38.5 51.2 40.5 48.2" stroke="#A3E635" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        ) : (
          <g className={!reducedMotion ? 'ink-anim-double-blink' : ''}>
            {/* Subtle expressive eyebrows */}
            <path
              d={
                state === 'thinking'
                  ? 'M26.2 35.2C28 33.8 31 33.9 32.6 35'
                  : 'M26.4 35.8C28.1 34.8 31 34.8 32.5 35.7'
              }
              stroke="#BCE884"
              strokeOpacity="0.65"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <path
              d={
                state === 'thinking'
                  ? 'M39.4 34.6C41.2 33.2 44.2 33.5 45.8 34.8'
                  : 'M39.5 35.7C41 34.8 43.9 34.8 45.6 35.8'
              }
              stroke="#BCE884"
              strokeOpacity="0.65"
              strokeWidth="1.4"
              strokeLinecap="round"
            />

            {/* Luminous sclera */}
            <ellipse cx="29.4" cy="42" rx="4.0" ry="4.7" fill="#FAF8F2" />
            <ellipse cx="42.6" cy="42" rx="4.0" ry="4.7" fill="#FAF8F2" />

            {/* Layered emerald iris + pupil */}
            <g
              style={{
                transform: `translate(${gazeShiftX}px, ${gazeShiftY}px)`,
                transition: reducedMotion ? 'none' : 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <circle cx="29.4" cy="42.2" r="2.35" fill={`url(#${irisGradId})`} />
              <circle cx="42.6" cy="42.2" r="2.35" fill={`url(#${irisGradId})`} />
              <circle cx="29.4" cy="42.2" r="1.35" fill="#03140D" />
              <circle cx="42.6" cy="42.2" r="1.35" fill="#03140D" />
              {/* Primary & secondary catchlights */}
              <circle cx="30.35" cy="40.95" r="0.82" fill="#FFFFFF" />
              <circle cx="43.55" cy="40.95" r="0.82" fill="#FFFFFF" />
              <circle cx="28.5" cy="43.3" r="0.38" fill="#A3E635" fillOpacity="0.85" />
              <circle cx="41.7" cy="43.3" r="0.38" fill="#A3E635" fillOpacity="0.85" />
            </g>

            {/* Expressions by state */}
            {state === 'listening' ? (
              <ellipse cx="36" cy="49.7" rx="2.1" ry="2.4" fill="#A3E635" opacity="0.92" />
            ) : state === 'error' ? (
              <path d="M32.6 50.2C34.3 48.8 37.7 48.8 39.4 50.2" stroke="#FDE68A" strokeWidth="1.9" strokeLinecap="round" />
            ) : state === 'thinking' ? (
              <path d="M33.8 49.6C35 49.1 37 49.9 38.3 49.3" stroke="#A3E635" strokeWidth="1.8" strokeLinecap="round" />
            ) : (
              <path
                d={hovered ? 'M32.2 48.8C34.1 51.1 37.9 51.1 39.8 48.8' : 'M33.1 49.1C34.6 50.5 37.4 50.5 38.9 49.1'}
                stroke="#A3E635"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            )}
          </g>
        )}

        {/* Calligraphy Fountain Nib / Pencil Prop */}
        {showExplorePencil && !isQuiet && (
          <g className={!reducedMotion ? 'ink-anim-pencil-trace' : ''}>
            <g transform={peekDirection === 'right' ? 'translate(54, 43) rotate(-32)' : 'translate(18, 43) rotate(32)'}>
              <rect x="-2.2" y="-11" width="4.4" height="14" rx="1.6" fill="#A3E635" stroke="#062419" strokeWidth="1" />
              <rect x="-2.2" y="-12.5" width="4.4" height="3" rx="1" fill="#FDE68A" />
              <polygon points="-2.3,3 2.3,3 0,9" fill="#FACC15" stroke="#062419" strokeWidth="0.9" />
              <line x1="0" y1="4.2" x2="0" y2="8.2" stroke="#062419" strokeWidth="0.7" />
            </g>
            <circle
              cx={peekDirection === 'right' ? 50.5 : 21.5}
              cy="47.5"
              r="3.5"
              fill={`url(#${pawGradId})`}
              stroke="#A3E635"
              strokeWidth="1"
            />
          </g>
        )}

        {/* Signature Lime 4-Point Sparkle */}
        <g className={sparkleAnimClass}>
          <path
            d="M52.8 14.2L54.7 18.7L59.2 20.6L54.7 22.5L52.8 27L50.9 22.5L46.4 20.6L50.9 18.7L52.8 14.2Z"
            fill={palette.accent}
          />
        </g>
      </svg>
    </span>
  );
}
