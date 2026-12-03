import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  BookmarkPlus,
  Calendar,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Columns2,
  Download,
  Eraser,
  FileDown,
  FileUp,
  GripHorizontal,
  GripVertical,
  Hand,
  Highlighter,
  History,
  Image as ImageIcon,
  Keyboard,
  Lasso,
  LayoutGrid,
  Loader2,
  Maximize2,
  Menu,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  MoreVertical,
  Pencil,
  PenLine,
  PenTool,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Search,
  Shapes,
  Slash,
  Square,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AgentChatMessage,
  AgentCitation,
  AgentInsertSuggestion,
  AgentSourceRef,
  CompanionExplanation,
  ConvertedDocBlock,
  CourseNotebook,
  InkAgentState,
  NotebookCleanedShape,
  NotebookPage,
  NotebookPageObject,
  PageAudioRecording,
  PaperSettings,
  PaperStyle,
  PersistedStroke,
  ScreenId,
  StudyPack,
  TopicTag,
} from '../types';
import {
  createBlankNotebookPage,
  getCourseActiveSubNotebook,
  getCourseActiveTopic,
} from '../data/initialData';
import type { HandwritingDNAStore, RawStroke } from '../engine/handwritingDNA';
import {
  getInkSizeForDensity,
  getLineStepPx,
  getPaperPalette,
  resolvePaperSettings,
} from '../engine/paperStyles';
import {
  MAX_VERSIONS_PER_PAGE,
  buildRestoredPage,
  capturePageVersion,
  deletePageVersion,
  formatVersionTimestamp,
  formatVersionTriggerLabel,
  hydratePageVersions,
  loadPageVersions,
  type PageVersionSnapshot,
  type PageVersionTrigger,
} from '../engine/pageVersionHistory';
import {
  getActiveWeakConceptsForCourse,
  getCourseMasteryStats,
  type StudyMasteryStore,
} from '../engine/studyMastery';
import {
  detectAndCleanShapes,
  detectHandwrittenIntent,
  recognizeFullPageWithDNA,
  recognizeInkAndSolve,
  serializePageText,
  solveMathLocally,
  type CleanedShape,
} from '../engine/notebookIntelligence';
import { formatRelativeDateLabel, useLanguage } from '../i18n/LanguageContext';
import {
  DEFAULT_LOCAL_AI_CONFIG,
  buildPersonalAgentContextString,
  generateLocalStudyPack,
  runLocalCompanionChat,
  type LocalAiConfig,
} from '../engine/localAiEngine';
import { isUserAbortedError, shouldAttachPageImage } from '../engine/inkOrchestrator';
import { assessPageCloudBackupStatus } from '../engine/cloudSync';
import {
  getHandwritingMemoryVocabulary,
  loadPersonalMemory,
  recordHandwritingConfirmation,
  recordPersonalMemoryTurn,
  savePersonalMemory,
} from '../engine/personalAiMemory';
import {
  buildHandwritingDnaPromptContext,
  renderHandwritingDnaSpecimenSheet,
} from '../engine/handwritingInkBridge';
import {
  DEFAULT_AGENT_LEARNING_PROFILE,
  type AgentLearningProfile,
} from '../engine/privacyVault';
import { loadProactiveStore } from '../engine/proactiveIntelligence';
import {
  buildAutopilotPlan,
  executeAutopilotWorkflow,
  interpretAutopilotGoal,
  loadAutopilotStore,
  resumeAutopilotAfterApproval,
  saveAutopilotStore,
  upsertAutopilotRun,
} from '../engine/inkAutopilot';
import {
  collectSubNotebookPagesForPdf,
  exportCourseSubNotebookAsStyledPdf,
  exportNotebookAsStyledPdf,
  exportNotebookPageAsPdf,
  exportNotebookPageAsPng,
  exportNotebookPageAsStyledPdf,
} from '../engine/exportPage';
import {
  DrawingCanvas,
  type CanvasShapeTool,
  type DrawingCanvasHandle,
  type LassoSelectionResult,
} from '../components/DrawingCanvas';
import {
  loadInkStabilizationLevel,
  saveInkStabilizationLevel,
  type InkStabilizationLevel,
} from '../engine/smoothInk';
import { CourseVisualizer } from '../components/CourseVisualizations';
import { KetavLogoMark, LimeUnderline, SparkIcon, TwinSparkles } from '../components/KetavBrand';
import { InkCompanionAvatar } from '../components/InkCompanionAvatar';
import { LivingInkCompanion } from '../components/LivingInkCompanion';
import { InkOrbitToolbar } from '../components/InkOrbitToolbar';
import { ConfirmModal } from '../components/ConfirmModal';
import { NotebookObjectsLayer } from '../components/NotebookObjectsLayer';
import { NotebookSplitPane, type SlideClipPayload, type SplitOrientation } from '../components/NotebookSplitPane';
import { PageThumbnailsDrawer } from '../components/PageThumbnailsDrawer';
import { ContinuousPageSheet } from '../components/ContinuousPageSheet';
import {
  InkAgentOverlay,
  type InkComposerAttachment,
  type PendingLassoContext,
} from '../components/InkAgentOverlay';
import {
  InkGestureOverlay,
  type InkGestureActionKind,
  type InkGestureContentKind,
  type InkGestureSession,
} from '../components/InkGestureOverlay';
import {
  INK_GESTURE_TUTORIAL_STORAGE_KEY,
  InkGestureCanvasLoopCue,
  InkGestureTutorialOverlay,
  type InkGestureTutorialStep,
} from '../components/InkGestureTutorialOverlay';
import { useInkPreferences } from '../i18n/InkPreferencesContext';
import { PersonalInkText } from '../components/PersonalInkText';
import { PaperSettingsPicker } from '../components/PaperSettingsPicker';
import { RealisticNotebookSheet } from '../components/RealisticNotebookSheet';
import { ConvertedBlocksRenderer } from '../components/ConvertedBlocksRenderer';
import { PersonalModelPickerModal } from '../components/PersonalModelPickerModal';
import {
  buildRoutedDirectProviderChain,
  getActiveModelDisplayLabel,
  isDirectProvider,
  loadUserAiConfig,
  resolveRoutedDirectProvider,
  runDirectProviderInkChat,
  runDirectReadInk,
  runDirectStudyPack,
  subscribeUserAiConfig,
  type UserAiProviderConfig,
} from '../engine/userAiProviders';
import type { InkAppActionChip } from '../engine/inkAppActions';
import {
  fetchServerAiQuotaStatus,
  isQuotaOrServerFallbackError,
  runServerNotebookChat,
} from '../engine/apiClient';
import { verifyAndSolveMathEngine } from '../engine/inkReasoningPipeline';
import { renderPdfPagesAsBackgrounds } from '../engine/pdfProcessor';
import { getTodayHebrewLabel } from '../engine/dateUtils';
import {
  LectureAudioBar,
  type ActiveRecordingSession,
  type AudioPlaybackState,
} from '../components/LectureAudioBar';
import {
  formatAudioTimestamp,
  getActiveStrokeIndicesAtTime,
} from '../engine/audioInkSync';
import { mergeRecognizedInkText } from '../engine/globalSearch';
import {
  computeNotebookPageWhisper,
  type ProactiveInsight,
  type ProactiveStore,
} from '../engine/proactiveIntelligence';
import { NotebookProactiveWhisper } from '../components/NotebookProactiveWhisper';
import { FocusTimerPill } from '../components/FocusTimerPill';
import { scanCourseMarginMarks, scanPageMarginMarks } from '../engine/marginMarksScanner';

interface NotebookScreenProps {
  course: CourseNotebook;
  allCourses?: CourseNotebook[];
  onOpenBoardScanner?: () => void;
  onOpenExamMode?: (initialTab?: 'cheatsheet' | 'flashcards' | 'exam') => void;
  onOpenModelPicker?: () => void;
  onExecuteInkAppAction?: (chip: InkAppActionChip) => void;
  userName?: string;
  dnaStore: HandwritingDNAStore;
  studyMastery: StudyMasteryStore;
  initialAiScope?: 'page' | 'notebook' | 'materials';
  onConsumeInitialAiScope?: () => void;
  initialAiPrompt?: string | null;
  onConsumeInitialAiPrompt?: () => void;
  initialSplitMaterialId?: string | null;
  onConsumeInitialSplitMaterialId?: () => void;
  proactiveStore?: ProactiveStore;
  onSnoozeProactiveInsight?: (insightId: string) => void;
  onDismissProactiveInsight?: (insightId: string) => void;
  onSetQuietNotebookWhispers?: (quiet: boolean) => void;
  onUpdateCoursePages: (courseId: string, pages: NotebookPage[], activePageIndex: number) => void;
  onUpdateSubNotebookDefaultPaper?: (
    courseId: string,
    notebookId: string,
    settings: PaperSettings,
  ) => void;
  onPracticeFromPage: (
    courseId: string,
    pageNotes: string,
    topic: string,
    targetWeakConcept?: string,
  ) => void;
  onRecordFlashcardConfidence?: (params: {
    courseId: string;
    courseTitle: string;
    conceptTag: string;
    confident: boolean;
  }) => void;
  onLearnFromNotebookInk?: (
    recognizedText: string,
    rawStrokes: RawStroke[],
    opts?: { lineStepPx?: number },
  ) => void;
  onHarvestPassiveBiomechanics?: (rawStrokes: RawStroke[]) => void;
  localAiConfig?: LocalAiConfig;
  agentProfile?: AgentLearningProfile;
  onOpenPrivateAi?: () => void;
  onOpenQuickGuide?: () => void;
  activeLocalEngineLabel?: string | null;
  cloudSyncState?: 'idle' | 'syncing' | 'synced' | 'error';
  storageWarning?: string | null;
  onToggleNotebookSidebar?: () => void;
  notebookSidebarOpen?: boolean;
  onSelectHierarchy?: (
    courseId: string,
    notebookId?: string,
    topicId?: string,
    pageIndex?: number,
  ) => void;
  onAddTopic?: (
    courseId: string,
    notebookId: string,
    title: string,
    tag: TopicTag,
    openInEditor?: boolean,
  ) => void;
  onUpdateTopic?: (
    courseId: string,
    notebookId: string,
    topicId: string,
    updates: { title?: string; tag?: TopicTag; pinned?: boolean },
  ) => void;
  onNavigate: (screen: ScreenId) => void;
}

type EditorTool = 'select' | 'pen' | 'highlighter' | 'eraser' | 'line' | 'rect' | 'circle' | 'text';

const PEN_QUICK_COLORS = [
  { hex: '#0D2B20', labelHe: 'שחור-יער', labelEn: 'Forest Ink' },
  { hex: '#2563EB', labelHe: 'כחול קובלט', labelEn: 'Cobalt Blue' },
  { hex: '#DC4C38', labelHe: 'אדום-חמרה', labelEn: 'Terracotta Red' },
  { hex: '#65A30D', labelHe: 'ירוק-זית', labelEn: 'Olive Green' },
  { hex: '#D99B26', labelHe: 'זהב אמבר', labelEn: 'Amber Gold' },
  { hex: '#7C3AED', labelHe: 'סגול שזיף', labelEn: 'Royal Plum' },
];

const HIGHLIGHTER_QUICK_COLORS = [
  { hex: '#FACC15', labelHe: 'צהוב זוהר', labelEn: 'Canary Yellow' },
  { hex: '#A3E635', labelHe: 'ליים זוהר', labelEn: 'Neon Lime' },
  { hex: '#F472B6', labelHe: 'ורוד מרקר', labelEn: 'Coral Pink' },
  { hex: '#38BDF8', labelHe: 'תכלת שמיים', labelEn: 'Sky Cyan' },
  { hex: '#C084FC', labelHe: 'לבנדר', labelEn: 'Lavender' },
  { hex: '#FB923C', labelHe: 'אפרסק זוהר', labelEn: 'Peach Glow' },
];

const EXTENDED_INK_COLORS = [
  { hex: '#0D9488', labelHe: 'טורקיז עמוק', labelEn: 'Deep Teal' },
  { hex: '#374151', labelHe: 'אפור גרפיט', labelEn: 'Graphite Slate' },
  { hex: '#9F1239', labelHe: 'בורדו יין', labelEn: 'Burgundy' },
  { hex: '#1E3A8A', labelHe: 'כחול נייבי', labelEn: 'Navy Ink' },
  { hex: '#10B981', labelHe: 'אמרלד', labelEn: 'Emerald' },
  { hex: '#BE185D', labelHe: 'ורוד פטל', labelEn: 'Berry Rose' },
];

