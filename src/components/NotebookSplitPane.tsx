import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ExternalLink,
  Eye,
  FileText,
  ImagePlus,
  Loader2,
  PenLine,
  Rows2,
  X,
} from 'lucide-react';
import type {
  CourseMaterial,
  CourseNotebook,
  NotebookPage,
  PaperSettings,
} from '../types';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import {
  loadCourseMaterialImageUrl,
  renderMaterialPdfSlide,
} from '../engine/courseMaterialStorage';
import { getLineStepPx, getPaperPalette, resolvePaperSettings } from '../engine/paperStyles';
import { useLanguage } from '../i18n/LanguageContext';
import { ConvertedBlocksRenderer } from './ConvertedBlocksRenderer';
import { HandDrawnDiagram } from './HandDrawnDiagram';
import { PersonalInkText } from './PersonalInkText';

export type SplitOrientation = 'horizontal' | 'vertical';

interface NotebookOptionItem {
  key: string;
  courseId: string;
  courseTitle: string;
  notebookId: string;
  notebookTitle: string;
  topicId: string;
  topicTitle: string;
  pages: NotebookPage[];
  defaultPaperSettings?: PaperSettings;
}

export interface SlideClipPayload {
  materialTitle: string;
  slideNumber: number;
  slideText: string;
  slideImageDataUrl?: string;
}

interface NotebookSplitPaneProps {
  course: CourseNotebook;
  allCourses?: CourseNotebook[];
  pages: NotebookPage[];
  activePageIndex: number;
  activeNotebookId?: string;
  activeTopicId?: string;
  materials: CourseMaterial[];
  initialMaterialId?: string | null;
  dnaStore: HandwritingDNAStore;
  paperSettings: PaperSettings;
  orientation: SplitOrientation;
  onChangeOrientation: (next: SplitOrientation) => void;
  swapped: boolean;
  onToggleSwap: () => void;
  onJumpToPage: (idx: number) => void;
  onOpenOtherNotebook?: (
    courseId: string,
    notebookId: string,
    topicId: string,
    pageIndex?: number,
  ) => void;
  onClipSlideToHandwriting?: (payload: SlideClipPayload) => void;
  onInsertSlideSnapshot?: (payload: { imageDataUrl: string; caption: string }) => void;
  onClose: () => void;
  style?: React.CSSProperties;
}

function extractPageChunkFromFullText(fullText: string | undefined, pageNum: number): string {
  if (!fullText) return '';
  const regex = new RegExp(
    `---\\s*(?:עמוד|Page)\\s*${pageNum}\\s*---\\s*([\\s\\S]*?)(?=---\\s*(?:עמוד|Page)\\s*\\d+\\s*---|$)`,
    'i',
  );
  const m = fullText.match(regex);
  if (m?.[1]?.trim()) return m[1].trim();
  if (pageNum === 1) return fullText.slice(0, 1600).trim();
  return '';
}

