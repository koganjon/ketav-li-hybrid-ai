import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createBlankNotebookPage,
  getInitialCourses,
  normalizeCourseHierarchy,
} from '../src/data/initialData';
import { extractCourseFormulaSheet } from '../src/engine/examGenerator';
import { searchAllNotebooks } from '../src/engine/globalSearch';
import {
  scanCourseMarginMarks,
  scanPageMarginMarks,
} from '../src/engine/marginMarksScanner';
import {
  buildSubNotebooksFromSyllabus,
  parseSyllabusText,
} from '../src/engine/syllabusParser';
import type { CourseNotebook, NotebookPage, PersistedStroke } from '../src/types';

function makeExclamationMarginStrokes(marginX: number): PersistedStroke[] {
  // Vertical bar + small dot underneath in the margin (distinct Y line from explicit pin)
  return [
    {
      color: '#DC2626',
      width: 2.4,
      points: [
        { x: marginX, y: 320, p: 0.6 },
        { x: marginX, y: 345, p: 0.6 },
        { x: marginX, y: 370, p: 0.6 },
      ],
    },
    {
      color: '#DC2626',
      width: 2.4,
      points: [
        { x: marginX, y: 380, p: 0.6 },
        { x: marginX + 2, y: 382, p: 0.6 },
      ],
    },
  ];
}

describe('1-Click Syllabus Architect (syllabusParser)', () => {
  it('parses a bilingual Hebrew academic syllabus into weekly lectures and exam date', () => {
    const raw = `
פיזיקה קוונטית 1 - 361-1-2041
סמסטר א' תשפ"ז
מועד א': 18/02/2027

שבוע 1: משבר הפיזיקה הקלאסית וקרינת גוף שחור
- חוק פלאנק
- אפקט פוטואלקטרי
שבוע 2: דואליות גל-חלקיק וגלי דה-ברויי
שבוע 3: משוואת שרדינגר התלויה בזמן
שבוע 4: בור פוטנציאל אינסופי ומצבים עצמיים
    `.trim();

    const parsed = parseSyllabusText(raw);
    assert.equal(parsed.courseCode, '361-1-2041');
    assert.equal(parsed.examDateIso, '2027-02-18');
    assert.ok(parsed.semester?.includes('סמסטר'), `expected semester, got ${parsed.semester}`);
    assert.equal(parsed.lectures.length, 4);
    assert.ok(parsed.lectures[0].title.includes('קרינת גוף שחור'));
    assert.equal(parsed.lectures[0].summaryBullets.length, 2);

    const notebooks = buildSubNotebooksFromSyllabus({
      courseId: 'course-q1',
      courseTitle: parsed.courseTitle || 'פיזיקה קוונטית 1',
      parsed,
      spineColor: '#2563EB',
      lang: 'he',
    });
    assert.equal(notebooks.length, 3);
    assert.equal(notebooks[0].topics.length, 4);
    assert.ok(notebooks[0].topics[0].pages[0].bullets.length >= 2);
  });

  it('parses an English syllabus with Week headings and Final Exam ISO date', () => {
    const raw = `
Linear Algebra II (MATH-204)
Fall 2026
Final Exam: 2027-01-25

Week 1: Inner Product Spaces & Gram-Schmidt
Week 2: Orthogonal Projections and Least Squares
Week 3: Spectral Theorem for Symmetric Matrices
    `.trim();

    const parsed = parseSyllabusText(raw);
    assert.equal(parsed.examDateIso, '2027-01-25');
    assert.equal(parsed.lectures.length, 3);
    assert.ok(parsed.lectures[2].title.includes('Spectral Theorem'));
  });
});

