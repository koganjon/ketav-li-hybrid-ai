import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Camera,
  Clock,
  FileText,
  GraduationCap,
  KeyRound,
  Moon,
  PenLine,
  PenTool,
  Plus,
  Search,
  Sigma,
  Sparkles,
  Sun,
  Target,
  X,
} from 'lucide-react';
import type { CourseNotebook, ScreenId } from '../types';
import {
  searchAllNotebooks,
  type GlobalSearchHit,
  type SearchFilterCategory,
} from '../engine/globalSearch';
import {
  extractRecentNotebooks,
  filterCommandQuickActions,
  type CommandQuickAction,
  type CommandQuickActionIcon,
  type RecentNotebookEntry,
} from '../engine/commandPaletteHelpers';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../i18n/ThemeContext';
import { InkCompanionAvatar } from './InkCompanionAvatar';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  courses: CourseNotebook[];
  onJumpToResult: (target: {
    courseId: string;
    notebookId?: string;
    topicId?: string;
    pageIndex?: number;
    kind?: GlobalSearchHit['kind'];
    materialId?: string;
  }) => void;
  onCreateNewCourse?: (title?: string) => void;
  onNavigate?: (screen: ScreenId) => void;
  onOpenBoardScanner?: () => void;
  onOpenExamMode?: () => void;
  onOpenModelPicker?: () => void;
  onAskInk?: (query: string) => void;
}

type PaletteItem =
  | {
      kind: 'ask-ink';
      prompt: string;
    }
  | {
      kind: 'action';
      action: CommandQuickAction;
    }
  | {
      kind: 'recent';
      entry: RecentNotebookEntry;
    }
  | {
      kind: 'hit';
      hit: GlobalSearchHit;
    };

function HighlightedSnippet({ text, query }: { text: string; query: string }) {
  const cleanQuery = query.trim();
  if (!cleanQuery || !text) return <>{text}</>;
  const token = cleanQuery.split(/\s+/).find((tok) => tok.length >= 2) || cleanQuery;
  const idx = text.toLowerCase().indexOf(token.toLowerCase());
  if (idx === -1) return <>{text}</>;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + token.length);
  const after = text.slice(idx + token.length);
  return (
    <>
      {before}
      <mark className="bg-[#D9F99D] dark:bg-[#365314] text-[#093626] dark:text-[#ECFCCB] rounded px-0.5 font-semibold">
        {match}
      </mark>
      {after}
    </>
  );
}

function renderActionIcon(icon: CommandQuickActionIcon, isDark: boolean) {
  switch (icon) {
    case 'convert':
      return <FileText className="w-3.5 h-3.5" />;
    case 'handwriting':
      return <PenLine className="w-3.5 h-3.5" />;
    case 'exam':
      return <Award className="w-3.5 h-3.5" />;
    case 'scan':
      return <Camera className="w-3.5 h-3.5" />;
    case 'practice':
      return <Target className="w-3.5 h-3.5" />;
    case 'theme':
      return isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />;
    case 'create-course':
    default:
      return <Plus className="w-3.5 h-3.5" />;
  }
}

