import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase';
import {
  deleteCourseFromCloud,
  ensureUserWorkspaceDoc,
  refreshCurrentAuthUser,
  signOutCloud,
  subscribeCloudWorkspace,
  subscribeEncryptedVault,
  syncCourseToCloud,
  syncDnaToCloud,
  syncEncryptedVaultToCloud,
} from './engine/cloudSync';
import {
  COURSE_SPINE_COLORS,
  DEFAULT_TOPIC_PAGE_COUNT,
  EMPTY_DOCUMENT,
  createBlankNotebookPage,
  createMultiPageNotebookPages,
  createStarterWorkspaceCourses,
  getInitialCourses,
  getInitialHandwritingProfile,
  localizeBuiltInCourses,
  localizeHandwritingProfile,
  localizeSampleDocument,
  normalizeCourseHierarchy,
  updateActiveTopicPagesInCourse,
} from './data/initialData';
import { getTodayLocaleLabel } from './engine/dateUtils';
import { getCurrentLanguage } from './i18n/LanguageContext';
import {
  createDefaultCaptureGeometry,
  createDemoDNAStore,
  harvestPassiveBiomechanics,
  learn2DCompositeFormulaSample,
  learnWordOrLineSample,
  loadDNAStore,
  loadDNAStoreFromIdb,
  migrateGlyphVariantsToUnifiedXHeight,
  resetDNAStore,
  saveDNAStore,
  shouldPreferIncomingDNAStore,
  type HandwritingDNAStore,
  type RawStroke,
} from './engine/handwritingDNA';
import { has2DMathStructure } from './engine/mathAST';
import { idbGet, idbSet } from './engine/indexedDbStorage';
import {
  loadStudyMastery,
  recordFlashcardConfidence,
  recordPracticeAttempt,
  saveStudyMastery,
  type StudyMasteryStore,
} from './engine/studyMastery';
import {
  dismissProactiveInsight,
  loadProactiveStore,
  removeCourseExamDate,
  restoreHiddenProactiveInsights,
  saveProactiveStore,
  setProactiveEnabled,
  setQuietNotebookWhispers,
  snoozeProactiveInsight,
  toggleExamPlanTaskCompleted,
  upsertCourseExamDate,
  type ProactiveInsight,
  type ProactiveStore,
} from './engine/proactiveIntelligence';
import {
  loadLocalAiConfig,
  probeLocalAiEnvironment,
  saveLocalAiConfig,
  type LocalAiConfig,
} from './engine/localAiEngine';
import {
  encryptVaultPayload,
  loadAgentLearningProfile,
  loadLocalVaultEnvelope,
  saveAgentLearningProfile,
  saveLocalVaultEnvelope,
  type AgentLearningProfile,
  type EncryptedVaultEnvelope,
  type PrivateAgentVaultSecretPayload,
} from './engine/privacyVault';
import {
  createInitialPersonalMemory,
  loadPersonalMemory,
  savePersonalMemory,
} from './engine/personalAiMemory';
import {
  buildWorkspaceBackupPayload,
  mergeImportedCourses,
  parseAndValidateBackupPayload,
  requestPersistentStorageAndEstimate,
} from './engine/workspaceBackup';
import {
  diffLearnedCharacters,
  pruneLearnedFromMissingQueue,
} from './engine/handwritingGapAnalyzer';
import type {
  ConvertedDocContent,
  CourseCoverType,
  CourseMaterial,
  CourseNotebook,
  HandwritingProfile,
  NotebookPage,
  NotebookPageObject,
  PaperSettings,
  ScreenId,
  SubNotebookCoverKind,
  TopicTag,
} from './types';
import {
  clearDirtyCourse,
  enqueueDirtyCourse,
  getDirtyCourseIds,
  mergeCoursePreferNewer,
} from './engine/offlineSyncQueue';
import {
  deleteCourseMaterialFile,
  renderMaterialPdfRange,
} from './engine/courseMaterialStorage';
import { buildSubNotebooksFromSyllabus, parseSyllabusText } from './engine/syllabusParser';
import { DEFAULT_PAPER_SETTINGS } from './engine/paperStyles';
import { Sidebar } from './components/Sidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ConfirmModal } from './components/ConfirmModal';
import { GlobalInkQuickDock } from './components/GlobalInkQuickDock';
import { PersonalModelPickerModal } from './components/PersonalModelPickerModal';
import {
  loadUserAiConfig,
  subscribeUserAiConfig,
  type UserAiProviderConfig,
} from './engine/userAiProviders';
import type { InkAppActionChip } from './engine/inkAppActions';
import { downloadCalibrationTemplateSheet } from './engine/calibrationSheetEngine';
import type { LegalGuideTab } from './components/LegalAndGuideModal';
import type { ExamModeTab } from './components/ExamModeModal';
import { OfflineIndicator } from './components/PWAComponents';
import { useLanguage } from './i18n/LanguageContext';
import { LandingScreen } from './screens/LandingScreen';
import type { SaveConvertedDocOptions } from './screens/DocumentConversionScreen';

const BoardScannerModal = lazy(() =>
  import('./components/BoardScannerModal').then((m) => ({ default: m.BoardScannerModal })),
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal })),
);
const LegalAndGuideModal = lazy(() =>
  import('./components/LegalAndGuideModal').then((m) => ({ default: m.LegalAndGuideModal })),
);
const PrivateAiModal = lazy(() =>
  import('./components/PrivateAiModal').then((m) => ({ default: m.PrivateAiModal })),
);
const QuickGuideModal = lazy(() =>
  import('./components/QuickGuideModal').then((m) => ({ default: m.QuickGuideModal })),
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);
const ExamModeModal = lazy(() =>
  import('./components/ExamModeModal').then((m) => ({ default: m.ExamModeModal })),
);

const HandwritingSetupScreen = lazy(() =>
  import('./screens/HandwritingSetupScreen').then((m) => ({ default: m.HandwritingSetupScreen })),
);
const HomeScreen = lazy(() =>
  import('./screens/HomeScreen').then((m) => ({ default: m.HomeScreen })),
);
const CoursesLibraryScreen = lazy(() =>
  import('./screens/CoursesLibraryScreen').then((m) => ({ default: m.CoursesLibraryScreen })),
);
const CourseDetailScreen = lazy(() =>
  import('./screens/CourseDetailScreen').then((m) => ({ default: m.CourseDetailScreen })),
);
const DocumentConversionScreen = lazy(() =>
  import('./screens/DocumentConversionScreen').then((m) => ({ default: m.DocumentConversionScreen })),
);
const NotebookScreen = lazy(() =>
  import('./screens/NotebookScreen').then((m) => ({ default: m.NotebookScreen })),
);
const PracticeScreen = lazy(() =>
  import('./screens/PracticeScreen').then((m) => ({ default: m.PracticeScreen })),
);

const VALID_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>([
  'landing',
  'handwriting',
  'home',
  'courses',
  'course-detail',
  'convert',
  'notebook',
  'practice',
]);

function readHashRoute(): { screen: ScreenId; courseId?: string } {
  if (typeof window === 'undefined') return { screen: 'landing' };
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { screen: 'landing' };
  const [rawScreen, rawCourseId] = raw.split('/');
  const screen = VALID_SCREENS.has(rawScreen as ScreenId)
    ? (rawScreen as ScreenId)
    : 'landing';
  const courseId = rawCourseId ? decodeURIComponent(rawCourseId) : undefined;
  return { screen, courseId };
}

function readScreenFromHash(): ScreenId {
  return readHashRoute().screen;
}

const WORKSPACE_STORAGE_KEY = 'ketavli_workspace_v3';
const PROB_MIGRATION_KEY = 'ketavli_prob_seeded_v1';
const LAST_OWNER_UID_KEY = 'ketavli_last_owner_uid_v1';
const APP_ONBOARDED_KEY = 'ketavli_app_onboarded_v1';

function isStandalonePwaApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) return true;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export interface PracticeSeed {
  courseId: string;
  pageNotes: string;
  topic: string;
  targetWeakConcept?: string;
}

interface PersistedWorkspace {
  userName: string;
  courses: CourseNotebook[];
  activeCourseId: string;
  profile: HandwritingProfile;
  documentContent: ConvertedDocContent;
  solvedQuestionIds: string[];
  savedAt?: number;
}

function normalizeLoadedCourses(rawCourses: CourseNotebook[], seedMissingProb = false): CourseNotebook[] {
  const activeLang = getCurrentLanguage();
  const normalized = localizeBuiltInCourses(
    rawCourses.map((c) => normalizeCourseHierarchy(c)),
    activeLang,
  ).map((c) => normalizeCourseHierarchy(c));
  if (seedMissingProb && !normalized.some((c) => c.id === 'prob')) {
    const probCourse = getInitialCourses(activeLang).find((c) => c.id === 'prob');
    if (probCourse) {
      normalized.push(normalizeCourseHierarchy(probCourse));
    }
  }
  return normalized;
}

function loadWorkspace(): PersistedWorkspace {
  const activeLang = getCurrentLanguage();
  const initialProfile = getInitialHandwritingProfile(activeLang);
  const starterFallback: PersistedWorkspace = {
    userName: '',
    courses: createStarterWorkspaceCourses(activeLang),
    activeCourseId: 'starter-nb',
    profile: initialProfile,
    documentContent: EMPTY_DOCUMENT,
    solvedQuestionIds: [],
    savedAt: 0,
  };
  if (typeof window === 'undefined') return starterFallback;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(PROB_MIGRATION_KEY, '1');
      return starterFallback;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    const alreadyMigratedProb = Boolean(window.localStorage.getItem(PROB_MIGRATION_KEY));
    if (!alreadyMigratedProb) {
      window.localStorage.setItem(PROB_MIGRATION_KEY, '1');
    }
    const parsedCourses =
      Array.isArray(parsed.courses) && parsed.courses.length > 0 ? parsed.courses : null;
    const shouldSeedLegacyProb =
      Boolean(parsedCourses) &&
      !alreadyMigratedProb &&
      parsedCourses!.some((c) => c.id === 'opto' || c.id === 'ml');

    return {
      userName: typeof parsed.userName === 'string' ? parsed.userName : '',
      courses: parsedCourses
        ? normalizeLoadedCourses(parsedCourses, shouldSeedLegacyProb)
        : starterFallback.courses,
      activeCourseId: parsed.activeCourseId || (parsedCourses?.[0]?.id ?? 'starter-nb'),
      profile: parsed.profile
        ? localizeHandwritingProfile({ ...initialProfile, ...parsed.profile }, activeLang)
        : initialProfile,
      documentContent: parsed.documentContent
        ? localizeSampleDocument(parsed.documentContent, activeLang)
        : EMPTY_DOCUMENT,
      solvedQuestionIds: Array.isArray(parsed.solvedQuestionIds) ? parsed.solvedQuestionIds : [],
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
    };
  } catch {
    return starterFallback;
  }
}

