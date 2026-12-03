import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GraduationCap,
  Home,
  Keyboard,
  MoreHorizontal,
  PenLine,
  Plus,
  Search,
  Settings,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type { CourseNotebook, ScreenId, SubNotebookCoverKind, TopicTag } from '../types';
import {
  COURSE_SPINE_COLORS,
  getCourseActiveSubNotebook,
  getCourseActiveTopic,
} from '../data/initialData';
import { KetavLogoMark, KetavWordmark, SparkIcon } from './KetavBrand';
import { PWAInstallButton } from './PWAComponents';
import { CloudSyncControl } from './CloudSyncControl';
import { useLanguage } from '../i18n/LanguageContext';

interface SidebarProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  userName?: string;
  courses?: CourseNotebook[];
  activeCourseId?: string;
  onSelectCourse?: (id: string) => void;
  onSelectHierarchy?: (
    courseId: string,
    notebookId?: string,
    topicId?: string,
    pageIndex?: number,
  ) => void;
  onAddSubNotebook?: (
    courseId: string,
    title: string,
    coverKind: SubNotebookCoverKind,
    spineColor: string,
  ) => void;
  onRenameSubNotebook?: (courseId: string, notebookId: string, title: string) => void;
  onDeleteSubNotebook?: (courseId: string, notebookId: string) => void;
  onAddTopic?: (
    courseId: string,
    notebookId: string,
    title: string,
    tag: TopicTag,
    openInEditor?: boolean,
  ) => void;
  onAddPageToTopic?: (courseId: string, notebookId: string, topicId: string, title?: string) => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  cloudUser?: { displayName?: string | null; email?: string | null; emailVerified?: boolean } | null;
  cloudSyncState?: 'idle' | 'syncing' | 'synced' | 'error';
  onCloudSignIn?: () => void;
  onCloudSignOut?: () => void;
  onOpenVault?: () => void;
  onOpenPrivateAi?: () => void;
  onOpenLegalGuide?: (tab?: 'guide' | 'privacy' | 'terms') => void;
  onOpenQuickGuide?: () => void;
  onOpenCommandPalette?: () => void;
  onCreateNewCourse?: () => void;
  privateAiStatusLabel?: string;
  onLoadDemo?: () => void;
  onResetHandwriting?: () => void;
  forceExpanded?: boolean;
  onCollapse?: () => void;
}

const FOLDER_PRESETS: Array<{
  kind: SubNotebookCoverKind;
  color: string;
  labelHe: string;
  labelEn: string;
}> = [
  { kind: 'lectures', color: '#DC7B42', labelHe: 'הרצאות', labelEn: 'Lectures' },
  { kind: 'recitations', color: '#A8BA90', labelHe: 'תרגולים', labelEn: 'Recitations' },
  { kind: 'summaries', color: '#DDB055', labelHe: 'סיכומים', labelEn: 'Summaries' },
  { kind: 'exam', color: '#5F7D65', labelHe: 'מבחן', labelEn: 'Exam' },
];

