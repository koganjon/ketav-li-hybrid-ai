import type React from 'react';
import { getCurrentLanguage, type AppLanguage } from '../i18n/LanguageContext';
import type {
  CourseSubNotebook,
  NotebookPage,
  PaperDensity,
  PaperSettings,
  PaperStyle,
  PaperTone,
} from '../types';

export const DEFAULT_PAPER_SETTINGS: PaperSettings = {
  style: 'lined',
  density: 'standard',
  tone: 'cream',
  showMarginAndRings: true,
};

export const PAPER_STYLE_OPTIONS: Array<{
  id: PaperStyle;
  label: string;
  shortDesc: string;
}> = [
  { id: 'lined', label: 'שורות', shortDesc: 'מחברת אקדמית קלאסית עם פס שוליים' },
  { id: 'grid', label: 'משבצות', shortDesc: 'רשת ריבועית למתמטיקה ואלגברה' },
  { id: 'dotted', label: 'נקודות', shortDesc: 'מטריצת נקודות לסיכומים ושרטוטים' },
  { id: 'cornell', label: 'קורנל', shortDesc: 'עמודת מילות מפתח, הרצאה וסיכום' },
  { id: 'millimeter', label: 'מילימטרי', shortDesc: 'רשת כפולה מדויקת לגרפים ופיזיקה' },
  { id: 'blank', label: 'חלק', shortDesc: 'נייר ציור נקי ללא קווים' },
];

export const PAPER_STYLE_OPTIONS_EN: Array<{
  id: PaperStyle;
  label: string;
  shortDesc: string;
}> = [
  { id: 'lined', label: 'Lined', shortDesc: 'Classic academic notebook with margin rule' },
  { id: 'grid', label: 'Grid', shortDesc: 'Square grid for calculus and algebra' },
  { id: 'dotted', label: 'Dotted', shortDesc: 'Dot matrix for structured notes and sketches' },
  { id: 'cornell', label: 'Cornell', shortDesc: 'Cue column, lecture notes, and summary' },
  { id: 'millimeter', label: 'Millimeter', shortDesc: 'Dual fine engineering grid for graphs and physics' },
  { id: 'blank', label: 'Blank', shortDesc: 'Clean unruled drawing paper' },
];

export function getPaperStyleOptions(langOverride?: AppLanguage) {
  return (langOverride ?? getCurrentLanguage()) === 'en'
    ? PAPER_STYLE_OPTIONS_EN
    : PAPER_STYLE_OPTIONS;
}

export const PAPER_DENSITY_OPTIONS: Array<{
  id: PaperDensity;
  label: string;
  stepPx: number;
}> = [
  { id: 'tight', label: 'צפוף', stepPx: 28 },
  { id: 'standard', label: 'רגיל', stepPx: 36 },
  { id: 'wide', label: 'רחב', stepPx: 44 },
];

export const PAPER_DENSITY_OPTIONS_EN: Array<{
  id: PaperDensity;
  label: string;
  stepPx: number;
}> = [
  { id: 'tight', label: 'Compact', stepPx: 28 },
  { id: 'standard', label: 'Standard', stepPx: 36 },
  { id: 'wide', label: 'Wide', stepPx: 44 },
];

export function getPaperDensityOptions(langOverride?: AppLanguage) {
  return (langOverride ?? getCurrentLanguage()) === 'en'
    ? PAPER_DENSITY_OPTIONS_EN
    : PAPER_DENSITY_OPTIONS;
}

export const PAPER_TONE_OPTIONS: Array<{
  id: PaperTone;
  label: string;
  swatchHex: string;
  swatchBorder: string;
}> = [
  { id: 'cream', label: 'קרם מחברת', swatchHex: '#FBF8F1', swatchBorder: '#D5CCB9' },
  { id: 'white', label: 'לבן נקי', swatchHex: '#FFFFFF', swatchBorder: '#CBD5E1' },
  { id: 'night', label: 'כהה ללילה', swatchHex: '#131D18', swatchBorder: '#3B5246' },
];

export const PAPER_TONE_OPTIONS_EN: Array<{
  id: PaperTone;
  label: string;
  swatchHex: string;
  swatchBorder: string;
}> = [
  { id: 'cream', label: 'Warm Cream', swatchHex: '#FBF8F1', swatchBorder: '#D5CCB9' },
  { id: 'white', label: 'Pure White', swatchHex: '#FFFFFF', swatchBorder: '#CBD5E1' },
  { id: 'night', label: 'Night Dark', swatchHex: '#131D18', swatchBorder: '#3B5246' },
];

