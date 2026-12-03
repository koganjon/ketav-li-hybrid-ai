import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Cloud,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type { AppLanguage } from '../i18n/LanguageContext';
import {
  clearDirectProviderKey,
  DEFAULT_GEMINI_SETTINGS,
  DEFAULT_OLLAMA_BASE_URL,
  detectProviderFromKeyInput,
  discoverOllamaModels,
  getProviderSettings,
  hasDirectProviderKey,
  isDirectProvider,
  PROVIDER_MODELS,
  saveUserAiConfig,
  testDirectProviderConnection,
  type ByokStorageMode,
  type DirectProviderId,
  type InkProviderId,
  type UserAiProviderConfig,
} from '../engine/userAiProviders';
import {
  getHybridTelemetry,
  probeChromeGeminiNanoStatus,
  setHybridModeOverride,
  subscribeHybridTelemetry,
  warmupFirebaseOnDeviceModel,
  type HybridInferenceTelemetry,
  type HybridModeOverride,
} from '../engine/firebaseHybridAi';
import { InkCompanionAvatar } from './InkCompanionAvatar';

interface PersonalModelPickerModalProps {
  open: boolean;
  lang: AppLanguage;
  config: UserAiProviderConfig;
  onClose: () => void;
  onChangeConfig: (next: UserAiProviderConfig) => void;
  onOpenLocalAiSettings?: () => void;
}

const PROVIDER_DISPLAY_NAMES: Record<DirectProviderId, string> = {
  gemini: 'Google Gemini 2.5',
  groq: 'Groq (Llama 4)',
  openrouter: 'OpenRouter',
  anthropic: 'Claude (Anthropic)',
  openai: 'OpenAI',
  ollama: 'Ollama (Local)',
};

