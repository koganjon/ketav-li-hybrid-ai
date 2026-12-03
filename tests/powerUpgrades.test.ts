import assert from 'node:assert/strict';
import test from 'node:test';
import { detectAndCleanShapes } from '../src/engine/notebookIntelligence';
import { mergeRecognizedInkText, searchAllNotebooks } from '../src/engine/globalSearch';
import {
  findAudioOffsetForPoint,
  formatAudioTimestamp,
  getActiveStrokeIndicesAtTime,
  getStrokeTimelineMarkers,
} from '../src/engine/audioInkSync';
import {
  buildCourseExamQuestions,
  buildCourseFlashcards,
  extractCourseFormulaSheet,
  formulaSheetToNotebookBullets,
} from '../src/engine/examGenerator';
import { createInitialStudyMastery, recordPracticeAttempt } from '../src/engine/studyMastery';
import type { CourseNotebook, PersistedStroke } from '../src/types';

function makeSampleCourse(): CourseNotebook {
  return {
    id: 'phys-101',
    title: 'פיזיקה קלאסית',
    subtitle: 'מכניקה ואופטיקה',
    code: 'PHYS101',
    semester: "סמסטר א'",
    noteCount: 3,
    coverType: 'opto',
    lastLectureTitle: 'חוק סנל',
    progressPct: 60,
    currentPage: 1,
    totalPages: 3,
    audioDuration: '12:00',
    slideTitle: 'אופטיקה גיאומטרית',
    transcriptSnippet: 'חוק סנל מתאר שבירת אור בין שני תווכים',
    handwrittenTitle: 'חוק סנל',
    handwrittenBullets: ['זווית פגיעה ושבירה'],
    featuredFormula: 'n1 * sin(θ1) = n2 * sin(θ2)',
    afterFormulaBullets: ['שבירה מלאה כאשר θ1 > θc'],
    hasRefractionSim: true,
    slideBullets: [],
    notebooks: [
      {
        id: 'nb-lec',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#DC7B42',
        updatedDateLabel: 'היום',
        topics: [
          {
            id: 't-snell',
            title: 'אופטיקה גיאומטרית',
            tag: 'חשוב',
            updatedDateLabel: 'היום',
            pages: [
              {
                id: 'p-1',
                title: 'חוק סנל ושבירה',
                bullets: ['אנרגיה קינטית: חצי המסה כפול מהירות בריבוע', 'E_k = 0.5 * m * v^2'],
                formula: 'n1 * sin(θ1) = n2 * sin(θ2)',
                afterBullets: ['זווית קריטית: sin(θc) = n2 / n1'],
                insertedNotes: [],
                recognizedInkText: 'תנע זוויתי ושימור אנרגיה',
                pdfSourceTitle: 'תרגול_3_אופטיקה.pdf',
                pdfPageNumber: 2,
                pdfExtractedText: 'שאלה 4: חשב את מקדם השבירה של זכוכית קראון',
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                updatedAt: Date.now(),
              },
            ],
          },
        ],
      },
    ],
    materials: [
      {
        id: 'm-1',
        title: 'דף תרגול 3.pdf',
        kind: 'pdf',
        summary: 'תרגילים בחוק סנל ועדשות דקות',
        fullExtractedText: '1/f = 1/u + 1/v נוסחת העדשה הדקה',
        uploadedDateLabel: 'היום',
      },
    ],
  };
}

test('detectAndCleanShapes recognizes L-shaped coordinate axes and closed triangles', () => {
  // 1. L-shaped coordinate axes: down along x=50 from y=40 to y=180, then right to x=210
  const axesStroke = [
    { x: 50, y: 40 },
    { x: 50, y: 75 },
    { x: 50, y: 110 },
    { x: 50, y: 145 },
    { x: 50, y: 180 },
    { x: 90, y: 180 },
    { x: 130, y: 180 },
    { x: 170, y: 180 },
    { x: 210, y: 180 },
  ];

  // 2. Closed triangle
  const triStroke = [
    { x: 100, y: 20 },
    { x: 125, y: 70 },
    { x: 150, y: 120 },
    { x: 100, y: 120 },
    { x: 50, y: 120 },
    { x: 75, y: 70 },
    { x: 100, y: 21 },
  ];

  const { cleaned } = detectAndCleanShapes([axesStroke, triStroke], '#093626');
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].kind, 'axes');
  assert.equal(cleaned[1].kind, 'triangle');
});