export function getPaperToneOptions(langOverride?: AppLanguage) {
  return (langOverride ?? getCurrentLanguage()) === 'en'
    ? PAPER_TONE_OPTIONS_EN
    : PAPER_TONE_OPTIONS;
}

export function getLineStepPx(density: PaperDensity = 'standard'): number {
  if (density === 'tight') return 28;
  if (density === 'wide') return 44;
  return 36;
}

export function getInkSizeForDensity(density: PaperDensity = 'standard'): number {
  if (density === 'tight') return 26;
  if (density === 'wide') return 42;
  return 34;
}

export function resolvePaperSettings(
  page?: Partial<NotebookPage>,
  subNotebook?: Partial<CourseSubNotebook>,
): PaperSettings {
  const base = subNotebook?.defaultPaperSettings || DEFAULT_PAPER_SETTINGS;
  const pageOverride = page?.paperSettings;
  const style = pageOverride?.style || page?.paperStyle || base.style || 'lined';
  const density = pageOverride?.density || base.density || 'standard';
  const tone = pageOverride?.tone || base.tone || 'cream';
  const showMarginAndRings =
    pageOverride?.showMarginAndRings ?? base.showMarginAndRings ?? true;
  return { style, density, tone, showMarginAndRings };
}

export interface PaperPalette {
  bg: string;
  ink: string;
  headingInk: string;
  formulaInk: string;
  mutedText: string;
  ruleColor: string;
  minorRuleColor: string;
  dotColor: string;
  marginColor: string;
  headerBg: string;
  borderColor: string;
  ringMetal: string;
  ringHighlight: string;
  holeBg: string;
  holeBorder: string;
  cornellBg: string;
  cornellBorder: string;
  noteCardBg: string;
  noteCardBorder: string;
  eqBoxBg: string;
  eqBoxBorder: string;
  isDark: boolean;
}

export function getPaperPalette(tone: PaperTone = 'cream'): PaperPalette {
  if (tone === 'night') {
    return {
      bg: '#131D18',
      ink: '#E7EFE9',
      headingInk: '#F0F7F2',
      formulaInk: '#D9F99D',
      mutedText: '#9BB0A5',
      ruleColor: 'rgba(154, 186, 166, 0.24)',
      minorRuleColor: 'rgba(154, 186, 166, 0.11)',
      dotColor: 'rgba(163, 230, 53, 0.30)',
      marginColor: 'rgba(224, 118, 108, 0.40)',
      headerBg: 'rgba(20, 32, 26, 0.94)',
      borderColor: '#2A3B32',
      ringMetal: '#67786F',
      ringHighlight: '#90A399',
      holeBg: '#090F0C',
      holeBorder: '#2C3F35',
      cornellBg: 'rgba(25, 39, 32, 0.65)',
      cornellBorder: 'rgba(154, 186, 166, 0.28)',
      noteCardBg: 'rgba(28, 49, 36, 0.88)',
      noteCardBorder: '#4D7C0F',
      eqBoxBg: 'rgba(24, 46, 33, 0.9)',
      eqBoxBorder: '#84CC16',
      isDark: true,
    };
  }
  if (tone === 'white') {
    return {
      bg: '#FFFFFF',
      ink: '#0F2920',
      headingInk: '#093626',
      formulaInk: '#093626',
      mutedText: '#64748B',
      ruleColor: 'rgba(148, 163, 184, 0.36)',
      minorRuleColor: 'rgba(148, 163, 184, 0.17)',
      dotColor: 'rgba(100, 116, 139, 0.38)',
      marginColor: 'rgba(235, 108, 98, 0.42)',
      headerBg: 'rgba(248, 250, 252, 0.95)',
      borderColor: '#DCE2EA',
      ringMetal: '#94A3B8',
      ringHighlight: '#CBD5E1',
      holeBg: '#E2E8F0',
      holeBorder: '#CBD5E1',
      cornellBg: 'rgba(248, 250, 252, 0.72)',
      cornellBorder: 'rgba(148, 163, 184, 0.42)',
      noteCardBg: 'rgba(241, 249, 232, 0.88)',
      noteCardBorder: '#BAE095',
      eqBoxBg: 'rgba(245, 252, 234, 0.88)',
      eqBoxBorder: '#65A30D',
      isDark: false,
    };
  }
  return {
    bg: '#FBF8F1',
    ink: '#153528',
    headingInk: '#093626',
    formulaInk: '#0D2B20',
    mutedText: '#586A61',
    ruleColor: 'rgba(155, 144, 122, 0.34)',
    minorRuleColor: 'rgba(155, 144, 122, 0.16)',
    dotColor: 'rgba(130, 118, 98, 0.42)',
    marginColor: 'rgba(224, 130, 118, 0.44)',
    headerBg: 'rgba(247, 242, 229, 0.94)',
    borderColor: '#DDD6C7',
    ringMetal: '#969D98',
    ringHighlight: '#C9CFCA',
    holeBg: '#E6E0D3',
    holeBorder: '#CFC6B4',
    cornellBg: 'rgba(244, 238, 224, 0.52)',
    cornellBorder: 'rgba(224, 130, 118, 0.36)',
    noteCardBg: 'rgba(242, 248, 234, 0.88)',
    noteCardBorder: '#C6DDA8',
    eqBoxBg: 'rgba(245, 252, 232, 0.84)',
    eqBoxBorder: '#84CC16',
    isDark: false,
  };
}

