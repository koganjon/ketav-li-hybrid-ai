import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractRecentNotebooks,
  filterCommandQuickActions,
  type CommandQuickAction,
} from '../src/engine/commandPaletteHelpers';
import {
  FOCUS_TIMER_PRESETS,
  formatTimerClock,
  getNextFocusTimerPhase,
  readDailyFocusSessions,
  recordCompletedFocusSession,
} from '../src/engine/focusTimer';
import type { CourseNotebook } from '../src/types';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('filterCommandQuickActions matches bilingual Hebrew and English commands', () => {
  const actions: CommandQuickAction[] = [
    {
      id: 'convert',
      title: 'המר מסמך לכתב ידך',
      subtitle: 'PDF, Word או צילום',
      keywords: ['convert', 'pdf', 'המרה'],
      icon: 'convert',
    },
    {
      id: 'theme',
      title: 'החלף למצב כהה',
      subtitle: 'Toggle dark theme',
      keywords: ['dark', 'light', 'מצב כהה'],
      icon: 'theme',
    },
  ];

  assert.equal(filterCommandQuickActions(actions, '').length, 2);
  assert.deepEqual(
    filterCommandQuickActions(actions, 'המרה pdf').map((a) => a.id),
    ['convert'],
  );
  assert.deepEqual(
    filterCommandQuickActions(actions, 'dark').map((a) => a.id),
    ['theme'],
  );
  assert.equal(filterCommandQuickActions(actions, 'nonexistent-xyz').length, 0);
});

test('extractRecentNotebooks returns most recently updated non-archived notebooks up to limit', () => {
  const mkCourse = (id: string, title: string, archived: boolean, updatedA: number, updatedB: number): CourseNotebook =>
    ({
      id,
      title,
      archived,
      notebooks: [
        {
          id: `${id}-nb`,
          title: 'הרצאות',
          coverKind: 'lectures',
          spineColor: '#DC7B42',
          updatedDateLabel: 'היום',
          updatedAt: updatedA,
          topics: [
            {
              id: `${id}-t1`,
              title: `${title} 1`,
              tag: 'בסיסי',
              updatedDateLabel: 'היום',
              updatedAt: updatedA,
              pages: [],
              activePageIndex: 0,
            },
            {
              id: `${id}-t2`,
              title: `${title} 2`,
              tag: 'חשוב',
              updatedDateLabel: 'היום',
              updatedAt: updatedB,
              pages: [],
              activePageIndex: 2,
            },
          ],
        },
      ],
    }) as unknown as CourseNotebook;

  const courses = [
    mkCourse('c1', 'אופטיקה', false, 100, 300),
    mkCourse('c2', 'מארכיון', true, 999, 998),
    mkCourse('c3', 'אלגברה', false, 200, 400),
  ];

  const recent = extractRecentNotebooks(courses, 3);
  assert.equal(recent.length, 3);
  assert.deepEqual(
    recent.map((r) => r.topicId),
    ['c3-t2', 'c1-t2', 'c3-t1'],
  );
  assert.equal(recent[0].pageIndex, 2);
});

test('focusTimer formats clocks, transitions phases, and persists daily sessions with date rollover', () => {
  assert.equal(formatTimerClock(25 * 60), '25:00');
  assert.equal(formatTimerClock(65), '01:05');
  assert.equal(formatTimerClock(-10), '00:00');

  assert.deepEqual(getNextFocusTimerPhase('focus', '25-5'), {
    phase: 'break',
    remainingSeconds: FOCUS_TIMER_PRESETS['25-5'].breakSeconds,
  });
  assert.deepEqual(getNextFocusTimerPhase('break', '50-10'), {
    phase: 'focus',
    remainingSeconds: FOCUS_TIMER_PRESETS['50-10'].focusSeconds,
  });

  const storage = createMemoryStorage();
  const day1 = new Date('2026-11-27T10:00:00Z');
  const day2 = new Date('2026-11-28T10:00:00Z');

  assert.equal(readDailyFocusSessions(storage, day1).completedFocusSessions, 0);

  const afterFirst = recordCompletedFocusSession(25, storage, day1);
  assert.equal(afterFirst.completedFocusSessions, 1);
  assert.equal(afterFirst.totalFocusMinutes, 25);

  const afterSecond = recordCompletedFocusSession(50, storage, day1);
  assert.equal(afterSecond.completedFocusSessions, 2);
  assert.equal(afterSecond.totalFocusMinutes, 75);

  // Next day resets cleanly
  const nextDay = readDailyFocusSessions(storage, day2);
  assert.equal(nextDay.completedFocusSessions, 0);
  assert.equal(nextDay.totalFocusMinutes, 0);
});