describe('Smart Margin Marks Scanner (marginMarksScanner)', () => {
  it('detects explicit margin pins, text ? / TODO / ★ markers, and handwritten margin marks', () => {
    const page: NotebookPage = {
      ...createBlankNotebookPage(1, 'הרצאה 2 — התאבכות'),
      afterBullets: [
        'למה המופע מתהפך בהחזרה מתווך צפוף?',
        '★ נוסחה קריטית למבחן: d sin(θ) = mλ',
      ],
      marginMarks: [
        {
          id: 'mm-explicit-1',
          kind: 'important',
          y: 120,
          excerpt: 'לבדוק סימן מינוס באינטגרל',
          createdAt: 1700000000000,
        },
      ],
      // In RTL, right margin is x >= 630 (on a 794px A4 width)
      strokes: makeExclamationMarginStrokes(740),
    };

    const hits = scanPageMarginMarks(page, true);
    assert.ok(hits.some((h) => h.id === 'mm-explicit-1' && h.kind === 'important'));
    assert.ok(hits.some((h) => h.kind === 'question' && h.excerpt.includes('המופע מתהפך')));
    assert.ok(hits.some((h) => h.kind === 'star' && h.excerpt.includes('נוסחה קריטית')));
    assert.ok(hits.some((h) => h.source === 'ink' && h.kind === 'important'));
  });

  it('aggregates margin marks across an entire course with notebook/topic/page coordinates', () => {
    const base = getInitialCourses()[0];
    const cloned: CourseNotebook = structuredClone(base);
    cloned.notebooks![0].topics[0].pages[0].marginMarks = [
      {
        id: 'mm-course-1',
        kind: 'question',
        y: 140,
        excerpt: 'איך גוזרים את תנאי השפה?',
        createdAt: 1700000000100,
      },
    ];

    const courseMarks = scanCourseMarginMarks(cloned, true);
    assert.ok(courseMarks.some((m) => m.id === 'mm-course-1' && m.pageIndex === 0));
  });
});

describe('Course Hierarchy, Progress, Materials & Formula Sheet regressions', () => {
  it('counts blocks, objects, and PDF backgrounds in progressPct without penalizing blank continuation pages', () => {
    const course = structuredClone(getInitialCourses()[0]);
    const page1: NotebookPage = {
      ...createBlankNotebookPage(1, 'שקף 1'),
      isBlankReady: false,
      pdfBackgroundDataUrl: 'data:image/jpeg;base64,abc',
      pdfExtractedText: 'חוק גאוס: ∮ E · dA = Q_enc / ε_0',
    };
    const page2: NotebookPage = createBlankNotebookPage(2, 'עמוד 2');

    course.notebooks = [
      {
        id: 'nb-test',
        title: 'הרצאות',
        coverKind: 'lectures',
        spineColor: '#DC7B42',
        updatedDateLabel: 'היום',
        activeTopicId: 'topic-test',
        topics: [
          {
            id: 'topic-test',
            title: 'אלקטרוסטטיקה',
            tag: 'חשוב',
            updatedDateLabel: 'היום',
            activePageIndex: 0,
            pages: [page1, page2],
          },
        ],
      },
    ];

    const normalized = normalizeCourseHierarchy(course);
    assert.equal(normalized.progressPct, 100);
    assert.ok(normalized.noteCount >= 1);
  });

  it('extracts formulas from uploaded course materials and page pdfExtractedText', () => {
    const course = structuredClone(getInitialCourses()[0]);
    course.notebooks![0].topics[0].pages[0].pdfExtractedText =
      'משוואת פואסון:\n∇²φ = -ρ / ε₀';
    course.materials = [
      {
        id: 'mat-formula-1',
        title: 'Lecture_5_Waves.pdf',
        kind: 'pdf',
        uploadedDateLabel: 'היום',
        summary: 'Wave speed equation: v = λ · f',
        fullExtractedText: 'Wave equation in 1D:\n∂²u/∂t² = c² · ∂²u/∂x²',
      },
    ];

    const sheet = extractCourseFormulaSheet(course, 'he');
    const allEntries = sheet.sections.flatMap((s) => s.entries);
    assert.ok(
      allEntries.some((f) => f.formula.includes('∇²φ') || f.formula.includes('ρ / ε₀')),
      'Expected formula extracted from pdfExtractedText',
    );
    assert.ok(
      allEntries.some((f) => f.formula.includes('∂²u/∂t²') || f.formula.includes('v = λ')),
      'Expected formula extracted from course material',
    );
  });

  it('includes materialId on material hits from searchAllNotebooks', () => {
    const course = structuredClone(getInitialCourses()[0]);
    course.materials = [
      {
        id: 'mat-search-42',
        title: 'Quantum_Tunneling_Slides.pdf',
        kind: 'pdf',
        uploadedDateLabel: 'היום',
        summary: 'WKB approximation for barrier penetration',
        fullExtractedText: 'Transmission coefficient T ≈ exp(-2γa)',
      },
    ];

    const hits = searchAllNotebooks([course], 'WKB approximation');
    const matHit = hits.find((h) => h.kind === 'material');
    assert.ok(matHit, 'Expected a material search hit');
    assert.equal(matHit.materialId, 'mat-search-42');
  });
});
