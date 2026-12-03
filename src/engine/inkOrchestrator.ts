import type { AppLanguage } from '../i18n/LanguageContext';
import type { AgentSourceKind } from '../types';
import {
  runLocalCompanionChat,
  type LocalAiConfig,
} from './localAiEngine';

export type LocalCompanionChatResult = NonNullable<Awaited<ReturnType<typeof runLocalCompanionChat>>>;
import type { AgentLearningProfile } from './privacyVault';
import type { StudyMasteryStore } from './studyMastery';
import {
  AiProviderError,
  buildRoutedDirectProviderChain,
  isDirectProvider,
  runDirectProviderInkChat,
  type DirectInkChatResponse,
  type UserAiProviderConfig,
} from './userAiProviders';

export type InkActionType = 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';

/**
 * Decides whether the full page handwriting image (and Handwriting DNA specimen sheet)
 * should be attached to an Ink request.
 *
 * Attaching a full-page image forces Vision routing (often a 1-model chain with no deep
 * reasoning fallback). Therefore we attach it ONLY when:
 *  - The page actually has handwritten ink strokes, AND
 *  - No explicit lasso crop or attached image is already supplied, AND
 *  - Either the action is `check` (inspect student's written work) OR the user's message
 *    explicitly references handwriting, their written solution, a diagram/sketch, or the page.
 */