export function PersonalModelPickerModal({
  open,
  lang,
  config,
  onClose,
  onChangeConfig,
  onOpenLocalAiSettings,
}: PersonalModelPickerModalProps) {
  const isEn = lang === 'en';
  const dir = isEn ? 'ltr' : 'rtl';
  const t = (he: string, en: string) => (isEn ? en : he);

  const [selectedTab, setSelectedTab] = useState<InkProviderId>(
    isDirectProvider(config.activeProvider) ? config.activeProvider : 'gemini',
  );
  const [draft, setDraft] = useState<UserAiProviderConfig>(config);
  const [magicInput, setMagicInput] = useState('');
  const [magicConnecting, setMagicConnecting] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [ollamaDiscovered, setOllamaDiscovered] = useState<string[]>([]);
  const [discoveringOllama, setDiscoveringOllama] = useState(false);
  const [chromeAiReady, setChromeAiReady] = useState(false);
  const [hybridTelemetry, setHybridTelemetry] = useState<HybridInferenceTelemetry>(() =>
    getHybridTelemetry(),
  );
  const [warmingUpNano, setWarmingUpNano] = useState(false);

  useEffect(() => {
    return subscribeHybridTelemetry(setHybridTelemetry);
  }, []);

  useEffect(() => {
    if (!open) return;
    setDraft(config);
    setSelectedTab(isDirectProvider(config.activeProvider) ? config.activeProvider : 'gemini');
    setMagicInput('');
    setShowKey(false);
    setTestFeedback(null);
    setHybridTelemetry(getHybridTelemetry());
    void probeChromeGeminiNanoStatus();

    // Silent zero-click local environment discovery (Ollama + Chrome Built-in AI)
    let cancelled = false;
    const baseUrl = config.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL;
    void discoverOllamaModels(baseUrl).then((models) => {
      if (cancelled || models.length === 0) return;
      setOllamaDiscovered(models);
      setDraft((prev) => ({
        ...prev,
        ollama: {
          ...prev.ollama,
          baseUrl,
          model: prev.ollama?.model || models[0],
        },
      }));
    });

    if (typeof window !== 'undefined') {
      const win = window as unknown as {
        LanguageModel?: { availability?: () => Promise<string> };
        ai?: { languageModel?: unknown };
      };
      if (win.LanguageModel?.availability) {
        void win.LanguageModel.availability()
          .then((st) => {
            if (!cancelled && (st === 'available' || st === 'readily')) setChromeAiReady(true);
          })
          .catch(() => {});
      } else if (win.ai?.languageModel) {
        setChromeAiReady(true);
      }
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, config, onClose]);

  const detectedMagic = useMemo(() => detectProviderFromKeyInput(magicInput), [magicInput]);

  const handleMagicConnect = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!detectedMagic) return;
    setMagicConnecting(true);
    setTestFeedback(null);
    const { provider, cleanedValue, defaultModel } = detectedMagic;
    const curSettings = getProviderSettings(draft, provider);
    const modelToUse = curSettings.model || defaultModel;

    const testRes = await testDirectProviderConnection(
      provider,
      provider === 'ollama' ? 'ollama-local' : cleanedValue,
      modelToUse,
      lang,
      provider === 'ollama' ? cleanedValue : undefined,
    );
    setMagicConnecting(false);

    if (!testRes.ok) {
      setSelectedTab(provider);
      setTestFeedback({
        ok: false,
        text: testRes.error || t('בדיקת המפתח נכשלה — ודאו שהמפתח הועתק במלואו.', 'Key check failed — make sure the full key was copied.'),
      });
      return;
    }

    const nextCfg = saveUserAiConfig({
      ...draft,
      activeProvider: provider,
      [provider]:
        provider === 'ollama'
          ? { apiKey: '', model: modelToUse, baseUrl: cleanedValue }
          : { ...curSettings, apiKey: cleanedValue, model: modelToUse },
    });
    onChangeConfig(nextCfg);
    setMagicInput('');
    onClose();
  };

  const providerCards: Array<{
    id: InkProviderId;
    title: string;
    subtitle: string;
    badge?: string;
    badgeTone?: 'free' | 'pro';
    connected?: boolean;
  }> = [
    {
      id: 'gemini',
      title: 'Google Gemini 2.5',
      subtitle: t('Flash / Pro · מעולה בעברית, מתמטיקה וקריאת כתב יד', 'Flash / Pro · Great Hebrew, STEM & handwriting Vision'),
      badge: t('חינמי · מומלץ', 'FREE · Top Pick'),
      badgeTone: 'free',
      connected: hasDirectProviderKey(draft, 'gemini'),
    },
    {
      id: 'groq',
      title: 'Groq (Llama 4 / Qwen 3)',
      subtitle: t('מהיר במיוחד + קריאת כתב יד · ישיר', 'Ultra-fast + Vision OCR · Direct'),
      badge: t('חינמי · ללא אשראי', 'FREE · No Card'),
      badgeTone: 'free',
      connected: hasDirectProviderKey(draft, 'groq'),
    },
    {
      id: 'anthropic',
      title: 'Claude (Anthropic)',
      subtitle: t('Sonnet 4 / Opus 4 · ישיר מהדפדפן', 'Sonnet 4 / Opus 4 · Direct browser'),
      badge: t('מומלץ להוכחות', 'Top STEM'),
      badgeTone: 'pro',
      connected: hasDirectProviderKey(draft, 'anthropic'),
    },
    {
      id: 'openrouter',
      title: 'OpenRouter (:free + Pro)',
      subtitle: t('Llama 70B / DeepSeek R1 / Qwen VL בחינם', 'Free Llama 70B / DeepSeek R1 / Qwen VL'),
      badge: t('מודלים חינמיים', 'Free Models'),
      badgeTone: 'free',
      connected: hasDirectProviderKey(draft, 'openrouter'),
    },
    {
      id: 'openai',
      title: 'OpenAI',
      subtitle: t('GPT-4.1 / GPT-4o / o4-mini · ישיר', 'GPT-4.1 / GPT-4o / o4-mini · Direct'),
      connected: hasDirectProviderKey(draft, 'openai'),
    },
    {
      id: 'ollama',
      title: 'Ollama (Localhost)',
      subtitle: t('מודל מלא על המחשב · 0 ₪ · ללא מפתח', 'Full model on your machine · Free · No Key'),
      badge:
        ollamaDiscovered.length > 0
          ? t(`זוהה חי (${ollamaDiscovered.length})`, `Live (${ollamaDiscovered.length})`)
          : t('מקומי 100%', '100% Local'),
      badgeTone: 'free',
      connected: config.activeProvider === 'ollama' || ollamaDiscovered.length > 0,
    },
    {
      id: 'local',
      title: t('AI מובנה (אופליין · 0 ₪)', 'Built-in AI (Offline · Free)'),
      subtitle: chromeAiReady
        ? t('Chrome AI מובנה פעיל + מנוע מתמטיקה וחיפוש', 'Chrome Built-in AI active + local STEM engine')
        : t('מנוע מתמטיקה וחיפוש מובנה ללא התקנה', 'Built-in math & Hebrew search, zero setup'),
      badge: t('ללא מפתח', 'No Key'),
      badgeTone: 'free',
      connected: true,
    },
  ];

  const activeDirectId: DirectProviderId | null = isDirectProvider(selectedTab) ? selectedTab : null;
  const activeSettings = activeDirectId
    ? getProviderSettings(draft, activeDirectId)
    : DEFAULT_GEMINI_SETTINGS;

  const handleDiscoverOllama = async () => {
    setDiscoveringOllama(true);
    setTestFeedback(null);
    const models = await discoverOllamaModels(draft.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL);
    setDiscoveringOllama(false);
    setOllamaDiscovered(models);
    if (models.length > 0) {
      setTestFeedback({
        ok: true,
        text: t(
          `נמצאו ${models.length} מודלים מותקנים ב-Ollama! בחרו מודל ולחצו "הפעל מודל זה ב-Ink".`,
          `Found ${models.length} local Ollama models! Pick a model and click "Use This Model in Ink".`,
        ),
      });
      setDraft((prev) => ({
        ...prev,
        ollama: {
          ...prev.ollama,
          model: prev.ollama?.model || models[0],
        },
      }));
    } else {
      setTestFeedback({
        ok: false,
        text: t(
          'לא נמצא שרת Ollama פעיל בכתובת זו. הריצו במחשב: OLLAMA_ORIGINS="*" ollama serve',
          'No Ollama server detected at this URL. Run on your machine: OLLAMA_ORIGINS="*" ollama serve',
        ),
      });
    }
  };

  const handleTestDirect = async () => {
    if (!activeDirectId) return;
    const settings = getProviderSettings(draft, activeDirectId);
    setTesting(true);
    setTestFeedback(null);
    const res = await testDirectProviderConnection(
      activeDirectId,
      settings.apiKey,
      settings.model,
      lang,
      settings.baseUrl,
    );
    setTesting(false);
    if (res.ok) {
      setTestFeedback({
        ok: true,
        text:
          activeDirectId === 'ollama'
            ? t(
                `חיבור ישיר ל-Ollama תקין! תשובה מקומית בתוך ${res.latencyMs ?? 0}ms.`,
                `Direct Ollama connection verified! Local response in ${res.latencyMs ?? 0}ms.`,
              )
            : t(
                `חיבור ישיר תקין! תשובה מהספק בתוך ${res.latencyMs ?? 0}ms (ללא מעבר בשרת כתב-לי).`,
                `Direct connection verified! Provider responded in ${res.latencyMs ?? 0}ms (bypassed Ketav-Li server).`,
              ),
      });
    } else {
      setTestFeedback({
        ok: false,
        text: res.error || t('הבדיקה נכשלה.', 'Connection check failed.'),
      });
    }
  };

  const handleSaveAndActivate = () => {
    if (activeDirectId && activeDirectId !== 'ollama' && !activeSettings.apiKey.trim()) {
      setTestFeedback({
        ok: false,
        text: t(
          'כדי להפעיל ספק זה, הדביקו קודם את מפתח ה-API האישי שלכם (או השתמשו בהדבקה המהירה למעלה).',
          'Paste your personal API key first to activate this provider (or use Quick Paste above).',
        ),
      });
      return;
    }
    const saved = saveUserAiConfig({
      ...draft,
      activeProvider: selectedTab,
    });
    onChangeConfig(saved);
    onClose();
  };

  const handleWipeKey = (provider: DirectProviderId) => {
    const next = clearDirectProviderKey(draft, provider);
    setDraft(next);
    onChangeConfig(next);
    setTestFeedback({
      ok: true,
      text: t('המפתח נמחק לחלוטין מהמכשיר.', 'Key permanently wiped from this device.'),
    });
  };

  const keyPlaceholderMap: Record<DirectProviderId, string> = {
    gemini: 'AIzaSy...',
    groq: 'gsk_...',
    openrouter: 'sk-or-v1-...',
    anthropic: 'sk-ant-api03-...',
    openai: 'sk-proj-...',
    ollama: DEFAULT_OLLAMA_BASE_URL,
  };

  const keyHelpMap: Record<
    DirectProviderId,
    { he: string; en: string; linkUrl?: string; linkLabelHe?: string; linkLabelEn?: string }
  > = {
    gemini: {
      he: 'מנפיקים מפתח חינמי תוך 15 שניות ב-Google AI Studio (ללא כרטיס אשראי!). קורא כתב יד בעברית, אנגלית ונוסחאות בדיוק גבוה.',
      en: 'Get a 100% free key in 15 seconds from Google AI Studio (no credit card!). Reads Hebrew/English handwriting & math formulas accurately.',
      linkUrl: 'https://aistudio.google.com/apikey',
      linkLabelHe: 'קבל מפתח Gemini חינמי ↗',
      linkLabelEn: 'Get Free Gemini Key ↗',
    },
    groq: {
      he: 'מנפיקים מפתח חינמי לחלוטין תוך 20 שניות ב-console.groq.com/keys (ללא כרטיס אשראי!). כולל Llama 4 Scout שקורא כתב יד ושקפי PDF.',
      en: 'Get a 100% free key in 20 seconds at console.groq.com/keys (no credit card!). Includes Llama 4 Scout with Vision for handwriting & PDFs.',
      linkUrl: 'https://console.groq.com/keys',
      linkLabelHe: 'קבל מפתח Groq חינמי ↗',
      linkLabelEn: 'Get Free Groq Key ↗',
    },
    openrouter: {
      he: 'מנפיקים מפתח חינמי ב-openrouter.ai/keys. מודלי :free עובדים בחינם לגמרי, ואותו מפתח תומך גם ב-Claude / GPT אם יש לך יתרה.',
      en: 'Get a free key at openrouter.ai/keys. All :free models run at zero cost, and the same key unlocks Claude/GPT if you add credit.',
      linkUrl: 'https://openrouter.ai/keys',
      linkLabelHe: 'פתח OpenRouter Keys ↗',
      linkLabelEn: 'Open OpenRouter Keys ↗',
    },
    anthropic: {
      he: 'מנפיקים ב-console.anthropic.com → API Keys. שימו לב: כמו ב-Cursor, חיבור API דורש מפתח מ-Anthropic Console (נפרד ממנוי הצ׳אט באתר claude.ai).',
      en: 'Create one at console.anthropic.com → API Keys. Just like Cursor, API access uses an Anthropic Console key (separate from claude.ai web subscription).',
      linkUrl: 'https://console.anthropic.com/settings/keys',
      linkLabelHe: 'פתח Anthropic Console ↗',
      linkLabelEn: 'Open Anthropic Console ↗',
    },
    openai: {
      he: 'מנפיקים ב-platform.openai.com → API Keys. נשאר בדפדפן שלך בלבד ויוצא ישירות ל-OpenAI.',
      en: 'Create one at platform.openai.com → API Keys. Stays strictly in your browser and connects directly to OpenAI.',
      linkUrl: 'https://platform.openai.com/api-keys',
      linkLabelHe: 'פתח OpenAI Keys ↗',
      linkLabelEn: 'Open OpenAI Keys ↗',
    },
    ollama: {
      he: 'רץ 100% על המחשב שלך בלי API Key ובלי עלות! התקינו Ollama והפעילו עם OLLAMA_ORIGINS="*" ollama serve.',
      en: 'Runs 100% locally on your computer with zero API key & zero cost! Start Ollama with OLLAMA_ORIGINS="*" ollama serve.',
    },
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-55 bg-[#061C14]/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 no-print"
          dir={dir}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 410, damping: 32 }}
            className="w-full max-w-2xl rounded-3xl bg-white dark:bg-[#11201B] border border-[#DCE4D8] dark:border-[#243D33] shadow-[0_28px_80px_rgba(9,54,38,0.28)] dark:shadow-[0_28px_80px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#EFECE4] dark:border-[#233B32] bg-[#FCFBF7] dark:bg-[#142620] flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <InkCompanionAvatar
                  state={testing || magicConnecting ? 'thinking' : 'idle'}
                  behavior={testing || magicConnecting ? 'context' : 'arrive'}
                  size="md"
                  showAura
                />
                <div>
                  <h2 className="text-base font-extrabold text-[#093626] dark:text-[#F0F7F3]">
                    {t('חיבור חכם של Ink למנוע ה-AI שלך', 'Connect Ink to Your Personal AI Engine')}
                  </h2>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                    {t(
                      'הדביקו כל מפתח (Gemini חינמי, Groq חינמי, Claude, OpenAI) או חברו Ollama מקומי — 0 ₪ שרת ופרטיות מלאה.',
                      'Paste any key (Free Gemini, Free Groq, Claude, OpenAI) or local Ollama — zero server cost & full privacy.',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('סגור', 'Close')}
                className="p-1.5 rounded-xl text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#EFECE4] dark:hover:bg-[#1C332B] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* 1-CLICK MAGIC PASTE BAR */}
              <form
                onSubmit={(e) => void handleMagicConnect(e)}
                className="rounded-2xl border-2 border-[#84CC16]/75 bg-gradient-to-br from-[#F6FBF0] to-[#ECF7DF] dark:from-[#152B21] dark:to-[#11231B] p-3.5 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#093626] dark:text-[#ECFDF5]">
                    <Wand2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>
                      {t('חיבור קסם בלחיצה אחת — הדביקו כל מפתח כאן:', '1-Click Magic Connect — Paste Any Key Here:')}
                    </span>
                  </span>
                  {detectedMagic ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] text-[10.5px] font-extrabold">
                      <Zap className="w-3 h-3" />
                      <span>
                        {t(
                          `זוהה: ${PROVIDER_DISPLAY_NAMES[detectedMagic.provider]}`,
                          `Detected: ${PROVIDER_DISPLAY_NAMES[detectedMagic.provider]}`,
                        )}
                      </span>
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 text-[10.5px] font-semibold">
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#3F6212] dark:text-[#A3E635] hover:underline"
                      >
                        <span>{t('מפתח Gemini חינמי', 'Free Gemini Key')}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <span className="text-[#9AB1A6]">·</span>
                      <a
                        href="https://console.groq.com/keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#3F6212] dark:text-[#A3E635] hover:underline"
                      >
                        <span>{t('מפתח Groq חינמי', 'Free Groq Key')}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    value={magicInput}
                    onChange={(e) => {
                      setMagicInput(e.target.value);
                      setTestFeedback(null);
                    }}
                    placeholder={t(
                      'AIzaSy... (Gemini)  |  gsk_... (Groq)  |  sk-ant-... (Claude)  |  sk-... (OpenAI)',
                      'AIzaSy... (Gemini)  |  gsk_... (Groq)  |  sk-ant-... (Claude)  |  sk-... (OpenAI)',
                    )}
                    className="flex-1 min-w-0 rounded-xl border border-[#C6DDA8] dark:border-[#2F5744] bg-white dark:bg-[#0D1A15] px-3 py-2 text-xs font-mono text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#7A8C83] focus:outline-none focus:border-[#65A30D]"
                  />
                  <button
                    type="submit"
                    disabled={!detectedMagic || magicConnecting}
                    className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] disabled:opacity-40 text-white dark:text-[#093626] text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {magicConnecting
                      ? t('מאמת ומחבר...', 'Verifying...')
                      : t('חבר מיד ✦', 'Connect Now ✦')}
                  </button>
                </div>
              </form>

              {/* Featured #1: Firebase AI Logic · Hybrid Inference (Gemini Nano 4 On-Device <-> Cloud) */}
              <div
                className={`rounded-2xl border p-4 space-y-3 transition-all ${
                  config.activeProvider === 'firebase-hybrid'
                    ? 'bg-gradient-to-br from-[#F2F8EA] via-[#F8FBF3] to-[#EAF3E0] dark:from-[#142B21] dark:via-[#11241C] dark:to-[#183529] border-[#65A30D] dark:border-[#A3E635] shadow-xs'
                    : 'bg-[#FAF8F2] dark:bg-[#13241D] border-[#DCE4D8] dark:border-[#243D33]'
                }`}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#093626] dark:text-[#ECFDF5]">
                      <Zap className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>Firebase Hybrid AI</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] dark:bg-emerald-950/80 text-[#166534] dark:text-emerald-300 text-[10px] font-bold">
                      {t('חינם · ללא מפתח', 'Free · Zero-Key')}
                    </span>
                    {config.activeProvider === 'firebase-hybrid' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] text-[10px] font-bold">
                        {t('פעיל', 'Active')}
                      </span>
                    )}
                  </div>

                  {config.activeProvider !== 'firebase-hybrid' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const saved = saveUserAiConfig({
                          ...draft,
                          activeProvider: 'firebase-hybrid',
                        });
                        onChangeConfig(saved);
                        onClose();
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-extrabold cursor-pointer shrink-0 transition-colors"
                    >
                      {t('הפעל Hybrid AI', 'Activate Hybrid AI')}
                    </button>
                  ) : hybridTelemetry.nanoStatus === 'ready' || chromeAiReady ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#0D1A15] border border-[#CFE4B3] dark:border-[#2B503F] text-[11px] font-bold text-[#166534] dark:text-[#A3E635]">
                      <span className="w-2 h-2 rounded-full bg-[#65A30D] dark:bg-[#A3E635]" />
                      <span>{t('מודל מקומי מוכן (Nano)', 'On-Device Ready (Nano)')}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={warmingUpNano}
                      onClick={async () => {
                        setWarmingUpNano(true);
                        const ok = await warmupFirebaseOnDeviceModel();
                        setWarmingUpNano(false);
                        setTestFeedback({
                          ok,
                          text: ok
                            ? t(
                                'מודל Gemini Nano המקומי מוכן לפעולה על המכשיר!',
                                'On-device Gemini Nano 4 is initialized and ready!',
                              )
                            : t(
                                'Gemini Nano אינו פעיל בדפדפן זה — Firebase AI Logic יעבוד אוטומטית מול הענן (Cloud Fallback).',
                                'Chrome Gemini Nano not active on this browser — Firebase AI Logic will seamlessly use Cloud Fallback.',
                              ),
                        });
                      }}
                      className="px-3 py-1 rounded-full bg-white dark:bg-[#0D1A15] hover:bg-[#F4F8EF] dark:hover:bg-[#193529] border border-[#B8D78A] dark:border-[#34614A] text-[11px] font-bold text-[#093626] dark:text-[#A3E635] cursor-pointer shrink-0 transition-colors"
                    >
                      {warmingUpNano
                        ? t(
                            `מכין מודל מקומי${hybridTelemetry.nanoDownloadPct !== null ? ` (${hybridTelemetry.nanoDownloadPct}%)` : '...'}`,
                            `Initializing Nano${hybridTelemetry.nanoDownloadPct !== null ? ` (${hybridTelemetry.nanoDownloadPct}%)` : '...'}`,
                          )
                        : t('⚡ הכן מודל מקומי', '⚡ Init On-Device Nano')}
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#374B42] dark:text-[#C4D6CD] leading-relaxed">
                  {t(
                    'עובד בחינם על המחשב שלך (ללא מפתח API), ועובר אוטומטית לענן של Firebase רק למשימות כבדות כמו PDF ותמונות כתב יד.',
                    'Runs free on your device (Gemini Nano) with zero API key, automatically falling back to Firebase Cloud Gemini for heavy PDFs & handwritten vision.',
                  )}
                </p>

                {/* Row 1: Clean Segmented Mode Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-bold text-[#4B5E55] dark:text-[#9AB1A6]">
                    {t('איפה להריץ את ה-AI:', 'Routing mode:')}
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-xl bg-white/80 dark:bg-[#0D1A15] border border-[#D4E4BE] dark:border-[#2B503F] flex-wrap">
                    {(
                      [
                        { id: 'auto', labelHe: 'אוטומטי', labelEn: 'Auto Hybrid' },
                        { id: 'prefer_on_device', labelHe: 'העדף מכשיר', labelEn: 'Prefer Device' },
                        { id: 'only_on_device', labelHe: 'מכשיר בלבד', labelEn: 'Device Only' },
                        { id: 'prefer_in_cloud', labelHe: 'העדף ענן', labelEn: 'Prefer Cloud' },
                      ] as Array<{ id: HybridModeOverride; labelHe: string; labelEn: string }>
                    ).map((opt) => {
                      const active = hybridTelemetry.modeOverride === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setHybridModeOverride(opt.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] shadow-2xs'
                              : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
                          }`}
                        >
                          {isEn ? opt.labelEn : opt.labelHe}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Row 2: Calm Status & Usage Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#D6E5C3]/70 dark:border-[#254436] text-[11px] text-[#4B5E55] dark:text-[#9AB1A6]">
                  <span>
                    {hybridTelemetry.modeOverride === 'only_on_device'
                      ? t('פרטיות מלאה — שום טקסט לא יוצא מהמחשב שלך.', 'Strict privacy — prompts never leave your browser.')
                      : hybridTelemetry.modeOverride === 'prefer_in_cloud'
                        ? t('מעדיף את Gemini בענן לתשובות מעמיקות.', 'Prefers Firebase Cloud Gemini for complex tasks.')
                        : hybridTelemetry.modeOverride === 'prefer_on_device'
                          ? t('מעדיף להריץ מקומית במחשב ועובר לענן רק כשאין ברירה.', 'Prefers on-device Nano, falling back to Cloud if needed.')
                          : t('בוחר אוטומטית בין המחשב שלך לענן לפי סוג המשימה.', 'Automatically routes between on-device Nano and Cloud.')}
                  </span>

                  <div className="inline-flex items-center gap-3 font-mono-num">
                    <span className="inline-flex items-center gap-1 text-[#093626] dark:text-[#ECFDF5] font-semibold">
                      <Cpu className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>
                        {t('מכשיר:', 'On-Device:')} {hybridTelemetry.onDeviceCount}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#093626] dark:text-[#ECFDF5] font-semibold">
                      <Cloud className="w-3 h-3 text-[#0284C7] dark:text-sky-400" />
                      <span>
                        {t('ענן:', 'Cloud:')} {hybridTelemetry.inCloudCount}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Auto-detected Local Ollama Quick Banner */}
              {ollamaDiscovered.length > 0 && config.activeProvider !== 'ollama' && (
                <div className="rounded-2xl border border-[#B8D78A] dark:border-[#34614A] bg-[#F4F8EF] dark:bg-[#162E24] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs text-[#093626] dark:text-[#EAF3EE]">
                    <Cpu className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
                    <span className="font-semibold">
                      {t(
                        `גילינו שרת Ollama פעיל במחשב שלך (${ollamaDiscovered[0]})!`,
                        `Detected local Ollama running on your machine (${ollamaDiscovered[0]})!`,
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const saved = saveUserAiConfig({
                        ...draft,
                        activeProvider: 'ollama',
                        ollama: {
                          apiKey: '',
                          baseUrl: draft.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL,
                          model: draft.ollama?.model || ollamaDiscovered[0],
                        },
                      });
                      onChangeConfig(saved);
                      onClose();
                    }}
                    className="px-3 py-1 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-[11px] font-bold cursor-pointer"
                  >
                    {t('התחבר ל-Ollama בלחיצה', 'Connect Ollama in 1 Click')}
                  </button>
                </div>
              )}

              {/* Provider Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {providerCards.map((card) => {
                  const selected = selectedTab === card.id;
                  const isCurrentActive = config.activeProvider === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        setSelectedTab(card.id);
                        setTestFeedback(null);
                      }}
                      className={`p-3 rounded-xl border text-start transition-all cursor-pointer flex items-start justify-between gap-2 ${
                        selected
                          ? 'bg-[#F4F8EF] dark:bg-[#193529] border-[#65A30D] dark:border-[#A3E635] ring-1 ring-[#84CC16]/50'
                          : 'bg-[#FAF8F2] dark:bg-[#152721] border-[#E5E0D5] dark:border-[#243D33] hover:bg-white dark:hover:bg-[#1B322A]'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-[#093626] dark:text-[#F0F7F3]">{card.title}</span>
                          {card.badge && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                card.badgeTone === 'free'
                                  ? 'bg-[#DCFCE7] dark:bg-emerald-950/70 text-[#166534] dark:text-emerald-300'
                                  : 'bg-[#E9F2DD] dark:bg-[#223E30] text-[#3F6212] dark:text-[#BEF264]'
                              }`}
                            >
                              {card.badge}
                            </span>
                          )}
                          {isCurrentActive && (
                            <span className="px-1.5 py-0.5 rounded bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] text-[10px] font-semibold">
                              {t('פעיל', 'Active')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] truncate">{card.subtitle}</div>
                      </div>
                      {card.connected && (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Direct BYOK Configuration Panel */}
              {activeDirectId && (
                <div className="rounded-2xl border border-[#DCE4D8] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 space-y-4">
                  {/* Zero-Server-Access Privacy Guarantee */}
                  <div className="rounded-xl bg-[#F4F8EF] dark:bg-[#11231B] border border-[#C6DDA8] dark:border-[#2B503F] p-3 flex items-start gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-[#3F6212] dark:text-[#A3E635] shrink-0 mt-0.5" />
                    <div className="space-y-1 text-[11.5px] text-[#1F3A2A] dark:text-[#C8DDD3] leading-relaxed">
                      <div className="font-bold text-[#093626] dark:text-[#ECFDF5]">
                        {t(
                          'פרטיות מוחלטת: ישירות מהדפדפן שלך — אפס מעבר בשרת',
                          'Zero-Server-Access Guarantee: Direct Browser-to-Provider',
                        )}
                      </div>
                      <p>
                        {t(
                          'המפתח נשמר אך ורק במכשיר שלך (או ב-RAM בלבד עד סגירת הטאב), והבקשות יוצאות ישירות מהדפדפן שלך לספק שבחרת. המפתח לעולם לא נשלח לשרת כתב-לי, לא נשמר ב-Firestore ולא נכלל בגיבויים.',
                          'Your API key stays strictly on your device (or RAM-only until tab close) and requests go directly from your browser to your provider. It is never sent to Ketav-Li’s server, never saved in Firestore, and never exported.',
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Model Selector */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] block">
                      {t('בחירת מודל:', 'Select model:')}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {PROVIDER_MODELS[activeDirectId].map((m) => {
                        const active = activeSettings.model === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                [activeDirectId]: {
                                  ...getProviderSettings(prev, activeDirectId),
                                  model: m.id,
                                },
                              }))
                            }
                            className={`p-2.5 rounded-xl border text-start cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#093626] dark:bg-[#1F4233] text-white border-[#093626] dark:border-[#A3E635]'
                                : 'bg-[#FAF8F2] dark:bg-[#0E1C17] text-[#112A20] dark:text-[#EAF3EE] border-[#E5E0D5] dark:border-[#243D33] hover:bg-white dark:hover:bg-[#172C24]'
                            }`}
                          >
                            <div className="text-xs font-bold flex items-center justify-between gap-1 flex-wrap">
                              <span>{m.label}</span>
                              <span className="inline-flex items-center gap-1">
                                {m.isFree && (
                                  <span
                                    className={`text-[9.5px] px-1.5 py-0.5 rounded font-bold ${
                                      active ? 'bg-[#84CC16] text-[#093626]' : 'bg-[#DCFCE7] dark:bg-emerald-950 text-[#166534] dark:text-emerald-300'
                                    }`}
                                  >
                                    {t('חינמי', 'FREE')}
                                  </span>
                                )}
                                {m.supportsVision && (
                                  <span
                                    className={`text-[9.5px] px-1.5 py-0.5 rounded ${
                                      active ? 'bg-white/15 text-[#A3E635]' : 'bg-[#E9F2DD] dark:bg-[#1E382C] text-[#3F6212] dark:text-[#BEF264]'
                                    }`}
                                  >
                                    Vision
                                  </span>
                                )}
                              </span>
                            </div>
                            <div
                              className={`text-[10.5px] mt-0.5 leading-snug ${
                                active ? 'text-[#DCE8D1]' : 'text-[#586A61] dark:text-[#9AB1A6]'
                              }`}
                            >
                              {isEn ? m.hintEn : m.hintHe}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* API Key Input (OR Ollama Local URL & Model Discovery) */}
                  {activeDirectId === 'ollama' ? (
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('כתובת שרת Ollama מקומי:', 'Local Ollama Server URL:')}</span>
                      </label>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <input
                          type="text"
                          dir="ltr"
                          value={draft.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              ollama: { ...prev.ollama, baseUrl: e.target.value },
                            }))
                          }
                          placeholder={DEFAULT_OLLAMA_BASE_URL}
                          className="flex-1 min-w-[200px] rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] focus:bg-white dark:focus:bg-[#11221C] focus:border-[#84CC16] focus:outline-none px-3 py-2 text-xs font-mono text-[#112A20] dark:text-[#EAF3EE]"
                        />
                        <button
                          type="button"
                          disabled={discoveringOllama}
                          onClick={() => void handleDiscoverOllama()}
                          className="px-3 py-2 rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-white dark:bg-[#0E1C17] hover:bg-[#FAF8F2] text-xs font-semibold text-[#093626] dark:text-[#EAF3EE] whitespace-nowrap cursor-pointer"
                        >
                          {discoveringOllama ? t('סורק...', 'Scanning...') : t('סרוק מודלים', 'Scan Models')}
                        </button>
                        <button
                          type="button"
                          disabled={testing}
                          onClick={() => void handleTestDirect()}
                          className="px-3 py-2 rounded-xl border border-[#C6DDA8] dark:border-[#34614A] bg-[#F4F8EF] dark:bg-[#193529] hover:bg-[#E9F2DD] text-xs font-bold text-[#093626] dark:text-[#A3E635] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <Wifi className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                          <span>{testing ? t('בודק...', 'Testing...') : t('בדוק חיבור', 'Test')}</span>
                        </button>
                      </div>

                      {ollamaDiscovered.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {ollamaDiscovered.map((name) => (
                            <button
                              key={name}
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  ollama: { ...prev.ollama, model: name },
                                }))
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                                draft.ollama.model === name
                                  ? 'bg-[#093626] dark:bg-[#A3E635] text-[#A3E635] dark:text-[#093626] border-[#093626]'
                                  : 'bg-[#FAF8F2] dark:bg-[#0D1A15] text-[#112A20] dark:text-[#EAF3EE] border-[#DFD8CA] dark:border-[#2A453B]'
                              }`}
                            >
                              {name}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[#4B5E55] dark:text-[#9AB1A6] block">
                          {t('או הזינו שם מודל מותאם מ-Ollama:', 'Or enter custom Ollama model tag:')}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={draft.ollama?.model || ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              ollama: { ...prev.ollama, model: e.target.value },
                            }))
                          }
                          placeholder="qwen2.5vl:7b"
                          className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] focus:border-[#84CC16] focus:outline-none px-3 py-2 text-xs font-mono text-[#112A20] dark:text-[#EAF3EE]"
                        />
                      </div>
                      <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
                        {isEn ? keyHelpMap.ollama.en : keyHelpMap.ollama.he}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                          <span>{t('מפתח API אישי:', 'Personal API Key:')}</span>
                        </label>
                        <div className="flex items-center gap-3">
                          {keyHelpMap[activeDirectId].linkUrl && (
                            <a
                              href={keyHelpMap[activeDirectId].linkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#3F6212] dark:text-[#A3E635] hover:underline"
                            >
                              <span>
                                {isEn
                                  ? keyHelpMap[activeDirectId].linkLabelEn
                                  : keyHelpMap[activeDirectId].linkLabelHe}
                              </span>
                            </a>
                          )}
                          {hasDirectProviderKey(draft, activeDirectId) && (
                            <button
                              type="button"
                              onClick={() => handleWipeKey(activeDirectId)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{t('נתק ומחק מפתח', 'Disconnect & wipe key')}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <input
                            type={showKey ? 'text' : 'password'}
                            dir="ltr"
                            autoComplete="off"
                            spellCheck={false}
                            value={activeSettings.apiKey}
                            onChange={(e) => {
                              setTestFeedback(null);
                              const nextVal = e.target.value;
                              setDraft((prev) => ({
                                ...prev,
                                [activeDirectId]: {
                                  ...getProviderSettings(prev, activeDirectId),
                                  apiKey: nextVal,
                                },
                              }));
                            }}
                            placeholder={keyPlaceholderMap[activeDirectId]}
                            className="w-full rounded-xl border border-[#DFD8CA] dark:border-[#2A453B] bg-[#FAF8F2] dark:bg-[#0D1A15] focus:bg-white dark:focus:bg-[#11221C] focus:border-[#84CC16] focus:outline-none px-3 py-2.5 pe-10 text-xs font-mono text-[#112A20] dark:text-[#EAF3EE]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowKey((v) => !v)}
                            aria-label={showKey ? t('הסתר מפתח', 'Hide key') : t('הצג מפתח', 'Show key')}
                            className="absolute inset-y-0 end-2 flex items-center text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] cursor-pointer"
                          >
                            {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={testing || !activeSettings.apiKey.trim()}
                          onClick={() => void handleTestDirect()}
                          className="px-3 py-2.5 rounded-xl border border-[#C6DDA8] dark:border-[#34614A] bg-[#F4F8EF] dark:bg-[#193529] hover:bg-[#E9F2DD] disabled:opacity-45 text-xs font-bold text-[#093626] dark:text-[#A3E635] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <Wifi className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                          <span>{testing ? t('בודק...', 'Testing...') : t('בדוק חיבור', 'Test')}</span>
                        </button>
                      </div>

                      <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
                        {isEn ? keyHelpMap[activeDirectId].en : keyHelpMap[activeDirectId].he}
                      </p>
                    </div>
                  )}

                  {/* Smart Task Model Routing Toggle */}
                  <div className="pt-2 border-t border-[#EFECE4] dark:border-[#233B32]">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.smartRoutingEnabled !== false}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, smartRoutingEnabled: e.target.checked }))
                        }
                        className="w-4 h-4 mt-0.5 rounded accent-[#093626] dark:accent-[#A3E635] cursor-pointer"
                      />
                      <div className="text-[11.5px] leading-snug">
                        <span className="font-bold text-[#093626] dark:text-[#F0F7F3] block">
                          {t(
                            'ניתוב חכם אוטומטי בין המודלים שחיברת + זרימה חיה (Streaming)',
                            'Smart Task Routing across your connected models + Live Streaming',
                          )}
                        </span>
                        <span className="text-[#586A61] dark:text-[#9AB1A6]">
                          {t(
                            'מנתב זיהוי מהיר וסיכומים למודלים חינמיים/מהירים (Gemini Flash / Groq), והוכחות עמוקות למודל החזק ביותר שחיברת.',
                            'Routes quick OCR/summaries to fast free models (Gemini Flash / Groq) and deep proofs to your strongest connected model.',
                          )}
                        </span>
                      </div>
                    </label>
                  </div>

                  {/* Storage Mode Switch (API key providers only) */}
                  {activeDirectId !== 'ollama' && (
                    <div className="space-y-1.5 pt-2 border-t border-[#EFECE4] dark:border-[#233B32]">
                      <div className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3] flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                        <span>{t('איפה לשמור את המפתח במכשיר?', 'Local key persistence mode:')}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(
                          [
                            {
                              id: 'device' as ByokStorageMode,
                              title: t('שמור במכשיר זה בלבד', 'Remember on this device only'),
                              desc: t(
                                'נשאר ב-localStorage המקומי של הדפדפן שלך בלבד',
                                'Saved only in your browser localStorage',
                              ),
                            },
                            {
                              id: 'session' as ByokStorageMode,
                              title: t('זמני לשיחה זו (RAM בלבד)', 'Session only (RAM only)'),
                              desc: t(
                                'נמחק אוטומטית ברגע שסוגרים או מרעננים את הטאב',
                                'Automatically wiped when closing or refreshing tab',
                              ),
                            },
                          ] as const
                        ).map((opt) => {
                          const active = draft.storageMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setDraft((prev) => ({ ...prev, storageMode: opt.id }))}
                              className={`p-2.5 rounded-xl border text-start cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[#F4F8EF] dark:bg-[#193529] border-[#65A30D] dark:border-[#A3E635] text-[#093626] dark:text-[#ECFDF5]'
                                  : 'bg-[#FAF8F2] dark:bg-[#0D1A15] border-[#E5E0D5] dark:border-[#243D33] text-[#4B5E55] dark:text-[#9AB1A6]'
                              }`}
                            >
                              <div className="text-xs font-bold">{opt.title}</div>
                              <div className="text-[10.5px] opacity-85 mt-0.5">{opt.desc}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {testFeedback && (
                    <div
                      className={`rounded-xl px-3 py-2.5 text-xs font-medium border ${
                        testFeedback.ok
                          ? 'bg-[#F4F8EF] dark:bg-[#193529] border-[#B8D78A] dark:border-[#34614A] text-[#093626] dark:text-[#ECFDF5]'
                          : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                      }`}
                    >
                      {testFeedback.text}
                    </div>
                  )}
                </div>
              )}

              {/* Local Offline AI Panel */}
              {selectedTab === 'local' && (
                <div className="rounded-2xl border border-[#DCE4D8] dark:border-[#243D33] bg-white dark:bg-[#152721] p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Cpu className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0 mt-0.5" />
                    <div className="space-y-1 text-xs text-[#2B4237] dark:text-[#C8DDD3] leading-relaxed">
                      <div className="font-bold text-[#093626] dark:text-[#F0F7F3]">
                        {t('מנוע AI מקומי — 100% חינמי וללא מפתח API', 'Local Offline AI — 100% Free & No Key')}
                      </div>
                      <p>
                        {t(
                          'עובד מיידית עם מנוע החיפוש והמתמטיקה המובנה במחברת, ומתחבר אוטומטית ל-Ollama על המחשב שלך או ל-Chrome Built-in AI — לגמרי בחינם ובפרטיות מלאה.',
                          'Works immediately with built-in math & Hebrew/English note search, and connects automatically to local Ollama or Chrome Built-in AI — completely free and private.',
                        )}
                      </p>
                    </div>
                  </div>
                  {onOpenLocalAiSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLocalAiSettings();
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#F4F8EF] dark:bg-[#193529] hover:bg-[#E9F2DD] border border-[#C6DDA8] dark:border-[#34614A] text-xs font-bold text-[#093626] dark:text-[#A3E635] cursor-pointer"
                    >
                      {t('הגדר כתובת Ollama / מנוע מקומי', 'Configure Ollama / Local Engine')}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-[#EFECE4] dark:border-[#233B32] bg-[#FCFBF7] dark:bg-[#142620] flex items-center justify-between gap-2 flex-wrap">
              <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>
                  {activeDirectId
                    ? t('חיבור ישיר מהדפדפן לספק · 0 ₪ עלות שרת', 'Direct browser → provider · Zero server cost')
                    : t('עובד 100% מקומית על המכשיר · 0 ₪ עלות', 'Runs 100% on-device · Zero cost')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-[#F4F1EA] dark:bg-[#1A3028] hover:bg-[#E7E1D2] text-[#112A20] dark:text-[#EAF3EE] text-xs font-semibold cursor-pointer"
                >
                  {t('ביטול', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveAndActivate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] hover:bg-[#0D4A35] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
                  <span>{t('הפעל מודל זה ב-Ink', 'Use This Model in Ink')}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
