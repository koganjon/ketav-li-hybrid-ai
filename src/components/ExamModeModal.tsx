import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookMarked,
  Check,
  CheckCircle2,
  Clock,
  FileDown,
  Layers,
  Printer,
  RotateCcw,
  Sigma,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { CourseNotebook } from '../types';
import type { HandwritingDNAStore } from '../engine/handwritingDNA';
import type { StudyMasteryStore } from '../engine/studyMastery';
import {
  buildCourseExamQuestions,
  buildCourseFlashcards,
  extractCourseFormulaSheet,
  formulaSheetToNotebookBullets,
} from '../engine/examGenerator';
import { exportNotebookAsStyledPdf } from '../engine/exportPage';
import { PersonalInkText } from './PersonalInkText';
import { useLanguage } from '../i18n/LanguageContext';

export type ExamModeTab = 'cheatsheet' | 'flashcards' | 'exam';

interface ExamModeModalProps {
  isOpen: boolean;
  initialTab?: ExamModeTab;
  course: CourseNotebook;
  dnaStore: HandwritingDNAStore;
  studyMastery: StudyMasteryStore;
  onClose: () => void;
  onSaveCheatSheetToNotebook?: (payload: {
    courseId: string;
    title: string;
    formula: string;
    bullets: string[];
  }) => void;
  onRecordFlashcardConfidence?: (params: {
    courseId: string;
    courseTitle: string;
    conceptTag: string;
    confident: boolean;
  }) => void;
  onRecordPracticeAttempt?: (params: {
    courseId: string;
    courseTitle: string;
    concept: string;
    isCorrect: boolean;
    errorType?: 'concept' | 'algebra' | 'substitution' | 'units' | 'incomplete';
  }) => void;
}

