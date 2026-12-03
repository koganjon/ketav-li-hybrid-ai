import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookPage } from '../src/types';
import {
  MAX_VERSIONS_PER_PAGE,
  buildRestoredPage,
  capturePageVersion,
  clearPageVersionCacheForTests,
  cloneNotebookPage,
  deletePageVersion,
  loadPageVersions,
} from '../src/engine/pageVersionHistory';

function makePage(overrides: Partial<NotebookPage> = {}): NotebookPage {
  return {
    id: 'page-1',
    title: 'שיעור 1 — אופטיקה',
    bullets: ['חוק סנל'],
    formula: 'n1 * sin(θ1) = n2 * sin(θ2)',
    afterBullets: ['שבירה באוויר-מים'],
    insertedNotes: [],
    objects: [
      {
        id: 'obj-1',
        kind: 'text',
        x: 100,
        y: 120,
        width: 240,
        height: 80,
        text: 'הערה חשובה',
      },
    ],
    strokes: [
      {
        color: '#0D2B20',
        width: 2.4,
        points: [
          { x: 10, y: 20, p: 0.5 },
          { x: 40, y: 55, p: 0.6 },
        ],
      },
    ],
    cleanedShapes: [],
    hasSimulation: false,
    paperStyle: 'lined',
    updatedAt: 1000,
    ...overrides,
  };
}

describe('pageVersionHistory', () => {
  beforeEach(() => {
    clearPageVersionCacheForTests();
  });

  it('deep-clones NotebookPage so later mutations do not corrupt saved snapshots', () => {
    const original = makePage();
    const { captured } = capturePageVersion('course-1', original, 'manual', {
      label: 'לפני תרגול',
      now: 10_000,
    });
    assert.ok(captured);

    // Mutate original page aggressively
    original.title = 'שינוי אחר';
    original.bullets.push('נקודה חדשה');
    original.strokes[0].points[0].x = 999;
    original.objects![0].text = 'טקסט שונה';

    const loaded = loadPageVersions('course-1', 'page-1');
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].snapshot.title, 'שיעור 1 — אופטיקה');
    assert.deepEqual(loaded[0].snapshot.bullets, ['חוק סנל']);
    assert.equal(loaded[0].snapshot.strokes[0].points[0].x, 10);
    assert.equal(loaded[0].snapshot.objects![0].text, 'הערה חשובה');
  });

  it('deduplicates identical states and throttles frequent auto snapshots', () => {
    const pageA = makePage();
    const first = capturePageVersion('course-2', pageA, 'auto', { now: 100_000 });
    assert.ok(first.captured);
    assert.equal(first.versions.length, 1);

    // Identical state even after throttle window -> ignored
    const duplicate = capturePageVersion('course-2', pageA, 'auto', { now: 200_000 });
    assert.equal(duplicate.captured, null);
    assert.equal(duplicate.versions.length, 1);

    // Different state inside throttle window -> throttled
    const pageB = makePage({ bullets: ['חוק סנל', 'זווית קריטית'] });
    const tooSoon = capturePageVersion('course-2', pageB, 'auto', { now: 105_000 });
    assert.equal(tooSoon.captured, null);
    assert.equal(tooSoon.versions.length, 1);

    // Different state after throttle window -> captured
    const afterWindow = capturePageVersion('course-2', pageB, 'auto', { now: 140_000 });
    assert.ok(afterWindow.captured);
    assert.equal(afterWindow.versions.length, 2);
  });

  it('skips auto-capturing completely empty pages', () => {
    const empty = makePage({
      bullets: [],
      formula: '',
      afterBullets: [],
      insertedNotes: [],
      objects: [],
      strokes: [],
      cleanedShapes: [],
      hasSimulation: false,
    });
    const res = capturePageVersion('course-empty', empty, 'auto', { now: 50_000 });
    assert.equal(res.captured, null);
    assert.equal(res.versions.length, 0);
  });

  it('preserves manual checkpoints when pruning beyond MAX_VERSIONS_PER_PAGE', () => {
    const base = makePage();
    capturePageVersion('course-prune', base, 'manual', {
      label: 'נקודת ביקורת חשובה',
      now: 1_000,
    });

    for (let i = 1; i <= MAX_VERSIONS_PER_PAGE + 4; i++) {
      const mutated = makePage({
        bullets: [`סעיף ${i}`],
      });
      capturePageVersion('course-prune', mutated, 'auto', {
        now: 1_000 + i * 60_000,
      });
    }

    const stored = loadPageVersions('course-prune', 'page-1');
    assert.equal(stored.length, MAX_VERSIONS_PER_PAGE);
    assert.ok(
      stored.some((v) => v.trigger === 'manual' && v.label === 'נקודת ביקורת חשובה'),
      'Manual checkpoint should survive auto-snapshot pruning',
    );
  });

  it('builds a restored page preserving current page id and refreshing updatedAt', () => {
    const oldSnap = cloneNotebookPage(
      makePage({ id: 'legacy-id', title: 'גרסה קודמת', bullets: ['גרסה 1'], updatedAt: 500 }),
    );
    const current = makePage({ id: 'active-page-id', title: 'גרסה נוכחית', bullets: ['גרסה 2'], updatedAt: 9_000 });

    const restored = buildRestoredPage(oldSnap, current, 42_000);
    assert.equal(restored.id, 'active-page-id');
    assert.equal(restored.title, 'גרסה קודמת');
    assert.deepEqual(restored.bullets, ['גרסה 1']);
    assert.equal(restored.updatedAt, 42_000);
  });

  it('deletes a specific version cleanly without affecting others', () => {
    const p1 = makePage({ bullets: ['א'] });
    const p2 = makePage({ bullets: ['ב'] });
    const r1 = capturePageVersion('course-del', p1, 'manual', { label: 'V1', now: 10_000 });
    const r2 = capturePageVersion('course-del', p2, 'manual', { label: 'V2', now: 20_000 });
    assert.equal(r2.versions.length, 2);

    const remaining = deletePageVersion('course-del', 'page-1', r1.captured!.id);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].label, 'V2');
  });
});
