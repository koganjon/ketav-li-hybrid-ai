import { getCurrentLanguage, translateBilingual, type AppLanguage } from '../i18n/LanguageContext';
import type {
  PracticeDifficulty,
  PracticeErrorType,
  StudyPack,
} from '../types';
import { solveMathLocally } from './notebookIntelligence';
import {
  classifyAcademicQuery,
  selectOptimalModelTier,
  verifyAndSolveMathEngine,
  verifyUserCorrectionClaim,
  type UsageCostTelemetry,
} from './inkReasoningPipeline';
import {
  getExplanationStyleLabel,
  getStudyPaceLabel,
  summarizeAgentMemoryInsights,
  type AgentLearningProfile,
} from './privacyVault';
import type { StudyMasteryStore } from './studyMastery';
import {
  buildPersonalMemorySummary,
  loadPersonalMemory,
  recordPersonalMemoryTurn,
  savePersonalMemory,
  searchHybridSemanticBM25,
  searchNotesWithHebrewBM25,
} from './personalAiMemory';

export type AiRoutingMode = 'local-first' | 'local-only' | 'cloud-only';

export interface LocalAiConfig {
  routingMode: AiRoutingMode;
  ollamaEnabled: boolean;
  ollamaUrl: string;
  ollamaModel: string;
}

export interface LocalAiProbeResult {
  chromeAiAvailable: boolean;
  chromeAiStatusLabel: string;
  ollamaReachable: boolean;
  ollamaModels: string[];
  ollamaDiagnosticReason?: 'blocked-https-iframe' | 'unreachable' | 'http-error' | null;
  ollamaDiagnosticDetail?: string;
  activeLocalEngineLabel: string | null;
}

const LOCAL_AI_CONFIG_KEY = 'ketavli_local_ai_config_v1';

export const DEFAULT_LOCAL_AI_CONFIG: LocalAiConfig = {
  routingMode: 'local-first',
  ollamaEnabled: false,
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
};

export function loadLocalAiConfig(): LocalAiConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_LOCAL_AI_CONFIG };
  try {
    const raw = window.localStorage.getItem(LOCAL_AI_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_AI_CONFIG };
    const parsed = JSON.parse(raw) as Partial<LocalAiConfig>;
    return {
      routingMode: parsed.routingMode || 'local-first',
      ollamaEnabled: Boolean(parsed.ollamaEnabled),
      ollamaUrl: typeof parsed.ollamaUrl === 'string' && parsed.ollamaUrl.trim()
        ? parsed.ollamaUrl.trim().replace(/\/+$/, '')
        : 'http://localhost:11434',
      ollamaModel: typeof parsed.ollamaModel === 'string' && parsed.ollamaModel.trim()
        ? parsed.ollamaModel.trim()
        : 'llama3.2',
    };
  } catch {
    return { ...DEFAULT_LOCAL_AI_CONFIG };
  }
}

export function saveLocalAiConfig(config: LocalAiConfig): void {
  if (typeof window === 'undefined') return;
  try {
    const normalizedUrl = (config.ollamaUrl || DEFAULT_LOCAL_AI_CONFIG.ollamaUrl)
      .trim()
      .replace(/\/+$/, '');
    const normalizedModel = (config.ollamaModel || DEFAULT_LOCAL_AI_CONFIG.ollamaModel).trim();
    const nextLocal: LocalAiConfig = {
      ...config,
      ollamaUrl: normalizedUrl,
      ollamaModel: normalizedModel,
    };
    window.localStorage.setItem(LOCAL_AI_CONFIG_KEY, JSON.stringify(nextLocal));
    // Keep BYOK provider config Ollama fields in sync
    try {
      const rawByok = window.localStorage.getItem('ketavli_byok_providers_v1');
      if (rawByok) {
        const parsedByok = JSON.parse(rawByok) as Record<string, unknown>;
        const prevOllama = (parsedByok.ollama as Record<string, unknown>) || {};
        parsedByok.ollama = {
          ...prevOllama,
          apiKey: '',
          baseUrl: normalizedUrl,
          model: normalizedModel,
        };
        window.localStorage.setItem('ketavli_byok_providers_v1', JSON.stringify(parsedByok));
      }
    } catch {
      // Ignore secondary sync errors
    }
  } catch {
    // Ignore storage errors
  }
}

interface ChromeLanguageModelSession {
  prompt: (input: string) => Promise<string>;
  destroy?: () => void;
}

interface ChromeLanguageModelGlobal {
  availability?: () => Promise<string>;
  create?: (options?: { systemPrompt?: string }) => Promise<ChromeLanguageModelSession>;
}

interface LegacyWindowAi {
  languageModel?: {
    capabilities?: () => Promise<{ available?: string }>;
    create?: (options?: { systemPrompt?: string }) => Promise<ChromeLanguageModelSession>;
  };
}

function getChromeAiApi(): {
  checkAvailable: () => Promise<'readily' | 'downloadable' | 'unavailable'>;
  createSession: (systemPrompt: string) => Promise<ChromeLanguageModelSession>;
} | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    LanguageModel?: ChromeLanguageModelGlobal;
    ai?: LegacyWindowAi;
  };

  if (win.LanguageModel?.create) {
    const lm = win.LanguageModel;
    return {
      checkAvailable: async () => {
        try {
          const res = lm.availability ? await lm.availability() : 'available';
          if (res === 'available' || res === 'readily') return 'readily';
          if (res === 'after-download' || res === 'downloadable' || res === 'downloading') return 'downloadable';
          return 'unavailable';
        } catch {
          return 'unavailable';
        }
      },
      createSession: (systemPrompt: string) => lm.create!({ systemPrompt }),
    };
  }

  if (win.ai?.languageModel?.create) {
    const legacy = win.ai.languageModel;
    return {
      checkAvailable: async () => {
        try {
          const caps = legacy.capabilities ? await legacy.capabilities() : { available: 'no' };
          if (caps?.available === 'readily') return 'readily';
          if (caps?.available === 'after-download') return 'downloadable';
          return 'unavailable';
        } catch {
          return 'unavailable';
        }
      },
      createSession: (systemPrompt: string) => legacy.create!({ systemPrompt }),
    };
  }

  return null;
}

