export type ScreenId =
  | 'landing'
  | 'handwriting'
  | 'home'
  | 'courses'
  | 'course-detail'
  | 'convert'
  | 'notebook'
  | 'practice';

export type HandwritingCategory = 'hebrew' | 'english' | 'numbers' | 'formulas';

export type HandwritingStylePreset = 'natural' | 'calligraphic' | 'lecture';
export type HandwritingSpacing = 'compact' | 'medium' | 'wide';
export type HandwritingSize = 'small' | 'regular' | 'large';

export type PaperStyle = 'lined' | 'grid' | 'dotted' | 'cornell' | 'millimeter' | 'blank';
export type PaperDensity = 'tight' | 'standard' | 'wide';
export type PaperTone = 'cream' | 'white' | 'night';

export interface PaperSettings {
  style: PaperStyle;
  density: PaperDensity;
  tone: PaperTone;
  showMarginAndRings?: boolean;
}

export type SubNotebookCoverKind = 'lectures' | 'recitations' | 'summaries' | 'exam';
export type TopicTag = 'בסיסי' | 'חשוב' | 'מתקדם';
export type CourseCoverType = 'ml' | 'os' | 'opto' | 'prob' | 'custom';

export interface HandwritingProfile {
  isReady: boolean;
  styleLabel: string;
  stylePreset: HandwritingStylePreset;
  spacing: HandwritingSpacing;
  fontSize: HandwritingSize;
  slantDeg: number;
  letterSpacingEm: number;
  completedSamples: number;
  totalSamples: number;
  previewText: string;
  summary: string;
  lastSavedText: string;
}

export interface PersistedPoint {
  x: number;
  y: number;
  p?: number; // Calibrated Apple Pencil / S Pen pointer pressure (0..1)
  t?: number; // Relative timestamp in integer ms from session start
  tx?: number; // Quantized stylus tiltX in degrees (-90..90)
  ty?: number; // Quantized stylus tiltY in degrees (-90..90)
}

export interface PersistedStroke {
  points: PersistedPoint[];
  color: string;
  width: number;
  opacity?: number;
  audioRecordingId?: string;
  audioOffsetMs?: number;
}

export interface AudioTranscriptSegment {
  offsetMs: number;
  text: string;
}

export interface PageAudioRecording {
  id: string;
  title: string;
  createdAt: number;
  durationMs: number;
  mimeType: string;
  strokeCount?: number;
  transcriptSegments?: AudioTranscriptSegment[];
  fullTranscript?: string;
}

export interface NotebookCleanedShape {
  id: string;
  kind: 'line' | 'arrow' | 'rect' | 'circle' | 'triangle' | 'axes';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  r: number;
  color: string;
}

export type DiagramShapeKind =
  | 'axes'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'curve'
  | 'polyline';

export type DiagramTone = 'ink' | 'accent' | 'secondary' | 'highlight';

export interface DiagramPoint {
  x: number;
  y: number;
}

export interface DiagramShapePrimitive {
  kind: DiagramShapeKind;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
  rx?: number;
  ry?: number;
  points?: DiagramPoint[];
  dashed?: boolean;
  tone?: DiagramTone;
}

export interface DiagramLabel {
  text: string;
  x: number;
  y: number;
  align?: 'right' | 'center' | 'left';
  tone?: 'ink' | 'accent' | 'secondary' | 'muted';
}

export interface HandDrawnDiagramSpec {
  title: string;
  caption?: string;
  aspectRatio?: 'wide' | 'square' | 'tall';
  shapes: DiagramShapePrimitive[];
  labels: DiagramLabel[];
}

export type ConvertedBlockType =
  | 'heading'
  | 'subheading'
  | 'paragraph'
  | 'bullets'
  | 'numbered'
  | 'formula'
  | 'table'
  | 'callout'
  | 'diagram';

export type DocumentVisualTheme = 'warm-editorial' | 'pastel-calm' | 'classic-ink';

export type DocumentVisualIntensity = 'minimal' | 'balanced' | 'rich';

export type SemanticInkTone =
  | 'default'
  | 'indigo'
  | 'terracotta'
  | 'emerald'
  | 'plum'
  | 'cobalt';

export type OrganicHighlightColor = 'amber' | 'mint' | 'coral' | 'sky' | 'lavender';

