import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_USER_AI_CONFIG,
  extractLivePreviewFromJsonStream,
  extractSseTextDelta,
  hasDirectProviderKey,
  resolveRoutedDirectProvider,
  type UserAiProviderConfig,
} from '../src/engine/userAiProviders.ts';
import {
  mergeCoursePreferNewer,
  mergePagesPreferNewer,
} from '../src/engine/offlineSyncQueue.ts';
import { collectSubNotebookPagesForPdf } from '../src/engine/exportPage.ts';
import type { CourseNotebook, CourseSubNotebook, NotebookPage } from '../src/types.ts';

function makePage(overrides: Partial<NotebookPage>): NotebookPage {
  return {
    id: overrides.id || 'p-1',
    title: overrides.title || 'עמוד 1',
    bullets: overrides.bullets || [],
    formula: overrides.formula || '',
    afterBullets: overrides.afterBullets || [],
    insertedNotes: overrides.insertedNotes || [],
    strokes: overrides.strokes || [],
    cleanedShapes: overrides.cleanedShapes || [],
    objects: overrides.objects || [],
    hasSimulation: false,
    isBlankReady: false,
    paperStyle: 'lined',
    updatedAt: overrides.updatedAt ?? 1000,
    ...overrides,
  };
}

test('resolveRoutedDirectProvider routes deep checks to Claude/OpenAI and fast summaries to Groq when smart routing is enabled', () => {
  const cfg: UserAiProviderConfig = {
    ...DEFAULT_USER_AI_CONFIG,
    activeProvider: 'groq',
    smartRoutingEnabled: true,
    groq: { apiKey: 'gsk_test_123456', model: 'meta-llama/llama-4-scout-17b-16e-instruct' },
    anthropic: { apiKey: 'sk-ant-test-123456', model: 'claude-sonnet-4-20250514' },
  };

  // Deep check task should automatically promote to Claude
  const checkRoute = resolveRoutedDirectProvider(cfg, { actionType: 'check', hasImage: false });
  assert.ok(checkRoute);
  assert.equal(checkRoute.provider, 'anthropic');
  assert.ok(checkRoute.routedReason);

  // Fast summarize task with active Claude should route to free/fast Groq
  const cfgClaudeActive: UserAiProviderConfig = {
    ...cfg,
    activeProvider: 'anthropic',
  };
  const sumRoute = resolveRoutedDirectProvider(cfgClaudeActive, {
    actionType: 'summarize',
    hasImage: false,
  });
  assert.ok(sumRoute);
  assert.equal(sumRoute.provider, 'groq');
  assert.ok(sumRoute.routedReason);

  // When smart routing is disabled, strictly obey activeProvider
  const disabledRoute = resolveRoutedDirectProvider(
    { ...cfg, smartRoutingEnabled: false },
    { actionType: 'check', hasImage: false },
  );
  assert.ok(disabledRoute);
  assert.equal(disabledRoute.provider, 'groq');
  assert.equal(disabledRoute.routedReason, 'active');
});

test('Ollama provider works without API key via baseUrl and model', () => {
  const cfg: UserAiProviderConfig = {
    ...DEFAULT_USER_AI_CONFIG,
    activeProvider: 'ollama',
    ollama: {
      apiKey: '',
      model: 'llama3.2-vision',
      baseUrl: 'http://localhost:11434',
    },
  };

  assert.equal(hasDirectProviderKey(cfg, 'ollama'), true);
  const creds = resolveRoutedDirectProvider(cfg, { actionType: 'chat', hasImage: true });
  assert.ok(creds);
  assert.equal(creds.provider, 'ollama');
  assert.equal(creds.model, 'llama3.2-vision');
  assert.equal(creds.baseUrl, 'http://localhost:11434');
});

test('SSE delta extraction parses Anthropic and OpenAI/Groq/Ollama chunks cleanly', () => {
  const anthropicChunk = JSON.stringify({
    type: 'content_block_delta',
    delta: { type: 'text_delta', text: 'שלום' },
  });
  assert.equal(extractSseTextDelta('anthropic', anthropicChunk), 'שלום');

  const openaiChunk = JSON.stringify({
    choices: [{ delta: { content: ' עולם' } }],
  });
  assert.equal(extractSseTextDelta('groq', openaiChunk), ' עולם');
  assert.equal(extractSseTextDelta('ollama', openaiChunk), ' עולם');
  assert.equal(extractSseTextDelta('openai', '[DONE]'), '');

  const partialJson = '{"headline":"חוק סנל","explanation":"הקרן נשברת\\nבזווית קטנה יותר';
  assert.equal(extractLivePreviewFromJsonStream(partialJson), 'הקרן נשברת\nבזווית קטנה יותר');
});