export async function probeLocalAiEnvironment(
  config: LocalAiConfig,
  langOverride?: AppLanguage,
): Promise<LocalAiProbeResult> {
  const activeLang = langOverride ?? getCurrentLanguage();
  let chromeAiAvailable = false;
  let chromeAiStatusLabel = translateBilingual(
    'לא נתמך בדפדפן זה (זמין ב-Chrome תומך AI מקומי)',
    'Not supported in this browser (available in Chrome with Built-in AI)',
    activeLang,
  );

  const chromeApi = getChromeAiApi();
  if (chromeApi) {
    const status = await chromeApi.checkAvailable();
    if (status === 'readily') {
      chromeAiAvailable = true;
      chromeAiStatusLabel = translateBilingual(
        'פעיל במכשיר (Chrome Built-in AI מוכן)',
        'Active on device (Chrome Built-in AI ready)',
        activeLang,
      );
    } else if (status === 'downloadable') {
      chromeAiStatusLabel = translateBilingual(
        'נתמך בדפדפן — המודל המקומי ממתין להורדה ברקע',
        'Supported in browser — local model awaiting background download',
        activeLang,
      );
    }
  }

  let ollamaReachable = false;
  let ollamaModels: string[] = [];
  let ollamaDiagnosticReason: LocalAiProbeResult['ollamaDiagnosticReason'] = null;
  let ollamaDiagnosticDetail: string | undefined;

  if (config.ollamaEnabled && config.ollamaUrl) {
    try {
      const controller = new AbortController();
      const tid = window.setTimeout(() => controller.abort(), 1800);
      const res = await fetch(`${config.ollamaUrl}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });
      window.clearTimeout(tid);
      if (res.ok) {
        const data = (await res.json()) as { models?: Array<{ name?: string }> };
        ollamaModels = Array.isArray(data.models)
          ? data.models.map((m) => m.name || '').filter(Boolean)
          : [];
        ollamaReachable = true;
      } else {
        ollamaDiagnosticReason = 'http-error';
        ollamaDiagnosticDetail = translateBilingual(
          `השרת החזיר קוד שגיאה ${res.status}`,
          `Server returned error status ${res.status}`,
          activeLang,
        );
      }
    } catch {
      ollamaReachable = false;
      const isHttpsPage =
        typeof window !== 'undefined' && window.location.protocol === 'https:';
      const isLocalHttpTarget = /^http:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)/i.test(
        config.ollamaUrl.trim(),
      );
      if (isHttpsPage && isLocalHttpTarget) {
        ollamaDiagnosticReason = 'blocked-https-iframe';
        ollamaDiagnosticDetail = translateBilingual(
          'הדפדפן מריץ את האפליקציה על HTTPS/iFrame ועלול לחסום פנייה ל-http://localhost, או ש-Ollama אינו פועל במחשב שלך.',
          'The app is running inside an HTTPS/iFrame context that may block http://localhost requests, or Ollama is not currently running.',
          activeLang,
        );
      } else {
        ollamaDiagnosticReason = 'unreachable';
        ollamaDiagnosticDetail = translateBilingual(
          'לא התקבלה תשובה מהכתובת. ודאו ש-Ollama מותקן ורץ ברקע עם OLLAMA_ORIGINS="*".',
          'No response from the endpoint. Verify that Ollama is installed and running with OLLAMA_ORIGINS="*".',
          activeLang,
        );
      }
    }
  }

  const activeLocalEngineLabel = ollamaReachable
    ? translateBilingual(`Ollama מקומי (${config.ollamaModel})`, `Local Ollama (${config.ollamaModel})`, activeLang)
    : chromeAiAvailable
      ? translateBilingual('AI מקומי בדפדפן', 'On-Device Browser AI', activeLang)
      : null;

  return {
    chromeAiAvailable,
    chromeAiStatusLabel,
    ollamaReachable,
    ollamaModels,
    ollamaDiagnosticReason,
    ollamaDiagnosticDetail,
    activeLocalEngineLabel,
  };
}

/**
 * Builds a concise, personalized system prompt encoding the student's
 * AgentLearningProfile & weak concepts without exposing any PII (name/email).
 */
export function buildPersonalAgentContextString(
  agentProfile: AgentLearningProfile,
  studyMastery: StudyMasteryStore,
  langOverride?: AppLanguage,
): string {
  const activeLang = langOverride ?? getCurrentLanguage();
  const isEn = activeLang === 'en';
  const insights = summarizeAgentMemoryInsights(studyMastery, activeLang);
  const parts = [
    isEn
      ? `Preferred explanation style: ${getExplanationStyleLabel(agentProfile.explanationStyle, 'en')}.`
      : `סגנון הסבר מועדף: ${getExplanationStyleLabel(agentProfile.explanationStyle, 'he')}.`,
    isEn
      ? `Preferred study pace: ${getStudyPaceLabel(agentProfile.studyPace, 'en')}.`
      : `קצב למידה מועדף: ${getStudyPaceLabel(agentProfile.studyPace, 'he')}.`,
  ];
  if (insights.weakConcepts.length > 0) {
    parts.push(
      isEn
        ? `Concepts needing reinforcement: ${insights.weakConcepts.join(', ')}.`
        : `מושגים הדורשים חיזוק: ${insights.weakConcepts.join(', ')}.`,
    );
  }
  if (insights.topErrorPatterns.length > 0) {
    parts.push(
      isEn
        ? `Watch for student error patterns: ${insights.topErrorPatterns.join('; ')}.`
        : `שים לב לדפוסי טעויות נפוצים של הסטודנט: ${insights.topErrorPatterns.join('; ')}.`,
    );
  }
  if (agentProfile.customTutorNote.trim()) {
    parts.push(
      isEn
        ? `Student personal note: ${agentProfile.customTutorNote.trim()}.`
        : `הנחיה אישית מהסטודנט: ${agentProfile.customTutorNote.trim()}.`,
    );
  }
  const memorySummary = buildPersonalMemorySummary(loadPersonalMemory(), activeLang);
  if (memorySummary) {
    parts.push(memorySummary);
  }
  return parts.join(' ');
}

function parseJsonBlock<T>(raw: string): T | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

async function callLocalLlmRaw(
  config: LocalAiConfig,
  systemPrompt: string,
  userPrompt: string,
): Promise<{ text: string; engineLabel: string } | null> {
  // 1. Try local Ollama first if enabled & configured (fast 1.2s reachability check so fallback stays instant)
  if (config.ollamaEnabled && config.ollamaUrl) {
    try {
      const pingController = new AbortController();
      const pingTid = window.setTimeout(() => pingController.abort(), 1200);
      const pingRes = await fetch(`${config.ollamaUrl}/api/tags`, {
        method: 'GET',
        signal: pingController.signal,
      });
      window.clearTimeout(pingTid);
      if (pingRes.ok) {
        const controller = new AbortController();
        const tid = window.setTimeout(() => controller.abort(), 25000);
        const res = await fetch(`${config.ollamaUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: config.ollamaModel || 'llama3.2',
            stream: false,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
        });
        window.clearTimeout(tid);
        if (res.ok) {
          const data = (await res.json()) as { message?: { content?: string }; response?: string };
          const text = data.message?.content || data.response || '';
          if (text.trim()) {
            return {
              text: text.trim(),
              engineLabel: translateBilingual(
                `Ollama מקומי (${config.ollamaModel})`,
                `Local Ollama (${config.ollamaModel})`,
              ),
            };
          }
        }
      }
    } catch {
      // Fall through silently to Chrome AI / automatic cloud AI
    }
  }

  // 2. Try Chrome Built-in AI on-device session
  const chromeApi = getChromeAiApi();
  if (chromeApi) {
    const status = await chromeApi.checkAvailable();
    if (status === 'readily') {
      let session: ChromeLanguageModelSession | null = null;
      try {
        session = await chromeApi.createSession(systemPrompt);
        const text = await session.prompt(userPrompt);
        if (text && text.trim()) {
          return {
            text: text.trim(),
            engineLabel: translateBilingual('Chrome AI מקומי במכשיר', 'On-Device Chrome AI'),
          };
        }
      } catch {
        // Fall through
      } finally {
        session?.destroy?.();
      }
    }
  }

  return null;
}

