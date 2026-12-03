import type {
  AgentCitation,
  AgentInsertSuggestion,
  AgentSourceKind,
  ConvertedDocBlock,
  DiagramLabel,
  DiagramShapePrimitive,
  HandDrawnDiagramSpec,
  PracticeDifficulty,
  PracticeErrorType,
  StudyPack,
} from '../types';
import type { InferenceSource } from 'firebase/ai';
import { classifyAcademicQuery, redactPersonalIdentifiers } from './inkReasoningPipeline';
import {
  formatHybridSourceBadge,
  getHybridTelemetry,
  runFirebaseHybridInference,
} from './firebaseHybridAi';

export type InkProviderId =
  | 'firebase-hybrid'
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'anthropic'
  | 'openai'
  | 'ollama'
  | 'local';
export type DirectProviderId = 'gemini' | 'groq' | 'openrouter' | 'anthropic' | 'openai' | 'ollama';
export type RuntimeProviderId = DirectProviderId | 'firebase-hybrid';
export type ByokStorageMode = 'device' | 'session';

export interface DirectProviderSettings {
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface UserAiProviderConfig {
  activeProvider: InkProviderId;
  storageMode: ByokStorageMode;
  smartRoutingEnabled?: boolean;
  gemini?: DirectProviderSettings;
  groq: DirectProviderSettings;
  openrouter: DirectProviderSettings;
  anthropic: DirectProviderSettings;
  openai: DirectProviderSettings;
  ollama: DirectProviderSettings;
}

export interface ModelOption {
  id: string;
  label: string;
  hintHe: string;
  hintEn: string;
  supportsVision: boolean;
  isFree?: boolean;
}

export const GROQ_MODELS: ModelOption[] = [
  {
    id: 'meta-llama/llama-4-scout-17b-16e-instruct',
    label: 'Llama 4 Scout (Vision)',
    hintHe: 'חינמי + קורא כתב יד, לאסו ושקפי PDF במהירות שיא',
    hintEn: 'Free tier + Vision for handwriting, lasso crops & PDF slides',
    supportsVision: true,
    isFree: true,
  },
  {
    id: 'llama-3.3-70b-versatile',
    label: 'Llama 3.3 70B',
    hintHe: 'חינמי, חכם במיוחד ואיכותי בעברית ובאנגלית',
    hintEn: 'Free tier, very smart for Hebrew & English explanations',
    supportsVision: false,
    isFree: true,
  },
  {
    id: 'qwen/qwen3-32b',
    label: 'Qwen 3 32B (STEM)',
    hintHe: 'חינמי ומדויק מאוד למתמטיקה, פיזיקה ואלגברה',
    hintEn: 'Free tier, sharp for math, physics, and algebra derivations',
    supportsVision: false,
    isFree: true,
  },
  {
    id: 'llama-3.1-8b-instant',
    label: 'Llama 3.1 8B Instant',
    hintHe: 'חינמי ואולטרה-מהיר לסיכומים וכרטיסיות',
    hintEn: 'Free tier, ultra-fast for quick summaries & flashcards',
    supportsVision: false,
    isFree: true,
  },
];

export const OPENROUTER_MODELS: ModelOption[] = [
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    label: 'Llama 3.3 70B · חינמי',
    hintHe: 'מודל 70B חינמי לגמרי דרך OpenRouter (:free)',
    hintEn: 'Completely free 70B model via OpenRouter (:free)',
    supportsVision: false,
    isFree: true,
  },
  {
    id: 'qwen/qwen2.5-vl-72b-instruct:free',
    label: 'Qwen 2.5 VL 72B · חינמי',
    hintHe: 'חינמי + Vision לקריאת כתב יד, נוסחאות ושקפי PDF',
    hintEn: 'Free tier + Vision for handwriting, formulas & PDF slides',
    supportsVision: true,
    isFree: true,
  },
  {
    id: 'deepseek/deepseek-r1-0528:free',
    label: 'DeepSeek R1 · חינמי',
    hintHe: 'חינמי עם חשיבה מתמטית ומדעית עמוקה',
    hintEn: 'Free tier deep mathematical & scientific reasoning',
    supportsVision: false,
    isFree: true,
  },
  {
    id: 'anthropic/claude-sonnet-4',
    label: 'Claude Sonnet 4 (OpenRouter)',
    hintHe: 'Claude Sonnet 4 דרך חשבון OpenRouter האישי',
    hintEn: 'Claude Sonnet 4 through your personal OpenRouter account',
    supportsVision: true,
  },
  {
    id: 'openai/gpt-4.1',
    label: 'GPT-4.1 (OpenRouter)',
    hintHe: 'GPT-4.1 דרך מפתח OpenRouter',
    hintEn: 'GPT-4.1 via OpenRouter',
    supportsVision: true,
  },
];

export const ANTHROPIC_MODELS: ModelOption[] = [
  {
    id: 'claude-sonnet-4-20250514',
    label: 'Claude Sonnet 4',
    hintHe: 'מומלץ — איזון מעולה בין עומק מתמטי, ראייה ומהירות',
    hintEn: 'Recommended — best balance of STEM reasoning, vision & speed',
    supportsVision: true,
  },
  {
    id: 'claude-opus-4-20250514',
    label: 'Claude Opus 4',
    hintHe: 'הכי עמוק להוכחות אקדמיות ובעיות קשות במיוחד',
    hintEn: 'Deepest reasoning for academic proofs and hard STEM problems',
    supportsVision: true,
  },
  {
    id: 'claude-3-7-sonnet-latest',
    label: 'Claude 3.7 Sonnet',
    hintHe: 'חכם ומהיר במיוחד לשאלות שוטפות וסיכומים',
    hintEn: 'Fast and sharp for lecture summaries & active study',
    supportsVision: true,
  },
  {
    id: 'claude-3-5-haiku-latest',
    label: 'Claude 3.5 Haiku',
    hintHe: 'זול ומהיר במיוחד לבדיקות קצרות והגדרות',
    hintEn: 'Ultra-fast & low-cost for quick checks and definitions',
    supportsVision: true,
  },
];

export const OPENAI_MODELS: ModelOption[] = [
  {
    id: 'gpt-4.1',
    label: 'GPT-4.1',
    hintHe: 'מומלץ — מדויק מאוד בראייה, מתמטיקה וסיכומים ארוכים',
    hintEn: 'Recommended — sharp vision, math, and long-context synthesis',
    supportsVision: true,
  },
  {
    id: 'gpt-4o',
    label: 'GPT-4o',
    hintHe: 'מהיר ורב-מודאלי לקריאת כתב יד ושקפים',
    hintEn: 'Fast multimodal understanding for handwritten crops & slides',
    supportsVision: true,
  },
  {
    id: 'o4-mini',
    label: 'o4-mini (Reasoning)',
    hintHe: 'מודל חשיבה מתמטית מתקדם לתרגילים והוכחות',
    hintEn: 'Dedicated STEM reasoning model for equations & proofs',
    supportsVision: true,
  },
  {
    id: 'gpt-4.1-mini',
    label: 'GPT-4.1 mini',
    hintHe: 'מהיר וחסכוני במיוחד',
    hintEn: 'Very fast and budget-friendly',
    supportsVision: true,
  },
];

export const OLLAMA_MODELS: ModelOption[] = [
  {
    id: 'qwen2.5vl:7b',
    label: 'Qwen 2.5 VL 7B (Ollama Vision)',
    hintHe: 'מקומי 100% · קורא כתב יד ונוסחאות ללא אינטרנט וללא מפתח',
    hintEn: '100% Local · Reads handwriting & formulas offline with no API key',
    supportsVision: true,
    isFree: true,
  },
  {
    id: 'llama3.2-vision',
    label: 'Llama 3.2 Vision (Ollama)',
    hintHe: 'מקומי 100% + ראייה ממוחשבת לקריאת דפים ושרטוטים',
    hintEn: '100% Local + Vision for pages, handwritten crops & diagrams',
    supportsVision: true,
    isFree: true,
  },
  {
    id: 'gemma3:12b',
    label: 'Gemma 3 12B (Ollama)',
    hintHe: 'מקומי 100% · איכות גבוהה בעברית, מדעים וראייה',
    hintEn: '100% Local · High quality Hebrew, STEM & multimodal vision',
    supportsVision: true,
    isFree: true,
  },
  {
    id: 'qwen3:8b',
    label: 'Qwen 3 8B (Ollama STEM)',
    hintHe: 'מקומי, מהיר ומדויק לחישובים וסיכומים',
    hintEn: 'Fast local reasoning for math derivations & summaries',
    supportsVision: false,
    isFree: true,
  },
];

export const GEMINI_MODELS: ModelOption[] = [
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash (Vision · חינמי)',
    hintHe: 'חינמי מ-Google AI Studio · מצוין בעברית, מתמטיקה וקריאת כתב יד ושקפים',
    hintEn: 'Free via Google AI Studio · Fast Hebrew, STEM & handwriting/slide Vision',
    supportsVision: true,
    isFree: true,
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro (Deep STEM)',
    hintHe: 'מודל הדגל של Google להוכחות מתמטיות עמוקות, פיזיקה וראייה',
    hintEn: 'Flagship Google reasoning model for deep math proofs, physics & vision',
    supportsVision: true,
  },
];

export const PROVIDER_MODELS: Record<DirectProviderId, ModelOption[]> = {
  gemini: GEMINI_MODELS,
  groq: GROQ_MODELS,
  openrouter: OPENROUTER_MODELS,
  anthropic: ANTHROPIC_MODELS,
  openai: OPENAI_MODELS,
  ollama: OLLAMA_MODELS,
};

/**
 * STRICT ZERO-SERVER-ACCESS STORAGE:
 * This localStorage key is intentionally isolated from cloudSync.ts and workspace backup exports.
 * User BYOK keys NEVER leave the browser toward Ketav-Li's server or Firestore.
 */
export const BYOK_STORAGE_KEY = 'ketavli_byok_providers_v1';
export const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434';
export const AI_CONFIG_CHANGED_EVENT = 'ketavli:ai-config-changed';

export const DEFAULT_GEMINI_SETTINGS: DirectProviderSettings = {
  apiKey: '',
  model: 'gemini-2.5-flash',
};

// In-memory RAM-only key cache used when user selects storageMode === 'session'
const sessionOnlyKeys: Record<DirectProviderId, string> = {
  gemini: '',
  groq: '',
  openrouter: '',
  anthropic: '',
  openai: '',
  ollama: '',
};

export const DEFAULT_USER_AI_CONFIG: UserAiProviderConfig = {
  activeProvider: 'local',
  storageMode: 'device',
  smartRoutingEnabled: true,
  gemini: { ...DEFAULT_GEMINI_SETTINGS },
  groq: { apiKey: '', model: 'meta-llama/llama-4-scout-17b-16e-instruct' },
  openrouter: { apiKey: '', model: 'meta-llama/llama-3.3-70b-instruct:free' },
  anthropic: { apiKey: '', model: 'claude-sonnet-4-20250514' },
  openai: { apiKey: '', model: 'gpt-4.1' },
  ollama: { apiKey: '', model: 'qwen2.5vl:7b', baseUrl: DEFAULT_OLLAMA_BASE_URL },
};

export function getProviderSettings(
  cfg: UserAiProviderConfig,
  provider: DirectProviderId,
): DirectProviderSettings {
  if (provider === 'gemini') {
    return cfg.gemini || DEFAULT_GEMINI_SETTINGS;
  }
  return cfg[provider] || DEFAULT_USER_AI_CONFIG[provider]!;
}

/**
 * Auto-detects the AI provider from a pasted API key or localhost Ollama URL
 * so students can connect in 1 click without hunting through tabs.
 */
export function detectProviderFromKeyInput(rawInput: string): {
  provider: DirectProviderId;
  cleanedValue: string;
  defaultModel: string;
} | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed || trimmed.length < 8) return null;

  if (/^AIza[0-9A-Za-z\-_]{20,}$/.test(trimmed)) {
    return { provider: 'gemini', cleanedValue: trimmed, defaultModel: 'gemini-2.5-flash' };
  }
  if (/^gsk_[0-9A-Za-z\-_]{16,}$/.test(trimmed)) {
    return {
      provider: 'groq',
      cleanedValue: trimmed,
      defaultModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
    };
  }
  if (/^sk-or-(?:v1-)?[0-9A-Za-z\-_]{16,}$/.test(trimmed)) {
    return {
      provider: 'openrouter',
      cleanedValue: trimmed,
      defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    };
  }
  if (/^sk-ant-[0-9A-Za-z\-_]{16,}$/.test(trimmed)) {
    return {
      provider: 'anthropic',
      cleanedValue: trimmed,
      defaultModel: 'claude-sonnet-4-20250514',
    };
  }
  if (/^sk-(?:proj-|svcacct-)?[0-9A-Za-z\-_]{16,}$/.test(trimmed)) {
    return { provider: 'openai', cleanedValue: trimmed, defaultModel: 'gpt-4.1' };
  }
  if (/^(?:https?:\/\/|localhost[:/]|127\.0\.0\.1[:/])/i.test(trimmed)) {
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    return {
      provider: 'ollama',
      cleanedValue: normalizedUrl.replace(/\/+$/, ''),
      defaultModel: 'qwen2.5vl:7b',
    };
  }
  return null;
}

export function subscribeUserAiConfig(
  listener: (cfg: UserAiProviderConfig) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    listener(loadUserAiConfig());
  };
  window.addEventListener(AI_CONFIG_CHANGED_EVENT, handler);
  return () => window.removeEventListener(AI_CONFIG_CHANGED_EVENT, handler);
}

export function isDirectProvider(provider: InkProviderId): provider is DirectProviderId {
  return (
    provider === 'gemini' ||
    provider === 'groq' ||
    provider === 'openrouter' ||
    provider === 'anthropic' ||
    provider === 'openai' ||
    provider === 'ollama'
  );
}

export function sanitizeConfigForStorage(cfg: UserAiProviderConfig): UserAiProviderConfig {
  const geminiSrc = getProviderSettings(cfg, 'gemini');
  const ollamaClean = {
    apiKey: '',
    model: cfg.ollama?.model?.trim() || DEFAULT_USER_AI_CONFIG.ollama.model,
    baseUrl: cfg.ollama?.baseUrl?.trim() || DEFAULT_OLLAMA_BASE_URL,
  };
  if (cfg.storageMode === 'session') {
    return {
      ...cfg,
      gemini: { apiKey: '', model: geminiSrc.model || DEFAULT_GEMINI_SETTINGS.model },
      groq: { apiKey: '', model: cfg.groq.model },
      openrouter: { apiKey: '', model: cfg.openrouter.model },
      anthropic: { apiKey: '', model: cfg.anthropic.model },
      openai: { apiKey: '', model: cfg.openai.model },
      ollama: ollamaClean,
    };
  }
  return {
    ...cfg,
    gemini: {
      apiKey: geminiSrc.apiKey.trim(),
      model: geminiSrc.model || DEFAULT_GEMINI_SETTINGS.model,
    },
    groq: { apiKey: cfg.groq.apiKey.trim(), model: cfg.groq.model },
    openrouter: { apiKey: cfg.openrouter.apiKey.trim(), model: cfg.openrouter.model },
    anthropic: { apiKey: cfg.anthropic.apiKey.trim(), model: cfg.anthropic.model },
    openai: { apiKey: cfg.openai.apiKey.trim(), model: cfg.openai.model },
    ollama: ollamaClean,
  };
}

