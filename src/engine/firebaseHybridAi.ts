import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  type AI,
  type HybridParams,
  type InlineDataPart,
  type Part,
} from 'firebase/ai';
import { getFirebaseAiInstance, isAppCheckActive } from '../firebase';
import type { AiRoutingMode } from './localAiEngine';

export type HybridModeOverride =
  | 'auto'
  | 'prefer_on_device'
  | 'only_on_device'
  | 'prefer_in_cloud'
  | 'only_in_cloud';

export interface HybridPolicyInput {
  routingMode?: AiRoutingMode;
  modeOverride?: HybridModeOverride;
  hasImages?: boolean;
  promptCharLength: number;
  isDeepStemProof?: boolean;
}

export interface HybridPolicyDecision {
  mode: InferenceMode;
  cloudModel: string;
  reason: 'privacy-local-only' | 'cloud-only' | 'multimodal-vision' | 'long-context-cloud' | 'deep-stem-cloud' | 'on-device-first' | 'manual-override';
}

export interface HybridInferenceTelemetry {
  onDeviceCount: number;
  inCloudCount: number;
  lastSource: InferenceSource | null;
  lastMode: InferenceMode | null;
  lastLatencyMs: number | null;
  nanoStatus: 'unknown' | 'ready' | 'downloadable' | 'downloading' | 'unavailable';
  nanoDownloadPct: number | null;
  modeOverride: HybridModeOverride;
  appCheckActive: boolean;
}

export const HYBRID_LONG_DOCUMENT_CHAR_THRESHOLD = 6_000;
const HYBRID_OVERRIDE_STORAGE_KEY = 'ketavli_firebase_hybrid_override_v1';
const HYBRID_TELEMETRY_EVENT = 'ketavli:hybrid-telemetry-changed';

function loadInitialModeOverride(): HybridModeOverride {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(HYBRID_OVERRIDE_STORAGE_KEY);
    if (
      raw === 'auto' ||
      raw === 'prefer_on_device' ||
      raw === 'only_on_device' ||
      raw === 'prefer_in_cloud' ||
      raw === 'only_in_cloud'
    ) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

let telemetryState: HybridInferenceTelemetry = {
  onDeviceCount: 0,
  inCloudCount: 0,
  lastSource: null,
  lastMode: null,
  lastLatencyMs: null,
  nanoStatus: 'unknown',
  nanoDownloadPct: null,
  modeOverride: loadInitialModeOverride(),
  appCheckActive: false,
};

let deviceModelInitialized = false;

function emitTelemetryChange(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(HYBRID_TELEMETRY_EVENT));
  }
}

export function getHybridTelemetry(): HybridInferenceTelemetry {
  return {
    ...telemetryState,
    appCheckActive: isAppCheckActive(),
  };
}

export function resetHybridTelemetryForTests(): void {
  telemetryState = {
    onDeviceCount: 0,
    inCloudCount: 0,
    lastSource: null,
    lastMode: null,
    lastLatencyMs: null,
    nanoStatus: 'unknown',
    nanoDownloadPct: null,
    modeOverride: 'auto',
    appCheckActive: false,
  };
  deviceModelInitialized = false;
}

export function setHybridModeOverride(override: HybridModeOverride): HybridInferenceTelemetry {
  telemetryState = { ...telemetryState, modeOverride: override };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HYBRID_OVERRIDE_STORAGE_KEY, override);
    } catch {
      // ignore storage errors
    }
  }
  emitTelemetryChange();
  return getHybridTelemetry();
}

export function subscribeHybridTelemetry(
  listener: (state: HybridInferenceTelemetry) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener(getHybridTelemetry());
  window.addEventListener(HYBRID_TELEMETRY_EVENT, handler);
  return () => window.removeEventListener(HYBRID_TELEMETRY_EVENT, handler);
}

/**
 * Probes Chrome's built-in Prompt API (`window.LanguageModel`) to report live
 * Gemini Nano 4 on-device readiness without requiring user interaction.
 */
