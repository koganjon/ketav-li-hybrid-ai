import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getInitialCourses } from '../src/data/initialData';
import { createInitialDNAStore } from '../src/engine/handwritingDNA';
import { createInitialPersonalMemory } from '../src/engine/personalAiMemory';
import { createInitialStudyMastery } from '../src/engine/studyMastery';
import {
  SINGLE_COURSE_BACKUP_SCHEMA,
  WORKSPACE_BACKUP_SCHEMA,
  buildWorkspaceBackupPayload,
  mergeImportedCourses,
  parseAndValidateBackupPayload,
  requestPersistentStorageAndEstimate,
} from '../src/engine/workspaceBackup';
import {
  APP_VERSION,
  buildSanitizedClientErrorReport,
  getReliabilityMetricsSnapshot,
  reportReliabilityMetric,
  resetClientErrorMonitorState,
} from '../src/engine/errorMonitor';

test('Launch Wave A.1: Full workspace backup export & validated import round-trip (courses, DNA, mastery, memory)', () => {
  const courses = getInitialCourses().slice(0, 2);
  const dna = createInitialDNAStore();
  const mastery = createInitialStudyMastery();
  const memory = createInitialPersonalMemory();

  const payload = buildWorkspaceBackupPayload({
    courses,
    handwritingDna: dna,
    studyMastery: mastery,
    personalMemory: memory,
  });

  assert.equal(payload.schema, WORKSPACE_BACKUP_SCHEMA);
  assert.equal(payload.appVersion, APP_VERSION);
  assert.equal(payload.courses.length, 2);

  const imported = parseAndValidateBackupPayload(JSON.stringify(payload));
  assert.equal(imported.kind, 'workspace');
  assert.equal(imported.courses.length, 2);
  assert.equal(imported.courses[0].id, courses[0].id);
  assert.ok(imported.handwritingDna);
  assert.ok(imported.studyMastery);
  assert.ok(imported.personalMemory);
});

test('Launch Wave A.2: Legacy single-course backup (ketavli-course-backup-v1) imports cleanly and merges without clobbering', () => {
  const [c1, c2] = getInitialCourses().slice(0, 2);
  const singleBackupJson = JSON.stringify({
    schema: SINGLE_COURSE_BACKUP_SCHEMA,
    exportedAt: new Date().toISOString(),
    course: { ...c1, title: 'קורס משוחזר' },
  });

  const imported = parseAndValidateBackupPayload(singleBackupJson);
  assert.equal(imported.kind, 'single-course');
  assert.equal(imported.courses.length, 1);
  assert.equal(imported.courses[0].title, 'קורס משוחזר');

  const merged = mergeImportedCourses([c1, c2], imported.courses);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((c) => c.id === c1.id)?.title, 'קורס משוחזר');
  assert.equal(merged.find((c) => c.id === c2.id)?.title, c2.title);

  // Rejects unknown schema and invalid JSON
  assert.throws(() => parseAndValidateBackupPayload('{bad json'), /JSON/);
  assert.throws(() => parseAndValidateBackupPayload(JSON.stringify({ schema: 'unknown-v0' })), /אינו נתמך/);
});

test('Launch Wave A.3: requestPersistentStorageAndEstimate calls persist() and flags >= 80% quota', async () => {
  const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let persistCalled = false;
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        storage: {
          persisted: async () => false,
          persist: async () => {
            persistCalled = true;
            return true;
          },
          estimate: async () => ({ usage: 85_000_000, quota: 100_000_000 }),
        },
      },
    });
    const report = await requestPersistentStorageAndEstimate();
    assert.equal(persistCalled, true);
    assert.equal(report.supported, true);
    assert.equal(report.persisted, true);
    assert.equal(report.usagePercent, 85);
    assert.equal(report.isQuotaNearLimit, true);
  } finally {
    if (origNav) {
      Object.defineProperty(globalThis, 'navigator', origNav);
    }
  }
});