export interface LocalCompanionResult {
  headline: string;
  formula: string;
  explanation: string;
  keyTakeaway: string;
  followUpPrompts: string[];
  suggestSimulation: boolean;
  engineLabel: string;
  usageCost?: UsageCostTelemetry;
}

export async function runLocalCompanionChat(params: {
  config: LocalAiConfig;
  agentProfile: AgentLearningProfile;
  studyMastery: StudyMasteryStore;
  message: string;
  courseTitle: string;
  lectureTitle: string;
  pageNotes: string;
  handwritingDnaContext?: string;
  lang?: AppLanguage;
  skipMemoryRecord?: boolean;
}): Promise<LocalCompanionResult | null> {
  const { config, agentProfile, studyMastery, message, courseTitle, lectureTitle, pageNotes, handwritingDnaContext } = params;
  const activeLang = params.lang ?? getCurrentLanguage();
  const currentMem = loadPersonalMemory();
  let updatedMem = currentMem;
  let newlyPinnedFact: string | null = null;
  let rejectedMisconception: string | null = null;
  let misconceptionConcept: string | null = null;

  if (!params.skipMemoryRecord) {
    const rec = recordPersonalMemoryTurn(currentMem, {
      message,
      courseTitle,
      topic: lectureTitle,
    });
    updatedMem = rec.nextStore;
    newlyPinnedFact = rec.newlyPinnedFact;
    rejectedMisconception = rec.rejectedMisconception || null;
    misconceptionConcept = rec.misconceptionConcept || null;
    savePersonalMemory(updatedMem);
  } else {
    // Even when skipMemoryRecord is true (e.g. benchmark evaluation), run the skeptical gate check!
    const remMatch =
      message.trim().match(/(?:תזכור|זכור|תזכרי|חשוב שתדע|שים לב)\s*(?:ש|ל|כי|:)?\s*(.{4,160})/i) ||
      message.trim().match(/(?:remember|keep in mind|note)\s*(?:that|:)?\s*(.{4,160})/i);
    if (remMatch && remMatch[1]) {
      const claim = remMatch[1].trim().replace(/[.!?]+$/, '');
      const check = verifyUserCorrectionClaim(claim);
      if (!check.accepted) {
        rejectedMisconception = check.correctedFactOrRebuttal;
        misconceptionConcept = check.misconceptionConcept || null;
      } else {
        newlyPinnedFact = claim;
      }
    }
  }

  const isEnglishMsg =
    activeLang === 'en' ||
    (/[A-Za-z]{3,}/.test(message) && !/[\u0590-\u05FF]/.test(message));
  const replyLang: AppLanguage = isEnglishMsg ? 'en' : 'he';

  const memorySummary = buildPersonalMemorySummary(updatedMem, replyLang);
  const personalCtx = buildPersonalAgentContextString(agentProfile, studyMastery, replyLang);
  const queryClass = classifyAcademicQuery(message, pageNotes, replyLang);
  const localZeroCostTelemetry = selectOptimalModelTier({
    classification: queryClass,
    hasDeterministicSolution: true,
    hasMultimodalImage: false,
    cacheHit: true,
    inputChars: message.length + pageNotes.slice(0, 600).length,
    outputChars: 260,
  });

  // 1. Skeptical User-Correction Verification Gate: Block false mathematical claims before saving to memory!
  if (rejectedMisconception) {
    return {
      headline: isEnglishMsg
        ? 'Mathematical Verification Gate · Claim Rejected'
        : 'שער אימות מתמטי · הטענה לא נשמרה בזיכרון',
      formula: misconceptionConcept || '',
      explanation: rejectedMisconception,
      keyTakeaway: isEnglishMsg
        ? 'INK verifies mathematical and scientific claims before saving them to long-term memory.'
        : 'INK מאמת כל נוסחה וטענה מדעית לפני שמירה בזיכרון האישי כדי למנוע השתרשות טעויות.',
      followUpPrompts: isEnglishMsg
        ? ['Show me a step-by-step derivation', 'Practice this formula']
        : ['הראה לי גזירה מלאה שלב-אחר-שלב', 'תרגל אותי על הנוסחה הנכונה'],
      suggestSimulation: false,
      engineLabel: isEnglishMsg
        ? 'Skeptical Verification Gate (Local · Free)'
        : 'שער אימות ספקני (מקומי · חינמי)',
      usageCost: localZeroCostTelemetry,
    };
  }

  // 2. Instant 100% free personal memory commands (verified facts only)
  if (
    newlyPinnedFact &&
    /^(?:תזכור|זכור|תזכרי|חשוב שתדע|שים לב|remember|keep in mind|note\b)/i.test(message.trim())
  ) {
    return {
      headline: isEnglishMsg ? 'Saved to Your Personal Memory' : 'נשמר בזיכרון האישי שלך',
      formula: '',
      explanation: isEnglishMsg
        ? `Got it — I'll remember: "${newlyPinnedFact}". This is stored privately on your computer and will personalize future explanations and practice.`
        : `רשמתי לעצמי לזכור: "${newlyPinnedFact}". המידע שמור מקומית אצלך במחשב ויעזור לי להתאים לך הסברים ותרגולים גם בפעמים הבאות.`,
      keyTakeaway: isEnglishMsg
        ? `I now remember ${updatedMem.pinnedFacts.length} personal facts about you.`
        : `יש לי כעת ${updatedMem.pinnedFacts.length} פריטי זיכרון אישיים עליך.`,
      followUpPrompts: isEnglishMsg
        ? ['What do you remember about me?', 'Quiz me on this page']
        : ['מה אתה זוכר עלי?', 'תרגל אותי על הדף הנוכחי'],
      suggestSimulation: false,
      engineLabel: isEnglishMsg ? 'Local Personal Memory (Free)' : 'זיכרון אישי מקומי (חינמי)',
      usageCost: localZeroCostTelemetry,
    };
  }

  if (
    /מה\s+אתה\s+זוכר|מה\s+זכור\s+לך|מה\s+למדת\s+עלי|what\s+do\s+you\s+remember|what\s+did\s+you\s+learn\s+about\s+me/i.test(
      message,
    )
  ) {
    const factsLine =
      updatedMem.pinnedFacts.length > 0
        ? isEnglishMsg
          ? `Things you asked me to remember:\n• ${updatedMem.pinnedFacts.slice(0, 6).join('\n• ')}`
          : `דברים שביקשת שאזכור:\n• ${updatedMem.pinnedFacts.slice(0, 6).join('\n• ')}`
        : isEnglishMsg
          ? 'You haven’t pinned any personal facts yet (try: "Remember that my exam is on Tuesday").'
          : 'עדיין לא ביקשת ממני לזכור עובדות מיוחדות (אפשר לכתוב למשל: "תזכור שיש לי מבחן ביום שלישי").';
    const weakList = studyMastery.weakConcepts
      .filter((w) => !w.mastered)
      .slice(0, 3)
      .map((w) => w.concept);
    const weakLine =
      weakList.length > 0
        ? isEnglishMsg
          ? `\nTopics to strengthen: ${weakList.join(', ')}.`
          : `\nנושאים שזיהיתי שצריך לחזק: ${weakList.join(', ')}.`
        : '';
    const hwReadingsCount = updatedMem.handwritingReadings?.length || 0;
    const hwConfusionsCount = updatedMem.handwritingConfusions?.length || 0;
    const hwMemoryLine =
      hwReadingsCount > 0 || hwConfusionsCount > 0
        ? isEnglishMsg
          ? `\nHandwriting DNA memory: ${hwReadingsCount} verified handwritten notes/formulas and ${hwConfusionsCount} letter disambiguation rules remembered.`
          : `\nזיכרון טביעת כתב היד (DNA): זוכר ${hwReadingsCount} ביטויים/נוסחאות מכתב ידך ו-${hwConfusionsCount} כללי תיקון למניעת בלבול.`
        : '';
    return {
      headline: isEnglishMsg ? 'What I Remember About You' : 'מה שאני זוכר עליך עד עכשיו',
      formula: '',
      explanation: `${factsLine}${weakLine}${hwMemoryLine}`,
      keyTakeaway: isEnglishMsg
        ? 'Your memory is stored locally on your device and grows with every conversation.'
        : 'הזיכרון שלך נשמר מקומית על המחשב בלבד וגדל עם כל שיחה.',
      followUpPrompts: isEnglishMsg
        ? ['Remember that I prefer numeric examples', 'Practice my weak topic']
        : ['תזכור שאני מעדיף דוגמה מספרית', 'תרגל אותי על הנושא החלש שלי'],
      suggestSimulation: false,
      engineLabel: isEnglishMsg ? 'Local Personal Memory (Free)' : 'זיכרון אישי מקומי (חינמי)',
      usageCost: localZeroCostTelemetry,
    };
  }

  // 3. Formal Mathematical Proof Engine (strictly separates Formal Proof from Numerical Sanity Check!)
  if (queryClass.intent === 'formal-proof') {
    const proofExpr = message.trim().toLowerCase().startsWith('prove:')
      ? message.trim()
      : `prove: ${message.replace(/^(?:הוכח|הוכיחו|נמק|הראה)\s*(?:כי|ש|:)?\s*(?:לכל\s+[a-zA-Zθ]\s*(?:מתקיים)?)?\s*/i, '').trim()}`;
    const proofRes = verifyAndSolveMathEngine(proofExpr);
    if (proofRes.valid) {
      return {
        headline:
          proofRes.verificationKind === 'counterexample-disproof'
            ? isEnglishMsg
              ? 'Counterexample Found · Claim Disproved'
              : 'נמצאה דוגמה נגדית · הטענה הופרכה'
            : isEnglishMsg
              ? 'Formal Mathematical Proof + Numerical Sanity Check'
              : 'הוכחה מתמטית פורמלית + בדיקת שפיות מספרית',
        formula: proofRes.expression,
        explanation: proofRes.explanation,
        keyTakeaway: isEnglishMsg
          ? 'A numerical substitution is only a sanity check — universal validity requires a formal deductive proof.'
          : 'הצבה מספרית היא בדיקת שפיות בלבד (לא הוכחה!) — תקפות לכל ערך דורשת גזירה אלגברית/גיאומטרית פורמלית.',
        followUpPrompts: isEnglishMsg
          ? ['Test a boundary case', 'Show an application of this identity']
          : ['בדוק מקרה קצה נוסף', 'הראה יישום של הזהות הזו בתרגיל'],
        suggestSimulation: false,
        engineLabel: isEnglishMsg
          ? 'Formal Proof & Verification Engine (Local · Free)'
          : 'מנוע הוכחה ואימות פורמלי (מקומי · חינמי)',
        usageCost: localZeroCostTelemetry,
      };
    }
  }

  const hybridHits = searchHybridSemanticBM25(message, pageNotes, 4);
  const bm25Hits = hybridHits.map(({ chunk, score }) => ({ chunk, score }));
  const focusedNotes =
    bm25Hits.length > 0
      ? bm25Hits.map((h) => h.chunk).join('\n')
      : pageNotes.slice(0, 2400);

  const systemPrompt = isEnglishMsg
    ? `You are "My Personal Tutor" in Ketav-Li — a private, on-device AI study companion running locally on the student's computer.
Student profile & memory: ${personalCtx}
${handwritingDnaContext ? `Student Handwriting DNA & Page Ink Map:\n${handwritingDnaContext}` : ''}
Reply clearly and concisely in English. Return JSON with: headline, formula, explanation, keyTakeaway, followUpPrompts (array of 2 follow-up questions).`
    : `אתה "העוזר האישי שלי" באפליקציית כתב-לי — מורה פרטי אישי בעברית שרץ באופן מקומי ופרטי על המכשיר של הסטודנט.
פרופיל וזיכרון הסטודנט: ${personalCtx}
${handwritingDnaContext ? `טביעת כתב היד ומיקום הדיו בדף:\n${handwritingDnaContext}` : ''}
ענה בעברית ברורה ותמציתית. החזר JSON עם השדות: headline, formula, explanation, keyTakeaway, followUpPrompts (מערך של 2 שאלות המשך).`;

  const userPrompt = isEnglishMsg
    ? `Course: ${courseTitle}\nTopic: ${lectureTitle}\nRelevant notebook excerpts:\n${focusedNotes}${handwritingDnaContext ? `\n\nHandwriting DNA Context:\n${handwritingDnaContext}` : ''}\n\nStudent question: ${message}`
    : `קורס: ${courseTitle}\nנושא: ${lectureTitle}\nקטעים רלוונטיים מהמחברת:\n${focusedNotes}${handwritingDnaContext ? `\n\nהקשר טביעת כתב היד:\n${handwritingDnaContext}` : ''}\n\nשאלת הסטודנט: ${message}`;

  const rawRes = await callLocalLlmRaw(config, systemPrompt, userPrompt);
  if (!rawRes) {
    // 100% Free built-in smart local tutor using Hybrid Vector + BM25 RRF RAG + deterministic math/calculus/EE solver + personal memory + Handwriting DNA awareness
    if (config.routingMode === 'local-only') {
      const isHandwritingQuestion =
        /(?:כתב[\s-]?ה?יד|טביעת\s+כתב|מה\s+כתבתי|איך\s+הכתב|סגנון\s+הכתיבה|כמה\s+אותיות\s+למדת|handwriting|my\s+writing|what\s+did\s+i\s+write|my\s+dna|my\s+style)/i.test(
          message,
        );
      if (isHandwritingQuestion && handwritingDnaContext && handwritingDnaContext.trim().length > 0) {
        const cleanDnaLines = handwritingDnaContext
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('VISUAL DNA REFERENCE') && !l.startsWith('מצורף דף ייחוס'));
        return {
          headline: isEnglishMsg
            ? 'Your Personal Handwriting DNA & Page Ink'
            : 'טביעת כתב היד שלך והדיו בדף',
          formula: '',
          explanation: isEnglishMsg
            ? `Here is what I currently know about your handwriting and the ink on this page:\n• ${cleanDnaLines.join('\n• ')}`
            : `הנה מה שאני יודע כרגע על כתב היד שלך ועל מה שכתוב בדף:\n• ${cleanDnaLines.join('\n• ')}`,
          keyTakeaway: isEnglishMsg
            ? 'Your Handwriting DNA and page ink map are connected directly to Ink for reading and synthesis.'
            : 'טביעת כתב היד ומיפוי הדיו בדף מחוברים ישירות אל Ink לזיהוי ולכתיבה בסגנון שלך.',
          followUpPrompts: isEnglishMsg
            ? ['Check what I wrote on this page', 'Summarize this page in my handwriting']
            : ['בדוק מה כתבתי בדף', 'סכם לי את הדף בכתב היד שלי'],
          suggestSimulation: false,
          engineLabel: isEnglishMsg
            ? 'Local Handwriting DNA Bridge (Free)'
            : 'גשר טביעת כתב היד המקומי (חינמי)',
          usageCost: localZeroCostTelemetry,
        };
      }

      const localCalc = solveMathLocally(message);

      // Check if expression has unbound symbolic variables (e.g. "n1 + n2" without values on page)
      const isUnboundSymbolicExpr =
        !localCalc.valid &&
        /^[a-zA-Zθωτλ_0-9\s+\-*/^=()]+$/.test(message.trim()) &&
        /[a-zA-Zθωτλ]/.test(message.trim()) &&
        !/[0-9]{2,}/.test(message.trim());

      if (isUnboundSymbolicExpr) {
        return {
          headline: isEnglishMsg
            ? 'Symbolic Expression · Missing Variable Values'
            : 'ביטוי סימבולי · חסרים ערכי משתנים בדף',
          formula: message.trim(),
          explanation: isEnglishMsg
            ? `The expression "${message.trim()}" contains symbolic variables (${message.trim()}) that do not have numerical values assigned on this page. INK never guesses arbitrary constants — please specify the values (e.g., n1 = 1.0, n2 = 1.5) to compute a numerical result.`
            : `הביטוי "${message.trim()}" מכיל משתנים סימבוליים שלא הוגדרו להם ערכים מספריים בדף הנוכחי. INK לעולם לא מנחש קבועים שרירותיים — הזן את ערכי המשתנים (למשל n1 = 1.0, n2 = 1.5) כדי לחשב ערך מספרי מדויק.`,
          keyTakeaway: isEnglishMsg
            ? 'Zero hallucinated constants: variables are isolated until explicitly defined.'
            : 'אפס ניחוש קבועים: משתנים סימבוליים נשמרים מבודדים עד להגדרת ערכים מפורשת.',
          followUpPrompts: isEnglishMsg
            ? ['Calculate for n1=1, n2=1.5', 'Explain the physical meaning of these variables']
            : ['חשב עבור n1=1, n2=1.5', 'הסבר את המשמעות הפיזיקלית של המשתנים'],
          suggestSimulation: false,
          engineLabel: isEnglishMsg
            ? 'Deterministic Symbolic Verifier (Local · Free)'
            : 'מאמת סימבולי דטרמיניסטי (מקומי · חינמי)',
          usageCost: localZeroCostTelemetry,
        };
      }

      const formulaLine =
        bm25Hits
          .map((h) => h.chunk)
          .filter((c) => /[=+\-*/^√∑∫τθωλ]/.test(c))
          .slice(0, 2)
          .join(' | ') || '';
      const matchedSummary =
        bm25Hits.length > 0
          ? bm25Hits.map((h) => `• ${h.chunk}`).join('\n')
          : pageNotes.split('\n').filter(Boolean).slice(0, 3).map((l) => `• ${l}`).join('\n');
      const inkMapLine = handwritingDnaContext
        ?.split('\n')
        .find((l) => l.startsWith('מיקום כתב היד') || l.startsWith('Handwritten Ink Map'));
      const relatedWeak = studyMastery.weakConcepts.find(
        (w) => !w.mastered && (courseTitle.includes(w.courseTitle) || message.includes(w.concept)),
      );
      const personalTip = relatedWeak
        ? isEnglishMsg
          ? `\n\nPersonal tip from memory: pay special attention to "${relatedWeak.concept}".`
          : `\n\nטיפ אישי מהזיכרון שלך: כדאי לשים לב במיוחד ל-"${relatedWeak.concept}" שזוהה כנושא לחיזוק.`
        : memorySummary
          ? `\n\n(${memorySummary})`
          : '';

      return {
        headline: localCalc.valid
          ? isEnglishMsg
            ? 'Exact Verified Calculation'
            : 'פתרון מתמטי מאומת ומדויק'
          : bm25Hits.length > 0
            ? isEnglishMsg
              ? `Synthesized from Your Notebook · ${lectureTitle}`
              : `שליפה היברידית (Vector + BM25) מהמחברת · ${lectureTitle}`
            : isEnglishMsg
              ? `Local Summary · ${lectureTitle}`
              : `סיכום מקומי · ${lectureTitle}`,
        formula: localCalc.valid
          ? `${localCalc.expression} = ${localCalc.valueText}`
          : formulaLine.slice(0, 160),
        explanation: localCalc.valid
          ? `${localCalc.explanation}${personalTip}`
          : matchedSummary
            ? isEnglishMsg
              ? `Retrieved via Hybrid Semantic Vector + BM25 search from your notebook (100% local & free):\n${matchedSummary}${inkMapLine ? `\n${inkMapLine}` : ''}${personalTip}`
              : `נשלף בחיפוש סמנטי היברידי (ווקטורי + BM25) מתוך דפי המחברת שלך (100% מקומי וחינמי):\n${matchedSummary}${inkMapLine ? `\n${inkMapLine}` : ''}${personalTip}`
            : inkMapLine
              ? isEnglishMsg
                ? `I detect your handwritten ink on this page:\n• ${inkMapLine}\nConnect a free Groq/OpenRouter key or local Ollama for full visual reading, or ask me about your Handwriting DNA or math calculations.${personalTip}`
                : `זיהיתי כתב יד שלך על הדף:\n• ${inkMapLine}\nניתן לשאול אותי על טביעת כתב היד שלך, לחשב משוואות מקומית, או לחבר מפתח Groq/OpenRouter חינמי לקריאה ויזואלית מלאה.${personalTip}`
              : isEnglishMsg
                ? `Free local mode is active. Ask about any concept in your notes, your handwriting DNA, solve math equations, or say "Remember that..." to save preferences.${personalTip}`
                : `מצב מקומי חינמי פעיל. אפשר לשאול על כל מושג שכתבת במחברת, על טביעת כתב היד שלך, לחשב משוואות, או לכתוב "תזכור ש..." כדי שאזכור העדפות ותאריכי מבחנים.${personalTip}`,
        keyTakeaway: localCalc.valid
          ? isEnglishMsg
            ? `Verified deterministically: ${localCalc.valueText}`
            : `אומת דטרמיניסטית ללא שגיאות עיגול: ${localCalc.valueText}`
          : isEnglishMsg
            ? 'Runs 100% free on your computer with Hybrid Semantic Vector + BM25 retrieval.'
            : 'פועל 100% בחינם על המחשב שלך עם חיפוש סמנטי וקטורי משולב BM25.',
        followUpPrompts: isEnglishMsg
          ? ['What do you know about my handwriting?', 'What do you remember about me?']
          : ['מה אתה יודע על כתב היד שלי?', 'מה אתה זוכר עלי?'],
        suggestSimulation: /סנל|שבירה|אופטיק|snell|refract|optic/i.test(courseTitle + pageNotes),
        engineLabel: isEnglishMsg
          ? 'Local Personal AI + Hybrid Vector/BM25 (Free)'
          : 'מנוע אישי מקומי + חיפוש וקטורי היברידי (חינמי)',
        usageCost: localZeroCostTelemetry,
      };
    }
    return null;
  }

  const parsed = parseJsonBlock<{
    headline?: string;
    formula?: string;
    explanation?: string;
    keyTakeaway?: string;
    followUpPrompts?: string[];
  }>(rawRes.text);

  if (parsed && (parsed.explanation || parsed.headline)) {
    return {
      headline: parsed.headline || (isEnglishMsg ? 'Private Local Response' : 'תשובה מקומית פרטית'),
      formula: parsed.formula || '',
      explanation: parsed.explanation || rawRes.text,
      keyTakeaway: parsed.keyTakeaway || '',
      followUpPrompts: Array.isArray(parsed.followUpPrompts) ? parsed.followUpPrompts.slice(0, 3) : [],
      suggestSimulation: /סנל|שבירה|n1|n2|snell|refract/i.test(courseTitle + message + pageNotes),
      engineLabel: rawRes.engineLabel,
    };
  }

  return {
    headline: isEnglishMsg
      ? `Local Companion · ${rawRes.engineLabel}`
      : `עוזר מקומי · ${rawRes.engineLabel}`,
    formula: '',
    explanation: rawRes.text,
    keyTakeaway: '',
    followUpPrompts: isEnglishMsg
      ? ['Give a numeric example', 'Quiz me on this idea']
      : ['תן דוגמה מספרית', 'בחן אותי על הרעיון הזה'],
    suggestSimulation: /סנל|שבירה|snell|refract/i.test(courseTitle + message),
    engineLabel: rawRes.engineLabel,
  };
}

