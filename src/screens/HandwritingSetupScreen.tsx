import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Download,
  Eraser,
  FileText,
  Hand,
  History,
  Info,
  Lock,
  PenLine,
  PenTool,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Undo2,
  Redo2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { extractInkClustersFromImage, extractInkFromRegion } from '../engine/imageTracing';
import {
  isPdfFile,
  MAX_HEAVY_PDF_BYTES,
  MAX_IMAGE_FILE_BYTES,
  renderPdfPageToImage,
} from '../engine/pdfProcessor';
import type { HandwritingCategory, HandwritingProfile, HandwritingSize, ScreenId } from '../types';
import {
  CORE_HEBREW_CHARS,
  createDefaultCaptureGeometry,
  createDemoDNAStore,
  createPreviewVariantFromCluster,
  detectSuspiciousVariants,
  exportDNAStoreToJson,
  getCoreHebrewCoverage,
  importDNAStoreFromJson,
  learn2DCompositeFormulaSample,
  learnBoxedGlyphs,
  learnFromScannedPage,
  learnMultipleVariantsInBox,
  learnWordOrLineSample,
  normalizeBoxStrokesToVariant,
  pickAdaptiveTrainingTarget,
  pruneFlatSuspiciousVariants,
  removeGlyphVariant,
  removeLatestVariantForChar,
  restoreSnapshotFromVault,
  saveSnapshotToVault,
  updateStyleAndSpacingTuning,
  type GlyphVariant,
  type HandwritingDNAStore,
  type RawStroke,
  type StyleDNA,
} from '../engine/handwritingDNA';
import { computeProportionalWordSlots } from '../engine/handwritingLayout';
import {
  ENGLISH_LOWERCASE,
  ENGLISH_UPPERCASE,
  FORMULA_CHARS,
  HEBREW_LETTERS,
  NUMBER_CHARS,
} from '../engine/hebrewLetters';
import { DrawingCanvas, type DrawingCanvasHandle } from '../components/DrawingCanvas';
import { SparkIcon, SparkOutlineIcon } from '../components/KetavBrand';
import { LivingInkCompanion } from '../components/LivingInkCompanion';
import { PersonalInkText } from '../components/PersonalInkText';
import { BlindHandwritingTestCard } from '../components/BlindHandwritingTestCard';
import { BiometricPassportAndCalibrationCard } from '../components/BiometricPassportAndCalibrationCard';
import {
  fetchServerAiQuotaStatus,
  runServerReadInk,
  runServerScanHandwriting,
} from '../engine/apiClient';
import {
  buildHandwritingDnaPromptContext,
  renderHandwritingDnaSpecimenSheet,
} from '../engine/handwritingInkBridge';
import {
  getActiveDirectCredentials,
  runDirectReadInk,
  runDirectScanHandwriting,
} from '../engine/userAiProviders';
import { getTodayHebrewLabel } from '../engine/dateUtils';
import { useLanguage } from '../i18n/LanguageContext';
import { useInkPreferences } from '../i18n/InkPreferencesContext';
import {
  downloadCalibrationTemplateSheet,
  scanCalibrationSheetDataUrl,
} from '../engine/calibrationSheetEngine';
import {
  ingestHandwritingFile,
  normalizeImageFileForIpad,
  runPageVisionOcr,
  snapshotUploadFileToMemory,
  type HandwritingFileIngestReport,
} from '../engine/handwritingFileIngestor';
import {
  loadHandwritingMissingQueue,
  pruneLearnedFromMissingQueue,
} from '../engine/handwritingGapAnalyzer';
import { BigTileHandwritingDeck } from '../components/BigTileHandwritingDeck';
import { ScannedPageCropHarvester } from '../components/ScannedPageCropHarvester';

interface HandwritingSetupScreenProps {
  profile: HandwritingProfile;
  dnaStore: HandwritingDNAStore;
  onUpdateDNA: (next: HandwritingDNAStore) => void;
  onResetHandwriting: () => void;
  onUpdateProfile: (next: Partial<HandwritingProfile>) => void;
  onNavigate: (screen: ScreenId) => void;
  showVaultModal?: boolean;
  onSetShowVaultModal?: (open: boolean) => void;
  onOpenQuickInk?: () => void;
}

type StudioStage = 'samples' | 'recognition' | 'improve' | 'review';

interface DetectedRegion {
  id: string;
  text: string;
  kind: 'text' | 'number' | 'formula';
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] 0..1000
}

interface OriginalSampleSnapshot {
  prompt: string;
  strokes: RawStroke[];
  width: number;
  height: number;
  inkColor: string;
}

const EXAMPLE_CURRICULUM: Record<HandwritingCategory, string[]> = {
  hebrew: [
    'היום אני לומד משהו חדש.',
    'שלום! מלך, נוף, עץ, דף, אור — מה חדש?',
    'אני כותב מחברת של אל על',
    'כל מה שטוב גם יש כאן',
    'דג סקרן שט בים זך ולמד',
    'המחברת שלי מסודרת וברורה',
    'אבגד הוזח טיכל מנסע פצקר שת',
    'ך ם ן ף ץ  . , ? ! : ( )',
  ],
  english: [
    'Today I study math & physics',
    'A B C D E F G H I J K L M',
    'N O P Q R S T U V W X Y Z',
    'a b c d e f g h i j k l m',
    'n o p q r s t u v w x y z',
    'Quick brown fox jumps over',
    'Vector calculus and optics',
    'Read write learn every day',
  ],
  numbers: [
    '0 1 2 3 4 5 6 7 8 9',
    '17 24 38 42 59 73 86 90',
    '3.14  2.718  100%  45°',
    '2026  1948  054  1024',
    '12  34  56  78  90',
    '1/2  3/7  5/8  9/10',
    '750 + 250 = 1000',
    '0 1 2 3 4 5 6 7 8 9',
  ],
  formulas: [
    '+  -  =  (  )  /  √  ∑',
    'α  β  θ  π  Δ  ∞  ±  ≈',
    'f(x) = 2x + 3 - y',
    'a + b = c   Δx / Δt',
    'sin(θ) + cos(θ) = 1',
    'F = ma   V = IR   E = mc',
    'n1 · sin(θ1) = n2 · sin(θ2)',
    'y = mx + b   P(A) + P(B)',
  ],
};

const EXPRESS_60S_DECK: Array<{
  titleHe: string;
  titleEn: string;
  subtitleHe: string;
  subtitleEn: string;
  prompt: string;
  dir: 'rtl' | 'ltr';
}> = [
  {
    titleHe: 'שלב 1/6 · ליבת העברית א׳ (אותיות שכיחות וזרימה)',
    titleEn: 'Step 1/6 · Hebrew Core A (High-Frequency Flow)',
    subtitleHe: 'משפט קצר ומרווח שלומד את אותיות הליבה וחיבורי האותיות',
    subtitleEn: 'Spacious natural phrase capturing core Hebrew letters and joins',
    prompt: 'אבא הלך לשם וגם כתב דף נקי',
    dir: 'rtl',
  },
  {
    titleHe: 'שלב 2/6 · ליבת העברית ב׳ + סופיות ופיסוק (כל 27 האותיות!)',
    titleEn: 'Step 2/6 · Hebrew Core B + All Finals & Punctuation',
    subtitleHe: 'משלים את כל שאר אותיות האלף-בית, 5 הסופיות וסימני הפיסוק',
    subtitleEn: 'Completes every remaining Hebrew letter, all 5 finals, and punctuation',
    prompt: 'צפרדע זך סקרן טס בחוץ! עץ, מלך? (כן)',
    dir: 'rtl',
  },
  {
    titleHe: 'שלב 3/6 · אבני יסוד באנגלית (מכסות אוטומטית את כל ה-ABC)',
    titleEn: 'Step 3/6 · English Super-Seeds (Unlocks Full a–z & A–Z)',
    subtitleHe: 'מילות מפתח שמפעילות סינתזה גנטית לכל האותיות והזוגות באנגלית',
    subtitleEn: 'Key words unlocking morphological synthesis across the entire English alphabet',
    prompt: 'Quick Study: The Graph, Vector & Box!',
    dir: 'ltr',
  },
  {
    titleHe: 'שלב 4/6 · ספרות, עשרוניים ויחידות (0–9)',
    titleEn: 'Step 4/6 · Digits, Decimals & Units (0–9)',
    subtitleHe: 'כל הספרות, נקודה עשרונית, אחוזים ומעלות לחישובים',
    subtitleEn: 'All digits, decimal point, percentages, and degrees',
    prompt: '0 1 2 3 4 5 6 7 8 9  3.14  100%  45°',
    dir: 'ltr',
  },
  {
    titleHe: 'שלב 5/6 · נוסחאות מתמטיות, שורשים ויוונית',
    titleEn: 'Step 5/6 · Math Formulas, Roots & Greek Symbols',
    subtitleHe: 'משוואות, חזקות, שורש ואותיות יווניות בסיכומים אקדמיים',
    subtitleEn: 'Equations, powers, square roots, and Greek letters',
    prompt: 'F = ma   f(x) = √(x² + 1)   α + θ = π',
    dir: 'ltr',
  },
  {
    titleHe: 'שלב 6/6 · דו-קרב קצב מהיר (סגנון הרצאה זורם)',
    titleEn: 'Step 6/6 · Fast Lecture Register Calibration',
    subtitleHe: 'כתבו משפט קצר במהירות טבעית של הרצאה לכיול קצב כתיבה חי',
    subtitleEn: 'Write quickly at natural lecture speed to calibrate live rhythm',
    prompt: 'סיכום מהיר בהרצאה: n1 sin θ1 = n2 sin θ2',
    dir: 'rtl',
  },
];

const FRACTION_PROMPTS = ['3 / 7', 'x + y = z', 'a / b', '2 / 5', 'f(x) = 2x', 'Δy / Δx', '1 / 4', 'n / 2'];

