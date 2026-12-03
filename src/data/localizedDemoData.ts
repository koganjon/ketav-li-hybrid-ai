import type {
  ConvertedDocContent,
  CourseMaterial,
  CourseNotebook,
  CourseSubNotebook,
  CourseTopic,
  HandwritingProfile,
  NotebookPage,
  PracticeFeedback,
  PracticeQuestion,
} from '../types';
import type { AppLanguage } from '../i18n/LanguageContext';
import { getTodayLocaleLabel } from '../engine/dateUtils';
import { DEFAULT_PAPER_SETTINGS } from '../engine/paperStyles';

export const INITIAL_HANDWRITING_PROFILE_EN: HandwritingProfile = {
  isReady: false,
  styleLabel: 'Natural Style',
  stylePreset: 'natural',
  spacing: 'medium',
  fontSize: 'regular',
  slantDeg: -1.5,
  letterSpacingEm: 0.01,
  completedSamples: 0,
  totalSamples: 80,
  previewText: 'Hello! Studying 2x + 5 = 15 in Ketav',
  summary:
    'Write in the sample boxes or scan a handwritten page so the engine learns your Hebrew, English, numbers, and formulas.',
  lastSavedText: 'Ready to write',
};

function makeStaticPageEn(id: string, title: string): NotebookPage {
  return {
    id,
    title,
    bullets: [],
    formula: '',
    afterBullets: [],
    insertedNotes: [],
    strokes: [],
    cleanedShapes: [],
    hasSimulation: false,
    isBlankReady: true,
    paperStyle: DEFAULT_PAPER_SETTINGS.style,
    paperSettings: { ...DEFAULT_PAPER_SETTINGS },
    updatedAt: Date.now(),
  };
}

export const STARTER_COURSE_TEMPLATE_EN: CourseNotebook = {
  id: 'starter-nb',
  title: 'My Notebook',
  subtitle: 'Clean personal notebook for writing, sketching, and summaries',
  code: '101',
  semester: 'Fall · Sem A',
  spineColor: '#5F7D65',
  lastOpenedLabel: 'Today',
  noteCount: 0,
  coverType: 'custom',
  lastLectureTitle: 'Page 1 · Blank & Ready Notebook',
  progressPct: 0,
  currentPage: 1,
  totalPages: 1,
  audioDuration: '00:00',
  slideTitle: 'My Notebook',
  slideBullets: [],
  transcriptSnippet: '',
  handwrittenTitle: 'My Notebook',
  handwrittenBullets: [],
  featuredFormula: '',
  afterFormulaBullets: [],
  hasRefractionSim: false,
  activeNotebookId: 'starter-nb-lectures',
  activePageIndex: 0,
  pages: [makeStaticPageEn('starter-page-1', 'Welcome Page — My Notebook')],
  materials: [],
  notebooks: [
    {
      id: 'starter-nb-lectures',
      title: 'Lectures & Notes',
      coverKind: 'lectures',
      spineColor: '#5F7D65',
      updatedDateLabel: 'Today',
      activeTopicId: 'starter-nb-topic-1',
      topics: [
        {
          id: 'starter-nb-topic-1',
          title: 'First Summary',
          tag: 'בסיסי',
          pinned: false,
          updatedDateLabel: 'Today',
          activePageIndex: 0,
          pages: [makeStaticPageEn('starter-page-1', 'Welcome Page — My Notebook')],
        },
      ],
    },
  ],
};

