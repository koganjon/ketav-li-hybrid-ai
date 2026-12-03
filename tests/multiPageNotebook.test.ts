import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_TOPIC_PAGE_COUNT,
  createBlankNotebookPage,
  createMultiPageNotebookPages,
  createStarterWorkspaceCourses,
  ensureMinTopicPages,
  getInitialCourses,
  normalizeCourseHierarchy,
} from '../src/data/initialData';
import type { CourseNotebook, PersistedStroke } from '../src/types';

function makeStroke(color = '#093626'): PersistedStroke {
  return {
    color,
    width: 2.2,
    points: [
      { x: 10, y: 10, p: 0.5 },
      { x: 40, y: 24, p: 0.6 },
    ],
  };
}

describe('multi-page unified lecture & recitation notebooks', () => {
  it('defaults every new lecture or recitation topic to 3 continuous pages with sequential titles and unique IDs', () => {
    assert.equal(DEFAULT_TOPIC_PAGE_COUNT, 3);
    const pages = createMultiPageNotebookPages('הרצאה 1');
    assert.equal(pages.length, 3);

    const uniqueIds = new Set(pages.map((p) => p.id));
    assert.equal(uniqueIds.size, 3);

    assert.equal(pages[0].title, 'הרצאה 1');
    assert.match(pages[1].title, /^הרצאה 1 · (עמוד 2|Page 2)$/);
    assert.match(pages[2].title, /^הרצאה 1 · (עמוד 3|Page 3)$/);
    assert.equal(pages.every((p) => p.isBlankReady === true), true);
  });

  it('ensureMinTopicPages pads 1-page and 2-page topics up to 3 pages while preserving existing strokes & content', () => {
    const existing = createBlankNotebookPage(1, 'תרגול 1');
    existing.formula = 'x^2 + 1 = 0';
    existing.strokes = [makeStroke('#1D4ED8')];
    existing.isBlankReady = false;

    const padded = ensureMinTopicPages([existing], 'תרגול 1');
    assert.equal(padded.length, 3);
    assert.equal(padded[0].id, existing.id);
    assert.equal(padded[0].formula, 'x^2 + 1 = 0');
    assert.equal(padded[0].strokes.length, 1);
    assert.equal(padded[0].strokes[0].color, '#1D4ED8');
    assert.match(padded[1].title, /^תרגול 1 · (עמוד 2|Page 2)$/);
    assert.match(padded[2].title, /^תרגול 1 · (עמוד 3|Page 3)$/);

    // Already >= 3 pages stays untouched in length
    const fourPages = createMultiPageNotebookPages('הרצאה 2', 4);
    const unchanged = ensureMinTopicPages(fourPages, 'הרצאה 2', 3);
    assert.equal(unchanged.length, 4);
  });

  it('createStarterWorkspaceCourses provisions Lectures (הרצאה 1) and Recitations (תרגול 1) each with 3 continuous pages', () => {
    const courses = createStarterWorkspaceCourses('he');
    assert.equal(courses.length, 1);
    const course = courses[0];
    assert.ok(course.notebooks && course.notebooks.length >= 2);

    const lecturesNb = course.notebooks.find((nb) => nb.coverKind === 'lectures');
    const recitationsNb = course.notebooks.find((nb) => nb.coverKind === 'recitations');
    assert.ok(lecturesNb, 'Expected a lectures sub-notebook');
    assert.ok(recitationsNb, 'Expected a recitations sub-notebook');

    assert.ok(lecturesNb.topics.length >= 1);
    assert.ok(recitationsNb.topics.length >= 1);
    assert.equal(lecturesNb.topics[0].pages.length, 3);
    assert.equal(recitationsNb.topics[0].pages.length, 3);
  });

  it('normalizeCourseHierarchy upgrades legacy courses without notebooks into 3-page lectures & recitations', () => {
    const legacyPage = createBlankNotebookPage(1, 'שיעור פתיחה');
    legacyPage.strokes = [makeStroke('#0F766E')];

    const legacyCourse: CourseNotebook = {
      id: 'course-legacy',
      title: 'אלגברה ליניארית',
      subtitle: 'סמסטר א׳',
      coverType: 'custom',
      spineColor: '#5F7D65',
      noteCount: 1,
      lastLectureTitle: 'שיעור פתיחה',
      progressPct: 10,
      currentPage: 1,
      totalPages: 1,
      audioDuration: '00:00',
      slideTitle: 'מצגת 1',
      slideBullets: [],
      transcriptSnippet: '',
      handwrittenTitle: 'שיעור פתיחה',
      handwrittenBullets: [],
      featuredFormula: '',
      afterFormulaBullets: [],
      hasRefractionSim: false,
      pages: [legacyPage],
      activePageIndex: 0,
    };

    const normalized = normalizeCourseHierarchy(legacyCourse);
    assert.ok(normalized.notebooks && normalized.notebooks.length >= 2);

    const lecturesNb = normalized.notebooks.find((nb) => nb.coverKind === 'lectures');
    const recitationsNb = normalized.notebooks.find((nb) => nb.coverKind === 'recitations');
    assert.ok(lecturesNb);
    assert.ok(recitationsNb);

    assert.equal(lecturesNb.topics[0].pages.length, 3);
    assert.equal(lecturesNb.topics[0].pages[0].strokes.length, 1);
    assert.equal(lecturesNb.topics[0].pages[0].strokes[0].color, '#0F766E');
    assert.equal(recitationsNb.topics[0].pages.length, 3);
  });

  it('getInitialCourses equips every built-in lecture and recitation topic with at least 3 continuous pages', () => {
    const courses = getInitialCourses('he');
    assert.ok(courses.length > 0);
    for (const course of courses) {
      assert.ok(course.notebooks && course.notebooks.length > 0);
      for (const nb of course.notebooks) {
        for (const topic of nb.topics) {
          assert.ok(
            topic.pages.length >= 3,
            `Expected topic "${topic.title}" in "${course.title}" to have >= 3 pages, got ${topic.pages.length}`,
          );
        }
      }
    }
  });
});
