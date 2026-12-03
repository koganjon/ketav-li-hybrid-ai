import React, { useState } from 'react';
import {
  BookOpen,
  Camera,
  FileText,
  FolderKanban,
  Home,
  PenLine,
  Search,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type { ScreenId } from '../types';
import { useLanguage } from '../i18n/LanguageContext';

interface MobileBottomNavProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  onOpenBoardScanner: () => void;
  onOpenCommandPalette?: () => void;
}

/**
 * Ergonomic thumb-zone Bottom Tab Bar for smartphone viewports (< 768px),
 * plus a 1-tap Tools Bottom Sheet for Document Conversion, Board Scanner,
 * Handwriting Lab, and Global Search (⌘K).
 */
export function MobileBottomNav({
  activeScreen,
  onNavigate,
  onOpenBoardScanner,
  onOpenCommandPalette,
}: MobileBottomNavProps) {
  const { dir, t } = useLanguage();
  const [toolsOpen, setToolsOpen] = useState(false);

  if (activeScreen === 'landing') return null;

  const isCoursesActive = activeScreen === 'courses' || activeScreen === 'course-detail';
  const isToolScreenActive = activeScreen === 'convert' || activeScreen === 'handwriting';

  const items: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    onClick: () => void;
    accent?: boolean;
  }> = [
    {
      id: 'home',
      label: t('בית', 'Home'),
      icon: <Home className="w-5 h-5" />,
      active: activeScreen === 'home',
      onClick: () => {
        setToolsOpen(false);
        onNavigate('home');
      },
    },
    {
      id: 'courses',
      label: t('קורסים', 'Courses'),
      icon: <FolderKanban className="w-5 h-5" />,
      active: isCoursesActive,
      onClick: () => {
        setToolsOpen(false);
        onNavigate('courses');
      },
    },
    {
      id: 'notebook',
      label: t('מחברת', 'Notebook'),
      icon: <BookOpen className="w-5 h-5" />,
      active: activeScreen === 'notebook',
      onClick: () => {
        setToolsOpen(false);
        onNavigate('notebook');
      },
    },
    {
      id: 'practice',
      label: t('תרגול', 'Review'),
      icon: <Target className="w-5 h-5" />,
      active: activeScreen === 'practice',
      onClick: () => {
        setToolsOpen(false);
        onNavigate('practice');
      },
    },
    {
      id: 'tools',
      label: t('כלים +', 'Tools +'),
      icon: toolsOpen ? <X className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />,
      active: toolsOpen || isToolScreenActive,
      accent: true,
      onClick: () => setToolsOpen((v) => !v),
    },
  ];

  const toolActions = [
    {
      id: 'convert',
      title: t('המר מסמך לכתב ידך', 'Convert Document'),
      subtitle: t('PDF, Word או צילום דפים', 'PDF, DOCX or photos'),
      icon: <FileText className="w-5 h-5" />,
      active: activeScreen === 'convert',
      onClick: () => {
        setToolsOpen(false);
        onNavigate('convert');
      },
    },
    {
      id: 'scan',
      title: t('סרוק לוח / תמונה', 'Scan Board / Photo'),
      subtitle: t('צילום מיידי למחברת', 'Capture straight to notebook'),
      icon: <Camera className="w-5 h-5" />,
      active: false,
      onClick: () => {
        setToolsOpen(false);
        onOpenBoardScanner();
      },
    },
    {
      id: 'handwriting',
      title: t('מעבדת כתב היד', 'Handwriting Lab'),
      subtitle: t('אימון וכיול כתב יד אישי', 'Train personal handwriting DNA'),
      icon: <PenLine className="w-5 h-5" />,
      active: activeScreen === 'handwriting',
      onClick: () => {
        setToolsOpen(false);
        onNavigate('handwriting');
      },
    },
    ...(onOpenCommandPalette
      ? [
          {
            id: 'search',
            title: t('חיפוש מהיר בכל המחברות', 'Quick Global Search'),
            subtitle: t('נוסחאות, כתב יד ופקודות', 'Formulas, handwriting & actions'),
            icon: <Search className="w-5 h-5" />,
            active: false,
            onClick: () => {
              setToolsOpen(false);
              onOpenCommandPalette();
            },
          },
        ]
      : []),
  ];

  return (
    <>
      {toolsOpen && (
        <div
          dir={dir}
          onClick={() => setToolsOpen(false)}
          className="md:hidden fixed inset-0 z-40 bg-[#071E15]/50 backdrop-blur-[2px] flex items-end no-print"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-[#FAF8F2] dark:bg-[#0E1C17] border-t border-[#DFD8CA] dark:border-[#233B32] shadow-2xl px-4 pt-3 pb-20 space-y-3"
          >
            <div className="w-10 h-1 rounded-full bg-[#D1C9BA] dark:bg-[#2A453B] mx-auto" />
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-[#093626] dark:text-[#F0F7F3]">
                {t('כלים חכמים', 'Smart Tools')}
              </span>
              <button
                type="button"
                onClick={() => setToolsOpen(false)}
                className="p-1 rounded-lg text-[#5C6F65] dark:text-[#90A89C] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t('סגור תפריט כלים', 'Close tools menu')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {toolActions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={action.onClick}
                  className={`flex flex-col items-start gap-2 p-3.5 rounded-2xl border text-start transition-colors cursor-pointer ${
                    action.active
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5]'
                      : 'bg-white dark:bg-[#14251F] border-[#DFD8CA] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE] active:scale-[0.98]'
                  }`}
                >
                  <span className="w-9 h-9 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] flex items-center justify-center">
                    {action.icon}
                  </span>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-bold leading-snug">{action.title}</div>
                    <div className="text-[10.5px] text-[#586A61] dark:text-[#9AB1A6] leading-tight">
                      {action.subtitle}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav
        dir={dir}
        aria-label={t('ניווט מהיר במובייל', 'Mobile quick navigation')}
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#FAF8F2]/95 dark:bg-[#0E1C17]/95 backdrop-blur-md border-t border-[#DFD8CA] dark:border-[#233B32] shadow-[0_-4px_20px_rgba(9,54,38,0.08)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.45)] no-print"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-5 items-center h-15 px-1">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
                item.accent
                  ? 'text-[#093626] dark:text-[#A3E635] font-bold'
                  : item.active
                    ? 'text-[#093626] dark:text-[#F0F7F3] font-bold'
                    : 'text-[#5C6F65] dark:text-[#90A89C] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
              }`}
            >
              <span
                className={`w-9 h-7 rounded-xl flex items-center justify-center transition-colors ${
                  item.accent
                    ? 'bg-[#A3E635] text-[#093626] shadow-xs'
                    : item.active
                      ? 'bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626]'
                      : ''
                }`}
              >
                {item.icon}
              </span>
              <span className="text-[10px] leading-none whitespace-nowrap">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