export const INITIAL_COURSES_EN: CourseNotebook[] = [
  {
    id: 'ml',
    title: 'Machine Learning',
    subtitle: 'Neural Networks & Optimization',
    code: '202-1-3041',
    semester: 'Fall · Sem A',
    spineColor: '#A8BA90',
    lastOpenedLabel: getTodayLocaleLabel('en'),
    noteCount: 12,
    coverType: 'ml',
    lastLectureTitle: 'Linear Regression',
    progressPct: 68,
    currentPage: 1,
    totalPages: 67,
    audioDuration: '00:00',
    slideTitle: 'Lecture 6 · Optimization with Gradient Descent & Regression',
    slideBullets: [
      'The loss function L(θ) measures the gap between model predictions and ground-truth values.',
      'Weights are updated in the opposite direction of the gradient scaled by learning rate α.',
      'A closed-form solution for linear regression is obtained from the normal equations.',
    ],
    transcriptSnippet: '',
    handwrittenTitle: 'Linear Regression',
    handwrittenBullets: [
      'Representing the linear model in feature space X with noise vector ε:',
      'The ordinary least squares estimator θ̂ minimizes the MSE error:',
    ],
    featuredFormula: 'y = Xθ + ε ,   θ̂ = (XᵀX)⁻¹ Xᵀy',
    afterFormulaBullets: [
      'θ_(t+1) = θ_t - α · ∇L(θ_t) for iterative optimization in high dimensions.',
      'α — Learning rate, controlling the step size per iteration.',
    ],
    hasRefractionSim: false,
    activeNotebookId: 'ml-lectures',
    materials: [
      {
        id: 'ml-mat-1',
        title: 'Lecture 4 — Linear Regression & Optimization.pdf',
        kind: 'slides',
        summary: 'Normal equations, MSE loss function, and stochastic gradient descent.',
        uploadedDateLabel: getTodayLocaleLabel('en'),
      },
      {
        id: 'ml-mat-2',
        title: 'Formula Summary Sheet — Regression & Regularization',
        kind: 'summary',
        summary: 'Comparison between Ridge L2 and Lasso L1 plus zero-gradient optimality conditions.',
        uploadedDateLabel: 'Recently',
      },
    ],
    notebooks: [
      {
        id: 'ml-lectures',
        title: 'Lectures',
        coverKind: 'lectures',
        spineColor: '#A8BA90',
        updatedDateLabel: getTodayLocaleLabel('en'),
        activeTopicId: 'ml-topic-reg',
        topics: [
          {
            id: 'ml-topic-reg',
            title: 'Linear Regression',
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [
              {
                id: 'ml-p1',
                title: 'Linear Regression & Gradient Descent',
                bullets: [
                  'Minimizing the loss function L(θ) through repeated steps in parameter space.',
                  'Iterative update rule at step t and closed-form solution:',
                ],
                formula: 'θ_(t+1) = θ_t - α · ∇L(θ_t)',
                afterBullets: [
                  'OLS estimator: θ̂ = (XᵀX)⁻¹Xᵀy when matrix X has full column rank.',
                  'α — Learning rate, balancing convergence speed and stability.',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 3,
              },
              makeStaticPageEn('ml-p1b', 'MSE Calculation Example'),
            ],
          },
          {
            id: 'ml-topic-gd',
            title: 'Gradient Descent',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: 'Recently',
            activePageIndex: 0,
            pages: [
              {
                id: 'ml-p2',
                title: 'Gradient Descent & Momentum',
                bullets: ['Computing the direction of steepest descent across the objective surface.'],
                formula: '∇L(θ) = (2/n) Xᵀ(Xθ - y)',
                afterBullets: ['Adding momentum dampens oscillations inside narrow valleys.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
        ],
      },
      {
        id: 'ml-recitations',
        title: 'Recitations',
        coverKind: 'recitations',
        spineColor: '#DC7B42',
        updatedDateLabel: 'Recently',
        activeTopicId: 'ml-topic-rec1',
        topics: [
          {
            id: 'ml-topic-rec1',
            title: 'Matrix Calculus',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: 'Recently',
            activePageIndex: 0,
            pages: [makeStaticPageEn('ml-rec-p1', 'Homework 3 — Loss Derivative')],
          },
        ],
      },
      {
        id: 'ml-summaries',
        title: 'Summaries',
        coverKind: 'summaries',
        spineColor: '#DDB055',
        updatedDateLabel: 'Recently',
        activeTopicId: 'ml-topic-sum1',
        topics: [
          {
            id: 'ml-topic-sum1',
            title: 'Midterm Formula Sheet',
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: 'Recently',
            activePageIndex: 0,
            pages: [makeStaticPageEn('ml-sum-p1', 'Regression Formula Summary')],
          },
        ],
      },
    ],
  },
  {
    id: 'os',
    title: 'Operating Systems',
    subtitle: 'Processes, Scheduling & Memory',
    code: '202-1-2015',
    semester: 'Fall · Sem A',
    spineColor: '#DC7B42',
    lastOpenedLabel: getTodayLocaleLabel('en'),
    noteCount: 10,
    coverType: 'os',
    lastLectureTitle: 'Processes & Memory',
    progressPct: 60,
    currentPage: 1,
    totalPages: 24,
    audioDuration: '00:00',
    slideTitle: 'Lecture 5 · Process States, Virtual Memory & CPU Scheduling',
    slideBullets: [
      'A process transitions between Ready, Running, and Waiting states based on CPU & I/O events.',
      'Context switching saves register state and program counters inside the PCB.',
      'A Page Table maps virtual (logical) addresses to physical memory frames.',
    ],
    transcriptSnippet: '',
    handwrittenTitle: 'Processes & Memory',
    handwrittenBullets: [
      'Coordinating between CPU cores, RAM, and secondary disk storage:',
      'Computing average turnaround time in Round Robin scheduling:',
    ],
    featuredFormula: 'T_turnaround = T_completion - T_arrival',
    afterFormulaBullets: [
      'T_waiting — total time the process spent waiting in the Ready queue.',
      'Too small a time quantum q increases Context Switch overhead.',
    ],
    hasRefractionSim: false,
    activeNotebookId: 'os-lectures',
    materials: [
      {
        id: 'os-mat-1',
        title: 'Lecture 5 — Processes, Threads & Memory.pdf',
        kind: 'slides',
        summary: 'Ready/Running/Blocked state transitions, PCB layout, and memory hierarchy.',
        uploadedDateLabel: getTodayLocaleLabel('en'),
      },
    ],
    notebooks: [
      {
        id: 'os-lectures',
        title: 'Lectures',
        coverKind: 'lectures',
        spineColor: '#DC7B42',
        updatedDateLabel: getTodayLocaleLabel('en'),
        activeTopicId: 'os-topic-proc',
        topics: [
          {
            id: 'os-topic-proc',
            title: 'Processes & Memory',
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [
              {
                id: 'os-p1',
                title: 'Processes, CPU & Memory Management',
                bullets: [
                  'Transitioning processes between Ready and Running is handled by the Dispatcher.',
                  'Computing total turnaround time in Round Robin:',
                ],
                formula: 'T_turnaround = T_completion - T_arrival',
                afterBullets: [
                  'T_waiting — total time spent waiting in the Ready queue.',
                  'Too small a time quantum q increases Context Switch overhead.',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
              makeStaticPageEn('os-p2', 'Page Table Structure'),
            ],
          },
        ],
      },
      {
        id: 'os-recitations',
        title: 'Recitations',
        coverKind: 'recitations',
        spineColor: '#A8BA90',
        updatedDateLabel: 'Recently',
        activeTopicId: 'os-topic-rec',
        topics: [
          {
            id: 'os-topic-rec',
            title: 'Semaphores & Mutex Practice',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: 'Recently',
            activePageIndex: 0,
            pages: [makeStaticPageEn('os-rec-p1', 'Producer-Consumer Solution')],
          },
        ],
      },
      {
        id: 'os-summaries',
        title: 'Summaries',
        coverKind: 'summaries',
        spineColor: '#DDB055',
        updatedDateLabel: 'Recently',
        activeTopicId: 'os-topic-sum',
        topics: [
          {
            id: 'os-topic-sum',
            title: 'Scheduling Algorithms Summary',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: 'Recently',
            activePageIndex: 0,
            pages: [makeStaticPageEn('os-sum-p1', 'Comparing FCFS, SJF, RR')],
          },
        ],
      },
      {
        id: 'os-exam',
        title: 'Exam Prep',
        coverKind: 'exam',
        spineColor: '#5F7D65',
        updatedDateLabel: 'Recently',
        activeTopicId: 'os-topic-exam',
        topics: [
          {
            id: 'os-topic-exam',
            title: 'Midterm Review',
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: 'Recently',
            activePageIndex: 0,
            pages: [makeStaticPageEn('os-exam-p1', 'Deadlock & Starvation Practice')],
          },
        ],
      },
    ],
  },
  {
    id: 'opto',
    title: 'Optoelectronics',
    subtitle: 'Geometric Optics & Light Waves',
    code: '361-1-1071',
    semester: 'Fall · Sem A',
    spineColor: '#DDB055',
    lastOpenedLabel: getTodayLocaleLabel('en'),
    noteCount: 14,
    coverType: 'opto',
    lastLectureTitle: 'Lecture 4 — Light Refraction',
    progressPct: 75,
    currentPage: 1,
    totalPages: 31,
    audioDuration: '00:00',
    slideTitle: 'Lecture 4 · Light Refraction at a Dielectric Interface',
    slideBullets: [
      'The speed of light in a transparent medium decreases relative to vacuum by refractive index n = c / v.',
      'When entering a denser medium (n₂ > n₁), the ray bends toward the surface normal.',
      "The angle relationship holds across the entire boundary according to Snell's Law.",
    ],
    transcriptSnippet: '',
    handwrittenTitle: "Snell's Law",
    handwrittenBullets: [
      "Definition: When light passes from a medium with refractive index n₁ to n₂, incidence and refraction angles satisfy Snell's Law:",
    ],
    featuredFormula: 'n₁ sin θ₁ = n₂ sin θ₂',
    afterFormulaBullets: [
      'θ₁ — angle of incidence (inside medium n₁).',
      'θ₂ — angle of refraction (inside medium n₂).',
      'n₁, n₂ — refractive indices. When n₂ > n₁ the ray bends toward the normal (θ₂ < θ₁).',
    ],
    hasRefractionSim: true,
    activeNotebookId: 'opto-lectures',
    materials: [
      {
        id: 'opto-mat-1',
        title: 'Lecture 4 — Electromagnetic Waves & Refraction.pdf',
        kind: 'slides',
        summary: "Snell's Law n₁ sin θ₁ = n₂ sin θ₂, total internal reflection, and critical angle θ_c.",
        uploadedDateLabel: getTodayLocaleLabel('en'),
      },
      {
        id: 'opto-mat-2',
        title: 'Homework 3 — Fresnel Coefficients & Ray Optics.pdf',
        kind: 'pdf',
        summary: 'Computing reflection and transmission coefficients r, t for TE and TM polarizations at Brewster angle.',
        uploadedDateLabel: 'Recently',
      },
    ],
    notebooks: [
      {
        id: 'opto-lectures',
        title: 'Lectures',
        coverKind: 'lectures',
        spineColor: '#DC7B42',
        updatedDateLabel: getTodayLocaleLabel('en'),
        activeTopicId: 'opto-topic-snell',
        topics: [
          {
            id: 'opto-topic-em',
            title: 'Electromagnetic Waves',
            tag: 'בסיסי',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-em-p1',
                title: 'Electromagnetic Waves in Matter',
                bullets: [
                  'A plane wave propagates along wavevector k with mutually perpendicular electric field E and magnetic field B.',
                  'Dispersion relation and refractive index in a dielectric medium:',
                ],
                formula: 'v = c / n  ,   n = √(εᵣ)',
                afterBullets: [
                  'Upon entering an optically denser medium, frequency stays constant while wavelength shortens.',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: false,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
          {
            id: 'opto-topic-snell',
            title: "Snell's Law",
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-p1',
                title: 'Lecture 4 — Light Refraction',
                bullets: [
                  "Definition: When light passes from a medium with refractive index n₁ to n₂, incidence and refraction angles satisfy Snell's Law:",
                ],
                formula: 'n₁ sin θ₁ = n₂ sin θ₂',
                afterBullets: [
                  'θ₁ — angle of incidence (inside medium n₁).',
                  'θ₂ — angle of refraction (inside medium n₂).',
                  'Notes: n₂ > n₁ => θ₂ < θ₁ (refraction bends toward the normal).',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 5,
              },
              {
                id: 'opto-p2',
                title: 'Intro to Refraction',
                bullets: ['Core principle: tangential wavevector component conservation (k₁ sin θ₁ = k₂ sin θ₂).'],
                formula: 'sin θ₁ / sin θ₂ = n₂ / n₁',
                afterBullets: ["Follows directly from Fermat's principle of least optical path time."],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 3,
              },
              {
                id: 'opto-p3',
                title: 'Numerical Example',
                bullets: ['A ray passes from air (n₁ = 1.0) into glass (n₂ = 1.5) at incidence angle θ₁ = 45°.'],
                formula: 'θ₂ = arcsin((1 / 1.5) · sin 45°) ≈ 28.1°',
                afterBullets: ['The ray bends toward the normal by 16.9° due to the higher refractive index.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
          {
            id: 'opto-topic-fresnel',
            title: 'Fresnel Equations',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-fresnel-p1',
                title: 'Fresnel Reflection & Transmission Equations',
                bullets: ['Field amplitude behavior for a plane wave incident at an arbitrary angle.'],
                formula: 'R = |r|² ,   T = 1 - R',
                afterBullets: ["At Brewster's angle tan θ_B = n₂ / n₁, TM reflection vanishes completely."],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: false,
                paperStyle: 'lined',
                updatedAt: 1,
              },
            ],
          },
        ],
      },
      {
        id: 'opto-recitations',
        title: 'Recitations',
        coverKind: 'recitations',
        spineColor: '#A8BA90',
        updatedDateLabel: getTodayLocaleLabel('en'),
        activeTopicId: 'opto-rec-1',
        topics: [
          {
            id: 'opto-rec-1',
            title: 'Recitation 4 — Optical Fibers',
            tag: 'חשוב',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [
              {
                id: 'opto-rec-p1',
                title: 'Critical Angle & Numerical Aperture',
                bullets: ['Condition for total internal reflection inside a fiber core with n₁ = 1.48 and n₂ = 1.45:'],
                formula: 'NA = √(n₁² - n₂²)',
                afterBullets: ['Every ray entering within the acceptance cone remains guided with minimal loss.'],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'grid',
                updatedAt: 1,
              },
            ],
          },
        ],
      },
      {
        id: 'opto-summaries',
        title: 'Summaries',
        coverKind: 'summaries',
        spineColor: '#DDB055',
        updatedDateLabel: getTodayLocaleLabel('en'),
        activeTopicId: 'opto-sum-1',
        topics: [
          {
            id: 'opto-sum-1',
            title: 'Geometric Optics Summary',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [makeStaticPageEn('opto-sum-p1', 'Optics Formula Hub')],
          },
        ],
      },
      {
        id: 'opto-exam',
        title: 'Exam Prep',
        coverKind: 'exam',
        spineColor: '#5F7D65',
        updatedDateLabel: getTodayLocaleLabel('en'),
        activeTopicId: 'opto-exam-1',
        topics: [
          {
            id: 'opto-exam-1',
            title: 'Quiz Practice Marathon',
            tag: 'מתקדם',
            pinned: false,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [makeStaticPageEn('opto-exam-p1', 'Sample Midterm Quiz 2025')],
          },
        ],
      },
    ],
  },
  {
    id: 'prob',
    title: 'Discrete Probability',
    subtitle: 'Sample Spaces, Bayes & Expectation',
    code: '201-1-1042',
    semester: 'Fall · Sem A',
    spineColor: '#B25E3B',
    lastOpenedLabel: getTodayLocaleLabel('en'),
    noteCount: 6,
    coverType: 'prob',
    lastLectureTitle: "Joint Distribution & Bayes' Rule",
    progressPct: 50,
    currentPage: 1,
    totalPages: 18,
    audioDuration: '00:00',
    slideTitle: "Lecture 3 · Conditional Probability & Bayes' Rule",
    slideBullets: [
      'A discrete probability space satisfies ∑ P(ω) = 1 across all elementary outcomes.',
      'Events A and B are independent if and only if P(A ∩ B) = P(A)·P(B).',
      "Bayes' rule updates a prior probability given new observed evidence.",
    ],
    transcriptSnippet: '',
    handwrittenTitle: "Bayes' Rule & Independence",
    handwrittenBullets: [
      'Definition of conditional probability of event A given that B occurred (P(B) > 0):',
    ],
    featuredFormula: 'P(A|B) = P(B|A) · P(A) / P(B)',
    afterFormulaBullets: [
      'Law of total probability expands P(B) over a disjoint partition of the sample space.',
      'Linearity of expectation always holds: E[X + Y] = E[X] + E[Y], even under dependence.',
    ],
    hasRefractionSim: false,
    activeNotebookId: 'prob-lectures',
    materials: [
      {
        id: 'prob-mat-1',
        title: "Lecture 3 Slides — Conditional Probability & Bayes' Rule.pdf",
        kind: 'slides',
        summary: 'Law of total probability, medical testing examples, and mutual vs. pairwise independence.',
        uploadedDateLabel: getTodayLocaleLabel('en'),
      },
    ],
    notebooks: [
      {
        id: 'prob-lectures',
        title: 'Lectures',
        coverKind: 'lectures',
        spineColor: '#B25E3B',
        updatedDateLabel: getTodayLocaleLabel('en'),
        activeTopicId: 'prob-topic-bayes',
        topics: [
          {
            id: 'prob-topic-bayes',
            title: "Bayes' Rule",
            tag: 'חשוב',
            pinned: true,
            updatedDateLabel: getTodayLocaleLabel('en'),
            activePageIndex: 0,
            pages: [
              {
                id: 'prob-p1',
                title: "Bayes' Rule & Independence",
                bullets: [
                  'Definition of conditional probability of event A given that B occurred (P(B) > 0):',
                ],
                formula: 'P(A|B) = P(B|A) · P(A) / P(B)',
                afterBullets: [
                  'Linearity of expectation always holds: E[X + Y] = E[X] + E[Y].',
                ],
                insertedNotes: [],
                strokes: [],
                cleanedShapes: [],
                hasSimulation: true,
                paperStyle: 'lined',
                updatedAt: 2,
              },
            ],
          },
        ],
      },
      {
        id: 'prob-recitations',
        title: 'Recitations',
        coverKind: 'recitations',
        spineColor: '#A8BA90',
        updatedDateLabel: 'Recently',
        activeTopicId: 'prob-topic-dice',
        topics: [
          {
            id: 'prob-topic-dice',
            title: 'Rolling Two Dice',
            tag: 'בסיסי',
            pinned: false,
            updatedDateLabel: 'Recently',
            activePageIndex: 0,
            pages: [makeStaticPageEn('prob-rec-p1', 'Symmetric Sample Space Exercise')],
          },
        ],
      },
    ],
  },
];

export const INITIAL_DOCUMENT_EN: ConvertedDocContent = {
  fileName: 'Lecture.pdf',
  title: "Snell's Law",
  introParagraph:
    "When light travels between two transparent media, its direction of propagation changes. The relationship between the angles of incidence and refraction is given by Snell's Law:",
  equation: 'n₁ sin θ₁ = n₂ sin θ₂',
  detailParagraph:
    'where n₁ and n₂ are the refractive indices of the two media, and θ₁, θ₂ are the angles of incidence and refraction (measured relative to the surface normal), respectively.',
  hasRefractionDiagram: true,
  diagramCaption: 'Ray diagram — incidence and refraction angles relative to the normal',
  isBlank: false,
};

export const SAMPLE_DOCUMENTS_EN: Record<string, ConvertedDocContent> = {
  snell: INITIAL_DOCUMENT_EN,
  optics_fiber: {
    fileName: 'optical_fibers.pdf',
    title: 'Total Internal Reflection',
    introParagraph:
      'When light travels from a medium with a higher refractive index into a lower-index medium (n₁ > n₂), a critical angle exists beyond which the ray reflects completely inside the fiber:',
    equation: 'sin θ_c = n₂ / n₁',
    detailParagraph:
      'This phenomenon enables long-distance optical signal transmission inside optical fibers with minimal attenuation along the core.',
    hasRefractionDiagram: true,
    diagramCaption: 'Ray propagation at the core-cladding interface in an optical fiber',
    isBlank: false,
  },
  gradient: {
    fileName: 'machine_learning_summary.pdf',
    title: 'Gradient Descent Method',
    introParagraph:
      'Optimization in neural networks relies on iterative weight updates in the direction that minimizes the loss function.',
    equation: 'θ_(t+1) = θ_t - α · ∇L(θ_t)',
    detailParagraph:
      'The parameter α controls the step size at each iteration and balances convergence speed against minimum stability.',
    hasRefractionDiagram: false,
    diagramCaption: 'Convergence trajectory along the loss function surface',
    isBlank: false,
    blocks: [
      { id: 'gd-h1', type: 'heading', text: 'Gradient Descent Optimization' },
      {
        id: 'gd-p1',
        type: 'paragraph',
        text: 'Optimizing machine learning models relies on iterative updates of the weight vector.\nAt each step we move opposite to the gradient to reduce the loss function:',
      },
      {
        id: 'gd-eq',
        type: 'formula',
        formula: 'θ_(t+1) = θ_t - α · ∇L(θ_t)',
        formulaLabel: '(1)',
      },
      {
        id: 'gd-list',
        type: 'bullets',
        items: [
          'θ_t — weight parameter vector at the current step.',
          'α — learning rate controlling the magnitude of each update.',
          '∇L(θ_t) — gradient of the loss function with respect to the weights.',
        ],
      },
      {
        id: 'gd-tbl',
        type: 'table',
        headers: ['Learning Rate (α)', 'Convergence Behavior', 'Practical Tip'],
        rows: [
          ['α too small', 'Very slow progress', 'Increase gradually'],
          ['α balanced', 'Smooth descent toward minimum', 'Optimal choice'],
          ['α too large', 'Overshooting and divergence', 'Reduce by 2×–10×'],
        ],
      },
      {
        id: 'gd-diag',
        type: 'diagram',
        diagram: {
          title: 'Loss Curve L(θ) and Descent Steps Toward Minimum',
          caption: 'Closer to the minimum, slope decreases and step sizes naturally shrink',
          aspectRatio: 'wide',
          shapes: [
            { kind: 'axes', x1: 14, y1: 84, x2: 90, y2: 14, tone: 'ink' },
            { kind: 'curve', x1: 20, y1: 22, cx: 55, cy: 112, x2: 86, y2: 26, tone: 'secondary' },
            { kind: 'arrow', x1: 25, y1: 35, x2: 37, y2: 58, tone: 'accent' },
            { kind: 'arrow', x1: 38, y1: 59, x2: 50, y2: 71, tone: 'accent' },
            { kind: 'circle', cx: 54, cy: 73, r: 3.5, tone: 'highlight' },
            { kind: 'line', x1: 54, y1: 73, x2: 54, y2: 84, dashed: true, tone: 'highlight' },
          ],
          labels: [
            { text: 'L(θ)', x: 10, y: 14, align: 'right', tone: 'ink' },
            { text: 'θ', x: 92, y: 86, align: 'left', tone: 'ink' },
            { text: 'Step α', x: 35, y: 40, align: 'left', tone: 'accent' },
            { text: 'Min θ*', x: 56, y: 92, align: 'center', tone: 'secondary' },
          ],
        },
      },
    ],
  },
};

export const INITIAL_PRACTICE_QUESTIONS_EN: PracticeQuestion[] = [
  {
    id: 'q-opto-1',
    courseId: 'opto',
    courseTitle: "Optoelectronics · Snell's Law",
    topic: 'Refractive Index & Speed of Light',
    questionText:
      'A light ray propagates through glass with refractive index n = 1.5. What is the speed of light inside the glass?',
    givenText: 'Given: c = 3 × 10⁸ m/s , n = 1.5.',
    solutionHeader: 'Solution',
    solutionSubHeader: 'Refractive index definition:',
    expectedSteps: ['n = c / v', 'v = c / n', 'v = (3 × 10⁸) / 1.5'],
    finalAnswer: 'v = 2.0 × 10⁸ m/s',
    n1: 1,
    n2: 1.5,
    angleDeg: 35,
    hint: 'Recall that refractive index is the ratio of the speed of light in vacuum to its speed in the medium.',
    hasOpticsDiagram: true,
  },
  {
    id: 'q-opto-2',
    courseId: 'opto',
    courseTitle: "Optoelectronics · Snell's Law",
    topic: "Snell's Law",
    questionText:
      'A light ray passes from air into glass at an incidence angle of 45°. What is the angle of refraction?',
    givenText: 'Given: n₁ = 1 , n₂ = 1.5.',
    solutionHeader: 'Solution',
    solutionSubHeader: "Snell's Law:",
    expectedSteps: [
      'n₁ sin θ₁ = n₂ sin θ₂',
      'θ₂ = arcsin( (n₁ / n₂) sin θ₁ )',
      'θ₂ = arcsin( (1 / 1.5) sin 45° )',
    ],
    finalAnswer: 'θ₂ = 28.1°',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: "Isolate sin θ₂ from Snell's Law and apply the inverse function arcsin.",
    hasOpticsDiagram: true,
  },
  {
    id: 'q-opto-3',
    courseId: 'opto',
    courseTitle: "Optoelectronics · Snell's Law",
    topic: 'Critical Angle',
    questionText:
      'A light ray travels from glass (n₁ = 1.5) toward air (n₂ = 1). What is the critical angle for total internal reflection?',
    givenText: 'Given: n₁ = 1.5 , n₂ = 1 , θ₂ = 90°.',
    solutionHeader: 'Solution',
    solutionSubHeader: 'Critical angle condition:',
    expectedSteps: [
      'n₁ sin θ_c = n₂ sin 90°',
      'sin θ_c = 1 / 1.5 = 0.6667',
      'θ_c = arcsin(0.6667)',
    ],
    finalAnswer: 'θ_c = 41.8°',
    n1: 1.5,
    n2: 1,
    angleDeg: 41.8,
    hint: 'At the critical angle, the refracted ray grazes the interface at θ₂ = 90°.',
    hasOpticsDiagram: true,
  },
  {
    id: 'q-ml-1',
    courseId: 'ml',
    courseTitle: 'Machine Learning · Gradient Descent',
    topic: 'Weight Update Step',
    questionText:
      'For an initial weight θ₀ = 4.0, gradient ∇L(θ₀) = 5.0, and learning rate α = 0.1, what is the updated weight θ₁ after one step?',
    givenText: 'Given: θ₀ = 4.0 , ∇L = 5.0 , α = 0.1.',
    solutionHeader: 'Solution',
    solutionSubHeader: 'Gradient descent formula:',
    expectedSteps: ['θ₁ = θ₀ - α · ∇L(θ₀)', 'θ₁ = 4.0 - 0.1 · 5.0', 'θ₁ = 4.0 - 0.5'],
    finalAnswer: 'θ₁ = 3.5',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: 'Take one step opposite to the gradient: θ₁ = θ₀ - α·∇L.',
    hasOpticsDiagram: false,
  },
  {
    id: 'q-os-1',
    courseId: 'os',
    courseTitle: 'Operating Systems · Process Scheduling',
    topic: 'Turnaround & Waiting Time',
    questionText:
      'A process arrived at T_arrival = 2ms, executed for 6ms, and completed at T_completion = 14ms. What are its turnaround time and waiting time?',
    givenText: 'Given: T_arrival = 2 , T_burst = 6 , T_completion = 14.',
    solutionHeader: 'Solution',
    solutionSubHeader: 'Turnaround & Waiting calculation:',
    expectedSteps: [
      'T_turnaround = 14 - 2 = 12 ms',
      'T_waiting = T_turnaround - T_burst',
      'T_waiting = 12 - 6 = 6 ms',
    ],
    finalAnswer: 'T_turn = 12ms, T_wait = 6ms',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: 'Turnaround time is completion minus arrival; waiting time is turnaround minus burst time.',
    hasOpticsDiagram: false,
  },
  {
    id: 'q-prob-1',
    courseId: 'prob',
    courseTitle: "Discrete Probability · Bayes' Rule",
    topic: 'Conditional Probability',
    questionText:
      'When rolling two fair dice, what is the probability that the sum is 8 given that the first die rolled an even number?',
    givenText: 'Given: |B| = 18 equally likely outcomes.',
    solutionHeader: 'Solution',
    solutionSubHeader: 'Restriction to subspace B:',
    expectedSteps: [
      'A ∩ B = {(2,6), (4,4), (6,2)} → |A ∩ B| = 3',
      'P(A|B) = |A ∩ B| / |B|',
      'P(A|B) = 3 / 18 = 1 / 6',
    ],
    finalAnswer: 'P(A|B) = 1/6',
    n1: 1,
    n2: 1.5,
    angleDeg: 45,
    hint: 'First restrict the sample space to outcomes where the first die is even (2, 4, 6).',
    hasOpticsDiagram: false,
  },
];

export const INITIAL_PRACTICE_FEEDBACK_EN: PracticeFeedback = {
  isCorrect: true,
  isPending: true,
  headline: 'Ready for your solution',
  feedback:
    'Write out your steps with Apple Pencil or mouse on the sheet, then press "Check Solution" for instant feedback.',
  highlightedResult: '',
};

const BUILT_IN_BLANK_PAGE_TITLES: Array<{ he: string; en: string }> = [
  { he: 'דף פתיחה — המחברת שלי', en: 'Welcome Page — My Notebook' },
  { he: 'דוגמת חישוב MSE', en: 'MSE Calculation Example' },
  { he: 'תרגיל בית 3 — גזירת הפסד', en: 'Homework 3 — Loss Derivative' },
  { he: 'סיכום נוסחאות רגרסיה', en: 'Regression Formula Summary' },
  { he: 'מבנה טבלת הדפים', en: 'Page Table Structure' },
  { he: 'פתרון בעיית היצרן-צרכן', en: 'Producer-Consumer Solution' },
  { he: 'השוואת FCFS, SJF, RR', en: 'Comparing FCFS, SJF, RR' },
  { he: 'שאלות קיפאון ו-Deadlock', en: 'Deadlock & Starvation Practice' },
  { he: 'מרכז נוסחאות אופטיקה', en: 'Optics Formula Hub' },
  { he: 'בוחן לדוגמה 2025', en: 'Sample Midterm Quiz 2025' },
  { he: 'תרגיל מרחב מדגם סימטרי', en: 'Symmetric Sample Space Exercise' },
];

const BUILT_IN_STRINGS_MAP: Array<{ he: string; en: string }> = [
  { he: 'הרצאות', en: 'Lectures' },
  { he: 'תרגולים', en: 'Recitations' },
  { he: 'סיכומים', en: 'Summaries' },
  { he: 'הכנה לבוחן', en: 'Exam Prep' },
  { he: 'הכנה למבחן', en: 'Exam Prep' },
  { he: 'הרצאות וסיכומים', en: 'Lectures & Notes' },
  { he: 'סיכום ראשון', en: 'First Summary' },
  { he: 'דף 1 · מחברת ריקה ומוכנה', en: 'Page 1 · Blank & Ready Notebook' },
  { he: 'המחברת שלי', en: 'My Notebook' },
  { he: 'מחברת אישית נקייה לכתיבה, שרטוט וסיכומים', en: 'Clean personal notebook for writing, sketching, and summaries' },
  { he: 'מחברות הרצאות ותרגולים — 3 עמודים רציפים בכל שיעור', en: 'Lectures & recitations notebooks — 3 continuous pages per session' },
  { he: 'הרצאה 1 · 3 עמודים רציפים', en: 'Lecture 1 · 3 continuous pages' },
  { he: "סמסטר א'", en: 'Fall · Sem A' },
  { he: "סמסטר ב'", en: 'Spring · Sem B' },
  { he: 'סמסטר קיץ', en: 'Summer' },
  { he: 'היום', en: 'Today' },
  { he: 'לאחרונה', en: 'Recently' },
  ...BUILT_IN_BLANK_PAGE_TITLES,
];

function swapIfKnown(
  current: string | undefined,
  heVal: string | undefined,
  enVal: string | undefined,
  targetLang: AppLanguage,
): string | undefined {
  if (current === undefined) return undefined;
  const target = targetLang === 'en' ? enVal : heVal;
  if (target === undefined) return current;
  if (current === heVal || current === enVal) return target;
  return current;
}

const NUMBERED_ACADEMIC_PATTERNS: Array<{ hePrefix: string; enPrefix: string }> = [
  { hePrefix: 'הרצאה', enPrefix: 'Lecture' },
  { hePrefix: 'תרגול', enPrefix: 'Recitation' },
  { hePrefix: 'סיכום', enPrefix: 'Summary' },
  { hePrefix: 'עמוד', enPrefix: 'Page' },
  { hePrefix: 'בוחן', enPrefix: 'Quiz' },
  { hePrefix: 'מבחן', enPrefix: 'Exam' },
];

function swapKnownStringOnly(current: string | undefined, targetLang: AppLanguage): string | undefined {
  if (!current) return current;
  const trimmed = current.trim();
  for (const pair of BUILT_IN_STRINGS_MAP) {
    if (trimmed === pair.he || trimmed === pair.en) {
      return targetLang === 'en' ? pair.en : pair.he;
    }
  }
  for (const { hePrefix, enPrefix } of NUMBERED_ACADEMIC_PATTERNS) {
    if (targetLang === 'en') {
      const heMatch = trimmed.match(new RegExp(`^${hePrefix}\\s+(\\d+)(.*)$`));
      if (heMatch) {
        return `${enPrefix} ${heMatch[1]}${heMatch[2]}`;
      }
    } else {
      const enMatch = trimmed.match(new RegExp(`^${enPrefix}\\s+(\\d+)(.*)$`, 'i'));
      if (enMatch) {
        return `${hePrefix} ${enMatch[1]}${enMatch[2]}`;
      }
    }
  }
  return current;
}

function swapArrayIfKnown(
  current: string[] | undefined,
  heArr: string[] | undefined,
  enArr: string[] | undefined,
  targetLang: AppLanguage,
): string[] {
  if (!Array.isArray(current)) return [];
  const target = targetLang === 'en' ? enArr : heArr;
  if (!target) return current;
  const matchesHe =
    Array.isArray(heArr) &&
    current.length === heArr.length &&
    current.every((v, i) => v === heArr[i]);
  const matchesEn =
    Array.isArray(enArr) &&
    current.length === enArr.length &&
    current.every((v, i) => v === enArr[i]);
  if (matchesHe || matchesEn) return [...target];
  return current;
}

function localizePageAgainstTemplates(
  page: NotebookPage,
  hePage: NotebookPage | undefined,
  enPage: NotebookPage | undefined,
  targetLang: AppLanguage,
): NotebookPage {
  if (!hePage && !enPage) {
    return {
      ...page,
      title: swapKnownStringOnly(page.title, targetLang) || page.title,
    };
  }
  const nextTitle =
    swapIfKnown(page.title, hePage?.title, enPage?.title, targetLang) ?? page.title;
  return {
    ...page,
    title: swapKnownStringOnly(nextTitle, targetLang) || nextTitle,
    bullets: swapArrayIfKnown(page.bullets, hePage?.bullets, enPage?.bullets, targetLang),
    afterBullets: swapArrayIfKnown(
      page.afterBullets,
      hePage?.afterBullets,
      enPage?.afterBullets,
      targetLang,
    ),
  };
}

function findMatchingTemplatePage(
  page: NotebookPage,
  pageIdx: number,
  heTopic?: CourseTopic,
  enTopic?: CourseTopic,
): { he?: NotebookPage; en?: NotebookPage } {
  const heById = heTopic?.pages.find((p) => p.id === page.id);
  const enById = enTopic?.pages.find((p) => p.id === page.id);
  if (heById || enById) return { he: heById, en: enById };

  const blankPair = BUILT_IN_BLANK_PAGE_TITLES.find(
    (pair) => pair.he === page.title || pair.en === page.title,
  );
  if (blankPair) {
    return {
      he: heTopic?.pages.find((p) => p.title === blankPair.he) ?? { ...page, title: blankPair.he },
      en: enTopic?.pages.find((p) => p.title === blankPair.en) ?? { ...page, title: blankPair.en },
    };
  }

  if (heTopic && enTopic && pageIdx < heTopic.pages.length && pageIdx < enTopic.pages.length) {
    return { he: heTopic.pages[pageIdx], en: enTopic.pages[pageIdx] };
  }
  return {};
}

function localizeSubNotebook(
  nb: CourseSubNotebook,
  heNb: CourseSubNotebook | undefined,
  enNb: CourseSubNotebook | undefined,
  targetLang: AppLanguage,
): CourseSubNotebook {
  const swappedNbTitle = swapIfKnown(nb.title, heNb?.title, enNb?.title, targetLang) ?? nb.title;
  const nextTitle = swapKnownStringOnly(swappedNbTitle, targetLang) ?? swappedNbTitle;
  const nextUpdated =
    swapKnownStringOnly(nb.updatedDateLabel, targetLang) ?? nb.updatedDateLabel;

  const nextTopics = nb.topics.map((topic) => {
    const heTopic = heNb?.topics.find((t) => t.id === topic.id);
    const enTopic = enNb?.topics.find((t) => t.id === topic.id);
    const swappedTopicTitle =
      swapIfKnown(topic.title, heTopic?.title, enTopic?.title, targetLang) ?? topic.title;
    const nextTopicTitle =
      swapKnownStringOnly(swappedTopicTitle, targetLang) ?? swappedTopicTitle;
    const nextTopicUpdated =
      swapKnownStringOnly(topic.updatedDateLabel, targetLang) ?? topic.updatedDateLabel;

    const nextPages = topic.pages.map((p, pIdx) => {
      const pair = findMatchingTemplatePage(p, pIdx, heTopic, enTopic);
      return localizePageAgainstTemplates(p, pair.he, pair.en, targetLang);
    });

    return {
      ...topic,
      title: nextTopicTitle,
      updatedDateLabel: nextTopicUpdated,
      pages: nextPages,
    };
  });

  return {
    ...nb,
    title: nextTitle,
    updatedDateLabel: nextUpdated,
    topics: nextTopics,
  };
}

function localizeMaterial(
  mat: CourseMaterial,
  heMat: CourseMaterial | undefined,
  enMat: CourseMaterial | undefined,
  targetLang: AppLanguage,
): CourseMaterial {
  return {
    ...mat,
    title: swapIfKnown(mat.title, heMat?.title, enMat?.title, targetLang) ?? mat.title,
    summary: swapIfKnown(mat.summary, heMat?.summary, enMat?.summary, targetLang) ?? mat.summary,
    uploadedDateLabel:
      swapKnownStringOnly(mat.uploadedDateLabel, targetLang) ?? mat.uploadedDateLabel,
  };
}

export function localizeBuiltInCoursesFromTemplates(
  courses: CourseNotebook[],
  heTemplates: CourseNotebook[],
  enTemplates: CourseNotebook[],
  targetLang: AppLanguage,
): CourseNotebook[] {
  return courses.map((course) => {
    const heT = heTemplates.find((c) => c.id === course.id);
    const enT = enTemplates.find((c) => c.id === course.id);

    const swappedSemester =
      swapIfKnown(course.semester, heT?.semester, enT?.semester, targetLang) ?? course.semester;
    const nextSemester =
      swapKnownStringOnly(swappedSemester, targetLang) ?? swappedSemester;
    const nextLastOpened =
      swapKnownStringOnly(course.lastOpenedLabel, targetLang) ?? course.lastOpenedLabel;

    const nextNotebooks = Array.isArray(course.notebooks)
      ? course.notebooks.map((nb) => {
          const heNb = heT?.notebooks?.find((n) => n.id === nb.id);
          const enNb = enT?.notebooks?.find((n) => n.id === nb.id);
          return localizeSubNotebook(nb, heNb, enNb, targetLang);
        })
      : course.notebooks;

    const nextMaterials = Array.isArray(course.materials)
      ? course.materials.map((m) => {
          const heM = heT?.materials?.find((x) => x.id === m.id);
          const enM = enT?.materials?.find((x) => x.id === m.id);
          return localizeMaterial(m, heM, enM, targetLang);
        })
      : course.materials;

    if (!heT || !enT) {
      return {
        ...course,
        semester: nextSemester,
        lastOpenedLabel: nextLastOpened,
        notebooks: nextNotebooks,
        materials: nextMaterials,
      };
    }

    const activeNb = nextNotebooks?.find((n) => n.id === course.activeNotebookId) ?? nextNotebooks?.[0];
    const activeTopic = activeNb?.topics.find((t) => t.id === activeNb.activeTopicId) ?? activeNb?.topics[0];
    const activePage = activeTopic?.pages[activeTopic.activePageIndex ?? 0] ?? activeTopic?.pages[0];

    return {
      ...course,
      title: swapIfKnown(course.title, heT.title, enT.title, targetLang) ?? course.title,
      subtitle: swapIfKnown(course.subtitle, heT.subtitle, enT.subtitle, targetLang) ?? course.subtitle,
      semester: nextSemester,
      lastOpenedLabel: nextLastOpened,
      lastLectureTitle:
        swapIfKnown(course.lastLectureTitle, heT.lastLectureTitle, enT.lastLectureTitle, targetLang) ??
        course.lastLectureTitle,
      slideTitle:
        swapIfKnown(course.slideTitle, heT.slideTitle, enT.slideTitle, targetLang) ?? course.slideTitle,
      slideBullets: swapArrayIfKnown(course.slideBullets, heT.slideBullets, enT.slideBullets, targetLang),
      handwrittenTitle:
        activePage?.title ||
        swapIfKnown(course.handwrittenTitle, heT.handwrittenTitle, enT.handwrittenTitle, targetLang) ||
        course.handwrittenTitle,
      handwrittenBullets:
        activePage?.bullets ??
        swapArrayIfKnown(
          course.handwrittenBullets,
          heT.handwrittenBullets,
          enT.handwrittenBullets,
          targetLang,
        ),
      afterFormulaBullets:
        activePage?.afterBullets ??
        swapArrayIfKnown(
          course.afterFormulaBullets,
          heT.afterFormulaBullets,
          enT.afterFormulaBullets,
          targetLang,
        ),
      pages: activeTopic?.pages ?? course.pages,
      notebooks: nextNotebooks,
      materials: nextMaterials,
    };
  });
}

export function localizeSampleDocumentFromTemplates(
  doc: ConvertedDocContent,
  heSamples: Record<string, ConvertedDocContent>,
  enSamples: Record<string, ConvertedDocContent>,
  targetLang: AppLanguage,
): ConvertedDocContent {
  if (!doc || doc.isBlank) return doc;
  const targetMap = targetLang === 'en' ? enSamples : heSamples;
  for (const key of Object.keys(heSamples)) {
    const heD = heSamples[key];
    const enD = enSamples[key];
    if (!heD || !enD) continue;
    const isExactMatch =
      (doc.title === heD.title && doc.fileName === heD.fileName) ||
      (doc.title === enD.title && doc.fileName === enD.fileName);
    if (isExactMatch) {
      return {
        ...doc,
        ...targetMap[key],
        sourceSnapshotBase64: doc.sourceSnapshotBase64,
      };
    }
  }
  return doc;
}

export function localizeHandwritingProfileFromTemplates(
  profile: HandwritingProfile,
  heDefault: HandwritingProfile,
  enDefault: HandwritingProfile,
  targetLang: AppLanguage,
): HandwritingProfile {
  return {
    ...profile,
    styleLabel:
      swapIfKnown(profile.styleLabel, heDefault.styleLabel, enDefault.styleLabel, targetLang) ??
      profile.styleLabel,
    previewText:
      swapIfKnown(profile.previewText, heDefault.previewText, enDefault.previewText, targetLang) ??
      profile.previewText,
    summary:
      swapIfKnown(profile.summary, heDefault.summary, enDefault.summary, targetLang) ??
      profile.summary,
    lastSavedText:
      swapIfKnown(profile.lastSavedText, heDefault.lastSavedText, enDefault.lastSavedText, targetLang) ??
      swapKnownStringOnly(profile.lastSavedText, targetLang) ??
      profile.lastSavedText,
  };
}