export async function probeChromeGeminiNanoStatus(): Promise<HybridInferenceTelemetry['nanoStatus']> {
  if (typeof window === 'undefined') return 'unavailable';
  try {
    const win = window as unknown as {
      LanguageModel?: { availability?: () => Promise<string> };
      ai?: { languageModel?: { capabilities?: () => Promise<{ available?: string }> } };
    };
    if (win.LanguageModel?.availability) {
      const status = await win.LanguageModel.availability();
      if (status === 'available' || status === 'readily') {
        telemetryState = { ...telemetryState, nanoStatus: 'ready' };
      } else if (status === 'downloadable' || status === 'after-download') {
        telemetryState = { ...telemetryState, nanoStatus: 'downloadable' };
      } else if (status === 'downloading') {
        telemetryState = { ...telemetryState, nanoStatus: 'downloading' };
      } else {
        telemetryState = { ...telemetryState, nanoStatus: 'unavailable' };
      }
      emitTelemetryChange();
      return telemetryState.nanoStatus;
    }
    if (win.ai?.languageModel?.capabilities) {
      const caps = await win.ai.languageModel.capabilities();
      const status = caps?.available || 'no';
      telemetryState = {
        ...telemetryState,
        nanoStatus:
          status === 'readily'
            ? 'ready'
            : status === 'after-download'
              ? 'downloadable'
              : 'unavailable',
      };
      emitTelemetryChange();
      return telemetryState.nanoStatus;
    }
  } catch {
    // ignore browser API probe errors
  }
  telemetryState = { ...telemetryState, nanoStatus: 'unavailable' };
  emitTelemetryChange();
  return 'unavailable';
}

/**
 * Deterministic Hybrid Inference routing policy BEFORE SDK dispatch:
 * - Enforces `ONLY_ON_DEVICE` when `routingMode === 'local-only'` (strict privacy guarantee).
 * - Uses `PREFER_ON_DEVICE` for fast, private, $0 on-device Gemini Nano 4 tasks (notes summaries,
 *   Socratic hints, flashcards, quick Ink questions) with seamless Firebase Cloud fallback.
 * - Uses `PREFER_IN_CLOUD` for multimodal handwriting images, long multi-page PDFs (>6k chars),
 *   and heavy formal proofs.
 */
export function selectFirebaseHybridMode(input: HybridPolicyInput): HybridPolicyDecision {
  // 1. Privacy lock ALWAYS wins — never transmit to cloud when user enabled Local-Only mode
  if (input.routingMode === 'local-only') {
    return {
      mode: InferenceMode.ONLY_ON_DEVICE,
      cloudModel: 'gemini-2.5-flash',
      reason: 'privacy-local-only',
    };
  }

  if (input.routingMode === 'cloud-only') {
    return {
      mode: InferenceMode.ONLY_IN_CLOUD,
      cloudModel: input.isDeepStemProof ? 'gemini-2.5-pro' : 'gemini-2.5-flash',
      reason: 'cloud-only',
    };
  }

  const effOverride = input.modeOverride ?? telemetryState.modeOverride;
  if (effOverride && effOverride !== 'auto') {
    const map: Record<Exclude<HybridModeOverride, 'auto'>, InferenceMode> = {
      prefer_on_device: InferenceMode.PREFER_ON_DEVICE,
      only_on_device: InferenceMode.ONLY_ON_DEVICE,
      prefer_in_cloud: InferenceMode.PREFER_IN_CLOUD,
      only_in_cloud: InferenceMode.ONLY_IN_CLOUD,
    };
    return {
      mode: map[effOverride],
      cloudModel: input.isDeepStemProof ? 'gemini-2.5-pro' : 'gemini-2.5-flash',
      reason: 'manual-override',
    };
  }

  // 2. Multimodal images (handwriting crops + Biometric DNA specimen sheets) route to Cloud Gemini Vision
  if (input.hasImages) {
    return {
      mode: InferenceMode.PREFER_IN_CLOUD,
      cloudModel: 'gemini-2.5-flash',
      reason: 'multimodal-vision',
    };
  }

  // 3. Long documents / multi-page lecture PDFs hand off to Cloud Gemini's 1M context window
  if (input.promptCharLength > HYBRID_LONG_DOCUMENT_CHAR_THRESHOLD) {
    return {
      mode: InferenceMode.PREFER_IN_CLOUD,
      cloudModel: 'gemini-2.5-flash',
      reason: 'long-context-cloud',
    };
  }

  // 4. Heavy formal STEM derivations prefer Cloud Pro/Flash while falling back to On-Device if offline
  if (input.isDeepStemProof) {
    return {
      mode: InferenceMode.PREFER_IN_CLOUD,
      cloudModel: 'gemini-2.5-flash',
      reason: 'deep-stem-cloud',
    };
  }

  // 5. Default Hybrid sweet spot: run on-device on Gemini Nano 4 when available, seamlessly fall back to Cloud!
  return {
    mode: InferenceMode.PREFER_ON_DEVICE,
    cloudModel: 'gemini-2.5-flash',
    reason: 'on-device-first',
  };
}

