import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  BookOpen,
  Calendar,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileText,
  LayoutGrid,
  List,
  MoreHorizontal,
  PenLine,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CourseCoverType, CourseNotebook } from '../types';
import {
  COURSE_SPINE_COLORS,
  getCourseActiveSubNotebook,
  getCourseActiveTopic,
  getCourseTotalPageCount,
} from '../data/initialData';
import { getTodayHebrewLabel } from '../engine/dateUtils';
import { searchAllNotebooks } from '../engine/globalSearch';
import { extractPdfTextRange, isPdfFile } from '../engine/pdfProcessor';
import { computeDaysUntilIsoDate, type ProactiveStore } from '../engine/proactiveIntelligence';
import { getCourseMasteryStats, type StudyMasteryStore } from '../engine/studyMastery';
import { parseSyllabusText } from '../engine/syllabusParser';
import {
  CourseCoverIllustration,
  RecentCardThumbnail,
  SparkOutlineIcon,
} from '../components/KetavBrand';
import {
  formatRelativeDateLabel,
  formatSemesterLabel,
  useLanguage,
} from '../i18n/LanguageContext';

interface CoursesLibraryScreenProps {
  courses: CourseNotebook[];
  studyMastery?: StudyMasteryStore;
  proactiveStore?: ProactiveStore;
  onOpenCourseDetail: (
    courseId: string,
    initialTab?: 'notebooks' | 'topics' | 'materials' | 'practice',
  ) => void;
  onSelectHierarchy: (
    courseId: string,
    notebookId?: string,
    topicId?: string,
    pageIndex?: number,
  ) => void;
  onAddCourse: (opts: {
    title: string;
    subtitle?: string;
    code?: string;
    semester?: string;
    spineColor?: string;
    coverType?: CourseCoverType;
    startBlank?: boolean;
    examDateIso?: string;
    syllabusText?: string;
  }) => void;
  onUpdateCourseMeta: (
    courseId: string,
    patch: {
      title?: string;
      subtitle?: string;
      code?: string;
      semester?: string;
      spineColor?: string;
      coverType?: CourseCoverType;
      archived?: boolean;
    },
  ) => void;
  onDeleteCourse: (courseId: string) => void;
  onDuplicateCourse?: (courseId: string) => void;
  onLoadDemoCourses?: () => void;
  showLoadDemoCourses?: boolean;
  onExportWorkspaceBackup?: () => void;
  onImportBackupJson?: (rawJson: string) => { restoredCount: number; kind: 'workspace' | 'single-course' };
}

const SPINE_PALETTE = ['#A8BA90', '#DC7B42', '#DDB055', '#B25E3B', '#5F7D65', '#093626'];
const COVER_OPTIONS: Array<{ type: CourseCoverType; labelHe: string; labelEn: string }> = [
  { type: 'ml', labelHe: 'רשת נוירונים', labelEn: 'Neural Network' },
  { type: 'os', labelHe: 'תהליכים ומעבד', labelEn: 'Processes & CPU' },
  { type: 'opto', labelHe: 'אופטיקה ופוטונים', labelEn: 'Optics & Photons' },
  { type: 'prob', labelHe: 'קוביות והסתברות', labelEn: 'Dice & Probability' },
  { type: 'custom', labelHe: 'גרף אנליטי', labelEn: 'Analytic Plot' },
];