export async function generateLocalStudyPack(params: {
  config: LocalAiConfig;
  agentProfile: AgentLearningProfile;
  studyMastery: StudyMasteryStore;
  courseTitle: string;
  topicTitle: string;
  scopeLabel: string;
  contentText: string;
  weakConcepts: string[];
  lang?: AppLanguage;
}): Promise<(StudyPack & { engineLabel: string }) | null> {
  const { config, agentProfile, studyMastery, courseTitle, topicTitle, scopeLabel, contentText, weakConcepts } = params;
  const activeLang = params.lang ?? getCurrentLanguage();
  const isEn = activeLang === 'en';
  const personalCtx = buildPersonalAgentContextString(agentProfile, studyMastery, activeLang);

  const systemPrompt = isEn
    ? `You generate an Active Recall study pack in natural academic English privately on-device.
${personalCtx}
Return JSON ONLY: {"flashcards":[{"id":"c1","front":"...","back":"...","formula":"...","conceptTag":"..."}],"quickCheck":{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"...","conceptTag":"..."}}`
    : `אתה מפיק ערכת שליפה פעילה (Active Recall) בעברית באופן פרטי ומקומי.
${personalCtx}
החזר JSON בלבד: {"flashcards":[{"id":"c1","front":"...","back":"...","formula":"...","conceptTag":"..."}],"quickCheck":{"question":"...","options":["א","ב","ג","ד"],"correctIndex":0,"explanation":"...","conceptTag":"..."}}`;

  const userPrompt = isEn
    ? `Course: ${courseTitle}\nTopic: ${topicTitle}\nConcepts to reinforce: ${weakConcepts.join(', ') || topicTitle}\nContent:\n${contentText.slice(0, 2600)}`
    : `קורס: ${courseTitle}\nנושא: ${topicTitle}\nמושגים לחיזוק: ${weakConcepts.join(', ') || topicTitle}\nתוכן:\n${contentText.slice(0, 2600)}`;

  const rawRes = await callLocalLlmRaw(config, systemPrompt, userPrompt);
  if (rawRes) {
    const parsed = parseJsonBlock<{
      flashcards?: StudyPack['flashcards'];
      quickCheck?: StudyPack['quickCheck'];
    }>(rawRes.text);
    if (parsed && Array.isArray(parsed.flashcards) && parsed.flashcards.length > 0) {
      return {
        flashcards: parsed.flashcards,
        quickCheck: parsed.quickCheck || null,
        generatedAt: Date.now(),
        scopeLabel,
        engineLabel: rawRes.engineLabel,
      };
    }
  }

  // Deterministic offline extraction if strict local-only mode is active
  if (config.routingMode === 'local-only') {
    const lines = contentText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 8);
    const cards: StudyPack['flashcards'] = lines.slice(0, 4).map((line, i) => ({
      id: `local-fc-${i}`,
      front: isEn
        ? `What is the key principle or definition behind: "${line.slice(0, 48)}${line.length > 48 ? '...' : ''}"?`
        : `מה העיקרון או ההגדרה המרכזית של: "${line.slice(0, 48)}${line.length > 48 ? '...' : ''}"?`,
      back: line,
      formula: /[=∑∫√]/.test(line) ? line : '',
      conceptTag: weakConcepts[i % Math.max(1, weakConcepts.length)] || topicTitle,
    }));
    if (cards.length === 0) {
      cards.push({
        id: 'local-fc-0',
        front: isEn ? `What is the core idea of ${topicTitle}?` : `מהו הרעיון המרכזי בנושא ${topicTitle}?`,
        back: isEn
          ? `Review the core definitions and formulas in ${topicTitle} from your notebook.`
          : `חזרו על הגדרות היסוד והנוסחאות ב-${topicTitle} מתוך המחברת האישית.`,
        formula: '',
        conceptTag: topicTitle,
      });
    }
    return {
      flashcards: cards,
      quickCheck: null,
      generatedAt: Date.now(),
      scopeLabel,
      engineLabel: isEn ? 'Local Notebook Retrieval (Offline)' : 'שליפה מקומית מהמחברת (ללא ענן)',
    };
  }

  return null;
}

