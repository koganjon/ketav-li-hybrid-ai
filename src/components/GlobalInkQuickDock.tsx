import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  BookOpen,
  Camera,
  Clock,
  Cpu,
  FileText,
  KeyRound,
  PenLine,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type { CourseNotebook, InkAgentState, ScreenId } from '../types';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import type { LocalAiConfig } from '../engine/localAiEngine';
import type { AgentLearningProfile } from '../engine/privacyVault';
import type { StudyMasteryStore } from '../engine/studyMastery';
import {
  getActiveModelDisplayLabel,
  type UserAiProviderConfig,
} from '../engine/userAiProviders';
import { orchestrateNotebookChat } from '../engine/inkOrchestrator';
import {
  detectInkAppActions,
  type InkAppActionChip,
} from '../engine/inkAppActions';
import { serializePageText } from '../engine/notebookIntelligence';
import { getCourseActiveTopic } from '../data/initialData';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';
import { InkCompanionAvatar, getInkStateLabel } from './InkCompanionAvatar';

export interface QuickDockMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  headline?: string;
  formula?: string;
  chips?: InkAppActionChip[];
}

interface GlobalInkQuickDockProps {
  open: boolean;
  onSetOpen: (open: boolean) => void;
  activeScreen: ScreenId;
  activeCourse?: CourseNotebook;
  courses: CourseNotebook[];
  userName?: string;
  dnaStore: HandwritingDNAStore;
  studyMastery: StudyMasteryStore;
  userAiConfig: UserAiProviderConfig;
  localAiConfig: LocalAiConfig;
  agentProfile: AgentLearningProfile;
  suppressLauncher?: boolean;
  externalSeedPrompt?: string | null;
  onConsumeExternalSeedPrompt?: () => void;
  onOpenModelPicker: () => void;
  onExecuteAction: (chip: InkAppActionChip) => void;
  onHandoffToNotebook: (prompt: string) => void;
}

