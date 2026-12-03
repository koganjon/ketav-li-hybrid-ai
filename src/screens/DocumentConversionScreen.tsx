import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookPlus,
  Check,
  ChevronDown,
  Columns2,
  Download,
  Eye,
  FileDown,
  FileText,
  Maximize2,
  PenLine,
  Plus,
  Printer,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type {
  ConvertedDocBlock,
  ConvertedDocContent,
  CourseNotebook,
  DocumentConversionMode,
  DocumentVisualIntensity,
  DocumentVisualTheme,
  HandwritingProfile,
  HandwritingSize,
  HandwritingSpacing,
  HandwritingStylePreset,
  OrganicHighlightColor,
  PaperSettings,
  ScreenId,
} from '../types';
import { enrichConvertedBlocksVisually } from '../engine/documentVisualEnricher';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import { exportDocumentAsPng, exportNotebookAsStyledPdf } from '../engine/exportPage';
import {
  A4_LOGICAL_HEIGHT_PX,
  A4_LOGICAL_WIDTH_PX,
  convertedSheetsToNotebookPages,
  paginateDocumentPagesToA4,
} from '../engine/a4Pagination';
import {
  convertDocumentLocally,
  getActiveDirectCredentials,
  runDirectConvertDocument,
} from '../engine/userAiProviders';
import {
  DEFAULT_PAPER_SETTINGS,
  getLineStepPx,
  getPaperPalette,
} from '../engine/paperStyles';
import {
  downscaleImageFileToDataUrl,
  extractDocxText,
  inspectPdfFile,
  isDocxFile,
  isPdfFile,
  MAX_HEAVY_PDF_BYTES,
  MAX_IMAGE_FILE_BYTES,
  renderPdfPageBatchSnapshots,
  renderSinglePdfPageSnapshot,
} from '../engine/pdfProcessor';
import {
  formatSmartLineBreaks,
  summarizeBlocksToLegacyFields,
} from '../engine/smartLineBreaker';
import { EMPTY_DOCUMENT, getSampleDocuments } from '../data/initialData';
import { SparkIcon } from '../components/KetavBrand';
import { PersonalInkText } from '../components/PersonalInkText';
import { PaperSettingsPicker } from '../components/PaperSettingsPicker';
import { RealisticNotebookSheet } from '../components/RealisticNotebookSheet';
import { ConvertedBlocksRenderer } from '../components/ConvertedBlocksRenderer';
import { MissingGlyphsQuickFillModal } from '../components/MissingGlyphsQuickFillModal';
import {
  analyzeDocumentHandwritingGaps,
  recordMissingCharsToQueue,
} from '../engine/handwritingGapAnalyzer';
import { RefractionDiagram } from '../components/RefractionDiagram';

export interface SaveConvertedDocOptions {
  doc: ConvertedDocContent;
  pagesToSave?: ConvertedDocContent[];
  targetCourseId: string;
  targetNotebookId?: string;
  saveAsNewTopic: boolean;
  alsoSaveMaterial: boolean;
  paperSettings: PaperSettings;
  visualTheme?: DocumentVisualTheme;
  visualIntensity?: DocumentVisualIntensity;
}

interface DocumentConversionScreenProps {
  profile: HandwritingProfile;
  dnaStore: HandwritingDNAStore;
  onUpdateDNA?: (next: HandwritingDNAStore) => void;
  courses: CourseNotebook[];
  activeCourseId: string;
  onUpdateProfile: (next: Partial<HandwritingProfile>) => void;
  documentContent: ConvertedDocContent;
  onUpdateDocument: (doc: ConvertedDocContent) => void;
  onSaveToNotebook: (opts: SaveConvertedDocOptions) => void;
  onQuickCreateCourse?: (title: string) => string;
  onNavigate: (screen: ScreenId) => void;
}

interface CachedPdfPage {
  doc: ConvertedDocContent;
  snapshotUrl: string;
}

const AUTO_CONVERT_ALL_PDF_MAX_PAGES = 8;
const AUTO_CONVERT_LARGE_PDF_INITIAL_PAGES = 4;

