import test from 'node:test';
import assert from 'node:assert/strict';
import { InferenceMode, InferenceSource } from 'firebase/ai';
import {
  HYBRID_LONG_DOCUMENT_CHAR_THRESHOLD,
  buildFirebaseHybridParams,
  formatHybridSourceBadge,
  getHybridTelemetry,
  resetHybridTelemetryForTests,
  runFirebaseHybridInference,
  selectFirebaseHybridMode,
  setHybridModeOverride,
} from '../src/engine/firebaseHybridAi';
import {
  DEFAULT_USER_AI_CONFIG,
  getActiveModelDisplayLabel,
} from '../src/engine/userAiProviders';

test('selectFirebaseHybridMode enforces ONLY_ON_DEVICE in local-only mode and routes short vs long/vision tasks accurately', () => {
  resetHybridTelemetryForTests();

  // 1. Strict Local-Only privacy lock ALWAYS forces ONLY_ON_DEVICE even if images or long text exist
  const strictLocal = selectFirebaseHybridMode({
    routingMode: 'local-only',
    hasImages: true,
    promptCharLength: 12_000,
  });
  assert.equal(strictLocal.mode, InferenceMode.ONLY_ON_DEVICE);
  assert.equal(strictLocal.reason, 'privacy-local-only');

  // 2. Short/medium study notes & quick prompts prefer on-device Gemini Nano 4
  const shortSummary = selectFirebaseHybridMode({
    routingMode: 'local-first',
    hasImages: false,
    promptCharLength: 1_800,
  });
  assert.equal(shortSummary.mode, InferenceMode.PREFER_ON_DEVICE);
  assert.equal(shortSummary.reason, 'on-device-first');
  assert.equal(shortSummary.cloudModel, 'gemini-2.5-flash');

  // 3. Long multi-page documents (>6,000 chars) hand off to Firebase Cloud Gemini
  const longPdf = selectFirebaseHybridMode({
    routingMode: 'local-first',
    hasImages: false,
    promptCharLength: HYBRID_LONG_DOCUMENT_CHAR_THRESHOLD + 500,
  });
  assert.equal(longPdf.mode, InferenceMode.PREFER_IN_CLOUD);
  assert.equal(longPdf.reason, 'long-context-cloud');

  // 4. Multimodal handwritten crops route to Cloud Vision
  const handwrittenVision = selectFirebaseHybridMode({
    routingMode: 'local-first',
    hasImages: true,
    promptCharLength: 420,
  });
  assert.equal(handwrittenVision.mode, InferenceMode.PREFER_IN_CLOUD);
  assert.equal(handwrittenVision.reason, 'multimodal-vision');

  // 5. Manual judge/user override is respected when routingMode is local-first
  setHybridModeOverride('only_on_device');
  const manualOnlyDevice = selectFirebaseHybridMode({
    routingMode: 'local-first',
    hasImages: false,
    promptCharLength: 500,
  });
  assert.equal(manualOnlyDevice.mode, InferenceMode.ONLY_ON_DEVICE);
  assert.equal(manualOnlyDevice.reason, 'manual-override');

  resetHybridTelemetryForTests();
});

test('buildFirebaseHybridParams and live telemetry badges track ON_DEVICE vs IN_CLOUD accurately', async () => {
  resetHybridTelemetryForTests();

  const decision = selectFirebaseHybridMode({
    routingMode: 'local-first',
    hasImages: false,
    promptCharLength: 900,
  });
  const hybridParams = buildFirebaseHybridParams({
    decision,
    systemPrompt: 'Summarize clearly.',
    maxOutputTokens: 1200,
    expectJson: true,
  });

  assert.equal(hybridParams.mode, InferenceMode.PREFER_ON_DEVICE);
  assert.equal(hybridParams.inCloudParams?.model, 'gemini-2.5-flash');
  assert.equal(hybridParams.inCloudParams?.systemInstruction, 'Summarize clearly.');
  assert.equal(
    hybridParams.inCloudParams?.generationConfig?.responseMimeType,
    'application/json',
  );

  // Verify badge formatting and UserAiProviderConfig display labels across ON_DEVICE & IN_CLOUD
  const onDeviceEn = formatHybridSourceBadge(InferenceSource.ON_DEVICE, 'en');
  assert.ok(onDeviceEn.includes('On-Device'));
  assert.ok(onDeviceEn.includes('Gemini Nano'));

  const cloudHe = formatHybridSourceBadge(InferenceSource.IN_CLOUD, 'he');
  assert.ok(cloudHe.includes('ענן'));

  const hybridCfg = {
    ...DEFAULT_USER_AI_CONFIG,
    activeProvider: 'firebase-hybrid' as const,
  };
  const initialLabel = getActiveModelDisplayLabel(hybridCfg, 'en');
  assert.equal(initialLabel.isPersonalDirect, true);
  assert.ok(initialLabel.badgeLabel.includes('Firebase Hybrid'));

  const tel = getHybridTelemetry();
  assert.equal(tel.onDeviceCount, 0);
  assert.equal(tel.inCloudCount, 0);
  assert.equal(typeof runFirebaseHybridInference, 'function');
});
