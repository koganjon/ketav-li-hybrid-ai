import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_USER_AI_CONFIG,
  buildRoutedDirectProviderChain,
  detectProviderFromKeyInput,
  extractSseTextDelta,
  getActiveDirectCredentials,
  getActiveModelDisplayLabel,
  resolveRoutedDirectProvider,
  sanitizeConfigForStorage,
  type UserAiProviderConfig,
} from '../src/engine/userAiProviders';
import { detectInkAppActions } from '../src/engine/inkAppActions';
import { getInitialCourses } from '../src/data/initialData';

test('detectProviderFromKeyInput auto-detects Gemini, Groq, OpenRouter, Claude, OpenAI, and Ollama URLs', () => {
  const gem = detectProviderFromKeyInput('  AIzaSyB1234567890abcdefghijklmnop  ');
  assert.ok(gem);
  assert.equal(gem.provider, 'gemini');
  assert.equal(gem.cleanedValue, 'AIzaSyB1234567890abcdefghijklmnop');
  assert.equal(gem.defaultModel, 'gemini-2.5-flash');

  const groq = detectProviderFromKeyInput('gsk_1234567890abcdefghijklmnop');
  assert.ok(groq);
  assert.equal(groq.provider, 'groq');
  assert.equal(groq.defaultModel, 'meta-llama/llama-4-scout-17b-16e-instruct');

  const orKey = detectProviderFromKeyInput('sk-or-v1-1234567890abcdefghijklmnop');
  assert.ok(orKey);
  assert.equal(orKey.provider, 'openrouter');

  const claude = detectProviderFromKeyInput('sk-ant-api03-1234567890abcdefghij');
  assert.ok(claude);
  assert.equal(claude.provider, 'anthropic');

  const openai = detectProviderFromKeyInput('sk-proj-1234567890abcdefghijklmnop');
  assert.ok(openai);
  assert.equal(openai.provider, 'openai');

  const ollamaBare = detectProviderFromKeyInput('localhost:11434/');
  assert.ok(ollamaBare);
  assert.equal(ollamaBare.provider, 'ollama');
  assert.equal(ollamaBare.cleanedValue, 'http://localhost:11434');

  const ollamaHttp = detectProviderFromKeyInput('http://127.0.0.1:11434');
  assert.ok(ollamaHttp);
  assert.equal(ollamaHttp.provider, 'ollama');
  assert.equal(ollamaHttp.cleanedValue, 'http://127.0.0.1:11434');

  assert.equal(detectProviderFromKeyInput(''), null);
  assert.equal(detectProviderFromKeyInput('hello world'), null);
  assert.equal(detectProviderFromKeyInput('AIzaShort'), null);
});