export function CommandPalette({
  isOpen,
  onClose,
  courses,
  onJumpToResult,
  onCreateNewCourse,
  onNavigate,
  onOpenBoardScanner,
  onOpenExamMode,
  onOpenModelPicker,
  onAskInk,
}: CommandPaletteProps) {
  const { dir, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchFilterCategory>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setCategory('all');
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const filterOptions: Array<{ id: SearchFilterCategory; label: string }> = useMemo(
    () => [
      { id: 'all', label: t('הכל', 'All') },
      { id: 'handwriting', label: t('כתב יד', 'Handwriting') },
      { id: 'formula', label: t('נוסחאות', 'Formulas') },
      { id: 'pdf', label: 'PDF' },
      { id: 'notes', label: t('דפים ומחברות', 'Pages & Notebooks') },
    ],
    [t],
  );

  const quickActions = useMemo<CommandQuickAction[]>(() => {
    const list: CommandQuickAction[] = [];
    if (onOpenModelPicker) {
      list.push({
        id: 'action-connect-ai',
        title: t('חבר מודל AI ל-Ink (Gemini / Groq חינמי)', 'Connect AI Engine to Ink (Free Gemini / Groq)'),
        subtitle: t('הדבקת מפתח חכמה בלחיצה אחת או חיבור Ollama מקומי', '1-click Magic Key Paste or local Ollama'),
        keywords: ['ai', 'gemini', 'groq', 'claude', 'openai', 'ollama', 'key', 'מודל', 'מפתח', 'חבר', 'גמיני'],
        icon: 'exam',
      });
    }
    if (onNavigate) {
      list.push(
        {
          id: 'action-convert',
          title: t('המר מסמך לכתב ידך', 'Convert Document to Handwriting'),
          subtitle: t('PDF, Word או צילומי דפים ישירות לכתב היד האישי', 'PDF, DOCX, or photos into your handwriting'),
          keywords: ['convert', 'pdf', 'docx', 'המרה', 'המר', 'מסמך', 'קובץ', 'וורד'],
          icon: 'convert',
        },
        {
          id: 'action-handwriting',
          title: t('מעבדת כתב היד האישי', 'Personal Handwriting Lab'),
          subtitle: t('אימון אותיות, סריקת דף וכיול DNA של כתב היד', 'Train letters, scan pages & calibrate handwriting DNA'),
          keywords: ['handwriting', 'lab', 'dna', 'כתב יד', 'מעבדה', 'אימון', 'אותיות'],
          icon: 'handwriting',
        },
        {
          id: 'action-practice',
          title: t('תרגול ממוקד עם המאמן', 'Focused Practice Coach'),
          subtitle: t('תרגול אדפטיבי על מושגים חלשים ופתרון בכתב יד', 'Adaptive practice on weak concepts in handwriting'),
          keywords: ['practice', 'coach', 'quiz', 'תרגול', 'מאמן', 'שאלות'],
          icon: 'practice',
        },
      );
    }
    if (onOpenExamMode) {
      list.push({
        id: 'action-exam',
        title: t('מצב מבחן — דף נוסחאות וכרטיסיות', 'Exam Mode — Formula Sheet & Flashcards'),
        subtitle: t('סימולציית בחינה, כרטיסיות חזרה ודף נוסחאות לקורס הפעיל', 'Mock exam, flashcards & formula sheet for active course'),
        keywords: ['exam', 'flashcards', 'formula', 'מבחן', 'בוחן', 'כרטיסיות', 'נוסחאות'],
        icon: 'exam',
      });
    }
    if (onOpenBoardScanner) {
      list.push({
        id: 'action-scan',
        title: t('סריקת לוח או דף מהמצלמה', 'Scan Board or Page with Camera'),
        subtitle: t('צילום לוח/דף והכנסה ישירה למחברת או המרה לכתב ידך', 'Capture board/page into notebook or convert to handwriting'),
        keywords: ['scan', 'board', 'camera', 'סרוק', 'סריקה', 'לוח', 'מצלמה'],
        icon: 'scan',
      });
    }
    list.push({
      id: 'action-toggle-theme',
      title: isDark
        ? t('החלף למצב בהיר', 'Switch to Light Mode')
        : t('החלף למצב כהה', 'Switch to Dark Mode'),
      subtitle: t('שינוי ערכת הנושא של כל האפליקציה', 'Toggle application color theme'),
      keywords: ['theme', 'dark', 'light', 'מצב כהה', 'מצב בהיר', 'עיצוב', 'חשוך'],
      icon: 'theme',
    });
    if (onCreateNewCourse) {
      list.push({
        id: 'action-create-course',
        title: query.trim()
          ? t(`+ פתח קורס חדש: "${query.trim()}"`, `+ Create new course: "${query.trim()}"`)
          : t('+ פתח קורס חדש', '+ Create New Course'),
        subtitle: t('יצירה מיידית ומעבר למרחב הקורס', 'Create immediately and open course workspace'),
        keywords: ['course', 'new', 'create', 'קורס', 'חדש', 'פתח'],
        icon: 'create-course',
      });
    }
    return list;
  }, [isDark, onCreateNewCourse, onNavigate, onOpenBoardScanner, onOpenExamMode, onOpenModelPicker, query, t]);

  const recentEntries = useMemo(() => extractRecentNotebooks(courses, 3), [courses]);

  const items = useMemo<PaletteItem[]>(() => {
    const out: PaletteItem[] = [];
    const trimmed = query.trim();

    if (!trimmed && category === 'all') {
      for (const entry of recentEntries) {
        out.push({ kind: 'recent', entry });
      }
      for (const action of quickActions) {
        out.push({ kind: 'action', action });
      }
      return out;
    }

    if (onAskInk && trimmed.length >= 2 && category === 'all') {
      out.push({ kind: 'ask-ink', prompt: trimmed });
    }

    if (category === 'all') {
      const matchedActions = filterCommandQuickActions(quickActions, trimmed);
      for (const action of matchedActions) {
        out.push({ kind: 'action', action });
      }
    }

    const hits = searchAllNotebooks(courses, query, category, 24);
    for (const hit of hits) {
      out.push({ kind: 'hit', hit });
    }

    if (
      onCreateNewCourse &&
      category === 'all' &&
      !out.some((i) => i.kind === 'action' && i.action.id === 'action-create-course')
    ) {
      const createAction = quickActions.find((a) => a.id === 'action-create-course');
      if (createAction) {
        out.push({ kind: 'action', action: createAction });
      }
    }

    return out;
  }, [courses, query, category, quickActions, recentEntries, onCreateNewCourse, onAskInk]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, category]);

  const executeItem = (item: PaletteItem) => {
    if (item.kind === 'ask-ink') {
      onClose();
      onAskInk?.(item.prompt);
      return;
    }

    if (item.kind === 'action') {
      switch (item.action.id) {
        case 'action-connect-ai':
          onOpenModelPicker?.();
          break;
        case 'action-convert':
          onNavigate?.('convert');
          break;
        case 'action-handwriting':
          onNavigate?.('handwriting');
          break;
        case 'action-practice':
          onNavigate?.('practice');
          break;
        case 'action-exam':
          onOpenExamMode?.();
          break;
        case 'action-scan':
          onOpenBoardScanner?.();
          break;
        case 'action-toggle-theme':
          toggleTheme();
          break;
        case 'action-create-course':
          onCreateNewCourse?.(query.trim() || undefined);
          break;
      }
      onClose();
      return;
    }

    if (item.kind === 'recent') {
      onJumpToResult({
        courseId: item.entry.courseId,
        notebookId: item.entry.notebookId,
        topicId: item.entry.topicId,
        pageIndex: item.entry.pageIndex,
        kind: 'topic',
      });
      onClose();
      return;
    }

    onJumpToResult({
      courseId: item.hit.courseId,
      notebookId: item.hit.notebookId,
      topicId: item.hit.topicId,
      pageIndex: item.hit.pageIndex,
      kind: item.hit.kind,
      materialId: item.hit.materialId,
    });
    onClose();
  };

  if (!isOpen) return null;

  const isEmptyQueryAll = !query.trim() && category === 'all';
  const firstActionIdx = items.findIndex((i) => i.kind === 'action');
  const firstHitIdx = items.findIndex((i) => i.kind === 'hit');

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={t(
        'מרכז פקודות וחיפוש גלובלי בכתב יד, נוסחאות, PDF וכל המחברות',
        'Command center and global search across handwriting, formulas, PDFs, and all notebooks',
      )}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onClose();
        } else if (e.key === 'ArrowDown' && items.length > 0) {
          e.preventDefault();
          setActiveIndex((prev) => (prev + 1) % items.length);
        } else if (e.key === 'ArrowUp' && items.length > 0) {
          e.preventDefault();
          setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
        } else if (e.key === 'Enter' && items[activeIndex]) {
          e.preventDefault();
          executeItem(items[activeIndex]);
        }
      }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#071E15]/60 backdrop-blur-xs flex items-start justify-center pt-[10vh] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-[#FCFBF7] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl overflow-hidden text-start"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#EAE5D9] dark:border-[#20362D] bg-white dark:bg-[#0D1A15]">
          <Search className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              'חפש מחברת, נוסחה, מילה בכתב יד או פעולה (למשל: המרה, מבחן, מצב כהה)...',
              'Search notebook, formula, handwriting, or command (e.g. convert, exam, dark mode)...',
            )}
            className="flex-1 bg-transparent text-sm text-[#112A20] dark:text-[#F0F7F3] placeholder:text-[#7A8A81] dark:placeholder:text-[#6E887C] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[11px] font-semibold text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-white px-1.5 py-0.5 rounded cursor-pointer"
            >
              {t('נקה', 'Clear')}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('סגור חיפוש', 'Close search')}
            className="p-1 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-[#EAE5D9] dark:border-[#20362D] bg-[#F8F6F0] dark:bg-[#0F1D18] overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {filterOptions.map((opt) => {
              const active = category === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategory(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#EAE5D9]/70 dark:hover:bg-[#1A3028]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span className="hidden sm:inline text-[11px] font-mono-num text-[#6B7280] dark:text-[#7E978B] shrink-0">
            {items.length} {t('פריטים', 'items')}
          </span>
        </div>

        {/* Results List */}
        <div className="max-h-[56vh] overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-xs font-semibold text-[#364A40] dark:text-[#C4D6CD]">
                {category === 'handwriting' && !query
                  ? t(
                      'עדיין לא נסרק כתב יד לאינדקס — כתבו במחברת או לחצו "קרא כתב" כדי לחפש בו מיד.',
                      'No indexed handwriting yet — write in a notebook or click "Read Ink" to index it.',
                    )
                  : t(
                      `לא נמצאו תוצאות תואמות עבור "${query}".`,
                      `No matching results for "${query}".`,
                    )}
              </p>
              <p className="text-[11px] text-[#7A8A81] dark:text-[#7E978B]">
                {t(
                  'נסו להחליף קטגוריה או לחפש חלק מנוסחה, כותרת מחברת או פעולה מהירה.',
                  'Try switching category or searching part of a formula, notebook title, or quick command.',
                )}
              </p>
            </div>
          ) : (
            items.map((item, idx) => {
              const isSelected = idx === activeIndex;

              const sectionHeader =
                isEmptyQueryAll && idx === 0 && item.kind === 'recent' ? (
                  <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#6B7280] dark:text-[#7E978B]">
                    {t('מחברות אחרונות', 'Recent Notebooks')}
                  </div>
                ) : idx === firstActionIdx && firstActionIdx !== -1 ? (
                  <div className="px-2.5 pt-2 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#6B7280] dark:text-[#7E978B]">
                    {t('פעולות מהירות', 'Quick Actions')}
                  </div>
                ) : idx === firstHitIdx && firstHitIdx !== -1 && firstActionIdx !== -1 ? (
                  <div className="px-2.5 pt-2 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#6B7280] dark:text-[#7E978B]">
                    {t('תוצאות מהמחברות', 'Notebook Results')}
                  </div>
                ) : null;

              if (item.kind === 'ask-ink') {
                return (
                  <button
                    key="ask-ink-direct"
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors text-start cursor-pointer border ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#ECF7DF] to-[#F4F9EE] dark:from-[#183528] dark:to-[#132920] border-[#84CC16] ring-1 ring-[#84CC16]/50'
                        : 'bg-[#F8FBF4] dark:bg-[#14261F] border-[#D7E6C5] dark:border-[#243D33] hover:bg-[#ECF7DF]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <InkCompanionAvatar state="idle" size="xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#093626] dark:text-[#F0F7F3] truncate flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                          <span>
                            {t(`שאל את Ink: "${item.prompt}"`, `Ask Ink: "${item.prompt}"`)}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#4B5E55] dark:text-[#9AB1A6] truncate">
                          {t(
                            'תשובה חכמה, כתיבה בכתב ידך או הפעלת פעולה ישירות מ-Enter',
                            'Press Enter to ask Ink or run a smart command immediately',
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] shrink-0">
                      Ink AI ✦
                    </span>
                  </button>
                );
              }

              if (item.kind === 'recent') {
                return (
                  <React.Fragment key={`recent-${item.entry.courseId}-${item.entry.topicId}`}>
                    {sectionHeader}
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl transition-colors text-start cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9F2DD] dark:bg-[#1A3429] ring-1 ring-[#84CC16]/60'
                          : 'hover:bg-[#E9F2DD]/65 dark:hover:bg-[#172C24]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[#F1F6EB] dark:bg-[#1A3028] text-[#65A30D] dark:text-[#A3E635]">
                          <Clock className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                            {item.entry.topicTitle}
                          </div>
                          <div className="text-[10.5px] text-[#586A61] dark:text-[#8CA89B] truncate">
                            {item.entry.courseTitle} · {item.entry.folderTitle}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-[#435B4D] dark:text-[#9AB1A6] shrink-0">
                        {t('המשך', 'Resume')}
                      </span>
                    </button>
                  </React.Fragment>
                );
              }

              if (item.kind === 'action') {
                return (
                  <React.Fragment key={item.action.id}>
                    {sectionHeader}
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors text-start cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9F2DD] dark:bg-[#1A3429] ring-1 ring-[#84CC16]/60'
                          : 'hover:bg-[#E9F2DD]/65 dark:hover:bg-[#172C24]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626]">
                          {item.action.id === 'action-connect-ai' ? (
                            <KeyRound className="w-3.5 h-3.5" />
                          ) : (
                            renderActionIcon(item.action.icon, isDark)
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                            <HighlightedSnippet text={item.action.title} query={query} />
                          </div>
                          <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                            {item.action.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-[#435B4D] dark:text-[#A3E635] shrink-0">
                        {t('פעולה', 'Action')}
                      </span>
                    </button>
                  </React.Fragment>
                );
              }

              const { hit } = item;
              const icon =
                hit.kind === 'course' ? (
                  <GraduationCap className="w-3.5 h-3.5" />
                ) : hit.kind === 'formula' ? (
                  <Sigma className="w-3.5 h-3.5" />
                ) : hit.kind === 'handwriting' ? (
                  <PenTool className="w-3.5 h-3.5" />
                ) : hit.kind === 'pdf' || hit.kind === 'material' ? (
                  <FileText className="w-3.5 h-3.5" />
                ) : (
                  <BookOpen className="w-3.5 h-3.5" />
                );

              const kindLabel =
                hit.kind === 'course'
                  ? t('קורס', 'Course')
                  : hit.kind === 'formula'
                    ? t('נוסחה', 'Formula')
                    : hit.kind === 'handwriting'
                      ? t('כתב יד', 'Handwriting')
                      : hit.kind === 'pdf'
                        ? t('דף PDF', 'PDF Page')
                        : hit.kind === 'material'
                          ? t('חומר PDF', 'Material')
                          : hit.kind === 'topic'
                            ? t('מחברת', 'Notebook')
                            : t('דף', 'Page');

              return (
                <React.Fragment key={hit.id}>
                  {sectionHeader}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`w-full flex items-start justify-between gap-3 px-3 py-2.5 rounded-xl transition-colors text-start cursor-pointer ${
                      isSelected
                        ? 'bg-[#E9F2DD] dark:bg-[#1A3429] ring-1 ring-[#84CC16]/60'
                        : 'hover:bg-[#E9F2DD]/65 dark:hover:bg-[#172C24]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          hit.kind === 'formula'
                            ? 'bg-[#FEF3C7] dark:bg-amber-950/60 text-[#92400E] dark:text-amber-300'
                            : hit.kind === 'handwriting'
                              ? 'bg-[#ECFCCB] dark:bg-[#234427] text-[#365314] dark:text-[#BEF264]'
                              : hit.kind === 'pdf' || hit.kind === 'material'
                                ? 'bg-[#E0F2FE] dark:bg-sky-950/60 text-[#075985] dark:text-sky-300'
                                : 'bg-[#F1F6EB] dark:bg-[#1A3028] text-[#093626] dark:text-[#A3E635]'
                        }`}
                      >
                        {icon}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div
                          dir="auto"
                          className={`text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate ${
                            hit.kind === 'formula' ? 'font-mono-num' : ''
                          }`}
                        >
                          <HighlightedSnippet text={hit.title} query={query} />
                        </div>
                        <div className="text-[10.5px] text-[#586A61] dark:text-[#8CA89B] truncate">
                          {hit.breadcrumb}
                        </div>
                        {hit.snippet && hit.snippet !== hit.title && (
                          <div
                            dir="auto"
                            className="text-[11px] text-[#364A40] dark:text-[#C4D6CD] line-clamp-1"
                          >
                            <HighlightedSnippet text={hit.snippet} query={query} />
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-[#435B4D] dark:text-[#9AB1A6] shrink-0 pt-0.5">
                      {kindLabel}
                    </span>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-[#EAE5D9] dark:border-[#20362D] bg-[#F8F6F0] dark:bg-[#0F1D18] text-[10.5px] text-[#6B7280] dark:text-[#7E978B]">
          <span>
            {t('ניווט עם חיצים ↑↓ · Enter לפתיחה או הפעלה מיידית', 'Navigate with ↑↓ · Enter to jump or run')}
          </span>
          <span className="font-mono-num">Ctrl/⌘ K</span>
        </div>
      </div>
    </div>
  );
}