test('Offline delta sync conflict-safe merge preserves newer local offline edits and offline-created pages', () => {
  const localPages = [
    makePage({ id: 'p1', title: 'עמוד 1 מעודכן אופליין', updatedAt: 5000 }),
    makePage({ id: 'p2', title: 'עמוד 2 ישן מקומית', updatedAt: 1000 }),
    makePage({ id: 'p3-offline', title: 'עמוד חדש שנוצר באופליין', updatedAt: 6000 }),
  ];
  const remotePages = [
    makePage({ id: 'p1', title: 'עמוד 1 ישן בענן', updatedAt: 2000 }),
    makePage({ id: 'p2', title: 'עמוד 2 חדש מהענן', updatedAt: 4000 }),
  ];

  const merged = mergePagesPreferNewer(localPages, remotePages);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((p) => p.id === 'p1')?.title, 'עמוד 1 מעודכן אופליין');
  assert.equal(merged.find((p) => p.id === 'p2')?.title, 'עמוד 2 חדש מהענן');
  assert.equal(merged.find((p) => p.id === 'p3-offline')?.title, 'עמוד חדש שנוצר באופליין');

  const localCourse = {
    id: 'c1',
    title: 'פיזיקה',
    pages: localPages,
    notebooks: [
      {
        id: 'nb1',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#093626',
        updatedDateLabel: 'היום',
        topics: [
          {
            id: 't1',
            title: 'הרצאה 1',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: 'היום',
            pages: localPages,
            activePageIndex: 0,
          },
        ],
      },
    ],
  } as unknown as CourseNotebook;

  const remoteCourse = {
    ...localCourse,
    pages: remotePages,
    notebooks: [
      {
        ...localCourse.notebooks![0],
        topics: [
          {
            ...localCourse.notebooks![0].topics[0],
            pages: remotePages,
          },
        ],
      },
    ],
  } as unknown as CourseNotebook;

  const mergedCourse = mergeCoursePreferNewer(localCourse, remoteCourse);
  const mergedTopicPages = mergedCourse.notebooks?.[0]?.topics?.[0]?.pages || [];
  assert.equal(mergedTopicPages.length, 3);
  assert.equal(mergedTopicPages.find((p) => p.id === 'p1')?.title, 'עמוד 1 מעודכן אופליין');
  assert.equal(mergedTopicPages.find((p) => p.id === 'p2')?.title, 'עמוד 2 חדש מהענן');
});

test('collectSubNotebookPagesForPdf flattens all lectures/recitations with sequential page numbering', () => {
  const subNotebook: CourseSubNotebook = {
    id: 'nb-lec',
    title: 'הרצאות',
    coverKind: 'lectures',
    spineColor: '#093626',
    updatedDateLabel: 'היום',
    topics: [
      {
        id: 'lec-1',
        title: 'הרצאה 1',
        tag: 'בסיסי',
        pinned: false,
        updatedDateLabel: 'היום',
        activePageIndex: 0,
        pages: [
          makePage({ id: 'a1', title: 'מבוא' }),
          makePage({ id: 'a2', title: 'הרצאה 1 · דף 2' }),
        ],
      },
      {
        id: 'lec-2',
        title: 'הרצאה 2',
        tag: 'חשוב',
        pinned: false,
        updatedDateLabel: 'היום',
        activePageIndex: 0,
        pages: [makePage({ id: 'b1', title: 'משפט בייס' })],
      },
    ],
  };

  const flattened = collectSubNotebookPagesForPdf(subNotebook);
  assert.equal(flattened.length, 3);
  assert.equal(flattened[0].title, 'הרצאה 1 · מבוא');
  assert.equal(flattened[1].title, 'הרצאה 1 · דף 2');
  assert.equal(flattened[2].title, 'הרצאה 2 · משפט בייס');
});
