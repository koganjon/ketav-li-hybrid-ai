import React, { useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Download,
  Globe,
  KeyRound,
  Keyboard,
  Lock,
  Moon,
  PenLine,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Unlock,
  User,
  X,
} from 'lucide-react';
import type { AiRoutingMode, LocalAiConfig, LocalAiProbeResult } from '../engine/localAiEngine';
import { probeLocalAiEnvironment } from '../engine/localAiEngine';
import {
  clearPlaintextVaultMirror,
  decryptVaultPayload,
  encryptVaultPayload,
  getExplanationStyleLabel,
  getStudyPaceLabel,
  summarizeAgentMemoryInsights,
  type AgentLearningProfile,
  type EncryptedVaultEnvelope,
  type ExplanationStylePref,
  type PrivateAgentVaultSecretPayload,
  type StudyPacePref,
} from '../engine/privacyVault';
import type { StudyMasteryStore } from '../engine/studyMastery';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences, type InkMotionMode } from '../i18n/InkPreferencesContext';
import { useTheme } from '../i18n/ThemeContext';
import {
  getActiveModelDisplayLabel,
  loadUserAiConfig,
  type UserAiProviderConfig,
} from '../engine/userAiProviders';
import { ConfirmModal } from './ConfirmModal';

interface PrivateAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName?: string;
  onUpdateUserName?: (name: string) => void;
  localAiConfig: LocalAiConfig;
  onUpdateLocalAiConfig: (next: LocalAiConfig) => void;
  userAiConfig?: UserAiProviderConfig;
  onOpenModelPicker?: () => void;
  agentProfile: AgentLearningProfile;
  onUpdateAgentProfile: (next: AgentLearningProfile) => void;
  studyMastery: StudyMasteryStore;
  onHydrateFromVault: (payload: PrivateAgentVaultSecretPayload) => void;
  vaultEnvelope: EncryptedVaultEnvelope | null;
  vaultUnlocked: boolean;
  isCloudVerified: boolean;
  onSetVaultState: (opts: {
    envelope: EncryptedVaultEnvelope | null;
    passphrase: string | null;
  }) => Promise<void> | void;
  onOpenVault?: () => void;
  onOpenQuickGuide?: () => void;
  onOpenLegalGuide?: () => void;
  onNavigateHandwriting?: () => void;
  onLoadDemo?: () => void;
  onResetHandwriting?: () => void;
}

type ModalTab = 'general' | 'backup' | 'privacy';

const STYLE_OPTION_IDS: ExplanationStylePref[] = [
  'step-by-step',
  'visual-intuition',
  'concise-math',
  'socratic',
];

const PACE_OPTIONS: StudyPacePref[] = ['relaxed', 'balanced', 'intensive'];

