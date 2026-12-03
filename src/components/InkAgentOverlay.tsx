import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  KeyRound,
  Layers,
  Lightbulb,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Paperclip,
  PenLine,
  Play,
  RotateCw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  X,
  Zap,
} from 'lucide-react';
import type {
  AgentChatMessage,
  AgentCitation,
  AgentInsertSuggestion,
  AgentSourceRef,
  CompanionExplanation,
  CourseNotebook,
  InkAgentState,
  NotebookPage,
  StudyPack,
} from '../types';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import { getHandwritingBridgeStats } from '../engine/handwritingInkBridge';
import {
  getActiveModelDisplayLabel,
  hasAnyDirectProviderKey,
  hasDirectProviderKey,
  saveUserAiConfig,
  type UserAiProviderConfig,
} from '../engine/userAiProviders';
import {
  detectInkAppActions,
  type InkAppActionChip,
} from '../engine/inkAppActions';
import {
  fetchServerAiQuotaStatus,
  getLastKnownServerQuota,
  subscribeServerQuota,
  type ServerAiQuotaStatus,
} from '../engine/apiClient';
import { InkCompanionAvatar, getInkStateLabel } from './InkCompanionAvatar';
import { PersonalInkText } from './PersonalInkText';
import { HandDrawnDiagram } from './HandDrawnDiagram';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';

export interface InkComposerAttachment {
  name: string;
  imageBase64?: string;
  textContent?: string;
}

export interface PendingLassoContext {
  cropDataUrl: string | null;
  summaryHint: string;
}

interface InkAgentOverlayProps {
  open: boolean;
  focusMode: boolean;
  launcherHidden: boolean;
  onSetOpen: (open: boolean) => void;
  onSetLauncherHidden: (hidden: boolean) => void;
  inkState: InkAgentState;
  inkStatusText?: string | null;
  reducedMotion?: boolean;
  userName?: string;
  courseTitle: string;
  lectureTitle: string;
  courses?: CourseNotebook[];
  activeCourseId?: string;
  onExecuteAppAction?: (chip: InkAppActionChip) => void;
  masteryScore: number;
  engineLabel: string;
  userAiConfig?: UserAiProviderConfig;
  onChangeUserAiConfig?: (next: UserAiProviderConfig) => void;
  onOpenModelPicker?: () => void;
  onOpenPrivateAi?: () => void;
  assistantMode: 'chat' | 'recall';
  onSetAssistantMode: (mode: 'chat' | 'recall') => void;
  aiScope: 'page' | 'notebook' | 'materials' | 'selected';
  onSelectScope: (scope: 'page' | 'notebook' | 'materials' | 'selected') => void;
  sources: AgentSourceRef[];
  onToggleSource: (sourceId: string) => void;
  messages: AgentChatMessage[];
  companionCard: CompanionExplanation;
  isLoading: boolean;
  streamingPreviewText?: string | null;
  errorMsg: string | null;
  onRetryLast?: () => void;
  onClearChat: () => void;
  onSendMessage: (opts: {
    text: string;
    actionType?: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';
    lassoCropDataUrl?: string | null;
    attachment?: InkComposerAttachment | null;
  }) => void;
  pendingLasso: PendingLassoContext | null;
  onClearPendingLasso: () => void;
  isRecordingVoice: boolean;
  onToggleVoice: () => void;
  dnaStore: HandwritingDNAStore;
  pages: NotebookPage[];
  currentPageIndex: number;
  onConfirmSafeInsert: (payload: {
    draft: AgentInsertSuggestion;
    destination: 'current' | 'new-page' | number;
  }) => void;
  onResolveAutopilotApproval?: (
    runId: string,
    approvalId: string,
    decision: 'approved' | 'rejected',
  ) => void;
  onJumpToPageIndex: (pageIndex: number) => void;
  onPracticeFromPage: () => void;
  // Active Recall Studio props
  studyPack: StudyPack | null;
  isGeneratingPack: boolean;
  activeCardIdx: number;
  isCardFlipped: boolean;
  cardRatings: Record<string, 'mastered' | 'review'>;
  quickCheckChoice: number | null;
  weakConceptLabel?: string;
  onGenerateStudyPack: () => void;
  onFlipCard: () => void;
  onPrevCard: () => void;
  onNextCard: () => void;
  onRateCard: (cardId: string, conceptTag: string, confident: boolean) => void;
  onSelectQuickCheck: (idx: number, conceptTag: string, isCorrect: boolean) => void;
  onPracticeWeakConcept: () => void;
}

const INK_PANEL_SIDE_KEY = 'ketavli_ink_panel_side_v1';
const INK_PANEL_WIDE_KEY = 'ketavli_ink_panel_wide_v1';