test('Google Gemini direct BYOK routing, fallback chain, display badges, and SSE streaming delta parsing', () => {
  const cfg: UserAiProviderConfig = {
    ...DEFAULT_USER_AI_CONFIG,
    activeProvider: 'gemini',
    storageMode: 'device',
    smartRoutingEnabled: true,
    gemini: {
      apiKey: 'AIzaSyTestKey1234567890abcdefghij',
      model: 'gemini-2.5-flash',
    },
    groq: {
      apiKey: 'gsk_TestFallbackKey1234567890abc',
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    },
  };

  const creds = getActiveDirectCredentials(cfg);
  assert.ok(creds);
  assert.equal(creds.provider, 'gemini');
  assert.equal(creds.model, 'gemini-2.5-flash');

  // Active Gemini already supports vision natively -> preserved as 'active'
  const visionRoute = resolveRoutedDirectProvider(cfg, {
    hasImage: true,
    actionType: 'check',
    message: 'בדוק את הפתרון בכתב היד',
  });
  assert.ok(visionRoute);
  assert.equal(visionRoute.provider, 'gemini');
  assert.equal(visionRoute.routedReason, 'active');

  // When active provider is text-only Ollama, smart routing upgrades image tasks to Gemini ('vision')
  const crossVisionCfg: UserAiProviderConfig = {
    ...cfg,
    activeProvider: 'ollama',
    ollama: {
      apiKey: '',
      model: 'deepseek-r1:8b',
      baseUrl: 'http://localhost:11434',
    },
  };
  const crossVisionRoute = resolveRoutedDirectProvider(crossVisionCfg, {
    hasImage: true,
    actionType: 'ocr',
    message: 'קרא את כתב היד מהצילום',
  });
  assert.ok(crossVisionRoute);
  assert.equal(crossVisionRoute.provider, 'gemini');
  assert.equal(crossVisionRoute.routedReason, 'vision');

  // Deep STEM proof routing upgrades Groq active provider to Gemini ('deep')
  const groqActiveCfg: UserAiProviderConfig = {
    ...cfg,
    activeProvider: 'groq',
  };
  const deepRoute = resolveRoutedDirectProvider(groqActiveCfg, {
    hasImage: false,
    actionType: 'explain',
    message: 'הוכח באינדוקציה את נוסחת אוילר וגזור שלב אחר שלב',
  });
  assert.ok(deepRoute);
  assert.equal(deepRoute.provider, 'gemini');
  assert.equal(deepRoute.routedReason, 'deep');

  // Fallback chain includes Gemini primary and Groq secondary
  const chain = buildRoutedDirectProviderChain(cfg, {
    hasImage: true,
    actionType: 'check',
    message: 'בדוק משוואה',
  });
  assert.ok(chain.length >= 2);
  assert.equal(chain[0].provider, 'gemini');
  assert.ok(chain.some((item) => item.provider === 'groq'));

  // Display badge in Hebrew & English
  const heLabel = getActiveModelDisplayLabel(cfg, 'he');
  assert.equal(heLabel.isPersonalDirect, true);
  assert.ok(heLabel.badgeLabel.includes('Google'));

  const enLabel = getActiveModelDisplayLabel(cfg, 'en');
  assert.ok(enLabel.badgeLabel.includes('Free'));

  // Session mode strips persisted Gemini key from storage snapshot
  const sanitizedSession = sanitizeConfigForStorage({ ...cfg, storageMode: 'session' });
  assert.equal(sanitizedSession.gemini?.apiKey, '');

  // Gemini SSE delta parser extracts multi-part candidate text cleanly
  const sseChunk = JSON.stringify({
    candidates: [
      {
        content: {
          role: 'model',
          parts: [{ text: 'חוק סנל: ' }, { text: 'n1 sin(θ1) = n2 sin(θ2)' }],
        },
      },
    ],
  });
  assert.equal(
    extractSseTextDelta('gemini', sseChunk),
    'חוק סנל: n1 sin(θ1) = n2 sin(θ2)',
  );
  assert.equal(extractSseTextDelta('gemini', '[DONE]'), '');
});

test('detectInkAppActions detects Hebrew & English window/tool commands and Smart Action Chips', () => {
  const courses = getInitialCourses('he');
  const activeCourseId = courses[0]?.id;

  // 1. Exam Mode / Formula Sheet
  const examRes = detectInkAppActions({
    query: 'תפתח לי דף נוסחאות למבחן',
    courses,
    activeCourseId,
    lang: 'he',
  });
  assert.ok(examRes.directAction);
  assert.equal(examRes.directAction.kind, 'open-exam-mode');
  assert.equal(examRes.directAction.examTab, 'cheatsheet');
  assert.ok(examRes.instantReply && examRes.instantReply.length > 0);

  // 2. Board Scanner
  const scanRes = detectInkAppActions({
    query: 'פתח סורק לוח',
    courses,
    activeCourseId,
    lang: 'he',
  });
  assert.ok(scanRes.directAction);
  assert.equal(scanRes.directAction.kind, 'open-board-scanner');

  // 3. Pomodoro 50-minute Focus Timer
  const timerRes = detectInkAppActions({
    query: 'הפעל טיימר פומודורו 50 דקות',
    courses,
    activeCourseId,
    lang: 'he',
  });
  assert.ok(timerRes.directAction);
  assert.equal(timerRes.directAction.kind, 'start-focus-timer');
  assert.equal(timerRes.directAction.timerMinutes, 50);

  // 4. AI Model Connect
  const connectRes = detectInkAppActions({
    query: 'חבר מפתח Gemini',
    courses,
    activeCourseId,
    lang: 'he',
  });
  assert.ok(connectRes.directAction);
  assert.equal(connectRes.directAction.kind, 'open-ai-connect');

  // 5. Calibration Sheet Download
  const calRes = detectInkAppActions({
    query: 'הורד דף כיול להדפסה',
    courses,
    activeCourseId,
    lang: 'he',
  });
  assert.ok(calRes.directAction);
  assert.equal(calRes.directAction.kind, 'download-calibration-sheet');

  // 6. English Practice Command
  const practiceEn = detectInkAppActions({
    query: 'open practice exercises',
    courses,
    activeCourseId,
    lang: 'en',
  });
  assert.ok(practiceEn.directAction);
  assert.equal(practiceEn.directAction.kind, 'open-practice');

  // 7. Non-UI academic question does not hijack with directAction
  const academicRes = detectInkAppActions({
    query: 'למה מתרחשת החזרה גמורה כאשר הזווית גדולה מהזווית הקריטית?',
    courses,
    activeCourseId,
    lang: 'he',
  });
  assert.equal(academicRes.directAction, null);
});