export function DocumentConversionScreen({
  profile,
  dnaStore,
  onUpdateDNA,
  courses,
  activeCourseId,
  onUpdateProfile,
  documentContent,
  onUpdateDocument,
  onSaveToNotebook,
  onQuickCreateCourse,
  onNavigate,
}: DocumentConversionScreenProps) {
  const { lang, isRtl, t } = useLanguage();
  const [isConverting, setIsConverting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [rawTextInput, setRawTextInput] = useState('');
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [strictAuthenticMode, setStrictAuthenticMode] = useState(false);
  const [showQuickFillModal, setShowQuickFillModal] = useState(false);
  const [quickFillFocusChar, setQuickFillFocusChar] = useState<string | null>(null);
  const [showQuickCourseInput, setShowQuickCourseInput] = useState(false);
  const [quickCourseTitle, setQuickCourseTitle] = useState('');
  const [uploadedFileBase64, setUploadedFileBase64] = useState<string | null>(null);

  const gapReport = useMemo(
    () => analyzeDocumentHandwritingGaps(documentContent, dnaStore),
    [documentContent, dnaStore],
  );

  useEffect(() => {
    if (!documentContent.isBlank && gapReport.allMissingChars.length > 0) {
      recordMissingCharsToQueue(gapReport.allMissingChars.slice(0, 16).map((m) => m.char));
    }
  }, [documentContent.isBlank, documentContent.fileName, gapReport.allMissingChars]);
  const [targetCourseId, setTargetCourseId] = useState<string>(activeCourseId || courses[0]?.id || '');
  const [targetNotebookId, setTargetNotebookId] = useState<string>('');
  const [saveAsNewTopic, setSaveAsNewTopic] = useState(true);
  const [alsoSaveMaterial, setAlsoSaveMaterial] = useState(true);
  const [paperSettings, setPaperSettings] = useState<PaperSettings>(DEFAULT_PAPER_SETTINGS);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(() => t('מוכן להמרת A4', 'Ready for A4 conversion'));
  const [useVectorInk, setUseVectorInk] = useState(true);
  const [deepAiMode, setDeepAiMode] = useState(true);
  const [conversionMode, setConversionMode] = useState<DocumentConversionMode>('faithful');
  const [showOriginalSideBySide, setShowOriginalSideBySide] = useState(false);
  const [originalViewMode, setOriginalViewMode] = useState<'visual' | 'text'>('visual');
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [stageWidthPx, setStageWidthPx] = useState<number>(960);

  const [activePdfFile, setActivePdfFile] = useState<File | null>(null);
  const [pdfMeta, setPdfMeta] = useState<{
    fileName: string;
    numPages: number;
    fileSizeMB: number;
    sampleHasText: boolean;
  } | null>(null);
  const [pdfStartPage, setPdfStartPage] = useState<number>(1);
  const [pdfEndPage, setPdfEndPage] = useState<number>(1);
  const [pdfPagesCache, setPdfPagesCache] = useState<Record<number, CachedPdfPage>>({});
  const [batchProgressLabel, setBatchProgressLabel] = useState<string | null>(null);
  const [batchProgressPct, setBatchProgressPct] = useState<number | null>(null);
  const [isPreparingPdf, setIsPreparingPdf] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [openMenu, setOpenMenu] = useState<'export' | 'samples' | 'settings' | 'handwriting' | 'batch' | null>(null);
  const [visualTheme, setVisualTheme] = useState<DocumentVisualTheme>('warm-editorial');
  const [visualIntensity, setVisualIntensity] = useState<DocumentVisualIntensity>('balanced');
  const [dismissedAdditionIds, setDismissedAdditionIds] = useState<string[]>([]);
  const [acceptedAdditionIds, setAcceptedAdditionIds] = useState<string[]>([]);
  const [editedAdditions, setEditedAdditions] = useState<
    Record<string, { title?: string; text?: string }>
  >({});
  const [lastHybridBadge, setLastHybridBadge] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const conversionAbortRef = useRef<AbortController | null>(null);

  const cancelActiveConversion = () => {
    if (conversionAbortRef.current) {
      conversionAbortRef.current.abort();
      conversionAbortRef.current = null;
    }
  };

  useEffect(() => () => cancelActiveConversion(), []);

  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openMenu]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setStageWidthPx(w);
    };
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const targetCourse = useMemo(
    () => courses.find((c) => c.id === targetCourseId) ?? courses[0],
    [courses, targetCourseId],
  );
  const subNotebooks = targetCourse?.notebooks || [];

  useEffect(() => {
    if (activeCourseId && courses.some((c) => c.id === activeCourseId)) {
      setTargetCourseId(activeCourseId);
    }
  }, [activeCourseId, courses]);

  useEffect(() => {
    if (subNotebooks.length === 0) {
      setTargetNotebookId('');
      return;
    }
    if (!subNotebooks.some((nb) => nb.id === targetNotebookId)) {
      setTargetNotebookId(targetCourse?.activeNotebookId || subNotebooks[0].id);
    }
  }, [subNotebooks, targetCourse?.activeNotebookId, targetNotebookId]);

  const lineStepPx = getLineStepPx(paperSettings.density);
  const paperPalette = getPaperPalette(paperSettings.tone);

  const inkSizePx = Math.min(
    Math.round(lineStepPx * 0.96),
    profile.fontSize === 'small' ? 27 : profile.fontSize === 'large' ? 38 : 33,
  );

  const activeSlant =
    profile.stylePreset === 'calligraphic'
      ? -3.5
      : profile.stylePreset === 'lecture'
        ? 2.2
        : profile.slantDeg;

  const cachedConvertedPages = useMemo(
    () =>
      Object.entries(pdfPagesCache)
        .map(([pg, entry]) => ({ pageNum: Number(pg), doc: entry.doc }))
        .sort((a, b) => a.pageNum - b.pageNum)
        .map((x) => x.doc),
    [pdfPagesCache],
  );

  const sourceDocsForA4 = useMemo(() => {
    if (cachedConvertedPages.length > 0) return cachedConvertedPages;
    if (!documentContent.isBlank) return [documentContent];
    return [];
  }, [cachedConvertedPages, documentContent]);

  const enrichedDocsForA4 = useMemo(
    () =>
      sourceDocsForA4.map((doc) => ({
        ...doc,
        blocks: enrichConvertedBlocksVisually(doc.blocks || [], {
          theme: visualTheme,
          intensity: visualIntensity,
          lang,
          dismissedAdditionIds,
          acceptedAdditionIds,
          editedAdditions,
        }),
      })),
    [
      sourceDocsForA4,
      visualTheme,
      visualIntensity,
      lang,
      dismissedAdditionIds,
      acceptedAdditionIds,
      editedAdditions,
    ],
  );

  const a4Sheets = useMemo(
    () =>
      paginateDocumentPagesToA4(enrichedDocsForA4, paperSettings, {
        fontSize: profile.fontSize,
        spacing: profile.spacing,
        hasHeaderSlot: true,
        isCornell: paperSettings.style === 'cornell',
      }),
    [enrichedDocsForA4, paperSettings, profile.fontSize, profile.spacing],
  );

  const isSideBySideStacked = stageWidthPx < 920;

  const effectiveA4ZoomPct = useMemo(() => {
    if (typeof zoomMode === 'number') {
      return Math.max(45, Math.min(125, zoomMode));
    }
    const horizontalPadding = 24;
    const availW = Math.max(300, stageWidthPx - horizontalPadding);
    if (showOriginalSideBySide && !isSideBySideStacked) {
      const perSheetW = Math.max(280, (availW - 24) / 2);
      return Math.max(48, Math.min(95, Math.floor((perSheetW / A4_LOGICAL_WIDTH_PX) * 100)));
    }
    return Math.max(45, Math.min(100, Math.floor((availW / A4_LOGICAL_WIDTH_PX) * 100)));
  }, [zoomMode, stageWidthPx, showOriginalSideBySide, isSideBySideStacked]);

  const renderedA4WidthPx = Math.round((A4_LOGICAL_WIDTH_PX * effectiveA4ZoomPct) / 100);
  const renderedA4HeightPx = Math.round((A4_LOGICAL_HEIGHT_PX * effectiveA4ZoomPct) / 100);

  const unconvertedNextRange = useMemo(() => {
    if (!pdfMeta) return null;
    const convertedNums = new Set(Object.keys(pdfPagesCache).map(Number));
    let firstMissing = -1;
    for (let p = 1; p <= pdfMeta.numPages; p++) {
      if (!convertedNums.has(p)) {
        firstMissing = p;
        break;
      }
    }
    if (firstMissing === -1) return null;
    const endMissing = Math.min(pdfMeta.numPages, firstMissing + 7);
    return { start: firstMissing, end: endMissing, remaining: pdfMeta.numPages - convertedNums.size };
  }, [pdfMeta, pdfPagesCache]);

  const buildConvertedDoc = (
    fileName: string,
    data: {
      title?: string;
      introParagraph?: string;
      equation?: string;
      detailParagraph?: string;
      hasRefractionDiagram?: boolean;
      diagramCaption?: string;
      blocks?: ConvertedDocBlock[];
      cornellCues?: string[];
      cornellSummary?: string;
    },
    extra?: {
      pageNumber?: number;
      totalPages?: number;
      sourceSnapshotBase64?: string;
      modeOverride?: DocumentConversionMode;
    },
  ): ConvertedDocContent => {
    const defaultTitle = t('סיכום מומר', 'Converted Summary');
    const cleanBlocks: ConvertedDocBlock[] = Array.isArray(data.blocks)
      ? data.blocks.map((blk, i) => ({
          ...blk,
          id: blk.id || `blk-${Date.now()}-${i}`,
          text: blk.text ? formatSmartLineBreaks(blk.text, isRtl) : blk.text,
        }))
      : [];
    const legacyFromBlocks =
      cleanBlocks.length > 0
        ? summarizeBlocksToLegacyFields(cleanBlocks, data.title || defaultTitle)
        : null;

    return {
      fileName,
      title: data.title?.trim() || legacyFromBlocks?.title || defaultTitle,
      introParagraph: formatSmartLineBreaks(
        data.introParagraph || legacyFromBlocks?.introParagraph || '',
        isRtl,
      ),
      equation: (data.equation || legacyFromBlocks?.equation || '').trim(),
      detailParagraph: formatSmartLineBreaks(
        data.detailParagraph || legacyFromBlocks?.detailParagraph || '',
        isRtl,
      ),
      hasRefractionDiagram: Boolean(data.hasRefractionDiagram),
      diagramCaption: data.diagramCaption || legacyFromBlocks?.diagramCaption || '',
      blocks: cleanBlocks.length > 0 ? cleanBlocks : undefined,
      pageNumber: extra?.pageNumber,
      totalPages: extra?.totalPages,
      sourceSnapshotBase64: extra?.sourceSnapshotBase64,
      cornellCues: data.cornellCues?.length ? data.cornellCues : undefined,
      cornellSummary: data.cornellSummary?.trim() || undefined,
      conversionMode: extra?.modeOverride || conversionMode,
      isBlank: false,
    };
  };

  const runAiOrLocalConversion = async (params: {
    fileName: string;
    documentText: string;
    fallbackLocalText: string;
    imageBase64?: string;
    mode?: DocumentConversionMode;
    forceFirebaseHybrid?: boolean;
    signal?: AbortSignal;
  }) => {
    const activeMode = params.mode || conversionMode;
    const directCreds = params.forceFirebaseHybrid
      ? {
          provider: 'firebase-hybrid' as const,
          apiKey: 'firebase-ai-logic',
          model: 'gemini-2.5-flash',
          displayName: 'Firebase Hybrid AI',
        }
      : getActiveDirectCredentials();
    if (!directCreds) {
      return {
        data: convertDocumentLocally(params.fileName, params.fallbackLocalText, lang, activeMode),
        usedLocalFallback: false,
      };
    }

    try {
      const data = await runDirectConvertDocument({
        creds: directCreds,
        fileName: params.fileName,
        documentText: params.documentText,
        imageBase64: params.imageBase64 || undefined,
        mode: activeMode,
        deepMode: deepAiMode,
        signal: params.signal,
        lang,
      });
      if (data.hybridBadgeLabel) {
        setLastHybridBadge(data.hybridBadgeLabel);
      }
      return { data, usedLocalFallback: false };
    } catch (firstErr) {
      if (params.signal?.aborted) {
        throw firstErr;
      }
      // If a vision call failed (e.g., text-only model, 413 payload, or unsupported image) and we have extracted text,
      // retry once as text-only before falling back to deterministic local conversion.
      if (params.imageBase64 && params.fallbackLocalText.trim().length >= 20) {
        try {
          const textOnlyData = await runDirectConvertDocument({
            creds: directCreds,
            fileName: params.fileName,
            documentText: params.fallbackLocalText,
            mode: activeMode,
            deepMode: deepAiMode,
            signal: params.signal,
            lang,
          });
          if (textOnlyData.hybridBadgeLabel) {
            setLastHybridBadge(textOnlyData.hybridBadgeLabel);
          }
          return { data: textOnlyData, usedLocalFallback: false };
        } catch (retryErr) {
          if (params.signal?.aborted) throw retryErr;
        }
      }

      if (params.fallbackLocalText.trim().length > 0) {
        return {
          data: convertDocumentLocally(params.fileName, params.fallbackLocalText, lang, activeMode),
          usedLocalFallback: true,
          fallbackReason: firstErr instanceof Error ? firstErr.message : undefined,
        };
      }

      throw firstErr;
    }
  };

  const handleHybridSummarizeCurrentDoc = async () => {
    const compiledSource = [
      documentContent.title,
      documentContent.introParagraph,
      documentContent.equation,
      documentContent.detailParagraph,
      ...(documentContent.blocks || []).map((b) =>
        [b.text, b.formula, ...(b.items || [])].filter(Boolean).join('\n'),
      ),
    ]
      .filter(Boolean)
      .join('\n\n')
      .trim();

    if (!compiledSource) {
      setShowPasteModal(true);
      return;
    }

    cancelActiveConversion();
    const controller = new AbortController();
    conversionAbortRef.current = controller;
    setIsConverting(true);
    setErrorMsg(null);
    setConversionMode('study-summary');

    try {
      const { data, usedLocalFallback } = await runAiOrLocalConversion({
        fileName: documentContent.fileName || documentContent.title || 'Notes',
        documentText: compiledSource,
        fallbackLocalText: compiledSource,
        mode: 'study-summary',
        forceFirebaseHybrid: true,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const nextDoc = buildConvertedDoc(
        documentContent.fileName || documentContent.title || 'Hybrid Summary',
        data,
        { modeOverride: 'study-summary' },
      );
      onUpdateDocument(nextDoc);
      const badgeFromData =
        'hybridBadgeLabel' in data && typeof data.hybridBadgeLabel === 'string'
          ? data.hybridBadgeLabel
          : null;
      setSavedToast(
        badgeFromData ||
          (usedLocalFallback
            ? t('סוכם מקומית בכתב ידך', 'Summarized locally in your handwriting')
            : t('סוכם היברידית בכתב ידך', 'Hybrid AI summary ready in your handwriting')),
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t('שגיאה בסיכום ההיברידי.', 'Hybrid summarization failed.'),
        );
      }
    } finally {
      if (conversionAbortRef.current === controller) {
        conversionAbortRef.current = null;
      }
      setIsConverting(false);
    }
  };

  const convertSinglePdfPage = async (
    file: File,
    pageNumber: number,
    opts?: {
      force?: boolean;
      totalPagesHint?: number;
      keepBatchFlags?: boolean;
      signal?: AbortSignal;
      modeOverride?: DocumentConversionMode;
    },
  ) => {
    const cached = pdfPagesCache[pageNumber];
    if (cached && !opts?.force) {
      setUploadedFileBase64(cached.snapshotUrl);
      onUpdateDocument(cached.doc);
      return cached.doc;
    }

    let localController: AbortController | null = null;
    if (!opts?.keepBatchFlags) {
      cancelActiveConversion();
      localController = new AbortController();
      conversionAbortRef.current = localController;
      setIsPreparingPdf(true);
      setIsConverting(true);
      setErrorMsg(null);
    }
    const signal = opts?.signal || localController?.signal;

    try {
      const snap = await renderSinglePdfPageSnapshot(file, pageNumber, 1500);
      if (signal?.aborted) return null;
      const total = opts?.totalPagesHint || snap.numPages;
      if (pageNumber === 1) {
        setUploadedFileBase64(snap.imageDataUrl || null);
      }
      setOriginalViewMode(snap.imageDataUrl ? 'visual' : 'text');

      const docFileName =
        total > 1
          ? `${file.name} (${t(`עמוד ${pageNumber}/${total}`, `Page ${pageNumber}/${total}`)})`
          : file.name;
      const docTextInput =
        snap.pageText ||
        t(
          `עמוד סרוק ${pageNumber} מתוך ${total} בקובץ ${file.name}.`,
          `Scanned page ${pageNumber} of ${total} in file ${file.name}.`,
        );

      const { data, usedLocalFallback } = await runAiOrLocalConversion({
        fileName: docFileName,
        documentText: docTextInput,
        fallbackLocalText: snap.pageText || '',
        imageBase64: snap.imageDataUrl || undefined,
        mode: opts?.modeOverride,
        signal,
      });
      if (signal?.aborted) return null;

      const nextDoc = buildConvertedDoc(file.name, data, {
        pageNumber,
        totalPages: total,
        sourceSnapshotBase64: snap.imageDataUrl || undefined,
        modeOverride: opts?.modeOverride,
      });

      setPdfPagesCache((prev) => ({
        ...prev,
        [pageNumber]: { doc: nextDoc, snapshotUrl: snap.imageDataUrl },
      }));
      if (pageNumber === 1) {
        onUpdateDocument(nextDoc);
      }
      setSavedToast(
        usedLocalFallback
          ? t(
              `עמוד ${pageNumber}/${total} הומר מקומית (גיבוי אוטומטי)`,
              `Page ${pageNumber}/${total} converted locally (auto fallback)`,
            )
          : total > 1
            ? t(`עמוד ${pageNumber} מתוך ${total} הומר ל-A4`, `Page ${pageNumber} of ${total} converted to A4`)
            : t('הומר לעמוד A4 מלא', 'Converted to full A4 page'),
      );
      return nextDoc;
    } catch (err) {
      if (signal?.aborted) return null;
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(`שגיאה בהמרת עמוד ${pageNumber} ב-PDF.`, `Error converting PDF page ${pageNumber}.`),
      );
      return null;
    } finally {
      if (!opts?.keepBatchFlags) {
        if (conversionAbortRef.current === localController) {
          conversionAbortRef.current = null;
        }
        setIsPreparingPdf(false);
        setIsConverting(false);
      }
    }
  };

  const convertPdfPageRangeBatch = async (
    file: File,
    startPage: number,
    endPage: number,
    numPages: number,
    opts?: { force?: boolean; modeOverride?: DocumentConversionMode },
  ) => {
    const safeStart = Math.max(1, Math.min(numPages, startPage));
    const safeEnd = Math.max(safeStart, Math.min(numPages, safeStart + 7, endPage));
    const totalToConvert = safeEnd - safeStart + 1;

    cancelActiveConversion();
    const controller = new AbortController();
    conversionAbortRef.current = controller;

    setIsPreparingPdf(true);
    setIsConverting(true);
    setErrorMsg(null);
    let convertedCount = 0;

    try {
      // Single-open PDF batch: parses the PDF document ONCE for the entire page range!
      const batchRes = await renderPdfPageBatchSnapshots(file, safeStart, safeEnd, {
        maxDim: 1500,
        signal: controller.signal,
        onPageReady: async (snap) => {
          if (controller.signal.aborted) return false;
          const p = snap.pageNumber;
          setBatchProgressLabel(
            t(
              `ממיר עמוד ${p} מתוך ${safeEnd} לכתב ידך (A4)...`,
              `Converting page ${p} of ${safeEnd} to your handwriting (A4)...`,
            ),
          );
          setBatchProgressPct(Math.round((convertedCount / totalToConvert) * 100));

          if (p === 1) {
            setUploadedFileBase64(snap.imageDataUrl || null);
          }
          setOriginalViewMode(snap.imageDataUrl ? 'visual' : 'text');

          const docFileName =
            numPages > 1
              ? `${file.name} (${t(`עמוד ${p}/${numPages}`, `Page ${p}/${numPages}`)})`
              : file.name;
          const docTextInput =
            snap.pageText ||
            t(
              `עמוד סרוק ${p} מתוך ${numPages} בקובץ ${file.name}.`,
              `Scanned page ${p} of ${numPages} in file ${file.name}.`,
            );

          const { data } = await runAiOrLocalConversion({
            fileName: docFileName,
            documentText: docTextInput,
            fallbackLocalText: snap.pageText || '',
            imageBase64: snap.imageDataUrl || undefined,
            mode: opts?.modeOverride,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return false;

          const nextDoc = buildConvertedDoc(file.name, data, {
            pageNumber: p,
            totalPages: numPages,
            sourceSnapshotBase64: snap.imageDataUrl || undefined,
            modeOverride: opts?.modeOverride,
          });

          setPdfPagesCache((prev) => ({
            ...prev,
            [p]: { doc: nextDoc, snapshotUrl: snap.imageDataUrl },
          }));
          if (p === 1 || convertedCount === 0) {
            onUpdateDocument(nextDoc);
          }
          convertedCount += 1;
          setBatchProgressPct(Math.round((convertedCount / totalToConvert) * 100));
          return true;
        },
      });

      if (batchRes.aborted) {
        setSavedToast(
          convertedCount > 0
            ? t(
                `ההמרה נעצרה — נשמרו ${convertedCount} עמודים שכבר הומרו`,
                `Conversion stopped — kept ${convertedCount} converted pages`,
              )
            : t('ההמרה בוטלה', 'Conversion cancelled'),
        );
      } else if (convertedCount > 0) {
        setSavedToast(
          convertedCount > 1
            ? t(`הומרו ${convertedCount} עמודי A4 מלאים`, `Converted ${convertedCount} full A4 pages`)
            : t('הומר לעמוד A4 מלא', 'Converted to full A4 page'),
        );
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t('שגיאה בהמרת עמודי ה-PDF.', 'Error converting PDF pages.'),
        );
      }
    } finally {
      if (conversionAbortRef.current === controller) {
        conversionAbortRef.current = null;
      }
      setBatchProgressLabel(null);
      setBatchProgressPct(null);
      setIsPreparingPdf(false);
      setIsConverting(false);
    }
  };

  const processIncomingFile = async (file: File) => {
    setErrorMsg(null);

    const isPdf = isPdfFile(file);
    const isDocx = isDocxFile(file);
    const isText =
      file.type.startsWith('text/') ||
      /\.(txt|md|markdown|csv|json)$/i.test(file.name);
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);

    const maxBytes = isPdf ? MAX_HEAVY_PDF_BYTES : MAX_IMAGE_FILE_BYTES;
    if (file.size > maxBytes) {
      setErrorMsg(
        isPdf
          ? t(
              'קובץ ה-PDF גדול מדי (מעל 100MB). ניתן לפצל לקובץ קטן יותר.',
              'PDF file is too large (over 100MB). Please split into a smaller file.',
            )
          : t(
              'הקובץ גדול מדי (מעל 35MB). העלו תמונה או קובץ טקסט עד 35MB.',
              'File is too large (over 35MB). Upload an image or text file up to 35MB.',
            ),
      );
      return;
    }

    if (isPdf) {
      setIsPreparingPdf(true);
      setIsConverting(true);
      setUploadedFileBase64(null);
      setPdfPagesCache({});
      try {
        const meta = await inspectPdfFile(file);
        const autoEnd =
          meta.numPages <= AUTO_CONVERT_ALL_PDF_MAX_PAGES
            ? meta.numPages
            : Math.min(meta.numPages, AUTO_CONVERT_LARGE_PDF_INITIAL_PAGES);

        setActivePdfFile(file);
        setPdfMeta({
          fileName: file.name,
          numPages: meta.numPages,
          fileSizeMB: meta.fileSizeMB,
          sampleHasText: meta.sampleHasText,
        });
        setPdfStartPage(1);
        setPdfEndPage(autoEnd);

        // Automatically convert every page (up to 8 pages, e.g., a 2-page PDF converts both Page 1 & Page 2 immediately)
        await convertPdfPageRangeBatch(file, 1, autoEnd, meta.numPages, { force: true });
      } catch (err) {
        setIsPreparingPdf(false);
        setIsConverting(false);
        setErrorMsg(err instanceof Error ? err.message : t('שגיאה בפתיחת קובץ ה-PDF.', 'Error opening PDF file.'));
      }
      return;
    }

    setActivePdfFile(null);
    setPdfMeta(null);
    setPdfPagesCache({});

    if (isDocx) {
      setIsConverting(true);
      try {
        const extracted = await extractDocxText(file);
        setUploadedFileBase64(null);
        setOriginalViewMode('text');
        await runGeminiConversion({ fileName: file.name, documentText: extracted });
      } catch (err) {
        setIsConverting(false);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t('שגיאה בקריאת קובץ ה-Word (.docx).', 'Error reading Word (.docx) file.'),
        );
      }
      return;
    }

    if (isText) {
      const text = await file.text();
      setUploadedFileBase64(null);
      setOriginalViewMode('text');
      await runGeminiConversion({ fileName: file.name, documentText: text });
      return;
    }

    if (!isImage) {
      setErrorMsg(
        t(
          `סוג הקובץ "${file.name}" אינו נתמך עדיין. ניתן להעלות PDF, Word (.docx), תמונה (PNG/JPG/WebP) או קובץ טקסט (.txt/.md).`,
          `File type "${file.name}" is not supported yet. Please upload a PDF, Word (.docx), image (PNG/JPG/WebP), or text file (.txt/.md).`,
        ),
      );
      return;
    }

    setIsConverting(true);
    try {
      const compactDataUrl = await downscaleImageFileToDataUrl(file, 1600, 0.85);
      setUploadedFileBase64(compactDataUrl);
      setOriginalViewMode('visual');
      await runGeminiConversion({
        fileName: file.name,
        imageBase64: compactDataUrl,
        documentText: t(
          `נא לחלץ במדויק את כל הכותרות, הפסקאות, הרשימות, הטבלאות, הנוסחאות והשרטוטים מתוך הקובץ המצורף (${file.name}).`,
          `Please accurately extract all headings, paragraphs, lists, tables, formulas, and diagrams from the attached file (${file.name}).`,
        ),
      });
    } catch (err) {
      setIsConverting(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('אירעה שגיאה בקריאת התמונה מהמכשיר. נסו שוב.', 'Error reading the image from your device. Please try again.'),
      );
    }
  };

  const processIncomingFiles = async (files: File[]) => {
    if (files.length === 0) return;
    if (files.length === 1) {
      await processIncomingFile(files[0]);
      return;
    }

    // Multi-Photo Batch Stitcher: when multiple images are uploaded/dropped together,
    // stitch them sequentially into a unified multi-page A4 handwritten document.
    const imageFiles = files
      .filter(
        (f) =>
          f.type.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name),
      )
      .slice(0, 10);

    if (imageFiles.length === 0) {
      await processIncomingFile(files[0]);
      return;
    }

    cancelActiveConversion();
    const controller = new AbortController();
    conversionAbortRef.current = controller;

    setActivePdfFile(null);
    setPdfMeta(null);
    setPdfPagesCache({});
    setUploadedFileBase64(null);
    setOriginalViewMode('visual');
    setErrorMsg(null);
    setIsConverting(true);

    let convertedCount = 0;
    try {
      for (let i = 0; i < imageFiles.length; i += 1) {
        if (controller.signal.aborted) break;
        const imgFile = imageFiles[i];
        const pageNum = i + 1;
        setBatchProgressLabel(
          t(
            `ממיר תמונה ${pageNum} מתוך ${imageFiles.length} לכתב ידך (A4)...`,
            `Converting photo ${pageNum} of ${imageFiles.length} to your handwriting (A4)...`,
          ),
        );
        setBatchProgressPct(Math.round((i / imageFiles.length) * 100));

        const compactDataUrl = await downscaleImageFileToDataUrl(imgFile, 1600, 0.85);
        if (controller.signal.aborted) break;
        if (i === 0) setUploadedFileBase64(compactDataUrl);

        const { data } = await runAiOrLocalConversion({
          fileName: imgFile.name,
          imageBase64: compactDataUrl,
          documentText: t(
            `נא לחלץ במדויק את כל הכותרות, הפסקאות, הרשימות, הטבלאות, הנוסחאות והשרטוטים מתוך התמונה המצורפת (${imgFile.name}, עמוד ${pageNum}/${imageFiles.length}).`,
            `Please accurately extract all headings, paragraphs, lists, tables, formulas, and diagrams from the attached photo (${imgFile.name}, page ${pageNum}/${imageFiles.length}).`,
          ),
          fallbackLocalText: '',
          signal: controller.signal,
        });
        if (controller.signal.aborted) break;

        const nextDoc = buildConvertedDoc(imgFile.name, data, {
          pageNumber: pageNum,
          totalPages: imageFiles.length,
          sourceSnapshotBase64: compactDataUrl,
        });
        setPdfPagesCache((prev) => ({
          ...prev,
          [pageNum]: { doc: nextDoc, snapshotUrl: compactDataUrl },
        }));
        if (i === 0) {
          onUpdateDocument(nextDoc);
        }
        convertedCount += 1;
        setBatchProgressPct(Math.round((convertedCount / imageFiles.length) * 100));
      }

      if (convertedCount > 0) {
        setSavedToast(
          controller.signal.aborted
            ? t(
                `ההמרה נעצרה — נשמרו ${convertedCount} תמונות`,
                `Stopped — kept ${convertedCount} photos`,
              )
            : t(
                `אוחדו ${convertedCount} תמונות למסמך A4 בכתב ידך`,
                `Stitched ${convertedCount} photos into an A4 handwritten document`,
              ),
        );
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t('שגיאה בהמרת התמונות.', 'Error converting photos.'),
        );
      }
    } finally {
      if (conversionAbortRef.current === controller) {
        conversionAbortRef.current = null;
      }
      setBatchProgressLabel(null);
      setBatchProgressPct(null);
      setIsConverting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
    if (selectedFiles.length === 0) return;
    try {
      await processIncomingFiles(selectedFiles);
    } finally {
      e.target.value = '';
    }
  };

  const mutateBlockAcrossDocs = (
    blockId: string,
    updater: (blocks: ConvertedDocBlock[]) => ConvertedDocBlock[],
  ) => {
    const stripSuffix = (id: string) => id.replace(/-(?:p|l|t)\d+$/, '');
    const targetBaseId = stripSuffix(blockId);
    const applyToDoc = (doc: ConvertedDocContent): ConvertedDocContent => {
      if (!doc.blocks || doc.blocks.length === 0) return doc;
      const matches = doc.blocks.some(
        (b) => b.id === blockId || b.id === targetBaseId,
      );
      if (!matches) return doc;
      const nextBlocks = updater(doc.blocks);
      const legacy = summarizeBlocksToLegacyFields(nextBlocks, doc.title);
      return {
        ...doc,
        title: legacy.title || doc.title,
        introParagraph: legacy.introParagraph,
        equation: legacy.equation,
        detailParagraph: legacy.detailParagraph,
        blocks: nextBlocks,
      };
    };

    if (Object.keys(pdfPagesCache).length > 0) {
      setPdfPagesCache((prev) => {
        const next: Record<number, CachedPdfPage> = {};
        for (const [k, entry] of Object.entries(prev)) {
          next[Number(k)] = { ...entry, doc: applyToDoc(entry.doc) };
        }
        return next;
      });
    }
    if (!documentContent.isBlank) {
      onUpdateDocument(applyToDoc(documentContent));
    }
  };

  const handleEditSourceBlock = (
    blockId: string,
    patch: { text?: string; formula?: string; items?: string[] },
  ) => {
    const baseId = blockId.replace(/-(?:p|l|t)\d+$/, '');
    mutateBlockAcrossDocs(blockId, (blocks) =>
      blocks.map((b) =>
        b.id === blockId || b.id === baseId
          ? {
              ...b,
              ...(patch.text !== undefined ? { text: patch.text } : {}),
              ...(patch.formula !== undefined ? { formula: patch.formula } : {}),
              ...(patch.items !== undefined ? { items: patch.items } : {}),
            }
          : b,
      ),
    );
    setSavedToast(t('השינוי עודכן בכתב היד שלך ✓', 'Updated in your handwriting ✓'));
  };

  const handleDeleteSourceBlock = (blockId: string) => {
    const baseId = blockId.replace(/-(?:p|l|t)\d+$/, '');
    mutateBlockAcrossDocs(blockId, (blocks) =>
      blocks.filter((b) => b.id !== blockId && b.id !== baseId),
    );
    setSavedToast(t('הבלוק הוסר מהעמוד', 'Block removed from page'));
  };

  const handleSetBlockHighlight = (
    blockId: string,
    color: OrganicHighlightColor | undefined,
  ) => {
    const baseId = blockId.replace(/-(?:p|l|t)\d+$/, '');
    mutateBlockAcrossDocs(blockId, (blocks) =>
      blocks.map((b) =>
        b.id === blockId || b.id === baseId ? { ...b, highlightColor: color } : b,
      ),
    );
  };

  const handleRemoveCachedPage = (sourcePageNum: number) => {
    setPdfPagesCache((prev) => {
      const next = { ...prev };
      delete next[sourcePageNum];
      const remainingKeys = Object.keys(next)
        .map(Number)
        .sort((a, b) => a - b);
      if (remainingKeys.length === 0) {
        onUpdateDocument(EMPTY_DOCUMENT);
      } else {
        onUpdateDocument(next[remainingKeys[0]].doc);
      }
      return next;
    });
    setSavedToast(t(`עמוד ${sourcePageNum} הוסר`, `Page ${sourcePageNum} removed`));
  };

  const runGeminiConversion = async (payload: {
    fileName?: string;
    documentText?: string;
    imageBase64?: string;
    modeOverride?: DocumentConversionMode;
  }) => {
    const targetMode = payload.modeOverride || conversionMode;
    if (activePdfFile && pdfMeta && !payload.documentText && !payload.imageBase64) {
      const pagesToReconvert = Object.keys(pdfPagesCache).map(Number).sort((a, b) => a - b);
      const start = pagesToReconvert[0] || 1;
      const end = pagesToReconvert[pagesToReconvert.length - 1] || Math.min(pdfMeta.numPages, AUTO_CONVERT_ALL_PDF_MAX_PAGES);
      await convertPdfPageRangeBatch(activePdfFile, start, end, pdfMeta.numPages, {
        force: true,
        modeOverride: targetMode,
      });
      return;
    }

    cancelActiveConversion();
    const controller = new AbortController();
    conversionAbortRef.current = controller;

    setIsConverting(true);
    setErrorMsg(null);
    try {
      const hasContent =
        Boolean(payload.documentText?.trim()) ||
        Boolean(payload.imageBase64) ||
        Boolean(uploadedFileBase64) ||
        !documentContent.isBlank;

      if (!hasContent) {
        setErrorMsg(t('העלו קובץ (PDF / Word / תמונה / טקסט) או הזינו טקסט להמרה.', 'Upload a file (PDF / Word / image / text) or enter text to convert.'));
        setIsConverting(false);
        return;
      }

      const resolvedFileName = payload.fileName || documentContent.fileName || 'document.txt';
      const resolvedImage = payload.imageBase64 || uploadedFileBase64 || undefined;
      const resolvedText =
        payload.documentText ||
        `${documentContent.title}\n${documentContent.introParagraph}\n${documentContent.equation}\n${documentContent.detailParagraph}`;
      const fallbackLocalText = resolvedImage && !payload.documentText ? '' : payload.imageBase64 ? '' : resolvedText;

      const { data, usedLocalFallback } = await runAiOrLocalConversion({
        fileName: resolvedFileName,
        documentText: resolvedText,
        fallbackLocalText,
        imageBase64: resolvedImage,
        mode: targetMode,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      const nextDoc = buildConvertedDoc(
        payload.fileName || documentContent.fileName || 'converted_document.pdf',
        data,
        {
          sourceSnapshotBase64: resolvedImage,
          modeOverride: targetMode,
        },
      );
      onUpdateDocument(nextDoc);
      setSavedToast(
        usedLocalFallback
          ? t('הומר מקומית למסמך A4 (גיבוי אוטומטי)', 'Converted locally to A4 (auto fallback)')
          : t('הומר למסמך A4 בכתב ידך', 'Converted to A4 in your handwriting'),
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMsg(err instanceof Error ? err.message : t('שגיאה בהמרת המסמך', 'Error converting document'));
      }
    } finally {
      if (conversionAbortRef.current === controller) {
        conversionAbortRef.current = null;
      }
      setIsConverting(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawTextInput.trim()) return;
    setShowPasteModal(false);
    setActivePdfFile(null);
    setPdfMeta(null);
    setPdfPagesCache({});
    setUploadedFileBase64(null);
    setOriginalViewMode('text');
    await runGeminiConversion({
      fileName: t('מסמך_מותאם.txt', 'custom_document.txt'),
      documentText: rawTextInput.trim(),
    });
  };

  const handleClearToBlank = () => {
    cancelActiveConversion();
    setUploadedFileBase64(null);
    setActivePdfFile(null);
    setPdfMeta(null);
    setPdfPagesCache({});
    setBatchProgressLabel(null);
    setBatchProgressPct(null);
    setRawTextInput('');
    onUpdateDocument(EMPTY_DOCUMENT);
    setSavedToast(t('נקי ומוכן', 'Clean & ready'));
  };

  const handleExportAllA4Pdf = async () => {
    if (a4Sheets.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    setOpenMenu(null);
    try {
      const pages = convertedSheetsToNotebookPages(a4Sheets, paperSettings, lang, {
        visualTheme,
        visualIntensity,
      });
      const baseName =
        pdfMeta?.fileName?.replace(/\.pdf$/i, '') ||
        a4Sheets[0]?.doc.title ||
        t('מסמך_A4_מומר', 'converted_a4_document');
      await exportNotebookAsStyledPdf({
        courseTitle: baseName,
        pages,
        dna: dnaStore,
        defaultPaperSettings: paperSettings,
        includeCoverPage: false,
        onProgress: (cur, tot) => {
          setSavedToast(t(`מייצא עמוד A4 ${cur}/${tot}...`, `Exporting A4 page ${cur}/${tot}...`));
        },
      });
      setSavedToast(
        t(`יוצא PDF של ${a4Sheets.length} עמודי A4`, `Exported ${a4Sheets.length}-page A4 PDF`),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('שגיאה בייצוא PDF.', 'Error exporting PDF.'));
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleSaveAllA4ToNotebook = () => {
    if (a4Sheets.length === 0) return;
    const pagesToSave = a4Sheets.map((s) => s.doc);
    onSaveToNotebook({
      doc: pagesToSave[0],
      pagesToSave,
      targetCourseId,
      targetNotebookId: targetNotebookId || undefined,
      saveAsNewTopic,
      alsoSaveMaterial,
      paperSettings,
      visualTheme,
      visualIntensity,
    });
  };

  const hasConvertedContent = a4Sheets.length > 0;

  return (
    <div
      className="flex-1 min-w-0 min-h-screen flex flex-col bg-ketav-page overflow-y-auto"
      onClick={() => setOpenMenu(null)}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragActive) setIsDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragActive(false);
        const droppedFiles = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
        if (droppedFiles.length > 0) {
          void processIncomingFiles(droppedFiles);
        }
      }}
    >
      <div className="px-4 sm:px-6 lg:px-8 py-4 max-w-[1440px] w-full mx-auto space-y-3.5 flex-1">
        {/* Sleek Single-Row Studio Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-2.5 text-start min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tracking-tight">
              {t('המרת מסמך', 'Document Studio')}
            </h1>
            {hasConvertedContent && (
              <span className="px-2 py-0.5 rounded-full bg-[#F4F1EA] dark:bg-[#152721] border border-[#E2DDD0] dark:border-[#243D33] text-[11px] font-mono-num font-semibold text-[#093626] dark:text-[#EAF3EE]">
                {t(`${a4Sheets.length} עמ׳ A4`, `${a4Sheets.length} A4 ${a4Sheets.length === 1 ? 'page' : 'pages'}`)}
              </span>
            )}
            {lastHybridBadge ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E9F2DD] dark:bg-[#193529] border border-[#B8D78A] dark:border-[#34614A] text-[11px] font-bold text-[#093626] dark:text-[#A3E635]">
                {lastHybridBadge}
              </span>
            ) : hasConvertedContent ? (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#3F6212] dark:text-[#A3E635] font-medium">
                <Check className="w-3 h-3" />
                <span>{savedToast}</span>
              </span>
            ) : null}
          </div>

          <div
            className="flex flex-wrap items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold transition-colors shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
              <span>{t('העלה קובץ', 'Upload')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.txt,text/plain,.md,text/markdown,.csv,image/*"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              disabled={isConverting}
              onClick={() => void handleHybridSummarizeCurrentDoc()}
              title={t(
                'סיכום היברידי ב-Firebase AI Logic (על המכשיר עם Gemini Nano ומסמכים ארוכים בענן)',
                'Firebase AI Logic Hybrid Summarize (On-Device Gemini Nano <-> Cloud Gemini)',
              )}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F8EF] dark:bg-[#163024] hover:bg-[#E6F1D8] dark:hover:bg-[#1E4030] border border-[#B8D78A] dark:border-[#34614A] text-xs font-bold text-[#093626] dark:text-[#A3E635] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>{t('סיכום AI', 'Hybrid AI Summarize')}</span>
            </button>

            {hasConvertedContent && (
              <div className="relative">
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#11201B] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExportingPdf ? t('מייצא...', 'Exporting...') : t('ייצוא', 'Export')}</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>

                {openMenu === 'export' && (
                  <div className="absolute end-0 top-full mt-1.5 z-40 w-60 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-1.5 text-start space-y-0.5">
                    <button
                      type="button"
                      disabled={isExportingPdf}
                      onClick={() => void handleExportAllA4Pdf()}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#093626] dark:text-[#A3E635] bg-[#F2F8EA] dark:bg-[#163024] hover:bg-[#E6F1D8] dark:hover:bg-[#1E4030] cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 shrink-0" />
                      <span className="flex-1">
                        {t(`ייצוא PDF (${a4Sheets.length} עמ׳)`, `Styled PDF (${a4Sheets.length}p)`)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        if (a4Sheets[0]) {
                          exportDocumentAsPng(a4Sheets[0].doc, dnaStore, paperSettings);
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635] shrink-0" />
                      <span>{t('תמונת PNG (עמוד 1)', 'PNG Image (Page 1)')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        window.print();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6] shrink-0" />
                      <span>{t('הדפסה', 'Print A4')}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {hasConvertedContent && (
              <button
                type="button"
                onClick={handleClearToBlank}
                title={t('נקה מסמך', 'Clear document')}
                className="p-2 rounded-xl text-[#6B7280] dark:text-[#9AB1A6] hover:text-red-700 dark:hover:text-red-400 hover:bg-white/80 dark:hover:bg-[#1A3028] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </header>

        {/* Unified Minimalist Studio Control Bar (Single Clean Row) */}
        <div
          className="space-y-2 no-print"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white/90 dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] px-2.5 py-1.5 shadow-2xs">
            {/* Start group: Segmented Mode Switcher + PDF Meta */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label={t('סגנון המרה', 'Conversion mode')}
                className="inline-flex items-center p-0.5 rounded-xl bg-[#F4F1EA] dark:bg-[#0D1A15] border border-[#E5E0D5] dark:border-[#233B32]"
              >
                {(
                  [
                    { id: 'faithful', labelHe: '1:1', labelEn: '1:1' },
                    { id: 'study-summary', labelHe: 'סיכום', labelEn: 'Summary' },
                    { id: 'formula-sheet', labelHe: 'נוסחאות', labelEn: 'Formulas' },
                    { id: 'cornell-smart', labelHe: 'קורנל', labelEn: 'Cornell' },
                  ] as const
                ).map((opt) => {
                  const active = conversionMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isConverting}
                      onClick={() => {
                        setConversionMode(opt.id);
                        if (opt.id === 'cornell-smart') {
                          setPaperSettings((prev) => ({ ...prev, style: 'cornell' }));
                        }
                        if (hasConvertedContent) {
                          void runGeminiConversion({ modeOverride: opt.id });
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] shadow-2xs'
                          : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                      }`}
                    >
                      {lang === 'en' ? opt.labelEn : opt.labelHe}
                    </button>
                  );
                })}
              </div>

              {activePdfFile && pdfMeta && (
                <div className="flex items-center gap-1.5 text-xs text-[#093626] dark:text-[#EAF3EE]">
                  <FileText className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                  <span className="font-semibold truncate max-w-[140px]">{pdfMeta.fileName}</span>
                  <span className="text-[#586A61] dark:text-[#9AB1A6] font-mono-num text-[11px]">
                    ({Object.keys(pdfPagesCache).length}/{pdfMeta.numPages})
                  </span>
                  {pdfMeta.numPages > 1 && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOpenMenu((m) => (m === 'batch' ? null : 'batch'))}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E9F2DD] dark:bg-[#193529] text-[11px] font-semibold text-[#093626] dark:text-[#A3E635] cursor-pointer whitespace-nowrap"
                      >
                        <span>{t('עמודים', 'Pages')}</span>
                        <ChevronDown className="w-3 h-3" />
                      </button>
                      {openMenu === 'batch' && (
                        <div className="absolute start-0 top-full mt-1.5 z-40 w-60 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-3 space-y-2.5 text-start">
                          <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                            {t(`טווח עמודי PDF (${pdfMeta.numPages})`, `PDF Range (${pdfMeta.numPages} pp.)`)}
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="flex-1 space-y-1 text-[11px] text-[#4B5E55] dark:text-[#B4C8BE]">
                              <span>{t('מ-', 'From')}</span>
                              <input
                                type="number"
                                min={1}
                                max={pdfMeta.numPages}
                                value={pdfStartPage}
                                onChange={(e) => {
                                  const nextStart = Math.max(1, Math.min(pdfMeta.numPages, Number(e.target.value) || 1));
                                  setPdfStartPage(nextStart);
                                  setPdfEndPage((prevEnd) =>
                                    Math.max(nextStart, Math.min(pdfMeta.numPages, nextStart + 7, prevEnd)),
                                  );
                                }}
                                className="w-full px-2 py-1 rounded-lg border border-[#DFD8CA] dark:border-[#243D33] bg-[#FAF9F5] dark:bg-[#0D1A15] text-center font-mono-num text-[#093626] dark:text-[#EAF3EE]"
                              />
                            </label>
                            <label className="flex-1 space-y-1 text-[11px] text-[#4B5E55] dark:text-[#B4C8BE]">
                              <span>{t('עד', 'To')}</span>
                              <input
                                type="number"
                                min={pdfStartPage}
                                max={Math.min(pdfMeta.numPages, pdfStartPage + 7)}
                                value={pdfEndPage}
                                onChange={(e) =>
                                  setPdfEndPage(
                                    Math.max(
                                      pdfStartPage,
                                      Math.min(pdfMeta.numPages, pdfStartPage + 7, Number(e.target.value) || pdfStartPage),
                                    ),
                                  )
                                }
                                className="w-full px-2 py-1 rounded-lg border border-[#DFD8CA] dark:border-[#243D33] bg-[#FAF9F5] dark:bg-[#0D1A15] text-center font-mono-num text-[#093626] dark:text-[#EAF3EE]"
                              />
                            </label>
                          </div>
                          <button
                            type="button"
                            disabled={isPreparingPdf || isConverting}
                            onClick={() => {
                              setOpenMenu(null);
                              void convertPdfPageRangeBatch(activePdfFile, pdfStartPage, pdfEndPage, pdfMeta.numPages, { force: true });
                            }}
                            className="w-full py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] disabled:opacity-60 text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
                          >
                            {t('המר טווח', 'Convert Range')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* End group: Compact Popovers (Samples, Paper, Handwriting, Display & Modes) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Samples Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'samples' ? null : 'samples'))}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-[11.5px] font-medium text-[#374B42] dark:text-[#C4D6CD] cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>{t('דוגמאות', 'Samples')}</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
                {openMenu === 'samples' && (
                  <div className="absolute end-0 top-full mt-1.5 z-40 w-60 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-1.5 text-start space-y-0.5">
                    {Object.entries(getSampleDocuments(lang)).map(([key, sample]) => {
                      const isActive = !documentContent.isBlank && documentContent.title === sample.title && cachedConvertedPages.length === 0;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            setActivePdfFile(null);
                            setPdfMeta(null);
                            setPdfPagesCache({});
                            setUploadedFileBase64(null);
                            onUpdateDocument(sample);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer ${
                            isActive
                              ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-bold'
                              : 'text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                          }`}
                        >
                          <span className="truncate">{sample.title}</span>
                          {isActive && <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <PaperSettingsPicker
                value={paperSettings}
                onChange={setPaperSettings}
                compact
                placement="down"
              />

              {/* Handwriting Profile Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'handwriting' ? null : 'handwriting'))}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-[11.5px] font-medium text-[#374B42] dark:text-[#C4D6CD] cursor-pointer whitespace-nowrap transition-colors"
                >
                  <PenLine className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>{t('כתב יד', 'Handwriting')}</span>
                  <span className="text-[10px] font-mono-num opacity-75">
                    {dnaStore.overallKnowledge}%
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>

                {openMenu === 'handwriting' && (
                  <div className="absolute end-0 top-full mt-1.5 z-40 w-80 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-4 space-y-3.5 text-start">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                          {t('פרופיל כתב היד שלי', 'My Handwriting Profile')}
                        </div>
                        <div className="text-[10px] text-[#6B7280] dark:text-[#9AB1A6]">
                          {dnaStore.learnedCount > 0
                            ? t(
                                `${dnaStore.learnedCount}/${dnaStore.totalTrackedCount} תווים (${dnaStore.overallKnowledge}%)`,
                                `${dnaStore.learnedCount}/${dnaStore.totalTrackedCount} chars (${dnaStore.overallKnowledge}%)`,
                              )
                            : t('גופן קליגרפי בסיסי', 'Base calligraphic font')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onNavigate('handwriting');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#E8F1DC] dark:bg-[#193529] text-[#2F4F1C] dark:text-[#A3E635] text-[11px] font-semibold cursor-pointer"
                      >
                        {t('אמן כתב יד', 'Train')}
                      </button>
                    </div>

                    <div className="bg-[#FBF8F1] border border-[#E5DEC9] rounded-xl p-2.5 space-y-1.5 text-center">
                      <div className="flex justify-center">
                        <PersonalInkText
                          text="א ב ג ד ה ו ז ח ט י כ ל מ נ ס ע פ צ ק ר ש ת"
                          dna={dnaStore}
                          sizePx={13}
                          spacing="compact"
                          className="justify-center"
                        />
                      </div>
                      <div dir="ltr" className="flex justify-center">
                        <PersonalInkText
                          text="abc ABC 0123456789  x + y = z"
                          dna={dnaStore}
                          sizePx={13}
                          spacing="compact"
                          className="justify-center"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label className="text-[#4B5E55] dark:text-[#B4C8BE]">{t('סגנון', 'Style')}</label>
                        <select
                          value={profile.stylePreset}
                          onChange={(e) => {
                            const val = e.target.value as HandwritingStylePreset;
                            const label =
                              val === 'calligraphic'
                                ? t('קליגרפי מוקפד', 'Calligraphic')
                                : val === 'lecture'
                                  ? t('מהיר לשיעור', 'Lecture Quick')
                                  : t('סגנון טבעי', 'Natural Style');
                            onUpdateProfile({ stylePreset: val, styleLabel: label });
                          }}
                          className="bg-[#F7F5F0] dark:bg-[#0D1A15] border border-[#E2DDD0] dark:border-[#243D33] rounded-lg px-2.5 py-1 text-xs text-[#112A20] dark:text-[#EAF3EE]"
                        >
                          <option value="natural">{t('סגנון טבעי', 'Natural Style')}</option>
                          <option value="calligraphic">{t('קליגרפי מוקפד', 'Calligraphic')}</option>
                          <option value="lecture">{t('מהיר לשיעור', 'Lecture Quick')}</option>
                        </select>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <label className="text-[#4B5E55] dark:text-[#B4C8BE]">{t('ריווח', 'Spacing')}</label>
                        <select
                          value={profile.spacing}
                          onChange={(e) => onUpdateProfile({ spacing: e.target.value as HandwritingSpacing })}
                          className="bg-[#F7F5F0] dark:bg-[#0D1A15] border border-[#E2DDD0] dark:border-[#243D33] rounded-lg px-2.5 py-1 text-xs text-[#112A20] dark:text-[#EAF3EE]"
                        >
                          <option value="compact">{t('צפוף', 'Compact')}</option>
                          <option value="medium">{t('בינוני', 'Medium')}</option>
                          <option value="wide">{t('מרווח', 'Wide')}</option>
                        </select>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <label className="text-[#4B5E55] dark:text-[#B4C8BE]">{t('גודל כתב', 'Font Size')}</label>
                        <select
                          value={profile.fontSize}
                          onChange={(e) => onUpdateProfile({ fontSize: e.target.value as HandwritingSize })}
                          className="bg-[#F7F5F0] dark:bg-[#0D1A15] border border-[#E2DDD0] dark:border-[#243D33] rounded-lg px-2.5 py-1 text-xs text-[#112A20] dark:text-[#EAF3EE]"
                        >
                          <option value="small">{t('קטן', 'Small')}</option>
                          <option value="regular">{t('רגיל', 'Regular')}</option>
                          <option value="large">{t('גדול', 'Large')}</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Side-by-Side Compare (Icon Button when doc loaded) */}
              {hasConvertedContent && (
                <button
                  type="button"
                  onClick={() => setShowOriginalSideBySide((v) => !v)}
                  title={showOriginalSideBySide ? t('הסתר מקור', 'Hide Original') : t('השווה למקור', 'Compare Original')}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    showOriginalSideBySide
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                      : 'hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-[#374B42] dark:text-[#C4D6CD]'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{t('השווה', 'Compare')}</span>
                </button>
              )}

              {/* Unified Settings, Theme, Zoom & Modes Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'settings' ? null : 'settings'))}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] text-[11.5px] font-medium text-[#374B42] dark:text-[#C4D6CD] cursor-pointer whitespace-nowrap transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
                  <span>{t('עיצוב והגדרות', 'Display')}</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>

                {openMenu === 'settings' && (
                  <div className="absolute end-0 top-full mt-1.5 z-40 w-80 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-3 text-start space-y-3">
                    {hasConvertedContent && (
                      <>
                        {/* Visual Theme */}
                        <div className="space-y-1.5">
                          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#6B7280] dark:text-[#9AB1A6]">
                            {t('ערכת צבעים', 'Theme')}
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { id: 'warm-editorial', he: 'חם', en: 'Warm', dot: '#D97706' },
                                { id: 'pastel-calm', he: 'פסטל', en: 'Pastel', dot: '#5EA896' },
                                { id: 'classic-ink', he: 'קלאסי', en: 'Classic', dot: '#1E3A5F' },
                              ] as Array<{ id: DocumentVisualTheme; he: string; en: string; dot: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setVisualTheme(opt.id)}
                                className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                                  visualTheme === opt.id
                                    ? 'bg-[#093626] dark:bg-[#193529] text-white dark:text-[#A3E635]'
                                    : 'bg-[#FAF9F5] dark:bg-[#0D1A15] text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#F0ECE2]'
                                }`}
                              >
                                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: opt.dot }} />
                                <span>{t(opt.he, opt.en)}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Enrichment Intensity & Zoom */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#6B7280] dark:text-[#9AB1A6]">
                              {t('הדגשות', 'Highlights')}
                            </div>
                            <div className="inline-flex w-full bg-[#FAF9F5] dark:bg-[#0D1A15] rounded-lg p-0.5 border border-[#E5E0D5] dark:border-[#243D33]">
                              {(
                                [
                                  { id: 'minimal', he: 'עדין', en: 'Min' },
                                  { id: 'balanced', he: 'מאוזן', en: 'Mid' },
                                  { id: 'rich', he: 'עשיר', en: 'Rich' },
                                ] as Array<{ id: DocumentVisualIntensity; he: string; en: string }>
                              ).map((lvl) => (
                                <button
                                  key={lvl.id}
                                  type="button"
                                  onClick={() => setVisualIntensity(lvl.id)}
                                  className={`flex-1 py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                                    visualIntensity === lvl.id
                                      ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] shadow-2xs'
                                      : 'text-[#586A61] dark:text-[#9AB1A6]'
                                  }`}
                                >
                                  {t(lvl.he, lvl.en)}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#6B7280] dark:text-[#9AB1A6]">
                              {t('זום A4', 'A4 Zoom')}
                            </div>
                            <div className="flex items-center justify-between bg-[#FAF9F5] dark:bg-[#0D1A15] rounded-lg px-1 py-0.5 border border-[#E5E0D5] dark:border-[#243D33]">
                              <button
                                type="button"
                                onClick={() => setZoomMode(Math.max(50, effectiveA4ZoomPct - 10))}
                                className="p-1 text-[#4B5E55] dark:text-[#9AB1A6] cursor-pointer"
                              >
                                <ZoomOut className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setZoomMode(zoomMode === 'fit' ? 100 : 'fit')}
                                className="text-[10.5px] font-mono-num font-bold text-[#093626] dark:text-[#EAF3EE] cursor-pointer"
                              >
                                {effectiveA4ZoomPct}%
                              </button>
                              <button
                                type="button"
                                onClick={() => setZoomMode(Math.min(125, effectiveA4ZoomPct + 10))}
                                className="p-1 text-[#4B5E55] dark:text-[#9AB1A6] cursor-pointer"
                              >
                                <ZoomIn className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="border-t border-[#EFECE4] dark:border-[#233B32]" />
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setDeepAiMode((v) => !v)}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer text-start"
                    >
                      <div className="text-xs font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                        {t('חשיבה עמוקה לשרטוטים וטבלאות', 'Deep diagrams & tables')}
                      </div>
                      <span
                        className={`w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0 ${
                          deepAiMode ? 'bg-[#093626] dark:bg-[#84CC16]' : 'bg-[#D1D5DB] dark:bg-[#2A453B]'
                        }`}
                      >
                        <span
                          className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                            deepAiMode ? (isRtl ? '-translate-x-3.5' : 'translate-x-3.5') : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setUseVectorInk((v) => !v)}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer text-start"
                    >
                      <div className="text-xs font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                        {t('כתב יד וקטורי אישי', 'Personal vector ink')}
                      </div>
                      <span
                        className={`w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0 ${
                          useVectorInk ? 'bg-[#093626] dark:bg-[#84CC16]' : 'bg-[#D1D5DB] dark:bg-[#2A453B]'
                        }`}
                      >
                        <span
                          className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                            useVectorInk ? (isRtl ? '-translate-x-3.5' : 'translate-x-3.5') : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>

                    {hasConvertedContent && (
                      <div className="pt-1 border-t border-[#EFECE4] dark:border-[#233B32]">
                        <button
                          type="button"
                          disabled={isConverting}
                          onClick={() => {
                            setOpenMenu(null);
                            void runGeminiConversion({});
                          }}
                          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCw className={`w-3.5 h-3.5 ${isConverting ? 'animate-spin' : ''}`} />
                          <span>{t('המר מחדש', 'Re-convert')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Compact Horizontal Save-to-Notebook Bar (Only shown when A4 pages are ready) */}
          {hasConvertedContent && courses.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white/90 dark:bg-[#11201B] rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] px-3 py-2 text-xs shadow-2xs">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                <select
                  value={targetCourseId}
                  onChange={(e) => setTargetCourseId(e.target.value)}
                  className="bg-[#FAF9F5] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] rounded-lg px-2.5 py-1.5 text-xs text-[#112A20] dark:text-[#EAF3EE] max-w-[180px]"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>

                {onQuickCreateCourse && !showQuickCourseInput && (
                  <button
                    type="button"
                    onClick={() => setShowQuickCourseInput(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F1EA] dark:bg-[#152721] text-[11px] font-semibold text-[#093626] dark:text-[#A3E635] hover:bg-[#E9F2DD] dark:hover:bg-[#1F3A2E] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{t('קורס', 'Course')}</span>
                  </button>
                )}

                {onQuickCreateCourse && showQuickCourseInput && (
                  <div className="flex items-center gap-1 bg-white dark:bg-[#0D1A15] px-2 py-1 rounded-lg border border-[#84CC16]">
                    <input
                      type="text"
                      value={quickCourseTitle}
                      onChange={(e) => setQuickCourseTitle(e.target.value)}
                      placeholder={t('שם קורס...', 'Course name...')}
                      className="w-28 text-xs bg-transparent text-[#112A20] dark:text-[#EAF3EE] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const title = quickCourseTitle.trim();
                        if (!title) return;
                        const createdId = onQuickCreateCourse(title);
                        if (createdId) setTargetCourseId(createdId);
                        setQuickCourseTitle('');
                        setShowQuickCourseInput(false);
                      }}
                      className="px-2 py-0.5 rounded bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[10px] font-semibold cursor-pointer"
                    >
                      {t('צור', 'Add')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickCourseInput(false);
                        setQuickCourseTitle('');
                      }}
                      className="p-0.5 text-[#6B7280] dark:text-[#9AB1A6] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {subNotebooks.length > 0 && (
                  <select
                    value={targetNotebookId}
                    onChange={(e) => setTargetNotebookId(e.target.value)}
                    className="bg-[#FAF9F5] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] rounded-lg px-2.5 py-1.5 text-xs text-[#112A20] dark:text-[#EAF3EE] max-w-[160px]"
                  >
                    {subNotebooks.map((nb) => (
                      <option key={nb.id} value={nb.id}>
                        {nb.title}
                      </option>
                    ))}
                  </select>
                )}

                <div className="inline-flex items-center rounded-lg border border-[#DFD8CA] dark:border-[#243D33] overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSaveAsNewTopic(true)}
                    className={`px-2 py-1 cursor-pointer transition-colors ${
                      saveAsNewTopic
                        ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-semibold'
                        : 'bg-white dark:bg-[#0D1A15] text-[#586A61] dark:text-[#9AB1A6]'
                    }`}
                  >
                    {t('נושא חדש', 'New topic')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaveAsNewTopic(false)}
                    className={`px-2 py-1 cursor-pointer transition-colors ${
                      !saveAsNewTopic
                        ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-semibold'
                        : 'bg-white dark:bg-[#0D1A15] text-[#586A61] dark:text-[#9AB1A6]'
                    }`}
                  >
                    {t('נושא פעיל', 'Active')}
                  </button>
                </div>

                <label className="hidden xl:flex items-center gap-1.5 text-[11px] text-[#374B42] dark:text-[#C4D6CD] cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={alsoSaveMaterial}
                    onChange={(e) => setAlsoSaveMaterial(e.target.checked)}
                    className="accent-[#093626] dark:accent-[#A3E635] rounded"
                  />
                  <span>{t('שמור גם ל-AI', 'Index for AI')}</span>
                </label>

                {a4Sheets.length > 1 && (
                  <div className="hidden lg:flex items-center gap-1 ps-1">
                    {a4Sheets.map((s) => (
                      <button
                        key={`jump-${s.a4PageNumber}`}
                        type="button"
                        onClick={() => {
                          const el = document.getElementById(`a4-sheet-section-${s.a4PageNumber}`);
                          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="w-6 h-6 rounded-md bg-[#FAF9F5] dark:bg-[#152721] hover:bg-[#E9F2DD] dark:hover:bg-[#193529] border border-[#DFD8CA] dark:border-[#243D33] text-[10.5px] font-mono-num font-semibold text-[#093626] dark:text-[#A3E635] cursor-pointer"
                      >
                        {s.a4PageNumber}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveAllA4ToNotebook}
                className="px-3.5 py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
              >
                <BookPlus className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                <span>
                  {a4Sheets.length > 1
                    ? t(`שמור למחברת (${a4Sheets.length})`, `Save to Notebook (${a4Sheets.length})`)
                    : t('שמור למחברת', 'Save to Notebook')}
                </span>
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2 no-print">
            <span>{errorMsg}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void runGeminiConversion({})}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#152721] border border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-300 font-semibold hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
              >
                {t('נסה שוב', 'Retry')}
              </button>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="p-1 rounded-lg text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
                aria-label={t('סגור הודעת שגיאה', 'Dismiss error')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Live Multi-Page Conversion Progress Banner with Stop/Cancel */}
        {(isConverting || isPreparingPdf) && (
          <div className="rounded-2xl border border-[#84CC16]/60 bg-[#FAFDF5] dark:bg-[#142921] px-4 py-3 shadow-sm space-y-2 no-print">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-[#093626] dark:text-[#EAF3EE]">
                <RotateCw className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] animate-spin shrink-0" />
                <span>
                  {batchProgressLabel ||
                    (isPreparingPdf
                      ? t('קורא ומנתח את עמודי ה-PDF...', 'Reading & analyzing PDF pages...')
                      : t('ממיר לעמודי A4 מלאים בכתב היד האישי שלך...', 'Converting into full A4 pages in your handwriting...'))}
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-[11px] font-mono-num text-[#586A61] dark:text-[#9AB1A6]">
                  {batchProgressPct !== null ? `${batchProgressPct}%` : t('נא להמתין', 'Please wait')}
                </span>
                <button
                  type="button"
                  onClick={cancelActiveConversion}
                  className="px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-[11px] font-semibold cursor-pointer"
                >
                  {t('עצור', 'Stop')}
                </button>
              </div>
            </div>
            {batchProgressPct !== null && (
              <div className="w-full h-1.5 rounded-full bg-[#E5EEDC] dark:bg-[#1F3C31] overflow-hidden">
                <div
                  className="h-full bg-[#65A30D] dark:bg-[#A3E635] transition-all duration-300"
                  style={{ width: `${Math.max(8, batchProgressPct)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Main Full-Width Multi-Page A4 Stage */}
        <div ref={stageRef} className="w-full pb-12">
          {!hasConvertedContent ? (
            /* Clean A4-Proportioned Dropzone When Blank */
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragActive(true);
              }}
              onDragLeave={() => setIsDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragActive(false);
                const droppedFiles = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
                if (droppedFiles.length > 0) {
                  void processIncomingFiles(droppedFiles);
                }
              }}
              className={`mx-auto max-w-[818px] min-h-[540px] rounded-[24px] border-2 border-dashed transition-all flex flex-col items-center justify-center text-center p-8 sm:p-12 space-y-5 no-print ${
                isDragActive
                  ? 'border-[#65A30D] bg-[#E9F2DD]/50 dark:bg-[#193529]/70 scale-[1.005]'
                  : 'border-[#D5CEBE] dark:border-[#2A453B] bg-white/85 dark:bg-[#11201B]'
              }`}
            >
              <div className="w-14 h-14 rounded-2xl bg-[#E9F2DD] dark:bg-[#193529] flex items-center justify-center text-[#093626] dark:text-[#A3E635] shadow-2xs">
                <Upload className="w-7 h-7" />
              </div>

              <div className="space-y-1.5 max-w-md">
                <h2 className="text-lg sm:text-xl font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tracking-tight">
                  {isDragActive
                    ? t('שחררו כאן להמרה מיידית', 'Drop here to convert')
                    : t('גררו PDF, Word או תמונה', 'Drop a PDF, Word doc, or image')}
                </h2>
                <p className="text-xs sm:text-sm text-[#586A61] dark:text-[#9AB1A6]">
                  {t(
                    'מומר ישירות לעמודי A4 בכתב היד האישי שלך.',
                    'Converts straight into A4 sheets in your personal handwriting.',
                  )}
                </p>
              </div>

              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs sm:text-sm font-semibold cursor-pointer shadow-xs flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t('בחר קובץ', 'Choose File')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#F4F1EA] dark:bg-[#152721] hover:bg-[#EAE4D8] dark:hover:bg-[#1E362D] border border-[#DFD8CA] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE] text-xs sm:text-sm font-medium cursor-pointer"
                >
                  {t('הדבק טקסט', 'Paste Text')}
                </button>
              </div>

              <div className="pt-3 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                <span>{t('או נסו דוגמה:', 'Or try a sample:')}</span>
                {Object.entries(getSampleDocuments(lang))
                  .slice(0, 3)
                  .map(([key, sample]) => (
                    <button
                      key={`empty-sample-${key}`}
                      type="button"
                      onClick={() => {
                        setActivePdfFile(null);
                        setPdfMeta(null);
                        setPdfPagesCache({});
                        setUploadedFileBase64(null);
                        onUpdateDocument(sample);
                      }}
                      className="px-2.5 py-1 rounded-full bg-[#FAF9F5] dark:bg-[#152721] hover:bg-[#E9F2DD] dark:hover:bg-[#193529] border border-[#E2DDD0] dark:border-[#243D33] text-[#093626] dark:text-[#EAF3EE] font-medium cursor-pointer transition-colors"
                    >
                      {sample.title}
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            /* True Full-Size Multi-Page A4 Vertical Stack */
            <div className="a4-print-multipage flex flex-col items-center gap-6">
              {/* Honest Document Handwriting Gap Bar (Hebrew, English & Math) */}
              {gapReport.totalMissingCount > 0 && onUpdateDNA && (
                <div
                  className="no-print w-full rounded-2xl bg-[#FAF6EA] dark:bg-[#13241D] border border-[#E2D4AE] dark:border-[#2C4B3D] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs"
                  style={{ maxWidth: `${renderedA4WidthPx}px` }}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] font-mono-num font-bold text-[11px]">
                      {gapReport.authenticityPct}% {t('אותנטי', 'authentic')}
                    </span>
                    <span className="font-semibold text-[#112A20] dark:text-[#EAF3EE]">
                      {t('חסרים לכתב ידך במסמך זה:', 'Missing from your handwriting:')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {gapReport.allMissingChars.slice(0, 8).map((item) => (
                        <button
                          key={item.char}
                          type="button"
                          onClick={() => {
                            setQuickFillFocusChar(item.char);
                            setShowQuickFillModal(true);
                          }}
                          title={t(`לחץ להשלמת "${item.char}"`, `Click to write "${item.char}"`)}
                          className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#0D1A15] border border-amber-300/80 dark:border-amber-700/60 text-[11px] font-bold text-amber-950 dark:text-amber-200 hover:border-[#65A30D] cursor-pointer"
                        >
                          {item.char}
                        </button>
                      ))}
                      {gapReport.missingMathTemplates.slice(0, 2).map((tpl) => (
                        <span
                          key={tpl.id}
                          className="px-2 py-0.5 rounded-md bg-amber-100/80 dark:bg-amber-950/50 border border-amber-300/70 dark:border-amber-700/60 text-[10px] font-bold text-amber-900 dark:text-amber-200"
                        >
                          {t(tpl.labelHe, tpl.labelEn)}
                        </span>
                      ))}
                      {gapReport.totalMissingCount > 10 && (
                        <span className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] font-mono-num">
                          +{gapReport.totalMissingCount - 10}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setStrictAuthenticMode((v) => !v)}
                      title={t(
                        'במצב "אל תמציא" תווים שלא למדת ממך לא מסונתזים אלא מוצגים כמקום שמור לחיץ',
                        'In Strict No-Invent mode, unlearned characters are never faked — they show as clickable placeholders',
                      )}
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                        strictAuthenticMode
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'bg-white dark:bg-[#152721] border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#C4D6CD] hover:border-amber-500'
                      }`}
                    >
                      {strictAuthenticMode ? t('אל תמציא: פעיל', 'No-Invent: ON') : t('אל תמציא', 'No-Invent')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickFillFocusChar(null);
                        setShowQuickFillModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-extrabold cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                      <span>
                        {t(
                          `השלם חוסרים (~${gapReport.estimatedSeconds}ש׳)`,
                          `Quick-Fill (~${gapReport.estimatedSeconds}s)`,
                        )}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {a4Sheets.map((sheet) => {
                const hasDiagramBlock = sheet.blocks.some((b) => b.type === 'diagram' && b.diagram);
                const pageSnapshot =
                  sheet.sourceSnapshotBase64 ||
                  (sheet.sourcePageNumber ? pdfPagesCache[sheet.sourcePageNumber]?.snapshotUrl : undefined) ||
                  (sheet.a4PageNumber === 1 ? uploadedFileBase64 || undefined : undefined);

                return (
                  <section
                    id={`a4-sheet-section-${sheet.a4PageNumber}`}
                    key={`a4-sheet-${sheet.a4PageNumber}-${sheet.sourcePageNumber ?? 'doc'}`}
                    className="w-full flex flex-col items-center gap-2.5 scroll-mt-4"
                  >
                    {/* Per-Page A4 Header Strip (Hidden in print) */}
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 px-1 no-print"
                      style={{
                        width:
                          showOriginalSideBySide && !isSideBySideStacked
                            ? `${renderedA4WidthPx * 2 + 24}px`
                            : `${renderedA4WidthPx}px`,
                        maxWidth: '100%',
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#093626] dark:bg-[#193529] text-white dark:text-[#A3E635] font-mono-num font-bold">
                          <FileText className="w-3.5 h-3.5 text-[#A3E635]" />
                          <span>
                            {t(
                              `עמוד ${sheet.a4PageNumber} מתוך ${sheet.totalA4Pages}`,
                              `Page ${sheet.a4PageNumber} of ${sheet.totalA4Pages}`,
                            )}
                          </span>
                        </span>
                        <span className="text-[11px] font-medium text-[#586A61] dark:text-[#9AB1A6] font-mono-num">
                          A4 · 210×297mm
                        </span>
                        {sheet.sourcePageNumber && sheet.sourceTotalPages && sheet.sourceTotalPages > 1 && (
                          <span className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                            ·{' '}
                            {sheet.isContinuation
                              ? t(
                                  `המשך אוטומטי מעמוד מקור ${sheet.sourcePageNumber}`,
                                  `Auto-continued from source p. ${sheet.sourcePageNumber}`,
                                )
                              : t(
                                  `מקור PDF: עמוד ${sheet.sourcePageNumber}/${sheet.sourceTotalPages}`,
                                  `Source PDF: p. ${sheet.sourcePageNumber}/${sheet.sourceTotalPages}`,
                                )}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {showOriginalSideBySide && pageSnapshot && (
                          <div className="inline-flex items-center gap-0.5 bg-[#EFECE4] dark:bg-[#152721] p-0.5 rounded-lg text-[11px]">
                            <button
                              type="button"
                              onClick={() => setOriginalViewMode('visual')}
                              className={`px-2 py-0.5 rounded-md cursor-pointer flex items-center gap-1 ${
                                originalViewMode === 'visual'
                                  ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-bold shadow-2xs'
                                  : 'text-[#586A61] dark:text-[#9AB1A6]'
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{t('מקור PDF', 'PDF View')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setOriginalViewMode('text')}
                              className={`px-2 py-0.5 rounded-md cursor-pointer ${
                                originalViewMode === 'text'
                                  ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-bold shadow-2xs'
                                  : 'text-[#586A61] dark:text-[#9AB1A6]'
                              }`}
                            >
                              {t('טקסט', 'Text')}
                            </button>
                          </div>
                        )}

                        {activePdfFile && sheet.sourcePageNumber && !sheet.isContinuation && (
                          <button
                            type="button"
                            disabled={isConverting}
                            onClick={() =>
                              void convertSinglePdfPage(activePdfFile, sheet.sourcePageNumber!, {
                                force: true,
                                totalPagesHint: pdfMeta?.numPages,
                              })
                            }
                            title={t('המר עמוד זה מחדש', 'Re-convert this page')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#11201B] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] border border-[#DFD8CA] dark:border-[#243D33] text-[11px] font-medium text-[#112A20] dark:text-[#EAF3EE] disabled:opacity-45 cursor-pointer"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>{t('המר מחדש', 'Re-convert')}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => exportDocumentAsPng(sheet.doc, dnaStore, paperSettings)}
                          title={t('הורד עמוד זה כתמונת PNG', 'Download this A4 page as PNG')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#11201B] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] border border-[#DFD8CA] dark:border-[#243D33] text-[11px] font-medium text-[#112A20] dark:text-[#EAF3EE] cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>PNG</span>
                        </button>

                        {sheet.sourcePageNumber &&
                          !sheet.isContinuation &&
                          Object.keys(pdfPagesCache).length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCachedPage(sheet.sourcePageNumber!)}
                              title={t('הסר עמוד זה מהמסמך', 'Remove this page from document')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#11201B] hover:bg-red-50 dark:hover:bg-red-950/50 border border-[#DFD8CA] dark:border-[#243D33] text-[11px] text-[#586A61] dark:text-[#9AB1A6] hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                      </div>
                    </div>

                    {/* A4 Pair (Optional Original A4 + True Full-Size Converted A4 Sheet) */}
                    <div
                      className={`flex items-start justify-center gap-6 ${
                        showOriginalSideBySide && !isSideBySideStacked ? 'flex-row' : 'flex-col'
                      }`}
                    >
                      {/* Optional Side-by-Side Original A4 Preview (Exact Same Pixel Dimensions as Converted A4!) */}
                      {showOriginalSideBySide && (
                        <div
                          className="no-print shrink-0 bg-white dark:bg-[#11201B] rounded-lg border border-[#DFD8CA] dark:border-[#243D33] shadow-[0_14px_34px_rgba(9,54,38,0.08)] flex flex-col overflow-hidden"
                          style={{
                            width: `${renderedA4WidthPx}px`,
                            height: `${renderedA4HeightPx}px`,
                          }}
                        >
                          <div className="px-4 py-2.5 border-b border-[#EFECE4] dark:border-[#233B32] bg-[#FAF9F5] dark:bg-[#152721] flex items-center justify-between text-xs font-semibold text-[#374B42] dark:text-[#C4D6CD] shrink-0">
                            <span className="flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                              <span>
                                {t(
                                  `מקור · עמוד ${sheet.sourcePageNumber || sheet.a4PageNumber}`,
                                  `Original · Page ${sheet.sourcePageNumber || sheet.a4PageNumber}`,
                                )}
                              </span>
                            </span>
                            <span className="text-[11px] font-normal text-[#6B7280] dark:text-[#9AB1A6] truncate max-w-[180px]">
                              {sheet.doc.fileName}
                            </span>
                          </div>

                          {originalViewMode === 'visual' && pageSnapshot ? (
                            <div className="flex-1 bg-white flex items-center justify-center p-2 overflow-hidden">
                              <img
                                src={pageSnapshot}
                                alt={t(`עמוד מקורי ${sheet.sourcePageNumber || sheet.a4PageNumber}`, `Original page ${sheet.sourcePageNumber || sheet.a4PageNumber}`)}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain"
                              />
                            </div>
                          ) : (
                            <div className="p-5 space-y-3 text-start flex-1 overflow-y-auto">
                              <h3 className="text-base font-bold text-[#111827] dark:text-[#F0F7F3] text-center">
                                {sheet.doc.title}
                              </h3>
                              {sheet.blocks.map((b, i) => {
                                if (b.type === 'heading') return null;
                                if (b.type === 'subheading' && b.text) {
                                  return (
                                    <h4 key={i} className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] border-b border-[#EFECE4] dark:border-[#233B32] pb-1">
                                      {b.text}
                                    </h4>
                                  );
                                }
                                if (b.type === 'paragraph' && b.text) {
                                  return (
                                    <p key={i} className="text-xs leading-relaxed text-[#374151] dark:text-[#C4D6CD] whitespace-pre-line">
                                      {b.text}
                                    </p>
                                  );
                                }
                                if ((b.type === 'bullets' || b.type === 'numbered') && b.items) {
                                  return (
                                    <ul key={i} className="text-xs text-[#374151] dark:text-[#C4D6CD] space-y-1 ps-4 list-disc">
                                      {b.items.map((it, j) => (
                                        <li key={j}>{it}</li>
                                      ))}
                                    </ul>
                                  );
                                }
                                if (b.type === 'formula' && b.formula) {
                                  return (
                                    <div
                                      key={i}
                                      dir="ltr"
                                      className="bg-[#EEF3EE] dark:bg-[#193529] border border-[#D4E2D5] dark:border-[#34614A] rounded-xl py-2 px-3 text-center font-math italic text-sm text-[#093626] dark:text-[#A3E635]"
                                    >
                                      {b.formula}
                                    </div>
                                  );
                                }
                                if (b.type === 'table' && (b.headers?.length || b.rows?.length)) {
                                  return (
                                    <div key={i} className="overflow-x-auto border border-[#E5E7EB] dark:border-[#243D33] rounded-lg text-[11px] dark:text-[#EAF3EE]">
                                      <table className="w-full text-start">
                                        {b.headers && b.headers.length > 0 && (
                                          <thead className="bg-[#F8FAFC] dark:bg-[#152721] font-bold">
                                            <tr>
                                              {b.headers.map((h, hi) => (
                                                <th key={hi} className="p-1.5 border-b border-[#E5E7EB] dark:border-[#243D33]">
                                                  {h}
                                                </th>
                                              ))}
                                            </tr>
                                          </thead>
                                        )}
                                        <tbody>
                                          {(b.rows || []).map((r, ri) => (
                                            <tr key={ri} className="border-b border-[#F1F5F9] dark:border-[#1E332B]">
                                              {r.map((cell, ci) => (
                                                <td key={ci} className="p-1.5">
                                                  {cell}
                                                </td>
                                              ))}
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  );
                                }
                                return null;
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Authentic Full-Size A4 Portrait Handwritten Notebook Sheet (818 x 1157 logical A4) */}
                      <div className="a4-print-page-item shrink-0">
                        <RealisticNotebookSheet
                          settings={paperSettings}
                          a4Portrait={true}
                          embedded={true}
                          zoomPct={effectiveA4ZoomPct}
                          headerSlot={
                            <div className="px-6 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold">
                              <span className="flex items-center gap-2 min-w-0">
                                <PenLine className="w-3.5 h-3.5 text-[#65A30D] shrink-0" />
                                <span className="truncate">{sheet.doc.title || t('כתב היד שלך', 'Your Handwriting')}</span>
                              </span>
                              <span style={{ color: paperPalette.mutedText }} className="font-mono-num font-normal shrink-0">
                                {t(
                                  `עמוד ${sheet.a4PageNumber} / ${sheet.totalA4Pages} · A4`,
                                  `Page ${sheet.a4PageNumber} / ${sheet.totalA4Pages} · A4`,
                                )}
                              </span>
                            </div>
                          }
                        >
                          <div
                            className={`text-start ${
                              paperSettings.style === 'cornell' ? 'grid grid-cols-12 gap-4' : ''
                            }`}
                          >
                            {paperSettings.style === 'cornell' && (
                              <div
                                className="col-span-4 border-e pe-3 text-xs space-y-1"
                                style={{ borderColor: paperPalette.cornellBorder, color: paperPalette.mutedText }}
                              >
                                <div
                                  className="font-bold text-[11px]"
                                  style={{ height: `${lineStepPx}px`, lineHeight: `${lineStepPx}px` }}
                                >
                                  {t('מילות מפתח ושאלות', 'Keywords & Cues')}
                                </div>
                                <PersonalInkText
                                  text={
                                    sheet.doc.cornellCues && sheet.doc.cornellCues.length > 0
                                      ? sheet.doc.cornellCues.map((c) => `• ${c}`).join('\n')
                                      : [
                                          sheet.doc.title,
                                          sheet.doc.equation ? `${t('נוסחה:', 'Formula:')} ${sheet.doc.equation.slice(0, 28)}` : '',
                                          t('מה עיקר העמוד?', 'Key takeaway?'),
                                        ]
                                          .filter(Boolean)
                                          .join('\n')
                                  }
                                  dna={dnaStore}
                                  sizePx={Math.max(14, inkSizePx - 3)}
                                  lineStepPx={lineStepPx}
                                  slantDeg={activeSlant}
                                  inkColor={paperPalette.mutedText}
                                  spacing={profile.spacing}
                                />
                              </div>
                            )}

                            <div className={paperSettings.style === 'cornell' ? 'col-span-8' : ''}>
                              <ConvertedBlocksRenderer
                                blocks={sheet.blocks}
                                dna={dnaStore}
                                paperTone={paperSettings.tone}
                                lineStepPx={lineStepPx}
                                inkSizePx={inkSizePx}
                                slantDeg={activeSlant}
                                spacing={profile.spacing}
                                useVectorInk={useVectorInk}
                                visualTheme={visualTheme}
                                visualIntensity={visualIntensity}
                                lang={lang}
                                strictAuthenticMode={strictAuthenticMode}
                                onClickMissingChar={
                                  onUpdateDNA
                                    ? (ch) => {
                                        setQuickFillFocusChar(ch);
                                        setShowQuickFillModal(true);
                                      }
                                    : undefined
                                }
                                onAcceptAddition={(id) =>
                                  setAcceptedAdditionIds((prev) =>
                                    prev.includes(id) ? prev : [...prev, id],
                                  )
                                }
                                onDismissAddition={(id) =>
                                  setDismissedAdditionIds((prev) =>
                                    prev.includes(id) ? prev : [...prev, id],
                                  )
                                }
                                onEditAddition={(id, patch) =>
                                  setEditedAdditions((prev) => ({
                                    ...prev,
                                    [id]: { ...prev[id], ...patch },
                                  }))
                                }
                                onEditBlock={handleEditSourceBlock}
                                onDeleteBlock={handleDeleteSourceBlock}
                                onSetBlockHighlight={handleSetBlockHighlight}
                              />

                              {sheet.doc.hasRefractionDiagram && !hasDiagramBlock && (
                                <div style={{ paddingTop: `${lineStepPx}px` }}>
                                  <RefractionDiagram mode="handwritten" />
                                </div>
                              )}
                            </div>

                            {paperSettings.style === 'cornell' && sheet.doc.cornellSummary && (
                              <div
                                className="col-span-12 mt-3 pt-2 border-t text-xs space-y-1"
                                style={{ borderColor: paperPalette.cornellBorder, color: paperPalette.mutedText }}
                              >
                                <div className="font-bold text-[11px]">
                                  {t('סיכום עמוד (קורנל)', 'Page Summary (Cornell)')}
                                </div>
                                <PersonalInkText
                                  text={sheet.doc.cornellSummary}
                                  dna={dnaStore}
                                  sizePx={Math.max(14, inkSizePx - 2)}
                                  lineStepPx={lineStepPx}
                                  slantDeg={activeSlant}
                                  inkColor={paperPalette.ink}
                                  spacing={profile.spacing}
                                />
                              </div>
                            )}
                          </div>
                        </RealisticNotebookSheet>
                      </div>
                    </div>
                  </section>
                );
              })}

              {/* Prompt to Convert Remaining PDF Pages (for large >8-page PDFs) */}
              {activePdfFile && pdfMeta && unconvertedNextRange && (
                <div
                  className="no-print w-full rounded-2xl border border-[#C5DCA4] dark:border-[#34614A] bg-[#F4F9EC] dark:bg-[#142921] p-4 flex flex-wrap items-center justify-between gap-3"
                  style={{ maxWidth: `${renderedA4WidthPx}px` }}
                >
                  <div className="text-start">
                    <div className="text-xs sm:text-sm font-bold text-[#093626] dark:text-[#EAF3EE]">
                      {t(
                        `נותרו עוד ${unconvertedNextRange.remaining} עמודים ב-PDF להמרה`,
                        `${unconvertedNextRange.remaining} more PDF pages ready to convert`,
                      )}
                    </div>
                    <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                      {t(
                        `המר עכשיו את עמודים ${unconvertedNextRange.start}–${unconvertedNextRange.end} כדפי A4 מלאים נוספים`,
                        `Convert pages ${unconvertedNextRange.start}–${unconvertedNextRange.end} as additional full A4 sheets`,
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isConverting || isPreparingPdf}
                    onClick={() =>
                      void convertPdfPageRangeBatch(
                        activePdfFile,
                        unconvertedNextRange.start,
                        unconvertedNextRange.end,
                        pdfMeta.numPages,
                        { force: true },
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {t(
                      `המר עמודים ${unconvertedNextRange.start}–${unconvertedNextRange.end}`,
                      `Convert Pages ${unconvertedNextRange.start}–${unconvertedNextRange.end}`,
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Paste Custom Document Modal */}
      {showPasteModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          onClick={() => setShowPasteModal(false)}
        >
          <div
            className="bg-white dark:bg-[#11201B] rounded-2xl border border-[#E2DDD0] dark:border-[#243D33] shadow-2xl w-full max-w-lg p-6 space-y-4 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('המר טקסט חופשי לדפי A4 בכתב היד שלך', 'Convert Free Text to Full A4 Handwriting Pages')}
              </h3>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handlePasteSubmit} className="space-y-4">
              <textarea
                rows={7}
                required
                value={rawTextInput}
                onChange={(e) => setRawTextInput(e.target.value)}
                placeholder={t(
                  'הדביקו כאן סיכום שיעור, הגדרות או נוסחאות — אם הטקסט ארוך הוא יתפרס אוטומטית על כמה עמודי A4 מלאים...',
                  'Paste lecture notes, definitions, or formulas—long text automatically flows across multiple full A4 pages...',
                )}
                className="w-full rounded-xl bg-white dark:bg-[#0D1A15] border border-[#D8D2C5] dark:border-[#243D33] p-3.5 text-sm text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E897E] leading-relaxed focus:outline-none focus:border-[#093626] dark:focus:border-[#84CC16]"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteModal(false)}
                  className="px-4 py-2 rounded-xl text-sm text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-sm font-semibold hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] cursor-pointer flex items-center gap-1.5"
                >
                  <SparkIcon className="w-4 h-4" color="#A3E635" />
                  <span>{t('המר לדפי A4', 'Convert to A4 Pages')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {onUpdateDNA && (
        <MissingGlyphsQuickFillModal
          open={showQuickFillModal}
          onClose={() => {
            setShowQuickFillModal(false);
            setQuickFillFocusChar(null);
          }}
          dnaStore={dnaStore}
          onUpdateDNA={onUpdateDNA}
          gapReport={gapReport}
          initialFocusChar={quickFillFocusChar}
        />
      )}
    </div>
  );
}