export type SemanticCalloutKind =
  | 'definition'
  | 'theorem'
  | 'warning'
  | 'example'
  | 'warm-tip';

export interface ConvertedDocBlock {
  id: string;
  type: ConvertedBlockType;
  text?: string;
  formula?: string;
  formulaLabel?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
  calloutTitle?: string;
  diagram?: HandDrawnDiagramSpec;
  /** Optional semantic ink tone — applied non-destructively at presentation time */
  inkTone?: SemanticInkTone;
  /** Optional organic highlighter color for key concepts/results/warnings */
  highlightColor?: OrganicHighlightColor;
  /** Semantic callout classification for warm card styling */
  calloutKind?: SemanticCalloutKind;
  /** Short non-overlapping margin/inline tag (e.g. "הגדרה", "שים לב", "טיפ") */
  marginTag?: string;
  /** Explicitly separates AI/template-generated additions from verbatim source document content */
  isGeneratedAddition?: boolean;
  additionOrigin?: 'verified-template-diagram' | 'warm-study-tip' | 'ai-study-addition';
  additionAccepted?: boolean;
}

export type NotebookPageObjectKind =
  | 'image'
  | 'formula'
  | 'table'
  | 'chart'
  | 'attachment'
  | 'recording'
  | 'text'
  | 'diagram';

export interface NotebookPageChartPoint {
  x: number;
  y: number;
  label?: string;
}

export interface NotebookPageObject {
  id: string;
  kind: NotebookPageObjectKind;
  /** Logical A4 portrait coordinates (818 x 1157 reference frame) */
  x: number;
  y: number;
  width: number;
  height: number;
  formula?: string;
  text?: string;
  color?: string;
  usePersonalInk?: boolean;
  inkAuthored?: boolean;
  diagram?: HandDrawnDiagramSpec;
  imageDataUrl?: string;
  caption?: string;
  tableHeaders?: string[];
  tableRows?: string[][];
  chartTitle?: string;
  chartXLabel?: string;
  chartYLabel?: string;
  chartType?: 'curve' | 'bar';
  chartPoints?: NotebookPageChartPoint[];
  fileName?: string;
  fileSizeLabel?: string;
  audioDurationSec?: number;
}

export type MarginMarkKind = 'question' | 'important' | 'star';

export interface PageMarginMark {
  id: string;
  kind: MarginMarkKind;
  /** Logical A4 Y coordinate (0..1157) */
  y: number;
  excerpt?: string;
  resolved?: boolean;
  createdAt: number;
}

export interface NotebookPage {
  id: string;
  title: string;
  bullets: string[];
  formula: string;
  afterBullets: string[];
  insertedNotes: string[];
  blocks?: ConvertedDocBlock[];
  objects?: NotebookPageObject[];
  strokes: PersistedStroke[];
  cleanedShapes: NotebookCleanedShape[];
  hasSimulation: boolean;
  isBlankReady?: boolean;
  paperStyle?: PaperStyle;
  paperSettings?: PaperSettings;
  visualTheme?: DocumentVisualTheme;
  visualIntensity?: DocumentVisualIntensity;
  cornellCue?: string;
  cornellSummary?: string;
  pdfBackgroundDataUrl?: string;
  pdfSourceTitle?: string;
  pdfPageNumber?: number;
  pdfExtractedText?: string;
  recognizedInkText?: string;
  audioRecordings?: PageAudioRecording[];
  marginMarks?: PageMarginMark[];
  updatedAt: number;
}

export interface CourseTopic {
  id: string;
  title: string;
  tag: TopicTag;
  pinned?: boolean;
  updatedDateLabel: string;
  updatedAt?: number;
  pages: NotebookPage[];
  activePageIndex?: number;
}

export interface CourseSubNotebook {
  id: string;
  title: string;
  coverKind: SubNotebookCoverKind;
  spineColor: string;
  updatedDateLabel: string;
  updatedAt?: number;
  defaultPaperSettings?: PaperSettings;
  topics: CourseTopic[];
  activeTopicId?: string;
}