export function shouldAttachPageImage(opts: {
  message: string;
  actionType: InkActionType;
  hasPageInkStrokes: boolean;
  hasLasso: boolean;
  hasAttachmentImage: boolean;
  hasSparseTypedNotes?: boolean;
}): boolean {
  if (!opts.hasPageInkStrokes || opts.hasLasso || opts.hasAttachmentImage) {
    return false;
  }
  if (opts.actionType === 'check') {
    return true;
  }
  const msg = (opts.message || '').trim();
  if (!msg) return false;

  const visualOrHandwritingHe =
    /(?:כתב[\s-]?ה?יד|מה\s+כתבתי|שכתבתי|פתרון\s+שלי|הפתרון\s+שלי|תבדוק\s+את|בדוק\s+את|בדקי\s+את|קרא\s+את|פענח|שרטוט|תרשים|ציור|גרף\s+שציירתי|על\s+הדף|בדף\s+הזה|במחברת\s+שלי)/iu;
  const visualOrHandwritingEn =
    /\b(?:handwrit(?:ing|ten)|what\s+i\s+wrote|my\s+(?:solution|work|answer|notes|writing|drawing|sketch|diagram)|check\s+my|read\s+my|transcribe|on\s+(?:the|this)\s+page|diagram\s+i\s+drew|sketch)\b/i;

  if (visualOrHandwritingHe.test(msg) || visualOrHandwritingEn.test(msg)) {
    return true;
  }

  // When the page has handwritten ink strokes and little/no typed text, natural deictic
  // requests ("תפתור את זה", "מה כתוב פה", "solve this") refer directly to the written ink.
  if (opts.hasSparseTypedNotes) {
    const deicticHe = /(?:תפתור|פתור|תסביר|הסבר|מה\s+כתוב|מה\s+יש\s+(?:פה|כאן)|את\s+זה|כאן|פה)/iu;
    const deicticEn = /\b(?:solve\s+this|explain\s+this|what(?:'s|\s+is)\s+(?:here|written)|help\s+with\s+this|check\s+this)\b/i;
    if (deicticHe.test(msg) || deicticEn.test(msg)) {
      return true;
    }
  }

  return false;
}

/**
 * Detects whether an error represents an explicit user cancellation (AbortSignal).
 */
export function isUserAbortedError(err: unknown): boolean {
  if (err instanceof AiProviderError && err.code === 'aborted') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

export interface OrchestrateNotebookChatParams {
  userAiConfig: UserAiProviderConfig;
  localConfig: LocalAiConfig;
  agentProfile: AgentLearningProfile;
  studyMastery: StudyMasteryStore;
  lang: AppLanguage;
  message: string;
  actionType: InkActionType;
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
  onStreamPreview?: (previewText: string) => void;
  signal?: AbortSignal;
}

export type OrchestrateNotebookChatResult =
  | {
      source: 'direct';
      directResponse: DirectInkChatResponse;
    }
  | {
      source: 'local';
      localResponse: LocalCompanionChatResult;
      cloudFallbackNotice?: string;
    };

/**
 * Unified INK chat orchestrator:
 * 1. Respects `local-only` privacy mode (blocks external cloud providers, allows local Ollama).
 * 2. Runs the routed Direct BYOK provider chain with AbortSignal support.
 * 3. If all cloud providers fail (and the user did not cancel), falls back seamlessly to
 *    the deterministic Local Companion Engine with a clear fallback notice.
 */
export async function orchestrateNotebookChat(
  params: OrchestrateNotebookChatParams,
): Promise<OrchestrateNotebookChatResult> {
  const { userAiConfig, localConfig, lang } = params;
  const isLocalOnly = localConfig.routingMode === 'local-only';
  const isFirebaseHybrid =
    userAiConfig.activeProvider === 'firebase-hybrid' && typeof window !== 'undefined';
  const activeIsDirect = isDirectProvider(userAiConfig.activeProvider);
  const canUseDirect =
    isFirebaseHybrid ||
    (activeIsDirect && (!isLocalOnly || userAiConfig.activeProvider === 'ollama'));

  let cloudFallbackNotice: string | undefined;

  if (canUseDirect) {
    // Only primary images require Vision routing; handwritingDnaSpecimenImage is a reference
    // sheet attached exclusively alongside a primary page/lasso/attachment image.
    const hasAnyImage = Boolean(
      params.lassoImageBase64 ||
        params.pageHandwritingImageBase64 ||
        params.attachmentImageBase64,
    );
    const routedChain = buildRoutedDirectProviderChain(userAiConfig, {
      actionType: params.actionType,
      hasImage: hasAnyImage,
      message: params.message,
      pageContext: params.pageNotes.slice(0, 600),
    });
    const routedCreds = routedChain[0] ?? null;

    if (routedCreds) {
      try {
        const directResponse = await runDirectProviderInkChat({
          provider: routedCreds.provider,
          apiKey: routedCreds.apiKey,
          model: routedCreds.model,
          baseUrl: routedCreds.baseUrl,
          routedReason: routedCreds.routedReason,
          fallbackChain: routedChain.slice(1),
          onStreamPreview: params.onStreamPreview,
          signal: params.signal,
          routingMode: localConfig.routingMode,
          lang,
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
          pageHandwritingImageBase64: params.pageHandwritingImageBase64,
          attachmentImageBase64: params.attachmentImageBase64,
          attachmentText: params.attachmentText,
          studyMasterySummary: params.studyMasterySummary,
          handwritingDnaContext: params.handwritingDnaContext,
          handwritingDnaSpecimenImage: params.handwritingDnaSpecimenImage,
        });
        return { source: 'direct', directResponse };
      } catch (err) {
        if (isUserAbortedError(err)) {
          throw err;
        }
        // If cloud-only mode is explicitly selected, surface the provider error directly
        if (localConfig.routingMode === 'cloud-only') {
          throw err;
        }
        const reason = err instanceof Error ? err.message : String(err);
        cloudFallbackNotice =
          lang === 'en'
            ? `Cloud AI unavailable (${reason}) — answered using Local Offline Engine.`
            : `ספק ה-AI בענן לא היה זמין (${reason}) — עברתי אוטומטית למנוע המקומי.`;
      }
    }
  }

  // Fallback or local-only path: run local companion engine.
  // Once we reach this stage (either activeProvider is 'local' or cloud failed),
  // force routingMode: 'local-only' so the deterministic local companion always responds.
  const effectiveLocalConfig: LocalAiConfig = {
    ...localConfig,
    routingMode: 'local-only',
  };

  const localResponse = await runLocalCompanionChat({
    config: effectiveLocalConfig,
    agentProfile: params.agentProfile,
    studyMastery: params.studyMastery,
    message: params.message,
    courseTitle: params.courseTitle,
    lectureTitle: params.lectureTitle,
    pageNotes: params.pageNotes,
    handwritingDnaContext: params.handwritingDnaContext,
    skipMemoryRecord: true,
  });

  if (localResponse) {
    return { source: 'local', localResponse, cloudFallbackNotice };
  }

  throw new Error(
    cloudFallbackNotice ||
      (lang === 'en'
        ? 'No AI provider responded. Check your API key or Local AI settings.'
        : 'לא התקבלה תשובה מאף ספק AI. בדקו את מפתח ה-API או את הגדרות ה-AI המקומי.'),
  );
}