export function buildFirebaseHybridParams(params: {
  decision: HybridPolicyDecision;
  systemPrompt?: string;
  maxOutputTokens?: number;
  expectJson?: boolean;
}): HybridParams {
  const { decision, systemPrompt, maxOutputTokens, expectJson } = params;
  return {
    mode: decision.mode,
    inCloudParams: {
      model: decision.cloudModel,
      ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
      generationConfig: {
        temperature: 0.25,
        ...(maxOutputTokens ? { maxOutputTokens } : {}),
        ...(expectJson ? { responseMimeType: 'application/json' } : {}),
      },
    },
  };
}

export function recordHybridTelemetryOutcome(params: {
  source: InferenceSource;
  mode: InferenceMode;
  latencyMs: number;
}): HybridInferenceTelemetry {
  const isOnDevice = params.source === InferenceSource.ON_DEVICE;
  telemetryState = {
    ...telemetryState,
    onDeviceCount: telemetryState.onDeviceCount + (isOnDevice ? 1 : 0),
    inCloudCount: telemetryState.inCloudCount + (isOnDevice ? 0 : 1),
    lastSource: params.source,
    lastMode: params.mode,
    lastLatencyMs: Math.max(1, Math.round(params.latencyMs)),
    nanoStatus: isOnDevice ? 'ready' : telemetryState.nanoStatus,
  };
  emitTelemetryChange();
  return getHybridTelemetry();
}

export function formatHybridSourceBadge(
  source: InferenceSource | undefined,
  lang: 'he' | 'en',
): string {
  if (source === InferenceSource.ON_DEVICE) {
    return lang === 'en'
      ? '⚡ On-Device · Gemini Nano (Firebase Hybrid)'
      : '⚡ על המכשיר · Gemini Nano (Firebase Hybrid)';
  }
  return lang === 'en'
    ? '☁️ Cloud · Gemini 2.5 (Firebase Hybrid)'
    : '☁️ ענן · Gemini 2.5 (Firebase Hybrid)';
}

/**
 * Explicitly warms up / downloads Chrome's on-device Gemini Nano 4 model via
 * `GenerativeModel.initializeDeviceModel` (must be called from a user gesture).
 */
export async function warmupFirebaseOnDeviceModel(
  onProgress?: (pct: number) => void,
  aiOverride?: AI | null,
): Promise<boolean> {
  const ai = aiOverride ?? getFirebaseAiInstance();
  if (!ai) return false;
  try {
    const model = getGenerativeModel(ai, {
      mode: InferenceMode.PREFER_ON_DEVICE,
      inCloudParams: { model: 'gemini-2.5-flash' },
    });
    await model.initializeDeviceModel((progressValue) => {
      const pct = Math.round(Math.max(0, Math.min(1, progressValue)) * 100);
      telemetryState = {
        ...telemetryState,
        nanoStatus: pct >= 100 ? 'ready' : 'downloading',
        nanoDownloadPct: pct,
      };
      emitTelemetryChange();
      onProgress?.(pct);
    });
    deviceModelInitialized = true;
    telemetryState = { ...telemetryState, nanoStatus: 'ready', nanoDownloadPct: 100 };
    emitTelemetryChange();
    return true;
  } catch {
    await probeChromeGeminiNanoStatus();
    return false;
  }
}

export interface RunFirebaseHybridParams {
  systemPrompt: string;
  userPrompt: string;
  parsedImages?: Array<{ mimeType: string; base64: string }>;
  maxTokens?: number;
  expectJson?: boolean;
  routingMode?: AiRoutingMode;
  isDeepStemProof?: boolean;
  signal?: AbortSignal;
  onStreamDelta?: (deltaText: string) => void;
  onUsage?: (usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    source: 'provider';
  }) => void;
  aiOverride?: AI | null;
}

export interface RunFirebaseHybridResult {
  text: string;
  inferenceSource: InferenceSource;
  decision: HybridPolicyDecision;
  latencyMs: number;
}

/**
 * Executes a Hybrid Inference request through the official `firebase/ai` SDK:
 * - Runs on-device with Chrome's Gemini Nano 4 when available (`PREFER_ON_DEVICE` / `ONLY_ON_DEVICE`).
 * - Seamlessly falls back to Firebase Cloud Gemini (`IN_CLOUD`) when Nano is unavailable or when
 *   multimodal handwriting / long-document context is required.
 */