export default function App() {
  const { dir, lang, t } = useLanguage();
  const [initialState] = useState<PersistedWorkspace>(() => loadWorkspace());
  const [activeScreen, setActiveScreen] = useState<ScreenId>(() => {
    if (typeof window !== 'undefined' && !window.location.hash) {
      let alreadyOnboarded = false;
      try {
        alreadyOnboarded = window.localStorage.getItem(APP_ONBOARDED_KEY) === '1';
      } catch {
        alreadyOnboarded = false;
      }
      const hasReturningWorkspace = Boolean(
        alreadyOnboarded ||
          (initialState.savedAt &&
            (initialState.userName.trim() ||
              initialState.courses.length > 1 ||
              (initialState.courses[0]?.noteCount ?? 0) > 0)),
      );
      if (hasReturningWorkspace) return 'home';
    }
    return readScreenFromHash();
  });

  useEffect(() => {
    if (activeScreen !== 'landing' && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(APP_ONBOARDED_KEY, '1');
      } catch {
        // ignore storage quota errors
      }
    }
  }, [activeScreen]);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>(initialState.userName);
  const [courses, setCourses] = useState<CourseNotebook[]>(initialState.courses);
  const [activeCourseId, setActiveCourseId] = useState<string>(() => {
    const hashCourseId = readHashRoute().courseId;
    if (hashCourseId && initialState.courses.some((c) => c.id === hashCourseId)) {
      return hashCourseId;
    }
    return initialState.activeCourseId;
  });
  const [profile, setProfile] = useState<HandwritingProfile>(initialState.profile);
  const [dnaStore, setDnaStore] = useState<HandwritingDNAStore>(() => loadDNAStore());
  const [studyMastery, setStudyMastery] = useState<StudyMasteryStore>(() => loadStudyMastery());
  const [proactiveStore, setProactiveStore] = useState<ProactiveStore>(() => loadProactiveStore());
  const [documentContent, setDocumentContent] = useState<ConvertedDocContent>(initialState.documentContent);
  const [solvedQuestionIds, setSolvedQuestionIds] = useState<string[]>(initialState.solvedQuestionIds);
  const [notebookSearch, setNotebookSearch] = useState<string>('');
  const [practiceSeed, setPracticeSeed] = useState<PracticeSeed | null>(null);
  const [initialAiScope, setInitialAiScope] = useState<'page' | 'notebook' | 'materials' | undefined>(
    undefined,
  );
  const [initialAiPrompt, setInitialAiPrompt] = useState<string | null>(null);
  const [vaultModalOpen, setVaultModalOpen] = useState<boolean>(false);
  const [privateAiModalOpen, setPrivateAiModalOpen] = useState<boolean>(false);
  const [localAiConfig, setLocalAiConfig] = useState<LocalAiConfig>(() => loadLocalAiConfig());
  const [activeLocalEngineLabel, setActiveLocalEngineLabel] = useState<string | null>(null);
  const [agentProfile, setAgentProfile] = useState<AgentLearningProfile>(() =>
    loadAgentLearningProfile(),
  );
  const [vaultEnvelope, setVaultEnvelope] = useState<EncryptedVaultEnvelope | null>(() =>
    loadLocalVaultEnvelope(),
  );
  const [vaultPassphrase, setVaultPassphrase] = useState<string | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | null>(null);
  const [legalGuideTab, setLegalGuideTab] = useState<LegalGuideTab | null>(null);
  const [quickGuideOpen, setQuickGuideOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [notebookSidebarOpen, setNotebookSidebarOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('ketavli_sidebar_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('ketavli_sidebar_collapsed_v1', sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, [sidebarCollapsed]);
  const [boardScannerOpen, setBoardScannerOpen] = useState<boolean>(false);
  const [examModeTab, setExamModeTab] = useState<ExamModeTab | null>(null);
  const [userAiConfig, setUserAiConfig] = useState<UserAiProviderConfig>(() => loadUserAiConfig());
  const [modelPickerOpen, setModelPickerOpen] = useState<boolean>(false);
  const [quickInkOpen, setQuickInkOpen] = useState<boolean>(false);
  const [quickInkSeedPrompt, setQuickInkSeedPrompt] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    return subscribeUserAiConfig(setUserAiConfig);
  }, []);

  useEffect(() => {
    if (
      activeScreen === 'notebook' ||
      activeScreen === 'landing' ||
      boardScannerOpen ||
      examModeTab !== null ||
      modelPickerOpen ||
      privateAiModalOpen
    ) {
      setQuickInkOpen(false);
    }
  }, [
    activeScreen,
    boardScannerOpen,
    examModeTab,
    modelPickerOpen,
    privateAiModalOpen,
  ]);

  const prevLangRef = useRef(lang);
  useEffect(() => {
    prevLangRef.current = lang;
    setCourses((prev) =>
      localizeBuiltInCourses(prev, lang).map((c) => normalizeCourseHierarchy(c)),
    );
    setDocumentContent((prev) => localizeSampleDocument(prev, lang));
    setProfile((prev) => localizeHandwritingProfile(prev, lang));
  }, [lang]);

  useEffect(() => {
    saveProactiveStore(proactiveStore);
  }, [proactiveStore]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (e.altKey && e.code === 'KeyI' && activeScreen !== 'notebook' && activeScreen !== 'landing') {
        e.preventDefault();
        setQuickInkOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [activeScreen]);
  const [initialSplitMaterialId, setInitialSplitMaterialId] = useState<string | null>(null);
  const [courseDetailInitialTab, setCourseDetailInitialTab] = useState<'notebooks' | 'topics' | 'materials' | 'practice' | undefined>(undefined);
  const [authVersion, setAuthVersion] = useState<number>(0);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [cloudSyncState, setCloudSyncState] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');

  const applyingCloudRef = useRef<boolean>(false);
  const pendingLocalCourseSyncRef = useRef<boolean>(false);
  const rootWorkspaceReadyRef = useRef<boolean>(false);
  const initialHashNormalizedRef = useRef<boolean>(false);
  const localSavedAtRef = useRef<number>(initialState.savedAt || 0);
  const dnaVaultRef = useRef(dnaStore.dnaVault);
  dnaVaultRef.current = dnaStore.dnaVault;

  const latestLocalRef = useRef({
    userName,
    activeCourseId,
    profile,
    documentContent,
    solvedQuestionIds,
    courses,
    dnaStore,
  });
  latestLocalRef.current = {
    userName,
    activeCourseId,
    profile,
    documentContent,
    solvedQuestionIds,
    courses,
    dnaStore,
  };

  // Sync activeScreen and course deep-link with URL hash so browser Back/Forward and Refresh preserve the current view
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isCourseScoped =
      activeScreen === 'course-detail' ||
      activeScreen === 'notebook' ||
      activeScreen === 'practice';
    const targetHash =
      isCourseScoped && activeCourseId
        ? `#${activeScreen}/${encodeURIComponent(activeCourseId)}`
        : `#${activeScreen}`;
    if (!initialHashNormalizedRef.current) {
      initialHashNormalizedRef.current = true;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
      return;
    }
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
    setNotebookSidebarOpen(false);
  }, [activeScreen, activeCourseId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashOrPop = () => {
      const { screen, courseId } = readHashRoute();
      setActiveScreen((prev) => (prev === screen ? prev : screen));
      if (courseId && latestLocalRef.current.courses.some((c) => c.id === courseId)) {
        setActiveCourseId((prev) => (prev === courseId ? prev : courseId));
      }
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, []);

  // PWA file_handlers launchQueue consumer (opens .txt/.md/.pdf files directly in Conversion Studio)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as Window & {
      launchQueue?: {
        setConsumer?: (
          cb: (launchParams: {
            files?: Array<{ getFile: () => Promise<File> }>;
          }) => void | Promise<void>,
        ) => void;
      };
    };
    if (!win.launchQueue?.setConsumer) return;
    win.launchQueue.setConsumer(async (launchParams) => {
      const handle = launchParams.files?.[0];
      if (!handle) return;
      try {
        const file = await handle.getFile();
        if (/\.(txt|md)$/i.test(file.name)) {
          const text = (await file.text()).trim();
          const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
          setDocumentContent({
            fileName: file.name,
            title: file.name.replace(/\.(txt|md)$/i, ''),
            introParagraph: paragraphs[0] || text.slice(0, 600),
            equation: '',
            detailParagraph: paragraphs.slice(1).join('\n\n').slice(0, 5000),
            hasRefractionDiagram: false,
            diagramCaption: '',
            isBlank: false,
          });
        }
        setActiveScreen('convert');
      } catch {
        // Ignore launch file read error
      }
    });
  }, []);

  // PWA Web Share Target consumer (handles text/links shared from Android/iOS into Ketav-Li)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const sharedTitle = (params.get('title') || '').trim();
      const sharedText = (params.get('text') || '').trim();
      const sharedUrl = (params.get('url') || '').trim();
      if (!sharedTitle && !sharedText && !sharedUrl) return;
      const combined = [sharedText, sharedUrl].filter(Boolean).join('\n\n');
      setDocumentContent({
        fileName: `${sharedTitle || 'shared-note'}.txt`,
        title: sharedTitle || t('חומר ששותף למחברת', 'Shared Study Note'),
        introParagraph: combined.slice(0, 600),
        equation: '',
        detailParagraph: combined.length > 600 ? combined.slice(600, 5000) : '',
        hasRefractionDiagram: false,
        diagramCaption: '',
        isBlank: false,
      });
      setActiveScreen('convert');
      const cleanUrl = `${window.location.pathname}#convert`;
      window.history.replaceState(null, '', cleanUrl);
    } catch {
      // Ignore malformed share URL
    }
  }, []);

  // Hydrate larger snapshots from IndexedDB on mount based on savedAt timestamp (or fallback when localStorage quota failed)
  const idbHydratedRef = useRef<boolean>(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [idbWorkspace, idbDna] = await Promise.all([
          idbGet<PersistedWorkspace & { savedAt?: number }>(WORKSPACE_STORAGE_KEY),
          loadDNAStoreFromIdb(),
        ]);
        if (cancelled) return;
        if (idbWorkspace && Array.isArray(idbWorkspace.courses) && idbWorkspace.courses.length > 0) {
          const idbSavedAt = typeof idbWorkspace.savedAt === 'number' ? idbWorkspace.savedAt : 0;
          const lsSavedAt = localSavedAtRef.current;
          const isIdbNewer = idbSavedAt > 0 && idbSavedAt >= lsSavedAt;
          const isLegacyFallback =
            idbSavedAt === 0 &&
            lsSavedAt === 0 &&
            idbWorkspace.courses.length > latestLocalRef.current.courses.length;

          if (isIdbNewer || isLegacyFallback) {
            localSavedAtRef.current = idbSavedAt;
            setCourses(
              localizeBuiltInCourses(normalizeLoadedCourses(idbWorkspace.courses, false), lang).map((c) =>
                normalizeCourseHierarchy(c),
              ),
            );
            if (typeof idbWorkspace.userName === 'string' && idbWorkspace.userName) {
              setUserName(idbWorkspace.userName);
            }
            if (idbWorkspace.activeCourseId) setActiveCourseId(idbWorkspace.activeCourseId);
            if (idbWorkspace.profile) {
              setProfile(
                localizeHandwritingProfile(
                  { ...getInitialHandwritingProfile(lang), ...idbWorkspace.profile },
                  lang,
                ),
              );
            }
            if (idbWorkspace.documentContent) {
              setDocumentContent(localizeSampleDocument(idbWorkspace.documentContent, lang));
            }
            if (Array.isArray(idbWorkspace.solvedQuestionIds)) {
              setSolvedQuestionIds(idbWorkspace.solvedQuestionIds);
            }
          }
        }
        if (idbDna && shouldPreferIncomingDNAStore(latestLocalRef.current.dnaStore, idbDna)) {
          setDnaStore(idbDna);
        }
      } finally {
        idbHydratedRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced workspace persistence (350ms) -> IndexedDB primary + lightweight localStorage fast cache
  useEffect(() => {
    const buildPayload = (now: number): PersistedWorkspace & { savedAt: number } => {
      const cur = latestLocalRef.current;
      return {
        userName: cur.userName,
        courses: cur.courses,
        activeCourseId: cur.activeCourseId,
        profile: cur.profile,
        documentContent: cur.documentContent,
        solvedQuestionIds: cur.solvedQuestionIds,
        savedAt: now,
      };
    };

    const persistNow = () => {
      if (!idbHydratedRef.current) return;
      const now = Date.now();
      localSavedAtRef.current = now;
      const fullPayload = buildPayload(now);
      // Strip heavy base64 snapshots & Write-on-PDF backgrounds from localStorage to prevent 5MB quota exhaustion
      // (Full payloads with pdfBackgroundDataUrl & high-res images are persisted intact in IndexedDB below.)
      const stripHeavyPageMedia = (p: NonNullable<CourseNotebook['pages']>[number]) => ({
        ...p,
        pdfBackgroundDataUrl: undefined,
        objects: Array.isArray(p.objects)
          ? p.objects.map((o) =>
              o.imageDataUrl && o.imageDataUrl.length > 120_000
                ? { ...o, imageDataUrl: undefined }
                : o,
            )
          : p.objects,
      });

      const lightweightForLocalStorage = {
        ...fullPayload,
        courses: fullPayload.courses.map((c) => ({
          ...c,
          pages: (c.pages || []).map(stripHeavyPageMedia),
          notebooks: (c.notebooks || []).map((nb) => ({
            ...nb,
            topics: (nb.topics || []).map((tp) => ({
              ...tp,
              pages: (tp.pages || []).map(stripHeavyPageMedia),
            })),
          })),
        })),
        documentContent: fullPayload.documentContent
          ? { ...fullPayload.documentContent, sourceSnapshotBase64: undefined }
          : fullPayload.documentContent,
      };
      let lsOk = false;
      try {
        window.localStorage.setItem(
          WORKSPACE_STORAGE_KEY,
          JSON.stringify(lightweightForLocalStorage),
        );
        lsOk = true;
      } catch {
        lsOk = false;
      }
      void idbSet(WORKSPACE_STORAGE_KEY, fullPayload).then((idbOk) => {
        if (idbOk || lsOk) {
          setStorageWarning(null);
        } else {
          setStorageWarning(
            t(
              'נפח האחסון המקומי בדפדפן התמלא — חלק מהשינויים האחרונים לא נשמרו מקומית. מומלץ לגבות או להתחבר לסנכרון ענן.',
              'Browser local storage is full — some recent changes were not saved locally. We recommend backing up or signing in for cloud sync.',
            ),
          );
        }
      });
    };

    const timer = window.setTimeout(persistNow, 350);
    window.addEventListener('beforeunload', persistNow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeunload', persistNow);
    };
  }, [userName, courses, activeCourseId, profile, documentContent, solvedQuestionIds]);

  useEffect(() => {
    saveLocalAiConfig(localAiConfig);
    let cancelled = false;
    void probeLocalAiEnvironment(localAiConfig).then((res) => {
      if (!cancelled) {
        setActiveLocalEngineLabel(res.activeLocalEngineLabel);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [localAiConfig]);

  useEffect(() => {
    saveAgentLearningProfile(agentProfile);
  }, [agentProfile]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCloudUser(user);
      setIsAuthReady(true);
      if (user?.displayName) {
        setUserName((prev) => prev || user.displayName || '');
      }
      if (!user) {
        rootWorkspaceReadyRef.current = false;
        setVaultPassphrase(null);
        setCloudSyncState('idle');
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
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
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setQuickGuideOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isCloudVerified = Boolean(auth.currentUser?.emailVerified ?? cloudUser?.emailVerified);

  useEffect(() => {
    if (!isAuthReady || !cloudUser || !isCloudVerified) return;
    const uid = cloudUser.uid;
    setCloudSyncState('syncing');

    const lastOwnerUid =
      typeof window !== 'undefined' ? window.localStorage.getItem(LAST_OWNER_UID_KEY) : null;
    const isDifferentAccountFromLocalOwner = Boolean(lastOwnerUid && lastOwnerUid !== uid);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LAST_OWNER_UID_KEY, uid);
      } catch {
        // Ignore storage error
      }
    }

    const unsubCloud = subscribeCloudWorkspace(
      uid,
      {
        onError: () => {
          setCloudSyncState('error');
        },
        onWorkspaceData: async (data) => {
          if (!data.exists) {
            // Prevent uploading another user's local data if a different UID previously owned this browser
            const snap = isDifferentAccountFromLocalOwner
              ? {
                  userName: cloudUser.displayName || '',
                  activeCourseId: 'starter-nb',
                  profile: getInitialHandwritingProfile(lang),
                  documentContent: EMPTY_DOCUMENT,
                  solvedQuestionIds: [],
                  courses: createStarterWorkspaceCourses(lang),
                  dnaStore: resetDNAStore(),
                }
              : latestLocalRef.current;
            try {
              await ensureUserWorkspaceDoc(uid, {
                userName: snap.userName || cloudUser.displayName || '',
                activeCourseId: snap.activeCourseId,
                profile: snap.profile,
                documentContent: snap.documentContent,
                solvedQuestionIds: snap.solvedQuestionIds,
              });
              rootWorkspaceReadyRef.current = true;
              await syncDnaToCloud(uid, snap.dnaStore);
              await Promise.all(snap.courses.map((c) => syncCourseToCloud(uid, c)));
              setCloudSyncState('synced');
            } catch {
              setCloudSyncState('error');
            }
            return;
          }

          rootWorkspaceReadyRef.current = true;
          applyingCloudRef.current = true;
          if (typeof data.userName === 'string') setUserName(data.userName);
          if (typeof data.activeCourseId === 'string') setActiveCourseId(data.activeCourseId);
          if (data.profile) {
            setProfile((prev) =>
              localizeHandwritingProfile({ ...prev, ...data.profile }, prevLangRef.current),
            );
          }
          if (data.documentContent) {
            setDocumentContent(localizeSampleDocument(data.documentContent, prevLangRef.current));
          }
          if (Array.isArray(data.solvedQuestionIds)) setSolvedQuestionIds(data.solvedQuestionIds);
          setCloudSyncState('synced');
          window.setTimeout(() => {
            applyingCloudRef.current = false;
          }, 50);
        },
        onDnaData: async (exists, cloudStore) => {
          if (!exists && rootWorkspaceReadyRef.current) {
            try {
              await syncDnaToCloud(uid, latestLocalRef.current.dnaStore);
            } catch {
              setCloudSyncState('error');
            }
            return;
          }
          if (cloudStore) {
            const localDna = latestLocalRef.current.dnaStore;
            const localKnowledge = localDna.overallKnowledge;
            if (cloudStore.overallKnowledge === 0 && localKnowledge > 0 && rootWorkspaceReadyRef.current) {
              await syncDnaToCloud(uid, localDna).catch(() => {});
              return;
            }
            // Ignore stale cloud echoes that are older than local edits
            if (!shouldPreferIncomingDNAStore(localDna, cloudStore)) {
              return;
            }
            applyingCloudRef.current = true;
            const migratedCloud = migrateGlyphVariantsToUnifiedXHeight(cloudStore);
            saveDNAStore(migratedCloud);
            setDnaStore(migratedCloud);
            window.setTimeout(() => {
              applyingCloudRef.current = false;
            }, 50);
          }
        },
        onCoursesData: async (cloudCourses) => {
          if (pendingLocalCourseSyncRef.current) {
            return;
          }
          if (cloudCourses.length === 0 && rootWorkspaceReadyRef.current) {
            try {
              await Promise.all(
                latestLocalRef.current.courses.map((c) => syncCourseToCloud(uid, c)),
              );
            } catch {
              setCloudSyncState('error');
            }
            return;
          }
          if (cloudCourses.length > 0) {
            applyingCloudRef.current = true;
            const localById = new Map(latestLocalRef.current.courses.map((c) => [c.id, c]));
            const mergedCourses = cloudCourses.map((remoteCourse) => {
              const localCourse = localById.get(remoteCourse.id);
              return localCourse ? mergeCoursePreferNewer(localCourse, remoteCourse) : remoteCourse;
            });
            // Preserve locally-created offline courses that are still queued for upload
            const queuedIds = new Set(getDirtyCourseIds());
            for (const localCourse of latestLocalRef.current.courses) {
              if (
                queuedIds.has(localCourse.id) &&
                !mergedCourses.some((c) => c.id === localCourse.id)
              ) {
                mergedCourses.unshift(localCourse);
              }
            }
            setCourses(normalizeLoadedCourses(mergedCourses));
            window.setTimeout(() => {
              applyingCloudRef.current = false;
            }, 50);
          }
        },
      },
      () => dnaVaultRef.current,
    );

    const unsubVault = subscribeEncryptedVault(
      uid,
      (cloudEnv) => {
        if (!cloudEnv) return;
        setVaultEnvelope(cloudEnv);
        saveLocalVaultEnvelope(cloudEnv);
      },
      () => {
        setCloudSyncState('error');
      },
    );

    return () => {
      unsubCloud();
      unsubVault();
    };
  }, [isAuthReady, cloudUser, isCloudVerified, authVersion]);

  // Debounced Zero-Knowledge E2EE re-encryption & sync while vault is unlocked in session
  useEffect(() => {
    if (!vaultPassphrase) return;
    const timer = window.setTimeout(async () => {
      try {
        const nextEnv = await encryptVaultPayload(vaultPassphrase, {
          schema: 'ketavli-private-agent-v1',
          savedAt: Date.now(),
          agentProfile,
          studyMastery,
          personalMemory: loadPersonalMemory(),
        });
        setVaultEnvelope(nextEnv);
        saveLocalVaultEnvelope(nextEnv);
        if (isAuthReady && cloudUser && isCloudVerified && rootWorkspaceReadyRef.current) {
          await syncEncryptedVaultToCloud(cloudUser.uid, nextEnv);
        }
      } catch {
        // Ignore transient encryption/network error
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [vaultPassphrase, agentProfile, studyMastery, isAuthReady, cloudUser, isCloudVerified]);

  // Mark uncommitted local course edits immediately so mid-debounce cloud snapshots do not revert them
  useEffect(() => {
    if (!isAuthReady || !cloudUser || !isCloudVerified) return;
    if (applyingCloudRef.current || !rootWorkspaceReadyRef.current) return;
    pendingLocalCourseSyncRef.current = true;
  }, [courses, isAuthReady, cloudUser, isCloudVerified]);

  // Debounced sync for workspace + courses + DNA updates when authenticated
  useEffect(() => {
    if (!isAuthReady || !cloudUser || !isCloudVerified) return;
    if (applyingCloudRef.current || !rootWorkspaceReadyRef.current) return;

    const uid = cloudUser.uid;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      courses.forEach((c) => enqueueDirtyCourse(c.id));
      setCloudSyncState('idle');
      return;
    }

    setCloudSyncState('syncing');
    const timer = window.setTimeout(async () => {
      try {
        await ensureUserWorkspaceDoc(uid, {
          userName,
          activeCourseId,
          profile,
          documentContent,
          solvedQuestionIds,
        });
        let dnaSyncFailed = false;
        try {
          await syncDnaToCloud(uid, dnaStore);
        } catch {
          dnaSyncFailed = true;
        }
        await Promise.all(
          courses.map(async (c) => {
            await syncCourseToCloud(uid, c);
            clearDirtyCourse(c.id);
          }),
        );
        pendingLocalCourseSyncRef.current = false;
        setCloudSyncState(dnaSyncFailed ? 'error' : 'synced');
      } catch {
        courses.forEach((c) => enqueueDirtyCourse(c.id));
        setCloudSyncState('error');
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [
    isAuthReady,
    cloudUser,
    isCloudVerified,
    userName,
    activeCourseId,
    profile,
    documentContent,
    solvedQuestionIds,
    dnaStore,
    courses,
  ]);

  // Auto-flush offline delta sync queue as soon as connectivity returns
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleReconnectFlush = () => {
      const dirtyIds = getDirtyCourseIds();
      if (dirtyIds.length === 0) return;
      if (!isAuthReady || !cloudUser || !isCloudVerified || !rootWorkspaceReadyRef.current) return;
      const uid = cloudUser.uid;
      const currentCourses = latestLocalRef.current.courses;
      setCloudSyncState('syncing');
      void Promise.all(
        dirtyIds.map(async (courseId) => {
          const target = currentCourses.find((c) => c.id === courseId);
          if (!target) {
            clearDirtyCourse(courseId);
            return;
          }
          await syncCourseToCloud(uid, target);
          clearDirtyCourse(courseId);
        }),
      )
        .then(() => {
          pendingLocalCourseSyncRef.current = false;
          setCloudSyncState('synced');
        })
        .catch(() => {
          setCloudSyncState('error');
        });
    };
    window.addEventListener('online', handleReconnectFlush);
    return () => window.removeEventListener('online', handleReconnectFlush);
  }, [isAuthReady, cloudUser, isCloudVerified]);

  const handleCloudSignIn = () => {
    setAuthModalMode('login');
  };

  const handleRefreshAuthUser = async () => {
    const refreshed = await refreshCurrentAuthUser();
    setCloudUser(refreshed);
    setAuthVersion((v) => v + 1);
  };

  const handleCloudSignOut = async () => {
    try {
      await signOutCloud();
      const freshCourses = createStarterWorkspaceCourses(lang);
      const freshProfile = getInitialHandwritingProfile(lang);
      const freshDna = resetDNAStore();
      setUserName('');
      setCourses(freshCourses);
      setActiveCourseId('starter-nb');
      setProfile(freshProfile);
      setDnaStore(freshDna);
      setDocumentContent(EMPTY_DOCUMENT);
      setSolvedQuestionIds([]);
      setVaultPassphrase(null);
      setVaultEnvelope(null);
      saveLocalVaultEnvelope(null);
      savePersonalMemory(createInitialPersonalMemory());
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
          window.localStorage.removeItem(LAST_OWNER_UID_KEY);
        } catch {
          // Ignore storage error
        }
      }
      void idbSet(WORKSPACE_STORAGE_KEY, {
        userName: '',
        courses: freshCourses,
        activeCourseId: 'starter-nb',
        profile: freshProfile,
        documentContent: EMPTY_DOCUMENT,
        solvedQuestionIds: [],
        savedAt: Date.now(),
      });
    } catch {
      setCloudSyncState('error');
    }
  };

  const cloudUserSummary = cloudUser
    ? {
        displayName: cloudUser.displayName,
        email: cloudUser.email,
        emailVerified: isCloudVerified,
      }
    : null;

  const privateAiStatusLabel =
    localAiConfig.routingMode === 'local-only'
      ? t('מקומי בלבד (פרטי)', 'Local Only (Private)')
      : activeLocalEngineLabel ||
        (localAiConfig.routingMode === 'cloud-only'
          ? t('מצב ענן', 'Cloud Mode')
          : t('מקומי + ענן', 'Local + Cloud'));

  const handleHydrateFromVault = (payload: PrivateAgentVaultSecretPayload) => {
    setAgentProfile(payload.agentProfile);
    saveAgentLearningProfile(payload.agentProfile);
    setStudyMastery(payload.studyMastery);
    saveStudyMastery(payload.studyMastery);
    if (payload.personalMemory) {
      savePersonalMemory(payload.personalMemory);
    }
  };

  const handleSetVaultState = async ({
    envelope,
    passphrase,
  }: {
    envelope: EncryptedVaultEnvelope | null;
    passphrase: string | null;
  }) => {
    setVaultEnvelope(envelope);
    saveLocalVaultEnvelope(envelope);
    setVaultPassphrase(passphrase);
    if (envelope && isAuthReady && cloudUser && isCloudVerified && rootWorkspaceReadyRef.current) {
      await syncEncryptedVaultToCloud(cloudUser.uid, envelope);
    }
  };

  const activeCourse =
    courses.find((c) => c.id === activeCourseId) ?? courses[0];

  const handleUpdateProfile = (next: Partial<HandwritingProfile>) => {
    setProfile((prev) => ({ ...prev, ...next }));
  };

  const handleResetHandwriting = () => {
    setDnaStore(resetDNAStore());
    setProfile(getInitialHandwritingProfile(lang));
  };

  const handleLoadDemoHandwriting = () => {
    const demo = createDemoDNAStore();
    setDnaStore(demo);
    setProfile((prev) => ({
      ...prev,
      isReady: true,
      completedSamples: demo.learnedCount,
      totalSamples: demo.totalTrackedCount,
      lastSavedText: t('נטען פרופיל הדגמה פעיל', 'Active demo handwriting profile loaded'),
    }));
    setPrivateAiModalOpen(false);
    setActiveScreen('handwriting');
  };

  const hasDemoCoursesLoaded = courses.some((c) => c.id === 'opto' || c.id === 'ml');

  const handleLoadDemoCourses = () => {
    const normalizedDemos = normalizeLoadedCourses(getInitialCourses(lang));
    setCourses((prev) => {
      const existingIds = new Set(prev.map((c) => c.id));
      const toAdd = normalizedDemos.filter((d) => !existingIds.has(d.id));
      return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
    });
    setActiveCourseId('opto');
  };

  const handleHarvestPassiveBiomechanics = (rawStrokes: RawStroke[]) => {
    if (rawStrokes.length < 4) return;
    setDnaStore((prev) => {
      if (prev.styleDNA?.lockPassiveLearning) return prev;
      return harvestPassiveBiomechanics(prev, rawStrokes);
    });
  };

  const [passiveLearnToast, setPassiveLearnToast] = useState<string | null>(null);
  const passiveToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (passiveToastTimerRef.current) {
        window.clearTimeout(passiveToastTimerRef.current);
      }
    };
  }, []);

  const handleLearnFromNotebookInk = (
    recognizedText: string,
    rawStrokes: RawStroke[],
    opts?: { lineStepPx?: number },
  ) => {
    const clean = recognizedText.trim();
    if (!clean || rawStrokes.length === 0) return;

    // Normalize full-page canvas coordinates into local line space so writing at y=100 or y=900 never flattens
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const s of rawStrokes) {
      for (const pt of s) {
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
      }
    }
    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return;
    const spanY = Math.max(24, maxY - minY);
    const spanX = Math.max(40, maxX - minX);
    const ruledStep = opts?.lineStepPx && opts.lineStepPx >= 24 ? opts.lineStepPx : null;
    const localHeight = ruledStep
      ? Math.max(96, Math.round(ruledStep * 2.5))
      : Math.max(96, Math.round(spanY * 1.65));
    const localWidth = Math.max(120, Math.round(spanX + 40));
    const topPad = Math.round((localHeight - spanY) * 0.45);
    const leftPad = 20;
    const localizedStrokes: RawStroke[] = rawStrokes.map((s) =>
      s.map((pt) => ({
        ...pt,
        x: pt.x - minX + leftPad,
        y: pt.y - minY + topPad,
      })),
    );

    const ruledCaptureGeometry = ruledStep
      ? createDefaultCaptureGeometry(localHeight)
      : undefined;

    setDnaStore((prev) => {
      if (prev.styleDNA?.lockPassiveLearning) return prev;
      const next = has2DMathStructure(clean)
        ? learn2DCompositeFormulaSample(prev, clean, localizedStrokes, localWidth, localHeight)
        : learnWordOrLineSample(
            prev,
            clean,
            localizedStrokes,
            localHeight,
            undefined,
            ruledCaptureGeometry ? { captureGeometry: ruledCaptureGeometry } : undefined,
          );
      pruneLearnedFromMissingQueue(next);
      const diff = diffLearnedCharacters(prev, next);
      const newlyLearnedTokens = [
        ...diff.addedHebrew,
        ...diff.addedEnglish,
        ...diff.addedDigitsAndMath,
        ...diff.addedFormulas,
      ];
      if (newlyLearnedTokens.length > 0) {
        const preview = newlyLearnedTokens.slice(0, 6).join(' ');
        const suffix = newlyLearnedTokens.length > 6 ? ` +${newlyLearnedTokens.length - 6}` : '';
        setPassiveLearnToast(
          t(
            `✦ כתב היד התחזק מהקורס: נוספו «${preview}${suffix}»`,
            `✦ Handwriting learned from course: added «${preview}${suffix}»`,
          ),
        );
        if (passiveToastTimerRef.current) {
          window.clearTimeout(passiveToastTimerRef.current);
        }
        passiveToastTimerRef.current = window.setTimeout(() => {
          setPassiveLearnToast(null);
        }, 3200);
      }
      setProfile((p) => ({
        ...p,
        isReady: true,
        slantDeg: next.styleDNA.slantDeg,
        completedSamples: next.learnedCount,
        totalSamples: next.totalTrackedCount,
        lastSavedText: t(
          `נלמד פסיבית מהמחברת (${next.overallKnowledge}%)`,
          `Learned passively from notebook (${next.overallKnowledge}%)`,
        ),
      }));
      return next;
    });
  };

  const touchCourseOpened = (courseId: string) => {
    const nowTs = Date.now();
    const today = getTodayLocaleLabel(lang);
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? { ...c, lastOpenedAt: nowTs, lastOpenedLabel: today }
          : c,
      ),
    );
  };

  const handleSelectCourse = (courseId: string) => {
    touchCourseOpened(courseId);
    setActiveCourseId(courseId);
    setActiveScreen('notebook');
  };

  const handleExecuteInkAppAction = (chip: InkAppActionChip) => {
    const targetCourseId = chip.courseId || activeCourseId || courses[0]?.id;
    switch (chip.kind) {
      case 'open-ai-connect':
        setModelPickerOpen(true);
        break;
      case 'open-exam-mode':
        if (targetCourseId) setActiveCourseId(targetCourseId);
        setExamModeTab(chip.examTab || 'cheatsheet');
        break;
      case 'open-board-scanner':
        setBoardScannerOpen(true);
        break;
      case 'start-focus-timer': {
        const mins = chip.timerMinutes || 25;
        if (activeScreen !== 'notebook') {
          if (targetCourseId) handleSelectCourse(targetCourseId);
          window.setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent('ketavli:start-focus-timer', { detail: { minutes: mins } }),
            );
          }, 160);
        } else {
          window.dispatchEvent(
            new CustomEvent('ketavli:start-focus-timer', { detail: { minutes: mins } }),
          );
        }
        break;
      }
      case 'open-practice':
        if (targetCourseId) setActiveCourseId(targetCourseId);
        setQuickInkOpen(false);
        setActiveScreen('practice');
        break;
      case 'open-convert':
        setQuickInkOpen(false);
        setActiveScreen('convert');
        break;
      case 'open-handwriting-lab':
        setQuickInkOpen(false);
        setActiveScreen('handwriting');
        break;
      case 'download-calibration-sheet':
        downloadCalibrationTemplateSheet(lang);
        setQuickInkOpen(false);
        setActiveScreen('handwriting');
        break;
      case 'navigate-course':
        if (targetCourseId) {
          setQuickInkOpen(false);
          handleOpenCourseDetail(targetCourseId);
        }
        break;
      case 'navigate-notebook':
        if (targetCourseId) {
          setQuickInkOpen(false);
          handleSelectCourse(targetCourseId);
        }
        break;
    }
  };

  const handleOpenCourseDetail = (
    courseId: string,
    initialTab?: 'notebooks' | 'topics' | 'materials' | 'practice',
  ) => {
    touchCourseOpened(courseId);
    setActiveCourseId(courseId);
    setCourseDetailInitialTab(initialTab);
    setActiveScreen('course-detail');
  };

  const handleSelectHierarchy = (
    courseId: string,
    notebookId?: string,
    topicId?: string,
    pageIndex?: number,
    aiScopeHint?: 'page' | 'notebook' | 'materials',
  ) => {
    const nowTs = Date.now();
    const today = getTodayLocaleLabel(lang);
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        const targetNbId = notebookId || c.activeNotebookId || c.notebooks?.[0]?.id;
        const updatedNotebooks = (c.notebooks || []).map((nb) => {
          if (nb.id !== targetNbId) return nb;
          const targetTopicId = topicId || nb.activeTopicId || nb.topics[0]?.id;
          return {
            ...nb,
            activeTopicId: targetTopicId,
            topics: nb.topics.map((t) =>
              t.id === targetTopicId
                ? {
                    ...t,
                    activePageIndex:
                      typeof pageIndex === 'number'
                        ? Math.min(pageIndex, Math.max(0, t.pages.length - 1))
                        : t.activePageIndex ?? 0,
                  }
                : t,
            ),
          };
        });
        return normalizeCourseHierarchy({
          ...c,
          lastOpenedAt: nowTs,
          lastOpenedLabel: today,
          activeNotebookId: targetNbId,
          notebooks: updatedNotebooks,
        });
      }),
    );
    setActiveCourseId(courseId);
    if (aiScopeHint) {
      setInitialAiScope(aiScopeHint);
    }
    setNotebookSidebarOpen(false);
    setActiveScreen('notebook');
  };

  const handlePracticeFromPage = (
    courseId: string,
    pageNotes: string,
    topic: string,
    targetWeakConcept?: string,
  ) => {
    setActiveCourseId(courseId);
    setPracticeSeed({ courseId, pageNotes, topic, targetWeakConcept });
    setActiveScreen('practice');
  };

  const handleAddCourse = (opts: {
    title: string;
    subtitle?: string;
    code?: string;
    semester?: string;
    spineColor?: string;
    coverType?: CourseCoverType;
    startBlank?: boolean;
    examDateIso?: string;
    syllabusText?: string;
  }) => {
    const startBlank = opts.startBlank ?? true;
    const coverType = opts.coverType || 'custom';
    const spineColor = opts.spineColor || COURSE_SPINE_COLORS[coverType];
    const today = getTodayLocaleLabel(lang);
    const nowTs = Date.now();
    const courseId = `course-${nowTs}`;

    const parsedSyllabus = opts.syllabusText?.trim()
      ? parseSyllabusText(opts.syllabusText, opts.title)
      : null;

    const resolvedTitle = opts.title.trim() || parsedSyllabus?.courseTitle || t('קורס חדש', 'New Course');
    const resolvedCode = (opts.code ?? '').trim() || parsedSyllabus?.courseCode || '';
    const resolvedSemester =
      opts.semester?.trim() || parsedSyllabus?.semester || t("סמסטר א'", 'Fall · Sem A');
    const resolvedExamIso = opts.examDateIso?.trim() || parsedSyllabus?.examDateIso;

    const syllabusNotebooks =
      parsedSyllabus && parsedSyllabus.lectures.length > 0
        ? buildSubNotebooksFromSyllabus({
            courseId,
            courseTitle: resolvedTitle,
            parsed: parsedSyllabus,
            spineColor,
            lang,
          })
        : undefined;

    const lectureTitle = t(`הרצאה 1 — ${resolvedTitle}`, `Lecture 1 — ${resolvedTitle}`);
    const initialPages = createMultiPageNotebookPages(
      lectureTitle,
      DEFAULT_TOPIC_PAGE_COUNT,
      undefined,
      startBlank
        ? undefined
        : {
            bullets: [opts.subtitle || t('נקודות פתיחה ומושגי יסוד:', 'Key starting points & core concepts:')],
            formula: 'y = f(x)',
            afterBullets: [t('ניתן לערוך, לצייר ולבקש הסבר מעוזר הקורס.', 'Edit, sketch, or ask your course companion to explain.')],
            isBlankReady: false,
          },
    );
    const firstPage = initialPages[0];

    const rawNew: CourseNotebook = {
      id: courseId,
      title: resolvedTitle,
      subtitle: opts.subtitle || t('מחברות הרצאות ותרגולים', 'Lecture & Recitation Notebooks'),
      code: resolvedCode,
      semester: resolvedSemester,
      spineColor,
      archived: false,
      lastOpenedLabel: today,
      lastOpenedAt: nowTs,
      updatedAt: nowTs,
      noteCount: startBlank ? 0 : 2,
      coverType,
      lastLectureTitle: startBlank
        ? t('הרצאה 1 · 3 עמודים רציפים', 'Lecture 1 · 3 Continuous Pages')
        : t('הרצאה 1 · מבוא', 'Lecture 1 · Introduction'),
      progressPct: 0,
      currentPage: 1,
      totalPages: initialPages.length,
      audioDuration: '00:00',
      slideTitle: resolvedTitle,
      slideBullets: startBlank ? [] : [t('הגדרות יסוד ומושגי פתיחה בקורס.', 'Core definitions and introductory concepts.')],
      transcriptSnippet: '',
      handwrittenTitle: resolvedTitle,
      handwrittenBullets: firstPage.bullets,
      featuredFormula: firstPage.formula,
      afterFormulaBullets: firstPage.afterBullets,
      hasRefractionSim: false,
      activePageIndex: 0,
      pages: initialPages,
      notebooks: syllabusNotebooks,
      materials: [],
    };
    const newCourse = normalizeCourseHierarchy(rawNew);
    setCourses((prev) => [newCourse, ...prev]);
    if (resolvedExamIso) {
      setProactiveStore((prev) =>
        upsertCourseExamDate(prev, newCourse.id, resolvedExamIso, parsedSyllabus?.examLabel),
      );
    }
    setActiveCourseId(newCourse.id);
    setActiveScreen('course-detail');
  };

  const handleUpdateCourseMeta = (
    courseId: string,
    patch: {
      title?: string;
      subtitle?: string;
      code?: string;
      semester?: string;
      spineColor?: string;
      coverType?: CourseCoverType;
      archived?: boolean;
    },
  ) => {
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? normalizeCourseHierarchy({ ...c, ...patch, updatedAt: Date.now() })
          : c,
      ),
    );
  };

  const handleMoveTopic = (
    courseId: string,
    fromNotebookId: string,
    topicId: string,
    toNotebookId: string,
  ) => {
    if (fromNotebookId === toNotebookId) return;
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        const nbs = c.notebooks || [];
        const sourceNb = nbs.find((nb) => nb.id === fromNotebookId);
        const targetNb = nbs.find((nb) => nb.id === toNotebookId);
        if (!sourceNb || !targetNb || sourceNb.topics.length <= 1) return c;
        const topicToMove = sourceNb.topics.find((tp) => tp.id === topicId);
        if (!topicToMove) return c;
        const today = getTodayLocaleLabel(lang);
        const nowTs = Date.now();
        return normalizeCourseHierarchy({
          ...c,
          updatedAt: nowTs,
          notebooks: nbs.map((nb) => {
            if (nb.id === fromNotebookId) {
              const remaining = nb.topics.filter((tp) => tp.id !== topicId);
              return {
                ...nb,
                topics: remaining,
                activeTopicId:
                  nb.activeTopicId === topicId ? remaining[0]?.id : nb.activeTopicId,
                updatedDateLabel: today,
                updatedAt: nowTs,
              };
            }
            if (nb.id === toNotebookId) {
              return {
                ...nb,
                topics: [...nb.topics, { ...topicToMove, updatedDateLabel: today, updatedAt: nowTs }],
                activeTopicId: topicToMove.id,
                updatedDateLabel: today,
                updatedAt: nowTs,
              };
            }
            return nb;
          }),
        });
      }),
    );
  };

  const handleDeleteCourse = (courseId: string, onConfirmed?: () => void): boolean => {
    if (courses.length <= 1) return false;
    const target = courses.find((c) => c.id === courseId);
    setConfirmDialog({
      title: t('מחיקת קורס', 'Delete Course'),
      message: t(
        `למחוק את הקורס "${target?.title || 'קורס'}" וכל המחברות והדפים שבו? פעולה זו אינה הפיכה.`,
        `Delete course "${target?.title || 'Course'}" and all its notebooks and pages? This action cannot be undone.`,
      ),
      confirmLabel: t('מחק קורס', 'Delete Course'),
      onConfirm: () => {
        setCourses((prev) => {
          if (prev.length <= 1) return prev;
          const filtered = prev.filter((c) => c.id !== courseId);
          if (activeCourseId === courseId && filtered[0]) {
            setActiveCourseId(filtered[0].id);
          }
          return filtered;
        });
        if (cloudUser && isCloudVerified && rootWorkspaceReadyRef.current) {
          void deleteCourseFromCloud(cloudUser.uid, courseId).catch(() => {});
        }
        setConfirmDialog(null);
        onConfirmed?.();
      },
    });
    return false;
  };

  const handleQuickCreateCourse = (title: string): string => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return activeCourseId;
    const coverType: CourseCoverType = 'custom';
    const spineColor = COURSE_SPINE_COLORS[coverType];
    const initialPages = createMultiPageNotebookPages(
      t(`הרצאה 1 — ${cleanTitle}`, `Lecture 1 — ${cleanTitle}`),
      DEFAULT_TOPIC_PAGE_COUNT,
    );
    const today = getTodayLocaleLabel(lang);
    const rawNew: CourseNotebook = {
      id: `course-${Date.now()}`,
      title: cleanTitle,
      subtitle: t('מחברות הרצאות ותרגולים', 'Lecture & Recitation Notebooks'),
      code: '',
      semester: t("סמסטר א'", 'Fall · Sem A'),
      spineColor,
      lastOpenedLabel: today,
      noteCount: 0,
      coverType,
      lastLectureTitle: t('הרצאה 1 · 3 עמודים רציפים', 'Lecture 1 · 3 Continuous Pages'),
      progressPct: 0,
      currentPage: 1,
      totalPages: initialPages.length,
      audioDuration: '00:00',
      slideTitle: cleanTitle,
      slideBullets: [],
      transcriptSnippet: '',
      handwrittenTitle: cleanTitle,
      handwrittenBullets: [],
      featuredFormula: '',
      afterFormulaBullets: [],
      hasRefractionSim: false,
      activePageIndex: 0,
      pages: initialPages,
      materials: [],
    };
    const newCourse = normalizeCourseHierarchy(rawNew);
    setCourses((prev) => [newCourse, ...prev]);
    setActiveCourseId(newCourse.id);
    return newCourse.id;
  };

  useEffect(() => {
    void requestPersistentStorageAndEstimate().then((report) => {
      if (report.isQuotaNearLimit) {
        console.warn(
          `[Ketav-Li Storage] Local storage quota is at ${report.usagePercent}%. Consider exporting a full workspace backup.`,
        );
      }
    });
  }, []);

  const handleExportWorkspaceBackup = () => {
    try {
      const payload = buildWorkspaceBackupPayload({
        courses,
        handwritingDna: dnaStore,
        studyMastery,
        personalMemory: loadPersonalMemory(),
      });
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStamp = new Date().toISOString().slice(0, 10);
      a.download = `ketavli_workspace_backup_${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore download failure
    }
  };

  const handleImportBackupJson = (
    rawJson: string,
  ): { restoredCount: number; kind: 'workspace' | 'single-course' } => {
    const parsed = parseAndValidateBackupPayload(rawJson);
    setCourses((prev) => mergeImportedCourses(prev, parsed.courses));
    if (parsed.courses[0]?.id) {
      setActiveCourseId(parsed.courses[0].id);
    }
    if (parsed.handwritingDna) {
      setDnaStore(parsed.handwritingDna);
      saveDNAStore(parsed.handwritingDna);
    }
    if (parsed.studyMastery) {
      setStudyMastery(parsed.studyMastery);
      saveStudyMastery(parsed.studyMastery);
    }
    if (parsed.personalMemory) {
      savePersonalMemory(parsed.personalMemory);
    }
    return { restoredCount: parsed.courses.length, kind: parsed.kind };
  };

  const handleDuplicateCourse = (courseId: string) => {
    const source = courses.find((c) => c.id === courseId);
    if (!source) return;
    const now = Date.now();
    const cloned: CourseNotebook = JSON.parse(JSON.stringify(source));
    cloned.id = `course-${now}`;
    cloned.title = `${source.title} (${t('עותק', 'Copy')})`;
    cloned.lastOpenedLabel = getTodayLocaleLabel(lang);
    if (Array.isArray(cloned.notebooks)) {
      cloned.notebooks = cloned.notebooks.map((nb, nbIdx) => ({
        ...nb,
        id: `nb-${now}-${nbIdx}`,
        topics: nb.topics.map((tItem, tIdx) => ({
          ...tItem,
          id: `topic-${now}-${nbIdx}-${tIdx}`,
          pages: tItem.pages.map((p, pIdx) => ({
            ...p,
            id: `page-${now}-${nbIdx}-${tIdx}-${pIdx}`,
          })),
        })),
      }));
      cloned.activeNotebookId = cloned.notebooks[0]?.id;
    }
    const normalizedClone = normalizeCourseHierarchy(cloned);
    setCourses((prev) => [normalizedClone, ...prev]);
  };

  const handleAddSubNotebook = (
    courseId: string,
    title: string,
    coverKind: SubNotebookCoverKind,
    spineColor: string,
  ) => {
    const newNbId = `nb-${Date.now()}`;
    const newTopicId = `topic-${Date.now()}`;
    const today = getTodayLocaleLabel(lang);
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        const nextNb = {
          id: newNbId,
          title,
          coverKind,
          spineColor,
          updatedDateLabel: today,
          activeTopicId: newTopicId,
          topics: [
            {
              id: newTopicId,
              title:
                coverKind === 'recitations'
                  ? t('תרגול 1', 'Recitation 1')
                  : coverKind === 'lectures'
                    ? t('הרצאה 1', 'Lecture 1')
                    : `${title} 1`,
              tag: 'בסיסי' as TopicTag,
              pinned: false,
              updatedDateLabel: today,
              pages: createMultiPageNotebookPages(
                coverKind === 'recitations'
                  ? t('תרגול 1', 'Recitation 1')
                  : coverKind === 'lectures'
                    ? t('הרצאה 1', 'Lecture 1')
                    : `${title} 1`,
                DEFAULT_TOPIC_PAGE_COUNT,
              ),
              activePageIndex: 0,
            },
          ],
        };
        return normalizeCourseHierarchy({
          ...c,
          notebooks: [...(c.notebooks || []), nextNb],
          activeNotebookId: newNbId,
        });
      }),
    );
  };

  const handleRenameSubNotebook = (courseId: string, notebookId: string, title: string) => {
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        return normalizeCourseHierarchy({
          ...c,
          notebooks: (c.notebooks || []).map((nb) =>
            nb.id === notebookId ? { ...nb, title } : nb,
          ),
        });
      }),
    );
  };

  const handleDeleteSubNotebook = (courseId: string, notebookId: string) => {
    const parentCourse = courses.find((c) => c.id === courseId);
    const targetNb = parentCourse?.notebooks?.find((nb) => nb.id === notebookId);
    if ((parentCourse?.notebooks?.length || 0) <= 1) return;
    setConfirmDialog({
      title: t('מחיקת מחברת', 'Delete Notebook'),
      message: t(
        `למחוק את המחברת "${targetNb?.title || 'מחברת'}" וכל הדפים שבה?`,
        `Delete notebook "${targetNb?.title || 'Notebook'}" and all its pages?`,
      ),
      confirmLabel: t('מחק מחברת', 'Delete Notebook'),
      onConfirm: () => {
        setCourses((prev) =>
          prev.map((c) => {
            if (c.id !== courseId) return c;
            const remaining = (c.notebooks || []).filter((nb) => nb.id !== notebookId);
            if (remaining.length === 0) return c;
            return normalizeCourseHierarchy({
              ...c,
              notebooks: remaining,
              activeNotebookId:
                c.activeNotebookId === notebookId ? remaining[0].id : c.activeNotebookId,
            });
          }),
        );
        setConfirmDialog(null);
      },
    });
  };

  const handleAddTopic = (
    courseId: string,
    notebookId: string,
    title: string,
    tag: TopicTag,
    openInEditor = false,
  ) => {
    const newTopicId = `topic-${Date.now()}`;
    const today = getTodayLocaleLabel(lang);
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        return normalizeCourseHierarchy({
          ...c,
          activeNotebookId: openInEditor ? notebookId : c.activeNotebookId,
          notebooks: (c.notebooks || []).map((nb) =>
            nb.id === notebookId
              ? {
                  ...nb,
                  activeTopicId: openInEditor ? newTopicId : nb.activeTopicId,
                  updatedDateLabel: today,
                  topics: [
                    ...nb.topics,
                    {
                      id: newTopicId,
                      title,
                      tag,
                      pinned: false,
                      updatedDateLabel: today,
                      pages: createMultiPageNotebookPages(
                        title,
                        DEFAULT_TOPIC_PAGE_COUNT,
                        nb.defaultPaperSettings,
                      ),
                      activePageIndex: 0,
                    },
                  ],
                }
              : nb,
          ),
        });
      }),
    );
    if (openInEditor) {
      setActiveCourseId(courseId);
      setActiveScreen('notebook');
    }
  };

  const handleUpdateTopic = (
    courseId: string,
    notebookId: string,
    topicId: string,
    patch: { title?: string; tag?: TopicTag; pinned?: boolean },
  ) => {
    const today = getTodayLocaleLabel(lang);
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        return normalizeCourseHierarchy({
          ...c,
          notebooks: (c.notebooks || []).map((nb) =>
            nb.id === notebookId
              ? {
                  ...nb,
                  topics: nb.topics.map((tItem) =>
                    tItem.id === topicId ? { ...tItem, ...patch, updatedDateLabel: today } : tItem,
                  ),
                }
              : nb,
          ),
        });
      }),
    );
  };

  const handleDeleteTopic = (courseId: string, notebookId: string, topicId: string) => {
    const parentCourse = courses.find((c) => c.id === courseId);
    const parentNb = parentCourse?.notebooks?.find((nb) => nb.id === notebookId);
    const targetTopic = parentNb?.topics.find((tItem) => tItem.id === topicId);
    if ((parentNb?.topics.length || 0) <= 1) return;
    setConfirmDialog({
      title: t('מחיקת נושא', 'Delete Topic'),
      message: t(
        `למחוק את הנושא "${targetTopic?.title || 'נושא'}" וכל הדפים שבו? פעולה זו אינה הפיכה.`,
        `Delete topic "${targetTopic?.title || 'Topic'}" and all its pages? This action cannot be undone.`,
      ),
      confirmLabel: t('מחק נושא', 'Delete Topic'),
      onConfirm: () => {
        setCourses((prev) =>
          prev.map((c) => {
            if (c.id !== courseId) return c;
            return normalizeCourseHierarchy({
              ...c,
              notebooks: (c.notebooks || []).map((nb) => {
                if (nb.id !== notebookId) return nb;
                const filtered = nb.topics.filter((tItem) => tItem.id !== topicId);
                if (filtered.length === 0) return nb;
                return {
                  ...nb,
                  topics: filtered,
                  activeTopicId: nb.activeTopicId === topicId ? filtered[0].id : nb.activeTopicId,
                };
              }),
            });
          }),
        );
        setConfirmDialog(null);
      },
    });
  };

  const handleAddPageToTopic = (
    courseId: string,
    notebookId: string,
    topicId: string,
    title?: string,
  ) => {
    const today = getTodayLocaleLabel(lang);
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        return normalizeCourseHierarchy({
          ...c,
          activeNotebookId: notebookId,
          notebooks: (c.notebooks || []).map((nb) => {
            if (nb.id !== notebookId) return nb;
            return {
              ...nb,
              activeTopicId: topicId,
              topics: nb.topics.map((tItem) => {
                if (tItem.id !== topicId) return tItem;
                const nextIdx = tItem.pages.length;
                return {
                  ...tItem,
                  activePageIndex: nextIdx,
                  updatedDateLabel: today,
                  pages: [
                    ...tItem.pages,
                    createBlankNotebookPage(
                      nextIdx + 1,
                      title || `${tItem.title} · ${t(`דף ${nextIdx + 1}`, `Page ${nextIdx + 1}`)}`,
                    ),
                  ],
                };
              }),
            };
          }),
        });
      }),
    );
    setActiveCourseId(courseId);
    setActiveScreen('notebook');
  };

  const handleUploadCourseMaterial = (
    courseId: string,
    material: Omit<CourseMaterial, 'id' | 'uploadedDateLabel'> & { id?: string },
  ) => {
    const newMat: CourseMaterial = {
      ...material,
      id: material.id || `mat-${Date.now()}`,
      uploadedDateLabel: getTodayLocaleLabel(lang),
    };
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? normalizeCourseHierarchy({
              ...c,
              updatedAt: Date.now(),
              materials: [newMat, ...(c.materials || [])],
            })
          : c,
      ),
    );
  };

  const handleDeleteCourseMaterial = (courseId: string, materialId: string) => {
    const parentCourse = courses.find((c) => c.id === courseId);
    const targetMat = parentCourse?.materials?.find((m) => m.id === materialId);
    setConfirmDialog({
      title: t('מחיקת חומר קורס', 'Delete Course Material'),
      message: t(
        `למחוק את חומר הקורס "${targetMat?.title || 'חומר'}"?`,
        `Delete course material "${targetMat?.title || 'Material'}"?`,
      ),
      confirmLabel: t('מחק חומר', 'Delete Material'),
      onConfirm: () => {
        void deleteCourseMaterialFile(materialId).catch(() => {});
        setCourses((prev) =>
          prev.map((c) =>
            c.id === courseId
              ? normalizeCourseHierarchy({
                  ...c,
                  updatedAt: Date.now(),
                  materials: (c.materials || []).filter((m) => m.id !== materialId),
                })
              : c,
          ),
        );
        setConfirmDialog(null);
      },
    });
  };

  const handleOpenMaterialInSplit = (courseId: string, materialId: string) => {
    touchCourseOpened(courseId);
    setActiveCourseId(courseId);
    setInitialSplitMaterialId(materialId);
    setActiveScreen('notebook');
  };

  const handleOpenMaterialAsPdfTopic = async (
    courseId: string,
    material: CourseMaterial,
    range?: { startPage?: number; endPage?: number },
  ): Promise<boolean> => {
    const cleanName = material.title.replace(/\.pdf$/i, '');
    const rendered = await renderMaterialPdfRange(material.id, {
      startPage: range?.startPage ?? 1,
      endPage: range?.endPage,
      maxPages: 25,
    });
    if (!rendered || rendered.pages.length === 0) return false;

    const targetCourse = courses.find((c) => c.id === courseId);
    const targetNb = targetCourse?.notebooks?.[0];
    if (!targetCourse || !targetNb) return false;

    const nowTs = Date.now();
    const today = getTodayLocaleLabel(lang);
    const newTopicId = `topic-pdf-${nowTs}`;
    const pdfPages: NotebookPage[] = rendered.pages.map((p, idx) => ({
      ...createBlankNotebookPage(
        idx + 1,
        `${cleanName} · ${t(`שקף ${p.pageNumber}`, `Slide ${p.pageNumber}`)}`,
        { ...DEFAULT_PAPER_SETTINGS, style: 'blank' },
      ),
      isBlankReady: false,
      pdfBackgroundDataUrl: p.dataUrl,
      pdfSourceTitle: cleanName,
      pdfPageNumber: p.pageNumber,
      pdfExtractedText: p.extractedText || undefined,
      updatedAt: nowTs,
    }));

    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        return normalizeCourseHierarchy({
          ...c,
          lastOpenedAt: nowTs,
          lastOpenedLabel: today,
          updatedAt: nowTs,
          activeNotebookId: targetNb.id,
          notebooks: (c.notebooks || []).map((nb) =>
            nb.id === targetNb.id
              ? {
                  ...nb,
                  activeTopicId: newTopicId,
                  updatedDateLabel: today,
                  updatedAt: nowTs,
                  topics: [
                    ...nb.topics,
                    {
                      id: newTopicId,
                      title: cleanName,
                      tag: 'חשוב',
                      pinned: false,
                      updatedDateLabel: today,
                      updatedAt: nowTs,
                      pages: pdfPages,
                      activePageIndex: 0,
                    },
                  ],
                }
              : nb,
          ),
        });
      }),
    );

    setActiveCourseId(courseId);
    setActiveScreen('notebook');
    return true;
  };

  const handleConvertBoardToHandwriting = (payload: {
    imageDataUrl: string;
    caption: string;
  }) => {
    setDocumentContent({
      fileName: `${payload.caption}.jpg`,
      title: payload.caption,
      introParagraph: t(
        'צילום הלוח נטען להמרה לכתב היד האישי שלך — לחצו "המר לכתב ידי" או ערכו את הטקסט.',
        'Board photo loaded for conversion into your personal handwriting — click Convert or edit.',
      ),
      equation: '',
      detailParagraph: '',
      hasRefractionDiagram: false,
      diagramCaption: payload.caption,
      isBlank: false,
      sourceSnapshotBase64: payload.imageDataUrl,
    });
    setActiveScreen('convert');
  };

  const handleUpdateCoursePages = (
    courseId: string,
    pages: NotebookPage[],
    activePageIndex: number,
  ) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueDirtyCourse(courseId);
    }
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId ? updateActiveTopicPagesInCourse(c, pages, activePageIndex) : c,
      ),
    );
  };

  const handleInsertBoardScan = ({
    imageDataUrl,
    caption,
    insertAsNewPage,
  }: {
    imageDataUrl: string;
    caption: string;
    insertAsNewPage: boolean;
  }) => {
    const targetId = activeCourse?.id || courses[0]?.id;
    if (!targetId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueDirtyCourse(targetId);
    }
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== targetId) return c;
        const normalized = normalizeCourseHierarchy(c);
        const existingPages =
          normalized.pages && normalized.pages.length > 0
            ? normalized.pages
            : [createBlankNotebookPage(1, normalized.title)];
        const safeActiveIdx = Math.min(
          normalized.activePageIndex ?? 0,
          Math.max(0, existingPages.length - 1),
        );

        if (insertAsNewPage) {
          const newPage = createBlankNotebookPage(
            existingPages.length + 1,
            caption || t(`סריקת לוח · עמ׳ ${existingPages.length + 1}`, `Board Scan · Page ${existingPages.length + 1}`),
          );
          const scannedPage: NotebookPage = {
            ...newPage,
            paperStyle: 'blank',
            pdfBackgroundDataUrl: imageDataUrl,
            isBlankReady: false,
            updatedAt: Date.now(),
          };
          const nextPages = [...existingPages, scannedPage];
          return updateActiveTopicPagesInCourse(normalized, nextPages, nextPages.length - 1);
        }

        const newImageObj: NotebookPageObject = {
          id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'image',
          x: 70,
          y: 120,
          width: 440,
          height: 310,
          imageDataUrl,
          caption: caption || t('סריקת לוח', 'Board Scan'),
        };
        const nextPages = existingPages.map((p, idx) =>
          idx === safeActiveIdx
            ? {
                ...p,
                objects: [...(p.objects || []), newImageObj],
                isBlankReady: false,
                updatedAt: Date.now(),
              }
            : p,
        );
        return updateActiveTopicPagesInCourse(normalized, nextPages, safeActiveIdx);
      }),
    );
    setActiveCourseId(targetId);
    setActiveScreen('notebook');
  };

  const handleUpdateSubNotebookDefaultPaper = (
    courseId: string,
    notebookId: string,
    settings: PaperSettings,
  ) => {
    const today = getTodayLocaleLabel(lang);
    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== courseId) return c;
        return normalizeCourseHierarchy({
          ...c,
          notebooks: (c.notebooks || []).map((nb) =>
            nb.id === notebookId
              ? {
                  ...nb,
                  defaultPaperSettings: { ...settings },
                  updatedDateLabel: today,
                }
              : nb,
          ),
        });
      }),
    );
  };

  const handleSaveDocToNotebook = ({
    doc,
    pagesToSave,
    targetCourseId,
    targetNotebookId,
    saveAsNewTopic,
    alsoSaveMaterial,
    paperSettings,
    visualTheme,
    visualIntensity,
  }: SaveConvertedDocOptions) => {
    const chosenId = targetCourseId || activeCourseId || courses[0]?.id;
    const docsList =
      Array.isArray(pagesToSave) && pagesToSave.length > 0 ? pagesToSave : [doc];

    const today = getTodayLocaleLabel(lang);
    const defaultTitle = t('מסמך מומר', 'Converted Document');
    const pagePrefix = t('עמ׳', 'p.');
    const newPages: NotebookPage[] = docsList.map((d, idx) => ({
      id: `page-doc-${Date.now()}-${idx}`,
      title:
        docsList.length > 1
          ? `${d.title || defaultTitle} (${pagePrefix} ${d.pageNumber || idx + 1})`
          : d.title || defaultTitle,
      bullets: d.introParagraph ? [d.introParagraph] : [],
      formula: d.equation || '',
      afterBullets: d.detailParagraph ? [d.detailParagraph] : [],
      insertedNotes: [],
      blocks: Array.isArray(d.blocks) && d.blocks.length > 0 ? d.blocks : undefined,
      strokes: [],
      cleanedShapes: [],
      hasSimulation: Boolean(d.hasRefractionDiagram),
      isBlankReady: false,
      paperStyle: paperSettings.style,
      paperSettings: { ...paperSettings },
      visualTheme,
      visualIntensity,
      updatedAt: Date.now() + idx,
    }));

    setCourses((prev) =>
      prev.map((c) => {
        if (c.id !== chosenId) return c;
        const normalized = normalizeCourseHierarchy(c);
        const nbId = targetNotebookId || normalized.activeNotebookId || normalized.notebooks?.[0]?.id;
        const fallbackDocTitle = t('סיכום מומר', 'Converted Summary');

        const nextMaterials = alsoSaveMaterial
          ? [
              {
                id: `mat-doc-${Date.now()}`,
                title: doc.fileName || `${doc.title || fallbackDocTitle}.pdf`,
                kind: 'summary' as const,
                summary: docsList
                  .map((d) => [d.title, d.introParagraph, d.equation].filter(Boolean).join(' · '))
                  .join('\n')
                  .slice(0, 1200),
                uploadedDateLabel: today,
              },
              ...(normalized.materials || []).filter(
                (m) => m.title !== (doc.fileName || `${doc.title || fallbackDocTitle}.pdf`),
              ),
            ]
          : normalized.materials;

        if (saveAsNewTopic && nbId) {
          const newTopicId = `topic-doc-${Date.now()}`;
          const updatedNotebooks = (normalized.notebooks || []).map((nb) =>
            nb.id === nbId
              ? {
                  ...nb,
                  activeTopicId: newTopicId,
                  updatedDateLabel: today,
                  topics: [
                    ...nb.topics,
                    {
                      id: newTopicId,
                      title: doc.title || fallbackDocTitle,
                      tag: 'חשוב' as TopicTag,
                      pinned: false,
                      updatedDateLabel: today,
                      activePageIndex: 0,
                      pages: newPages,
                    },
                  ],
                }
              : nb,
          );
          return normalizeCourseHierarchy({
            ...normalized,
            activeNotebookId: nbId,
            notebooks: updatedNotebooks,
            materials: nextMaterials,
          });
        }

        const withTargetNb = nbId
          ? normalizeCourseHierarchy({
              ...normalized,
              activeNotebookId: nbId,
              materials: nextMaterials,
            })
          : normalizeCourseHierarchy({ ...normalized, materials: nextMaterials });

        const existingPages =
          withTargetNb.pages && withTargetNb.pages.length > 0
            ? withTargetNb.pages
            : [createBlankNotebookPage(1, c.title)];
        const nextPages = [...existingPages, ...newPages];
        const nextIdx = existingPages.length;
        return updateActiveTopicPagesInCourse(withTargetNb, nextPages, nextIdx);
      }),
    );
    if (chosenId) setActiveCourseId(chosenId);
    setActiveScreen('notebook');
  };

  const handleConvertMaterial = (courseId: string, material: CourseMaterial) => {
    setActiveCourseId(courseId);
    const fullText = (material.fullExtractedText || material.summary || '').trim();
    const paragraphs = fullText
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    const intro = paragraphs[0] || material.summary;
    const detail =
      paragraphs.length > 1
        ? paragraphs.slice(1).join('\n\n').slice(0, 6000)
        : t(
            'מוכן לעריכה, סינתזת כתב יד ושמירה כנושא חדש בתוך מחברת הקורס.',
            'Ready for editing, handwriting synthesis, and saving as a new topic inside the course notebook.',
          );
    setDocumentContent({
      fileName: material.title,
      title: material.title.replace(/\.(pdf|txt|md)$/i, ''),
      introParagraph: intro,
      equation: '',
      detailParagraph: detail,
      hasRefractionDiagram: courseId === 'opto',
      diagramCaption: '',
      isBlank: false,
      totalPages: material.pageCount,
    });
    setActiveScreen('convert');
  };

  const handleMarkQuestionSolved = (questionId: string) => {
    setSolvedQuestionIds((prev) => (prev.includes(questionId) ? prev : [...prev, questionId]));
  };

  const handleRecordPracticeAttempt = (params: {
    courseId: string;
    courseTitle: string;
    concept: string;
    isCorrect: boolean;
    errorType?: import('./types').PracticeErrorType;
    hintLevelUsed?: number;
  }) => {
    setStudyMastery((prev) => recordPracticeAttempt(prev, params));
  };

  const handleRecordFlashcardConfidence = (params: {
    courseId: string;
    courseTitle: string;
    conceptTag: string;
    confident: boolean;
  }) => {
    setStudyMastery((prev) => recordFlashcardConfidence(prev, params));
  };

  if (activeScreen === 'landing') {
    return (
      <>
        <LandingScreen
          onNavigate={setActiveScreen}
          cloudUser={cloudUserSummary}
          onOpenAuthModal={(mode) => setAuthModalMode(mode)}
          onOpenLegalGuide={(tab) => setLegalGuideTab(tab)}
          appWelcomeMode={isStandalonePwaApp()}
        />
        <Suspense fallback={null}>
          {authModalMode !== null && (
            <AuthModal
              isOpen
              initialMode={authModalMode}
              cloudUser={cloudUserSummary}
              onClose={() => setAuthModalMode(null)}
              onAuthSuccess={({ displayName, emailVerified }) => {
                if (displayName) {
                  setUserName((prev) => prev || displayName);
                }
                if (emailVerified) {
                  setAuthVersion((v) => v + 1);
                  setActiveScreen('home');
                }
              }}
              onRefreshAuthUser={handleRefreshAuthUser}
              onContinueGuest={() => setActiveScreen('home')}
            />
          )}
          {legalGuideTab !== null && (
            <LegalAndGuideModal
              isOpen
              initialTab={legalGuideTab}
              onClose={() => setLegalGuideTab(null)}
            />
          )}
          {quickGuideOpen && (
            <QuickGuideModal
              isOpen
              onClose={() => setQuickGuideOpen(false)}
              onNavigate={(screen) => setActiveScreen(screen)}
            />
          )}
        </Suspense>
        <OfflineIndicator />
      </>
    );
  }

  const isImmersiveNotebook = activeScreen === 'notebook';
  const sidebarElement = (
    <Sidebar
      activeScreen={activeScreen}
      onNavigate={(screen) => {
        setNotebookSidebarOpen(false);
        setActiveScreen(screen);
      }}
      userName={userName}
      courses={courses}
      activeCourseId={activeCourseId}
      onSelectCourse={(id) => {
        setNotebookSidebarOpen(false);
        handleSelectCourse(id);
      }}
      onSelectHierarchy={handleSelectHierarchy}
      onAddSubNotebook={handleAddSubNotebook}
      onRenameSubNotebook={handleRenameSubNotebook}
      onDeleteSubNotebook={handleDeleteSubNotebook}
      onAddTopic={handleAddTopic}
      onAddPageToTopic={handleAddPageToTopic}
      searchQuery={notebookSearch}
      onSearchChange={setNotebookSearch}
      cloudUser={cloudUserSummary}
      cloudSyncState={cloudSyncState}
      onCloudSignIn={handleCloudSignIn}
      onCloudSignOut={handleCloudSignOut}
      onOpenVault={() => {
        setNotebookSidebarOpen(false);
        setActiveScreen('handwriting');
        setVaultModalOpen(true);
      }}
      onOpenPrivateAi={() => setPrivateAiModalOpen(true)}
      onOpenLegalGuide={(tab) => setLegalGuideTab(tab || 'guide')}
      onOpenQuickGuide={() => setQuickGuideOpen(true)}
      onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      onCreateNewCourse={() => {
        setNotebookSidebarOpen(false);
        setActiveScreen('courses');
      }}
      privateAiStatusLabel={privateAiStatusLabel}
      onLoadDemo={handleLoadDemoHandwriting}
      onResetHandwriting={handleResetHandwriting}
      forceExpanded={isImmersiveNotebook}
      onCollapse={() => {
        if (isImmersiveNotebook) {
          setNotebookSidebarOpen(false);
        } else {
          setSidebarCollapsed(true);
        }
      }}
    />
  );

  return (
    <div
      dir={dir}
      className={`min-h-[100dvh] flex flex-row bg-[#F8F9F4] dark:bg-[#0B1512] text-[#112A20] dark:text-[#EAF3EE] ${
        isImmersiveNotebook ? '' : 'pb-16 md:pb-0'
      }`}
    >
      {/* Persistent Dark Forest Sidebar on Workspace Screens (collapsible for full-screen iPad writing); Slide-Over Drawer on Immersive Notebook */}
      {!isImmersiveNotebook && !sidebarCollapsed && sidebarElement}
      {!isImmersiveNotebook && sidebarCollapsed && (
        <button
          type="button"
          onClick={() => setSidebarCollapsed(false)}
          title={t('פתח סרגל צד', 'Open sidebar')}
          aria-label={t('פתח סרגל צד', 'Open sidebar')}
          className="hidden md:flex fixed safe-top-offset start-3 z-40 w-10 h-10 rounded-xl bg-[#093626]/92 hover:bg-[#0E4A34] text-[#A3E635] border border-white/15 shadow-lg backdrop-blur-md items-center justify-center cursor-pointer ketav-tactile no-print"
        >
          <Menu className="w-5 h-5" />
        </button>
      )}
      {isImmersiveNotebook && notebookSidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label={t('תפריט מחברות וניווט', 'Notebooks & navigation drawer')}
        >
          <div className="relative z-10 h-full">{sidebarElement}</div>
          <div
            className="flex-1 bg-black/35 backdrop-blur-[1.5px] cursor-pointer"
            onClick={() => setNotebookSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Active Workspace Screen */}
      <Suspense
        fallback={
          <div className="flex-1 min-h-[100dvh] flex items-center justify-center bg-[#F8F9F4] dark:bg-[#0B1512] text-[#093626] dark:text-[#EAF3EE]">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 rounded-full border-2 border-[#093626]/20 dark:border-[#A3E635]/20 border-t-[#093626] dark:border-t-[#A3E635] animate-spin" />
              <span className="text-sm font-medium">{t('טוען סביבת עבודה...', 'Loading workspace...')}</span>
            </div>
          </div>
        }
      >
        {activeScreen === 'handwriting' && (
          <HandwritingSetupScreen
            profile={profile}
            dnaStore={dnaStore}
            onUpdateDNA={setDnaStore}
            onResetHandwriting={handleResetHandwriting}
            onUpdateProfile={handleUpdateProfile}
            onNavigate={setActiveScreen}
            showVaultModal={vaultModalOpen}
            onSetShowVaultModal={setVaultModalOpen}
            onOpenQuickInk={() => setQuickInkOpen(true)}
          />
        )}
        {activeScreen === 'home' && (
          <HomeScreen
            userName={userName}
            onUpdateUserName={setUserName}
            courses={courses}
            activeCourse={activeCourse}
            profile={profile}
            dnaStore={dnaStore}
            studyMastery={studyMastery}
            solvedCount={solvedQuestionIds.length}
            onSelectCourse={handleSelectCourse}
            onOpenCourseDetail={handleOpenCourseDetail}
            onSelectHierarchy={handleSelectHierarchy}
            onStartPracticeTopic={handlePracticeFromPage}
            onAddCourse={handleAddCourse}
            onDeleteCourse={handleDeleteCourse}
            onOpenPrivateAi={() => setPrivateAiModalOpen(true)}
            privateAiStatusLabel={privateAiStatusLabel}
            vaultUnlocked={Boolean(vaultPassphrase)}
            hasVaultEnvelope={Boolean(vaultEnvelope)}
            showLoadDemoCourses={!hasDemoCoursesLoaded}
            onLoadDemoCourses={handleLoadDemoCourses}
            onOpenQuickGuide={() => setQuickGuideOpen(true)}
            onNavigate={setActiveScreen}
            proactiveStore={proactiveStore}
            onUpsertExamDate={(courseId, examDateIso, label) =>
              setProactiveStore((prev) => upsertCourseExamDate(prev, courseId, examDateIso, label))
            }
            onRemoveExamDate={(courseId) =>
              setProactiveStore((prev) => removeCourseExamDate(prev, courseId))
            }
            onSnoozeProactiveInsight={(insightId) =>
              setProactiveStore((prev) => snoozeProactiveInsight(prev, insightId, 24))
            }
            onDismissProactiveInsight={(insightId) =>
              setProactiveStore((prev) => dismissProactiveInsight(prev, insightId))
            }
            onRestoreHiddenProactiveInsights={() =>
              setProactiveStore((prev) => restoreHiddenProactiveInsights(prev))
            }
            onToggleProactiveEnabled={(enabled) =>
              setProactiveStore((prev) => setProactiveEnabled(prev, enabled))
            }
            onToggleExamPlanTask={(taskId) =>
              setProactiveStore((prev) => toggleExamPlanTaskCompleted(prev, taskId))
            }
            onOpenExamModeForCourse={(courseId, tab) => {
              setActiveCourseId(courseId);
              setExamModeTab(tab);
            }}
            onEnrichProactiveInsight={(insight: ProactiveInsight) => {
              setInitialAiPrompt(insight.aiEnrichPrompt);
              handleSelectHierarchy(
                insight.courseId,
                insight.notebookId,
                insight.topicId,
                insight.pageIndex ?? 0,
                'page',
              );
            }}
            onOpenQuickInk={() => setQuickInkOpen(true)}
          />
        )}
        {activeScreen === 'convert' && (
          <DocumentConversionScreen
            profile={profile}
            dnaStore={dnaStore}
            onUpdateDNA={setDnaStore}
            courses={courses}
            activeCourseId={activeCourseId}
            onUpdateProfile={handleUpdateProfile}
            documentContent={documentContent}
            onUpdateDocument={setDocumentContent}
            onSaveToNotebook={handleSaveDocToNotebook}
            onQuickCreateCourse={handleQuickCreateCourse}
            onNavigate={setActiveScreen}
          />
        )}
        {activeScreen === 'courses' && (
          <CoursesLibraryScreen
            courses={courses}
            studyMastery={studyMastery}
            proactiveStore={proactiveStore}
            onOpenCourseDetail={handleOpenCourseDetail}
            onSelectHierarchy={handleSelectHierarchy}
            onAddCourse={handleAddCourse}
            onUpdateCourseMeta={handleUpdateCourseMeta}
            onDeleteCourse={handleDeleteCourse}
            onDuplicateCourse={handleDuplicateCourse}
            showLoadDemoCourses={!hasDemoCoursesLoaded}
            onLoadDemoCourses={handleLoadDemoCourses}
            onExportWorkspaceBackup={handleExportWorkspaceBackup}
            onImportBackupJson={handleImportBackupJson}
          />
        )}
        {activeScreen === 'course-detail' && activeCourse && (
          <CourseDetailScreen
            course={activeCourse}
            coursesCount={courses.length}
            dnaStore={dnaStore}
            studyMastery={studyMastery}
            proactiveStore={proactiveStore}
            initialTab={courseDetailInitialTab}
            onConsumeInitialTab={() => setCourseDetailInitialTab(undefined)}
            onUpsertExamDate={(courseId, examDateIso, label) =>
              setProactiveStore((prev) => upsertCourseExamDate(prev, courseId, examDateIso, label))
            }
            onRemoveExamDate={(courseId) =>
              setProactiveStore((prev) => removeCourseExamDate(prev, courseId))
            }
            onToggleExamPlanTask={(taskId) =>
              setProactiveStore((prev) => toggleExamPlanTaskCompleted(prev, taskId))
            }
            onBackToLibrary={() => setActiveScreen('courses')}
            onSelectHierarchy={handleSelectHierarchy}
            onUpdateCourseMeta={handleUpdateCourseMeta}
            onDeleteCourse={handleDeleteCourse}
            onAddSubNotebook={handleAddSubNotebook}
            onRenameSubNotebook={handleRenameSubNotebook}
            onDeleteSubNotebook={handleDeleteSubNotebook}
            onAddTopic={handleAddTopic}
            onUpdateTopic={handleUpdateTopic}
            onDeleteTopic={handleDeleteTopic}
            onMoveTopic={handleMoveTopic}
            onUploadCourseMaterial={handleUploadCourseMaterial}
            onDeleteCourseMaterial={handleDeleteCourseMaterial}
            onConvertMaterial={handleConvertMaterial}
            onOpenMaterialInSplit={handleOpenMaterialInSplit}
            onOpenMaterialAsPdfTopic={handleOpenMaterialAsPdfTopic}
            onStartPracticeTopic={handlePracticeFromPage}
            onOpenExamMode={(tab) => setExamModeTab(tab || 'cheatsheet')}
          />
        )}
        {activeScreen === 'notebook' && activeCourse && (
          <NotebookScreen
            course={activeCourse}
            allCourses={courses}
            onOpenBoardScanner={() => setBoardScannerOpen(true)}
            onOpenExamMode={(tab) => setExamModeTab(tab || 'cheatsheet')}
            onOpenModelPicker={() => setModelPickerOpen(true)}
            onExecuteInkAppAction={handleExecuteInkAppAction}
            userName={userName}
            dnaStore={dnaStore}
            studyMastery={studyMastery}
            initialAiScope={initialAiScope}
            onConsumeInitialAiScope={() => setInitialAiScope(undefined)}
            initialAiPrompt={initialAiPrompt}
            onConsumeInitialAiPrompt={() => setInitialAiPrompt(null)}
            initialSplitMaterialId={initialSplitMaterialId}
            onConsumeInitialSplitMaterialId={() => setInitialSplitMaterialId(null)}
            proactiveStore={proactiveStore}
            onSnoozeProactiveInsight={(insightId) =>
              setProactiveStore((prev) => snoozeProactiveInsight(prev, insightId, 24))
            }
            onDismissProactiveInsight={(insightId) =>
              setProactiveStore((prev) => dismissProactiveInsight(prev, insightId))
            }
            onSetQuietNotebookWhispers={(quiet) =>
              setProactiveStore((prev) => setQuietNotebookWhispers(prev, quiet))
            }
            onUpdateCoursePages={handleUpdateCoursePages}
            onUpdateSubNotebookDefaultPaper={handleUpdateSubNotebookDefaultPaper}
            onPracticeFromPage={handlePracticeFromPage}
            onRecordFlashcardConfidence={handleRecordFlashcardConfidence}
            onLearnFromNotebookInk={handleLearnFromNotebookInk}
            onHarvestPassiveBiomechanics={handleHarvestPassiveBiomechanics}
            localAiConfig={localAiConfig}
            agentProfile={agentProfile}
            onOpenPrivateAi={() => setPrivateAiModalOpen(true)}
            onOpenQuickGuide={() => setQuickGuideOpen(true)}
            activeLocalEngineLabel={activeLocalEngineLabel}
            cloudSyncState={cloudSyncState}
            storageWarning={storageWarning}
            onToggleNotebookSidebar={() => setNotebookSidebarOpen((v) => !v)}
            notebookSidebarOpen={notebookSidebarOpen}
            onSelectHierarchy={handleSelectHierarchy}
            onAddTopic={handleAddTopic}
            onUpdateTopic={handleUpdateTopic}
            onNavigate={setActiveScreen}
          />
        )}
        {activeScreen === 'practice' && (
          <PracticeScreen
            dnaStore={dnaStore}
            activeCourse={activeCourse}
            courses={courses}
            studyMastery={studyMastery}
            onSelectCourseId={setActiveCourseId}
            solvedQuestionIds={solvedQuestionIds}
            onMarkSolved={handleMarkQuestionSolved}
            onRecordPracticeAttempt={handleRecordPracticeAttempt}
            onLearnFromPracticeInk={handleLearnFromNotebookInk}
            onHarvestPassiveBiomechanics={handleHarvestPassiveBiomechanics}
            localAiConfig={localAiConfig}
            agentProfile={agentProfile}
            practiceSeed={practiceSeed}
            onConsumePracticeSeed={() => setPracticeSeed(null)}
            onOpenModelPicker={() => setModelPickerOpen(true)}
            onOpenQuickInk={() => setQuickInkOpen(true)}
          />
        )}
      </Suspense>
      {storageWarning && (
        <div
          role="alert"
          className="fixed bottom-4 end-4 z-50 max-w-md rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-lg flex items-start gap-3"
        >
          <span className="flex-1">{storageWarning}</span>
          <button
            type="button"
            onClick={() => setStorageWarning(null)}
            className="text-amber-700 hover:text-amber-950 font-bold"
            aria-label={t('סגור התראה', 'Dismiss alert')}
          >
            ✕
          </button>
        </div>
      )}
      <Suspense fallback={null}>
        {privateAiModalOpen && (
          <PrivateAiModal
            isOpen
            onClose={() => setPrivateAiModalOpen(false)}
            userName={userName}
            onUpdateUserName={setUserName}
            localAiConfig={localAiConfig}
            onUpdateLocalAiConfig={setLocalAiConfig}
            userAiConfig={userAiConfig}
            onOpenModelPicker={() => setModelPickerOpen(true)}
            agentProfile={agentProfile}
            onUpdateAgentProfile={setAgentProfile}
            studyMastery={studyMastery}
            onHydrateFromVault={handleHydrateFromVault}
            vaultEnvelope={vaultEnvelope}
            vaultUnlocked={Boolean(vaultPassphrase)}
            isCloudVerified={isCloudVerified}
            onSetVaultState={handleSetVaultState}
            onOpenVault={() => {
              setActiveScreen('handwriting');
              setVaultModalOpen(true);
            }}
            onOpenQuickGuide={() => setQuickGuideOpen(true)}
            onOpenLegalGuide={() => setLegalGuideTab('guide')}
            onNavigateHandwriting={() => setActiveScreen('handwriting')}
            onLoadDemo={handleLoadDemoHandwriting}
            onResetHandwriting={handleResetHandwriting}
          />
        )}
        {authModalMode !== null && (
          <AuthModal
            isOpen
            initialMode={authModalMode}
            cloudUser={cloudUserSummary}
            onClose={() => setAuthModalMode(null)}
            onAuthSuccess={({ displayName, emailVerified }) => {
              if (displayName) {
                setUserName((prev) => prev || displayName);
              }
              if (emailVerified) {
                setAuthVersion((v) => v + 1);
              }
            }}
            onRefreshAuthUser={handleRefreshAuthUser}
          />
        )}
        {legalGuideTab !== null && (
          <LegalAndGuideModal
            isOpen
            initialTab={legalGuideTab}
            onClose={() => setLegalGuideTab(null)}
          />
        )}
        {quickGuideOpen && (
          <QuickGuideModal
            isOpen
            onClose={() => setQuickGuideOpen(false)}
            onNavigate={(screen) => setActiveScreen(screen)}
          />
        )}
        {commandPaletteOpen && (
          <CommandPalette
            isOpen
            onClose={() => setCommandPaletteOpen(false)}
            courses={courses}
            onNavigate={(screen) => {
              setNotebookSidebarOpen(false);
              setActiveScreen(screen);
            }}
            onOpenBoardScanner={() => setBoardScannerOpen(true)}
            onOpenExamMode={activeCourse ? () => setExamModeTab('cheatsheet') : undefined}
            onOpenModelPicker={() => setModelPickerOpen(true)}
            onAskInk={(q) => {
              if (activeScreen === 'notebook') {
                setInitialAiPrompt(q);
              } else {
                setQuickInkSeedPrompt(q);
                setQuickInkOpen(true);
              }
            }}
            onCreateNewCourse={(title) => {
              if (title && title.trim()) {
                const createdId = handleQuickCreateCourse(title.trim());
                handleOpenCourseDetail(createdId);
              } else {
                setActiveScreen('courses');
              }
            }}
            onJumpToResult={({ courseId, notebookId, topicId, pageIndex, kind }) => {
              if (notebookId && topicId) {
                handleSelectHierarchy(courseId, notebookId, topicId, pageIndex ?? 0);
              } else if (kind === 'material') {
                handleOpenCourseDetail(courseId, 'materials');
              } else {
                handleOpenCourseDetail(courseId);
              }
            }}
          />
        )}
        {boardScannerOpen && (
          <BoardScannerModal
            open
            onClose={() => setBoardScannerOpen(false)}
            onInsertCapture={handleInsertBoardScan}
            onConvertToHandwriting={handleConvertBoardToHandwriting}
          />
        )}
        {activeCourse && examModeTab !== null && (
          <ExamModeModal
            isOpen
            initialTab={examModeTab}
            course={activeCourse}
            dnaStore={dnaStore}
            studyMastery={studyMastery}
            onClose={() => setExamModeTab(null)}
            onRecordFlashcardConfidence={handleRecordFlashcardConfidence}
            onRecordPracticeAttempt={handleRecordPracticeAttempt}
            onSaveCheatSheetToNotebook={({ courseId, title, formula, bullets }) => {
              const targetCourse = courses.find((c) => c.id === courseId);
              const nbs = targetCourse?.notebooks || [];
              const examNb =
                nbs.find((nb) => nb.coverKind === 'exam' || nb.coverKind === 'summaries') || nbs[0];
              const topic = examNb?.topics[0];
              if (!targetCourse || !examNb || !topic) return;

              const targetNbId = examNb.id;
              const targetTopicId = topic.id;
              const targetPageIndex = topic.pages.length;
              const nowTs = Date.now();
              const newPage: NotebookPage = {
                ...createBlankNotebookPage(targetPageIndex + 1, title, DEFAULT_PAPER_SETTINGS),
                title,
                formula,
                bullets,
                isBlankReady: false,
                updatedAt: nowTs,
              };

              setCourses((prev) =>
                prev.map((c) => {
                  if (c.id !== courseId) return c;
                  const nextNotebooks = (c.notebooks || []).map((nb) => {
                    if (nb.id !== targetNbId) return nb;
                    return {
                      ...nb,
                      updatedDateLabel: getTodayLocaleLabel(lang),
                      updatedAt: nowTs,
                      topics: nb.topics.map((tp) =>
                        tp.id === targetTopicId
                          ? {
                              ...tp,
                              updatedDateLabel: getTodayLocaleLabel(lang),
                              updatedAt: nowTs,
                              pages: [...tp.pages, newPage],
                              activePageIndex: targetPageIndex,
                            }
                          : tp,
                      ),
                    };
                  });
                  return normalizeCourseHierarchy({
                    ...c,
                    notebooks: nextNotebooks,
                    activeNotebookId: targetNbId,
                    lastOpenedAt: nowTs,
                    updatedAt: nowTs,
                  });
                }),
              );

              setExamModeTab(null);
              handleSelectHierarchy(courseId, targetNbId, targetTopicId, targetPageIndex);
            }}
          />
        )}
      </Suspense>
      {activeScreen !== 'notebook' && (
        <GlobalInkQuickDock
          open={quickInkOpen}
          onSetOpen={setQuickInkOpen}
          activeScreen={activeScreen}
          activeCourse={activeCourse}
          courses={courses}
          userName={userName}
          dnaStore={dnaStore}
          studyMastery={studyMastery}
          userAiConfig={userAiConfig}
          localAiConfig={localAiConfig}
          agentProfile={agentProfile}
          suppressLauncher={
            boardScannerOpen ||
            examModeTab !== null ||
            modelPickerOpen ||
            privateAiModalOpen ||
            commandPaletteOpen
          }
          externalSeedPrompt={quickInkSeedPrompt}
          onConsumeExternalSeedPrompt={() => setQuickInkSeedPrompt(null)}
          onOpenModelPicker={() => setModelPickerOpen(true)}
          onExecuteAction={handleExecuteInkAppAction}
          onHandoffToNotebook={(prompt) => {
            setQuickInkOpen(false);
            if (prompt.trim()) {
              setInitialAiPrompt(prompt.trim());
            }
            if (activeCourse) {
              handleSelectCourse(activeCourse.id);
            } else if (courses[0]) {
              handleSelectCourse(courses[0].id);
            } else {
              setActiveScreen('notebook');
            }
          }}
        />
      )}
      <PersonalModelPickerModal
        open={modelPickerOpen}
        lang={lang}
        config={userAiConfig}
        onClose={() => setModelPickerOpen(false)}
        onChangeConfig={(next) => setUserAiConfig(next)}
        onOpenLocalAiSettings={() => setPrivateAiModalOpen(true)}
      />
      <ConfirmModal
        isOpen={confirmDialog !== null}
        title={confirmDialog?.title || ''}
        message={confirmDialog?.message || ''}
        confirmLabel={confirmDialog?.confirmLabel}
        destructive
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => setConfirmDialog(null)}
      />
      <MobileBottomNav
        activeScreen={activeScreen}
        onNavigate={(screen) => {
          setNotebookSidebarOpen(false);
          setActiveScreen(screen);
        }}
        onOpenBoardScanner={() => setBoardScannerOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      />
      {passiveLearnToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 inset-x-0 z-50 flex justify-center pointer-events-none px-4"
        >
          <div className="bg-[#093626]/95 text-[#ECFDF5] border border-emerald-400/40 shadow-lg rounded-full px-4 py-2 text-xs font-bold backdrop-blur-md">
            {passiveLearnToast}
          </div>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