export function Sidebar({
  activeScreen,
  onNavigate,
  userName = '',
  courses = [],
  activeCourseId,
  onSelectCourse,
  onSelectHierarchy,
  onAddSubNotebook,
  onRenameSubNotebook,
  onDeleteSubNotebook,
  onAddTopic,
  onAddPageToTopic,
  searchQuery = '',
  onSearchChange,
  cloudUser = null,
  cloudSyncState = 'idle',
  onCloudSignIn,
  onCloudSignOut,
  onOpenPrivateAi,
  onOpenQuickGuide,
  onOpenCommandPalette,
  onCreateNewCourse,
  forceExpanded = false,
  onCollapse,
}: SidebarProps) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [coursePickerOpen, setCoursePickerOpen] = useState(false);
  const [showTreeSearch, setShowTreeSearch] = useState(false);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderTitle, setNewFolderTitle] = useState('');
  const [newFolderKind, setNewFolderKind] = useState<SubNotebookCoverKind>('lectures');
  const [newFolderColor, setNewFolderColor] = useState('#DC7B42');
  const [addingNotebookForFolder, setAddingNotebookForFolder] = useState<string | null>(null);
  const [newNotebookTitle, setNewNotebookTitle] = useState('');
  const [folderMenuId, setFolderMenuId] = useState<string | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const menuRef = useRef<HTMLDivElement | null>(null);

  const activeCourse = courses.find((c) => c.id === activeCourseId) ?? courses[0];
  const activeNb = activeCourse ? getCourseActiveSubNotebook(activeCourse) : undefined;
  const activeTopic = activeCourse ? getCourseActiveTopic(activeCourse) : undefined;
  const activePageIdx = activeTopic?.activePageIndex ?? activeCourse?.activePageIndex ?? 0;

  // Keep the active folder and first two primary folders (Lectures & Recitations) expanded by default
  useEffect(() => {
    if (!activeCourse) return;
    const notebooks = activeCourse.notebooks || [];
    setExpandedFolders((prev) => {
      const next = { ...prev };
      if (activeNb?.id && next[activeNb.id] === undefined) {
        next[activeNb.id] = true;
      }
      notebooks.slice(0, 2).forEach((nb) => {
        if (next[nb.id] === undefined) {
          next[nb.id] = true;
        }
      });
      return next;
    });
  }, [activeCourse, activeNb?.id]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
        setCoursePickerOpen(false);
        setFolderMenuId(null);
        setMobileDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const { lang, isRtl, toggleLang, t } = useLanguage();

  const workspaceNavItems: Array<{
    id: ScreenId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'home', label: t('בית', 'Home'), icon: <Home className="w-4 h-4" /> },
    {
      id: 'courses',
      label: t('הקורסים שלי', 'My Courses'),
      icon: <GraduationCap className="w-4 h-4" />,
      badge: courses.length > 0 ? courses.length : undefined,
    },
    { id: 'notebook', label: t('המחברת', 'Notebook'), icon: <BookOpen className="w-4 h-4" /> },
    { id: 'practice', label: t('תרגול', 'Practice'), icon: <Target className="w-4 h-4" /> },
  ];

  const toolsNavItems: Array<{
    id: ScreenId;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'convert', label: t('המרת מסמך', 'Convert Doc'), icon: <FileText className="w-4 h-4" /> },
    { id: 'handwriting', label: t('כתב היד שלי', 'Handwriting'), icon: <PenLine className="w-4 h-4" /> },
  ];

  const navigateAndCloseMobile = (screen: ScreenId) => {
    setMobileDrawerOpen(false);
    onNavigate(screen);
  };

  const displayName =
    userName.trim() ||
    cloudUser?.displayName?.trim() ||
    cloudUser?.email?.split('@')[0] ||
    t('משתמש אורח', 'Guest');

  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'K';

  const treeFilter = searchQuery.trim().toLowerCase();
  const expanded = mobileDrawerOpen || forceExpanded;
  const showExpandedText = expanded ? 'inline' : 'hidden sm:inline';
  const showExpandedBlock = expanded ? 'block' : 'hidden sm:block';
  const showExpandedFlex = expanded ? 'flex' : 'hidden sm:flex';
  const itemJustifyBetween = expanded
    ? 'justify-between'
    : 'justify-center sm:justify-between';

  const renderNavButton = (item: {
    id: ScreenId;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }) => {
    const isActive =
      item.id === 'courses'
        ? activeScreen === 'courses' || activeScreen === 'course-detail'
        : activeScreen === item.id;
    return (
      <button
        key={item.id}
        type="button"
        title={item.label}
        onClick={() => navigateAndCloseMobile(item.id)}
        className={`group relative w-full flex items-center ${itemJustifyBetween} px-3 py-2.5 rounded-xl text-[13px] transition-all cursor-pointer whitespace-nowrap ${
          isActive
            ? 'bg-white/[0.11] text-white font-semibold border border-white/[0.12] shadow-[0_2px_10px_rgba(0,0,0,0.16)]'
            : 'text-white/70 hover:bg-white/[0.06] hover:text-white border border-transparent'
        }`}
      >
        {isActive && (
          <span
            className="absolute start-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-e-full bg-[#A3E635]"
            aria-hidden="true"
          />
        )}
        <span className="flex items-center gap-2.5 min-w-0">
          <span
            className={`shrink-0 transition-colors ${
              isActive ? 'text-[#A3E635]' : 'text-white/55 group-hover:text-white/85'
            }`}
          >
            {item.icon}
          </span>
          <span className={`${showExpandedText} truncate`}>{item.label}</span>
        </span>
        {item.badge !== undefined && (
          <span
            className={`${showExpandedBlock} px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-semibold ${
              isActive
                ? 'bg-[#A3E635]/20 text-[#A3E635]'
                : 'bg-white/[0.07] text-white/55'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] sm:hidden no-print"
          onClick={() => setMobileDrawerOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        ref={menuRef}
        className={`${
          mobileDrawerOpen
            ? 'fixed inset-y-0 start-0 z-50 w-72 shadow-2xl flex'
            : forceExpanded
              ? 'relative w-72 h-full shadow-2xl flex'
              : 'hidden md:flex relative md:w-60 lg:w-64'
        } shrink-0 bg-gradient-to-b from-[#072B1E] via-[#093626] to-[#062217] text-white flex-col justify-between pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-3 select-none no-print border-e border-white/[0.08] transition-all duration-200`}
      >
        <div className="space-y-4 overflow-y-auto overflow-x-hidden flex-1 pe-0.5">
          {/* Top Brand + Language Pill */}
          <div className="flex items-center justify-between px-1 gap-1.5">
            <div className={showExpandedBlock}>
              <KetavWordmark dark onClick={() => navigateAndCloseMobile('landing')} />
            </div>
            {!mobileDrawerOpen && (
              <button
                type="button"
                onClick={() => navigateAndCloseMobile('landing')}
                title="Ketav-Li · כתב-לי"
                className="sm:hidden p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <KetavLogoMark dark className="w-6 h-5" />
              </button>
            )}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleLang}
                title={lang === 'he' ? 'Switch interface to English (LTR)' : 'החלף ממשק לעברית (RTL)'}
                aria-label={lang === 'he' ? 'Switch to English' : 'החלף לעברית'}
                className="px-2 py-1 [@media(pointer:coarse)]:min-h-[36px] [@media(pointer:coarse)]:px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.08] text-[10px] font-bold text-[#A3E635] cursor-pointer tracking-wide transition-colors ketav-tactile"
              >
                {lang === 'he' ? 'EN' : 'עב'}
              </button>
              {onCollapse && (
                <button
                  type="button"
                  onClick={onCollapse}
                  title={t('הסתר סרגל צד למסך מלא', 'Hide sidebar for full screen')}
                  aria-label={t('הסתר סרגל צד', 'Hide sidebar')}
                  className="hidden md:flex w-7 h-7 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:h-9 rounded-lg bg-white/[0.08] hover:bg-white/20 border border-white/[0.08] text-white/85 hover:text-[#A3E635] items-center justify-center cursor-pointer transition-colors ketav-tactile"
                >
                  <X className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen((v) => !v)}
                title={mobileDrawerOpen ? t('סגור תפריט', 'Close menu') : t('פתח תפריט', 'Open menu')}
                aria-label={mobileDrawerOpen ? t('סגור תפריט צד', 'Close sidebar') : t('פתח תפריט צד', 'Open sidebar')}
                className="sm:hidden p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/20 text-[#A3E635] cursor-pointer"
              >
                {mobileDrawerOpen ? (
                  <X className="w-4 h-4" />
                ) : isRtl ? (
                  <ChevronLeft className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Sleek Global Quick Search Trigger (Glass Pill) */}
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false);
                onOpenCommandPalette();
              }}
              title={t('חיפוש מהיר בכל הקורסים, המחברות והנוסחאות (Ctrl+K)', 'Quick search across courses, notebooks & formulas (Ctrl+K)')}
              className={`${showExpandedFlex} w-full items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-xs text-white/60 hover:text-white/90 transition-colors cursor-pointer`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Search className="w-3.5 h-3.5 text-[#A3E635]/85 shrink-0" />
                <span className="truncate">{t('חיפוש מהיר...', 'Quick search...')}</span>
              </span>
              <kbd className="px-1.5 py-0.5 rounded-md bg-black/25 border border-white/10 text-[10px] font-mono-num text-white/65 shrink-0">
                ⌘K
              </kbd>
            </button>
          )}

          {activeScreen === 'notebook' && activeCourse ? (
            <div className="space-y-3.5">
              {/* Active Course Card with Spine Accent */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setCoursePickerOpen((v) => !v)}
                  title={activeCourse.title}
                  className="w-full relative overflow-hidden flex items-center justify-between gap-2 ps-3.5 pe-2.5 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] border border-white/[0.12] text-start transition-colors cursor-pointer"
                >
                  <span
                    className="absolute inset-y-0 start-0 w-1.5"
                    style={{
                      backgroundColor:
                        activeCourse.spineColor || COURSE_SPINE_COLORS[activeCourse.coverType],
                    }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-medium text-white/50 truncate">
                      {activeCourse.code
                        ? `${t('קורס פעיל', 'Active Course')} · ${activeCourse.code}`
                        : t('קורס פעיל', 'Active Course')}
                    </div>
                    <div className="text-[13px] font-bold text-white truncate">
                      {activeCourse.title}
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-white/65 shrink-0 transition-transform ${
                      coursePickerOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {coursePickerOpen && (
                  <div className="mt-1.5 rounded-xl bg-[#0B3C2B] border border-white/15 p-1.5 space-y-1 shadow-2xl z-40">
                    <div className="px-2 py-1 text-[10px] font-semibold text-white/45">
                      {t('החלפת קורס', 'Switch Course')}
                    </div>
                    {courses.map((c) => {
                      const cSpine = c.spineColor || COURSE_SPINE_COLORS[c.coverType];
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setCoursePickerOpen(false);
                            setMobileDrawerOpen(false);
                            onSelectCourse?.(c.id);
                          }}
                          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                            c.id === activeCourse.id
                              ? 'bg-[#A3E635]/20 text-[#A3E635] font-semibold'
                              : 'text-white/80 hover:bg-white/10'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: cSpine }}
                          />
                          <span className="truncate flex-1 text-start">{c.title}</span>
                        </button>
                      );
                    })}
                    <div className="pt-1 mt-1 border-t border-white/10 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCoursePickerOpen(false);
                          navigateAndCloseMobile('course-detail');
                        }}
                        className="w-full flex items-center gap-1.5 text-start px-2.5 py-1.5 rounded-lg text-[11px] text-[#A3E635] hover:bg-white/10 cursor-pointer"
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>{t('פתח מרכז הקורס', 'Open Course Hub')}</span>
                      </button>
                      {onCreateNewCourse && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoursePickerOpen(false);
                            setMobileDrawerOpen(false);
                            onCreateNewCourse();
                          }}
                          className="w-full flex items-center gap-1.5 text-start px-2.5 py-1.5 rounded-lg text-[11px] text-white/85 hover:bg-white/10 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#A3E635]" />
                          <span>{t('קורס חדש', 'New Course')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Section Header: Course Folders (Lectures / Recitations / ...) */}
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                  {t('תיקיות ומחברות הקורס', 'Folders & Notebooks')}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowTreeSearch((s) => !s);
                      if (showTreeSearch) onSearchChange?.('');
                    }}
                    title={t('סינון מחברות בקורס', 'Filter course notebooks')}
                    className={`p-1 rounded-md transition-colors cursor-pointer ${
                      showTreeSearch
                        ? 'bg-[#A3E635]/20 text-[#A3E635]'
                        : 'text-white/50 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingFolder((v) => !v);
                      setNewFolderTitle('');
                    }}
                    title={t('הוסף תיקייה חדשה לקורס', 'Add new folder to course')}
                    className={`p-1 rounded-md transition-colors cursor-pointer ${
                      addingFolder
                        ? 'bg-[#A3E635]/20 text-[#A3E635]'
                        : 'text-white/50 hover:text-[#A3E635] hover:bg-white/10'
                    }`}
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {showTreeSearch && (
                <div>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange?.(e.target.value)}
                    placeholder={t('סנן לפי שם מחברת או עמוד...', 'Filter by notebook or page...')}
                    autoFocus
                    className="w-full bg-white/[0.08] border border-white/15 rounded-xl py-1.5 px-3 text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-[#A3E635]"
                  />
                </div>
              )}

              {addingFolder && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newFolderTitle.trim()) return;
                    onAddSubNotebook?.(
                      activeCourse.id,
                      newFolderTitle.trim(),
                      newFolderKind,
                      newFolderColor,
                    );
                    setAddingFolder(false);
                    setNewFolderTitle('');
                  }}
                  className="flex flex-col gap-2 p-2.5 rounded-xl bg-white/[0.07] border border-white/15"
                >
                  <div className="text-[11px] font-semibold text-white/85">
                    {t('תיקייה חדשה בקורס', 'New Course Folder')}
                  </div>
                  <input
                    type="text"
                    value={newFolderTitle}
                    onChange={(e) => setNewFolderTitle(e.target.value)}
                    placeholder={t('למשל: מעבדות / סיכומים...', 'e.g., Labs / Summaries...')}
                    autoFocus
                    className="w-full bg-black/20 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#A3E635]"
                  />
                  <div className="flex flex-wrap gap-1">
                    {FOLDER_PRESETS.map((preset) => (
                      <button
                        key={preset.kind}
                        type="button"
                        onClick={() => {
                          setNewFolderKind(preset.kind);
                          setNewFolderColor(preset.color);
                          if (!newFolderTitle.trim()) {
                            setNewFolderTitle(lang === 'en' ? preset.labelEn : preset.labelHe);
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] border cursor-pointer transition-colors ${
                          newFolderKind === preset.kind
                            ? 'bg-white/15 border-[#A3E635]/60 text-white font-semibold'
                            : 'bg-black/15 border-white/10 text-white/65 hover:text-white'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: preset.color }}
                        />
                        <span>{lang === 'en' ? preset.labelEn : preset.labelHe}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAddingFolder(false)}
                      className="px-2 py-1 text-[11px] text-white/60 hover:text-white cursor-pointer"
                    >
                      {t('ביטול', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-[#A3E635] text-[#072B1E] text-[11px] font-bold cursor-pointer"
                    >
                      {t('צור תיקייה', 'Create Folder')}
                    </button>
                  </div>
                </form>
              )}

              {/* Clear 2-Level Hierarchy: Folders (Lectures / Recitations) -> Notebooks inside each folder */}
              <div className="space-y-2.5">
                {(activeCourse.notebooks || []).map((folder) => {
                  const isFolderExpanded =
                    Boolean(expandedFolders[folder.id]) || Boolean(treeFilter);
                  const isFolderActive = folder.id === activeNb?.id;
                  const folderColor = folder.spineColor || '#A8BA90';

                  const matchingNotebooks = folder.topics.filter(
                    (nbItem) =>
                      !treeFilter ||
                      folder.title.toLowerCase().includes(treeFilter) ||
                      nbItem.title.toLowerCase().includes(treeFilter) ||
                      nbItem.pages.some((p) => p.title.toLowerCase().includes(treeFilter)),
                  );
                  if (treeFilter && matchingNotebooks.length === 0) return null;

                  return (
                    <div
                      key={folder.id}
                      className={`rounded-xl border transition-colors ${
                        isFolderActive
                          ? 'bg-white/[0.06] border-white/[0.12]'
                          : 'bg-white/[0.025] border-white/[0.06]'
                      }`}
                    >
                      {/* Folder Header Row */}
                      <div className="group relative flex items-center justify-between gap-1 px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [folder.id]: !isFolderExpanded,
                            }))
                          }
                          className="flex-1 flex items-center gap-2 text-start min-w-0 cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: folderColor }}
                            aria-hidden="true"
                          />
                          {isFolderExpanded ? (
                            <FolderOpen className="w-3.5 h-3.5 text-white/85 shrink-0" />
                          ) : (
                            <Folder className="w-3.5 h-3.5 text-white/60 shrink-0" />
                          )}
                          {renamingFolderId === folder.id ? (
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && renameDraft.trim()) {
                                  onRenameSubNotebook?.(
                                    activeCourse.id,
                                    folder.id,
                                    renameDraft.trim(),
                                  );
                                  setRenamingFolderId(null);
                                } else if (e.key === 'Escape') {
                                  setRenamingFolderId(null);
                                }
                              }}
                              onBlur={() => {
                                if (renameDraft.trim()) {
                                  onRenameSubNotebook?.(
                                    activeCourse.id,
                                    folder.id,
                                    renameDraft.trim(),
                                  );
                                }
                                setRenamingFolderId(null);
                              }}
                              autoFocus
                              className="bg-[#062217] text-white text-xs px-1.5 py-0.5 rounded w-full focus:outline-none border border-[#A3E635]/50"
                            />
                          ) : (
                            <span className="text-xs font-bold text-white/95 truncate">
                              {folder.title}
                            </span>
                          )}
                          <span className="text-[10px] font-mono-num text-white/45 shrink-0">
                            ({folder.topics.length})
                          </span>
                        </button>

                        {/* Direct "+" to add a notebook right into this folder */}
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedFolders((prev) => ({ ...prev, [folder.id]: true }));
                              setAddingNotebookForFolder((cur) =>
                                cur === folder.id ? null : folder.id,
                              );
                              setNewNotebookTitle('');
                            }}
                            title={t(
                              `הוסף מחברת חדשה לתיקיית ${folder.title}`,
                              `Add new notebook to ${folder.title}`,
                            )}
                            className="p-1 rounded-md text-[#A3E635]/85 hover:text-[#A3E635] hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFolderMenuId((cur) => (cur === folder.id ? null : folder.id));
                            }}
                            className="p-1 rounded-md text-white/45 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            title={t('אפשרויות תיקייה', 'Folder options')}
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {folderMenuId === folder.id && (
                          <div className="absolute end-2 top-full mt-1 z-40 w-40 rounded-xl bg-[#0B3C2B] border border-white/15 shadow-2xl p-1 text-start space-y-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setFolderMenuId(null);
                                setRenamingFolderId(folder.id);
                                setRenameDraft(folder.title);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg text-[11px] text-white/90 hover:bg-white/10 text-start cursor-pointer"
                            >
                              {t('שנה שם תיקייה', 'Rename folder')}
                            </button>
                            {(activeCourse.notebooks?.length || 0) > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFolderMenuId(null);
                                  onDeleteSubNotebook?.(activeCourse.id, folder.id);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg text-[11px] text-red-200 hover:bg-red-500/20 flex items-center gap-1.5 text-start cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{t('מחק תיקייה', 'Delete folder')}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Notebooks inside this Folder (Flat, Clean, Full-Width!) */}
                      {isFolderExpanded && (
                        <div className="px-2 pb-2 pt-0.5 space-y-1 border-t border-white/[0.06]">
                          {matchingNotebooks.map((nbItem) => {
                            const isNotebookActive =
                              isFolderActive && nbItem.id === activeTopic?.id;

                            return (
                              <div key={nbItem.id} className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMobileDrawerOpen(false);
                                    onSelectHierarchy?.(
                                      activeCourse.id,
                                      folder.id,
                                      nbItem.id,
                                      nbItem.activePageIndex ?? 0,
                                    );
                                  }}
                                  className={`group/nb relative w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-all cursor-pointer ${
                                    isNotebookActive
                                      ? 'bg-[#14503A] text-white font-semibold border border-[#A3E635]/35 shadow-2xs'
                                      : 'text-white/75 hover:bg-white/[0.07] hover:text-white border border-transparent'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <BookOpen
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        isNotebookActive
                                          ? 'text-[#A3E635]'
                                          : 'text-white/45 group-hover/nb:text-white/75'
                                      }`}
                                    />
                                    <span className="truncate">{nbItem.title}</span>
                                  </span>
                                  <span
                                    className={`text-[10px] font-mono-num shrink-0 px-1.5 py-0.5 rounded-md ${
                                      isNotebookActive
                                        ? 'bg-black/20 text-[#A3E635]'
                                        : 'text-white/40'
                                    }`}
                                  >
                                    {t(`${nbItem.pages.length} עמ׳`, `${nbItem.pages.length}p`)}
                                  </span>
                                </button>

                                {/* Compact Inline Page Pills ONLY for the active notebook */}
                                {isNotebookActive && (
                                  <div className="flex flex-wrap items-center gap-1 px-2 pt-0.5 pb-1">
                                    {nbItem.pages.map((pg, pIdx) => {
                                      const isPageActive = pIdx === activePageIdx;
                                      return (
                                        <button
                                          key={pg.id}
                                          type="button"
                                          title={pg.title || t(`עמוד ${pIdx + 1}`, `Page ${pIdx + 1}`)}
                                          onClick={() => {
                                            setMobileDrawerOpen(false);
                                            onSelectHierarchy?.(
                                              activeCourse.id,
                                              folder.id,
                                              nbItem.id,
                                              pIdx,
                                            );
                                          }}
                                          className={`min-w-[26px] h-6 px-1.5 rounded-md text-[10px] font-mono-num font-bold transition-colors cursor-pointer ${
                                            isPageActive
                                              ? 'bg-[#A3E635] text-[#072B1E] shadow-xs'
                                              : 'bg-white/[0.08] text-white/70 hover:bg-white/[0.16] hover:text-white'
                                          }`}
                                        >
                                          {pIdx + 1}
                                        </button>
                                      );
                                    })}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setMobileDrawerOpen(false);
                                        onAddPageToTopic?.(
                                          activeCourse.id,
                                          folder.id,
                                          nbItem.id,
                                        );
                                      }}
                                      title={t('הוסף עמוד חדש למחברת', 'Add new page to notebook')}
                                      className="h-6 px-1.5 rounded-md border border-dashed border-white/25 hover:border-[#A3E635] text-white/65 hover:text-[#A3E635] text-[10px] font-semibold inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                      <span>{t('עמוד', 'Page')}</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {/* Add Notebook Form or Subtle CTA at bottom of folder */}
                          {addingNotebookForFolder === folder.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (!newNotebookTitle.trim()) return;
                                onAddTopic?.(
                                  activeCourse.id,
                                  folder.id,
                                  newNotebookTitle.trim(),
                                  'בסיסי',
                                  true,
                                );
                                setAddingNotebookForFolder(null);
                                setNewNotebookTitle('');
                                setMobileDrawerOpen(false);
                              }}
                              className="flex items-center gap-1 pt-1"
                            >
                              <input
                                type="text"
                                value={newNotebookTitle}
                                onChange={(e) => setNewNotebookTitle(e.target.value)}
                                placeholder={t(
                                  `שם המחברת ב${folder.title}...`,
                                  `Notebook title in ${folder.title}...`,
                                )}
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setAddingNotebookForFolder(null);
                                }}
                                className="w-full bg-black/25 border border-[#A3E635]/40 rounded-lg px-2 py-1 text-[11px] text-white placeholder:text-white/45 focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="px-2 py-1 rounded-lg bg-[#A3E635] text-[#072B1E] text-[11px] font-bold cursor-pointer shrink-0"
                              >
                                +
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setAddingNotebookForFolder(folder.id);
                                setNewNotebookTitle('');
                              }}
                              className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] text-white/50 hover:text-[#A3E635] hover:bg-white/[0.05] transition-colors cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span className="truncate">
                                {t(`הוסף מחברת ל${folder.title}`, `Add notebook to ${folder.title}`)}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Compact Quick Switch Bar to jump out of Notebook without feeling trapped */}
              <div className="pt-2 border-t border-white/[0.08] grid grid-cols-4 gap-1">
                {[
                  { id: 'home' as ScreenId, label: t('בית', 'Home'), icon: <Home className="w-3.5 h-3.5" /> },
                  { id: 'course-detail' as ScreenId, label: t('קורס', 'Course'), icon: <GraduationCap className="w-3.5 h-3.5" /> },
                  { id: 'convert' as ScreenId, label: t('המרה', 'Convert'), icon: <FileText className="w-3.5 h-3.5" /> },
                  { id: 'practice' as ScreenId, label: t('תרגול', 'Practice'), icon: <Target className="w-3.5 h-3.5" /> },
                ].map((qNav) => (
                  <button
                    key={qNav.id}
                    type="button"
                    onClick={() => navigateAndCloseMobile(qNav.id)}
                    title={qNav.label}
                    className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] text-white/60 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    {qNav.icon}
                    <span className="truncate max-w-full">{qNav.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <nav className="space-y-4 relative" aria-label={t('ניווט ראשי', 'Main navigation')}>
              <div className="space-y-1">
                <div className={`${showExpandedBlock} px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/40`}>
                  {t('סביבת הלמידה', 'Workspace')}
                </div>
                {workspaceNavItems.map(renderNavButton)}
              </div>

              <div className="space-y-1 pt-2 border-t border-white/[0.07]">
                <div className={`${showExpandedBlock} px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-white/40`}>
                  {t('כלים חכמים', 'Smart Tools')}
                </div>
                {toolsNavItems.map(renderNavButton)}
              </div>
            </nav>
          )}
        </div>

        {/* Compact Editorial Footer: Profile + Settings + Shortcuts in 1 clean row */}
        <div className="relative pt-3 mt-2 border-t border-white/[0.08]">
          {userMenuOpen && (
            <div className="absolute bottom-full start-0 mb-2 z-50 w-64 rounded-2xl bg-[#0B3C2B] border border-white/15 shadow-2xl p-3 space-y-2.5 text-start">
              <div className="px-1 pb-2 border-b border-white/10 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{displayName}</div>
                  <div className="text-[10px] text-white/60">
                    {t('חשבון, סנכרון והגדרות', 'Account, sync & settings')}
                  </div>
                </div>
                <SparkIcon className="w-4 h-4 shrink-0" color="#A3E635" />
              </div>

              {onOpenPrivateAi && (
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setMobileDrawerOpen(false);
                    onOpenPrivateAi();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#134E3A] hover:bg-[#196149] border border-[#84CC16]/30 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Settings className="w-3.5 h-3.5 text-[#A3E635]" />
                    <span>{t('כל ההגדרות', 'All Settings')}</span>
                  </span>
                </button>
              )}

              {onCloudSignIn && onCloudSignOut && (
                <div className="pt-1 border-t border-white/10">
                  <CloudSyncControl
                    user={cloudUser}
                    syncState={cloudSyncState}
                    onSignIn={onCloudSignIn}
                    onSignOut={onCloudSignOut}
                  />
                </div>
              )}

              <PWAInstallButton />

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  navigateAndCloseMobile('landing');
                }}
                className="w-full text-center text-[11px] text-white/60 hover:text-white pt-1 cursor-pointer"
              >
                {t('חזרה לעמוד הפתיחה', 'Back to Landing Page')}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen((v) => !v);
                setCoursePickerOpen(false);
              }}
              title={`${displayName} · ${t('פרופיל וסנכרון', 'Profile & sync')}`}
              className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer text-start"
            >
              <span className="w-7 h-7 rounded-full bg-[#A3E635]/20 border border-[#A3E635]/40 text-[#A3E635] text-[11px] font-bold flex items-center justify-center shrink-0">
                {avatarInitials}
              </span>
              <span className={`${showExpandedText} text-xs font-semibold text-white/90 truncate`}>
                {displayName}
              </span>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              {onOpenPrivateAi && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenPrivateAi();
                  }}
                  title={t('הגדרות ופרטיות', 'Settings & privacy')}
                  className="p-2 rounded-lg text-white/65 hover:text-[#A3E635] hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}
              {onOpenQuickGuide && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenQuickGuide();
                  }}
                  title={t('קיצורי מקלדת ומדריך עט חכם (?)', 'Keyboard shortcuts & smart pen guide (?)')}
                  className="p-2 rounded-lg text-white/65 hover:text-[#A3E635] hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <Keyboard className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