export function PrivateAiModal({
  isOpen,
  onClose,
  userName = '',
  onUpdateUserName,
  localAiConfig,
  onUpdateLocalAiConfig,
  userAiConfig,
  onOpenModelPicker,
  agentProfile,
  onUpdateAgentProfile,
  studyMastery,
  onHydrateFromVault,
  vaultEnvelope,
  vaultUnlocked,
  isCloudVerified,
  onSetVaultState,
  onOpenVault,
  onOpenQuickGuide,
  onOpenLegalGuide,
  onNavigateHandwriting,
  onLoadDemo,
  onResetHandwriting,
}: PrivateAiModalProps) {
  const { lang, dir, setLang, t } = useLanguage();
  const { theme, setTheme } = useTheme();
  const {
    motionMode,
    setMotionMode,
    osReducedMotion,
    inkFocusMode,
    setInkFocusMode,
  } = useInkPreferences();
  const [activeTab, setActiveTab] = useState<ModalTab>('general');
  const [probe, setProbe] = useState<LocalAiProbeResult | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [showAdvancedLocal, setShowAdvancedLocal] = useState(false);

  const [nameDraft, setNameDraft] = useState(userName);
  const [customNoteDraft, setCustomNoteDraft] = useState(agentProfile.customTutorNote);
  const [passphraseInput, setPassphraseInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultStatusMsg, setVaultStatusMsg] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [confirmResetVault, setConfirmResetVault] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'demo' | 'reset' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNameDraft(userName);
    setCustomNoteDraft(agentProfile.customTutorNote);
    setVaultError(null);
    setVaultStatusMsg(null);
    setConfirmResetVault(false);
    setShowAdvancedLocal(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const runProbe = async (cfg: LocalAiConfig = localAiConfig) => {
    setIsProbing(true);
    try {
      const res = await probeLocalAiEnvironment(cfg);
      setProbe(res);
    } finally {
      setIsProbing(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'privacy' && showAdvancedLocal && !probe) {
      void runProbe();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeTab, showAdvancedLocal]);

  if (!isOpen) return null;

  const styleOptions: Array<{ id: ExplanationStylePref; desc: string }> = [
    {
      id: 'step-by-step',
      desc: t('פירוק לוגי מובנה שלב אחרי שלב', 'Structured step-by-step logical breakdown'),
    },
    {
      id: 'visual-intuition',
      desc: t('הסבר אינטואיטיבי ודוגמאות מהמציאות', 'Intuitive explanation with real-world examples'),
    },
    {
      id: 'concise-math',
      desc: t('נוסחאות ישירות ותמצות אקדמי חד', 'Direct equations and sharp academic conciseness'),
    },
    {
      id: 'socratic',
      desc: t('שאלות מכוונות שמובילות להבנה עצמית', 'Guided questions leading you to the answer'),
    },
  ];
  void STYLE_OPTION_IDS;

  const memoryInsights = summarizeAgentMemoryInsights(studyMastery, lang);

  const handleSaveGeneralProfile = () => {
    if (onUpdateUserName) {
      onUpdateUserName(nameDraft.trim());
    }
    onUpdateAgentProfile({
      ...agentProfile,
      customTutorNote: customNoteDraft.slice(0, 240),
      updatedAt: Date.now(),
    });
    setVaultStatusMsg(t('ההגדרות נשמרו.', 'Settings saved.'));
  };

  const handleCreateOrUpdateVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    setVaultStatusMsg(null);
    const clean = passphraseInput.trim();
    if (clean.length < 8) {
      setVaultError(
        t('קוד ההגנה חייב להכיל לפחות 8 תווים.', 'Passphrase must be at least 8 characters.'),
      );
      return;
    }
    if (clean !== confirmPassInput.trim()) {
      setVaultError(t('שדות הקוד אינם זהים.', 'Passphrases do not match.'));
      return;
    }

    setVaultBusy(true);
    try {
      const nextProfile: AgentLearningProfile = {
        ...agentProfile,
        customTutorNote: customNoteDraft.slice(0, 240),
        updatedAt: Date.now(),
      };
      onUpdateAgentProfile(nextProfile);
      const envelope = await encryptVaultPayload(clean, {
        schema: 'ketavli-private-agent-v1',
        savedAt: Date.now(),
        agentProfile: nextProfile,
        studyMastery,
      });
      await onSetVaultState({ envelope, passphrase: clean });
      setPassphraseInput('');
      setConfirmPassInput('');
      setConfirmResetVault(false);
      setVaultStatusMsg(
        isCloudVerified
          ? t(
              'הנתונים הוצפנו במכשיר וסונכרנו לענן בצורה מאובטחת (AES-256-GCM).',
              'Encrypted on device and synced securely to the cloud (AES-256-GCM).',
            )
          : t(
              'הנתונים הוצפנו ונשמרו מקומית במכשיר שלך (AES-256-GCM).',
              'Encrypted and stored locally on your device (AES-256-GCM).',
            ),
      );
    } catch (err) {
      setVaultError(
        err instanceof Error ? err.message : t('שגיאה בשמירת ההצפנה.', 'Error saving encryption.'),
      );
    } finally {
      setVaultBusy(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultEnvelope) return;
    setVaultError(null);
    setVaultStatusMsg(null);
    const clean = passphraseInput.trim();
    if (!clean) {
      setVaultError(t('הזינו את קוד הכספת לפתיחה.', 'Enter your vault passphrase to unlock.'));
      return;
    }

    setVaultBusy(true);
    try {
      const secret = await decryptVaultPayload(clean, vaultEnvelope);
      onHydrateFromVault(secret);
      setCustomNoteDraft(secret.agentProfile.customTutorNote);
      await onSetVaultState({ envelope: vaultEnvelope, passphrase: clean });
      setPassphraseInput('');
      setVaultStatusMsg(
        t('הכספת נפתחה — העדפות הלמידה שוחזרו בהצלחה.', 'Vault unlocked — study preferences restored.'),
      );
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : t('קוד שגוי.', 'Incorrect passphrase.'));
    } finally {
      setVaultBusy(false);
    }
  };

  const handleLockVault = async () => {
    setVaultError(null);
    setPassphraseInput('');
    setConfirmPassInput('');
    clearPlaintextVaultMirror();
    await onSetVaultState({ envelope: vaultEnvelope, passphrase: null });
    setVaultStatusMsg(
      t(
        'ההצפנה ננעלה — מפתח הפענוח והמטמון הגלוי הוסרו מהמכשיר.',
        'Vault locked — decryption key and plaintext cache cleared from device.',
      ),
    );
  };

  const handleExportEncryptedBackup = () => {
    if (!vaultEnvelope) return;
    const blob = new Blob([JSON.stringify(vaultEnvelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ketavli-encrypted-vault-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isAutomaticRouting = localAiConfig.routingMode !== 'local-only';

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={t('הגדרות פרטיות ו-AI מקומי', 'Privacy & Local AI Settings')}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 bg-[#071E15]/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#FCFBF7] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl p-6 space-y-5 text-start text-[#112A20] dark:text-[#EAF3EE]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EAE5D9] dark:border-[#233B32] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#093626] dark:bg-[#18382B] flex items-center justify-center text-[#A3E635]">
                <Settings className="w-4 h-4" />
              </div>
              <h2 className="text-lg font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('הגדרות', 'Settings')}</h2>
            </div>
            <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
              {t(
                'הכל פועל אוטומטית ברקע — כאן תוכלו להתאים אישית את המראה, השפה, Ink, גיבויים ואפשרויות פרטיות.',
                'Everything works automatically in the background — customize appearance, language, Ink, backups, and privacy controls here.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1A3129] cursor-pointer"
            aria-label={t('סגור הגדרות', 'Close settings')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Clean Settings Tabs */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#F1EDE2] dark:bg-[#0C1814] p-1 rounded-2xl border border-[#E2DDD0] dark:border-[#233B32]">
          <button
            type="button"
            onClick={() => {
              setActiveTab('general');
              setVaultError(null);
              setVaultStatusMsg(null);
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'general'
                ? 'bg-white dark:bg-[#183028] text-[#093626] dark:text-[#F0F7F3] shadow-2xs'
                : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-[#EAF3EE]'
            }`}
          >
            <Brain className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>{t('כללי והתאמה', 'General & Style')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('backup');
              setVaultError(null);
              setVaultStatusMsg(null);
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'backup'
                ? 'bg-white dark:bg-[#183028] text-[#093626] dark:text-[#F0F7F3] shadow-2xs'
                : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-[#EAF3EE]'
            }`}
          >
            <Archive className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>{t('גיבוי ונתונים', 'Backup & Data')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('privacy');
              setVaultError(null);
              setVaultStatusMsg(null);
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'privacy'
                ? 'bg-white dark:bg-[#183028] text-[#093626] dark:text-[#F0F7F3] shadow-2xs'
                : 'text-[#586A61] dark:text-[#9AB1A6] hover:text-[#112A20] dark:hover:text-[#EAF3EE]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
            <span>{t('פרטיות ואבטחה', 'Privacy & Security')}</span>
          </button>
        </div>

        {/* TAB 1: General & Personalization (Default) */}
        {activeTab === 'general' && (
          <div className="space-y-4">
            {/* Connected Ink AI Engine Quick Hub */}
            {onOpenModelPicker && (
              <div className="rounded-2xl border-2 border-[#84CC16]/70 bg-gradient-to-br from-[#F5FAF0] to-[#EAF5DC] dark:from-[#152B21] dark:to-[#11221A] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#093626] dark:text-[#ECFDF5]">
                    <Sparkles className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                    <span>{t('מנוע ה-AI המחובר ל-Ink', 'Ink Connected AI Engine')}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] text-[10px] font-bold">
                      {getActiveModelDisplayLabel(userAiConfig || loadUserAiConfig(), lang).shortLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#3F564A] dark:text-[#A8C2B5]">
                    {t(
                      'חברו Gemini חינמי, Groq חינמי, Claude, OpenAI או Ollama מקומי בהדבקה חכמה בלחיצה אחת.',
                      'Connect Free Gemini, Free Groq, Claude, OpenAI, or local Ollama with 1-click Magic Paste.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenModelPicker();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                  <span>{t('חבר / החלף מודל AI ✦', 'Connect / Switch AI ✦')}</span>
                </button>
              </div>
            )}

            {/* Appearance & Theme Toggle (Light / Dark, persisted in localStorage) */}
            <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {theme === 'dark' ? (
                    <Moon className="w-3.5 h-3.5 text-[#A3E635]" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-[#65A30D]" />
                  )}
                  <span>{t('מראה וערכת נושא', 'Appearance & Theme')}</span>
                </div>
                <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                  {t(
                    'מעבר בין מצב בהיר לכהה לממשק האפליקציה (נשמר אוטומטית בדפדפן).',
                    'Switch between light and dark interface themes (saved automatically in this browser).',
                  )}
                </p>
              </div>
              <div
                role="group"
                aria-label={t('בחירת ערכת נושא', 'Select theme')}
                className="grid grid-cols-2 gap-1.5 bg-[#F4F1EA] dark:bg-[#0C1814] p-1 rounded-xl border border-[#E2DDD0] dark:border-[#233B32] shrink-0"
              >
                <button
                  type="button"
                  aria-pressed={theme === 'light'}
                  onClick={() => setTheme('light')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#84CC16] ${
                    theme === 'light'
                      ? 'bg-[#093626] text-white shadow-2xs'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                  }`}
                >
                  <Sun className={`w-3.5 h-3.5 ${theme === 'light' ? 'text-[#A3E635]' : ''}`} />
                  <span>{t('בהיר', 'Light')}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={theme === 'dark'}
                  onClick={() => setTheme('dark')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#84CC16] ${
                    theme === 'dark'
                      ? 'bg-[#A3E635] text-[#093626] shadow-2xs'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{t('כהה', 'Dark')}</span>
                </button>
              </div>
            </div>

            {/* Interface Language Switcher Card */}
            <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  <Globe className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>{t('שפת ממשק ותשובות AI', 'Interface & AI Response Language')}</span>
                </div>
                <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                  {t(
                    'מחליף את שפת הממשק, כיוון הדף והתגובות של Ink, התרגול והמרת המסמכים.',
                    'Switches interface language, page direction, Ink agent, practice grading, and demo content.',
                  )}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5 bg-[#F4F1EA] dark:bg-[#0C1814] p-1 rounded-xl border border-[#E2DDD0] dark:border-[#233B32] shrink-0">
                <button
                  type="button"
                  onClick={() => setLang('he')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    lang === 'he'
                      ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                  }`}
                >
                  עברית (RTL)
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    lang === 'en'
                      ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                  }`}
                >
                  English (LTR)
                </button>
              </div>
            </div>

            {/* Living Companion & Motion Accessibility Settings */}
            <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('דמות Ink ומצב מיקוד', 'Ink Companion & Focus Mode')}</span>
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                    {t(
                      'Ink נרגע אוטומטית בזמן כתיבה — כאן ניתן להפעיל מצב מיקוד שקט קבוע.',
                      'Ink stays quiet automatically while writing — toggle persistent focus mode here.',
                    )}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1 bg-[#F4F1EA] dark:bg-[#0C1814] p-1 rounded-xl border border-[#E2DDD0] dark:border-[#233B32] shrink-0">
                  <button
                    type="button"
                    onClick={() => setInkFocusMode(false)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      !inkFocusMode
                        ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                        : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                    }`}
                  >
                    {t('מלווה פעיל', 'Active Ink')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInkFocusMode(true)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      inkFocusMode
                        ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                        : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                    }`}
                  >
                    {t('מצב מיקוד שקט', 'Focus Quiet')}
                  </button>
                </div>
              </div>

              <div className="pt-2.5 border-t border-[#EFECE4] dark:border-[#233B32] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('תנועה ואנימציות של Ink', 'Companion Motion & Animations')}
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                    {osReducedMotion
                      ? t('המערכת שלך מבקשת תנועה מופחתת כברירת מחדל.', 'Your system currently prefers reduced motion.')
                      : t('בחר בין תנועה חיה מלאה או הפחתת תנועה.', 'Choose full living motion or reduced motion.')}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-1 bg-[#F4F1EA] dark:bg-[#0C1814] p-1 rounded-xl border border-[#E2DDD0] dark:border-[#233B32] shrink-0">
                  {(
                    [
                      { id: 'system', label: t('אוטומטי', 'Auto OS') },
                      { id: 'full', label: t('מלאה', 'Full') },
                      { id: 'reduced', label: t('מופחתת', 'Reduced') },
                    ] as Array<{ id: InkMotionMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMotionMode(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        motionMode === opt.id
                          ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                          : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#EAF3EE]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Personal Name */}
            {onUpdateUserName && (
              <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  <User className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>{t('שם תצוגה אישי', 'Personal Display Name')}</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder={t('השם שלך...', 'Your name...')}
                    className="flex-1 rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF9F5] dark:bg-[#0D1A15] px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#8A9991] focus:outline-none focus:border-[#84CC16]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveGeneralProfile}
                    className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {t('שמור', 'Save')}
                  </button>
                </div>
              </div>
            )}

            {/* Agent Insights Summary */}
            {(memoryInsights.weakConcepts.length > 0 || memoryInsights.topErrorPatterns.length > 0) && (
              <div className="rounded-2xl bg-[#EEF5E9] dark:bg-[#142B21] border border-[#D4E2C8] dark:border-[#2A493A] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#093626] dark:text-[#ECFDF5]">
                    {t('תמונת המצב ש-Ink למד עליך', 'What Ink Learned About Your Progress')}
                  </span>
                  <span className="text-[11px] text-[#4B5E55] dark:text-[#9AB1A6]">{memoryInsights.masteryOverview}</span>
                </div>
                {memoryInsights.weakConcepts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-[#7D4B16] dark:text-amber-300">
                      {t('נושאים לחיזוק:', 'Topics to reinforce:')}
                    </span>
                    {memoryInsights.weakConcepts.map((c) => (
                      <span
                        key={c}
                        className="px-2 py-0.5 rounded-lg bg-white dark:bg-amber-950/50 border border-[#E7C998] dark:border-amber-700/60 text-[#7D4B16] dark:text-amber-200 font-medium"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
                {memoryInsights.topErrorPatterns.length > 0 && (
                  <div className="text-[11px] text-[#2B4237] dark:text-[#C4D6CD]">
                    <span className="font-bold">
                      {t('דפוסי טעות חוזרים: ', 'Recurring error patterns: ')}
                    </span>
                    {memoryInsights.topErrorPatterns.join(' · ')}
                  </div>
                )}
              </div>
            )}

            {/* Ink Explanation Style */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('איך תרצה שהסוכן Ink יסביר לך?', 'How would you like Ink to explain concepts?')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {styleOptions.map((opt) => {
                  const selected = agentProfile.explanationStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateAgentProfile({
                          ...agentProfile,
                          explanationStyle: opt.id,
                          updatedAt: Date.now(),
                        })
                      }
                      className={`p-3 rounded-2xl border text-start space-y-0.5 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5]'
                          : 'bg-white dark:bg-[#152721] border-[#E2DDD0] dark:border-[#243D33] hover:bg-[#F7FAF4] dark:hover:bg-[#1B312A]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{getExplanationStyleLabel(opt.id, lang)}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />}
                      </div>
                      <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Study Pace */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('קצב תרגול ולמידה מועדף:', 'Preferred study pace:')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PACE_OPTIONS.map((p) => {
                  const selected = agentProfile.studyPace === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        onUpdateAgentProfile({
                          ...agentProfile,
                          studyPace: p,
                          updatedAt: Date.now(),
                        })
                      }
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635]'
                          : 'bg-white dark:bg-[#152721] border-[#E2DDD0] dark:border-[#243D33] text-[#2B4237] dark:text-[#D5E3DC] hover:bg-[#F4F1EA] dark:hover:bg-[#1B312A]'
                      }`}
                    >
                      {getStudyPaceLabel(p, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Tutor Instruction */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('הנחיה קבועה לסוכן האישי', 'Standing Instruction for Ink')}
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={customNoteDraft}
                onChange={(e) => setCustomNoteDraft(e.target.value)}
                placeholder={t(
                  'לדוגמה: "תזכיר לי להמיר מעלות לרדיאנים, ותמיד תן דוגמה אינטואיטיבית לפני ההוכחה."',
                  'Example: "Remind me to convert degrees to radians, and always give an intuitive example before the proof."',
                )}
                className="w-full rounded-2xl border border-[#DFD8CA] dark:border-[#2A453B] bg-white dark:bg-[#0D1A15] px-3.5 py-2.5 text-xs text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#8A9991] focus:outline-none focus:border-[#84CC16]"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#6B7280] dark:text-[#9AB1A6]">
                  {customNoteDraft.length}/240 {t('תווים', 'chars')}
                </span>
                <button
                  type="button"
                  onClick={handleSaveGeneralProfile}
                  className="px-4 py-1.5 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
                >
                  {t('שמור העדפות', 'Save Preferences')}
                </button>
              </div>
            </div>

            {/* Quick Shortcuts */}
            {(onNavigateHandwriting || onOpenQuickGuide) && (
              <div className="pt-2 border-t border-[#EAE5D9] dark:border-[#233B32] flex flex-wrap items-center gap-2">
                {onNavigateHandwriting && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateHandwriting();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] cursor-pointer"
                  >
                    <PenLine className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('כיול והתאמת כתב יד', 'Calibrate Handwriting')}</span>
                  </button>
                )}
                {onOpenQuickGuide && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenQuickGuide();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] cursor-pointer"
                  >
                    <Keyboard className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>{t('קיצורי מקלדת ועט חכם', 'Shortcuts & Stylus Guide')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Backup, Handwriting DNA & App Data */}
        {activeTab === 'backup' && (
          <div className="space-y-3.5">
            {onOpenVault && (
              <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('גיבוי, ייצוא וייבוא של כתב היד (DNA)', 'Handwriting DNA Backup, Export & Import')}
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                    {t(
                      'שמרו עותק של אותיות כתב היד שאימנתם או טענו פרופיל שמור מקובץ.',
                      'Export a backup of your trained handwriting glyphs or import a saved profile file.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVault();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Archive className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                  <span>{t('פתח מנהל גיבוי', 'Open Backup Manager')}</span>
                </button>
              </div>
            )}

            {onLoadDemo && (
              <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('פרופיל כתב יד והדגמה', 'Demo Handwriting Profile')}
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                    {t(
                      'טוען דוגמת כתב יד פעילה כדי לנסות המרת מסמכים ומחברות מיד.',
                      'Loads a sample active handwriting profile to test document conversions right away.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmAction('demo')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F1EA] dark:bg-[#1A3028] hover:bg-[#E7E1D2] dark:hover:bg-[#234036] border border-[#DFD8CA] dark:border-[#2C4A3F] text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>{t('טען פרופיל הדגמה', 'Load Demo Profile')}</span>
                </button>
              </div>
            )}

            {onOpenLegalGuide && (
              <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('מדריך שימוש, תנאים ומדיניות', 'User Guide, Terms & Policy')}
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                    {t(
                      'הסבר מלא על עבודה עם עט חכם, סנכרון בענן ואבטחת מידע.',
                      'Complete guide for stylus input, cloud sync, and data security.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLegalGuide();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F1EA] dark:bg-[#1A3028] hover:bg-[#E7E1D2] dark:hover:bg-[#234036] border border-[#DFD8CA] dark:border-[#2C4A3F] text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] cursor-pointer shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>{t('מדריך ומידע', 'Guide & Info')}</span>
                </button>
              </div>
            )}

            {onResetHandwriting && (
              <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/30 p-4 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-red-900 dark:text-red-300">
                    {t('איפוס כתב היד המאומן', 'Reset Trained Handwriting')}
                  </div>
                  <p className="text-[11px] text-red-700 dark:text-red-400">
                    {t(
                      'מוחק את דגימות כתב היד הנוכחיות ומחזיר למצב התחלה נקי.',
                      'Clears current handwriting samples and returns to a clean slate.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmAction('reset')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-red-950/60 hover:bg-red-50 dark:hover:bg-red-900/50 border border-red-300 dark:border-red-800 text-xs font-semibold text-red-800 dark:text-red-200 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('איפוס נקי', 'Clean Reset')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Privacy & Security (All Private / Advanced Options Tucked Here) */}
        {activeTab === 'privacy' && (
          <div className="space-y-4">
            {/* Simple Automatic vs Strict Offline Choice */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('מצב פעולת הבינה המלאכותית:', 'AI Processing Mode:')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLocalAiConfig({
                      ...localAiConfig,
                      routingMode: 'local-first',
                      ollamaEnabled: false,
                    })
                  }
                  className={`p-3.5 rounded-2xl border text-start space-y-1 transition-colors cursor-pointer ${
                    isAutomaticRouting
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5]'
                      : 'bg-white dark:bg-[#152721] border-[#E2DDD0] dark:border-[#243D33] text-[#2B4237] dark:text-[#D5E3DC] hover:bg-[#F7FAF4] dark:hover:bg-[#1B312A]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{t('אוטומטי (מומלץ)', 'Automatic (Recommended)')}</span>
                    {isAutomaticRouting && <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />}
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] leading-snug">
                    {t(
                      'פועל מיידית ללא שום הגדרה — מנצל AI בדפדפן אם קיים ועובר אוטומטית לענן כתב-לי.',
                      'Works immediately with zero setup — uses in-browser AI when available and falls back smoothly to Ketav-Li cloud.',
                    )}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateLocalAiConfig({
                      ...localAiConfig,
                      routingMode: 'local-only',
                    })
                  }
                  className={`p-3.5 rounded-2xl border text-start space-y-1 transition-colors cursor-pointer ${
                    !isAutomaticRouting
                      ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5]'
                      : 'bg-white dark:bg-[#152721] border-[#E2DDD0] dark:border-[#243D33] text-[#2B4237] dark:text-[#D5E3DC] hover:bg-[#F7FAF4] dark:hover:bg-[#1B312A]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{t('מקומי בלבד (ללא שליחה לענן)', 'Local Only (No Cloud)')}</span>
                    {!isAutomaticRouting && <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />}
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] leading-snug">
                    {t(
                      'חוסם כל שליחת תוכן החוצה; פועל עם חישובים מקומיים או מודל מקומי במכשיר.',
                      'Blocks all external cloud calls; runs purely using on-device computation or a local model.',
                    )}
                  </p>
                </button>
              </div>
            </div>

            {/* Optional E2EE Encryption Vault */}
            <div className="rounded-2xl border border-[#DFD8CA] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#093626] dark:text-[#F0F7F3]">
                  <KeyRound className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>
                    {t(
                      'הצפנה נוספת עם קוד אישי (אופציונלי · E2EE)',
                      'Optional Passphrase Encryption (E2EE Vault)',
                    )}
                  </span>
                </div>
                {vaultEnvelope && (
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                      vaultUnlocked
                        ? 'bg-[#E9F2DD] dark:bg-[#1C382A] text-[#28501F] dark:text-[#A3E635]'
                        : 'bg-[#FEF3C7] dark:bg-amber-950/60 text-[#92400E] dark:text-amber-300'
                    }`}
                  >
                    {vaultUnlocked ? t('פעיל ופתוח', 'Unlocked') : t('נעול בקוד', 'Locked')}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
                {t(
                  'מאפשר להגן על היסטוריית השליטה והעדפות הסוכן באמצעות הצפנת ',
                  'Protects your study mastery history and agent preferences with end-to-end ',
                )}
                <span className="font-mono font-semibold">AES-256-GCM</span>
                {t(' מקצה לקצה. אינו חובה לשימוש רגיל.', ' encryption. Optional for regular use.')}
              </p>

              {/* State A: Unlocked */}
              {vaultEnvelope && vaultUnlocked && !confirmResetVault && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleLockVault()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] text-white dark:text-[#093626] text-xs font-semibold cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                    <span>{t('נעל כספת', 'Lock Vault')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportEncryptedBackup}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F1EA] dark:bg-[#1A3028] hover:bg-[#E7E1D2] dark:hover:bg-[#234036] border border-[#DFD8CA] dark:border-[#2C4A3F] text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
                    <span>{t('גיבוי מוצפן (.json)', 'Encrypted Backup (.json)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetVault(true)}
                    className="text-xs font-semibold text-[#7D4B16] dark:text-amber-300 hover:underline px-2 cursor-pointer"
                  >
                    {t('החלף קוד', 'Change Passphrase')}
                  </button>
                </div>
              )}

              {/* State B: Locked Vault Exists */}
              {vaultEnvelope && !vaultUnlocked && !confirmResetVault && (
                <form onSubmit={(e) => void handleUnlockVault(e)} className="space-y-2.5 pt-1">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      value={passphraseInput}
                      onChange={(e) => setPassphraseInput(e.target.value)}
                      placeholder={t('הזינו קוד אישי לפתיחה...', 'Enter passphrase to unlock...')}
                      className="flex-1 rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF9F5] dark:bg-[#0D1A15] px-3.5 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    />
                    <button
                      type="submit"
                      disabled={vaultBusy}
                      className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] text-white dark:text-[#093626] text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {vaultBusy ? t('פותח...', 'Unlocking...') : t('פתח ושחזר', 'Unlock & Restore')}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={handleExportEncryptedBackup}
                      className="font-semibold text-[#093626] dark:text-[#A3E635] hover:underline cursor-pointer"
                    >
                      {t('הורד עותק מוצפן', 'Download Encrypted Copy')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetVault(true)}
                      className="font-semibold text-[#B91C1C] dark:text-red-400 hover:underline cursor-pointer"
                    >
                      {t('הגדר קוד חדש', 'Set New Passphrase')}
                    </button>
                  </div>
                </form>
              )}

              {/* State C: Create / Reset Encrypted Vault */}
              {(!vaultEnvelope || confirmResetVault) && (
                <form onSubmit={(e) => void handleCreateOrUpdateVault(e)} className="space-y-2.5 pt-1">
                  {confirmResetVault && (
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                        {t('קוד חדש לכספת (יחליף את הקודם)', 'New vault passphrase (replaces previous)')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmResetVault(false)}
                        className="text-[#586A61] dark:text-[#9AB1A6] hover:underline cursor-pointer"
                      >
                        {t('ביטול', 'Cancel')}
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      value={passphraseInput}
                      onChange={(e) => setPassphraseInput(e.target.value)}
                      placeholder={t('קוד אישי (לפחות 8 תווים)', 'Passphrase (at least 8 characters)')}
                      className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF9F5] dark:bg-[#0D1A15] px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    />
                    <input
                      type="password"
                      value={confirmPassInput}
                      onChange={(e) => setConfirmPassInput(e.target.value)}
                      placeholder={t('אישור קוד', 'Confirm passphrase')}
                      className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF9F5] dark:bg-[#0D1A15] px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={vaultBusy}
                    className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] text-white dark:text-[#093626] text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {vaultBusy ? t('מצפין...', 'Encrypting...') : t('הפעל הגנה בקוד', 'Enable Vault Protection')}
                  </button>
                </form>
              )}
            </div>

            {/* Collapsible Advanced / Developer Local Server Settings */}
            <div className="rounded-2xl border border-[#E5E0D5] dark:border-[#243D33] bg-[#FAF8F2] dark:bg-[#13231D] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvancedLocal((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#4B5E55] dark:text-[#B4C8BE] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Cpu className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>
                    {t(
                      'הגדרות מתקדמות למפתחים (מודל מקומי בדפדפן / שרת Ollama)',
                      'Advanced Developer Settings (Browser AI / Ollama Server)',
                    )}
                  </span>
                </span>
                {showAdvancedLocal ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {showAdvancedLocal && (
                <div className="px-4 pb-4 pt-1 space-y-3 border-t border-[#EAE5D9] dark:border-[#243D33] bg-white dark:bg-[#152721]">
                  {/* Chrome Built-in AI */}
                  <div className="flex items-center justify-between gap-3 pt-2">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">Chrome Built-in AI</div>
                      <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                        {isProbing
                          ? t('בודק זמינות בדפדפן...', 'Checking browser availability...')
                          : probe?.chromeAiStatusLabel || t('ממתין לבדיקה', 'Waiting to check')}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 ${
                        probe?.chromeAiAvailable
                          ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#28501F] dark:text-[#A3E635] border border-[#C5DBA8] dark:border-[#34614A]'
                          : 'bg-[#F4F1EA] dark:bg-[#0D1A15] text-[#6B7280] dark:text-[#9AB1A6] border border-[#E2DDD0] dark:border-[#243D33]'
                      }`}
                    >
                      {probe?.chromeAiAvailable
                        ? t('פעיל ✓', 'Active ✓')
                        : t('לא זמין', 'Unavailable')}
                    </span>
                  </div>

                  {/* Routing override */}
                  <div className="space-y-1.5 pt-2 border-t border-[#EFECE4] dark:border-[#243D33]">
                    <div className="text-[11px] font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      {t('מצב ניתוב מדויק:', 'Routing mode:')}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'local-first', label: t('אוטומטי (מקומי + ענן)', 'Auto (Local + Cloud)') },
                          { id: 'local-only', label: t('מקומי בלבד', 'Local Only') },
                          { id: 'cloud-only', label: t('ענן בלבד', 'Cloud Only') },
                        ] as Array<{ id: AiRoutingMode; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateLocalAiConfig({ ...localAiConfig, routingMode: opt.id })
                          }
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            localAiConfig.routingMode === opt.id
                              ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635]'
                              : 'bg-[#FAF8F2] dark:bg-[#0D1A15] text-[#2B4237] dark:text-[#C4D6CD] border-[#E2DDD0] dark:border-[#243D33]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Ollama toggle & URL */}
                  <div className="space-y-2.5 pt-2 border-t border-[#EFECE4] dark:border-[#243D33]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                          {t('חיבור ל-Ollama חיצוני', 'External Ollama Connection')}
                        </div>
                        <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                          {t(
                            'למשתמשים שמריצים Ollama מקומי על המחשב (דורש HTTPS Tunnel מתצוגת ענן).',
                            'For users running local Ollama on their machine (requires HTTPS tunnel from cloud preview).',
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = {
                            ...localAiConfig,
                            ollamaEnabled: !localAiConfig.ollamaEnabled,
                          };
                          onUpdateLocalAiConfig(next);
                          void runProbe(next);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                          localAiConfig.ollamaEnabled
                            ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                            : 'bg-[#F1EDE2] dark:bg-[#1B312A] text-[#4B5E55] dark:text-[#D5E3DC] hover:bg-[#E7E1D2] dark:hover:bg-[#234036]'
                        }`}
                      >
                        {localAiConfig.ollamaEnabled ? t('מופעל ✓', 'Enabled ✓') : t('הפעל', 'Enable')}
                      </button>
                    </div>

                    {localAiConfig.ollamaEnabled && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-[#4B5E55] dark:text-[#9AB1A6]">
                              {t('כתובת שרת', 'Server URL')}
                            </label>
                            <input
                              dir="ltr"
                              type="text"
                              value={localAiConfig.ollamaUrl}
                              onChange={(e) =>
                                onUpdateLocalAiConfig({
                                  ...localAiConfig,
                                  ollamaUrl: e.target.value,
                                })
                              }
                              placeholder="http://localhost:11434"
                              className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF9F5] dark:bg-[#0D1A15] px-3 py-1.5 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-[#4B5E55] dark:text-[#9AB1A6]">
                              {t('מודל', 'Model')}
                            </label>
                            <input
                              dir="ltr"
                              type="text"
                              value={localAiConfig.ollamaModel}
                              onChange={(e) =>
                                onUpdateLocalAiConfig({
                                  ...localAiConfig,
                                  ollamaModel: e.target.value,
                                })
                              }
                              placeholder="llama3.2"
                              className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF9F5] dark:bg-[#0D1A15] px-3 py-1.5 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                            {t('סטטוס:', 'Status:')}{' '}
                            <span
                              className={`font-bold ${
                                probe?.ollamaReachable
                                  ? 'text-[#28501F] dark:text-[#A3E635]'
                                  : 'text-[#92400E] dark:text-amber-300'
                              }`}
                            >
                              {probe?.ollamaReachable
                                ? t(
                                    `מחובר (${probe.ollamaModels.length} מודלים)`,
                                    `Connected (${probe.ollamaModels.length} models)`,
                                  )
                                : t(
                                    'לא זוהה שרת Ollama זמין מהדפדפן',
                                    'No reachable Ollama server detected',
                                  )}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={isProbing}
                            onClick={() => void runProbe()}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#F4F1EA] dark:bg-[#1A3028] hover:bg-[#E9E4D8] dark:hover:bg-[#234036] border border-[#DFD8CA] dark:border-[#2C4A3F] text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${isProbing ? 'animate-spin' : ''}`} />
                            <span>{t('בדוק חיבור', 'Test Connection')}</span>
                          </button>
                        </div>

                        {!isProbing && probe && !probe.ollamaReachable && (
                          <div className="rounded-xl bg-[#FEF8EC] dark:bg-amber-950/35 border border-[#F2D59B] dark:border-amber-800/60 p-3 space-y-2 text-[11px] text-[#5C4114] dark:text-amber-200">
                            <p className="leading-relaxed">
                              {probe.ollamaDiagnosticDetail ||
                                t(
                                  'Ollama היא תוכנה חיצונית שחייבת לרוץ ברקע עם OLLAMA_ORIGINS="*".',
                                  'Ollama must be running locally in the background with OLLAMA_ORIGINS="*".',
                                )}
                            </p>
                            {[
                              {
                                id: 'mac',
                                label: 'Mac / Linux',
                                cmd: 'OLLAMA_ORIGINS="*" ollama serve',
                              },
                              {
                                id: 'win',
                                label: 'Windows',
                                cmd: '$env:OLLAMA_ORIGINS="*"; ollama serve',
                              },
                            ].map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-2 bg-white dark:bg-[#0D1A15] border border-[#E5E0D5] dark:border-[#243D33] rounded-lg px-2 py-1"
                              >
                                <span className="text-[10px] font-semibold shrink-0">
                                  {item.label}:
                                </span>
                                <code dir="ltr" className="text-[10px] font-mono truncate">
                                  {item.cmd}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(item.cmd).catch(() => {});
                                    setCopiedCmd(item.id);
                                    window.setTimeout(() => setCopiedCmd(null), 1800);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FAF8F2] dark:bg-[#1B312A] border border-[#DFD8CA] dark:border-[#2C4A3F] text-[10px] font-semibold text-[#093626] dark:text-[#EAF3EE] cursor-pointer shrink-0"
                                >
                                  {copiedCmd === item.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                                      <span>{t('הועתק', 'Copied')}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>{t('העתק', 'Copy')}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {(vaultStatusMsg || vaultError) && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
              vaultError
                ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                : 'bg-[#E9F2DD] dark:bg-[#193529] border-[#C5DBA8] dark:border-[#34614A] text-[#28501F] dark:text-[#A3E635]'
            }`}
          >
            {vaultError || vaultStatusMsg}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmAction !== null}
        title={
          confirmAction === 'demo'
            ? t('טעינת פרופיל הדגמה', 'Load Demo Profile')
            : t('איפוס כתב יד מאומן', 'Reset Trained Handwriting')
        }
        message={
          confirmAction === 'demo'
            ? t(
                'לטעון פרופיל הדגמה? פעולה זו תחליף את דגימות כתב היד הנוכחיות.',
                'Load the demo profile? This will replace your current handwriting samples.',
              )
            : t(
                'לאפס את כל אימון כתב היד למצב התחלתי נקי? פעולה זו אינה הפיכה.',
                'Reset all handwriting training? This action cannot be undone.',
              )
        }
        confirmLabel={
          confirmAction === 'demo'
            ? t('טען פרופיל הדגמה', 'Load Demo')
            : t('איפוס נקי', 'Clean Reset')
        }
        destructive={confirmAction === 'reset'}
        onConfirm={() => {
          if (confirmAction === 'demo') {
            onLoadDemo?.();
            setVaultStatusMsg(t('פרופיל ההדגמה נטען בהצלחה.', 'Demo profile loaded.'));
          } else if (confirmAction === 'reset') {
            onResetHandwriting?.();
            setVaultStatusMsg(t('כתב היד אופס למצב נקי.', 'Handwriting profile reset.'));
          }
          setConfirmAction(null);
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