export interface CourseMaterial {
  id: string;
  title: string;
  kind: 'pdf' | 'slides' | 'summary' | 'notes';
  summary: string;
  fullExtractedText?: string;
  pageCount?: number;
  uploadedDateLabel: string;
  hasStoredBinary?: boolean;
  mimeType?: string;
  fileName?: string;
  previewDataUrl?: string;
  linkedTopicId?: string;
}

export interface CourseNotebook {
  id: string;
  title: string;
  subtitle: string;
  code?: string;
  semester?: string;
  spineColor?: string;
  archived?: boolean;
  lastOpenedLabel?: string;
  lastOpenedAt?: number;
  updatedAt?: number;
  noteCount: number;
  coverType: CourseCoverType;
  lastLectureTitle: string;
  progressPct: number;
  currentPage: number;
  totalPages: number;
  audioDuration: string;
  slideTitle: string;
  slideBullets: string[];
  transcriptSnippet: string;
  handwrittenTitle: string;
  handwrittenBullets: string[];
  featuredFormula: string;
  afterFormulaBullets: string[];
  hasRefractionSim: boolean;
  pages?: NotebookPage[];
  activePageIndex?: number;
  notebooks?: CourseSubNotebook[];
  activeNotebookId?: string;
  materials?: CourseMaterial[];
}

export type DocumentConversionMode =
  | 'faithful'
  | 'study-summary'
  | 'formula-sheet'
  | 'cornell-smart';

export interface ConvertedDocContent {
  fileName: string;
  title: string;
  introParagraph: string;
  equation: string;
  detailParagraph: string;
  hasRefractionDiagram: boolean;
  diagramCaption: string;
  isBlank?: boolean;
  pageNumber?: number;
  totalPages?: number;
  blocks?: ConvertedDocBlock[];
  sourceSnapshotBase64?: string;
  /** Extracted review cues / keywords for Cornell left/right column */
  cornellCues?: string[];
  /** Extracted bottom takeaway summary for Cornell footer */
  cornellSummary?: string;
  /** Conversion mode used to produce this document */
  conversionMode?: DocumentConversionMode;
}

export type PracticeDifficulty = 'foundation' | 'application' | 'exam';

export type PracticeErrorType =
  | 'none'
  | 'concept'
  | 'algebra'
  | 'substitution'
  | 'units'
  | 'incomplete';

export interface PracticeQuestion {
  id: string;
  courseId?: string;
  courseTitle: string;
  topic: string;
  conceptTag?: string;
  difficulty?: PracticeDifficulty;
  questionText: string;
  givenText: string;
  solutionHeader: string;
  solutionSubHeader: string;
  expectedSteps: string[];
  finalAnswer: string;
  n1: number;
  n2: number;
  angleDeg: number;
  hint: string;
  hintSteps?: string[];
  hasOpticsDiagram?: boolean;
}

export interface PracticeFeedback {
  isCorrect: boolean;
  isPending?: boolean;
  headline: string;
  feedback: string;
  highlightedResult: string;
  errorType?: PracticeErrorType;
  weakConcept?: string;
  stepByStepCorrection?: string;
  masteryDelta?: number;
}

export interface CompanionExplanation {
  headline: string;
  formula: string;
  explanation: string;
  suggestSimulation: boolean;
  keyTakeaway?: string;
  followUpPrompts?: string[];
}

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  formula?: string;
  conceptTag: string;
}

export interface StudyQuickCheck {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  conceptTag: string;
}

export interface StudyPack {
  flashcards: StudyFlashcard[];
  quickCheck: StudyQuickCheck | null;
  generatedAt: number;
  scopeLabel: string;
}

export type InkAgentState =
  | 'idle'
  | 'paused'
  | 'listening'
  | 'thinking'
  | 'writing'
  | 'complete'
  | 'error';

export type AgentSourceKind =
  | 'current-page'
  | 'notebook-page'
  | 'material'
  | 'slides'
  | 'transcript';

export interface AgentSourceRef {
  id: string;
  kind: AgentSourceKind;
  title: string;
  locationLabel: string;
  content: string;
  selected: boolean;
  pageIndex?: number;
}

export interface AgentCitation {
  sourceId: string;
  sourceTitle: string;
  locationLabel: string;
  excerpt: string;
}