export async function checkPracticeWorkLocally(params: {
  config: LocalAiConfig;
  agentProfile: AgentLearningProfile;
  studyMastery: StudyMasteryStore;
  questionText: string;
  givenText: string;
  topic: string;
  expectedAnswer: string;
  studentWorkText: string;
  lang?: AppLanguage;
}): Promise<{
  isCorrect: boolean;
  headline: string;
  feedback: string;
  highlightedResult: string;
  errorType: PracticeErrorType;
  weakConcept: string;
  stepByStepCorrection: string;
  masteryDelta: number;
  engineLabel: string;
} | null> {
  const { config, agentProfile, studyMastery, questionText, givenText, topic, expectedAnswer, studentWorkText } = params;
  if (!studentWorkText.trim()) return null;

  const activeLang = params.lang ?? getCurrentLanguage();
  const isEn = activeLang === 'en';
  const personalCtx = buildPersonalAgentContextString(agentProfile, studyMastery, activeLang);
  const systemPrompt = isEn
    ? `You are Ketav-Li's private diagnostic practice grader in English. ${personalCtx}
Return JSON ONLY: {"isCorrect":boolean,"headline":"...","feedback":"...","highlightedResult":"...","errorType":"none|concept|algebra|substitution|units|incomplete","weakConcept":"...","stepByStepCorrection":"...","masteryDelta":number}`
    : `אתה בודק דיאגנוסטי פרטי בעברית של כתב-לי. ${personalCtx}
החזר JSON: {"isCorrect":boolean,"headline":"...","feedback":"...","highlightedResult":"...","errorType":"none|concept|algebra|substitution|units|incomplete","weakConcept":"...","stepByStepCorrection":"...","masteryDelta":number}`;
  const userPrompt = isEn
    ? `Question: ${questionText}\nGiven: ${givenText}\nExpected Answer: ${expectedAnswer}\nStudent Solution: ${studentWorkText}`
    : `שאלה: ${questionText}\nנתונים: ${givenText}\nתשובה מצופה: ${expectedAnswer}\nפתרון הסטודנט: ${studentWorkText}`;

  const rawRes = await callLocalLlmRaw(config, systemPrompt, userPrompt);
  if (rawRes) {
    const parsed = parseJsonBlock<{
      isCorrect?: boolean;
      headline?: string;
      feedback?: string;
      highlightedResult?: string;
      errorType?: PracticeErrorType;
      weakConcept?: string;
      stepByStepCorrection?: string;
      masteryDelta?: number;
    }>(rawRes.text);
    if (parsed && parsed.headline) {
      return {
        isCorrect: Boolean(parsed.isCorrect),
        headline: parsed.headline,
        feedback: parsed.feedback || '',
        highlightedResult: parsed.highlightedResult || expectedAnswer,
        errorType: parsed.errorType || (parsed.isCorrect ? 'none' : 'concept'),
        weakConcept: parsed.weakConcept || topic,
        stepByStepCorrection: parsed.stepByStepCorrection || '',
        masteryDelta: typeof parsed.masteryDelta === 'number' ? parsed.masteryDelta : parsed.isCorrect ? 8 : -2,
        engineLabel: rawRes.engineLabel,
      };
    }
  }

  if (config.routingMode === 'local-only') {
    const studentMath = solveMathLocally(studentWorkText);
    const expectedMath = solveMathLocally(expectedAnswer);
    const numA = parseFloat(studentMath.valueText.replace(/[^\d.-]/g, ''));
    const numB = parseFloat(expectedMath.valueText.replace(/[^\d.-]/g, ''));
    const match =
      studentMath.valid &&
      expectedMath.valid &&
      !Number.isNaN(numA) &&
      !Number.isNaN(numB) &&
      Math.abs(numA - numB) < 0.08;

    return {
      isCorrect: match,
      headline: match
        ? isEn
          ? 'Verified Locally on Device ✓'
          : 'נבדק ואומת מקומית במכשיר ✓'
        : isEn
          ? 'Local On-Device Math Check'
          : 'בדיקה מתמטית מקומית במכשיר',
      feedback: match
        ? isEn
          ? `Your result (${studentMath.valueText}) matches the expected answer! All data stayed private on your device.`
          : `התוצאה שלך (${studentMath.valueText}) תואמת לתשובה הצפויה! כל הנתונים נשארו פרטיים על המכשיר.`
        : studentMath.valid
          ? isEn
            ? `Computed locally: ${studentMath.valueText} — compare with the problem givens or connect Ollama for full step-by-step grading.`
            : `חושב מקומית: ${studentMath.valueText} — השווה לנתוני השאלה או חבר Ollama לבדיקת שלבים מילולית.`
          : isEn
            ? 'In Local-Only mode (no cloud), type a numeric expression or equation for instant checking, or enable local Ollama for handwriting grading.'
            : 'במצב מקומי בלבד (ללא ענן) הקלידו ביטוי/משוואה מספריים לבדיקה מיידית, או הפעילו Ollama מקומי לבדיקת כתב יד.',
      highlightedResult: studentMath.valid ? studentMath.valueText : expectedAnswer,
      errorType: match ? 'none' : 'incomplete',
      weakConcept: match ? '' : topic,
      stepByStepCorrection: match
        ? isEn
          ? 'Accurate calculation steps!'
          : 'דרך חישוב מדויקת!'
        : isEn
          ? `Target to verify: ${expectedAnswer}`
          : `יעד לבדיקה: ${expectedAnswer}`,
      masteryDelta: match ? 8 : 0,
      engineLabel: isEn ? 'Local Check (Offline)' : 'בדיקה מקומית (ללא ענן)',
    };
  }

  return null;
}