export function GlobalInkQuickDock({
  open,
  onSetOpen,
  activeScreen,
  activeCourse,
  courses,
  userName,
  dnaStore,
  studyMastery,
  userAiConfig,
  localAiConfig,
  agentProfile,
  suppressLauncher = false,
  externalSeedPrompt,
  onConsumeExternalSeedPrompt,
  onOpenModelPicker,
  onExecuteAction,
  onHandoffToNotebook,
}: GlobalInkQuickDockProps) {
  const { lang, dir, isRtl, t } = useLanguage();
  const { inkFocusMode, reducedMotion } = useInkPreferences();

  const [messages, setMessages] = useState<QuickDockMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamPreview, setStreamPreview] = useState<string | null>(null);
  const [dockSide, setDockSide] = useState<'end' | 'start'>('end');

  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (open && (messages.length > 0 || streamPreview)) {
      endRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }, [open, messages.length, streamPreview, reducedMotion]);

  const sendQuery = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean || isLoading) return;

    const userMsg: QuickDockMessage = {
      id: `qd-u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    // 1. Check fast deterministic UI / App-Action intents first
    const detected = detectInkAppActions({
      query: clean,
      courses,
      activeCourseId: activeCourse?.id,
      lang,
    });

    if (detected.directAction && detected.instantReply) {
      const botMsg: QuickDockMessage = {
        id: `qd-a-${Date.now()}`,
        role: 'assistant',
        text: detected.instantReply,
        chips: detected.chips,
      };
      setMessages((prev) => [...prev, botMsg]);
      onExecuteAction(detected.directAction);
      return;
    }

    // 2. Run real Ink AI Orchestrator across the active course context
    setIsLoading(true);
    setStreamPreview(null);
    try {
      const topic = activeCourse ? getCourseActiveTopic(activeCourse) : undefined;
      const activePage = topic?.pages?.[topic.activePageIndex || 0] || activeCourse?.pages?.[0];
      const pageNotes = activePage ? serializePageText(activePage) : '';

      const res = await orchestrateNotebookChat({
        userAiConfig,
        localConfig: localAiConfig,
        agentProfile,
        studyMastery,
        lang,
        message: clean,
        actionType: 'chat',
        aiScope: 'notebook',
        courseTitle: activeCourse?.title || t('סביבת הלמידה', 'Study Workspace'),
        lectureTitle: topic?.title || activePage?.title || t('סקירה כללית', 'Overview'),
        pageNotes,
        authorizedSources: [],
        chatHistory: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
        onStreamPreview: (txt) => setStreamPreview(txt),
      });

      const replyText =
        res.source === 'direct'
          ? res.directResponse.explanation
          : res.localResponse.explanation;
      const headline =
        res.source === 'direct'
          ? res.directResponse.headline
          : res.localResponse.headline;
      const formula =
        res.source === 'direct'
          ? res.directResponse.formula
          : res.localResponse.formula;

      setMessages((prev) => [
        ...prev,
        {
          id: `qd-a-${Date.now()}`,
          role: 'assistant',
          headline,
          text: replyText,
          formula,
          chips: detected.chips,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `qd-err-${Date.now()}`,
          role: 'assistant',
          text:
            err instanceof Error
              ? err.message
              : t('לא הצלחתי להשלים את הבקשה כרגע.', 'Could not complete request right now.'),
          chips: [
            {
              id: 'err-connect',
              kind: 'open-ai-connect',
              label: t('חבר מנוע AI (Gemini / Groq חינמי) ✦', 'Connect Free Gemini / Groq AI ✦'),
              primary: true,
            },
          ],
        },
      ]);
    } finally {
      setIsLoading(false);
      setStreamPreview(null);
    }
  };

  useEffect(() => {
    if (open && externalSeedPrompt && externalSeedPrompt.trim()) {
      const q = externalSeedPrompt.trim();
      onConsumeExternalSeedPrompt?.();
      void sendQuery(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, externalSeedPrompt]);

  if (activeScreen === 'landing' || activeScreen === 'notebook') {
    return null;
  }

  const inkState: InkAgentState = isLoading ? 'thinking' : inkFocusMode ? 'paused' : 'idle';
  const modelDisplay = getActiveModelDisplayLabel(userAiConfig, lang);

  const screenQuickChips: InkAppActionChip[] = (() => {
    if (activeScreen === 'practice') {
      return [
        {
          id: 'sc-ai',
          kind: 'open-ai-connect',
          label: t('חבר AI לבדיקת כתב יד ✦', 'Connect AI for Ink Grading ✦'),
          primary: !modelDisplay.isPersonalDirect,
        },
        {
          id: 'sc-exam',
          kind: 'open-exam-mode',
          examTab: 'cheatsheet',
          courseId: activeCourse?.id,
          label: t('דף נוסחאות לקורס', 'Course Formula Sheet'),
        },
        {
          id: 'sc-nb',
          kind: 'navigate-notebook',
          courseId: activeCourse?.id,
          label: t('פתח מחברת הקורס', 'Open Course Notebook'),
        },
      ];
    }
    if (activeScreen === 'convert') {
      return [
        {
          id: 'sc-scan',
          kind: 'open-board-scanner',
          label: t('סרוק לוח / דף במצלמה', 'Scan Whiteboard / Photo'),
          primary: true,
        },
        {
          id: 'sc-hw',
          kind: 'open-handwriting-lab',
          label: t(`דיוק כתב היד (${dnaStore.overallKnowledge}%)`, `Handwriting Lab (${dnaStore.overallKnowledge}%)`),
        },
      ];
    }
    if (activeScreen === 'handwriting') {
      return [
        {
          id: 'sc-cal',
          kind: 'download-calibration-sheet',
          label: t('הורד דף כיול ב-1 שנייה', 'Download 1s Calibration Sheet'),
          primary: true,
        },
        {
          id: 'sc-conv',
          kind: 'open-convert',
          label: t('המר מסמך לכתב ידי', 'Convert Document to My Ink'),
        },
      ];
    }
    return [
      {
        id: 'sc-nb-main',
        kind: 'navigate-notebook',
        courseId: activeCourse?.id,
        label: activeCourse
          ? t(`פתח מחברת: ${activeCourse.title}`, `Open: ${activeCourse.title}`)
          : t('פתח מחברת', 'Open Notebook'),
        primary: true,
      },
      {
        id: 'sc-exam-main',
        kind: 'open-exam-mode',
        examTab: 'cheatsheet',
        courseId: activeCourse?.id,
        label: t('מצב מבחן ונוסחאות', 'Exam Mode & Formulas'),
      },
      {
        id: 'sc-scan-main',
        kind: 'open-board-scanner',
        label: t('סרוק לוח', 'Scan Board'),
      },
      {
        id: 'sc-prac-main',
        kind: 'open-practice',
        courseId: activeCourse?.id,
        label: t('תרגול חכם', 'Smart Practice'),
      },
    ];
  })();

  const renderChipIcon = (kind: InkAppActionChip['kind']) => {
    switch (kind) {
      case 'open-ai-connect':
        return <KeyRound className="w-3 h-3 shrink-0" />;
      case 'open-board-scanner':
        return <Camera className="w-3 h-3 shrink-0" />;
      case 'start-focus-timer':
        return <Clock className="w-3 h-3 shrink-0" />;
      case 'open-practice':
        return <Target className="w-3 h-3 shrink-0" />;
      case 'open-convert':
        return <FileText className="w-3 h-3 shrink-0" />;
      case 'open-handwriting-lab':
      case 'download-calibration-sheet':
        return <PenLine className="w-3 h-3 shrink-0" />;
      case 'navigate-notebook':
      case 'navigate-course':
        return <BookOpen className="w-3 h-3 shrink-0" />;
      default:
        return <Sparkles className="w-3 h-3 shrink-0" />;
    }
  };

  const sidePosClass = dockSide === 'end' ? 'end-4' : 'start-4';

  return (
    <>
      {/* Subtle Floating Living Ink Launcher Orb on Non-Notebook Screens */}
      <AnimatePresence>
        {!open && !inkFocusMode && !suppressLauncher && (
          <motion.button
            key="global-ink-orb"
            type="button"
            initial={{ opacity: 0, scale: 0.8, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 12 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            onClick={() => onSetOpen(true)}
            title={t('דבר עם Ink או הפעל פעולה חכמה (Alt+I)', 'Ask Ink or run a smart action (Alt+I)')}
            aria-label={t('פתח את Ink', 'Open Ink Companion')}
            className={`fixed bottom-20 md:bottom-5 ${sidePosClass} z-40 group flex items-center gap-2 rounded-full pl-1.5 pr-3 py-1.5 ketav-glass-pill hover:scale-103 transition-transform cursor-pointer no-print`}
            dir={dir}
          >
            <InkCompanionAvatar state={inkState} size="sm" showAura reducedMotion={reducedMotion} />
            <div className="text-start hidden sm:block">
              <div className="text-[11px] font-extrabold text-[#093626] dark:text-[#F0F7F3] leading-tight flex items-center gap-1">
                <span>Ink</span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#84CC16]" />
              </div>
              <div className="text-[9.5px] text-[#4B5E55] dark:text-[#9AB1A6] leading-tight">
                {modelDisplay.isPersonalDirect
                  ? modelDisplay.shortLabel
                  : t('שאל או הפעל פעולה', 'Ask or launch tool')}
              </div>
            </div>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Spring-Animated Omnipresent Ink Quick Window */}
      <AnimatePresence>
        {open && (
          <motion.aside
            key="global-ink-window"
            dir={dir}
            aria-label={t('חלונית Ink החכמה', 'Ink Smart Quick Window')}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={
              reducedMotion
                ? { duration: 0.1 }
                : { type: 'spring', stiffness: 410, damping: 32 }
            }
            className={`fixed bottom-20 md:bottom-4 ${sidePosClass} z-45 w-[380px] max-w-[calc(100vw-24px)] max-h-[min(620px,calc(100dvh-100px))] rounded-3xl bg-white/98 dark:bg-[#11201B]/98 backdrop-blur-xl border border-[#DCE4D8] dark:border-[#243D33] shadow-[0_24px_64px_rgba(9,54,38,0.22)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.6)] flex flex-col overflow-hidden no-print`}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-[#EFECE4] dark:border-[#233B32] bg-[#FCFBF7] dark:bg-[#14251F] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <InkCompanionAvatar state={inkState} size="sm" showAura reducedMotion={reducedMotion} />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#093626] dark:text-[#F0F7F3] truncate">
                    {t('Ink · מלווה חכם בכל מסך', 'Ink · Everywhere Companion')}
                  </div>
                  <div className="text-[10px] text-[#586A61] dark:text-[#9AB1A6] truncate">
                    {getInkStateLabel(inkState, undefined, lang)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setDockSide((s) => (s === 'end' ? 'start' : 'end'))}
                  title={t('העבר חלון לצד השני', 'Snap window to opposite side')}
                  className="px-2 py-1 rounded-lg text-[10px] font-bold text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1C332B] cursor-pointer"
                >
                  ⇄
                </button>
                <button
                  type="button"
                  onClick={() => onSetOpen(false)}
                  aria-label={t('סגור', 'Close')}
                  className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1C332B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {messages.length === 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-2xl bg-[#F6F9F2] dark:bg-[#152820] border border-[#DCE8D1] dark:border-[#243D33] p-3">
                    <InkCompanionAvatar state={inkState} behavior="arrive" size="md" showAura reducedMotion={reducedMotion} />
                    <div className="text-xs text-[#163024] dark:text-[#EAF3EE] leading-relaxed">
                      <div className="font-extrabold text-[#093626] dark:text-[#A3E635]">
                        {userName?.trim()
                          ? t(`היי ${userName.trim()}! איך לעזור כאן?`, `Hi ${userName.trim()}! How can I help here?`)
                          : t('היי! איך אוכל לעזור כאן?', 'Hi! How can I help right here?')}
                      </div>
                      <p className="text-[11px] text-[#4B5E55] dark:text-[#9AB1A6] mt-0.5">
                        {t(
                          'אפשר לשאול כל שאלה לימודית, לפתוח כלים בלחיצה או להמשיך ישירות לתוך המחברת.',
                          'Ask any study question, launch tools in 1 click, or jump straight into your notebook.',
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Contextual Quick Actions */}
                  <div className="space-y-1.5">
                    <div className="text-[10.5px] font-bold text-[#586A61] dark:text-[#9AB1A6] px-0.5">
                      {t('פעולות מהירות למסך זה:', 'Quick actions for this screen:')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {screenQuickChips.map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => onExecuteAction(chip)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                            chip.primary
                              ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] hover:bg-[#0D4A35]'
                              : 'bg-[#FAF8F2] dark:bg-[#152721] hover:bg-[#EFF5E7] dark:hover:bg-[#1D352C] border border-[#E2DDD0] dark:border-[#243D33] text-[#093626] dark:text-[#EAF3EE]'
                          }`}
                        >
                          {renderChipIcon(chip.kind)}
                          <span>{chip.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((m) =>
                    m.role === 'user' ? (
                      <div key={m.id} className="flex justify-start">
                        <div className="max-w-[88%] rounded-2xl bg-[#F2EFE8] dark:bg-[#1A2F27] text-[#112A20] dark:text-[#EAF3EE] px-3 py-2 text-xs">
                          {m.text}
                        </div>
                      </div>
                    ) : (
                      <div key={m.id} className="space-y-2 text-start">
                        {m.headline && (
                          <div className="text-xs font-extrabold text-[#093626] dark:text-[#A3E635]">
                            {m.headline}
                          </div>
                        )}
                        <p className="text-xs text-[#1F3128] dark:text-[#EAF3EE] leading-relaxed whitespace-pre-wrap">
                          {m.text}
                        </p>
                        {m.formula && (
                          <div
                            dir="ltr"
                            className="rounded-xl bg-[#FAF8F2] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] px-3 py-1.5 text-center font-math text-xs font-semibold text-[#093626] dark:text-[#A3E635]"
                          >
                            {m.formula}
                          </div>
                        )}
                        {m.chips && m.chips.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {m.chips.map((chip) => (
                              <button
                                key={chip.id}
                                type="button"
                                onClick={() => onExecuteAction(chip)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[11px] font-bold cursor-pointer"
                              >
                                {renderChipIcon(chip.kind)}
                                <span>{chip.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => onHandoffToNotebook(m.text)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4D7C0F] dark:text-[#A3E635] hover:underline cursor-pointer"
                        >
                          <span>{t('פתח במחברת לכתיבה בכתב ידך', 'Continue in Notebook in your handwriting')}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    ),
                  )}

                  {isLoading && (
                    <div className="rounded-xl bg-[#F4F8EF] dark:bg-[#162E24] border border-[#CFE0C8] dark:border-[#2A4C3C] px-3 py-2 text-xs text-[#093626] dark:text-[#ECFDF5] space-y-1">
                      <div className="flex items-center gap-2 font-semibold">
                        <InkCompanionAvatar state="thinking" size="xs" reducedMotion={reducedMotion} />
                        <span>{t('Ink חושב...', 'Ink is thinking...')}</span>
                      </div>
                      {streamPreview && (
                        <p className="text-[11.5px] opacity-90 whitespace-pre-wrap">{streamPreview}</p>
                      )}
                    </div>
                  )}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            {/* Footer Composer + 1-Click Model Pill */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuery(input);
              }}
              className="px-3.5 py-2.5 border-t border-[#EFECE4] dark:border-[#233B32] bg-white dark:bg-[#14251F] space-y-2 shrink-0"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onOpenModelPicker}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF8F2] dark:bg-[#0D1A15] hover:bg-[#EFF5E7] dark:hover:bg-[#193529] border border-[#E2DDD0] dark:border-[#243D33] text-[10.5px] font-bold text-[#093626] dark:text-[#EAF3EE] cursor-pointer max-w-[220px]"
                >
                  {modelDisplay.isPersonalDirect ? (
                    <ShieldCheck className="w-3 h-3 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />
                  ) : (
                    <Cpu className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                  )}
                  <span className="truncate">{modelDisplay.shortLabel}</span>
                  {!modelDisplay.isPersonalDirect && (
                    <span className="text-[#4D7C0F] dark:text-[#A3E635] shrink-0">
                      · {t('+ חבר AI', '+ Connect')}
                    </span>
                  )}
                </button>

                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMessages([])}
                    className="text-[10.5px] text-[#6B7280] dark:text-[#9AB1A6] hover:underline cursor-pointer"
                  >
                    {t('נקה', 'Clear')}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  ref={inputRef}
                  type="text"
                  dir="auto"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t(
                    'שאל את Ink או בקש פעולה (למשל: פתח מצב מבחן)...',
                    'Ask Ink or type a command (e.g. open exam mode)...',
                  )}
                  className="flex-1 min-w-0 rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] focus:bg-white dark:focus:bg-[#11221C] focus:border-[#84CC16] focus:outline-none px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE]"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isLoading}
                  aria-label={t('שלח', 'Send')}
                  className="w-8 h-8 rounded-xl bg-[#093626] dark:bg-[#A3E635] disabled:opacity-40 text-[#A3E635] dark:text-[#093626] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Send className={`w-3.5 h-3.5 ${isRtl ? '-scale-x-100' : ''}`} />
                </button>
              </div>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