test('globalSearch indexes handwriting, formulas, PDFs, and merges recognized ink without duplication', () => {
  const courses = [makeSampleCourse()];

  const inkHits = searchAllNotebooks(courses, 'תנע זוויתי', 'handwriting');
  assert.equal(inkHits.length, 1);
  assert.equal(inkHits[0].kind, 'handwriting');
  assert.equal(inkHits[0].topicId, 't-snell');
  assert.equal(inkHits[0].pageIndex, 0);

  const formulaHits = searchAllNotebooks(courses, 'sin(θ1)', 'formula');
  assert.ok(formulaHits.length >= 1);
  assert.equal(formulaHits[0].kind, 'formula');

  const pdfHits = searchAllNotebooks(courses, 'זכוכית קראון', 'pdf');
  assert.ok(pdfHits.some((h) => h.kind === 'pdf' && h.title.includes('תרגול_3_אופטיקה.pdf')));

  const merged = mergeRecognizedInkText('חוק סנל', 'חוק סנל');
  assert.equal(merged, 'חוק סנל');
  const merged2 = mergeRecognizedInkText(merged, 'זווית קריטית');
  assert.equal(merged2, 'חוק סנל\nזווית קריטית');
});

test('audioInkSync locates nearest stroke timestamp and highlights active playback strokes', () => {
  const strokes: PersistedStroke[] = [
    {
      points: [
        { x: 100, y: 100 },
        { x: 140, y: 100 },
      ],
      color: '#093626',
      width: 2.4,
      audioRecordingId: 'rec-1',
      audioOffsetMs: 12_000,
    },
    {
      points: [
        { x: 100, y: 200 },
        { x: 150, y: 200 },
      ],
      color: '#093626',
      width: 2.4,
      audioRecordingId: 'rec-1',
      audioOffsetMs: 45_000,
    },
  ];

  const hit = findAudioOffsetForPoint(strokes, 120, 106, 28);
  assert.ok(hit);
  assert.equal(hit.recordingId, 'rec-1');
  assert.equal(hit.offsetMs, 12_000);
  assert.equal(hit.strokeIndex, 0);

  const activeAt13s = getActiveStrokeIndicesAtTime(strokes, 'rec-1', 13_000);
  assert.deepEqual(activeAt13s, [0]);

  const activeAt46s = getActiveStrokeIndicesAtTime(strokes, 'rec-1', 46_000);
  assert.deepEqual(activeAt46s, [1]);

  const markers = getStrokeTimelineMarkers(strokes, 'rec-1', 60_000);
  assert.equal(markers.length, 2);
  assert.equal(formatAudioTimestamp(125_000), '02:05');
});

test('examGenerator extracts formulas, builds flashcards prioritizing weak concepts, and builds timed exam', () => {
  const course = makeSampleCourse();
  let mastery = createInitialStudyMastery();
  mastery = recordPracticeAttempt(mastery, {
    courseId: course.id,
    courseTitle: course.title,
    concept: 'חוק סנל',
    isCorrect: false,
    errorType: 'concept',
  });

  const sheet = extractCourseFormulaSheet(course, 'he');
  assert.ok(sheet.totalFormulas >= 3);
  assert.ok(sheet.sections.length >= 1);

  const nbPayload = formulaSheetToNotebookBullets(sheet, 'he');
  assert.ok(nbPayload.title.includes(course.title));
  assert.ok(nbPayload.bullets.length >= 3);

  const cards = buildCourseFlashcards(course, mastery, 'he');
  assert.ok(cards.length >= 3);
  assert.equal(cards[0].isWeakConcept, true);

  const questions = buildCourseExamQuestions(course, mastery, 'he', 6);
  assert.ok(questions.length >= 3);
  for (const q of questions) {
    assert.equal(q.options.length, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
  }
});