export async function generateLocalPracticeQuestion(params: {
  config: LocalAiConfig;
  agentProfile: AgentLearningProfile;
  studyMastery: StudyMasteryStore;
  courseTitle: string;
  topic: string;
  pageNotes: string;
  difficulty: PracticeDifficulty;
  targetWeakConcept?: string;
  lang?: AppLanguage;
}): Promise<{
  questionText: string;
  givenText: string;
  conceptTag: string;
  difficulty: PracticeDifficulty;
  expectedSteps: string[];
  finalAnswer: string;
  n1: number;
  n2: number;
  angleDeg: number;
  hasOpticsDiagram: boolean;
  hint: string;
  hintSteps: string[];
} | null> {
  const { config, agentProfile, studyMastery, courseTitle, topic, pageNotes, difficulty, targetWeakConcept } = params;
  const activeLang = params.lang ?? getCurrentLanguage();
  const isEn = activeLang === 'en';
  const personalCtx = buildPersonalAgentContextString(agentProfile, studyMastery, activeLang);
  const systemPrompt = isEn
    ? `You author academic practice problems in English locally on-device. ${personalCtx}
Return JSON ONLY with fields: questionText, givenText, conceptTag, difficulty, expectedSteps (array), finalAnswer, n1, n2, angleDeg, hasOpticsDiagram, hint, hintSteps (array of 3 hints).`
    : `אתה מחבר שאלות תרגול אקדמיות בעברית באופן מקומי על המכשיר. ${personalCtx}
החזר JSON בלבד עם השדות: questionText, givenText, conceptTag, difficulty, expectedSteps (מערך), finalAnswer, n1, n2, angleDeg, hasOpticsDiagram, hint, hintSteps (מערך 3 רמזים).`;
  const userPrompt = isEn
    ? `Course: ${courseTitle}\nTopic: ${topic}\nWeakness Focus: ${targetWeakConcept || topic}\nDifficulty: ${difficulty}\nNotes:\n${pageNotes.slice(0, 1800)}`
    : `קורס: ${courseTitle}\nנושא: ${topic}\nמיקוד חולשה: ${targetWeakConcept || topic}\nרמה: ${difficulty}\nהערות:\n${pageNotes.slice(0, 1800)}`;

  const rawRes = await callLocalLlmRaw(config, systemPrompt, userPrompt);
  if (!rawRes) return null;
  const parsed = parseJsonBlock<{
    questionText?: string;
    givenText?: string;
    conceptTag?: string;
    difficulty?: PracticeDifficulty;
    expectedSteps?: string[];
    finalAnswer?: string;
    n1?: number;
    n2?: number;
    angleDeg?: number;
    hasOpticsDiagram?: boolean;
    hint?: string;
    hintSteps?: string[];
  }>(rawRes.text);
  if (!parsed?.questionText || !parsed?.finalAnswer) return null;

  return {
    questionText: parsed.questionText,
    givenText: parsed.givenText || '',
    conceptTag: parsed.conceptTag || targetWeakConcept || topic,
    difficulty: parsed.difficulty || difficulty,
    expectedSteps: Array.isArray(parsed.expectedSteps) ? parsed.expectedSteps : [],
    finalAnswer: parsed.finalAnswer,
    n1: typeof parsed.n1 === 'number' ? parsed.n1 : 1,
    n2: typeof parsed.n2 === 'number' ? parsed.n2 : 1.5,
    angleDeg: typeof parsed.angleDeg === 'number' ? parsed.angleDeg : 40,
    hasOpticsDiagram: Boolean(parsed.hasOpticsDiagram),
    hint:
      parsed.hint ||
      (isEn
        ? 'Break the question down into given values and a connecting formula.'
        : 'פרקו את השאלה לנתונים ונוסחה מקשרת.'),
    hintSteps: Array.isArray(parsed.hintSteps) ? parsed.hintSteps : [],
  };
}