/**
 * Generates CSS background gradients whose horizontal line period matches `step = getLineStepPx(density)`
 * so content with paddingTop = step and row height = N * step aligns precisely onto every ruled line.
 */
export function getPaperBackgroundCss(settings: PaperSettings): React.CSSProperties {
  const step = getLineStepPx(settings.density);
  const palette = getPaperPalette(settings.tone);

  const layers: string[] = [];
  const sizes: string[] = [];
  const positions: string[] = [];

  if (settings.style === 'lined' || settings.style === 'cornell') {
    layers.push(
      `repeating-linear-gradient(to bottom, transparent 0px, transparent ${step - 1}px, ${palette.ruleColor} ${step - 1}px, ${palette.ruleColor} ${step}px)`,
    );
    sizes.push(`100% ${step}px`);
    positions.push('0 0');
  } else if (settings.style === 'grid') {
    layers.push(
      `linear-gradient(to right, ${palette.ruleColor} 1px, transparent 1px)`,
      `linear-gradient(to bottom, transparent ${step - 1}px, ${palette.ruleColor} ${step - 1}px, ${palette.ruleColor} ${step}px)`,
    );
    sizes.push(`${step}px ${step}px`, `100% ${step}px`);
    positions.push('0 0', '0 0');
  } else if (settings.style === 'millimeter') {
    const sub = Math.max(6, Number((step / 4).toFixed(2)));
    layers.push(
      `linear-gradient(to right, ${palette.minorRuleColor} 1px, transparent 1px)`,
      `linear-gradient(to bottom, ${palette.minorRuleColor} 1px, transparent 1px)`,
      `linear-gradient(to right, ${palette.ruleColor} 1px, transparent 1px)`,
      `linear-gradient(to bottom, transparent ${step - 1}px, ${palette.ruleColor} ${step - 1}px, ${palette.ruleColor} ${step}px)`,
    );
    sizes.push(`${sub}px ${sub}px`, `${sub}px ${sub}px`, `${step}px ${step}px`, `100% ${step}px`);
    positions.push('0 0', '0 0', '0 0', '0 0');
  } else if (settings.style === 'dotted') {
    const halfStep = Math.round(step / 2);
    layers.push(
      `radial-gradient(circle, ${palette.dotColor} 1.35px, transparent 1.45px)`,
    );
    sizes.push(`${halfStep}px ${step}px`);
    positions.push(`0 ${step - 2}px`);
  }

  return {
    backgroundColor: palette.bg,
    backgroundImage: layers.length > 0 ? layers.join(', ') : 'none',
    backgroundSize: sizes.length > 0 ? sizes.join(', ') : undefined,
    backgroundPosition: positions.length > 0 ? positions.join(', ') : undefined,
    color: palette.ink,
  };
}

export function formatPaperSummaryLabel(
  settings: PaperSettings,
  langOverride?: AppLanguage,
): string {
  const active = langOverride ?? getCurrentLanguage();
  const styles = getPaperStyleOptions(active);
  const densities = getPaperDensityOptions(active);
  const tones = getPaperToneOptions(active);
  const styleLabel =
    styles.find((s) => s.id === settings.style)?.label || (active === 'en' ? 'Lined' : 'שורות');
  const densityLabel =
    densities.find((d) => d.id === settings.density)?.label || (active === 'en' ? 'Standard' : 'רגיל');
  const toneLabel =
    tones.find((t) => t.id === settings.tone)?.label || (active === 'en' ? 'Warm Cream' : 'קרם');
  return `${styleLabel} · ${densityLabel} · ${toneLabel}`;
}
