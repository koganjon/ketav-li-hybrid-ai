import React from 'react';
import type { PaperSettings } from '../types';
import {
  getLineStepPx,
  getPaperBackgroundCss,
  getPaperPalette,
} from '../engine/paperStyles';
import { useLanguage } from '../i18n/LanguageContext';

interface RealisticNotebookSheetProps {
  settings: PaperSettings;
  headerSlot?: React.ReactNode;
  children: React.ReactNode;
  overlaySlot?: React.ReactNode;
  scrollRef?: React.Ref<HTMLDivElement>;
  onTouchStart?: React.TouchEventHandler<HTMLDivElement>;
  onTouchMove?: React.TouchEventHandler<HTMLDivElement>;
  onTouchEnd?: React.TouchEventHandler<HTMLDivElement>;
  className?: string;
  minHeightPx?: number;
  zoomPct?: number;
  a4Portrait?: boolean;
  embedded?: boolean;
  showBookmarkRibbon?: boolean;
  backgroundImageUrl?: string;
}

const SPIRAL_RING_INDICES = Array.from({ length: 14 }, (_, i) => i);

/**
 * Physical digital notebook container:
 * - Supports A4 Portrait (210 x 297 mm / 1 : 1.414) immersive paper ratio
 * - Accurate right-edge RTL / left-edge LTR spiral rings + punched holes
 * - Red margin vertical rule kept clear of writing padding
 * - Exact paddingTop = lineStepPx so horizontal rules at N * lineStepPx align
 *   directly beneath every handwritten text track inside `children`
 */
