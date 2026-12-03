import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  FileDown,
  FileText,
  Folder,
  FolderUp,
  HelpCircle,
  Layers,
  Loader2,
  MoreHorizontal,
  Pencil,
  PenLine,
  Pin,
  Play,
  Plus,
  Search,
  Sigma,
  Sparkles,
  Star,
  Tag,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatRelativeDateLabel,
  formatSemesterLabel,
  getTopicTagLabel,
  useLanguage,
} from '../i18n/LanguageContext';
import type {
  CourseCoverType,
  CourseMaterial,
  CourseNotebook,
  SubNotebookCoverKind,
  TopicTag,
} from '../types';
import {
  getCourseActiveSubNotebook,
  getCourseActiveTopic,
  getNotebookPageCount,
} from '../data/initialData';
import {
  getActiveDirectCredentials,
  runDirectConvertDocument,
} from '../engine/userAiProviders';
import { serializePageText } from '../engine/notebookIntelligence';
import {
  isPdfFile,
  MAX_HEAVY_PDF_BYTES,
  MAX_IMAGE_FILE_BYTES,
  preparePdfForAiConversion,
} from '../engine/pdfProcessor';
import { saveCourseMaterialFile } from '../engine/courseMaterialStorage';
import { extractCourseFormulaSheet } from '../engine/examGenerator';
import { searchAllNotebooks } from '../engine/globalSearch';
import { scanCourseMarginMarks } from '../engine/marginMarksScanner';
import {
  buildCourseExamPlan,
  computeDaysUntilIsoDate,
  detectPageGap,
  type ProactiveStore,
} from '../engine/proactiveIntelligence';
import {
  getActiveWeakConceptsForCourse,
  getCourseMasteryStats,
  getErrorTypeHebrewLabel,
  getRecommendedDifficulty,
  type StudyMasteryStore,
} from '../engine/studyMastery';
import {
  SparkIcon,
  SubNotebookIllustration,
} from '../components/KetavBrand';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';

interface CourseDetailScreenProps {
  course: CourseNotebook;
  coursesCount: number;
  dnaStore?: HandwritingDNAStore;
  studyMastery?: StudyMasteryStore;
  proactiveStore?: ProactiveStore;
  initialTab?: 'notebooks' | 'topics' | 'materials' | 'practice';
  onConsumeInitialTab?: () => void;
  onUpsertExamDate?: (courseId: string, examDateIso: string, label?: string) => void;
  onRemoveExamDate?: (courseId: string) => void;
  onToggleExamPlanTask?: (taskId: string) => void;
  onBackToLibrary: () => void;
  onSelectHierarchy: (
    courseId: string,
    notebookId?: string,
    topicId?: string,
    pageIndex?: number,
    initialAiScope?: 'page' | 'notebook' | 'materials',
  ) => void;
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
  onDeleteCourse: (courseId: string, onAfterDelete?: () => void) => boolean | void;
  onAddSubNotebook: (
    courseId: string,
    title: string,
    coverKind: SubNotebookCoverKind,
    spineColor: string,
  ) => void;
  onRenameSubNotebook: (courseId: string, notebookId: string, title: string) => void;
  onDeleteSubNotebook: (courseId: string, notebookId: string) => void;
  onAddTopic: (
    courseId: string,
    notebookId: string,
    title: string,
    tag: TopicTag,
    openInEditor?: boolean,
  ) => void;
  onUpdateTopic: (
    courseId: string,
    notebookId: string,
    topicId: string,
    patch: { title?: string; tag?: TopicTag; pinned?: boolean },
  ) => void;
  onDeleteTopic: (courseId: string, notebookId: string, topicId: string) => void;
  onMoveTopic?: (
    courseId: string,
    fromNotebookId: string,
    topicId: string,
    toNotebookId: string,
  ) => void;
  onUploadCourseMaterial: (
    courseId: string,
    material: Omit<CourseMaterial, 'id' | 'uploadedDateLabel'> & { id?: string },
  ) => void;
  onDeleteCourseMaterial: (courseId: string, materialId: string) => void;
  onConvertMaterial: (courseId: string, material: CourseMaterial) => void;
  onOpenMaterialInSplit?: (courseId: string, materialId: string) => void;
  onOpenMaterialAsPdfTopic?: (
    courseId: string,
    material: CourseMaterial,
    range?: { startPage?: number; endPage?: number },
  ) => Promise<boolean>;
  onStartPracticeTopic: (
    courseId: string,
    pageNotes: string,
    topic: string,
    targetWeakConcept?: string,
  ) => void;
  onOpenExamMode?: (initialTab?: 'cheatsheet' | 'flashcards' | 'exam') => void;
}

const TAG_COLORS: Record<TopicTag, string> = {
  בסיסי: 'bg-[#E5F0DC] text-[#28501F] border-[#C5DBA8] dark:bg-[#193529] dark:text-[#A3E635] dark:border-[#34614A]',
  חשוב: 'bg-[#F8EAD2] text-[#7D4B16] border-[#E7C998] dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/70',
  מתקדם: 'bg-[#ECE7F6] text-[#4C367C] border-[#D3C6EB] dark:bg-violet-950/50 dark:text-violet-200 dark:border-violet-800/70',
};

const SUB_COVER_KIND_OPTIONS: Array<{
  kind: SubNotebookCoverKind;
  labelHe: string;
  labelEn: string;
  color: string;
}> = [
  { kind: 'lectures', labelHe: 'הרצאות', labelEn: 'Lectures', color: '#DC7B42' },
  { kind: 'recitations', labelHe: 'תרגולים', labelEn: 'Recitations', color: '#A8BA90' },
  { kind: 'summaries', labelHe: 'סיכומים', labelEn: 'Summaries', color: '#DDB055' },
  { kind: 'exam', labelHe: 'הכנה לבוחן', labelEn: 'Exam Prep', color: '#5F7D65' },
];