export function loadUserAiConfig(): UserAiProviderConfig {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BYOK_STORAGE_KEY) : null;
    if (!raw) {
      const isRealBrowserDom = typeof window !== 'undefined' && typeof document !== 'undefined';
      return {
        ...DEFAULT_USER_AI_CONFIG,
        activeProvider: isRealBrowserDom ? 'firebase-hybrid' : DEFAULT_USER_AI_CONFIG.activeProvider,
        gemini: { ...DEFAULT_GEMINI_SETTINGS, apiKey: sessionOnlyKeys.gemini },
        groq: { ...DEFAULT_USER_AI_CONFIG.groq, apiKey: sessionOnlyKeys.groq },
        openrouter: { ...DEFAULT_USER_AI_CONFIG.openrouter, apiKey: sessionOnlyKeys.openrouter },
        anthropic: { ...DEFAULT_USER_AI_CONFIG.anthropic, apiKey: sessionOnlyKeys.anthropic },
        openai: { ...DEFAULT_USER_AI_CONFIG.openai, apiKey: sessionOnlyKeys.openai },
        ollama: { ...DEFAULT_USER_AI_CONFIG.ollama },
      };
    }
    const parsed = JSON.parse(raw) as Partial<UserAiProviderConfig>;
    const storageMode: ByokStorageMode = parsed.storageMode === 'session' ? 'session' : 'device';
    const validProviders: InkProviderId[] = [
      'firebase-hybrid',
      'gemini',
      'groq',
      'openrouter',
      'anthropic',
      'openai',
      'ollama',
      'local',
    ];
    const activeProvider: InkProviderId = validProviders.includes(
      parsed.activeProvider as InkProviderId,
    )
      ? (parsed.activeProvider as InkProviderId)
      : 'local';

    const readProvider = (
      id: DirectProviderId,
      fallback: DirectProviderSettings,
    ): DirectProviderSettings => {
      const src = parsed[id];
      const model =
        typeof src?.model === 'string' && src.model.trim() ? src.model.trim() : fallback.model;
      const baseUrl =
        id === 'ollama'
          ? typeof src?.baseUrl === 'string' && src.baseUrl.trim()
            ? src.baseUrl.trim().replace(/\/+$/, '')
            : fallback.baseUrl || DEFAULT_OLLAMA_BASE_URL
          : undefined;
      const persistedKey =
        storageMode === 'device' && typeof src?.apiKey === 'string' ? src.apiKey.trim() : '';
      const apiKey = id === 'ollama' ? '' : storageMode === 'session' ? sessionOnlyKeys[id] : persistedKey;
      return baseUrl ? { apiKey, model, baseUrl } : { apiKey, model };
    };

    let fallbackOllamaUrl = DEFAULT_USER_AI_CONFIG.ollama.baseUrl || DEFAULT_OLLAMA_BASE_URL;
    let fallbackOllamaModel = DEFAULT_USER_AI_CONFIG.ollama.model;
    try {
      const localRaw = localStorage.getItem('ketavli_local_ai_config_v1');
      if (localRaw) {
        const localParsed = JSON.parse(localRaw) as { ollamaUrl?: string; ollamaModel?: string };
        if (typeof localParsed.ollamaUrl === 'string' && localParsed.ollamaUrl.trim()) {
          fallbackOllamaUrl = localParsed.ollamaUrl.trim().replace(/\/+$/, '');
        }
        if (typeof localParsed.ollamaModel === 'string' && localParsed.ollamaModel.trim()) {
          fallbackOllamaModel = localParsed.ollamaModel.trim();
        }
      }
    } catch {
      // Ignore malformed local AI config
    }

    return {
      activeProvider,
      storageMode,
      smartRoutingEnabled: parsed.smartRoutingEnabled !== false,
      gemini: readProvider('gemini', DEFAULT_GEMINI_SETTINGS),
      groq: readProvider('groq', DEFAULT_USER_AI_CONFIG.groq),
      openrouter: readProvider('openrouter', DEFAULT_USER_AI_CONFIG.openrouter),
      anthropic: readProvider('anthropic', DEFAULT_USER_AI_CONFIG.anthropic),
      openai: readProvider('openai', DEFAULT_USER_AI_CONFIG.openai),
      ollama: readProvider('ollama', {
        apiKey: '',
        model: fallbackOllamaModel,
        baseUrl: fallbackOllamaUrl,
      }),
    };
  } catch {
    return { ...DEFAULT_USER_AI_CONFIG };
  }
}

export function saveUserAiConfig(cfg: UserAiProviderConfig): UserAiProviderConfig {
  const geminiSrc = getProviderSettings(cfg, 'gemini');
  const normalized: UserAiProviderConfig = {
    activeProvider: cfg.activeProvider,
    storageMode: cfg.storageMode === 'session' ? 'session' : 'device',
    smartRoutingEnabled: cfg.smartRoutingEnabled !== false,
    gemini: {
      apiKey: geminiSrc.apiKey.trim(),
      model: geminiSrc.model.trim() || DEFAULT_GEMINI_SETTINGS.model,
    },
    groq: {
      apiKey: cfg.groq.apiKey.trim(),
      model: cfg.groq.model.trim() || DEFAULT_USER_AI_CONFIG.groq.model,
    },
    openrouter: {
      apiKey: cfg.openrouter.apiKey.trim(),
      model: cfg.openrouter.model.trim() || DEFAULT_USER_AI_CONFIG.openrouter.model,
    },
    anthropic: {
      apiKey: cfg.anthropic.apiKey.trim(),
      model: cfg.anthropic.model.trim() || DEFAULT_USER_AI_CONFIG.anthropic.model,
    },
    openai: {
      apiKey: cfg.openai.apiKey.trim(),
      model: cfg.openai.model.trim() || DEFAULT_USER_AI_CONFIG.openai.model,
    },
    ollama: {
      apiKey: '',
      model: cfg.ollama?.model?.trim() || DEFAULT_USER_AI_CONFIG.ollama.model,
      baseUrl: (cfg.ollama?.baseUrl?.trim() || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, ''),
    },
  };

  sessionOnlyKeys.gemini = normalized.gemini?.apiKey || '';
  sessionOnlyKeys.groq = normalized.groq.apiKey;
  sessionOnlyKeys.openrouter = normalized.openrouter.apiKey;
  sessionOnlyKeys.anthropic = normalized.anthropic.apiKey;
  sessionOnlyKeys.openai = normalized.openai.apiKey;

  try {
    if (typeof localStorage !== 'undefined') {
      const toStore = sanitizeConfigForStorage(normalized);
      localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(toStore));
      // Keep Ollama settings unified with localAiEngine config
      try {
        const rawLocal = localStorage.getItem('ketavli_local_ai_config_v1');
        const parsedLocal = rawLocal ? (JSON.parse(rawLocal) as Record<string, unknown>) : {};
        localStorage.setItem(
          'ketavli_local_ai_config_v1',
          JSON.stringify({
            routingMode: parsedLocal.routingMode || 'local-first',
            ollamaEnabled:
              normalized.activeProvider === 'ollama' ? true : Boolean(parsedLocal.ollamaEnabled),
            ollamaUrl: normalized.ollama.baseUrl || DEFAULT_OLLAMA_BASE_URL,
            ollamaModel: normalized.ollama.model || DEFAULT_USER_AI_CONFIG.ollama.model,
          }),
        );
      } catch {
        // Ignore secondary sync errors
      }
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(AI_CONFIG_CHANGED_EVENT));
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
  return normalized;
}

export function clearDirectProviderKey(
  cfg: UserAiProviderConfig,
  provider: DirectProviderId,
): UserAiProviderConfig {
  sessionOnlyKeys[provider] = '';
  const curSettings = getProviderSettings(cfg, provider);
  const next: UserAiProviderConfig = {
    ...cfg,
    [provider]: { ...curSettings, apiKey: '' },
    activeProvider: cfg.activeProvider === provider ? 'local' : cfg.activeProvider,
  };
  return saveUserAiConfig(next);
}

export function hasDirectProviderKey(
  cfg: UserAiProviderConfig,
  provider: DirectProviderId,
): boolean {
  if (provider === 'ollama') {
    return Boolean((cfg.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL).trim() && cfg.ollama?.model?.trim());
  }
  return Boolean(getProviderSettings(cfg, provider)?.apiKey?.trim());
}

export function hasAnyDirectProviderKey(cfg: UserAiProviderConfig): boolean {
  return (
    hasDirectProviderKey(cfg, 'gemini') ||
    hasDirectProviderKey(cfg, 'groq') ||
    hasDirectProviderKey(cfg, 'openrouter') ||
    hasDirectProviderKey(cfg, 'anthropic') ||
    hasDirectProviderKey(cfg, 'openai') ||
    cfg.activeProvider === 'ollama'
  );
}

export interface ResolvedDirectCredentials {
  provider: RuntimeProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
  displayName: string;
  routedReason?: 'fast' | 'deep' | 'vision' | 'active';
}

export function getActiveDirectCredentials(
  cfgInput?: UserAiProviderConfig,
): ResolvedDirectCredentials | null {
  const cfg = cfgInput || loadUserAiConfig();
  if (cfg.activeProvider === 'firebase-hybrid' && typeof window !== 'undefined') {
    return {
      provider: 'firebase-hybrid',
      apiKey: 'firebase-ai-logic',
      model: 'gemini-2.5-flash',
      displayName: 'Firebase Hybrid AI',
      routedReason: 'active',
    };
  }
  if (isDirectProvider(cfg.activeProvider) && hasDirectProviderKey(cfg, cfg.activeProvider)) {
    const provider = cfg.activeProvider;
    const settings = getProviderSettings(cfg, provider);
    const model = settings.model;
    const opt = PROVIDER_MODELS[provider].find((m) => m.id === model);
    return {
      provider,
      apiKey: provider === 'ollama' ? 'ollama-local' : settings.apiKey.trim(),
      model,
      baseUrl: provider === 'ollama' ? cfg.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL : undefined,
      displayName: opt?.label || model,
      routedReason: 'active',
    };
  }
  return null;
}

/**
 * Smart Multi-Model Task Routing & Intra-Provider Model Hopping:
 * When `smartRoutingEnabled` is active, INK dynamically hops BOTH across connected
 * providers AND across specialized models within the same provider (e.g. Groq's Qwen3-32B
 * for STEM/proofs, Llama 4 Scout for Vision/handwriting, Llama 3.1 8B Instant for fast
 * summaries, Llama 3.3 70B for Hebrew explanations; or OpenRouter's Qwen2.5-VL / DeepSeek-R1)
 * to deliver the fastest and highest-quality answer for every question.
 */
export function resolveRoutedDirectProvider(
  cfg: UserAiProviderConfig,
  task: {
    actionType: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize' | 'ocr';
    hasImage?: boolean;
    message?: string;
    pageContext?: string;
  },
): ResolvedDirectCredentials | null {
  const active = getActiveDirectCredentials(cfg);
  if (!active) return null;
  if (active.provider === 'firebase-hybrid') return active;
  if (cfg.smartRoutingEnabled === false) return active;

  const makeCreds = (
    provider: DirectProviderId,
    routedReason: ResolvedDirectCredentials['routedReason'],
    modelOverride?: string,
  ): ResolvedDirectCredentials | null => {
    if (!hasDirectProviderKey(cfg, provider)) return null;
    const settings = getProviderSettings(cfg, provider);
    const model = modelOverride || settings.model;
    const opt = PROVIDER_MODELS[provider].find((m) => m.id === model);
    return {
      provider,
      apiKey: provider === 'ollama' ? 'ollama-local' : settings.apiKey.trim(),
      model,
      baseUrl: provider === 'ollama' ? cfg.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL : undefined,
      displayName: opt?.label || model,
      routedReason,
    };
  };

  const supportsVision = (provider: DirectProviderId, modelId?: string): boolean => {
    const settings = getProviderSettings(cfg, provider);
    const id = modelId || settings.model;
    const opt = PROVIDER_MODELS[provider].find((m) => m.id === id);
    if (opt) return opt.supportsVision;
    if (provider === 'ollama') {
      return /(?:vl|vision|llava|gemma3|pixtral|minicpm-v|moondream|bakllava)/i.test(id);
    }
    return true;
  };

  const queryClass = task.message
    ? classifyAcademicQuery(task.message, task.pageContext || '')
    : null;
  const isDeepStemOrProof =
    task.actionType === 'check' ||
    task.actionType === 'visualize' ||
    queryClass?.intent === 'formal-proof' ||
    queryClass?.intent === 'symbolic-derivation' ||
    queryClass?.intent === 'verify-student-work' ||
    (queryClass?.complexity ?? 0) >= 4;
  const isStemDomain =
    queryClass?.domain === 'calculus' ||
    queryClass?.domain === 'linear-algebra' ||
    queryClass?.domain === 'electrical-engineering' ||
    queryClass?.domain === 'physics-optics';

  // 1. Vision-required task: if active model lacks Vision, hop to the best Vision model
  //    (preferring intra-provider Vision first so free Gemini/Groq/OpenRouter users stay seamless!)
  if (task.hasImage && !supportsVision(active.provider)) {
    if (active.provider === 'gemini') {
      return makeCreds('gemini', 'vision', 'gemini-2.5-flash');
    }
    if (active.provider === 'groq') {
      return makeCreds('groq', 'vision', 'meta-llama/llama-4-scout-17b-16e-instruct');
    }
    if (active.provider === 'openrouter') {
      return makeCreds('openrouter', 'vision', 'qwen/qwen2.5-vl-72b-instruct:free');
    }
    const visionOrder: DirectProviderId[] = [
      'gemini',
      'groq',
      'anthropic',
      'openai',
      'openrouter',
      'ollama',
    ];
    for (const p of visionOrder) {
      if (p === 'ollama' && cfg.activeProvider !== 'ollama') continue;
      if (!hasDirectProviderKey(cfg, p)) continue;
      if (supportsVision(p)) return makeCreds(p, 'vision');
      if (p === 'gemini') {
        return makeCreds('gemini', 'vision', 'gemini-2.5-flash');
      }
      if (p === 'groq') {
        return makeCreds('groq', 'vision', 'meta-llama/llama-4-scout-17b-16e-instruct');
      }
      if (p === 'openrouter') {
        return makeCreds('openrouter', 'vision', 'qwen/qwen2.5-vl-72b-instruct:free');
      }
    }
  }

  // 2. Deep STEM reasoning (proofs, error checks, visualizations):
  //    Prefer Claude/OpenAI/Gemini if connected; otherwise hop to Qwen3-32B (Groq) or DeepSeek-R1 (OpenRouter)!
  if (isDeepStemOrProof) {
    const deepOrder: DirectProviderId[] = ['anthropic', 'openai', 'gemini'];
    for (const p of deepOrder) {
      if (hasDirectProviderKey(cfg, p) && (!task.hasImage || supportsVision(p))) {
        return makeCreds(p, p === active.provider ? 'active' : 'deep');
      }
    }
    if (!task.hasImage) {
      if (hasDirectProviderKey(cfg, 'groq')) {
        return makeCreds('groq', 'deep', 'qwen/qwen3-32b');
      }
      if (hasDirectProviderKey(cfg, 'openrouter')) {
        return makeCreds('openrouter', 'deep', 'deepseek/deepseek-r1-0528:free');
      }
    }
  }

  // 3. Ultra-fast summaries & quick OCR: prefer Groq Instant/Vision or Gemini Flash
  if (task.actionType === 'summarize' || task.actionType === 'ocr') {
    if (hasDirectProviderKey(cfg, 'groq')) {
      if (task.hasImage) {
        return makeCreds(
          'groq',
          active.provider === 'groq' ? 'active' : 'fast',
          supportsVision('groq') ? cfg.groq.model : 'meta-llama/llama-4-scout-17b-16e-instruct',
        );
      }
      return makeCreds('groq', 'fast', 'llama-3.1-8b-instant');
    }
    if (hasDirectProviderKey(cfg, 'gemini')) {
      return makeCreds(
        'gemini',
        active.provider === 'gemini' ? 'active' : 'fast',
        'gemini-2.5-flash',
      );
    }
  }

  // 4. Text-only chat/explanations on Groq: hop from Vision-only or tiny 8B model to Qwen3-32B (STEM) or Llama-3.3-70B (Hebrew/General)
  if (!task.hasImage && active.provider === 'groq') {
    if (isStemDomain) {
      return makeCreds('groq', 'deep', 'qwen/qwen3-32b');
    }
    if (
      active.model === 'meta-llama/llama-4-scout-17b-16e-instruct' ||
      active.model === 'llama-3.1-8b-instant'
    ) {
      return makeCreds('groq', 'fast', 'llama-3.3-70b-versatile');
    }
  }

  return active;
}

