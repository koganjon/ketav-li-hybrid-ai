import React, { useEffect } from 'react';
import {
  BookOpen,
  FileUp,
  Hand,
  HelpCircle,
  Keyboard,
  Lasso,
  PenLine,
  PenTool,
  Sparkles,
  X,
} from 'lucide-react';
import type { ScreenId } from '../types';
import { InkCompanionAvatar } from './InkCompanionAvatar';
import { useLanguage } from '../i18n/LanguageContext';

interface QuickGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate?: (screen: ScreenId) => void;
}

export function QuickGuideModal({ isOpen, onClose, onNavigate }: QuickGuideModalProps) {
  const { dir, t } = useLanguage();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const keyboardShortcuts: Array<{ keys: string; label: string }> = [
    { keys: 'P', label: t('כלי עט כתיבה', 'Pen Tool') },
    { keys: 'H', label: t('מרקר הדגשה', 'Highlighter') },
    { keys: 'E', label: t('מחק', 'Eraser') },
    { keys: 'L', label: t('לאסו לבחירה ושליחה ל-Ink', 'Lasso Selection to Ask Ink') },
    { keys: 'T', label: t('הוספת טקסט בכתב ידך האישי', 'Type in Your Handwriting') },
    { keys: 'I', label: t('פתיחה / סגירה של הסוכן Ink', 'Toggle Ink Companion') },
    { keys: 'F', label: t('מצב מיקוד (מסך מלא)', 'Focus Mode (Fullscreen)') },
    { keys: 'Ctrl + Z', label: t('ביטול פעולה אחרונה', 'Undo Last Action') },
    { keys: 'Ctrl + Y', label: t('ביצוע חוזר (Redo)', 'Redo') },
    { keys: '?', label: t('פתיחת חלון קיצורים ומדריך זה', 'Open This Shortcuts & Guide Modal') },
  ];

  const jumpTo = (screen: ScreenId) => {
    onClose();
    onNavigate?.(screen);
  };

  return (
    <div
      dir={dir}
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-[#0B2A1E]/45 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-[26px] bg-[#FAF7F0] border border-[#DFD8CA] shadow-[0_24px_60px_rgba(9,54,38,0.22)] text-start"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#FAF7F0]/95 backdrop-blur-xs px-6 py-4 border-b border-[#E5DEC9] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <InkCompanionAvatar state="idle" size="sm" />
            <div>
              <h2 id="quick-guide-title" className="text-lg font-extrabold text-[#0B2A1E]">
                {t('התחלה מהירה, עט חכם וקיצורי דרך', 'Quick Start, Smart Stylus & Shortcuts')}
              </h2>
              <p className="text-xs text-[#586A61]">
                {t(
                  'כל מה שצריך לדעת ב-30 שניות כדי לכתוב, לסרוק וללמוד מהר בכתב-לי',
                  'Everything you need in 30 seconds to write, scan, and study faster in Ketav-Li',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('סגור מדריך מהיר', 'Close quick guide')}
            className="p-2 rounded-xl text-[#4B5E55] hover:bg-[#EFECE3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* 3-Step Interactive Workflow */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#093626]">
              <Sparkles className="w-3.5 h-3.5 text-[#65A30D]" />
              <span>
                {t('3 צעדים להתחלה חלקה (לחצו למעבר ישיר)', '3 Smooth Steps to Start (Click to jump)')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => jumpTo('handwriting')}
                className="p-3.5 rounded-2xl bg-white hover:bg-[#F3F8EC] border border-[#DFD8CA] hover:border-[#84CC16] transition-all text-start space-y-1.5 cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-[#E9F2DD] text-[#093626] flex items-center justify-center">
                    <PenLine className="w-4 h-4" />
                  </span>
                  <span className="font-mono-num text-[11px] font-bold text-[#65A30D]">01</span>
                </div>
                <div className="text-sm font-bold text-[#0B2A1E] group-hover:text-[#093626]">
                  {t('למדו את כתב היד', 'Train Your Handwriting')}
                </div>
                <p className="text-[11px] text-[#586A61] leading-relaxed">
                  {t(
                    'כתבו 3 שורות קצרות או העלו דף סרוק בסטודיו כתב היד.',
                    'Write 3 quick lines or scan a sheet inside Handwriting Studio.',
                  )}
                </p>
              </button>

              <button
                type="button"
                onClick={() => jumpTo('convert')}
                className="p-3.5 rounded-2xl bg-white hover:bg-[#F3F8EC] border border-[#DFD8CA] hover:border-[#84CC16] transition-all text-start space-y-1.5 cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-[#E9F2DD] text-[#093626] flex items-center justify-center">
                    <FileUp className="w-4 h-4" />
                  </span>
                  <span className="font-mono-num text-[11px] font-bold text-[#65A30D]">02</span>
                </div>
                <div className="text-sm font-bold text-[#0B2A1E] group-hover:text-[#093626]">
                  {t('המירו סיכום או PDF', 'Convert Lecture or PDF')}
                </div>
                <p className="text-[11px] text-[#586A61] leading-relaxed">
                  {t(
                    'העלו מצגת או דף, שמרו על נוסחאות ושרטוטים, והכניסו למחברת.',
                    'Upload slides or PDFs, keep equations & diagrams, and insert into your notebook.',
                  )}
                </p>
              </button>

              <button
                type="button"
                onClick={() => jumpTo('notebook')}
                className="p-3.5 rounded-2xl bg-white hover:bg-[#F3F8EC] border border-[#DFD8CA] hover:border-[#84CC16] transition-all text-start space-y-1.5 cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-[#E9F2DD] text-[#093626] flex items-center justify-center">
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <span className="font-mono-num text-[11px] font-bold text-[#65A30D]">03</span>
                </div>
                <div className="text-sm font-bold text-[#0B2A1E] group-hover:text-[#093626]">
                  {t('כתבו והתייעצו עם Ink', 'Write & Ask Ink')}
                </div>
                <p className="text-[11px] text-[#586A61] leading-relaxed">
                  {t(
                    'הקיפו נוסחה בלאסו (הסבר · בדוק · שרטט) והוסיפו בכתב ידכם בבטחה.',
                    'Lasso any equation (Explain · Check · Diagram) and insert cleanly in your handwriting.',
                  )}
                </p>
              </button>
            </div>
          </section>

          {/* Smart Stylus & Lasso Cards */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B2A1E]">
                <PenTool className="w-4 h-4 text-[#093626]" />
                <span>{t('מצב עט חכם (iPad / Galaxy Tab)', 'Smart Stylus Mode (iPad / Galaxy Tab)')}</span>
              </div>
              <ul className="space-y-1.5 text-xs text-[#4B5E55] leading-relaxed">
                <li className="flex items-start gap-2">
                  <Hand className="w-3.5 h-3.5 text-[#65A30D] shrink-0 mt-0.5" />
                  <span>
                    {t('כשמצב ', 'When ')}
                    <strong>{t('עט חכם', 'Smart Stylus')}</strong>
                    {t(
                      ' פעיל, האצבע גוללת את הדף בטבעיות והעט (Apple Pencil / S Pen) בלבד כותב ללא נגיעות כף יד.',
                      ' is active, fingers scroll naturally and only your stylus (Apple Pencil / S Pen) writes without palm interference.',
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <HelpCircle className="w-3.5 h-3.5 text-[#65A30D] shrink-0 mt-0.5" />
                  <span>
                    {t(
                      'צביטה בשתי אצבעות (Pinch) מגדילה ומקטינה את דף המחברת בצורה חלקה.',
                      'Pinch with two fingers to zoom smoothly across your notebook page.',
                    )}
                  </span>
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-[#DFD8CA] space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B2A1E]">
                <Lasso className="w-4 h-4 text-[#093626]" />
                <span>{t('לאסו חכם לסוכן Ink', 'Smart Lasso for Ink Agent')}</span>
              </div>
              <ul className="space-y-1.5 text-xs text-[#4B5E55] leading-relaxed">
                <li>
                  {t('1. בחרו בכלי הלאסו (או הקישו ', '1. Pick Lasso (or press ')}
                  <kbd className="px-1.5 py-0.5 rounded bg-[#F4F1EA] border border-[#DFD8CA] font-mono-num text-[10px]">
                    L
                  </kbd>
                  {t(
                    ') והקיפו משוואה, שרטוט או פסקה.',
                    ') and circle any formula, diagram, or paragraph.',
                  )}
                </li>
                <li>
                  {t('2. בחרו ', '2. Choose ')}
                  <strong>{t('הסבר', 'Explain')}</strong>,{' '}
                  <strong>{t('בדוק', 'Check')}</strong>{' '}
                  {t('או ', 'or ')}
                  <strong>{t('שרטט', 'Diagram')}</strong>
                  {t(
                    ' — Ink ישתמש רק בדף ובמקורות המסומנים, עם ציטוטים ותצוגה מקדימה לפני הוספה לדף.',
                    ' — Ink uses only your selected sources, cites references, and previews before inserting.',
                  )}
                </li>
              </ul>
            </div>
          </section>

          {/* Keyboard Shortcuts Grid */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#093626]">
              <Keyboard className="w-3.5 h-3.5 text-[#65A30D]" />
              <span>{t('קיצורי מקלדת במחברת ובאפליקציה', 'Notebook & App Keyboard Shortcuts')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {keyboardShortcuts.map((sc) => (
                <div
                  key={sc.keys}
                  className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-white border border-[#E5DEC9] text-xs"
                >
                  <span className="text-[#112A20] font-medium">{sc.label}</span>
                  <kbd
                    dir="ltr"
                    className="px-2 py-0.5 rounded-lg bg-[#F4F1EA] border border-[#D8D1C2] font-mono-num text-[11px] font-bold text-[#093626] shrink-0"
                  >
                    {sc.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