const DURATION_OPTIONS_MIN = [15, 30, 45] as const;

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ExamModeModal({
  isOpen,
  initialTab = 'cheatsheet',
  course,
  dnaStore,
  studyMastery,
  onClose,
  onSaveCheatSheetToNotebook,
  onRecordFlashcardConfidence,
  onRecordPracticeAttempt,
}: ExamModeModalProps) {
  const { dir, lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<ExamModeTab>(initialTab);
  const [renderInHandwriting, setRenderInHandwriting] = useState(true);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Flashcards state
  const [cardIdx, setCardIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionStats, setSessionStats] = useState({ mastered: 0, review: 0 });

  // Timed Exam state
  const [examMinutes, setExamMinutes] = useState<number>(15);
  const [examPhase, setExamPhase] = useState<'setup' | 'running' | 'finished'>('setup');
  const [secondsLeft, setSecondsLeft] = useState<number>(15 * 60);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setSavedToast(null);
      setCardIdx(0);
      setIsFlipped(false);
    }
  }, [isOpen, initialTab, course.id]);

  // Countdown timer when exam is running
  useEffect(() => {
    if (!isOpen || examPhase !== 'running') return;
    if (secondsLeft <= 0) {
      setExamPhase('finished');
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setExamPhase('finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, examPhase, secondsLeft]);

  const formulaSheet = useMemo(
    () => extractCourseFormulaSheet(course, lang),
    [course, lang],
  );

  const flashcards = useMemo(
    () => buildCourseFlashcards(course, studyMastery, lang),
    [course, studyMastery, lang],
  );

  const examQuestions = useMemo(
    () => buildCourseExamQuestions(course, studyMastery, lang, 8),
    [course, studyMastery, lang],
  );

  if (!isOpen) return null;

  const handleSaveCheatSheet = () => {
    if (!onSaveCheatSheetToNotebook) return;
    const payload = formulaSheetToNotebookBullets(formulaSheet, lang);
    onSaveCheatSheetToNotebook({
      courseId: course.id,
      ...payload,
    });
    setSavedToast(
      t(
        'דף הנוסחאות נשמר כדף חדש במחברת הקורס!',
        'Formula cheat sheet saved as a new page in your course notebook!',
      ),
    );
  };

  const handleExportCheatSheetPdf = async () => {
    setIsExportingPdf(true);
    try {
      const payload = formulaSheetToNotebookBullets(formulaSheet, lang);
      await exportNotebookAsStyledPdf({
        courseTitle: `${course.title} — ${t('דף נוסחאות', 'Formula Sheet')}`,
        courseSubtitle: payload.title,
        pages: [
          {
            id: `cheatsheet-${Date.now()}`,
            title: payload.title,
            bullets: payload.bullets,
            formula: payload.formula,
            afterBullets: [],
            insertedNotes: [],
            strokes: [],
            cleanedShapes: [],
            hasSimulation: false,
            updatedAt: Date.now(),
          },
        ],
        dna: dnaStore,
        defaultPaperSettings: { style: 'lined', density: 'standard', tone: 'cream' },
        includeCoverPage: false,
      });
      setSavedToast(t('קובץ PDF של דף הנוסחאות הורד בהצלחה.', 'Formula cheat sheet PDF downloaded.'));
    } catch {
      window.print();
    } finally {
      setIsExportingPdf(false);
    }
  };

  const currentCard = flashcards[cardIdx] || null;

  const handleRateCard = (confident: boolean) => {
    if (!currentCard) return;
    onRecordFlashcardConfidence?.({
      courseId: course.id,
      courseTitle: course.title,
      conceptTag: currentCard.conceptTag,
      confident,
    });
    setSessionStats((prev) => ({
      mastered: prev.mastered + (confident ? 1 : 0),
      review: prev.review + (confident ? 0 : 1),
    }));
    setIsFlipped(false);
    setCardIdx((prev) => (prev + 1 < flashcards.length ? prev + 1 : 0));
  };

  const startTimedExam = () => {
    setAnswers({});
    setCurrentQIdx(0);
    setSecondsLeft(examMinutes * 60);
    setExamPhase('running');
  };

  const finishTimedExam = () => {
    setExamPhase('finished');
    if (onRecordPracticeAttempt) {
      for (const q of examQuestions) {
        const chosen = answers[q.id];
        if (typeof chosen === 'number') {
          onRecordPracticeAttempt({
            courseId: course.id,
            courseTitle: course.title,
            concept: q.conceptTag,
            isCorrect: chosen === q.correctIndex,
            errorType: chosen === q.correctIndex ? undefined : 'concept',
          });
        }
      }
    }
  };

  const correctExamCount = examQuestions.filter(
    (q) => answers[q.id] === q.correctIndex,
  ).length;
  const examScorePct =
    examQuestions.length > 0 ? Math.round((correctExamCount / examQuestions.length) * 100) : 0;

  return (
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={t(`מצב מבחן — ${course.title}`, `Exam Mode — ${course.title}`)}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#071E15]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#F8F9F4] dark:bg-[#0E1B16] border border-[#DFD8CA] dark:border-[#243D33] shadow-2xl overflow-hidden text-start"
      >
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-white dark:bg-[#11201B] border-b border-[#E5DFD2] dark:border-[#243D33]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <h2 className="text-base font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] truncate">
                {t('מצב מבחן', 'Exam Mode')} · {course.title}
              </h2>
            </div>
            <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
              {t(
                `${formulaSheet.totalFormulas} נוסחאות · ${flashcards.length} כרטיסיות חזרה · ${examQuestions.length} שאלות סימולציה`,
                `${formulaSheet.totalFormulas} formulas · ${flashcards.length} flashcards · ${examQuestions.length} simulation questions`,
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F2EFE8] dark:bg-[#152721] border border-[#E2DDD0] dark:border-[#243D33]">
              {(
                [
                  { id: 'cheatsheet', label: t('דף נוסחאות', 'Formula Sheet'), icon: <Sigma className="w-3.5 h-3.5" /> },
                  { id: 'flashcards', label: t('כרטיסיות', 'Flashcards'), icon: <Layers className="w-3.5 h-3.5" /> },
                  { id: 'exam', label: t('סימולציית מבחן', 'Timed Exam'), icon: <Clock className="w-3.5 h-3.5" /> },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626]'
                        : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-white'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('סגור מצב מבחן', 'Close Exam Mode')}
              className="p-2 rounded-xl text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {savedToast && (
          <div className="px-5 py-2 bg-[#ECFCCB] dark:bg-[#1C3524] border-b border-[#B8D78A] dark:border-[#34614A] flex items-center justify-between text-xs font-semibold text-[#093626] dark:text-[#ECFCCB]">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#4D7C0F] dark:text-[#A3E635]" />
              {savedToast}
            </span>
            <button
              type="button"
              onClick={() => setSavedToast(null)}
              className="underline cursor-pointer"
            >
              {t('סגור', 'Dismiss')}
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* TAB 1: AUTO FORMULA CHEAT SHEET IN PERSONAL HANDWRITING */}
          {activeTab === 'cheatsheet' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRenderInHandwriting((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer whitespace-nowrap ${
                      renderInHandwriting
                        ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#B8D78A] dark:border-[#34614A] text-[#093626] dark:text-[#ECFDF5]'
                        : 'bg-white dark:bg-[#152721] border-[#DFD8CA] dark:border-[#243D33] text-[#4B5E55] dark:text-[#9AB1A6]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                    <span>
                      {renderInHandwriting
                        ? t('מוצג בכתב היד שלך (DNA)', 'Rendered in Your Handwriting')
                        : t('הצג בכתב היד שלי', 'Show in My Handwriting')}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onSaveCheatSheetToNotebook && (
                    <button
                      type="button"
                      disabled={formulaSheet.sections.length === 0}
                      onClick={handleSaveCheatSheet}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#FAF7F0] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#2A453B] text-xs font-bold text-[#112A20] dark:text-[#EAF3EE] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <BookMarked className="w-3.5 h-3.5 text-[#093626] dark:text-[#A3E635]" />
                      <span>{t('שמור כדף במחברת', 'Save as Notebook Page')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isExportingPdf || formulaSheet.sections.length === 0}
                    onClick={() => void handleExportCheatSheetPdf()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>
                      {isExportingPdf
                        ? t('מייצא PDF...', 'Exporting PDF...')
                        : t('ייצוא PDF מעוצב', 'Export A4 PDF')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#2A453B] text-xs font-semibold text-[#364A40] dark:text-[#C4D6CD] cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{t('הדפס', 'Print')}</span>
                  </button>
                </div>
              </div>

              {formulaSheet.sections.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-10 text-center space-y-2">
                  <Sigma className="w-8 h-8 text-[#84CC16] mx-auto" />
                  <p className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('עדיין לא נמצאו נוסחאות או הגדרות בקורס זה', 'No formulas or definitions found in this course yet')}
                  </p>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6] max-w-md mx-auto">
                    {t(
                      'כתבו נוסחאות או סיכומים בדפי ההרצאות והתרגולים — דף הנוסחאות ייאסף אוטומטית כאן.',
                      'Add formulas or notes in your lecture and recitation pages — your cheat sheet compiles automatically here.',
                    )}
                  </p>
                </div>
              ) : (
                /* Authentic light A4 paper surface for the Cheat Sheet */
                <div className="rounded-2xl bg-[#FBF8F1] border border-[#DDD5C4] shadow-md p-6 sm:p-8 text-[#0F2C21] space-y-6">
                  <div className="flex items-end justify-between border-b-2 border-[#093626]/20 pb-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#4D7C0F]">
                        {t('דף נוסחאות מרוכז · כתב-לי', 'Exam Formula Cheat Sheet · Ketav-Li')}
                      </div>
                      <h3 className="text-xl font-extrabold text-[#093626] mt-0.5">
                        {course.title}
                      </h3>
                    </div>
                    <div className="text-xs font-mono-num text-[#4B5E55]">
                      {formulaSheet.totalFormulas} {t('נוסחאות', 'formulas')} · {formulaSheet.totalDefinitions}{' '}
                      {t('הגדרות', 'definitions')}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {formulaSheet.sections.map((section) => (
                      <section
                        key={section.topicId}
                        className="rounded-xl bg-white/80 border border-[#E5DEC9] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-[#EAE4D3] pb-1.5">
                          <h4 className="text-xs font-extrabold text-[#093626] truncate">
                            {section.topicTitle}
                          </h4>
                          <span className="text-[10px] text-[#6B7280] shrink-0">
                            {section.notebookTitle}
                          </span>
                        </div>

                        <div className="space-y-3">
                          {section.entries.map((entry) => (
                            <div
                              key={entry.id}
                              className="pb-2.5 border-b border-dashed border-[#E6E0D0] last:border-b-0 last:pb-0 space-y-1"
                            >
                              {renderInHandwriting ? (
                                <div dir="auto" className="overflow-hidden">
                                  <PersonalInkText
                                    text={entry.formula}
                                    dna={dnaStore}
                                    sizePx={entry.isKeyFormula ? 20 : 17}
                                    lineStepPx={28}
                                    inkColor={entry.isKeyFormula ? '#093626' : '#1E3A5F'}
                                  />
                                </div>
                              ) : (
                                <div
                                  dir="auto"
                                  className={`text-sm font-bold text-[#093626] ${
                                    entry.isKeyFormula ? 'font-mono-num' : ''
                                  }`}
                                >
                                  {entry.formula}
                                </div>
                              )}
                              {entry.explanation && (
                                <p dir="auto" className="text-xs text-[#3F5349] leading-relaxed">
                                  {entry.explanation}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SPACED-REPETITION FLASHCARDS */}
          {activeTab === 'flashcards' && (
            <div className="max-w-2xl mx-auto space-y-5 py-2">
              {flashcards.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-10 text-center space-y-2">
                  <Layers className="w-8 h-8 text-[#84CC16] mx-auto" />
                  <p className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('אין עדיין מספיק הערות ליצירת כרטיסיות', 'Not enough notes yet to generate flashcards')}
                  </p>
                </div>
              ) : currentCard ? (
                <>
                  {/* Progress Bar */}
                  <div className="flex items-center justify-between text-xs text-[#4B5E55] dark:text-[#9AB1A6]">
                    <span className="font-mono-num font-bold">
                      {t(`כרטיסייה ${cardIdx + 1} מתוך ${flashcards.length}`, `Card ${cardIdx + 1} of ${flashcards.length}`)}
                    </span>
                    <span className="font-mono-num">
                      {t(
                        `שולט: ${sessionStats.mastered} · לחזרה: ${sessionStats.review}`,
                        `Mastered: ${sessionStats.mastered} · Review: ${sessionStats.review}`,
                      )}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#E6E0D2] dark:bg-[#1B3128] overflow-hidden">
                    <div
                      className="h-full bg-[#65A30D] dark:bg-[#A3E635] transition-all"
                      style={{ width: `${((cardIdx + 1) / flashcards.length) * 100}%` }}
                    />
                  </div>

                  {/* Flip Card */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setIsFlipped((v) => !v)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        setIsFlipped((v) => !v);
                      }
                    }}
                    className="min-h-[260px] rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#2A453B] shadow-md p-6 sm:p-8 flex flex-col justify-between cursor-pointer transition-colors hover:border-[#84CC16]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                      <span className="font-semibold truncate">{currentCard.sourceLabel}</span>
                      <span className="font-bold text-[#4D7C0F] dark:text-[#A3E635] shrink-0">
                        {isFlipped ? t('תשובה', 'Answer') : t('שאלה', 'Question')}
                        {currentCard.isWeakConcept ? ` · ${t('חיזוק מומלץ', 'Priority Review')}` : ''}
                      </span>
                    </div>

                    <div className="py-6 text-center">
                      {!isFlipped ? (
                        <p
                          dir="auto"
                          className="text-lg sm:text-xl font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] whitespace-pre-line leading-relaxed"
                        >
                          {currentCard.front}
                        </p>
                      ) : (
                        <div className="space-y-3">
                          <p
                            dir="auto"
                            className="text-base sm:text-lg font-bold text-[#093626] dark:text-[#ECFCCB] whitespace-pre-line leading-relaxed font-mono-num"
                          >
                            {currentCard.back}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="text-center text-[11px] text-[#6B7280] dark:text-[#8CA89B]">
                      {isFlipped
                        ? t('דרגו את רמת השליטה שלכם למטה לעדכון מערכת החזרה המרווחת', 'Rate your recall below to update spaced repetition')
                        : t('לחצו על הכרטיסייה או על מקש רווח כדי לחשוף את התשובה', 'Click card or press Space to flip answer')}
                    </div>
                  </div>

                  {/* Rating Controls */}
                  {isFlipped ? (
                    <div className="grid grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleRateCard(false)}
                        className="py-3 px-4 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-950/60 border border-red-200 dark:border-red-900/60 text-xs font-bold text-red-700 dark:text-red-300 cursor-pointer"
                      >
                        {t('לא זכרתי · חזור שוב', 'Forgot · Review Again')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRateCard(false)}
                        className="py-3 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/60 border border-amber-200 dark:border-amber-900/60 text-xs font-bold text-amber-800 dark:text-amber-200 cursor-pointer"
                      >
                        {t('כמעט · צריך חיזוק', 'Almost · Reinforce')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRateCard(true)}
                        className="py-3 px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-xs font-bold text-white dark:text-[#093626] cursor-pointer"
                      >
                        {t('שולט לחלוטין ✓', 'Mastered ✓')}
                      </button>
                    </div>
                  ) : (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setIsFlipped(true)}
                        className="px-6 py-2.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
                      >
                        {t('הפוך כרטיסייה', 'Reveal Answer')}
                      </button>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}

          {/* TAB 3: TIMED EXAM SIMULATOR */}
          {activeTab === 'exam' && (
            <div className="max-w-2xl mx-auto space-y-5 py-2">
              {examQuestions.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-10 text-center space-y-2">
                  <Clock className="w-8 h-8 text-[#84CC16] mx-auto" />
                  <p className="text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    {t('הוסיפו נוסחאות או הערות במחברות הקורס כדי ליצור סימולציית מבחן', 'Add formulas or notes in course notebooks to generate an exam simulation')}
                  </p>
                </div>
              ) : examPhase === 'setup' ? (
                <div className="rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-6 space-y-5">
                  <div className="space-y-1">
                    <h3 className="text-lg font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      {t('סימולציית מבחן מתוזמנת', 'Timed Exam Simulator')}
                    </h3>
                    <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                      {t(
                        `${examQuestions.length} שאלות המבוססות על הנוסחאות, המושגים והנושאים החלשים שלך ב-${course.title}.`,
                        `${examQuestions.length} questions assembled from your formulas, concepts, and weak areas in ${course.title}.`,
                      )}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#364A40] dark:text-[#C4D6CD]">
                      {t('בחר מגבלת זמן:', 'Choose time limit:')}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {DURATION_OPTIONS_MIN.map((min) => (
                        <button
                          key={min}
                          type="button"
                          onClick={() => setExamMinutes(min)}
                          className={`px-4 py-2 rounded-xl border text-xs font-bold font-mono-num cursor-pointer ${
                            examMinutes === min
                              ? 'bg-[#093626] dark:bg-[#A3E635] border-[#093626] dark:border-[#A3E635] text-white dark:text-[#093626]'
                              : 'bg-[#F8F6F0] dark:bg-[#152721] border-[#DFD8CA] dark:border-[#2A453B] text-[#112A20] dark:text-[#EAF3EE]'
                          }`}
                        >
                          {min} {t('דקות', 'min')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={startTimedExam}
                    className="w-full py-3 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-extrabold cursor-pointer"
                  >
                    {t('התחל מבחן דמה עכשיו', 'Start Timed Exam Now')}
                  </button>
                </div>
              ) : examPhase === 'running' ? (
                (() => {
                  const q = examQuestions[currentQIdx];
                  const selectedOpt = answers[q.id];
                  const answeredCount = Object.keys(answers).length;
                  return (
                    <div className="space-y-4">
                      {/* Timer + Progress Header */}
                      <div className="flex items-center justify-between rounded-xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] px-4 py-2.5">
                        <span className="text-xs font-bold text-[#364A40] dark:text-[#C4D6CD] font-mono-num">
                          {t(
                            `שאלה ${currentQIdx + 1} מתוך ${examQuestions.length}`,
                            `Question ${currentQIdx + 1} of ${examQuestions.length}`,
                          )}{' '}
                          · {answeredCount}/{examQuestions.length} {t('נענו', 'answered')}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 font-mono-num tabular-nums text-sm font-extrabold ${
                            secondsLeft <= 60
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-[#093626] dark:text-[#A3E635]'
                          }`}
                        >
                          <Clock className="w-4 h-4" />
                          {formatCountdown(secondsLeft)}
                        </span>
                      </div>

                      {/* Question Card */}
                      <div className="rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-6 space-y-4">
                        <div className="text-[11px] font-semibold text-[#586A61] dark:text-[#9AB1A6]">
                          {q.sourceLabel}
                          {q.isWeakConcept ? ` · ${t('נושא לחיזוק', 'Focus Topic')}` : ''}
                        </div>
                        <h4
                          dir="auto"
                          className="text-base font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] leading-relaxed"
                        >
                          {q.prompt}
                        </h4>

                        <div className="space-y-2">
                          {q.options.map((opt, idx) => {
                            const isSelected = selectedOpt === idx;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-start text-sm transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#E9F2DD] dark:bg-[#193529] border-[#65A30D] dark:border-[#A3E635] text-[#093626] dark:text-[#ECFDF5] font-bold'
                                    : 'bg-[#FAF8F3] dark:bg-[#152721] border-[#E5DFD2] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE] hover:border-[#84CC16]'
                                }`}
                              >
                                <span className="w-6 h-6 rounded-lg bg-white dark:bg-[#0D1A15] border border-[#D4DDD6] dark:border-[#2A453B] flex items-center justify-center text-xs font-mono-num font-bold shrink-0">
                                  {String.fromCharCode(65 + idx)}
                                </span>
                                <span dir="auto" className="flex-1">
                                  {opt}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Navigation + Submit */}
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={currentQIdx === 0}
                          onClick={() => setCurrentQIdx((i) => Math.max(0, i - 1))}
                          className="px-4 py-2 rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-bold text-[#112A20] dark:text-[#EAF3EE] disabled:opacity-40 cursor-pointer"
                        >
                          {t('שאלה קודמת', 'Previous')}
                        </button>

                        <div className="flex items-center gap-2">
                          {currentQIdx < examQuestions.length - 1 ? (
                            <button
                              type="button"
                              onClick={() => setCurrentQIdx((i) => Math.min(examQuestions.length - 1, i + 1))}
                              className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
                            >
                              {t('שאלה הבאה', 'Next Question')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={finishTimedExam}
                              className="px-5 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-extrabold cursor-pointer"
                            >
                              {t('הגש מבחן ובדוק ציון', 'Submit & Grade Exam')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* Finished Results View */
                <div className="space-y-4">
                  <div className="rounded-2xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-6 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-bold text-[#586A61] dark:text-[#9AB1A6]">
                        {t('ציון סימולציית המבחן', 'Exam Simulation Score')}
                      </div>
                      <div className="text-3xl font-extrabold font-mono-num text-[#093626] dark:text-[#A3E635] mt-1">
                        {examScorePct}%
                      </div>
                      <div className="text-xs text-[#4B5E55] dark:text-[#B4C8BE] mt-0.5">
                        {t(
                          `${correctExamCount} תשובות נכונות מתוך ${examQuestions.length} · מדדי השליטה בקורס עודכנו.`,
                          `${correctExamCount} of ${examQuestions.length} correct · Course mastery updated.`,
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExamPhase('setup')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('מבחן חדש', 'New Attempt')}</span>
                    </button>
                  </div>

                  {/* Per-Question Review */}
                  <div className="space-y-2.5">
                    {examQuestions.map((q, idx) => {
                      const chosen = answers[q.id];
                      const isRight = chosen === q.correctIndex;
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] p-4 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div dir="auto" className="text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                              {idx + 1}. {q.prompt}
                            </div>
                            {isRight ? (
                              <Check className="w-4 h-4 text-[#4D7C0F] dark:text-[#A3E635] shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-[#364A40] dark:text-[#C4D6CD]">
                            <span className="font-bold text-[#093626] dark:text-[#A3E635]">
                              {t('תשובה נכונה: ', 'Correct: ')}
                            </span>
                            <span dir="auto">{q.options[q.correctIndex]}</span>
                          </div>
                          <p dir="auto" className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                            {q.explanation}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