export function NotebookSplitPane({
  course,
  allCourses,
  pages,
  activePageIndex,
  activeNotebookId,
  activeTopicId,
  materials,
  initialMaterialId,
  dnaStore,
  paperSettings,
  orientation,
  onChangeOrientation,
  swapped,
  onToggleSwap,
  onJumpToPage,
  onOpenOtherNotebook,
  onClipSlideToHandwriting,
  onInsertSlideSnapshot,
  onClose,
  style,
}: NotebookSplitPaneProps) {
  const { isRtl, t } = useLanguage();
  const [tab, setTab] = useState<'notebook' | 'material'>(
    initialMaterialId || (materials.length > 0 && pages.length <= 1) ? 'material' : 'notebook',
  );

  // Build flat list of all available lecture/recitation notebooks (current course first, then other courses)
  const notebookOptions = useMemo<NotebookOptionItem[]>(() => {
    const sourceCourses =
      allCourses && allCourses.length > 0
        ? [course, ...allCourses.filter((c) => c.id !== course.id)]
        : [course];
    const list: NotebookOptionItem[] = [];
    for (const c of sourceCourses) {
      for (const nb of c.notebooks || []) {
        for (const tp of nb.topics || []) {
          list.push({
            key: `${c.id}::${nb.id}::${tp.id}`,
            courseId: c.id,
            courseTitle: c.title,
            notebookId: nb.id,
            notebookTitle: nb.title,
            topicId: tp.id,
            topicTitle: tp.title,
            pages: tp.pages || [],
            defaultPaperSettings: nb.defaultPaperSettings,
          });
        }
      }
    }
    return list;
  }, [course, allCourses]);

  const activeKey = `${course.id}::${activeNotebookId || ''}::${activeTopicId || ''}`;

  const [selectedNotebookKey, setSelectedNotebookKey] = useState<string>(() => {
    const sameCourseOther = notebookOptions.find(
      (o) => o.courseId === course.id && o.key !== activeKey,
    );
    return sameCourseOther?.key || notebookOptions[0]?.key || '';
  });

  useEffect(() => {
    if (!notebookOptions.some((o) => o.key === selectedNotebookKey)) {
      const fallback =
        notebookOptions.find((o) => o.courseId === course.id && o.key !== activeKey) ||
        notebookOptions[0];
      if (fallback) setSelectedNotebookKey(fallback.key);
    }
  }, [notebookOptions, selectedNotebookKey, course.id, activeKey]);

  const [refMaterialId, setRefMaterialId] = useState<string>(
    initialMaterialId || materials[0]?.id || '',
  );

  useEffect(() => {
    if (initialMaterialId && materials.some((m) => m.id === initialMaterialId)) {
      setTab('material');
      setRefMaterialId(initialMaterialId);
    }
  }, [initialMaterialId, materials]);

  const selectedNb = useMemo(
    () => notebookOptions.find((o) => o.key === selectedNotebookKey) || notebookOptions[0] || null,
    [notebookOptions, selectedNotebookKey],
  );

  const displayPages = selectedNb ? selectedNb.pages : pages;
  const isViewingActiveTopic = selectedNb?.key === activeKey;

  const refMaterial = useMemo(
    () => materials.find((m) => m.id === refMaterialId) || materials[0] || null,
    [materials, refMaterialId],
  );

  // Visual PDF Slide / Image state for `tab === 'material'`
  const [materialViewMode, setMaterialViewMode] = useState<'visual' | 'text'>('visual');
  const [slidePageNum, setSlidePageNum] = useState<number>(1);
  const [totalSlidePages, setTotalSlidePages] = useState<number>(1);
  const [visualSlideUrl, setVisualSlideUrl] = useState<string | null>(null);
  const [visualSlideText, setVisualSlideText] = useState<string>('');
  const [isLoadingSlide, setIsLoadingSlide] = useState<boolean>(false);

  useEffect(() => {
    setSlidePageNum(1);
    setTotalSlidePages(Math.max(1, refMaterial?.pageCount || 1));
    setVisualSlideUrl(refMaterial?.previewDataUrl || null);
    setVisualSlideText('');
  }, [refMaterial?.id, refMaterial?.pageCount, refMaterial?.previewDataUrl]);

  useEffect(() => {
    let cancelled = false;
    if (tab !== 'material' || !refMaterial) return;

    const loadVisual = async () => {
      if (refMaterial.mimeType?.startsWith('image/')) {
        setIsLoadingSlide(true);
        const imgUrl =
          refMaterial.previewDataUrl || (await loadCourseMaterialImageUrl(refMaterial.id));
        if (!cancelled) {
          setVisualSlideUrl(imgUrl);
          setTotalSlidePages(1);
          setVisualSlideText(refMaterial.fullExtractedText || refMaterial.summary || '');
          setIsLoadingSlide(false);
        }
        return;
      }

      setIsLoadingSlide(true);
      const rendered = await renderMaterialPdfSlide(refMaterial.id, slidePageNum, 1320);
      if (cancelled) return;
      if (rendered) {
        setVisualSlideUrl(rendered.imageDataUrl);
        setTotalSlidePages(rendered.numPages);
        setVisualSlideText(
          rendered.pageText ||
            extractPageChunkFromFullText(refMaterial.fullExtractedText, slidePageNum) ||
            refMaterial.summary,
        );
      } else {
        setVisualSlideUrl(refMaterial.previewDataUrl || null);
        setVisualSlideText(
          extractPageChunkFromFullText(refMaterial.fullExtractedText, slidePageNum) ||
            refMaterial.fullExtractedText ||
            refMaterial.summary,
        );
      }
      setIsLoadingSlide(false);
    };

    void loadVisual();
    return () => {
      cancelled = true;
    };
  }, [tab, refMaterial, slidePageNum]);

  return (
    <aside
      aria-label={t('מחברת שנייה בתצוגה מפוצלת', 'Second notebook split pane')}
      style={style}
      className="min-w-0 min-h-0 flex flex-col rounded-2xl border border-[#D8D1C2] dark:border-[#243D33] bg-white/95 dark:bg-[#11201B] shadow-md overflow-hidden no-print"
    >
      {/* Split Pane Top Bar — Mode Tabs + Horizontal/Vertical + Swap + Close */}
      <div className="px-2.5 py-2 bg-[#F6F3EC] dark:bg-[#14251F] border-b border-[#E5DEC9] dark:border-[#243D33] flex items-center justify-between gap-1.5 shrink-0 flex-wrap">
        <div className="flex items-center gap-1 bg-white/90 dark:bg-[#0D1A15] p-0.5 rounded-xl border border-[#DFD8CA] dark:border-[#243D33]">
          <button
            type="button"
            onClick={() => setTab('notebook')}
            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              tab === 'notebook'
                ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{t('מחברת שנייה', '2nd Notebook')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('material')}
            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              tab === 'material'
                ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>
              {t('מצגות וחומרים', 'Slides & PDFs')} ({materials.length})
            </span>
          </button>
        </div>

        {/* iPad Split Orientation & Swap Controls */}
        <div className="flex items-center gap-1">
          <div
            className="flex items-center gap-0.5 bg-white/90 dark:bg-[#0D1A15] p-0.5 rounded-xl border border-[#DFD8CA] dark:border-[#243D33]"
            role="group"
            aria-label={t('כיוון פיצול המסך', 'Split view layout direction')}
          >
            <button
              type="button"
              onClick={() => onChangeOrientation('horizontal')}
              title={t('אחד ליד השני (צד לצד)', 'Side-by-side (left & right)')}
              aria-pressed={orientation === 'horizontal'}
              className={`min-w-[34px] min-h-[32px] px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                orientation === 'horizontal'
                  ? 'bg-[#093626] dark:bg-[#193529] text-[#A3E635]'
                  : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('צד לצד', 'Side')}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeOrientation('vertical')}
              title={t('מלמעלה למטה (אחד מעל השני)', 'Top-to-bottom (stacked)')}
              aria-pressed={orientation === 'vertical'}
              className={`min-w-[34px] min-h-[32px] px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                orientation === 'vertical'
                  ? 'bg-[#093626] dark:bg-[#193529] text-[#A3E635]'
                  : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
              }`}
            >
              <Rows2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('למעלה/למטה', 'Stack')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleSwap}
            title={
              orientation === 'horizontal'
                ? t('החלף צד ימין/שמאל', 'Swap left / right side')
                : t('החלף למעלה/למטה', 'Swap top / bottom')
            }
            aria-pressed={swapped}
            className={`min-w-[34px] min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
              swapped
                ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#A3E635]'
                : 'bg-white dark:bg-[#0D1A15] border-[#DFD8CA] dark:border-[#243D33] text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
            }`}
          >
            {orientation === 'horizontal' ? (
              <ArrowLeftRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowUpDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            title={t('סגור פיצול מסך', 'Close split view')}
            aria-label={t('סגור פיצול מסך', 'Close split view')}
            className="min-w-[34px] min-h-[34px] rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-white dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Notebook / Material Selector Bar */}
      <div className="px-3 py-2 border-b border-[#EFECE4] dark:border-[#243D33] bg-[#FCFBF7] dark:bg-[#11201B] flex items-center justify-between gap-2 shrink-0 flex-wrap">
        {tab === 'notebook' ? (
          <>
            <select
              value={selectedNb?.key || ''}
              onChange={(e) => setSelectedNotebookKey(e.target.value)}
              aria-label={t('בחר מחברת להצגה במקביל', 'Select second notebook to view side-by-side')}
              className="flex-1 min-w-0 bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#2A453B] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#093626] dark:focus:border-[#84CC16]"
            >
              {notebookOptions.map((opt) => {
                const isSameCourse = opt.courseId === course.id;
                const label = isSameCourse
                  ? `${opt.notebookTitle} · ${opt.topicTitle} (${opt.pages.length} ${t('עמ׳', 'p')})`
                  : `${opt.courseTitle} — ${opt.notebookTitle} · ${opt.topicTitle}`;
                return (
                  <option key={opt.key} value={opt.key}>
                    {label}
                  </option>
                );
              })}
            </select>
            {selectedNb && !isViewingActiveTopic && onOpenOtherNotebook && (
              <button
                type="button"
                onClick={() =>
                  onOpenOtherNotebook(
                    selectedNb.courseId,
                    selectedNb.notebookId,
                    selectedNb.topicId,
                    0,
                  )
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#E9F2DD] dark:bg-[#193529] hover:bg-[#DCEBC7] dark:hover:bg-[#234738] text-[#093626] dark:text-[#A3E635] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3 h-3" />
                <span>{t('פתח לעריכה', 'Edit')}</span>
              </button>
            )}
          </>
        ) : materials.length > 0 ? (
          <>
            <select
              value={refMaterial?.id || ''}
              onChange={(e) => setRefMaterialId(e.target.value)}
              aria-label={t('בחר חומר קורס', 'Select course material')}
              className="flex-1 min-w-[140px] bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#2A453B] rounded-lg px-2.5 py-1.5 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#093626] dark:focus:border-[#84CC16]"
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center rounded-lg bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#2A453B] p-0.5 text-[11px] font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setMaterialViewMode('visual')}
                className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                  materialViewMode === 'visual'
                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                    : 'text-[#586A61] dark:text-[#9AB1A6]'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>{t('שקפים', 'Slides')}</span>
              </button>
              <button
                type="button"
                onClick={() => setMaterialViewMode('text')}
                className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                  materialViewMode === 'text'
                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                    : 'text-[#586A61] dark:text-[#9AB1A6]'
                }`}
              >
                <FileText className="w-3 h-3" />
                <span>{t('טקסט', 'Text')}</span>
              </button>
            </div>
          </>
        ) : (
          <span className="text-xs text-[#6B7280] dark:text-[#9AB1A6]">
            {t('לא הועלו עדיין חומרי קורס (PDF / מצגות).', 'No course materials uploaded yet.')}
          </span>
        )}
      </div>

      {/* Continuous Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4 bg-[#EAE6DC]/75 dark:bg-[#0B1512]">
        {tab === 'notebook' && displayPages.length > 0 ? (
          displayPages.map((pg, idx) => {
            const pgSettings = resolvePaperSettings(
              pg,
              selectedNb?.defaultPaperSettings
                ? { defaultPaperSettings: selectedNb.defaultPaperSettings }
                : { defaultPaperSettings: paperSettings },
            );
            const palette = getPaperPalette(pgSettings.tone);
            const lineStepPx = getLineStepPx(pgSettings.density);
            const hasInk =
              (pg.strokes && pg.strokes.length > 0) ||
              (pg.cleanedShapes && pg.cleanedShapes.length > 0);
            const hasObjects = Array.isArray(pg.objects) && pg.objects.length > 0;
            const hasCornell =
              Boolean(pg.cornellCue?.trim()) || Boolean(pg.cornellSummary?.trim());
            const hasStructuredContent =
              (pg.blocks && pg.blocks.length > 0) ||
              (pg.bullets && pg.bullets.length > 0) ||
              Boolean(pg.formula) ||
              (pg.afterBullets && pg.afterBullets.length > 0) ||
              (pg.insertedNotes && pg.insertedNotes.length > 0);

            return (
              <div
                key={pg.id}
                className="rounded-xl border border-[#DFD8CA] dark:border-[#243D33] shadow-xs overflow-hidden text-start"
                style={{ backgroundColor: palette.bg }}
              >
                {/* Page Header Bar */}
                <div className="px-3 py-1.5 border-b border-black/8 flex items-center justify-between gap-2 bg-black/[0.025]">
                  <span className="text-[11px] font-bold truncate" style={{ color: palette.headingInk }}>
                    {t(`עמ׳ ${idx + 1}`, `Page ${idx + 1}`)} · {pg.title || t('ללא כותרת', 'Untitled')}
                  </span>
                  {isViewingActiveTopic ? (
                    idx !== activePageIndex && (
                      <button
                        type="button"
                        onClick={() => onJumpToPage(idx)}
                        className="text-[10.5px] font-semibold text-[#3F6212] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {t('קפוץ לעריכה', 'Jump here')}
                      </button>
                    )
                  ) : (
                    selectedNb &&
                    onOpenOtherNotebook && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenOtherNotebook(
                            selectedNb.courseId,
                            selectedNb.notebookId,
                            selectedNb.topicId,
                            idx,
                          )
                        }
                        className="text-[10.5px] font-semibold text-[#3F6212] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        {t('ערוך עמוד זה', 'Edit page')}
                      </button>
                    )
                  )}
                </div>

                {/* Page Body */}
                <div className="p-3.5 space-y-2.5">
                  {pg.pdfBackgroundDataUrl && (
                    <img
                      src={pg.pdfBackgroundDataUrl}
                      alt={pg.pdfSourceTitle || pg.title}
                      className="w-full h-auto rounded-lg border border-black/10"
                    />
                  )}

                  {pg.cornellCue?.trim() && (
                    <div
                      className="p-2 rounded-lg border-s-2 text-xs"
                      style={{
                        borderColor: palette.cornellBorder,
                        backgroundColor: palette.cornellBg,
                      }}
                    >
                      <span className="block text-[10px] font-bold opacity-75 mb-0.5" style={{ color: palette.mutedText }}>
                        {t('שאלות מפתח (קורנל):', 'Cornell Cues:')}
                      </span>
                      <PersonalInkText text={pg.cornellCue} dna={dnaStore} sizePx={14} inkColor={palette.mutedText} />
                    </div>
                  )}

                  {Array.isArray(pg.blocks) && pg.blocks.length > 0 ? (
                    <ConvertedBlocksRenderer
                      blocks={pg.blocks}
                      dna={dnaStore}
                      paperTone={pgSettings.tone}
                      lineStepPx={Math.max(26, lineStepPx - 4)}
                      inkSizePx={15}
                      useVectorInk={true}
                      visualTheme={pg.visualTheme}
                      visualIntensity={pg.visualIntensity}
                    />
                  ) : (
                    hasStructuredContent && (
                      <div className="space-y-2">
                        {(pg.bullets || []).map((b, bIdx) => (
                          <div key={`b-${bIdx}`} className="flex items-start gap-1.5">
                            <span className="text-[#84CC16] font-bold">•</span>
                            <PersonalInkText text={b} dna={dnaStore} sizePx={15} inkColor={palette.ink} />
                          </div>
                        ))}
                        {pg.formula && (
                          <div
                            dir="ltr"
                            className="p-2 rounded-xl border text-center"
                            style={{
                              backgroundColor: palette.eqBoxBg,
                              borderColor: palette.eqBoxBorder,
                            }}
                          >
                            <PersonalInkText
                              text={pg.formula}
                              dna={dnaStore}
                              sizePx={16}
                              inkColor={palette.formulaInk}
                              className="justify-center"
                            />
                          </div>
                        )}
                        {(pg.afterBullets || []).map((b, abIdx) => (
                          <div key={`ab-${abIdx}`} className="flex items-start gap-1.5">
                            <span className="text-[#84CC16] font-bold">•</span>
                            <PersonalInkText text={b} dna={dnaStore} sizePx={15} inkColor={palette.ink} />
                          </div>
                        ))}
                      </div>
                    )
                  )}

                  {(pg.insertedNotes || []).length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      {pg.insertedNotes.map((note, nIdx) => (
                        <div
                          key={`n-${nIdx}`}
                          className="p-2 rounded-xl text-xs"
                          style={{
                            backgroundColor: palette.noteCardBg,
                            boxShadow: `inset 0 0 0 1px ${palette.noteCardBorder}`,
                          }}
                        >
                          <PersonalInkText text={note} dna={dnaStore} sizePx={14} inkColor={palette.ink} />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Page Objects Preview (Text boxes, Formulas, Images, Diagrams, Tables) */}
                  {hasObjects && (
                    <div className="space-y-2 pt-1">
                      {(pg.objects || []).map((obj) => {
                        if (obj.kind === 'image' && obj.imageDataUrl) {
                          return (
                            <figure key={obj.id} className="rounded-lg border border-black/10 overflow-hidden bg-white/70 p-1.5">
                              <img src={obj.imageDataUrl} alt={obj.caption || ''} className="max-h-52 w-auto mx-auto rounded" />
                              {obj.caption && (
                                <figcaption className="text-[10px] text-center mt-1 opacity-75" style={{ color: palette.mutedText }}>
                                  {obj.caption}
                                </figcaption>
                              )}
                            </figure>
                          );
                        }
                        if (obj.kind === 'formula' && obj.formula) {
                          return (
                            <div
                              key={obj.id}
                              dir="ltr"
                              className="p-2 rounded-xl border text-center"
                              style={{ backgroundColor: palette.eqBoxBg, borderColor: palette.eqBoxBorder }}
                            >
                              <PersonalInkText
                                text={obj.formula}
                                dna={dnaStore}
                                sizePx={15}
                                inkColor={palette.formulaInk}
                                className="justify-center"
                              />
                            </div>
                          );
                        }
                        if (obj.kind === 'diagram' && obj.diagram) {
                          return (
                            <div key={obj.id} className="rounded-xl border border-black/10 p-2 bg-white/60">
                              <HandDrawnDiagram
                                spec={obj.diagram}
                                dna={dnaStore}
                                paperTone={pgSettings.tone}
                                lineStepPx={28}
                              />
                            </div>
                          );
                        }
                        if (obj.text?.trim()) {
                          return (
                            <div key={obj.id} className="p-2 rounded-lg border border-black/10 bg-white/45">
                              <PersonalInkText
                                text={obj.text}
                                dna={dnaStore}
                                sizePx={14}
                                inkColor={obj.color || palette.ink}
                              />
                            </div>
                          );
                        }
                        return null;
                      })}
                    </div>
                  )}

                  {/* Handwritten Ink & Cleaned Shapes Preview (including arrowheads) */}
                  {hasInk && (
                    <div className="rounded-lg border border-black/10 bg-white/45 p-1.5">
                      <svg viewBox="0 0 818 1157" className="w-full h-auto max-h-[380px]">
                        {(pg.cleanedShapes || []).map((sh) => {
                          if (sh.kind === 'circle') {
                            return (
                              <circle
                                key={sh.id}
                                cx={sh.cx}
                                cy={sh.cy}
                                r={sh.r}
                                fill="none"
                                stroke={sh.color || palette.ink}
                                strokeWidth={2.2}
                              />
                            );
                          }
                          if (sh.kind === 'rect') {
                            return (
                              <rect
                                key={sh.id}
                                x={Math.min(sh.x1, sh.x2)}
                                y={Math.min(sh.y1, sh.y2)}
                                width={Math.abs(sh.x2 - sh.x1)}
                                height={Math.abs(sh.y2 - sh.y1)}
                                fill="none"
                                stroke={sh.color || palette.ink}
                                strokeWidth={2.2}
                              />
                            );
                          }
                          const angle = Math.atan2(sh.y2 - sh.y1, sh.x2 - sh.x1);
                          const headLen = 11;
                          return (
                            <g key={sh.id}>
                              <line
                                x1={sh.x1}
                                y1={sh.y1}
                                x2={sh.x2}
                                y2={sh.y2}
                                stroke={sh.color || palette.ink}
                                strokeWidth={2.2}
                                strokeLinecap="round"
                              />
                              {sh.kind === 'arrow' && (
                                <path
                                  d={`M ${(sh.x2 - headLen * Math.cos(angle - Math.PI / 6)).toFixed(1)} ${(sh.y2 - headLen * Math.sin(angle - Math.PI / 6)).toFixed(1)} L ${sh.x2.toFixed(1)} ${sh.y2.toFixed(1)} L ${(sh.x2 - headLen * Math.cos(angle + Math.PI / 6)).toFixed(1)} ${(sh.y2 - headLen * Math.sin(angle + Math.PI / 6)).toFixed(1)}`}
                                  fill="none"
                                  stroke={sh.color || palette.ink}
                                  strokeWidth={2.2}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              )}
                            </g>
                          );
                        })}
                        {(pg.strokes || []).map((st, sIdx) => {
                          if (!st.points || st.points.length < 2) return null;
                          const d = st.points
                            .map(
                              (p, i) =>
                                `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
                            )
                            .join(' ');
                          return (
                            <path
                              key={sIdx}
                              d={d}
                              fill="none"
                              stroke={st.color || palette.ink}
                              strokeWidth={st.width || 2.4}
                              strokeOpacity={st.opacity ?? 1}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          );
                        })}
                      </svg>
                    </div>
                  )}

                  {pg.cornellSummary?.trim() && (
                    <div
                      className="p-2 rounded-lg border-t-2 text-xs"
                      style={{
                        borderColor: palette.cornellBorder,
                        backgroundColor: palette.cornellBg,
                      }}
                    >
                      <span className="block text-[10px] font-bold opacity-75 mb-0.5" style={{ color: palette.mutedText }}>
                        {t('סיכום עמוד (קורנל):', 'Cornell Summary:')}
                      </span>
                      <PersonalInkText text={pg.cornellSummary} dna={dnaStore} sizePx={14} inkColor={palette.ink} />
                    </div>
                  )}

                  {!hasStructuredContent && !hasInk && !hasObjects && !hasCornell && !pg.pdfBackgroundDataUrl && (
                    <div className="py-5 text-center text-[11px] text-[#6B7280]">
                      {t('עמוד ריק מוכן לכתיבה', 'Blank page ready for notes')}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        ) : tab === 'material' && refMaterial ? (
          <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-3.5 space-y-3 text-start shadow-xs">
            {/* Slide / Material Header + Pagination + Slide-to-Ink Clipper */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFECE4] dark:border-[#243D33]">
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                  {refMaterial.title}
                </h3>
                {totalSlidePages > 1 && (
                  <p className="text-[11px] text-[#5C6F65] dark:text-[#9AB1A6] font-mono-num">
                    {t(`שקף / עמוד ${slidePageNum} מתוך ${totalSlidePages}`, `Slide / Page ${slidePageNum} of ${totalSlidePages}`)}
                  </p>
                )}
              </div>

              {totalSlidePages > 1 && (
                <div className="inline-flex items-center gap-1 rounded-xl bg-[#FAF8F2] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#2A453B] px-1.5 py-0.5">
                  <button
                    type="button"
                    disabled={slidePageNum <= 1 || isLoadingSlide}
                    onClick={() => setSlidePageNum((p) => Math.max(1, p - 1))}
                    className="w-7 h-7 rounded-lg hover:bg-white dark:hover:bg-[#1C332B] disabled:opacity-35 flex items-center justify-center cursor-pointer"
                    aria-label={t('שקף קודם', 'Previous slide')}
                  >
                    {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                  </button>
                  <span className="text-xs font-mono-num font-bold text-[#093626] dark:text-[#A3E635] px-1.5 tabular-nums">
                    {slidePageNum} / {totalSlidePages}
                  </span>
                  <button
                    type="button"
                    disabled={slidePageNum >= totalSlidePages || isLoadingSlide}
                    onClick={() => setSlidePageNum((p) => Math.min(totalSlidePages, p + 1))}
                    className="w-7 h-7 rounded-lg hover:bg-white dark:hover:bg-[#1C332B] disabled:opacity-35 flex items-center justify-center cursor-pointer"
                    aria-label={t('שקף הבא', 'Next slide')}
                  >
                    {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>

            {/* Slide-to-Handwriting Live Clipper Bar */}
            {(onClipSlideToHandwriting || (onInsertSlideSnapshot && visualSlideUrl)) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {onClipSlideToHandwriting && (
                  <button
                    type="button"
                    onClick={() =>
                      onClipSlideToHandwriting({
                        materialTitle: refMaterial.title,
                        slideNumber: slidePageNum,
                        slideText:
                          visualSlideText ||
                          extractPageChunkFromFullText(refMaterial.fullExtractedText, slidePageNum) ||
                          refMaterial.summary,
                        slideImageDataUrl: visualSlideUrl || undefined,
                      })
                    }
                    className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <PenLine className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                    <span>
                      {t('סכם שקף זה בכתב ידי בדף ✦', 'Clip Slide to My Handwriting ✦')}
                    </span>
                  </button>
                )}

                {onInsertSlideSnapshot && visualSlideUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onInsertSlideSnapshot({
                        imageDataUrl: visualSlideUrl,
                        caption:
                          totalSlidePages > 1
                            ? `${refMaterial.title} · ${t(`שקף ${slidePageNum}`, `Slide ${slidePageNum}`)}`
                            : refMaterial.title,
                      })
                    }
                    className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-[#F5F9EE] hover:bg-[#E9F2DD] dark:bg-[#193529] dark:hover:bg-[#214535] border border-[#CFE0C9] dark:border-[#34614A] text-[#093626] dark:text-[#ECFDF5] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635]" />
                    <span>{t('גזור תמונת שקף לדף', 'Pin Slide Image to Page')}</span>
                  </button>
                )}
              </div>
            )}

            {/* Visual Slide Image OR Extracted Text */}
            {materialViewMode === 'visual' && (isLoadingSlide || visualSlideUrl) ? (
              <div className="space-y-2.5">
                <div className="relative rounded-xl border border-[#E5DEC9] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] overflow-hidden min-h-[180px] flex items-center justify-center">
                  {isLoadingSlide ? (
                    <div className="py-12 flex flex-col items-center gap-2 text-xs text-[#586A61] dark:text-[#9AB1A6]">
                      <Loader2 className="w-5 h-5 animate-spin text-[#65A30D] dark:text-[#A3E635]" />
                      <span>{t('טוען שקף ויזואלי...', 'Rendering visual slide...')}</span>
                    </div>
                  ) : visualSlideUrl ? (
                    <img
                      src={visualSlideUrl}
                      alt={`${refMaterial.title} - ${slidePageNum}`}
                      className="w-full h-auto object-contain"
                    />
                  ) : null}
                </div>

                {visualSlideText && (
                  <details className="rounded-xl bg-[#FAF8F2] dark:bg-[#0D1A15] border border-[#EAE4D7] dark:border-[#243D33] px-3 py-2 text-xs">
                    <summary className="font-semibold text-[#364A40] dark:text-[#C4D6CD] cursor-pointer select-none">
                      {t('טקסט ונוסחאות מהשקף הנוכחי', 'Extracted text & formulas on this slide')}
                    </summary>
                    <div className="mt-2 leading-relaxed text-[#2A3B33] dark:text-[#C4D6CD] whitespace-pre-wrap font-sans">
                      {visualSlideText}
                    </div>
                  </details>
                )}
              </div>
            ) : (
              <div className="text-xs leading-relaxed text-[#2A3B33] dark:text-[#C4D6CD] whitespace-pre-wrap font-sans">
                {visualSlideText || refMaterial.fullExtractedText || refMaterial.summary}
              </div>
            )}
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[#6B7280] dark:text-[#9AB1A6] py-10">
            {t(
              'בחרו מחברת נוספת (הרצאה / תרגול) או מצגת קורס לצפייה במקביל.',
              'Select a second notebook (lecture / recitation) or course slides to view alongside.',
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