export function InkAgentOverlay({
  open,
  focusMode,
  launcherHidden,
  onSetOpen,
  onSetLauncherHidden,
  inkState,
  inkStatusText,
  reducedMotion = false,
  userName,
  courseTitle,
  lectureTitle,
  courses = [],
  activeCourseId,
  onExecuteAppAction,
  masteryScore,
  engineLabel,
  userAiConfig,
  onChangeUserAiConfig,
  onOpenModelPicker,
  onOpenPrivateAi,
  assistantMode,
  onSetAssistantMode,
  aiScope,
  onSelectScope,
  sources,
  onToggleSource,
  messages,
  companionCard,
  isLoading,
  streamingPreviewText = null,
  errorMsg,
  onRetryLast,
  onClearChat,
  onSendMessage,
  pendingLasso,
  onClearPendingLasso,
  isRecordingVoice,
  onToggleVoice,
  dnaStore,
  pages,
  currentPageIndex,
  onConfirmSafeInsert,
  onResolveAutopilotApproval,
  onJumpToPageIndex,
  onPracticeFromPage,
  studyPack,
  isGeneratingPack,
  activeCardIdx,
  isCardFlipped,
  cardRatings,
  quickCheckChoice,
  weakConceptLabel,
  onGenerateStudyPack,
  onFlipCard,
  onPrevCard,
  onNextCard,
  onRateCard,
  onSelectQuickCheck,
  onPracticeWeakConcept,
}: InkAgentOverlayProps) {
  const { lang, dir, isRtl, t } = useLanguage();
  const { reducedMotion: prefReducedMotion } = useInkPreferences();
  const effectiveReducedMotion = Boolean(reducedMotion || prefReducedMotion);
  const [scopeExpanded, setScopeExpanded] = useState(false);
  const [sourcesExpanded, setSourcesExpanded] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [attachment, setAttachment] = useState<InkComposerAttachment | null>(null);
  const [handwritingPreviewIds, setHandwritingPreviewIds] = useState<Record<string, boolean>>({});
  const [replayMsgRuns, setReplayMsgRuns] = useState<Record<string, number>>({});
  const [activeCitation, setActiveCitation] = useState<AgentCitation | null>(null);
  const [insertDraft, setInsertDraft] = useState<AgentInsertSuggestion | null>(null);
  const [insertDestination, setInsertDestination] = useState<'current' | 'new-page' | number>('current');
  const [instantInsertedIds, setInstantInsertedIds] = useState<Record<string, boolean>>({});
  const [panelSide, setPanelSide] = useState<'end' | 'start'>(() => {
    try {
      return localStorage.getItem(INK_PANEL_SIDE_KEY) === 'start' ? 'start' : 'end';
    } catch {
      return 'end';
    }
  });
  const [panelWide, setPanelWide] = useState<boolean>(() => {
    try {
      return localStorage.getItem(INK_PANEL_WIDE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && (messages.length > 0 || streamingPreviewText)) {
      messagesEndRef.current?.scrollIntoView({ behavior: effectiveReducedMotion ? 'auto' : 'smooth' });
    }
  }, [open, messages.length, streamingPreviewText, effectiveReducedMotion]);

  const [serverQuota, setServerQuota] = useState<ServerAiQuotaStatus | null>(() =>
    getLastKnownServerQuota(),
  );

  useEffect(() => {
    const unsub = subscribeServerQuota(setServerQuota);
    if (open) {
      void fetchServerAiQuotaStatus().then(setServerQuota);
    }
    return unsub;
  }, [open]);

  if (focusMode) {
    return null;
  }

  const scopeLabels: Record<'page' | 'notebook' | 'materials' | 'selected', string> = {
    page: t('הדף', 'Page'),
    notebook: t('המחברת', 'Notebook'),
    materials: t('חומרי קורס', 'Course Materials'),
    selected: t('בחירה מותאמת', 'Custom Selection'),
  };

  const selectedSourcesCount = sources.filter((s) => s.selected).length;
  const statusLabel = getInkStateLabel(inkState, inkStatusText, lang);
  const cleanUserName = userName?.trim();
  const greetingText = cleanUserName
    ? t(`היי ${cleanUserName}, מה לומדים היום?`, `Hi ${cleanUserName}, what are we studying today?`)
    : t('היי, מה לומדים היום?', 'Hi! What are we studying today?');

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      if (isImage) {
        setAttachment({ name: file.name, imageBase64: result });
      } else {
        setAttachment({ name: file.name, textContent: result.slice(0, 6000) });
      }
    };
    if (isImage) {
      reader.readAsDataURL(file);
    } else {
      reader.readAsText(file);
    }
    e.target.value = '';
  };

  const togglePanelSide = () => {
    setPanelSide((prev) => {
      const next = prev === 'end' ? 'start' : 'end';
      try {
        localStorage.setItem(INK_PANEL_SIDE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const togglePanelWide = () => {
    setPanelWide((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(INK_PANEL_WIDE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerText.trim() && !pendingLasso && !attachment) return;
    const textToSend = composerText.trim();
    const lassoImg = pendingLasso?.cropDataUrl || null;
    const attToSend = attachment;
    setComposerText('');
    setAttachment(null);
    if (pendingLasso) onClearPendingLasso();

    if (textToSend && !lassoImg && !attToSend && onExecuteAppAction) {
      const detected = detectInkAppActions({
        query: textToSend,
        courses,
        activeCourseId,
        lang,
      });
      if (detected.directAction) {
        onExecuteAppAction(detected.directAction);
        return;
      }
    }

    onSendMessage({
      text: textToSend || t('הסבר בבקשה את האזור שצירפתי', 'Please explain the attached region'),
      actionType: 'chat',
      lassoCropDataUrl: lassoImg,
      attachment: attToSend,
    });
  };

  const openInsertModal = (suggestion: AgentInsertSuggestion) => {
    setActiveCitation(null);
    setInsertDraft({
      title: suggestion.title || lectureTitle,
      text: suggestion.text || '',
      formula: suggestion.formula || '',
      diagram: suggestion.diagram,
    });
    setInsertDestination('current');
  };

  const handleInstantInsert = (msgId: string, suggestion: AgentInsertSuggestion) => {
    onConfirmSafeInsert({
      draft: {
        title: suggestion.title || lectureTitle,
        text: suggestion.text || '',
        formula: suggestion.formula || '',
        diagram: suggestion.diagram,
      },
      destination: 'current',
    });
    setInstantInsertedIds((prev) => ({ ...prev, [msgId]: true }));
    window.setTimeout(() => {
      setInstantInsertedIds((prev) => ({ ...prev, [msgId]: false }));
    }, 2400);
  };

  const citedSourceObj = activeCitation
    ? sources.find((s) => s.id === activeCitation.sourceId || s.title === activeCitation.sourceTitle)
    : undefined;

  void launcherHidden;
  void onSetLauncherHidden;

  const sideClass = panelSide === 'start' ? 'start-3' : 'end-3';
  const widthClass = panelWide ? 'w-[516px]' : 'w-[396px]';
  const slideOffset =
    (panelSide === 'end' && !isRtl) || (panelSide === 'start' && isRtl) ? 28 : -28;

  return (
    <>
      {/* FLOATING LIVE STREAMING PILL WHEN PANEL IS MINIMIZED */}
      <AnimatePresence>
        {!open && isLoading && (
          <motion.button
            key="ink-minimized-live-pill"
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            onClick={() => onSetOpen(true)}
            dir={dir}
            className={`fixed bottom-4 ${sideClass} z-40 ketav-glass-pill rounded-full pl-2 pr-3.5 py-1.5 flex items-center gap-2 cursor-pointer no-print`}
          >
            <InkCompanionAvatar state="thinking" size="xs" showAura reducedMotion={effectiveReducedMotion} />
            <span className="text-xs font-bold text-[#093626] dark:text-[#ECFDF5] max-w-[190px] truncate">
              {streamingPreviewText
                ? streamingPreviewText
                : t('Ink מכין תשובה...', 'Ink is preparing answer...')}
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* SPRING-ANIMATED DISMISSIBLE SIDE OVERLAY PANEL */}
      <AnimatePresence>
        {open && (
          <motion.aside
            key="ink-agent-panel"
            aria-label={t('הסוכן שלי · Ink', 'My Agent · Ink')}
            initial={{ opacity: 0, x: slideOffset, scale: 0.975 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: slideOffset, scale: 0.975 }}
            transition={
              effectiveReducedMotion
                ? { duration: 0.1 }
                : { type: 'spring', stiffness: 390, damping: 32 }
            }
            className={`fixed top-3 bottom-3 ${sideClass} z-40 ${widthClass} max-w-[calc(100vw-24px)] rounded-2xl bg-white/98 dark:bg-[#11201B]/98 backdrop-blur-md border border-[#DCE4D8] dark:border-[#243D33] shadow-[0_24px_60px_rgba(9,54,38,0.18)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.5)] flex flex-col overflow-hidden transition-[width] duration-200 ease-out no-print`}
            dir={dir}
          >
            {/* COMPACT TOP BAR */}
            <div className="px-3.5 py-2.5 border-b border-[#EFECE4] dark:border-[#233B32] bg-white dark:bg-[#14251F] shrink-0 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <InkCompanionAvatar
                  state={inkState}
                  behavior={inkState === 'complete' ? 'celebrate' : inkState === 'paused' ? 'quiet' : 'idle'}
                  size="sm"
                  showAura={isLoading || inkState === 'writing'}
                  reducedMotion={effectiveReducedMotion}
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] leading-tight whitespace-nowrap">
                    {t('הסוכן שלי · Ink', 'My Agent · Ink')}
                  </h2>
                  {(isLoading || inkState !== 'idle') && (
                    <div className="text-[10px] font-medium text-[#586A61] dark:text-[#9AB1A6] truncate">
                      {statusLabel}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {/* Compact Segmented Switch: Chat vs Active Recall */}
                <div
                  role="tablist"
                  aria-label={t('מצב סוכן', 'Agent mode')}
                  className="flex items-center bg-[#F4F1EA] dark:bg-[#0D1A15] p-0.5 rounded-lg border border-[#E5E0D5] dark:border-[#243D33]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={assistantMode === 'chat'}
                    onClick={() => onSetAssistantMode('chat')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      assistantMode === 'chat'
                        ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] shadow-2xs'
                        : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-[#F0F7F3]'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('שיחה', 'Chat')}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={assistantMode === 'recall'}
                    onClick={() => onSetAssistantMode('recall')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      assistantMode === 'recall'
                        ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] shadow-2xs'
                        : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-[#F0F7F3]'
                    }`}
                  >
                    <Layers className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('שליפה', 'Recall')}</span>
                  </button>
                </div>

                {/* Snap Left/Right Toggle (Stylus hand comfort!) */}
                <button
                  type="button"
                  onClick={togglePanelSide}
                  title={t('הצמד חלון לצד השני (לנוחות יד הכתיבה)', 'Snap Ink window to opposite side')}
                  aria-label={t('החלף צד חלון', 'Switch panel side')}
                  className="p-1.5 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer hidden sm:inline-flex"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>

                {/* Expand / Compact Width Toggle */}
                <button
                  type="button"
                  onClick={togglePanelWide}
                  title={panelWide ? t('רוחב רגיל', 'Standard width') : t('הרחב חלון לקריאה נוחה', 'Expand window width')}
                  aria-label={panelWide ? t('כווץ רוחב', 'Standard width') : t('הרחב חלון', 'Expand width')}
                  className="p-1.5 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer hidden md:inline-flex"
                >
                  {panelWide ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>

                {onOpenPrivateAi && (
                  <button
                    type="button"
                    onClick={onOpenPrivateAi}
                    title={t('הגדרות הסוכן והתאמה אישית', 'Agent settings & personalization')}
                    aria-label={t('הגדרות הסוכן', 'Agent settings')}
                    className="p-1.5 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onSetOpen(false)}
                  title={t('כווץ לפינה (קיצור: I)', 'Minimize Ink (Shortcut: I)')}
                  aria-label={t('כווץ את Ink לפינה', 'Minimize Ink')}
                  className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F0ECE2] dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

          {/* TWO CLEAN HAIRLINE CONTEXT & SOURCES ROWS (Vision PDF Page 1) */}
          <div className="border-b border-[#EFECE4] dark:border-[#233B32] bg-[#FCFBF7] dark:bg-[#0F1D18] shrink-0 divide-y divide-[#EFECE4] dark:divide-[#233B32]">
            {/* Row 1: Context / Scope Dropdown */}
            <div>
              <button
                type="button"
                onClick={() => setScopeExpanded((v) => !v)}
                className="w-full px-4 py-2 flex items-center justify-between gap-2 text-start hover:bg-[#F6F3EB] dark:hover:bg-[#172B24] transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-semibold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                  {courseTitle} <span className="text-[#8E9B94] font-normal">/</span> {lectureTitle}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B5E55] dark:text-[#9AB1A6] whitespace-nowrap shrink-0">
                  <span>{scopeLabels[aiScope]}</span>
                  {scopeExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#6B7280] dark:text-[#9AB1A6]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] dark:text-[#9AB1A6]" />
                  )}
                </span>
              </button>

              {scopeExpanded && (
                <div className="px-4 pb-2.5 pt-0.5 grid grid-cols-3 gap-1.5 bg-[#FAF8F2] dark:bg-[#0D1A15]">
                  {(
                    [
                      { id: 'page', label: t('הדף', 'Page'), icon: <FileText className="w-3 h-3" /> },
                      { id: 'notebook', label: t('המחברת', 'Notebook'), icon: <BookOpen className="w-3 h-3" /> },
                      { id: 'materials', label: t('חומרי קורס', 'Materials'), icon: <FolderOpen className="w-3 h-3" /> },
                    ] as const
                  ).map((item) => {
                    const active = aiScope === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectScope(item.id);
                          setScopeExpanded(false);
                        }}
                        className={`py-1.5 px-2 rounded-lg text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap border ${
                          active
                            ? 'bg-white dark:bg-[#193529] border-[#C6DDA8] dark:border-[#34614A] text-[#093626] dark:text-[#ECFDF5] font-bold shadow-2xs'
                            : 'bg-transparent border-transparent text-[#586A61] dark:text-[#9AB1A6] hover:bg-white/70 dark:hover:bg-[#172B24] hover:text-[#112A20] dark:hover:text-[#F0F7F3]'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Row 2: Connected Sources Selector */}
            <div>
              <button
                type="button"
                onClick={() => setSourcesExpanded((v) => !v)}
                className="w-full px-4 py-2 flex items-center justify-between gap-2 text-start hover:bg-[#F6F3EB] dark:hover:bg-[#172B24] transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-medium text-[#4B5E55] dark:text-[#B4C8BE]">
                  {selectedSourcesCount} {t('מקורות מחוברים', 'connected sources')}
                </span>
                <span className="inline-flex items-center gap-2 text-[10px] text-[#6B7280] dark:text-[#9AB1A6]">
                  <span className="font-mono-num">
                    {masteryScore}% {t('שליטה', 'mastery')}
                  </span>
                  {sourcesExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>

              {sourcesExpanded && (
                <div className="px-3 pb-2.5 pt-1 max-h-40 overflow-y-auto space-y-1 bg-[#FAF8F2] dark:bg-[#0D1A15]">
                  {sources.length === 0 ? (
                    <div className="text-[11px] text-[#6B7280] dark:text-[#9AB1A6] px-1 py-1">
                      {t('אין עדיין חומרי מקור נוספים בקורס זה.', 'No additional course materials yet.')}
                    </div>
                  ) : (
                    sources.map((src) => (
                      <label
                        key={src.id}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-white dark:hover:bg-[#172B24] text-[11px] cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={src.selected}
                            onChange={() => onToggleSource(src.id)}
                            className="accent-[#093626] dark:accent-[#A3E635] w-3.5 h-3.5 shrink-0 cursor-pointer"
                          />
                          <span className="truncate font-medium text-[#112A20] dark:text-[#EAF3EE]">{src.title}</span>
                        </span>
                        <span className="text-[10px] text-[#6B7280] dark:text-[#9AB1A6] whitespace-nowrap shrink-0">
                          {src.locationLabel}
                        </span>
                      </label>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* PANEL BODY */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-white dark:bg-[#11201B]">
            {assistantMode === 'chat' ? (
              <>
                {/* EMPTY / WELCOME DIALOGUE STATE (Vision PDF Page 2) */}
                {messages.length === 0 && (
                  <div className="flex flex-col space-y-3.5 pt-1">
                    {/* Hero Ink Drop with Soft Sage Halo */}
                    <div className="flex flex-col items-center text-center pt-1 pb-1">
                      <InkCompanionAvatar
                        state={inkState}
                        size="lg"
                        showAura
                        reducedMotion={reducedMotion}
                      />
                      <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#4B5E55] dark:text-[#9AB1A6]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            inkState === 'error' ? 'bg-amber-500' : 'bg-[#65A30D] dark:bg-[#A3E635]'
                          }`}
                        />
                        <span>{statusLabel}</span>
                      </div>
                    </div>

                    {/* Dialogue Bubbles */}
                    <div className="flex flex-col space-y-2">
                      {/* Ink Dark-Green Greeting */}
                      <div
                        className={`self-start max-w-[85%] rounded-2xl ${
                          isRtl ? 'rounded-tr-sm' : 'rounded-tl-sm'
                        } bg-[#093626] dark:bg-[#193A2C] text-white px-4 py-2.5 text-xs font-medium shadow-xs text-start`}
                      >
                        {greetingText}
                      </div>

                      {/* Clickable Student Prompt Bubble */}
                      <button
                        type="button"
                        onClick={() =>
                          onSendMessage({
                            text: t(
                              `סכם לי את ${lectureTitle} בכתב היד שלי`,
                              `Summarize ${lectureTitle} in my handwriting`,
                            ),
                            actionType: 'summarize',
                          })
                        }
                        className={`self-end max-w-[90%] rounded-2xl ${
                          isRtl ? 'rounded-tl-sm' : 'rounded-tr-sm'
                        } bg-[#F2EFE8] dark:bg-[#1A2F27] hover:bg-[#EAE5DA] dark:hover:bg-[#223C32] text-[#112A20] dark:text-[#EAF3EE] px-3.5 py-2.5 text-xs flex items-center gap-2 text-start transition-colors cursor-pointer`}
                      >
                        <User className="w-3.5 h-3.5 text-[#586A61] dark:text-[#A3E635] shrink-0" />
                        <span>
                          {t(
                            'סכם לי את ההרצאה הזו בכתב היד שלי',
                            'Summarize this lecture in my handwriting',
                          )}
                        </span>
                      </button>

                      {/* Ink Supportive Follow-Up */}
                      <div
                        className={`self-start max-w-[88%] rounded-2xl ${
                          isRtl ? 'rounded-tr-sm' : 'rounded-tl-sm'
                        } bg-[#093626] dark:bg-[#193A2C] text-white px-4 py-2.5 text-[11.5px] leading-relaxed shadow-xs text-start`}
                      >
                        {t(
                          'אני יכול להפוך את ההערות האלה לסיכום לימודי מסודר.',
                          'I can turn these notes into a structured study summary.',
                        )}
                      </div>
                    </div>

                    {/* Ready-to-Review Card with Emerald CTA */}
                    <div className="rounded-2xl bg-white dark:bg-[#152721] border border-[#DCE4D8] dark:border-[#243D33] shadow-[0_6px_22px_rgba(9,54,38,0.06)] p-3.5 space-y-2.5 text-start">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                          {lectureTitle}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#4D7C0F] dark:text-[#A3E635] whitespace-nowrap shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#84CC16]" />
                          {t('מוכן לסקירה', 'Ready to review')}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#4B5E55] dark:text-[#B4C8BE] leading-relaxed line-clamp-2">
                        {companionCard.explanation}
                      </p>

                      <button
                        type="button"
                        onClick={() =>
                          onSendMessage({
                            text: t(
                              `סכם את הנקודות המרכזיות של ${lectureTitle} בכתב היד שלי`,
                              `Summarize the key points of ${lectureTitle} in my handwriting`,
                            ),
                            actionType: 'summarize',
                          })
                        }
                        className="w-full py-2.5 px-3.5 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>{t('הצג סיכום', 'Show Summary')}</span>
                        <span aria-hidden="true">{isRtl ? '←' : '→'}</span>
                      </button>
                    </div>

                    {/* Quiet Secondary Quick Links */}
                    <div className="flex items-center justify-center flex-wrap gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          onSendMessage({
                            text: t(
                              `הסבר בפשטות את הנוסחה או העיקרון המרכזי של ${lectureTitle}`,
                              `Explain simply the main formula or concept in ${lectureTitle}`,
                            ),
                            actionType: 'explain',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#EFF5E7] dark:hover:bg-[#1C332B] border border-[#E5E0D5] dark:border-[#243D33] text-[11px] font-medium text-[#2B4237] dark:text-[#D5E3DC] cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Lightbulb className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('הסבר נוסחה', 'Explain Formula')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendMessage({
                            text: t(
                              `צור תרשים והמחשה אינטראקטיבית עבור ${lectureTitle}`,
                              `Create a diagram and visual illustration for ${lectureTitle}`,
                            ),
                            actionType: 'visualize',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#EFF5E7] dark:hover:bg-[#1C332B] border border-[#E5E0D5] dark:border-[#243D33] text-[11px] font-medium text-[#2B4237] dark:text-[#D5E3DC] cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <BarChart3 className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('שרטט תרשים', 'Draw Diagram')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendMessage({
                            text: t(
                              `יש לי מבחן ב${courseTitle} בעוד שבועיים, תעזור לי להתכונן`,
                              `I have a ${courseTitle} exam in two weeks, help me prepare`,
                            ),
                            actionType: 'chat',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F8EF] dark:bg-[#173025] hover:bg-[#E7F2DA] dark:hover:bg-[#1F3F31] border border-[#CFE2BC] dark:border-[#2B503F] text-[11px] font-semibold text-[#093626] dark:text-[#A3E635] cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Sparkles className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('הכנה למבחן · Autopilot', 'Exam Prep · Autopilot')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendMessage({
                            text: t(
                              `עבד לי את ההרצאה הזו ב${courseTitle}`,
                              `Process this lecture in ${courseTitle}`,
                            ),
                            actionType: 'chat',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F8EF] dark:bg-[#173025] hover:bg-[#E7F2DA] dark:hover:bg-[#1F3F31] border border-[#CFE2BC] dark:border-[#2B503F] text-[11px] font-semibold text-[#093626] dark:text-[#A3E635] cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Layers className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('עבד הרצאה · Autopilot', 'Lecture Autopilot')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onPracticeFromPage}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#EFF5E7] dark:hover:bg-[#1C332B] border border-[#E5E0D5] dark:border-[#243D33] text-[11px] font-medium text-[#2B4237] dark:text-[#D5E3DC] cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <FilePlus2 className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('תרגל', 'Practice')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* ACTIVE CONVERSATION THREAD (Vision PDF Page 1) */}
                {messages.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-[10px] text-[#6B7280] dark:text-[#9AB1A6]">
                      <span>
                        {t(`שיחה מבוססת מקורות (${messages.length})`, `Source-grounded chat (${messages.length})`)}
                      </span>
                      <button
                        type="button"
                        onClick={onClearChat}
                        className="hover:text-[#093626] dark:hover:text-[#A3E635] hover:underline cursor-pointer"
                      >
                        {t('נקה שיחה', 'Clear chat')}
                      </button>
                    </div>

                    {messages.map((msg) => {
                      if (msg.role === 'user') {
                        return (
                          <div key={msg.id} className="flex justify-start">
                            <div
                              className={`max-w-[90%] rounded-2xl ${
                                isRtl ? 'rounded-tr-sm' : 'rounded-tl-sm'
                              } bg-[#F2EFE8] dark:bg-[#1A2F27] text-[#112A20] dark:text-[#EAF3EE] px-3.5 py-2.5 text-xs space-y-2 text-start`}
                            >
                              {msg.lassoPreviewDataUrl && (
                                <div className="rounded-lg overflow-hidden border border-[#DFD8CA] bg-[#FBF8F1] p-1">
                                  <img
                                    src={msg.lassoPreviewDataUrl}
                                    alt={t('אזור שנבחר בלאסו', 'Lasso selection preview')}
                                    className="max-h-24 w-auto mx-auto object-contain"
                                  />
                                </div>
                              )}
                              {msg.attachmentName && (
                                <div className="text-[10px] text-[#4D7C0F] dark:text-[#A3E635] font-semibold flex items-center gap-1">
                                  <Paperclip className="w-3 h-3" />
                                  <span className="truncate">{msg.attachmentName}</span>
                                </div>
                              )}
                              <div className="flex items-start gap-2">
                                <User className="w-3.5 h-3.5 text-[#586A61] dark:text-[#A3E635] shrink-0 mt-0.5" />
                                <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      const draftForMessage: AgentInsertSuggestion = msg.insertSuggestion || {
                        title: msg.headline || lectureTitle,
                        text: msg.text,
                        formula: msg.formula,
                      };
                      const hasRichPreview = Boolean(
                        msg.formula || msg.insertSuggestion?.diagram || msg.insertSuggestion,
                      );
                      const showHandwriting =
                        handwritingPreviewIds[msg.id] !== undefined
                          ? handwritingPreviewIds[msg.id]
                          : hasRichPreview;

                      return (
                        <div key={msg.id} className="space-y-2.5 text-start">
                          {/* Clean Unboxed Assistant Prose */}
                          {msg.headline && (
                            <div className="text-xs font-bold text-[#093626] dark:text-[#A3E635]">{msg.headline}</div>
                          )}

                          <p className="text-[12.5px] text-[#1F3128] dark:text-[#EAF3EE] leading-relaxed whitespace-pre-wrap">
                            {msg.text}
                          </p>

                          {/* Inline INK Autopilot Multi-Step Run Card */}
                          {msg.autopilotRun && (
                            <div className="rounded-xl border border-[#CFE2BC] dark:border-[#2B503F] bg-[#F7FBF2] dark:bg-[#12261E] p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#093626] dark:text-[#A3E635]">
                                  <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                                  <span>{msg.autopilotRun.summaryHeadline}</span>
                                </span>
                                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-[#0D1C16] border border-[#DCE8D1] dark:border-[#244236] text-[#4B5E55] dark:text-[#9AB1A6]">
                                  {msg.autopilotRun.totalCostUsd === 0
                                    ? t('מקומי · $0.00', 'Local · $0.00')
                                    : `$${msg.autopilotRun.totalCostUsd.toFixed(4)}`}
                                </span>
                              </div>

                              <div className="space-y-1">
                                {msg.autopilotRun.steps.map((step) => {
                                  const isDone =
                                    step.status === 'verified' || step.status === 'completed';
                                  const isWaiting = step.status === 'awaiting_approval';
                                  const isRejected = step.status === 'rejected';
                                  return (
                                    <div
                                      key={step.id}
                                      className="flex items-start justify-between gap-2 text-[11px] rounded-lg px-2 py-1 bg-white/70 dark:bg-[#0E1E18]/70 border border-[#E6EFE0] dark:border-[#1E392E]"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-semibold text-[#093626] dark:text-[#EAF3EE] flex items-center gap-1.5">
                                          <span
                                            className={
                                              isDone
                                                ? 'text-[#65A30D] dark:text-[#A3E635]'
                                                : isWaiting
                                                  ? 'text-amber-600 dark:text-amber-400'
                                                  : isRejected
                                                    ? 'text-[#6B7280]'
                                                    : 'text-[#6B7280]'
                                            }
                                          >
                                            {isDone ? '✓' : isWaiting ? '●' : isRejected ? '×' : '○'}
                                          </span>
                                          <span className="truncate">{step.title}</span>
                                        </div>
                                        {step.outputSummary && (
                                          <div className="text-[10.5px] text-[#4B5E55] dark:text-[#9AB1A6] ps-4">
                                            {step.outputSummary}
                                          </div>
                                        )}
                                      </div>
                                      <span className="shrink-0 text-[9.5px] px-1.5 py-0.5 rounded bg-[#EFF5E7] dark:bg-[#193328] text-[#3F6212] dark:text-[#BEF264] font-medium">
                                        {isDone
                                          ? t('מאומת', 'Verified')
                                          : isWaiting
                                            ? t('ממתין לאישור', 'Approval')
                                            : isRejected
                                              ? t('נדחה', 'Rejected')
                                              : step.status}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Category B/C Pending Approval Controls */}
                              {msg.autopilotRun.pendingApprovals
                                .filter((a) => a.status === 'pending')
                                .map((approval) => (
                                  <div
                                    key={approval.id}
                                    className="rounded-xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/75 dark:bg-amber-950/35 p-2.5 space-y-2"
                                  >
                                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {t(
                                          `אישור נדרש (קטגוריה ${approval.category}): ${approval.title}`,
                                          `Approval required (Category ${approval.category}): ${approval.title}`,
                                        )}
                                      </span>
                                    </div>
                                    <p className="text-[10.5px] text-amber-800 dark:text-amber-200/90">
                                      {approval.description}
                                    </p>
                                    {onResolveAutopilotApproval && (
                                      <div className="flex items-center gap-2 pt-0.5">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onResolveAutopilotApproval(
                                              msg.autopilotRun!.id,
                                              approval.id,
                                              'approved',
                                            )
                                          }
                                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-[11px] font-semibold cursor-pointer transition-colors"
                                        >
                                          {t(
                                            'אשר והוסף למחברת בכתב היד שלי',
                                            'Approve & Insert in My Handwriting',
                                          )}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onResolveAutopilotApproval(
                                              msg.autopilotRun!.id,
                                              approval.id,
                                              'rejected',
                                            )
                                          }
                                          className="py-1.5 px-2.5 rounded-lg border border-amber-400/70 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 text-[11px] font-medium cursor-pointer transition-colors"
                                        >
                                          {t('דחה', 'Reject')}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ))}
                            </div>
                          )}

                          {msg.keyTakeaway && (
                            <div className="rounded-xl bg-[#F4F8EF] dark:bg-[#173025] border border-[#DCE8D1] dark:border-[#2B503F] px-3 py-2 text-[11px] text-[#093626] dark:text-[#D7F5C7]">
                              <span className="font-bold">{t('למבחן: ', 'Exam takeaway: ')}</span>
                              {msg.keyTakeaway}
                            </div>
                          )}

                          {/* Missing Source Transparency */}
                          {msg.missingSourceNotice && (
                            <div className="rounded-xl bg-[#FEF3C7]/70 dark:bg-amber-950/45 border border-[#F59E0B]/40 dark:border-amber-700/60 px-3 py-2 text-[11px] text-[#92400E] dark:text-amber-200">
                              {msg.missingSourceNotice}
                            </div>
                          )}

                          {/* Compact Clickable Citation Rows */}
                          {msg.citations && msg.citations.length > 0 && (
                            <div className="space-y-1">
                              {msg.citations.map((cit, cIdx) => (
                                <button
                                  key={`${msg.id}-cit-${cIdx}`}
                                  type="button"
                                  onClick={() => setActiveCitation(cit)}
                                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#EFF5E7] dark:hover:bg-[#1C332B] border border-[#E5E0D5] dark:border-[#243D33] text-start text-[11px] text-[#093626] dark:text-[#EAF3EE] cursor-pointer transition-colors"
                                >
                                  <span className="truncate font-medium">
                                    {cit.sourceTitle}{' '}
                                    <span className="text-[#6B7280] dark:text-[#9AB1A6] font-normal">
                                      · {cit.locationLabel}
                                    </span>
                                  </span>
                                  <ExternalLink className="w-3 h-3 shrink-0 text-[#65A30D] dark:text-[#A3E635]" />
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Ruled Cream Notebook Preview Card (Defaults to Handwritten Preview) */}
                          <div className="rounded-2xl border border-[#DFD8CA] bg-[#FBF8F1] overflow-hidden">
                            <div className="px-3 py-1.5 border-b border-[#EAE3D5] flex items-center justify-between gap-2 bg-[#F6F1E6]/70">
                              <span className="text-[10px] font-semibold text-[#586A61] flex items-center gap-1">
                                <PenLine className="w-3 h-3 text-[#65A30D]" />
                                <span>
                                  {showHandwriting
                                    ? t('תצוגה בכתב היד שלך', 'Your handwriting preview')
                                    : t('תצוגת טקסט מודפס', 'Printed text preview')}
                                </span>
                              </span>
                              <div className="flex items-center gap-2.5">
                                {showHandwriting && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReplayMsgRuns((prev) => ({
                                        ...prev,
                                        [msg.id]: (prev[msg.id] || 0) + 1,
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 text-[10px] font-bold text-[#4D7C0F] hover:text-[#093626] cursor-pointer whitespace-nowrap"
                                  >
                                    <Play className="w-2.5 h-2.5 fill-current" />
                                    <span>{t('נגן כתיבה חיה', 'Live Ink Replay')}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setHandwritingPreviewIds((prev) => ({
                                      ...prev,
                                      [msg.id]: !showHandwriting,
                                    }))
                                  }
                                  className="text-[10px] font-semibold text-[#093626] hover:underline cursor-pointer whitespace-nowrap"
                                >
                                  {showHandwriting
                                    ? t('הצג טקסט', 'Show Text')
                                    : t('הצג בכתב יד', 'Show Handwriting')}
                                </button>
                              </div>
                            </div>

                            {showHandwriting ? (
                              <div
                                className="px-3.5 py-2.5 space-y-2"
                                style={{
                                  backgroundImage:
                                    'repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(176,165,145,0.28) 27px, rgba(176,165,145,0.28) 28px)',
                                }}
                              >
                                <PersonalInkText
                                  text={draftForMessage.text || msg.text}
                                  dna={dnaStore}
                                  sizePx={15}
                                  lineStepPx={28}
                                  inkColor="#0D2B20"
                                  animateReplay={Boolean(replayMsgRuns[msg.id])}
                                  replayRunId={replayMsgRuns[msg.id] || 0}
                                />
                                {(draftForMessage.formula || msg.formula) && (
                                  <div dir="ltr" className="pt-1">
                                    <PersonalInkText
                                      text={draftForMessage.formula || msg.formula || ''}
                                      dna={dnaStore}
                                      sizePx={16}
                                      lineStepPx={28}
                                      inkColor="#093626"
                                      className="justify-center"
                                      animateReplay={Boolean(replayMsgRuns[msg.id])}
                                      replayRunId={replayMsgRuns[msg.id] || 0}
                                    />
                                  </div>
                                )}
                                {draftForMessage.diagram && (
                                  <HandDrawnDiagram
                                    spec={draftForMessage.diagram}
                                    dna={dnaStore}
                                    paperTone="cream"
                                    lineStepPx={28}
                                  />
                                )}
                              </div>
                            ) : (
                              <div className="p-3 space-y-2 bg-white">
                                <p className="text-xs text-[#21352B] leading-relaxed whitespace-pre-wrap">
                                  {draftForMessage.text || msg.text}
                                </p>
                                {(draftForMessage.formula || msg.formula) && (
                                  <div
                                    dir="ltr"
                                    className="bg-[#FAF8F2] border border-[#DFD8CA] rounded-xl py-2 px-3 text-center font-math italic text-sm font-semibold text-[#112A20]"
                                  >
                                    {draftForMessage.formula || msg.formula}
                                  </div>
                                )}
                                {draftForMessage.diagram && (
                                  <HandDrawnDiagram
                                    spec={draftForMessage.diagram}
                                    dna={dnaStore}
                                    paperTone="white"
                                    lineStepPx={28}
                                  />
                                )}
                              </div>
                            )}
                          </div>

                          {/* 1-Click Instant Insert + Edit Drawer Button (No Fullscreen Modal Blocking!) */}
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleInstantInsert(msg.id, draftForMessage)}
                                className="flex-1 py-2.5 px-3 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                              >
                                {instantInsertedIds[msg.id] ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                                    <span>{t('הוכנס לדף הנוכחי ✓', 'Inserted on page ✓')}</span>
                                  </>
                                ) : (
                                  <>
                                    <Zap className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                                    <span>{t('הכנס מיד לדף', 'Insert Now')}</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => openInsertModal(draftForMessage)}
                                title={t('ערוך טקסט או בחר דף יעד אחר', 'Edit text or choose destination page')}
                                className="py-2.5 px-3 rounded-xl bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#EFF5E7] dark:hover:bg-[#1C332B] border border-[#DCE4D8] dark:border-[#243D33] text-[#093626] dark:text-[#EAF3EE] text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                              >
                                <FilePlus2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                                <span>{t('ערוך / יעד', 'Edit / Page')}</span>
                              </button>
                            </div>

                            {onExecuteAppAction &&
                              (() => {
                                const detected = detectInkAppActions({
                                  query: `${msg.headline || ''} ${msg.text}`,
                                  courses,
                                  activeCourseId,
                                  lang,
                                });
                                if (detected.chips.length === 0) return null;
                                return (
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {detected.chips.map((chip) => (
                                      <button
                                        key={chip.id}
                                        type="button"
                                        onClick={() => onExecuteAppAction(chip)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F8EF] dark:bg-[#173025] hover:bg-[#E7F2DA] dark:hover:bg-[#1F3F31] border border-[#CFE2BC] dark:border-[#2B503F] text-[10.5px] font-bold text-[#093626] dark:text-[#A3E635] cursor-pointer"
                                      >
                                        <Sparkles className="w-2.5 h-2.5" />
                                        <span>{chip.label}</span>
                                      </button>
                                    ))}
                                  </div>
                                );
                              })()}

                            <div className="flex items-center justify-between text-[11px] px-0.5">
                              <button
                                type="button"
                                onClick={onPracticeFromPage}
                                className="font-semibold text-[#4D7C0F] dark:text-[#A3E635] hover:underline cursor-pointer whitespace-nowrap"
                              >
                                {t('תרגל נושא זה', 'Practice this topic')} {isRtl ? '←' : '→'}
                              </button>
                            </div>
                          </div>

                          {/* Follow-up Prompts */}
                          {msg.followUpPrompts && msg.followUpPrompts.length > 0 && (
                            <div className="flex flex-col gap-1 pt-0.5">
                              {msg.followUpPrompts.slice(0, 2).map((q, qIdx) => (
                                <button
                                  key={qIdx}
                                  type="button"
                                  disabled={isLoading}
                                  onClick={() => onSendMessage({ text: q, actionType: 'chat' })}
                                  className="text-start px-3 py-1.5 rounded-xl bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#EFF5E7] dark:hover:bg-[#1C332B] border border-[#E5E0D5] dark:border-[#243D33] text-[11px] text-[#093626] dark:text-[#EAF3EE] transition-colors cursor-pointer"
                                >
                                  {isRtl ? '←' : '→'} {q}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <div ref={messagesEndRef} />
                  </div>
                )}

                {isLoading && (
                  <div className="rounded-xl bg-[#F4F8EF] dark:bg-[#162E24] border border-[#CFE0C8] dark:border-[#2A4C3C] px-3 py-2.5 space-y-2 text-xs text-[#093626] dark:text-[#ECFDF5]">
                    <div className="flex items-center gap-2.5">
                      <InkCompanionAvatar state="thinking" size="xs" reducedMotion={reducedMotion} />
                      <span className="font-semibold">
                        {streamingPreviewText
                          ? t('Ink כותב בזמן אמת...', 'Ink is streaming live...')
                          : statusLabel}
                      </span>
                    </div>
                    {streamingPreviewText && (
                      <p className="text-[12.5px] text-[#1F3128] dark:text-[#EAF3EE] leading-relaxed whitespace-pre-wrap border-t border-[#DCE8D1] dark:border-[#2A4C3C] pt-2">
                        {streamingPreviewText}
                        <span
                          aria-hidden="true"
                          className="inline-block w-1.5 h-3.5 ms-0.5 align-middle bg-[#65A30D] dark:bg-[#A3E635] rounded-xs"
                        />
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              /* ACTIVE RECALL STUDIO TAB */
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={isGeneratingPack}
                  onClick={onGenerateStudyPack}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCw
                    className={`w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626] ${isGeneratingPack ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isGeneratingPack
                      ? t('מפיק כרטיסיות ובוחן מהחומר...', 'Generating flashcards & quiz from sources...')
                      : studyPack
                        ? t('הפק סט שליפה חדש מהמקורות', 'Generate New Recall Pack')
                        : t('הפק כרטיסיות ובוחן מהמקורות', 'Generate Flashcards & Quick Quiz')}
                  </span>
                </button>

                {studyPack && studyPack.flashcards.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                      <span className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                        {t('כרטיסייה', 'Card')} {activeCardIdx + 1} / {studyPack.flashcards.length}
                      </span>
                      <span className="text-[11px] font-semibold text-[#093626] dark:text-[#A3E635]">
                        {studyPack.flashcards[activeCardIdx]?.conceptTag}
                      </span>
                    </div>

                    {(() => {
                      const card = studyPack.flashcards[activeCardIdx];
                      if (!card) return null;
                      const rated = cardRatings[card.id];
                      return (
                        <div className="rounded-2xl border border-[#CFE0C8] dark:border-[#2A4C3C] bg-[#F7FAF4] dark:bg-[#152721] p-4 space-y-3 text-start">
                          <button
                            type="button"
                            onClick={onFlipCard}
                            className="w-full text-start space-y-2 cursor-pointer"
                          >
                            <div className="text-[10px] font-bold text-[#65A30D] dark:text-[#A3E635]">
                              {isCardFlipped
                                ? t('תשובה והסבר (לחץ להסתרה)', 'Answer & explanation (click to hide)')
                                : t('שאלת שליפה (לחץ לחשיפת תשובה)', 'Recall prompt (click to reveal answer)')}
                            </div>
                            <p className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] leading-relaxed">
                              {isCardFlipped ? card.back : card.front}
                            </p>
                            {isCardFlipped && card.formula && (
                              <div
                                dir="ltr"
                                className="bg-white dark:bg-[#0D1A15] border border-[#C6DDA8] dark:border-[#2A4C3C] rounded-lg py-1.5 px-2.5 text-center font-math text-xs font-semibold text-[#093626] dark:text-[#A3E635]"
                              >
                                {card.formula}
                              </div>
                            )}
                          </button>

                          {isCardFlipped && (
                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#DCE8D1] dark:border-[#243D33]">
                              <button
                                type="button"
                                onClick={() => onRateCard(card.id, card.conceptTag, true)}
                                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                                  rated === 'mastered'
                                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635]'
                                    : 'bg-white dark:bg-[#0D1A15] text-[#1E3B14] dark:text-[#D5E3DC] border-[#C5DCA4] dark:border-[#2C4A3F] hover:bg-[#E9F2DD] dark:hover:bg-[#193529]'
                                }`}
                              >
                                {t('שולט בזה ✓', 'Mastered ✓')}
                              </button>
                              <button
                                type="button"
                                onClick={() => onRateCard(card.id, card.conceptTag, false)}
                                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                                  rated === 'review'
                                    ? 'bg-[#92400E] text-white border-[#92400E]'
                                    : 'bg-[#FEF3C7] dark:bg-amber-950/50 text-[#92400E] dark:text-amber-300 border-[#FCD34D] dark:border-amber-700/60 hover:bg-[#FDE68A] dark:hover:bg-amber-900/50'
                                }`}
                              >
                                {t('סמן לחיזוק ↺', 'Review Again ↺')}
                              </button>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-1 text-[11px]">
                            <button
                              type="button"
                              onClick={onPrevCard}
                              className="text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3] font-medium cursor-pointer"
                            >
                              {isRtl ? '→ קודמת' : '← Previous'}
                            </button>
                            <button
                              type="button"
                              onClick={onNextCard}
                              className="text-[#093626] dark:text-[#A3E635] font-semibold cursor-pointer"
                            >
                              {isRtl ? 'הבאה ←' : 'Next →'}
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {studyPack?.quickCheck && (
                  <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-[#FAF8F2] dark:bg-[#152721] p-3.5 space-y-2.5 text-start">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#093626] dark:text-[#A3E635]">
                      <span>{t('בוחן הבנה מהיר', 'Quick Understanding Check')}</span>
                      <span className="text-[10px] text-[#586A61] dark:text-[#9AB1A6]">
                        {studyPack.quickCheck.conceptTag}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] leading-relaxed">
                      {studyPack.quickCheck.question}
                    </p>
                    <div className="space-y-1.5">
                      {studyPack.quickCheck.options.map((opt, idx) => {
                        const chosen = quickCheckChoice === idx;
                        const isRight = idx === studyPack.quickCheck?.correctIndex;
                        const showState = quickCheckChoice !== null;
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={quickCheckChoice !== null}
                            onClick={() =>
                              studyPack.quickCheck &&
                              onSelectQuickCheck(idx, studyPack.quickCheck.conceptTag, isRight)
                            }
                            className={`w-full text-start px-3 py-2 rounded-xl border text-[11px] transition-colors cursor-pointer ${
                              showState && isRight
                                ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] font-bold'
                                : showState && chosen && !isRight
                                  ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-800 dark:text-red-300'
                                  : 'bg-white dark:bg-[#0D1A15] border-[#E2DDD0] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {quickCheckChoice !== null && (
                      <div className="p-2.5 rounded-xl bg-white dark:bg-[#0D1A15] border border-[#DCE4D8] dark:border-[#243D33] text-[11px] text-[#2B4237] dark:text-[#C4D6CD] leading-relaxed">
                        {studyPack.quickCheck.explanation}
                      </div>
                    )}
                  </div>
                )}

                {!studyPack && !isGeneratingPack && (
                  <div className="p-4 rounded-2xl bg-[#FAF8F2] dark:bg-[#152721] border border-[#E5E0D5] dark:border-[#243D33] text-xs text-[#586A61] dark:text-[#9AB1A6] leading-relaxed text-start">
                    {t(
                      'בחרו למעלה את המקורות המחוברים ולחצו להפקת כרטיסיות שליפה פעילה ובוחן אבחון.',
                      'Select connected sources above and click to generate active recall flashcards and a quick diagnostic check.',
                    )}
                  </div>
                )}

                {weakConceptLabel && (
                  <button
                    type="button"
                    onClick={onPracticeWeakConcept}
                    className="w-full py-2 px-3 rounded-xl bg-[#FEF3C7] dark:bg-amber-950/50 hover:bg-[#FDE68A] dark:hover:bg-amber-900/50 border border-[#FCD34D] dark:border-amber-700/60 text-[11px] font-bold text-[#92400E] dark:text-amber-300 cursor-pointer"
                  >
                    {t('תרגל חולשה מזוהה:', 'Practice detected gap:')} {weakConceptLabel} {isRtl ? '←' : '→'}
                  </button>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300 space-y-2">
                <div className="leading-relaxed">{errorMsg}</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onRetryLast && (
                    <button
                      type="button"
                      onClick={onRetryLast}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-[11px] font-semibold text-red-800 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/60 cursor-pointer shrink-0"
                    >
                      {t('נסה שוב', 'Try again')}
                    </button>
                  )}
                  {onOpenModelPicker && (
                    <button
                      type="button"
                      onClick={onOpenModelPicker}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[11px] font-semibold hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] cursor-pointer shrink-0"
                    >
                      <KeyRound className="w-3 h-3 text-[#A3E635] dark:text-[#093626]" />
                      <span>{t('חבר Claude / החלף מודל', 'Connect Claude / Switch Model')}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* SLEEK MULTIMODAL COMPOSER FOOTER + CURSOR-STYLE MODEL PICKER */}
          <form
            onSubmit={handleSubmit}
            className="px-3.5 py-2.5 border-t border-[#EFECE4] dark:border-[#233B32] bg-white dark:bg-[#14251F] space-y-2 shrink-0 relative"
          >
            {userAiConfig && onOpenModelPicker && (
              <div className="flex items-center justify-between gap-2 relative">
                {(() => {
                  const display = getActiveModelDisplayLabel(userAiConfig, lang);
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => setModelMenuOpen((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer max-w-[230px] ${
                          display.isPersonalDirect
                            ? 'bg-[#F4F8EF] dark:bg-[#193529] border-[#B8D78A] dark:border-[#34614A] text-[#093626] dark:text-[#ECFDF5] hover:bg-[#E9F2DD] dark:hover:bg-[#204535]'
                            : 'bg-[#FAF8F2] dark:bg-[#0D1A15] border-[#E5E0D5] dark:border-[#243D33] text-[#2B4237] dark:text-[#D5E3DC] hover:bg-[#F2EFE8] dark:hover:bg-[#182C25]'
                        }`}
                        title={t('בחר מודל AI עבור Ink (כמו ב-Cursor)', 'Switch Ink AI model (Cursor-style)')}
                      >
                        {display.isPersonalDirect ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />
                        ) : userAiConfig.activeProvider === 'local' ? (
                          <Cpu className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                        )}
                        <span className="truncate">{display.shortLabel}</span>
                        {display.isPersonalDirect && (
                          <span className="text-[9.5px] font-bold px-1 py-0.2 rounded bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] shrink-0">
                            {t('אישי', 'BYOK')}
                          </span>
                        )}
                        <ChevronDown className="w-3 h-3 text-[#6B7280] dark:text-[#9AB1A6] shrink-0" />
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {(() => {
                          const bridge = getHandwritingBridgeStats(dnaStore);
                          if (!bridge.hasVisualSpecimen && bridge.rememberedReadings === 0) return null;
                          const tip = t(
                            `טביעת כתב היד מחוברת ל-Ink: ${bridge.learnedGlyphs} תווים נלמדו, ${bridge.rememberedReadings} קריאות זכורות ו-${bridge.rememberedCorrections} תיקוני בלבול.`,
                            `Handwriting DNA linked to Ink: ${bridge.learnedGlyphs} learned glyphs, ${bridge.rememberedReadings} remembered readings, ${bridge.rememberedCorrections} disambiguation rules.`,
                          );
                          return (
                            <span
                              title={tip}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#F4F8EF] dark:bg-[#193529] border border-[#CFE4B3] dark:border-[#34614A] text-[10px] font-bold text-[#093626] dark:text-[#A3E635] whitespace-nowrap"
                            >
                              <PenLine className="w-2.5 h-2.5 text-[#4D7C0F] dark:text-[#A3E635]" />
                              <span>
                                {t(
                                  `DNA ${bridge.overallKnowledge}%${bridge.rememberedReadings > 0 ? ` · ${bridge.rememberedReadings} זכור` : ''}`,
                                  `DNA ${bridge.overallKnowledge}%${bridge.rememberedReadings > 0 ? ` · ${bridge.rememberedReadings} mem` : ''}`,
                                )}
                              </span>
                            </span>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => {
                            setModelMenuOpen(false);
                            onOpenModelPicker();
                          }}
                          className="text-[10.5px] font-semibold text-[#4D7C0F] dark:text-[#A3E635] hover:text-[#093626] dark:hover:text-[#BEF264] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {hasAnyDirectProviderKey(userAiConfig)
                            ? t('מודלים', 'Models')
                            : t('+ חבר Gemini / Groq חינמי', '+ Connect Free Gemini / Groq')}
                        </button>
                      </div>
                    </>
                  );
                })()}

                {modelMenuOpen && (
                  <div
                    className="absolute bottom-full start-0 mb-1.5 z-50 w-72 rounded-2xl bg-white dark:bg-[#11201B] border border-[#DCE4D8] dark:border-[#243D33] shadow-[0_18px_48px_rgba(9,54,38,0.18)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.55)] p-1.5 space-y-0.5 text-start"
                    onMouseLeave={() => setModelMenuOpen(false)}
                  >
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6B7280] dark:text-[#9AB1A6]">
                      {t('מנוע ה-AI האישי שלך (0 ₪ שרת)', 'Your Personal AI Engine (Zero Server Cost)')}
                    </div>

                    {/* Featured #1: Firebase AI Logic Hybrid Inference (On-Device Nano <-> Cloud) */}
                    <button
                      type="button"
                      onClick={() => {
                        setModelMenuOpen(false);
                        if (onChangeUserAiConfig) {
                          onChangeUserAiConfig(
                            saveUserAiConfig({
                              ...userAiConfig,
                              activeProvider: 'firebase-hybrid',
                            }),
                          );
                        }
                      }}
                      className={`w-full px-2.5 py-2 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer border ${
                        userAiConfig.activeProvider === 'firebase-hybrid'
                          ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16]/60 text-[#093626] dark:text-[#ECFDF5] font-bold'
                          : 'border-transparent text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#FAF8F2] dark:hover:bg-[#1A3028]'
                      }`}
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <span>⚡ Firebase Hybrid (Nano ⇄ Gemini)</span>
                        <span className="text-[9.5px] font-bold px-1 py-0.2 rounded bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626]">
                          HYBRID
                        </span>
                      </span>
                      {userAiConfig.activeProvider === 'firebase-hybrid' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                      )}
                    </button>

                    {/* Direct BYOK Providers (Free tiers first!) */}
                    {(
                      [
                        { id: 'gemini' as const, name: 'Google Gemini 2.5', freeTag: true },
                        { id: 'groq' as const, name: 'Groq (Llama 4 Vision)', freeTag: true },
                        { id: 'openrouter' as const, name: 'OpenRouter (:free / Pro)', freeTag: true },
                        { id: 'ollama' as const, name: 'Ollama (Localhost)', freeTag: true },
                        { id: 'anthropic' as const, name: 'Claude (Anthropic)', freeTag: false },
                        { id: 'openai' as const, name: 'OpenAI (GPT-4.1 / o4)', freeTag: false },
                      ] as const
                    ).map((prov) => {
                      const ready = hasDirectProviderKey(userAiConfig, prov.id);
                      const active = userAiConfig.activeProvider === prov.id;
                      return (
                        <button
                          key={prov.id}
                          type="button"
                          onClick={() => {
                            setModelMenuOpen(false);
                            if (ready && onChangeUserAiConfig) {
                              onChangeUserAiConfig(
                                saveUserAiConfig({ ...userAiConfig, activeProvider: prov.id }),
                              );
                            } else {
                              onOpenModelPicker();
                            }
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? 'bg-[#F4F8EF] dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] font-bold'
                              : 'text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#FAF8F2] dark:hover:bg-[#1A3028]'
                          }`}
                        >
                          <span className="truncate flex items-center gap-1.5">
                            <span>{prov.name}</span>
                            {prov.freeTag && (
                              <span className="text-[9.5px] font-bold px-1 py-0.2 rounded bg-[#DCFCE7] dark:bg-emerald-950/70 text-[#166534] dark:text-emerald-300">
                                {t('חינמי', 'FREE')}
                              </span>
                            )}
                          </span>
                          {active ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                          ) : ready ? (
                            <span className="text-[10px] font-semibold text-[#4D7C0F] dark:text-[#A3E635] shrink-0">
                              {t('ישיר', 'Direct')}
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#6B7280] dark:text-[#9AB1A6] shrink-0">
                              {t('חבר מפתח', 'Add key')}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {/* Local Offline AI (Free & No Key) */}
                    <button
                      type="button"
                      onClick={() => {
                        if (onChangeUserAiConfig) {
                          onChangeUserAiConfig(
                            saveUserAiConfig({ ...userAiConfig, activeProvider: 'local' }),
                          );
                        }
                        setModelMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between cursor-pointer ${
                        userAiConfig.activeProvider === 'local'
                          ? 'bg-[#F4F8EF] dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] font-bold'
                          : 'text-[#112A20] dark:text-[#EAF3EE] hover:bg-[#FAF8F2] dark:hover:bg-[#1A3028]'
                      }`}
                    >
                      <span>
                        {serverQuota?.serverEnabled && serverQuota.hasApiKey
                          ? t(
                              `AI חכם + מקומי (${serverQuota.remaining}/${serverQuota.limit} בענן היום)`,
                              `Smart Cloud + Local (${serverQuota.remaining}/${serverQuota.limit} today)`,
                            )
                          : t('AI מקומי (ללא מפתח · אופליין)', 'Local AI (No Key · Offline)')}
                      </span>
                      {userAiConfig.activeProvider === 'local' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                      )}
                    </button>

                    {serverQuota?.serverEnabled && serverQuota.hasApiKey && (
                      <div className="px-2.5 py-1 text-[10px] text-[#52695E] dark:text-[#9AB1A6] leading-snug">
                        {serverQuota.globalCapReached || serverQuota.remaining === 0
                          ? t(
                              'המכסה היומית בענן התמלאה — עובר אוטומטית למנוע המקומי. ניתן לחבר מפתח אישי למעלה.',
                              'Daily cloud quota reached — automatically using Local AI. Connect a personal key above anytime.',
                            )
                          : t(
                              `מכסה יומית בענן: נותרו ${serverQuota.remaining} מתוך ${serverQuota.limit} (תשובות ממטמון וחישובים מקומיים בחינם).`,
                              `Daily cloud quota: ${serverQuota.remaining} of ${serverQuota.limit} left (cached & local STEM replies are free).`,
                            )}
                      </div>
                    )}

                    <div className="pt-1 mt-1 border-t border-[#EFECE4] dark:border-[#233B32]">
                      <button
                        type="button"
                        onClick={() => {
                          setModelMenuOpen(false);
                          onOpenModelPicker();
                        }}
                        className="w-full px-2.5 py-1.5 rounded-xl text-xs font-bold text-[#093626] dark:text-[#A3E635] bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#E9F2DD] dark:hover:bg-[#1C332B] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('חיבור קסם · Gemini / Groq / Claude', '1-Click Magic Connect · Gemini / Groq')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {(pendingLasso || attachment) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {pendingLasso && (
                  <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#E9F2DD] dark:bg-[#193529] border border-[#B8D78A] dark:border-[#34614A] text-[10px] font-semibold text-[#093626] dark:text-[#ECFDF5]">
                    {pendingLasso.cropDataUrl && (
                      <img
                        src={pendingLasso.cropDataUrl}
                        alt={t('בחירת לאסו', 'Lasso selection')}
                        className="w-6 h-5 rounded object-cover border border-[#9BBF6B]"
                      />
                    )}
                    <span>{pendingLasso.summaryHint}</span>
                    <button
                      type="button"
                      onClick={onClearPendingLasso}
                      className="hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                      aria-label={t('הסר בחירת לאסו', 'Remove lasso selection')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {attachment && (
                  <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] text-[10px] font-semibold text-[#112A20] dark:text-[#EAF3EE]">
                    <Paperclip className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                    <span className="max-w-[140px] truncate">{attachment.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      className="hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                      aria-label={t('הסר קובץ מצורף', 'Remove attachment')}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 bg-[#FAF8F2] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#2A453B] focus-within:border-[#84CC16] focus-within:bg-white dark:focus-within:bg-[#0F1E18] rounded-full px-2 py-1 transition-colors">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.txt,text/plain,.md,text/markdown,.tex,.csv,text/csv"
                onChange={handleAttachFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={t('צרף צילום או קובץ טקסט לשאלה', 'Attach an image or text file to your question')}
                className="p-1.5 rounded-full text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder={t('שאל את Ink או בקש פעולה...', 'Ask Ink or run a command...')}
                className="flex-1 bg-transparent text-xs text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#7D9589] focus:outline-none py-1.5 px-1"
              />

              <button
                type="button"
                onClick={onToggleVoice}
                title={
                  isRecordingVoice
                    ? t('עצור הקלטת שאלה', 'Stop voice recording')
                    : t('שאלה קולית (מיקרופון)', 'Voice question (microphone)')
                }
                className={`p-1.5 rounded-full cursor-pointer shrink-0 transition-colors ${
                  isRecordingVoice
                    ? 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300'
                    : 'text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
                }`}
              >
                {isRecordingVoice ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                type="submit"
                disabled={isLoading || (!composerText.trim() && !pendingLasso && !attachment)}
                className="w-8 h-8 rounded-full bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] disabled:opacity-40 text-white dark:text-[#093626] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label={t('שלח ל-Ink', 'Send to Ink')}
              >
                <Send className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
              </button>
            </div>
          </form>

          {/* INLINE SLIDE-UP CITATION DRAWER (Keeps Notebook Page 100% Visible!) */}
          <AnimatePresence>
            {activeCitation && (
              <motion.div
                key="inline-citation-drawer"
                initial={{ y: '100%', opacity: 0.6 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '100%', opacity: 0.4 }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-x-0 bottom-0 z-30 max-h-[82%] rounded-t-3xl bg-white dark:bg-[#13251F] border-t-2 border-[#84CC16] shadow-[0_-18px_48px_rgba(9,54,38,0.22)] p-4 flex flex-col gap-3 text-start overflow-y-auto"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10.5px] font-bold text-[#65A30D] dark:text-[#A3E635]">
                      {t('מקור אקדמי מצוטט', 'Cited Academic Source')}
                    </div>
                    <h3 className="text-sm font-extrabold text-[#093626] dark:text-[#F0F7F3]">
                      {activeCitation.sourceTitle}
                    </h3>
                    <div className="text-[11px] text-[#6B7280] dark:text-[#9AB1A6]">
                      {activeCitation.locationLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveCitation(null)}
                    className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-xl bg-[#FAF8F2] dark:bg-[#0D1A15] border border-[#E5E0D5] dark:border-[#243D33] p-3 space-y-2 text-xs text-[#21352B] dark:text-[#EAF3EE] leading-relaxed overflow-y-auto">
                  <div className="font-semibold text-[#093626] dark:text-[#A3E635]">
                    {t('קטע רלוונטי מהחומר:', 'Relevant excerpt:')}
                  </div>
                  <p className="whitespace-pre-wrap">{activeCitation.excerpt}</p>
                  {citedSourceObj && citedSourceObj.content && (
                    <div className="pt-2 border-t border-[#E5E0D5] dark:border-[#243D33] text-[11px] text-[#4B5E55] dark:text-[#9AB1A6] whitespace-pre-wrap">
                      {citedSourceObj.content}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  {typeof citedSourceObj?.pageIndex === 'number' && (
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToPageIndex(citedSourceObj.pageIndex!);
                        setActiveCitation(null);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-semibold hover:bg-[#0D4A35] cursor-pointer"
                    >
                      {t('עבור לעמוד במחברת', 'Jump to Page')} {isRtl ? '←' : '→'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveCitation(null)}
                    className="px-3.5 py-2 rounded-xl bg-[#F4F1EA] dark:bg-[#1A3028] text-[#112A20] dark:text-[#EAF3EE] text-xs font-semibold cursor-pointer"
                  >
                    {t('סגור', 'Close')}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* INLINE SLIDE-UP SAFE INSERT DRAWER (No Fullscreen Backdrop Over the Notebook!) */}
          <AnimatePresence>
            {insertDraft && (
              <motion.div
                key="inline-insert-drawer"
                initial={{ y: '100%', opacity: 0.6 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '100%', opacity: 0.4 }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-x-0 bottom-0 z-30 max-h-[88%] rounded-t-3xl bg-white dark:bg-[#13251F] border-t-2 border-[#84CC16] shadow-[0_-18px_48px_rgba(9,54,38,0.24)] p-4 space-y-3 text-start overflow-y-auto"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <InkCompanionAvatar state="writing" size="sm" reducedMotion={effectiveReducedMotion} />
                    <div>
                      <h3 className="text-sm font-extrabold text-[#093626] dark:text-[#F0F7F3]">
                        {t('עריכה ובחירת יעד להכנסה', 'Edit & Choose Destination Page')}
                      </h3>
                      <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                        {t('הדף נשאר גלוי מולך · ניתן לבטל (Undo) בכל רגע', 'Page stays visible · Undo anytime')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setInsertDraft(null)}
                    className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  <label className="space-y-1 text-xs block">
                    <span className="font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      {t('יעד במחברת:', 'Notebook destination:')}
                    </span>
                    <select
                      value={String(insertDestination)}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'current' || val === 'new-page') {
                          setInsertDestination(val);
                        } else {
                          setInsertDestination(Number(val));
                        }
                      }}
                      className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    >
                      <option value="current">
                        {t(
                          `הדף הנוכחי (עמ׳ ${currentPageIndex + 1})`,
                          `Current Page (p. ${currentPageIndex + 1})`,
                        )}
                      </option>
                      {pages.map((p, idx) =>
                        idx === currentPageIndex ? null : (
                          <option key={p.id} value={idx}>
                            {t(`עמוד ${idx + 1}: ${p.title}`, `Page ${idx + 1}: ${p.title}`)}
                          </option>
                        ),
                      )}
                      <option value="new-page">
                        {t('+ צור דף חדש בנושא זה', '+ Create new page in this topic')}
                      </option>
                    </select>
                  </label>

                  <label className="space-y-1 text-xs block">
                    <span className="font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      {t('כותרת הבלוק:', 'Block title:')}
                    </span>
                    <input
                      type="text"
                      value={insertDraft.title}
                      onChange={(e) =>
                        setInsertDraft((d) => (d ? { ...d, title: e.target.value } : d))
                      }
                      className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] px-3 py-1.5 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    />
                  </label>

                  <label className="space-y-1 text-xs block">
                    <span className="font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      {t('טקסט שיוכנס (עריך):', 'Content to insert (editable):')}
                    </span>
                    <textarea
                      rows={3}
                      value={insertDraft.text}
                      onChange={(e) =>
                        setInsertDraft((d) => (d ? { ...d, text: e.target.value } : d))
                      }
                      className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    />
                  </label>

                  <label className="space-y-1 text-xs block">
                    <span className="font-semibold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      {t('נוסחה (אופציונלי):', 'Formula (optional):')}
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      value={insertDraft.formula || ''}
                      onChange={(e) =>
                        setInsertDraft((d) => (d ? { ...d, formula: e.target.value } : d))
                      }
                      placeholder={t('למשל n₁ sin θᵢ = n₂ sin θₜ', 'e.g. n₁ sin θᵢ = n₂ sin θₜ')}
                      className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] px-3 py-1.5 text-xs font-math text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    />
                  </label>
                </div>

                {/* Live Handwriting Preview on Ruled Paper */}
                <div
                  className="rounded-xl border border-[#DFD8CA] dark:border-[#2B4339] bg-[#FBF8F1] px-3.5 py-2.5 space-y-1.5 max-h-40 overflow-y-auto"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(176,165,145,0.28) 27px, rgba(176,165,145,0.28) 28px)',
                  }}
                >
                  {insertDraft.title && (
                    <PersonalInkText
                      text={insertDraft.title}
                      dna={dnaStore}
                      sizePx={16}
                      lineStepPx={28}
                      inkColor="#093626"
                    />
                  )}
                  <PersonalInkText
                    text={insertDraft.text || t('הכנס טקסט לתצוגה מקדימה', 'Enter text to preview')}
                    dna={dnaStore}
                    sizePx={15}
                    lineStepPx={28}
                    inkColor="#112A20"
                  />
                  {insertDraft.formula && (
                    <div dir="ltr" className="pt-0.5">
                      <PersonalInkText
                        text={insertDraft.formula}
                        dna={dnaStore}
                        sizePx={16}
                        lineStepPx={28}
                        inkColor="#093626"
                        className="justify-center"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setInsertDraft(null)}
                    className="px-3.5 py-2 rounded-xl bg-[#F4F1EA] dark:bg-[#1A3028] text-[#112A20] dark:text-[#EAF3EE] text-xs font-semibold cursor-pointer"
                  >
                    {t('ביטול', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onConfirmSafeInsert({
                        draft: insertDraft,
                        destination: insertDestination,
                      });
                      setInsertDraft(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                    <span>{t('אשר והכנס למחברת', 'Confirm & Insert')}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