export function NotebookScreen({
  course,
  allCourses,
  onOpenBoardScanner,
  onOpenExamMode,
  onOpenModelPicker,
  onExecuteInkAppAction,
  userName,
  dnaStore,
  studyMastery,
  initialAiScope,
  onConsumeInitialAiScope,
  initialAiPrompt,
  onConsumeInitialAiPrompt,
  initialSplitMaterialId,
  onConsumeInitialSplitMaterialId,
  proactiveStore,
  onSnoozeProactiveInsight,
  onDismissProactiveInsight,
  onSetQuietNotebookWhispers,
  onUpdateCoursePages,
  onUpdateSubNotebookDefaultPaper,
  onPracticeFromPage,
  onRecordFlashcardConfidence,
  onLearnFromNotebookInk,
  onHarvestPassiveBiomechanics,
  localAiConfig,
  agentProfile,
  onOpenPrivateAi,
  onOpenQuickGuide,
  activeLocalEngineLabel,
  cloudSyncState = 'idle',
  storageWarning = null,
  onToggleNotebookSidebar,
  notebookSidebarOpen = false,
  onSelectHierarchy,
  onAddTopic,
  onUpdateTopic,
  onNavigate,
}: NotebookScreenProps) {
  const [lastUsedEngineLabel, setLastUsedEngineLabel] = useState<string | null>(null);
  const effLocalConfig = localAiConfig || DEFAULT_LOCAL_AI_CONFIG;
  const effAgentProfile = agentProfile || DEFAULT_AGENT_LEARNING_PROFILE;
  const { lang, dir, isRtl, t } = useLanguage();
  const {
    reducedMotion: prefReducedMotion,
    inkFocusMode,
    celebration,
    triggerCelebration,
  } = useInkPreferences();
  const [focusTimerRunning, setFocusTimerRunning] = useState(false);
  const activeNb = getCourseActiveSubNotebook(course);
  const activeTopic = getCourseActiveTopic(course);

  const initialPages: NotebookPage[] = useMemo(() => {
    if (activeTopic?.pages && activeTopic.pages.length > 0) return activeTopic.pages;
    if (course.pages && course.pages.length > 0) return course.pages;
    return [
      {
        id: `${course.id}-p1`,
        title: course.handwrittenTitle || course.title,
        bullets: course.handwrittenBullets || [],
        formula: course.featuredFormula || '',
        afterBullets: course.afterFormulaBullets || [],
        insertedNotes: [],
        strokes: [],
        cleanedShapes: [],
        hasSimulation: course.hasRefractionSim,
        isBlankReady: false,
        paperStyle: 'lined',
        updatedAt: Date.now(),
      },
    ];
  }, [activeTopic, course]);

  const initialActiveIdx = activeTopic?.activePageIndex ?? course.activePageIndex ?? 0;

  const [pages, setPages] = useState<NotebookPage[]>(initialPages);
  const [pageIndex, setPageIndex] = useState<number>(initialActiveIdx);
  const [confirmDeletePageIdx, setConfirmDeletePageIdx] = useState<number | null>(null);
  const [activeTool, setActiveTool] = useState<EditorTool>(() => {
    try {
      const saved = localStorage.getItem('ketavli_last_tool_v1');
      if (
        saved === 'pen' ||
        saved === 'highlighter' ||
        saved === 'eraser' ||
        saved === 'select' ||
        saved === 'text'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'pen';
  });
  const [penColor, setPenColor] = useState(() => {
    try {
      return localStorage.getItem('ketavli_last_pen_color_v1') || '#0D2B20';
    } catch {
      return '#0D2B20';
    }
  });
  const [penWidth, setPenWidth] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('ketavli_last_pen_width_v1'));
      return Number.isFinite(raw) && raw >= 1.2 && raw <= 6.0 ? raw : 2.4;
    } catch {
      return 2.4;
    }
  });
  const [highlighterColor, setHighlighterColor] = useState(() => {
    try {
      return localStorage.getItem('ketavli_last_hl_color_v1') || '#FACC15';
    } catch {
      return '#FACC15';
    }
  });
  const [highlighterWidth, setHighlighterWidth] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('ketavli_last_hl_width_v1'));
      return Number.isFinite(raw) && raw >= 8 && raw <= 32 ? raw : 16;
    } catch {
      return 16;
    }
  });
  const [customColors, setCustomColors] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('ketavli_custom_colors_v1') || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((c): c is string => typeof c === 'string').slice(0, 4);
      }
    } catch {
      // ignore
    }
    return ['#0D9488', '#EC4899'];
  });
  const [holdToSnapEnabled, setHoldToSnapEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ketavli_hold_snap_v1') !== '0';
    } catch {
      return true;
    }
  });
  const [railEdge, setRailEdge] = useState<'left' | 'right'>(() => {
    try {
      return localStorage.getItem('ketavli_orbit_edge_v1') === 'right' ? 'right' : 'left';
    } catch {
      return 'left';
    }
  });
  const [railCollapsed, setRailCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ketavli_orbit_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [autoEditObjectId, setAutoEditObjectId] = useState<string | null>(null);
  const [canUnifiedUndo, setCanUnifiedUndo] = useState(false);
  const [canUnifiedRedo, setCanUnifiedRedo] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [palmRejection, setPalmRejection] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ketavli_palm_rejection_v1') === '1';
    } catch {
      return false;
    }
  });
  const penAutoLockAppliedRef = useRef<boolean>(false);
  const [splitMaterialId, setSplitMaterialId] = useState<string | null>(null);
  const [marginMarksOpen, setMarginMarksOpen] = useState<boolean>(false);
  const nearBottomDismissedPageRef = useRef<string | null>(null);
  const [formulaSelected, setFormulaSelected] = useState(false);
  const [incidentAngle, setIncidentAngle] = useState(45);
  const [zoomPct, setZoomPct] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const avail = Math.max(340, window.innerWidth - 130);
      return Math.round(Math.max(68, Math.min(115, (avail / 818) * 100)));
    }
    return 100;
  });
  const [aiScope, setAiScope] = useState<'page' | 'notebook' | 'materials' | 'selected'>('page');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [launcherHidden, setLauncherHidden] = useState(false);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [pageMenuView, setPageMenuView] = useState<'main' | 'versions'>('main');
  const [pageVersions, setPageVersions] = useState<PageVersionSnapshot[]>([]);
  const [versionLabelDraft, setVersionLabelDraft] = useState('');
  const [canvasRestoreNonce, setCanvasRestoreNonce] = useState(0);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfExportProgress, setPdfExportProgress] = useState<{ current: number; total: number } | null>(null);
  const [includePdfCoverPage, setIncludePdfCoverPage] = useState(true);
  const [shapesMenuOpen, setShapesMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isAskingInkVoice, setIsAskingInkVoice] = useState(false);
  const [audioSeconds, setAudioSeconds] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState(course.transcriptSnippet || '');
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [isReadingInk, setIsReadingInk] = useState(false);
  const [isWritingInk, setIsWritingInk] = useState(false);
  const [isWritingPreview, setIsWritingPreview] = useState(false);
  const [recentlyCompleted, setRecentlyCompleted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customNoteInput, setCustomNoteInput] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [recognizedInkText, setRecognizedInkText] = useState<string | null>(null);
  const [intelligenceToast, setIntelligenceToast] = useState<string | null>(null);
  const [insertUndoSnapshot, setInsertUndoSnapshot] = useState<{
    pages: NotebookPage[];
    pageIndex: number;
    label: string;
  } | null>(null);
  const [editingCornellZone, setEditingCornellZone] = useState<'cue' | 'summary' | null>(null);
  const [cornellDraft, setCornellDraft] = useState('');
  const [editingInsertedIdx, setEditingInsertedIdx] = useState<number | null>(null);
  const [editingInsertedDraft, setEditingInsertedDraft] = useState('');
  const [assistantMode, setAssistantMode] = useState<'chat' | 'recall'>('chat');
  const [agentMessages, setAgentMessages] = useState<AgentChatMessage[]>([]);
  const [sourceOverrides, setSourceOverrides] = useState<Record<string, boolean>>({});
  const [lassoSelection, setLassoSelection] = useState<LassoSelectionResult | null>(null);
  const [inkGestureSession, setInkGestureSession] = useState<InkGestureSession | null>(null);
  const [lassoTutorialStep, setLassoTutorialStep] = useState<InkGestureTutorialStep | null>(null);
  const [pendingLassoContext, setPendingLassoContext] = useState<PendingLassoContext | null>(null);
  const [lastRetryPayload, setLastRetryPayload] = useState<{
    text: string;
    actionType?: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';
    lassoCropDataUrl?: string | null;
    attachment?: InkComposerAttachment | null;
  } | null>(null);
  const [studyPack, setStudyPack] = useState<StudyPack | null>(null);
  const [isGeneratingPack, setIsGeneratingPack] = useState(false);
  const [activeCardIdx, setActiveCardIdx] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [cardRatings, setCardRatings] = useState<Record<string, 'mastered' | 'review'>>({});
  const [quickCheckChoice, setQuickCheckChoice] = useState<number | null>(null);
  const [liveInkInsight, setLiveInkInsight] = useState<{
    text: string;
    confidence: number;
    mathResult: ReturnType<typeof solveMathLocally> | null;
    strokes: RawStroke[];
    autoLearned?: boolean;
  } | null>(null);
  const [editingLiveInk, setEditingLiveInk] = useState(false);
  const [liveInkCorrection, setLiveInkCorrection] = useState('');
  const [splitViewOpen, setSplitViewOpen] = useState(false);
  const [splitOrientation, setSplitOrientation] = useState<SplitOrientation>('horizontal');
  const [splitSwapped, setSplitSwapped] = useState(false);
  const [splitRatio, setSplitRatio] = useState<number>(45);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [streamingPreviewText, setStreamingPreviewText] = useState<string | null>(null);
  const [pagesDrawerOpen, setPagesDrawerOpen] = useState(false);
  const [isImportingPdf, setIsImportingPdf] = useState(false);
  const [nearBottomPrompt, setNearBottomPrompt] = useState(false);
  const [audioBarOpen, setAudioBarOpen] = useState(false);
  const [audioPlayback, setAudioPlayback] = useState<AudioPlaybackState | null>(null);
  const [audioSeekMode, setAudioSeekMode] = useState(false);
  const [audioSeekRequest, setAudioSeekRequest] = useState<{
    recordingId: string;
    offsetMs: number;
    nonce: number;
  } | null>(null);
  const activeRecSessionRef = useRef<ActiveRecordingSession | null>(null);

  useEffect(() => {
    setNearBottomPrompt(false);
    setAudioSeekMode(false);
  }, [pageIndex, course.id]);

  const canvasHandleRef = useRef<DrawingCanvasHandle | null>(null);
  const a4OverlayRootRef = useRef<HTMLDivElement | null>(null);
  const lastGestureActionRef = useRef<{ action: InkGestureActionKind; customPrompt?: string } | null>(null);
  const compositeCropPromiseRef = useRef<{ sessionId: string; promise: Promise<string | null> } | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const inkVoiceRecRef = useRef<{ stop: () => void } | null>(null);
  const writingIdleTimerRef = useRef<number | null>(null);
  const liveDecodeTimerRef = useRef<number | null>(null);
  const lastAutoLearnedSigRef = useRef<string>('');
  const completeTimerRef = useRef<number | null>(null);
  const paperScrollRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const pageSlotRefs = useRef<Array<HTMLDivElement | null>>([]);
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const scrollSyncTimerRef = useRef<number | null>(null);
  const programmaticScrollReleaseRef = useRef<number | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    midX: number;
    midY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const pinchRafRef = useRef<number | null>(null);
  const userAdjustedZoomRef = useRef<boolean>(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const pdfBgInputRef = useRef<HTMLInputElement | null>(null);
  const pageMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const insertMenuRef = useRef<HTMLDivElement | null>(null);
  const timelineUndoRef = useRef<Array<'canvas' | 'page'>>([]);
  const timelineRedoRef = useRef<Array<'canvas' | 'page'>>([]);
  const pageUndoStackRef = useRef<Array<{ page: NotebookPage; preserveCurrentStrokes: boolean }>>([]);
  const pageRedoStackRef = useRef<Array<{ page: NotebookPage; preserveCurrentStrokes: boolean }>>([]);
  const perPageUndoCacheRef = useRef<
    Map<
      string,
      {
        timelineUndo: Array<'canvas' | 'page'>;
        timelineRedo: Array<'canvas' | 'page'>;
        pageUndo: Array<{ page: NotebookPage; preserveCurrentStrokes: boolean }>;
        pageRedo: Array<{ page: NotebookPage; preserveCurrentStrokes: boolean }>;
      }
    >
  >(new Map());
  const [userAiConfig, setUserAiConfig] = useState<UserAiProviderConfig>(() => loadUserAiConfig());
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [stabilizationLevel, setStabilizationLevel] = useState<InkStabilizationLevel>(() =>
    loadInkStabilizationLevel(),
  );
  const handleChangeStabilizationLevel = useCallback((next: InkStabilizationLevel) => {
    setStabilizationLevel(next);
    saveInkStabilizationLevel(next);
  }, []);

  useEffect(() => {
    return subscribeUserAiConfig((cfg) => {
      setUserAiConfig(cfg);
      setLastUsedEngineLabel(getActiveModelDisplayLabel(cfg, lang).badgeLabel);
    });
  }, [lang]);

  const canvasHistoryStateRef = useRef<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  useEffect(() => {
    try {
      if (activeTool === 'pen' || activeTool === 'highlighter' || activeTool === 'text') {
        localStorage.setItem('ketavli_last_tool_v1', activeTool);
      }
      localStorage.setItem('ketavli_last_pen_color_v1', penColor);
      localStorage.setItem('ketavli_last_pen_width_v1', String(penWidth));
      localStorage.setItem('ketavli_last_hl_color_v1', highlighterColor);
      localStorage.setItem('ketavli_last_hl_width_v1', String(highlighterWidth));
      localStorage.setItem('ketavli_custom_colors_v1', JSON.stringify(customColors));
      localStorage.setItem('ketavli_hold_snap_v1', holdToSnapEnabled ? '1' : '0');
      localStorage.setItem('ketavli_orbit_edge_v1', railEdge);
      localStorage.setItem('ketavli_orbit_collapsed_v1', railCollapsed ? '1' : '0');
      localStorage.setItem('ketavli_palm_rejection_v1', palmRejection ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, [
    activeTool,
    penColor,
    penWidth,
    highlighterColor,
    highlighterWidth,
    customColors,
    holdToSnapEnabled,
    railEdge,
    railCollapsed,
    palmRejection,
  ]);

  const markLassoTutorialDone = useCallback(() => {
    try {
      localStorage.setItem(INK_GESTURE_TUTORIAL_STORAGE_KEY, 'done');
    } catch {
      // ignore storage quota errors
    }
    setLassoTutorialStep(null);
  }, []);

  const handleStartLassoTutorial = useCallback(() => {
    setActiveTool('select');
    setAutoEditObjectId(null);
    setLassoTutorialStep('circle');
  }, []);

  // Automatically launch the 3-step Ink Gesture tutorial the first time the Lasso tool is selected
  useEffect(() => {
    if (activeTool !== 'select') return;
    try {
      if (localStorage.getItem(INK_GESTURE_TUTORIAL_STORAGE_KEY) === 'done') return;
    } catch {
      return;
    }
    setLassoTutorialStep((prev) => prev ?? 'circle');
  }, [activeTool]);

  // Live reactive progression as the user actually circles notes & triggers AI drafts
  useEffect(() => {
    if (!lassoTutorialStep || !inkGestureSession) return;
    if (lassoTutorialStep === 'circle' && inkGestureSession.phase === 'menu') {
      setLassoTutorialStep('choose');
    } else if (
      (lassoTutorialStep === 'circle' || lassoTutorialStep === 'choose') &&
      inkGestureSession.phase === 'draft'
    ) {
      setLassoTutorialStep('approve');
    }
  }, [lassoTutorialStep, inkGestureSession?.phase]);

  const courseContextWords = useMemo(() => {
    const bag = new Set<string>();
    const addWords = (text?: string) => {
      if (!text) return;
      for (const tok of text.split(/[\s,.:;!?()[\]{}"'׳״/\-–—]+/)) {
        if (tok.length >= 2) bag.add(tok);
      }
    };
    addWords(course.title);
    addWords(course.subtitle);
    addWords(activeTopic?.title);
    (course.materials || []).forEach((m) => {
      addWords(m.title);
      addWords(m.summary);
    });
    (pages || []).forEach((p) => {
      addWords(p.title);
      (p.bullets || []).forEach(addWords);
      (p.insertedNotes || []).forEach(addWords);
    });
    for (const memWord of getHandwritingMemoryVocabulary(loadPersonalMemory())) {
      bag.add(memWord);
    }
    return Array.from(bag).slice(0, 320);
  }, [course, activeTopic?.title, pages, dnaStore.overallKnowledge]);

  const osPrefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prefersReducedMotion = osPrefersReducedMotion || prefReducedMotion;

  const safeIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const currentPage = pages[safeIndex] || initialPages[0];
  const resolvedPaper = resolvePaperSettings(currentPage, activeNb);
  const paperPalette = getPaperPalette(resolvedPaper.tone);
  const lineStepPx = getLineStepPx(resolvedPaper.density);
  const inkSizePx = getInkSizeForDensity(resolvedPaper.density);

  const isHighlighterTool = activeTool === 'highlighter';
  const rawActiveColor = isHighlighterTool ? highlighterColor : penColor;
  const activeWidth = isHighlighterTool ? highlighterWidth : penWidth;
  const effectiveCanvasPenColor =
    paperPalette.isDark && rawActiveColor === '#0D2B20' ? '#E7EFE9' : rawActiveColor;

  const handleSelectActiveColor = (hex: string) => {
    if (isHighlighterTool) {
      setHighlighterColor(hex);
    } else {
      setPenColor(hex);
    }
  };

  const handleChangeActiveWidth = (width: number) => {
    if (isHighlighterTool) {
      setHighlighterWidth(width);
    } else {
      setPenWidth(width);
    }
  };

  const handleAddCustomColor = (hex: string) => {
    const normalized = hex.toUpperCase();
    setCustomColors((prev) => {
      const filtered = prev.filter((c) => c.toUpperCase() !== normalized);
      return [normalized, ...filtered].slice(0, 4);
    });
  };

  const courseMasteryStats = getCourseMasteryStats(studyMastery, course.id);
  const courseWeakConcepts = getActiveWeakConceptsForCourse(studyMastery, course.id);

  const [companionCard, setCompanionCard] = useState<CompanionExplanation>({
    headline: currentPage.formula
      ? t(
          `נראה שכתבת את ${activeTopic?.title || currentPage.title}:`,
          `It looks like you wrote ${activeTopic?.title || currentPage.title}:`,
        )
      : t(`מוקד הדף: ${currentPage.title}`, `Page focus: ${currentPage.title}`),
    formula: currentPage.formula,
    explanation:
      currentPage.afterBullets.join(' ') ||
      course.slideBullets[0] ||
      t(
        'כתבו על הדף או בחרו נוסחה לקבלת הסבר, תרשים וסיכום מבוסס הקשר.',
        'Write on the page or select a formula for a context-aware explanation, diagram, and summary.',
      ),
    suggestSimulation: currentPage.hasSimulation,
  });

  // Sync whenever active course / sub-notebook / lecture-or-recitation topic changes.
  // Deliberately excludes `initialActiveIdx` so continuous scrolling between pages of the
  // SAME lecture or recitation never wipes AI chat messages, study pack, or undo context.
  const pageIndexRef = useRef<number>(pageIndex);
  pageIndexRef.current = pageIndex;
  const branchKey = `${course.id}:${activeNb?.id || ''}:${activeTopic?.id || ''}`;
  useEffect(() => {
    setPages(initialPages);
    const nextIdx = Math.min(initialActiveIdx, Math.max(0, initialPages.length - 1));
    setPageIndex(nextIdx);
    pageIndexRef.current = nextIdx;
    pageSlotRefs.current = [];
    setLiveTranscript(course.transcriptSnippet || '');
    setAgentMessages([]);
    setSourceOverrides({});
    setLassoSelection(null);
    setInkGestureSession(null);
    setPendingLassoContext(null);
    setInsertUndoSnapshot(null);
    setSelectedObjectId(null);
    setAutoEditObjectId(null);
    timelineUndoRef.current = [];
    timelineRedoRef.current = [];
    pageUndoStackRef.current = [];
    pageRedoStackRef.current = [];
    canvasHistoryStateRef.current = { canUndo: false, canRedo: false };
    setCanUnifiedUndo(false);
    setCanUnifiedRedo(false);
    setStudyPack(null);
    setActiveCardIdx(0);
    setIsCardFlipped(false);
    setQuickCheckChoice(null);
    const p = initialPages[nextIdx];
    setCompanionCard({
      headline: p?.isBlankReady
        ? t(`דף חדש פתוח — ${course.title}`, `New blank page — ${course.title}`)
        : p?.formula
          ? t(
              `נראה שכתבת את ${activeTopic?.title || p.title}:`,
              `It looks like you wrote ${activeTopic?.title || p.title}:`,
            )
          : t(
              `מוקד הדף: ${p?.title || course.title}`,
              `Page focus: ${p?.title || course.title}`,
            ),
      formula: p?.formula || '',
      explanation:
        p?.afterBullets?.join(' ') ||
        course.slideBullets[0] ||
        t(
          'כתבו עם עט או Apple Pencil ולחצו על הכוכב לקריאה וניתוח חכם.',
          'Write with a stylus or Apple Pencil and click the sparkle to read and analyze.',
        ),
      suggestSimulation: Boolean(p?.hasSimulation),
    });
    window.requestAnimationFrame(() => {
      if (nextIdx > 0 && pageSlotRefs.current[nextIdx]) {
        pageSlotRefs.current[nextIdx]?.scrollIntoView({ behavior: 'auto', block: 'start' });
      } else if (paperScrollRef.current) {
        paperScrollRef.current.scrollTop = 0;
      }
    });
  }, [branchKey]);

  // Sync external edits to the active topic (e.g., BoardScannerModal, Sidebar "+ Add Page", ExamModeModal cheat-sheet save, or cloud sync)
  useEffect(() => {
    if (isWritingInk) return;
    setPages((prev) => {
      if (prev.length !== initialPages.length) {
        return initialPages;
      }
      let hasExternalNewer = false;
      for (let i = 0; i < initialPages.length; i++) {
        const inc = initialPages[i];
        const loc = prev[i];
        if (
          !loc ||
          inc.id !== loc.id ||
          (inc.updatedAt || 0) > (loc.updatedAt || 0) ||
          (inc.objects?.length || 0) !== (loc.objects?.length || 0) ||
          Boolean(inc.pdfBackgroundDataUrl) !== Boolean(loc.pdfBackgroundDataUrl)
        ) {
          hasExternalNewer = true;
          break;
        }
      }
      return hasExternalNewer ? initialPages : prev;
    });
  }, [initialPages, isWritingInk]);

  useEffect(() => {
    if (initialSplitMaterialId) {
      setSplitMaterialId(initialSplitMaterialId);
      setSplitViewOpen(true);
      onConsumeInitialSplitMaterialId?.();
    }
  }, [initialSplitMaterialId, onConsumeInitialSplitMaterialId]);

  useEffect(() => {
    if (initialAiScope) {
      setAiScope(initialAiScope);
      setAssistantOpen(true);
      onConsumeInitialAiScope?.();
    }
  }, [initialAiScope, onConsumeInitialAiScope]);

  const activeInkAbortRef = useRef<AbortController | null>(null);
  const sendToInkAgentRef = useRef<
    ((opts: {
      text: string;
      actionType?: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';
    }) => Promise<void>) | null
  >(null);

  useEffect(() => {
    if (!initialAiPrompt || !initialAiPrompt.trim()) return;
    const promptToRun = initialAiPrompt.trim();
    onConsumeInitialAiPrompt?.();
    setIsFullscreen(false);
    setLauncherHidden(false);
    setAssistantOpen(true);
    window.setTimeout(() => {
      void sendToInkAgentRef.current?.({ text: promptToRun, actionType: 'chat' });
    }, 60);
  }, [initialAiPrompt, onConsumeInitialAiPrompt]);

  const activeNotebookWhisper: ProactiveInsight | null = useMemo(() => {
    if (!proactiveStore) return null;
    const activePg = pages[Math.max(0, Math.min(pageIndex, pages.length - 1))];
    return computeNotebookPageWhisper({
      course,
      activeNotebook: activeNb,
      activeTopic,
      page: activePg,
      pageIndex: Math.max(0, Math.min(pageIndex, pages.length - 1)),
      mastery: studyMastery,
      proactiveStore,
      lang,
      inkFocusMode,
    });
  }, [
    proactiveStore,
    course,
    activeNb,
    activeTopic,
    pages,
    pageIndex,
    studyMastery,
    lang,
    inkFocusMode,
  ]);

  // Auto-fit A4 sheet comfortably on desk resize until user manually adjusts zoom
  useEffect(() => {
    const el = paperScrollRef.current;
    if (!el) return;
    const applyFit = () => {
      if (userAdjustedZoomRef.current) return;
      const sideAllowance = window.innerWidth >= 768 ? 156 : 28;
      const availW = Math.max(300, el.clientWidth - sideAllowance);
      const fitPct = Math.round(Math.max(62, Math.min(118, (availW / 818) * 100)));
      setZoomPct(fitPct);
    };
    applyFit();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(applyFit);
      ro.observe(el);
    }
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        userAdjustedZoomRef.current = true;
        const delta = e.deltaY < 0 ? 5 : -5;
        setZoomPct((z) => Math.max(55, Math.min(200, z + delta)));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      ro?.disconnect();
    };
  }, []);

  const syncUndoState = () => {
    setCanUnifiedUndo(
      timelineUndoRef.current.length > 0 || canvasHistoryStateRef.current.canUndo,
    );
    setCanUnifiedRedo(
      timelineRedoRef.current.length > 0 || canvasHistoryStateRef.current.canRedo,
    );
  };

  const pushPageUndoSnapshot = (preserveCurrentStrokes = true) => {
    const snapshot: NotebookPage = {
      ...currentPage,
      bullets: [...currentPage.bullets],
      afterBullets: [...currentPage.afterBullets],
      insertedNotes: [...currentPage.insertedNotes],
      objects: (currentPage.objects || []).map((o) => ({ ...o })),
      strokes: [...currentPage.strokes],
      cleanedShapes: [...currentPage.cleanedShapes],
    };
    pageUndoStackRef.current.push({ page: snapshot, preserveCurrentStrokes });
    if (pageUndoStackRef.current.length > 40) {
      pageUndoStackRef.current.shift();
    }
    pageRedoStackRef.current = [];
    timelineUndoRef.current.push('page');
    timelineRedoRef.current = [];
    syncUndoState();
  };

  useEffect(() => {
    let cancelled = false;
    const syncList = loadPageVersions(course.id, currentPage.id);
    setPageVersions(syncList);
    void hydratePageVersions(course.id, currentPage.id).then((hydrated) => {
      if (!cancelled) {
        setPageVersions(hydrated);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [course.id, currentPage.id]);

  useEffect(() => {
    if (!pageMenuOpen) {
      setPageMenuView('main');
      setVersionLabelDraft('');
      return;
    }
    const handleOutside = (event: MouseEvent) => {
      if (pageMenuRef.current && !pageMenuRef.current.contains(event.target as Node)) {
        setPageMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pageMenuOpen]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!insertMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (insertMenuRef.current && !insertMenuRef.current.contains(event.target as Node)) {
        setInsertMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [insertMenuOpen]);

  const handleExportCurrentPagePdf = async () => {
    if (isExportingPdf) return;
    setExportMenuOpen(false);
    setIsExportingPdf(true);
    setPdfExportProgress({ current: 1, total: 1 });
    try {
      const ok = await exportNotebookPageAsStyledPdf(
        course.title,
        currentPage,
        dnaStore,
        resolvedPaper,
        { pageNumber: safeIndex + 1, totalPages: pages.length },
      );
      if (ok) {
        setIntelligenceToast(
          t(
            `קובץ ה-PDF של העמוד "${currentPage.title || `עמ׳ ${safeIndex + 1}`}" הורד בהצלחה ✓`,
            `Styled A4 PDF for "${currentPage.title || `Page ${safeIndex + 1}`}" downloaded ✓`,
          ),
        );
      }
    } catch {
      setErrorMsg(t('שגיאה בייצוא העמוד ל-PDF.', 'Failed to export page as PDF.'));
    } finally {
      setIsExportingPdf(false);
      setPdfExportProgress(null);
    }
  };

  const handleExportFullNotebookPdf = async () => {
    if (isExportingPdf || pages.length === 0) return;
    setExportMenuOpen(false);
    setIsExportingPdf(true);
    setPdfExportProgress({ current: 1, total: pages.length });
    try {
      const notebookTitle =
        activeTopic?.title && activeTopic.title !== course.title
          ? `${course.title} · ${activeTopic.title}`
          : course.title;
      const ok = await exportNotebookAsStyledPdf({
        courseTitle: notebookTitle,
        courseSubtitle: activeNb?.title || course.subtitle,
        pages,
        dna: dnaStore,
        defaultPaperSettings: activeNb?.defaultPaperSettings,
        includeCoverPage: includePdfCoverPage,
        onProgress: (current, total) => setPdfExportProgress({ current, total }),
      });
      if (ok) {
        setIntelligenceToast(
          t(
            `המחברת (${pages.length} עמודים) יוצאה בהצלחה כקובץ PDF מעוצב ✓`,
            `Notebook (${pages.length} pages) exported as styled A4 PDF ✓`,
          ),
        );
      }
    } catch {
      setErrorMsg(t('שגיאה בייצוא המחברת ל-PDF.', 'Failed to export notebook as PDF.'));
    } finally {
      setIsExportingPdf(false);
      setPdfExportProgress(null);
    }
  };

  const activeSubNotebookTotalPages = useMemo(
    () => (activeNb ? collectSubNotebookPagesForPdf(activeNb).length : 0),
    [activeNb],
  );

  const handleExportSubNotebookPdf = async () => {
    if (isExportingPdf || !activeNb || activeSubNotebookTotalPages === 0) return;
    setExportMenuOpen(false);
    setIsExportingPdf(true);
    setPdfExportProgress({ current: 1, total: activeSubNotebookTotalPages });
    try {
      const ok = await exportCourseSubNotebookAsStyledPdf({
        courseTitle: course.title,
        subNotebook: activeNb,
        dna: dnaStore,
        includeCoverPage: includePdfCoverPage,
        onProgress: (current, total) => setPdfExportProgress({ current, total }),
      });
      if (ok) {
        setIntelligenceToast(
          t(
            `כל ה${activeNb.title} (${activeSubNotebookTotalPages} עמודים) יוצאו כקובץ PDF מאוחד ✓`,
            `All ${activeNb.title} (${activeSubNotebookTotalPages} pages) exported as unified PDF ✓`,
          ),
        );
      }
    } catch {
      setErrorMsg(
        t(
          'שגיאה בייצוא כל המחברות ל-PDF מאוחד.',
          'Failed to export full course sub-notebook as PDF.',
        ),
      );
    } finally {
      setIsExportingPdf(false);
      setPdfExportProgress(null);
    }
  };

  // Draggable Dual-Notebook Split Divider (Touch / Apple Pencil / Mouse, RTL & LTR accurate)
  const updateSplitRatioFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      let pct: number;
      if (splitOrientation === 'vertical') {
        pct = splitSwapped
          ? ((rect.bottom - clientY) / rect.height) * 100
          : ((clientY - rect.top) / rect.height) * 100;
      } else {
        // In RTL, flex-row puts NotebookSplitPane on the right; flex-row-reverse puts it on the left.
        // In LTR, flex-row puts NotebookSplitPane on the left; flex-row-reverse puts it on the right.
        const paneIsOnRight = isRtl ? !splitSwapped : splitSwapped;
        pct = paneIsOnRight
          ? ((rect.right - clientX) / rect.width) * 100
          : ((clientX - rect.left) / rect.width) * 100;
      }
      setSplitRatio(Math.round(Math.max(25, Math.min(75, pct)) * 10) / 10);
    },
    [splitOrientation, splitSwapped, isRtl],
  );

  const handleSplitDividerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointers
      }
      setIsDraggingSplit(true);
      updateSplitRatioFromClientPoint(e.clientX, e.clientY);
    },
    [updateSplitRatioFromClientPoint],
  );

  const handleSplitDividerPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDraggingSplit) return;
      e.preventDefault();
      updateSplitRatioFromClientPoint(e.clientX, e.clientY);
    },
    [isDraggingSplit, updateSplitRatioFromClientPoint],
  );

  const handleSplitDividerPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    setIsDraggingSplit(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  }, []);

  const recordPageVersion = useCallback(
    (page: NotebookPage, trigger: PageVersionTrigger, label?: string) => {
      const { versions, captured } = capturePageVersion(course.id, page, trigger, { label });
      if (page.id === currentPage.id) {
        setPageVersions(versions);
      }
      return captured;
    },
    [course.id, currentPage.id],
  );

  const commitPageUpdate = (
    updater: (page: NotebookPage) => NotebookPage,
    options?: { skipAutoVersion?: boolean },
  ) => {
    if (!options?.skipAutoVersion) {
      const { versions, captured } = capturePageVersion(course.id, currentPage, 'auto');
      if (captured) {
        setPageVersions(versions);
      }
    }
    setPages((prev) => {
      const next = prev.map((p, idx) =>
        idx === safeIndex ? { ...updater(p), updatedAt: Date.now() } : p,
      );
      onUpdateCoursePages(course.id, next, safeIndex);
      return next;
    });
  };

  const handleSaveManualPageVersion = () => {
    const label = versionLabelDraft.trim();
    const captured = recordPageVersion(currentPage, 'manual', label || undefined);
    setVersionLabelDraft('');
    if (captured) {
      setIntelligenceToast(
        label
          ? t(`נשמרה גירסה: "${label}"`, `Saved version: "${label}"`)
          : t('נשמרה נקודת גירסה לעמוד הנוכחי.', 'Saved a version checkpoint for this page.'),
      );
    } else {
      setIntelligenceToast(
        t('הגירסה הנוכחית כבר שמורה בהיסטוריה.', 'This exact page state is already saved.'),
      );
    }
  };

  const handleRestorePageVersion = (version: PageVersionSnapshot) => {
    recordPageVersion(currentPage, 'before-restore');
    pushPageUndoSnapshot(false);
    commitPageUpdate((p) => buildRestoredPage(version.snapshot, p), { skipAutoVersion: true });
    setCanvasRestoreNonce((n) => n + 1);
    setSelectedObjectId(null);
    setAutoEditObjectId(null);
    setRecognizedInkText(null);
    setLiveInkInsight(null);
    setInkGestureSession(null);
    setLassoSelection(null);
    setPageMenuOpen(false);
    const displayLabel =
      version.label ||
      formatVersionTimestamp(version.createdAt, lang);
    setIntelligenceToast(
      t(
        `העמוד שוחזר לגירסה (${displayLabel}). נשמר גיבוי אוטומטי של המצב הקודם.`,
        `Page restored to (${displayLabel}). A backup of the previous state was saved.`,
      ),
    );
  };

  const handleDeletePageVersion = (versionId: string) => {
    const next = deletePageVersion(course.id, currentPage.id, versionId);
    setPageVersions(next);
  };

  const handleUnifiedUndo = () => {
    const latestKind = timelineUndoRef.current[timelineUndoRef.current.length - 1];
    if (latestKind === 'page' && pageUndoStackRef.current.length > 0) {
      timelineUndoRef.current.pop();
      const prevEntry = pageUndoStackRef.current.pop()!;
      const redoSnapshot: NotebookPage = {
        ...currentPage,
        bullets: [...currentPage.bullets],
        afterBullets: [...currentPage.afterBullets],
        insertedNotes: [...currentPage.insertedNotes],
        objects: (currentPage.objects || []).map((o) => ({ ...o })),
        strokes: [...currentPage.strokes],
        cleanedShapes: [...currentPage.cleanedShapes],
      };
      pageRedoStackRef.current.push({
        page: redoSnapshot,
        preserveCurrentStrokes: prevEntry.preserveCurrentStrokes,
      });
      timelineRedoRef.current.push('page');
      commitPageUpdate(
        (p) =>
          prevEntry.preserveCurrentStrokes
            ? {
                ...prevEntry.page,
                strokes: p.strokes,
                cleanedShapes: p.cleanedShapes,
              }
            : prevEntry.page,
        { skipAutoVersion: true },
      );
      if (!prevEntry.preserveCurrentStrokes) {
        setCanvasRestoreNonce((n) => n + 1);
      }
      setSelectedObjectId(null);
      setAutoEditObjectId(null);
      syncUndoState();
      return;
    }

    if (canvasHistoryStateRef.current.canUndo) {
      if (latestKind === 'canvas') {
        timelineUndoRef.current.pop();
        timelineRedoRef.current.push('canvas');
      }
      canvasHandleRef.current?.undo();
      syncUndoState();
    }
  };

  const handleUnifiedRedo = () => {
    const latestKind = timelineRedoRef.current[timelineRedoRef.current.length - 1];
    if (latestKind === 'page' && pageRedoStackRef.current.length > 0) {
      timelineRedoRef.current.pop();
      const nextEntry = pageRedoStackRef.current.pop()!;
      const undoSnapshot: NotebookPage = {
        ...currentPage,
        bullets: [...currentPage.bullets],
        afterBullets: [...currentPage.afterBullets],
        insertedNotes: [...currentPage.insertedNotes],
        objects: (currentPage.objects || []).map((o) => ({ ...o })),
        strokes: [...currentPage.strokes],
        cleanedShapes: [...currentPage.cleanedShapes],
      };
      pageUndoStackRef.current.push({
        page: undoSnapshot,
        preserveCurrentStrokes: nextEntry.preserveCurrentStrokes,
      });
      timelineUndoRef.current.push('page');
      commitPageUpdate(
        (p) =>
          nextEntry.preserveCurrentStrokes
            ? {
                ...nextEntry.page,
                strokes: p.strokes,
                cleanedShapes: p.cleanedShapes,
              }
            : nextEntry.page,
        { skipAutoVersion: true },
      );
      if (!nextEntry.preserveCurrentStrokes) {
        setCanvasRestoreNonce((n) => n + 1);
      }
      setSelectedObjectId(null);
      setAutoEditObjectId(null);
      syncUndoState();
      return;
    }

    if (canvasHistoryStateRef.current.canRedo) {
      if (latestKind === 'canvas') {
        timelineRedoRef.current.pop();
        timelineUndoRef.current.push('canvas');
      }
      canvasHandleRef.current?.redo();
      syncUndoState();
    }
  };

  const scrollToPageIndex = useCallback((targetIdx: number) => {
    const slotEl = pageSlotRefs.current[targetIdx];
    if (!slotEl) return;
    isProgrammaticScrollRef.current = true;
    if (programmaticScrollReleaseRef.current !== null) {
      window.clearTimeout(programmaticScrollReleaseRef.current);
    }
    slotEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    programmaticScrollReleaseRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 620);
  }, []);

  useEffect(() => {
    return () => {
      if (scrollSyncTimerRef.current !== null) {
        window.clearTimeout(scrollSyncTimerRef.current);
      }
      if (programmaticScrollReleaseRef.current !== null) {
        window.clearTimeout(programmaticScrollReleaseRef.current);
      }
    };
  }, []);

  // Sync external page-index jumps within the same lecture/recitation (e.g. clicking a page in Sidebar tree)
  useEffect(() => {
    const clamped = Math.min(initialActiveIdx, Math.max(0, pages.length - 1));
    if (clamped === pageIndexRef.current) return;
    pageIndexRef.current = clamped;
    setPageIndex(clamped);
    setRecognizedInkText(null);
    setLassoSelection(null);
    setInkGestureSession(null);
    setSelectedObjectId(null);
    setAutoEditObjectId(null);
    window.requestAnimationFrame(() => scrollToPageIndex(clamped));
  }, [initialActiveIdx, pages.length, scrollToPageIndex]);

  const handleSwitchPage = (targetIdx: number, options?: { scroll?: boolean }) => {
    if (targetIdx < 0 || targetIdx >= pages.length) return;
    const shouldScroll = options?.scroll !== false;
    if (targetIdx === safeIndex) {
      if (shouldScroll) scrollToPageIndex(targetIdx);
      return;
    }
    const prevPageId = pages[safeIndex]?.id;
    const nextPageId = pages[targetIdx]?.id;
    if (prevPageId) {
      perPageUndoCacheRef.current.set(prevPageId, {
        timelineUndo: [...timelineUndoRef.current],
        timelineRedo: [...timelineRedoRef.current],
        pageUndo: [...pageUndoStackRef.current],
        pageRedo: [...pageRedoStackRef.current],
      });
    }
    pageIndexRef.current = targetIdx;
    setPageIndex(targetIdx);
    onUpdateCoursePages(course.id, pages, targetIdx);
    setRecognizedInkText(null);
    setLassoSelection(null);
    setInkGestureSession(null);
    setSelectedObjectId(null);
    setAutoEditObjectId(null);
    const restoredStacks = nextPageId ? perPageUndoCacheRef.current.get(nextPageId) : undefined;
    timelineUndoRef.current = restoredStacks ? [...restoredStacks.timelineUndo] : [];
    timelineRedoRef.current = restoredStacks ? [...restoredStacks.timelineRedo] : [];
    pageUndoStackRef.current = restoredStacks ? [...restoredStacks.pageUndo] : [];
    pageRedoStackRef.current = restoredStacks ? [...restoredStacks.pageRedo] : [];
    canvasHistoryStateRef.current = { canUndo: false, canRedo: false };
    syncUndoState();
    const targetPage = pages[targetIdx];
    setCompanionCard({
      headline: targetPage.isBlankReady
        ? t(`דף נקי (${targetPage.title})`, `Blank page (${targetPage.title})`)
        : targetPage.formula
          ? t(
              `נראה שכתבת את ${activeTopic?.title || targetPage.title}:`,
              `It looks like you wrote ${activeTopic?.title || targetPage.title}:`,
            )
          : t(`מוקד הדף: ${targetPage.title}`, `Page focus: ${targetPage.title}`),
      formula: targetPage.formula,
      explanation:
        targetPage.afterBullets.join(' ') ||
        t('מוכן לכתיבה, שרטוט וחישוב.', 'Ready for writing, sketching, and math.'),
      suggestSimulation: targetPage.hasSimulation,
    });
    if (shouldScroll) {
      window.requestAnimationFrame(() => scrollToPageIndex(targetIdx));
    }
  };

  const handleWorkspaceScroll = () => {
    if (isProgrammaticScrollRef.current || isWritingInk || inkGestureSession) return;
    if (scrollSyncTimerRef.current !== null) {
      window.clearTimeout(scrollSyncTimerRef.current);
    }
    scrollSyncTimerRef.current = window.setTimeout(() => {
      const container = paperScrollRef.current;
      if (!container || isProgrammaticScrollRef.current || isWritingInk) return;
      const containerRect = container.getBoundingClientRect();
      const viewportCenterY = containerRect.top + containerRect.height * 0.42;

      let bestIdx = safeIndex;
      let bestDist = Infinity;
      for (let idx = 0; idx < pages.length; idx++) {
        const slot = pageSlotRefs.current[idx];
        if (!slot) continue;
        const rect = slot.getBoundingClientRect();
        // Skip sheets completely outside the viewport
        if (rect.bottom < containerRect.top || rect.top > containerRect.bottom) continue;
        const slotCenterY = rect.top + rect.height / 2;
        const dist = Math.abs(slotCenterY - viewportCenterY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      }
      if (bestIdx !== safeIndex) {
        handleSwitchPage(bestIdx, { scroll: false });
      }
    }, 150);
  };

  const handleQuickAddNextTopic = () => {
    if (!activeNb || !onAddTopic) return;
    const nextNum = activeNb.topics.length + 1;
    const nextTitle =
      activeNb.coverKind === 'recitations'
        ? t(`תרגול ${nextNum}`, `Recitation ${nextNum}`)
        : activeNb.coverKind === 'lectures'
          ? t(`הרצאה ${nextNum}`, `Lecture ${nextNum}`)
          : `${activeNb.title} ${nextNum}`;
    onAddTopic(course.id, activeNb.id, nextTitle, 'בסיסי', true);
    setIntelligenceToast(
      t(
        `נוצרה מחברת "${nextTitle}" עם 3 עמודים רציפים מוכנים לכתיבה ✓`,
        `Created "${nextTitle}" with 3 continuous pages ready for writing ✓`,
      ),
    );
  };

  const handleCreateBlankPage = (templateStyle?: PaperStyle) => {
    const targetPaper: PaperSettings = templateStyle
      ? { ...resolvedPaper, style: templateStyle }
      : resolvedPaper;
    const newBlank = createBlankNotebookPage(
      pages.length + 1,
      t(
        `${activeTopic?.title || course.title} · עמוד ${pages.length + 1}`,
        `${activeTopic?.title || course.title} · Page ${pages.length + 1}`,
      ),
      targetPaper,
    );
    const nextPages = [...pages, newBlank];
    const nextIdx = nextPages.length - 1;
    setPages(nextPages);
    setPageIndex(nextIdx);
    onUpdateCoursePages(course.id, nextPages, nextIdx);
    setActiveTool('pen');
    setRecognizedInkText(null);
    setSelectedObjectId(null);
    setAutoEditObjectId(null);
    setIntelligenceToast(t('נוסף עמוד המשך חדש למחברת.', 'Added a new continuation page.'));
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => scrollToPageIndex(nextIdx));
    });
  };

  const handleDuplicatePage = (idx: number) => {
    const source = pages[idx];
    if (!source) return;
    const cloned: NotebookPage = {
      ...source,
      id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${source.title || t(`דף ${idx + 1}`, `Page ${idx + 1}`)} (${t('עותק', 'Copy')})`,
      strokes: (source.strokes || []).map((s) => ({
        ...s,
        points: s.points.map((pt) => ({ ...pt })),
      })),
      objects: (source.objects || []).map((o) => ({
        ...o,
        id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      })),
      cleanedShapes: (source.cleanedShapes || []).map((sh) => ({
        ...sh,
        id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      })),
      bullets: [...(source.bullets || [])],
      afterBullets: [...(source.afterBullets || [])],
      insertedNotes: [...(source.insertedNotes || [])],
    };
    const nextPages = [...pages.slice(0, idx + 1), cloned, ...pages.slice(idx + 1)];
    const nextIdx = idx + 1;
    setPages(nextPages);
    setPageIndex(nextIdx);
    onUpdateCoursePages(course.id, nextPages, nextIdx);
    setIntelligenceToast(t('הדף שוכפל בהצלחה.', 'Page duplicated.'));
  };

  const handleMovePage = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= pages.length ||
      toIdx >= pages.length
    ) {
      return;
    }
    const nextPages = [...pages];
    const [moved] = nextPages.splice(fromIdx, 1);
    nextPages.splice(toIdx, 0, moved);
    let nextActive = safeIndex;
    if (safeIndex === fromIdx) {
      nextActive = toIdx;
    } else if (fromIdx < safeIndex && toIdx >= safeIndex) {
      nextActive = safeIndex - 1;
    } else if (fromIdx > safeIndex && toIdx <= safeIndex) {
      nextActive = safeIndex + 1;
    }
    setPages(nextPages);
    setPageIndex(nextActive);
    onUpdateCoursePages(course.id, nextPages, nextActive);
  };

  const executeDeletePageAt = (idx: number) => {
    if (pages.length <= 1 || idx < 0 || idx >= pages.length) return;
    const nextPages = pages.filter((_, i) => i !== idx);
    const nextIdx =
      safeIndex > idx
        ? safeIndex - 1
        : Math.min(safeIndex, nextPages.length - 1);
    setPages(nextPages);
    setPageIndex(nextIdx);
    onUpdateCoursePages(course.id, nextPages, nextIdx);
    setRecognizedInkText(null);
    setLassoSelection(null);
    setInkGestureSession(null);
    setConfirmDeletePageIdx(null);
    setIntelligenceToast(t('הדף נמחק.', 'Page deleted.'));
  };

  const handleDeletePageAt = (idx: number) => {
    if (pages.length <= 1 || idx < 0 || idx >= pages.length) return;
    setConfirmDeletePageIdx(idx);
  };

  const insertObjectOnPage = (partial: Omit<NotebookPageObject, 'id'>, openEdit = false) => {
    pushPageUndoSnapshot(true);
    const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const offset = openEdit ? 0 : ((currentPage.objects?.length || 0) % 5) * 24;
    const newObj: NotebookPageObject = {
      ...partial,
      id,
      x: Math.max(28, Math.min(818 - partial.width - 28, partial.x + offset)),
      y: Math.max(28, Math.min(1157 - partial.height - 28, partial.y + offset)),
    };
    commitPageUpdate((p) => ({
      ...p,
      objects: [...(p.objects || []), newObj],
      isBlankReady: false,
    }));
    setSelectedObjectId(id);
    if (openEdit) {
      setAutoEditObjectId(id);
    } else if (activeTool === 'eraser') {
      setActiveTool('pen');
    }
    triggerInkCompleteMoment(t('אובייקט נוסף לדף A4', 'Added object to A4 page'));
  };

  const handleUpdatePageObject = (id: string, patch: Partial<NotebookPageObject>) => {
    commitPageUpdate((p) => ({
      ...p,
      objects: (p.objects || []).map((obj) => (obj.id === id ? { ...obj, ...patch } : obj)),
    }));
  };

  const handleDeletePageObject = (id: string) => {
    commitPageUpdate((p) => ({
      ...p,
      objects: (p.objects || []).filter((obj) => obj.id !== id),
    }));
    if (selectedObjectId === id) setSelectedObjectId(null);
    if (autoEditObjectId === id) setAutoEditObjectId(null);
  };

  const handleFitWidthZoom = () => {
    userAdjustedZoomRef.current = false;
    const scrollEl = paperScrollRef.current;
    if (!scrollEl) {
      setZoomPct(100);
      return;
    }
    const sideAllowance = window.innerWidth >= 768 ? 156 : 28;
    const availW = Math.max(300, scrollEl.clientWidth - sideAllowance);
    const fitPct = Math.round(Math.max(55, Math.min(150, (availW / 818) * 100)));
    setZoomPct(fitPct);
  };

  const handleImageFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) return;
      const img = new window.Image();
      img.onload = () => {
        const aspect = img.width > 0 && img.height > 0 ? img.height / img.width : 0.72;
        const w = 320;
        const h = Math.round(Math.max(140, Math.min(420, w * aspect)));

        // Compress large iPad camera/library images so they stay within localStorage & 180KB Firestore sync limits
        let compactDataUrl = rawDataUrl;
        try {
          const maxDim = 1024;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const targetW = Math.max(1, Math.round((img.width || 640) * scale));
          const targetH = Math.max(1, Math.round((img.height || 480) * scale));
          if (rawDataUrl.length > 140_000 || scale < 1) {
            const offscreen = document.createElement('canvas');
            offscreen.width = targetW;
            offscreen.height = targetH;
            const ctx = offscreen.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, targetW, targetH);
              ctx.drawImage(img, 0, 0, targetW, targetH);
              const compressed = offscreen.toDataURL('image/jpeg', 0.8);
              if (compressed.length < compactDataUrl.length) {
                compactDataUrl = compressed;
              }
            }
          }
        } catch {
          // Fall back to original data URL if canvas compression is unavailable
        }

        insertObjectOnPage({
          kind: 'image',
          x: 240,
          y: 340,
          width: w,
          height: h,
          imageDataUrl: compactDataUrl,
          caption: file.name,
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleAttachmentFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    insertObjectOnPage({
      kind: 'attachment',
      x: 220,
      y: 780,
      width: 310,
      height: 62,
      fileName: file.name,
      fileSizeLabel: `${sizeKb} KB`,
    });
  };

  const handlePdfBackgroundFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportingPdf(true);
    setIntelligenceToast(
      t(`מייבא שקפי PDF מתוך "${file.name}"...`, `Importing PDF pages from "${file.name}"...`),
    );

    try {
      const cleanName = file.name.replace(/\.pdf$/i, '');
      const result = await renderPdfPagesAsBackgrounds(file, 20, (curr, total) => {
        setIntelligenceToast(
          t(
            `מעבד עמוד ${curr} מתוך ${total} ב-PDF...`,
            `Rendering PDF page ${curr} of ${total}...`,
          ),
        );
      });

      if (result.pages.length === 0) {
        throw new Error(t('לא נמצאו עמודים בקובץ ה-PDF.', 'No pages found in PDF file.'));
      }

      const importedPages: NotebookPage[] = result.pages.map((p, i) => ({
        ...createBlankNotebookPage(
          pages.length + i + 1,
          `${cleanName} · ${t(`עמוד ${p.pageNumber}`, `Page ${p.pageNumber}`)}`,
          { ...resolvedPaper, style: 'blank' },
        ),
        isBlankReady: false,
        pdfBackgroundDataUrl: p.dataUrl,
        pdfSourceTitle: cleanName,
        pdfPageNumber: p.pageNumber,
        pdfExtractedText: p.extractedText || undefined,
      }));

      const nextPages = [...pages, ...importedPages];
      const firstImportedIdx = pages.length;
      setPages(nextPages);
      setPageIndex(firstImportedIdx);
      onUpdateCoursePages(course.id, nextPages, firstImportedIdx);
      setActiveTool('pen');
      setIntelligenceToast(
        result.truncated
          ? t(
              `יובאו ${importedPages.length} העמודים הראשונים מתוך ${result.totalPdfPages} — אפשר לכתוב ולמרקר ישר על ה-PDF!`,
              `Imported the first ${importedPages.length} of ${result.totalPdfPages} pages — write & highlight directly on the PDF!`,
            )
          : t(
              `יובאו ${importedPages.length} עמודי PDF — אפשר לכתוב ולמרקר ישירות עליהם!`,
              `Imported ${importedPages.length} PDF page(s) — write & highlight directly on them!`,
            ),
      );
    } catch (err) {
      setIntelligenceToast(
        err instanceof Error
          ? err.message
          : t('שגיאה בייבוא קובץ ה-PDF.', 'Failed to import PDF file.'),
      );
    } finally {
      setIsImportingPdf(false);
    }
  };

  const handleClearCurrentPage = () => {
    recordPageVersion(currentPage, 'before-clear');
    pushPageUndoSnapshot(false);
    canvasHandleRef.current?.clear();
    setRecognizedInkText(null);
    setSelectedObjectId(null);
    setAutoEditObjectId(null);
    commitPageUpdate(
      (p) => ({
        ...p,
        bullets: [],
        formula: '',
        afterBullets: [],
        insertedNotes: [],
        objects: [],
        strokes: [],
        cleanedShapes: [],
        hasSimulation: false,
        isBlankReady: true,
      }),
      { skipAutoVersion: true },
    );
    setIntelligenceToast(
      t(
        'הדף נוקה ומוכן לכתיבה חדשה (גיבוי נשמר בהיסטוריית הגירסאות).',
        'Page cleared and ready for writing (a backup was saved in version history).',
      ),
    );
  };

  const handleDeleteCurrentPage = () => {
    if (pages.length <= 1) return;
    setConfirmDeletePageIdx(safeIndex);
  };

  useEffect(() => {
    if (!isRecordingVoice) return;
    const timer = window.setInterval(() => setAudioSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isRecordingVoice]);

  const toggleVoiceRecording = () => {
    if (isRecordingVoice) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setIsRecordingVoice(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    setIsRecordingVoice(true);
    setAudioSeconds(0);

    if (SpeechRec) {
      const rec = new SpeechRec() as {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = lang === 'en' ? 'en-US' : 'he-IL';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event) => {
        const latest = event.results[event.results.length - 1];
        if (!latest) return;
        const text = latest[0]?.transcript?.trim();
        if (text && latest.isFinal) {
          setLiveTranscript((prev) => (prev ? `${prev}\n• ${text}` : `• ${text}`));
          commitPageUpdate((p) => ({
            ...p,
            insertedNotes: [...p.insertedNotes, text],
            isBlankReady: false,
          }));
        }
      };
      rec.onerror = () => setIsRecordingVoice(false);
      rec.onend = () => setIsRecordingVoice(false);
      try {
        rec.start();
        recognitionRef.current = rec;
        setIntelligenceToast(
          t(
            'הכתבה קולית פעילה בעברית — כל משפט מתומלל ישירות לדף!',
            'Voice dictation active — every sentence is transcribed directly to the page!',
          ),
        );
      } catch {
        setIntelligenceToast(t('מצב הכתבה פעיל.', 'Dictation mode active.'));
      }
    } else {
      setIntelligenceToast(
        t(
          'הכתבה קולית אינה נתמכת בדפדפן זה; ניתן להוסיף הערה עם הכלי T.',
          'Voice dictation is not supported in this browser; you can add notes using the T tool.',
        ),
      );
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleSketchCleanup = () => {
    const persistedStrokes = canvasHandleRef.current?.getPersistedStrokes() ?? [];
    if (persistedStrokes.length === 0) {
      setIntelligenceToast(
        t(
          'ציירו קו, מלבן או עיגול כדי לנקות שרטוט.',
          'Draw a line, rectangle, or circle first to clean up sketches.',
        ),
      );
      return;
    }
    const rawStrokes = persistedStrokes.map((s) => s.points);
    const strokeColors = persistedStrokes.map((s) => s.color || penColor);
    const { cleaned, cleanedIndices } = detectAndCleanShapes(rawStrokes, penColor, strokeColors);
    if (cleaned.length === 0) {
      setIntelligenceToast(t('לא זוהו צורות גאומטריות לניקוי.', 'No geometric shapes detected to clean up.'));
      return;
    }
    canvasHandleRef.current?.removeStrokes(cleanedIndices);
    const removedSet = new Set(cleanedIndices);
    const remainingPersisted = persistedStrokes.filter((_, idx) => !removedSet.has(idx));
    commitPageUpdate((p) => ({
      ...p,
      cleanedShapes: [...p.cleanedShapes, ...(cleaned as CleanedShape[])],
      strokes: remainingPersisted,
    }));
    setIntelligenceToast(
      t(
        `נוקו ${cleaned.length} צורות גאומטריות מדויקות (צבעי הקווים נשמרו).`,
        `Cleaned ${cleaned.length} geometric shape(s) while preserving stroke colors.`,
      ),
    );
  };

  const handleReadHandwrittenInk = async () => {
    const rawStrokes = canvasHandleRef.current?.getStrokes() ?? [];
    if (rawStrokes.length === 0) {
      if (currentPage.formula) {
        const localCalc = solveMathLocally(currentPage.formula);
        if (localCalc.valid) {
          setCompanionCard({
            headline: t('חישוב מתמטי מקומי', 'Local Math Calculation'),
            formula: `${currentPage.formula} → ${localCalc.valueText}`,
            explanation: localCalc.explanation,
            suggestSimulation: currentPage.hasSimulation,
          });
          setAssistantOpen(true);
          return;
        }
        await askCompanion(
          t(
            `הסבר ונתח את התוכן הנוכחי בדף: ${currentPage.formula}`,
            `Explain and analyze the current page formula: ${currentPage.formula}`,
          ),
          'explain',
        );
        return;
      }
      setIntelligenceToast(
        t(
          'כתבו על הדף עם העט ולחצו שוב לקריאה חכמה.',
          'Write on the page with the pen and click again to read handwriting.',
        ),
      );
      return;
    }

    // Always run personalized Handwriting DNA full-page recognition FIRST (100% private & free)
    const dnaFullPage = recognizeFullPageWithDNA(
      rawStrokes,
      dnaStore,
      courseContextWords,
      dir,
    );
    const localRec =
      dnaFullPage.fullText.trim().length > 0
        ? {
            text: dnaFullPage.fullText,
            confidence: dnaFullPage.averageConfidence,
            mathResult: dnaFullPage.lines.find((l) => l.mathResult?.valid)?.mathResult || null,
          }
        : recognizeInkAndSolve(rawStrokes, dnaStore, courseContextWords, dir);

    const localRecognized = (localRec?.text || '').replace(/\s+/g, ' ').trim();

    if (
      effLocalConfig.routingMode === 'local-only' ||
      (localRecognized && (localRec.confidence >= 74 || Boolean(localRec.mathResult?.valid)))
    ) {
      if (localRecognized) {
        setRecognizedInkText(localRecognized);
        const localMath = localRec.mathResult?.valid ? localRec.mathResult : solveMathLocally(localRecognized);
        setCompanionCard({
          headline: t(`זיהוי מקומי ב-DNA שלך: "${localRecognized}"`, `Local DNA recognition: "${localRecognized}"`),
          formula: localMath.valid ? `${localRecognized} = ${localMath.valueText}` : localRecognized,
          explanation: localMath.valid
            ? localMath.explanation
            : t(
                'זוהה באופן פרטי ומקומי באמצעות פרופיל ה-DNA של כתב ידך ללא צורך בשליחת תמונה לענן.',
                'Recognized privately on your device using your Handwriting DNA profile without uploading a cloud image.',
              ),
          suggestSimulation: currentPage.hasSimulation,
        });
        setAssistantOpen(true);
        setIntelligenceToast(
          t(`זוהה מקומית מכתב ידך: "${localRecognized}" (${localRec.confidence}%)`, `Recognized locally from your handwriting: "${localRecognized}" (${localRec.confidence}%)`),
        );
      } else {
        setIntelligenceToast(
          t(
            'מצב מקומי בלבד: לא זוהה טקסט ברור ב-DNA המקומי.',
            'Local-only mode: no clear text recognized in local DNA.',
          ),
        );
      }
      return;
    }

    const canvasPng = canvasHandleRef.current?.exportImage();
    if (!canvasPng) return;

    const directCreds = resolveRoutedDirectProvider(userAiConfig, {
      actionType: 'ocr',
      hasImage: true,
    });
    if (!directCreds) {
      setModelPickerOpen(true);
      setIntelligenceToast(
        t(
          'כדי לקרוא כתב יד עם Vision AI, חברו מפתח Groq חינמי (Llama 4 Scout), Ollama מקומי או Claude בבורר המודלים.',
          'To read handwriting with Vision AI, connect a free Groq key (Llama 4 Scout), local Ollama, or Claude in Model Settings.',
        ),
      );
      return;
    }

    setIsReadingInk(true);
    setAssistantOpen(true);
    setErrorMsg(null);
    try {
      const localGuess = recognizeInkAndSolve(rawStrokes, dnaStore, courseContextWords, dir);
      const specimenImg = renderHandwritingDnaSpecimenSheet(dnaStore) || undefined;
      const dnaContextStr = buildHandwritingDnaPromptContext({
        dnaStore,
        pageStrokes: rawStrokes,
        circledLocalGuess: localGuess?.text || undefined,
        hasPdfBackground: Boolean(currentPage.pdfBackgroundDataUrl),
        hasSpecimenImage: Boolean(specimenImg),
        contextWords: courseContextWords,
        preferredDir: dir,
        lang,
      });

      const data = await runDirectReadInk({
        creds: directCreds,
        canvasImageBase64: canvasPng,
        courseTitle: course.title,
        pageTitle: currentPage.title,
        handwritingDnaContext: dnaContextStr,
        handwritingDnaSpecimenImage: specimenImg,
        lang,
      });

      const recognized = (data.transcribedText || '').replace(/\s+/g, ' ').trim();
      if (recognized) {
        setRecognizedInkText(recognized);
        const canPassiveLearn = recognized.length >= 2 && recognized.length <= 160;
        if (canPassiveLearn) {
          savePersonalMemory(
            recordHandwritingConfirmation(loadPersonalMemory(), {
              text: recognized,
              rawGuess: localGuess?.text || undefined,
              courseTitle: course.title,
            }),
          );
        }
        if (canPassiveLearn && onLearnFromNotebookInk) {
          const cleanStrokes = canvasHandleRef.current?.getCleanWritingStrokes() ?? rawStrokes;
          if (cleanStrokes.length >= 2 && cleanStrokes.length <= 45) {
            onLearnFromNotebookInk(recognized, cleanStrokes);
          }
        }
        const localMath = solveMathLocally(recognized);
        setCompanionCard({
          headline:
            data.headline ||
            t(`קראתי מהכתב שלך: "${recognized}"`, `Read from your handwriting: "${recognized}"`),
          formula: localMath.valid
            ? `${recognized} = ${localMath.valueText}`
            : data.formula || recognized,
          explanation: (localMath.valid ? localMath.explanation : data.explanation) || '',
          suggestSimulation: currentPage.hasSimulation,
        });
        setIntelligenceToast(
          canPassiveLearn && onLearnFromNotebookInk
            ? t(
                `זוהה מכתב ידך: "${recognized}" · נלמד ונשמר ב-DNA שלך ✦`,
                `Recognized from handwriting: "${recognized}" · learned & remembered in DNA ✦`,
              )
            : t(
                `זוהה מכתב ידך: "${recognized}"`,
                `Recognized from handwriting: "${recognized}"`,
              ),
        );
      } else {
        setIntelligenceToast(t('לא זוהה טקסט ברור על הדף.', 'No clear handwritten text detected on the page.'));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('שגיאה בקריאת כתב היד', 'Error reading handwriting'),
      );
    } finally {
      setIsReadingInk(false);
    }
  };

  const getCompiledPageNotes = () => {
    let effectiveInkText = recognizedInkText;
    if (!effectiveInkText && (currentPage.strokes?.length ?? 0) > 0) {
      const rawFromPage = (currentPage.strokes || [])
        .filter((s) => s.points?.length >= 2)
        .map((s) => s.points);
      if (rawFromPage.length > 0) {
        const autoDecoded = recognizeFullPageWithDNA(
          rawFromPage,
          dnaStore,
          courseContextWords,
          dir,
        );
        if (autoDecoded.fullText.trim()) {
          effectiveInkText = autoDecoded.fullText.trim();
        }
      }
    }
    return serializePageText(currentPage, effectiveInkText);
  };

  const authorizedSources: AgentSourceRef[] = useMemo(() => {
    const list: AgentSourceRef[] = [];
    const currentText = getCompiledPageNotes();

    const defaultSelected = (id: string, kind: AgentSourceRef['kind']) => {
      if (aiScope === 'selected' && id in sourceOverrides) {
        return sourceOverrides[id];
      }
      if (aiScope === 'page') return kind === 'current-page' || kind === 'transcript';
      if (aiScope === 'notebook') return kind === 'current-page' || kind === 'notebook-page' || kind === 'transcript';
      return true;
    };

    list.push({
      id: `page-${currentPage.id}`,
      kind: 'current-page',
      title: currentPage.title,
      locationLabel: t(`הדף הנוכחי · עמ׳ ${safeIndex + 1}`, `Current page · p.${safeIndex + 1}`),
      content: currentText || t('(דף ריק)', '(Blank page)'),
      selected: defaultSelected(`page-${currentPage.id}`, 'current-page'),
      pageIndex: safeIndex,
    });

    pages.forEach((p, idx) => {
      if (idx === safeIndex) return;
      const pTxt = serializePageText(p);
      const id = `page-${p.id}`;
      list.push({
        id,
        kind: 'notebook-page',
        title: p.title,
        locationLabel: t(`דף ${idx + 1} במחברת`, `Page ${idx + 1} in notebook`),
        content: pTxt || t('(דף ריק)', '(Blank page)'),
        selected: defaultSelected(id, 'notebook-page'),
        pageIndex: idx,
      });
    });

    (course.materials || []).forEach((mat) => {
      const id = `mat-${mat.id}`;
      list.push({
        id,
        kind: 'material',
        title: mat.title,
        locationLabel: mat.uploadedDateLabel
          ? t(`חומר קורס · ${mat.uploadedDateLabel}`, `Material · ${mat.uploadedDateLabel}`)
          : t('חומר קורס', 'Course Material'),
        content: mat.fullExtractedText || mat.summary,
        selected: defaultSelected(id, 'material'),
      });
    });

    if (course.slideBullets.length > 0) {
      const id = `slides-${course.id}`;
      list.push({
        id,
        kind: 'slides',
        title: course.slideTitle || t(`מצגת ${course.title}`, `${course.title} Slides`),
        locationLabel: t('מצגת הקורס', 'Course Slides'),
        content: course.slideBullets.join('\n'),
        selected: defaultSelected(id, 'slides'),
      });
    }

    if (liveTranscript.trim()) {
      const id = `transcript-${course.id}`;
      list.push({
        id,
        kind: 'transcript',
        title: t(
          `תמלול הרצאה (${course.audioDuration || 'פעיל'})`,
          `Lecture Transcript (${course.audioDuration || 'Live'})`,
        ),
        locationLabel: t('תמלול שיעור', 'Lecture Transcript'),
        content: liveTranscript,
        selected: defaultSelected(id, 'transcript'),
      });
    }

    return list;
  }, [aiScope, course, currentPage, liveTranscript, pages, recognizedInkText, safeIndex, sourceOverrides, t]);

  const handleToggleSource = (sourceId: string) => {
    setAiScope('selected');
    setSourceOverrides((prev) => {
      const next: Record<string, boolean> = { ...prev };
      authorizedSources.forEach((s) => {
        if (!(s.id in next)) next[s.id] = s.selected;
      });
      next[sourceId] = !next[sourceId];
      return next;
    });
  };

  const getScopedContextPayload = () => {
    const activeSources = authorizedSources.filter((s) => s.selected);
    const activePageNotes = activeSources
      .filter((s) => s.kind === 'current-page' || s.kind === 'notebook-page')
      .map((s) => `${s.title} (${s.locationLabel}):\n${s.content}`)
      .join('\n\n');
    const activeMaterials = activeSources
      .filter((s) => s.kind === 'material' || s.kind === 'slides')
      .map((s) => `${s.title}:\n${s.content}`)
      .join('\n\n');
    const activeTranscript = activeSources
      .filter((s) => s.kind === 'transcript')
      .map((s) => s.content)
      .join('\n');

    return {
      activeSources,
      pageNotes: activePageNotes || getCompiledPageNotes(),
      slideSummary: activeMaterials,
      transcriptSnippet: activeTranscript,
    };
  };

  const triggerInkCompleteMoment = (customMsg?: string) => {
    setRecentlyCompleted(true);
    if (completeTimerRef.current) window.clearTimeout(completeTimerRef.current);
    completeTimerRef.current = window.setTimeout(() => setRecentlyCompleted(false), 3200);
    triggerCelebration({
      message: customMsg || t('כל הכבוד!', 'Great job!'),
      screen: 'notebook',
    });
  };

  const sendToInkAgent = async (opts: {
    text: string;
    actionType?: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';
    lassoCropDataUrl?: string | null;
    attachment?: InkComposerAttachment | null;
  }) => {
    const actionType = opts.actionType || 'chat';
    setAssistantOpen(true);
    setAssistantMode('chat');
    setLauncherHidden(false);
    setLastRetryPayload(opts);

    const userMsg: AgentChatMessage = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: opts.text,
      attachmentName: opts.attachment?.name,
      lassoPreviewDataUrl: opts.lassoCropDataUrl || undefined,
      createdAt: Date.now(),
    };
    setAgentMessages((prev) => [...prev, userMsg]);

    if (actionType === 'chat' && !opts.lassoCropDataUrl && !opts.attachment) {
      const localMath = solveMathLocally(opts.text);
      if (localMath.valid) {
        const formulaStr = `${localMath.expression} = ${localMath.valueText}`;
        setCompanionCard({
          headline: t('חישוב מתמטי מהיר', 'Quick Math Calculation'),
          formula: formulaStr,
          explanation: localMath.explanation,
          suggestSimulation: currentPage.hasSimulation,
        });
        setAgentMessages((prev) => [
          ...prev,
          {
            id: `ink-${Date.now()}`,
            role: 'assistant',
            headline: t('חישוב מתמטי מהיר', 'Quick Math Calculation'),
            text: localMath.explanation,
            formula: formulaStr,
            insertSuggestion: {
              title: t('חישוב מתמטי', 'Math Calculation'),
              text: localMath.explanation,
              formula: formulaStr,
            },
            createdAt: Date.now(),
          },
        ]);
        triggerInkCompleteMoment();
        return;
      }

      const interpretedGoal = interpretAutopilotGoal(opts.text, [course], course.id, lang);
      if (interpretedGoal?.isAutopilotGoal) {
        const plan = buildAutopilotPlan(interpretedGoal, lang);
        const autopilotCtx = {
          courses: [course],
          activeCourseId: course.id,
          activePage: currentPage,
          dnaStore,
          studyMastery,
          personalMemory: loadPersonalMemory(),
          proactiveStore: loadProactiveStore(),
          lang,
          authorizedCourseIds: [course.id],
          vaultUnlocked: true,
          allowExternalCloud: false,
        };
        const executedRun = executeAutopilotWorkflow(plan, autopilotCtx);
        saveAutopilotStore(upsertAutopilotRun(loadAutopilotStore(), executedRun));

        const pendingInsert = executedRun.pendingApprovals.find(
          (a) => a.status === 'pending' && a.insertSuggestion,
        )?.insertSuggestion;
        const introLine =
          lang === 'en'
            ? `I planned and verified ${executedRun.steps.filter((s) => s.status === 'verified' || s.status === 'completed').length} steps for "${course.title}". Review the summary below and approve if you want me to insert it in your handwriting.`
            : `תכננתי ואימתתי ${executedRun.steps.filter((s) => s.status === 'verified' || s.status === 'completed').length} שלבים עבור "${course.title}". אפשר לעבור על הסיכום למטה ולאשר הוספה למחברת בכתב היד האישי שלך.`;

        setAgentMessages((prev) => [
          ...prev,
          {
            id: `ink-autopilot-${Date.now()}`,
            role: 'assistant',
            headline: executedRun.summaryHeadline,
            text: introLine,
            formula: pendingInsert?.formula,
            insertSuggestion: pendingInsert,
            autopilotRun: executedRun,
            createdAt: Date.now(),
          },
        ]);
        triggerInkCompleteMoment();
        return;
      }
    }

    setIsLoadingAi(true);
    setErrorMsg(null);
    const scoped = getScopedContextPayload();
    const lectureTitle = `${activeNb?.title || t('הרצאות', 'Lectures')} / ${activeTopic?.title || currentPage.title}`;
    // Always update Personal AI Memory (pinned facts, studied topics, style signals) across Local, Hybrid, and Cloud modes
    const recordedMem = recordPersonalMemoryTurn(loadPersonalMemory(), {
      message: opts.text,
      courseTitle: course.title,
      topic: lectureTitle,
    });
    savePersonalMemory(recordedMem.nextStore);
    const personalCtx = buildPersonalAgentContextString(effAgentProfile, studyMastery);
    const masterySummary = [
      courseWeakConcepts.length > 0
        ? t(
            `שליטה בקורס ${courseMasteryStats.masteryScore}%, נושאים לחיזוק: ${courseWeakConcepts
              .slice(0, 3)
              .map((w) => w.concept)
              .join(', ')}`,
            `Course mastery ${courseMasteryStats.masteryScore}%, weak concepts: ${courseWeakConcepts
              .slice(0, 3)
              .map((w) => w.concept)
              .join(', ')}`,
          )
        : t(
            `שליטה בקורס ${courseMasteryStats.masteryScore}%`,
            `Course mastery ${courseMasteryStats.masteryScore}%`,
          ),
      personalCtx,
    ]
      .filter(Boolean)
      .join(' · ');

    const historyForApi = agentMessages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const mappedScopeForDirect: 'page' | 'notebook' | 'materials' =
      aiScope === 'selected' ? 'page' : aiScope;

    // Build live Handwriting DNA + Spatial Ink Map context so Ink knows WHERE & HOW the user writes.
    // Attach full page handwriting image ONLY when the request actually involves handwriting/diagrams/checking,
    // so text & math proof questions keep routing to deep reasoning models with full failover.
    const pageRawStrokes = canvasHandleRef.current?.getStrokes() ?? [];
    const hasPageInkStrokes = pageRawStrokes.length > 0;
    const attachFullPageInk = shouldAttachPageImage({
      message: opts.text,
      actionType,
      hasPageInkStrokes,
      hasLasso: Boolean(opts.lassoCropDataUrl),
      hasAttachmentImage: Boolean(opts.attachment?.imageBase64),
      hasSparseTypedNotes: scoped.pageNotes.trim().length < 40,
    });
    const autoPageInkImage = attachFullPageInk
      ? canvasHandleRef.current?.exportImage() || undefined
      : undefined;
    const shouldAttachSpecimen = Boolean(opts.lassoCropDataUrl || autoPageInkImage);
    const dnaSpecimenImage = shouldAttachSpecimen
      ? renderHandwritingDnaSpecimenSheet(dnaStore) || undefined
      : undefined;
    const handwritingDnaContext = buildHandwritingDnaPromptContext({
      dnaStore,
      pageStrokes: pageRawStrokes,
      hasPdfBackground: Boolean(currentPage.pdfBackgroundDataUrl),
      hasSpecimenImage: Boolean(dnaSpecimenImage),
      contextWords: courseContextWords,
      preferredDir: dir,
      lang,
    });

    activeInkAbortRef.current?.abort();
    const requestAbortController = new AbortController();
    activeInkAbortRef.current = requestAbortController;

    let cloudFallbackNotice: string | undefined;

    try {
      // 1. Direct Browser-to-Provider BYOK (Groq / OpenRouter / Ollama / Claude / OpenAI — ZERO Ketav-Li server traffic)
      // Respect Local-Only privacy mode: block external cloud BYOK, allow local Ollama only.
      const isFirebaseHybridActive =
        userAiConfig.activeProvider === 'firebase-hybrid' && typeof window !== 'undefined';
      const canUseDirectProvider =
        isFirebaseHybridActive ||
        (isDirectProvider(userAiConfig.activeProvider) &&
          (effLocalConfig.routingMode !== 'local-only' || userAiConfig.activeProvider === 'ollama'));

      if (canUseDirectProvider) {
        const hasAnyImage = Boolean(
          opts.lassoCropDataUrl ||
            autoPageInkImage ||
            opts.attachment?.imageBase64,
        );
        const routedChain = buildRoutedDirectProviderChain(userAiConfig, {
          actionType,
          hasImage: hasAnyImage,
          message: opts.text,
          pageContext: scoped.pageNotes.slice(0, 600),
        });
        const routedCreds = routedChain[0] ?? null;
        if (!routedCreds) {
          setModelPickerOpen(true);
          throw new Error(
            t(
              'הזינו מפתח API אישי (או חברו Ollama מקומי) עבור המודל הנבחר — נשמר בדפדפן שלך בלבד.',
              'Enter your personal API key (or connect local Ollama) for the selected model — stored strictly in your browser.',
            ),
          );
        }
        setStreamingPreviewText(null);
        try {
          const directRes = await runDirectProviderInkChat({
            provider: routedCreds.provider,
            apiKey: routedCreds.apiKey,
            model: routedCreds.model,
            baseUrl: routedCreds.baseUrl,
            routedReason: routedCreds.routedReason,
            fallbackChain: routedChain.slice(1),
            signal: requestAbortController.signal,
            routingMode: effLocalConfig.routingMode,
            onStreamPreview: (partialText) => {
              setStreamingPreviewText(partialText);
            },
            lang,
            message: opts.text,
            actionType,
            aiScope: mappedScopeForDirect,
            courseTitle: course.title,
            lectureTitle,
            pageNotes: scoped.pageNotes,
            slideSummary: scoped.slideSummary,
            transcriptSnippet: scoped.transcriptSnippet,
            authorizedSources: scoped.activeSources.map((s) => ({
              id: s.id,
              kind: s.kind,
              title: s.title,
              locationLabel: s.locationLabel,
              content: s.content,
            })),
            chatHistory: historyForApi,
            lassoImageBase64: opts.lassoCropDataUrl || undefined,
            pageHandwritingImageBase64: autoPageInkImage,
            attachmentImageBase64: opts.attachment?.imageBase64 || undefined,
            attachmentText: opts.attachment?.textContent || undefined,
            studyMasterySummary: masterySummary,
            handwritingDnaContext,
            handwritingDnaSpecimenImage: dnaSpecimenImage,
          });

          // Close the loop: remember any handwritten note Ink just read & strengthen Handwriting DNA
          if (directRes.recognizedHandwriting && directRes.recognizedHandwriting.length >= 2) {
            const cleanRead = directRes.recognizedHandwriting.slice(0, 160);
            setRecognizedInkText(cleanRead);
            savePersonalMemory(
              recordHandwritingConfirmation(loadPersonalMemory(), {
                text: cleanRead,
                courseTitle: course.title,
              }),
            );
            if (hasPageInkStrokes && pageRawStrokes.length <= 45 && onLearnFromNotebookInk) {
              onLearnFromNotebookInk(cleanRead, pageRawStrokes);
            }
          }

          setLastUsedEngineLabel(directRes.engineLabel);
          const insertSug: AgentInsertSuggestion = directRes.insertSuggestion?.text
            ? directRes.insertSuggestion
            : {
                title: directRes.headline || lectureTitle,
                text: directRes.explanation,
                formula: directRes.formula || undefined,
              };

          setCompanionCard({
            headline: directRes.headline || t('תשובת Ink', 'Ink Response'),
            formula: directRes.formula || currentPage.formula,
            explanation: directRes.explanation,
            keyTakeaway: directRes.keyTakeaway || '',
            followUpPrompts: directRes.followUpPrompts,
            suggestSimulation: Boolean(directRes.suggestSimulation),
          });

          setAgentMessages((prev) => [
            ...prev,
            {
              id: `ink-${Date.now()}`,
              role: 'assistant',
              headline: directRes.headline || t('תשובת Ink', 'Ink Response'),
              text: directRes.explanation,
              formula: directRes.formula || undefined,
              keyTakeaway: directRes.keyTakeaway || undefined,
              citations: directRes.citations,
              missingSourceNotice: directRes.missingSourceNotice || undefined,
              followUpPrompts: directRes.followUpPrompts,
              suggestSimulation: Boolean(directRes.suggestSimulation),
              insertSuggestion: insertSug,
              createdAt: Date.now(),
            },
          ]);

          if (actionType === 'visualize' || directRes.suggestSimulation) {
            commitPageUpdate((p) => ({ ...p, hasSimulation: true }));
          }
          triggerInkCompleteMoment();
          return;
        } catch (directErr) {
          if (isUserAbortedError(directErr) || effLocalConfig.routingMode === 'cloud-only') {
            throw directErr;
          }
          const errDetail = directErr instanceof Error ? directErr.message : String(directErr);
          cloudFallbackNotice = t(
            `ספק ה-AI הישיר לא היה זמין (${errDetail}) — עברתי אוטומטית למנוע המקומי.`,
            `Direct AI provider unavailable (${errDetail}) — switched automatically to Local AI.`,
          );
        }
      }

      // 2. Smart Tier-0 Free Local Check (instant $0 deterministic STEM / skeptical-gate / strict local-only)
      const explicitLocalSelected = userAiConfig.activeProvider === 'local';
      const hasMultimodalMedia = Boolean(opts.lassoCropDataUrl || opts.attachment?.imageBase64);
      const isMemoryOrDeterministicFreeQuery =
        !hasMultimodalMedia &&
        (verifyAndSolveMathEngine(opts.text).valid ||
          /^(?:תזכור|זכור|תזכרי|חשוב שתדע|שים לב|remember|keep in mind|note\s+that)/i.test(
            opts.text.trim(),
          ));

      // 3. Centralized Server Gemini (Smart Daily Quota + Global Budget Cap + Scoped Cache)
      // Runs automatically when ENABLE_SERVER_GEMINI="true" and query isn't already solved free in Tier 0
      if (
        effLocalConfig.routingMode !== 'local-only' &&
        !isMemoryOrDeterministicFreeQuery
      ) {
        const serverQuota = await fetchServerAiQuotaStatus();
        if (serverQuota.serverEnabled && serverQuota.hasApiKey) {
          if (serverQuota.globalCapReached || serverQuota.remaining <= 0) {
            cloudFallbackNotice = serverQuota.globalCapReached
              ? t(
                  'תקרת ה-AI המשותפת להיום התמלאה — עברתי אוטומטית למנוע המקומי. ניתן להמשיך בחינם או לחבר מפתח Groq/OpenRouter אישי.',
                  'Daily shared cloud AI budget reached — switched automatically to Local AI. Continue free locally or connect a personal Groq/OpenRouter key.',
                )
              : serverQuota.tier === 'guest'
                ? t(
                    `ניצלת את מכסת האורח היומית (${serverQuota.limit} בקשות) — עברתי למנוע המקומי. התחבר עם חשבון מאומת למכסה יומית מוגדלת או חבר מפתח אישי.`,
                    `Guest daily AI quota reached (${serverQuota.limit}/day) — switched to Local AI. Sign in with a verified account for higher daily quota or add a personal key.`,
                  )
                : t(
                    `ניצלת את מכסת ה-AI היומית החינמית (${serverQuota.limit} בקשות) — עברתי אוטומטית למנוע המקומי. ניתן להמשיך מקומית או לחבר מפתח אישי (BYOK).`,
                    `You reached your daily free cloud AI quota (${serverQuota.limit}/day) — switched automatically to Local AI. Continue offline or connect a personal BYOK key.`,
                  );
          } else {
            try {
              const serverRes = await runServerNotebookChat({
                lang,
                message: opts.text,
                actionType,
                aiScope: mappedScopeForDirect,
                courseTitle: course.title,
                lectureTitle,
                pageNotes: scoped.pageNotes,
                slideSummary: scoped.slideSummary,
                transcriptSnippet: scoped.transcriptSnippet,
                authorizedSources: scoped.activeSources.map((s) => ({
                  id: s.id,
                  kind: s.kind,
                  title: s.title,
                  locationLabel: s.locationLabel,
                  content: s.content,
                })),
                chatHistory: historyForApi,
                lassoImageBase64: opts.lassoCropDataUrl || autoPageInkImage || undefined,
                attachmentImageBase64: opts.attachment?.imageBase64 || undefined,
                attachmentText: opts.attachment?.textContent || undefined,
                studyMasterySummary: masterySummary,
                handwritingDnaContext,
                handwritingDnaSpecimenImage: dnaSpecimenImage,
              });

              if (serverRes.recognizedHandwriting && serverRes.recognizedHandwriting.length >= 2) {
                const cleanRead = serverRes.recognizedHandwriting.slice(0, 160);
                setRecognizedInkText(cleanRead);
                savePersonalMemory(
                  recordHandwritingConfirmation(loadPersonalMemory(), {
                    text: cleanRead,
                    courseTitle: course.title,
                  }),
                );
                if (hasPageInkStrokes && pageRawStrokes.length <= 45 && onLearnFromNotebookInk) {
                  onLearnFromNotebookInk(cleanRead, pageRawStrokes);
                }
              }

              setLastUsedEngineLabel(serverRes.engineLabel);
              const insertSug: AgentInsertSuggestion = serverRes.insertSuggestion?.text
                ? serverRes.insertSuggestion
                : {
                    title: serverRes.headline || lectureTitle,
                    text: serverRes.explanation,
                    formula: serverRes.formula || undefined,
                  };

              setCompanionCard({
                headline: serverRes.headline || t('תשובת Ink', 'Ink Response'),
                formula: serverRes.formula || currentPage.formula,
                explanation: serverRes.explanation,
                keyTakeaway: serverRes.keyTakeaway || '',
                followUpPrompts: serverRes.followUpPrompts,
                suggestSimulation: Boolean(serverRes.suggestSimulation),
              });

              setAgentMessages((prev) => [
                ...prev,
                {
                  id: `ink-${Date.now()}`,
                  role: 'assistant',
                  headline: serverRes.headline || t('תשובת Ink', 'Ink Response'),
                  text: serverRes.explanation,
                  formula: serverRes.formula || undefined,
                  keyTakeaway: serverRes.keyTakeaway || undefined,
                  citations: serverRes.citations,
                  missingSourceNotice: serverRes.missingSourceNotice || undefined,
                  followUpPrompts: serverRes.followUpPrompts,
                  suggestSimulation: Boolean(serverRes.suggestSimulation),
                  insertSuggestion: insertSug,
                  createdAt: Date.now(),
                },
              ]);

              if (actionType === 'visualize' || serverRes.suggestSimulation) {
                commitPageUpdate((p) => ({ ...p, hasSimulation: true }));
              }
              triggerInkCompleteMoment();
              return;
            } catch (serverErr) {
              if (isQuotaOrServerFallbackError(serverErr)) {
                cloudFallbackNotice =
                  serverErr instanceof Error && serverErr.message
                    ? serverErr.message
                    : t(
                        'שירות ה-AI בענן אינו זמין כרגע — עברתי אוטומטית למנוע המקומי.',
                        'Cloud AI is currently unavailable — switched automatically to Local AI.',
                      );
              } else {
                throw serverErr;
              }
            }
          }
        }
      }

      // 4. Local Offline AI (Tier-0 instant solve, local-only privacy mode, or seamless fallback)
      // Once we reach Step 4 (neither BYOK nor Server Gemini handled the request), force
      // routingMode: 'local-only' so the built-in local companion always responds instead of returning null.
      const canTryLocal =
        explicitLocalSelected ||
        Boolean(cloudFallbackNotice) ||
        effLocalConfig.routingMode === 'local-only' ||
        (effLocalConfig.routingMode !== 'cloud-only' && !hasMultimodalMedia);

      if (canTryLocal) {
        const localRes = await runLocalCompanionChat({
          config: { ...effLocalConfig, routingMode: 'local-only' },
          agentProfile: effAgentProfile,
          studyMastery,
          message: opts.text,
          courseTitle: course.title,
          lectureTitle,
          pageNotes: scoped.pageNotes,
          handwritingDnaContext,
          skipMemoryRecord: true,
        });
        if (localRes) {
          setLastUsedEngineLabel(
            cloudFallbackNotice
              ? t('גיבוי מקומי חכם (חינם)', 'Smart Local Fallback (Free)')
              : localRes.engineLabel,
          );
          setCompanionCard({
            headline: localRes.headline,
            formula: localRes.formula || currentPage.formula,
            explanation: localRes.explanation,
            keyTakeaway: localRes.keyTakeaway,
            followUpPrompts: localRes.followUpPrompts,
            suggestSimulation: localRes.suggestSimulation,
          });
          setAgentMessages((prev) => [
            ...prev,
            {
              id: `ink-${Date.now()}`,
              role: 'assistant',
              headline: localRes.headline,
              text: localRes.explanation,
              formula: localRes.formula || undefined,
              keyTakeaway: localRes.keyTakeaway,
              missingSourceNotice: cloudFallbackNotice,
              followUpPrompts: localRes.followUpPrompts,
              suggestSimulation: localRes.suggestSimulation,
              insertSuggestion: {
                title: localRes.headline,
                text: localRes.explanation,
                formula: localRes.formula,
              },
              createdAt: Date.now(),
            },
          ]);
          if (actionType === 'visualize' || localRes.suggestSimulation) {
            commitPageUpdate((p) => ({ ...p, hasSimulation: true }));
          }
          triggerInkCompleteMoment();
          return;
        }
        if (explicitLocalSelected || effLocalConfig.routingMode === 'local-only') {
          throw new Error(
            cloudFallbackNotice ||
              t(
                'חברו מפתח Groq חינמי (ללא כרטיס אשראי), OpenRouter חינמי, או Claude בבורר המודלים למטה כדי ש-Ink יענה בחוכמה מלאה (0 ₪ עלות שרת).',
                'Connect a free Groq key (no card needed), OpenRouter free model, or Claude in the model picker below for full Ink intelligence (zero server cost).',
              ),
          );
        }
      }

      // Zero-server-cost fallback: guide user straight to connect their free Groq / OpenRouter / Claude key
      setModelPickerOpen(true);
      throw new Error(
        cloudFallbackNotice ||
          t(
            'כדי להפעיל את Ink בחינם או עם ה-Claude שלך (0 ₪ עלות שרת), בחרו Groq חינמי / OpenRouter / Claude בחלון שנפתח.',
            'To run Ink for free or with your own Claude (zero server cost), pick Free Groq / OpenRouter / Claude in the picker.',
          ),
      );
    } catch (err) {
      if (!isUserAbortedError(err)) {
        setErrorMsg(err instanceof Error ? err.message : t('שגיאה בתקשורת עם Ink', 'Error communicating with Ink'));
      }
    } finally {
      if (activeInkAbortRef.current === requestAbortController) {
        activeInkAbortRef.current = null;
      }
      setIsLoadingAi(false);
      setStreamingPreviewText(null);
    }
  };
  sendToInkAgentRef.current = sendToInkAgent;

  const askCompanion = (
    message: string,
    actionType: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize' = 'chat',
  ) => sendToInkAgent({ text: message, actionType });

  const handleToggleInkVoiceQuestion = () => {
    if (isAskingInkVoice) {
      inkVoiceRecRef.current?.stop();
      inkVoiceRecRef.current = null;
      setIsAskingInkVoice(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setIntelligenceToast(
        t(
          'הקלטה קולית אינה נתמכת בדפדפן זה — הקלידו את השאלה ל-Ink.',
          'Voice input is not supported in this browser — type your question to Ink.',
        ),
      );
      return;
    }

    setIsAskingInkVoice(true);
    const rec = new SpeechRec() as {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = lang === 'en' ? 'en-US' : 'he-IL';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const latest = event.results[event.results.length - 1];
      const spoken = latest?.[0]?.transcript?.trim();
      setIsAskingInkVoice(false);
      if (spoken) {
        void sendToInkAgent({ text: spoken, actionType: 'chat' });
      }
    };
    rec.onerror = () => setIsAskingInkVoice(false);
    rec.onend = () => setIsAskingInkVoice(false);
    try {
      rec.start();
      inkVoiceRecRef.current = rec;
    } catch {
      setIsAskingInkVoice(false);
    }
  };

  const extractPageContentInBox = (
    bbox: { x: number; y: number; width: number; height: number },
    capturedStrokes: RawStroke[] = [],
  ): { detectedText: string; contentKind: InkGestureContentKind; hasContent: boolean } => {
    const snippets: string[] = [];
    const seen = new Set<string>();
    const addSnippet = (txt?: string) => {
      const clean = (txt || '').replace(/\s+/g, ' ').trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      snippets.push(clean);
    };

    const overlayEl = a4OverlayRootRef.current;
    const sheetEl = overlayEl?.closest('.a4-print-sheet') || overlayEl?.parentElement;
    if (overlayEl && sheetEl) {
      const hostRect = overlayEl.getBoundingClientRect();
      const localW = overlayEl.clientWidth || 818;
      const localH = overlayEl.clientHeight || 1157;
      const scaleX = hostRect.width > 0 ? localW / hostRect.width : 1;
      const scaleY = hostRect.height > 0 ? localH / hostRect.height : 1;

      const nodes = sheetEl.querySelectorAll('[data-ink-content]');
      nodes.forEach((node) => {
        const r = node.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const nx = (r.left - hostRect.left) * scaleX;
        const ny = (r.top - hostRect.top) * scaleY;
        const nw = r.width * scaleX;
        const nh = r.height * scaleY;
        const overlapX = Math.max(0, Math.min(bbox.x + bbox.width, nx + nw) - Math.max(bbox.x, nx));
        const overlapY = Math.max(0, Math.min(bbox.y + bbox.height, ny + nh) - Math.max(bbox.y, ny));
        if (overlapX >= 14 && overlapY >= 10) {
          addSnippet(node.getAttribute('data-ink-content') || node.textContent || '');
        }
      });
    }

    (currentPage.objects || []).forEach((obj) => {
      const overlapX = Math.max(
        0,
        Math.min(bbox.x + bbox.width, obj.x + obj.width) - Math.max(bbox.x, obj.x),
      );
      const overlapY = Math.max(
        0,
        Math.min(bbox.y + bbox.height, obj.y + obj.height) - Math.max(bbox.y, obj.y),
      );
      if (overlapX >= 16 && overlapY >= 12) {
        addSnippet(obj.formula || obj.text || obj.chartTitle || obj.caption || obj.fileName);
      }
    });

    if (capturedStrokes.length > 0) {
      const localRec = recognizeInkAndSolve(capturedStrokes, dnaStore, courseContextWords, dir);
      if (localRec.text && localRec.confidence >= 38) {
        addSnippet(localRec.text);
      }
    }

    if (snippets.length === 0 && currentPage.pdfExtractedText) {
      addSnippet(currentPage.pdfExtractedText.slice(0, 340));
    }

    const detectedText = snippets.join(' · ').slice(0, 420);
    const hasMathSymbol =
      /[=+\-*/^×÷√∑∫∇θππαβγλ∆∂]|sin|cos|tan|log|lim|\b\d+\s*[xyz]\b/i.test(detectedText) ||
      solveMathLocally(detectedText).valid;
    const strippedProse = detectedText
      .replace(/sin|cos|tan|log|lim|sqrt/gi, '')
      .replace(/[^A-Za-z\u0590-\u05FF]/g, '');
    const hasWords = strippedProse.length >= 6;
    const contentKind: InkGestureContentKind =
      hasMathSymbol && hasWords ? 'mixed' : hasMathSymbol ? 'math' : 'text';

    const hasContent =
      snippets.length > 0 ||
      Boolean(currentPage.pdfBackgroundDataUrl) ||
      capturedStrokes.length > 0 ||
      (currentPage.cleanedShapes || []).some((sh) => {
        if (sh.kind === 'circle') {
          return (
            sh.cx >= bbox.x &&
            sh.cx <= bbox.x + bbox.width &&
            sh.cy >= bbox.y &&
            sh.cy <= bbox.y + bbox.height
          );
        }
        const mx = (sh.x1 + sh.x2) / 2;
        const my = (sh.y1 + sh.y2) / 2;
        return mx >= bbox.x && mx <= bbox.x + bbox.width && my >= bbox.y && my <= bbox.y + bbox.height;
      });

    return { detectedText, contentKind, hasContent };
  };

  const classifyGestureContentKind = (text: string): InkGestureContentKind => {
    const hasMathSymbol =
      /[=+\-*/^×÷√∑∫∇θππαβγλ∆∂]|sin|cos|tan|log|lim|\b\d+\s*[xyz]\b/i.test(text) ||
      solveMathLocally(text).valid;
    const strippedProse = text
      .replace(/sin|cos|tan|log|lim|sqrt/gi, '')
      .replace(/[^A-Za-z\u0590-\u05FF]/g, '');
    const hasWords = strippedProse.length >= 6;
    return hasMathSymbol && hasWords ? 'mixed' : hasMathSymbol ? 'math' : 'text';
  };

  const buildCompositeSelectionCrop = async (
    bbox: { x: number; y: number; width: number; height: number },
    pdfBgDataUrl: string | undefined,
    strokeCropDataUrl: string | null,
  ): Promise<string | null> => {
    if (!pdfBgDataUrl) return strokeCropDataUrl;
    if (typeof document === 'undefined') return strokeCropDataUrl;

    const loadImg = (src: string): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    try {
      const pdfImg = await loadImg(pdfBgDataUrl);
      if (!pdfImg || pdfImg.width === 0 || pdfImg.height === 0) return strokeCropDataUrl;

      const pad = 12;
      const sheetW = 818;
      const sheetH = 1157;
      const cropX = Math.max(0, bbox.x - pad);
      const cropY = Math.max(0, bbox.y - pad);
      const cropW = Math.max(40, Math.min(sheetW - cropX, bbox.width + pad * 2));
      const cropH = Math.max(40, Math.min(sheetH - cropY, bbox.height + pad * 2));

      const scaleFactor = Math.min(2, 900 / Math.max(cropW, cropH));
      const outW = Math.max(64, Math.round(cropW * scaleFactor));
      const outH = Math.max(64, Math.round(cropH * scaleFactor));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return strokeCropDataUrl;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);

      // Mirror RealisticNotebookSheet's object-contain placement of the PDF image inside 818x1157
      const fitScale = Math.min(sheetW / pdfImg.width, sheetH / pdfImg.height);
      const drawW = pdfImg.width * fitScale;
      const drawH = pdfImg.height * fitScale;
      const offsetX = (sheetW - drawW) / 2;
      const offsetY = (sheetH - drawH) / 2;

      const sx = (cropX - offsetX) / fitScale;
      const sy = (cropY - offsetY) / fitScale;
      const sw = cropW / fitScale;
      const sh = cropH / fitScale;

      ctx.drawImage(pdfImg, sx, sy, sw, sh, 0, 0, outW, outH);

      if (strokeCropDataUrl) {
        const strokeImg = await loadImg(strokeCropDataUrl);
        if (strokeImg) {
          ctx.drawImage(strokeImg, 0, 0, outW, outH);
        }
      }

      return canvas.toDataURL('image/jpeg', 0.86);
    } catch {
      return strokeCropDataUrl;
    }
  };

  const openInkGestureFromSelection = (sel: LassoSelectionResult | null) => {
    setLassoSelection(sel);
    if (!sel) {
      compositeCropPromiseRef.current = null;
      setInkGestureSession(null);
      return;
    }

    setLiveInkInsight(null);
    const capturedStrokes = sel.strokes || [];
    const { detectedText, contentKind } = extractPageContentInBox(sel.bbox, capturedStrokes);
    const rawTargetY = sel.bbox.y + sel.bbox.height + 6;
    const snappedY = Math.min(
      1157 - lineStepPx * 4,
      Math.max(lineStepPx, Math.ceil(rawTargetY / lineStepPx) * lineStepPx),
    );
    const draftW = Math.max(380, Math.min(680, Math.round(sel.bbox.width + 170)));
    const minMarginX = isRtl ? 40 : 68;
    const maxRightMargin = isRtl ? 68 : 40;
    const preferredX = isRtl ? sel.bbox.x + sel.bbox.width - draftW : sel.bbox.x;
    const draftX = Math.max(minMarginX, Math.min(818 - draftW - maxRightMargin, Math.round(preferredX)));

    const sessionId = `ig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const isPdfRegion = Boolean(currentPage.pdfBackgroundDataUrl);

    setInkGestureSession({
      id: sessionId,
      phase: 'menu',
      sourceTool: sel.sourceTool || 'lasso',
      bbox: sel.bbox,
      cropDataUrl: sel.cropDataUrl,
      detectedText,
      contentKind,
      targetAnchor: { x: draftX, y: snappedY, width: draftW },
      capturedStrokes,
      selectedStrokeIndices: sel.strokeIndices,
      isPdfRegion,
    });

    if (isPdfRegion && currentPage.pdfBackgroundDataUrl) {
      const promise = buildCompositeSelectionCrop(
        sel.bbox,
        currentPage.pdfBackgroundDataUrl,
        sel.cropDataUrl,
      );
      compositeCropPromiseRef.current = { sessionId, promise };
      void promise.then((compositeUrl) => {
        if (!compositeUrl) return;
        setInkGestureSession((prev) =>
          prev && prev.id === sessionId ? { ...prev, cropDataUrl: compositeUrl } : prev,
        );
      });
    } else {
      compositeCropPromiseRef.current = null;
    }
  };

  const handleUpdateInkGestureDetectedText = (nextText: string) => {
    const trimmed = nextText.trim();
    const cur = inkGestureSession;
    if (!cur) return;
    const prevGuess = cur.detectedText;
    const nextKind = trimmed ? classifyGestureContentKind(trimmed) : cur.contentKind;
    setInkGestureSession((prev) =>
      prev && prev.id === cur.id
        ? { ...prev, detectedText: trimmed, contentKind: nextKind }
        : prev,
    );
    if (trimmed) {
      savePersonalMemory(
        recordHandwritingConfirmation(loadPersonalMemory(), {
          text: trimmed,
          rawGuess: prevGuess || undefined,
          courseTitle: course.title,
        }),
      );
      if (cur.capturedStrokes && cur.capturedStrokes.length > 0 && onLearnFromNotebookInk) {
        onLearnFromNotebookInk(trimmed, cur.capturedStrokes);
      }
      commitPageUpdate((p) => ({
        ...p,
        recognizedInkText: mergeRecognizedInkText(p.recognizedInkText, trimmed),
      }));
      setIntelligenceToast(
        t(
          'התיקון נשמר בזיכרון ולימד אוטומטית את ה־DNA של כתב היד שלך ✦',
          'Correction remembered and automatically trained your Handwriting DNA ✦',
        ),
      );
    }
  };

  const runInkGestureAction = async (
    actionKind: InkGestureActionKind,
    customPrompt?: string,
  ) => {
    const activeSession = inkGestureSession;
    if (!activeSession) return;
    lastGestureActionRef.current = { action: actionKind, customPrompt };

    const actionLabels: Record<InkGestureActionKind, string> = {
      solve: t('פתרון שלב־אחר־שלב', 'Step-by-Step Solution'),
      check: t('בדיקת פתרון', 'Solution Check'),
      explain: t('הסבר ממוקד', 'Focused Explanation'),
      example: t('דוגמה מספרית', 'Numeric Example'),
      summarize: t('סיכום בנקודות', 'Bullet Summary'),
      visualize: t('תרשים והסבר', 'Diagram & Explanation'),
      refine: t('ניסוח מדויק', 'Refined Note'),
      custom: customPrompt?.trim() || t('תשובת Ink', 'Ink Response'),
    };
    const actionLabel = actionLabels[actionKind];

    setInkGestureSession((prev) =>
      prev ? { ...prev, phase: 'thinking', errorMsg: undefined } : prev,
    );

    const detectedContext = activeSession.detectedText
      ? t(
          `תוכן שסומן בדף: "${activeSession.detectedText}".`,
          `Circled content on page: "${activeSession.detectedText}".`,
        )
      : '';

    const taskInstructionMap: Record<InkGestureActionKind, string> = {
      solve: t(
        'פתור את הנוסחה או התרגיל שסומן בהקפה צעד אחר שלב בצורה קצרה, ברורה ומוכנה לכתיבה ישירה על שורות המחברת.',
        'Solve the circled formula or exercise step-by-step concisely so it fits directly on notebook lines.',
      ),
      check: t(
        'בדוק האם מה שסומן בהקפה נכון מתמטית ומדעית, ציין אם יש טעות או אישור קצר וכתוב את השורה המתוקנת.',
        'Check whether the circled work is mathematically and scientifically right; note any mistake or confirm and show the clean corrected line.',
      ),
      explain: t(
        'הסבר ב-2 עד 4 שורות ברורות ופשוטות את המושג או הנוסחה שסומנה בהקפה, מוכן לכתיבה במחברת.',
        'Explain the circled concept or formula in 2–4 crisp notebook-ready lines.',
      ),
      example: t(
        'תן דוגמה מספרית קצרה והצבה מלאה של הנוסחה שסומנה בהקפה ב-2–3 שורות.',
        'Give a short numeric substitution example for the circled formula in 2–3 lines.',
      ),
      summarize: t(
        'סכם את המשפט או הקטע שסומן בהקפה ל-2–3 נקודות תמציתיות ובהירות עם התובנה המרכזית.',
        'Summarize the circled passage into 2–3 concise bullet lines capturing the core insight.',
      ),
      visualize: t(
        'צור תרשים סכמטי ברור (ב-insertSuggestion.diagram) והסבר קצר של 2 שורות מתחת לקטע שסומן.',
        'Create a clear schematic diagram (in insertSuggestion.diagram) plus a crisp 2-line caption for the circled content.',
      ),
      refine: t(
        'נסח מחדש את הרעיון שסומן בצורה אקדמית חדה וקריאה למחברת (2–3 שורות).',
        'Rewrite the circled idea concisely and clearly for exam notes (2–3 lines).',
      ),
      custom: customPrompt?.trim() || t('ענה בקצרה ובהירות על הסימון.', 'Respond concisely about the circled selection.'),
    };

    const fullPrompt = `${detectedContext} ${taskInstructionMap[actionKind]} ${t(
      'התשובה תיכתב ישירות בכתב היד של המשתמש מתחת לסימון — לכן נסח בשורות קצרות וללא כוכביות Markdown מיותרות.',
      'Your output will render directly in the student’s handwriting beneath the circled lines — keep it crisp across clean lines with no markdown asterisks.',
    )}`.trim();

    const mappedActionType: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize' =
      actionKind === 'check' || actionKind === 'solve'
        ? 'check'
        : actionKind === 'visualize'
          ? 'visualize'
          : actionKind === 'summarize'
            ? 'summarize'
            : 'explain';

    // 1. Instant local math fallback when applicable in local-only mode or pure calculation
    const localCalc = activeSession.detectedText
      ? solveMathLocally(activeSession.detectedText)
      : { valid: false, expression: '', valueText: '', explanation: '' };

    if (
      effLocalConfig.routingMode === 'local-only' &&
      localCalc.valid &&
      (actionKind === 'solve' || actionKind === 'check' || actionKind === 'example')
    ) {
      const draftLines = [
        `${localCalc.expression} = ${localCalc.valueText}`,
        localCalc.explanation,
      ]
        .filter(Boolean)
        .join('\n');
      setInkGestureSession((prev) =>
        prev && prev.id === activeSession.id
          ? {
              ...prev,
              phase: 'draft',
              engineLabel: t('חישוב מקומי', 'Local Math'),
              draft: {
                actionKind,
                actionLabel,
                text: draftLines,
                formula: `${localCalc.expression} = ${localCalc.valueText}`,
              },
              isEditingDraft: false,
            }
          : prev,
      );
      return;
    }

    const scoped = getScopedContextPayload();
    const lectureTitle = `${activeNb?.title || t('הרצאות', 'Lectures')} / ${activeTopic?.title || currentPage.title}`;

    // Wait for composite PDF+Ink crop if it is still rendering so Gemini Vision sees both slide & strokes
    let resolvedCropDataUrl = activeSession.cropDataUrl;
    if (
      compositeCropPromiseRef.current &&
      compositeCropPromiseRef.current.sessionId === activeSession.id
    ) {
      try {
        const readyCrop = await compositeCropPromiseRef.current.promise;
        if (readyCrop) resolvedCropDataUrl = readyCrop;
      } catch {
        // Fallback to stroke-only crop if composite image load fails
      }
    }

    try {
      const mappedGestureScope: 'page' | 'notebook' | 'materials' =
        aiScope === 'selected' ? 'page' : aiScope;

      const gestureSpecimenImage = resolvedCropDataUrl
        ? renderHandwritingDnaSpecimenSheet(dnaStore) || undefined
        : undefined;
      const gestureDnaContext = buildHandwritingDnaPromptContext({
        dnaStore,
        pageStrokes: activeSession.capturedStrokes || [],
        circledBbox: activeSession.bbox,
        circledLocalGuess: activeSession.detectedText || undefined,
        hasPdfBackground: Boolean(activeSession.isPdfRegion),
        hasSpecimenImage: Boolean(gestureSpecimenImage),
        contextWords: courseContextWords,
        preferredDir: dir,
        lang,
      });

      // 1. Direct Browser-to-Provider BYOK & Firebase AI Logic Hybrid Inference for Lasso Circle-to-AI
      if (
        userAiConfig.activeProvider === 'firebase-hybrid' ||
        isDirectProvider(userAiConfig.activeProvider)
      ) {
        const gestureChain = buildRoutedDirectProviderChain(userAiConfig, {
          actionType: mappedActionType,
          hasImage: Boolean(resolvedCropDataUrl || gestureSpecimenImage),
          message: customPrompt?.trim() || activeSession.detectedText || '',
        });
        const routedGestureCreds = gestureChain[0] ?? null;
        if (!routedGestureCreds) {
          setModelPickerOpen(true);
          throw new Error(
            t(
              'הזינו מפתח API אישי (או חברו Ollama מקומי) כדי להפעיל Ink Gesture ישירות מהדפדפן.',
              'Enter your personal API key (or connect local Ollama) to run Ink Gesture directly from your browser.',
            ),
          );
        }

        if (customPrompt?.trim() || activeSession.detectedText) {
          const gestureMem = recordPersonalMemoryTurn(loadPersonalMemory(), {
            message: customPrompt?.trim() || activeSession.detectedText || '',
            courseTitle: course.title,
            topic: lectureTitle,
          });
          savePersonalMemory(gestureMem.nextStore);
        }

        const directRes = await runDirectProviderInkChat({
          provider: routedGestureCreds.provider,
          apiKey: routedGestureCreds.apiKey,
          model: routedGestureCreds.model,
          baseUrl: routedGestureCreds.baseUrl,
          routedReason: routedGestureCreds.routedReason,
          fallbackChain: gestureChain.slice(1),
          lang,
          message: fullPrompt,
          actionType: mappedActionType,
          aiScope: mappedGestureScope,
          courseTitle: course.title,
          lectureTitle,
          pageNotes: `${activeSession.detectedText ? `[Circled Selection]: ${activeSession.detectedText}\n` : ''}${scoped.pageNotes}`,
          slideSummary: scoped.slideSummary,
          transcriptSnippet: scoped.transcriptSnippet,
          authorizedSources: scoped.activeSources.map((s) => ({
            id: s.id,
            kind: s.kind,
            title: s.title,
            locationLabel: s.locationLabel,
            content: s.content,
          })),
          lassoImageBase64: resolvedCropDataUrl || undefined,
          studyMasterySummary: buildPersonalAgentContextString(effAgentProfile, studyMastery),
          handwritingDnaContext: gestureDnaContext,
          handwritingDnaSpecimenImage: gestureSpecimenImage,
        });

        // Self-improving DNA loop: learn from Vision's verified reading of the circled handwriting
        const visionRecognized = directRes.recognizedHandwriting?.trim();
        if (visionRecognized && visionRecognized.length >= 2 && visionRecognized.length <= 160) {
          savePersonalMemory(
            recordHandwritingConfirmation(loadPersonalMemory(), {
              text: visionRecognized,
              rawGuess: activeSession.detectedText || undefined,
              courseTitle: course.title,
            }),
          );
          if (
            activeSession.capturedStrokes &&
            activeSession.capturedStrokes.length > 0 &&
            onLearnFromNotebookInk
          ) {
            onLearnFromNotebookInk(visionRecognized, activeSession.capturedStrokes);
          }
        }

        const primaryBody = (directRes.insertSuggestion?.text || directRes.explanation || '')
          .replace(/\*\*/g, '')
          .trim();
        const formulaStr = (directRes.insertSuggestion?.formula || directRes.formula || '').trim();
        const lines: string[] = [];
        if (primaryBody) lines.push(primaryBody);
        if (formulaStr && !primaryBody.includes(formulaStr)) {
          lines.push(formulaStr);
        }
        const composedText =
          lines.join('\n') ||
          (localCalc.valid ? `${localCalc.expression} = ${localCalc.valueText}` : directRes.headline || '');

        setLastUsedEngineLabel(directRes.engineLabel);
        setInkGestureSession((prev) =>
          prev && prev.id === activeSession.id
            ? {
                ...prev,
                detectedText: visionRecognized || prev.detectedText,
                phase: 'draft',
                engineLabel: directRes.engineLabel,
                draft: {
                  actionKind,
                  actionLabel,
                  title: directRes.insertSuggestion?.title || directRes.headline,
                  text: composedText,
                  formula: formulaStr || undefined,
                  diagram: directRes.insertSuggestion?.diagram,
                },
                isEditingDraft: false,
              }
            : prev,
        );
        return;
      }

      // 2. Centralized Server Gemini Vision for Lasso Circle-to-AI (when enabled & within daily quota)
      let gestureCloudFallbackNotice: string | undefined;
      if (effLocalConfig.routingMode !== 'local-only') {
        const serverQuota = await fetchServerAiQuotaStatus();
        if (serverQuota.serverEnabled && serverQuota.hasApiKey) {
          if (serverQuota.globalCapReached || serverQuota.remaining <= 0) {
            gestureCloudFallbackNotice = serverQuota.globalCapReached
              ? t(
                  'תקרת ה-AI המשותפת להיום התמלאה — ממשיך במנוע המקומי.',
                  'Daily shared cloud AI budget reached — continuing with Local AI.',
                )
              : t(
                  `ניצלת את מכסת ה-AI היומית (${serverQuota.limit}) — ממשיך במנוע המקומי או חבר מפתח אישי.`,
                  `Daily AI quota reached (${serverQuota.limit}) — continuing locally or connect a personal key.`,
                );
          } else {
            try {
              const serverRes = await runServerNotebookChat({
                lang,
                message: fullPrompt,
                actionType: mappedActionType,
                aiScope: mappedGestureScope,
                courseTitle: course.title,
                lectureTitle,
                pageNotes: `${activeSession.detectedText ? `[Circled Selection]: ${activeSession.detectedText}\n` : ''}${scoped.pageNotes}`,
                slideSummary: scoped.slideSummary,
                transcriptSnippet: scoped.transcriptSnippet,
                authorizedSources: scoped.activeSources.map((s) => ({
                  id: s.id,
                  kind: s.kind,
                  title: s.title,
                  locationLabel: s.locationLabel,
                  content: s.content,
                })),
                lassoImageBase64: resolvedCropDataUrl || undefined,
                studyMasterySummary: buildPersonalAgentContextString(effAgentProfile, studyMastery),
              });

              const visionRecognized = serverRes.recognizedHandwriting?.trim();
              if (visionRecognized && visionRecognized.length >= 2 && visionRecognized.length <= 160) {
                savePersonalMemory(
                  recordHandwritingConfirmation(loadPersonalMemory(), {
                    text: visionRecognized,
                    rawGuess: activeSession.detectedText || undefined,
                    courseTitle: course.title,
                  }),
                );
                if (
                  activeSession.capturedStrokes &&
                  activeSession.capturedStrokes.length > 0 &&
                  onLearnFromNotebookInk
                ) {
                  onLearnFromNotebookInk(visionRecognized, activeSession.capturedStrokes);
                }
              }

              const primaryBody = (serverRes.insertSuggestion?.text || serverRes.explanation || '')
                .replace(/\*\*/g, '')
                .trim();
              const formulaStr = (serverRes.insertSuggestion?.formula || serverRes.formula || '').trim();
              const lines: string[] = [];
              if (primaryBody) lines.push(primaryBody);
              if (formulaStr && !primaryBody.includes(formulaStr)) {
                lines.push(formulaStr);
              }
              const composedText =
                lines.join('\n') ||
                (localCalc.valid ? `${localCalc.expression} = ${localCalc.valueText}` : serverRes.headline || '');

              setLastUsedEngineLabel(serverRes.engineLabel);
              setInkGestureSession((prev) =>
                prev && prev.id === activeSession.id
                  ? {
                      ...prev,
                      detectedText: visionRecognized || prev.detectedText,
                      phase: 'draft',
                      engineLabel: serverRes.engineLabel,
                      draft: {
                        actionKind,
                        actionLabel,
                        title: serverRes.insertSuggestion?.title || serverRes.headline,
                        text: composedText,
                        formula: formulaStr || undefined,
                        diagram: serverRes.insertSuggestion?.diagram,
                      },
                      isEditingDraft: false,
                    }
                  : prev,
              );
              return;
            } catch (serverErr) {
              if (isQuotaOrServerFallbackError(serverErr)) {
                gestureCloudFallbackNotice =
                  serverErr instanceof Error ? serverErr.message : undefined;
              } else {
                throw serverErr;
              }
            }
          }
        }
      }

      // 3. Local Offline AI (default or seamless quota fallback)
      const explicitLocalSelected = userAiConfig.activeProvider === 'local';
      const canTryLocal =
        explicitLocalSelected ||
        Boolean(gestureCloudFallbackNotice) ||
        effLocalConfig.routingMode === 'local-only' ||
        (effLocalConfig.routingMode !== 'cloud-only' && !resolvedCropDataUrl);

      if (canTryLocal) {
        const localRes = await runLocalCompanionChat({
          config: effLocalConfig,
          agentProfile: effAgentProfile,
          studyMastery,
          message: fullPrompt,
          courseTitle: course.title,
          lectureTitle,
          pageNotes: `${activeSession.detectedText ? `[Circled]: ${activeSession.detectedText}\n` : ''}${scoped.pageNotes}`,
          handwritingDnaContext: gestureDnaContext,
          lang,
        });
        if (localRes) {
          const composed = [
            localRes.formula || '',
            localRes.explanation.replace(/\*\*/g, '').trim(),
          ]
            .filter(Boolean)
            .join('\n');
          setInkGestureSession((prev) =>
            prev && prev.id === activeSession.id
              ? {
                  ...prev,
                  phase: 'draft',
                  engineLabel: gestureCloudFallbackNotice
                    ? t('גיבוי מקומי חכם', 'Smart Local Fallback')
                    : localRes.engineLabel,
                  draft: {
                    actionKind,
                    actionLabel,
                    title: localRes.headline,
                    text: composed,
                    formula: localRes.formula || undefined,
                  },
                  isEditingDraft: false,
                }
              : prev,
          );
          return;
        }
        if (explicitLocalSelected || effLocalConfig.routingMode === 'local-only') {
          throw new Error(
            gestureCloudFallbackNotice ||
              t(
                'חברו מפתח Groq חינמי (Llama 4 Scout Vision) או Claude כדי לנתח סימוני לאסו ותמונות ישירות מהדפדפן.',
                'Connect a free Groq key (Llama 4 Scout Vision) or Claude to analyze circled lasso selections directly from your browser.',
              ),
          );
        }
      }

      // Zero-server-cost fallback: invite user to pick free Groq Vision / OpenRouter / Claude
      setModelPickerOpen(true);
      throw new Error(
        gestureCloudFallbackNotice ||
          t(
            'לחצו "חבר Claude / מודל" ובחרו Groq חינמי (Llama 4 Vision) או Claude כדי ש-Ink Gesture ינתח את הסימון ישירות מהדפדפן.',
            'Click "Switch Model" and pick Free Groq (Llama 4 Vision) or Claude so Ink Gesture analyzes your circled region directly.',
          ),
      );
    } catch (err) {
      if (localCalc.valid) {
        setInkGestureSession((prev) =>
          prev && prev.id === activeSession.id
            ? {
                ...prev,
                phase: 'draft',
                engineLabel: t('גיבוי מתמטי מקומי', 'Local Math Fallback'),
                draft: {
                  actionKind,
                  actionLabel,
                  text: `${localCalc.expression} = ${localCalc.valueText}\n${localCalc.explanation}`,
                  formula: `${localCalc.expression} = ${localCalc.valueText}`,
                },
                isEditingDraft: false,
              }
            : prev,
        );
        return;
      }
      setInkGestureSession((prev) =>
        prev && prev.id === activeSession.id
          ? {
              ...prev,
              phase: 'error',
              errorMsg:
                err instanceof Error
                  ? err.message
                  : t('שגיאה בהפקת התשובה מ-Ink', 'Failed to generate Ink draft'),
            }
          : prev,
      );
    }
  };

  const handleApproveInkGestureDraft = () => {
    const activeSession = inkGestureSession;
    if (!activeSession || !activeSession.draft) return;

    const draftText = activeSession.draft.text.trim();
    const diagram = activeSession.draft.diagram;
    if (!draftText && !diagram) {
      setInkGestureSession(null);
      setLassoSelection(null);
      return;
    }

    recordPageVersion(currentPage, 'before-ink-insert');
    pushPageUndoSnapshot(true);

    const committedY = Math.max(
      lineStepPx,
      Math.round(activeSession.targetAnchor.y / lineStepPx) * lineStepPx,
    );
    const createdIds: string[] = [];
    const createdObjects: NotebookPageObject[] = [];

    let nextYAfterText = committedY;
    if (draftText) {
      const estLines = Math.max(
        2,
        draftText
          .split('\n')
          .reduce((acc, ln) => acc + Math.max(1, Math.ceil(ln.length / 42)), 0),
      );
      const textHeight = Math.max(lineStepPx * 2, Math.min(lineStepPx * 10, estLines * lineStepPx));
      const clampedY = Math.min(1157 - textHeight - lineStepPx, committedY);
      const alignedY = Math.max(lineStepPx, Math.round(clampedY / lineStepPx) * lineStepPx);
      const textObjId = `ink-gesture-txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      createdIds.push(textObjId);
      createdObjects.push({
        id: textObjId,
        kind: 'text',
        x: activeSession.targetAnchor.x,
        y: alignedY,
        width: activeSession.targetAnchor.width,
        height: textHeight,
        text: draftText,
        color: effectiveCanvasPenColor,
        usePersonalInk: true,
        inkAuthored: true,
      });
      nextYAfterText = alignedY + textHeight + Math.round(lineStepPx * 0.5);
    }

    if (diagram) {
      const diagW = Math.min(440, activeSession.targetAnchor.width);
      const diagH = 216;
      const diagY = Math.max(lineStepPx, Math.min(1157 - diagH - 24, nextYAfterText));
      const diagObjId = `ink-gesture-diag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      createdIds.push(diagObjId);
      createdObjects.push({
        id: diagObjId,
        kind: 'diagram',
        x: activeSession.targetAnchor.x,
        y: diagY,
        width: diagW,
        height: diagH,
        diagram,
      });
    }

    commitPageUpdate((p) => ({
      ...p,
      objects: [...(p.objects || []), ...createdObjects],
      isBlankReady: false,
    }));

    setInkGestureSession(null);
    setLassoSelection(null);
    setLiveInkInsight(null);
    if (lassoTutorialStep) {
      markLassoTutorialDone();
    }
    if (createdIds.length > 0) {
      setSelectedObjectId(createdIds[0]);
    }
    triggerInkCompleteMoment(
      lassoTutorialStep
        ? t(
            'מעולה! למדת להשתמש בלאסו Ink Gesture — אפשר להקיף הערות בכל רגע ✓',
            'Nice! You mastered Ink Gesture — circle notes anytime for AI help ✓',
          )
        : t('נכתב במחברת בכתב ידך ✓', 'Written to notebook in your handwriting ✓'),
    );
  };

  const handleConfirmSafeInsert = ({
    draft,
    destination,
  }: {
    draft: AgentInsertSuggestion;
    destination: 'current' | 'new-page' | number;
  }) => {
    setIsWritingPreview(true);
    if (destination === 'current' || destination === safeIndex) {
      pushPageUndoSnapshot(true);
    }
    const undoSnap = {
      pages: pages.map((p) => ({
        ...p,
        bullets: [...p.bullets],
        afterBullets: [...p.afterBullets],
        insertedNotes: [...p.insertedNotes],
        blocks: p.blocks ? [...p.blocks] : undefined,
      })),
      pageIndex: safeIndex,
      label: draft.title || t('תוספת מ-Ink', 'Note from Ink'),
    };
    setInsertUndoSnapshot(undoSnap);

    const buildAppendedBlocks = (): ConvertedDocBlock[] => {
      const ts = Date.now();
      const blocks: ConvertedDocBlock[] = [];
      if (draft.title.trim()) {
        blocks.push({ id: `ink-b-h-${ts}`, type: 'subheading', text: draft.title.trim() });
      }
      if (draft.text.trim()) {
        blocks.push({ id: `ink-b-p-${ts}`, type: 'paragraph', text: draft.text.trim() });
      }
      if (draft.formula?.trim()) {
        blocks.push({ id: `ink-b-f-${ts}`, type: 'formula', formula: draft.formula.trim() });
      }
      if (draft.diagram) {
        blocks.push({ id: `ink-b-d-${ts}`, type: 'diagram', diagram: draft.diagram });
      }
      return blocks;
    };

    const newBlocks = buildAppendedBlocks();
    const noteLine = [draft.title, draft.text, draft.formula].filter(Boolean).join(' — ');

    if (destination === 'new-page') {
      const newPage: NotebookPage = {
        ...createBlankNotebookPage(
          pages.length + 1,
          draft.title || t(`סיכום Ink · עמ׳ ${pages.length + 1}`, `Ink Summary · p.${pages.length + 1}`),
          resolvedPaper,
        ),
        blocks: newBlocks,
        isBlankReady: false,
        updatedAt: Date.now(),
      };
      const nextPages = [...pages, newPage];
      const nextIdx = nextPages.length - 1;
      setPages(nextPages);
      setPageIndex(nextIdx);
      onUpdateCoursePages(course.id, nextPages, nextIdx);
      setIntelligenceToast(
        t(
          `נוצר דף חדש "${newPage.title}" עם התוספת מ-Ink.`,
          `Created new page "${newPage.title}" with Ink's addition.`,
        ),
      );
    } else {
      const targetIdx = destination === 'current' ? safeIndex : Math.max(0, Math.min(pages.length - 1, destination));
      const targetPageBeforeInsert = pages[targetIdx];
      if (targetPageBeforeInsert) {
        recordPageVersion(targetPageBeforeInsert, 'before-ink-insert');
      }
      const nextPages = pages.map((p, idx) => {
        if (idx !== targetIdx) return p;
        const hasStructuredBlocks = Array.isArray(p.blocks) && p.blocks.length > 0;
        if (hasStructuredBlocks || draft.diagram) {
          const baseBlocks: ConvertedDocBlock[] = hasStructuredBlocks
            ? [...(p.blocks || [])]
            : [
                ...(p.title ? [{ id: `base-h-${p.id}`, type: 'heading' as const, text: p.title }] : []),
                ...(p.bullets.length > 0 ? [{ id: `base-b-${p.id}`, type: 'bullets' as const, items: p.bullets }] : []),
                ...(p.formula ? [{ id: `base-f-${p.id}`, type: 'formula' as const, formula: p.formula }] : []),
                ...(p.afterBullets.length > 0 ? [{ id: `base-a-${p.id}`, type: 'bullets' as const, items: p.afterBullets }] : []),
              ];
          return {
            ...p,
            blocks: [...baseBlocks, ...newBlocks],
            isBlankReady: false,
            updatedAt: Date.now(),
          };
        }
        return {
          ...p,
          insertedNotes: [...p.insertedNotes, noteLine],
          isBlankReady: false,
          updatedAt: Date.now(),
        };
      });
      setPages(nextPages);
      if (targetIdx !== safeIndex) setPageIndex(targetIdx);
      onUpdateCoursePages(course.id, nextPages, targetIdx);
      setIntelligenceToast(
        t(
          `נוסף בבטחה לעמוד ${targetIdx + 1} מבלי למחוק הערות קיימות.`,
          `Safely appended to page ${targetIdx + 1} without overwriting existing notes.`,
        ),
      );
    }

    window.setTimeout(() => {
      setIsWritingPreview(false);
      triggerInkCompleteMoment();
    }, 800);
  };

  const handleUndoLastInsert = () => {
    if (!insertUndoSnapshot) return;
    setPages(insertUndoSnapshot.pages);
    setPageIndex(insertUndoSnapshot.pageIndex);
    onUpdateCoursePages(course.id, insertUndoSnapshot.pages, insertUndoSnapshot.pageIndex);
    setInsertUndoSnapshot(null);
    setIntelligenceToast(
      t(
        'ההוספה מ-Ink בוטלה והדף שוחזר למצבו הקודם.',
        'Ink insertion undone and page restored to its previous state.',
      ),
    );
  };

  const handleGenerateStudyPack = async () => {
    setAssistantOpen(true);
    setAssistantMode('recall');
    setIsGeneratingPack(true);
    setErrorMsg(null);
    const scoped = getScopedContextPayload();
    const scopeLabel =
      aiScope === 'materials'
        ? t('חומרי הקורס', 'Course Materials')
        : aiScope === 'notebook'
          ? t('כל המחברת', 'Full Notebook')
          : aiScope === 'selected'
            ? t(`${scoped.activeSources.length} מקורות נבחרים`, `${scoped.activeSources.length} Selected Sources`)
            : t('הדף הנוכחי', 'Current Page');
    const combinedContent = [scoped.pageNotes, scoped.slideSummary, scoped.transcriptSnippet]
      .filter(Boolean)
      .join('\n\n');

    try {
      const directCreds = resolveRoutedDirectProvider(userAiConfig, {
        actionType: 'summarize',
        hasImage: false,
      });
      if (directCreds) {
        const directPack = await runDirectStudyPack({
          creds: directCreds,
          courseTitle: course.title,
          topicTitle: activeTopic?.title || currentPage.title,
          scopeLabel,
          contentText: combinedContent,
          weakConcepts: courseWeakConcepts.map((w) => w.concept),
          lang,
        });
        setLastUsedEngineLabel(directPack.engineLabel);
        setStudyPack({
          flashcards: directPack.flashcards,
          quickCheck: directPack.quickCheck,
          generatedAt: directPack.generatedAt,
          scopeLabel: directPack.scopeLabel,
        });
        setActiveCardIdx(0);
        setIsCardFlipped(false);
        setCardRatings({});
        setQuickCheckChoice(null);
        return;
      }

      const localPack = await generateLocalStudyPack({
        config: { ...effLocalConfig, routingMode: 'local-only' },
        agentProfile: effAgentProfile,
        studyMastery,
        courseTitle: course.title,
        topicTitle: activeTopic?.title || currentPage.title,
        scopeLabel,
        contentText: combinedContent,
        weakConcepts: courseWeakConcepts.map((w) => w.concept),
      });
      if (localPack) {
        setLastUsedEngineLabel(localPack.engineLabel);
        setStudyPack({
          flashcards: localPack.flashcards,
          quickCheck: localPack.quickCheck,
          generatedAt: localPack.generatedAt,
          scopeLabel: localPack.scopeLabel,
        });
        setActiveCardIdx(0);
        setIsCardFlipped(false);
        setCardRatings({});
        setQuickCheckChoice(null);
        return;
      }

      setModelPickerOpen(true);
      throw new Error(
        t(
          'חברו מפתח Groq חינמי או Claude בבורר המודלים כדי להפיק כרטיסיות שליפה מתקדמות.',
          'Connect a free Groq key or Claude in Model Settings to generate advanced study flashcards.',
        ),
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('שגיאה בהפקת כרטיסיות השליפה', 'Error generating recall flashcards'),
      );
    } finally {
      setIsGeneratingPack(false);
    }
  };

  const handleInsertToPage = () => {
    const snippet = recognizedInkText
      ? `${recognizedInkText}${companionCard.formula && companionCard.formula !== recognizedInkText ? ` (${companionCard.formula})` : ''}`
      : `${companionCard.headline} — ${companionCard.explanation}`;
    handleConfirmSafeInsert({
      draft: {
        title: companionCard.headline,
        text: snippet,
        formula: companionCard.formula,
      },
      destination: 'current',
    });
    setRecognizedInkText(null);
  };

  const derivedInkState: InkAgentState = isWritingInk
    ? 'paused'
    : errorMsg
      ? 'error'
      : isLoadingAi || isReadingInk || isGeneratingPack
        ? 'thinking'
        : isAskingInkVoice || isRecordingVoice
          ? 'listening'
          : isWritingPreview
            ? 'writing'
            : recentlyCompleted
              ? 'complete'
              : 'idle';

  const shapeToolForCanvas: CanvasShapeTool =
    activeTool === 'line' || activeTool === 'rect' || activeTool === 'circle'
      ? activeTool
      : null;

  const isCanvasPointerActive =
    activeTool === 'select' ||
    activeTool === 'pen' ||
    activeTool === 'highlighter' ||
    activeTool === 'eraser' ||
    activeTool === 'line' ||
    activeTool === 'rect' ||
    activeTool === 'circle';

  const keyDownHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyDownHandlerRef.current = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (e.key === 'Escape') {
      if (pagesDrawerOpen) {
        setPagesDrawerOpen(false);
        return;
      }
      if (marginMarksOpen) {
        setMarginMarksOpen(false);
        return;
      }
      if (inkGestureSession || lassoSelection || selectedObjectId || pageMenuOpen || exportMenuOpen || zoomMenuOpen) {
        setPageMenuOpen(false);
        setExportMenuOpen(false);
        setShapesMenuOpen(false);
        setZoomMenuOpen(false);
        setLassoSelection(null);
        setInkGestureSession(null);
        setSelectedObjectId(null);
        setAutoEditObjectId(null);
        return;
      }
      if (isFullscreen) {
        setIsFullscreen(false);
      }
      return;
    }

    if (e.metaKey || e.ctrlKey) {
      const lower = e.key.toLowerCase();
      if ((e.code === 'KeyZ' || lower === 'z') && !e.shiftKey) {
        e.preventDefault();
        handleUnifiedUndo();
      } else if (e.code === 'KeyY' || lower === 'y' || ((e.code === 'KeyZ' || lower === 'z') && e.shiftKey)) {
        e.preventDefault();
        handleUnifiedRedo();
      }
      return;
    }

    if (e.altKey) return;
    const key = e.key.toLowerCase();
    if (e.code === 'KeyP' || key === 'p') setActiveTool('pen');
    else if (e.code === 'KeyH' || key === 'h') setActiveTool('highlighter');
    else if (e.code === 'KeyE' || key === 'e') setActiveTool('eraser');
    else if (e.code === 'KeyL' || key === 'l') setActiveTool('select');
    else if (e.code === 'KeyT' || key === 't') setActiveTool('text');
    else if (key >= '1' && key <= '6') {
      const idx = Number(key) - 1;
      const activePalette =
        activeTool === 'highlighter' ? HIGHLIGHTER_QUICK_COLORS : PEN_QUICK_COLORS;
      const chosen = activePalette[idx];
      if (chosen) {
        if (activeTool === 'highlighter') {
          setHighlighterColor(chosen.hex);
        } else {
          setPenColor(chosen.hex);
          if (activeTool === 'eraser' || activeTool === 'select') setActiveTool('pen');
        }
      }
    } else if (e.code === 'KeyI' || key === 'i') {
      setIsFullscreen(false);
      setLauncherHidden(false);
      setAssistantOpen((v) => !v);
    } else if (e.code === 'KeyF' || key === 'f') {
      setIsFullscreen((v) => {
        const next = !v;
        if (next) setAssistantOpen(false);
        return next;
      });
    }
  };

  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyDownHandlerRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const handlePenHardwareDetected = useCallback(() => {
    if (!penAutoLockAppliedRef.current && !palmRejection) {
      penAutoLockAppliedRef.current = true;
      setPalmRejection(true);
      setIntelligenceToast(
        t(
          'זוהה עט חכם — דחיית כף יד הופעלה אוטומטית (אצבע גוללת, עט כותב) ✓',
          'Stylus detected — Palm Rejection enabled automatically (finger scrolls, stylus writes) ✓',
        ),
      );
    }
  }, [palmRejection, t]);

  const pageMarginMarks = useMemo(
    () => scanPageMarginMarks(currentPage, isRtl),
    [currentPage, isRtl],
  );

  const courseMarginMarks = useMemo(
    () => scanCourseMarginMarks(course, isRtl),
    [course, isRtl],
  );

  const handleQuickPinMarginMark = (kind: 'question' | 'important' | 'star') => {
    const labelMap = {
      question: t('שאלה פתוחה לבירור', 'Open question to review'),
      important: t('נקודה חשובה', 'Important point'),
      star: t('חשוב למבחן ★', 'Key exam point ★'),
    };
    const nextY = Math.min(980, 140 + ((currentPage.marginMarks?.length || 0) % 7) * 110);
    pushPageUndoSnapshot(true);
    commitPageUpdate((p) => ({
      ...p,
      marginMarks: [
        ...(p.marginMarks || []),
        {
          id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind,
          y: nextY,
          excerpt: `${labelMap[kind]} — ${p.title || activeTopic?.title || course.title}`,
          resolved: false,
          createdAt: Date.now(),
        },
      ],
      isBlankReady: false,
    }));
    setIntelligenceToast(
      t(`סומן בשוליים: ${labelMap[kind]} ✓`, `Pinned margin mark: ${labelMap[kind]} ✓`),
    );
  };

  const handleClipSlideToHandwriting = (payload: SlideClipPayload) => {
    const cleanText = payload.slideText
      .replace(/\s+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const lines = cleanText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 2)
      .slice(0, 6);
    const formulaLine = lines.find((l) => /[=≈≠≤≥∫∑√ΔθλμΩπ→]/.test(l) && l.length <= 90);
    const summaryText =
      lines.length > 0
        ? lines.map((l) => `• ${l}`).join('\n')
        : t(
            `סיכום שקף ${payload.slideNumber} מתוך ${payload.materialTitle}`,
            `Summary of Slide ${payload.slideNumber} from ${payload.materialTitle}`,
          );

    handleConfirmSafeInsert({
      draft: {
        title: `${payload.materialTitle} · ${t(`שקף ${payload.slideNumber}`, `Slide ${payload.slideNumber}`)}`,
        text: summaryText,
        formula: formulaLine,
      },
      destination: 'current',
    });
  };

  return (
    <div
      dir={dir}
      className="flex-1 bg-[#EAE6DC] h-[100dvh] flex flex-col overflow-hidden relative"
      onClick={() => {
        setPageMenuOpen(false);
        setExportMenuOpen(false);
        setShapesMenuOpen(false);
        setZoomMenuOpen(false);
        setSelectedObjectId(null);
        setAutoEditObjectId(null);
      }}
    >
      {/* Hidden File Inputs for Real Image & Attachment Insertion */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageFileChosen}
      />
      <input
        ref={attachmentInputRef}
        type="file"
        accept=".pdf,application/pdf,.doc,.docx,.txt,text/plain,.md,text/markdown,.csv,text/csv,audio/*,image/*"
        className="hidden"
        onChange={handleAttachmentFileChosen}
      />
      <input
        ref={pdfBgInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handlePdfBackgroundFileChosen}
      />

      {/* Minimal Floating Pill in True Focus / Zen Lecture Mode */}
      {isFullscreen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed safe-top-offset end-3 z-50 flex items-center gap-1.5 ketav-glass-pill px-2.5 py-1.5 rounded-full shadow-lg no-print"
        >
          <button
            type="button"
            onClick={() => setPagesDrawerOpen(true)}
            title={t('מגירת דפים ותבניות', 'Pages & templates drawer')}
            className="flex items-center gap-1 px-2.5 py-1.5 [@media(pointer:coarse)]:min-h-[40px] ketav-tactile rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] text-xs font-mono-num font-bold text-[#093626] dark:text-[#EAF3EE] cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>
              {safeIndex + 1}/{pages.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setPalmRejection((v) => !v)}
            title={t('דחיית כף יד (Apple Pencil / עט בלבד)', 'Palm rejection (Stylus only)')}
            aria-pressed={palmRejection}
            className={`w-8 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 ketav-tactile rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              palmRejection
                ? 'bg-[#093626] text-[#A3E635] dark:bg-[#A3E635] dark:text-[#093626]'
                : 'hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#093626] dark:text-[#EAF3EE]'
            }`}
          >
            <Hand className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSplitViewOpen((v) => !v)}
            title={t('פיצול 2 מחברות', 'Dual-notebook split')}
            aria-pressed={splitViewOpen}
            className={`w-8 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 ketav-tactile rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              splitViewOpen
                ? 'bg-[#093626] text-[#A3E635] dark:bg-[#A3E635] dark:text-[#093626]'
                : 'hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#093626] dark:text-[#EAF3EE]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4" />
          </button>
          {onOpenBoardScanner && (
            <button
              type="button"
              onClick={onOpenBoardScanner}
              title={t('סרוק לוח או דף מהמצלמה', 'Scan whiteboard or page')}
              className="w-8 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 ketav-tactile rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#093626] dark:text-[#EAF3EE] flex items-center justify-center cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4 text-[#093626] dark:text-[#EAF3EE]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleCreateBlankPage()}
            title={t('דף חדש', 'New page')}
            className="w-8 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 ketav-tactile rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] text-[#093626] dark:text-[#EAF3EE] flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 [@media(pointer:coarse)]:w-4 [@media(pointer:coarse)]:h-4 text-[#65A30D] dark:text-[#A3E635]" />
          </button>
          <span className="w-px h-4 bg-[#D8D0C0] dark:bg-[#2A453B]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            title={t('צא ממצב זן / מיקוד', 'Exit Zen / Focus Mode')}
            className="flex items-center gap-1 px-3 py-1.5 [@media(pointer:coarse)]:min-h-[40px] ketav-tactile rounded-full bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
          >
            <Minimize2 className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
            <span>{t('צא מזן', 'Exit Zen')}</span>
          </button>
        </div>
      )}

      {/* Compact 56px Top Glass Header matching Ketav-Li Ink Orbit Spec (+ iPad PWA safe-area-inset-top) */}
      {!isFullscreen && (
      <header
        onClick={(e) => e.stopPropagation()}
        className="min-h-[56px] pt-[env(safe-area-inset-top)] shrink-0 px-2.5 sm:px-5 bg-[#FAF8F2]/92 dark:bg-[#0E1C17]/92 backdrop-blur-xl border-b border-[#DFD8CA] dark:border-[#243D33] flex items-center justify-between gap-2 z-40 no-print transition-colors"
      >
        {/* Start Cluster: Notebook Drawer Menu + Export + Undo/Redo + A4 Format/Paper */}
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => (onToggleNotebookSidebar ? onToggleNotebookSidebar() : onNavigate('course-detail'))}
            title={t('תפריט מחברות וניווט', 'Notebooks & navigation')}
            aria-label={t('תפריט מחברות וניווט', 'Notebooks & navigation')}
            aria-expanded={notebookSidebarOpen}
            className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
              notebookSidebarOpen
                ? 'bg-[#093626] text-white dark:bg-[#A3E635] dark:text-[#093626]'
                : 'hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] text-[#112A20] dark:text-[#EAF3EE]'
            }`}
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* Export Dropdown (Styled Single-Page & Multi-Page A4 PDF + Clean A4 PNG + Direct Print) */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => {
                setExportMenuOpen((v) => !v);
                setPageMenuOpen(false);
                setZoomMenuOpen(false);
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 h-9 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors disabled:opacity-70 ${
                exportMenuOpen
                  ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                  : 'bg-white/85 hover:bg-white border-[#DFD8CA] text-[#112A20] dark:bg-[#152721] dark:hover:bg-[#1C332B] dark:border-[#2A453B] dark:text-[#EAF3EE]'
              }`}
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F] dark:text-[#A3E635]" />
              ) : (
                <Upload className={`w-3.5 h-3.5 ${exportMenuOpen ? 'text-[#A3E635] dark:text-[#093626]' : 'text-[#093626] dark:text-[#A3E635]'}`} />
              )}
              <span className="hidden sm:inline">
                {isExportingPdf && pdfExportProgress
                  ? t(
                      `מייצא ${pdfExportProgress.current}/${pdfExportProgress.total}...`,
                      `Exporting ${pdfExportProgress.current}/${pdfExportProgress.total}...`,
                    )
                  : t('ייצוא', 'Export')}
              </span>
            </button>

            {exportMenuOpen && (
              <div className="absolute start-0 top-full mt-1.5 z-50 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-2 text-start space-y-1.5">
                <div className="px-2 pt-1 pb-1.5 border-b border-[#EFECE4] dark:border-[#233B32] flex items-center justify-between">
                  <p className="text-[11px] font-bold text-[#093626] dark:text-[#A3E635]">
                    {t('ייצוא A4', 'A4 Export')}
                  </p>
                  <span className="text-[10px] font-mono-num text-[#5C6F65] dark:text-[#9AB1A6]">
                    PDF · PNG
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => {
                    void handleExportCurrentPagePdf();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] bg-[#F5F9EE] dark:bg-[#193529] hover:bg-[#E9F2DD] dark:hover:bg-[#214535] border border-[#DCEBC8] dark:border-[#34614A] cursor-pointer transition-colors disabled:opacity-50"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <FileDown className="w-4 h-4 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />
                    <span className="truncate">
                      {t('עמוד נוכחי (PDF)', 'Current page (PDF)')}
                    </span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#0D1A15] border border-[#C5DCA4] dark:border-[#34614A] text-[10px] font-bold text-[#093626] dark:text-[#A3E635] shrink-0 tabular-nums">
                    {t(`עמ׳ ${safeIndex + 1}`, `p.${safeIndex + 1}`)}
                  </span>
                </button>

                <div className="rounded-xl border border-[#ECE6DA] dark:border-[#233B32] bg-[#FCFBF8] dark:bg-[#0D1A15] p-1 space-y-1">
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={() => {
                      void handleExportFullNotebookPdf();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#EFECE4]/70 dark:hover:bg-[#1A3028] cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <BookOpen className="w-4 h-4 text-[#093626] dark:text-[#A3E635] shrink-0" />
                      <span className="truncate">
                        {t('כל המחברת (PDF)', 'Full notebook (PDF)')}
                      </span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-[#E9F2DD] dark:bg-[#193529] text-[10px] font-bold text-[#093626] dark:text-[#A3E635] shrink-0 tabular-nums">
                      {pages.length}{' '}
                      {pages.length === 1 ? t('עמוד', 'pg') : t('עמודים', 'pgs')}
                    </span>
                  </button>

                  {activeNb && (activeNb.topics?.length || 0) > 1 && (
                    <button
                      type="button"
                      disabled={isExportingPdf}
                      onClick={() => {
                        void handleExportSubNotebookPdf();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] bg-[#F5F9EE]/70 dark:bg-[#193529]/70 hover:bg-[#E9F2DD] dark:hover:bg-[#214535] border border-[#DCEBC8] dark:border-[#34614A] cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileDown className="w-4 h-4 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />
                        <span className="truncate">
                          {t(
                            `כל ה${activeNb.title} (PDF מאוחד)`,
                            `All ${activeNb.title} (Unified PDF)`,
                          )}
                        </span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#0D1A15] border border-[#C5DCA4] dark:border-[#34614A] text-[10px] font-bold text-[#093626] dark:text-[#A3E635] shrink-0 tabular-nums">
                        {activeSubNotebookTotalPages} {t('עמ׳', 'pgs')}
                      </span>
                    </button>
                  )}

                  {(pages.length > 1 || activeSubNotebookTotalPages > 1) && (
                    <label className="flex items-center gap-2 px-2.5 py-1 text-[11px] text-[#4B5E55] dark:text-[#B4C8BE] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includePdfCoverPage}
                        onChange={(e) => setIncludePdfCoverPage(e.target.checked)}
                        className="w-3.5 h-3.5 rounded accent-[#093626] dark:accent-[#A3E635] cursor-pointer"
                      />
                      <span>{t('דף שער ותוכן עניינים', 'Cover page & TOC')}</span>
                    </label>
                  )}
                </div>

                <div className="border-t border-[#EFECE4] dark:border-[#233B32] pt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      void exportNotebookPageAsPng(course.title, currentPage, dnaStore, resolvedPaper);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6]" />
                    <span>{t('תמונת A4 (PNG)', 'Clean A4 PNG')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      exportNotebookPageAsPdf();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6]" />
                    <span>{t('הדפסה ישירה', 'Direct print')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Consolidated Insert / Capture Popover (Import PDF, Audio Sync, Scan Board) */}
          <div ref={insertMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setInsertMenuOpen((v) => !v);
                setExportMenuOpen(false);
                setPageMenuOpen(false);
                setZoomMenuOpen(false);
              }}
              title={t('הוסף למחברת: ייבא PDF, הקלטת הרצאה או סריקת לוח', 'Insert: Import PDF, Audio Sync, or Scan Board')}
              className={`relative flex items-center gap-1.5 px-2.5 py-1.5 h-9 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors shrink-0 ${
                insertMenuOpen || audioBarOpen
                  ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                  : 'bg-white/85 hover:bg-white border-[#DFD8CA] text-[#112A20] dark:bg-[#152721] dark:hover:bg-[#1C332B] dark:border-[#2A453B] dark:text-[#EAF3EE]'
              }`}
            >
              <Plus className={`w-3.5 h-3.5 ${insertMenuOpen || audioBarOpen ? 'text-[#A3E635] dark:text-[#093626]' : 'text-[#093626] dark:text-[#A3E635]'}`} />
              <span className="hidden sm:inline">{t('הוסף', 'Insert')}</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
              {(currentPage.audioRecordings?.length ?? 0) > 0 && (
                <span className="w-2 h-2 rounded-full bg-[#84CC16] ring-2 ring-white dark:ring-[#0E1C17] absolute -top-0.5 -end-0.5" />
              )}
            </button>

            {insertMenuOpen && (
              <div className="absolute start-0 top-full mt-1.5 z-50 w-56 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-1.5 text-start space-y-0.5">
                <button
                  type="button"
                  disabled={isImportingPdf}
                  onClick={() => {
                    setInsertMenuOpen(false);
                    pdfBgInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer disabled:opacity-50"
                >
                  <FileUp className="w-4 h-4 text-[#093626] dark:text-[#A3E635] shrink-0" />
                  <span>{isImportingPdf ? t('מייבא PDF...', 'Importing PDF...') : t('ייבא PDF לכתיבה', 'Import PDF Slides')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setInsertMenuOpen(false);
                    setAudioBarOpen((v) => !v);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    audioBarOpen
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                      : 'text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Mic className="w-4 h-4 text-[#093626] dark:text-[#A3E635] shrink-0" />
                    <span>{t('הקלטת הרצאה', 'Audio-to-Ink Sync')}</span>
                  </span>
                  {(currentPage.audioRecordings?.length ?? 0) > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#E9F2DD] dark:bg-[#193529] text-[10px] font-mono-num font-bold text-[#4D7C0F] dark:text-[#A3E635]">
                      {currentPage.audioRecordings!.length}
                    </span>
                  )}
                </button>

                {onOpenBoardScanner && (
                  <button
                    type="button"
                    onClick={() => {
                      setInsertMenuOpen(false);
                      onOpenBoardScanner();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[#093626] dark:text-[#A3E635] shrink-0" />
                    <span>{t('סרוק לוח / דף', 'Scan Board / Page')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!canUnifiedUndo}
            onClick={handleUnifiedUndo}
            title={t('בטל (Ctrl+Z)', 'Undo (Ctrl+Z)')}
            aria-label={t('בטל', 'Undo')}
            className="w-8 h-8 rounded-lg hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] text-[#4B5E55] dark:text-[#B4C8BE] disabled:opacity-35 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canUnifiedRedo}
            onClick={handleUnifiedRedo}
            title={t('בצע שוב (Ctrl+Y)', 'Redo (Ctrl+Y)')}
            aria-label={t('בצע שוב', 'Redo')}
            className="hidden sm:flex w-8 h-8 rounded-lg hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] text-[#4B5E55] dark:text-[#B4C8BE] disabled:opacity-35 items-center justify-center cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <span className="hidden md:inline-block h-5 w-px bg-[#E2DDD0] dark:bg-[#243D33] mx-0.5" />

          {/* Clean Icon-Only View Controls: Split View, Pages & Templates, Zen Mode */}
          <button
            type="button"
            onClick={() => setSplitViewOpen((v) => !v)}
            title={t('פיצול מסך: דף עיון או PDF לצד הכתיבה', 'Split view: reference page or PDF beside writing')}
            aria-label={t('פיצול מסך', 'Split view')}
            aria-pressed={splitViewOpen}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
              splitViewOpen
                ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                : 'bg-white/85 hover:bg-white border-[#DFD8CA] text-[#112A20] dark:bg-[#152721] dark:hover:bg-[#1C332B] dark:border-[#2A453B] dark:text-[#EAF3EE]'
            }`}
          >
            <Columns2 className={`w-3.5 h-3.5 ${splitViewOpen ? 'text-[#A3E635] dark:text-[#093626]' : 'text-[#093626] dark:text-[#A3E635]'}`} />
          </button>

          <button
            type="button"
            onClick={() => setPagesDrawerOpen(true)}
            title={t('מגירת דפים ותבניות (שורות / משבצות / נקודות / קורנל)', 'Pages & templates drawer (lined / grid / dotted / cornell)')}
            aria-label={t('דפים ותבניות', 'Pages & templates')}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
              pagesDrawerOpen
                ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                : 'bg-white/85 hover:bg-white border-[#DFD8CA] text-[#112A20] dark:bg-[#152721] dark:hover:bg-[#1C332B] dark:border-[#2A453B] dark:text-[#EAF3EE]'
            }`}
          >
            <LayoutGrid className={`w-3.5 h-3.5 ${pagesDrawerOpen ? 'text-[#A3E635] dark:text-[#093626]' : 'text-[#093626] dark:text-[#A3E635]'}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              setAssistantOpen(false);
              setIsFullscreen(true);
            }}
            title={t('מצב זן נקי לכתיבה (מסך מלא)', 'Distraction-free Zen Writing Mode')}
            aria-label={t('מצב זן / מיקוד', 'Zen Focus Mode')}
            className="w-9 h-9 rounded-xl bg-white/85 hover:bg-white dark:bg-[#152721] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#2A453B] text-[#112A20] dark:text-[#EAF3EE] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
          </button>

          {/* A4 Page Spec & Live Paper Template Picker */}
          <div className="hidden md:flex items-center gap-1">
            <span className="px-2 py-0.5 rounded-lg bg-[#EFECE3] dark:bg-[#1A3028] text-[11px] font-mono-num font-bold text-[#364A40] dark:text-[#C4D6CD]">
              A4
            </span>
            <PaperSettingsPicker
              value={resolvedPaper}
              notebookTitle={activeNb?.title}
              compact={true}
              placement="down"
              onChange={(nextSettings) =>
                commitPageUpdate((p) => ({
                  ...p,
                  paperStyle: nextSettings.style,
                  paperSettings: nextSettings,
                }))
              }
              onApplyAsNotebookDefault={
                activeNb && onUpdateSubNotebookDefaultPaper
                  ? (nextSettings) => {
                      onUpdateSubNotebookDefaultPaper(course.id, activeNb.id, nextSettings);
                      commitPageUpdate((p) => ({
                        ...p,
                        paperStyle: nextSettings.style,
                        paperSettings: nextSettings,
                      }));
                    }
                  : undefined
              }
            />
          </div>
        </div>

        {/* Center Cluster: Course Link + Editable Page Title */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('course-detail')}
            title={t(`פתח נושאי הקורס: ${course.title}`, `Open course topics: ${course.title}`)}
            className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EFECE3]/80 dark:hover:bg-[#1A3028] text-xs font-semibold text-[#52675D] dark:text-[#9AB1A6] max-w-[140px] truncate cursor-pointer shrink-0"
          >
            <span className="truncate">{course.title}</span>
            <span aria-hidden="true" className="text-[#94A39B] dark:text-[#5B756A]">/</span>
          </button>
          {isEditingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = titleDraft.trim();
                if (cleaned) {
                  commitPageUpdate((p) => ({ ...p, title: cleaned }));
                  if (safeIndex === 0 && activeNb && activeTopic && onUpdateTopic) {
                    onUpdateTopic(course.id, activeNb.id, activeTopic.id, { title: cleaned });
                  }
                }
                setIsEditingTitle(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                autoFocus
                className="w-36 sm:w-56 rounded-lg border border-[#84CC16] bg-white dark:bg-[#0D1A15] px-2.5 py-1 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[11px] font-semibold cursor-pointer"
              >
                {t('שמור', 'Save')}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(currentPage.title);
                setIsEditingTitle(true);
              }}
              title={t('לחצו לעריכת כותרת הדף', 'Click to edit page title')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl hover:bg-[#EFECE3]/80 dark:hover:bg-[#1A3028] text-xs sm:text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate max-w-[160px] sm:max-w-[260px] cursor-pointer"
            >
              <span className="truncate">{currentPage.title || course.title}</span>
              <Pencil className="w-3 h-3 text-[#6B7280] dark:text-[#9AB1A6] shrink-0" />
            </button>
          )}

          {isRecordingVoice && (
            <button
              type="button"
              onClick={toggleVoiceRecording}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-[11px] font-semibold cursor-pointer shrink-0"
            >
              <MicOff className="w-3 h-3" />
              <span className="font-mono-num">{formatTimer(audioSeconds)}</span>
            </button>
          )}

          {!isRecordingVoice && (storageWarning || cloudSyncState === 'syncing' || isWritingInk) && (
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-[#586A61] dark:text-[#9AB1A6] shrink-0">
              {storageWarning
                ? t('אזהרת אחסון', 'Storage warning')
                : cloudSyncState === 'syncing'
                  ? t('מסנכרן...', 'Syncing...')
                  : t('שומר...', 'Saving...')}
            </span>
          )}

          {!isRecordingVoice &&
            (() => {
              const status = assessPageCloudBackupStatus(currentPage);
              if (status.isComplete) return null;
              const reasons: string[] = [];
              if (status.omittedPdfBackground) {
                reasons.push(t('רקע PDF כבד (>420KB)', 'large PDF background (>420KB)'));
              }
              if (status.omittedImageCount > 0) {
                reasons.push(
                  t(`${status.omittedImageCount} תמונות כבדות`, `${status.omittedImageCount} large images`),
                );
              }
              if (status.localOnlyAudioCount > 0) {
                reasons.push(
                  t(`${status.localOnlyAudioCount} הקלטות שמע`, `${status.localOnlyAudioCount} audio recordings`),
                );
              }
              return (
                <span
                  title={t(
                    `נשמר מקומית בלבד: ${reasons.join(', ')}. מומלץ לבצע "גיבוי מלא" ממסך הקורסים.`,
                    `Stored locally only: ${reasons.join(', ')}. Use "Full Backup" in My Courses to back up.`,
                  )}
                  className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200 text-[10px] font-semibold shrink-0"
                >
                  {t('מדיה מקומית בלבד', 'Local-only media')}
                </span>
              );
            })()}
        </div>

        {/* End Cluster: Read Ink + Assistant + Shortcuts + Brand */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleReadHandwrittenInk}
            disabled={isReadingInk}
            title={t('קרא ונתח כתב יד מהדף עם AI', 'Read & analyze page handwriting with AI')}
            className="px-2.5 py-1.5 h-9 rounded-xl bg-[#F1F6EB] hover:bg-[#E4EEDC] dark:bg-[#193529] dark:hover:bg-[#214535] border border-[#CFE0C9] dark:border-[#34614A] flex items-center gap-1.5 text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] cursor-pointer whitespace-nowrap"
          >
            <TwinSparkles className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {isReadingInk ? t('קורא...', 'Reading...') : t('קרא כתב', 'Read Ink')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsFullscreen(false);
              setLauncherHidden(false);
              setAssistantOpen((v) => !v);
            }}
            title={t('פתח את הסוכן Ink (קיצור: I)', 'Open Ink Agent (Shortcut: I)')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 h-9 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
              assistantOpen
                ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                : 'bg-[#E9F2DD] hover:bg-[#DCEBC8] border-[#C5DCA4] text-[#093626] dark:bg-[#193529] dark:hover:bg-[#214535] dark:border-[#34614A] dark:text-[#ECFDF5]'
            }`}
          >
            <InkCompanionAvatar
              state={inkFocusMode ? 'paused' : derivedInkState}
              behavior={isWritingInk || inkFocusMode ? 'quiet' : recentlyCompleted || celebration ? 'celebrate' : 'idle'}
              size="xs"
              reducedMotion={prefersReducedMotion}
            />
            <span className="hidden sm:inline">{t('הסוכן Ink', 'Ink')}</span>
          </button>

          <FocusTimerPill onFocusRunningChange={setFocusTimerRunning} />

          <div ref={pageMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setPageMenuOpen((v) => !v);
                setExportMenuOpen(false);
                setZoomMenuOpen(false);
              }}
              title={t('אפשרויות דף מתקדמות והיסטוריית גירסאות', 'Advanced page options & version history')}
              className={`w-8 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                pageMenuOpen
                  ? 'bg-[#093626] text-white dark:bg-[#A3E635] dark:text-[#093626]'
                  : 'text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#EFECE3] dark:hover:bg-[#1A3028]'
              }`}
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {pageMenuOpen && (
              <div
                className={`absolute end-0 top-full mt-1.5 z-50 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl text-start transition-all ${
                  pageMenuView === 'versions'
                    ? 'w-80 max-w-[calc(100vw-1.5rem)] p-3'
                    : 'w-60 p-1.5 space-y-0.5'
                }`}
              >
                {pageMenuView === 'main' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPageMenuView('versions')}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[#093626] dark:text-[#ECFDF5] bg-[#F5F9EE] dark:bg-[#193529] hover:bg-[#E9F2DD] dark:hover:bg-[#214535] border border-[#DCEBC8] dark:border-[#34614A] cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <History className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />
                        <span className="truncate">
                          {t('היסטוריית גירסאות ושחזור', 'Version history & restore')}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        {pageVersions.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#0D1A15] border border-[#C5DCA4] dark:border-[#34614A] text-[10px] font-bold text-[#093626] dark:text-[#A3E635] tabular-nums">
                            {pageVersions.length}
                          </span>
                        )}
                        {isRtl ? (
                          <ChevronLeft className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6]" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6]" />
                        )}
                      </span>
                    </button>

                    <div className="border-t border-[#EFECE4] dark:border-[#233B32] my-1" />

                    <button
                      type="button"
                      onClick={() => {
                        setPageMenuOpen(false);
                        commitPageUpdate((p) => ({ ...p, hasSimulation: !p.hasSimulation }));
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      <Shapes className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>
                        {currentPage.hasSimulation
                          ? t('הסתר סימולציה אינטראקטיבית', 'Hide interactive simulation')
                          : t('הצג סימולציה אינטראקטיבית', 'Show interactive simulation')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPageMenuOpen(false);
                        handleSketchCleanup();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>{t('נקה שרטוט ידני לצורות', 'Clean up sketches into shapes')}</span>
                    </button>
                    {onOpenExamMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setPageMenuOpen(false);
                          onOpenExamMode('cheatsheet');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] hover:bg-[#E9F2DD] dark:hover:bg-[#193529] cursor-pointer"
                      >
                        <Award className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('מצב מבחן ודף נוסחאות', 'Exam Mode & Formula Sheet')}</span>
                      </button>
                    )}
                    {onOpenQuickGuide && (
                      <button
                        type="button"
                        onClick={() => {
                          setPageMenuOpen(false);
                          onOpenQuickGuide();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                      >
                        <Keyboard className="w-3.5 h-3.5 text-[#4B5E55] dark:text-[#9AB1A6]" />
                        <span>{t('קיצורי מקלדת ומדריך', 'Keyboard shortcuts & guide')}</span>
                      </button>
                    )}
                    <div className="border-t border-[#EFECE4] dark:border-[#233B32] my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setPageMenuOpen(false);
                        handleClearCurrentPage();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('נקה דף לכתיבה מחדש', 'Clear page to blank')}</span>
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPageMenuOpen(false);
                          handleDeleteCurrentPage();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t('מחק דף זה', 'Delete this page')}</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFECE4] dark:border-[#233B32]">
                      <button
                        type="button"
                        onClick={() => setPageMenuView('main')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#4B5E55] dark:text-[#B4C8BE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                      >
                        {isRtl ? (
                          <ChevronRight className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronLeft className="w-3.5 h-3.5" />
                        )}
                        <span>{t('חזרה', 'Back')}</span>
                      </button>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <History className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />
                        <span className="text-xs font-bold text-[#093626] dark:text-[#EAF3EE] truncate">
                          {t('גירסאות העמוד', 'Page Versions')}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold text-[#6E7D75] dark:text-[#9AB1A6] tabular-nums">
                        {pageVersions.length}/{MAX_VERSIONS_PER_PAGE}
                      </span>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveManualPageVersion();
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={versionLabelDraft}
                        onChange={(e) => setVersionLabelDraft(e.target.value)}
                        maxLength={48}
                        placeholder={t('שם לגירסה (אופציונלי)...', 'Version label (optional)...')}
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-xl bg-[#FAF8F2] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#2A453B] text-xs text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#8A9991] dark:placeholder:text-[#6E887C] focus:outline-none focus:border-[#093626] dark:focus:border-[#A3E635]"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                        <span>{t('שמור', 'Save')}</span>
                      </button>
                    </form>

                    {pageVersions.length === 0 ? (
                      <div className="rounded-xl bg-[#FAF8F2] dark:bg-[#0D1A15] border border-dashed border-[#DFD8CA] dark:border-[#2A453B] px-3 py-5 text-center space-y-1.5">
                        <History className="w-5 h-5 text-[#8A9991] dark:text-[#7D978B] mx-auto" />
                        <p className="text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE]">
                          {t('עדיין אין גירסאות שמורות לעמוד זה', 'No saved versions for this page yet')}
                        </p>
                        <p className="text-[11px] text-[#5C6F65] dark:text-[#9AB1A6] leading-relaxed">
                          {t(
                            'שמרו נקודת גירסה ידנית למעלה, או המשיכו לערוך וגירסאות אוטומטיות יישמרו עבורכם.',
                            'Save a manual checkpoint above, or keep editing and automatic snapshots will appear here.',
                          )}
                        </p>
                      </div>
                    ) : (
                      <div className="max-h-72 overflow-y-auto space-y-1.5 pe-0.5">
                        {pageVersions.map((ver) => {
                          const triggerBadgeCls =
                            ver.trigger === 'manual'
                              ? 'bg-[#E9F2DD] text-[#093626] border-[#C5DCA4] dark:bg-[#193529] dark:text-[#A3E635] dark:border-[#34614A]'
                              : ver.trigger === 'before-clear' || ver.trigger === 'before-restore'
                              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/70'
                              : ver.trigger === 'before-ink-insert'
                              ? 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0] dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/70'
                              : 'bg-[#F4F1EA] text-[#4B5E55] border-[#E4DDD0] dark:bg-[#152721] dark:text-[#B4C8BE] dark:border-[#2A453B]';

                          const summaryParts: string[] = [];
                          if (ver.stats.strokeCount > 0) {
                            summaryParts.push(
                              t(`${ver.stats.strokeCount} משיכות`, `${ver.stats.strokeCount} strokes`),
                            );
                          }
                          if (ver.stats.objectCount > 0) {
                            summaryParts.push(
                              t(`${ver.stats.objectCount} אובייקטים`, `${ver.stats.objectCount} objects`),
                            );
                          }
                          if (ver.stats.noteCount > 0) {
                            summaryParts.push(
                              t(`${ver.stats.noteCount} הערות`, `${ver.stats.noteCount} notes`),
                            );
                          }
                          if (ver.stats.shapeCount > 0) {
                            summaryParts.push(
                              t(`${ver.stats.shapeCount} צורות`, `${ver.stats.shapeCount} shapes`),
                            );
                          }

                          return (
                            <div
                              key={ver.id}
                              className="rounded-xl border border-[#ECE6DA] dark:border-[#233B32] bg-[#FCFBF8] dark:bg-[#0D1A15] hover:border-[#C5DCA4] dark:hover:border-[#84CC16] p-2.5 transition-colors space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`inline-block px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${triggerBadgeCls}`}
                                    >
                                      {formatVersionTriggerLabel(ver.trigger, lang)}
                                    </span>
                                    <span className="text-[10px] text-[#6E7D75] dark:text-[#9AB1A6] tabular-nums">
                                      {formatVersionTimestamp(ver.createdAt, lang)}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] truncate">
                                    {ver.label || ver.title || t('עמוד ללא כותרת', 'Untitled page')}
                                  </p>
                                  <p className="text-[10px] text-[#5C6F65] dark:text-[#9AB1A6] truncate">
                                    {summaryParts.length > 0
                                      ? summaryParts.join(' · ')
                                      : t('עמוד ריק', 'Blank page')}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleRestorePageVersion(ver)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E9F2DD] dark:bg-[#193529] hover:bg-[#093626] dark:hover:bg-[#A3E635] text-[#093626] dark:text-[#ECFDF5] hover:text-white dark:hover:text-[#093626] text-[11px] font-semibold cursor-pointer transition-colors"
                                    title={t('שחזר עמוד למצב זה', 'Restore page to this version')}
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>{t('שחזר', 'Restore')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePageVersion(ver.id)}
                                    className="w-6 h-6 rounded-lg text-[#8A9991] hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center justify-center cursor-pointer transition-colors"
                                    title={t('מחק גירסה זו', 'Delete this version')}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <p className="text-[10px] text-[#6E7D75] dark:text-[#9AB1A6] leading-snug pt-1 border-t border-[#EFECE4] dark:border-[#233B32]">
                      {t(
                        'שחזור גירסה שומר אוטומטית גיבוי של מצב העמוד הנוכחי לפני ההחלפה.',
                        'Restoring automatically backs up the current page state first.',
                      )}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <span className="hidden xl:inline-flex items-center gap-1.5 ps-1 text-xs font-extrabold text-[#093626] dark:text-[#EAF3EE]">
            <KetavLogoMark className="w-4 h-4" />
            <span>Ketav-Li</span>
          </span>
        </div>
      </header>
      )}

      {/* Compact Lecture / Recitation Quick-Switch Bar (הרצאה 1, הרצאה 2, הרצאה 3 / תרגול 1, תרגול 2...) */}
      {!isFullscreen && activeNb && course.notebooks && course.notebooks.length > 0 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="h-9 bg-[#F4F1EA]/90 dark:bg-[#10201A]/90 backdrop-blur-md border-b border-[#E5DFD2] dark:border-[#243D33] px-2.5 sm:px-4 flex items-center gap-2 overflow-x-auto shrink-0 no-print transition-colors"
        >
          {/* Sub-notebook switcher (הרצאות / תרגולים) */}
          {course.notebooks.length > 1 && onSelectHierarchy && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EAE5D9] dark:bg-[#0B1512] shrink-0">
              {course.notebooks.map((nb) => {
                const isSelectedNb = nb.id === activeNb.id;
                return (
                  <button
                    key={nb.id}
                    type="button"
                    onClick={() => onSelectHierarchy(course.id, nb.id, nb.activeTopicId, 0)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      isSelectedNb
                        ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] shadow-2xs'
                        : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-[#EAF3EE]'
                    }`}
                  >
                    {nb.title}
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-4 w-px bg-[#DDD6C7] dark:bg-[#2A453B] shrink-0" />

          {/* Lecture / Recitation tabs inside the active sub-notebook */}
          <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto">
            {activeNb.topics.map((topicItem) => {
              const isSelectedTopic = topicItem.id === activeTopic?.id;
              const pageCnt = Math.max(1, topicItem.pages.length);
              return (
                <button
                  key={topicItem.id}
                  type="button"
                  onClick={() => {
                    if (onSelectHierarchy && !isSelectedTopic) {
                      onSelectHierarchy(course.id, activeNb.id, topicItem.id, 0);
                      window.requestAnimationFrame(() => {
                        paperScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      });
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    isSelectedTopic
                      ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] shadow-2xs'
                      : 'bg-white/70 dark:bg-[#152721] hover:bg-white dark:hover:bg-[#1C332B] text-[#2F4339] dark:text-[#D5E4DC] border border-[#E2DACB] dark:border-[#2A453B]'
                  }`}
                >
                  <span className="max-w-[160px] truncate">{topicItem.title}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-mono-num ${
                      isSelectedTopic
                        ? 'bg-white/15 dark:bg-[#093626]/15 text-[#D9F99D] dark:text-[#093626]'
                        : 'bg-[#F0ECE2] dark:bg-[#0D1A15] text-[#5C6F65] dark:text-[#9AB1A6]'
                    }`}
                  >
                    {pageCnt} {t('עמ׳', 'p.')}
                  </span>
                </button>
              );
            })}

            {onAddTopic && (
              <button
                type="button"
                onClick={handleQuickAddNextTopic}
                title={
                  activeNb.coverKind === 'recitations'
                    ? t('הוסף תרגול חדש (עם 3 עמודים רציפים)', 'Add new recitation (with 3 continuous pages)')
                    : t('הוסף הרצאה חדשה (עם 3 עמודים רציפים)', 'Add new lecture (with 3 continuous pages)')
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-[#A3C572] dark:border-[#34614A] bg-[#F5F9EE] dark:bg-[#193529] hover:bg-[#E9F2DD] dark:hover:bg-[#214535] text-[#093626] dark:text-[#ECFDF5] text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3 h-3 text-[#4D7C0F] dark:text-[#A3E635]" />
                <span>
                  {activeNb.coverKind === 'recitations'
                    ? t(`תרגול ${activeNb.topics.length + 1}`, `Recitation ${activeNb.topics.length + 1}`)
                    : activeNb.coverKind === 'lectures'
                      ? t(`הרצאה ${activeNb.topics.length + 1}`, `Lecture ${activeNb.topics.length + 1}`)
                      : t(`${activeNb.title} ${activeNb.topics.length + 1}`, `${activeNb.title} ${activeNb.topics.length + 1}`)}
                </span>
              </button>
            )}
          </div>

          {/* Smart Margin Marks (? / ! / ★) Quick Index & Pinning */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMarginMarksOpen((v) => !v)}
              title={t('אינדקס סימני שוליים (? שאלות פתוחות / ★ חשוב למבחן)', 'Smart Margin Marks Index (? questions / ★ exam points)')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                marginMarksOpen
                  ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626]'
                  : courseMarginMarks.length > 0
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                    : 'bg-white/80 dark:bg-[#152721] border-[#DFD8CA] dark:border-[#2A453B] text-[#4B5E55] dark:text-[#9AB1A6]'
              }`}
            >
              <span>? / ★</span>
              <span className="font-mono-num">{courseMarginMarks.length}</span>
            </button>
          </div>
        </div>
      )}

      {/* Smart Margin Marks Floating Drawer */}
      {marginMarksOpen && !isFullscreen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute end-3 top-[96px] z-50 w-80 max-w-[calc(100vw-1.5rem)] max-h-[62dvh] flex flex-col rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl overflow-hidden no-print text-start"
        >
          <div className="px-3.5 py-2.5 border-b border-[#EFECE4] dark:border-[#243D33] bg-[#FAF8F2] dark:bg-[#14251F] flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-[#093626] dark:text-[#F0F7F3]">
                {t('סימני שוליים חכמים (? / ! / ★)', 'Smart Margin Marks (? / ! / ★)')}
              </p>
              <p className="text-[10px] text-[#586A61] dark:text-[#9AB1A6]">
                {t(
                  `${pageMarginMarks.length} בדף זה · ${courseMarginMarks.length} בכל הקורס`,
                  `${pageMarginMarks.length} on this page · ${courseMarginMarks.length} across course`,
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMarginMarksOpen(false)}
              className="p-1 rounded-lg hover:bg-[#EFECE4] dark:hover:bg-[#1C332B] text-[#586A61] dark:text-[#9AB1A6] cursor-pointer"
              aria-label={t('סגור', 'Close')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 1-Tap Pin Controls for Current Page */}
          <div className="px-3 py-2 border-b border-[#EFECE4] dark:border-[#243D33] flex items-center gap-1.5 bg-white dark:bg-[#0F1E18]">
            <button
              type="button"
              onClick={() => handleQuickPinMarginMark('question')}
              className="flex-1 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] font-bold cursor-pointer"
            >
              {t('+ ? שאלה', '+ ? Question')}
            </button>
            <button
              type="button"
              onClick={() => handleQuickPinMarginMark('important')}
              className="flex-1 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 text-[11px] font-bold cursor-pointer"
            >
              {t('+ ! חשוב', '+ ! Key')}
            </button>
            <button
              type="button"
              onClick={() => handleQuickPinMarginMark('star')}
              className="flex-1 py-1.5 rounded-lg bg-[#ECFCCB] hover:bg-[#D9F99D] dark:bg-[#1E3B2E] border border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] text-[11px] font-bold cursor-pointer"
            >
              {t('+ ★ למבחן', '+ ★ Exam')}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {courseMarginMarks.length === 0 ? (
              <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] text-center py-6 px-2">
                {t(
                  'סמנו ? או ★ בשוליים עם העט, כתבו שאלה עם ?, או לחצו על אחד הכפתורים למעלה כדי לרכז נקודות חזרה למבחן.',
                  'Draw ? or ★ in the margin, write a question ending with ?, or pin one above to build your exam review index.',
                )}
              </p>
            ) : (
              courseMarginMarks.map((mark) => {
                const iconChar = mark.kind === 'star' ? '★' : mark.kind === 'question' ? '?' : '!';
                const badgeClass =
                  mark.kind === 'star'
                    ? 'bg-[#ECFCCB] text-[#3F6212] border-[#84CC16]'
                    : mark.kind === 'question'
                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                      : 'bg-red-50 text-red-700 border-red-300';
                return (
                  <div
                    key={mark.id}
                    className="rounded-xl border border-[#EAE4D7] dark:border-[#243D33] bg-[#FCFBF8] dark:bg-[#152721] p-2 space-y-1.5"
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`w-5 h-5 rounded-md border text-[11px] font-extrabold flex items-center justify-center shrink-0 ${badgeClass}`}
                      >
                        {iconChar}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-[#0B2A1E] dark:text-[#F0F7F3] line-clamp-2">
                          {mark.excerpt || mark.pageTitle}
                        </p>
                        <p className="text-[10px] text-[#5C6F65] dark:text-[#9AB1A6] truncate">
                          {mark.topicTitle} · {t(`עמ׳ ${mark.pageIndex + 1}`, `p.${mark.pageIndex + 1}`)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMarginMarksOpen(false);
                          if (onSelectHierarchy) {
                            onSelectHierarchy(mark.courseId, mark.notebookId, mark.topicId, mark.pageIndex);
                          } else {
                            handleSwitchPage(mark.pageIndex);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-[#EFECE3] dark:bg-[#1C332B] text-[#093626] dark:text-[#EAF3EE] text-[10px] font-bold cursor-pointer"
                      >
                        {t('קפוץ לעמוד', 'Jump to page')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMarginMarksOpen(false);
                          setAssistantOpen(true);
                          void askCompanion(
                            t(
                              `עזור לי להבהיר ולהשלים את הנקודה המסומנת (${iconChar}) מתוך "${mark.topicTitle}": ${mark.excerpt || mark.pageTitle}`,
                              `Help me clarify and resolve this marked (${iconChar}) point from "${mark.topicTitle}": ${mark.excerpt || mark.pageTitle}`,
                            ),
                            'explain',
                          );
                        }}
                        className="px-2 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[10px] font-bold cursor-pointer"
                      >
                        {t('פתור עם Ink ✦', 'Resolve with Ink ✦')}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Main Immersive A4 Portrait Workspace + Floating Ink Orbit Rail */}
      <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        {(intelligenceToast || insertUndoSnapshot) && (
          <div className="mx-auto mt-2 z-30 max-w-xl bg-[#E9F2DD]/95 backdrop-blur-md border border-[#B8D78A] rounded-xl px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1E3B14] shadow-sm no-print">
            <span>
              {intelligenceToast ||
                t(
                  `נוסף למחברת: "${insertUndoSnapshot?.label}"`,
                  `Added to notebook: "${insertUndoSnapshot?.label}"`,
                )}
            </span>
            <div className="flex items-center gap-3">
              {insertUndoSnapshot && (
                <button
                  type="button"
                  onClick={handleUndoLastInsert}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#093626] text-white text-[11px] font-semibold hover:bg-[#0D4A35] cursor-pointer"
                >
                  <Undo2 className="w-3 h-3 text-[#A3E635]" />
                  <span>{t('בטל הכנסה (Undo)', 'Undo Insert')}</span>
                </button>
              )}
              {intelligenceToast && (
                <button
                  type="button"
                  onClick={() => setIntelligenceToast(null)}
                  className="text-[#4B5E55] hover:text-[#112A20] cursor-pointer"
                >
                  {t('סגור', 'Dismiss')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* First-Time Ink Gesture Lasso Guided Tutorial Sequence */}
        {lassoTutorialStep && (
          <InkGestureTutorialOverlay
            step={lassoTutorialStep}
            hasActiveSelection={Boolean(inkGestureSession)}
            reducedMotion={prefersReducedMotion}
            onStepChange={(next) => setLassoTutorialStep(next)}
            onDismiss={markLassoTutorialDone}
            onComplete={() => {
              markLassoTutorialDone();
              setIntelligenceToast(
                t(
                  'כלי הלאסו מוכן — הקף כל נוסחה או הערה כדי להפעיל עזרת AI.',
                  'Lasso ready — circle any note or formula to trigger AI assistance.',
                ),
              );
            }}
          />
        )}

        {/* Ink Orbit Translucent Floating Glass Rail (with Living Ink Assistant in free margin) */}
        <InkOrbitToolbar
          activeTool={activeTool}
          onSelectTool={(nextTool) => {
            setActiveTool(nextTool);
            if (nextTool !== 'text') setAutoEditObjectId(null);
          }}
          lassoTutorialActive={Boolean(lassoTutorialStep)}
          onStartLassoTutorial={handleStartLassoTutorial}
          activeColor={rawActiveColor}
          onSelectColor={handleSelectActiveColor}
          activeWidth={activeWidth}
          onChangeWidth={handleChangeActiveWidth}
          stabilizationLevel={stabilizationLevel}
          onChangeStabilizationLevel={handleChangeStabilizationLevel}
          isWritingInk={isWritingInk}
          onApplyFavoritePreset={(preset) => {
            setActiveTool(preset.tool);
            if (preset.tool === 'highlighter') {
              setHighlighterColor(preset.color);
              setHighlighterWidth(preset.width);
            } else {
              setPenColor(preset.color);
              setPenWidth(preset.width);
            }
          }}
          quickColors={isHighlighterTool ? HIGHLIGHTER_QUICK_COLORS : PEN_QUICK_COLORS}
          penColors={PEN_QUICK_COLORS}
          highlighterColors={HIGHLIGHTER_QUICK_COLORS}
          extendedColors={EXTENDED_INK_COLORS}
          customColors={customColors}
          onAddCustomColor={handleAddCustomColor}
          canUndo={canUnifiedUndo}
          onUndo={handleUnifiedUndo}
          canRedo={canUnifiedRedo}
          onRedo={handleUnifiedRedo}
          railEdge={railEdge}
          onToggleEdge={() => setRailEdge((e) => (e === 'left' ? 'right' : 'left'))}
          collapsed={railCollapsed}
          onToggleCollapsed={() => setRailCollapsed((c) => !c)}
          palmRejection={palmRejection}
          onTogglePalmRejection={() => {
            setPalmRejection((v) => {
              const next = !v;
              setIntelligenceToast(
                next
                  ? t(
                      'נעילת עט חכם הופעלה — מגע אצבע מיועד לגלילה בלבד.',
                      'Stylus-Only lock enabled — finger touch now scrolls only.',
                    )
                  : t(
                      'ציור במגע אצבע הופעל מחדש.',
                      'Finger touch drawing re-enabled.',
                    ),
              );
              return next;
            });
          }}
          holdToSnapEnabled={holdToSnapEnabled}
          onToggleHoldToSnap={() => {
            setHoldToSnapEnabled((v) => {
              const next = !v;
              setIntelligenceToast(
                next
                  ? t('החלקת צורות ויישור זוויות (650ms) הופעלה.', 'Hold-to-Snap shapes & angle lock (650ms) enabled.')
                  : t('החלקת צורות בהשהיה כובתה — כתיבה חופשית לחלוטין.', 'Hold-to-Snap shapes disabled for pure freehand writing.'),
              );
              return next;
            });
          }}
          isRecordingVoice={isRecordingVoice}
          onToggleVoice={toggleVoiceRecording}
          paperSettings={resolvedPaper}
          onChangePaperStyle={(style) =>
            commitPageUpdate((p) => ({
              ...p,
              paperStyle: style,
              paperSettings: { ...resolvedPaper, style },
            }))
          }
          onSketchCleanup={handleSketchCleanup}
          onAlignInkToLines={() => {
            const aligned = canvasHandleRef.current?.alignStrokesToRuledLines(lineStepPx) ?? 0;
            setIntelligenceToast(
              aligned > 0
                ? t(
                    `יושרו ${aligned} שורות כתב יד אל קווי המחברת (ניתן לבטל ב-Undo).`,
                    `Aligned ${aligned} handwritten line(s) to the notebook rules (Undo available).`,
                  )
                : t(
                    'שורות כתב היד כבר מיושרות על קווי הדף.',
                    'Your handwritten lines are already aligned to the page rules.',
                  ),
            );
          }}
          onInsertImage={() => imageInputRef.current?.click()}
          onInsertFormula={() =>
            insertObjectOnPage({
              kind: 'formula',
              x: 200,
              y: 260,
              width: 390,
              height: 68,
              formula: 'θ_{t+1} = θ_t − α∇L(θ_t)',
            })
          }
          onInsertTable={() =>
            insertObjectOnPage({
              kind: 'table',
              x: 210,
              y: 660,
              width: 380,
              height: 92,
              tableHeaders: ['t', '0', '1', '2', '3'],
              tableRows: [['L(θt)', '2.84', '1.67', '1.02', '0.96']],
            })
          }
          onInsertChart={() =>
            insertObjectOnPage({
              kind: 'chart',
              x: 205,
              y: 440,
              width: 390,
              height: 196,
              chartTitle: 'L(θ)',
              chartXLabel: 'θ',
              chartType: 'curve',
              chartPoints: [
                { x: 0, y: 2.84 },
                { x: 1, y: 1.67 },
                { x: 2, y: 1.02 },
                { x: 3, y: 0.96 },
              ],
            })
          }
          onInsertAttachment={() => attachmentInputRef.current?.click()}
          onInsertTextBox={() =>
            insertObjectOnPage(
              {
                kind: 'text',
                x: 150,
                y: 340,
                width: 360,
                height: 92,
                text: '',
                color: penColor,
                usePersonalInk: true,
              },
              true,
            )
          }
        />

        {/* Living Ink Companion + Subtle Proactive Margin Whisper docked calmly in free bottom-start desk margin */}
        {!assistantOpen && !isFullscreen && !formulaSelected && !inkGestureSession && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="hidden sm:flex flex-col items-start gap-2.5 absolute bottom-3 start-4 z-35 pointer-events-auto no-print"
          >
            {activeNotebookWhisper &&
              !isWritingInk &&
              !inkFocusMode &&
              !focusTimerRunning &&
              !recentlyCompleted &&
              !celebration &&
              !isLoadingAi &&
              !isReadingInk && (
                <NotebookProactiveWhisper
                  whisper={activeNotebookWhisper}
                  onEnrichWithAi={(whisper) => {
                    setIsFullscreen(false);
                    setLauncherHidden(false);
                    setAssistantOpen(true);
                    void sendToInkAgent({
                      text: whisper.aiEnrichPrompt,
                      actionType: 'chat',
                    });
                  }}
                  onRunLocalAction={(whisper) => {
                    if (whisper.primaryActionKind === 'practice') {
                      onPracticeFromPage(
                        course.id,
                        getCompiledPageNotes(),
                        whisper.targetWeakConcept || activeTopic?.title || currentPage.title,
                        whisper.targetWeakConcept,
                      );
                    } else if (whisper.primaryActionKind === 'exam-cheatsheet') {
                      onOpenExamMode?.('cheatsheet');
                    } else if (whisper.primaryActionKind === 'exam-flashcards') {
                      onOpenExamMode?.('flashcards');
                    } else if (whisper.primaryActionKind === 'exam-mock') {
                      onOpenExamMode?.('exam');
                    }
                  }}
                  onSnooze={(id) => onSnoozeProactiveInsight?.(id)}
                  onDismiss={(id) => onDismissProactiveInsight?.(id)}
                  onMuteNotebookWhispers={() => onSetQuietNotebookWhispers?.(true)}
                />
              )}

            <LivingInkCompanion
              behavior={
                isWritingInk || inkFocusMode
                  ? 'quiet'
                  : recentlyCompleted || celebration
                    ? 'celebrate'
                    : isLoadingAi || isReadingInk
                      ? 'context'
                      : 'idle'
              }
              inkState={derivedInkState}
              size="sm"
              peekDirection={isRtl ? 'left' : 'right'}
              message={
                recentlyCompleted || celebration
                  ? celebration?.message || t('כל הכבוד!', 'Great job!')
                  : isWritingInk
                    ? t('שקט בזמן שאתה כותב', 'Quiet while you write')
                    : t('מוכן לעזור בשולי הדף', 'Ready in free margin')
              }
              forceBubble={Boolean(recentlyCompleted || celebration)}
              actions={[
                {
                  id: 'orbit-open-ink',
                  label: t('פתח שיחה עם Ink', 'Chat with Ink'),
                  primary: true,
                  onClick: () => {
                    setIsFullscreen(false);
                    setLauncherHidden(false);
                    setAssistantOpen(true);
                  },
                },
                ...(proactiveStore?.preferences.quietNotebookWhispers && onSetQuietNotebookWhispers
                  ? [
                      {
                        id: 'unmute-notebook-whispers',
                        label: t('הפעל רמזי מחברת', 'Enable hints'),
                        onClick: () => onSetQuietNotebookWhispers(false),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        )}

        {/* Draggable Dual-Notebook Split Container (Side-by-Side OR Top-to-Bottom, iPad Touch-Friendly) */}
        <div
          ref={splitContainerRef}
          className={
            splitViewOpen
              ? `flex-1 flex ${
                  splitOrientation === 'vertical'
                    ? splitSwapped
                      ? 'flex-col-reverse'
                      : 'flex-col'
                    : splitSwapped
                      ? 'flex-row-reverse'
                      : 'flex-row'
                } min-h-0 min-w-0 overflow-hidden px-1.5 sm:px-2.5 pt-1.5 ${
                  isDraggingSplit ? 'select-none' : ''
                }`
              : 'flex-1 flex min-h-0 overflow-hidden'
          }
        >
          {splitViewOpen && (
            <>
              <NotebookSplitPane
                course={course}
                allCourses={allCourses}
                pages={pages}
                activePageIndex={safeIndex}
                activeNotebookId={activeNb?.id}
                activeTopicId={activeTopic?.id}
                materials={course.materials || []}
                initialMaterialId={splitMaterialId}
                dnaStore={dnaStore}
                paperSettings={resolvedPaper}
                orientation={splitOrientation}
                onChangeOrientation={(nextOrient) => {
                  setSplitOrientation(nextOrient);
                  setSplitRatio(46);
                }}
                swapped={splitSwapped}
                onToggleSwap={() => setSplitSwapped((v) => !v)}
                onJumpToPage={(idx) => handleSwitchPage(idx)}
                onOpenOtherNotebook={
                  onSelectHierarchy
                    ? (cId, nbId, tId) => onSelectHierarchy(cId, nbId, tId, 0)
                    : undefined
                }
                onClipSlideToHandwriting={handleClipSlideToHandwriting}
                onInsertSlideSnapshot={({ imageDataUrl, caption }) => {
                  insertObjectOnPage({
                    kind: 'image',
                    x: 200,
                    y: 260,
                    width: 380,
                    height: 240,
                    imageDataUrl,
                    caption,
                  });
                }}
                onClose={() => {
                  setSplitViewOpen(false);
                  setSplitMaterialId(null);
                }}
                style={{
                  flexBasis: `${splitRatio}%`,
                  flexShrink: 0,
                  minWidth: splitOrientation === 'horizontal' ? '220px' : undefined,
                  minHeight: splitOrientation === 'vertical' ? '180px' : undefined,
                }}
              />

              {/* Draggable Touch / Pencil / Mouse Divider Handle */}
              <div
                role="separator"
                aria-orientation={splitOrientation === 'vertical' ? 'horizontal' : 'vertical'}
                aria-label={t('גרור כדי לשנות את חלוקת 2 המחברות', 'Drag to resize dual-notebook split')}
                aria-valuenow={Math.round(splitRatio)}
                aria-valuemin={25}
                aria-valuemax={75}
                tabIndex={0}
                onPointerDown={handleSplitDividerPointerDown}
                onPointerMove={handleSplitDividerPointerMove}
                onPointerUp={handleSplitDividerPointerUp}
                onPointerCancel={handleSplitDividerPointerUp}
                onDoubleClick={() => setSplitRatio(50)}
                title={t('גרור כדי לשנות גודל · לחיצה כפולה ל-50/50', 'Drag to resize · Double-tap for 50/50')}
                className={`group shrink-0 flex items-center justify-center touch-none select-none z-20 transition-colors ${
                  splitOrientation === 'vertical'
                    ? 'h-5 w-full cursor-row-resize py-1'
                    : 'w-5 h-full cursor-col-resize px-1'
                }`}
              >
                <div
                  className={`rounded-full flex items-center justify-center transition-all ${
                    splitOrientation === 'vertical'
                      ? 'w-20 h-3'
                      : 'h-20 w-3'
                  } ${
                    isDraggingSplit
                      ? 'bg-[#093626] text-[#A3E635] shadow-md scale-105'
                      : 'bg-[#DFD8CA] group-hover:bg-[#093626] text-[#4B5E55] group-hover:text-[#A3E635]'
                  }`}
                >
                  {splitOrientation === 'vertical' ? (
                    <GripHorizontal className="w-3.5 h-3.5" />
                  ) : (
                    <GripVertical className="w-3.5 h-3.5" />
                  )}
                </div>
              </div>
            </>
          )}

        {/* Continuous Vertical Multi-Page A4 Portrait Desk (All pages of this lecture/recitation stacked together) */}
        <div
          ref={paperScrollRef}
          onScroll={handleWorkspaceScroll}
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              const container = paperScrollRef.current;
              const rect = container?.getBoundingClientRect();
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - (rect?.left ?? 0);
              const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - (rect?.top ?? 0);
              pinchStartRef.current = {
                dist: Math.hypot(dx, dy),
                zoom: zoomPct,
                midX,
                midY,
                scrollLeft: container?.scrollLeft ?? 0,
                scrollTop: container?.scrollTop ?? 0,
              };
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchStartRef.current) {
              const container = paperScrollRef.current;
              const rect = container?.getBoundingClientRect();
              const start = pinchStartRef.current;
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.hypot(dx, dy);
              const curMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - (rect?.left ?? 0);
              const curMidY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - (rect?.top ?? 0);
              if (start.dist > 10) {
                userAdjustedZoomRef.current = true;
                const ratio = dist / start.dist;
                const nextZoom = Math.round(
                  Math.max(55, Math.min(300, start.zoom * ratio)),
                );
                const appliedScale = nextZoom / start.zoom;
                if (pinchRafRef.current) {
                  window.cancelAnimationFrame(pinchRafRef.current);
                }
                pinchRafRef.current = window.requestAnimationFrame(() => {
                  setZoomPct(nextZoom);
                  if (container) {
                    const targetScrollLeft = (start.scrollLeft + start.midX) * appliedScale - curMidX;
                    const targetScrollTop = (start.scrollTop + start.midY) * appliedScale - curMidY;
                    container.scrollLeft = targetScrollLeft;
                    container.scrollTop = targetScrollTop;
                  }
                  pinchRafRef.current = null;
                });
              }
            }
          }}
          onTouchEnd={(e) => {
            if (e.touches.length < 2) {
              pinchStartRef.current = null;
              if (pinchRafRef.current) {
                window.cancelAnimationFrame(pinchRafRef.current);
                pinchRafRef.current = null;
              }
            }
          }}
          className="a4-print-scroll flex-1 relative overflow-auto overscroll-contain flex flex-col items-start gap-6 py-4 px-2 sm:px-6 pb-32 md:pb-28"
        >
          {/* Audio-to-Ink Sync Lecture Recorder & Player Bar */}
          {(audioBarOpen || (currentPage.audioRecordings && currentPage.audioRecordings.length > 0)) && (
            <LectureAudioBar
              pageId={currentPage.id}
              recordings={currentPage.audioRecordings || []}
              strokes={currentPage.strokes || []}
              audioSeekMode={audioSeekMode}
              onToggleAudioSeekMode={() => {
                setAudioSeekMode((prev) => {
                  const next = !prev;
                  if (next) {
                    setIntelligenceToast(
                      t(
                        'מצב קפיצה מדיו פעיל — לחץ על כל מילה שכתבת בזמן ההקלטה כדי לשמוע את המרצה.',
                        'Tap-Ink-to-Seek active — click any stroke written during the lecture to jump audio there.',
                      ),
                    );
                  }
                  return next;
                });
              }}
              seekRequest={audioSeekRequest}
              onRecordingSessionChange={(session) => {
                activeRecSessionRef.current = session;
              }}
              onPlaybackChange={setAudioPlayback}
              onSaveRecording={(newRec: PageAudioRecording, originPageId?: string) => {
                if (originPageId && originPageId !== currentPage.id) {
                  const targetIdx = pages.findIndex((p) => p.id === originPageId);
                  if (targetIdx >= 0) {
                    const nextPages = pages.map((p, i) =>
                      i === targetIdx
                        ? {
                            ...p,
                            audioRecordings: [...(p.audioRecordings || []), newRec],
                            isBlankReady: false,
                            updatedAt: Date.now(),
                          }
                        : p,
                    );
                    setPages(nextPages);
                    onUpdateCoursePages(course.id, nextPages, safeIndex);
                    setIntelligenceToast(
                      t(
                        'הקלטת ההרצאה נשמרה בדף המקורי שבו התחלת להקליט ומסונכרנת לדיו!',
                        'Lecture recording saved to the page where recording started and synced to your ink!',
                      ),
                    );
                    return;
                  }
                }
                commitPageUpdate((p) => ({
                  ...p,
                  audioRecordings: [...(p.audioRecordings || []), newRec],
                  isBlankReady: false,
                }));
                setIntelligenceToast(
                  t(
                    'הקלטת ההרצאה נשמרה ומסונכרנת לכתב היד ולתמלול שלך!',
                    'Lecture recording saved and synced to your ink & live transcript!',
                  ),
                );
              }}
              onDeleteRecording={(recId) => {
                commitPageUpdate((p) => ({
                  ...p,
                  audioRecordings: (p.audioRecordings || []).filter((r) => r.id !== recId),
                }));
              }}
              onSummarizeWithInk={(title, durationLabel, fullTranscript) => {
                setAssistantOpen(true);
                const transcriptSnippet = fullTranscript?.trim()
                  ? `\n\n${t('תמלול מההרצאה:', 'Lecture transcript:')}\n${fullTranscript.trim().slice(0, 2200)}`
                  : '';
                void askCompanion(
                  t(
                    `סכם את ההרצאה "${title}" (${durationLabel}) לפי ההערות בדף והתמלול, והשלם פערים או מושגים חשובים שפספסתי בסיכום.${transcriptSnippet}`,
                    `Summarize lecture "${title}" (${durationLabel}) from my page notes and transcript, and fill in any key gaps or concepts I missed.${transcriptSnippet}`,
                  ),
                  'summarize',
                );
              }}
              onClose={() => setAudioBarOpen(false)}
            />
          )}

          {/* Direct PDF Worksheet Context Bar when annotating a PDF page */}
          {currentPage.pdfBackgroundDataUrl && (
            <div className="no-print w-full max-w-[818px] mx-auto -mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F1F6EB] dark:bg-[#152721] border border-[#CFE0C9] dark:border-[#2A453B] px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0 text-[#093626] dark:text-[#ECFDF5]">
                <FileUp className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                <span className="font-bold truncate">
                  {currentPage.pdfSourceTitle || t('דף PDF מוטמע לכתיבה', 'Embedded PDF Worksheet')}
                </span>
                {currentPage.pdfPageNumber && (
                  <span className="font-mono-num text-[11px] text-[#4B5E55] dark:text-[#9AB1A6] shrink-0">
                    · {t(`עמוד ${currentPage.pdfPageNumber}`, `Page ${currentPage.pdfPageNumber}`)}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setAssistantOpen(true);
                  void askCompanion(
                    t(
                      `עזור לי לפתור ולהבין את השאלות והתוכן בעמוד ה-PDF הזה (${currentPage.pdfSourceTitle || currentPage.title}) בשילוב ההערות שכתבתי עליו.`,
                      `Help me solve and understand the questions on this PDF worksheet (${currentPage.pdfSourceTitle || currentPage.title}) together with my handwritten annotations.`,
                    ),
                    'explain',
                  );
                }}
                className="px-2.5 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                {t('שאל את Ink על עמוד ה-PDF', 'Ask Ink about this PDF page')}
              </button>
            </div>
          )}

          {pages.map((pg, idx) => {
            const isActiveSheet = idx === safeIndex;
            const sheetWidthPx = Math.round(818 * (zoomPct / 100));
            const pgResolvedPaper = isActiveSheet
              ? resolvedPaper
              : resolvePaperSettings(pg, activeNb);

            return (
              <div
                key={pg.id}
                ref={(el) => {
                  pageSlotRefs.current[idx] = el;
                }}
                data-page-index={idx}
                className={`flex flex-col items-center gap-1.5 shrink-0 mx-auto ${
                  isActiveSheet ? '' : 'no-print'
                }`}
              >
                {/* Clean Page Marker Strip above each sheet in the continuous stack */}
                <div
                  style={{ width: `${sheetWidthPx}px` }}
                  className="flex items-center justify-between px-1.5 text-[11px] select-none no-print"
                >
                  <button
                    type="button"
                    onClick={() => handleSwitchPage(idx, { scroll: false })}
                    className="inline-flex items-center gap-2 min-w-0 cursor-pointer group"
                  >
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold tabular-nums transition-colors ${
                        isActiveSheet
                          ? 'bg-[#093626] text-white'
                          : 'bg-[#E9E4D8] text-[#4B5E55] group-hover:bg-[#DCEBC8] group-hover:text-[#093626]'
                      }`}
                    >
                      {t(`עמוד ${idx + 1} מתוך ${pages.length}`, `Page ${idx + 1} of ${pages.length}`)}
                    </span>
                    <span className="text-[#4B5E55] font-medium truncate max-w-[260px] sm:max-w-[420px]">
                      {pg.title || activeTopic?.title || course.title}
                    </span>
                  </button>
                  <span className="text-[10px] font-semibold text-[#6E7D75] shrink-0">
                    {isActiveSheet
                      ? t('עמוד פעיל לעריכה', 'Active page')
                      : t('לחץ או כתוב להפעלה', 'Tap or write to edit')}
                  </span>
                </div>

                {isActiveSheet ? (
                  <RealisticNotebookSheet
                    embedded={true}
                    settings={resolvedPaper}
                    zoomPct={zoomPct}
                    a4Portrait={true}
                    showBookmarkRibbon={true}
                    backgroundImageUrl={currentPage.pdfBackgroundDataUrl}
                    overlaySlot={
            <div ref={a4OverlayRootRef} className="absolute inset-0 pointer-events-none">
              {/* Tap-anywhere on A4 sheet to place an editable Personal Handwriting Text Box when Tool T is active */}
              {activeTool === 'text' && (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const scaleX = rect.width > 0 ? 818 / rect.width : 1;
                    const scaleY = rect.height > 0 ? 1157 / rect.height : 1;
                    const tapX = (e.clientX - rect.left) * scaleX;
                    const tapY = (e.clientY - rect.top) * scaleY;
                    const boxW = 340;
                    const snappedY = Math.max(
                      lineStepPx,
                      Math.round((tapY - 18) / lineStepPx) * lineStepPx,
                    );
                    const centeredX = Math.max(44, Math.min(818 - boxW - 32, Math.round(tapX - boxW / 2)));
                    insertObjectOnPage(
                      {
                        kind: 'text',
                        x: centeredX,
                        y: snappedY,
                        width: boxW,
                        height: 92,
                        text: '',
                        color: penColor,
                        usePersonalInk: true,
                      },
                      true,
                    );
                  }}
                  className="absolute inset-0 z-22 cursor-text pointer-events-auto"
                  aria-label={t('לחץ על הדף להוספת תיבת טקסט', 'Click on page to place text box')}
                />
              )}

              {/* Draggable & Resizable Objects Layer (Images, Formulas, Tables, Charts, Text, Diagrams, Attachments) */}
              <NotebookObjectsLayer
                objects={currentPage.objects || []}
                dnaStore={dnaStore}
                paperPalette={paperPalette}
                paperTone={resolvedPaper.tone}
                lineStepPx={lineStepPx}
                inkSizePx={inkSizePx}
                interactive={!isWritingInk && (activeTool === 'select' || activeTool === 'text')}
                showCornerHandle={!isWritingInk && activeTool !== 'eraser'}
                zoomPct={zoomPct}
                selectedId={selectedObjectId}
                autoEditId={autoEditObjectId}
                onClearAutoEdit={() => setAutoEditObjectId(null)}
                onBeginUndoAction={() => pushPageUndoSnapshot(true)}
                onSelectObject={setSelectedObjectId}
                onUpdateObject={handleUpdatePageObject}
                onDeleteObject={handleDeletePageObject}
                onSwitchToPen={() => {
                  setSelectedObjectId(null);
                  setAutoEditObjectId(null);
                  setActiveTool('pen');
                }}
                onAskInkAboutObject={(obj) => {
                  const summary =
                    obj.formula ||
                    obj.text ||
                    obj.chartTitle ||
                    obj.fileName ||
                    obj.caption ||
                    obj.kind;
                  void askCompanion(
                    t(`הסבר ונתח את האובייקט בדף: ${summary}`, `Explain and analyze this object on the page: ${summary}`),
                    'explain',
                  );
                }}
              />
              <div
                className={`absolute inset-0 z-20 ${
                  isCanvasPointerActive ? 'pointer-events-auto' : 'pointer-events-none'
                }`}
              >
              <DrawingCanvas
                penColor={effectiveCanvasPenColor}
                isEraser={activeTool === 'eraser'}
                isHighlighter={isHighlighterTool}
                isLasso={activeTool === 'select'}
                shapeTool={shapeToolForCanvas}
                palmRejection={palmRejection}
                holdToSnapEnabled={holdToSnapEnabled}
                smartCircleGestureEnabled={true}
                stabilizationLevel={stabilizationLevel}
                hasContentInBox={(box) => extractPageContentInBox(box).hasContent}
                lineWidth={activeWidth}
                cleanedShapes={currentPage.cleanedShapes}
                initialStrokes={currentPage.strokes}
                activeLassoBox={inkGestureSession ? null : lassoSelection?.bbox || null}
                highlightedStrokeIndices={
                  audioPlayback && audioPlayback.isPlaying
                    ? getActiveStrokeIndicesAtTime(
                        currentPage.strokes || [],
                        audioPlayback.recordingId,
                        audioPlayback.currentTimeMs,
                      )
                    : undefined
                }
                audioSeekMode={audioSeekMode}
                getAudioTag={() => {
                  const sess = activeRecSessionRef.current;
                  if (!sess) return null;
                  return {
                    recordingId: sess.recordingId,
                    offsetMs: Math.max(0, Date.now() - sess.startedAtMs),
                  };
                }}
                onAudioSeekTap={(hit) => {
                  setAudioBarOpen(true);
                  setAudioSeekRequest({
                    recordingId: hit.recordingId,
                    offsetMs: hit.offsetMs,
                    nonce: Date.now(),
                  });
                  setIntelligenceToast(
                    t(
                      `קפץ לשנייה ${formatAudioTimestamp(hit.offsetMs)} בהקלטת ההרצאה`,
                      `Jumped to ${formatAudioTimestamp(hit.offsetMs)} in lecture audio`,
                    ),
                  );
                }}
                pageKey={`${currentPage.id}::v${canvasRestoreNonce}`}
                onPenDetected={handlePenHardwareDetected}
                onCanvasPointerDown={() => {
                  if (pageMenuOpen) setPageMenuOpen(false);
                  if (exportMenuOpen) setExportMenuOpen(false);
                  if (shapesMenuOpen) setShapesMenuOpen(false);
                  if (zoomMenuOpen) setZoomMenuOpen(false);
                  if (selectedObjectId !== null) setSelectedObjectId(null);
                  if (autoEditObjectId !== null) setAutoEditObjectId(null);
                  if (inkGestureSession && inkGestureSession.phase === 'menu') {
                    setInkGestureSession(null);
                    setLassoSelection(null);
                  }
                }}
                onHistoryChange={({ canUndo, canRedo, committedKind }) => {
                  canvasHistoryStateRef.current = { canUndo, canRedo };
                  if (committedKind === 'canvas') {
                    timelineUndoRef.current.push('canvas');
                    timelineRedoRef.current = [];
                  }
                  syncUndoState();
                }}
                onWritingStart={() => {
                  if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
                  setIsWritingInk(true);
                  setLassoSelection(null);
                  if (inkGestureSession && inkGestureSession.phase === 'menu') {
                    setInkGestureSession(null);
                  }
                }}
                onWritingEnd={() => {
                  if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
                  writingIdleTimerRef.current = window.setTimeout(() => {
                    setIsWritingInk(false);
                  }, 950);
                }}
                onTwoFingerUndo={handleUnifiedUndo}
                onThreeFingerRedo={handleUnifiedRedo}
                onNearBottomWriting={() => {
                  if (nearBottomDismissedPageRef.current !== currentPage.id) {
                    setNearBottomPrompt(true);
                  }
                }}
                onLassoSelect={openInkGestureFromSelection}
                onShapeDrawn={(newShape: NotebookCleanedShape) => {
                  commitPageUpdate((p) => ({
                    ...p,
                    cleanedShapes: [...p.cleanedShapes, newShape],
                    isBlankReady: false,
                  }));
                }}
                onShapesChange={(nextShapes: NotebookCleanedShape[]) => {
                  commitPageUpdate((p) => ({
                    ...p,
                    cleanedShapes: nextShapes,
                  }));
                }}
                onStrokeComplete={(_count, raw: RawStroke[], persisted: PersistedStroke[]) => {
                  commitPageUpdate((p) => ({
                    ...p,
                    strokes: persisted,
                    isBlankReady:
                      persisted.length === 0 &&
                      p.bullets.length === 0 &&
                      p.insertedNotes.length === 0 &&
                      p.cleanedShapes.length === 0,
                  }));

                  if (liveDecodeTimerRef.current) {
                    window.clearTimeout(liveDecodeTimerRef.current);
                    liveDecodeTimerRef.current = null;
                  }
                  if (activeTool !== 'pen' || raw.length === 0) {
                    setLiveInkInsight(null);
                    return;
                  }
                  // Decode the most recently written horizontal line locally (100% offline, <10ms)
                  liveDecodeTimerRef.current = window.setTimeout(() => {
                    const lastStroke = raw[raw.length - 1];
                    if (!lastStroke || lastStroke.length === 0) return;
                    const lastAvgY =
                      lastStroke.reduce((sum, pt) => sum + pt.y, 0) / lastStroke.length;
                    const lastAvgX =
                      lastStroke.reduce((sum, pt) => sum + pt.x, 0) / lastStroke.length;
                    const recentLineStrokes = raw.filter((s) => {
                      if (!s.length) return false;
                      const avgY = s.reduce((sum, pt) => sum + pt.y, 0) / s.length;
                      const avgX = s.reduce((sum, pt) => sum + pt.x, 0) / s.length;
                      // Keep strokes on the same visual line & horizontal column (prevents margin notes from merging)
                      return Math.abs(avgY - lastAvgY) <= 52 && Math.abs(avgX - lastAvgX) <= 360;
                    });
                    if (recentLineStrokes.length === 0) return;

                    const cleanLineStrokes = recentLineStrokes.filter((s) => {
                      if (s.length < 2) return false;
                      let minY = Infinity;
                      let maxY = -Infinity;
                      for (const pt of s) {
                        if (pt.y < minY) minY = pt.y;
                        if (pt.y > maxY) maxY = pt.y;
                      }
                      return maxY - minY <= 95;
                    });

                    // Shadow DNA: harvest unlabeled slant/pressure/pace biomechanics gently even before OCR!
                    if (onHarvestPassiveBiomechanics && cleanLineStrokes.length >= 5) {
                      onHarvestPassiveBiomechanics(cleanLineStrokes);
                    }

                    const res = recognizeInkAndSolve(
                      recentLineStrokes,
                      dnaStore,
                      courseContextWords,
                      dir,
                    );
                    if (res.text && (res.confidence >= 48 || res.mathResult?.valid)) {
                      let didAutoLearn = false;
                      const trimmedText = res.text.trim();
                      if (
                        onLearnFromNotebookInk &&
                        trimmedText.length >= 2 &&
                        (res.confidence >= 74 || Boolean(res.mathResult?.valid)) &&
                        cleanLineStrokes.length >= 2
                      ) {
                        const sig = `${currentPage.id}:${raw.length}:${trimmedText}`;
                        if (lastAutoLearnedSigRef.current !== sig) {
                          lastAutoLearnedSigRef.current = sig;
                          onLearnFromNotebookInk(trimmedText, cleanLineStrokes, {
                            lineStepPx,
                          });
                          didAutoLearn = true;
                        }
                      }
                      if (trimmedText.length >= 2 && res.confidence >= 68) {
                        commitPageUpdate((p) => ({
                          ...p,
                          recognizedInkText: mergeRecognizedInkText(p.recognizedInkText, trimmedText),
                        }));
                      }
                      setLiveInkInsight({
                        text: res.text,
                        confidence: res.confidence,
                        mathResult: res.mathResult,
                        strokes: recentLineStrokes,
                        autoLearned: didAutoLearn,
                      });
                      setEditingLiveInk(false);
                    }
                  }, 550);
                }}
                canvasRefExternal={canvasHandleRef}
                className="w-full h-full"
              />

              {/* Live Local DNA Understanding & Self-Learning Pill (100% on-device while writing) */}
              {liveInkInsight && !isWritingInk && !lassoSelection && !inkGestureSession && (
                <div
                  dir={dir}
                  onClick={(e) => e.stopPropagation()}
                  className="sticky bottom-3 mx-auto w-fit max-w-[92%] z-40 flex flex-wrap items-center gap-1.5 bg-[#093626]/95 text-white border border-[#84CC16]/50 rounded-2xl shadow-[0_12px_32px_rgba(9,54,38,0.28)] px-3 py-1.5 pointer-events-auto no-print backdrop-blur-xs"
                >
                  <SparkIcon className="w-3.5 h-3.5 shrink-0" color="#A3E635" />
                  {editingLiveInk ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fixed = liveInkCorrection.trim();
                        if (fixed) {
                          savePersonalMemory(
                            recordHandwritingConfirmation(loadPersonalMemory(), {
                              text: fixed,
                              rawGuess: liveInkInsight.text,
                              courseTitle: course.title,
                            }),
                          );
                          onLearnFromNotebookInk?.(fixed, liveInkInsight.strokes);
                          setIntelligenceToast(
                            t(
                              `נלמד ונשמר ב-DNA ובזיכרון ("${fixed}") — בפעם הבאה Ink יזהה מיד!`,
                              `Learned & remembered in DNA ("${fixed}") — Ink will recognize it next time!`,
                            ),
                          );
                        }
                        setEditingLiveInk(false);
                        setLiveInkInsight(null);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        dir="auto"
                        autoFocus
                        value={liveInkCorrection}
                        onChange={(e) => setLiveInkCorrection(e.target.value)}
                        placeholder={t('מה כתבת כאן?', 'What did you write here?')}
                        className="w-36 sm:w-48 px-2 py-0.5 rounded-lg bg-white text-[#0B2A1E] text-xs font-medium focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-2 py-0.5 rounded-lg bg-[#A3E635] text-[#093626] text-[11px] font-bold cursor-pointer"
                      >
                        {t('למד', 'Learn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingLiveInk(false)}
                        className="text-white/70 hover:text-white text-xs px-1 cursor-pointer"
                        aria-label={t('ביטול תיקון', 'Cancel correction')}
                      >
                        ✕
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="text-[11px] text-white/75">
                        {t('זוהה חי:', 'Live ink:')}
                      </span>
                      <span className="text-xs font-bold text-[#ECFCCB] max-w-[180px] truncate">
                        {liveInkInsight.text}
                      </span>
                      {liveInkInsight.mathResult?.valid && (
                        <>
                          <span className="text-xs font-mono-num font-bold text-[#A3E635]">
                            = {liveInkInsight.mathResult.valueText}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const expr = `${liveInkInsight.text} = ${liveInkInsight.mathResult?.valueText || ''}`;
                              commitPageUpdate((p) => ({
                                ...p,
                                insertedNotes: [...p.insertedNotes, expr],
                                isBlankReady: false,
                              }));
                              setIntelligenceToast(
                                t('התשובה נוספה לדף בכתב ידך!', 'Answer added to the page in your handwriting!'),
                              );
                              setLiveInkInsight(null);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-[#A3E635] hover:bg-[#BEF264] text-[#093626] text-[11px] font-bold cursor-pointer"
                          >
                            {t('הוסף בכתב ידי', 'Insert in my handwriting')}
                          </button>
                        </>
                      )}
                      {!liveInkInsight.mathResult?.valid &&
                        detectHandwrittenIntent(liveInkInsight.text, liveInkInsight.mathResult) ===
                          'question' && (
                          <button
                            type="button"
                            onClick={() => {
                              const qText = liveInkInsight.text.trim();
                              setLiveInkInsight(null);
                              setAssistantOpen(true);
                              void askCompanion(qText, 'explain');
                            }}
                            className="px-2 py-0.5 rounded-lg bg-[#A3E635] hover:bg-[#BEF264] text-[#093626] text-[11px] font-bold cursor-pointer"
                          >
                            {t('ענה בכתב ידי בדף ✦', 'Answer in my handwriting ✦')}
                          </button>
                        )}
                      <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-white/10 text-white/80">
                        {liveInkInsight.confidence}%
                      </span>
                      {liveInkInsight.autoLearned ? (
                        <span
                          title={t('נשמר אוטומטית ל-DNA של כתב היד', 'Automatically learned into your handwriting DNA')}
                          className="px-2 py-0.5 rounded-lg bg-[#A3E635]/20 text-[#BEF264] text-[11px] font-semibold"
                        >
                          {t('✓ נלמד אוטומטית', '✓ Auto-learned')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            savePersonalMemory(
                              recordHandwritingConfirmation(loadPersonalMemory(), {
                                text: liveInkInsight.text,
                                courseTitle: course.title,
                              }),
                            );
                            onLearnFromNotebookInk?.(liveInkInsight.text, liveInkInsight.strokes);
                            setIntelligenceToast(
                              t(
                                `ה-DNA והזיכרון חוזקו עם "${liveInkInsight.text}"!`,
                                `DNA & memory reinforced with "${liveInkInsight.text}"!`,
                              ),
                            );
                            setLiveInkInsight(null);
                          }}
                          title={t('אשר וחיזק ב-DNA של כתב היד', 'Confirm and reinforce in handwriting DNA')}
                          className="px-2 py-0.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold cursor-pointer"
                        >
                          {t('✓ למד', '✓ Learn')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setLiveInkCorrection(liveInkInsight.text);
                          setEditingLiveInk(true);
                        }}
                        title={t('תקן מילה ולמד את ה-AI', 'Correct word & teach AI')}
                        className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] text-white/90 cursor-pointer"
                      >
                        {t('✎ תקן', '✎ Fix')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLiveInkInsight(null)}
                        aria-label={t('סגור זיהוי חי', 'Close live insight')}
                        className="text-white/60 hover:text-white text-xs px-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Subtle non-blocking animated circling cue during Step 1 of Lasso Tutorial */}
              {lassoTutorialStep === 'circle' &&
                activeTool === 'select' &&
                !inkGestureSession &&
                !isWritingInk && (
                  <InkGestureCanvasLoopCue reducedMotion={prefersReducedMotion} />
                )}

              {/* Ink Gesture Arrival, Content-Aware Actions & Live Ruled-Line Draft Overlay */}
              {inkGestureSession && (
                <InkGestureOverlay
                  session={inkGestureSession}
                  dnaStore={dnaStore}
                  paperPalette={paperPalette}
                  paperTone={resolvedPaper.tone}
                  lineStepPx={lineStepPx}
                  inkSizePx={inkSizePx}
                  draftInkColor={effectiveCanvasPenColor}
                  zoomPct={zoomPct}
                  reducedMotion={prefersReducedMotion}
                  inkFocusMode={inkFocusMode}
                  onSelectAction={(act, prompt) => void runInkGestureAction(act, prompt)}
                  onUpdateDetectedText={handleUpdateInkGestureDetectedText}
                  onBeginMoveStrokes={() => canvasHandleRef.current?.recordUndoSnapshot()}
                  onMoveSelectedStrokes={(dx, dy) => {
                    const indices = inkGestureSession.selectedStrokeIndices || [];
                    if (indices.length === 0) return;
                    canvasHandleRef.current?.moveStrokes(indices, dx, dy);
                    setInkGestureSession((prev) =>
                      prev
                        ? {
                            ...prev,
                            bbox: {
                              ...prev.bbox,
                              x: Math.max(4, Math.min(818 - prev.bbox.width - 4, prev.bbox.x + dx)),
                              y: Math.max(4, Math.min(1157 - prev.bbox.height - 4, prev.bbox.y + dy)),
                            },
                          }
                        : prev,
                    );
                  }}
                  onRecolorSelectedStrokes={(color) => {
                    const indices = inkGestureSession.selectedStrokeIndices || [];
                    if (indices.length === 0) return;
                    canvasHandleRef.current?.recolorStrokes(indices, color);
                    setIntelligenceToast(t('צבע הכתב הנבחר עודכן.', 'Recolored selected ink.'));
                  }}
                  onScaleSelectedStrokes={(factor) => {
                    const indices = inkGestureSession.selectedStrokeIndices || [];
                    if (indices.length === 0) return;
                    canvasHandleRef.current?.scaleStrokes(indices, factor);
                    setInkGestureSession((prev) => {
                      if (!prev) return prev;
                      const cx = prev.bbox.x + prev.bbox.width / 2;
                      const cy = prev.bbox.y + prev.bbox.height / 2;
                      const nextW = Math.max(36, Math.min(760, prev.bbox.width * factor));
                      const nextH = Math.max(24, Math.min(1000, prev.bbox.height * factor));
                      return {
                        ...prev,
                        bbox: {
                          x: Math.max(4, Math.min(818 - nextW - 4, cx - nextW / 2)),
                          y: Math.max(4, Math.min(1157 - nextH - 4, cy - nextH / 2)),
                          width: nextW,
                          height: nextH,
                        },
                      };
                    });
                  }}
                  onDuplicateSelectedStrokes={() => {
                    const indices = inkGestureSession.selectedStrokeIndices || [];
                    if (indices.length === 0) return;
                    const newIndices =
                      canvasHandleRef.current?.duplicateStrokes(indices, 18, 22) || [];
                    if (newIndices.length > 0) {
                      setInkGestureSession((prev) =>
                        prev
                          ? {
                              ...prev,
                              selectedStrokeIndices: newIndices,
                              bbox: {
                                ...prev.bbox,
                                x: Math.min(818 - prev.bbox.width - 6, prev.bbox.x + 18),
                                y: Math.min(1157 - prev.bbox.height - 6, prev.bbox.y + 22),
                              },
                            }
                          : prev,
                      );
                      setIntelligenceToast(t('הבחירה שוכפלה — ניתן לגרור אותה למקום הרצוי.', 'Selection duplicated — drag it into place.'));
                    }
                  }}
                  onDeleteSelectedStrokes={() => {
                    const indices = inkGestureSession.selectedStrokeIndices || [];
                    if (indices.length === 0) return;
                    canvasHandleRef.current?.removeStrokes(indices);
                    setInkGestureSession(null);
                    setLassoSelection(null);
                    setIntelligenceToast(t('הכתב הנבחר נמחק.', 'Deleted selected ink.'));
                  }}
                  onUpdateDraftText={(nextText) =>
                    setInkGestureSession((prev) =>
                      prev && prev.draft
                        ? { ...prev, draft: { ...prev.draft, text: nextText } }
                        : prev,
                    )
                  }
                  onToggleEditDraft={() =>
                    setInkGestureSession((prev) =>
                      prev ? { ...prev, isEditingDraft: !prev.isEditingDraft } : prev,
                    )
                  }
                  onApproveDraft={handleApproveInkGestureDraft}
                  onRetryLast={() => {
                    const last = lastGestureActionRef.current;
                    if (last) void runInkGestureAction(last.action, last.customPrompt);
                  }}
                  onOpenModelPicker={() => setModelPickerOpen(true)}
                  onCancel={() => {
                    setInkGestureSession(null);
                    setLassoSelection(null);
                  }}
                />
              )}
            </div>
            </div>
          }
        >
          <div className="flex flex-col justify-between min-h-full">
            <div
              className={
                resolvedPaper.style === 'cornell'
                  ? 'grid grid-cols-12 gap-5'
                  : 'w-full'
              }
            >
              {/* Cornell Cue / Key Questions Column */}
              {resolvedPaper.style === 'cornell' && (
                <div
                  className="col-span-4 border-e pe-4 relative z-30"
                  style={{ borderColor: paperPalette.cornellBorder }}
                >
                  <div
                    className="flex items-end justify-between pb-[3px] text-[11px] font-bold"
                    style={{
                      height: `${lineStepPx}px`,
                      color: paperPalette.mutedText,
                    }}
                  >
                    <span>{t('מילות מפתח ושאלות', 'Cues & Key Questions')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCornellDraft(currentPage.cornellCue || '');
                        setEditingCornellZone('cue');
                      }}
                      className="pointer-events-auto text-[11px] underline cursor-pointer no-print"
                      style={{ color: paperPalette.headingInk }}
                    >
                      {t('ערוך', 'Edit')}
                    </button>
                  </div>

                  {editingCornellZone === 'cue' ? (
                    <div className="pointer-events-auto space-y-1.5 pt-1 no-print">
                      <textarea
                        rows={5}
                        value={cornellDraft}
                        onChange={(e) => setCornellDraft(e.target.value)}
                        placeholder={t(
                          'כתבו שאלות חזרה, מושגי מפתח או תזכורות למבחן...',
                          'Write review questions, key concepts, or exam reminders...',
                        )}
                        className="w-full rounded-xl border border-[#84CC16] bg-white text-[#112A20] p-2 text-xs leading-relaxed focus:outline-none"
                        autoFocus
                      />
                      <div className="flex items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() => setEditingCornellZone(null)}
                          className="px-2.5 py-1 rounded-lg bg-[#F4F1EA] text-[#4B5E55] text-[11px] cursor-pointer"
                        >
                          {t('ביטול', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            commitPageUpdate((p) => ({
                              ...p,
                              cornellCue: cornellDraft.trim(),
                            }));
                            setEditingCornellZone(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#093626] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {t('שמור', 'Save')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <PersonalInkText
                      text={
                        currentPage.cornellCue?.trim() ||
                        t(
                          `${activeTopic?.title || currentPage.title}\nהגדרת יסוד\nאיך לזכור למבחן?`,
                          `${activeTopic?.title || currentPage.title}\nCore definition\nExam key takeaway?`,
                        )
                      }
                      dna={dnaStore}
                      sizePx={Math.max(14, inkSizePx - 2)}
                      lineStepPx={lineStepPx}
                      inkColor={paperPalette.mutedText}
                    />
                  )}
                </div>
              )}

              {/* Main Writing Track (strictly aligned to lineStepPx) */}
              <div className={resolvedPaper.style === 'cornell' ? 'md:col-span-8' : 'w-full'}>
                {Array.isArray(currentPage.blocks) && currentPage.blocks.length > 0 ? (
                  <ConvertedBlocksRenderer
                    blocks={currentPage.blocks}
                    dna={dnaStore}
                    paperTone={resolvedPaper.tone}
                    lineStepPx={lineStepPx}
                    inkSizePx={inkSizePx}
                    useVectorInk={true}
                    visualTheme={currentPage.visualTheme}
                    visualIntensity={currentPage.visualIntensity}
                    lang={lang}
                    onSelectFormula={(eq) => {
                      if (eq.trim()) {
                        askCompanion(
                          t(`הסבר בפשטות את הנוסחה ${eq}`, `Explain the formula ${eq} clearly`),
                          'explain',
                        );
                      }
                    }}
                  />
                ) : (
                  <>
                    {/* Page Handwritten Heading + Date Row (2 ruled tracks: Title/Date seated strictly on Line 1, Underline on Line 2) */}
                    <div
                      className="flex flex-col items-center"
                      style={{ height: `${lineStepPx * 2}px` }}
                    >
                      <div
                        className="w-full flex items-end justify-center gap-2.5"
                        style={{ height: `${lineStepPx}px` }}
                      >
                        <span
                          className="text-[11px] font-mono-num pb-[4px] select-none shrink-0"
                          style={{ color: paperPalette.mutedText }}
                        >
                          {new Date(currentPage.updatedAt || Date.now()).toLocaleDateString(
                            lang === 'en' ? 'en-US' : 'he-IL',
                            { day: 'numeric', month: 'short', year: 'numeric' },
                          )}
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-xs pb-[4px] opacity-40 select-none shrink-0"
                          style={{ color: paperPalette.mutedText }}
                        >
                          |
                        </span>
                        <PersonalInkText
                          text={currentPage.title || activeTopic?.title || course.title}
                          dna={dnaStore}
                          sizePx={Math.min(Math.round(lineStepPx * 0.76), inkSizePx + 5)}
                          lineStepPx={lineStepPx}
                          inkColor={paperPalette.headingInk}
                          className="justify-center"
                        />
                      </div>
                      <div
                        className="w-full flex items-start justify-center pt-0.5"
                        style={{ height: `${lineStepPx}px` }}
                      >
                        <LimeUnderline className="w-36 h-2.5" />
                      </div>
                    </div>

                {currentPage.isBlankReady && currentPage.insertedNotes.length === 0 && (
                  <div
                    className="flex items-end justify-center pb-[3px] text-center text-xs pointer-events-none select-none"
                    style={{
                      height: `${lineStepPx * 2}px`,
                      color: paperPalette.mutedText,
                    }}
                  >
                    {t(
                      'דף נקי ומוכן — כתבו עם העט / Apple Pencil / S Pen, ציירו שרטוט או בחרו בכלי T להוספת טקסט.',
                      'Clean page ready — write with pen / Apple Pencil / S Pen, sketch a diagram, or choose tool T to type in your handwriting.',
                    )}
                  </div>
                )}

                {currentPage.bullets.length > 0 && (
                  <div className="w-full">
                    {currentPage.bullets.map((b, i) => (
                      <div key={i} data-ink-content={b} className="group flex items-start gap-2 w-full">
                        <span
                          className="shrink-0 font-bold select-none flex items-end pb-[3px]"
                          style={{
                            height: `${lineStepPx}px`,
                            color: '#65A30D',
                          }}
                        >
                          •
                        </span>
                        <div className="flex-1 min-w-0">
                          <PersonalInkText
                            text={b}
                            dna={dnaStore}
                            sizePx={inkSizePx}
                            lineStepPx={lineStepPx}
                            inkColor={paperPalette.ink}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            commitPageUpdate((p) => ({
                              ...p,
                              bullets: p.bullets.filter((_, idx) => idx !== i),
                            }))
                          }
                          title={t('הסר שורה', 'Remove line')}
                          className="pointer-events-auto relative z-30 opacity-65 md:opacity-0 md:group-hover:opacity-100 [@media(hover:none)]:opacity-100 p-1 rounded text-[#6B7280] hover:text-red-700 cursor-pointer no-print shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {currentPage.formula && (
                  <div
                    className="relative flex items-center justify-center"
                    style={{ height: `${lineStepPx * 2}px` }}
                  >
                    <button
                      type="button"
                      dir="ltr"
                      data-ink-content={currentPage.formula}
                      onClick={() => setFormulaSelected((s) => !s)}
                      style={{
                        height: `${lineStepPx + 12}px`,
                        backgroundColor: formulaSelected ? paperPalette.eqBoxBg : undefined,
                        boxShadow: formulaSelected
                          ? 'inset 0 0 0 2px #84CC16'
                          : `inset 0 0 0 1px ${paperPalette.borderColor}`,
                        color: paperPalette.formulaInk,
                      }}
                      className="pointer-events-auto relative z-30 px-7 rounded-xl flex items-center justify-center transition-all cursor-pointer hover:shadow-xs"
                    >
                      <PersonalInkText
                        text={currentPage.formula}
                        dna={dnaStore}
                        sizePx={Math.min(Math.round(lineStepPx * 0.72), inkSizePx + 3)}
                        lineStepPx={lineStepPx}
                        inkColor={paperPalette.formulaInk}
                        className="justify-center"
                      />
                    </button>

                    {formulaSelected && !isWritingInk && (
                      <div className="pointer-events-auto flex flex-col items-center gap-2 absolute end-1 md:end-4 top-1/2 -translate-y-1/2 z-30 no-print">
                        <LivingInkCompanion
                          behavior="context"
                          inkState="idle"
                          size="md"
                          peekDirection={isRtl ? 'right' : 'left'}
                          message={t('רוצה שאסביר?', 'Want me to explain?')}
                          subMessage={t('בחר פעולה על הנוסחה', 'Choose a quick action')}
                          forceBubble={!inkFocusMode}
                          actions={[
                            {
                              id: 'explain-formula',
                              label: t('הסבר', 'Explain'),
                              primary: true,
                              icon: <SparkIcon className="w-3 h-3" color="#A3E635" />,
                              onClick: () =>
                                askCompanion(
                                  t(
                                    `הסבר בפשטות את הנוסחה ${currentPage.formula}`,
                                    `Explain the formula ${currentPage.formula} clearly`,
                                  ),
                                  'explain',
                                ),
                            },
                            {
                              id: 'check-formula',
                              label: t('בדוק', 'Check'),
                              icon: <CheckSquare className="w-3 h-3 text-[#093626]" />,
                              onClick: () =>
                                askCompanion(
                                  t(
                                    `בדוק האם ההגדרה והשימוש בנוסחה ${currentPage.formula} נכונים בהקשר של ${currentPage.title}`,
                                    `Verify whether the formula ${currentPage.formula} is used correctly in the context of ${currentPage.title}`,
                                  ),
                                  'check',
                                ),
                            },
                            {
                              id: 'visualize-formula',
                              label: t('המחשה', 'Visualize'),
                              icon: <ImageIcon className="w-3 h-3 text-[#093626]" />,
                              onClick: () => {
                                commitPageUpdate((p) => ({ ...p, hasSimulation: true }));
                                askCompanion(
                                  t(
                                    `צור תרשים והמחשה עבור ${currentPage.title}`,
                                    `Create a diagram and visual illustration for ${currentPage.title}`,
                                  ),
                                  'visualize',
                                );
                              },
                            },
                          ]}
                        />
                      </div>
                    )}
                  </div>
                )}

                    {currentPage.afterBullets.length > 0 && (
                      <div className="w-full">
                        {currentPage.afterBullets.map((b, i) => (
                          <div key={i} data-ink-content={b} className="group flex items-start gap-2 w-full">
                            <span
                              className="shrink-0 font-bold select-none flex items-end pb-[3px]"
                              style={{
                                height: `${lineStepPx}px`,
                                color: '#65A30D',
                              }}
                            >
                              •
                            </span>
                            <div className="flex-1 min-w-0">
                              <PersonalInkText
                                text={b}
                                dna={dnaStore}
                                sizePx={inkSizePx}
                                lineStepPx={lineStepPx}
                                inkColor={paperPalette.ink}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                commitPageUpdate((p) => ({
                                  ...p,
                                  afterBullets: p.afterBullets.filter((_, idx) => idx !== i),
                                }))
                              }
                              title={t('הסר שורה', 'Remove line')}
                              className="relative z-30 opacity-65 md:opacity-0 md:group-hover:opacity-100 [@media(hover:none)]:opacity-100 p-1 rounded text-[#6B7280] hover:text-red-700 cursor-pointer no-print shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {currentPage.insertedNotes.map((note, idx) => (
                  <div
                    key={idx}
                    data-ink-content={note}
                    style={{
                      backgroundColor: paperPalette.noteCardBg,
                      boxShadow: `inset 0 0 0 1px ${paperPalette.noteCardBorder}`,
                      minHeight: `${lineStepPx}px`,
                    }}
                    className="group relative z-30 px-3 rounded-xl flex items-start gap-2"
                  >
                    <span
                      className="text-[#65A30D] font-bold shrink-0 flex items-end pb-[3px]"
                      style={{ height: `${lineStepPx}px` }}
                    >
                      ✦
                    </span>
                    {editingInsertedIdx === idx ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = editingInsertedDraft.trim();
                          commitPageUpdate((p) => ({
                            ...p,
                            insertedNotes: trimmed
                              ? p.insertedNotes.map((n, i) => (i === idx ? trimmed : n))
                              : p.insertedNotes.filter((_, i) => i !== idx),
                          }));
                          setEditingInsertedIdx(null);
                        }}
                        className="pointer-events-auto flex-1 flex items-center gap-1.5 py-1 no-print"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingInsertedDraft}
                          onChange={(e) => setEditingInsertedDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingInsertedIdx(null);
                          }}
                          className="flex-1 rounded-lg border border-[#84CC16] bg-white px-2.5 py-1 text-xs text-[#112A20] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded-lg bg-[#093626] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {t('שמור', 'Save')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingInsertedIdx(null)}
                          className="px-2 py-1 text-[11px] text-[#586A61] hover:text-[#112A20] cursor-pointer"
                        >
                          {t('ביטול', 'Cancel')}
                        </button>
                      </form>
                    ) : (
                      <>
                        <div className="flex-1 min-w-0">
                          <PersonalInkText
                            text={note}
                            dna={dnaStore}
                            sizePx={Math.max(15, inkSizePx - 1)}
                            lineStepPx={lineStepPx}
                            inkColor={paperPalette.ink}
                          />
                        </div>
                        <div className="pointer-events-auto flex items-center gap-1 opacity-75 md:opacity-0 md:group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity pt-1 no-print shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingInsertedIdx(idx);
                              setEditingInsertedDraft(note);
                            }}
                            title={t('ערוך הערה', 'Edit note')}
                            className="p-1 rounded text-[#586A61] hover:text-[#093626] hover:bg-white/70 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitPageUpdate((p) => ({
                                ...p,
                                insertedNotes: p.insertedNotes.filter((_, i) => i !== idx),
                              }))
                            }
                            title={t('מחק הערה', 'Delete note')}
                            className="p-1 rounded text-[#586A61] hover:text-red-700 hover:bg-white/70 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}

                {activeTool === 'text' && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="pointer-events-auto relative z-30 mt-3 mx-auto w-fit max-w-full flex items-center gap-2.5 rounded-xl bg-[#ECFCCB]/85 border border-[#B8D78A] px-3 py-1.5 text-xs text-[#093626] shadow-xs no-print"
                  >
                    <TypeIcon className="w-3.5 h-3.5 text-[#65A30D] shrink-0" />
                    <span>
                      {t(
                        'לחץ בכל מקום על הדף כדי להוסיף תיבת טקסט בכתב ידך, או לחץ על תיבה קיימת לעריכה.',
                        'Click anywhere on the page to drop a handwriting text box, or click an existing box to edit.',
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTool('pen')}
                      className="px-2 py-0.5 rounded-lg bg-[#093626] text-white text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      {t('חזור לעט', 'Back to Pen')}
                    </button>
                  </div>
                )}

                {currentPage.hasSimulation && (
                  <div
                    className="pointer-events-auto relative z-30 bg-white/90 rounded-2xl border border-[#DCE4D8] p-4 shadow-xs"
                    style={{ marginTop: `${lineStepPx}px` }}
                  >
                    <CourseVisualizer
                      course={course}
                      angleDeg={incidentAngle}
                      onAngleChange={setIncidentAngle}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Cornell Bottom Summary Footer */}
            {resolvedPaper.style === 'cornell' && (
              <div
                className="relative z-30 border-t-2 pt-2 mt-4"
                style={{
                  borderColor: paperPalette.cornellBorder,
                  backgroundColor: paperPalette.cornellBg,
                  minHeight: `${lineStepPx * 3}px`,
                }}
              >
                <div
                  className="flex items-end justify-between px-2 pb-[3px] text-[11px] font-bold"
                  style={{ height: `${lineStepPx}px`, color: paperPalette.mutedText }}
                >
                  <span>{t('סיכום עמוד (שיטת קורנל)', 'Page Summary (Cornell Notes)')}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCornellDraft(currentPage.cornellSummary || '');
                      setEditingCornellZone('summary');
                    }}
                    className="pointer-events-auto text-[11px] underline cursor-pointer no-print"
                    style={{ color: paperPalette.headingInk }}
                  >
                    {t('ערוך סיכום', 'Edit Summary')}
                  </button>
                </div>

                {editingCornellZone === 'summary' ? (
                  <div className="pointer-events-auto px-2 pb-2 space-y-1.5 no-print">
                    <textarea
                      rows={2}
                      value={cornellDraft}
                      onChange={(e) => setCornellDraft(e.target.value)}
                      placeholder={t(
                        'כתבו סיכום תמציתי של עיקרי העמוד ב־2–3 משפטים...',
                        'Write a brief 2–3 sentence summary of the main takeaways...',
                      )}
                      className="w-full rounded-xl border border-[#84CC16] bg-white text-[#112A20] p-2 text-xs focus:outline-none"
                      autoFocus
                    />
                    <div className="flex items-center gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingCornellZone(null)}
                        className="px-2.5 py-1 rounded-lg bg-[#F4F1EA] text-[#4B5E55] text-[11px] cursor-pointer"
                      >
                        {t('ביטול', 'Cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          commitPageUpdate((p) => ({
                            ...p,
                            cornellSummary: cornellDraft.trim(),
                          }));
                          setEditingCornellZone(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#093626] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {t('שמור', 'Save')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="px-2">
                    <PersonalInkText
                      text={
                        currentPage.cornellSummary?.trim() ||
                        t(
                          'לחצו "ערוך סיכום" כדי לסכם את הנקודה המרכזית של העמוד.',
                          'Click "Edit Summary" to summarize the key takeaway of this page.',
                        )
                      }
                      dna={dnaStore}
                      sizePx={Math.max(14, inkSizePx - 2)}
                      lineStepPx={lineStepPx}
                      inkColor={paperPalette.ink}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </RealisticNotebookSheet>
                ) : (
                  <ContinuousPageSheet
                    page={pg}
                    course={course}
                    activeTopicTitle={activeTopic?.title}
                    dnaStore={dnaStore}
                    paperSettings={pgResolvedPaper}
                    zoomPct={zoomPct}
                    penCaptureEnabled={activeTool === 'pen' || activeTool === 'highlighter'}
                    penColor={effectiveCanvasPenColor}
                    penWidth={activeWidth}
                    isHighlighter={isHighlighterTool}
                    onPenDetected={handlePenHardwareDetected}
                    onActivate={() => handleSwitchPage(idx, { scroll: false })}
                    onActivateWithStroke={(capturedStroke) => {
                      const nextPages = pages.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              strokes: [...(item.strokes || []), capturedStroke],
                              isBlankReady: false,
                              updatedAt: Date.now(),
                            }
                          : item,
                      );
                      setPages(nextPages);
                      pageIndexRef.current = idx;
                      setPageIndex(idx);
                      onUpdateCoursePages(course.id, nextPages, idx);
                    }}
                  />
                )}
              </div>
            );
          })}

          {/* Direct Add Continuation Page CTA at the end of the continuous vertical stack */}
          <button
            type="button"
            onClick={() => handleCreateBlankPage()}
            style={{ width: `${Math.round(818 * (zoomPct / 100))}px` }}
            className="max-w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-[#C7D7B0] dark:border-[#34614A] bg-[#FAF8F2]/80 dark:bg-[#14251F]/85 hover:bg-[#E9F2DD] dark:hover:bg-[#193529] hover:border-[#84CC16] dark:hover:border-[#A3E635] text-[#093626] dark:text-[#ECFDF5] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0 no-print"
          >
            <Plus className="w-4 h-4 text-[#4D7C0F] dark:text-[#A3E635]" />
            <span>
              {t(
                `הוסף עמוד המשך (עמוד ${pages.length + 1}) למחברת זו`,
                `Add continuation page (Page ${pages.length + 1}) to this notebook`,
              )}
            </span>
          </button>
        </div>
        </div>

        {/* Smart Auto-Extend Page Prompt when Apple Pencil writes near bottom of current page */}
        {nearBottomPrompt && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-28 md:bottom-14 z-40 flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#093626] text-white shadow-xl border border-[#84CC16]/60 text-xs font-semibold no-print"
          >
            <span className="text-[#D9F99D]">{t('הגעת לסוף הדף', 'Reached end of page')}</span>
            {safeIndex < pages.length - 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setNearBottomPrompt(false);
                    handleSwitchPage(safeIndex + 1);
                  }}
                  className="px-2.5 py-1 rounded-full bg-[#84CC16] hover:bg-[#A3E635] text-[#093626] font-bold cursor-pointer"
                >
                  {t(`עבור לעמ׳ ${safeIndex + 2}`, `Go to Page ${safeIndex + 2}`)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNearBottomPrompt(false);
                    handleCreateBlankPage();
                  }}
                  className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  {t('+ דף חדש', '+ New Page')}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNearBottomPrompt(false);
                  handleCreateBlankPage();
                }}
                className="px-3 py-1 rounded-full bg-[#84CC16] hover:bg-[#A3E635] text-[#093626] font-bold cursor-pointer"
              >
                {t(`+ פתח דף הבא (עמ׳ ${pages.length + 1})`, `+ Add Page ${pages.length + 1}`)}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                nearBottomDismissedPageRef.current = currentPage.id;
                setNearBottomPrompt(false);
              }}
              aria-label={t('סגור', 'Dismiss')}
              className="p-0.5 text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Floating Bottom Pagination (< 1 / N > + New Page) & Zoom (100% ▾) Pills matching Ink Orbit Spec */}
        {!isFullscreen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none absolute inset-x-0 bottom-18 md:bottom-3 z-35 px-4 flex items-center justify-between no-print"
        >
          {/* Serene Desk Spacer */}
          <div className="w-20 hidden sm:block" aria-hidden="true" />

          {/* Center Pagination + Quick New Page Cluster */}
          <div className="pointer-events-auto flex items-center gap-2">
            <div className="ketav-glass-pill h-9 px-2.5 rounded-full flex items-center gap-1.5 font-mono-num text-xs text-[#112A20] dark:text-[#EAF3EE]">
              <button
                type="button"
                disabled={safeIndex === 0}
                onClick={() => handleSwitchPage(safeIndex - 1)}
                className="p-1 rounded-full hover:bg-white/75 dark:hover:bg-[#1C332B] disabled:opacity-35 cursor-pointer"
                aria-label={t('דף קודם', 'Previous page')}
              >
                {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setPagesDrawerOpen(true)}
                title={t('פתח מגירת דפים ותבניות', 'Open pages & templates drawer')}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded-full hover:bg-white/80 dark:hover:bg-[#1C332B] font-bold text-[#093626] dark:text-[#EAF3EE] cursor-pointer"
              >
                <LayoutGrid className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                <span>
                  {safeIndex + 1} / {pages.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (safeIndex < pages.length - 1) {
                    handleSwitchPage(safeIndex + 1);
                  } else {
                    handleCreateBlankPage();
                  }
                }}
                className="p-1 rounded-full hover:bg-white/75 dark:hover:bg-[#1C332B] cursor-pointer"
                aria-label={t('דף הבא', 'Next page')}
              >
                {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>
            <button
              type="button"
              onClick={() => handleCreateBlankPage()}
              title={t('הוסף דף A4 חדש', 'Add new A4 page')}
              className="ketav-glass-pill h-9 px-3 rounded-full hover:bg-white/85 dark:hover:bg-[#1C332B] flex items-center gap-1 text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span className="hidden sm:inline">{t('דף חדש', 'New Page')}</span>
            </button>
          </div>

          {/* End Zoom Pill: 🔍 100% ▾ + Focus Mode */}
          <div className="pointer-events-auto flex items-center gap-1.5 relative">
            <button
              type="button"
              onClick={() => {
                setZoomMenuOpen((v) => !v);
                setExportMenuOpen(false);
                setPageMenuOpen(false);
              }}
              className="ketav-glass-pill h-9 px-3 rounded-full hover:bg-white/85 dark:hover:bg-[#1C332B] flex items-center gap-1.5 text-xs font-mono-num font-bold text-[#112A20] dark:text-[#EAF3EE] cursor-pointer transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
              <span>{zoomPct}%</span>
              <ChevronDown className="w-3 h-3 text-[#586A61] dark:text-[#9AB1A6]" />
            </button>

            {zoomMenuOpen && (
              <div className="absolute end-0 bottom-full mb-2 z-50 w-44 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-1.5 text-start space-y-1">
                <div className="flex items-center justify-between px-2 py-1 border-b border-[#EFECE4] dark:border-[#233B32] text-[#112A20] dark:text-[#EAF3EE]">
                  <button
                    type="button"
                    onClick={() => {
                      userAdjustedZoomRef.current = true;
                      setZoomPct((z) => Math.max(55, z - 10));
                    }}
                    className="p-1 rounded-lg hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                    title={t('הקטן', 'Zoom out')}
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono-num font-bold">{zoomPct}%</span>
                  <button
                    type="button"
                    onClick={() => {
                      userAdjustedZoomRef.current = true;
                      setZoomPct((z) => Math.min(200, z + 10));
                    }}
                    className="p-1 rounded-lg hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                    title={t('הגדל', 'Zoom in')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleFitWidthZoom();
                    setZoomMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[#093626] dark:text-[#A3E635] hover:bg-[#ECFCCB]/70 dark:hover:bg-[#193529] cursor-pointer"
                >
                  {t('התאם לרוחב המסך (Fit)', 'Fit Width')}
                </button>
                {[85, 100, 125, 142].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      userAdjustedZoomRef.current = true;
                      setZoomPct(pct);
                      setZoomMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-1 rounded-xl text-xs font-mono-num cursor-pointer ${
                      zoomPct === pct
                        ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] font-bold'
                        : 'text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setZoomMenuOpen(false);
                    setIsFullscreen((f) => {
                      const next = !f;
                      if (next) setAssistantOpen(false);
                      return next;
                    });
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] border-t border-[#EFECE4] dark:border-[#233B32] pt-1.5 cursor-pointer"
                >
                  <span>{isFullscreen ? t('צא ממיקוד', 'Exit Focus') : t('מצב מיקוד', 'Focus Mode')}</span>
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      {/* INK PERSONAL AGENT SIDE OVERLAY & FLOATING LAUNCHER */}
      <InkAgentOverlay
        open={assistantOpen}
        focusMode={isFullscreen}
        launcherHidden={launcherHidden}
        onSetOpen={(next) => {
          setAssistantOpen(next);
          if (next) setLauncherHidden(false);
        }}
        onSetLauncherHidden={setLauncherHidden}
        inkState={derivedInkState}
        inkStatusText={
          isLoadingAi
            ? t('קורא את המקורות שנבחרו...', 'Reading selected sources...')
            : isReadingInk
              ? t('קורא את כתב היד מהדף...', 'Reading handwriting from page...')
              : isGeneratingPack
                ? t('מכין כרטיסיות שליפה...', 'Preparing active recall deck...')
                : null
        }
        reducedMotion={prefersReducedMotion}
        userName={userName}
        courseTitle={course.title}
        lectureTitle={activeTopic?.title || currentPage.title}
        courses={allCourses || [course]}
        activeCourseId={course.id}
        onExecuteAppAction={onExecuteInkAppAction}
        masteryScore={courseMasteryStats.masteryScore}
        engineLabel={
          lastUsedEngineLabel ||
          getActiveModelDisplayLabel(userAiConfig, lang).badgeLabel ||
          activeLocalEngineLabel ||
          t('כתב-לי Ink', 'Ketav-Li Ink')
        }
        userAiConfig={userAiConfig}
        onChangeUserAiConfig={(next) => {
          setUserAiConfig(next);
          setLastUsedEngineLabel(getActiveModelDisplayLabel(next, lang).badgeLabel);
          setErrorMsg(null);
        }}
        onOpenModelPicker={onOpenModelPicker || (() => setModelPickerOpen(true))}
        onOpenPrivateAi={onOpenPrivateAi}
        assistantMode={assistantMode}
        onSetAssistantMode={setAssistantMode}
        aiScope={aiScope}
        onSelectScope={(nextScope) => {
          setAiScope(nextScope);
          if (nextScope !== 'selected') {
            setSourceOverrides({});
          }
        }}
        sources={authorizedSources}
        onToggleSource={handleToggleSource}
        messages={agentMessages}
        companionCard={companionCard}
        isLoading={isLoadingAi || isReadingInk}
        streamingPreviewText={streamingPreviewText}
        errorMsg={errorMsg}
        onRetryLast={
          lastRetryPayload
            ? () => {
                setErrorMsg(null);
                void sendToInkAgent(lastRetryPayload);
              }
            : undefined
        }
        onClearChat={() => setAgentMessages([])}
        onSendMessage={(opts) => {
          void sendToInkAgent(opts);
        }}
        pendingLasso={pendingLassoContext}
        onClearPendingLasso={() => setPendingLassoContext(null)}
        isRecordingVoice={isAskingInkVoice}
        onToggleVoice={handleToggleInkVoiceQuestion}
        dnaStore={dnaStore}
        pages={pages}
        currentPageIndex={safeIndex}
        onConfirmSafeInsert={handleConfirmSafeInsert}
        onResolveAutopilotApproval={(runId, approvalId, decision) => {
          const targetMsg = agentMessages.find((m) => m.autopilotRun?.id === runId);
          if (!targetMsg?.autopilotRun) return;
          const autopilotCtx = {
            courses: [course],
            activeCourseId: course.id,
            activePage: currentPage,
            dnaStore,
            studyMastery,
            personalMemory: loadPersonalMemory(),
            proactiveStore: loadProactiveStore(),
            lang,
            authorizedCourseIds: [course.id],
            vaultUnlocked: true,
            allowExternalCloud: false,
          };
          const { run: updatedRun, approvedInsertSuggestion } = resumeAutopilotAfterApproval(
            targetMsg.autopilotRun,
            approvalId,
            decision,
            autopilotCtx,
          );
          saveAutopilotStore(upsertAutopilotRun(loadAutopilotStore(), updatedRun));
          setAgentMessages((prev) =>
            prev.map((m) =>
              m.autopilotRun?.id === runId
                ? { ...m, headline: updatedRun.summaryHeadline, autopilotRun: updatedRun }
                : m,
            ),
          );
          if (decision === 'approved' && approvedInsertSuggestion) {
            handleConfirmSafeInsert({
              draft: approvedInsertSuggestion,
              destination: 'current',
            });
          }
        }}
        onJumpToPageIndex={handleSwitchPage}
        onPracticeFromPage={() =>
          onPracticeFromPage(
            course.id,
            getCompiledPageNotes(),
            activeTopic?.title || currentPage.title,
            courseWeakConcepts[0]?.concept,
          )
        }
        studyPack={studyPack}
        isGeneratingPack={isGeneratingPack}
        activeCardIdx={activeCardIdx}
        isCardFlipped={isCardFlipped}
        cardRatings={cardRatings}
        quickCheckChoice={quickCheckChoice}
        weakConceptLabel={courseWeakConcepts[0]?.concept}
        onGenerateStudyPack={() => void handleGenerateStudyPack()}
        onFlipCard={() => setIsCardFlipped((f) => !f)}
        onPrevCard={() => {
          if (!studyPack) return;
          setIsCardFlipped(false);
          setActiveCardIdx(
            (i) => (i - 1 + studyPack.flashcards.length) % studyPack.flashcards.length,
          );
        }}
        onNextCard={() => {
          if (!studyPack) return;
          setIsCardFlipped(false);
          setActiveCardIdx((i) => (i + 1) % studyPack.flashcards.length);
        }}
        onRateCard={(cardId, conceptTag, confident) => {
          setCardRatings((r) => ({ ...r, [cardId]: confident ? 'mastered' : 'review' }));
          onRecordFlashcardConfidence?.({
            courseId: course.id,
            courseTitle: course.title,
            conceptTag,
            confident,
          });
          if (confident) {
            triggerInkCompleteMoment(
              t('כל הכבוד! שלטת בכרטיסייה!', 'Great job! Card mastered!'),
            );
          }
        }}
        onSelectQuickCheck={(idx, conceptTag, isRight) => {
          setQuickCheckChoice(idx);
          onRecordFlashcardConfidence?.({
            courseId: course.id,
            courseTitle: course.title,
            conceptTag,
            confident: isRight,
          });
          if (isRight) {
            triggerInkCompleteMoment(
              t('כל הכבוד! תשובה נכונה!', 'Great job! Correct answer!'),
            );
          }
        }}
        onPracticeWeakConcept={() => {
          if (!courseWeakConcepts[0]) return;
          onPracticeFromPage(
            course.id,
            getCompiledPageNotes(),
            courseWeakConcepts[0].concept,
            courseWeakConcepts[0].concept,
          );
        }}
      />

      {/* GoodNotes-style Visual Page Thumbnails & Templates Drawer */}
      <PageThumbnailsDrawer
        open={pagesDrawerOpen}
        onClose={() => setPagesDrawerOpen(false)}
        pages={pages}
        activeIndex={safeIndex}
        defaultPaper={resolvedPaper}
        onSelectPage={handleSwitchPage}
        onCreatePageWithTemplate={(style) => handleCreateBlankPage(style)}
        onApplyTemplateToCurrent={(style) =>
          commitPageUpdate((p) => ({
            ...p,
            paperStyle: style,
            paperSettings: { ...resolvedPaper, style },
          }))
        }
        onDuplicatePage={handleDuplicatePage}
        onMovePage={handleMovePage}
        onDeletePage={handleDeletePageAt}
        onImportPdfPages={() => pdfBgInputRef.current?.click()}
        isImportingPdf={isImportingPdf}
      />

      {!onOpenModelPicker && (
        <PersonalModelPickerModal
          open={modelPickerOpen}
          lang={lang}
          config={userAiConfig}
          onClose={() => setModelPickerOpen(false)}
          onChangeConfig={(next) => {
            setUserAiConfig(next);
            setLastUsedEngineLabel(getActiveModelDisplayLabel(next, lang).badgeLabel);
            setErrorMsg(null);
          }}
          onOpenLocalAiSettings={onOpenPrivateAi}
        />
      )}

      <ConfirmModal
        isOpen={confirmDeletePageIdx !== null}
        title={t('מחיקת דף', 'Delete Page')}
        message={
          confirmDeletePageIdx !== null
            ? t(
                `למחוק את "${pages[confirmDeletePageIdx]?.title || `דף ${confirmDeletePageIdx + 1}`}"? פעולה זו אינה הפיכה.`,
                `Delete "${pages[confirmDeletePageIdx]?.title || `Page ${confirmDeletePageIdx + 1}`}"? This cannot be undone.`,
              )
            : ''
        }
        confirmLabel={t('מחק דף', 'Delete Page')}
        destructive
        onConfirm={() => {
          if (confirmDeletePageIdx !== null) {
            executeDeletePageAt(confirmDeletePageIdx);
          }
        }}
        onCancel={() => setConfirmDeletePageIdx(null)}
      />
    </div>
  );
}