test('Launch Wave A.4: errorMonitor attaches appVersion and tracks AI parse / sync reliability counters', () => {
  resetClientErrorMonitorState();
  const report = buildSanitizedClientErrorReport({
    source: 'ai-parse-failure',
    error: 'Truncated JSON for user dana@campus.ac.il',
    route: '/notebook',
  });
  assert.equal(report.appVersion, APP_VERSION);
  assert.equal(report.source, 'ai-parse-failure');
  assert.equal(report.message.includes('dana@campus.ac.il'), false);

  reportReliabilityMetric('ai-parse-failure', 'Broken JSON');
  reportReliabilityMetric('sync-failure', 'Firestore timeout');
  const snap = getReliabilityMetricsSnapshot();
  assert.equal(snap.aiParseFailures, 1);
  assert.equal(snap.syncFailures, 1);
});

test('Launch Wave A.5: Production config invariants (PWA .mjs precache, CSP/HSTS, hardened Dockerfile)', () => {
  const root = process.cwd();
  const viteCfg = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
  assert.match(viteCfg, /globPatterns:.*mjs/, 'Workbox globPatterns must precache .mjs for offline pdf.js worker');

  const serverSrc = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
  assert.match(serverSrc, /Content-Security-Policy/, 'server.ts must send CSP header');
  assert.match(serverSrc, /Strict-Transport-Security/, 'server.ts must send HSTS header');

  const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /npm ci/, 'Dockerfile must use frozen npm ci');
  assert.match(dockerfile, /USER node/, 'Dockerfile must run as non-root node user');
  assert.match(dockerfile, /HEALTHCHECK/, 'Dockerfile must define HEALTHCHECK');
  assert.match(dockerfile, /node.*dist\/server\.mjs/, 'Dockerfile must run precompiled dist/server.mjs');
  assert.doesNotMatch(dockerfile, /npx tsx/, 'Dockerfile must not run npx tsx in production');
});

test('Launch Wave B.1: splitPageStrokesForCloud & reassemblePageStrokesFromCloud preserve 1,050 strokes with 0% ink loss', async () => {
  const {
    INLINE_PAGE_STROKE_LIMIT,
    STROKE_CHUNK_SIZE,
    reassemblePageStrokesFromCloud,
    splitPageStrokesForCloud,
  } = await import('../src/engine/cloudSync');

  const strokes = Array.from({ length: 1050 }, (_, i) => ({
    points: [
      { x: i, y: 10 + (i % 50) },
      { x: i + 5, y: 20 + (i % 50) },
    ],
    color: '#112A20',
    width: 2.2,
  }));

  const split = splitPageStrokesForCloud(strokes);
  assert.equal(split.inlineStrokes.length, INLINE_PAGE_STROKE_LIMIT);
  assert.equal(split.overflowChunks.length, Math.ceil((1050 - INLINE_PAGE_STROKE_LIMIT) / STROKE_CHUNK_SIZE));
  assert.equal(split.totalStrokeCount, 1050);

  // Reassemble even when chunks arrive out of order
  const reversedChunks = [...split.overflowChunks].reverse();
  const reassembled = reassemblePageStrokesFromCloud(split.inlineStrokes, reversedChunks);
  assert.equal(reassembled.length, 1050);
  assert.equal(reassembled[0].points[0].x, 0);
  assert.equal(reassembled[1049].points[0].x, 1049);
});