export function RealisticNotebookSheet({
  settings,
  headerSlot,
  children,
  overlaySlot,
  scrollRef,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  className = '',
  minHeightPx = 560,
  zoomPct = 100,
  a4Portrait = false,
  embedded = false,
  showBookmarkRibbon = false,
  backgroundImageUrl,
}: RealisticNotebookSheetProps) {
  const { isRtl } = useLanguage();
  const step = getLineStepPx(settings.density);
  const palette = getPaperPalette(settings.tone);
  const paperBgCss = getPaperBackgroundCss(settings);
  const showChrome = settings.showMarginAndRings !== false;
  const showRedMargin =
    showChrome &&
    !backgroundImageUrl &&
    (settings.style === 'lined' ||
      settings.style === 'cornell' ||
      settings.style === 'grid');

  // Clear space on spine edge: in A4 Ink Orbit mode use refined single margin hairline without bulky spirals
  const spinePaddingPx = a4Portrait
    ? showRedMargin
      ? 68
      : 32
    : showChrome
      ? 74
      : 28;
  const outerPaddingPx = a4Portrait ? 32 : 28;
  const rightPaddingPx = isRtl ? spinePaddingPx : outerPaddingPx;
  const leftPaddingPx = isRtl ? outerPaddingPx : spinePaddingPx;

  // In A4 Portrait mode, lock logical 818 x 1157 (exact 210:297) proportions cleanly
  if (a4Portrait) {
    const scaleFactor = zoomPct / 100;
    const logicalWidth = 818;
    const logicalHeight = 1157;
    const sheetFrame = (
      <div
        style={{
          width: `${Math.round(logicalWidth * scaleFactor)}px`,
          height: `${Math.round(logicalHeight * scaleFactor)}px`,
        }}
        className="a4-print-frame relative shrink-0"
      >
          <div
            style={{
              width: `${logicalWidth}px`,
              height: `${logicalHeight}px`,
              transform: scaleFactor !== 1 ? `scale(${scaleFactor})` : undefined,
              transformOrigin: 'top left',
              backgroundColor: palette.bg,
              borderColor: palette.borderColor,
              boxShadow: palette.isDark
                ? '0 24px 54px rgba(0, 0, 0, 0.44)'
                : '0 22px 56px rgba(9, 54, 38, 0.11), 0 3px 10px rgba(9, 54, 38, 0.05)',
            }}
            className="a4-print-sheet absolute top-0 left-0 rounded-[14px] border flex flex-col overflow-hidden"
          >
            {/* Subtle Lime Bookmark Ribbon in top corner matching Ink Orbit visual */}
            {showBookmarkRibbon && (
              <div
                aria-hidden="true"
                className={`absolute top-0 ${isRtl ? 'left-7' : 'right-7'} z-30 pointer-events-none select-none no-print`}
              >
                <svg width="22" height="36" viewBox="0 0 24 38" fill="none">
                  <path
                    d="M2 0H22V35L12 27L2 35V0Z"
                    fill="#A3E635"
                    stroke="#65A30D"
                    strokeWidth="1.2"
                  />
                </svg>
              </div>
            )}

            {headerSlot && (
              <div
                style={{
                  backgroundColor: palette.headerBg,
                  borderColor: palette.borderColor,
                  color: palette.ink,
                }}
                className="border-b shrink-0 relative z-20"
              >
                {headerSlot}
              </div>
            )}

            <div
              className="relative flex-1 overflow-hidden"
              style={backgroundImageUrl ? { backgroundColor: '#FFFFFF' } : paperBgCss}
            >
              {/* Write-on-PDF Slide / Worksheet Background Layer */}
              {backgroundImageUrl && (
                <img
                  src={backgroundImageUrl}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none z-0"
                />
              )}

              {/* Delicate Single Vertical Margin Hairline (matches clean A4 Ink Orbit aesthetic) */}
              {showRedMargin && (
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 pointer-events-none select-none z-10"
                  style={{
                    ...(isRtl ? { right: '52px' } : { left: '52px' }),
                    width: '1px',
                    backgroundColor: palette.marginColor,
                    opacity: 0.72,
                  }}
                />
              )}

              {/* Content Layer strictly aligned to ruled lines (lets pen strokes pass through when overlaySlot canvas is active, while staying fully interactive in Document Studio) */}
              <div
                className={overlaySlot ? 'relative h-full pointer-events-none' : 'relative h-full'}
                style={{
                  paddingTop: `${step}px`,
                  paddingBottom: `${step * 2}px`,
                  paddingRight: `${rightPaddingPx}px`,
                  paddingLeft: `${leftPaddingPx}px`,
                }}
              >
                {children}
              </div>

              {/* Stylus / Ink Canvas & Draggable Objects Layer */}
              {overlaySlot}
            </div>
          </div>
      </div>
    );

    if (embedded) return sheetFrame;

    return (
      <div
        ref={scrollRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        className={`a4-print-scroll relative overflow-auto flex justify-center items-start py-3 px-2 sm:px-6 ${className}`}
      >
        {sheetFrame}
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.borderColor,
        boxShadow: palette.isDark
          ? '0 16px 36px rgba(0, 0, 0, 0.36), 4px 5px 0 rgba(36, 52, 43, 0.7)'
          : '0 14px 32px rgba(9, 54, 38, 0.08), 4px 4px 0 #ECE5D5, 8px 8px 0 rgba(221, 214, 199, 0.55)',
        minHeight: `${minHeightPx}px`,
      }}
      className={`relative rounded-[20px] border flex flex-col overflow-auto ${className}`}
    >
      {headerSlot && (
        <div
          style={{
            backgroundColor: palette.headerBg,
            borderColor: palette.borderColor,
            color: palette.ink,
          }}
          className="border-b shrink-0 relative z-20"
        >
          {headerSlot}
        </div>
      )}

      {/* Ruled / Grid / Dotted / Cornell Surface */}
      <div
        className="relative flex-1 overflow-hidden"
        style={{
          ...paperBgCss,
          minHeight: `${Math.max(400, minHeightPx - (headerSlot ? 48 : 0))}px`,
        }}
      >
        {/* Notebook Spiral Rings & Punched Holes (right for RTL, left for LTR) */}
        {showChrome && (
          <div
            className={`absolute inset-y-0 ${isRtl ? 'right-0' : 'left-0'} w-[38px] pointer-events-none select-none z-10 flex flex-col justify-between py-6 items-center no-print`}
            aria-hidden="true"
          >
            {SPIRAL_RING_INDICES.map((idx) => (
              <div key={idx} className="relative flex items-center justify-center w-full h-5">
                {/* Punched Paper Hole */}
                <div
                  style={{
                    backgroundColor: palette.holeBg,
                    borderColor: palette.holeBorder,
                  }}
                  className={`w-3 h-3 rounded-full border shadow-inner ${isRtl ? 'mr-2.5' : 'ml-2.5'}`}
                />
                {/* Metallic C-Ring Loop hugging spine */}
                <div
                  style={{
                    borderColor: palette.ringMetal,
                    background: `linear-gradient(90deg, ${palette.ringHighlight} 0%, ${palette.ringMetal} 100%)`,
                  }}
                  className={`absolute ${isRtl ? 'right-[-3px]' : 'left-[-3px]'} w-6 h-[5px] rounded-full border opacity-85 shadow-2xs`}
                />
              </div>
            ))}
          </div>
        )}

        {/* Vertical Red Margin Line (double fine line style) */}
        {showRedMargin && (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 pointer-events-none select-none z-10"
            style={{
              ...(isRtl ? { right: '56px' } : { left: '56px' }),
              width: '4px',
              borderRight: `${isRtl ? '1.5px' : '0.75px'} solid ${palette.marginColor}`,
              borderLeft: `${isRtl ? '0.75px' : '1.5px'} solid ${palette.marginColor}`,
              opacity: 0.9,
            }}
          />
        )}

        {/* Zoomable Aligned Content Layer */}
        <div
          className={`relative z-10 transition-transform ${isRtl ? 'origin-top-right' : 'origin-top-left'} min-h-full`}
          style={{
            transform: zoomPct !== 100 ? `scale(${zoomPct / 100})` : undefined,
            width: zoomPct !== 100 ? `${Math.round(10000 / zoomPct)}%` : '100%',
            paddingTop: `${step}px`,
            paddingBottom: `${step * 2}px`,
            paddingRight: `${rightPaddingPx}px`,
            paddingLeft: `${leftPaddingPx}px`,
          }}
        >
          {children}
        </div>

        {/* Drawing / Stylus Canvas Layer overlaid cleanly above paper rules */}
        {overlaySlot}
      </div>
    </div>
  );
}
