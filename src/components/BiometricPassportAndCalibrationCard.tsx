import React, { useMemo, useRef, useState } from 'react';
import { Activity, Check, Gauge, PenTool, RotateCcw, Sparkles, Wand2 } from 'lucide-react';
import {
  updateStyleAndSpacingTuning,
  type GlyphVariant,
  type HandwritingDNAStore,
  type WritingRegister,
} from '../engine/handwritingDNA';
import {
  areVariantsMorphCompatible,
  computeBiometricPassport,
  morphGlyphVariants,
} from '../engine/handwritingBiomechanics';
import {
  applyExplicitPenCalibration,
  loadPenCalibration,
  resetPenCalibration,
  type PenCalibrationProfile,
} from '../engine/penCalibration';
import { useLanguage } from '../i18n/LanguageContext';

interface BiometricPassportAndCalibrationCardProps {
  dnaStore: HandwritingDNAStore;
  inkColor?: string;
  onUpdateDNA: (next: HandwritingDNAStore) => void;
  onSelectRefineChar?: (char: string) => void;
}

type LabSubTab = 'passport' | 'morph' | 'calibrate';

function renderGlyphSvg(variant: GlyphVariant | null, color = '#0D2B20', size = 46) {
  if (!variant || !variant.strokes?.length) return null;
  const w = Math.max(20, Math.round(size * Math.min(1.45, variant.aspectRatio || 0.72)));
  const h = size;
  return (
    <svg width={w} height={h} viewBox={`-2 -2 ${w + 4} ${h + 4}`} className="overflow-visible">
      {variant.strokes.map((st, sIdx) => {
        if (!st.length) return null;
        if (st.length === 1) {
          return <circle key={sIdx} cx={st[0][0] * w} cy={st[0][1] * h} r={1.7} fill={color} />;
        }
        const d = st
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(pt[0] * w).toFixed(1)} ${(pt[1] * h).toFixed(1)}`)
          .join(' ');
        const avgP =
          st.reduce((acc, pt) => acc + (typeof pt[2] === 'number' ? pt[2] : 0.6), 0) / st.length;
        const sw = Math.max(1.4, Math.min(3.4, 1.4 + avgP * 1.6));
        return (
          <path
            key={sIdx}
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}

export function BiometricPassportAndCalibrationCard({
  dnaStore,
  inkColor = '#1E3A8A',
  onUpdateDNA,
  onSelectRefineChar,
}: BiometricPassportAndCalibrationCardProps) {
  const { t } = useLanguage();
  const [subTab, setSubTab] = useState<LabSubTab>('passport');
  const [calProfile, setCalProfile] = useState<PenCalibrationProfile>(() => loadPenCalibration());
  const [calStep, setCalStep] = useState<0 | 1 | 2 | 3>(0); // 0=light, 1=medium, 2=heavy, 3=done
  const [capturedLevels, setCapturedLevels] = useState<[number, number, number]>([0.22, 0.5, 0.82]);
  const [livePressure, setLivePressure] = useState<number>(0);
  const strokePressuresRef = useRef<number[]>([]);
  const isDownRef = useRef(false);

  const [morphAlpha, setMorphAlpha] = useState<number>(0.5);
  const [selectedMorphChar, setSelectedMorphChar] = useState<string | null>(null);

  const passport = useMemo(
    () => computeBiometricPassport(dnaStore, calProfile),
    [dnaStore, calProfile],
  );

  const activeRegister: WritingRegister = dnaStore.styleDNA.writingRegister || 'natural';
  const morphEnabled = dnaStore.styleDNA.enableShapeMorphing !== false;
  const tailsEnabled = dnaStore.styleDNA.enableMomentumTails !== false;

  // Morphable learned characters (with >= 2 compatible variants)
  const morphableChars = useMemo(() => {
    const out: Array<{ char: string; vA: GlyphVariant; vB: GlyphVariant }> = [];
    for (const g of Object.values(dnaStore.glyphs)) {
      if (!g.isUserLearned || g.variants.length < 2) continue;
      const vA = g.variants[0];
      const vB = g.variants.slice(1).find((v) => areVariantsMorphCompatible(vA, v));
      if (vB) {
        out.push({ char: g.char, vA, vB });
      }
    }
    return out.slice(0, 12);
  }, [dnaStore.glyphs]);

  const activeMorphEntry = useMemo(() => {
    if (morphableChars.length === 0) return null;
    if (selectedMorphChar) {
      const found = morphableChars.find((m) => m.char === selectedMorphChar);
      if (found) return found;
    }
    return morphableChars[0];
  }, [morphableChars, selectedMorphChar]);

  const liveMorphedVariant = useMemo(() => {
    if (!activeMorphEntry) return null;
    return morphGlyphVariants(activeMorphEntry.vA, activeMorphEntry.vB, morphAlpha);
  }, [activeMorphEntry, morphAlpha]);

  const handleSetRegister = (reg: WritingRegister) => {
    onUpdateDNA(updateStyleAndSpacingTuning(dnaStore, { writingRegister: reg }));
  };

  const handleToggleMorph = () => {
    onUpdateDNA(
      updateStyleAndSpacingTuning(dnaStore, { enableShapeMorphing: !morphEnabled }),
    );
  };

  const handleToggleTails = () => {
    onUpdateDNA(
      updateStyleAndSpacingTuning(dnaStore, { enableMomentumTails: !tailsEnabled }),
    );
  };

  // Raw stylus pressure capture pad for explicit 3-stroke calibration
  const handleCalPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (calStep >= 3) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDownRef.current = true;
    const p = e.pressure > 0 ? e.pressure : e.pointerType === 'mouse' ? 0.5 : 0.45;
    strokePressuresRef.current = [p];
    setLivePressure(p);
  };

  const handleCalPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDownRef.current || calStep >= 3) return;
    const p = e.pressure > 0 ? e.pressure : 0.5;
    strokePressuresRef.current.push(p);
    setLivePressure(p);
  };

  const handleCalPointerUp = () => {
    if (!isDownRef.current || calStep >= 3) return;
    isDownRef.current = false;
    const samples = strokePressuresRef.current;
    if (samples.length === 0) return;
    const sorted = [...samples].sort((a, b) => a - b);
    const medianP = sorted[Math.floor(sorted.length * 0.6)] ?? sorted[0];

    const nextLevels: [number, number, number] = [
      capturedLevels[0],
      capturedLevels[1],
      capturedLevels[2],
    ];
    const activeIdx: 0 | 1 | 2 = calStep === 0 ? 0 : calStep === 1 ? 1 : 2;
    nextLevels[activeIdx] = Number(medianP.toFixed(3));
    setCapturedLevels(nextLevels);
    setLivePressure(0);

    if (activeIdx === 2) {
      const updated = applyExplicitPenCalibration(nextLevels[0], nextLevels[1], nextLevels[2]);
      setCalProfile(updated);
      setCalStep(3);
    } else {
      setCalStep((activeIdx + 1) as 0 | 1 | 2);
    }
  };

  const deviceLabel =
    passport.pressureCalibration.deviceKey === 'ipad-apple-pencil'
      ? 'Apple Pencil · iPad'
      : passport.pressureCalibration.deviceKey === 'galaxy-s-pen'
        ? 'Samsung S Pen'
        : t('עט דיגיטלי / מגע', 'Stylus / Pointer');

  return (
    <div className="bg-[#FAF7F0] dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
      {/* Top Header + Dual-Register Pace Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">
            <Activity className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
            <span>{t('מנוע ביומכני חי ומצבי כתיבה', 'Living Biomechanics & Writing Modes')}</span>
          </div>
          <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
            {t(
              'בחרו סגנון כתיבה, סיירו במורפינג האותיות שלכם וכיילו את לחץ העט למכשיר.',
              'Switch writing register, explore continuous shape morphing, and calibrate stylus pressure.',
            )}
          </p>
        </div>

        {/* Register Mode Selector (Natural / Neat Exam / Fast Lecture) */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] text-xs">
          {(
            [
              { id: 'natural', label: t('טבעי וזורם', 'Natural') },
              { id: 'neat', label: t('מבחן מסודר', 'Neat Exam') },
              { id: 'fast', label: t('הרצאה מהירה', 'Fast Lecture') },
            ] as Array<{ id: WritingRegister; label: string }>
          ).map((opt) => {
            const active = activeRegister === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSetRegister(opt.id)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                    : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Living Synthesis Feature Toggles */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <button
          type="button"
          onClick={handleToggleMorph}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
            morphEnabled
              ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#A3E635]'
              : 'bg-white dark:bg-[#152721] border-[#DFD8CA] dark:border-[#243D33] text-[#586A61] dark:text-[#9AB1A6]'
          }`}
        >
          <Wand2 className="w-3 h-3" />
          <span>{t('מורפינג צורה רציף (אפס שכפול)', 'Continuous Shape Morphing')}</span>
          {morphEnabled && <Check className="w-3 h-3 stroke-[2.8]" />}
        </button>

        <button
          type="button"
          onClick={handleToggleTails}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
            tailsEnabled
              ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#A3E635]'
              : 'bg-white dark:bg-[#152721] border-[#DFD8CA] dark:border-[#243D33] text-[#586A61] dark:text-[#9AB1A6]'
          }`}
        >
          <Sparkles className="w-3 h-3" />
          <span>{t('אריגת זנבות כניסה/יציאה', 'Momentum Entry/Exit Tails')}</span>
          {tailsEnabled && <Check className="w-3 h-3 stroke-[2.8]" />}
        </button>
      </div>

      {/* 3 Sub-Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#EFECE3] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] text-xs">
        <button
          type="button"
          onClick={() => setSubTab('passport')}
          className={`py-1.5 px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'passport'
              ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] shadow-2xs'
              : 'text-[#586A61] dark:text-[#9AB1A6]'
          }`}
        >
          <Gauge className="w-3.5 h-3.5" />
          <span className="truncate">{t('תאום ביומטרי ורנטגן', 'Biometric X-Ray')}</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('morph')}
          className={`py-1.5 px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'morph'
              ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] shadow-2xs'
              : 'text-[#586A61] dark:text-[#9AB1A6]'
          }`}
        >
          <Wand2 className="w-3.5 h-3.5" />
          <span className="truncate">{t('סייר מרחב הצורה', 'Shape Morphing')}</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('calibrate')}
          className={`py-1.5 px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            subTab === 'calibrate'
              ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] shadow-2xs'
              : 'text-[#586A61] dark:text-[#9AB1A6]'
          }`}
        >
          <PenTool className="w-3.5 h-3.5" />
          <span className="truncate">{t('כיול לחץ עט', 'Stylus Calibration')}</span>
        </button>
      </div>

      {/* TAB 1: BIOMETRIC PASSPORT & SPOT-THE-TELL X-RAY */}
      {subTab === 'passport' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] p-2.5">
              <div className="text-[10px] text-[#586A61] dark:text-[#9AB1A6]">
                {t('דיוק חיזוי מול דיו', 'Prediction vs Ink')}
              </div>
              <div className="text-base font-mono-num font-extrabold text-[#093626] dark:text-[#A3E635]">
                {passport.predictionFidelityPct !== null ? `${passport.predictionFidelityPct}%` : `${dnaStore.fidelityScore}%`}
              </div>
              <div className="text-[10px] text-[#7A8A81]">
                {passport.predictionSamplesCount > 0
                  ? t(`${passport.predictionSamplesCount} השוואות אמת`, `${passport.predictionSamplesCount} live checks`)
                  : t('עקביות מודל', 'Model consistency')}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] p-2.5">
              <div className="text-[10px] text-[#586A61] dark:text-[#9AB1A6]">
                {t('הטעיה במבחן עיוור', 'Blind-Test Fool Rate')}
              </div>
              <div className="text-base font-mono-num font-extrabold text-[#093626] dark:text-[#A3E635]">
                {passport.blindTestFoolRatePct !== null ? `${passport.blindTestFoolRatePct}%` : '—'}
              </div>
              <div className="text-[10px] text-[#7A8A81]">
                {passport.blindTestTrialsCount > 0
                  ? t(`${passport.blindTestTrialsCount} ניסויי עין`, `${passport.blindTestTrialsCount} eye trials`)
                  : t('נסו למעלה במבחן העיוור', 'Run blind test above')}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] p-2.5">
              <div className="text-[10px] text-[#586A61] dark:text-[#9AB1A6]">
                {t('מהירות וזווית עט', 'Pen Velocity & Tilt')}
              </div>
              <div className="text-base font-mono-num font-extrabold text-[#093626] dark:text-[#F0F7F3]">
                {passport.avgSpeedPxPerMs !== null ? `${passport.avgSpeedPxPerMs} px/ms` : t('ממתין לעט', 'Awaiting pen')}
              </div>
              <div className="text-[10px] text-[#7A8A81]">
                {passport.avgTiltDeg !== null
                  ? t(`הטיית עט ממוצעת ${passport.avgTiltDeg}°`, `Avg stylus tilt ${passport.avgTiltDeg}°`)
                  : t(`נטייה אופטית ${dnaStore.styleDNA.slantDeg}°`, `Optical slant ${dnaStore.styleDNA.slantDeg}°`)}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] p-2.5">
              <div className="text-[10px] text-[#586A61] dark:text-[#9AB1A6]">
                {t('אותיות במורפינג חי', 'Morph-Ready Letters')}
              </div>
              <div className="text-base font-mono-num font-extrabold text-[#093626] dark:text-[#A3E635]">
                {passport.morphReadyGlyphCount}
              </div>
              <div className="text-[10px] text-[#7A8A81]">
                {t('עם 2+ וריאנטים תואמים', 'With 2+ compatible shapes')}
              </div>
            </div>
          </div>

          {passport.telltaleChars.length > 0 && (
            <div className="rounded-xl bg-white/85 dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] p-3 space-y-2">
              <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('רנטגן הסגרות — לחצו על אות לחידוד מהיר:', 'Spot-the-Tell X-Ray — tap a character to refine:')}
              </div>
              <div className="flex flex-wrap gap-2">
                {passport.telltaleChars.map((diag) => (
                  <button
                    key={diag.char}
                    type="button"
                    onClick={() => onSelectRefineChar?.(diag.char)}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#FAF7F0] dark:bg-[#0D1A15] hover:border-[#84CC16] border border-[#DFD8CA] dark:border-[#243D33] text-xs cursor-pointer transition-colors"
                  >
                    <span className="w-6 h-6 rounded-lg bg-[#FEF3C7] text-[#92400E] font-extrabold flex items-center justify-center">
                      {diag.char}
                    </span>
                    <span className="text-[11px] text-[#4B5E55] dark:text-[#B4C8BE]">
                      {t(diag.reasonHe, diag.reasonEn)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTERACTIVE SHAPE-SPACE MORPH EXPLORER */}
      {subTab === 'morph' && (
        <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] p-3.5 space-y-3">
          {activeMorphEntry ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t(
                    'גררו למיזוג גיאודזי חי בין 2 צורות שכתבתם:',
                    'Drag to blend smoothly between 2 real shapes you wrote:',
                  )}
                </span>
                <div className="flex flex-wrap gap-1">
                  {morphableChars.map((item) => (
                    <button
                      key={item.char}
                      type="button"
                      onClick={() => setSelectedMorphChar(item.char)}
                      className={`w-7 h-7 rounded-lg text-xs font-extrabold cursor-pointer border ${
                        activeMorphEntry.char === item.char
                          ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-transparent'
                          : 'bg-[#FAF7F0] dark:bg-[#0D1A15] text-[#0B2A1E] dark:text-[#EAF3EE] border-[#DFD8CA] dark:border-[#243D33]'
                      }`}
                    >
                      {item.char}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 items-center">
                <div className="rounded-xl bg-[#FBF8F1] border border-[#E2DDD0] p-2.5 flex flex-col items-center gap-1">
                  <span className="text-[10px] font-semibold text-[#586A61]">{t('וריאנט א׳ (0%)', 'Variant A (0%)')}</span>
                  <div className="h-12 flex items-center justify-center">
                    {renderGlyphSvg(activeMorphEntry.vA, '#475569', 40)}
                  </div>
                </div>

                <div className="rounded-xl bg-[#EFF5E7] border-2 border-[#84CC16] p-2.5 flex flex-col items-center gap-1 shadow-2xs">
                  <span className="text-[10px] font-extrabold text-[#093626]">
                    {t(`צורת ביניים חיה (${Math.round(morphAlpha * 100)}%)`, `Live Morph (${Math.round(morphAlpha * 100)}%)`)}
                  </span>
                  <div className="h-12 flex items-center justify-center">
                    {renderGlyphSvg(liveMorphedVariant, inkColor, 44)}
                  </div>
                </div>

                <div className="rounded-xl bg-[#FBF8F1] border border-[#E2DDD0] p-2.5 flex flex-col items-center gap-1">
                  <span className="text-[10px] font-semibold text-[#586A61]">{t('וריאנט ב׳ (100%)', 'Variant B (100%)')}</span>
                  <div className="h-12 flex items-center justify-center">
                    {renderGlyphSvg(activeMorphEntry.vB, '#475569', 40)}
                  </div>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={morphAlpha}
                onChange={(e) => setMorphAlpha(Number(e.target.value))}
                className="ketav-slider w-full"
              />
            </>
          ) : (
            <div className="text-center py-3 space-y-1">
              <p className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t(
                  'כתבו לפחות 2 דוגמאות של אותה אות כדי לפתוח את סייר מרחב הצורה החי!',
                  'Write at least 2 samples of the same letter to unlock the Live Shape-Space Explorer!',
                )}
              </p>
              <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                {t(
                  'ברגע שלאות יש שני וריאנטים, המנוע ממזג ביניהם אוטומטית כך שאף אות בדף לא נראית משוכפלת.',
                  'Once a character has 2 variants, Ketav-Li blends them continuously so no two letters on a page look cloned.',
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: 3-STROKE EXPLICIT STYLUS PRESSURE CALIBRATION */}
      {subTab === 'calibrate' && (
        <div className="rounded-xl bg-white dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-bold text-[11px]">
                {deviceLabel}
              </span>
              <span className="font-mono-num text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                p10: {passport.pressureCalibration.p10.toFixed(2)} · p50:{' '}
                {passport.pressureCalibration.p50.toFixed(2)} · p90:{' '}
                {passport.pressureCalibration.p90.toFixed(2)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                const fresh = resetPenCalibration();
                setCalProfile(fresh);
                setCalStep(0);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('אפס כיול מכשיר', 'Reset Calibration')}</span>
            </button>
          </div>

          {calStep < 3 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                <span>
                  {calStep === 0
                    ? t('משיכה 1/3: העבירו קו בלחץ עדין מאוד עם העט', 'Stroke 1/3: Draw a very LIGHT stroke with your stylus')
                    : calStep === 1
                      ? t('משיכה 2/3: העבירו קו בלחץ כתיבה רגיל ונוח', 'Stroke 2/3: Draw a NORMAL everyday writing stroke')
                      : t('משיכה 3/3: העבירו קו בלחץ חזק להדגשה', 'Stroke 3/3: Draw a FIRM / HEAVY emphasis stroke')}
                </span>
                {livePressure > 0 && (
                  <span className="font-mono-num text-[#65A30D] dark:text-[#A3E635]">
                    {(livePressure * 100).toFixed(0)}%
                  </span>
                )}
              </div>

              <div
                onPointerDown={handleCalPointerDown}
                onPointerMove={handleCalPointerMove}
                onPointerUp={handleCalPointerUp}
                onPointerCancel={handleCalPointerUp}
                style={{ touchAction: 'none' }}
                className="relative h-16 rounded-xl bg-[#FBF8F1] border-2 border-dashed border-[#84CC16] flex items-center justify-center select-none cursor-crosshair overflow-hidden"
              >
                <div
                  className="absolute inset-y-0 start-0 bg-[#A3E635]/25 transition-all duration-75 pointer-events-none"
                  style={{ width: `${Math.min(100, Math.round(livePressure * 100))}%` }}
                />
                <span className="relative z-10 text-xs font-semibold text-[#364A40]">
                  {t('העבירו כאן קו אחד עם העט', 'Draw a single stroke across this pad')}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#EFF5E7] dark:bg-[#193529] border border-[#84CC16] px-3 py-2 text-xs text-[#093626] dark:text-[#ECFDF5]">
              <span className="font-bold">
                {t(
                  'כיול הלחץ למכשיר זה נשמר! הכתב ייראה אחיד בין iPad ל-Galaxy.',
                  'Device pressure curve calibrated! Your ink weight now stays consistent across iPad & Galaxy.',
                )}
              </span>
              <button
                type="button"
                onClick={() => setCalStep(0)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#11201B] text-[11px] font-bold cursor-pointer"
              >
                {t('כייל שוב', 'Recalibrate')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
