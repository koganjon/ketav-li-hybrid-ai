import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  Hand,
  KeyRound,
  Lasso,
  Lightbulb,
  PenLine,
  Redo2,
  RotateCw,
  Send,
  Target,
  Trash2,
  Type as TypeIcon,
  Undo2,
} from 'lucide-react';
import type {
  CourseNotebook,
  PracticeDifficulty,
  PracticeErrorType,
  PracticeFeedback,
  PracticeQuestion,
} from '../types';
import {
  getInitialPracticeFeedback,
  getInitialPracticeQuestions,
} from '../data/initialData';
import type { HandwritingDNAStore, RawStroke } from '../engine/handwritingDNA';
import {
  getActiveWeakConceptsForCourse,
  getCourseMasteryStats,
  getDifficultyHebrewLabel,
  getErrorTypeHebrewLabel,
  getRecommendedDifficulty,
  type StudyMasteryStore,
} from '../engine/studyMastery';
import {
  recognizeInkAndSolve,
  serializePageText,
  solveMathLocally,
} from '../engine/notebookIntelligence';
import {
  DEFAULT_LOCAL_AI_CONFIG,
  checkPracticeWorkLocally,
  generateLocalPracticeQuestion,
  type LocalAiConfig,
} from '../engine/localAiEngine';
import {
  DEFAULT_AGENT_LEARNING_PROFILE,
  type AgentLearningProfile,
} from '../engine/privacyVault';
import {
  buildHandwritingDnaPromptContext,
  renderHandwritingDnaSpecimenSheet,
} from '../engine/handwritingInkBridge';
import {
  loadPersonalMemory,
  recordHandwritingConfirmation,
  savePersonalMemory,
} from '../engine/personalAiMemory';
import { DrawingCanvas, type DrawingCanvasHandle } from '../components/DrawingCanvas';
import { CourseVisualizer } from '../components/CourseVisualizations';
import { LimeUnderline, SparkIcon } from '../components/KetavBrand';
import { LivingInkCompanion } from '../components/LivingInkCompanion';
import { PersonalInkText } from '../components/PersonalInkText';
import { ConfirmModal } from '../components/ConfirmModal';
import { RefractionDiagram } from '../components/RefractionDiagram';
import {
  getActiveDirectCredentials,
  getActiveModelDisplayLabel,
  loadUserAiConfig,
  runDirectPracticeCheck,
  runDirectPracticeGenerate,
  subscribeUserAiConfig,
  type UserAiProviderConfig,
} from '../engine/userAiProviders';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';

interface PracticeSeed {
  courseId: string;
  pageNotes: string;
  topic: string;
  targetWeakConcept?: string;
}

interface PracticeScreenProps {
  dnaStore: HandwritingDNAStore;
  activeCourse: CourseNotebook;
  courses: CourseNotebook[];
  studyMastery: StudyMasteryStore;
  onSelectCourseId: (courseId: string) => void;
  solvedQuestionIds: string[];
  onMarkSolved: (questionId: string) => void;
  onRecordPracticeAttempt: (params: {
    courseId: string;
    courseTitle: string;
    concept: string;
    isCorrect: boolean;
    errorType?: PracticeErrorType;
    hintLevelUsed?: number;
  }) => void;
  onLearnFromPracticeInk?: (
    recognizedText: string,
    rawStrokes: RawStroke[],
    opts?: { lineStepPx?: number },
  ) => void;
  onHarvestPassiveBiomechanics?: (rawStrokes: RawStroke[]) => void;
  localAiConfig?: LocalAiConfig;
  agentProfile?: AgentLearningProfile;
  practiceSeed?: PracticeSeed | null;
  onConsumePracticeSeed?: () => void;
  onOpenModelPicker?: () => void;
  onOpenQuickInk?: () => void;
}