/**
 * Builds an ordered, deduplicated multi-model failover chain (up to 4 hops) so INK
 * can automatically hop to the next fastest/highest-quality model on rate limits (429),
 * timeouts, or upstream 5xx errors without interrupting the student.
 */
export function buildRoutedDirectProviderChain(
  cfg: UserAiProviderConfig,
  task: {
    actionType: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize' | 'ocr';
    hasImage?: boolean;
    message?: string;
    pageContext?: string;
  },
): ResolvedDirectCredentials[] {
  const primary = resolveRoutedDirectProvider(cfg, task);
  if (!primary) return [];

  const chain: ResolvedDirectCredentials[] = [primary];
  const seen = new Set<string>([`${primary.provider}::${primary.model}`]);

  const pushUnique = (
    provider: DirectProviderId,
    model: string,
    routedReason: ResolvedDirectCredentials['routedReason'],
  ) => {
    if (chain.length >= 4) return;
    if (!hasDirectProviderKey(cfg, provider)) return;
    if (provider === 'ollama' && cfg.activeProvider !== 'ollama') return;
    const key = `${provider}::${model}`;
    if (seen.has(key)) return;
    const opt = PROVIDER_MODELS[provider].find((m) => m.id === model);
    if (task.hasImage && opt && !opt.supportsVision) return;
    seen.add(key);
    const settings = getProviderSettings(cfg, provider);
    chain.push({
      provider,
      apiKey: provider === 'ollama' ? 'ollama-local' : settings.apiKey.trim(),
      model,
      baseUrl: provider === 'ollama' ? cfg.ollama?.baseUrl || DEFAULT_OLLAMA_BASE_URL : undefined,
      displayName: opt?.label || model,
      routedReason,
    });
  };

  if (cfg.smartRoutingEnabled !== false) {
    if (hasDirectProviderKey(cfg, 'gemini')) {
      pushUnique('gemini', getProviderSettings(cfg, 'gemini').model || 'gemini-2.5-flash', 'vision');
      pushUnique('gemini', 'gemini-2.5-flash', 'fast');
    }
    // Intra-provider fast/quality hops first
    if (hasDirectProviderKey(cfg, 'groq')) {
      if (task.hasImage) {
        pushUnique('groq', 'meta-llama/llama-4-scout-17b-16e-instruct', 'vision');
      } else {
        pushUnique('groq', 'qwen/qwen3-32b', 'deep');
        pushUnique('groq', 'llama-3.3-70b-versatile', 'fast');
        pushUnique('groq', 'llama-3.1-8b-instant', 'fast');
      }
    }
    if (hasDirectProviderKey(cfg, 'openrouter')) {
      if (task.hasImage) {
        pushUnique('openrouter', 'qwen/qwen2.5-vl-72b-instruct:free', 'vision');
      } else {
        pushUnique('openrouter', 'deepseek/deepseek-r1-0528:free', 'deep');
        pushUnique('openrouter', 'meta-llama/llama-3.3-70b-instruct:free', 'fast');
      }
    }
    if (hasDirectProviderKey(cfg, 'anthropic')) {
      pushUnique('anthropic', cfg.anthropic.model, 'deep');
    }
    if (hasDirectProviderKey(cfg, 'openai')) {
      pushUnique('openai', cfg.openai.model, 'deep');
    }
  }

  return chain;
}

export function getActiveModelDisplayLabel(
  cfg: UserAiProviderConfig,
  lang: 'he' | 'en',
): { shortLabel: string; badgeLabel: string; isPersonalDirect: boolean } {
  const t = (he: string, en: string) => (lang === 'en' ? en : he);
  if (cfg.activeProvider === 'firebase-hybrid') {
    const tel = getHybridTelemetry();
    if (tel.lastSource === 'on_device') {
      return {
        shortLabel: 'Gemini Nano · On-Device',
        badgeLabel: t('⚡ Gemini Nano · על המכשיר', '⚡ Gemini Nano · On-Device'),
        isPersonalDirect: true,
      };
    }
    if (tel.lastSource === 'in_cloud') {
      return {
        shortLabel: 'Firebase Hybrid · Cloud',
        badgeLabel: t('☁️ Firebase Hybrid · ענן', '☁️ Firebase Hybrid · Cloud'),
        isPersonalDirect: true,
      };
    }
    return {
      shortLabel: 'Firebase Hybrid AI',
      badgeLabel: t('Firebase Hybrid · Nano ⇄ ענן', 'Firebase Hybrid · Nano ⇄ Cloud'),
      isPersonalDirect: true,
    };
  }
  if (cfg.activeProvider === 'gemini') {
    const gemSettings = getProviderSettings(cfg, 'gemini');
    const opt = GEMINI_MODELS.find((m) => m.id === gemSettings.model);
    const name = opt?.label?.replace(' (Vision · חינמי)', '') || gemSettings.model || 'Gemini 2.5';
    return {
      shortLabel: name,
      badgeLabel: `${name} · Google ${t('חינמי', 'Free')}`,
      isPersonalDirect: true,
    };
  }
  if (cfg.activeProvider === 'groq') {
    const opt = GROQ_MODELS.find((m) => m.id === cfg.groq.model);
    const name = opt?.label || cfg.groq.model || 'Groq';
    return {
      shortLabel: name,
      badgeLabel: `${name} · Groq ${t('חינמי', 'Free')}`,
      isPersonalDirect: true,
    };
  }
  if (cfg.activeProvider === 'openrouter') {
    const opt = OPENROUTER_MODELS.find((m) => m.id === cfg.openrouter.model);
    const name = opt?.label?.replace(' (OpenRouter)', '') || cfg.openrouter.model || 'OpenRouter';
    return {
      shortLabel: name,
      badgeLabel: `${name} · OpenRouter`,
      isPersonalDirect: true,
    };
  }
  if (cfg.activeProvider === 'anthropic') {
    const opt = ANTHROPIC_MODELS.find((m) => m.id === cfg.anthropic.model);
    const name = opt?.label || cfg.anthropic.model || 'Claude';
    return {
      shortLabel: name,
      badgeLabel: `${name} · ${t('ישיר מהדפדפן', 'Direct')}`,
      isPersonalDirect: true,
    };
  }
  if (cfg.activeProvider === 'openai') {
    const opt = OPENAI_MODELS.find((m) => m.id === cfg.openai.model);
    const name = opt?.label || cfg.openai.model || 'OpenAI';
    return {
      shortLabel: name,
      badgeLabel: `${name} · ${t('ישיר מהדפדפן', 'Direct')}`,
      isPersonalDirect: true,
    };
  }
  if (cfg.activeProvider === 'ollama') {
    const opt = OLLAMA_MODELS.find((m) => m.id === cfg.ollama?.model);
    const name = opt?.label || cfg.ollama?.model || 'Ollama';
    return {
      shortLabel: name,
      badgeLabel: `${name} · Ollama ${t('מקומי', 'Local')}`,
      isPersonalDirect: true,
    };
  }
  return {
    shortLabel: t('AI מקומי (חינמי)', 'Local AI (Free)'),
    badgeLabel: t('AI מקומי · 0 ₪', 'Local Offline AI · Free'),
    isPersonalDirect: false,
  };
}

function parseDataUrlImage(dataUrl?: string): { mimeType: string; base64: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.includes(',')) return null;
  const idx = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, idx);
  const base64 = dataUrl.slice(idx + 1).trim();
  if (!base64) return null;
  const match = header.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/i);
  const rawMime = match ? match[1].toLowerCase() : 'image/png';
  const allowed = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!allowed.has(normalizedMime)) return null;
  return { mimeType: normalizedMime, base64 };
}

function getProviderName(provider: DirectProviderId): string {
  if (provider === 'gemini') return 'Google Gemini';
  if (provider === 'groq') return 'Groq';
  if (provider === 'anthropic') return 'Anthropic Claude';
  if (provider === 'openai') return 'OpenAI';
  if (provider === 'ollama') return 'Ollama (Local)';
  return 'OpenRouter';
}

function getOpenAiCompatibleEndpoint(
  provider: Exclude<DirectProviderId, 'anthropic' | 'gemini'>,
  ollamaBaseUrl?: string,
): string {
  if (provider === 'groq') return 'https://api.groq.com/openai/v1/chat/completions';
  if (provider === 'openai') return 'https://api.openai.com/v1/chat/completions';
  if (provider === 'ollama') {
    const base = (ollamaBaseUrl || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, '');
    return `${base}/v1/chat/completions`;
  }
  return 'https://openrouter.ai/api/v1/chat/completions';
}

/**
 * Discovers locally installed Ollama models from http://localhost:11434/api/tags.
 */
export async function discoverOllamaModels(baseUrl = DEFAULT_OLLAMA_BASE_URL): Promise<string[]> {
  const cleanBase = (baseUrl || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const resp = await fetch(`${cleanBase}/api/tags`, { signal: controller.signal });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { models?: Array<{ name?: string }> };
    return (data.models || [])
      .map((m) => String(m.name || '').trim())
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extracts incremental text delta from a single SSE `data:` JSON line across
 * Gemini, Anthropic (`content_block_delta`), and OpenAI/Groq/OpenRouter/Ollama (`choices[0].delta.content`).
 */
export function extractSseTextDelta(
  provider: DirectProviderId,
  dataPayload: string,
): string {
  const trimmed = (dataPayload || '').trim();
  if (!trimmed || trimmed === '[DONE]') return '';
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (provider === 'gemini') {
      const candidates = parsed.candidates as
        | Array<{ content?: { parts?: Array<{ text?: string }> } }>
        | undefined;
      const parts = candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        return parts.map((p) => (typeof p.text === 'string' ? p.text : '')).join('');
      }
      return '';
    }
    if (provider === 'anthropic') {
      if (
        parsed.type === 'content_block_delta' &&
        parsed.delta &&
        typeof parsed.delta === 'object' &&
        typeof (parsed.delta as { text?: unknown }).text === 'string'
      ) {
        return (parsed.delta as { text: string }).text;
      }
      return '';
    }
    const choices = parsed.choices as Array<{ delta?: { content?: string } }> | undefined;
    if (Array.isArray(choices) && typeof choices[0]?.delta?.content === 'string') {
      return choices[0].delta.content;
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Extracts human-readable explanation preview from an in-flight JSON stream
 * so the student watches Ink's explanation stream live word-by-word!
 */
export function extractLivePreviewFromJsonStream(rawAccumulated: string): string {
  if (!rawAccumulated) return '';
  const expIdx = rawAccumulated.indexOf('"explanation"');
  if (expIdx >= 0) {
    const colonIdx = rawAccumulated.indexOf(':', expIdx + 13);
    const quoteIdx = colonIdx >= 0 ? rawAccumulated.indexOf('"', colonIdx + 1) : -1;
    if (quoteIdx >= 0) {
      let out = '';
      for (let i = quoteIdx + 1; i < rawAccumulated.length; i++) {
        const ch = rawAccumulated[i];
        if (ch === '\\' && i + 1 < rawAccumulated.length) {
          const next = rawAccumulated[i + 1];
          if (next === 'n') out += '\n';
          else if (next === '"') out += '"';
          else if (next === '\\') out += '\\';
          else out += next;
          i++;
          continue;
        }
        if (ch === '"') break;
        out += ch;
      }
      if (out.trim()) return out;
    }
  }
  const headIdx = rawAccumulated.indexOf('"headline"');
  if (headIdx >= 0) {
    const m = rawAccumulated.slice(headIdx).match(/"headline"\s*:\s*"([^"]*)/);
    if (m && m[1]?.trim()) return `${m[1].trim()}...`;
  }
  return '';
}

export type AiProviderErrorCode =
  | 'local_only'
  | 'auth'
  | 'billing'
  | 'rate_limit'
  | 'not_found'
  | 'vision_unsupported'
  | 'timeout'
  | 'aborted'
  | 'parse_error'
  | 'network'
  | 'provider_error';

export class AiProviderError extends Error {
  readonly provider: RuntimeProviderId;
  readonly status?: number;
  readonly code: AiProviderErrorCode;
  readonly retryable: boolean;

  constructor(opts: {
    message: string;
    provider: RuntimeProviderId;
    status?: number;
    code: AiProviderErrorCode;
    retryable?: boolean;
  }) {
    super(opts.message);
    this.name = 'AiProviderError';
    this.provider = opts.provider;
    this.status = opts.status;
    this.code = opts.code;
    this.retryable =
      opts.retryable !== undefined
        ? opts.retryable
        : opts.code === 'rate_limit' ||
          opts.code === 'timeout' ||
          opts.code === 'network' ||
          opts.code === 'provider_error' ||
          opts.code === 'parse_error' ||
          opts.code === 'not_found';
  }
}

function classifyHttpErrorCode(status: number, rawError: string): AiProviderErrorCode {
  if (status === 401 || status === 403 || /invalid.*key|authentication_error|unauthorized/i.test(rawError)) {
    return 'auth';
  }
  if (status === 402 || /credit balance|insufficient_quota|billing/i.test(rawError)) {
    return 'billing';
  }
  if (status === 429 || /rate_limit|too many requests/i.test(rawError)) {
    return 'rate_limit';
  }
  if (status === 404 || /not_found|model.*does not exist/i.test(rawError)) {
    return 'not_found';
  }
  return 'provider_error';
}

export function isReasoningModelId(model: string): boolean {
  const m = (model || '').toLowerCase();
  return (
    /^o[134]/.test(m) ||
    m.includes('gpt-5') ||
    m.includes('deepseek-r1') ||
    m.includes('qwen3') ||
    m.includes('thinking')
  );
}

/**
 * Computes an appropriate token budget for the model.
 * Reasoning models (Qwen3, DeepSeek-R1, o1/o3/o4, GPT-5) spend tokens on internal <think>
 * traces before emitting the final JSON, so they need >= 4096 tokens to avoid truncation.
 */
export function computeEffectiveMaxTokens(model: string, requestedMaxTokens?: number): number {
  const base = requestedMaxTokens && requestedMaxTokens > 0 ? requestedMaxTokens : 1800;
  return isReasoningModelId(model) ? Math.max(base, 4096) : base;
}

async function readSseResponseBody(
  resp: Response,
  provider: DirectProviderId,
  onStreamDelta: (delta: string, accumulated: string) => void,
  onActivity?: () => void,
): Promise<string> {
  if (!resp.body) {
    const fallbackText = await resp.text();
    onActivity?.();
    onStreamDelta(fallbackText, fallbackText);
    return fallbackText;
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      onActivity?.();
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        const delta = extractSseTextDelta(provider, payload);
        if (delta) {
          accumulated += delta;
          onStreamDelta(delta, accumulated);
        }
      }
    }
    if (buffer.trim().startsWith('data:')) {
      const delta = extractSseTextDelta(provider, buffer.trim().slice(5).trim());
      if (delta) {
        accumulated += delta;
        onStreamDelta(delta, accumulated);
      }
    }
    return accumulated;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

function formatDirectProviderError(
  provider: DirectProviderId,
  status: number,
  rawError: string,
  lang: 'he' | 'en',
): string {
  const providerName = getProviderName(provider);
  const isEn = lang === 'en';

  if (status === 401 || status === 403 || /invalid.*key|authentication_error|unauthorized/i.test(rawError)) {
    return isEn
      ? `${providerName} rejected your API key (401). Double-check the key in Model Settings.`
      : `${providerName} דחה את מפתח ה-API שלך (401). בדקו שהמפתח הועתק במלואו בהגדרות המודל.`;
  }
  if (status === 402 || /credit balance|insufficient_quota|billing/i.test(rawError)) {
    return isEn
      ? `Your ${providerName} API account has no active credits. Switch to free Groq or OpenRouter (:free) models, or add API credits.`
      : `בחשבון ה-API שלך ב-${providerName} אין יתרת קרדיט פעילה. אפשר לעבור ל-Groq חינמי או OpenRouter (:free), או להטעין קרדיט API.`;
  }
  if (status === 429 || /rate_limit|too many requests/i.test(rawError)) {
    return isEn
      ? `${providerName} rate limit reached temporarily (429). Wait a few seconds and retry.`
      : `הגעת למגבלת הקצב הזמנית של ${providerName} (429). המתינו מספר שניות ונסו שוב.`;
  }
  if (status === 404 || /not_found|model.*does not exist/i.test(rawError)) {
    return isEn
      ? `Selected model is unavailable on your ${providerName} account. Pick another model in Model Settings.`
      : `המודל שנבחר אינו זמין כרגע ב-${providerName}. בחרו מודל אחר בהגדרות המודל.`;
  }
  return isEn
    ? `${providerName} request failed (${status || 'network'}). ${rawError.slice(0, 140)}`
    : `בקשה ישירה אל ${providerName} נכשלה (${status || 'רשת'}). ${rawError.slice(0, 140)}`;
}

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return null;
  const stripped = trimmed
    .replace(/^<think>[\s\S]*?<\/think>\s*/i, '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(stripped);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const parsed = JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Universal direct browser → user's AI provider request (ZERO Ketav-Li server traffic).
 * Supports real-time SSE streaming with inactivity timeout & AbortSignal cancellation.
 */
function isLocalOnlyPrivacyModeActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem('ketavli_local_ai_config_v1');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { routingMode?: string };
    return parsed?.routingMode === 'local-only';
  } catch {
    return false;
  }
}

