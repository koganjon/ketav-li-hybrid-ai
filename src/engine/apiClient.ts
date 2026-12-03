import { auth } from '../firebase';
import { getCurrentLanguage, translateBilingual } from '../i18n/LanguageContext';
import type {
  AgentCitation,
  AgentInsertSuggestion,
  AgentSourceKind,
} from '../types';
import type { AiQuotaTier } from './aiQuotaGuard';
import { loadLocalAiConfig } from './localAiEngine';

export interface ServerAiQuotaStatus {
  serverEnabled: boolean;
  hasApiKey: boolean;
  tier: AiQuotaTier;
  limit: number;
  used: number;
  remaining: number;
  resetAtIso: string;
  globalCapReached: boolean;
  fetchedAt: number;
}

export class AiServerError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fallbackToLocal: boolean;
  public readonly quota?: Partial<ServerAiQuotaStatus>;

  constructor(
    message: string,
    opts: {
      status: number;
      code?: string;
      fallbackToLocal?: boolean;
      quota?: Partial<ServerAiQuotaStatus>;
    },
  ) {
    super(message);
    this.name = 'AiServerError';
    this.status = opts.status;
    this.code = opts.code || 'AI_ERROR';
    this.fallbackToLocal = Boolean(opts.fallbackToLocal);
    this.quota = opts.quota;
  }
}

export function isQuotaOrServerFallbackError(err: unknown): boolean {
  if (err instanceof AiServerError) {
    return (
      err.fallbackToLocal ||
      err.status === 403 ||
      err.status === 429 ||
      err.status === 502 ||
      err.status === 503 ||
      err.code === 'SERVER_AI_DISABLED' ||
      err.code === 'DAILY_QUOTA_EXCEEDED' ||
      err.code === 'GLOBAL_DAILY_BUDGET_REACHED' ||
      err.code === 'RATE_LIMIT_BURST' ||
      err.code === 'KEY_MISSING' ||
      err.code === 'UPSTREAM_UNAVAILABLE'
    );
  }
  return false;
}

const QUOTA_STATUS_TTL_MS = 60_000;
let cachedServerQuota: ServerAiQuotaStatus | null = null;
let inflightQuotaFetch: Promise<ServerAiQuotaStatus> | null = null;
const quotaListeners = new Set<(q: ServerAiQuotaStatus | null) => void>();