export function PracticeScreen({
  dnaStore,
  activeCourse,
  courses,
  studyMastery,
  onSelectCourseId,
  solvedQuestionIds,
  onMarkSolved,
  onRecordPracticeAttempt,
  onLearnFromPracticeInk,
  onHarvestPassiveBiomechanics,
  localAiConfig,
  agentProfile,
  practiceSeed,
  onConsumePracticeSeed,
  onOpenModelPicker,
  onOpenQuickInk,
}: PracticeScreenProps) {
  const { lang, dir, isRtl, t } = useLanguage();
  const { inkFocusMode, celebration, triggerCelebration } = useInkPreferences();
  const effLocalConfig = localAiConfig || DEFAULT_LOCAL_AI_CONFIG;
  const [userAiConfig, setUserAiConfig] = useState<UserAiProviderConfig>(() => loadUserAiConfig());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return subscribeUserAiConfig((cfg) => {
      setUserAiConfig(cfg);
      if (getActiveDirectCredentials(cfg)) {
        setErrorMsg(null);
      }
    });
  }, []);
  const hasDirectAiConnected = Boolean(getActiveDirectCredentials(userAiConfig));
  const activeEngineBadge = getActiveModelDisplayLabel(userAiConfig, lang);
  const effAgentProfile = agentProfile || DEFAULT_AGENT_LEARNING_PROFILE;
  const [questions, setQuestions] = useState<PracticeQuestion[]>(() =>
    getInitialPracticeQuestions(lang),
  );
  const [confirmClearInkOpen, setConfirmClearInkOpen] = useState<boolean>(false);

  // Sync built-in questions when UI language changes while keeping generated questions
  useEffect(() => {
    const localized = getInitialPracticeQuestions(lang);
    const localizedById = new Map(localized.map((q) => [q.id, q]));
    setQuestions((prev) => {
      const custom = prev.filter((q) => !localizedById.has(q.id));
      return [...localized, ...custom];
    });
    setFeedback((prev) => (prev.isPending ? getInitialPracticeFeedback(lang) : prev));
  }, [lang]);

  // Filter questions relevant to activeCourse; for custom user courses without generated questions yet, build a course-tailored starter instead of falling back to Optics
  const courseQuestions = useMemo(() => {
    const matched = questions.filter((q) => q.courseId === activeCourse.id);
    if (matched.length > 0) return matched;
    const activePage = activeCourse.pages?.[activeCourse.activePageIndex ?? 0];
    const firstTopic = activeCourse.notebooks?.[0]?.topics?.[0]?.title || activeCourse.title;
    const starterQuestion: PracticeQuestion = {
      id: `starter-q-${activeCourse.id}`,
      courseId: activeCourse.id,
      courseTitle: `${activeCourse.title} · ${firstTopic}`,
      topic: firstTopic,
      conceptTag: firstTopic,
      difficulty: 'foundation',
      questionText: t(
        `תרגול פתיחה לקורס "${activeCourse.title}": נסחו בכתב ידכם את הגדרת היסוד או הנוסחה המרכזית של הנושא "${firstTopic}", או לחצו על "צור שאלה חדשה לקורס" להפקת תרגיל מותאם מההערות שלכם.`,
        `Starter practice for "${activeCourse.title}": write out in your handwriting the core definition or key formula for "${firstTopic}", or click "Generate New Question" to create a tailored exercise from your notes.`,
      ),
      givenText: activePage?.formula
        ? t(`נוסחה מהמחברת: ${activePage.formula}`, `Formula from notebook: ${activePage.formula}`)
        : t(`נושא פעיל: ${firstTopic}`, `Active topic: ${firstTopic}`),
      solutionHeader: t('פתרון', 'Solution'),
      solutionSubHeader: t('שלבי פתרון מומלצים:', 'Recommended solution steps:'),
      expectedSteps: [
        t(`הגדרת המושג המרכזי בנושא ${firstTopic}`, `Define the key concept in ${firstTopic}`),
        activePage?.formula ||
          t(
            'רישום הנוסחה או העיקרון המנחה והצבת דוגמה',
            'Write the governing formula or principle and plug in an example',
          ),
      ],
      finalAnswer: activePage?.formula || firstTopic,
      n1: 1,
      n2: 1.5,
      angleDeg: 40,
      hasOpticsDiagram: false,
      hint: t(
        `היעזרו בסיכומים או בחומרי הקורס של "${activeCourse.title}" כדי להגדיר את המושג המרכזי.`,
        `Use your "${activeCourse.title}" summaries or course materials to define the core concept.`,
      ),
    };
    return [starterQuestion];
  }, [questions, activeCourse, t]);

  const [questionIndex, setQuestionIndex] = useState<number>(0);
  const [feedback, setFeedback] = useState<PracticeFeedback>(() =>
    getInitialPracticeFeedback(lang),
  );
  const [activeTool, setActiveTool] = useState<'view' | 'pen' | 'eraser'>('pen');
  const [penColor, setPenColor] = useState('#0D2B20');
  const [palmRejection, setPalmRejection] = useState(false);
  const [penDetected, setPenDetected] = useState(false);
  const [showOfficialSolution, setShowOfficialSolution] = useState(false);
  const [hintLevel, setHintLevel] = useState<number>(0);
  const [difficultyPref, setDifficultyPref] = useState<'auto' | PracticeDifficulty>('auto');
  const [customStepsText, setCustomStepsText] = useState('');
  const [followUpInput, setFollowUpInput] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [simAngle, setSimAngle] = useState(45);
  const [fromPageTopic, setFromPageTopic] = useState<string | null>(null);
  const [passiveLearnedNote, setPassiveLearnedNote] = useState<string | null>(null);
  const [isWritingInk, setIsWritingInk] = useState(false);

  const canvasHandleRef = useRef<DrawingCanvasHandle | null>(null);
  const writingIdleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
    };
  }, []);

  // Desktop keyboard shortcuts for fast pen/eraser/undo ergonomics
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          canvasHandleRef.current?.redo();
        } else {
          canvasHandleRef.current?.undo();
        }
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        canvasHandleRef.current?.redo();
        return;
      }
      if (!mod && !e.altKey) {
        if (key === 'p') setActiveTool('pen');
        else if (key === 'e') setActiveTool('eraser');
        else if (key === '1') {
          setPenColor('#0D2B20');
          setActiveTool('pen');
        } else if (key === '2') {
          setPenColor('#1F2937');
          setActiveTool('pen');
        } else if (key === '3') {
          setPenColor('#B48A4E');
          setActiveTool('pen');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const safeIdx = Math.min(questionIndex, Math.max(0, courseQuestions.length - 1));
  const currentQuestion = courseQuestions[safeIdx] || questions[0];
  const progressPct = Math.round(((safeIdx + 1) / Math.max(1, courseQuestions.length)) * 100);
  const isSolved = solvedQuestionIds.includes(currentQuestion.id);

  const courseStats = getCourseMasteryStats(studyMastery, activeCourse.id);
  const recommendedDiff = getRecommendedDifficulty(courseStats);
  const effectiveDiff: PracticeDifficulty = difficultyPref === 'auto' ? recommendedDiff : difficultyPref;
  const activeWeakConcepts = getActiveWeakConceptsForCourse(studyMastery, activeCourse.id);

  const socraticHintSteps = useMemo(() => {
    if (currentQuestion.hintSteps && currentQuestion.hintSteps.length > 0) {
      return currentQuestion.hintSteps;
    }
    return [
      currentQuestion.hint ||
        t(
          'זהו את העיקרון המרכזי ואת הנתונים הנתונים בשאלה.',
          'Identify the core principle and the values given in the question.',
        ),
      currentQuestion.expectedSteps[0]
        ? t(
            `כיוון נוסחתי: התחילו מ-${currentQuestion.expectedSteps[0]}`,
            `Formula direction: start with ${currentQuestion.expectedSteps[0]}`,
          )
        : t(
            'רשמו את הנוסחה המקשרת בין הגדלים לפני הצבת מספרים.',
            'Write the formula relating the quantities before substituting numbers.',
          ),
      currentQuestion.expectedSteps[1]
        ? t(
            `שלב ביניים: בדקו את ההצבה (${currentQuestion.expectedSteps[1]})`,
            `Intermediate step: check the substitution (${currentQuestion.expectedSteps[1]})`,
          )
        : t(
            'הציבו את הנתונים בזהירות ובדקו יחידות מידה (מעלות/רדיאנים).',
            'Substitute the values carefully and verify units (degrees/radians).',
          ),
    ];
  }, [currentQuestion, t]);

  const handleCheckSolution = async (followUp?: string) => {
    const strokesCount = canvasHandleRef.current?.getStrokes().length ?? 0;
    const hasTypedWork = customStepsText.trim().length > 0;

    if (!followUp && !hasTypedWork && strokesCount === 0) {
      setErrorMsg(
        t(
          'כתבו פתרון עם העט על הדף או הקלידו את השלבים לפני הבדיקה.',
          'Write your solution on the page with the pen or type your steps before checking.',
        ),
      );
      return;
    }

    setIsChecking(true);
    setErrorMsg(null);
    try {
      // Local-first Math Engine instant pre-check if user typed math (neutral preview while full answer check runs)
      if (hasTypedWork && !followUp) {
        const localEval = solveMathLocally(customStepsText);
        if (localEval.valid) {
          setFeedback({
            isCorrect: false,
            isPending: true,
            headline: t(
              `חישוב ביניים מקומי: ${localEval.valueText} (בודק מול התשובה...)`,
              `Local intermediate calc: ${localEval.valueText} (checking answer...)`,
            ),
            feedback: localEval.explanation,
            highlightedResult: localEval.valueText,
          });
        }
      }

      const rawStrokes = canvasHandleRef.current?.getStrokes() ?? [];
      if (!followUp && rawStrokes.length >= 4) {
        onHarvestPassiveBiomechanics?.(rawStrokes);
      }
      const localInkRecognition =
        !hasTypedWork && rawStrokes.length > 0
          ? recognizeInkAndSolve(rawStrokes, dnaStore)
          : null;
      const effectiveLocalWorkText =
        customStepsText.trim() || localInkRecognition?.text?.trim() || '';

      // Try private local AI checking first if configured (typed work, recognized ink, or strict local-only mode)
      if (
        !followUp &&
        effLocalConfig.routingMode !== 'cloud-only' &&
        (effectiveLocalWorkText.length > 0 || effLocalConfig.routingMode === 'local-only')
      ) {
        const localChecked = await checkPracticeWorkLocally({
          config: effLocalConfig,
          agentProfile: effAgentProfile,
          studyMastery,
          questionText: currentQuestion.questionText,
          givenText: currentQuestion.givenText,
          topic: currentQuestion.conceptTag || currentQuestion.topic,
          expectedAnswer: currentQuestion.finalAnswer,
          studentWorkText: effectiveLocalWorkText,
        });
        if (localChecked) {
          const nextFeedback: PracticeFeedback = {
            isCorrect: localChecked.isCorrect,
            isPending: false,
            headline: localChecked.headline,
            feedback: localChecked.feedback,
            highlightedResult: localChecked.highlightedResult,
            errorType: localChecked.errorType,
            weakConcept: localChecked.weakConcept || currentQuestion.conceptTag || currentQuestion.topic,
            stepByStepCorrection: localChecked.stepByStepCorrection,
            masteryDelta: localChecked.masteryDelta,
          };
          setFeedback(nextFeedback);
          onRecordPracticeAttempt({
            courseId: activeCourse.id,
            courseTitle: activeCourse.title,
            concept: nextFeedback.weakConcept || currentQuestion.conceptTag || currentQuestion.topic,
            isCorrect: nextFeedback.isCorrect,
            errorType: nextFeedback.errorType,
            hintLevelUsed: hintLevel,
          });
          if (nextFeedback.isCorrect) {
            onMarkSolved(currentQuestion.id);
            triggerCelebration({
              message: t('כל הכבוד! פתרון מדויק!', 'Great job! Accurate solution!'),
              screen: 'practice',
            });
            const localVerifiedInk =
              !hasTypedWork &&
              rawStrokes.length >= 2 &&
              localInkRecognition &&
              (localInkRecognition.confidence >= 68 || Boolean(localInkRecognition.mathResult?.valid))
                ? localInkRecognition.text.replace(/\s+/g, ' ').trim()
                : '';
            if (localVerifiedInk.length >= 2 && localVerifiedInk.length <= 120) {
              savePersonalMemory(
                recordHandwritingConfirmation(loadPersonalMemory(), {
                  text: localVerifiedInk,
                  rawGuess: localInkRecognition?.text || undefined,
                  courseTitle: activeCourse.title,
                }),
              );
              if (onLearnFromPracticeInk) {
                onLearnFromPracticeInk(localVerifiedInk, rawStrokes);
                setPassiveLearnedNote(
                  t(
                    'כתב היד מהפתרון חוזק בשקט בפרופיל ה-DNA שלך',
                    'Handwriting from your solution silently reinforced your DNA profile',
                  ),
                );
              }
            }
          }
          return;
        }
        if (effLocalConfig.routingMode === 'local-only') {
          throw new Error(
            t(
              'במצב מקומי בלבד הפתרון אינו נשלח לענן — הקלידו את התשובה לבדיקה מקומית.',
              'In local-only mode your work is not sent to the cloud — type your answer for local checking.',
            ),
          );
        }
      } else if (effLocalConfig.routingMode === 'local-only') {
        throw new Error(
          t(
            'במצב מקומי בלבד (ללא ענן) הפתרון אינו נשלח לשרת החיצוני.',
            'In local-only mode (no cloud) your work is not sent to external servers.',
          ),
        );
      }

      const canvasPng = rawStrokes.length > 0 ? canvasHandleRef.current?.exportImage() : undefined;
      const directCreds = getActiveDirectCredentials();
      if (!directCreds) {
        throw new Error(
          t(
            'כדי לבדוק פתרונות בכתב יד עם AI (ב-0 ₪ עלות שרת), לחצו למטה על "חבר מנוע AI חינמי" להדבקת מפתח Gemini 2.5 או Groq, או הקלידו את התשובה הסופית לבדיקה מקומית.',
            'To grade handwritten solutions with AI (zero server cost), click "Connect Free AI" below to paste a Gemini 2.5 or Groq key, or type your final answer for instant local grading.',
          ),
        );
      }

      const specimenImg =
        canvasPng ? renderHandwritingDnaSpecimenSheet(dnaStore) || undefined : undefined;
      const dnaContextStr =
        rawStrokes.length > 0
          ? buildHandwritingDnaPromptContext({
              dnaStore,
              pageStrokes: rawStrokes,
              circledLocalGuess: localInkRecognition?.text || undefined,
              hasSpecimenImage: Boolean(specimenImg),
              preferredDir: lang === 'en' ? 'ltr' : 'rtl',
              lang,
            })
          : undefined;

      const data = await runDirectPracticeCheck({
        creds: directCreds,
        questionText: currentQuestion.questionText,
        givenText: currentQuestion.givenText,
        topic: currentQuestion.conceptTag || currentQuestion.topic,
        expectedAnswer: currentQuestion.finalAnswer,
        expectedSteps: currentQuestion.expectedSteps,
        studentWorkText: customStepsText.trim() || undefined,
        canvasImageBase64: canvasPng || undefined,
        handwritingDnaContext: dnaContextStr,
        handwritingDnaSpecimenImage: specimenImg,
        followUpQuestion: followUp,
        hintLevelUsed: hintLevel,
        lang,
      });
      const nextFeedback: PracticeFeedback = {
        isCorrect: Boolean(data.isCorrect),
        isPending: false,
        headline: data.headline || t('בדיקת הפתרון הושלמה', 'Solution check complete'),
        feedback: data.feedback || '',
        highlightedResult: data.highlightedResult || currentQuestion.finalAnswer,
        errorType: data.errorType as PracticeErrorType | undefined,
        weakConcept: data.weakConcept || currentQuestion.conceptTag || currentQuestion.topic,
        stepByStepCorrection: data.stepByStepCorrection,
        masteryDelta: undefined,
      };
      const hasSubstantiveFeedback = Boolean(
        (data.feedback && data.feedback.trim().length > 0) ||
          (data.headline && data.headline.trim().length > 0 && data.isCorrect),
      );
      setFeedback(nextFeedback);
      if (!followUp && hasSubstantiveFeedback) {
        onRecordPracticeAttempt({
          courseId: activeCourse.id,
          courseTitle: activeCourse.title,
          concept: nextFeedback.weakConcept || currentQuestion.conceptTag || currentQuestion.topic,
          isCorrect: nextFeedback.isCorrect,
          errorType: nextFeedback.errorType,
          hintLevelUsed: hintLevel,
        });
        if (nextFeedback.isCorrect) {
          onMarkSolved(currentQuestion.id);
          triggerCelebration({
            message: t('כל הכבוד! פתרון מדויק!', 'Great job! Accurate solution!'),
            screen: 'practice',
          });
        }
        // Silent passive handwriting DNA + persistent handwriting memory learning ONLY from verified ink transcription (never typed text)
        const cloudTranscript = String(data.transcribedStudentWork || '')
          .replace(/\s+/g, ' ')
          .trim();
        const fallbackLocalInk =
          !cloudTranscript &&
          !hasTypedWork &&
          nextFeedback.isCorrect &&
          rawStrokes.length >= 2 &&
          localInkRecognition &&
          (localInkRecognition.confidence >= 68 || Boolean(localInkRecognition.mathResult?.valid))
            ? localInkRecognition.text.replace(/\s+/g, ' ').trim()
            : '';
        const transcriptToLearn = cloudTranscript || fallbackLocalInk;
        if (
          rawStrokes.length > 0 &&
          transcriptToLearn.length >= 2 &&
          transcriptToLearn.length <= 160
        ) {
          savePersonalMemory(
            recordHandwritingConfirmation(loadPersonalMemory(), {
              text: transcriptToLearn,
              rawGuess: localInkRecognition?.text || undefined,
              courseTitle: activeCourse.title,
            }),
          );
          if (onLearnFromPracticeInk) {
            onLearnFromPracticeInk(transcriptToLearn, rawStrokes);
            setPassiveLearnedNote(
              t(
                'כתב היד מהפתרון חוזק בשקט בפרופיל ה-DNA שלך',
                'Handwriting from your solution silently reinforced your DNA profile',
              ),
            );
          }
        }
      }
    } catch (err) {
      // Graceful local fallback when cloud/App Check is unavailable or offline
      try {
        const localFallback = await checkPracticeWorkLocally({
          config: effLocalConfig,
          agentProfile: effAgentProfile,
          studyMastery,
          questionText: currentQuestion.questionText,
          givenText: currentQuestion.givenText,
          topic: currentQuestion.conceptTag || currentQuestion.topic,
          expectedAnswer: currentQuestion.finalAnswer,
          studentWorkText: customStepsText.trim(),
        });
        if (localFallback) {
          const nextFeedback: PracticeFeedback = {
            isCorrect: localFallback.isCorrect,
            isPending: false,
            headline: localFallback.headline,
            feedback: localFallback.feedback,
            highlightedResult: localFallback.highlightedResult,
            errorType: localFallback.errorType,
            weakConcept: localFallback.weakConcept || currentQuestion.conceptTag || currentQuestion.topic,
            stepByStepCorrection: localFallback.stepByStepCorrection,
            masteryDelta: localFallback.masteryDelta,
          };
          setFeedback(nextFeedback);
          onRecordPracticeAttempt({
            courseId: activeCourse.id,
            courseTitle: activeCourse.title,
            concept: nextFeedback.weakConcept || currentQuestion.conceptTag || currentQuestion.topic,
            isCorrect: nextFeedback.isCorrect,
            errorType: nextFeedback.errorType,
            hintLevelUsed: hintLevel,
          });
          if (nextFeedback.isCorrect) {
            onMarkSolved(currentQuestion.id);
          }
          setErrorMsg(null);
          return;
        }
      } catch {
        // Ignore secondary local fallback error and surface original message below
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('שגיאה בבדיקת הפתרון', 'Error checking solution'),
      );
    } finally {
      setIsChecking(false);
    }
  };

  const generateQuestionFromContext = useCallback(
    async (opts?: {
      pageNotes?: string;
      topic?: string;
      previousQuestion?: string;
      courseObj?: CourseNotebook;
      targetWeakConcept?: string;
      difficultyOverride?: PracticeDifficulty;
    }) => {
      const targetCourse = opts?.courseObj || activeCourse;
      const targetTopic =
        opts?.targetWeakConcept || opts?.topic || targetCourse.handwrittenTitle || currentQuestion.topic;
      const activePage = targetCourse.pages?.[targetCourse.activePageIndex ?? 0];
      const fallbackNotes = [
        activePage ? serializePageText(activePage) : '',
        ...(targetCourse.materials || []).map((m) => m.fullExtractedText || m.summary),
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 8000);

      const targetWeakList = getActiveWeakConceptsForCourse(studyMastery, targetCourse.id).map(
        (w) => w.concept,
      );
      const chosenDiff =
        opts?.difficultyOverride ||
        (difficultyPref === 'auto'
          ? getRecommendedDifficulty(getCourseMasteryStats(studyMastery, targetCourse.id))
          : difficultyPref);

      setIsGenerating(true);
      setErrorMsg(null);
      try {
        let data: {
          conceptTag?: string;
          difficulty?: PracticeDifficulty;
          questionText: string;
          givenText: string;
          expectedSteps?: string[];
          finalAnswer: string;
          n1?: number;
          n2?: number;
          angleDeg?: number;
          hasOpticsDiagram?: boolean;
          hint?: string;
          hintSteps?: string[];
        } | null = null;

        const directCreds = getActiveDirectCredentials();
        if (directCreds) {
          data = await runDirectPracticeGenerate({
            creds: directCreds,
            courseTitle: targetCourse.title,
            topic: targetTopic,
            previousQuestion: opts?.previousQuestion,
            pageNotes: opts?.pageNotes ?? fallbackNotes,
            difficulty: chosenDiff,
            weakConcepts: targetWeakList,
            targetWeakConcept: opts?.targetWeakConcept,
            lang,
          });
        } else {
          data = await generateLocalPracticeQuestion({
            config: { ...effLocalConfig, routingMode: 'local-only' },
            agentProfile: effAgentProfile,
            studyMastery,
            courseTitle: targetCourse.title,
            topic: targetTopic,
            pageNotes: opts?.pageNotes ?? fallbackNotes,
            difficulty: chosenDiff,
            targetWeakConcept: opts?.targetWeakConcept,
          });
          if (!data) {
            throw new Error(
              t(
                'חברו מפתח Groq חינמי / OpenRouter / Claude בתוך Ink (או הפעילו Ollama מקומי) כדי ליצור שאלות תרגול חדשות מהמחברת.',
                'Connect a free Groq / OpenRouter / Claude key inside Ink (or enable local Ollama) to generate new practice questions from your notebook.',
              ),
            );
          }
        }
        if (!data) {
          throw new Error(t('שגיאה ביצירת שאלה חדשה', 'Error generating a new question'));
        }
        const newQuestion: PracticeQuestion = {
          id: `q-ai-${Date.now()}`,
          courseId: targetCourse.id,
          courseTitle: `${targetCourse.title} · ${targetTopic}`,
          topic: targetTopic,
          conceptTag: data.conceptTag || opts?.targetWeakConcept || targetTopic,
          difficulty: (data.difficulty as PracticeDifficulty) || chosenDiff,
          questionText: data.questionText,
          givenText: data.givenText,
          solutionHeader: t('פתרון', 'Solution'),
          solutionSubHeader: t('שלבי פתרון:', 'Solution steps:'),
          expectedSteps: Array.isArray(data.expectedSteps) ? data.expectedSteps : [],
          finalAnswer: data.finalAnswer,
          n1: typeof data.n1 === 'number' ? data.n1 : 1,
          n2: typeof data.n2 === 'number' ? data.n2 : 1.5,
          angleDeg: typeof data.angleDeg === 'number' ? data.angleDeg : 40,
          hasOpticsDiagram: Boolean(data.hasOpticsDiagram),
          hint:
            data.hint ||
            t('הציבו את הנתונים שלב אחר שלב.', 'Substitute the values step by step.'),
          hintSteps: Array.isArray(data.hintSteps) ? data.hintSteps : undefined,
        };

        setQuestions((prev) => {
          const next = [...prev, newQuestion];
          const matchedCount = next.filter((q) => q.courseId === targetCourse.id).length;
          setQuestionIndex(Math.max(0, matchedCount - 1));
          return next;
        });

        canvasHandleRef.current?.clear();
        setCustomStepsText('');
        setShowOfficialSolution(false);
        setHintLevel(0);
        if (opts?.targetWeakConcept) {
          setFromPageTopic(
            t(
              `חיזוק חולשה: ${opts.targetWeakConcept}`,
              `Target weak spot: ${opts.targetWeakConcept}`,
            ),
          );
        } else if (opts?.pageNotes) {
          setFromPageTopic(targetTopic);
        } else {
          setFromPageTopic(null);
        }
        setFeedback({
          isCorrect: true,
          isPending: true,
          headline: opts?.targetWeakConcept
            ? t(
                `שאלת חיזוק ממוקדת: ${opts.targetWeakConcept}`,
                `Targeted reinforcement: ${opts.targetWeakConcept}`,
              )
            : opts?.pageNotes
              ? t(
                  `שאלה מותאמת מדף "${targetTopic}"`,
                  `Tailored question from "${targetTopic}"`,
                )
              : t(
                  `שאלה חדשה ברמת ${getDifficultyHebrewLabel(chosenDiff, lang)}`,
                  `New ${getDifficultyHebrewLabel(chosenDiff, lang)} question`,
                ),
          feedback: t(
            'כתבו את הפתרון בכתב יד (עם עט או Apple Pencil) ולחצו על "בדוק פתרון".',
            'Write your solution by hand (with stylus or Apple Pencil) and click "Check Solution".',
          ),
          highlightedResult: '',
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t('שגיאה ביצירת שאלה חדשה', 'Error generating a new question'),
        );
      } finally {
        setIsGenerating(false);
      }
    },
    [
      activeCourse,
      currentQuestion.topic,
      difficultyPref,
      studyMastery,
      effLocalConfig,
      effAgentProfile,
      lang,
      t,
    ],
  );

  useEffect(() => {
    if (!practiceSeed) return;
    const targetCourse = courses.find((c) => c.id === practiceSeed.courseId) || activeCourse;
    onConsumePracticeSeed?.();
    void generateQuestionFromContext({
      pageNotes: practiceSeed.pageNotes,
      topic: practiceSeed.topic,
      courseObj: targetCourse,
      targetWeakConcept: practiceSeed.targetWeakConcept,
    });
  }, [practiceSeed, courses, activeCourse, onConsumePracticeSeed, generateQuestionFromContext]);

  const handleNextQuestion = () => {
    const nextIdx = (safeIdx + 1) % courseQuestions.length;
    setQuestionIndex(nextIdx);
    canvasHandleRef.current?.clear();
    setCustomStepsText('');
    setShowOfficialSolution(false);
    setHintLevel(0);
    setFromPageTopic(null);
    setErrorMsg(null);
    setFeedback(getInitialPracticeFeedback(lang));
  };

  const handleGenerateSimilar = async () => {
    await generateQuestionFromContext({
      previousQuestion: currentQuestion.questionText,
    });
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpInput.trim()) return;
    const msg = followUpInput.trim();
    setFollowUpInput('');
    await handleCheckSolution(msg);
  };

  return (
    <div dir={dir} className="flex-1 bg-ketav-desk min-h-screen flex flex-col overflow-y-auto">
      <header className="px-6 md:px-8 pt-4 pb-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2">
              <SparkIcon className="w-4 h-4" color="#84CC16" />
              <h1 className="text-lg font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                {t('מתרגלים לפי המחברת שלך', 'Practice from Your Notebook')}
              </h1>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#093626] dark:text-[#C8DED2] font-mono-num">
              <Brain className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>{t(`שליטה ${courseStats.masteryScore}%`, `Mastery ${courseStats.masteryScore}%`)}</span>
              {courseStats.retentionDecayPoints && courseStats.retentionDecayPoints > 0 ? (
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded bg-[#FEF3C7] dark:bg-amber-950/60 text-[#92400E] dark:text-amber-300"
                  title={t(
                    'ציון השליטה דעך מעט עקב חוסר תרגול לאחרונה — תרגיל אחד ירענן אותו!',
                    'Mastery decayed slightly due to inactivity — one exercise will refresh it!',
                  )}
                >
                  {t(`רענון -${courseStats.retentionDecayPoints}%`, `Refresh -${courseStats.retentionDecayPoints}%`)}
                </span>
              ) : null}
            </span>
            {courseStats.streak > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#92400E] dark:text-amber-300 font-mono-num">
                <Flame className="w-3.5 h-3.5 text-[#D97706] dark:text-amber-400" />
                <span>{t(`רצף ${courseStats.streak}`, `Streak ${courseStats.streak}`)}</span>
              </span>
            )}
            {isSolved && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3F6212] dark:text-[#A3E635]">
                <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                <span>{t('נפתרה', 'Solved')}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={activeCourse.id}
              onChange={(e) => {
                onSelectCourseId(e.target.value);
                setQuestionIndex(0);
                setShowOfficialSolution(false);
                setHintLevel(0);
                setFeedback(getInitialPracticeFeedback(lang));
              }}
              className="bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#112A20] dark:text-[#EAF3EE]"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {t(`קורס: ${c.title}`, `Course: ${c.title}`)}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-lg p-0.5 text-[11px]">
              {(
                [
                  { id: 'auto', label: t(`מותאם (${getDifficultyHebrewLabel(recommendedDiff, lang)})`, `Adaptive (${getDifficultyHebrewLabel(recommendedDiff, lang)})`) },
                  { id: 'foundation', label: t('בסיסי', 'Foundation') },
                  { id: 'application', label: t('יישום', 'Application') },
                  { id: 'exam', label: t('מבחן', 'Exam') },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDifficultyPref(d.id)}
                  className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                    difficultyPref === d.id
                      ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] font-semibold'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div className="w-20 h-2 bg-[#E2DDD0] dark:bg-[#1C332B] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#84CC16] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-xs text-[#4B5E55] dark:text-[#9AB1A6] font-mono-num">
              {safeIdx + 1}/{courseQuestions.length}
            </span>
          </div>
        </div>

        {/* Weak Concepts & Spaced Repetition Target Queue */}
        {activeWeakConcepts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-[#FAF4E4] dark:bg-amber-950/35 border border-[#E7D8B5] dark:border-amber-800/60 rounded-xl px-3.5 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#7A4A11] dark:text-amber-300">
              <Target className="w-3.5 h-3.5 text-[#B45309] dark:text-amber-400" />
              <span>{t('מוקד חיזוק וחזרה מרווחת:', 'Reinforcement & Spaced Repetition:')}</span>
            </span>
            {activeWeakConcepts.slice(0, 4).map((wc) => (
              <button
                key={wc.id}
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  void generateQuestionFromContext({
                    targetWeakConcept: wc.concept,
                    difficultyOverride: effectiveDiff,
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#14251F] hover:bg-[#FEF3C7] dark:hover:bg-amber-950/60 border border-[#E5C98B] dark:border-amber-700/60 text-[#7A4A11] dark:text-amber-200 font-medium transition-colors cursor-pointer"
                title={
                  wc.mastered
                    ? t(
                        'הגיע מועד החזרה המרווחת (Spaced Repetition) למושג זה',
                        'This concept is due for Spaced Repetition review',
                      )
                    : t(
                        'לחץ ליצירת תרגיל ממוקד לתיקון חולשה זו',
                        'Click to generate a targeted drill for this weak spot',
                      )
                }
              >
                <span>{wc.concept}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#FEF3C7] dark:bg-amber-900/50 font-semibold">
                  {wc.mastered
                    ? t('חזרה מרווחת ↻', 'Spaced review ↻')
                    : wc.consecutiveCorrect && wc.consecutiveCorrect > 0
                      ? t(`רצף ${wc.consecutiveCorrect}/2 ✦`, `Streak ${wc.consecutiveCorrect}/2 ✦`)
                      : t('חזק ✦', 'Practice ✦')}
                </span>
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="flex-1 px-6 md:px-8 pb-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 flex flex-col gap-3">
          <div className="bg-white/95 dark:bg-[#11201B] border border-[#E2DDD0] dark:border-[#243D33] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs">
            {/* Drawing Tools Cluster */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTool('pen')}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  activeTool === 'pen'
                    ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                    : 'text-[#5A6B62] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                }`}
                title={t('כתוב בכתב יד על הדף', 'Write by hand on the page')}
              >
                <PenLine className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('eraser')}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  activeTool === 'eraser'
                    ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                    : 'text-[#5A6B62] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                }`}
                title={t('מחק', 'Eraser')}
              >
                <Eraser className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTool('view')}
                className={`p-2 rounded-lg transition-colors cursor-pointer ${
                  activeTool === 'view'
                    ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                    : 'text-[#5A6B62] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                }`}
                title={t('בחירה / גלילה', 'Select / Scroll')}
              >
                <Lasso className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setPalmRejection((p) => !p)}
                title={
                  palmRejection
                    ? penDetected
                      ? t('עט חכם פעיל (דוחה כף יד)', 'Smart Stylus Active (palm rejection on)')
                      : t('מצב עט חכם (דוחה כף יד)', 'Smart Stylus Mode (palm rejection on)')
                    : t('מגע + עט (לחץ להפעלת מצב עט חכם)', 'Touch + Pen (click for Smart Stylus mode)')
                }
                aria-label={t('מצב עט חכם', 'Smart Stylus Mode')}
                aria-pressed={palmRejection}
                className={`p-2 rounded-lg cursor-pointer transition-colors ${
                  palmRejection
                    ? 'bg-[#093626] dark:bg-[#193529] text-[#A3E635] ring-1 ring-[#84CC16]'
                    : 'text-[#5A6B62] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                }`}
              >
                <Hand className="w-4 h-4" />
              </button>

              <span className="h-5 w-px bg-[#E2DDD0] dark:bg-[#243D33] mx-1" />

              <div className="flex items-center gap-1.5 px-0.5">
                {['#0D2B20', '#1F2937', '#B48A4E'].map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      setPenColor(col);
                      setActiveTool('pen');
                    }}
                    aria-label={t('צבע עט', 'Pen color')}
                    className={`w-4 h-4 rounded-full cursor-pointer ring-1 ring-black/15 dark:ring-white/25 ${
                      penColor === col ? 'ring-2 ring-offset-2 ring-[#84CC16] dark:ring-offset-[#11201B]' : ''
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>

              <span className="h-5 w-px bg-[#E2DDD0] dark:bg-[#243D33] mx-1" />

              <button
                type="button"
                onClick={() => canvasHandleRef.current?.undo()}
                className="p-2 rounded-lg text-[#5A6B62] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                title={t('בטל', 'Undo')}
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => canvasHandleRef.current?.redo()}
                className="p-2 rounded-lg text-[#5A6B62] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                title={t('בצע שוב', 'Redo')}
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const count = canvasHandleRef.current?.getStrokes().length ?? 0;
                  if (count > 0) {
                    setConfirmClearInkOpen(true);
                    return;
                  }
                  canvasHandleRef.current?.clear();
                }}
                title={t('נקה דיו מהדף', 'Clear ink from page')}
                aria-label={t('נקה דיו', 'Clear ink')}
                className="p-2 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:text-red-700 dark:hover:text-red-400 hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            {/* Study Actions Cluster */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHintLevel((lvl) => (lvl >= socraticHintSteps.length ? 0 : lvl + 1))}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  hintLevel > 0
                    ? 'bg-[#FEF3C7] dark:bg-amber-950/60 text-[#92400E] dark:text-amber-300 border border-[#FCD34D] dark:border-amber-700/70'
                    : 'bg-[#F4F1EA] dark:bg-[#152721] hover:bg-[#EAE4D8] dark:hover:bg-[#1C332B] text-[#112A20] dark:text-[#EAF3EE]'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5 text-[#CA8A04] dark:text-amber-400" />
                <span>
                  {hintLevel === 0
                    ? t('רמז', 'Hint')
                    : hintLevel < socraticHintSteps.length
                      ? `${t('רמז', 'Hint')} ${hintLevel}/${socraticHintSteps.length}`
                      : t('הסתר רמז', 'Hide')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowOfficialSolution((s) => !s)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F4F1EA] dark:bg-[#152721] hover:bg-[#EAE4D8] dark:hover:bg-[#1C332B] text-xs font-semibold text-[#112A20] dark:text-[#EAF3EE] cursor-pointer"
              >
                {showOfficialSolution ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>
                  {showOfficialSolution ? t('הסתר פתרון', 'Hide') : t('פתרון', 'Solution')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCheckSolution()}
                disabled={isChecking}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-xs font-semibold text-white dark:text-[#093626] shadow-2xs cursor-pointer"
              >
                <SparkIcon className="w-3.5 h-3.5" color="#A3E635" />
                <span>{isChecking ? t('בודק...', 'Checking...') : t('בדוק פתרון', 'Check')}</span>
              </button>
            </div>
          </div>

          <div className="relative flex-1 bg-lined-paper rounded-2xl border border-[#DDD6C7] shadow-[0_14px_34px_rgba(9,54,38,0.09)] p-6 sm:p-8 space-y-5 min-h-[480px] overflow-hidden">
            {isGenerating && (
              <div className="absolute inset-0 z-40 bg-[#FBF8F1]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 p-6 text-center">
                <RotateCw className="w-7 h-7 text-[#65A30D] animate-spin" />
                <div className="text-sm font-bold text-[#093626]">
                  {t(
                    `מייצר שאלת תרגול חדשה מהמחברת שלך (${activeCourse.title})...`,
                    `Generating a new practice question from your notebook (${activeCourse.title})...`,
                  )}
                </div>
                <div className="text-xs text-[#586A61]">
                  {t(
                    'מתאים את רמת הקושי והנושא לתוכן ההערות ולנושאים לחיזוק',
                    'Adapting difficulty and topic to your notes and weak concepts',
                  )}
                </div>
              </div>
            )}
            {fromPageTopic && (
              <div className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E9F2DD] border border-[#C5DCA4] text-[11px] font-semibold text-[#093626]">
                <SparkIcon className="w-3 h-3" color="#65A30D" />
                <span>
                  {t(
                    `שאלה זו נוצרה ישירות מהערות הדף "${fromPageTopic}"`,
                    `Generated directly from notes on "${fromPageTopic}"`,
                  )}
                </span>
              </div>
            )}

            <div className="relative z-10 bg-[#F4EFE0]/90 border border-[#DFD8C5] rounded-2xl p-5 text-center space-y-2">
              <p className="text-base sm:text-lg font-bold text-[#0B2A1E] leading-relaxed">
                {currentQuestion.questionText}
              </p>
              <p className="text-sm text-[#374B42] font-math">{currentQuestion.givenText}</p>
            </div>

            {hintLevel > 0 && (
              <div className="relative z-30 bg-[#FEF9E7]/95 border border-[#FCD34D] rounded-xl px-4 py-3 text-xs text-[#78350F] text-start space-y-1.5">
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {t(
                      `סולם רמזים סוקרטי (${hintLevel}/${socraticHintSteps.length})`,
                      `Socratic Hint Ladder (${hintLevel}/${socraticHintSteps.length})`,
                    )}
                  </span>
                  {hintLevel < socraticHintSteps.length && (
                    <button
                      type="button"
                      onClick={() => setHintLevel((l) => Math.min(socraticHintSteps.length, l + 1))}
                      className="text-[11px] underline cursor-pointer"
                    >
                      {t(`פתח רמז שלב ${hintLevel + 1}`, `Reveal hint step ${hintLevel + 1}`)}
                    </button>
                  )}
                </div>
                {socraticHintSteps.slice(0, hintLevel).map((stepText, idx) => (
                  <div key={idx} className="leading-relaxed">
                    <span className="font-bold">{t(`שלב ${idx + 1}:`, `Step ${idx + 1}:`)}</span> {stepText}
                  </div>
                ))}
              </div>
            )}

            <div className="relative z-10 space-y-4 pt-1">
              <div className="flex flex-col items-center">
                <PersonalInkText
                  text={currentQuestion.solutionHeader}
                  dna={dnaStore}
                  sizePx={26}
                  className="justify-center"
                />
                <LimeUnderline className="w-24 h-3 mt-0.5" />
              </div>

              {showOfficialSolution ? (
                <div dir="auto" className="space-y-3 text-center bg-white/75 rounded-2xl border border-[#DCE4D8] p-4">
                  <div className="text-xs font-semibold text-[#586A61] font-sans" dir={dir}>
                    {currentQuestion.solutionSubHeader}
                  </div>
                  {currentQuestion.expectedSteps.map((step, idx) => (
                    <div key={idx} dir="auto" className="flex justify-center">
                      <PersonalInkText
                        text={step}
                        dna={dnaStore}
                        sizePx={20}
                        inkColor="#112A20"
                        className="justify-center"
                      />
                    </div>
                  ))}
                  <div className="flex justify-center pt-1">
                    <div className="recognition-box px-7 py-2 rounded-xl flex justify-center">
                      <PersonalInkText
                        text={currentQuestion.finalAnswer}
                        dna={dnaStore}
                        sizePx={23}
                        inkColor="#0D2B20"
                        className="justify-center"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center text-xs text-[#6B7280] pointer-events-none select-none py-6">
                  {t(
                    'דף פתרון נקי ומוכן — כתבו עם Apple Pencil או עכבר על השורות, או הקלידו מטה',
                    'Clean solution sheet ready — write on the lines with Apple Pencil or mouse, or type below',
                  )}
                </div>
              )}
            </div>

            {/* Freehand Writing Canvas Overlay */}
            <div
              className={`absolute inset-0 z-20 ${
                activeTool === 'pen' || activeTool === 'eraser'
                  ? 'pointer-events-auto'
                  : 'pointer-events-none'
              }`}
            >
              <DrawingCanvas
                penColor={penColor}
                isEraser={activeTool === 'eraser'}
                palmRejection={palmRejection}
                onPenDetected={() => {
                  setPenDetected(true);
                  setPalmRejection(true);
                }}
                onWritingStart={() => {
                  if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
                  setIsWritingInk(true);
                }}
                onWritingEnd={() => {
                  if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
                  writingIdleTimerRef.current = window.setTimeout(() => setIsWritingInk(false), 1100);
                }}
                pageKey={`practice-${currentQuestion.id}`}
                canvasRefExternal={canvasHandleRef}
                className="w-full h-full"
              />
            </div>

            {/* Optional quick keyboard math entry below canvas */}
            <div className="relative z-30 pt-24">
              <div className="flex items-center gap-2 bg-white/90 border border-[#DFD8CA] rounded-xl p-2">
                <TypeIcon className="w-4 h-4 text-[#6B7280] ms-1 shrink-0" />
                <input
                  type="text"
                  dir="auto"
                  value={customStepsText}
                  onChange={(e) => setCustomStepsText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isChecking) {
                      e.preventDefault();
                      void handleCheckSolution();
                    }
                  }}
                  placeholder={t(
                    'אופציונלי: הקלד שלב או משוואה לבדיקה מיידית (למשל arcsin((1/1.5)*sin(45)))',
                    'Optional: type a step or equation for instant check (e.g. arcsin((1/1.5)*sin(45)))',
                  )}
                  className="flex-1 bg-transparent text-xs font-math px-2 py-1 focus:outline-none text-start"
                />
                <button
                  type="button"
                  onClick={() => handleCheckSolution()}
                  disabled={isChecking}
                  className="px-3 py-1 rounded-lg bg-[#E9F2DD] hover:bg-[#DCEBC8] text-xs font-semibold text-[#093626] cursor-pointer"
                >
                  {t('בדוק', 'Check')}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Side Panel: Coach */}
        <div className="lg:col-span-4 bg-white/95 dark:bg-[#11201B] border border-[#E2DDD0] dark:border-[#243D33] rounded-2xl p-5 shadow-[0_12px_30px_rgba(9,54,38,0.06)] dark:shadow-[0_12px_30px_rgba(0,0,0,0.35)] flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <LivingInkCompanion
                  behavior={
                    isWritingInk || inkFocusMode
                      ? 'quiet'
                      : celebration || (feedback.isCorrect && !feedback.isPending)
                        ? 'celebrate'
                        : isChecking || isGenerating
                          ? 'context'
                          : 'idle'
                  }
                  inkState={
                    isWritingInk || inkFocusMode
                      ? 'paused'
                      : isChecking || isGenerating
                        ? 'thinking'
                        : celebration || (feedback.isCorrect && !feedback.isPending)
                          ? 'complete'
                          : 'idle'
                  }
                  size="sm"
                  message={
                    celebration
                      ? celebration.message || t('כל הכבוד!', 'Great job!')
                      : isWritingInk
                        ? t('שקט בזמן שאתה פותר', 'Quiet while you solve')
                        : !feedback.isPending && feedback.isCorrect
                          ? t('כל הכבוד! פתרון מדויק!', 'Great job! Spot-on solution!')
                          : t('צריך רמז לפתרון?', 'Need a quick hint?')
                  }
                  forceBubble={Boolean(celebration) || (!feedback.isPending && feedback.isCorrect)}
                  onPrimaryClick={onOpenQuickInk}
                  actions={
                    hintLevel < socraticHintSteps.length
                      ? [
                          {
                            id: 'next-hint',
                            label: t('תן רמז', 'Give Hint'),
                            primary: true,
                            icon: <Lightbulb className="w-3 h-3 text-[#A3E635]" />,
                            onClick: () =>
                              setHintLevel((l) => Math.min(socraticHintSteps.length, l + 1)),
                          },
                        ]
                      : undefined
                  }
                />
                <div>
                  <h2 className="text-base font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('המאמן שלי', 'My Study Coach')}
                  </h2>
                  {onOpenModelPicker && (
                    <button
                      type="button"
                      onClick={onOpenModelPicker}
                      className={`mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors cursor-pointer ${
                        hasDirectAiConnected
                          ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] hover:bg-[#DCEBC8]'
                          : 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] hover:bg-[#0D4A35]'
                      }`}
                    >
                      <KeyRound className="w-2.5 h-2.5" />
                      <span>
                        {hasDirectAiConnected
                          ? activeEngineBadge.badgeLabel
                          : t('חבר AI חינמי ✦', 'Connect Free AI ✦')}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {currentQuestion.difficulty && (
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-semibold">
                    {getDifficultyHebrewLabel(currentQuestion.difficulty, lang)}
                  </span>
                )}
                <span className="text-[11px] px-2.5 py-1 rounded-lg bg-[#F4F1EA] dark:bg-[#152721] text-[#374B42] dark:text-[#C4D6CD] border border-[#E5E0D5] dark:border-[#243D33]">
                  {currentQuestion.conceptTag || currentQuestion.topic}
                </span>
              </div>
            </div>

            <div
              className={`p-4 rounded-xl border space-y-2 text-start ${
                feedback.isPending
                  ? 'bg-[#F4F1EA] dark:bg-[#152721] border-[#DFD8CA] dark:border-[#243D33]'
                  : feedback.isCorrect
                    ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#C5DCA4] dark:border-[#34614A]'
                    : 'bg-[#FEF3C7] dark:bg-amber-950/45 border-[#FCD34D] dark:border-amber-700/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{feedback.headline}</span>
                {!feedback.isPending && feedback.errorType && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      feedback.isCorrect
                        ? 'bg-white/90 dark:bg-[#0D1A15] text-[#1D3B14] dark:text-[#A3E635]'
                        : 'bg-white/90 dark:bg-[#0D1A15] text-[#92400E] dark:text-amber-300'
                    }`}
                  >
                    {getErrorTypeHebrewLabel(feedback.errorType, lang)}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#2B4237] dark:text-[#C4D6CD] leading-relaxed">{feedback.feedback}</p>
              {feedback.stepByStepCorrection && (
                <div className="bg-white/80 dark:bg-[#0D1A15] rounded-lg border border-[#E2DDD0] dark:border-[#243D33] px-2.5 py-2 text-[11px] text-[#112A20] dark:text-[#EAF3EE]">
                  <span className="font-bold">
                    {t('תיקון וחיזוק נקודתי: ', 'Targeted correction: ')}
                  </span>
                  {feedback.stepByStepCorrection}
                </div>
              )}
              {feedback.highlightedResult && (
                <div dir="ltr" className="pt-1 font-math italic text-sm font-semibold text-[#093626] dark:text-[#A3E635] text-center">
                  {feedback.highlightedResult}
                </div>
              )}
            </div>

            {passiveLearnedNote && (
              <div className="px-3 py-1.5 rounded-lg bg-[#E9F2DD]/80 dark:bg-[#193529] border border-[#C5DCA4] dark:border-[#34614A] text-[11px] font-medium text-[#1D3B14] dark:text-[#ECFDF5] flex items-center justify-between gap-2">
                <span>✦ {passiveLearnedNote}</span>
                <button
                  type="button"
                  onClick={() => setPassiveLearnedNote(null)}
                  className="text-[10px] opacity-70 hover:opacity-100 cursor-pointer"
                >
                  {t('סגור', 'Dismiss')}
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs text-red-700 dark:text-red-300 space-y-2">
                <div>{errorMsg}</div>
                {!hasDirectAiConnected && onOpenModelPicker && (
                  <button
                    type="button"
                    onClick={onOpenModelPicker}
                    className="w-full py-2 px-3 rounded-lg bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>
                      {t(
                        'חבר מנוע AI חינמי בלחיצה (Gemini 2.5 / Groq) ✦',
                        '1-Click Connect Free AI (Gemini 2.5 / Groq) ✦',
                      )}
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className="bg-[#F7FAF6] dark:bg-[#0D1A15] rounded-xl border border-[#DCE4DC] dark:border-[#233B32] p-3">
              {currentQuestion.hasOpticsDiagram ? (
                <RefractionDiagram
                  mode="interactive"
                  angleDeg={currentQuestion.angleDeg}
                  n1={currentQuestion.n1}
                  n2={currentQuestion.n2}
                  compact
                />
              ) : (
                <CourseVisualizer
                  course={activeCourse}
                  angleDeg={simAngle}
                  onAngleChange={setSimAngle}
                />
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleNextQuestion}
                className="w-full py-3 px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{t('לשאלה הבאה', 'Next Question')}</span>
                {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleGenerateSimilar}
                disabled={isGenerating}
                className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#F7F5F0] dark:hover:bg-[#1C332B] border border-[#D8D2C5] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE] font-medium text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                <span>
                  {isGenerating
                    ? t('יוצר שאלה חדשה...', 'Generating question...')
                    : t('צור שאלה חדשה לקורס', 'Generate New Question')}
                </span>
              </button>
            </div>
          </div>

          <form onSubmit={handleFollowUpSubmit} className="pt-2 border-t border-[#EFECE4] dark:border-[#233B32]">
            <div className="flex items-center gap-2 bg-[#F7F5F0] dark:bg-[#0D1A15] border border-[#E2DDD0] dark:border-[#243D33] rounded-xl px-3 py-1.5">
              <input
                type="text"
                value={followUpInput}
                onChange={(e) => setFollowUpInput(e.target.value)}
                placeholder={t('שאל את המאמן על דרך הפתרון...', 'Ask the coach about this solution...')}
                className="flex-1 bg-transparent text-xs text-[#112A20] dark:text-[#EAF3EE] placeholder:text-[#78857E] dark:placeholder:text-[#6E897E] focus:outline-none py-1.5 text-start"
              />
              <button
                type="submit"
                disabled={isChecking || !followUpInput.trim()}
                className="w-7 h-7 rounded-lg bg-[#E4EDE3] dark:bg-[#193529] hover:bg-[#CFE2CD] dark:hover:bg-[#234939] disabled:opacity-50 text-[#093626] dark:text-[#A3E635] flex items-center justify-center transition-colors cursor-pointer"
                aria-label={t('שלח שאלה למאמן', 'Send question to coach')}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmClearInkOpen}
        title={t('ניקוי דיו מהדף', 'Clear Page Ink')}
        message={t(
          'לנקות את כל הדיו מהדף? (ניתן גם לבטל עם ביטול פעולה)',
          'Clear all ink from the page? (You can also undo)',
        )}
        confirmLabel={t('נקה דיו', 'Clear Ink')}
        destructive
        onConfirm={() => {
          canvasHandleRef.current?.clear();
          setConfirmClearInkOpen(false);
        }}
        onCancel={() => setConfirmClearInkOpen(false)}
      />
    </div>
  );
}