export async function runFirebaseHybridInference(
  params: RunFirebaseHybridParams,
): Promise<RunFirebaseHybridResult> {
  const ai = params.aiOverride ?? getFirebaseAiInstance();
  if (!ai) {
    throw new Error('Firebase AI Logic instance is not initialized.');
  }

  const images = params.parsedImages || [];
  const combinedPromptForDevice = params.systemPrompt
    ? `${params.systemPrompt}\n\n${params.userPrompt}`
    : params.userPrompt;

  const decision = selectFirebaseHybridMode({
    routingMode: params.routingMode,
    hasImages: images.length > 0,
    promptCharLength: combinedPromptForDevice.length,
    isDeepStemProof: params.isDeepStemProof,
  });

  const hybridParams = buildFirebaseHybridParams({
    decision,
    systemPrompt: params.systemPrompt,
    maxOutputTokens: params.maxTokens,
    expectJson: params.expectJson,
  });

  const model = getGenerativeModel(ai, hybridParams);

  // Initialize on-device model when targeting on-device inference so Chrome's Gemini Nano
  // adapter is ready before dispatch (per Firebase AI Logic Web SDK specification).
  if (
    !deviceModelInitialized &&
    typeof window !== 'undefined' &&
    (decision.mode === InferenceMode.PREFER_ON_DEVICE ||
      decision.mode === InferenceMode.ONLY_ON_DEVICE)
  ) {
    try {
      await model.initializeDeviceModel((progress) => {
        const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
        telemetryState = {
          ...telemetryState,
          nanoStatus: pct >= 100 ? 'ready' : 'downloading',
          nanoDownloadPct: pct,
        };
        emitTelemetryChange();
      });
      deviceModelInitialized = true;
    } catch (initErr) {
      if (decision.mode === InferenceMode.ONLY_ON_DEVICE) {
        throw initErr;
      }
      // For PREFER_ON_DEVICE, allow `generateContent` to seamlessly fall back to Firebase Cloud
    }
  }

  const parts: Array<string | Part> = images.map(
    (img): InlineDataPart => ({
      type: 'inlineData',
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64,
      },
    }),
  );
  // Include systemPrompt inline when running on-device so Gemini Nano receives full instructions
  parts.push(
    decision.mode === InferenceMode.PREFER_ON_DEVICE ||
      decision.mode === InferenceMode.ONLY_ON_DEVICE
      ? combinedPromptForDevice
      : params.userPrompt,
  );

  const startedAt = Date.now();
  const reqOpts = params.signal ? { signal: params.signal } : undefined;

  if (typeof params.onStreamDelta === 'function') {
    const streamRes = await model.generateContentStream(parts, reqOpts);
    let accumulated = '';
    for await (const chunk of streamRes.stream) {
      let piece = '';
      try {
        piece = chunk.text();
      } catch {
        piece = '';
      }
      if (piece) {
        accumulated += piece;
        params.onStreamDelta(piece);
      }
    }
    const finalResp = await streamRes.response;
    const finalText = accumulated || (() => {
      try {
        return finalResp.text();
      } catch {
        return '';
      }
    })();
    const source = finalResp.inferenceSource || InferenceSource.IN_CLOUD;
    const latencyMs = Date.now() - startedAt;
    recordHybridTelemetryOutcome({ source, mode: decision.mode, latencyMs });

    if (params.onUsage && finalResp.usageMetadata) {
      const promptTokens = finalResp.usageMetadata.promptTokenCount || 0;
      const completionTokens = finalResp.usageMetadata.candidatesTokenCount || 0;
      params.onUsage({
        promptTokens,
        completionTokens,
        totalTokens: finalResp.usageMetadata.totalTokenCount || promptTokens + completionTokens,
        source: 'provider',
      });
    }

    return {
      text: finalText,
      inferenceSource: source,
      decision,
      latencyMs,
    };
  }

  const result = await model.generateContent(parts, reqOpts);
  const response = result.response;
  const text = response.text();
  const source = response.inferenceSource || InferenceSource.IN_CLOUD;
  const latencyMs = Date.now() - startedAt;
  recordHybridTelemetryOutcome({ source, mode: decision.mode, latencyMs });

  if (params.onUsage && response.usageMetadata) {
    const promptTokens = response.usageMetadata.promptTokenCount || 0;
    const completionTokens = response.usageMetadata.candidatesTokenCount || 0;
    params.onUsage({
      promptTokens,
      completionTokens,
      totalTokens: response.usageMetadata.totalTokenCount || promptTokens + completionTokens,
      source: 'provider',
    });
  }

  return {
    text,
    inferenceSource: source,
    decision,
    latencyMs,
  };
}