function notifyQuotaListeners(next: ServerAiQuotaStatus | null): void {
  cachedServerQuota = next;
  for (const listener of quotaListeners) {
    try {
      listener(next);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getLastKnownServerQuota(): ServerAiQuotaStatus | null {
  return cachedServerQuota;
}

export function subscribeServerQuota(
  listener: (q: ServerAiQuotaStatus | null) => void,
): () => void {
  quotaListeners.add(listener);
  return () => {
    quotaListeners.delete(listener);
  };
}

export function invalidateServerQuotaCache(): void {
  cachedServerQuota = null;
}

async function buildAuthHeaders(lang: 'he' | 'en'): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Accept-Language': lang,
  };
  try {
    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Proceed as guest if token lookup transiently fails
  }
  return headers;
}

function updateQuotaFromResponseHeaders(
  response: Response,
  data?: Record<string, unknown> | null,
): void {
  const limitHeader = response.headers.get('X-AI-Daily-Limit');
  const remainingHeader = response.headers.get('X-AI-Daily-Remaining');
  const tierHeader = response.headers.get('X-AI-Quota-Tier');
  const resetHeader = response.headers.get('X-AI-Quota-Reset');
  const bodyQuota =
    data && typeof data.quota === 'object' && data.quota !== null
      ? (data.quota as Record<string, unknown>)
      : null;

  if (data && data.code === 'SERVER_AI_DISABLED') {
    notifyQuotaListeners({
      serverEnabled: false,
      hasApiKey: false,
      tier: 'guest',
      limit: 0,
      used: 0,
      remaining: 0,
      resetAtIso: '',
      globalCapReached: false,
      fetchedAt: Date.now(),
    });
    return;
  }

  if (limitHeader === null && remainingHeader === null && !bodyQuota) return;

  const limit = Number(bodyQuota?.limit ?? limitHeader ?? cachedServerQuota?.limit ?? 25);
  const remaining = Math.max(
    0,
    Number(bodyQuota?.remaining ?? remainingHeader ?? cachedServerQuota?.remaining ?? 0),
  );
  const tierRaw = String(bodyQuota?.tier ?? tierHeader ?? cachedServerQuota?.tier ?? 'guest');
  const tier: AiQuotaTier =
    tierRaw === 'verified' || tierRaw === 'unverified' ? tierRaw : 'guest';
  const resetAtIso = String(
    bodyQuota?.resetAtIso ?? resetHeader ?? cachedServerQuota?.resetAtIso ?? '',
  );
  const globalCapReached = Boolean(
    bodyQuota?.globalCapReached ??
      (data?.code === 'GLOBAL_DAILY_BUDGET_REACHED'
        ? true
        : cachedServerQuota?.globalCapReached ?? false),
  );

  notifyQuotaListeners({
    serverEnabled: true,
    hasApiKey: true,
    tier,
    limit,
    used: Math.max(0, limit - remaining),
    remaining: globalCapReached ? 0 : remaining,
    resetAtIso,
    globalCapReached,
    fetchedAt: Date.now(),
  });
}

export async function fetchServerAiQuotaStatus(options?: {
  force?: boolean;
}): Promise<ServerAiQuotaStatus> {
  const now = Date.now();
  if (
    !options?.force &&
    cachedServerQuota &&
    now - cachedServerQuota.fetchedAt < QUOTA_STATUS_TTL_MS
  ) {
    return cachedServerQuota;
  }
  if (inflightQuotaFetch && !options?.force) {
    return inflightQuotaFetch;
  }

  const run = (async (): Promise<ServerAiQuotaStatus> => {
    const fallback: ServerAiQuotaStatus = {
      serverEnabled: false,
      hasApiKey: false,
      tier: 'guest',
      limit: 0,
      used: 0,
      remaining: 0,
      resetAtIso: '',
      globalCapReached: false,
      fetchedAt: Date.now(),
    };
    try {
      const lang = getCurrentLanguage();
      const headers = await buildAuthHeaders(lang);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('/api/ai/quota-status', {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        if (!res.ok) {
          notifyQuotaListeners(fallback);
          return fallback;
        }
        const json = (await res.json()) as Partial<ServerAiQuotaStatus>;
        const snapshot: ServerAiQuotaStatus = {
          serverEnabled: Boolean(json.serverEnabled),
          hasApiKey: Boolean(json.hasApiKey),
          tier:
            json.tier === 'verified' || json.tier === 'unverified' ? json.tier : 'guest',
          limit: typeof json.limit === 'number' ? json.limit : 0,
          used: typeof json.used === 'number' ? json.used : 0,
          remaining: typeof json.remaining === 'number' ? json.remaining : 0,
          resetAtIso: typeof json.resetAtIso === 'string' ? json.resetAtIso : '',
          globalCapReached: Boolean(json.globalCapReached),
          fetchedAt: Date.now(),
        };
        notifyQuotaListeners(snapshot);
        return snapshot;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      notifyQuotaListeners(fallback);
      return fallback;
    }
  })();

  inflightQuotaFetch = run;
  try {
    return await run;
  } finally {
    if (inflightQuotaFetch === run) {
      inflightQuotaFetch = null;
    }
  }
}

export async function postAiJson<T = Record<string, unknown>>(
  endpoint: string,
  body: unknown,
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<T> {
  const lang = getCurrentLanguage();
  const localConfig = loadLocalAiConfig();
  if (localConfig.routingMode === 'local-only') {
    throw new AiServerError(
      translateBilingual(
        'מצב פרטיות "מקומי בלבד" פעיל — בקשות לענן חסומות כדי לשמור על הפרטיות שלך. ניתן להשתמש במנוע המקומי או לשנות מצב בהגדרות הפרטיות.',
        '"Local-Only" privacy mode is active — cloud requests are blocked to protect your privacy. You can use the local engine or change modes in Privacy Settings.',
        lang,
      ),
      { status: 403, code: 'LOCAL_ONLY_MODE', fallbackToLocal: true },
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await buildAuthHeaders(lang)),
  };

  const enrichedBody =
    body && typeof body === 'object' && !Array.isArray(body)
      ? { language: lang, ...(body as Record<string, unknown>) }
      : body ?? { language: lang };

  const timeoutMs = options?.timeoutMs ?? 45_000;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(enrichedBody),
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new AiServerError(
        translateBilingual(
          'הבקשה לשירות ה-AI ארכה יותר מדי זמן. נסו שוב או עברו למנוע המקומי.',
          'The AI request timed out. Please try again or switch to the local engine.',
          lang,
        ),
        { status: 504, code: 'TIMEOUT', fallbackToLocal: true },
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }

  let data: Record<string, unknown> | null = null;
  const text = await response.text().catch(() => '');
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }

  updateQuotaFromResponseHeaders(response, data);

  if (!response.ok) {
    const serverMsg =
      data && typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
    const code =
      data && typeof data.code === 'string' && data.code.trim()
        ? data.code.trim()
        : response.status === 429
          ? 'RATE_LIMIT'
          : 'AI_ERROR';
    const fallbackToLocal = Boolean(
      data?.fallbackToLocal ||
        response.status === 403 ||
        response.status === 429 ||
        response.status === 502 ||
        response.status === 503,
    );
    const quota =
      data && typeof data.quota === 'object' && data.quota !== null
        ? (data.quota as Partial<ServerAiQuotaStatus>)
        : undefined;

    if (serverMsg) {
      throw new AiServerError(serverMsg, {
        status: response.status,
        code,
        fallbackToLocal,
        quota,
      });
    }
    if (response.status === 413) {
      throw new AiServerError(
        translateBilingual(
          'הקובץ גדול מדי לעיבוד. נסו קובץ קטן יותר (עד 12MB).',
          'The file is too large to process. Please try a smaller file (up to 12MB).',
          lang,
        ),
        { status: 413, code: 'PAYLOAD_TOO_LARGE', fallbackToLocal: false },
      );
    }
    if (response.status === 429) {
      throw new AiServerError(
        translateBilingual(
          'בוצעו יותר מדי בקשות AI כרגע. המתינו רגע או עברו למנוע ה-AI המקומי.',
          'Too many AI requests right now. Please wait a moment or switch to the local AI engine.',
          lang,
        ),
        { status: 429, code, fallbackToLocal: true, quota },
      );
    }
    if (response.status === 503 || response.status === 502) {
      throw new AiServerError(
        translateBilingual(
          'שירות ה-AI עמוס זמנית. נסו שוב בעוד מספר שניות.',
          'The AI service is temporarily busy. Please try again in a few seconds.',
          lang,
        ),
        { status: response.status, code: 'UPSTREAM_UNAVAILABLE', fallbackToLocal: true },
      );
    }
    throw new AiServerError(
      translateBilingual(
        `שגיאה בתקשורת עם שירות ה-AI (${response.status}).`,
        `Error communicating with the AI service (${response.status}).`,
        lang,
      ),
      { status: response.status, code, fallbackToLocal },
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (response.ok && data === null && (contentType.includes('text/html') || text.trim().startsWith('<'))) {
    throw new AiServerError(
      translateBilingual(
        'שרת ה-AI אינו זמין בסביבה זו — עובר אוטומטית למנוע המקומי.',
        'Backend AI endpoint unavailable in static hosting — switching to local engine.',
        lang,
      ),
      { status: 503, code: 'HTML_SPA_REWRITE', fallbackToLocal: true },
    );
  }

  return (data ?? {}) as T;
}

export interface ServerNotebookChatResponse {
  headline: string;
  formula?: string;
  explanation: string;
  keyTakeaway?: string;
  citations?: AgentCitation[];
  missingSourceNotice?: string;
  followUpPrompts?: string[];
  suggestSimulation?: boolean;
  recognizedHandwriting?: string;
  insertSuggestion?: AgentInsertSuggestion;
  engineLabel: string;
}

export async function runServerNotebookChat(params: {
  lang: 'he' | 'en';
  message: string;
  actionType: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';
  aiScope: 'page' | 'notebook' | 'materials';
  courseTitle: string;
  lectureTitle: string;
  pageNotes: string;
  slideSummary: string;
  transcriptSnippet: string;
  authorizedSources?: Array<{
    id: string;
    kind: AgentSourceKind;
    title: string;
    locationLabel: string;
    content: string;
  }>;
  chatHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
  lassoImageBase64?: string;
  attachmentImageBase64?: string;
  attachmentText?: string;
  studyMasterySummary?: string;
  handwritingDnaContext?: string;
  handwritingDnaSpecimenImage?: string;
  signal?: AbortSignal;
}): Promise<ServerNotebookChatResponse> {
  const res = await postAiJson<Record<string, unknown>>(
    '/api/ai/notebook-chat',
    {
      language: params.lang,
      message: params.message,
      actionType: params.actionType,
      aiScope: params.aiScope,
      courseTitle: params.courseTitle,
      lectureTitle: params.lectureTitle,
      pageNotes: params.pageNotes,
      slideSummary: params.slideSummary,
      transcriptSnippet: params.transcriptSnippet,
      authorizedSources: params.authorizedSources,
      chatHistory: params.chatHistory,
      lassoImageBase64: params.lassoImageBase64,
      attachmentImageBase64: params.attachmentImageBase64,
      attachmentText: params.attachmentText,
      studyMasterySummary: params.studyMasterySummary,
      handwritingDnaContext: params.handwritingDnaContext,
      handwritingDnaSpecimenImage: params.handwritingDnaSpecimenImage,
    },
    { signal: params.signal },
  );

  const isEn = params.lang === 'en';
  const quota = getLastKnownServerQuota();
  const quotaSuffix =
    quota && quota.serverEnabled && quota.limit > 0
      ? isEn
        ? ` · ${quota.remaining}/${quota.limit} today`
        : ` · נותרו ${quota.remaining}/${quota.limit} היום`
      : '';

  return {
    headline:
      typeof res.headline === 'string' && res.headline.trim()
        ? res.headline.trim()
        : isEn
          ? 'Ink Response'
          : 'תשובת Ink',
    formula: typeof res.formula === 'string' ? res.formula : '',
    explanation: typeof res.explanation === 'string' ? res.explanation : '',
    keyTakeaway: typeof res.keyTakeaway === 'string' ? res.keyTakeaway : '',
    citations: Array.isArray(res.citations) ? (res.citations as AgentCitation[]) : undefined,
    missingSourceNotice:
      typeof res.missingSourceNotice === 'string' ? res.missingSourceNotice : undefined,
    followUpPrompts: Array.isArray(res.followUpPrompts)
      ? (res.followUpPrompts as string[])
      : undefined,
    suggestSimulation: Boolean(res.suggestSimulation),
    recognizedHandwriting:
      typeof res.recognizedHandwriting === 'string' ? res.recognizedHandwriting : undefined,
    insertSuggestion:
      res.insertSuggestion && typeof res.insertSuggestion === 'object'
        ? (res.insertSuggestion as AgentInsertSuggestion)
        : undefined,
    engineLabel: isEn
      ? `Ketav-Li Cloud AI${quotaSuffix}`
      : `Ketav-Li AI בענן${quotaSuffix}`,
  };
}

export async function runServerScanHandwriting(params: {
  fileBase64: string;
  fileName?: string;
  lang: 'he' | 'en';
}): Promise<Record<string, unknown>> {
  return postAiJson<Record<string, unknown>>('/api/ai/scan-handwriting', {
    language: params.lang,
    fileBase64: params.fileBase64,
    fileName: params.fileName,
  });
}

export async function runServerReadInk(params: {
  canvasImageBase64: string;
  courseTitle?: string;
  pageTitle?: string;
  handwritingDnaContext?: string;
  handwritingDnaSpecimenImage?: string;
  lang: 'he' | 'en';
}): Promise<Record<string, unknown>> {
  return postAiJson<Record<string, unknown>>('/api/ai/read-ink', {
    language: params.lang,
    canvasImageBase64: params.canvasImageBase64,
    courseTitle: params.courseTitle,
    pageTitle: params.pageTitle,
    handwritingDnaContext: params.handwritingDnaContext,
    handwritingDnaSpecimenImage: params.handwritingDnaSpecimenImage,
  });
}