export interface ProviderTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  source: 'provider' | 'estimated';
}

export async function callDirectProviderRaw(params: {
  provider: RuntimeProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
  systemPrompt: string;
  userPrompt: string;
  imageDataUrls?: string[];
  maxTokens?: number;
  expectJson?: boolean;
  onStreamDelta?: (delta: string, accumulated: string) => void;
  onUsage?: (usage: ProviderTokenUsage) => void;
  onHybridSource?: (source: InferenceSource, latencyMs: number) => void;
  routingMode?: 'local-first' | 'local-only' | 'cloud-only';
  signal?: AbortSignal;
  inactivityTimeoutMs?: number;
  lang: 'he' | 'en';
}): Promise<string> {
  if (params.provider === 'firebase-hybrid') {
    const rawImages = (params.imageDataUrls || [])
      .map((url) => parseDataUrlImage(url))
      .filter((x): x is { mimeType: string; base64: string } => Boolean(x));
    const effectiveMode =
      params.routingMode || (isLocalOnlyPrivacyModeActive() ? 'local-only' : 'local-first');
    const queryClass = classifyAcademicQuery(params.userPrompt.slice(0, 800), '');
    let accumulated = '';
    try {
      const hybridRes = await runFirebaseHybridInference({
        systemPrompt: params.systemPrompt,
        userPrompt:
          effectiveMode === 'local-only'
            ? params.userPrompt
            : redactPersonalIdentifiers(params.userPrompt),
        parsedImages: rawImages,
        maxTokens: params.maxTokens,
        expectJson: params.expectJson,
        routingMode: effectiveMode,
        isDeepStemProof:
          queryClass.intent === 'formal-proof' ||
          queryClass.intent === 'symbolic-derivation' ||
          queryClass.complexity >= 4,
        signal: params.signal,
        onUsage: params.onUsage,
        onStreamDelta: params.onStreamDelta
          ? (delta) => {
              accumulated += delta;
              params.onStreamDelta?.(delta, accumulated);
            }
          : undefined,
      });
      params.onHybridSource?.(hybridRes.inferenceSource, hybridRes.latencyMs);
      return hybridRes.text;
    } catch (err) {
      if (params.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw new AiProviderError({
          provider: 'firebase-hybrid',
          code: 'aborted',
          retryable: false,
          message: params.lang === 'en' ? 'Request cancelled.' : 'הבקשה בוטלה.',
        });
      }
      throw new AiProviderError({
        provider: 'firebase-hybrid',
        code: effectiveMode === 'local-only' ? 'local_only' : 'provider_error',
        retryable: true,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const isOllama = params.provider === 'ollama';

  // Single-point privacy gate: never transmit to any external cloud provider when Local-Only mode is active
  if (!isOllama && (params.routingMode === 'local-only' || isLocalOnlyPrivacyModeActive())) {
    throw new AiProviderError({
      provider: params.provider,
      code: 'local_only',
      retryable: false,
      message:
        params.lang === 'en'
          ? 'Blocked external cloud AI call because Local-Only privacy mode is enabled.'
          : 'הקריאה לספק הענן נחסמה כי מצב "מקומי בלבד (פרטי)" פעיל.',
    });
  }

  const apiKey = isOllama ? 'ollama-local' : params.apiKey.trim();
  if (!apiKey) {
    throw new AiProviderError({
      provider: params.provider,
      code: 'auth',
      status: 401,
      retryable: false,
      message:
        params.lang === 'en'
          ? 'No personal API key configured for the selected model.'
          : 'לא הוזן מפתח API אישי עבור המודל הנבחר.',
    });
  }

  const modelMeta = PROVIDER_MODELS[params.provider].find((m) => m.id === params.model);
  const allowVision = modelMeta ? modelMeta.supportsVision : true;
  const rawImages = (params.imageDataUrls || [])
    .map((url) => parseDataUrlImage(url))
    .filter((x): x is { mimeType: string; base64: string } => Boolean(x));

  // Vision guard: never silently drop an attached image while the prompt claims an image is attached
  if (rawImages.length > 0 && !allowVision) {
    throw new AiProviderError({
      provider: params.provider,
      code: 'vision_unsupported',
      retryable: true,
      message:
        params.lang === 'en'
          ? `Selected model (${params.model}) does not support vision images. Switch to a vision-capable model.`
          : `המודל הנבחר (${params.model}) אינו תומך בתמונות (ראייה). בחרו מודל תומך ראייה או הפעילו ניתוב חכם.`,
    });
  }

  const parsedImages = allowVision ? rawImages : [];
  const effectiveUserPrompt = isOllama
    ? params.userPrompt
    : redactPersonalIdentifiers(params.userPrompt);

  const controller = new AbortController();
  let abortedByUser = false;
  let timedOut = false;

  const onExternalAbort = () => {
    abortedByUser = true;
    controller.abort();
  };
  if (params.signal) {
    if (params.signal.aborted) {
      throw new AiProviderError({
        provider: params.provider,
        code: 'aborted',
        retryable: false,
        message: params.lang === 'en' ? 'Request cancelled.' : 'הבקשה בוטלה.',
      });
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const wantStream = typeof params.onStreamDelta === 'function';
  const effectiveTimeoutMs =
    params.inactivityTimeoutMs ??
    (wantStream ? (isOllama ? 60_000 : 35_000) : isOllama ? 90_000 : 55_000);

  let timer: ReturnType<typeof setTimeout> | null = null;
  const resetInactivityTimer = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, effectiveTimeoutMs);
  };
  resetInactivityTimer();

  const effectiveMaxTokens = computeEffectiveMaxTokens(params.model, params.maxTokens);

  try {
    if (params.provider === 'gemini') {
      const geminiParts: Array<Record<string, unknown>> = parsedImages.map((img) => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.base64,
        },
      }));
      geminiParts.push({ text: effectiveUserPrompt });

      const cleanModel = params.model.replace(/^models\//, '');
      const geminiUrl = wantStream
        ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;

      const resp = await fetch(geminiUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: params.systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: geminiParts,
            },
          ],
          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: effectiveMaxTokens,
            ...(params.expectJson ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });

      if (!resp.ok) {
        const rawBody = await resp.text();
        let errDetail = rawBody;
        try {
          const j = JSON.parse(rawBody) as { error?: { message?: string } };
          if (j?.error?.message) errDetail = j.error.message;
        } catch {
          // keep rawBody
        }
        throw new AiProviderError({
          provider: 'gemini',
          status: resp.status,
          code: classifyHttpErrorCode(resp.status, errDetail),
          message: formatDirectProviderError('gemini', resp.status, errDetail, params.lang),
        });
      }

      if (wantStream && params.onStreamDelta) {
        return await readSseResponseBody(
          resp,
          'gemini',
          params.onStreamDelta,
          resetInactivityTimer,
        );
      }

      const rawBody = await resp.text();
      const data = JSON.parse(rawBody) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          totalTokenCount?: number;
        };
      };
      if (params.onUsage && data.usageMetadata) {
        const promptTokens = data.usageMetadata.promptTokenCount || 0;
        const completionTokens = data.usageMetadata.candidatesTokenCount || 0;
        params.onUsage({
          promptTokens,
          completionTokens,
          totalTokens: data.usageMetadata.totalTokenCount || promptTokens + completionTokens,
          source: 'provider',
        });
      }
      return (data.candidates?.[0]?.content?.parts || [])
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join('');
    }

    if (params.provider === 'anthropic') {
      const contentBlocks: Array<Record<string, unknown>> = parsedImages.map((img) => ({
        type: 'image',
        source: {
          type: 'base64',
          media_type: img.mimeType,
          data: img.base64,
        },
      }));
      contentBlocks.push({ type: 'text', text: effectiveUserPrompt });

      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: params.model,
          max_tokens: effectiveMaxTokens,
          temperature: 0.25,
          stream: wantStream,
          system: params.systemPrompt,
          messages: [{ role: 'user', content: contentBlocks }],
        }),
      });

      if (!resp.ok) {
        const rawBody = await resp.text();
        let errDetail = rawBody;
        try {
          const j = JSON.parse(rawBody) as { error?: { message?: string } };
          if (j?.error?.message) errDetail = j.error.message;
        } catch {
          // keep rawBody
        }
        throw new AiProviderError({
          provider: 'anthropic',
          status: resp.status,
          code: classifyHttpErrorCode(resp.status, errDetail),
          message: formatDirectProviderError('anthropic', resp.status, errDetail, params.lang),
        });
      }

      if (wantStream && params.onStreamDelta) {
        return await readSseResponseBody(
          resp,
          'anthropic',
          params.onStreamDelta,
          resetInactivityTimer,
        );
      }

      const rawBody = await resp.text();
      const data = JSON.parse(rawBody) as {
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      if (
        params.onUsage &&
        data.usage &&
        (typeof data.usage.input_tokens === 'number' || typeof data.usage.output_tokens === 'number')
      ) {
        const promptTokens = data.usage.input_tokens || 0;
        const completionTokens = data.usage.output_tokens || 0;
        params.onUsage({
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          source: 'provider',
        });
      }
      return (data.content || [])
        .filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('\n');
    }

    // OpenAI-compatible path: Groq, OpenRouter, OpenAI, Ollama
    const endpoint = getOpenAiCompatibleEndpoint(params.provider, params.baseUrl);
    const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: effectiveUserPrompt }];
    for (const img of parsedImages) {
      userContent.push({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
      });
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (!isOllama) {
      headers.authorization = `Bearer ${apiKey}`;
    }
    if (params.provider === 'openrouter') {
      headers['HTTP-Referer'] =
        typeof window !== 'undefined' ? window.location.origin : 'https://ketav-li.app';
      headers['X-Title'] = 'Ketav-Li Notebook';
    }

    const isReasoningSeries = isReasoningModelId(params.model);
    const bodyPayload: Record<string, unknown> = {
      model: params.model,
      stream: wantStream,
      messages: [
        { role: isReasoningSeries && params.provider === 'openai' ? 'developer' : 'system', content: params.systemPrompt },
        {
          role: 'user',
          content: userContent.length === 1 ? effectiveUserPrompt : userContent,
        },
      ],
    };

    if (!isReasoningSeries) {
      bodyPayload.temperature = 0.25;
      bodyPayload.max_tokens = effectiveMaxTokens;
      if (params.expectJson && params.provider !== 'openrouter') {
        bodyPayload.response_format = { type: 'json_object' };
      }
    } else if (params.provider === 'openai') {
      bodyPayload.max_completion_tokens = effectiveMaxTokens;
      if (params.expectJson) {
        bodyPayload.response_format = { type: 'json_object' };
      }
    } else {
      bodyPayload.max_tokens = effectiveMaxTokens;
    }

    const resp = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(bodyPayload),
    });

    if (!resp.ok) {
      const rawBody = await resp.text();
      let errDetail = rawBody;
      try {
        const j = JSON.parse(rawBody) as { error?: { message?: string } };
        if (j?.error?.message) errDetail = j.error.message;
      } catch {
        // keep rawBody
      }
      throw new AiProviderError({
        provider: params.provider,
        status: resp.status,
        code: classifyHttpErrorCode(resp.status, errDetail),
        message: formatDirectProviderError(params.provider, resp.status, errDetail, params.lang),
      });
    }

    if (wantStream && params.onStreamDelta) {
      return await readSseResponseBody(
        resp,
        params.provider,
        params.onStreamDelta,
        resetInactivityTimer,
      );
    }

    const rawBody = await resp.text();
    const data = JSON.parse(rawBody) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    if (
      params.onUsage &&
      data.usage &&
      (typeof data.usage.prompt_tokens === 'number' ||
        typeof data.usage.completion_tokens === 'number')
    ) {
      const promptTokens = data.usage.prompt_tokens || 0;
      const completionTokens = data.usage.completion_tokens || 0;
      params.onUsage({
        promptTokens,
        completionTokens,
        totalTokens:
          typeof data.usage.total_tokens === 'number'
            ? data.usage.total_tokens
            : promptTokens + completionTokens,
        source: 'provider',
      });
    }
    return data.choices?.[0]?.message?.content || '';
  } catch (err) {
    if (err instanceof AiProviderError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      if (abortedByUser && !timedOut) {
        throw new AiProviderError({
          provider: params.provider,
          code: 'aborted',
          retryable: false,
          message: params.lang === 'en' ? 'Request cancelled.' : 'הבקשה בוטלה.',
        });
      }
      throw new AiProviderError({
        provider: params.provider,
        code: 'timeout',
        retryable: true,
        message:
          params.lang === 'en'
            ? 'Direct AI request timed out due to inactivity. Please try again.'
            : 'הבקשה הישירה למודל הופסקה עקב חוסר תגובה. נסו שוב.',
      });
    }
    throw new AiProviderError({
      provider: params.provider,
      code: 'network',
      retryable: true,
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (params.signal) {
      params.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export interface DirectInkChatParams {
  provider: RuntimeProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
  routedReason?: 'fast' | 'deep' | 'vision' | 'active';
  lang: 'he' | 'en';
  message: string;
  actionType: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';
  aiScope: 'page' | 'notebook' | 'materials';
  courseTitle: string;
  lectureTitle: string;
  pageNotes: string;
  slideSummary?: string;
  transcriptSnippet?: string;
  authorizedSources: Array<{
    id: string;
    kind: AgentSourceKind;
    title: string;
    locationLabel: string;
    content: string;
  }>;
  chatHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  lassoImageBase64?: string;
  pageHandwritingImageBase64?: string;
  attachmentImageBase64?: string;
  attachmentText?: string;
  studyMasterySummary?: string;
  handwritingDnaContext?: string;
  handwritingDnaSpecimenImage?: string;
  fallbackChain?: ResolvedDirectCredentials[];
  onStreamPreview?: (previewText: string) => void;
  signal?: AbortSignal;
  routingMode?: 'local-first' | 'local-only' | 'cloud-only';
}

export interface DirectInkChatResponse {
  headline: string;
  formula: string;
  explanation: string;
  keyTakeaway: string;
  recognizedHandwriting?: string;
  missingSourceNotice?: string;
  citations: AgentCitation[];
  followUpPrompts: string[];
  suggestSimulation: boolean;
  insertSuggestion?: AgentInsertSuggestion;
  engineLabel: string;
  tokenUsage?: ProviderTokenUsage;
}

function buildDirectSystemPrompt(lang: 'he' | 'en'): string {
  const isEn = lang === 'en';
  return isEn
    ? `You are "Ink" — an elite university STEM & humanities personal tutor embedded inside Ketav-Li, a student's handwriting notebook.
You are answering directly via the student's personal AI account. Be genuinely brilliant, crystal-clear, structured, and mathematically exact.

CORE RULES:
1. Ground answers in the student's notebook notes, circled visual crops, and authorized course sources FIRST, citing them with exact sourceId, sourceTitle, locationLabel, and excerpt.
2. NEVER give shallow refusals when the page is brief: if an explanation or general theorem isn't written on the page yet, solve the problem completely step-by-step using domain knowledge AND optionally note in "missingSourceNotice" what came from general academic knowledge vs. their notebook.
3. For math/physics/chemistry/CS questions: verify algebra, check units, show clear numbered steps, and put the key equation in "formula" using clean Unicode math (e.g. n₁ sin θᵢ = n₂ sin θₜ, F = ma, ∫ f(x) dx) with NO raw LaTeX dollar signs or markdown asterisks.
4. HANDWRITING DNA & SPATIAL AWARENESS: If a handwritten ink image or circled lasso crop is provided, ALWAYS use the "Student Handwriting DNA & Spatial Ink Map" context AND (if attached as the final image) the student's Personal Handwriting DNA Reference Sheet to match their personal letterforms, avoid repeating past misreadings, and separate their handwritten pen strokes from printed PDF slides or typed text. Put the exact clean transcription of what the student wrote by hand into "recognizedHandwriting" (or empty string if no handwriting image was read).
5. Always populate "insertSuggestion" with crisp notebook-ready text (2–5 clean lines, no markdown **) that renders naturally in the student's handwriting. If actionType is "visualize" or a schematic genuinely clarifies the concept, include a clean "diagram" object: { "title": "...", "aspectRatio": "wide", "shapes": [{ "kind": "axes"|"line"|"arrow"|"curve"|"rect"|"circle"|"ellipse"|"polygon"|"dashed", "x1":0..100, "y1":0..100, "x2":0..100, "y2":0..100, "tone":"ink"|"accent"|"secondary" }], "labels": [{ "text":"...", "x":0..100, "y":0..100 }] }.
6. Return ONLY a valid JSON object matching this exact schema (no markdown code fence outside JSON):
{
  "headline": "Short sharp title",
  "formula": "Key Unicode equation or empty string",
  "explanation": "Clear step-by-step explanation (3-8 sentences, concrete, exam-ready)",
  "keyTakeaway": "1-sentence high-yield exam takeaway",
  "recognizedHandwriting": "Exact transcription of student's handwritten ink if visible, else empty string",
  "missingSourceNotice": "Empty string unless a specific detail wasn't in their notes",
  "citations": [{ "sourceId": "...", "sourceTitle": "...", "locationLabel": "...", "excerpt": "..." }],
  "followUpPrompts": ["Smart follow-up 1", "Smart follow-up 2"],
  "suggestSimulation": false,
  "insertSuggestion": {
    "title": "Short notebook heading",
    "text": "Clean handwritten-ready summary lines without **",
    "formula": "Key equation or empty string",
    "diagram": null
  }
}`
    : `אתה "Ink" — מורה אקדמי אישי מבריק וחד במיוחד המוטמע בתוך "כתב-לי", מחברת בכתב יד אישי לסטודנטים.
התשובה שלך רצה ישירות דרך חשבון ה-AI האישי של הסטודנט. היה חכם באמת, מדויק מתמטית, מובנה, ברור, ומועיל למבחן.

כללי ליבה:
1. התבסס קודם כל על הערות הדף, התמונה שהוקפה בלאסו או תמונת כתב היד בדף (אם צורפו), והמקורות המאושרים בקורס — וצטט אותם ב-citations עם sourceId, sourceTitle, locationLabel ו-excerpt.
2. לעולם אל תסרב לענות בצורה שטחית רק כי הדף קצר: אם המושג או הפתרון אינם כתובים עדיין בדף, פתור והסבר מלא ושלב-אחר-שלב מידע אקדמי מדויק, ורק ציין בקצרה ב-missingSourceNotice מה הושלם מידע כללי.
3. במתמטיקה, פיזיקה, כימיה ומדעי המחשב: בדוק אלגברה ויחידות מידה, כתוב שלבים ברורים, ושם את הנוסחה המרכזית ב-"formula" ביוניקוד נקי (למשל n₁ sin θᵢ = n₂ sin θₜ, E = mc²) ללא סימני $ של LaTeX וללא כוכביות Markdown (**).
4. טביעת כתב היד (Handwriting DNA) ומיקום הדיו בדף: אם צורפה תמונת כתב יד או לאסו — היעזר תמיד בבלוק "Student Handwriting DNA & Spatial Ink Map" ובדף הייחוס הוויזואלי של אותיות הסטודנט (אם צורף כתמונה האחרונה) כדי לזהות במדויק את צורת האותיות והספרות האישית שלו, לא לחזור על בלבולי עבר, ולהבדיל בבירור בין כתב היד של הסטודנט לבין טקסט מודפס או שקף PDF. כתוב את התמלול המדויק של מה שהסטודנט כתב ביד בתוך "recognizedHandwriting" (או מחרוזת ריקה אם לא נקרא כתב יד).
5. מלא תמיד את "insertSuggestion" בטקסט נקי ומוכן להכנסה ישירה למחברת בכתב היד (2–5 שורות קצרות ללא **). אם actionType הוא "visualize" או שתרשים עוזר להבנה, כלול גם diagram תקין עם title, aspectRatio ("wide"|"square"), מערך shapes (kind: "axes"|"line"|"arrow"|"curve"|"rect"|"circle"|"ellipse"|"polygon"|"dashed", קואורדינטות 0..100) ומערך labels ({ text, x, y }).
6. החזר אך ורק אובייקט JSON תקני (ללא טקסט עוטף וללא גדרות קוד) במבנה הבא:
{
  "headline": "כותרת חדה וקצרה בעברית",
  "formula": "נוסחה מרכזית ביוניקוד נקי או מחרוזת ריקה",
  "explanation": "הסבר עמוק, ברור ומובנה בעברית (3-8 משפטים או שלבים ממוספרים)",
  "keyTakeaway": "תובנת מבחן חדה במשפט אחד",
  "recognizedHandwriting": "תמלול מדויק של כתב היד של הסטודנט אם נקרא מהתמונה, אחרת מחרוזת ריקה",
  "missingSourceNotice": "מחרוזת ריקה אלא אם חלק הושלם מחוץ למקורות המחברת",
  "citations": [{ "sourceId": "...", "sourceTitle": "...", "locationLabel": "...", "excerpt": "..." }],
  "followUpPrompts": ["שאלת המשך חכמה 1", "שאלת המשך חכמה 2"],
  "suggestSimulation": false,
  "insertSuggestion": {
    "title": "כותרת לבלוק במחברת",
    "text": "טקסט נקי ב-2 עד 5 שורות ללא כוכביות Markdown",
    "formula": "נוסחה או מחרוזת ריקה",
    "diagram": null
  }
}`;
}

function buildDirectUserTextPayload(params: DirectInkChatParams): string {
  const sourcesText =
    params.authorizedSources.length > 0
      ? params.authorizedSources
          .slice(0, 8)
          .map(
            (s) =>
              `[${s.id}] (${s.kind}) ${s.title} — ${s.locationLabel}:\n${s.content.slice(0, 1400)}`,
          )
          .join('\n\n')
      : 'None';

  const historyText =
    params.chatHistory && params.chatHistory.length > 0
      ? params.chatHistory
          .slice(-10)
          .map((h) => `${h.role === 'user' ? 'Student' : 'Ink'}: ${h.text.slice(0, 600)}`)
          .join('\n')
      : '';

  const parts = [
    `Course: ${params.courseTitle}`,
    `Lecture / Page: ${params.lectureTitle}`,
    `Scope: ${params.aiScope} | Action: ${params.actionType}`,
    params.studyMasterySummary ? `Student Profile & Mastery:\n${params.studyMasterySummary}` : '',
    params.handwritingDnaContext
      ? `Student Handwriting DNA & Spatial Ink Map:\n${params.handwritingDnaContext}`
      : '',
    params.pageNotes ? `Current Page Notes:\n${params.pageNotes.slice(0, 3500)}` : '',
    params.slideSummary ? `Slide Summary:\n${params.slideSummary.slice(0, 1400)}` : '',
    params.transcriptSnippet ? `Transcript Snippet:\n${params.transcriptSnippet.slice(0, 1200)}` : '',
    params.attachmentText ? `Attached Text File:\n${params.attachmentText.slice(0, 3500)}` : '',
    `Authorized Sources:\n${sourcesText}`,
    historyText ? `Recent Conversation:\n${historyText}` : '',
    `Student Request:\n${params.message}`,
  ];

  return parts.filter(Boolean).join('\n\n');
}

function sanitizeDiagram(raw: unknown): HandDrawnDiagramSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const rawShapes = Array.isArray(obj.shapes) ? obj.shapes : [];
  if (rawShapes.length === 0) return undefined;
  const allowedKinds = new Set([
    'line',
    'arrow',
    'dashed',
    'rect',
    'circle',
    'ellipse',
    'curve',
    'polygon',
    'axes',
  ]);
  const shapes: DiagramShapePrimitive[] = rawShapes
    .filter(
      (s): s is Record<string, unknown> =>
        Boolean(
          s &&
            typeof s === 'object' &&
            typeof (s as Record<string, unknown>).kind === 'string' &&
            allowedKinds.has(String((s as Record<string, unknown>).kind)),
        ),
    )
    .slice(0, 24)
    .map((s) => s as unknown as DiagramShapePrimitive);
  if (shapes.length === 0) return undefined;

  const rawLabels = Array.isArray(obj.labels) ? obj.labels : [];
  const labels: DiagramLabel[] = rawLabels
    .filter(
      (l): l is Record<string, unknown> =>
        Boolean(
          l &&
            typeof l === 'object' &&
            typeof (l as Record<string, unknown>).text === 'string' &&
            typeof (l as Record<string, unknown>).x === 'number' &&
            typeof (l as Record<string, unknown>).y === 'number',
        ),
    )
    .slice(0, 14)
    .map((l) => ({
      text: String(l.text),
      x: Number(l.x),
      y: Number(l.y),
      align:
        l.align === 'left' || l.align === 'center' || l.align === 'right' ? l.align : undefined,
      tone:
        l.tone === 'ink' || l.tone === 'accent' || l.tone === 'secondary' || l.tone === 'muted'
          ? l.tone
          : undefined,
    }));

  return {
    title: typeof obj.title === 'string' ? obj.title : '',
    caption: typeof obj.caption === 'string' ? obj.caption : undefined,
    aspectRatio:
      obj.aspectRatio === 'wide' || obj.aspectRatio === 'square' || obj.aspectRatio === 'tall'
        ? obj.aspectRatio
        : 'wide',
    shapes,
    labels,
  };
}

export function parseStrictBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
  }
  return null;
}

export function parseProviderJsonResponse(
  rawText: string,
  fallbackTitle: string,
  engineLabel: string,
  lang: 'he' | 'en',
  authorizedSourceIds?: Set<string>,
): DirectInkChatResponse {
  const sanitizedRaw = (rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();
  const parsed = extractJsonObject(sanitizedRaw);
  if (!parsed) {
    const cleanFallback = sanitizedRaw.replace(/\*\*/g, '').trim();
    const looksLikeTruncatedJson = /^(?:```(?:json)?\s*)?\{/.test(cleanFallback);
    return {
      headline: fallbackTitle,
      formula: '',
      explanation:
        !cleanFallback || looksLikeTruncatedJson
          ? lang === 'en'
            ? 'Could not parse the model response. Try asking again.'
            : 'לא התקבלה תשובה ברורה מהמודל. נסו שוב.'
          : cleanFallback,
      keyTakeaway: '',
      citations: [],
      followUpPrompts: [],
      suggestSimulation: false,
      insertSuggestion:
        cleanFallback && !looksLikeTruncatedJson
          ? {
              title: fallbackTitle,
              text: cleanFallback.slice(0, 600),
            }
          : undefined,
      engineLabel,
    };
  }

  const headline =
    typeof parsed.headline === 'string' && parsed.headline.trim()
      ? parsed.headline.trim()
      : fallbackTitle;
  const formula = typeof parsed.formula === 'string' ? parsed.formula.trim() : '';
  const explanation =
    typeof parsed.explanation === 'string' && parsed.explanation.trim()
      ? parsed.explanation.trim()
      : '';
  const keyTakeaway = typeof parsed.keyTakeaway === 'string' ? parsed.keyTakeaway.trim() : '';
  const recognizedHandwriting =
    typeof parsed.recognizedHandwriting === 'string' && parsed.recognizedHandwriting.trim()
      ? parsed.recognizedHandwriting.replace(/\s+/g, ' ').trim()
      : undefined;
  const missingSourceNotice =
    typeof parsed.missingSourceNotice === 'string' && parsed.missingSourceNotice.trim()
      ? parsed.missingSourceNotice.trim()
      : undefined;

  const citations: AgentCitation[] = Array.isArray(parsed.citations)
    ? parsed.citations
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          sourceId: typeof c.sourceId === 'string' ? c.sourceId : 'note',
          sourceTitle: typeof c.sourceTitle === 'string' ? c.sourceTitle : fallbackTitle,
          locationLabel: typeof c.locationLabel === 'string' ? c.locationLabel : '',
          excerpt: typeof c.excerpt === 'string' ? c.excerpt : '',
        }))
        .filter((c) => {
          if (!c.sourceTitle && !c.excerpt) return false;
          if (authorizedSourceIds && !authorizedSourceIds.has(c.sourceId)) return false;
          return true;
        })
        .slice(0, 5)
    : [];

  const followUpPrompts: string[] = Array.isArray(parsed.followUpPrompts)
    ? parsed.followUpPrompts
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .slice(0, 3)
    : [];

  const rawInsert =
    parsed.insertSuggestion && typeof parsed.insertSuggestion === 'object'
      ? (parsed.insertSuggestion as Record<string, unknown>)
      : null;

  const insertSuggestion: AgentInsertSuggestion | undefined = rawInsert
    ? {
        title:
          typeof rawInsert.title === 'string' && rawInsert.title.trim()
            ? rawInsert.title.trim()
            : headline,
        text:
          typeof rawInsert.text === 'string' && rawInsert.text.trim()
            ? rawInsert.text.replace(/\*\*/g, '').trim()
            : explanation.replace(/\*\*/g, '').slice(0, 600),
        formula:
          typeof rawInsert.formula === 'string' && rawInsert.formula.trim()
            ? rawInsert.formula.trim()
            : formula || undefined,
        diagram: sanitizeDiagram(rawInsert.diagram),
      }
    : explanation
      ? {
          title: headline,
          text: explanation.replace(/\*\*/g, '').slice(0, 600),
          formula: formula || undefined,
        }
      : undefined;

  return {
    headline,
    formula,
    explanation,
    keyTakeaway,
    recognizedHandwriting,
    missingSourceNotice,
    citations,
    followUpPrompts,
    suggestSimulation: Boolean(parsed.suggestSimulation),
    insertSuggestion,
    engineLabel,
  };
}

/**
 * Sends Ink chat directly from the user's browser to Groq / OpenRouter / Anthropic / OpenAI.
 * ZERO traffic passes through Ketav-Li's Express server.
 */
export async function runDirectProviderInkChat(
  params: DirectInkChatParams,
): Promise<DirectInkChatResponse> {
  const primaryImages = [
    params.lassoImageBase64,
    params.pageHandwritingImageBase64,
    params.attachmentImageBase64,
  ].filter((x): x is string => Boolean(x));

  // Attach the student's Visual Handwriting DNA Specimen Sheet as the final reference image
  // whenever we are inspecting handwritten ink or a circled lasso region.
  const images =
    primaryImages.length > 0 && params.handwritingDnaSpecimenImage
      ? [...primaryImages, params.handwritingDnaSpecimenImage]
      : primaryImages;

  const primaryHop: ResolvedDirectCredentials = {
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    baseUrl: params.baseUrl,
    displayName:
      params.provider === 'firebase-hybrid'
        ? 'Firebase Hybrid AI'
        : PROVIDER_MODELS[params.provider].find((m) => m.id === params.model)?.label || params.model,
    routedReason: params.routedReason || 'active',
  };

  const hopList: ResolvedDirectCredentials[] = [primaryHop];
  if (Array.isArray(params.fallbackChain)) {
    for (const alt of params.fallbackChain) {
      if (alt.provider === primaryHop.provider && alt.model === primaryHop.model) continue;
      hopList.push(alt);
    }
  }

  const systemPrompt = buildDirectSystemPrompt(params.lang);
  const userPrompt = buildDirectUserTextPayload(params);

  let lastErr: unknown = null;
  for (let hopIdx = 0; hopIdx < hopList.length; hopIdx++) {
    const hop = hopList[hopIdx];
    const isAutoHopFallback = hopIdx > 0;
    const modelMeta =
      hop.provider === 'firebase-hybrid'
        ? undefined
        : PROVIDER_MODELS[hop.provider].find((m) => m.id === hop.model);
    const displayName =
      hop.provider === 'firebase-hybrid' ? 'Firebase Hybrid AI' : modelMeta?.label || hop.model;
    const routeSuffix = isAutoHopFallback
      ? params.lang === 'en'
        ? ' · Auto-Hop'
        : ' · דילוג אוטומטי'
      : hop.routedReason === 'deep'
        ? params.lang === 'en'
          ? ' · Deep Route'
          : ' · ניתוב עמוק'
        : hop.routedReason === 'fast'
          ? params.lang === 'en'
            ? ' · Fast Route'
            : ' · ניתוב מהיר'
          : hop.routedReason === 'vision'
            ? ' · Vision'
            : '';
    let engineLabel =
      hop.provider === 'firebase-hybrid'
        ? formatHybridSourceBadge(undefined, params.lang)
        : hop.provider === 'ollama'
          ? `${displayName} · Ollama${routeSuffix}`
          : params.lang === 'en'
            ? `${displayName} · Direct${routeSuffix}`
            : `${displayName} · ישיר${routeSuffix}`;

    let lastEmittedPreview = '';
    let capturedUsage: ProviderTokenUsage | undefined;
    try {
      const textOut = await callDirectProviderRaw({
        provider: hop.provider,
        apiKey: hop.apiKey,
        model: hop.model,
        baseUrl: hop.baseUrl,
        systemPrompt,
        userPrompt,
        imageDataUrls: images,
        maxTokens: 1800,
        expectJson: true,
        signal: params.signal,
        routingMode: params.routingMode,
        onUsage: (u) => {
          capturedUsage = u;
        },
        onHybridSource: (source, latencyMs) => {
          engineLabel = `${formatHybridSourceBadge(source, params.lang)} · ${latencyMs}ms`;
        },
        onStreamDelta: params.onStreamPreview
          ? (_delta, accumulated) => {
              const preview = extractLivePreviewFromJsonStream(accumulated);
              if (preview && preview !== lastEmittedPreview) {
                lastEmittedPreview = preview;
                params.onStreamPreview?.(preview);
              }
            }
          : undefined,
        lang: params.lang,
      });

      const cleanedOut = (textOut || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<think>[\s\S]*$/gi, '')
        .trim();
      const looksLikeBrokenJson =
        /^(?:```(?:json)?\s*)?\{/.test(cleanedOut) && !extractJsonObject(cleanedOut);
      if (!cleanedOut || looksLikeBrokenJson) {
        throw new AiProviderError({
          provider: hop.provider,
          code: 'parse_error',
          retryable: true,
          message:
            params.lang === 'en'
              ? 'Empty or truncated model response.'
              : 'התקבלה תשובה ריקה או קטועה מהמודל.',
        });
      }

      const authorizedSourceIds =
        Array.isArray(params.authorizedSources) && params.authorizedSources.length > 0
          ? new Set(params.authorizedSources.map((s) => s.id))
          : undefined;
      const parsedResp = parseProviderJsonResponse(
        textOut,
        params.lectureTitle,
        engineLabel,
        params.lang,
        authorizedSourceIds,
      );
      const estPrompt = Math.ceil((systemPrompt.length + userPrompt.length) / 3.5);
      const estCompletion = Math.ceil(textOut.length / 3.5);
      parsedResp.tokenUsage = capturedUsage ?? {
        promptTokens: estPrompt,
        completionTokens: estCompletion,
        totalTokens: estPrompt + estCompletion,
        source: 'estimated',
      };
      return parsedResp;
    } catch (err) {
      lastErr = err;
      // Never failover if user explicitly cancelled or privacy mode blocked cloud calls
      if (err instanceof AiProviderError && (err.code === 'aborted' || err.code === 'local_only')) {
        throw err;
      }
      // If another model exists in the hop chain, seamlessly hop to it!
      if (hopIdx < hopList.length - 1) {
        continue;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('All routed AI models failed');
}

/**
 * Direct BYOK Study Pack generator (Flashcards + Quick Check).
 */
export async function runDirectStudyPack(params: {
  creds: { provider: RuntimeProviderId; apiKey: string; model: string; displayName: string };
  courseTitle: string;
  topicTitle: string;
  scopeLabel: string;
  contentText: string;
  weakConcepts: string[];
  lang: 'he' | 'en';
}): Promise<StudyPack & { engineLabel: string }> {
  const isEn = params.lang === 'en';
  const systemPrompt = isEn
    ? `You generate high-yield university active-recall study packs. Return ONLY valid JSON:
{
  "flashcards": [{ "id": "fc-1", "front": "Sharp question", "back": "Concise exact answer", "conceptTag": "Concept", "formula": "Optional Unicode formula" }],
  "quickCheck": { "question": "Exam MCQ question", "options": ["A", "B", "C", "D"], "correctIndex": 0, "explanation": "Why it is right", "conceptTag": "Concept" }
}
Create 4–5 flashcards and 1 quickCheck.`
    : `אתה מפיק חבילת שליפה פעילה (Active Recall) לסטודנטים. החזר אך ורק JSON תקני בעברית:
{
  "flashcards": [{ "id": "fc-1", "front": "שאלה ממוקדת", "back": "תשובה תמציתית ומדויקת", "conceptTag": "שם המושג", "formula": "נוסחה אופציונלית ביוניקוד" }],
  "quickCheck": { "question": "שאלת מבחן אמריקאית", "options": ["א", "ב", "ג", "ד"], "correctIndex": 0, "explanation": "הסבר קצר לתשובה הנכונה", "conceptTag": "שם המושג" }
}
צור 4–5 כרטיסיות ושאלת quickCheck אחת.`;

  const raw = await callDirectProviderRaw({
    provider: params.creds.provider,
    apiKey: params.creds.apiKey,
    model: params.creds.model,
    systemPrompt,
    userPrompt: `Course: ${params.courseTitle}\nTopic: ${params.topicTitle}\nWeak concepts: ${params.weakConcepts.join(', ') || 'None'}\nContent:\n${params.contentText.slice(0, 6000)}`,
    maxTokens: 1400,
    expectJson: true,
    lang: params.lang,
  });

  const parsed = extractJsonObject(raw) || {};
  const rawCards = Array.isArray(parsed.flashcards) ? parsed.flashcards : [];
  const flashcards: StudyPack['flashcards'] = rawCards
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c, idx) => ({
      id: typeof c.id === 'string' && c.id ? c.id : `fc-dir-${idx + 1}`,
      front: String(c.front || '').trim(),
      back: String(c.back || '').trim(),
      conceptTag: String(c.conceptTag || params.topicTitle).trim(),
      formula: typeof c.formula === 'string' && c.formula.trim() ? c.formula.trim() : undefined,
    }))
    .filter((c) => c.front && c.back)
    .slice(0, 6);

  const rawQc =
    parsed.quickCheck && typeof parsed.quickCheck === 'object'
      ? (parsed.quickCheck as Record<string, unknown>)
      : null;
  const quickCheck: StudyPack['quickCheck'] =
    rawQc && typeof rawQc.question === 'string' && Array.isArray(rawQc.options) && rawQc.options.length >= 2
      ? {
          question: rawQc.question,
          options: rawQc.options.map((o) => String(o)).slice(0, 4),
          correctIndex: Math.max(
            0,
            Math.min(rawQc.options.length - 1, Number(rawQc.correctIndex) || 0),
          ),
          explanation: String(rawQc.explanation || ''),
          conceptTag: String(rawQc.conceptTag || params.topicTitle),
        }
      : null;

  return {
    flashcards,
    quickCheck,
    generatedAt: Date.now(),
    scopeLabel: params.scopeLabel,
    engineLabel: `${params.creds.displayName} · ${isEn ? 'Direct' : 'ישיר'}`,
  };
}

/**
 * Direct BYOK Practice Question Generator.
 */
export async function runDirectPracticeGenerate(params: {
  creds: { provider: RuntimeProviderId; apiKey: string; model: string; displayName: string };
  courseTitle: string;
  topic: string;
  previousQuestion?: string;
  pageNotes: string;
  difficulty: PracticeDifficulty;
  weakConcepts: string[];
  targetWeakConcept?: string;
  lang: 'he' | 'en';
}): Promise<{
  conceptTag: string;
  difficulty: PracticeDifficulty;
  questionText: string;
  givenText: string;
  expectedSteps: string[];
  finalAnswer: string;
  hint: string;
  hintSteps: string[];
}> {
  const isEn = params.lang === 'en';
  const systemPrompt = isEn
    ? `You are a university STEM & humanities professor creating one realistic exam practice problem grounded in the student's course notes. Return ONLY valid JSON:
{
  "conceptTag": "Short concept name",
  "difficulty": "foundation"|"application"|"exam",
  "questionText": "Clear problem statement",
  "givenText": "Given data/values",
  "expectedSteps": ["Step 1", "Step 2", "Step 3"],
  "finalAnswer": "Exact final answer with units",
  "hint": "Helpful first hint",
  "hintSteps": ["Gentle nudge", "Formula/method to apply", "Near-complete setup"]
}`
    : `אתה מרצה אוניברסיטאי שיוצר שאלת תרגול מציאותית אחת למבחן על בסיס מחברת הסטודנט. החזר אך ורק JSON תקני בעברית:
{
  "conceptTag": "שם מושג קצר",
  "difficulty": "foundation"|"application"|"exam",
  "questionText": "ניסוח ברור של השאלה",
  "givenText": "נתונים עיקריים",
  "expectedSteps": ["שלב 1", "שלב 2", "שלב 3"],
  "finalAnswer": "תשובה סופית מדויקת כולל יחידות",
  "hint": "רמז ראשון מועיל",
  "hintSteps": ["כיוון ראשוני", "נוסחה או שיטה לשימוש", "הצבה כמעט מלאה"]
}`;

  const raw = await callDirectProviderRaw({
    provider: params.creds.provider,
    apiKey: params.creds.apiKey,
    model: params.creds.model,
    systemPrompt,
    userPrompt: `Course: ${params.courseTitle}\nTopic: ${params.topic}\nDifficulty: ${params.difficulty}\nTarget weak concept: ${params.targetWeakConcept || 'None'}\nWeak concepts: ${params.weakConcepts.join(', ') || 'None'}\nAvoid repeating: ${params.previousQuestion || 'None'}\nNotes:\n${params.pageNotes.slice(0, 5000)}`,
    maxTokens: 1200,
    expectJson: true,
    lang: params.lang,
  });

  const parsed = extractJsonObject(raw) || {};
  return {
    conceptTag: String(parsed.conceptTag || params.targetWeakConcept || params.topic),
    difficulty:
      parsed.difficulty === 'foundation' ||
      parsed.difficulty === 'application' ||
      parsed.difficulty === 'exam'
        ? parsed.difficulty
        : params.difficulty,
    questionText:
      String(parsed.questionText || '').trim() ||
      (isEn
        ? `Solve a core problem on ${params.topic} based on your notes.`
        : `פתרו תרגיל מרכזי בנושא ${params.topic} על בסיס הערות המחברת.`),
    givenText: String(parsed.givenText || '').trim(),
    expectedSteps: Array.isArray(parsed.expectedSteps)
      ? parsed.expectedSteps.map((s) => String(s)).slice(0, 6)
      : [],
    finalAnswer: String(parsed.finalAnswer || '').trim(),
    hint: String(parsed.hint || '').trim(),
    hintSteps: Array.isArray(parsed.hintSteps)
      ? parsed.hintSteps.map((s) => String(s)).slice(0, 3)
      : [],
  };
}

/**
 * Direct BYOK Practice Solution Checker (supports text + handwritten canvas Vision).
 */
export async function runDirectPracticeCheck(params: {
  creds: {
    provider: RuntimeProviderId;
    apiKey: string;
    model: string;
    baseUrl?: string;
    displayName: string;
  };
  questionText: string;
  givenText: string;
  topic: string;
  expectedAnswer: string;
  expectedSteps?: string[];
  studentWorkText?: string;
  canvasImageBase64?: string;
  handwritingDnaContext?: string;
  handwritingDnaSpecimenImage?: string;
  followUpQuestion?: string;
  hintLevelUsed?: number;
  lang: 'he' | 'en';
}): Promise<{
  isCorrect: boolean;
  headline: string;
  feedback: string;
  highlightedResult: string;
  errorType?: PracticeErrorType;
  weakConcept: string;
  stepByStepCorrection?: string;
  transcribedStudentWork?: string;
}> {
  const isEn = params.lang === 'en';
  const systemPrompt = isEn
    ? `You are a careful, encouraging university grader. Evaluate the student's work (and handwritten image if attached) against the expected answer. If a Personal Handwriting DNA Reference Sheet is attached as the second image or DNA notes are supplied, use them to read the student's exact letterforms/digits accurately without confusion. Return ONLY valid JSON:
{
  "isCorrect": true|false,
  "headline": "Short verdict",
  "feedback": "Constructive step-by-step evaluation",
  "highlightedResult": "Correct final result",
  "errorType": "algebra"|"concept"|"units"|"sign"|"incomplete"|"none",
  "weakConcept": "Concept tag",
  "stepByStepCorrection": "Clean corrected derivation if wrong or empty string",
  "transcribedStudentWork": "Brief plain text transcription of student handwriting if image provided"
}`
    : `אתה בודק תרגילים אוניברסיטאי מדויק ומעודד. בדוק את פתרון הסטודנט (כולל תמונת כתב היד אם צורפה) מול הפתרון הצפוי. אם מצורפים נתוני טביעת כתב היד (DNA) או דף ייחוס ויזואלי כתמונה שנייה — היעזר בהם כדי לפענח את האותיות והספרות של הסטודנט ללא בלבול. החזר אך ורק JSON תקני בעברית:
{
  "isCorrect": true|false,
  "headline": "כותרת קצרה לתוצאה",
  "feedback": "משוב מדויק ומעודד שלב אחר שלב",
  "highlightedResult": "התוצאה הסופית הנכונה",
  "errorType": "algebra"|"concept"|"units"|"sign"|"incomplete"|"none",
  "weakConcept": "שם המושג לחיזוק",
  "stepByStepCorrection": "פתרון מתוקן ומסודר אם יש טעות, או מחרוזת ריקה",
  "transcribedStudentWork": "תמלול קצר של מה שהסטודנט כתב בכתב יד אם צורפה תמונה"
}`;

  const practiceImages = [
    params.canvasImageBase64,
    params.canvasImageBase64 ? params.handwritingDnaSpecimenImage : undefined,
  ].filter((x): x is string => Boolean(x));

  const raw = await callDirectProviderRaw({
    provider: params.creds.provider,
    apiKey: params.creds.apiKey,
    model: params.creds.model,
    baseUrl: params.creds.baseUrl,
    systemPrompt,
    userPrompt: [
      `Topic: ${params.topic}`,
      `Question: ${params.questionText}`,
      `Given: ${params.givenText}`,
      `Expected Answer: ${params.expectedAnswer}`,
      `Expected Steps: ${(params.expectedSteps || []).join(' | ')}`,
      params.handwritingDnaContext ? `Student Handwriting DNA:\n${params.handwritingDnaContext}` : '',
      `Student Typed Work: ${params.studentWorkText || '(See attached handwritten image)'}`,
      `Follow-up Question: ${params.followUpQuestion || 'None'}`,
      `Hints Used: ${params.hintLevelUsed || 0}`,
    ]
      .filter(Boolean)
      .join('\n'),
    imageDataUrls: practiceImages.length > 0 ? practiceImages : undefined,
    maxTokens: 1200,
    expectJson: true,
    lang: params.lang,
  });

  const parsed = extractJsonObject(raw);
  const strictIsCorrect = parsed ? parseStrictBoolean(parsed.isCorrect) : null;
  if (!parsed || strictIsCorrect === null) {
    throw new Error(
      isEn
        ? 'The model returned an incomplete or invalid grading response. Please retry.'
        : 'המודל החזיר תשובת בדיקה קטועה או לא תקינה. נסו שוב.',
    );
  }

  const validErrs = new Set(['algebra', 'concept', 'units', 'sign', 'incomplete']);
  return {
    isCorrect: strictIsCorrect,
    headline:
      String(parsed.headline || '').trim() ||
      (isEn ? 'Solution review complete' : 'בדיקת הפתרון הושלמה'),
    feedback: String(parsed.feedback || '').trim(),
    highlightedResult: String(parsed.highlightedResult || params.expectedAnswer),
    errorType:
      typeof parsed.errorType === 'string' && validErrs.has(parsed.errorType)
        ? (parsed.errorType as PracticeErrorType)
        : undefined,
    weakConcept: String(parsed.weakConcept || params.topic),
    stepByStepCorrection:
      typeof parsed.stepByStepCorrection === 'string' && parsed.stepByStepCorrection.trim()
        ? parsed.stepByStepCorrection.trim()
        : undefined,
    transcribedStudentWork:
      typeof parsed.transcribedStudentWork === 'string' && parsed.transcribedStudentWork.trim()
        ? parsed.transcribedStudentWork.trim()
        : undefined,
  };
}

/**
 * Direct BYOK Handwriting Vision OCR grounded in the student's Personal Handwriting DNA.
 */
export async function runDirectReadInk(params: {
  creds: {
    provider: RuntimeProviderId;
    apiKey: string;
    model: string;
    baseUrl?: string;
    displayName: string;
  };
  canvasImageBase64: string;
  courseTitle: string;
  pageTitle: string;
  handwritingDnaContext?: string;
  handwritingDnaSpecimenImage?: string;
  lang: 'he' | 'en';
}): Promise<{
  transcribedText: string;
  headline: string;
  formula: string;
  explanation: string;
}> {
  const isEn = params.lang === 'en';
  const systemPrompt = isEn
    ? `Transcribe handwritten notes/math from Image 1 accurately. If Image 2 is attached, it is THIS student's Personal Handwriting DNA Reference Sheet showing how they write individual letters, digits, and words — use it plus the DNA hints to disambiguate unclear strokes and avoid past misreadings. Return ONLY valid JSON:
{ "transcribedText": "Exact text/math written", "headline": "Short title", "formula": "Detected equation or empty", "explanation": "Brief 1-2 sentence explanation" }`
    : `תמלל במדויק את כתב היד והנוסחאות מתמונה 1 (בעברית/אנגלית/מתמטיקה). אם צורפה תמונה 2, זוהי טבלת הייחוס האישית לטביעת כתב היד (DNA) של הסטודנט — היעזר בה ובתיקוני העבר כדי לפענח אותיות דומות במדויק בלי להתבלבל. החזר אך ורק JSON תקני:
{ "transcribedText": "הטקסט המדויק שנכתב", "headline": "כותרת קצרה", "formula": "נוסחה שזוהתה או ריק", "explanation": "הסבר קצר ב-1-2 משפטים" }`;

  const ocrImages = [params.canvasImageBase64, params.handwritingDnaSpecimenImage].filter(
    (x): x is string => Boolean(x),
  );

  const raw = await callDirectProviderRaw({
    provider: params.creds.provider,
    apiKey: params.creds.apiKey,
    model: params.creds.model,
    baseUrl: params.creds.baseUrl,
    systemPrompt,
    userPrompt: [
      `Course: ${params.courseTitle}`,
      `Context: ${params.pageTitle}`,
      params.handwritingDnaContext ? `Student Handwriting DNA & Spatial Map:\n${params.handwritingDnaContext}` : '',
      'Transcribe the student handwriting in Image 1 accurately.',
    ]
      .filter(Boolean)
      .join('\n\n'),
    imageDataUrls: ocrImages,
    maxTokens: 700,
    expectJson: true,
    lang: params.lang,
  });

  const parsed = extractJsonObject(raw) || {};
  return {
    transcribedText: String(parsed.transcribedText || '').trim(),
    headline: String(parsed.headline || '').trim(),
    formula: String(parsed.formula || '').trim(),
    explanation: String(parsed.explanation || '').trim(),
  };
}

/**
 * Zero-cost deterministic client-side document parser (used when no BYOK key is set, or as instant fallback).
 */
export function convertDocumentLocally(
  fileName: string,
  documentText: string,
  lang: 'he' | 'en',
  mode: 'faithful' | 'study-summary' | 'formula-sheet' | 'cornell-smart' = 'faithful',
): {
  title: string;
  introParagraph: string;
  equation: string;
  detailParagraph: string;
  blocks: ConvertedDocBlock[];
  cornellCues: string[];
  cornellSummary: string;
} {
  const cleanTitle = fileName
    .replace(/\.(pdf|docx|txt|md|csv|png|jpe?g|webp)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const lines = (documentText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const blocks: ConvertedDocBlock[] = [];
  const bulletsAcc: string[] = [];
  let equation = '';
  let introParagraph = '';
  let detailParagraph = '';
  const extractedCues: string[] = [];
  const formulaLines: string[] = [];
  const definitionLines: string[] = [];

  const flushBullets = () => {
    if (bulletsAcc.length > 0) {
      blocks.push({
        id: `blk-bul-${blocks.length}`,
        type: 'bullets',
        items: [...bulletsAcc],
      });
      bulletsAcc.length = 0;
    }
  };

  for (let i = 0; i < lines.length && blocks.length < 240; i++) {
    const line = lines[i];
    if (/^---/.test(line)) continue;
    const isFormulaLine = /[=≈≤≥∫∑√θπλΔ∂∇]/.test(line) && line.length <= 105;
    const isDefinitionLine =
      /(?:הגדרה|משפט|חוק|טענה|מסקנה|שים לב|definition|theorem|law\b|lemma|note:|important)/i.test(
        line,
      );

    if (isFormulaLine) formulaLines.push(line);
    if (isDefinitionLine) definitionLines.push(line);

    if (/^[•\-*▪–]\s+/.test(line)) {
      const cleanBullet = line.replace(/^[•\-*▪–]\s+/, '').trim();
      bulletsAcc.push(cleanBullet);
      if (extractedCues.length < 6 && cleanBullet.length >= 6) {
        extractedCues.push(cleanBullet.slice(0, 48));
      }
      continue;
    }
    flushBullets();

    if (/^#{1,3}\s+/.test(line) || (i === 0 && line.length <= 72)) {
      const headingText = line.replace(/^#{1,3}\s+/, '').trim();
      if (extractedCues.length < 6 && headingText.length >= 3) {
        extractedCues.push(headingText.slice(0, 48));
      }
      blocks.push({
        id: `blk-h-${blocks.length}`,
        type: i === 0 ? 'heading' : 'subheading',
        text: headingText,
      });
      continue;
    }

    if (isFormulaLine) {
      if (!equation) equation = line;
      blocks.push({
        id: `blk-eq-${blocks.length}`,
        type: 'formula',
        formula: line,
      });
      continue;
    }

    if (isDefinitionLine && extractedCues.length < 6) {
      extractedCues.push(line.slice(0, 48));
    }

    if (!introParagraph) introParagraph = line;
    else if (!detailParagraph) detailParagraph = line;
    blocks.push({
      id: `blk-p-${blocks.length}`,
      type: 'paragraph',
      text: line,
    });
  }
  flushBullets();

  let finalBlocks = blocks;
  const resolvedTitle =
    (blocks[0]?.type === 'heading' && blocks[0].text) ||
    cleanTitle ||
    (lang === 'en' ? 'Converted Document' : 'מסמך מומר');

  if (mode === 'formula-sheet' && blocks.length > 0) {
    const formulaBlocks: ConvertedDocBlock[] = [
      {
        id: 'blk-fs-title',
        type: 'heading',
        text:
          lang === 'en'
            ? `${resolvedTitle} — Formula & Definitions Sheet`
            : `${resolvedTitle} — דף נוסחאות והגדרות`,
      },
    ];
    for (const f of formulaLines.slice(0, 24)) {
      formulaBlocks.push({
        id: `blk-fs-eq-${formulaBlocks.length}`,
        type: 'formula',
        formula: f,
        highlightColor: 'mint',
      });
    }
    if (definitionLines.length > 0) {
      formulaBlocks.push({
        id: 'blk-fs-def-h',
        type: 'subheading',
        text: lang === 'en' ? 'Key Definitions & Theorems' : 'הגדרות ומשפטים מרכזיים',
      });
      formulaBlocks.push({
        id: 'blk-fs-def-b',
        type: 'bullets',
        items: definitionLines.slice(0, 14),
        highlightColor: 'amber',
      });
    }
    if (formulaBlocks.length > 1) {
      finalBlocks = formulaBlocks;
    }
  } else if (mode === 'study-summary' && blocks.length > 5) {
    const summaryBlocks: ConvertedDocBlock[] = [
      {
        id: 'blk-sum-title',
        type: 'heading',
        text:
          lang === 'en' ? `${resolvedTitle} — Study Summary` : `${resolvedTitle} — סיכום למבחן`,
      },
    ];
    const keyPoints: string[] = [];
    for (const b of blocks) {
      if (b.type === 'subheading' && b.text) {
        summaryBlocks.push(b);
      } else if (b.type === 'formula' && b.formula) {
        summaryBlocks.push({ ...b, highlightColor: 'mint' });
      } else if (b.type === 'bullets' && b.items) {
        keyPoints.push(...b.items.slice(0, 4));
      } else if (b.type === 'paragraph' && b.text) {
        const firstSentence = b.text.split(/(?<=[.!?])\s+/)[0] || b.text;
        keyPoints.push(firstSentence.slice(0, 150));
      }
    }
    if (keyPoints.length > 0) {
      summaryBlocks.push({
        id: 'blk-sum-bul',
        type: 'bullets',
        items: keyPoints.slice(0, 12),
      });
    }
    finalBlocks = summaryBlocks;
  }

  if (finalBlocks.length === 0) {
    const fallbackNote =
      lang === 'en'
        ? 'Connect a free Groq Vision / OpenRouter Vision / Claude key in Model Settings to OCR scanned images, or paste/upload text-based PDFs for instant offline conversion.'
        : 'חברו מפתח Groq חינמי (Llama 4 Scout Vision) או Claude בהגדרות המודל לזיהוי תמונות סרוקות, או העלו קובץ PDF מבוסס טקסט להמרה מקומית מיידית בחינם.';
    finalBlocks.push({ id: 'blk-0', type: 'paragraph', text: fallbackNote });
    introParagraph = fallbackNote;
  }

  const cornellCues =
    extractedCues.length > 0
      ? extractedCues.slice(0, 5)
      : [
          resolvedTitle.slice(0, 42),
          equation ? (lang === 'en' ? `Formula: ${equation.slice(0, 32)}` : `נוסחה: ${equation.slice(0, 32)}`) : '',
          lang === 'en' ? 'What is the main takeaway?' : 'מה העיקרון המרכזי בעמוד?',
        ].filter(Boolean);

  const cornellSummary =
    detailParagraph ||
    introParagraph ||
    (formulaLines[0]
      ? lang === 'en'
        ? `Core equation: ${formulaLines[0]}`
        : `נוסחה מרכזית: ${formulaLines[0]}`
      : resolvedTitle);

  return {
    title: resolvedTitle,
    introParagraph,
    equation,
    detailParagraph,
    blocks: finalBlocks,
    cornellCues,
    cornellSummary: cornellSummary.slice(0, 220),
  };
}

/**
 * Direct BYOK Document Conversion (PDF / Text / Image → Structured Notebook Blocks).
 */
export async function runDirectConvertDocument(params: {
  creds: { provider: RuntimeProviderId; apiKey: string; model: string; displayName: string };
  fileName: string;
  documentText: string;
  imageBase64?: string;
  mode?: 'faithful' | 'study-summary' | 'formula-sheet' | 'cornell-smart';
  deepMode?: boolean;
  signal?: AbortSignal;
  lang: 'he' | 'en';
}): Promise<{
  title: string;
  introParagraph: string;
  equation: string;
  detailParagraph: string;
  blocks: ConvertedDocBlock[];
  cornellCues?: string[];
  cornellSummary?: string;
  hybridBadgeLabel?: string;
}> {
  const isEn = params.lang === 'en';
  const mode = params.mode || 'faithful';
  const modeInstructionEn =
    mode === 'study-summary'
      ? 'MODE: Study Summary — distill the page into crisp, exam-ready headings, concise bullet points, key definitions, and core formulas without fluff.'
      : mode === 'formula-sheet'
        ? 'MODE: Formula & Definitions Sheet — extract ONLY the formulas (with clear labels), theorems, laws, and compact definitions into a dense, exam-ready cheat sheet.'
        : mode === 'cornell-smart'
          ? 'MODE: Smart Cornell Notes — organize clearly into structured notes AND fill "cornellCues" (3-5 short review questions / key terms) and "cornellSummary" (2-sentence bottom takeaway).'
          : 'MODE: 1:1 Faithful — Preserve EVERY paragraph, question, bullet point, table, formula, and scientific diagram faithfully — NEVER delete, rewrite, or simplify source content.';

  const modeInstructionHe =
    mode === 'study-summary'
      ? 'מצב: סיכום למבחן — תמצת את העמוד לכותרות חדות, נקודות מפתח תמציתיות, הגדרות ונוסחאות מרכזיות ללימוד מהיר.'
      : mode === 'formula-sheet'
        ? 'מצב: דף נוסחאות והגדרות — חלץ אך ורק נוסחאות (עם תוויות ברורות), משפטים, חוקים והגדרות קצרות לדף נוסחאות מרוכז למבחן.'
        : mode === 'cornell-smart'
          ? 'מצב: הערות קורנל חכמות — ארגן את החומר בצורה ברורה ומלא בנוסף "cornellCues" (3–5 מילות מפתח/שאלות חזרה קצרות לעמודת השוליים) ו-"cornellSummary" (סיכום תחתון בן 2 משפטים).'
          : 'מצב: נאמן למקור 1:1 — שמור על כל פסקה, שאלה, סעיף, טבלה, נוסחה ודיאגרמה מהמקור בנאמנות מוחלטת — לעולם אל תשמיט, תשכתב או תקצר תוכן מקורי.';

  const deepInstruction = params.deepMode
    ? isEn
      ? 'DEEP MODE ACTIVE: Pay extra attention to multi-column tables, exact mathematical notation, subscripts/superscripts, and accurate 0..100 coordinates for any diagrams/graphs.'
      : 'מצב עומק פעיל: הקפד במיוחד על טבלאות מדויקות, סימון מתמטי מלא (אינדקסים וחזקות), ושחזור שרטוטים/גרפים מדויק בקואורדינטות 0..100.'
    : '';

  const systemPrompt = isEn
    ? `Transcribe and convert the supplied A4 document page (and image if provided) into structured academic notebook blocks ready for personal handwriting rendering.
${modeInstructionEn}
${deepInstruction}
Use subtle semantic styling (optional highlightColor on the top 10-20% most important definitions/formulas/warnings ONLY: "amber"|"mint"|"coral"|"sky"|"lavender", optional inkTone: "default"|"indigo"|"terracotta"|"emerald"|"plum"|"cobalt", optional calloutKind: "definition"|"theorem"|"warning"|"example"|"warm-tip").
If ANY figure, graph, circuit, flowchart, or geometric diagram appears in the source, convert it faithfully into a "diagram" block in 0..100 coordinates (do NOT invent uncertain diagrams).
Return ONLY valid JSON:
{
  "title": "Document heading",
  "introParagraph": "Opening paragraph",
  "equation": "Primary Unicode formula or empty",
  "detailParagraph": "Additional detail",
  "cornellCues": ["Key term or review question 1", "Key term 2"],
  "cornellSummary": "Concise 1-2 sentence bottom takeaway of this page",
  "blocks": [
    { "id": "b1", "type": "heading"|"subheading"|"paragraph"|"bullets"|"numbered"|"formula"|"table"|"callout"|"diagram", "text": "...", "items": ["..."], "formula": "...", "formulaLabel": "...", "calloutTitle": "...", "calloutKind": "definition", "highlightColor": "amber", "inkTone": "indigo", "marginTag": "...", "headers": ["..."], "rows": [["..."]], "diagram": { "title": "...", "caption": "...", "aspectRatio": "wide", "shapes": [], "labels": [] } }
  ]
}`
    : `תמלל והמר את תוכן עמוד ה-A4 המצורף (כולל התמונה אם צורפה) לבלוקים אקדמיים מסודרים להצגה בדף מחברת A4 מלא בכתב יד אישי.
${modeInstructionHe}
${deepInstruction}
הוסף עיצוב סמנטי מעודן (highlightColor רק ל-10%–20% החשובים ביותר — הגדרות/נוסחאות/אזהרות: "amber"|"mint"|"coral"|"sky"|"lavender", inkTone אופציונלי: "default"|"indigo"|"terracotta"|"emerald"|"plum"|"cobalt", calloutKind: "definition"|"theorem"|"warning"|"example"|"warm-tip").
אם מופיע במקור שרטוט, גרף צירים, מעגל או תרשים — חובה לשמר אותו כבלוק "diagram" בקואורדינטות 0..100 (אל תמציא שרטוטים מדעיים שאינם ודאיים).
החזר אך ורק JSON תקני:
{
  "title": "כותרת העמוד",
  "introParagraph": "פסקת פתיחה",
  "equation": "נוסחה מרכזית ביוניקוד נקי או ריק",
  "detailParagraph": "פירוט נוסף",
  "cornellCues": ["מושג מפתח או שאלת חזרה 1", "מושג מפתח 2"],
  "cornellSummary": "סיכום תחתון תמציתי של העמוד ב-1 עד 2 משפטים",
  "blocks": [
    { "id": "b1", "type": "heading"|"subheading"|"paragraph"|"bullets"|"numbered"|"formula"|"table"|"callout"|"diagram", "text": "...", "items": ["..."], "formula": "...", "formulaLabel": "...", "calloutTitle": "...", "calloutKind": "definition", "highlightColor": "amber", "inkTone": "indigo", "marginTag": "...", "headers": ["..."], "rows": [["..."]], "diagram": { "title": "...", "caption": "...", "aspectRatio": "wide", "shapes": [], "labels": [] } }
  ]
}`;

  let hybridBadgeLabel: string | undefined;
  const raw = await callDirectProviderRaw({
    provider: params.creds.provider,
    apiKey: params.creds.apiKey,
    model: params.creds.model,
    systemPrompt,
    userPrompt: `File: ${params.fileName}\nContent:\n${params.documentText.slice(0, 14000)}`,
    imageDataUrls: params.imageBase64 ? [params.imageBase64] : undefined,
    maxTokens: params.deepMode ? 4400 : 3400,
    expectJson: true,
    signal: params.signal,
    onHybridSource: (src, latencyMs) => {
      hybridBadgeLabel = `${formatHybridSourceBadge(src, params.lang)} · ${latencyMs}ms`;
    },
    lang: params.lang,
  });

  const parsed = extractJsonObject(raw);
  if (!parsed) {
    return convertDocumentLocally(params.fileName, params.documentText, params.lang, mode);
  }

  const allowedTypes = new Set([
    'heading',
    'subheading',
    'paragraph',
    'bullets',
    'numbered',
    'formula',
    'table',
    'callout',
    'diagram',
  ]);
  const allowedHighlights = new Set(['amber', 'mint', 'coral', 'sky', 'lavender']);
  const allowedInks = new Set(['default', 'indigo', 'terracotta', 'emerald', 'plum', 'cobalt']);
  const allowedCalloutKinds = new Set(['definition', 'theorem', 'warning', 'example', 'warm-tip']);

  const blocks: ConvertedDocBlock[] = Array.isArray(parsed.blocks)
    ? parsed.blocks
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .map((b, idx) => {
          const parsedDiagram = b.diagram ? sanitizeDiagram(b.diagram) : undefined;
          return {
            id: typeof b.id === 'string' && b.id ? b.id : `dir-blk-${idx}`,
            type: (allowedTypes.has(String(b.type))
              ? String(b.type)
              : 'paragraph') as ConvertedDocBlock['type'],
            text: typeof b.text === 'string' ? b.text.replace(/\*\*/g, '').trim() : undefined,
            formula: typeof b.formula === 'string' ? b.formula.trim() : undefined,
            formulaLabel:
              typeof b.formulaLabel === 'string' ? b.formulaLabel.trim() : undefined,
            calloutTitle:
              typeof b.calloutTitle === 'string'
                ? b.calloutTitle.replace(/\*\*/g, '').trim()
                : undefined,
            calloutKind: allowedCalloutKinds.has(String(b.calloutKind))
              ? (String(b.calloutKind) as ConvertedDocBlock['calloutKind'])
              : undefined,
            highlightColor: allowedHighlights.has(String(b.highlightColor))
              ? (String(b.highlightColor) as ConvertedDocBlock['highlightColor'])
              : undefined,
            inkTone: allowedInks.has(String(b.inkTone))
              ? (String(b.inkTone) as ConvertedDocBlock['inkTone'])
              : undefined,
            marginTag:
              typeof b.marginTag === 'string' && b.marginTag.trim()
                ? b.marginTag.trim().slice(0, 24)
                : undefined,
            diagram: parsedDiagram,
            items: Array.isArray(b.items)
              ? b.items.map((x) => String(x).replace(/\*\*/g, '').trim()).filter(Boolean)
              : undefined,
            headers: Array.isArray(b.headers)
              ? b.headers.map((x) => String(x).replace(/\*\*/g, '').trim())
              : undefined,
            rows: Array.isArray(b.rows)
              ? b.rows
                  .filter((r): r is unknown[] => Array.isArray(r))
                  .map((r) => r.map((cell) => String(cell ?? '').replace(/\*\*/g, '').trim()))
              : undefined,
          };
        })
        .slice(0, 140)
    : [];

  const cornellCues = Array.isArray(parsed.cornellCues)
    ? parsed.cornellCues
        .map((c) => String(c ?? '').replace(/\*\*/g, '').trim())
        .filter(Boolean)
        .slice(0, 6)
    : undefined;
  const cornellSummary =
    typeof parsed.cornellSummary === 'string' && parsed.cornellSummary.trim()
      ? parsed.cornellSummary.replace(/\*\*/g, '').trim().slice(0, 260)
      : undefined;

  return {
    title: String(parsed.title || params.fileName).trim(),
    introParagraph: String(parsed.introParagraph || '').replace(/\*\*/g, '').trim(),
    equation: String(parsed.equation || '').trim(),
    detailParagraph: String(parsed.detailParagraph || '').replace(/\*\*/g, '').trim(),
    blocks:
      blocks.length > 0
        ? blocks
        : convertDocumentLocally(params.fileName, params.documentText, params.lang, mode).blocks,
    cornellCues,
    cornellSummary,
    hybridBadgeLabel,
  };
}

/**
 * Direct BYOK Handwriting Page Scan (Vision).
 */
export async function runDirectScanHandwriting(params: {
  creds: { provider: RuntimeProviderId; apiKey: string; model: string; displayName: string };
  fileBase64: string;
  fileName: string;
  lang: 'he' | 'en';
}): Promise<{
  detectedRegions: Array<{ text: string; kind: 'text' | 'number' | 'formula'; box_2d: [number, number, number, number] }>;
  detectedChars: string[];
  slantDeg?: number;
  strokeWeight?: number;
  widthScale?: number;
  styleLabel?: string;
  summary?: string;
}> {
  const isEn = params.lang === 'en';
  const systemPrompt = isEn
    ? `Analyze the uploaded handwriting page image. Detect written text lines/regions with normalized [ymin, xmin, ymax, xmax] bounding boxes (0..1000), unique characters seen, and handwriting style metrics. Return ONLY valid JSON:
{
  "detectedRegions": [{ "text": "written text", "kind": "text"|"number"|"formula", "box_2d": [100,100,200,800] }],
  "detectedChars": ["א","ב"],
  "slantDeg": -3,
  "strokeWeight": 1.0,
  "widthScale": 1.0,
  "styleLabel": "Clean natural script",
  "summary": "Brief handwriting style note"
}`
    : `נתח את צילום דף כתב היד שהועלה. זהה שורות/אזורי טקסט עם תיבות [ymin, xmin, ymax, xmax] בטווח 0..1000, תווים ייחודיים שזוהו ומדדי סגנון כתב. החזר אך ורק JSON תקני:
{
  "detectedRegions": [{ "text": "טקסט שנכתב", "kind": "text"|"number"|"formula", "box_2d": [100,100,200,800] }],
  "detectedChars": ["א","ב"],
  "slantDeg": -3,
  "strokeWeight": 1.0,
  "widthScale": 1.0,
  "styleLabel": "כתב יד טבעי וזורם",
  "summary": "תיאור קצר של אופי כתב היד"
}`;

  const raw = await callDirectProviderRaw({
    provider: params.creds.provider,
    apiKey: params.creds.apiKey,
    model: params.creds.model,
    systemPrompt,
    userPrompt: `Handwriting page file: ${params.fileName}. Extract regions, chars, and style metrics.`,
    imageDataUrls: [params.fileBase64],
    maxTokens: 1400,
    expectJson: true,
    lang: params.lang,
  });

  const parsed = extractJsonObject(raw) || {};
  const detectedRegions = Array.isArray(parsed.detectedRegions)
    ? parsed.detectedRegions
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r, idx) => ({
          text: String(r.text || '').trim(),
          kind: (r.kind === 'number' || r.kind === 'formula' ? r.kind : 'text') as
            | 'text'
            | 'number'
            | 'formula',
          box_2d:
            Array.isArray(r.box_2d) && r.box_2d.length === 4
              ? ([
                  Number(r.box_2d[0]) || 120 + idx * 140,
                  Number(r.box_2d[1]) || 120,
                  Number(r.box_2d[2]) || 240 + idx * 140,
                  Number(r.box_2d[3]) || 880,
                ] as [number, number, number, number])
              : ([140 + idx * 140, 120, 240 + idx * 140, 880] as [number, number, number, number]),
        }))
        .filter((r) => Boolean(r.text))
    : [];

  const detectedChars = Array.isArray(parsed.detectedChars)
    ? parsed.detectedChars.map((c) => String(c)).filter(Boolean)
    : Array.from(new Set(detectedRegions.map((r) => r.text).join('').replace(/\s+/g, '')));

  return {
    detectedRegions,
    detectedChars,
    slantDeg: typeof parsed.slantDeg === 'number' ? parsed.slantDeg : undefined,
    strokeWeight: typeof parsed.strokeWeight === 'number' ? parsed.strokeWeight : undefined,
    widthScale: typeof parsed.widthScale === 'number' ? parsed.widthScale : undefined,
    styleLabel: typeof parsed.styleLabel === 'string' ? parsed.styleLabel : undefined,
    summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
  };
}

export interface DirectConnectionTestResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

/**
 * Verifies the user's personal API key directly from the browser (never touches Ketav-Li server).
 */
export async function testDirectProviderConnection(
  provider: DirectProviderId,
  apiKey: string,
  model: string,
  lang: 'he' | 'en',
  baseUrl?: string,
): Promise<DirectConnectionTestResult> {
  const isOllama = provider === 'ollama';
  const cleanKey = isOllama ? 'ollama-local' : apiKey.trim();
  if (!cleanKey) {
    return {
      ok: false,
      error: lang === 'en' ? 'Enter an API key first.' : 'הזינו קודם מפתח API.',
    };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);

  try {
    if (provider === 'gemini') {
      const cleanModel = (model || 'gemini-2.5-flash').replace(/^models\//, '');
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': cleanKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
            generationConfig: { maxOutputTokens: 12 },
          }),
        },
      );
      if (!resp.ok) {
        const txt = await resp.text();
        let detail = txt;
        try {
          const j = JSON.parse(txt) as { error?: { message?: string } };
          if (j?.error?.message) detail = j.error.message;
        } catch {
          // ignore
        }
        return { ok: false, error: formatDirectProviderError(provider, resp.status, detail, lang) };
      }
      return { ok: true, latencyMs: Date.now() - startedAt };
    }

    if (provider === 'anthropic') {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': cleanKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model,
          max_tokens: 12,
          messages: [{ role: 'user', content: 'Reply with OK' }],
        }),
      });
      if (!resp.ok) {
        const txt = await resp.text();
        let detail = txt;
        try {
          const j = JSON.parse(txt) as { error?: { message?: string } };
          if (j?.error?.message) detail = j.error.message;
        } catch {
          // ignore
        }
        return { ok: false, error: formatDirectProviderError(provider, resp.status, detail, lang) };
      }
      return { ok: true, latencyMs: Date.now() - startedAt };
    }

    const endpoint = getOpenAiCompatibleEndpoint(provider, baseUrl);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (!isOllama) {
      headers.authorization = `Bearer ${cleanKey}`;
    }
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] =
        typeof window !== 'undefined' ? window.location.origin : 'https://ketav-li.app';
      headers['X-Title'] = 'Ketav-Li Notebook';
    }

    const isOpenAiReasoning = provider === 'openai' && /^o[134]/i.test(model);
    const resp = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with OK' }],
        ...(isOpenAiReasoning ? { max_completion_tokens: 16 } : { max_tokens: 12 }),
      }),
    });

    if (!resp.ok) {
      const txt = await resp.text();
      let detail = txt;
      try {
        const j = JSON.parse(txt) as { error?: { message?: string } };
        if (j?.error?.message) detail = j.error.message;
      } catch {
        // ignore
      }
      return { ok: false, error: formatDirectProviderError(provider, resp.status, detail, lang) };
    }
    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (err) {
    return {
      ok: false,
      error:
        isOllama
          ? lang === 'en'
            ? 'Could not reach Ollama locally. Make sure Ollama is running with OLLAMA_ORIGINS="*" enabled.'
            : 'לא ניתן להגיע אל Ollama המקומי. ודאו ש-Ollama פעיל במחשב ושמוגדר OLLAMA_ORIGINS="*".'
          : err instanceof Error && err.name === 'AbortError'
            ? lang === 'en'
              ? 'Connection timed out.'
              : 'החיבור ארך זמן רב מדי.'
            : lang === 'en'
              ? 'Direct browser connection failed. Check network or key.'
              : 'החיבור הישיר מהדפדפן נכשל. בדקו חיבור אינטרנט או מפתח.',
    };
  } finally {
    clearTimeout(timer);
  }
}