function renderVariantSvgPreview(variant: GlyphVariant | null, inkColor = '#0D2B20', size = 44) {
  if (!variant || !variant.strokes.length) return null;
  const w = Math.max(18, Math.round(size * Math.min(1.4, variant.aspectRatio || 0.72)));
  const h = size;
  return (
    <svg width={w} height={h} viewBox={`-2 -2 ${w + 4} ${h + 4}`} className="overflow-visible">
      {variant.strokes.map((stroke, sIdx) => {
        if (stroke.length === 0) return null;
        if (stroke.length === 1) {
          const [x, y] = [stroke[0][0] * w, stroke[0][1] * h];
          return (
            <circle key={sIdx} cx={x} cy={y} r={1.6} fill={inkColor} />
          );
        }
        let d = `M ${(stroke[0][0] * w).toFixed(1)} ${(stroke[0][1] * h).toFixed(1)}`;
        for (let i = 1; i < stroke.length - 1; i++) {
          const x0 = stroke[i][0] * w;
          const y0 = stroke[i][1] * h;
          const x1 = stroke[i + 1][0] * w;
          const y1 = stroke[i + 1][1] * h;
          d += ` Q ${x0.toFixed(1)} ${y0.toFixed(1)} ${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)}`;
        }
        const last = stroke[stroke.length - 1];
        d += ` L ${(last[0] * w).toFixed(1)} ${(last[1] * h).toFixed(1)}`;
        return (
          <path
            key={sIdx}
            d={d}
            fill="none"
            stroke={inkColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}

export function HandwritingSetupScreen({
  profile,
  dnaStore,
  onUpdateDNA,
  onResetHandwriting,
  onUpdateProfile,
  onNavigate,
  showVaultModal: controlledVaultOpen,
  onSetShowVaultModal,
  onOpenQuickInk,
}: HandwritingSetupScreenProps) {
  const { lang, dir, isRtl, t } = useLanguage();
  const [stage, setStage] = useState<StudioStage>(() =>
    dnaStore.referencePagesCount > 0 ? 'recognition' : 'samples',
  );
  const [activeCategory, setActiveCategory] = useState<HandwritingCategory>('hebrew');
  const [exampleIdx, setExampleIdx] = useState<number>(0);

  const { inkFocusMode, celebration, triggerCelebration } = useInkPreferences();
  // Pen & Canvas state
  const [penColor, setPenColor] = useState<string>('#0D2B20');
  const [lineWidth, setLineWidth] = useState<number>(2.8);
  const [isEraser, setIsEraser] = useState<boolean>(false);
  const [palmRejection, setPalmRejection] = useState<boolean>(false);
  const [penDetected, setPenDetected] = useState<boolean>(false);
  const [isWritingInk, setIsWritingInk] = useState<boolean>(false);
  const writingIdleTimerRef = useRef<number | null>(null);
  const [ingestReport, setIngestReport] = useState<HandwritingFileIngestReport | null>(null);
  const [ingestProgressLabel, setIngestProgressLabel] = useState<string | null>(null);
  const [missingQueueChars, setMissingQueueChars] = useState<string[]>(() =>
    loadHandwritingMissingQueue(),
  );
  const [bigTileMode, setBigTileMode] = useState<boolean>(true);

  useEffect(() => {
    setMissingQueueChars(pruneLearnedFromMissingQueue(dnaStore));
  }, [dnaStore]);

  useEffect(() => {
    return () => {
      if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
    };
  }, []);

  const handleWritingStartSignal = () => {
    if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
    setIsWritingInk(true);
  };

  const handleWritingEndSignal = () => {
    if (writingIdleTimerRef.current) window.clearTimeout(writingIdleTimerRef.current);
    writingIdleTimerRef.current = window.setTimeout(() => setIsWritingInk(false), 1000);
  };

  // Page 2 (Direct Pen Training) state
  const [expressMode, setExpressMode] = useState<boolean>(true);
  const [expressStepIdx, setExpressStepIdx] = useState<number>(0);
  const [showGhostSlots, setShowGhostSlots] = useState<boolean>(true);
  const [customPromptOverride, setCustomPromptOverride] = useState<string | null>(null);
  const [recognizedText, setRecognizedText] = useState<string>(EXPRESS_60S_DECK[0].prompt);
  const [isRecognizingOcr, setIsRecognizingOcr] = useState<boolean>(false);
  const [ocrConfirmed, setOcrConfirmed] = useState<boolean>(false);
  const [isSavingSample, setIsSavingSample] = useState<boolean>(false);
  const [lineStrokeCount, setLineStrokeCount] = useState<number>(0);
  const [miniBoxHasInk, setMiniBoxHasInk] = useState<boolean>(false);
  const [fractionBoxHasInk, setFractionBoxHasInk] = useState<boolean>(false);

  // Page 1 (Upload & Recognition) state + interactive PDF-matched default sample sheet
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedPdfFile, setUploadedPdfFile] = useState<File | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [pdfCurrentPage, setPdfCurrentPage] = useState<number>(1);
  const [detectedRegions, setDetectedRegions] = useState<DetectedRegion[]>([]);
  const [editingRegionId, setEditingRegionId] = useState<string | null>(null);
  const [editingRegionValue, setEditingRegionValue] = useState<string>('');
  const [sampleOverlays, setSampleOverlays] = useState<{
    word: string;
    number: string;
    formula: string;
  }>({
    word: lang === 'en' ? 'studying' : 'לומד',
    number: '42',
    formula: '∫ x²dx = x³/3 + C , Σ i = n(n+1)/2',
  });
  const [editingSampleKey, setEditingSampleKey] = useState<'word' | 'number' | 'formula' | null>(null);
  const [editingSampleValue, setEditingSampleValue] = useState<string>('');
  const [pageTranscript, setPageTranscript] = useState<string>('');
  const [showTranscriptInput, setShowTranscriptInput] = useState<boolean>(false);
  const [freeThoughtMode, setFreeThoughtMode] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [protectExistingOnScan, setProtectExistingOnScan] = useState<boolean>(true);
  const [pendingScanReview, setPendingScanReview] = useState<{
    fileName: string;
    styleLabel?: string;
    summary?: string;
    scannedStyle: Partial<StyleDNA>;
    transcriptTokens: string[];
    items: Array<{
      id: string;
      char: string;
      cluster?: { strokes: RawStroke[]; boxWidth: number; boxHeight: number };
      previewVariant: GlyphVariant | null;
      approved: boolean;
      hasProtectedExisting: boolean;
    }>;
  } | null>(null);

  // Page 3 (Final Review & Correction) state
  const [recentOriginalSample, setRecentOriginalSample] = useState<OriginalSampleSnapshot | null>(null);
  const [selectedImproveChar, setSelectedImproveChar] = useState<string>('מ');
  const [rewriteHasInk, setRewriteHasInk] = useState<boolean>(false);
  const [rewritePreviewVariant, setRewritePreviewVariant] = useState<GlyphVariant | null>(null);
  const [unseenTestSentence, setUnseenTestSentence] = useState<string>(
    lang === 'en' ? 'I am planning a trip next week.' : 'אני מתכנן טיול בשבוע הבא.',
  );

  useEffect(() => {
    setSampleOverlays((prev) =>
      prev.word === 'לומד' || prev.word === 'studying'
        ? { ...prev, word: lang === 'en' ? 'studying' : 'לומד' }
        : prev,
    );
    setUnseenTestSentence((prev) =>
      prev === 'אני מתכנן טיול בשבוע הבא.' || prev === 'I am planning a trip next week.'
        ? lang === 'en'
          ? 'I am planning a trip next week.'
          : 'אני מתכנן טיול בשבוע הבא.'
        : prev,
    );
  }, [lang]);
  const includedCategories: Record<HandwritingCategory, boolean> = useMemo(
    () => ({
      hebrew: dnaStore.styleDNA.includedCategories?.hebrew !== false,
      english: dnaStore.styleDNA.includedCategories?.english !== false,
      numbers: dnaStore.styleDNA.includedCategories?.numbers !== false,
      formulas: dnaStore.styleDNA.includedCategories?.formulas !== false,
    }),
    [dnaStore.styleDNA.includedCategories],
  );
  const [replayRunId, setReplayRunId] = useState<number>(0);
  const [reviewExtraPanel, setReviewExtraPanel] = useState<'none' | 'blind' | 'passport'>('none');
  const [approvedBanner, setApprovedBanner] = useState<boolean>(false);

  // Shared drawers & feedback
  const [internalVaultOpen, setInternalVaultOpen] = useState<boolean>(false);
  const showVaultModal = controlledVaultOpen ?? internalVaultOpen;
  const setShowVaultModal = (open: boolean) => {
    if (onSetShowVaultModal) {
      onSetShowVaultModal(open);
    } else {
      setInternalVaultOpen(open);
    }
  };
  const [showClusterModal, setShowClusterModal] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lineCanvasRef = useRef<DrawingCanvasHandle | null>(null);
  const miniLetterCanvasRef = useRef<DrawingCanvasHandle | null>(null);
  const fractionCanvasRef = useRef<DrawingCanvasHandle | null>(null);
  const rewriteCanvasRef = useRef<DrawingCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  const todayFormatted = useMemo(() => getTodayHebrewLabel(lang), [lang]);

  const isExpressActive = expressMode && stage === 'samples' && !customPromptOverride;
  const activeExpressStep = EXPRESS_60S_DECK[expressStepIdx % EXPRESS_60S_DECK.length];
  const coreCoverage = useMemo(() => getCoreHebrewCoverage(dnaStore), [dnaStore]);

  const currentPromptText = useMemo(() => {
    if (customPromptOverride) return customPromptOverride;
    if (expressMode && stage === 'samples') {
      return EXPRESS_60S_DECK[expressStepIdx % EXPRESS_60S_DECK.length].prompt;
    }
    const list = EXAMPLE_CURRICULUM[activeCategory];
    return list[exampleIdx % list.length];
  }, [activeCategory, customPromptOverride, exampleIdx, expressMode, expressStepIdx, stage]);

  const ghostTokens = useMemo(
    () => (recognizedText.trim() || currentPromptText).trim().split(/\s+/).filter(Boolean),
    [currentPromptText, recognizedText],
  );

  const currentFractionPrompt = FRACTION_PROMPTS[exampleIdx % FRACTION_PROMPTS.length];

  const [selectedMiniChar, setSelectedMiniChar] = useState<string | null>(null);

  const quickMiniPool = useMemo<string[]>(() => {
    if (activeCategory === 'formulas') {
      return ['+', '-', '=', '(', ')', '/', '√', '∑', 'π', 'θ', 'α', 'β', 'Δ', '±', '≈', '?', '!'];
    }
    if (activeCategory === 'numbers') {
      return ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '%', '°'];
    }
    if (activeCategory === 'english') {
      return ['A', 'B', 'E', 'F', 'G', 'M', 'N', 'Q', 'R', 'a', 'e', 'g', 'r', 't', 'x', 'y'];
    }
    return ['ך', 'ם', 'ן', 'ף', 'ץ', 'א', 'מ', 'ש', '.', ',', '?', '!', ':', '"', '(', ')'];
  }, [activeCategory]);

  const targetMiniChar = useMemo(() => {
    if (selectedMiniChar && quickMiniPool.includes(selectedMiniChar)) {
      return selectedMiniChar;
    }
    const pool =
      activeCategory === 'hebrew'
        ? HEBREW_LETTERS.map((l) => l.char)
        : activeCategory === 'english'
          ? [...ENGLISH_LOWERCASE, ...ENGLISH_UPPERCASE]
          : activeCategory === 'numbers'
            ? NUMBER_CHARS
            : FORMULA_CHARS;
    const weakInCat = dnaStore.weakGlyphQuality.find((q) => pool.includes(q.char));
    if (weakInCat) return weakInCat.char;
    const missing = pool.find((c) => !dnaStore.glyphs[c]?.isUserLearned);
    if (missing) return missing;
    return pool[exampleIdx % pool.length];
  }, [activeCategory, dnaStore.glyphs, dnaStore.weakGlyphQuality, exampleIdx, quickMiniPool, selectedMiniChar]);

  const categoriesMeta: Array<{
    id: HandwritingCategory;
    label: string;
    learned: number;
    total: number;
    pct: number;
    ready: boolean;
  }> = [
    {
      id: 'hebrew',
      label: t('עברית', 'Hebrew'),
      learned: dnaStore.categoryProgress.hebrew.learned,
      total: dnaStore.categoryProgress.hebrew.total,
      pct: dnaStore.categoryProgress.hebrew.pct,
      ready: dnaStore.categoryProgress.hebrew.learned >= 5,
    },
    {
      id: 'english',
      label: 'English',
      learned: dnaStore.categoryProgress.english.learned,
      total: dnaStore.categoryProgress.english.total,
      pct: dnaStore.categoryProgress.english.pct,
      ready: dnaStore.categoryProgress.english.learned >= 3,
    },
    {
      id: 'numbers',
      label: t('מספרים', 'Numbers'),
      learned: dnaStore.categoryProgress.numbers.learned,
      total: dnaStore.categoryProgress.numbers.total,
      pct: dnaStore.categoryProgress.numbers.pct,
      ready: dnaStore.categoryProgress.numbers.learned >= 3,
    },
    {
      id: 'formulas',
      label: t('נוסחאות ופיסוק', 'Formulas & Punct'),
      learned: dnaStore.categoryProgress.formulas.learned,
      total: dnaStore.categoryProgress.formulas.total,
      pct: dnaStore.categoryProgress.formulas.pct,
      ready: dnaStore.categoryProgress.formulas.learned >= 2,
    },
  ];

  // Learned variation letters for Page 1 ("וריאציות שזוהו")
  const variationShowcaseLetters = useMemo(() => {
    const preferred = ['א', 'מ', 'ל', 'ש', 'ה', 'ב', 'ר', 'ת'];
    const learnedFirst = preferred.filter((ch) => dnaStore.glyphs[ch]?.isUserLearned);
    const chosen = learnedFirst.length >= 2 ? learnedFirst.slice(0, 2) : ['א', 'מ'];
    return chosen.map((ch) => {
      const entry = dnaStore.glyphs[ch];
      const variants = entry?.variants?.slice(0, 3) || [];
      return { char: ch, isLearned: Boolean(entry?.isUserLearned), variants };
    });
  }, [dnaStore.glyphs]);

  // Mini learned glyph cards for Page 2 ("דוגמאות מהכתב שלך עד כה")
  const recentLearnedTiles = useMemo(() => {
    const learnedEntries = Object.values(dnaStore.glyphs)
      .filter((g) => g.isUserLearned && g.variants.length > 0)
      .sort((a, b) => (b.variants[0]?.createdAt || 0) - (a.variants[0]?.createdAt || 0))
      .slice(0, 4);
    if (learnedEntries.length > 0) return learnedEntries;
    return ['א', 'כ', 'מ', 'ל']
      .map((ch) => dnaStore.glyphs[ch])
      .filter((g): g is NonNullable<typeof g> => Boolean(g));
  }, [dnaStore.glyphs]);

  // Page 3: Characters needing improvement across all categories (preserving user-clicked char)
  const improvementChars = useMemo(() => {
    const weak = dnaStore.weakGlyphQuality.map((q) => q.char);
    const flagged = [
      ...(dnaStore.blindTestStats?.flaggedChars || []),
      ...(dnaStore.predictionFidelity?.worstChars || []),
    ];
    const missingHeb = HEBREW_LETTERS.map((l) => l.char)
      .filter((c) => !dnaStore.glyphs[c]?.isUserLearned)
      .slice(0, 2);
    const missingEn = ['e', 'a', 'A', 'x'].filter((c) => !dnaStore.glyphs[c]?.isUserLearned).slice(0, 1);
    const missingMath = ['3', '=', '+', '?'].filter((c) => !dnaStore.glyphs[c]?.isUserLearned).slice(0, 1);
    const merged = Array.from(
      new Set([
        ...(selectedImproveChar ? [selectedImproveChar] : []),
        ...flagged,
        ...weak,
        ...missingHeb,
        ...missingEn,
        ...missingMath,
        'מ',
        'e',
        '3',
        '?',
      ]),
    );
    return merged.slice(0, 6);
  }, [
    dnaStore.blindTestStats?.flaggedChars,
    dnaStore.glyphs,
    dnaStore.predictionFidelity?.worstChars,
    dnaStore.weakGlyphQuality,
    selectedImproveChar,
  ]);

  const activeImproveChar = selectedImproveChar || improvementChars[0] || 'מ';

  const previewSizePx =
    profile.fontSize === 'small' ? 26 : profile.fontSize === 'large' ? 38 : 32;
  const sizeIndex = profile.fontSize === 'small' ? 0 : profile.fontSize === 'large' ? 2 : 1;

  const inkSwatches = [
    { id: 'forest', color: '#0D2B20', label: t('ירוק דיו', 'Ink Green') },
    { id: 'blue', color: '#1E3A8A', label: t('כחול עט', 'Pen Blue') },
    { id: 'charcoal', color: '#1F2937', label: t('פחם', 'Charcoal') },
    { id: 'amber', color: '#B48A4E', label: t('זהוב', 'Amber Gold') },
  ];

  // Switch category inside Page 2
  const handleSelectCategory = (cat: HandwritingCategory) => {
    setExpressMode(false);
    setActiveCategory(cat);
    setCustomPromptOverride(null);
    setExampleIdx(0);
    const first = EXAMPLE_CURRICULUM[cat][0];
    setRecognizedText(first);
    setOcrConfirmed(false);
    lineCanvasRef.current?.clear();
    setLineStrokeCount(0);
  };

  // Switch to Stage 3 ('improve') -> automatically targets highest-value adaptive prompt
  const handleSelectStage = (nextStage: StudioStage) => {
    setErrorMsg(null);
    setStatusNote(null);
    if (nextStage === 'improve') {
      const target = pickAdaptiveTrainingTarget(dnaStore, activeCategory);
      setActiveCategory(target.category);
      setCustomPromptOverride(target.targetText);
      setRecognizedText(target.targetText);
      setStatusNote(t(`שלב שיפור ממוקד: ${target.reason}`, `Focused improvement: ${target.targetText}`));
      setStage('improve');
      return;
    }
    setStage(nextStage);
  };

  // Page 1 Upload & Recognition Handler (auto-detects Smart Fiducial Calibration Sheet 100% offline first!)
  const scanImageDataUrl = async (dataUrl: string, displayFileName: string) => {
    setUploadedImageUrl(dataUrl);
    setUploadedFileName(displayFileName);
    setIsScanning(true);
    setErrorMsg(null);
    try {
      const calScan = await scanCalibrationSheetDataUrl(dataUrl, dnaStore);
      if (
        calScan &&
        calScan.detectedFiducials &&
        (calScan.learnedGlyphChars.length >= 4 || calScan.learnedFormulas.length >= 1)
      ) {
        onUpdateDNA(calScan.updatedStore);
        setStatusNote(
          t(
            `דף הכיול החכם זוהה ונסרק אופליין! נלמדו ${calScan.learnedGlyphChars.length} תווים ו-${calScan.learnedFormulas.length} נוסחאות בכתב ידך.`,
            `Smart Calibration Sheet detected offline! Learned ${calScan.learnedGlyphChars.length} characters and ${calScan.learnedFormulas.length} 2D formulas in your handwriting.`,
          ),
        );
        setIsScanning(false);
        return;
      }

      let data: Record<string, unknown> | null = await runPageVisionOcr(
        dataUrl,
        displayFileName,
        lang,
        dnaStore,
      );
      if (!data) {
        data = {
          detectedRegions: [],
          detectedChars: Array.from(
            new Set(
              (pageTranscript.trim() || 'אבגדהוזחטיכלמנסעפצקרשת')
                .replace(/\s+/g, '')
                .split(''),
            ),
          ),
          styleLabel: profile.styleLabel,
          summary: t(
            'חילוץ מקומי של תווי הדיו מהדף (לזיהוי שורות אוטומטי בתמונה חברו Groq Vision חינמי או Claude בתוך Ink).',
            'Local ink extraction from page (connect free Groq Vision or Claude in Ink for automatic photo line OCR).',
          ),
        };
      }

      const apiRegions: DetectedRegion[] = Array.isArray(data.detectedRegions)
        ? (data.detectedRegions as Array<Partial<DetectedRegion>>).map((r, idx) => ({
            id: `reg-${idx}-${Date.now()}`,
            text: String(r.text || '').trim(),
            kind: r.kind === 'number' || r.kind === 'formula' ? r.kind : 'text',
            box_2d:
              Array.isArray(r.box_2d) && r.box_2d.length === 4
                ? ([
                    Number(r.box_2d[0]) || 120 + idx * 140,
                    Number(r.box_2d[1]) || 120,
                    Number(r.box_2d[2]) || 240 + idx * 140,
                    Number(r.box_2d[3]) || 880,
                  ] as [number, number, number, number])
                : ([150 + idx * 160, 140, 260 + idx * 160, 860] as [number, number, number, number]),
          }))
        : [];
      setDetectedRegions(apiRegions);

      const regionText = apiRegions.map((r) => r.text).join(' ');
      const combinedTranscript = `${pageTranscript} ${regionText}`.trim();
      const transcriptTokens = combinedTranscript.split(/\s+/).filter(Boolean);
      const transcriptChars = Array.from(combinedTranscript.replace(/\s+/g, ''));
      const scannedChars: string[] =
        Array.isArray(data.detectedChars) && data.detectedChars.length > 0
          ? (data.detectedChars as string[])
          : ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש', 'ת'];
      const mergedChars = Array.from(new Set([...scannedChars, ...transcriptChars]));

      // Crop real pixels inside each detected region box_2d (wait for user confirmation in review modal before writing to DNA)
      const workingDNA = dnaStore;
      const regionClusters: Array<{ strokes: RawStroke[]; boxWidth: number; boxHeight: number }> = [];
      if (dataUrl.startsWith('data:image/') && apiRegions.length > 0) {
        for (const reg of apiRegions) {
          if (!reg.text) continue;
          const extracted = await extractInkFromRegion(
            dataUrl,
            reg.box_2d,
            /[\u0590-\u05FF]/.test(reg.text),
          );
          if (extracted.rawStrokes.length > 0) {
            regionClusters.push(...extracted.clusters);
          }
        }
      }

      const pageClusters = await extractInkClustersFromImage(
        dataUrl,
        mergedChars.length,
        /[\u0590-\u05FF]/.test(mergedChars.join('')),
      );
      const extractedClusters = regionClusters.length >= 4 ? regionClusters : pageClusters;

      const reviewItems = mergedChars.map((ch, idx) => {
        const cluster = extractedClusters[idx];
        const existing = workingDNA.glyphs[ch];
        const hasProtectedExisting = Boolean(
          existing?.isUserLearned &&
            existing.variants.some(
              (v) => v.source === 'box' || v.source === 'line-glyph' || v.source === 'line-word',
            ),
        );
        return {
          id: `scan-item-${idx}-${ch}`,
          char: ch,
          cluster,
          previewVariant: cluster ? createPreviewVariantFromCluster(cluster) : null,
          // Never auto-approve characters that have no extracted ink cluster
          approved: Boolean(cluster) && !hasProtectedExisting,
          hasProtectedExisting,
        };
      });

      // Open the cluster confirmation modal automatically when ink clusters were extracted
      setPendingScanReview({
        fileName: displayFileName,
        styleLabel: typeof data.styleLabel === 'string' ? data.styleLabel : undefined,
        summary: typeof data.summary === 'string' ? data.summary : undefined,
        scannedStyle: {
          slantDeg: typeof data.slantDeg === 'number' ? data.slantDeg : undefined,
          strokeWeight: typeof data.strokeWeight === 'number' ? data.strokeWeight : undefined,
          widthScale: typeof data.widthScale === 'number' ? data.widthScale : undefined,
        },
        transcriptTokens,
        items: reviewItems,
      });
      setStatusNote(
        apiRegions.length > 0
          ? t(
              `זוהו ${apiRegions.length} כרטיסיות כתב יד בדף "${displayFileName}"! אשרו אותן למטה או סמנו עם העט כל מילה/נוסחה בדף.`,
              `Detected ${apiRegions.length} clean handwriting cards on "${displayFileName}"! Save them below or drag a box with Apple Pencil on the page.`,
            )
          : t(
              `הדף "${displayFileName}" נטען! סמנו עם ה-Apple Pencil או האצבע מלבן סביב כל אות/מילה/נוסחה בדף כדי ללמד את המוח האישי.`,
              `Page "${displayFileName}" loaded! Drag a box with Apple Pencil or finger around any word or formula on the page to teach your Handwriting Brain.`,
            ),
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('שגיאה בקריאת דף כתב היד', 'Error reading handwriting page'));
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanPdfPage = async (pdfFile: File, targetPage: number) => {
    setErrorMsg(null);
    setIsScanning(true);
    try {
      const rendered = await renderPdfPageToImage(pdfFile, targetPage, {
        maxDim: 1600,
        mimeType: 'image/png',
      });
      setPdfPageCount(rendered.numPages);
      setPdfCurrentPage(rendered.pageNumber);
      await scanImageDataUrl(rendered.dataUrl, `${pdfFile.name} (${t('עמוד', 'Page')} ${rendered.pageNumber})`);
    } catch (err) {
      setIsScanning(false);
      setErrorMsg(err instanceof Error ? err.message : t('שגיאה בעיבוד עמוד ה-PDF.', 'Error processing PDF page.'));
    }
  };

  const handleSmartIngestFile = async (file: File, preNormalizedImageUrl?: string) => {
    setErrorMsg(null);
    setStatusNote(null);
    setIsScanning(true);
    setIngestProgressLabel(t('מנתח את הקובץ ומלמד את המוח האישי...', 'Analyzing file and teaching your Handwriting Brain...'));
    try {
      const report = await ingestHandwritingFile({
        file,
        dnaStore,
        lang,
        transcriptHint: pageTranscript,
        maxPdfPages: 5,
        preNormalizedImageUrl,
        onProgress: (p) => setIngestProgressLabel(p.label),
      });
      setIngestReport(report);
      if (report.previewImageUrl) {
        setUploadedImageUrl(report.previewImageUrl);
      }
      if (report.detectedRegions) {
        setDetectedRegions(report.detectedRegions);
      }
      setUploadedFileName(file.name);
      if (report.totalPdfPages > 1) {
        setPdfPageCount(report.totalPdfPages);
      }
      onUpdateDNA(report.nextStore);
      onUpdateProfile({
        isReady: true,
        slantDeg: report.nextStore.styleDNA.slantDeg,
        completedSamples: report.nextStore.learnedCount,
        totalSamples: report.nextStore.totalTrackedCount,
        lastSavedText: report.summaryNote,
      });
      setStatusNote(report.summaryNote);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('שגיאה בלמידה האוטומטית מהקובץ.', 'Error during automatic file handwriting learning.'),
      );
    } finally {
      setIsScanning(false);
      setIngestProgressLabel(null);
    }
  };

  const handleLearnFromTypedTranscript = async () => {
    const cleanText = pageTranscript.trim();
    if (!cleanText || !uploadedImageUrl) return;
    setIsScanning(true);
    setErrorMsg(null);
    try {
      const extracted = await extractInkFromRegion(
        uploadedImageUrl,
        [20, 20, 980, 980],
        /[\u0590-\u05FF]/.test(cleanText),
      );
      let updated = dnaStore;
      if (extracted.rawStrokes.length > 0) {
        updated = learnWordOrLineSample(
          updated,
          cleanText,
          extracted.rawStrokes,
          extracted.canvasHeight,
        );
      } else {
        const clusters = await extractInkClustersFromImage(
          uploadedImageUrl,
          Array.from(cleanText.replace(/\s+/g, '')).length,
          /[\u0590-\u05FF]/.test(cleanText),
        );
        const chars = Array.from(cleanText.replace(/\s+/g, ''));
        const pairs = chars
          .map((ch, idx) => ({ char: ch, cluster: clusters[idx] }))
          .filter((p) => Boolean(p.cluster));
        if (pairs.length > 0) {
          updated = learnFromScannedPage(updated, pairs.map((p) => p.char), {}, cleanText.split(/\s+/), [], {
            overwriteProtected: false,
            confirmedPairs: pairs,
          });
        }
      }
      pruneLearnedFromMissingQueue(updated);
      onUpdateDNA(updated);
      const summary = t(
        `נלמדו המילים "${cleanText}" ישירות מתוך הצילום שלך!`,
        `Learned "${cleanText}" directly from your uploaded photo!`,
      );
      onUpdateProfile({
        isReady: true,
        slantDeg: updated.styleDNA.slantDeg,
        completedSamples: updated.learnedCount,
        totalSamples: updated.totalTrackedCount,
        lastSavedText: summary,
      });
      setStatusNote(summary);
      setIngestReport(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('שגיאה בחילוץ כתב היד מהתמונה.', 'Error extracting handwriting from image.'));
    } finally {
      setIsScanning(false);
    }
  };

  const handlePracticeMissingChars = (charsToPractice: string[]) => {
    const clean = charsToPractice.filter(Boolean).slice(0, 10);
    if (clean.length === 0) return;
    const first = clean[0];
    const nextCat: HandwritingCategory = /[\u0590-\u05FF]/.test(first)
      ? 'hebrew'
      : /[A-Za-z]/.test(first)
        ? 'english'
        : /[0-9]/.test(first)
          ? 'numbers'
          : 'formulas';
    const promptStr = clean.join(' ');
    setBigTileMode(true);
    setExpressMode(false);
    setActiveCategory(nextCat);
    setCustomPromptOverride(promptStr);
    setRecognizedText(promptStr);
    setOcrConfirmed(false);
    lineCanvasRef.current?.clear();
    setLineStrokeCount(0);
    setStage('samples');
    setStatusNote(
      t(
        `מתרגלים במשבצות גדולות תווים שחסרים למסמכים שלך: ${promptStr}`,
        `Practicing missing document characters in big tiles: ${promptStr}`,
      ),
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const rawFile = inputEl.files?.[0];
    if (!rawFile) return;

    // CRITICAL FOR iPadOS SAFARI / WKWebView:
    // Snapshot file bytes into JS RAM BEFORE resetting input.value or triggering React state re-renders,
    // otherwise Safari's security-scoped File handle can expire with NotReadableError!
    let file: File;
    try {
      file = await snapshotUploadFileToMemory(rawFile);
    } catch {
      inputEl.value = '';
      setErrorMsg(
        t(
          'לא ניתן לקרוא את הקובץ מהמכשיר (אם התמונה ב-iCloud, ודאו שהיא ירדה למכשיר ונסו שוב).',
          'Could not read the file from your device (if stored in iCloud, ensure it is downloaded first).',
        ),
      );
      return;
    }
    inputEl.value = '';

    const isPdf = isPdfFile(file) || file.type === 'application/pdf';
    const maxBytes = isPdf ? MAX_HEAVY_PDF_BYTES : Math.max(MAX_IMAGE_FILE_BYTES, 35 * 1024 * 1024);
    if (file.size > maxBytes) {
      setErrorMsg(
        isPdf
          ? t(
              'קובץ ה-PDF גדול מדי (מעל 100MB). פצלו לקובץ קטן יותר.',
              'PDF file is too large (over 100MB). Please split it into a smaller file.',
            )
          : t(
              'התמונה גדולה מדי (מעל 35MB). העלו תמונה במשקל של עד 35MB.',
              'Image is too large (over 35MB). Please upload an image up to 35MB.',
            ),
      );
      return;
    }

    setUploadedFileName(file.name);
    setErrorMsg(null);
    setStatusNote(null);
    setIngestReport(null);
    setDetectedRegions([]);
    setStage('recognition');

    if (isPdf) {
      setUploadedPdfFile(file);
      setPdfCurrentPage(1);
      await handleSmartIngestFile(file);
      return;
    }

    setUploadedPdfFile(null);
    setPdfPageCount(0);
    setPdfCurrentPage(1);
    setIsScanning(true);

    try {
      // 1. Decode to clean JPEG & display the page immediately so the user sees their upload in <0.3s
      const normalizedDataUrl = await normalizeImageFileForIpad(file);
      setUploadedImageUrl(normalizedDataUrl);
      // 2. Automatically learn letters, words, joins & 2D math formulas into the Handwriting Brain!
      await handleSmartIngestFile(file, normalizedDataUrl);
    } catch (err) {
      setIsScanning(false);
      setIngestProgressLabel(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(
              'לא ניתן לקרוא את התמונה מהמכשיר. נסו לבחור תמונת JPG/PNG מספריית התמונות או קובץ PDF.',
              'Could not decode this image. Please try choosing a photo from Photo Library or a PDF file.',
            ),
      );
    }
  };

  // Inline region edit on Page 1 photo overlay — re-crops exact box_2d and teaches corrected text!
  const handleSaveRegionCorrection = async (regionId: string) => {
    const cleanText = editingRegionValue.trim();
    if (!cleanText) {
      setEditingRegionId(null);
      return;
    }
    const targetRegion = detectedRegions.find((r) => r.id === regionId);
    setDetectedRegions((prev) =>
      prev.map((r) => (r.id === regionId ? { ...r, text: cleanText } : r)),
    );
    setEditingRegionId(null);

    let updatedDNA = dnaStore;
    if (uploadedImageUrl && targetRegion) {
      const extracted = await extractInkFromRegion(
        uploadedImageUrl,
        targetRegion.box_2d,
        /[\u0590-\u05FF]/.test(cleanText),
      );
      if (extracted.rawStrokes.length > 0) {
        updatedDNA = learnWordOrLineSample(
          updatedDNA,
          cleanText,
          extracted.rawStrokes,
          extracted.canvasHeight,
        );
      }
    }

    const chars = Array.from(cleanText.replace(/\s+/g, ''));
    const tokens = cleanText.split(/\s+/).filter(Boolean);
    updatedDNA = learnFromScannedPage(
      updatedDNA,
      chars,
      {},
      tokens,
      [],
      { overwriteProtected: false },
    );
    onUpdateDNA(updatedDNA);
    onUpdateProfile({
      completedSamples: updatedDNA.learnedCount,
      totalSamples: updatedDNA.totalTrackedCount,
      lastSavedText: t(`תוקן זיהוי: "${cleanText}"`, `Corrected scan: "${cleanText}"`),
    });
    setStatusNote(
      t(
        `הזיהוי תוקן ל-"${cleanText}" והקווים מאותו אזור עודכנו במודל.`,
        `Recognition updated to "${cleanText}" and strokes from that region were learned.`,
      ),
    );
  };

  // Detailed cluster review modal save
  const handleConfirmScanReview = () => {
    if (!pendingScanReview) return;
    const confirmed = pendingScanReview.items
      .filter((it) => it.approved && it.char.trim().length > 0)
      .map((it) => ({
        char: Array.from(it.char.trim())[0] || '',
        cluster: it.cluster,
      }));

    const updatedDNA = learnFromScannedPage(
      dnaStore,
      confirmed.map((c) => c.char),
      pendingScanReview.scannedStyle,
      pendingScanReview.transcriptTokens,
      [],
      {
        overwriteProtected: !protectExistingOnScan,
        confirmedPairs: confirmed,
      },
    );
    onUpdateDNA(updatedDNA);
    onUpdateProfile({
      isReady: true,
      styleLabel: pendingScanReview.styleLabel || profile.styleLabel,
      slantDeg: updatedDNA.styleDNA.slantDeg,
      summary: pendingScanReview.summary || profile.summary,
      completedSamples: updatedDNA.learnedCount,
      totalSamples: updatedDNA.totalTrackedCount,
      lastSavedText: t(`אושרו ${confirmed.length} תווים מסריקה`, `Approved ${confirmed.length} scanned characters`),
    });
    setStatusNote(
      t(
        `אושרו ונשמרו ${confirmed.length} תווים מתוך הסריקה.`,
        `Approved and saved ${confirmed.length} characters from scan.`,
      ),
    );
    setShowClusterModal(false);
    setPendingScanReview(null);
  };

  // Page 2: AI Read-Ink check on live canvas (with Personal Handwriting DNA + Server AI fallback)
  const handleCheckInkOcr = async () => {
    const img = lineCanvasRef.current?.exportImage();
    if (!img || lineStrokeCount === 0) {
      setErrorMsg(t('כתבו קודם על השורה כדי שנזהה את הכתב.', 'Write on the line first so we can recognize your handwriting.'));
      return;
    }
    setIsRecognizingOcr(true);
    setErrorMsg(null);
    try {
      const specimenImg = renderHandwritingDnaSpecimenSheet(dnaStore) || undefined;
      const dnaCtx = buildHandwritingDnaPromptContext({
        dnaStore,
        pageStrokes: lineCanvasRef.current?.getStrokes() ?? [],
        hasSpecimenImage: Boolean(specimenImg),
        lang,
      });

      const directCreds = getActiveDirectCredentials();
      let recognized = '';
      if (directCreds) {
        const data = await runDirectReadInk({
          creds: directCreds,
          canvasImageBase64: img,
          courseTitle: t('סטודיו כתב היד שלי', 'My Handwriting Studio'),
          pageTitle: `${t('צפוי', 'Expected')}: ${currentPromptText}`,
          handwritingDnaContext: dnaCtx,
          handwritingDnaSpecimenImage: specimenImg,
          lang,
        });
        recognized = String(data?.transcribedText || '').trim();
      } else {
        const quota = await fetchServerAiQuotaStatus();
        if (quota.serverEnabled && quota.hasApiKey && !quota.globalCapReached && quota.remaining > 0) {
          const data = await runServerReadInk({
            canvasImageBase64: img,
            courseTitle: t('סטודיו כתב היד שלי', 'My Handwriting Studio'),
            pageTitle: `${t('צפוי', 'Expected')}: ${currentPromptText}`,
            handwritingDnaContext: dnaCtx,
            handwritingDnaSpecimenImage: specimenImg,
            lang,
          });
          recognized = String(data?.transcribedText || '').trim();
        } else {
          setErrorMsg(
            t(
              'לאימות OCR אוטומטי מכתב היד חברו מפתח Groq חינמי (Llama 4 Vision) או Claude בתוך Ink — או ערוך את הטקסט ישירות כאן.',
              'For automatic Vision OCR connect a free Groq key (Llama 4 Vision) or Claude in Ink — or edit the text directly here.',
            ),
          );
          return;
        }
      }
      if (recognized) {
        setRecognizedText(recognized);
        setOcrConfirmed(false);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(
              'לא ניתן היה לאמת כעת מול AI — אפשר לערוך את הטקסט ידנית.',
              'Could not verify with AI right now — you can edit the text manually.',
            ),
      );
    } finally {
      setIsRecognizingOcr(false);
    }
  };

  // Page 2: Learn strokes and move to next example
  const handleSaveSampleAndNext = async () => {
    const lineStrokes = lineCanvasRef.current?.getStrokes() ?? [];
    const miniStrokes = miniLetterCanvasRef.current?.getStrokes() ?? [];
    const fracStrokes = fractionCanvasRef.current?.getStrokes() ?? [];

    if (lineStrokes.length === 0 && miniStrokes.length === 0 && fracStrokes.length === 0) {
      setErrorMsg(
        t(
          'כתבו את המשפט או אחת הדוגמאות על הדף לפני המעבר לדוגמה הבאה.',
          'Write the sentence or one of the samples on the page before moving to the next example.',
        ),
      );
      return;
    }

    setIsSavingSample(true);
    setErrorMsg(null);
    setStatusNote(null);

    try {
      let updatedDNA = dnaStore;
      let sampleImg: string | null = null;

      let lineLearnedAnything = false;
      if (lineStrokes.length > 0) {
        const dims = lineCanvasRef.current?.getDimensions() ?? { width: 640, height: 210 };
        const label = recognizedText.trim() || currentPromptText;
        sampleImg = lineCanvasRef.current?.exportImage() ?? null;
        const tokens = label.split(/\s+/).filter(Boolean);
        const isRtlLabel = /[\u0590-\u05FF]/.test(label);
        const wordSlots =
          showGhostSlots && tokens.length >= 2
            ? computeProportionalWordSlots(tokens, dims.width, isRtlLabel, 0.04).map(
                ({ minX, maxX }) => ({ minX, maxX }),
              )
            : undefined;
        updatedDNA = learnWordOrLineSample(
          updatedDNA,
          label,
          lineStrokes,
          dims.height,
          isRtlLabel ? 'rtl' : 'ltr',
          {
            ...(wordSlots ? { wordSlots } : {}),
            captureGeometry: createDefaultCaptureGeometry(dims.height),
          },
        );
        lineLearnedAnything = updatedDNA.lastDelta?.didLearnAnything !== false;
        if (lineLearnedAnything) {
          setRecentOriginalSample({
            prompt: label,
            strokes: lineStrokes,
            width: dims.width,
            height: dims.height,
            inkColor: penColor,
          });
        }
      }

      if (miniStrokes.length > 0) {
        const mDims = miniLetterCanvasRef.current?.getDimensions() ?? { width: 180, height: 96 };
        updatedDNA = learnMultipleVariantsInBox(
          updatedDNA,
          targetMiniChar,
          miniStrokes,
          mDims.width,
          mDims.height,
          {
            baselineY: mDims.height * 0.74,
            xHeightPx: mDims.height * 0.4,
            emSizePx: mDims.height,
          },
        );
      }

      if (fracStrokes.length > 0) {
        const fDims = fractionCanvasRef.current?.getDimensions() ?? { width: 180, height: 96 };
        updatedDNA = learn2DCompositeFormulaSample(
          updatedDNA,
          currentFractionPrompt.replace(/\s+/g, ' ').trim(),
          fracStrokes,
          fDims.width,
          fDims.height,
        );
      }

      const didLearnAny =
        lineLearnedAnything || miniStrokes.length > 0 || fracStrokes.length > 0;

      if (!didLearnAny) {
        setErrorMsg(
          updatedDNA.lastDelta?.headline ||
            t(
              'לא נלמדו אותיות מהדוגמה — השאירו רווח ברור בין המילים ונסו שוב.',
              'Nothing was learned from this sample — leave clear spaces between words and try again.',
            ),
        );
        setStatusNote(null);
        return;
      }

      onUpdateDNA(updatedDNA);

      // Clear drawing pads for clean next sample
      lineCanvasRef.current?.clear();
      miniLetterCanvasRef.current?.clear();
      fractionCanvasRef.current?.clear();
      setLineStrokeCount(0);
      setMiniBoxHasInk(false);
      setFractionBoxHasInk(false);
      setOcrConfirmed(false);
      setCustomPromptOverride(null);

      // Zero-server-cost instant local DNA style profile update (100% client-side, 0 server calls)
      onUpdateProfile({
        isReady: true,
        slantDeg: updatedDNA.styleDNA.slantDeg,
        completedSamples: updatedDNA.learnedCount,
        totalSamples: updatedDNA.totalTrackedCount,
        lastSavedText: t(
          `דוגמה ${exampleIdx + 1} נשמרה (${updatedDNA.overallKnowledge}%)`,
          `Sample ${exampleIdx + 1} saved (${updatedDNA.overallKnowledge}%)`,
        ),
      });

      const nextCoreCov = getCoreHebrewCoverage(updatedDNA);
      const hasEnoughCoreForReview =
        activeCategory !== 'hebrew' || nextCoreCov.pct >= 45 || nextCoreCov.learned >= 10;

      if (expressMode && stage === 'samples') {
        if (expressStepIdx >= EXPRESS_60S_DECK.length - 1) {
          if (hasEnoughCoreForReview) {
            setStatusNote(
              t(
                `כיול הבזק הושלם ב-${EXPRESS_60S_DECK.length} שלבים! בדקו איך המחברת נראית בכתב היד האישי שלכם.`,
                `Express calibration completed in ${EXPRESS_60S_DECK.length} steps! Review how your notebook looks in your personal handwriting.`,
              ),
            );
            setStage('review');
          } else {
            setStatusNote(
              t(
                `נלמדו ${nextCoreCov.learned}/${nextCoreCov.total} אותיות ליבה — מומלץ להוסיף עוד דוגמה ברורה לפני המעבר לבדיקה.`,
                `Learned ${nextCoreCov.learned}/${nextCoreCov.total} core letters — add one more clear sample before moving to review.`,
              ),
            );
          }
        } else {
          const nextStep = expressStepIdx + 1;
          setExpressStepIdx(nextStep);
          setRecognizedText(EXPRESS_60S_DECK[nextStep].prompt);
          setStatusNote(
            t(
              `שלב ${expressStepIdx + 1}/${EXPRESS_60S_DECK.length} נשמר (${updatedDNA.overallKnowledge}% שליטה) — ממשיכים לשלב הבא!`,
              `Step ${expressStepIdx + 1}/${EXPRESS_60S_DECK.length} saved (${updatedDNA.overallKnowledge}% mastery) — moving to the next step!`,
            ),
          );
        }
      } else if (exampleIdx >= 7) {
        if (hasEnoughCoreForReview) {
          setStatusNote(t('הושלמו 8 דוגמאות! עוברים לבדיקה ואישור סופי.', 'Completed 8 samples! Moving to final review and approval.'));
          setStage('review');
        } else {
          setStatusNote(
            t(
              `נלמדו ${nextCoreCov.learned}/${nextCoreCov.total} אותיות ליבה — השלימו עוד כמה אותיות חסרות או לחצו "בדיקה" למעלה.`,
              `Learned ${nextCoreCov.learned}/${nextCoreCov.total} core letters — complete a few more missing letters or click Review above.`,
            ),
          );
        }
      } else {
        const nextIdx = exampleIdx + 1;
        setExampleIdx(nextIdx);
        setRecognizedText(EXAMPLE_CURRICULUM[activeCategory][nextIdx]);
        setStatusNote(
          t(
            `הדוגמה נשמרה (${updatedDNA.overallKnowledge}% שליטה) — עוברים לדוגמה ${nextIdx + 1}.`,
            `Sample saved (${updatedDNA.overallKnowledge}% mastery) — moving to sample ${nextIdx + 1}.`,
          ),
        );
      }
      triggerCelebration({
        message: t('נשמר! כל הכבוד!', 'Sample saved! Great job!'),
        screen: 'handwriting',
      });
    } finally {
      setIsSavingSample(false);
    }
  };

  // Page 3: Save rewritten single weak character
  const handleSaveRewrittenChar = () => {
    const strokes = rewriteCanvasRef.current?.getStrokes() ?? [];
    if (strokes.length === 0) {
      setErrorMsg(
        t(
          `כתבו את האות "${activeImproveChar}" בתיבה לפני העדכון.`,
          `Write the character "${activeImproveChar}" in the box before updating.`,
        ),
      );
      return;
    }
    const dims = rewriteCanvasRef.current?.getDimensions() ?? { width: 150, height: 150 };
    const updatedDNA = learnBoxedGlyphs(dnaStore, [
      {
        char: activeImproveChar,
        strokes,
        boxWidth: dims.width,
        boxHeight: dims.height,
        geometry: {
          baselineY: dims.height * 0.74,
          xHeightPx: dims.height * 0.4,
          emSizePx: dims.height,
        },
      },
    ]);
    onUpdateDNA(updatedDNA);
    onUpdateProfile({
      isReady: true,
      completedSamples: updatedDNA.learnedCount,
      totalSamples: updatedDNA.totalTrackedCount,
      lastSavedText: t(`עודכנה האות "${activeImproveChar}"`, `Updated character "${activeImproveChar}"`),
    });
    rewriteCanvasRef.current?.clear();
    setRewriteHasInk(false);
    setRewritePreviewVariant(null);
    setStatusNote(
      t(
        `האות "${activeImproveChar}" שופרה ונשמרה במודל האישי!`,
        `Character "${activeImproveChar}" improved and saved to your personal model!`,
      ),
    );
    triggerCelebration({
      message: t('כל הכבוד! האות שופרה!', 'Great job! Character refined!'),
      screen: 'handwriting',
    });
  };

  // Page 3: Explicit final approval
  const handleExplicitApproval = () => {
    const nextVault = saveSnapshotToVault(
      dnaStore,
      t(`אישור פרופיל (${dnaStore.overallKnowledge}%)`, `Profile Approval (${dnaStore.overallKnowledge}%)`),
    );
    onUpdateDNA(nextVault);
    onUpdateProfile({
      isReady: true,
      completedSamples: nextVault.learnedCount,
      totalSamples: nextVault.totalTrackedCount,
      lastSavedText: t(`הפרופיל אושר (${nextVault.overallKnowledge}%)`, `Profile approved (${nextVault.overallKnowledge}%)`),
    });
    setApprovedBanner(true);
    setStatusNote(
      t(
        'פרופיל כתב היד האישי אושר ונשמר! ניתן להשתמש בו במחברות ובהמרת מסמכים.',
        'Personal handwriting profile approved and saved! You can now use it in notebooks and document conversion.',
      ),
    );
    triggerCelebration({
      message: t('כל הכבוד! כתב היד שלך מוכן!', 'Great job! Your handwriting is ready!'),
      screen: 'handwriting',
    });
  };

  // Vault JSON import/export
  const handleExportJson = () => {
    const json = exportDNAStoreToJson(dnaStore);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ketavli-dna-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNote(t('קובץ ה-DNA הורד למכשיר.', 'DNA file downloaded to your device.'));
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const imported = importDNAStoreFromJson(reader.result);
      if (!imported) {
        setErrorMsg(t('קובץ ה-DNA אינו תקין.', 'Invalid DNA file.'));
        return;
      }
      onUpdateDNA(imported);
      onUpdateProfile({
        isReady: true,
        slantDeg: imported.styleDNA.slantDeg,
        completedSamples: imported.learnedCount,
        totalSamples: imported.totalTrackedCount,
        lastSavedText: t(`יובא DNA (${imported.overallKnowledge}%)`, `Imported DNA (${imported.overallKnowledge}%)`),
      });
      setStatusNote(
        t(
          `פרופיל ה-DNA יובא בהצלחה (${imported.overallKnowledge}%).`,
          `DNA profile imported successfully (${imported.overallKnowledge}%).`,
        ),
      );
      setShowVaultModal(false);
    };
    reader.readAsText(file);
  };

  const stageItems: Array<{
    id: StudioStage;
    label: string;
    done: boolean;
  }> = [
    {
      id: 'samples',
      label: t('דוגמאות', 'Samples'),
      done: dnaStore.learnedCount >= 5 || exampleIdx > 0 || stage === 'recognition' || stage === 'improve' || stage === 'review',
    },
    {
      id: 'recognition',
      label: t('זיהוי', 'Recognition'),
      done: dnaStore.referencePagesCount > 0 || Boolean(uploadedImageUrl) || stage === 'improve' || stage === 'review',
    },
    {
      id: 'improve',
      label: t('שיפור', 'Improve'),
      done: (dnaStore.weakGlyphQuality.length === 0 && dnaStore.learnedCount >= 10) || stage === 'review',
    },
    {
      id: 'review',
      label: t('בדיקה', 'Review'),
      done: approvedBanner || (profile.isReady && stage === 'review' && dnaStore.dnaVault.length > 0),
    },
  ];

  const handleSaveSampleOverlay = (key: 'word' | 'number' | 'formula') => {
    const clean = editingSampleValue.trim();
    if (!clean) {
      setEditingSampleKey(null);
      return;
    }
    setSampleOverlays((prev) => ({ ...prev, [key]: clean }));
    setEditingSampleKey(null);
    setStatusNote(
      t(
        `תווית ההדגמה עודכנה ל-"${clean}". העלו צילום דף אמיתי למטה כדי לחלץ וללמוד קווים מכתב ידכם.`,
        `Demo label updated to "${clean}". Upload a real page photo below to extract and learn strokes from your handwriting.`,
      ),
    );
  };

  return (
    <div dir={dir} className="flex-1 bg-ketav-desk flex flex-col min-h-screen overflow-y-auto">
      <div className="max-w-[1220px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-10 space-y-4">
        {/* Top Studio Header — Clean PDF Match (Twin Sparkles + Title + Date Pill only) */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-start">
            <div className="flex items-center gap-2">
              <SparkOutlineIcon className="w-5 h-5 shrink-0" color="#84CC16" />
              <h1 className="text-2xl sm:text-[28px] font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3] tracking-tight">
                {t('סטודיו כתב היד שלי', 'My Handwriting Studio')}
              </h1>
              <SparkIcon className="w-5 h-5 shrink-0" color="#A3E635" />
            </div>
            <p className="text-xs sm:text-sm text-[#586A61] dark:text-[#9AB1A6] mt-0.5 ps-7">
              {t('לומדים את הדרך שבה אתם כותבים', 'Learning the natural way you write')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <LivingInkCompanion
              behavior={
                isWritingInk || inkFocusMode
                  ? 'quiet'
                  : celebration
                    ? 'celebrate'
                    : isSavingSample || isScanning
                      ? 'context'
                      : 'explore'
              }
              inkState={
                isWritingInk || inkFocusMode
                  ? 'paused'
                  : celebration
                    ? 'complete'
                    : isSavingSample || isScanning
                      ? 'thinking'
                      : 'idle'
              }
              size="sm"
              showPencil={!isWritingInk && !celebration && !inkFocusMode}
              peekDirection={isRtl ? 'left' : 'right'}
              message={
                celebration
                  ? celebration.message || t('כל הכבוד!', 'Great job!')
                  : isWritingInk
                    ? t('שקט בזמן שאתה כותב', 'Quiet while you write')
                    : t('מתבונן בסגנון הכתב שלך...', 'Exploring your handwriting style...')
              }
              forceBubble={Boolean(celebration)}
              onPrimaryClick={onOpenQuickInk}
            />
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#586A61] dark:text-[#9AB1A6]">
              <Calendar className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
              <span>{todayFormatted}</span>
            </div>
          </div>
        </header>

        {/* 4-Stage Onboarding Progress Ribbon (דוגמאות -> זיהוי -> שיפור -> בדיקה) */}
        <nav
          aria-label={t('שלבי יצירת כתב היד', 'Handwriting calibration stages')}
          className="bg-[#EFECE3]/85 dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl p-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5 shadow-2xs"
        >
          {stageItems.map((item) => {
            const isActive = stage === item.id;
            const showCheck = item.done && !isActive;
            const renderStageIcon = () => {
              if (isActive && item.id === 'review') {
                return (
                  <span className="w-5 h-5 rounded-full bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[2.8]" />
                  </span>
                );
              }
              if (showCheck) {
                return (
                  <span className="w-5 h-5 rounded-full bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[2.8]" />
                  </span>
                );
              }
              if (item.id === 'samples') {
                return <FileText className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#093626] dark:text-[#A3E635]' : 'text-[#586A61] dark:text-[#9AB1A6]'}`} />;
              }
              if (item.id === 'recognition') {
                return <PenLine className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#093626] dark:text-[#A3E635]' : 'text-[#586A61] dark:text-[#9AB1A6]'}`} />;
              }
              if (item.id === 'improve') {
                return <TrendingUp className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#093626] dark:text-[#A3E635]' : 'text-[#586A61] dark:text-[#9AB1A6]'}`} />;
              }
              return <CheckCircle2 className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#093626] dark:text-[#A3E635]' : 'text-[#586A61] dark:text-[#9AB1A6]'}`} />;
            };

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectStage(item.id)}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-sm font-semibold transition-all cursor-pointer min-h-[40px] ${
                  isActive
                    ? 'bg-[#CBDDC1] dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] border border-[#96BE79] dark:border-[#34614A] shadow-2xs'
                    : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border border-transparent'
                }`}
              >
                {renderStageIcon()}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Feedback / Error / Approval Banners */}
        {approvedBanner && (
          <div className="bg-[#E9F2DD] dark:bg-[#193529] border border-[#84CC16] dark:border-[#34614A] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#093626] dark:text-[#ECFDF5]">
            <div className="flex items-center gap-2 font-bold">
              <Check className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>
                {t(
                  `פרופיל כתב היד האישי אושר ונשמר (${dnaStore.overallKnowledge}% שליטה)`,
                  `Personal handwriting profile approved & saved (${dnaStore.overallKnowledge}% mastery)`,
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('notebook')}
                className="px-3.5 py-1.5 rounded-lg bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
              >
                {t('מעבר למחברת', 'Go to Notebook')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('convert')}
                className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-[#11201B] border border-[#84CC16] text-[#093626] dark:text-[#A3E635] text-xs font-bold cursor-pointer"
              >
                {t('המרת מסמך', 'Convert Document')}
              </button>
            </div>
          </div>
        )}

        {(() => {
          const flatFlags = detectSuspiciousVariants(dnaStore).filter(
            (f) => f.reason === 'flat-y-span',
          );
          if (flatFlags.length === 0) return null;
          return (
            <div className="rounded-xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span>
                {t(
                  `זוהו ${flatFlags.length} דגימות שטוחות ישנות בפרופיל כתב היד (ללא מחיקה אוטומטית).`,
                  `Detected ${flatFlags.length} legacy flat glyph samples in your handwriting profile (nothing was auto-deleted).`,
                )}
              </span>
              <button
                type="button"
                onClick={() => {
                  const { store: cleaned, removedCount } = pruneFlatSuspiciousVariants(dnaStore);
                  if (removedCount > 0) {
                    onUpdateDNA(cleaned);
                    setStatusNote(
                      t(
                        `נוקו ${removedCount} דגימות שטוחות תוך שמירה על כל האותיות התקינות.`,
                        `Cleaned ${removedCount} flat samples while preserving all healthy letters.`,
                      ),
                    );
                  }
                }}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer transition-colors"
              >
                {t('נקה דגימות שטוחות', 'Clean Flat Samples')}
              </button>
            </div>
          );
        })()}

        {(statusNote || errorMsg) && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs flex items-center justify-between gap-3 border ${
              errorMsg
                ? 'bg-[#FEF2F2] dark:bg-red-950/50 border-[#FECACA] dark:border-red-800/70 text-[#991B1B] dark:text-red-300'
                : 'bg-[#F0F7E8] dark:bg-[#193529] border-[#B8D78A] dark:border-[#34614A] text-[#153528] dark:text-[#ECFDF5]'
            }`}
          >
            <span className="font-medium">{errorMsg || statusNote}</span>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStatusNote(null);
              }}
              aria-label={t('סגור הודעה', 'Dismiss message')}
              className="text-current/70 hover:text-current cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {dnaStore.lastDelta?.didLearnAnything &&
          Array.isArray(dnaStore.lastDelta.learnedChars) &&
          dnaStore.lastDelta.learnedChars.length > 0 && (
            <div className="rounded-xl px-4 py-2.5 bg-[#FCFAF4] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#093626] dark:text-[#ECFDF5] shrink-0">
                {t('נלמדו בדוגמה האחרונה:', 'Learned from last sample:')}
              </span>
              {dnaStore.lastDelta.learnedChars.slice(0, 14).map((ch) => {
                const glyph = dnaStore.glyphs[ch];
                const v = glyph?.variants?.[0];
                return (
                  <span
                    key={ch}
                    className="inline-flex items-center gap-1.5 ps-2 pe-1 py-0.5 rounded-lg bg-white dark:bg-[#162922] border border-[#D8D1C2] dark:border-[#2B463B] text-[#112A20] dark:text-[#EAF3EE]"
                  >
                    {v && v.strokes.length > 0 && (
                      <svg viewBox="0 0 1 1" className="w-4 h-4 overflow-visible" aria-hidden="true">
                        {v.strokes.map((st, sIdx) => (
                          <path
                            key={sIdx}
                            d={st
                              .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt[0].toFixed(2)} ${pt[1].toFixed(2)}`)
                              .join(' ')}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={0.09}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        ))}
                      </svg>
                    )}
                    <span className="font-bold">{ch}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateDNA(removeLatestVariantForChar(dnaStore, ch))}
                      title={t(`בטל למידה אחרונה של "${ch}"`, `Undo latest sample for "${ch}"`)}
                      className="p-0.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-[#7A8A82] hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

        {/* ==================== PAGE 3: FINAL REVIEW & CORRECTION ('review') ==================== */}
        {stage === 'review' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Main Column (col-span-8): Hero Question + Comparison Cards + Rewriting Tray */}
            <div className="lg:col-span-8 space-y-4">
              <div className="text-center space-y-1 pt-0.5">
                <h2 className="text-2xl sm:text-[28px] font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t('זה כתב היד שלך?', 'Does this look like your handwriting?')}
                </h2>
                <p className="text-xs sm:text-sm text-[#586A61] dark:text-[#9AB1A6]">
                  {t('בדקו את התוצאה לפני שמתחילים לכתוב', 'Review the rendered result before starting to write')}
                </p>
              </div>
                {/* Top Card: Original Handwriting */}
                <div className="bg-lined-paper rounded-2xl border border-[#DDD6C7] shadow-[0_10px_28px_rgba(9,54,38,0.06)] overflow-hidden">
                  <div className="px-5 py-2 border-b border-[#E7E1D4] bg-[#FAF7F0]/80 flex items-center justify-between text-xs font-bold text-[#364A40]">
                    <span>{t('כתב היד המקורי שלך', 'Your Original Handwriting')}</span>
                    <span className="text-[11px] font-normal text-[#6B7280]">{t('דוגמת מקור', 'Source Sample')}</span>
                  </div>
                  <div className="px-6 py-4 min-h-[124px] flex flex-col items-center justify-center">
                    {recentOriginalSample ? (
                      <div className="w-full flex flex-col items-center gap-2">
                        <svg
                          viewBox={`0 0 ${recentOriginalSample.width} ${recentOriginalSample.height}`}
                          className="w-full max-h-[100px]"
                        >
                          {recentOriginalSample.strokes.map((stroke, idx) => {
                            if (stroke.length < 2) return null;
                            const d = stroke
                              .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                              .join(' ');
                            return (
                              <path
                                key={idx}
                                d={d}
                                fill="none"
                                stroke={recentOriginalSample.inkColor}
                                strokeWidth={2.6}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            );
                          })}
                        </svg>
                      </div>
                    ) : uploadedImageUrl ? (
                      <div className="flex flex-col items-center gap-2 w-full">
                        <img
                          src={uploadedImageUrl}
                          alt={t('כתב היד המקורי שנסרק', 'Scanned original handwriting')}
                          className="max-h-[120px] rounded-xl border border-[#DDD6C7] object-contain"
                        />
                        <span className="text-[11px] text-[#586A61]">
                          {t(`מתוך הדף שצילמת (${uploadedFileName})`, `From uploaded page (${uploadedFileName})`)}
                        </span>
                      </div>
                    ) : (
                      <div className="text-center space-y-1.5 py-3 px-4">
                        <p className="text-xs font-semibold text-[#586A61]">
                          {t(
                            'עדיין לא נכתבה דוגמה בכתב ידך להשוואה.',
                            'No handwritten sample captured yet for side-by-side comparison.',
                          )}
                        </p>
                        <p className="text-[11px] text-[#7A8A82]">
                          {t(
                            'כתבו משפט אחד בשלב הדוגמאות כדי לראות כאן את הדיו המקורי שלכם.',
                            'Write one sentence in the Samples tab to compare against your real ink here.',
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Card: AI-Generated Handwriting with Peeking Explore Companion + Biometric Ghost-Pen Replay */}
                <div className="relative bg-lined-paper rounded-2xl border border-[#DDD6C7] shadow-[0_10px_28px_rgba(9,54,38,0.06)] overflow-visible">
                  <div
                    className={`hidden sm:block absolute -top-5 ${
                      isRtl ? '-start-3' : '-end-3'
                    } z-20`}
                  >
                    <LivingInkCompanion
                      behavior={celebration ? 'celebrate' : isWritingInk || inkFocusMode ? 'quiet' : 'explore'}
                      inkState={celebration ? 'complete' : isWritingInk || inkFocusMode ? 'paused' : 'idle'}
                      size="md"
                      showPencil={!celebration && !isWritingInk && !inkFocusMode}
                      peekDirection={isRtl ? 'left' : 'right'}
                      message={
                        celebration
                          ? celebration.message || t('כל הכבוד!', 'Great job!')
                          : t('כך הכתב שלך נראה בתוך המחברת!', 'Here is how your handwriting looks!')
                      }
                      forceBubble={Boolean(celebration)}
                    />
                  </div>
                  <div className="px-5 py-2 border-b border-[#DCE4D2] bg-[#EFF5E7]/85 flex flex-wrap items-center justify-between gap-2 text-xs rounded-t-2xl">
                    <div className="flex items-center gap-2.5">
                      <span className="font-bold text-[#093626]">{t('כתב יד שנוצר בעזרת AI', 'AI-Synthesized Handwriting')}</span>
                      <button
                        type="button"
                        onClick={() => setReplayRunId((n) => n + 1)}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#093626] hover:bg-[#0D4A35] text-white text-[11px] font-bold cursor-pointer transition-colors"
                      >
                        <Play className="w-2.5 h-2.5 text-[#A3E635] fill-current" />
                        <span>{t('נגן כתיבה חיה', 'Live Ink Replay')}</span>
                      </button>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#92400E]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                      <span>{t('לחצו על אות מודגשת לשיפור', 'Click any highlighted character to refine')}</span>
                    </span>
                  </div>
                  <div className="px-6 py-4 min-h-[138px] flex flex-col items-center justify-center gap-2.5">
                    <div>
                      <PersonalInkText
                        text={recentOriginalSample?.prompt || t('היום למדתי משהו חדש.', 'Today I learned something new.')}
                        dna={dnaStore}
                        inkColor="#1E3A8A"
                        sizePx={previewSizePx + 3}
                        highlightChars={improvementChars}
                        selectedHighlightChar={activeImproveChar}
                        onSelectHighlightChar={(ch) => setSelectedImproveChar(ch)}
                        animateReplay={replayRunId > 0}
                        replayRunId={replayRunId}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-4" dir="ltr">
                      <PersonalInkText
                        text="Quick Note: f(x) = 3/7 + 3.14, 100%!"
                        dna={dnaStore}
                        inkColor="#1E3A8A"
                        sizePx={previewSizePx}
                        highlightChars={improvementChars}
                        selectedHighlightChar={activeImproveChar}
                        onSelectHighlightChar={(ch) => setSelectedImproveChar(ch)}
                        animateReplay={replayRunId > 0}
                        replayRunId={replayRunId}
                      />
                    </div>
                  </div>
                </div>

                {/* Expandable Advanced Diagnostics (Blind Test & Biometric Passport) */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setReviewExtraPanel((p) => (p === 'blind' ? 'none' : 'blind'))}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                      reviewExtraPanel === 'blind'
                        ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                        : 'bg-white/85 dark:bg-[#11201B] border-[#DDD6C7] dark:border-[#243D33] text-[#364A40] dark:text-[#C4D6CD] hover:border-[#84CC16]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-current" />
                    <span>{t('מבחן עיוור (אמיתי מול AI)', 'Blind Test (Real vs AI)')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewExtraPanel((p) => (p === 'passport' ? 'none' : 'passport'))}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                      reviewExtraPanel === 'passport'
                        ? 'bg-[#093626] border-[#093626] text-white dark:bg-[#A3E635] dark:border-[#A3E635] dark:text-[#093626]'
                        : 'bg-white/85 dark:bg-[#11201B] border-[#DDD6C7] dark:border-[#243D33] text-[#364A40] dark:text-[#C4D6CD] hover:border-[#84CC16]'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-[#65A30D] dark:text-current" />
                    <span>{t('דרכון ביומטרי וכיול', 'Biometric Passport & X-Ray')}</span>
                  </button>
                </div>

                {reviewExtraPanel === 'blind' && (
                  <BlindHandwritingTestCard
                    dnaStore={dnaStore}
                    inkColor={penColor}
                    onUpdateDNA={onUpdateDNA}
                    onRefineChar={(ch) => {
                      setSelectedImproveChar(ch);
                      setStatusNote(
                        t(
                          `האות "${ch}" נבחרה לשיפור מהמבחן העיוור — כתבו אותה בתיבת השיפור למטה.`,
                          `Selected "${ch}" from the blind test — rewrite it in the refinement pad below.`,
                        ),
                      );
                    }}
                  />
                )}

                {reviewExtraPanel === 'passport' && (
                  <BiometricPassportAndCalibrationCard
                    dnaStore={dnaStore}
                    inkColor="#1E3A8A"
                    onUpdateDNA={onUpdateDNA}
                    onSelectRefineChar={(ch) => {
                      setSelectedImproveChar(ch);
                      setStatusNote(
                        t(
                          `האות "${ch}" נבחרה מרנטגן ההסגרות — כתבו אותה בתיבת השיפור למטה.`,
                          `Selected "${ch}" from Biometric X-Ray — rewrite it in the refinement pad below.`,
                        ),
                      );
                    }}
                  />
                )}

                {/* Character Selection & Before/After Rewriting Card */}
                <div className="bg-[#EFECE3] dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                  {/* Weak Character Selector */}
                  <div className="md:col-span-5 space-y-3">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                      <SparkIcon className="w-4 h-4" color="#84CC16" />
                      <span>{t('אותיות שדורשות שיפור', 'Characters to Refine')}</span>
                    </div>
                    <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                      {t('בחרו אות כדי לשפר את צורתה.', 'Pick a character to refine its shape.')}
                    </p>
                    <div className="flex flex-wrap gap-2.5 pt-1">
                      {improvementChars.map((ch) => {
                        const selected = activeImproveChar === ch;
                        const glyph = dnaStore.glyphs[ch];
                        const variant = glyph?.variants?.[0] || null;
                        return (
                          <button
                            key={ch}
                            type="button"
                            onClick={() => {
                              setSelectedImproveChar(ch);
                              rewriteCanvasRef.current?.clear();
                              setRewriteHasInk(false);
                              setRewritePreviewVariant(null);
                            }}
                            className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all cursor-pointer ${
                              selected
                                ? 'bg-[#FBF8F1] border-2 border-[#F59E0B] shadow-sm scale-105'
                                : 'bg-[#FBF8F1] border border-[#DDD6C7] dark:border-[#2A453B] hover:border-[#84CC16]'
                            }`}
                          >
                            {variant ? (
                              renderVariantSvgPreview(variant, '#1E3A8A', 30)
                            ) : (
                              <span className="text-2xl font-hand-he text-[#1E3A8A]">{ch}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Rewriting Pad + Before/After Comparison */}
                  <div className="md:col-span-7 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#364A40] dark:text-[#C4D6CD]">
                        {t(`כתבו את האות «${activeImproveChar}» מחדש`, `Rewrite "${activeImproveChar}"`)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setIsEraser(false)}
                          className={`p-1.5 rounded-lg cursor-pointer ${!isEraser ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]' : 'bg-white dark:bg-[#152721] text-[#586A61] dark:text-[#9AB1A6]'}`}
                          title={t('עט', 'Pen')}
                        >
                          <PenLine className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEraser(true)}
                          className={`p-1.5 rounded-lg cursor-pointer ${isEraser ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]' : 'bg-white dark:bg-[#152721] text-[#586A61] dark:text-[#9AB1A6]'}`}
                          title={t('מחק', 'Eraser')}
                        >
                          <Eraser className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => rewriteCanvasRef.current?.undo()}
                          className="p-1.5 rounded-lg bg-white dark:bg-[#152721] text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3] cursor-pointer"
                          title={t('בטל', 'Undo')}
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-4">
                      {/* Rewriting Square Pad */}
                      <div className="relative w-36 h-36 shrink-0 rounded-2xl bg-lined-paper-tight border-2 border-[#DDD6C7] overflow-hidden">
                        <div className="absolute inset-x-3 top-[34%] border-t border-dotted border-[#84CC16]/35 pointer-events-none" />
                        <div className="absolute inset-x-3 top-[74%] border-t border-dashed border-[#84CC16]/60 pointer-events-none" />
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none opacity-15 text-6xl font-hand-he text-[#093626]">
                          {activeImproveChar}
                        </div>
                        <DrawingCanvas
                          penColor="#1E3A8A"
                          isEraser={isEraser}
                          palmRejection={palmRejection}
                          lineWidth={3.2}
                          pageKey={`rewrite-${activeImproveChar}`}
                          canvasRefExternal={rewriteCanvasRef}
                          onPenDetected={() => setPenDetected(true)}
                          onStrokeComplete={(cnt, rawStrokes) => {
                            setRewriteHasInk(cnt > 0);
                            if (cnt > 0) {
                              const dims = rewriteCanvasRef.current?.getDimensions() ?? { width: 144, height: 144 };
                              setRewritePreviewVariant(
                                normalizeBoxStrokesToVariant(
                                  rawStrokes,
                                  dims.width,
                                  dims.height,
                                  'box',
                                  {
                                    baselineY: dims.height * 0.74,
                                    xHeightPx: dims.height * 0.4,
                                    emSizePx: dims.height,
                                  },
                                  activeImproveChar,
                                ),
                              );
                            } else {
                              setRewritePreviewVariant(null);
                            }
                          }}
                          className="absolute inset-0 w-full h-full z-10"
                        />
                      </div>

                      {/* Before & After Comparison */}
                      <div className="flex-1 space-y-2.5 min-w-[140px]">
                        <div className="flex items-center justify-between gap-2 bg-white/80 dark:bg-[#152721] rounded-xl p-2 border border-[#F59E0B]/60">
                          <span className="text-[11px] font-semibold text-[#92400E] dark:text-amber-300">{t('צורה חלשה:', 'Weak shape:')}</span>
                          <div className="w-11 h-11 rounded-lg bg-[#FEF3C7]/45 dark:bg-[#FBF8F1] flex items-center justify-center">
                            {dnaStore.glyphs[activeImproveChar]?.variants?.[0] ? (
                              renderVariantSvgPreview(dnaStore.glyphs[activeImproveChar].variants[0], '#D97706', 28)
                            ) : (
                              <span className="text-xl font-hand-he text-[#D97706]">{activeImproveChar}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 bg-white/80 dark:bg-[#152721] rounded-xl p-2 border border-[#84CC16]/70">
                          <span className="text-[11px] font-semibold text-[#093626] dark:text-[#A3E635]">{t('צורה משופרת:', 'Improved shape:')}</span>
                          <div className="w-11 h-11 rounded-lg bg-[#E9F2DD]/55 dark:bg-[#FBF8F1] flex items-center justify-center">
                            {rewritePreviewVariant ? (
                              renderVariantSvgPreview(rewritePreviewVariant, '#1E3A8A', 28)
                            ) : (
                              <span className="text-[11px] text-[#7A8A81]">{t('כתבו במשבצת', 'Write in box')}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!rewriteHasInk}
                      onClick={handleSaveRewrittenChar}
                      className={`w-full py-2.5 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        rewriteHasInk
                          ? 'bg-[#A3E635] hover:bg-[#84CC16] text-[#093626] shadow-xs'
                          : 'bg-[#DCE3D5] dark:bg-[#1A2E27] text-[#6B7B70] dark:text-[#6E897E] cursor-not-allowed'
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>{t('עדכן את האות', 'Update Character')}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Inspector Column (col-span-4): Test My Handwriting */}
              <aside className="lg:col-span-4 bg-[#F7F4EC] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('בדיקת הכתב שלי', 'Test My Handwriting')}</h3>
                  <SparkIcon className="w-4 h-4" color="#84CC16" />
                </div>

                <div className="space-y-2">
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
                    {t(
                      'כתבו משפט חדש כאן ובדקו איך הוא נראה בכתב היד שלכם:',
                      'Type any sentence here to preview how it renders in your personal handwriting:',
                    )}
                  </p>
                  <div className="relative">
                    <input
                      type="text"
                      value={unseenTestSentence}
                      onChange={(e) => {
                        setUnseenTestSentence(e.target.value);
                        onUpdateProfile({ previewText: e.target.value });
                      }}
                      className="w-full rounded-xl bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] ps-3 pe-9 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                    />
                    <PenLine className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6] absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <div className="bg-lined-paper-tight rounded-xl border border-[#E5DEC9] p-3 min-h-[72px] flex items-center">
                    <PersonalInkText
                      text={unseenTestSentence || t('אני מתכנן טיול בשבוע הבא.', 'I am planning a trip next week.')}
                      dna={dnaStore}
                      inkColor="#1E3A8A"
                      sizePx={previewSizePx}
                      animateReplay={replayRunId > 0}
                      replayRunId={replayRunId}
                    />
                  </div>
                </div>

                {/* 3 Appearance Sliders */}
                <div className="space-y-3 pt-1 border-t border-[#E6E0D2] dark:border-[#233B32]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#364A40] dark:text-[#C4D6CD]">{t('גודל הכתב', 'Handwriting Size')}</span>
                      <span className="font-mono-num text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                        {profile.fontSize === 'small'
                          ? t('קטן', 'Small')
                          : profile.fontSize === 'large'
                            ? t('גדול', 'Large')
                            : t('רגיל', 'Regular')}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={1}
                      value={sizeIndex}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        const nextSize: HandwritingSize = idx === 0 ? 'small' : idx === 2 ? 'large' : 'regular';
                        onUpdateProfile({ fontSize: nextSize });
                      }}
                      className="ketav-slider w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#364A40] dark:text-[#C4D6CD]">{t('ריווח', 'Spacing')}</span>
                      <span className="font-mono-num text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                        {dnaStore.spacingMetrics.letterSpacing.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={6.0}
                      step={0.2}
                      value={dnaStore.spacingMetrics.letterSpacing}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateDNA(updateStyleAndSpacingTuning(dnaStore, { letterSpacing: val }));
                      }}
                      className="ketav-slider w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#364A40] dark:text-[#C4D6CD]">{t('גיוון טבעי', 'Natural Variation')}</span>
                      <span className="font-mono-num text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                        {Math.round(dnaStore.styleDNA.baselineJitter * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.4}
                      step={0.05}
                      value={dnaStore.styleDNA.baselineJitter}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateDNA(updateStyleAndSpacingTuning(dnaStore, { baselineJitter: val }));
                      }}
                      className="ketav-slider w-full"
                    />
                  </div>
                </div>

                {/* Category Inclusion Checklist */}
                <div className="space-y-2 pt-1 border-t border-[#E6E0D2] dark:border-[#233B32]">
                  <span className="text-xs font-bold text-[#364A40] dark:text-[#C4D6CD] block">
                    {t('קטגוריות להכללה בכתב היד:', 'Scripts included in handwriting:')}
                  </span>
                  <div className="space-y-1.5">
                    {categoriesMeta.map((cat) => {
                      const isIncluded = includedCategories[cat.id];
                      return (
                        <div
                          key={cat.id}
                          className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-white/80 dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] text-xs"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDNA(
                                updateStyleAndSpacingTuning(dnaStore, {
                                  includedCategories: { [cat.id]: !isIncluded },
                                }),
                              )
                            }
                            className="flex items-center gap-2 font-semibold text-[#0B2A1E] dark:text-[#F0F7F3] cursor-pointer"
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center ${
                                isIncluded ? 'bg-[#84CC16] text-white dark:text-[#093626]' : 'border border-[#B8B0A0] dark:border-[#3A594B] bg-white dark:bg-[#0D1A15]'
                              }`}
                            >
                              {isIncluded && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            <span>{cat.label}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleSelectCategory(cat.id);
                              setStage('samples');
                            }}
                            className="text-[11px] font-mono-num text-[#586A61] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#A3E635] underline cursor-pointer"
                          >
                            {cat.learned}/{cat.total}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Passive Shadow DNA Lock Toggle */}
                <div className="pt-2 border-t border-[#E6E0D2] dark:border-[#233B32]">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDNA(
                        updateStyleAndSpacingTuning(dnaStore, {
                          lockPassiveLearning: !dnaStore.styleDNA.lockPassiveLearning,
                        }),
                      )
                    }
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                      dnaStore.styleDNA.lockPassiveLearning
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                        : 'bg-white/80 dark:bg-[#152721] border-[#E5DEC9] dark:border-[#243D33] text-[#112A20] dark:text-[#EAF3EE]'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-start">
                      <Lock className="w-3.5 h-3.5 shrink-0 text-[#65A30D] dark:text-[#A3E635]" />
                      <span>
                        {dnaStore.styleDNA.lockPassiveLearning
                          ? t('כתב היד נעול (למידה פסיבית כבויה)', 'Handwriting DNA Locked')
                          : t('למידה פסיבית שקופה מהמחברת פעילה', 'Passive Notebook Learning Active')}
                      </span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] shrink-0">
                      {dnaStore.styleDNA.lockPassiveLearning ? t('בטל נעילה', 'Unlock') : t('נעל', 'Lock')}
                    </span>
                  </button>
                </div>

                {/* Primary & Secondary Review CTAs */}
                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={handleExplicitApproval}
                    className="w-full py-3 px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    <Check className="w-4 h-4 text-[#A3E635] dark:text-[#093626] stroke-[2.8]" />
                    <span>{t('אשר ושמור את כתב היד שלי', 'Approve & Save My Handwriting')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStage('samples')}
                    className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#FAF7F0] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#243D33] text-[#093626] dark:text-[#EAF3EE] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>{t('+ הוסף עוד דוגמאות', '+ Add More Samples')}</span>
                  </button>
                </div>
              </aside>
            </div>
        ) : (
          /* ==================== PAGE 1 ('recognition') OR PAGE 2 ('samples' / 'improve') ==================== */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Main Workspace Area (col-span-8) */}
            <div className="lg:col-span-8 space-y-4">
              {/* Priority Missing Queue Banner (synced from Document Studio & Passive Learning) */}
              {missingQueueChars.length > 0 && (
                <div className="bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                      {t('תווים שחסרים למסמכים שלך:', 'Missing from your documents:')}
                    </span>
                    {missingQueueChars.slice(0, 12).map((ch) => (
                      <button
                        key={`mq-${ch}`}
                        type="button"
                        onClick={() => handlePracticeMissingChars([ch, ...missingQueueChars.filter((c) => c !== ch).slice(0, 5)])}
                        className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#10201A] border border-amber-300 dark:border-amber-700/70 text-amber-950 dark:text-amber-100 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                        title={t(`לחץ לתרגול "${ch}"`, `Click to practice "${ch}"`)}
                      >
                        {ch}
                      </button>
                    ))}
                    {missingQueueChars.length > 12 && (
                      <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        +{missingQueueChars.length - 12}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePracticeMissingChars(missingQueueChars)}
                    className="px-3 py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    <span>{t('השלם עכשיו', 'Practice Now')}</span>
                  </button>
                </div>
              )}

              {/* Source Switcher + Direct iPad File Picker */}
              <div className="bg-white/80 dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-2xl p-1.5 grid grid-cols-1 sm:grid-cols-3 gap-1.5 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setStage('samples')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold transition-all cursor-pointer min-h-[44px] ketav-tactile ${
                    stage !== 'recognition'
                      ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] border border-[#9DCB71] dark:border-[#34614A] shadow-2xs'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028]'
                  }`}
                >
                  <PenLine className="w-4 h-4" />
                  <span>{t('כתוב במשבצות', 'Write in Tiles')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStage('recognition')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold transition-all cursor-pointer min-h-[44px] ketav-tactile ${
                    stage === 'recognition'
                      ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#ECFDF5] border border-[#9DCB71] dark:border-[#34614A] shadow-2xs'
                      : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028]'
                  }`}
                >
                  <Camera className="w-4 h-4" />
                  <span>{t('דף סרוק / גזירה', 'Scanned Page / Crop')}</span>
                </button>

                <label className="relative overflow-hidden flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-extrabold bg-[#093626] hover:bg-[#0D4A35] text-[#A3E635] cursor-pointer min-h-[44px] ketav-tactile shadow-xs">
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>{t('העלה תמונה / צלם', 'Upload / Take Photo')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      void handleFileUpload(e);
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>

                <label className="relative overflow-hidden flex items-center justify-center gap-2 py-2.5 px-3.5 rounded-xl text-sm font-bold bg-[#E6EFE0] dark:bg-[#193529] hover:bg-[#D9E9CF] text-[#093626] dark:text-[#ECFDF5] border border-[#B5D69C] dark:border-[#34614A] cursor-pointer min-h-[44px] ketav-tactile">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>{t('העלה PDF', 'Upload PDF')}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => {
                      void handleFileUpload(e);
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </label>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="sr-only"
              />

              {/* ---------- VIEW A: PAGE 1 — UPLOAD & RECOGNITION OVERLAYS ---------- */}
              {stage === 'recognition' ? (
                <>
                  {/* NEW: 1-Second Offline Printable / iPad Fiducial Calibration Sheet Card */}
                  <div className="bg-gradient-to-r from-[#093626] to-[#114A35] text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                    <div className="space-y-0.5 text-start max-w-xl">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[#A3E635]">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('חדש · העלה תמונה או PDF של הכתב שלך ללמידה מיידית', 'NEW · Upload Handwritten Photo or PDF for Instant Learning')}</span>
                      </div>
                      <p className="text-xs text-white/90 leading-relaxed">
                        {t(
                          'צלמו או בחרו תמונה מספריית התמונות או קובץ PDF — המוח האישי ילמד אוטומטית את האותיות, המילים והנוסחאות ויאפשר גם לגזור כל מילה בעט!',
                          'Take a photo, pick from Photo Library, or upload a PDF — your Handwriting Brain learns your letters, words & formulas automatically and lets you crop any word with Apple Pencil!',
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="relative overflow-hidden min-h-[40px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#BEF264] text-[#093626] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs ketav-tactile">
                        <Camera className="w-4 h-4 shrink-0" />
                        <span>{t('בחר תמונה / צלם דף', 'Choose / Take Photo')}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            void handleFileUpload(e);
                          }}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </label>
                      <label className="relative overflow-hidden min-h-[40px] px-3.5 py-2 rounded-xl bg-white/18 hover:bg-white/25 border border-white/30 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ketav-tactile">
                        <Upload className="w-3.5 h-3.5 text-[#A3E635] shrink-0" />
                        <span>{t('בחר PDF', 'Choose PDF')}</span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          onChange={(e) => {
                            void handleFileUpload(e);
                          }}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => downloadCalibrationTemplateSheet(lang)}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer ketav-tactile"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{t('הורד דף כיול חכם', 'Download Smart Sheet')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Smart File Ingestion Progress & Transparent "What I Learned From Your File" Card */}
                  {ingestProgressLabel && (
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-100">
                      <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
                      <span>{ingestProgressLabel}</span>
                    </div>
                  )}

                  {ingestReport && (() => {
                    const didLearn =
                      ingestReport.totalAddedChars > 0 ||
                      ingestReport.addedFormulas.length > 0 ||
                      ingestReport.reinforcedChars.length > 0;
                    return (
                      <div
                        className={`rounded-2xl p-4 space-y-2.5 shadow-2xs border ${
                          didLearn
                            ? 'bg-white dark:bg-[#11201B] border-emerald-200 dark:border-emerald-800/70'
                            : 'bg-amber-50/95 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`flex items-center gap-2 text-xs font-extrabold ${
                              didLearn
                                ? 'text-[#093626] dark:text-emerald-200'
                                : 'text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            {didLearn ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <Info className="w-4 h-4 text-amber-600 shrink-0" />
                            )}
                            <span>
                              {didLearn
                                ? t(
                                    `מה למדתי מהקובץ "${ingestReport.fileName}" (${ingestReport.pagesProcessed} עמודים)`,
                                    `What I learned from "${ingestReport.fileName}" (${ingestReport.pagesProcessed} page(s))`,
                                  )
                                : t(
                                    `הדף "${ingestReport.fileName}" מוכן ללמידה ידנית או משורה כתובה`,
                                    `"${ingestReport.fileName}" is ready — crop with Apple Pencil below or type a line`,
                                  )}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIngestReport(null)}
                            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                            aria-label={t('סגור סיכום', 'Dismiss summary')}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-xs text-[#425A4F] dark:text-[#B5C7BE]">
                          {ingestReport.summaryNote}
                        </p>

                        {ingestReport.detectedTranscript && (
                          <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#162922] border border-[#E5DFD2] dark:border-[#243D33] px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE]">
                            <span className="font-bold text-[#093626] dark:text-[#A3E635] me-1.5">
                              {t('מילים שזוהו בדף:', 'Words detected on page:')}
                            </span>
                            <span>{ingestReport.detectedTranscript}</span>
                          </div>
                        )}

                        {didLearn ? (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                            <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#162922] border border-[#E5DFD2] dark:border-[#243D33] p-2.5">
                              <div className="font-bold text-[#093626] dark:text-emerald-200 mb-1">
                                {t(`עברית (${ingestReport.addedHebrew.length})`, `Hebrew (${ingestReport.addedHebrew.length})`)}
                              </div>
                              <div className="text-[#4B5E55] dark:text-[#A4B8AE] font-semibold">
                                {ingestReport.addedHebrew.length > 0
                                  ? ingestReport.addedHebrew.join(' ')
                                  : t('חוזקו אותיות קיימות', 'Reinforced existing')}
                              </div>
                            </div>
                            <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#162922] border border-[#E5DFD2] dark:border-[#243D33] p-2.5">
                              <div className="font-bold text-[#093626] dark:text-emerald-200 mb-1">
                                {t(`אנגלית (${ingestReport.addedEnglish.length})`, `English (${ingestReport.addedEnglish.length})`)}
                              </div>
                              <div className="text-[#4B5E55] dark:text-[#A4B8AE] font-semibold" dir="ltr">
                                {ingestReport.addedEnglish.length > 0
                                  ? ingestReport.addedEnglish.join(' ')
                                  : t('חוזקו אותיות קיימות', 'Reinforced existing')}
                              </div>
                            </div>
                            <div className="rounded-xl bg-[#FAF7F0] dark:bg-[#162922] border border-[#E5DFD2] dark:border-[#243D33] p-2.5">
                              <div className="font-bold text-[#093626] dark:text-emerald-200 mb-1">
                                {t(
                                  `ספרות ונוסחאות (${ingestReport.addedDigitsAndMath.length + ingestReport.addedFormulas.length})`,
                                  `Math & Digits (${ingestReport.addedDigitsAndMath.length + ingestReport.addedFormulas.length})`,
                                )}
                              </div>
                              <div className="text-[#4B5E55] dark:text-[#A4B8AE] font-semibold" dir="ltr">
                                {[...ingestReport.addedDigitsAndMath, ...ingestReport.addedFormulas].length > 0
                                  ? [...ingestReport.addedDigitsAndMath, ...ingestReport.addedFormulas].join(' ')
                                  : t('חוזקו סמלים קיימים', 'Reinforced existing')}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <input
                              type="text"
                              value={pageTranscript}
                              onChange={(e) => setPageTranscript(e.target.value)}
                              placeholder={t(
                                'הקלד כאן שורה או מילים שכתובות בדף שהעלית...',
                                'Type a few words written on the page you uploaded...',
                              )}
                              className="flex-1 rounded-xl bg-white dark:bg-[#10201A] border border-amber-300 dark:border-amber-700 px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE]"
                            />
                            <button
                              type="button"
                              disabled={!pageTranscript.trim() || !uploadedImageUrl || isScanning}
                              onClick={() => void handleLearnFromTypedTranscript()}
                              className="px-3.5 py-2 rounded-xl bg-[#093626] hover:bg-[#0E4A34] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 ketav-tactile"
                            >
                              {t('למד מהמילים האלה', 'Learn from these words')}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Document Preview & Overlay Recognition Sheet */}
                  <div className="bg-lined-paper rounded-2xl border border-[#DDD6C7] shadow-[0_14px_32px_rgba(9,54,38,0.08)] p-4 sm:p-6 space-y-4">
                    {/* Uploaded Photo/PDF View OR Interactive PDF-Matched Sample Sheet */}
                    {uploadedImageUrl ? (
                      <div className="space-y-3">
                        {uploadedPdfFile && pdfPageCount > 1 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#E2DDD0] text-xs">
                            <span className="font-semibold text-[#093626] truncate max-w-[240px]">
                              {t('PDF מרובה עמודים:', 'Multi-page PDF:')} {uploadedPdfFile.name}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isScanning}
                                onClick={() => void handleSmartIngestFile(uploadedPdfFile)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#093626] hover:bg-[#0E4A34] text-white font-bold disabled:opacity-40 cursor-pointer min-h-[36px] flex items-center gap-1"
                              >
                                <Zap className="w-3.5 h-3.5 text-[#A3E635]" />
                                <span>{t(`למד חכם (${Math.min(5, pdfPageCount)} עמ׳)`, `Auto-Learn (${Math.min(5, pdfPageCount)} pp)`)}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isScanning || pdfCurrentPage <= 1}
                                onClick={() => handleScanPdfPage(uploadedPdfFile, pdfCurrentPage - 1)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#DFD8CA] text-[#112A20] disabled:opacity-40 cursor-pointer min-h-[36px]"
                              >
                                {t('עמוד קודם', 'Previous Page')}
                              </button>
                              <span className="px-2 font-mono-num font-semibold text-[#093626]">
                                {t(`עמוד ${pdfCurrentPage} מתוך ${pdfPageCount}`, `Page ${pdfCurrentPage} of ${pdfPageCount}`)}
                              </span>
                              <button
                                type="button"
                                disabled={isScanning || pdfCurrentPage >= pdfPageCount}
                                onClick={() => handleScanPdfPage(uploadedPdfFile, pdfCurrentPage + 1)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-[#DFD8CA] text-[#112A20] disabled:opacity-40 cursor-pointer min-h-[36px]"
                              >
                                {t('עמוד הבא', 'Next Page')}
                              </button>
                            </div>
                          </div>
                        )}
                        <ScannedPageCropHarvester
                          imageUrl={uploadedImageUrl}
                          detectedRegions={detectedRegions}
                          dnaStore={dnaStore}
                          onSaveUpdatedStore={(nextStore, summaryText) => {
                            onUpdateDNA(nextStore);
                            onUpdateProfile({
                              isReady: true,
                              slantDeg: nextStore.styleDNA.slantDeg,
                              completedSamples: nextStore.learnedCount,
                              totalSamples: nextStore.totalTrackedCount,
                              lastSavedText: summaryText,
                            });
                            setStatusNote(summaryText);
                          }}
                        />
                      </div>
                    ) : (
                      /* Default Interactive Lined Sample Notebook */
                      <div className="relative py-3 px-3 sm:px-6 space-y-6">
                        {/* Line 1: Sentence with inline overlay */}
                        <div className="flex flex-wrap items-center justify-center gap-2 text-xl sm:text-2xl font-hand-he text-[#1E3A8A]/90">
                          <span>{t('היום אני', 'Today I am')}</span>
                          <div className="relative inline-flex flex-col items-center px-3 py-0.5 rounded-xl border-[1.5px] border-[#65A30D] bg-[#A3E635]/15">
                            <span className="-mt-4 mb-0.5 px-2 py-0.2 rounded-full bg-[#D9E9CF] border border-[#84CC16] text-[9px] font-sans font-bold text-[#093626] whitespace-nowrap">
                              ◆ {t('זוהה', 'Detected')}
                            </span>
                            {editingSampleKey === 'word' ? (
                              <span className="inline-flex items-center gap-1 font-sans text-xs py-0.5">
                                <input
                                  type="text"
                                  value={editingSampleValue}
                                  onChange={(e) => setEditingSampleValue(e.target.value)}
                                  className="w-20 px-1.5 py-0.5 rounded border border-[#84CC16] bg-white text-[#112A20] text-center font-bold"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveSampleOverlay('word')}
                                  className="px-2 py-0.5 rounded bg-[#093626] text-white text-[10px] font-bold cursor-pointer"
                                >
                                  {t('שמור', 'Save')}
                                </button>
                              </span>
                            ) : (
                              <>
                                <span>{sampleOverlays.word}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSampleKey('word');
                                    setEditingSampleValue(sampleOverlays.word);
                                  }}
                                  className="-mb-3.5 mt-0.5 px-2 py-0.5 rounded-full bg-white border border-[#DFD8CA] hover:border-[#84CC16] text-[9px] font-sans font-semibold text-[#364A40] flex items-center gap-1 shadow-2xs cursor-pointer"
                                >
                                  <PenLine className="w-2.5 h-2.5" />
                                  <span>{t('תקן זיהוי', 'Fix')}</span>
                                </button>
                              </>
                            )}
                          </div>
                          <span>{t('בנושא של אינטגרלים.', 'integrals.')}</span>
                        </div>

                        {/* Line 2: English sentence */}
                        <div className="text-center text-xl sm:text-2xl font-hand-en text-[#1E3A8A]/85" dir="ltr">
                          Today I&apos;m studying calculus.
                        </div>

                        {/* Line 3: Mixed Text & Digits with inline "42" overlay */}
                        <div className="flex flex-wrap items-center justify-center gap-2 text-xl sm:text-2xl font-hand-he text-[#1E3A8A]/90">
                          <span>{t('המספרים הבאים חשובים:', 'These numbers matter:')}</span>
                          <span dir="ltr" className="font-hand-en inline-flex items-center gap-2">
                            <span>, 3 , 7 ,</span>
                            <span className="relative inline-flex flex-col items-center px-2.5 py-0.5 rounded-xl border-[1.5px] border-[#65A30D] bg-[#A3E635]/15">
                              <span className="-mt-4 mb-0.5 px-2 py-0.2 rounded-full bg-[#D9E9CF] border border-[#84CC16] text-[9px] font-sans font-bold text-[#093626] whitespace-nowrap">
                                ◆ {t('זוהה', 'Detected')}
                              </span>
                              {editingSampleKey === 'number' ? (
                                <span className="inline-flex items-center gap-1 font-sans text-xs py-0.5">
                                  <input
                                    type="text"
                                    value={editingSampleValue}
                                    onChange={(e) => setEditingSampleValue(e.target.value)}
                                    className="w-12 px-1.5 py-0.5 rounded border border-[#84CC16] bg-white text-[#112A20] text-center font-bold"
                                    autoFocus
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveSampleOverlay('number')}
                                    className="px-2 py-0.5 rounded bg-[#093626] text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    {t('שמור', 'Save')}
                                  </button>
                                </span>
                              ) : (
                                <>
                                  <span>{sampleOverlays.number}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSampleKey('number');
                                      setEditingSampleValue(sampleOverlays.number);
                                    }}
                                    className="-mb-3.5 mt-0.5 px-2 py-0.5 rounded-full bg-white border border-[#DFD8CA] hover:border-[#84CC16] text-[9px] font-sans font-semibold text-[#364A40] flex items-center gap-1 shadow-2xs cursor-pointer"
                                  >
                                    <PenLine className="w-2.5 h-2.5" />
                                    <span>{t('תקן זיהוי', 'Fix')}</span>
                                  </button>
                                </>
                              )}
                            </span>
                          </span>
                        </div>

                        {/* Line 4: Integral & Summation Formula Recognition Box */}
                        <div className="flex justify-center pt-1" dir="ltr">
                          <div className="relative inline-flex flex-col items-center px-6 py-2.5 rounded-2xl border-[1.5px] border-[#65A30D] bg-[#A3E635]/14">
                            <span className="-mt-5 mb-1 px-2.5 py-0.5 rounded-full bg-[#D9E9CF] border border-[#84CC16] text-[10px] font-sans font-bold text-[#093626] whitespace-nowrap">
                              ◆ {t('זוהה', 'Detected')}
                            </span>
                            {editingSampleKey === 'formula' ? (
                              <div className="flex items-center gap-1.5 font-sans text-xs py-1">
                                <input
                                  type="text"
                                  value={editingSampleValue}
                                  onChange={(e) => setEditingSampleValue(e.target.value)}
                                  className="w-64 px-2 py-1 rounded border border-[#84CC16] bg-white text-[#112A20]"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveSampleOverlay('formula')}
                                  className="px-2.5 py-1 rounded bg-[#093626] text-white font-bold cursor-pointer"
                                >
                                  {t('שמור', 'Save')}
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center justify-center gap-4 text-xl font-math italic text-[#1E3A8A]/90">
                                  <span className="inline-flex items-center gap-1.5">
                                    <span>∫ x²dx =</span>
                                    <span className="inline-flex flex-col items-center leading-none text-base">
                                      <span>x³</span>
                                      <span className="w-5 border-t border-current my-0.5" />
                                      <span>3</span>
                                    </span>
                                    <span>+ C ,</span>
                                  </span>
                                  <span className="inline-flex items-center gap-1.5">
                                    <span className="inline-flex flex-col items-center leading-none text-xs not-italic">
                                      <span>n</span>
                                      <span className="text-lg">Σ</span>
                                      <span>i=1</span>
                                    </span>
                                    <span>i =</span>
                                    <span className="inline-flex flex-col items-center leading-none text-base">
                                      <span>n(n+1)</span>
                                      <span className="w-10 border-t border-current my-0.5" />
                                      <span>2</span>
                                    </span>
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSampleKey('formula');
                                    setEditingSampleValue(sampleOverlays.formula);
                                  }}
                                  className="-mb-5 mt-1.5 px-2.5 py-0.5 rounded-full bg-white border border-[#DFD8CA] hover:border-[#84CC16] text-[10px] font-sans font-semibold text-[#364A40] flex items-center gap-1 shadow-2xs cursor-pointer"
                                >
                                  <PenLine className="w-2.5 h-2.5" />
                                  <span>{t('תקן זיהוי', 'Fix')}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Compact bottom document upload & replacement strip */}
                    <div className="pt-2 border-t border-[#E6E0D2]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`relative overflow-hidden min-h-[40px] flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#093626] hover:bg-[#0D4A35] text-white font-semibold cursor-pointer shadow-2xs ketav-tactile ${
                            isScanning ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          <Camera className="w-3.5 h-3.5 text-[#A3E635] shrink-0" />
                          <span>
                            {isScanning
                              ? t('לומד כתב יד מהדף...', 'Learning handwriting...')
                              : uploadedImageUrl
                                ? t('החלף צילום דף', 'Replace Page Photo')
                                : t('העלה / צלם תמונת דף', 'Upload / Take Page Photo')}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              void handleFileUpload(e);
                            }}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          />
                        </label>

                        <label
                          className={`relative overflow-hidden min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 border border-[#C6DEC0] hover:bg-[#ECFCCB]/60 text-[#093626] font-semibold cursor-pointer shadow-2xs ketav-tactile ${
                            isScanning ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5 text-[#4D7C0F] shrink-0" />
                          <span>{t('העלה PDF', 'Upload PDF')}</span>
                          <input
                            type="file"
                            accept="application/pdf,.pdf"
                            onChange={(e) => {
                              void handleFileUpload(e);
                            }}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          />
                        </label>

                        {uploadedImageUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setUploadedImageUrl(null);
                              setUploadedFileName(null);
                              setDetectedRegions([]);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-white/90 border border-[#DFD8CA] text-[#4B5E55] font-medium hover:bg-white cursor-pointer"
                          >
                            {t('חזור לדף הדוגמה', 'Back to Sample Sheet')}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setShowTranscriptInput((v) => !v)}
                          className="px-3 py-1.5 rounded-xl bg-white/90 border border-[#DFD8CA] text-[#364A40] font-medium hover:bg-white cursor-pointer"
                        >
                          {showTranscriptInput
                            ? t('הסתר תמליל', 'Hide Transcript')
                            : t('הוסף תמליל עזר', 'Add Helper Transcript')}
                        </button>
                      </div>

                      {pendingScanReview && (
                        <button
                          type="button"
                          onClick={() => setShowClusterModal(true)}
                          className="text-xs font-semibold text-[#093626] underline cursor-pointer"
                        >
                          {t(
                            `סקור ${pendingScanReview.items.length} תווים שזוהו`,
                            `Review ${pendingScanReview.items.length} detected characters`,
                          )}
                        </button>
                      )}
                    </div>

                    {showTranscriptInput && (
                      <textarea
                        rows={2}
                        value={pageTranscript}
                        onChange={(e) => setPageTranscript(e.target.value)}
                        placeholder={t(
                          'אופציונלי: כתבו כאן את המילים מהדף המצולם לשיפור דיוק החיתוך...',
                          'Optional: paste or type words from the photographed page to improve glyph extraction accuracy...',
                        )}
                        className="w-full rounded-xl bg-white/95 border border-[#DFD8CA] px-3 py-2 text-xs text-[#112A20] focus:outline-none focus:border-[#84CC16]"
                      />
                    )}
                  </div>

                  {/* Natural Letter Variations Card */}
                  <div className="bg-[#EFECE3]/90 dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-2xl p-4 sm:p-5 space-y-3 shadow-2xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">
                          {t('וריאציות שזוהו — כך אתם כותבים באמת', 'Detected Variations — How You Actually Write')}
                        </h3>
                        <p className="text-xs text-[#586A61] dark:text-[#9AB1A6]">
                          {t(
                            'כתב-לי לומד את הווריאציות הטבעיות של האותיות שלכם, כדי לשמור על הסגנון האישי.',
                            'Ketav-Li learns the natural variations of your letters to preserve your authentic handwriting style.',
                          )}
                        </p>
                      </div>
                      <SparkIcon className="w-4 h-4 shrink-0" color="#84CC16" />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {variationShowcaseLetters.map((item) => (
                        <div
                          key={item.char}
                          className="rounded-xl bg-[#FAF7F0] dark:bg-[#152721] border border-[#DDD6C7] dark:border-[#243D33] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="px-2 py-0.5 rounded-md bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] font-extrabold text-sm">
                              {item.char}
                            </span>
                            <span className="text-[10px] text-[#7A8A81] dark:text-[#9AB1A6]">
                              {item.variants.length} {t('וריאציות', 'variants')}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {Array.from({ length: 3 }).map((_, idx) => {
                              const realVariant = item.variants[idx] || null;
                              const displayVariant = realVariant || item.variants[0] || null;
                              const canDelete = item.isLearned && Boolean(realVariant);
                              const subtleTransform =
                                !realVariant && idx === 1
                                  ? 'skewX(-4deg) scaleX(0.95)'
                                  : !realVariant && idx === 2
                                    ? 'skewX(3deg) scaleY(0.93)'
                                    : undefined;
                              return (
                                <div
                                  key={idx}
                                  className="group relative h-12 rounded-xl bg-[#FBF8F1] border border-[#E2DDD0] dark:border-[#2A453B] flex items-center justify-center"
                                >
                                  <div style={subtleTransform ? { transform: subtleTransform } : undefined}>
                                    {displayVariant ? (
                                      renderVariantSvgPreview(displayVariant, '#153528', 28)
                                    ) : (
                                      <span className="text-lg font-hand-he text-[#153528]/70">{item.char}</span>
                                    )}
                                  </div>
                                  {canDelete && (
                                    <button
                                      type="button"
                                      title={t(`מחק וריאציה זו מהאות ${item.char}`, `Delete this variant of "${item.char}"`)}
                                      onClick={() => {
                                        const next = removeGlyphVariant(dnaStore, item.char, idx);
                                        onUpdateDNA(next);
                                        setStatusNote(t(`נמחקה וריאציה מהאות «${item.char}».`, `Removed a variant of "${item.char}".`));
                                      }}
                                      className="opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 focus:opacity-100 transition-opacity absolute -top-1.5 -end-1.5 w-5 h-5 rounded-full bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] text-[#991B1B] dark:text-red-400 flex items-center justify-center shadow-2xs cursor-pointer"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : bigTileMode ? (
                /* ---------- VIEW B (DEFAULT): SPACIOUS BIG-TILE STUDIO (ZERO GUESSWORK, IPAD COMFORT) ---------- */
                <BigTileHandwritingDeck
                  dnaStore={dnaStore}
                  missingQueueChars={missingQueueChars}
                  penColor={penColor}
                  lineWidth={lineWidth}
                  isEraser={isEraser}
                  palmRejection={palmRejection}
                  onTogglePalmRejection={() => setPalmRejection((v) => !v)}
                  onToggleEraser={() => setIsEraser((v) => !v)}
                  onPenDetected={() => {
                    setPenDetected(true);
                    setPalmRejection(true);
                  }}
                  onSaveUpdatedStore={(nextStore, summaryText) => {
                    onUpdateDNA(nextStore);
                    onUpdateProfile({
                      isReady: true,
                      slantDeg: nextStore.styleDNA.slantDeg,
                      completedSamples: nextStore.learnedCount,
                      totalSamples: nextStore.totalTrackedCount,
                      lastSavedText: summaryText,
                    });
                    setStatusNote(summaryText);
                  }}
                  onSwitchToAdvancedLineMode={() => setBigTileMode(false)}
                />
              ) : (
                /* ---------- VIEW B (ADVANCED): FULL SENTENCE LINE TRAINING ---------- */
                <>
                  {/* Compact Training Mode Segmented Bar + Core-12 Progress Strip */}
                  <div className="bg-[#FAF7F0] dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBigTileMode(true)}
                        className="px-3 py-1.5 rounded-xl bg-[#093626] text-[#A3E635] text-xs font-extrabold cursor-pointer ketav-tactile"
                      >
                        {t('← חזרה למשבצות גדולות (מומלץ)', '← Back to Big Tiles (Recommended)')}
                      </button>
                    <div className="inline-flex items-center p-0.5 rounded-xl bg-[#EFECE3] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33]">
                      <button
                        type="button"
                        onClick={() => {
                          setFreeThoughtMode(false);
                          setExpressMode(true);
                          setCustomPromptOverride(null);
                          setExpressStepIdx(0);
                          setRecognizedText(EXPRESS_60S_DECK[0].prompt);
                          setStage('samples');
                          lineCanvasRef.current?.clear();
                          setLineStrokeCount(0);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                          expressMode && !freeThoughtMode && stage === 'samples'
                            ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] shadow-2xs'
                            : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
                        }`}
                      >
                        <Zap className="w-3 h-3 text-[#A3E635] dark:text-current" />
                        <span>{t('בזק 60ש׳', '60s Express')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFreeThoughtMode(false);
                          setExpressMode(false);
                          setCustomPromptOverride(null);
                          setRecognizedText(EXAMPLE_CURRICULUM[activeCategory][exampleIdx]);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          (!expressMode || stage === 'improve') && !freeThoughtMode
                            ? 'bg-white dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] shadow-2xs'
                            : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
                        }`}
                      >
                        {t('אימון מלא', 'Full')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFreeThoughtMode(true);
                          setExpressMode(false);
                          const starter = lang === 'en' ? 'My favorite formula: E = mc^2' : 'משפט חופשי שלי: F = ma';
                          setCustomPromptOverride(starter);
                          setRecognizedText(starter);
                          setStage('samples');
                          lineCanvasRef.current?.clear();
                          setLineStrokeCount(0);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                          freeThoughtMode
                            ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] shadow-2xs'
                            : 'text-[#4B5E55] dark:text-[#9AB1A6] hover:text-[#093626] dark:hover:text-[#F0F7F3]'
                        }`}
                      >
                        <Sparkles className="w-3 h-3 text-[#65A30D] dark:text-current" />
                        <span>{t('חופשי', 'Free-Write')}</span>
                      </button>
                    </div>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      title={t(
                        '12 אותיות הליבה מכסות כ-70% מכל משפט בעברית',
                        '12 core letters cover ~70% of Hebrew text',
                      )}
                    >
                      <span className="text-[11px] font-mono-num font-bold text-[#093626] dark:text-[#A3E635] pe-1">
                        {coreCoverage.learned}/{coreCoverage.total}
                      </span>
                      {CORE_HEBREW_CHARS.map((ch) => {
                        const learned = Boolean(dnaStore.glyphs[ch]?.isUserLearned);
                        return (
                          <span
                            key={ch}
                            className={`w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center border ${
                              learned
                                ? 'bg-[#D9E9CF] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#A3E635]'
                                : 'bg-white dark:bg-[#0D1A15] border-[#E2DDD0] dark:border-[#243D33] text-[#7A8A81] dark:text-[#6E897E]'
                            }`}
                            title={learned ? t(`${ch} נלמדה`, `${ch} learned`) : t(`${ch} טרם נלמדה`, `${ch} not learned yet`)}
                          >
                            {ch}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category Selector Pills (Rounded pills matching PDF) */}
                  <div className="flex flex-wrap items-center gap-2">
                    {categoriesMeta.map((cat) => {
                      const isActive = !isExpressActive && activeCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleSelectCategory(cat.id)}
                          className={`flex-1 min-w-[105px] flex items-center justify-between px-3.5 py-2 rounded-full border text-xs font-bold transition-all cursor-pointer ${
                            isActive
                              ? 'bg-[#D9E9CF] dark:bg-[#193529] border-[#84CC16] text-[#093626] dark:text-[#ECFDF5] shadow-2xs'
                              : 'bg-white/85 dark:bg-[#11201B] border-[#E2DDD0] dark:border-[#243D33] text-[#4B5E55] dark:text-[#9AB1A6] hover:bg-white dark:hover:bg-[#1A3028]'
                          }`}
                        >
                          <span>{cat.label}</span>
                          {cat.ready ? (
                            <span className="w-4 h-4 rounded-full bg-[#65A30D] text-white flex items-center justify-center shrink-0">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          ) : (
                            <span
                              className={`w-4 h-4 rounded-full border-2 shrink-0 ${
                                isActive ? 'border-[#093626] dark:border-[#A3E635] bg-[#093626]/15 dark:bg-[#A3E635]/20' : 'border-[#C7C1B2] dark:border-[#3A594B]'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Main Guided Writing Surface */}
                  <div className="bg-lined-paper rounded-2xl border border-[#DDD6C7] shadow-[0_14px_32px_rgba(9,54,38,0.08)] p-4 sm:p-6 space-y-3">
                    <div className="text-center space-y-1.5">
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <p className="text-xs font-medium text-[#586A61]">
                          {isExpressActive
                            ? lang === 'en'
                              ? activeExpressStep.titleEn
                              : activeExpressStep.titleHe
                            : t('כתבו את המשפט הבא בכתב היד הטבעי שלכם', 'Write the following sentence in your natural handwriting')}
                        </p>
                        {!isExpressActive && activeCategory === 'hebrew' && (
                          <button
                            type="button"
                            onClick={() => {
                              const finalsPrompt = 'שלום! מלך, נוף, עץ, דף — מה חדש? (100%)';
                              setCustomPromptOverride(finalsPrompt);
                              setRecognizedText(finalsPrompt);
                              setOcrConfirmed(false);
                            }}
                            className="px-2 py-0.5 rounded-md bg-[#E9F2DD] hover:bg-[#D9E9CF] text-[10px] font-bold text-[#093626] cursor-pointer"
                          >
                            {t('תרגל סופיות ופיסוק', 'Practice Finals & Punctuation')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowGhostSlots((v) => !v)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                            showGhostSlots
                              ? 'bg-[#D9E9CF] text-[#093626]'
                              : 'bg-white border border-[#DFD8CA] text-[#586A61]'
                          }`}
                        >
                          {showGhostSlots ? t('קווי הנחיה פעילים', 'Guides Active') : t('הצג קווי הנחיה', 'Show Guides')}
                        </button>
                      </div>
                      {isExpressActive && (
                        <p className="text-[11px] text-[#586A61]">
                          {lang === 'en' ? activeExpressStep.subtitleEn : activeExpressStep.subtitleHe}
                        </p>
                      )}
                      {freeThoughtMode ? (
                        <div className="max-w-xl mx-auto space-y-1">
                          <input
                            type="text"
                            dir="auto"
                            value={customPromptOverride ?? ''}
                            onChange={(e) => {
                              setCustomPromptOverride(e.target.value);
                              setRecognizedText(e.target.value);
                              setOcrConfirmed(false);
                            }}
                            placeholder={t(
                              'הקלידו כאן כל משפט או נוסחה שכתבתם למעלה/למטה (עברית, English, או מתמטיקה)...',
                              'Type the exact sentence or formula you want to write (Hebrew, English, or Math)...',
                            )}
                            className="w-full px-4 py-2 rounded-xl bg-white border-2 border-[#84CC16] text-center text-base font-bold text-[#0B2A1E] focus:outline-none shadow-2xs"
                          />
                          <p className="text-[10px] text-[#586A61]">
                            {t(
                              'כתבו במשטח בחופשיות את מה שהקלדתם — המנוע יחלץ אותיות, זוגות, מילים וקצב אישי!',
                              'Write your custom phrase naturally below — the engine extracts letters, pairs, words & rhythm!',
                            )}
                          </p>
                        </div>
                      ) : (
                        <div className="inline-block px-5 py-2 rounded-xl bg-[#EFECE3]/90 border border-[#DDD6C7] shadow-2xs">
                          <span
                            dir={
                              isExpressActive
                                ? activeExpressStep.dir
                                : activeCategory === 'hebrew'
                                  ? 'rtl'
                                  : 'ltr'
                            }
                            className="text-base sm:text-lg font-bold text-[#0B2A1E]"
                          >
                            {currentPromptText}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="relative h-[205px] w-full rounded-xl overflow-hidden">
                      {/* Realistic Notebook Ruled Guides: x-height, crisp writing baseline, and descender line */}
                      <div className="absolute inset-x-6 top-[34%] border-t border-dotted border-[#84CC16]/30 pointer-events-none" />
                      <div className="absolute inset-x-6 top-[70%] border-t-2 border-[#84CC16]/55 pointer-events-none" />
                      <div className="absolute inset-x-6 top-[88%] border-t border-dotted border-[#9CA3AF]/30 pointer-events-none" />

                      {/* Guided Ghost Token Slots for effortless clean word/glyph segmentation */}
                      {showGhostSlots && ghostTokens.length >= 2 && (
                        <div
                          dir={
                            isExpressActive
                              ? activeExpressStep.dir
                              : activeCategory === 'hebrew'
                                ? 'rtl'
                                : 'ltr'
                          }
                          style={{ left: '4%', right: '4%' }}
                          className="absolute top-4 bottom-5 flex items-end pointer-events-none select-none opacity-35"
                        >
                          {computeProportionalWordSlots(
                            ghostTokens,
                            1000,
                            isExpressActive
                              ? activeExpressStep.dir === 'rtl'
                              : activeCategory === 'hebrew',
                            0.04,
                          ).map((slot, idx) => (
                            <div
                              key={`${slot.token}-${idx}`}
                              style={{ flexGrow: slot.weight, flexBasis: 0 }}
                              className="h-full min-w-0 border-e last:border-e-0 border-dashed border-[#84CC16]/45 flex items-end justify-center pb-2 px-0.5"
                            >
                              <span className="text-xs font-hand-he text-[#586A61]/70 truncate max-w-full">
                                {slot.token}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <DrawingCanvas
                        penColor={penColor}
                        isEraser={isEraser}
                        palmRejection={palmRejection}
                        lineWidth={lineWidth}
                        pageKey={`studio-line-${isExpressActive ? `express-${expressStepIdx}` : `${activeCategory}-${exampleIdx}`}-${currentPromptText}`}
                        canvasRefExternal={lineCanvasRef}
                        onPenDetected={() => {
                          setPenDetected(true);
                          setPalmRejection(true);
                        }}
                        onWritingStart={handleWritingStartSignal}
                        onWritingEnd={handleWritingEndSignal}
                        onStrokeComplete={(cnt) => setLineStrokeCount(cnt)}
                        className="absolute inset-0 w-full h-full z-10"
                      />
                    </div>
                  </div>

                  {/* Compact Familiar Writing Toolbar */}
                  <div className="bg-white/95 dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsEraser(false)}
                        className={`p-2 rounded-xl transition-colors cursor-pointer ${
                          !isEraser ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]' : 'text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                        }`}
                        title={t('עט כתיבה', 'Writing Pen')}
                      >
                        <PenLine className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsEraser(true)}
                        className={`p-2 rounded-xl transition-colors cursor-pointer ${
                          isEraser ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]' : 'text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028]'
                        }`}
                        title={t('מחק', 'Eraser')}
                      >
                        <Eraser className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => lineCanvasRef.current?.undo()}
                        className="p-2 rounded-xl text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                        title={t('בטל קו', 'Undo Stroke')}
                      >
                        <Undo2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => lineCanvasRef.current?.redo()}
                        className="p-2 rounded-xl text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#F4F1EA] dark:hover:bg-[#1A3028] cursor-pointer"
                        title={t('בצע שוב', 'Redo Stroke')}
                      >
                        <Redo2 className="w-4 h-4" />
                      </button>

                      <div className="flex items-center gap-2 px-2 border-e border-[#E6E0D2] dark:border-[#243D33] me-1">
                        <span className="text-[11px] font-medium text-[#586A61] dark:text-[#9AB1A6]">{t('עובי קו', 'Stroke')}</span>
                        <input
                          type="range"
                          min={1.6}
                          max={5.0}
                          step={0.2}
                          value={lineWidth}
                          onChange={(e) => setLineWidth(Number(e.target.value))}
                          className="ketav-slider w-20"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="flex items-center gap-1.5">
                        {inkSwatches.map((swatch) => (
                          <button
                            key={swatch.id}
                            type="button"
                            onClick={() => {
                              setPenColor(swatch.color);
                              setIsEraser(false);
                            }}
                            aria-label={swatch.label}
                            className={`w-5 h-5 rounded-full transition-transform cursor-pointer ring-1 ring-black/15 dark:ring-white/25 ${
                              penColor === swatch.color && !isEraser
                                ? 'ring-2 ring-offset-2 ring-[#84CC16] dark:ring-offset-[#11201B] scale-110'
                                : 'hover:scale-105'
                            }`}
                            style={{ backgroundColor: swatch.color }}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setPalmRejection((p) => !p)}
                        title={t(
                          'מצב עט חכם (Apple Pencil / Samsung S Pen): האצבע גוללת והעט בלבד כותב',
                          'Smart Stylus Mode (Apple Pencil / S Pen): finger scrolls while only stylus draws',
                        )}
                        className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                          palmRejection
                            ? 'bg-[#093626] dark:bg-[#193529] text-white dark:text-[#A3E635] border border-transparent dark:border-[#34614A]'
                            : 'bg-[#F4F1EA] dark:bg-[#152721] text-[#364A40] dark:text-[#C4D6CD] hover:bg-[#EAE4D8] dark:hover:bg-[#1C332B]'
                        }`}
                      >
                        {palmRejection ? (
                          <PenTool className="w-3.5 h-3.5 text-[#A3E635]" />
                        ) : (
                          <Hand className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {palmRejection
                            ? penDetected
                              ? t('עט חכם פעיל', 'Stylus Active')
                              : t('עט חכם בלבד', 'Stylus Only')
                            : t('עט + מגע', 'Pen + Touch')}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          lineCanvasRef.current?.clear();
                          setLineStrokeCount(0);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F4F1EA] dark:bg-[#152721] hover:bg-[#EAE4D8] dark:hover:bg-[#1C332B] text-xs font-medium text-[#364A40] dark:text-[#C4D6CD] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t('נקה שורה', 'Clear Line')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Targeted Additional Examples Strip (2 Compact Cards) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* Card 1: Letter Variations */}
                    <div className="bg-[#FAF7F0] dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl p-3.5 flex items-center justify-between gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                          <div className="flex items-center gap-1.5">
                            <span>{t('כתבו את האות', 'Write')}</span>
                            <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] font-extrabold text-sm">
                              {targetMiniChar}
                            </span>
                            <span>{t('בווריאציות שונות:', 'in variations:')}</span>
                          </div>
                          <span className="text-[10px] font-normal text-[#586A61] dark:text-[#9AB1A6]">
                            {t('2–3 צורות זו לצד זו', '2–3 shapes side by side')}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1" dir="ltr">
                          {quickMiniPool.map((ch) => {
                            const learned = Boolean(dnaStore.glyphs[ch]?.isUserLearned);
                            const isSel = targetMiniChar === ch;
                            return (
                              <button
                                key={ch}
                                type="button"
                                onClick={() => {
                                  setSelectedMiniChar(ch);
                                  miniLetterCanvasRef.current?.clear();
                                  setMiniBoxHasInk(false);
                                }}
                                title={learned ? t(`${ch} (נלמד — לחצו לשיפור)`, `${ch} (learned — click to refine)`) : t(`למד את ${ch}`, `Learn ${ch}`)}
                                className={`min-w-[26px] h-6 px-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer border ${
                                  isSel
                                    ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626] dark:border-[#A3E635]'
                                    : learned
                                      ? 'bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] border-[#B8D78A] dark:border-[#34614A] hover:bg-[#DCEBC8] dark:hover:bg-[#234939]'
                                      : 'bg-white dark:bg-[#0D1A15] text-[#364A40] dark:text-[#C4D6CD] border-[#DFD8CA] dark:border-[#243D33] hover:bg-[#F1ECE0] dark:hover:bg-[#1A3028]'
                                }`}
                              >
                                {ch}
                              </button>
                            );
                          })}
                        </div>
                        <div className="relative h-20 w-full rounded-xl bg-lined-paper-tight border border-[#DDD6C7] overflow-hidden">
                          <div className="absolute inset-x-2 top-[34%] border-t border-dotted border-[#84CC16]/35 pointer-events-none" />
                          <div className="absolute inset-x-2 top-[74%] border-t border-dashed border-[#84CC16]/60 pointer-events-none" />
                          <div className="absolute inset-0 flex items-center justify-center opacity-15 pointer-events-none text-3xl font-hand-he text-[#093626]">
                            {targetMiniChar}
                          </div>
                          <DrawingCanvas
                            penColor={penColor}
                            isEraser={isEraser}
                            palmRejection={palmRejection}
                            lineWidth={lineWidth}
                            pageKey={`mini-char-${targetMiniChar}-${exampleIdx}`}
                            canvasRefExternal={miniLetterCanvasRef}
                            onPenDetected={() => setPenDetected(true)}
                            onWritingStart={handleWritingStartSignal}
                            onWritingEnd={handleWritingEndSignal}
                            onStrokeComplete={(cnt) => setMiniBoxHasInk(cnt > 0)}
                            className="absolute inset-0 w-full h-full z-10"
                          />
                          {miniBoxHasInk && (
                            <button
                              type="button"
                              onClick={() => {
                                miniLetterCanvasRef.current?.clear();
                                setMiniBoxHasInk(false);
                              }}
                              className="absolute top-1 end-1 z-20 px-1.5 py-0.5 rounded bg-white/90 border border-[#DFD8CA] text-[10px] text-[#586A61] cursor-pointer"
                            >
                              {t('נקה', 'Clear')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Card 2: Mathematical Fraction / Notation */}
                    <div className="bg-[#FAF7F0] dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl p-3.5 flex items-center justify-between gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                          <span>{t('כתבו את השבר הבא:', 'Write this expression:')}</span>
                          {currentFractionPrompt.includes('/') ? (
                            <span
                              dir="ltr"
                              className="px-2.5 py-0.5 rounded-md bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] font-math text-xs inline-flex flex-col items-center leading-none"
                            >
                              <span>{currentFractionPrompt.split('/')[0].trim()}</span>
                              <span className="w-4 border-t border-current my-0.5" />
                              <span>{currentFractionPrompt.split('/')[1].trim()}</span>
                            </span>
                          ) : (
                            <span
                              dir="ltr"
                              className="px-2.5 py-0.5 rounded-md bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] font-math text-sm"
                            >
                              {currentFractionPrompt}
                            </span>
                          )}
                        </div>
                        <div className="relative h-20 w-full rounded-xl bg-lined-paper-tight border border-[#DDD6C7] overflow-hidden">
                          <DrawingCanvas
                            penColor={penColor}
                            isEraser={isEraser}
                            palmRejection={palmRejection}
                            lineWidth={lineWidth}
                            pageKey={`mini-frac-${exampleIdx}`}
                            canvasRefExternal={fractionCanvasRef}
                            onPenDetected={() => setPenDetected(true)}
                            onStrokeComplete={(cnt) => setFractionBoxHasInk(cnt > 0)}
                            className="absolute inset-0 w-full h-full z-10"
                          />
                          {fractionBoxHasInk && (
                            <button
                              type="button"
                              onClick={() => {
                                fractionCanvasRef.current?.clear();
                                setFractionBoxHasInk(false);
                              }}
                              className="absolute top-1 end-1 z-20 px-1.5 py-0.5 rounded bg-white/90 border border-[#DFD8CA] text-[10px] text-[#586A61] cursor-pointer"
                            >
                              {t('נקה', 'Clear')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pace Navigation Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={isSavingSample}
                        onClick={handleSaveSampleAndNext}
                        className="px-5 py-3 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-bold flex items-center gap-2 cursor-pointer shadow-sm"
                      >
                        <span>
                          {isSavingSample
                            ? t('שומר דוגמה...', 'Saving sample...')
                            : isExpressActive
                              ? expressStepIdx >= EXPRESS_60S_DECK.length - 1
                                ? t('סיים כיול בזק', 'Finish Express Calibration')
                                : t('לשלב הבא', 'Next Step')
                              : exampleIdx >= 7
                                ? t('סיים ועבור לבדיקה', 'Finish & Review')
                                : t('דוגמה הבאה', 'Next Sample')}
                        </span>
                        {isRtl ? (
                          <ArrowLeft className="w-4 h-4 text-[#A3E635] dark:text-[#093626]" />
                        ) : (
                          <ArrowRight className="w-4 h-4 text-[#A3E635] dark:text-[#093626]" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          lineCanvasRef.current?.clear();
                          miniLetterCanvasRef.current?.clear();
                          fractionCanvasRef.current?.clear();
                          setLineStrokeCount(0);
                          setMiniBoxHasInk(false);
                          setFractionBoxHasInk(false);
                        }}
                        className="px-4 py-3 rounded-xl bg-white dark:bg-[#11201B] hover:bg-[#FAF7F0] dark:hover:bg-[#1A3028] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-bold text-[#364A40] dark:text-[#C4D6CD] flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('כתוב שוב', 'Rewrite')}</span>
                      </button>
                    </div>

                    <span className="text-xs font-mono-num font-semibold text-[#586A61] dark:text-[#9AB1A6]">
                      {isExpressActive
                        ? t(
                            `כיול בזק: שלב ${expressStepIdx + 1} מתוך ${EXPRESS_60S_DECK.length}`,
                            `Express Calibration: Step ${expressStepIdx + 1} of ${EXPRESS_60S_DECK.length}`,
                          )
                        : t(`דוגמה ${exampleIdx + 1} מתוך 8`, `Sample ${exampleIdx + 1} of 8`)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Inspector Panel (col-span-4) */}
            {stage === 'recognition' ? (
              /* ---------- PAGE 1 INSPECTOR: My Handwriting — Live Preview ---------- */
              <aside className="lg:col-span-4 bg-[#F7F4EC] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('הכתב שלי — תצוגה חיה', 'My Handwriting — Live Preview')}</h3>
                    <SparkIcon className="w-4 h-4" color="#84CC16" />
                  </div>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
                    {t(
                      'כך נראה כתב היד שלכם, בזמן אמת, בהתאם לדוגמאות שלמדנו.',
                      'See how your handwriting renders in real time based on the samples learned so far.',
                    )}
                  </p>
                </div>

                {/* 4 Mixed-Language Category Readiness Indicators */}
                <div className="space-y-2">
                  {categoriesMeta.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/85 dark:bg-[#152721] border border-[#E5DEC9] dark:border-[#243D33] text-xs"
                    >
                      <span className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{cat.label}</span>
                      {cat.ready ? (
                        <span className="w-5 h-5 rounded-full bg-[#65A30D] text-white flex items-center justify-center">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectCategory(cat.id);
                            setStage('samples');
                          }}
                          className="flex items-center gap-1.5 cursor-pointer group"
                        >
                          <span className="px-2.5 py-0.5 rounded-full bg-[#FDF0D5] dark:bg-amber-950/60 border border-[#F59E0B] dark:border-amber-700/70 text-[10px] font-bold text-[#92400E] dark:text-amber-300 group-hover:bg-[#FDE68A] dark:group-hover:bg-amber-900/60">
                            {t('דורש עוד דוגמה', 'Needs sample')}
                          </span>
                          <span className="w-4 h-4 rounded-full border-2 border-[#F59E0B]" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Live Personal Writing Preview */}
                <div className="space-y-2 pt-2 border-t border-[#E6E0D2] dark:border-[#233B32]">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    <PenLine className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                    <span>{t('תצוגת כתיבה אישית', 'Personal Writing Preview')}</span>
                  </div>
                  <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                    {t('הקלידו טקסט וראו אותו בכתב היד שלכם:', 'Type text below to preview it in your handwriting:')}
                  </p>
                  <input
                    type="text"
                    value={profile.previewText}
                    onChange={(e) => onUpdateProfile({ previewText: e.target.value })}
                    className="w-full rounded-xl bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] px-3 py-2 text-xs text-[#112A20] dark:text-[#EAF3EE] focus:outline-none focus:border-[#84CC16]"
                  />
                  <div className="bg-lined-paper-tight rounded-xl border border-[#E5DEC9] p-3 min-h-[72px] flex items-center">
                    <PersonalInkText
                      text={profile.previewText || t('היום אני לומד משהו חדש.', 'Today I am learning something new.')}
                      dna={dnaStore}
                      inkColor="#1E3A8A"
                      sizePx={previewSizePx}
                    />
                  </div>
                </div>

                {/* Fine Style Sliders */}
                <div className="space-y-3 pt-2 border-t border-[#E6E0D2] dark:border-[#233B32]">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6]" />
                    <span>{t('כיוונון הכתב', 'Style Tuning')}</span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#4B5E55] dark:text-[#B4C8BE]">{t('ריווח בין אותיות', 'Letter Spacing')}</span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={6.0}
                      step={0.2}
                      value={dnaStore.spacingMetrics.letterSpacing}
                      onChange={(e) =>
                        onUpdateDNA(
                          updateStyleAndSpacingTuning(dnaStore, {
                            letterSpacing: Number(e.target.value),
                          }),
                        )
                      }
                      className="ketav-slider w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#4B5E55] dark:text-[#B4C8BE]">{t('גיוון טבעי', 'Natural Variation')}</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.4}
                      step={0.05}
                      value={dnaStore.styleDNA.baselineJitter}
                      onChange={(e) =>
                        onUpdateDNA(
                          updateStyleAndSpacingTuning(dnaStore, {
                            baselineJitter: Number(e.target.value),
                          }),
                        )
                      }
                      className="ketav-slider w-full"
                    />
                  </div>
                </div>

                {/* Approval & Add Samples Actions */}
                <div className="space-y-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setStage('review')}
                    className="w-full py-3 px-4 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    <SparkIcon className="w-4 h-4" color="#A3E635" />
                    <span>{t('אשר את כתב היד שלי', 'Approve My Handwriting')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStage('samples')}
                    className="w-full py-2.5 px-4 rounded-xl bg-white dark:bg-[#152721] hover:bg-[#FAF7F0] dark:hover:bg-[#1C332B] border border-[#DFD8CA] dark:border-[#243D33] text-[#093626] dark:text-[#EAF3EE] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>{t('+ הוסף דוגמאות', '+ Add Samples')}</span>
                  </button>

                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#586A61] dark:text-[#9AB1A6] pt-1">
                    <Lock className="w-3 h-3" />
                    <span>{t('הפרופיל האישי שלך בשליטתך', 'Your personal handwriting profile stays under your control')}</span>
                  </p>
                </div>
              </aside>
            ) : (
              /* ---------- PAGE 2 INSPECTOR: Learning Your Handwriting ---------- */
              <aside className="lg:col-span-4 bg-[#F7F4EC] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-extrabold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('לומדים את כתב היד שלך', 'Learning Your Handwriting')}</h3>
                    <SparkIcon className="w-4 h-4" color="#84CC16" />
                  </div>
                  <p className="text-xs text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
                    {t(
                      'אני מנתח את הכתיבה שלך בזמן אמת ומזהה את המאפיינים הייחודיים שלה.',
                      'Analyzing your strokes in real time to capture your unique letterforms and style.',
                    )}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F2E4C9] dark:bg-amber-950/60 border border-[#E5C992] dark:border-amber-700/60 text-xs font-bold text-[#784A08] dark:text-amber-300">
                    <Zap className="w-3.5 h-3.5 fill-current" />
                    <span>{penDetected ? t('העט מחובר', 'Stylus Connected') : t('העט מוכן לכתיבה', 'Pen Ready')}</span>
                  </div>

                  <button
                    type="button"
                    onClick={handleCheckInkOcr}
                    disabled={isRecognizingOcr}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] hover:border-[#84CC16] text-[11px] font-bold text-[#093626] dark:text-[#A3E635] cursor-pointer"
                  >
                    {isRecognizingOcr ? t('מזהה...', 'Detecting...') : t('זהה עם AI', 'Detect with AI')}
                  </button>
                </div>

                {/* Live Editable Recognition Box */}
                <div className="bg-white/90 dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] rounded-xl p-3 space-y-2">
                  <span className="text-xs font-bold text-[#364A40] dark:text-[#C4D6CD] block">{t('הטקסט המזוהה:', 'Recognized Text:')}</span>
                  <input
                    type="text"
                    value={recognizedText}
                    onChange={(e) => {
                      setRecognizedText(e.target.value);
                      setOcrConfirmed(false);
                    }}
                    className="w-full rounded-lg bg-[#FAF7F0] dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] px-3 py-2 text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3] focus:outline-none focus:border-[#84CC16]"
                  />
                  <button
                    type="button"
                    onClick={() => setOcrConfirmed(true)}
                    className={`w-full py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      ocrConfirmed
                        ? 'bg-[#65A30D] text-white'
                        : 'bg-[#D9E9CF] dark:bg-[#193529] hover:bg-[#CBE1B8] dark:hover:bg-[#234939] text-[#093626] dark:text-[#A3E635]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{ocrConfirmed ? t('אושר לשמירה ✓', 'Confirmed ✓') : t('נראה טוב', 'Looks Good')}</span>
                  </button>
                </div>

                {/* Category Progress Bars */}
                <div className="space-y-2 pt-1 border-t border-[#E6E0D2] dark:border-[#233B32]">
                  <span className="text-xs font-bold text-[#364A40] dark:text-[#C4D6CD] block">{t('התקדמות לפי קטגוריות:', 'Progress by Script:')}</span>
                  <div className="space-y-2">
                    {categoriesMeta.map((cat) => (
                      <div
                        key={cat.id}
                        title={`${cat.label}: ${cat.learned} ${t('מתוך', 'of')} ${cat.total}`}
                        className="flex items-center gap-3 text-xs"
                      >
                        <span className="w-16 font-semibold text-[#364A40] dark:text-[#C4D6CD] shrink-0">{cat.label}</span>
                        <div className="flex-1 h-2 bg-[#E3DDD0] dark:bg-[#1C332B] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#84CC16] rounded-full transition-all duration-300"
                            style={{ width: `${Math.max(cat.learned > 0 ? 14 : 6, cat.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent Learned Samples Grid (4 square cream tiles in 1 row) */}
                <div className="space-y-2 pt-1 border-t border-[#E6E0D2] dark:border-[#233B32]">
                  <span className="text-xs font-bold text-[#364A40] dark:text-[#C4D6CD] block">{t('דוגמאות מהכתב שלך עד כה:', 'Recent samples from your writing:')}</span>
                  <div className="grid grid-cols-4 gap-2">
                    {recentLearnedTiles.map((tile) => (
                      <div
                        key={tile.char}
                        title={`${tile.char}: ${tile.isUserLearned ? `${tile.score}% ${t('שליטה', 'mastery')}` : t('תבנית התחלתית', 'Starter template')}`}
                        className={`h-14 rounded-xl border flex items-center justify-center ${
                          tile.isUserLearned
                            ? 'bg-[#FBF8F1] border-[#9DCB71]'
                            : 'bg-white/75 dark:bg-[#FBF8F1]/90 border-[#DFD8CA] dark:border-[#2A453B]'
                        }`}
                      >
                        {tile.variants?.[0] ? (
                          renderVariantSvgPreview(tile.variants[0], '#1E3A8A', 28)
                        ) : (
                          <span className="text-lg font-hand-he text-[#1E3A8A]">{tile.char}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Gentle Natural Writing Tip + Consent Footer */}
                <div className="space-y-2 pt-1">
                  <div className="rounded-xl bg-[#EFECE3] dark:bg-[#152721] border border-[#E2DDD0] dark:border-[#243D33] p-3 flex items-start gap-2 text-[11px] text-[#4B5E55] dark:text-[#C4D6CD] leading-relaxed">
                    <Info className="w-4 h-4 text-[#093626] dark:text-[#A3E635] shrink-0 mt-0.5" />
                    <span>{t('כדאי לכתוב בצורה טבעית, אין צורך לדייק כמו בדפוס.', 'Write naturally — no need for print-like neatness.')}</span>
                  </div>
                  <div className="rounded-xl bg-white/70 dark:bg-[#0D1A15] border border-[#E5DEC9] dark:border-[#243D33] p-3 flex items-start gap-2 text-[11px] text-[#586A61] dark:text-[#9AB1A6] leading-relaxed">
                    <Lock className="w-3.5 h-3.5 text-[#586A61] dark:text-[#9AB1A6] shrink-0 mt-0.5" />
                    <span>{t('הדוגמאות ישמשו לבניית הפרופיל האישי של כתב היד שלך.', 'Your samples are used strictly to build your personal handwriting model.')}</span>
                  </div>
                </div>
              </aside>
            )}
          </div>
        )}
      </div>

      {/* ==================== BACKUP, VAULT & PROFILE MODAL ==================== */}
      {showVaultModal && (
        <div className="fixed inset-0 z-50 bg-[#093626]/45 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FBF8F1] dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6E0D2] dark:border-[#233B32] pb-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#093626] dark:text-[#A3E635]" />
                <h3 className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{t('כספת DNA, ייבוא וייצוא פרופיל', 'DNA Vault, Import & Export Profile')}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowVaultModal(false)}
                aria-label={t('סגור', 'Close')}
                className="p-1.5 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  const next = saveSnapshotToVault(
                    dnaStore,
                    t(`שמירה (${dnaStore.overallKnowledge}%)`, `Snapshot (${dnaStore.overallKnowledge}%)`),
                  );
                  onUpdateDNA(next);
                  setStatusNote(t(`נשמר גיבוי DNA (${next.dnaVault.length}/8).`, `Saved DNA backup (${next.dnaVault.length}/8).`));
                }}
                className="px-3 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] font-bold cursor-pointer"
              >
                {t('שמור גיבוי עכשיו', 'Save Backup Now')}
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] text-[#093626] dark:text-[#EAF3EE] font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('ייצא JSON', 'Export JSON')}</span>
              </button>

              <button
                type="button"
                onClick={() => jsonImportRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#243D33] text-[#093626] dark:text-[#EAF3EE] font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('ייבא JSON', 'Import JSON')}</span>
              </button>
              <input
                ref={jsonImportRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {dnaStore.dnaVault.length === 0 ? (
                <p className="text-xs text-[#586A61] dark:text-[#9AB1A6] py-3 text-center">
                  {t(
                    'טרם נשמרו גרסאות בכספת. לחצו "שמור גיבוי עכשיו" או אשרו את כתב היד.',
                    'No versions saved in the vault yet. Click "Save Backup Now" or approve your handwriting.',
                  )}
                </p>
              ) : (
                dnaStore.dnaVault.map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-2 bg-white dark:bg-[#152721] rounded-xl border border-[#E5DEC9] dark:border-[#243D33] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">{snap.reason}</div>
                      <div className="text-[11px] text-[#586A61] dark:text-[#9AB1A6] font-mono-num">
                        {new Date(snap.createdAt).toLocaleString(lang === 'en' ? 'en-US' : 'he-IL')} · {snap.learnedCount}{' '}
                        {t('תווים', 'chars')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateDNA(restoreSnapshotFromVault(dnaStore, snap.id));
                        setShowVaultModal(false);
                        setStatusNote(t(`שוחזרה גרסת DNA: ${snap.reason}`, `Restored DNA snapshot: ${snap.reason}`));
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#E9F2DD] dark:bg-[#193529] hover:bg-[#D9E9CF] dark:hover:bg-[#234939] text-[#093626] dark:text-[#A3E635] font-bold cursor-pointer"
                    >
                      {t('שחזר', 'Restore')}
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-[#E6E0D2] dark:border-[#233B32] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const demo = createDemoDNAStore();
                  onUpdateDNA(demo);
                  onUpdateProfile({
                    isReady: true,
                    completedSamples: demo.learnedCount,
                    totalSamples: demo.totalTrackedCount,
                    lastSavedText: t('נטען פרופיל הדגמה', 'Loaded demo profile'),
                  });
                  setShowVaultModal(false);
                  setStatusNote(t('נטען פרופיל הדגמה פעיל.', 'Active demo profile loaded.'));
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E9F2DD] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635] text-xs font-bold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('טען פרופיל הדגמה', 'Load Demo Profile')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetHandwriting();
                  lineCanvasRef.current?.clear();
                  setUploadedImageUrl(null);
                  setDetectedRegions([]);
                  setApprovedBanner(false);
                  setShowVaultModal(false);
                  setStatusNote(t('פרופיל כתב היד אופס בהצלחה.', 'Handwriting profile reset successfully.'));
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FEF2F2] dark:bg-red-950/50 text-[#991B1B] dark:text-red-300 border border-[#FECACA] dark:border-red-800/70 text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('איפוס נקי של הנתונים', 'Clean Data Reset')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== SCAN CLUSTER REVIEW MODAL ==================== */}
      {showClusterModal && pendingScanReview && (
        <div className="fixed inset-0 z-50 bg-[#093626]/45 dark:bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FBF8F1] dark:bg-[#11201B] border border-[#DDD6C7] dark:border-[#243D33] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5DEC9] dark:border-[#233B32] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-[#0B2A1E] dark:text-[#F0F7F3]">
                  {t(`בדיקת אשכולות מתקדמת (${pendingScanReview.fileName})`, `Advanced Cluster Review (${pendingScanReview.fileName})`)}
                </h3>
                <p className="text-[11px] text-[#586A61] dark:text-[#9AB1A6]">
                  {t(
                    'תקנו תווים או אשרו אילו אשכולות ייכנסו לפרופיל ה-DNA',
                    'Correct characters or approve which extracted clusters enter your DNA profile',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowClusterModal(false)}
                aria-label={t('סגור', 'Close')}
                className="p-1.5 rounded-lg text-[#586A61] dark:text-[#9AB1A6] hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-3">
              {pendingScanReview.items.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border p-2.5 flex flex-col items-center gap-2 ${
                    item.approved
                      ? 'bg-white dark:bg-[#152721] border-[#84CC16]'
                      : 'bg-[#F4F1EA] dark:bg-[#0D1A15] border-[#DFD8CA] dark:border-[#243D33] opacity-65'
                  }`}
                >
                  <div className="w-14 h-14 rounded-lg bg-[#FBF8F1] border border-[#E5DEC9] flex items-center justify-center">
                    {item.previewVariant ? (
                      renderVariantSvgPreview(item.previewVariant, '#0D2B20', 40)
                    ) : (
                      <span className="text-xl font-hand-he text-[#586A61]">{item.char}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 w-full">
                    <input
                      type="text"
                      maxLength={2}
                      value={item.char}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPendingScanReview((prev) =>
                          prev
                            ? {
                                ...prev,
                                items: prev.items.map((it) =>
                                  it.id === item.id ? { ...it, char: val } : it,
                                ),
                              }
                            : null,
                        );
                      }}
                      className="w-10 text-center rounded-md bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] py-0.5 text-sm font-bold text-[#0B2A1E] dark:text-[#F0F7F3]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPendingScanReview((prev) =>
                          prev
                            ? {
                                ...prev,
                                items: prev.items.map((it) =>
                                  it.id === item.id ? { ...it, approved: !it.approved } : it,
                                ),
                              }
                            : null,
                        )
                      }
                      className={`flex-1 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        item.approved
                          ? 'bg-[#D9E9CF] dark:bg-[#193529] text-[#093626] dark:text-[#A3E635]'
                          : 'bg-[#EAE4D8] dark:bg-[#1A2E27] text-[#586A61] dark:text-[#9AB1A6]'
                      }`}
                    >
                      {item.approved ? t('מאושר', 'Approved') : t('דחה', 'Reject')}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3.5 border-t border-[#E5DEC9] dark:border-[#233B32] flex flex-wrap items-center justify-between gap-3 bg-[#F7F4EC] dark:bg-[#152721]">
              <label className="flex items-center gap-2 text-xs text-[#364A40] dark:text-[#C4D6CD] cursor-pointer">
                <input
                  type="checkbox"
                  checked={protectExistingOnScan}
                  onChange={(e) => setProtectExistingOnScan(e.target.checked)}
                  className="accent-[#093626] dark:accent-[#A3E635]"
                />
                <span>{t('הגן על אותיות שכבר נלמדו בעט ישיר', 'Protect characters already learned via direct pen')}</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowClusterModal(false)}
                  className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] text-xs font-bold text-[#364A40] dark:text-[#C4D6CD] cursor-pointer"
                >
                  {t('סגור', 'Close')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmScanReview}
                  className="px-4 py-2 rounded-xl bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] text-xs font-bold cursor-pointer"
                >
                  {t('אשר ועדכן DNA', 'Approve & Update DNA')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