test('Launch Wave B.2: mergePagesPreferNewer prevents truncated cloud copies from clobbering local ink & heavy media', async () => {
  const { mergePagesPreferNewer, mergeStrokesConflictSafe } = await import('../src/engine/offlineSyncQueue');

  const makeStroke = (x: number) => ({
    points: [
      { x, y: 10 },
      { x: x + 4, y: 18 },
    ],
    color: '#112A20',
    width: 2,
  });

  // Device A has 600 strokes + 500KB PDF background + 200KB image object
  const localStrokes = Array.from({ length: 600 }, (_, i) => makeStroke(i * 2));
  const bigPdf = `data:image/jpeg;base64,${'A'.repeat(450_000)}`;
  const bigImg = `data:image/png;base64,${'B'.repeat(200_000)}`;

  const localPage = {
    id: 'p1',
    title: 'Lecture 1',
    bullets: [],
    formula: '',
    afterBullets: [],
    insertedNotes: [],
    strokes: localStrokes,
    cleanedShapes: [],
    objects: [{ id: 'img-1', kind: 'image' as const, x: 10, y: 10, width: 100, height: 100, imageDataUrl: bigImg }],
    hasSimulation: false,
    pdfBackgroundDataUrl: bigPdf,
    updatedAt: 1000,
  };

  // Device B edited a legacy truncated 450-stroke cloud copy and added 1 new stroke (updatedAt newer!)
  const newRemoteStroke = makeStroke(9999);
  const remotePage = {
    ...localPage,
    strokes: [...localStrokes.slice(-449), newRemoteStroke],
    objects: [{ id: 'img-1', kind: 'image' as const, x: 10, y: 10, width: 100, height: 100 }], // imageDataUrl stripped by cloud
    pdfBackgroundDataUrl: undefined, // stripped by cloud >420KB
    updatedAt: 20_000,
  };

  const merged = mergePagesPreferNewer([localPage], [remotePage]);
  assert.equal(merged.length, 1);
  // Must retain ALL 600 local strokes PLUS the 1 new remote stroke (601 total, zero duplicates!)
  assert.equal(merged[0].strokes.length, 601);
  // Must preserve local heavy PDF background & high-res object image!
  assert.equal(merged[0].pdfBackgroundDataUrl, bigPdf);
  assert.equal(merged[0].objects?.[0]?.imageDataUrl, bigImg);

  // Direct stroke union deduplicates identical strokes cleanly
  const union = mergeStrokesConflictSafe([makeStroke(10), makeStroke(20)], [makeStroke(20), makeStroke(30)]);
  assert.equal(union.length, 3);
});

test('Launch Wave B.3: assessPageCloudBackupStatus flags heavy local-only media and counts stroke chunks', async () => {
  const { assessPageCloudBackupStatus } = await import('../src/engine/cloudSync');
  const status = assessPageCloudBackupStatus({
    id: 'p-heavy',
    title: 'Heavy Page',
    bullets: [],
    formula: '',
    afterBullets: [],
    insertedNotes: [],
    strokes: Array.from({ length: 650 }, (_, i) => ({
      points: [{ x: i, y: i }],
      color: '#112A20',
      width: 2,
    })),
    cleanedShapes: [],
    objects: [{ id: 'o1', kind: 'image', x: 0, y: 0, width: 10, height: 10, imageDataUrl: 'x'.repeat(200_000) }],
    hasSimulation: false,
    pdfBackgroundDataUrl: 'y'.repeat(450_000),
    audioRecordings: [{ id: 'a1', title: 'Rec 1', createdAt: 1, durationMs: 5000, mimeType: 'audio/webm' }],
    updatedAt: 1000,
  });

  assert.equal(status.isComplete, false);
  assert.equal(status.omittedPdfBackground, true);
  assert.equal(status.omittedImageCount, 1);
  assert.equal(status.localOnlyAudioCount, 1);
  assert.equal(status.strokeChunkCount, 2); // 300 inline + 300 chunk-0 + 50 chunk-1
  assert.equal(status.totalStrokeCount, 650);
});

test('Launch Wave B.4: firestore.rules secures strokeChunks subcollection with owner isolation', () => {
  const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /function isValidStrokeChunkDoc/);
  assert.match(rules, /match \/strokeChunks\/\{chunkId\}/);
  assert.match(rules, /strokeChunkCount/);
  assert.match(rules, /totalStrokeCount/);
});