export function CoursesLibraryScreen({
  courses,
  studyMastery,
  proactiveStore,
  onOpenCourseDetail,
  onSelectHierarchy,
  onAddCourse,
  onUpdateCourseMeta,
  onDeleteCourse,
  onDuplicateCourse,
  onLoadDemoCourses,
  showLoadDemoCourses,
  onExportWorkspaceBackup,
  onImportBackupJson,
}: CoursesLibraryScreenProps) {
  const { lang, isRtl, t } = useLanguage();
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const syllabusFileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [semesterFilter, setSemesterFilter] = useState<string>('הכל');
  const [sortMode, setSortMode] = useState<'recent' | 'alpha' | 'pages' | 'mastery'>('recent');
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [menuCourseId, setMenuCourseId] = useState<string | null>(null);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [modalCourseId, setModalCourseId] = useState<string | 'new' | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formSubtitle, setFormSubtitle] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formSemester, setFormSemester] = useState("סמסטר א'");
  const [formSpineColor, setFormSpineColor] = useState('#A8BA90');
  const [formCoverType, setFormCoverType] = useState<CourseCoverType>('custom');
  const [formExamDateIso, setFormExamDateIso] = useState('');
  const [formSyllabusText, setFormSyllabusText] = useState('');
  const [syllabusPreviewCount, setSyllabusPreviewCount] = useState<number>(0);
  const [isReadingSyllabus, setIsReadingSyllabus] = useState<boolean>(false);

  const exportCourseAsJson = (course: CourseNotebook) => {
    try {
      const payload = JSON.stringify(
        {
          schema: 'ketavli-course-backup-v1',
          exportedAt: new Date().toISOString(),
          course,
        },
        null,
        2,
      );
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${course.title.replace(/[^\w\u0590-\u05FF-]+/g, '_')}_backup.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore download failure
    }
  };

  const archivedCount = useMemo(
    () => courses.filter((c) => Boolean(c.archived)).length,
    [courses],
  );

  const availableSemesters = useMemo(() => {
    const set = new Set<string>(["סמסטר א'", "סמסטר ב'"]);
    courses.forEach((c) => {
      if (c.semester) set.add(c.semester);
    });
    return ['הכל', ...Array.from(set)];
  }, [courses]);

  const deepSearchHits = useMemo(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return [];
    return searchAllNotebooks(courses, q, 'all', 8).filter((h) => h.kind !== 'course');
  }, [courses, searchQuery]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedCourseIdsFromDeepSearch = new Set(deepSearchHits.map((h) => h.courseId));

    const list = courses.filter((course) => {
      if (Boolean(course.archived) !== showArchived) return false;
      const semMatch =
        semesterFilter === 'הכל' || (course.semester || "סמסטר א'") === semesterFilter;
      if (!semMatch) return false;
      if (!q) return true;
      if (matchedCourseIdsFromDeepSearch.has(course.id)) return true;
      if (
        course.title.toLowerCase().includes(q) ||
        (course.code || '').toLowerCase().includes(q) ||
        course.subtitle.toLowerCase().includes(q)
      ) {
        return true;
      }
      return (course.notebooks || []).some(
        (nb) =>
          nb.title.toLowerCase().includes(q) ||
          nb.topics.some(
            (tItem) =>
              tItem.title.toLowerCase().includes(q) ||
              tItem.pages.some((p) => p.title.toLowerCase().includes(q)),
          ),
      );
    });

    if (sortMode === 'alpha') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title, lang === 'en' ? 'en' : 'he'));
    }
    if (sortMode === 'pages') {
      return [...list].sort(
        (a, b) => getCourseTotalPageCount(b) - getCourseTotalPageCount(a),
      );
    }
    if (sortMode === 'mastery' && studyMastery) {
      return [...list].sort(
        (a, b) =>
          getCourseMasteryStats(studyMastery, a.id).masteryScore -
          getCourseMasteryStats(studyMastery, b.id).masteryScore,
      );
    }
    // Real recency sort using lastOpenedAt / updatedAt
    return [...list].sort(
      (a, b) =>
        Math.max(b.lastOpenedAt || 0, b.updatedAt || 0) -
        Math.max(a.lastOpenedAt || 0, a.updatedAt || 0),
    );
  }, [courses, semesterFilter, searchQuery, sortMode, lang, showArchived, studyMastery, deepSearchHits]);

  const recentEntries = useMemo(() => {
    const sorted = [...courses]
      .filter((c) => !c.archived)
      .sort(
        (a, b) =>
          Math.max(b.lastOpenedAt || 0, b.updatedAt || 0) -
          Math.max(a.lastOpenedAt || 0, a.updatedAt || 0),
      );

    const list: Array<{
      id: string;
      course: CourseNotebook;
      notebookId: string;
      topicId: string;
      pageIndex: number;
      title: string;
      dateLabel: string;
      formula: string;
    }> = [];

    for (const course of sorted) {
      const nb = getCourseActiveSubNotebook(course) || course.notebooks?.[0];
      const topic = getCourseActiveTopic(course) || nb?.topics?.[0];
      if (!nb || !topic) continue;
      const pageIdx = Math.min(
        topic.activePageIndex ?? course.activePageIndex ?? 0,
        Math.max(0, (topic.pages?.length || 1) - 1),
      );
      const activePage = topic.pages?.[pageIdx];
      list.push({
        id: `${course.id}-${topic.id}`,
        course,
        notebookId: nb.id,
        topicId: topic.id,
        pageIndex: pageIdx,
        title: `${topic.title} · ${t(`עמ׳ ${pageIdx + 1}`, `p.${pageIdx + 1}`)}`,
        dateLabel: topic.updatedDateLabel
          ? formatRelativeDateLabel(topic.updatedDateLabel, lang)
          : course.lastOpenedLabel
            ? formatRelativeDateLabel(course.lastOpenedLabel, lang)
            : getTodayHebrewLabel(lang),
        formula: activePage?.formula || course.featuredFormula || topic.pages?.[0]?.formula || '',
      });
    }
    return list.slice(0, 3);
  }, [courses, lang, t]);

  const openNewModal = () => {
    setFormTitle('');
    setFormSubtitle('');
    setFormCode('');
    setFormSemester(semesterFilter === 'הכל' ? "סמסטר א'" : semesterFilter);
    setFormSpineColor('#A8BA90');
    setFormCoverType('custom');
    setFormExamDateIso('');
    setFormSyllabusText('');
    setSyllabusPreviewCount(0);
    setModalCourseId('new');
  };

  const openEditModal = (course: CourseNotebook) => {
    setFormTitle(course.title);
    setFormSubtitle(course.subtitle || '');
    setFormCode(course.code || '');
    setFormSemester(course.semester || "סמסטר א'");
    setFormSpineColor(course.spineColor || COURSE_SPINE_COLORS[course.coverType]);
    setFormCoverType(course.coverType);
    setFormExamDateIso(proactiveStore?.exams[course.id]?.examDateIso || '');
    setFormSyllabusText('');
    setSyllabusPreviewCount(0);
    setModalCourseId(course.id);
    setMenuCourseId(null);
  };

  const applyParsedSyllabusToForm = (rawText: string) => {
    setFormSyllabusText(rawText);
    if (!rawText.trim()) {
      setSyllabusPreviewCount(0);
      return;
    }
    const parsed = parseSyllabusText(rawText, formTitle);
    setSyllabusPreviewCount(parsed.lectures.length);
    if (!formTitle.trim() && parsed.courseTitle) setFormTitle(parsed.courseTitle);
    if (!formCode.trim() && parsed.courseCode) setFormCode(parsed.courseCode);
    if (parsed.semester) setFormSemester(parsed.semester);
    if (parsed.examDateIso && !formExamDateIso) setFormExamDateIso(parsed.examDateIso);
  };

  const handleSyllabusFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsReadingSyllabus(true);
    try {
      let text = '';
      if (isPdfFile(file)) {
        const res = await extractPdfTextRange(file, 1, 6, 16000);
        text = res.text;
      } else {
        text = await file.text();
      }
      applyParsedSyllabusToForm(text);
    } catch {
      // ignore parse failure
    } finally {
      setIsReadingSyllabus(false);
    }
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    if (modalCourseId === 'new') {
      onAddCourse({
        title: formTitle.trim(),
        subtitle: formSubtitle.trim() || t('מחברות הרצאות ותרגולים', 'Lecture & recitation notebooks'),
        code: formCode.trim(),
        semester: formSemester.trim() || t("סמסטר א'", 'Fall · Sem A'),
        spineColor: formSpineColor,
        coverType: formCoverType,
        startBlank: true,
        examDateIso: formExamDateIso.trim() || undefined,
        syllabusText: formSyllabusText.trim() || undefined,
      });
    } else if (modalCourseId) {
      onUpdateCourseMeta(modalCourseId, {
        title: formTitle.trim(),
        subtitle: formSubtitle.trim() || undefined,
        code: formCode.trim(),
        semester: formSemester.trim() || undefined,
        spineColor: formSpineColor,
        coverType: formCoverType,
      });
    }
    setModalCourseId(null);
  };

  return (
    <div
      className="flex-1 bg-ketav-page min-h-screen overflow-y-auto px-5 sm:px-8 lg:px-10 py-7 transition-colors"
      onClick={() => {
        setMenuCourseId(null);
        setShowWorkspaceMenu(false);
      }}
    >
      <div className="max-w-[1120px] mx-auto space-y-7">
        {/* Hidden backup file input kept mounted for Restore Backup action */}
        {onImportBackupJson && (
          <input
            ref={backupFileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                const text = await file.text();
                const res = onImportBackupJson(text);
                setBackupNotice({
                  kind: 'ok',
                  text:
                    res.kind === 'workspace'
                      ? t(
                          `שוחזרה סביבת עבודה מלאה (${res.restoredCount} קורסים).`,
                          `Full workspace restored (${res.restoredCount} courses).`,
                        )
                      : t(
                          `הקורס שוחזר בהצלחה מגיבוי.`,
                          `Course restored from backup successfully.`,
                        ),
                });
              } catch (err) {
                setBackupNotice({
                  kind: 'err',
                  text:
                    err instanceof Error
                      ? err.message
                      : t('שחזור הגיבוי נכשל.', 'Failed to restore backup.'),
                });
              }
            }}
          />
        )}

        {/* Top Title + Primary "+ קורס חדש" CTA + Utilities Menu */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-start space-y-1">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tracking-tight">
              {t('הקורסים שלי', 'My Courses')}
            </h1>
            <p className="text-sm sm:text-base text-[#586A61] dark:text-[#9AB1A6]">
              {t('כל מה שלומדים, במקום אחד.', 'Everything you study, in one place.')}
            </p>
          </div>

          <div
            className="flex items-center gap-2 pt-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={openNewModal}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#A3E635] dark:text-[#093626]" />
              <span>{t('קורס חדש', 'New Course')}</span>
            </button>

            {(onExportWorkspaceBackup || onImportBackupJson || (showLoadDemoCourses && onLoadDemoCourses)) && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMenuCourseId(null);
                    setShowWorkspaceMenu((v) => !v);
                  }}
                  title={t('גיבוי, שחזור ואפשרויות ספרייה', 'Backup, restore & library tools')}
                  aria-label={t('אפשרויות ספרייה', 'Library options')}
                  className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                    showWorkspaceMenu
                      ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                      : 'bg-white dark:bg-[#14251F] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE]'
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {showWorkspaceMenu && (
                  <div className="absolute end-0 top-full mt-1.5 z-30 w-52 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-xl p-1.5 text-start space-y-0.5">
                    {onExportWorkspaceBackup && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowWorkspaceMenu(false);
                          onExportWorkspaceBackup();
                          setBackupNotice({
                            kind: 'ok',
                            text: t(
                              'קובץ הגיבוי המלא (קורסים, כתב יד וזיכרון) הורד למכשיר.',
                              'Full workspace backup (courses, handwriting DNA & memory) downloaded.',
                            ),
                          });
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
                        <span>{t('גיבוי מלא (JSON)', 'Full Backup (JSON)')}</span>
                      </button>
                    )}

                    {onImportBackupJson && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowWorkspaceMenu(false);
                          backupFileInputRef.current?.click();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
                        <span>{t('שחזור מגיבוי', 'Restore Backup')}</span>
                      </button>
                    )}

                    {showLoadDemoCourses && onLoadDemoCourses && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowWorkspaceMenu(false);
                          onLoadDemoCourses();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('טען קורסי הדגמה', 'Load Demo Courses')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {backupNotice && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs font-medium ${
              backupNotice.kind === 'ok'
                ? 'bg-[#EEF4E8] border-[#C6DDA8] text-[#093626]'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <span>{backupNotice.text}</span>
            <button
              type="button"
              onClick={() => setBackupNotice(null)}
              className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
              aria-label={t('סגור', 'Close')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Controls Bar: Semester Selector + Sort Selector + Search Input + Grid/List Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Semester Filter Pill */}
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#4B5E55] dark:text-[#9AB1A6] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <ChevronDown className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6] absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                aria-label={t('סינון לפי סמסטר', 'Filter by semester')}
                className="appearance-none bg-[#FCFAF4] dark:bg-[#14251F] border border-[#DFD8CA] dark:border-[#243D33] rounded-xl ps-10 pe-9 py-2.5 text-sm font-medium text-[#112A20] dark:text-[#EAF3EE] shadow-2xs focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635] cursor-pointer"
              >
                {availableSemesters.map((sem) => (
                  <option key={sem} value={sem}>
                    {sem === 'הכל' ? t('הכל', 'All Semesters') : formatSemesterLabel(sem, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Selector Pill */}
            <div className="relative">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <ChevronDown className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6] absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sortMode}
                onChange={(e) =>
                  setSortMode(e.target.value as 'recent' | 'alpha' | 'pages' | 'mastery')
                }
                aria-label={t('מיון קורסים', 'Sort courses')}
                className="appearance-none bg-[#FCFAF4] dark:bg-[#14251F] border border-[#DFD8CA] dark:border-[#243D33] rounded-xl ps-9 pe-8 py-2.5 text-sm font-medium text-[#112A20] dark:text-[#EAF3EE] shadow-2xs focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635] cursor-pointer"
              >
                <option value="recent">{t('מיון: אחרונים', 'Sort: Recent')}</option>
                <option value="mastery">{t('מיון: דורש חזרה', 'Sort: Needs review')}</option>
                <option value="alpha">{t('מיון: א׳–ב׳', 'Sort: A–Z')}</option>
                <option value="pages">{t('מיון: מספר דפים', 'Sort: Page count')}</option>
              </select>
            </div>

            {/* Archive Filter Toggle */}
            {(archivedCount > 0 || showArchived) && (
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  showArchived
                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635]'
                    : 'bg-[#FCFAF4] dark:bg-[#14251F] border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE] hover:border-[#84CC16]'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>
                  {showArchived
                    ? t(`ארכיון (${archivedCount})`, `Archived (${archivedCount})`)
                    : t(`ארכיון · ${archivedCount}`, `Archive · ${archivedCount}`)}
                </span>
              </button>
            )}
          </div>

          {/* Search Input with Sparkle icon */}
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#6B7280] dark:text-[#9AB1A6] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                'חיפוש קורס, נוסחה, חומר או עמוד...',
                'Search course, formula, material or page...',
              )}
              className="w-full bg-[#FCFAF4] dark:bg-[#14251F] border border-[#DFD8CA] dark:border-[#243D33] rounded-xl ps-10 pe-10 py-2.5 text-sm text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E887C] focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635] shadow-2xs"
            />
            <SparkOutlineIcon className="w-4 h-4 absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Grid / List Toggle */}
          <div className="flex items-center bg-[#FCFAF4] dark:bg-[#14251F] border border-[#DFD8CA] dark:border-[#243D33] rounded-xl p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title={t('תצוגת רשת', 'Grid View')}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                  : 'text-[#6B7280] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title={t('תצוגת רשימה', 'List View')}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                  : 'text-[#6B7280] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Deep Search Results Strip (pages, formulas, handwriting, materials) */}
        {deepSearchHits.length > 0 && (
          <div className="rounded-2xl border border-[#D4E6BE] dark:border-[#2A453B] bg-[#F7FBF1] dark:bg-[#11201B] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#093626] dark:text-[#A3E635]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {t(
                    `תוצאות עומק בתוך המחברות והחומרים (${deepSearchHits.length})`,
                    `Deep matches inside notebooks & materials (${deepSearchHits.length})`,
                  )}
                </span>
              </div>
              <span className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                {t('לחיצה קופצת ישירות לעמוד', 'Click to jump directly')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {deepSearchHits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    if (hit.kind === 'material') {
                      onOpenCourseDetail(hit.courseId, 'materials');
                    } else {
                      onSelectHierarchy(
                        hit.courseId,
                        hit.notebookId,
                        hit.topicId,
                        hit.pageIndex,
                      );
                    }
                  }}
                  className="rounded-xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#0D1A15] hover:border-[#84CC16] px-3 py-2 text-start transition-colors cursor-pointer space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                      {hit.title}
                    </span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-[#EEF4E8] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] shrink-0">
                      {hit.kind === 'material'
                        ? t('חומר', 'Material')
                        : hit.kind === 'formula'
                          ? t('נוסחה', 'Formula')
                          : t(`עמ׳ ${(hit.pageIndex ?? 0) + 1}`, `p. ${(hit.pageIndex ?? 0) + 1}`)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                    {hit.breadcrumb}
                  </div>
                  {hit.snippet && (
                    <div className="text-[11px] text-[#6B7280] dark:text-[#7E968A] truncate">
                      {hit.snippet}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Courses Grid / List View */}
        {filteredCourses.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#D3CBB9] dark:border-[#2A453B] bg-white/80 dark:bg-[#11201B]/80 p-10 text-center space-y-3">
            {courses.length === 0 ? (
              <>
                <div className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t('עדיין אין קורסים בספרייה', 'No courses in your library yet')}
                </div>
                <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                  {t(
                    'צרו את הקורס הראשון שלכם או טענו קורסי הדגמה כדי להתחיל לכתוב במחברת.',
                    'Create your first course or load demo courses to start writing.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={openNewModal}
                  className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer hover:bg-[#0C4531] dark:hover:bg-[#BEF264]"
                >
                  {t('+ קורס חדש', '+ New Course')}
                </button>
              </>
            ) : (
              <>
                <div className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t('לא נמצאו קורסים תואמים', 'No matching courses found')}
                </div>
                <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                  {t(
                    'נסו לאפס את סינון הסמסטר או מילת החיפוש כדי לראות את כל הקורסים שלך.',
                    'Try resetting the semester filter or search query to see all courses.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSemesterFilter('הכל');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer hover:bg-[#0C4531] dark:hover:bg-[#BEF264]"
                >
                  {t('איפוס סינון', 'Reset filters')}
                </button>
              </>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => {
              const nbCount = course.notebooks?.length || 1;
              const pageCount = getCourseTotalPageCount(course);
              const spine = course.spineColor || COURSE_SPINE_COLORS[course.coverType];
              const activeNb = getCourseActiveSubNotebook(course);
              const activeTopic = getCourseActiveTopic(course);
              const masteryStats = studyMastery
                ? getCourseMasteryStats(studyMastery, course.id)
                : null;
              const examGoal = proactiveStore?.exams[course.id];
              const examDaysLeft = examGoal ? computeDaysUntilIsoDate(examGoal.examDateIso) : null;

              return (
                <div
                  key={course.id}
                  onClick={() => onOpenCourseDetail(course.id)}
                  className={`group relative bg-notebook-cover rounded-[22px] border border-[#DFD8CA] dark:border-[#243D33] shadow-[0_12px_26px_rgba(9,54,38,0.07)] hover:shadow-[0_18px_36px_rgba(9,54,38,0.13)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.35)] hover:-translate-y-0.5 transition-all duration-200 p-5 text-center cursor-pointer flex flex-col justify-between min-h-[260px] ${
                    menuCourseId === course.id ? 'z-30' : ''
                  }`}
                >
                  <div
                    className="absolute top-0 bottom-0 end-0 w-3.5 shadow-inner rounded-e-[22px]"
                    style={{ backgroundColor: spine }}
                    aria-hidden="true"
                  />

                  <div className="relative flex items-center justify-between pe-4 gap-1">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {course.code && (
                        <span className="text-[11px] font-mono-num text-[#6B7280] dark:text-[#9AB1A6] px-1">
                          {course.code}
                        </span>
                      )}
                      {examDaysLeft !== null && examDaysLeft >= 0 && examDaysLeft <= 60 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full font-mono-num ${
                            examDaysLeft <= 7
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                          }`}
                        >
                          {examDaysLeft === 0
                            ? t('מבחן היום!', 'Exam today!')
                            : t(`מבחן בעוד ${examDaysLeft} י׳`, `Exam in ${examDaysLeft}d`)}
                        </span>
                      )}
                      {masteryStats && masteryStats.attempts > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-mono-num">
                          {masteryStats.masteryScore}%
                        </span>
                      )}
                    </div>

                    <div
                      className="relative"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setMenuCourseId((cur) => (cur === course.id ? null : course.id))
                        }
                        title={t('אפשרויות קורס', 'Course options')}
                        className="p-1.5 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-white/75 dark:hover:bg-[#1A3028] hover:text-[#093626] dark:hover:text-[#EAF3EE] cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {menuCourseId === course.id && (
                        <div className="absolute end-0 top-full mt-1 z-30 w-48 rounded-xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-xl p-1.5 text-start space-y-0.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(course)}
                            className="w-full px-3 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                          >
                            {t('עריכת שם וצבע שדרה', 'Edit title & spine color')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuCourseId(null);
                              onUpdateCourseMeta(course.id, { archived: !course.archived });
                            }}
                            className="w-full px-3 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] flex items-center gap-1.5 text-start cursor-pointer"
                          >
                            {course.archived ? (
                              <>
                                <ArchiveRestore className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                                <span>{t('שחזר מארכיון', 'Unarchive course')}</span>
                              </>
                            ) : (
                              <>
                                <Archive className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                                <span>{t('העבר לארכיון', 'Archive course')}</span>
                              </>
                            )}
                          </button>
                          {onDuplicateCourse && (
                            <button
                              type="button"
                              onClick={() => {
                                setMenuCourseId(null);
                                onDuplicateCourse(course.id);
                              }}
                              className="w-full px-3 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] flex items-center gap-1.5 text-start cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                              <span>{t('שכפל קורס', 'Duplicate course')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setMenuCourseId(null);
                              exportCourseAsJson(course);
                            }}
                            className="w-full px-3 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] flex items-center gap-1.5 text-start cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                            <span>{t('ייצוא גיבוי קורס', 'Export course backup')}</span>
                          </button>
                          {courses.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMenuCourseId(null);
                                onDeleteCourse(course.id);
                              }}
                              className="w-full px-3 py-1.5 rounded-lg text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-1.5 text-start cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t('מחק קורס', 'Delete course')}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pe-3 space-y-2 py-1">
                    <h2 className="text-xl font-bold text-[#0B2A1E] dark:text-[#F0F7F3] group-hover:text-[#093626] dark:group-hover:text-[#A3E635]">
                      {course.title}
                    </h2>
                    <div className="py-1">
                      <CourseCoverIllustration type={course.coverType} />
                    </div>
                  </div>

                  <div className="pe-3 space-y-2.5">
                    <div className="flex items-center justify-center gap-1.5 text-xs text-[#4B5E55] dark:text-[#B4C8BE] font-mono-num">
                      <BookOpen className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                      <span>
                        {t(
                          `${nbCount} מחברות · ${pageCount} דפים`,
                          `${nbCount} notebooks · ${pageCount} pages`,
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectHierarchy(
                            course.id,
                            activeNb?.id,
                            activeTopic?.id,
                            course.activePageIndex || 0,
                          );
                        }}
                        title={
                          activeTopic
                            ? t(`המשך ב: ${activeTopic.title}`, `Resume: ${activeTopic.title}`)
                            : t('המשך במחברת', 'Resume notebook')
                        }
                        className="flex-1 py-2.5 px-3 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <PenLine className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{t('המשך במחברת', 'Resume')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenCourseDetail(course.id);
                        }}
                        className="py-2.5 px-3 rounded-xl bg-white/90 dark:bg-[#14251F] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border border-[#DFD8CA] dark:border-[#243D33] text-[#093626] dark:text-[#ECFDF5] text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                      >
                        <span>{t('קורס', 'Hub')}</span>
                        <Play className={`w-3 h-3 ${isRtl ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={openNewModal}
              className="rounded-[22px] border-2 border-dashed border-[#D4CFC2] dark:border-[#2A453B] bg-[#FAF8F2]/60 dark:bg-[#11201B]/60 hover:bg-[#F1F6EB]/80 dark:hover:bg-[#193529]/80 hover:border-[#84CC16] transition-all min-h-[260px] flex flex-col items-center justify-center gap-3 cursor-pointer group p-6"
            >
              <div className="relative w-14 h-14 rounded-full bg-[#E6EFE2] dark:bg-[#193529] group-hover:bg-[#DCE9D6] dark:group-hover:bg-[#214535] flex items-center justify-center transition-colors">
                <Plus className="w-6 h-6 text-[#093626] dark:text-[#A3E635]" />
                <span className="absolute -top-2 -end-1 text-[#84CC16] text-xs font-bold">✦</span>
              </div>
              <span className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('הוסף קורס', 'Add Course')}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCourses.map((course) => {
              const nbCount = course.notebooks?.length || 1;
              const pageCount = getCourseTotalPageCount(course);
              const spine = course.spineColor || COURSE_SPINE_COLORS[course.coverType];
              const activeNb = getCourseActiveSubNotebook(course);
              const activeTopic = getCourseActiveTopic(course);
              const masteryStats = studyMastery
                ? getCourseMasteryStats(studyMastery, course.id)
                : null;
              const examGoal = proactiveStore?.exams[course.id];
              const examDaysLeft = examGoal ? computeDaysUntilIsoDate(examGoal.examDateIso) : null;

              return (
                <div
                  key={course.id}
                  onClick={() => onOpenCourseDetail(course.id)}
                  className="bg-white/95 dark:bg-[#11201B] rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:border-[#84CC16] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-4">
                    <span
                      className="w-2.5 h-10 rounded-full shrink-0"
                      style={{ backgroundColor: spine }}
                    />
                    <div className="text-start space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{course.title}</h2>
                        {examDaysLeft !== null && examDaysLeft >= 0 && examDaysLeft <= 60 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200 font-mono-num">
                            {examDaysLeft === 0
                              ? t('מבחן היום!', 'Exam today!')
                              : t(`מבחן בעוד ${examDaysLeft} י׳`, `Exam in ${examDaysLeft}d`)}
                          </span>
                        )}
                        {masteryStats && masteryStats.attempts > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-mono-num">
                            {t(`שליטה ${masteryStats.masteryScore}%`, `Mastery ${masteryStats.masteryScore}%`)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#6B7280] dark:text-[#9AB1A6] font-mono-num">
                        {course.code ? `${course.code} · ` : ''}
                        {formatSemesterLabel(course.semester, lang)} ·{' '}
                        {t(
                          `${nbCount} מחברות · ${pageCount} דפים`,
                          `${nbCount} notebooks · ${pageCount} pages`,
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => openEditModal(course)}
                      className="px-3 py-1.5 rounded-lg border border-[#DFD8CA] dark:border-[#2A453B] text-xs text-[#374B42] dark:text-[#C4D6CD] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      {t('ערוך', 'Edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateCourseMeta(course.id, { archived: !course.archived })}
                      title={course.archived ? t('שחזר מארכיון', 'Unarchive') : t('העבר לארכיון', 'Archive')}
                      className="p-1.5 rounded-lg border border-[#DFD8CA] dark:border-[#2A453B] text-[#374B42] dark:text-[#C4D6CD] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      {course.archived ? (
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {onDuplicateCourse && (
                      <button
                        type="button"
                        onClick={() => onDuplicateCourse(course.id)}
                        title={t('שכפל קורס', 'Duplicate course')}
                        className="p-1.5 rounded-lg border border-[#DFD8CA] dark:border-[#2A453B] text-[#374B42] dark:text-[#C4D6CD] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => exportCourseAsJson(course)}
                      title={t('ייצוא גיבוי קורס', 'Export course backup')}
                      className="p-1.5 rounded-lg border border-[#DFD8CA] dark:border-[#2A453B] text-[#374B42] dark:text-[#C4D6CD] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {courses.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCourse(course.id)}
                        title={t('מחק קורס', 'Delete course')}
                        className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onSelectHierarchy(
                          course.id,
                          activeNb?.id,
                          activeTopic?.id,
                          course.activePageIndex || 0,
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                      <span>{t('המשך במחברת', 'Resume')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCourseDetail(course.id)}
                      className="px-3.5 py-2 rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] text-[#093626] dark:text-[#ECFDF5] text-xs font-semibold cursor-pointer"
                    >
                      {t('פתח קורס', 'Open Hub')}
                    </button>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={openNewModal}
              className="w-full rounded-2xl border-2 border-dashed border-[#D4CFC2] dark:border-[#2A453B] bg-[#FAF8F2]/60 dark:bg-[#11201B]/60 hover:bg-[#F1F6EB]/80 dark:hover:bg-[#193529]/80 hover:border-[#84CC16] px-5 py-3.5 flex items-center justify-center gap-2 text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>{t('הוסף קורס חדש', 'Add New Course')}</span>
            </button>
          </div>
        )}

        {/* Bottom "נפתחו לאחרונה" Horizontal 3-Card Strip matching PDF Page 1 */}
        <section className="space-y-3.5 pt-2">
          <div className="flex items-center gap-2 text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
            <Clock className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
            <h2>{t('נפתחו לאחרונה', 'Recently Opened')}</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {recentEntries.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  onSelectHierarchy(item.course.id, item.notebookId, item.topicId, item.pageIndex)
                }
                className="bg-white/95 dark:bg-[#11201B] hover:bg-[#FAFBF7] dark:hover:bg-[#172B24] border border-[#E2DDD0] dark:border-[#243D33] hover:border-[#84CC16] rounded-2xl p-3.5 flex items-center justify-between gap-3.5 text-start transition-all shadow-2xs cursor-pointer"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">{item.title}</div>
                  <div className="flex items-center gap-1.5 text-xs text-[#4B5E55] dark:text-[#B4C8BE] truncate">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{
                        backgroundColor:
                          item.course.spineColor || COURSE_SPINE_COLORS[item.course.coverType],
                      }}
                    />
                    <span className="truncate">{item.course.title}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280] dark:text-[#9AB1A6]">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span>{item.dateLabel}</span>
                    {item.pageIndex > 0 && (
                      <span className="font-mono-num text-[#65A30D] dark:text-[#A3E635]">
                        · {t(`עמ׳ ${item.pageIndex + 1}`, `p. ${item.pageIndex + 1}`)}
                      </span>
                    )}
                  </div>
                </div>

                <RecentCardThumbnail
                  coverType={item.course.coverType}
                  formula={item.formula}
                />
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Add / Edit Course Modal */}
      {modalCourseId && (
        <div
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalCourseId(null)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {modalCourseId === 'new'
                  ? t('הוספת קורס חדש', 'Add New Course')
                  : t('עריכת פרטי קורס', 'Edit Course Details')}
              </h3>
              <button
                type="button"
                onClick={() => setModalCourseId(null)}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="space-y-4">
              {modalCourseId === 'new' && (
                <div className="rounded-xl border border-[#D4E6BE] dark:border-[#2A453B] bg-[#F6FBF0] dark:bg-[#0D1A15] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#093626] dark:text-[#A3E635]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {t(
                          'אדריכל סילבוס בקליק (אופציונלי)',
                          '1-Click Syllabus Architect (optional)',
                        )}
                      </span>
                    </div>
                    <input
                      ref={syllabusFileInputRef}
                      type="file"
                      accept=".pdf,.txt,.md,application/pdf,text/plain"
                      className="hidden"
                      onChange={handleSyllabusFileUpload}
                    />
                    <button
                      type="button"
                      disabled={isReadingSyllabus}
                      onClick={() => syllabusFileInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[11px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
                    >
                      <FileText className="w-3 h-3" />
                      <span>
                        {isReadingSyllabus
                          ? t('קורא סילבוס...', 'Reading syllabus...')
                          : t('העלאת PDF / TXT', 'Upload PDF / TXT')}
                      </span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={formSyllabusText}
                    onChange={(e) => applyParsedSyllabusToForm(e.target.value)}
                    placeholder={t(
                      'הדביקו כאן סילבוס (או העלו PDF) — המערכת תבנה אוטומטית את כל עץ ההרצאות, התרגולים ותאריך המבחן...',
                      'Paste syllabus text (or upload PDF) — automatically builds all weekly lecture topics & exam date...',
                    )}
                    className="w-full rounded-lg border border-[#D8D2C5] dark:border-[#243D33] bg-white dark:bg-[#11201B] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E887C] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635] resize-none"
                  />
                  {syllabusPreviewCount > 0 && (
                    <div className="text-[11px] font-semibold text-[#28501F] dark:text-[#A3E635]">
                      {formExamDateIso
                        ? t(
                            `✓ זוהו ${syllabusPreviewCount} נושאי הרצאה + תאריך מבחן (${formExamDateIso}) — ייווצרו אוטומטית`,
                            `✓ Detected ${syllabusPreviewCount} lecture topics + exam date (${formExamDateIso})`,
                          )
                        : t(
                            `✓ זוהו ${syllabusPreviewCount} נושאי הרצאה מהסילבוס — ייווצרו אוטומטית`,
                            `✓ Detected ${syllabusPreviewCount} lecture topics from syllabus`,
                          )}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                  {t('שם הקורס', 'Course Name')}
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={t('לדוגמה: פיזיקה קוונטית 1', 'e.g., Quantum Physics 1')}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E887C] px-3.5 py-2 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                  {t('תיאור / תת-כותרת', 'Subtitle / Description')}
                </label>
                <input
                  type="text"
                  value={formSubtitle}
                  onChange={(e) => setFormSubtitle(e.target.value)}
                  placeholder={t('לדוגמה: מרצה פרופ׳ כהן · הרצאות ותרגולים', 'e.g., Prof. Cohen · Lectures & recitations')}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E887C] px-3.5 py-2 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                    {t('קוד קורס', 'Course Code')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="361-1-1071"
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] px-3 py-2 text-sm text-left font-mono-num focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                    {t('סמסטר', 'Semester')}
                  </label>
                  <input
                    type="text"
                    list="ketav-semester-suggestions"
                    value={formSemester}
                    onChange={(e) => setFormSemester(e.target.value)}
                    placeholder={t("סמסטר א' תשפ\"ז", 'Fall 2026')}
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] px-3 py-2 text-sm bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                  />
                  <datalist id="ketav-semester-suggestions">
                    <option value="סמסטר א'" />
                    <option value="סמסטר ב'" />
                    <option value="סמסטר קיץ" />
                    <option value="סמסטר א' תשפ&quot;ו" />
                    <option value="סמסטר ב' תשפ&quot;ו" />
                    <option value="Fall 2026" />
                    <option value="Spring 2027" />
                  </datalist>
                </div>
              </div>

              {modalCourseId === 'new' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                    {t('תאריך מבחן (מועד א׳ — אופציונלי)', 'Exam Date (optional)')}
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    value={formExamDateIso}
                    onChange={(e) => setFormExamDateIso(e.target.value)}
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] px-3 py-2 text-sm font-mono-num focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                  {t('צבע שדרת המחברת', 'Notebook Spine Color')}
                </label>
                <div className="flex items-center gap-2.5">
                  {SPINE_PALETTE.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setFormSpineColor(col)}
                      className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                        formSpineColor === col ? 'ring-2 ring-offset-2 dark:ring-offset-[#11201B] ring-[#093626] dark:ring-[#A3E635] scale-110' : ''
                      }`}
                      style={{ backgroundColor: col }}
                      aria-label={t(`צבע ${col}`, `Color ${col}`)}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                  {t('איור כריכה', 'Cover Illustration')}
                </label>
                <div className="grid grid-cols-3 gap-1.5 text-xs">
                  {COVER_OPTIONS.map((opt) => (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setFormCoverType(opt.type)}
                      className={`py-2 px-2 rounded-xl border cursor-pointer transition-colors ${
                        formCoverType === opt.type
                          ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] font-semibold'
                          : 'bg-[#FAF9F5] dark:bg-[#0D1A15] border-[#E2DDD0] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE]'
                      }`}
                    >
                      {t(opt.labelHe, opt.labelEn)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCourseId(null)}
                  className="px-4 py-2 rounded-xl text-sm text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-sm font-semibold hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] cursor-pointer"
                >
                  {modalCourseId === 'new'
                    ? t('צור קורס', 'Create Course')
                    : t('שמור שינויים', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