export interface AgentInsertSuggestion {
  title: string;
  text: string;
  formula?: string;
  diagram?: HandDrawnDiagramSpec;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  headline?: string;
  formula?: string;
  keyTakeaway?: string;
  citations?: AgentCitation[];
  missingSourceNotice?: string;
  followUpPrompts?: string[];
  suggestSimulation?: boolean;
  insertSuggestion?: AgentInsertSuggestion;
  /** Optional INK Autopilot multi-step workflow summary rendered inline inside INK chat */
  autopilotRun?: AutopilotWorkflowRun;
  attachmentName?: string;
  lassoPreviewDataUrl?: string;
  createdAt: number;
}

export type AutonomyCategory = 'A' | 'B' | 'C';

export type AutopilotGoalKind =
  | 'exam-prep'
  | 'lecture-process'
  | 'practice-recovery'
  | 'formula-sheet'
  | 'knowledge-gap';

export type AutopilotStepStatus =
  | 'pending'
  | 'running'
  | 'awaiting_approval'
  | 'verified'
  | 'completed'
  | 'failed'
  | 'rejected'
  | 'skipped';

export type AutopilotToolName =
  | 'readNotebook'
  | 'recognizeHandwriting'
  | 'searchAcademicMemory'
  | 'analyzeLecture'
  | 'generateStudySummary'
  | 'solveAcademicProblem'
  | 'verifySolution'
  | 'generatePractice'
  | 'evaluateStudentAnswer'
  | 'generateFormulaSheet'
  | 'createStudyPlan'
  | 'updateStudyProgress'
  | 'suggestNotebookAddition'
  | 'scheduleStudyReminder';

export type AutopilotProvenance =
  | 'source'
  | 'handwriting'
  | 'ai-generated'
  | 'ai-assumption';

export interface AutopilotBudgetConfig {
  maxSteps: number;
  maxRetriesPerStep: number;
  maxEstimatedCostUsd: number;
  timeoutMs: number;
}

export interface AutopilotStepVerification {
  passed: boolean;
  confidence: number;
  notes: string[];
  uncertainFlags?: string[];
}

export interface AutopilotStep {
  id: string;
  title: string;
  objective: string;
  toolName: AutopilotToolName;
  toolInput: Record<string, unknown>;
  dependsOn: string[];
  autonomyCategory: AutonomyCategory;
  tier: 0 | 1 | 2;
  estimatedCostUsd: number;
  actualCostUsd?: number;
  latencyMs?: number;
  retries: number;
  status: AutopilotStepStatus;
  outputSummary?: string;
  outputData?: Record<string, unknown>;
  provenance?: AutopilotProvenance;
  verification?: AutopilotStepVerification;
  error?: string;
}

export interface AutopilotApprovalRequest {
  id: string;
  stepId: string;
  toolName: AutopilotToolName;
  category: 'B' | 'C';
  title: string;
  description: string;
  reversible: boolean;
  /** Optional ready-to-insert handwritten note payload for handleConfirmSafeInsert */
  insertSuggestion?: AgentInsertSuggestion;
  status: 'pending' | 'approved' | 'rejected';
  resolvedAt?: number;
}

export interface AutopilotAuditEntry {
  timestamp: number;
  stepId?: string;
  toolName?: AutopilotToolName;
  action: string;
  detail: string;
  costUsd?: number;
}

export interface AutopilotWorkflowRun {
  id: string;
  goalText: string;
  goalKind: AutopilotGoalKind;
  courseId: string;
  courseTitle: string;
  lang: 'he' | 'en';
  status: 'running' | 'awaiting_approval' | 'completed' | 'paused' | 'cancelled' | 'failed';
  createdAt: number;
  updatedAt: number;
  horizonDays?: number;
  steps: AutopilotStep[];
  pendingApprovals: AutopilotApprovalRequest[];
  totalCostUsd: number;
  summaryHeadline: string;
  summaryHighlights: string[];
  auditLog: AutopilotAuditEntry[];
}

export interface AutopilotScheduledReminder {
  id: string;
  courseId: string;
  title: string;
  cadence: 'daily' | 'weekly' | 'once';
  timeLabel: string;
  enabled: boolean;
  createdAt: number;
}

export interface AutopilotStore {
  version: 1;
  enabled: boolean;
  runs: AutopilotWorkflowRun[];
  reminders: AutopilotScheduledReminder[];
  updatedAt: number;
}