export function CourseDetailScreen({
  course,
  coursesCount,
  dnaStore,
  studyMastery,
  proactiveStore,
  initialTab,
  onConsumeInitialTab,
  onUpsertExamDate,
  onRemoveExamDate,
  onToggleExamPlanTask,
  onBackToLibrary,
  onSelectHierarchy,
  onUpdateCourseMeta,
  onDeleteCourse,
  onAddSubNotebook,
  onRenameSubNotebook,
  onDeleteSubNotebook,
  onAddTopic,
  onUpdateTopic,
  onDeleteTopic,
  onMoveTopic,
  onUploadCourseMaterial,
  onDeleteCourseMaterial,
  onConvertMaterial,
  onOpenMaterialInSplit,
  onOpenMaterialAsPdfTopic,
  onStartPracticeTopic,
  onOpenExamMode,
}: CourseDetailScreenProps) {
  const { lang, isRtl, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'notebooks' | 'topics' | 'materials' | 'practice'>(
    initialTab || 'notebooks',
  );
  const [courseSearch, setCourseSearch] = useState('');
  const [exportingFolderId, setExportingFolderId] = useState<string | null>(null);
  const handleExportFolderPdf = async (nb: NonNullable<CourseNotebook['notebooks']>[number]) => {
    if (!dnaStore || exportingFolderId) return;
    setExportingFolderId(nb.id);
    try {
      const { exportCourseSubNotebookAsStyledPdf } = await import('../engine/exportPage');
      await exportCourseSubNotebookAsStyledPdf({
        courseTitle: course.title,
        subNotebook: nb,
        dna: dnaStore,
        includeCoverPage: true,
      });
    } catch (err) {
      console.error('Folder PDF export failed:', err);
    } finally {
      setExportingFolderId(null);
    }
  };
  const [isExtractingMaterial, setIsExtractingMaterial] = useState(false);
  const [renderingPdfMaterialId, setRenderingPdfMaterialId] = useState<string | null>(null);
  const [pdfRangeModalMaterial, setPdfRangeModalMaterial] = useState<CourseMaterial | null>(null);
  const [pdfRangeStart, setPdfRangeStart] = useState(1);
  const [pdfRangeEnd, setPdfRangeEnd] = useState(20);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showCourseMenu, setShowCourseMenu] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showEditCourseModal, setShowEditCourseModal] = useState(false);
  const [showNewNbModal, setShowNewNbModal] = useState(false);
  const [showNewTopicModal, setShowNewTopicModal] = useState(false);
  const [showMarginMarksPanel, setShowMarginMarksPanel] = useState(false);
  const [showExamPlanPanel, setShowExamPlanPanel] = useState(false);
  const [examDateDraft, setExamDateDraft] = useState(
    proactiveStore?.exams[course.id]?.examDateIso || '',
  );
  const [previewMaterial, setPreviewMaterial] = useState<CourseMaterial | null>(null);
  const [nbMenuId, setNbMenuId] = useState<string | null>(null);
  const [topicMenuId, setTopicMenuId] = useState<string | null>(null);
  const [renamingNbId, setRenamingNbId] = useState<string | null>(null);
  const [renameNbDraft, setRenameNbDraft] = useState('');
  const [renamingTopicId, setRenamingTopicId] = useState<string | null>(null);
  const [renameTopicDraft, setRenameTopicDraft] = useState('');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      onConsumeInitialTab?.();
    }
  }, [initialTab, onConsumeInitialTab]);

  useEffect(() => {
    setExamDateDraft(proactiveStore?.exams[course.id]?.examDateIso || '');
  }, [course.id, proactiveStore?.exams]);

  // Edit course form state
  const [editTitle, setEditTitle] = useState(course.title);
  const [editSubtitle, setEditSubtitle] = useState(course.subtitle || '');
  const [editCode, setEditCode] = useState(course.code || '');
  const [editSemester, setEditSemester] = useState(course.semester || "סמסטר א'");

  // New Sub-Notebook modal state
  const [newNbTitle, setNewNbTitle] = useState('');
  const [newNbKind, setNewNbKind] = useState<SubNotebookCoverKind>('lectures');
  const [newNbColor, setNewNbColor] = useState('#DC7B42');

  // New Topic modal state
  const [newTopicTitle, setNewTopicTitle] = useState('');
  const [newTopicNbId, setNewTopicNbId] = useState(course.notebooks?.[0]?.id || '');
  const [newTopicTag, setNewTopicTag] = useState<TopicTag>('חשוב');

  const materialFileInputRef = useRef<HTMLInputElement | null>(null);

  const q = courseSearch.trim().toLowerCase();
  const notebooks = course.notebooks || [];
  const activeNb = getCourseActiveSubNotebook(course);
  const activeTopic = getCourseActiveTopic(course);

  const masteryStats = useMemo(
    () => (studyMastery ? getCourseMasteryStats(studyMastery, course.id) : null),
    [studyMastery, course.id],
  );
  const weakConcepts = useMemo(
    () => (studyMastery ? getActiveWeakConceptsForCourse(studyMastery, course.id) : []),
    [studyMastery, course.id],
  );
  const recommendedDifficulty = useMemo(
    () => (masteryStats ? getRecommendedDifficulty(masteryStats) : 'application'),
    [masteryStats],
  );
  const examGoal = proactiveStore?.exams[course.id];
  const examDaysLeft = examGoal ? computeDaysUntilIsoDate(examGoal.examDateIso) : null;
  const examPlan = useMemo(
    () =>
      examGoal && proactiveStore
        ? buildCourseExamPlan(
            course,
            examGoal,
            studyMastery || {
              courses: {},
              weakConcepts: [],
              totalFlashcardsReviewed: 0,
            },
            proactiveStore.preferences.completedPlanTaskIds,
            lang,
          )
        : null,
    [course, examGoal, proactiveStore, studyMastery, lang],
  );
  const courseMarginMarks = useMemo(
    () => scanCourseMarginMarks(course, isRtl),
    [course, isRtl],
  );
  const courseFormulaCount = useMemo(
    () => extractCourseFormulaSheet(course, lang).totalFormulas,
    [course, lang],
  );
  const deepCourseHits = useMemo(() => {
    if (courseSearch.trim().length < 2) return [];
    return searchAllNotebooks([course], courseSearch.trim()).slice(0, 8);
  }, [course, courseSearch]);

  const filteredNotebooks = useMemo(() => {
    if (!q) return notebooks;
    return notebooks.filter(
      (nb) =>
        nb.title.toLowerCase().includes(q) ||
        nb.topics.some((tItem) => tItem.title.toLowerCase().includes(q)),
    );
  }, [notebooks, q]);

  const allTopicsFlat = useMemo(() => {
    const rows = notebooks.flatMap((nb) =>
      nb.topics.map((tItem) => ({
        topic: tItem,
        notebook: nb,
      })),
    );
    const sorted = rows.sort((a, b) => {
      const pinDiff = Number(Boolean(b.topic.pinned)) - Number(Boolean(a.topic.pinned));
      if (pinDiff !== 0) return pinDiff;
      return (b.topic.updatedAt || 0) - (a.topic.updatedAt || 0);
    });
    if (!q) return sorted;
    return sorted.filter(
      ({ topic, notebook }) =>
        topic.title.toLowerCase().includes(q) ||
        notebook.title.toLowerCase().includes(q) ||
        topic.tag.toLowerCase().includes(q) ||
        topic.pages.some((p) => p.title.toLowerCase().includes(q)),
    );
  }, [notebooks, q]);

  const materials = course.materials || [];
  const filteredMaterials = useMemo(() => {
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        (m.fullExtractedText || '').toLowerCase().includes(q),
    );
  }, [materials, q]);

  const highlightedTopicRow = useMemo(() => {
    return (
      allTopicsFlat.find((r) => r.topic.tag === 'חשוב') ||
      allTopicsFlat.find((r) => r.topic.pinned) ||
      allTopicsFlat[0]
    );
  }, [allTopicsFlat]);

  const handleMaterialUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    const isPdf = isPdfFile(file);
    const maxBytes = isPdf ? MAX_HEAVY_PDF_BYTES : MAX_IMAGE_FILE_BYTES;
    if (file.size > maxBytes) {
      setUploadError(
        isPdf
          ? t(
              'קובץ ה-PDF גדול מדי (מעל 100MB). ניתן לפצל לקובץ קטן יותר.',
              'The PDF file is too large (over 100MB). Try splitting it into a smaller file.',
            )
          : t(
              'הקובץ גדול מדי (עד 12MB לתמונה/טקסט). נסו קובץ קטן יותר.',
              'File is too large (up to 12MB for images/text). Try a smaller file.',
            ),
      );
      e.target.value = '';
      return;
    }

    const materialId = `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const isTextLike = file.type.startsWith('text/') || /\.(txt|md)$/i.test(file.name);
    const isImage = file.type.startsWith('image/');
    const kind: CourseMaterial['kind'] = isPdf ? 'pdf' : 'slides';

    // Persist original binary/image in IndexedDB so Split-Pane & Write-on-PDF work seamlessly
    let storedBinary = false;
    if (isPdf || isImage) {
      storedBinary = await saveCourseMaterialFile(materialId, file);
    }

    if (isPdf) {
      e.target.value = '';
      setActiveTab('materials');
      setIsExtractingMaterial(true);
      let extractedSummary = t(
        `קובץ PDF (${(file.size / (1024 * 1024)).toFixed(1)} MB) — זמין לעיון במסך מפוצל, לכתיבה ישירה על השקפים ולהמרה לכתב היד שלך.`,
        `PDF file (${(file.size / (1024 * 1024)).toFixed(1)} MB) — ready for visual split-pane, writing on slides, and handwriting conversion.`,
      );
      let fullExtractedText = '';
      let numPages = 1;

      try {
        const prepared = await preparePdfForAiConversion(file, {
          startPage: 1,
          endPage: 30,
          maxChars: 24000,
        });
        numPages = prepared.numPages;
        if (prepared.documentText.trim()) {
          fullExtractedText = prepared.documentText.trim().slice(0, 24000);
          const pagesBadge = t(`${prepared.numPages} עמודים`, `${prepared.numPages} pages`);
          extractedSummary = `[${pagesBadge}] ${prepared.documentText
            .replace(/--- עמוד \d+ ---/g, '')
            .trim()
            .slice(0, 620)}`;
        }
        const directCreds = getActiveDirectCredentials();
        if (directCreds) {
          try {
            const data = await runDirectConvertDocument({
              creds: directCreds,
              fileName: file.name,
              documentText: prepared.documentText,
              imageBase64: prepared.imageBase64,
              lang,
            });
            const formulaPrefix = t('נוסחה: ', 'Formula: ');
            const summaryParts = [
              data.title,
              data.introParagraph,
              data.equation ? `${formulaPrefix}${data.equation}` : '',
              data.detailParagraph,
            ]
              .filter(Boolean)
              .join(' · ');
            if (summaryParts) {
              const pagesBadge = t(`${prepared.numPages} עמודים`, `${prepared.numPages} pages`);
              extractedSummary = `[${pagesBadge}] ${summaryParts}`.slice(0, 650);
              if (!fullExtractedText) {
                fullExtractedText = [
                  data.title,
                  data.introParagraph,
                  data.equation,
                  data.detailParagraph,
                ]
                  .filter(Boolean)
                  .join('\n\n');
              }
            }
          } catch {
            // Keep clean local PDF text summary when direct provider fails
          }
        }
      } catch (err) {
        setUploadError(
          err instanceof Error
            ? err.message
            : t('אירעה שגיאה בעיבוד קובץ ה-PDF.', 'An error occurred while processing the PDF file.'),
        );
        return;
      } finally {
        setIsExtractingMaterial(false);
      }

      onUploadCourseMaterial(course.id, {
        id: materialId,
        title: file.name,
        kind,
        summary: extractedSummary,
        fullExtractedText: fullExtractedText || extractedSummary,
        pageCount: numPages,
        hasStoredBinary: storedBinary,
        mimeType: file.type || 'application/pdf',
        fileName: file.name,
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const resultStr = typeof reader.result === 'string' ? reader.result : '';
      setActiveTab('materials');
      setIsExtractingMaterial(true);

      let extractedSummary =
        isTextLike && resultStr.trim()
          ? resultStr.trim().slice(0, 520)
          : t(
              `תמונה / שקף שהועלה (${Math.max(1, Math.round(file.size / 1024))} KB) — נשמר לצפייה במסך מפוצל ולהמרה לכתב היד שלך.`,
              `Uploaded image / slide (${Math.max(1, Math.round(file.size / 1024))} KB) — saved for visual split-pane & handwriting conversion.`,
            );
      let fullExtractedText = isTextLike ? resultStr.trim().slice(0, 24000) : '';

      try {
        const directCreds = getActiveDirectCredentials();
        if (directCreds) {
          const data = await runDirectConvertDocument({
            creds: directCreds,
            fileName: file.name,
            documentText: isTextLike
              ? resultStr.slice(0, 6000)
              : t(
                  `חלץ את עיקרי הנושאים, ההגדרות והנוסחה המרכזית מתוך חומר הקורס "${file.name}" עבור הקורס ${course.title}.`,
                  `Extract the main topics, definitions, and key formula from course material "${file.name}" for the course ${course.title}.`,
                ),
            imageBase64: !isTextLike ? resultStr : undefined,
            lang,
          });
          const formulaPrefix = t('נוסחה: ', 'Formula: ');
          const summaryParts = [
            data.title,
            data.introParagraph,
            data.equation ? `${formulaPrefix}${data.equation}` : '',
            data.detailParagraph,
          ]
            .filter(Boolean)
            .join(' · ');
          if (summaryParts) {
            extractedSummary = summaryParts.slice(0, 650);
            if (!fullExtractedText) {
              fullExtractedText = [
                data.title,
                data.introParagraph,
                data.equation,
                data.detailParagraph,
              ]
                .filter(Boolean)
                .join('\n\n');
            }
          }
        }
      } catch {
        // Keep graceful local summary when no direct AI key is active
      } finally {
        setIsExtractingMaterial(false);
      }

      onUploadCourseMaterial(course.id, {
        id: materialId,
        title: file.name,
        kind,
        summary: extractedSummary,
        fullExtractedText: fullExtractedText || extractedSummary,
        hasStoredBinary: storedBinary,
        mimeType: file.type || (isTextLike ? 'text/plain' : 'image/png'),
        fileName: file.name,
        previewDataUrl: isImage && resultStr.length < 350_000 ? resultStr : undefined,
      });
    };
    reader.onerror = () => {
      setUploadError(t('אירעה שגיאה בקריאת הקובץ מהמכשיר.', 'An error occurred reading the file from your device.'));
    };

    if (isTextLike) {
      reader.readAsText(file);
    } else {
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleTriggerWriteOnPdf = async (
    mat: CourseMaterial,
    range?: { startPage?: number; endPage?: number },
  ) => {
    if (!onOpenMaterialAsPdfTopic) return;
    setRenderingPdfMaterialId(mat.id);
    try {
      const ok = await onOpenMaterialAsPdfTopic(course.id, mat, range);
      if (!ok) {
        setUploadError(
          t(
            'לא נמצא קובץ ה-PDF המקורי בדפדפן זה. העלו אותו מחדש כדי לכתוב ישירות על השקפים.',
            'Original PDF binary not found in this browser. Re-upload it to write directly on slides.',
          ),
        );
      }
    } finally {
      setRenderingPdfMaterialId(null);
    }
  };

  return (
    <div
      className="flex-1 bg-ketav-page min-h-screen overflow-y-auto px-5 sm:px-8 lg:px-10 py-6"
      onClick={() => {
        setShowCourseMenu(false);
        setShowAddMenu(false);
        setNbMenuId(null);
        setTopicMenuId(null);
      }}
    >
      <input
        ref={materialFileInputRef}
        type="file"
        accept=".pdf,application/pdf,.txt,text/plain,.md,text/markdown,image/*"
        onChange={handleMaterialUpload}
        className="hidden"
      />

      <div className="max-w-[1120px] mx-auto space-y-6">
        {uploadError && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="text-red-800 dark:text-red-200 hover:underline cursor-pointer"
            >
              {t('סגור', 'Close')}
            </button>
          </div>
        )}
        {/* Header: Breadcrumb + Title + Course Metadata + Action Buttons */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="text-start space-y-1">
            <nav className="flex items-center gap-1.5 text-xs text-[#6B7280] dark:text-[#9AB1A6]">
              <button
                type="button"
                onClick={onBackToLibrary}
                className="hover:text-[#093626] dark:hover:text-[#A3E635] hover:underline cursor-pointer"
              >
                {t('הקורסים שלי', 'My Courses')}
              </button>
              <span>/</span>
              <span className="text-[#112A20] dark:text-[#EAF3EE] font-medium">{course.title}</span>
            </nav>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tracking-tight">
              {course.title}
            </h1>

            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#4B5E55] dark:text-[#B4C8BE]">
              {course.code && (
                <>
                  <span className="font-mono-num">{course.code}</span>
                  <span className="text-[#CBD5E1] dark:text-[#2A453B]">|</span>
                </>
              )}
              <span>{formatSemesterLabel(course.semester || "סמסטר א'", lang)}</span>
              {masteryStats && masteryStats.attempts > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] text-[11px] font-bold font-mono-num">
                  <Target className="w-3 h-3" />
                  <span>{t(`שליטה ${masteryStats.masteryScore}%`, `Mastery ${masteryStats.masteryScore}%`)}</span>
                </span>
              )}
              {courseMarginMarks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowMarginMarksPanel((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100/90 dark:bg-amber-950/50 border border-amber-300/70 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] font-bold cursor-pointer hover:opacity-90"
                >
                  <HelpCircle className="w-3 h-3" />
                  <span>
                    {t(
                      `${courseMarginMarks.length} סימני שוליים (? / ★)`,
                      `${courseMarginMarks.length} Margin Marks (? / ★)`,
                    )}
                  </span>
                </button>
              )}
              {onUpsertExamDate && (
                <button
                  type="button"
                  onClick={() => setShowExamPlanPanel((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold cursor-pointer transition-colors ${
                    examDaysLeft !== null && examDaysLeft >= 0
                      ? examDaysLeft <= 7
                        ? 'bg-red-100 dark:bg-red-950/60 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
                        : 'bg-[#EEF4E8] dark:bg-[#193529] border-[#C5DCA4] dark:border-[#34614A] text-[#093626] dark:text-[#A3E635]'
                      : 'bg-white/80 dark:bg-[#14251F] border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE]'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  <span>
                    {examDaysLeft !== null && examDaysLeft >= 0
                      ? examDaysLeft === 0
                        ? t('מבחן היום!', 'Exam today!')
                        : t(`מבחן בעוד ${examDaysLeft} ימים`, `Exam in ${examDaysLeft}d`)
                      : t('הגדר תאריך מבחן', 'Set exam date')}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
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
              title={
                activeTopic
                  ? t(
                      `המשך ב: ${activeTopic.title} (עמוד ${(course.activePageIndex || 0) + 1})`,
                      `Resume: ${activeTopic.title} (p. ${(course.activePageIndex || 0) + 1})`,
                    )
                  : t('המשך בעמוד האחרון', 'Resume last page')
              }
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-semibold shadow-sm cursor-pointer whitespace-nowrap"
            >
              <PenLine className="w-4 h-4 text-[#A3E635] dark:text-[#093626]" />
              <span>{t('המשך בכתיבה', 'Resume Writing')}</span>
            </button>

            {onOpenExamMode && (
              <button
                type="button"
                onClick={() => onOpenExamMode('cheatsheet')}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#E9F2DD] hover:bg-[#DCEBC8] dark:bg-[#193529] dark:hover:bg-[#214535] border border-[#B8D78A] dark:border-[#34614A] text-sm font-bold text-[#093626] dark:text-[#ECFDF5] cursor-pointer whitespace-nowrap"
              >
                <Award className="w-4 h-4 text-[#4D7C0F] dark:text-[#A3E635]" />
                <span>{t('מצב מבחן', 'Exam Mode')}</span>
              </button>
            )}

            {/* Consolidated "+ חדש" dropdown: New Notebook + Upload Material */}
            <div className="relative">
              <button
                type="button"
                disabled={isExtractingMaterial}
                onClick={() => {
                  setShowCourseMenu(false);
                  setShowAddMenu((v) => !v);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer whitespace-nowrap transition-colors disabled:opacity-60 ${
                  showAddMenu
                    ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                    : 'bg-white dark:bg-[#14251F] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border-[#DFD8CA] dark:border-[#243D33] text-[#093626] dark:text-[#ECFDF5]'
                }`}
              >
                <Plus className={`w-4 h-4 ${showAddMenu ? 'text-[#A3E635] dark:text-[#093626]' : 'text-[#65A30D] dark:text-[#A3E635]'}`} />
                <span>
                  {isExtractingMaterial
                    ? t('מעבד קובץ...', 'Processing...')
                    : t('חדש', 'New')}
                </span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {showAddMenu && (
                <div className="absolute end-0 top-full mt-1.5 z-30 w-52 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-xl p-1.5 text-start space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddMenu(false);
                      setNewNbTitle('');
                      setShowNewNbModal(true);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] flex items-center gap-2.5 text-start cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('מחברת / תיקייה חדשה', 'New Notebook / Folder')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExtractingMaterial}
                    onClick={() => {
                      setShowAddMenu(false);
                      materialFileInputRef.current?.click();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] flex items-center gap-2.5 text-start cursor-pointer disabled:opacity-60"
                  >
                    <FolderUp className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
                    <span>{t('העלה חומר קורס (PDF)', 'Upload Course Material')}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  setShowCourseMenu((v) => !v);
                }}
                className="p-2.5 rounded-xl bg-white dark:bg-[#14251F] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE] cursor-pointer"
                title={t('אפשרויות קורס', 'Course options')}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {showCourseMenu && (
                <div className="absolute end-0 top-full mt-1 z-30 w-48 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-xl p-1.5 text-start space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCourseMenu(false);
                      onSelectHierarchy(course.id);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] flex items-center gap-2 text-start cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
                    <span>{t('פתח מחברת פעילה', 'Open active notebook')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCourseMenu(false);
                      setEditTitle(course.title);
                      setEditSubtitle(course.subtitle || '');
                      setEditCode(course.code || '');
                      setEditSemester(course.semester || "סמסטר א'");
                      setShowEditCourseModal(true);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] flex items-center gap-2 text-start cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6]" />
                    <span>{t('ערוך פרטי קורס', 'Edit course details')}</span>
                  </button>
                  {coursesCount > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowCourseMenu(false);
                        onDeleteCourse(course.id, onBackToLibrary);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 text-start cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('מחק קורס', 'Delete course')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Expandable Exam Date & Daily Readiness Planner */}
        {showExamPlanPanel && onUpsertExamDate && (
          <div className="rounded-2xl border border-[#C8DFA8] dark:border-[#34614A] bg-[#F6FBF0] dark:bg-[#11201B] p-4 space-y-3 text-start">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#093626] dark:text-[#ECFDF5]">
                <Calendar className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>{t('תאריך מבחן ותכנית הכנה יומית', 'Exam Date & Daily Study Plan')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  dir="ltr"
                  value={examDateDraft}
                  onChange={(e) => setExamDateDraft(e.target.value)}
                  className="rounded-lg border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-xs font-mono-num px-2.5 py-1.5 text-[#112A20] dark:text-[#EAF3EE]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (examDateDraft) {
                      onUpsertExamDate(course.id, examDateDraft, t('מועד א׳', 'Final Exam'));
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
                >
                  {t('שמור תאריך', 'Save date')}
                </button>
                {examGoal && onRemoveExamDate && (
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveExamDate(course.id);
                      setExamDateDraft('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    {t('הסר', 'Remove')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowExamPlanPanel(false)}
                  className="p-1 rounded-lg text-[#586A61] hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {examPlan && examPlan.tasks.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                {examPlan.tasks.slice(0, 6).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onToggleExamPlanTask?.(task.id)}
                    className={`rounded-xl border px-3 py-2 text-start flex items-start gap-2 transition-colors cursor-pointer ${
                      task.completed
                        ? 'bg-[#E9F2DD]/70 dark:bg-[#193529]/70 border-[#B8D78A] dark:border-[#34614A] opacity-75'
                        : 'bg-white dark:bg-[#0D1A15] border-[#DFD8CA] dark:border-[#243D33] hover:border-[#84CC16]'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        task.completed
                          ? 'text-[#65A30D] dark:text-[#A3E635]'
                          : 'text-[#CBD5E1] dark:text-[#3A594C]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] ${
                          task.completed ? 'line-through' : ''
                        }`}
                      >
                        {task.title}
                      </div>
                      <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                        {task.subtitle}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Expandable Smart Margin Marks (? / ! / ★) Index */}
        {showMarginMarksPanel && courseMarginMarks.length > 0 && (
          <div className="rounded-2xl border border-amber-300/70 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-2.5 text-start">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                <HelpCircle className="w-4 h-4" />
                <span>
                  {t(
                    `אינדקס סימני שוליים בקורס (${courseMarginMarks.length} פריטים לחזרה)`,
                    `Course Margin Marks Index (${courseMarginMarks.length} items to review)`,
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMarginMarksPanel(false)}
                className="p-1 rounded-lg text-amber-800 dark:text-amber-200 hover:bg-amber-200/40 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {courseMarginMarks.slice(0, 9).map((mark) => (
                <button
                  key={mark.id}
                  type="button"
                  onClick={() =>
                    onSelectHierarchy(
                      course.id,
                      mark.notebookId,
                      mark.topicId,
                      mark.pageIndex,
                    )
                  }
                  className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-white dark:bg-[#11201B] hover:border-amber-400 px-3 py-2 text-start flex items-start gap-2 cursor-pointer transition-colors"
                >
                  {mark.kind === 'question' ? (
                    <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : mark.kind === 'star' ? (
                    <Star className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                      {mark.excerpt}
                    </div>
                    <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                      {mark.topicTitle} · {t(`עמ׳ ${mark.pageIndex + 1}`, `p. ${mark.pageIndex + 1}`)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Purpose-Driven Tabs + Within-Course Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD0] dark:border-[#243D33] pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'notebooks', label: t('תיקיות ומחברות', 'Folders & Notebooks'), icon: <Folder className="w-4 h-4" /> },
                { id: 'topics', label: t('כל המחברות', 'All Notebooks'), icon: <BookOpen className="w-4 h-4" /> },
                { id: 'materials', label: t('חומרי קורס', 'Materials'), icon: <FileText className="w-4 h-4" /> },
                { id: 'practice', label: t('תרגול', 'Practice'), icon: <Target className="w-4 h-4" /> },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] font-bold border border-[#C8DFA8] dark:border-[#34614A]'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-white/75 dark:hover:bg-[#14251F] border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#6B7280] dark:text-[#9AB1A6] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={courseSearch}
              onChange={(e) => setCourseSearch(e.target.value)}
              placeholder={t(
                'חיפוש בקורס (מחברות, נוסחאות, עמודים, חומר)',
                'Search course (notebooks, formulas, pages, materials)',
              )}
              className="w-full bg-[#FCFAF4] dark:bg-[#14251F] border border-[#DFD8CA] dark:border-[#243D33] rounded-xl ps-10 pe-3.5 py-2 text-xs sm:text-sm text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E887C] focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
            />
          </div>
        </div>

        {/* Cross-Tab Deep Course Search Results */}
        {deepCourseHits.length > 0 && (
          <div className="rounded-2xl border border-[#D4E6BE] dark:border-[#2A453B] bg-[#F7FBF1] dark:bg-[#11201B] p-3.5 space-y-2 text-start">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#093626] dark:text-[#A3E635]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {t(
                  `נמצאו ${deepCourseHits.length} התאמות בתוך הדפים, הנוסחאות והחומרים`,
                  `${deepCourseHits.length} deep matches across pages, formulas & materials`,
                )}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {deepCourseHits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    if (hit.kind === 'material') {
                      setActiveTab('materials');
                    } else {
                      onSelectHierarchy(
                        course.id,
                        hit.notebookId,
                        hit.topicId,
                        hit.pageIndex,
                      );
                    }
                  }}
                  className="rounded-xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#0D1A15] hover:border-[#84CC16] px-3 py-2 text-start cursor-pointer transition-colors"
                >
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                    {hit.title}
                  </div>
                  <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                    {hit.kind === 'material'
                      ? t('חומר קורס', 'Course Material')
                      : `${hit.breadcrumb} · ${t(`עמ׳ ${(hit.pageIndex ?? 0) + 1}`, `p. ${(hit.pageIndex ?? 0) + 1}`)}`}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* TAB 1: FOLDERS + RECENT NOTEBOOKS */}
        {activeTab === 'notebooks' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {filteredNotebooks.map((nb) => {
                const pgCount = getNotebookPageCount(nb);
                const resumeTopic =
                  nb.topics.find((tp) => tp.id === nb.activeTopicId) ?? nb.topics[0];
                const resumePageIdx = resumeTopic?.activePageIndex ?? 0;
                const isExportingPdf = exportingFolderId === nb.id;
                const previewNotebooks = nb.topics.slice(0, 3);
                return (
                  <div
                    key={nb.id}
                    onClick={() =>
                      onSelectHierarchy(course.id, nb.id, resumeTopic?.id, resumePageIdx)
                    }
                    className={`group relative bg-notebook-cover rounded-[22px] border border-[#DFD8CA] dark:border-[#243D33] shadow-[0_10px_24px_rgba(9,54,38,0.06)] hover:shadow-[0_16px_32px_rgba(9,54,38,0.12)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.35)] hover:-translate-y-0.5 transition-all p-4 pe-6 text-center cursor-pointer flex flex-col justify-between min-h-[285px] ${
                      nbMenuId === nb.id ? 'z-30' : ''
                    }`}
                  >
                    <div
                      className="absolute top-0 bottom-0 end-0 w-3 shadow-inner rounded-e-[22px]"
                      style={{ backgroundColor: nb.spineColor }}
                      aria-hidden="true"
                    />

                    <div
                      className="flex items-center justify-between gap-2 relative"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/80 dark:bg-[#0D1A15]/80 border border-[#DFD8CA] dark:border-[#243D33] text-[10px] font-semibold text-[#4B5E55] dark:text-[#9AB1A6]">
                        <Folder className="w-3 h-3" style={{ color: nb.spineColor }} />
                        <span>{t(`${nb.topics.length} מחברות`, `${nb.topics.length} notebooks`)}</span>
                      </span>

                      <div className="flex items-center gap-0.5">
                        {dnaStore && pgCount > 0 && (
                          <button
                            type="button"
                            disabled={Boolean(exportingFolderId)}
                            onClick={() => void handleExportFolderPdf(nb)}
                            className="p-1.5 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#A3E635] hover:bg-white/75 dark:hover:bg-[#1A3028] disabled:opacity-50 cursor-pointer"
                            title={t('ייצוא כל התיקייה ל-PDF בכתב ידך', 'Export entire folder as handwritten PDF')}
                          >
                            {isExportingPdf ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FileDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNbMenuId((cur) => (cur === nb.id ? null : nb.id))}
                          className="p-1 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-white/75 dark:hover:bg-[#1A3028] cursor-pointer"
                          title={t('אפשרויות תיקייה', 'Folder options')}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>

                      {nbMenuId === nb.id && (
                        <div className="absolute end-0 top-full mt-1 z-30 w-40 rounded-xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-xl p-1.5 text-start space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setNbMenuId(null);
                              setRenamingNbId(nb.id);
                              setRenameNbDraft(nb.title);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                          >
                            {t('שנה שם תיקייה', 'Rename folder')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNbMenuId(null);
                              setNewTopicNbId(nb.id);
                              setNewTopicTitle('');
                              setShowNewTopicModal(true);
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                          >
                            {t('+ מחברת חדשה', '+ New notebook')}
                          </button>
                          {dnaStore && pgCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setNbMenuId(null);
                                void handleExportFolderPdf(nb);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                            >
                              {t('ייצוא תיקייה ל-PDF', 'Export folder PDF')}
                            </button>
                          )}
                          {notebooks.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setNbMenuId(null);
                                onDeleteSubNotebook(course.id, nb.id);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 text-start cursor-pointer"
                            >
                              {t('מחק תיקייה', 'Delete folder')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 py-1" onClick={(e) => renamingNbId === nb.id && e.stopPropagation()}>
                      {renamingNbId === nb.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameNbDraft.trim()) {
                              onRenameSubNotebook(course.id, nb.id, renameNbDraft.trim());
                            }
                            setRenamingNbId(null);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameNbDraft}
                            onChange={(e) => setRenameNbDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setRenamingNbId(null);
                            }}
                            className="w-full rounded-lg border border-[#84CC16] bg-white dark:bg-[#0D1A15] px-2 py-1 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] text-center focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="px-2 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[10px] font-bold cursor-pointer"
                          >
                            {t('שמור', 'Save')}
                          </button>
                        </form>
                      ) : (
                        <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{nb.title}</h3>
                      )}
                      <SubNotebookIllustration kind={nb.coverKind} />
                    </div>

                    {previewNotebooks.length > 0 && (
                      <div
                        className="space-y-1 my-2 text-start"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {previewNotebooks.map((tp) => (
                          <button
                            key={tp.id}
                            type="button"
                            onClick={() =>
                              onSelectHierarchy(course.id, nb.id, tp.id, tp.activePageIndex ?? 0)
                            }
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-white/75 dark:bg-[#0D1A15]/70 hover:bg-white dark:hover:bg-[#142820] border border-[#E6E0D3] dark:border-[#233B32] text-[11px] text-[#112A20] dark:text-[#EAF3EE] transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <BookOpen className="w-3 h-3 shrink-0 text-[#65A30D] dark:text-[#A3E635]" />
                              <span className="truncate font-medium">{tp.title}</span>
                            </span>
                            <span className="text-[10px] text-[#6B7280] dark:text-[#9AB1A6] shrink-0 font-mono-num">
                              {t(`${tp.pages.length} עמ׳`, `${tp.pages.length}p`)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2 pt-1">
                      <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] leading-snug">
                        <div className="flex items-center justify-center gap-1 font-mono-num">
                          <BookOpen className="w-3 h-3" />
                          <span>
                            {t(`${pgCount} דפים · ${formatRelativeDateLabel(nb.updatedDateLabel, lang)}`, `${pgCount} pages · ${formatRelativeDateLabel(nb.updatedDateLabel, lang)}`)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectHierarchy(course.id, nb.id, resumeTopic?.id, resumePageIdx)
                          }
                          className="flex-1 py-2 px-2.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span>{t('פתח', 'Open')}</span>
                          <Play className={`w-3 h-3 ${isRtl ? 'rotate-180' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewTopicNbId(nb.id);
                            setNewTopicTitle('');
                            setShowNewTopicModal(true);
                          }}
                          className="py-2 px-2.5 rounded-xl bg-[#E9F2DD] hover:bg-[#DCEBC8] dark:bg-[#193529] dark:hover:bg-[#214535] border border-[#C5DCA4] dark:border-[#34614A] text-[#093626] dark:text-[#A3E635] text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                          title={t(`הוסף מחברת לתיקיית ${nb.title}`, `Add notebook to ${nb.title}`)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t('מחברת', 'Notebook')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Recent Notebooks Table */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  <Clock className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <h2>{t('מחברות אחרונות', 'Recent Notebooks')}</h2>
                  {allTopicsFlat.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('topics')}
                      className="text-xs font-semibold text-[#3F6212] dark:text-[#A3E635] hover:underline cursor-pointer ms-2"
                    >
                      {t(`לכל המחברות (${allTopicsFlat.length}) ←`, `All notebooks (${allTopicsFlat.length}) →`)}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setNewTopicNbId(notebooks[0]?.id || '');
                    setNewTopicTitle('');
                    setShowNewTopicModal(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E9F2DD] dark:bg-[#193529] hover:bg-[#DCEBC8] dark:hover:bg-[#214535] border border-[#C5DCA4] dark:border-[#34614A] text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('מחברת חדשה', 'New Notebook')}</span>
                </button>
              </div>

              <div className="bg-white/95 dark:bg-[#11201B] rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] overflow-x-auto md:overflow-visible shadow-2xs">
                <table className="w-full text-start text-sm min-w-[600px]">
                  <thead className="border-b border-[#EFECE4] dark:border-[#233B32] text-xs text-[#6B7280] dark:text-[#9AB1A6] bg-[#FAF9F4] dark:bg-[#0D1A15]">
                    <tr>
                      <th className="py-3 px-4 font-medium text-start">{t('מחברת', 'Notebook')}</th>
                      <th className="py-3 px-4 font-medium text-start">
                        <span className="inline-flex items-center gap-1.5">
                          <Folder className="w-3.5 h-3.5" />
                          <span>{t('תיקייה', 'Folder')}</span>
                        </span>
                      </th>
                      <th className="py-3 px-4 font-medium text-start">
                        <span className="inline-flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5" />
                          <span>{t('תגית', 'Tag')}</span>
                        </span>
                      </th>
                      <th className="py-3 px-4 font-medium text-start">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>{t('עודכן לאחרונה', 'Last updated')}</span>
                        </span>
                      </th>
                      <th className="py-3 px-3 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0ECE2] dark:divide-[#1F352D]">
                    {allTopicsFlat.slice(0, 6).map(({ topic, notebook }, rowIdx) => {
                      const hasGap = topic.pages.some((p) => detectPageGap(p));
                      const otherNotebooks = notebooks.filter((n) => n.id !== notebook.id);
                      return (
                      <tr
                        key={topic.id}
                        onClick={() =>
                          onSelectHierarchy(
                            course.id,
                            notebook.id,
                            topic.id,
                            topic.activePageIndex ?? 0,
                          )
                        }
                        className="hover:bg-[#F7FAF4] dark:hover:bg-[#162922] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                          <div className="flex items-center gap-2.5" onClick={(e) => renamingTopicId === topic.id && e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateTopic(course.id, notebook.id, topic.id, {
                                  pinned: !topic.pinned,
                                });
                              }}
                              title={topic.pinned ? t('בטל נעיצה', 'Unpin topic') : t('נעץ נושא', 'Pin topic')}
                              className={`cursor-pointer transition-colors ${
                                topic.pinned ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-[#9CA3AF] dark:text-[#5B756A] hover:text-[#4B5E55] dark:hover:text-[#B4C8BE]'
                              }`}
                            >
                              <Pin className={`w-3.5 h-3.5 ${topic.pinned ? 'fill-current' : ''}`} />
                            </button>
                            {renamingTopicId === topic.id ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (renameTopicDraft.trim()) {
                                    onUpdateTopic(course.id, notebook.id, topic.id, {
                                      title: renameTopicDraft.trim(),
                                    });
                                  }
                                  setRenamingTopicId(null);
                                }}
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={renameTopicDraft}
                                  onChange={(e) => setRenameTopicDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') setRenamingTopicId(null);
                                  }}
                                  className="rounded-lg border border-[#84CC16] bg-white dark:bg-[#0D1A15] px-2 py-0.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="px-2 py-0.5 rounded bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[10px] font-bold cursor-pointer"
                                >
                                  {t('שמור', 'Save')}
                                </button>
                              </form>
                            ) : (
                              <span className="flex items-center gap-1.5">
                                <span>{topic.title}</span>
                                {hasGap && (
                                  <span
                                    title={t('יש שאלה פתוחה או פער להשלמה בנושא זה', 'Contains open question or gap')}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[10px] font-bold"
                                  >
                                    ?
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#4B5E55] dark:text-[#B4C8BE]">
                          <span className="inline-flex items-center gap-1.5 text-xs">
                            <BookOpen className="w-3.5 h-3.5 text-[#6B7280] dark:text-[#9AB1A6]" />
                            <span>{notebook.title}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-3 py-0.5 rounded-lg border text-xs font-medium ${TAG_COLORS[topic.tag]}`}
                          >
                            {getTopicTagLabel(topic.tag, lang)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#4B5E55] dark:text-[#9AB1A6]">
                          {formatRelativeDateLabel(topic.updatedDateLabel, lang)}
                        </td>
                        <td className="py-3.5 px-3 relative" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() =>
                              setTopicMenuId((cur) => (cur === topic.id ? null : topic.id))
                            }
                            className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1A3028] cursor-pointer"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {topicMenuId === topic.id && (
                            <div
                              className={`absolute end-3 ${
                                rowIdx >= 4 ? 'bottom-full mb-1' : 'top-full mt-1'
                              } z-30 w-44 rounded-xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-xl p-1 text-start space-y-0.5`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setTopicMenuId(null);
                                  setRenamingTopicId(topic.id);
                                  setRenameTopicDraft(topic.title);
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                              >
                                {t('שנה שם נושא', 'Rename topic')}
                              </button>
                              {(['בסיסי', 'חשוב', 'מתקדם'] as const).map((tagOpt) => (
                                <button
                                  key={tagOpt}
                                  type="button"
                                  onClick={() => {
                                    onUpdateTopic(course.id, notebook.id, topic.id, {
                                      tag: tagOpt,
                                    });
                                    setTopicMenuId(null);
                                  }}
                                  className="w-full px-2.5 py-1 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                                >
                                  {t('תגית: ', 'Tag: ')}{getTopicTagLabel(tagOpt, lang)}
                                </button>
                              ))}
                              {onMoveTopic && otherNotebooks.length > 0 && (
                                <div className="pt-1 mt-1 border-t border-[#EFECE4] dark:border-[#1F352D] space-y-0.5">
                                  <div className="px-2.5 py-0.5 text-[10px] font-semibold text-[#6B7280] dark:text-[#9AB1A6] flex items-center gap-1">
                                    <ArrowRightLeft className="w-3 h-3" />
                                    <span>{t('העבר למחברת:', 'Move to notebook:')}</span>
                                  </div>
                                  {otherNotebooks.map((targetNb) => (
                                    <button
                                      key={targetNb.id}
                                      type="button"
                                      onClick={() => {
                                        onMoveTopic(course.id, notebook.id, topic.id, targetNb.id);
                                        setTopicMenuId(null);
                                      }}
                                      className="w-full px-2.5 py-1 rounded-lg text-xs text-[#093626] dark:text-[#A3E635] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start truncate cursor-pointer"
                                    >
                                      → {targetNb.title}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {notebook.topics.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteTopic(course.id, notebook.id, topic.id);
                                    setTopicMenuId(null);
                                  }}
                                  className="w-full px-2.5 py-1 rounded-lg text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 text-start cursor-pointer"
                                >
                                  {t('מחק נושא', 'Delete topic')}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Context-Aware AI Prompt Banner matching PDF Page 2 bottom */}
            {highlightedTopicRow && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onSelectHierarchy(
                      course.id,
                      highlightedTopicRow.notebook.id,
                      highlightedTopicRow.topic.id,
                      highlightedTopicRow.topic.activePageIndex ?? 0,
                      'materials',
                    )
                  }
                  className="bg-[#EEF4E8] dark:bg-[#162C22] hover:bg-[#E4EEDC] dark:hover:bg-[#1C382B] border border-[#D4E2C8] dark:border-[#2E5440] rounded-2xl px-4 py-3 flex items-center gap-3.5 text-start transition-colors shadow-2xs cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-white dark:bg-[#0D1A15] border border-[#C6DDA8] dark:border-[#34614A] flex items-center justify-center shrink-0">
                    <SparkIcon className="w-4 h-4" color="#65A30D" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-[#093626] dark:text-[#ECFDF5]">
                      {t(`למד על ${highlightedTopicRow.topic.title}`, `Learn about ${highlightedTopicRow.topic.title}`)}
                    </div>
                    <div className="text-xs text-[#4B5E55] dark:text-[#B4C8BE]">
                      {t('בהתבסס על חומרי הקורס', 'Based on your course materials')}
                    </div>
                  </div>
                  {isRtl ? (
                    <ChevronLeft className="w-4 h-4 text-[#093626] dark:text-[#A3E635] ms-2" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#093626] dark:text-[#A3E635] ms-2" />
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ALL NOTEBOOKS INDEX */}
        {activeTab === 'topics' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#4B5E55] dark:text-[#9AB1A6]">
                {t(
                  `${allTopicsFlat.length} מחברות מאורגנות לרוחב כל תיקיות הקורס`,
                  `${allTopicsFlat.length} notebooks organized across all course folders`,
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewTopicNbId(notebooks[0]?.id || '');
                  setNewTopicTitle('');
                  setShowNewTopicModal(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                <span>{t('מחברת חדשה', 'New Notebook')}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {allTopicsFlat.map(({ topic, notebook }) => {
                const hasGap = topic.pages.some((p) => detectPageGap(p));
                const otherNotebooks = notebooks.filter((n) => n.id !== notebook.id);
                return (
                <div
                  key={topic.id}
                  onClick={() =>
                    onSelectHierarchy(
                      course.id,
                      notebook.id,
                      topic.id,
                      topic.activePageIndex ?? 0,
                    )
                  }
                  className={`relative bg-white/95 dark:bg-[#11201B] rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] hover:border-[#84CC16] p-4 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                    topicMenuId === topic.id ? 'z-30' : ''
                  }`}
                >
                  <div
                    className="space-y-1 text-start min-w-0 flex-1"
                    onClick={(e) => renamingTopicId === topic.id && e.stopPropagation()}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {topic.pinned && <Pin className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] fill-current shrink-0" />}
                      {renamingTopicId === topic.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameTopicDraft.trim()) {
                              onUpdateTopic(course.id, notebook.id, topic.id, {
                                title: renameTopicDraft.trim(),
                              });
                            }
                            setRenamingTopicId(null);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameTopicDraft}
                            onChange={(e) => setRenameTopicDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setRenamingTopicId(null);
                            }}
                            className="rounded-lg border border-[#84CC16] bg-white dark:bg-[#0D1A15] px-2 py-0.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="px-2 py-0.5 rounded bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[10px] font-bold cursor-pointer"
                          >
                            {t('שמור', 'Save')}
                          </button>
                        </form>
                      ) : (
                        <h3 className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">{topic.title}</h3>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${TAG_COLORS[topic.tag]}`}
                      >
                        {getTopicTagLabel(topic.tag, lang)}
                      </span>
                      {hasGap && (
                        <span
                          title={t('יש שאלה פתוחה או פער להשלמה בנושא זה', 'Contains open question or gap')}
                          className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[10px] font-bold"
                        >
                          ? {t('להשלמה', 'Gap')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6B7280] dark:text-[#9AB1A6]">
                      {t(
                        `מחברת: ${notebook.title} · ${topic.pages.length} דפים · עודכן ${formatRelativeDateLabel(topic.updatedDateLabel, lang)}`,
                        `Notebook: ${notebook.title} · ${topic.pages.length} pages · Updated ${formatRelativeDateLabel(topic.updatedDateLabel, lang)}`,
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTopic(course.id, notebook.id, topic.id, {
                          pinned: !topic.pinned,
                        })
                      }
                      title={topic.pinned ? t('בטל נעיצה', 'Unpin topic') : t('נעץ נושא', 'Pin topic')}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        topic.pinned ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-[#9CA3AF] dark:text-[#6E887C] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                      }`}
                    >
                      <Pin className={`w-3.5 h-3.5 ${topic.pinned ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setTopicMenuId((cur) => (cur === topic.id ? null : topic.id))
                      }
                      title={t('אפשרויות נושא', 'Topic options')}
                      className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {topicMenuId === topic.id && (
                      <div className="absolute end-0 top-full mt-1 z-30 w-44 rounded-xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-xl p-1 text-start space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTopicMenuId(null);
                            setRenamingTopicId(topic.id);
                            setRenameTopicDraft(topic.title);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                        >
                          {t('שנה שם נושא', 'Rename topic')}
                        </button>
                        {(['בסיסי', 'חשוב', 'מתקדם'] as const).map((tagOpt) => (
                          <button
                            key={tagOpt}
                            type="button"
                            onClick={() => {
                              onUpdateTopic(course.id, notebook.id, topic.id, { tag: tagOpt });
                              setTopicMenuId(null);
                            }}
                            className="w-full px-2.5 py-1 rounded-lg text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start cursor-pointer"
                          >
                            {t('תגית: ', 'Tag: ')}{getTopicTagLabel(tagOpt, lang)}
                          </button>
                        ))}
                        {onMoveTopic && otherNotebooks.length > 0 && (
                          <div className="pt-1 mt-1 border-t border-[#EFECE4] dark:border-[#1F352D] space-y-0.5">
                            <div className="px-2.5 py-0.5 text-[10px] font-semibold text-[#6B7280] dark:text-[#9AB1A6] flex items-center gap-1">
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>{t('העבר למחברת:', 'Move to notebook:')}</span>
                            </div>
                            {otherNotebooks.map((targetNb) => (
                              <button
                                key={targetNb.id}
                                type="button"
                                onClick={() => {
                                  onMoveTopic(course.id, notebook.id, topic.id, targetNb.id);
                                  setTopicMenuId(null);
                                }}
                                className="w-full px-2.5 py-1 rounded-lg text-xs text-[#093626] dark:text-[#A3E635] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-start truncate cursor-pointer"
                              >
                                → {targetNb.title}
                              </button>
                            ))}
                          </div>
                        )}
                        {notebook.topics.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteTopic(course.id, notebook.id, topic.id);
                              setTopicMenuId(null);
                            }}
                            className="w-full px-2.5 py-1 rounded-lg text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 text-start cursor-pointer"
                          >
                            {t('מחק נושא', 'Delete topic')}
                          </button>
                        )}
                      </div>
                    )}
                    {isRtl ? (
                      <ChevronLeft className="w-4 h-4 text-[#093626] dark:text-[#A3E635] shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#093626] dark:text-[#A3E635] shrink-0" />
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: COURSE MATERIALS */}
        {activeTab === 'materials' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#4B5E55] dark:text-[#9AB1A6]">
                {t(
                  'חומרי עזר, קבצי PDF, סיכומים ותמונות שמשמשים כבסיס לעוזר הקורס ולהמרה ישירה לכתב היד שלך',
                  'Reference materials, PDFs, summaries, and images used by your course assistant and for direct handwriting conversion',
                )}
              </p>
              <button
                type="button"
                disabled={isExtractingMaterial}
                onClick={() => materialFileInputRef.current?.click()}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] disabled:opacity-60 text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
              >
                <FolderUp className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                <span>
                  {isExtractingMaterial
                    ? t('מנתח חומר...', 'Analyzing material...')
                    : t('העלה PDF / תמונה / טקסט (עד 100MB)', 'Upload PDF / Image / Text (up to 100MB)')}
                </span>
              </button>
            </div>

            {isExtractingMaterial && (
              <div className="p-3.5 rounded-2xl bg-[#EEF4E8] dark:bg-[#193529] border border-[#C6DDA8] dark:border-[#34614A] text-xs font-medium text-[#093626] dark:text-[#ECFDF5] flex items-center gap-2">
                <SparkIcon className="w-4 h-4 animate-pulse" color="#65A30D" />
                <span>
                  {t(
                    'מנתח את הקובץ ומחלץ את מלוא הטקסט, הנוסחאות והסיכום עבור הקורס...',
                    'Analyzing the file and extracting full text, formulas, and summary for the course...',
                  )}
                </span>
              </div>
            )}

            {filteredMaterials.length === 0 && !isExtractingMaterial ? (
              <div className="bg-white/95 dark:bg-[#11201B] rounded-2xl border border-dashed border-[#C5DCA4] dark:border-[#34614A] p-8 text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-[#EEF4E8] dark:bg-[#193529] border border-[#C6DDA8] dark:border-[#34614A] flex items-center justify-center mx-auto">
                  <FolderUp className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635]" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {q
                      ? t('לא נמצאו חומרי קורס התואמים לחיפוש', 'No course materials match your search')
                      : t('עדיין לא הועלו חומרי עזר לקורס זה', 'No study materials uploaded to this course yet')}
                  </h3>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6] max-w-md mx-auto">
                    {q
                      ? t('נסו מילת חיפוש אחרת או נקו את תיבת החיפוש.', 'Try a different keyword or clear the search box.')
                      : t(
                          'העלו קובץ PDF, סיכום הרצאה או תמונה כדי שעוזר ה-AI של הקורס יכיר את החומר ותוכלו להמיר אותו לכתב היד שלכם.',
                          'Upload a PDF, lecture summary, or image so your course AI assistant knows the material and can convert it into your handwriting.',
                        )}
                  </p>
                </div>
                {!q && (
                  <button
                    type="button"
                    onClick={() => materialFileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
                  >
                    <FolderUp className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                    <span>{t('העלה חומר קורס ראשון', 'Upload first course material')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredMaterials.map((mat) => {
                  const isPdfMaterial =
                    mat.kind === 'pdf' ||
                    /\.pdf$/i.test(mat.title) ||
                    mat.mimeType === 'application/pdf';
                  const isRenderingThis = renderingPdfMaterialId === mat.id;
                  return (
                  <div
                    key={mat.id}
                    className="bg-white/95 dark:bg-[#11201B] rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] p-5 flex flex-col justify-between gap-3 text-start"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold text-[#0B2A1E] dark:text-[#F0F7F3] text-sm min-w-0">
                          <FileText className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                          <span className="truncate">{mat.title}</span>
                          {mat.pageCount && mat.pageCount > 0 && (
                            <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded-md bg-[#EEF4E8] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] shrink-0">
                              {t(`${mat.pageCount} עמ׳`, `${mat.pageCount}p`)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteCourseMaterial(course.id, mat.id)}
                          className="p-1 rounded-lg text-[#9CA3AF] hover:text-red-600 dark:hover:text-red-300 cursor-pointer shrink-0"
                          title={t('הסר חומר', 'Remove material')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {mat.previewDataUrl && (
                        <img
                          src={mat.previewDataUrl}
                          alt={mat.title}
                          className="w-full max-h-36 object-cover rounded-xl border border-[#E2DDD0] dark:border-[#243D33]"
                        />
                      )}
                      <p className="text-xs text-[#4B5E55] dark:text-[#B4C8BE] leading-relaxed line-clamp-3">
                        {mat.summary}
                      </p>
                    </div>

                    <div className="space-y-2.5 pt-2.5 border-t border-[#F0ECE2] dark:border-[#1F352D]">
                      <div className="flex flex-wrap items-center gap-2">
                        {onOpenMaterialInSplit && (
                          <button
                            type="button"
                            onClick={() => onOpenMaterialInSplit(course.id, mat.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[11px] font-semibold cursor-pointer hover:opacity-90"
                          >
                            <Columns2 className="w-3.5 h-3.5" />
                            <span>{t('פתח במסך מפוצל', 'Open in Split-Pane')}</span>
                          </button>
                        )}
                        {onOpenMaterialAsPdfTopic && isPdfMaterial && mat.hasStoredBinary && (
                          <button
                            type="button"
                            disabled={isRenderingThis}
                            onClick={() => {
                              if ((mat.pageCount || 1) > 20) {
                                setPdfRangeModalMaterial(mat);
                                setPdfRangeStart(1);
                                setPdfRangeEnd(Math.min(20, mat.pageCount || 20));
                              } else {
                                void handleTriggerWriteOnPdf(mat, {
                                  startPage: 1,
                                  endPage: mat.pageCount || 20,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#E9F2DD] dark:bg-[#193529] hover:bg-[#DCEBC8] dark:hover:bg-[#214535] border border-[#C5DCA4] dark:border-[#34614A] text-[#093626] dark:text-[#ECFDF5] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <PenLine className="w-3.5 h-3.5" />
                            <span>
                              {isRenderingThis
                                ? t('מכין שקפים...', 'Rendering slides...')
                                : t('כתוב ישירות על השקפים', 'Write on Slides')}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onConvertMaterial(course.id, mat)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#14251F] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border border-[#DFD8CA] dark:border-[#243D33] text-[#093626] dark:text-[#ECFDF5] text-[11px] font-semibold cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                          <span>{t('המר לכתב ידי', 'Convert to Handwriting')}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-[#9AB1A6]">
                        <span>
                          {t('הועלה: ', 'Uploaded: ')}
                          {formatRelativeDateLabel(mat.uploadedDateLabel, lang)}
                        </span>
                        <div className="flex items-center gap-3">
                          {(mat.fullExtractedText || mat.summary) && (
                            <button
                              type="button"
                              onClick={() => setPreviewMaterial(mat)}
                              className="font-semibold text-[#4B5E55] dark:text-[#B4C8BE] hover:text-[#093626] dark:hover:text-[#A3E635] hover:underline cursor-pointer"
                            >
                              {t('קרא תוכן מלא', 'Read full text')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectHierarchy(course.id, undefined, undefined, 0, 'materials')}
                            className="font-semibold text-[#093626] dark:text-[#A3E635] hover:underline cursor-pointer"
                          >
                            {t('שאל את Ink ←', 'Ask Ink →')}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: COURSE PRACTICE LAUNCHER */}
        {activeTab === 'practice' && (
          <div className="bg-white/95 dark:bg-[#11201B] rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] p-6 space-y-5 text-start">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t(`תרגול ממוקד לקורס ${course.title}`, `Focused Practice for ${course.title}`)}
                </h2>
                <p className="text-xs sm:text-sm text-[#586A61] dark:text-[#9AB1A6]">
                  {t(
                    'בחרו נושא או מושג חלש כדי לייצר שאלות מותאמות אישית בכתב יד ולקבל בדיקת שלבים בזמן אמת.',
                    'Choose a course topic or weak concept to generate personalized problems with real-time step-by-step feedback.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const fullCourseNotes = [
                    ...allTopicsFlat.flatMap(({ topic }) =>
                      topic.pages.map((p) => serializePageText(p)),
                    ),
                    ...(course.materials || []).map((m) => m.fullExtractedText || m.summary),
                    ...course.slideBullets,
                  ]
                    .filter(Boolean)
                    .join('\n\n')
                    .slice(0, 12000);
                  onStartPracticeTopic(
                    course.id,
                    fullCourseNotes,
                    course.handwrittenTitle || course.title,
                  );
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-sm font-semibold cursor-pointer"
              >
                <SparkIcon className="w-4 h-4" color="#A3E635" />
                <span>{t('פתח סשן תרגול', 'Start Practice Session')}</span>
              </button>
            </div>

            {/* Live Mastery Stats & SM-2 Weak Concepts */}
            {masteryStats && (
              <div className="rounded-2xl border border-[#D4E6BE] dark:border-[#2A453B] bg-[#F7FBF1] dark:bg-[#0D1A15] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <div>
                      <span className="text-[#586A61] dark:text-[#9AB1A6]">{t('ציון שליטה: ', 'Mastery: ')}</span>
                      <span className="font-extrabold text-[#093626] dark:text-[#A3E635] font-mono-num">
                        {masteryStats.masteryScore}%
                      </span>
                    </div>
                    <div>
                      <span className="text-[#586A61] dark:text-[#9AB1A6]">{t('תרגילים שנפתרו: ', 'Attempts: ')}</span>
                      <span className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3] font-mono-num">
                        {masteryStats.attempts}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#586A61] dark:text-[#9AB1A6]">{t('רמה מומלצת: ', 'Recommended level: ')}</span>
                      <span className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                        {recommendedDifficulty === 'exam'
                          ? t('רמת מבחן', 'Exam Level')
                          : recommendedDifficulty === 'foundation'
                            ? t('בסיסי', 'Foundational')
                            : t('יישום', 'Application')}
                      </span>
                    </div>
                  </div>
                </div>

                {weakConcepts.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      {t('מושגים לחיזוק ממוקד (SM-2) — לחצו לתרגול:', 'Weak concepts (SM-2) — click to drill:')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {weakConcepts.slice(0, 6).map((wc) => (
                        <button
                          key={wc.id}
                          type="button"
                          onClick={() => {
                            const fullCourseNotes = [
                              ...allTopicsFlat.flatMap(({ topic }) =>
                                topic.pages.map((p) => serializePageText(p)),
                              ),
                              ...(course.materials || []).map((m) => m.fullExtractedText || m.summary),
                            ]
                              .filter(Boolean)
                              .join('\n\n')
                              .slice(0, 12000);
                            onStartPracticeTopic(
                              course.id,
                              fullCourseNotes,
                              wc.concept,
                              wc.concept,
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 border border-amber-300/70 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer transition-colors"
                        >
                          <Target className="w-3.5 h-3.5 text-amber-600" />
                          <span>{wc.concept}</span>
                          <span className="text-[10px] opacity-75">
                            ({getErrorTypeHebrewLabel(wc.errorType)})
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {onOpenExamMode && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenExamMode('cheatsheet')}
                  className="p-4 rounded-xl bg-[#FBF8F1] dark:bg-[#152721] hover:bg-[#E9F2DD] dark:hover:bg-[#1C352B] border border-[#DDD5C4] dark:border-[#2A453B] text-start space-y-1 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-sm font-extrabold text-[#093626] dark:text-[#ECFDF5]">
                    <span className="flex items-center gap-2">
                      <Sigma className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>{t('דף נוסחאות אוטומטי בכתב ידך', 'Auto Formula Cheat Sheet')}</span>
                    </span>
                    {courseFormulaCount > 0 && (
                      <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded-md bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]">
                        {courseFormulaCount}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                    {t(
                      'איסוף כל הנוסחאות מההרצאות, התרגולים וקבצי ה-PDF לדף A4 מוכן להדפסה',
                      'Compiles every formula from lectures, notes & PDFs into a printable A4 sheet',
                    )}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenExamMode('flashcards')}
                  className="p-4 rounded-xl bg-[#FBF8F1] dark:bg-[#152721] hover:bg-[#E9F2DD] dark:hover:bg-[#1C352B] border border-[#DDD5C4] dark:border-[#2A453B] text-start space-y-1 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#093626] dark:text-[#ECFDF5]">
                    <Layers className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('כרטיסיות חזרה מרווחת', 'Spaced-Repetition Flashcards')}</span>
                  </div>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                    {t('שליפה פעילה המתמקדת במושגים החלשים שלך בקורס', 'Active recall focused on your weakest course concepts')}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenExamMode('exam')}
                  className="p-4 rounded-xl bg-[#FBF8F1] dark:bg-[#152721] hover:bg-[#E9F2DD] dark:hover:bg-[#1C352B] border border-[#DDD5C4] dark:border-[#2A453B] text-start space-y-1 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#093626] dark:text-[#ECFDF5]">
                    <Clock className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('סימולציית מבחן מתוזמנת', 'Timed Exam Simulator')}</span>
                  </div>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                    {t('מבחן דמה עם טיימר, ציון מיידי ומשוב מפורט לכל שאלה', 'Mock exam with countdown timer, instant score, and review')}
                  </p>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {allTopicsFlat.map(({ topic }) => (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() =>
                    onStartPracticeTopic(
                      course.id,
                      topic.pages
                        .map((p) => serializePageText(p))
                        .filter(Boolean)
                        .join('\n\n'),
                      topic.title,
                    )
                  }
                  className="p-4 rounded-xl bg-[#F7FAF4] dark:bg-[#162C22] hover:bg-[#E9F2DD] dark:hover:bg-[#1E3B2E] border border-[#D4E2C8] dark:border-[#2E5440] text-start space-y-1 transition-colors cursor-pointer"
                >
                  <div className="text-sm font-bold text-[#093626] dark:text-[#ECFDF5]">{topic.title}</div>
                  <div className="text-xs text-[#4B5E55] dark:text-[#B4C8BE]">
                    {t('תרגול אינטראקטיבי בנושא ✦', 'Interactive topic practice ✦')}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* PDF Page-Range Picker Modal for large PDFs (> 20 pages) */}
      {pdfRangeModalMaterial && (
        <div
          className="fixed inset-0 z-50 bg-black/45 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPdfRangeModalMaterial(null)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-sm p-5 space-y-4 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('בחירת טווח שקפים לכתיבה', 'Select Slide Range to Annotate')}
              </h3>
              <button
                type="button"
                onClick={() => setPdfRangeModalMaterial(null)}
                className="p-1 rounded-lg text-[#6B7280] hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
              {t(
                `לקובץ "${pdfRangeModalMaterial.title}" יש ${pdfRangeModalMaterial.pageCount} עמודים. בחרו טווח (עד 25 עמודים בכל נושא לביצועים מהירים):`,
                `"${pdfRangeModalMaterial.title}" has ${pdfRangeModalMaterial.pageCount} pages. Pick a range (up to 25 pages per topic for fast performance):`,
              )}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                  {t('מעמוד', 'From page')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={pdfRangeModalMaterial.pageCount || 100}
                  value={pdfRangeStart}
                  onChange={(e) => setPdfRangeStart(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] px-3 py-2 text-sm font-mono-num text-[#112A20] dark:text-[#EAF3EE]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                  {t('עד עמוד', 'To page')}
                </label>
                <input
                  type="number"
                  min={pdfRangeStart}
                  max={Math.min(pdfRangeModalMaterial.pageCount || 100, pdfRangeStart + 24)}
                  value={pdfRangeEnd}
                  onChange={(e) =>
                    setPdfRangeEnd(
                      Math.min(
                        pdfRangeModalMaterial.pageCount || 100,
                        Math.max(pdfRangeStart, Number(e.target.value) || pdfRangeStart),
                      ),
                    )
                  }
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] px-3 py-2 text-sm font-mono-num text-[#112A20] dark:text-[#EAF3EE]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPdfRangeModalMaterial(null)}
                className="px-4 py-2 rounded-xl text-xs text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                {t('ביטול', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const mat = pdfRangeModalMaterial;
                  setPdfRangeModalMaterial(null);
                  void handleTriggerWriteOnPdf(mat, {
                    startPage: pdfRangeStart,
                    endPage: pdfRangeEnd,
                  });
                }}
                className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
              >
                {t('פתח לכתיבה על השקפים', 'Open Slides for Writing')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Material Full Text Preview Modal */}
      {previewMaterial && (
        <div
          className="fixed inset-0 z-50 bg-black/45 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewMaterial(null)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#233B32] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <h3 className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                  {previewMaterial.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto whitespace-pre-wrap text-xs sm:text-sm text-[#112A20] dark:text-[#D5E4DC] leading-relaxed flex-1">
              {previewMaterial.fullExtractedText || previewMaterial.summary}
            </div>
            <div className="px-5 py-3.5 border-t border-[#EFECE4] dark:border-[#233B32] bg-[#FAF9F4] dark:bg-[#0D1A15] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = previewMaterial;
                  setPreviewMaterial(null);
                  onConvertMaterial(course.id, target);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
              >
                <PenLine className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                <span>{t('המר תוכן מלא לכתב היד שלי', 'Convert full content to my handwriting')}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#EFECE4] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                {t('סגור', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Course Modal */}
      {showEditCourseModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowEditCourseModal(false)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-md p-6 space-y-4 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('עריכת פרטי קורס', 'Edit Course Details')}</h3>
              <button
                type="button"
                onClick={() => setShowEditCourseModal(false)}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editTitle.trim()) return;
                onUpdateCourseMeta(course.id, {
                  title: editTitle.trim(),
                  subtitle: editSubtitle.trim() || undefined,
                  code: editCode.trim(),
                  semester: editSemester.trim() || undefined,
                });
                setShowEditCourseModal(false);
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('שם הקורס', 'Course Name')}</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] px-3.5 py-2 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('תיאור / מרצה', 'Subtitle / Instructor')}</label>
                <input
                  type="text"
                  value={editSubtitle}
                  onChange={(e) => setEditSubtitle(e.target.value)}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] px-3.5 py-2 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('מספר קורס', 'Course Code')}</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] px-3 py-2 text-sm text-left font-mono-num focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('סמסטר', 'Semester')}</label>
                  <input
                    type="text"
                    list="ketav-detail-semester-suggestions"
                    value={editSemester}
                    onChange={(e) => setEditSemester(e.target.value)}
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] px-3 py-2 text-sm bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] focus:outline-none"
                  />
                  <datalist id="ketav-detail-semester-suggestions">
                    <option value="סמסטר א'" />
                    <option value="סמסטר ב'" />
                    <option value="סמסטר קיץ" />
                    <option value="Fall 2026" />
                    <option value="Spring 2027" />
                  </datalist>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditCourseModal(false)}
                  className="px-4 py-2 rounded-xl text-sm text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-sm font-semibold cursor-pointer"
                >
                  {t('שמור', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Sub-Notebook Modal */}
      {showNewNbModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNewNbModal(false)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-md p-6 space-y-4 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('מחברת חדשה בקורס', 'New Notebook in Course')}</h3>
              <button
                type="button"
                onClick={() => setShowNewNbModal(false)}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newNbTitle.trim()) return;
                onAddSubNotebook(course.id, newNbTitle.trim(), newNbKind, newNbColor);
                setShowNewNbModal(false);
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('שם המחברת', 'Notebook Name')}</label>
                <input
                  type="text"
                  required
                  value={newNbTitle}
                  onChange={(e) => setNewNbTitle(e.target.value)}
                  placeholder={t('לדוגמה: מעבדה אופטית', 'e.g., Optics Lab')}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E887C] px-3.5 py-2 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('סוג ואיור המחברת', 'Notebook Type & Cover')}</label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {SUB_COVER_KIND_OPTIONS.map((opt) => (
                    <button
                      key={opt.kind}
                      type="button"
                      onClick={() => {
                        setNewNbKind(opt.kind);
                        setNewNbColor(opt.color);
                      }}
                      className={`p-2.5 rounded-xl border text-start cursor-pointer transition-colors ${
                        newNbKind === opt.kind
                          ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] font-semibold'
                          : 'bg-[#FAF9F5] dark:bg-[#0D1A15] border-[#E2DDD0] dark:border-[#243D33] text-[#4B5E55] dark:text-[#B4C8BE]'
                      }`}
                    >
                      {lang === 'en' ? opt.labelEn : opt.labelHe}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewNbModal(false)}
                  className="px-4 py-2 rounded-xl text-sm text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-sm font-semibold cursor-pointer"
                >
                  {t('צור מחברת', 'Create Notebook')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Topic Modal */}
      {showNewTopicModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNewTopicModal(false)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-md p-6 space-y-4 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('הוספת נושא חדש', 'Add New Topic')}</h3>
              <button
                type="button"
                onClick={() => setShowNewTopicModal(false)}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTopicTitle.trim() || !newTopicNbId) return;
                onAddTopic(course.id, newTopicNbId, newTopicTitle.trim(), newTopicTag, false);
                setShowNewTopicModal(false);
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('שם הנושא', 'Topic Title')}</label>
                <input
                  type="text"
                  required
                  value={newTopicTitle}
                  onChange={(e) => setNewTopicTitle(e.target.value)}
                  placeholder={t('לדוגמה: עקיפה וסריגים', 'e.g., Diffraction & Gratings')}
                  className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E887C] px-3.5 py-2 text-sm focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('שיוך למחברת', 'Notebook')}</label>
                  <select
                    value={newTopicNbId}
                    onChange={(e) => setNewTopicNbId(e.target.value)}
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] px-3 py-2 text-sm bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] focus:outline-none"
                  >
                    {notebooks.map((nb) => (
                      <option key={nb.id} value={nb.id}>
                        {nb.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE]">{t('תגית', 'Tag')}</label>
                  <select
                    value={newTopicTag}
                    onChange={(e) => setNewTopicTag(e.target.value as TopicTag)}
                    className="w-full rounded-xl border border-[#D8D2C5] dark:border-[#2A453B] px-3 py-2 text-sm bg-white dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] focus:outline-none"
                  >
                    <option value="בסיסי">{getTopicTagLabel('בסיסי', lang)}</option>
                    <option value="חשוב">{getTopicTagLabel('חשוב', lang)}</option>
                    <option value="מתקדם">{getTopicTagLabel('מתקדם', lang)}</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewTopicModal(false)}
                  className="px-4 py-2 rounded-xl text-sm text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-sm font-semibold cursor-pointer"
                >
                  {t('הוסף נושא', 'Add Topic')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
