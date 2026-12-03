import {
  createUserWithEmailAndPassword,
  deleteUser,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_SPACING_METRICS,
  DEFAULT_STYLE_DNA,
  createInitialDNAStore,
  recomputeAdaptiveMetrics,
  saveDNAStore,
  type GlyphDNA,
  type GlyphVariant,
  type HandwritingDNAStore,
  type PairUnitDNA,
  type WordUnitDNA,
} from './handwritingDNA';
import type { NormalizedPoint, NormalizedStroke } from './hebrewLetters';
import type {
  ConvertedDocContent,
  CourseNotebook,
  HandwritingProfile,
  NotebookPage,
} from '../types';
import type { EncryptedVaultEnvelope } from './privacyVault';
import { getTodayHebrewLabel } from './dateUtils';
import { translateBilingual } from '../i18n/LanguageContext';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';

interface FirestorePoint {
  x: number;
  y: number;
  p?: number;
}

interface FirestoreStrokeObj {
  pts: FirestorePoint[];
}

interface CloudGlyphVariant {
  strokes: FirestoreStrokeObj[];
  aspectRatio: number;
  baselineRatio?: number;
  pointCount?: number;
  width?: number;
  height?: number;
  source?: GlyphVariant['source'];
  createdAt: number;
}

function encodeVariant(v: GlyphVariant): CloudGlyphVariant {
  return {
    aspectRatio: Number(v.aspectRatio || 0.65),
    baselineRatio: typeof v.baselineRatio === 'number' ? v.baselineRatio : 0.74,
    pointCount: Number(v.pointCount || 0),
    width: Number(v.width || 0),
    height: Number(v.height || 0),
    source: v.source || 'box',
    createdAt: Number(v.createdAt || Date.now()),
    strokes: v.strokes.map((stroke) => ({
      pts: stroke.map(([x, y, p]) => ({
        x: Number(x),
        y: Number(y),
        p: typeof p === 'number' ? p : 1,
      })),
    })),
  };
}

function decodeVariant(cv: CloudGlyphVariant): GlyphVariant {
  const strokes: NormalizedStroke[] = Array.isArray(cv?.strokes)
    ? cv.strokes.map((st) =>
        Array.isArray(st?.pts)
          ? st.pts.map(
              (pt): NormalizedPoint => [
                Number(pt.x || 0),
                Number(pt.y || 0),
                typeof pt.p === 'number' ? pt.p : 1,
              ],
            )
          : [],
      )
    : [];
  return {
    strokes,
    aspectRatio: Number(cv.aspectRatio || 0.65),
    baselineRatio: typeof cv.baselineRatio === 'number' ? cv.baselineRatio : undefined,
    pointCount: cv.pointCount,
    width: cv.width,
    height: cv.height,
    source: cv.source,
    createdAt: Number(cv.createdAt || Date.now()),
  };
}

function sanitizeId(raw: string, fallback = 'item'): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || fallback;
}

function clampStr(val: string | undefined, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const proto = Object.getPrototypeOf(value);
  // Preserve Firestore sentinel values like serverTimestamp() and non-plain objects (Date, etc.)
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = stripUndefinedDeep(v);
  }
  return out as T;
}

const syncedPageSignatures = new Map<string, string>();

function computePageSignature(p: NotebookPage): string {
  const strokes = Array.isArray(p.strokes) ? p.strokes : [];
  const lastStrokePts = strokes.length > 0 ? strokes[strokes.length - 1]?.points?.length || 0 : 0;
  const textDigest = [
    ...(p.bullets || []),
    ...(p.afterBullets || []),
    ...(p.insertedNotes || []),
    p.cornellCue || '',
    p.cornellSummary || '',
    ...(p.blocks || []).map((b) => `${b.type}:${b.text || ''}`),
    ...(p.objects || []).map((o) => `${o.id}:${o.kind}:${Math.round(o.x)},${Math.round(o.y)}:${o.text || o.formula || o.caption || ''}`),
  ].join('\u0001');
  const ps = p.paperSettings;
  const paperSettingsSig = ps
    ? `${ps.style}:${ps.density}:${ps.tone}:${ps.showMarginAndRings ? 1 : 0}`
    : '';
  return [
    p.title || '',
    Number(p.updatedAt || 0),
    strokes.length,
    lastStrokePts,
    (p.cleanedShapes || []).length,
    (p.objects || []).length,
    textDigest.length,
    textDigest,
    p.formula || '',
    p.paperStyle || 'lined',
    paperSettingsSig,
    p.hasSimulation ? 1 : 0,
    p.pdfSourceTitle || '',
    Number(p.pdfPageNumber || 0),
    (p.pdfBackgroundDataUrl || '').length,
    (p.pdfExtractedText || '').length,
    (p.recognizedInkText || '').length,
    p.recognizedInkText || '',
    (p.audioRecordings || []).map((r) => `${r.id}:${r.durationMs}`).join(','),
  ].join('|');
}

function thinStrokePoints(
  points: NonNullable<NotebookPage['strokes']>[number]['points'],
  maxPts = 240,
) {
  if (!Array.isArray(points) || points.length <= maxPts) {
    return (points || []).map((pt) => ({
      x: Math.round(Number(pt.x || 0) * 10) / 10,
      y: Math.round(Number(pt.y || 0) * 10) / 10,
      ...(typeof pt.p === 'number' ? { p: Math.round(pt.p * 100) / 100 } : {}),
    }));
  }
  const step = (points.length - 1) / (maxPts - 1);
  const out = [];
  for (let i = 0; i < maxPts; i++) {
    const idx = i === maxPts - 1 ? points.length - 1 : Math.round(i * step);
    const pt = points[idx];
    out.push({
      x: Math.round(Number(pt.x || 0) * 10) / 10,
      y: Math.round(Number(pt.y || 0) * 10) / 10,
      ...(typeof pt.p === 'number' ? { p: Math.round(pt.p * 100) / 100 } : {}),
    });
  }
  return out;
}

const USERNAME_MAP_KEY = 'ketavli_username_emails_v1';

export function rememberUsernameEmail(username: string, email: string): void {
  if (typeof window === 'undefined') return;
  const cleanUser = username.trim().toLowerCase();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanUser || !cleanEmail.includes('@')) return;
  try {
    const raw = window.localStorage.getItem(USERNAME_MAP_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[cleanUser] = cleanEmail;
    window.localStorage.setItem(USERNAME_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage issues
  }
}

export function resolveIdentifierToEmail(identifier: string): string | null {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) return trimmed;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USERNAME_MAP_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[trimmed.toLowerCase()] || null;
  } catch {
    return null;
  }
}

export function translateFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');

  if (code.includes('auth/invalid-credential') || code.includes('auth/wrong-password') || code.includes('auth/invalid-login-credentials')) {
    return translateBilingual(
      'שם המשתמש/האימייל או הסיסמה אינם נכונים.',
      'Incorrect username/email or password.',
    );
  }
  if (code.includes('auth/user-not-found')) {
    return translateBilingual(
      'לא נמצא חשבון עם הפרטים הללו. ניתן ליצור חשבון חדש בלשונית "יצירת חשבון".',
      'No account was found with those details. You can create a new account under "Sign Up".',
    );
  }
  if (code.includes('auth/user-disabled')) {
    return translateBilingual(
      'החשבון הושבת זמנית. פנו לתמיכה או נסו חשבון אחר.',
      'This account has been disabled. Please contact support or use another account.',
    );
  }
  if (code.includes('auth/email-already-in-use')) {
    return translateBilingual(
      'כתובת האימייל הזו כבר רשומה במערכת. נסו להתחבר או לאפס סיסמה.',
      'This email address is already registered. Try signing in or resetting your password.',
    );
  }
  if (code.includes('auth/weak-password')) {
    return translateBilingual(
      'הסיסמה חלשה מדי — יש לבחור לפחות 6 תווים.',
      'Password is too weak — please choose at least 6 characters.',
    );
  }
  if (code.includes('auth/invalid-email')) {
    return translateBilingual('כתובת האימייל אינה תקינה.', 'Invalid email address.');
  }
  if (code.includes('auth/too-many-requests')) {
    return translateBilingual(
      'בוצעו יותר מדי ניסיונות כניסה. המתינו מספר דקות ונסו שוב.',
      'Too many sign-in attempts. Please wait a few minutes and try again.',
    );
  }
  if (code.includes('auth/network-request-failed')) {
    return translateBilingual(
      'בעיית חיבור לרשת בעת ההתחברות. בדקו את חיבור האינטרנט ונסו שוב.',
      'Network error while signing in. Please check your internet connection and try again.',
    );
  }
  if (code.includes('auth/operation-not-allowed')) {
    return translateBilingual(
      'כניסה עם אימייל וסיסמה טרם הופעלה במסוף Firebase (Authentication → Sign-in method → Email/Password).',
      'Email/Password sign-in is not enabled in Firebase Console (Authentication → Sign-in method → Email/Password).',
    );
  }
  if (code.includes('auth/popup-blocked') || code.includes('auth/cancelled-popup-request')) {
    return translateBilingual(
      'הדפדפן חסם את החלון הקופץ של Google (נפוץ באייפד וב-Safari). אשרו חלונות קופצים או הירשמו עם אימייל וסיסמה למעלה.',
      'Your browser blocked the Google sign-in popup (common on iPad Safari). Allow popups or sign up with email and password above.',
    );
  }
  if (code.includes('auth/unauthorized-domain')) {
    return translateBilingual(
      'הדומיין הנוכחי טרם אושר במסוף Firebase Authentication (Authorized domains). נסו פתיחה בדומיין הראשי או בדקו הגדרות Firebase.',
      'This domain is not yet authorized in Firebase Authentication settings (Authorized domains).',
    );
  }
  if (code.includes('auth/operation-not-supported-in-this-environment')) {
    return translateBilingual(
      'כניסה בחלון קופץ אינה נתמכת בסביבה זו — השתמשו בהרשמה עם אימייל וסיסמה למעלה.',
      'Popup sign-in is not supported in this environment — please use email & password sign-in above.',
    );
  }
  if (code.includes('auth/popup-closed-by-user')) {
    return translateBilingual(
      'חלון ההתחברות של Google נסגר לפני השלמת הכניסה.',
      'The Google sign-in window was closed before signing in.',
    );
  }
  return msg || translateBilingual('אירעה שגיאה בהתחברות. נסו שוב.', 'Sign-in failed. Please try again.');
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  if (cred.user.displayName && cred.user.email) {
    rememberUsernameEmail(cred.user.displayName, cred.user.email);
  }
  return cred.user;
}

export async function registerWithEmailPassword(opts: {
  username: string;
  email: string;
  password: string;
}): Promise<{
  user: User;
  verificationEmailSent: boolean;
  verificationError?: string;
}> {
  const username = opts.username.trim();
  const email = opts.email.trim();
  const cred = await createUserWithEmailAndPassword(auth, email, opts.password);
  if (username) {
    await updateProfile(cred.user, { displayName: username });
    rememberUsernameEmail(username, email);
  }
  let verificationEmailSent = false;
  let verificationError: string | undefined;
  try {
    await sendEmailVerification(cred.user);
    verificationEmailSent = true;
  } catch (err) {
    verificationError = translateFirebaseAuthError(err);
  }
  return { user: cred.user, verificationEmailSent, verificationError };
}

export async function signInWithIdentifierPassword(opts: {
  identifier: string;
  password: string;
}): Promise<User> {
  const resolvedEmail = resolveIdentifierToEmail(opts.identifier);
  if (!resolvedEmail) {
    throw new Error(
      translateBilingual(
        'לא נמצא אימייל המשויך לשם המשתמש במכשיר זה — הזינו את כתובת האימייל שאיתה נרשמתם.',
        'No email linked to that username on this device — please enter the email address you registered with.',
      ),
    );
  }
  const cred = await signInWithEmailAndPassword(auth, resolvedEmail, opts.password);
  if (cred.user.displayName && cred.user.email) {
    rememberUsernameEmail(cred.user.displayName, cred.user.email);
  }
  return cred.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error(translateBilingual('אין משתמש מחובר כרגע.', 'No user is currently signed in.'));
  }
  await sendEmailVerification(auth.currentUser);
}

export async function refreshCurrentAuthUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await reload(auth.currentUser);
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function requestPasswordReset(identifier: string): Promise<string> {
  const resolvedEmail = resolveIdentifierToEmail(identifier);
  if (!resolvedEmail) {
    throw new Error(
      translateBilingual(
        'הזינו את כתובת האימייל שאליה יש לשלוח קישור לאיפוס סיסמה.',
        'Enter the email address where the password reset link should be sent.',
      ),
    );
  }
  await sendPasswordResetEmail(auth, resolvedEmail);
  return resolvedEmail;
}

export async function signOutCloud(): Promise<void> {
  syncedPageSignatures.clear();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(USERNAME_MAP_KEY);
    } catch {
      // Ignore storage issues
    }
  }
  await signOut(auth);
}

/**
 * Clears all Ketav-Li local storage keys and IndexedDB databases on the current device.
 */
export async function clearAllLocalKetavLiData(): Promise<void> {
  syncedPageSignatures.clear();
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && /^ketavli/i.test(key)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota / security errors
  }

  // Delete Ketav-Li IndexedDB databases (Handwriting DNA vault, audio recordings, etc.)
  if (typeof indexedDB !== 'undefined') {
    const knownDbNames = ['ketavli_dna_vault_v1', 'ketavli_audio_db', 'ketavli_offline_assets'];
    await Promise.all(
      knownDbNames.map(
        (dbName) =>
          new Promise<void>((resolve) => {
            try {
              const req = indexedDB.deleteDatabase(dbName);
              req.onsuccess = () => resolve();
              req.onerror = () => resolve();
              req.onblocked = () => resolve();
            } catch {
              resolve();
            }
          }),
      ),
    );
  }
}

/**
 * Permanently deletes the signed-in user's cloud data under `users/{uid}` (courses, pages,
 * handwriting DNA, mastery, personal memory, and workspace doc), deletes the Firebase Auth
 * account (with automatic Google re-authentication if required), and wipes local device data.
 */
export async function deleteUserAccountAndAllCloudData(user?: User | null): Promise<void> {
  const targetUser = user ?? auth.currentUser;
  if (!targetUser) {
    throw new Error(
      translateBilingual(
        'אין משתמש מחובר למחיקה.',
        'No signed-in user to delete.',
      ),
    );
  }

  const uid = targetUser.uid;

  // 1. Delete all course pages (and their strokeChunks) and course documents under users/{uid}/courses
  const coursesSnap = await getDocs(
    query(collection(db, 'users', uid, 'courses'), where('ownerId', '==', uid)),
  );
  for (const courseDoc of coursesSnap.docs) {
    const pagesSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'courses', courseDoc.id, 'pages'),
        where('ownerId', '==', uid),
      ),
    );
    for (const pageDoc of pagesSnap.docs) {
      try {
        const chunksSnap = await getDocs(
          query(
            collection(db, 'users', uid, 'courses', courseDoc.id, 'pages', pageDoc.id, 'strokeChunks'),
            where('ownerId', '==', uid),
          ),
        );
        for (const chunkDoc of chunksSnap.docs) {
          await deleteDoc(chunkDoc.ref);
        }
      } catch {
        // Ignore if strokeChunks does not exist
      }
      await deleteDoc(pageDoc.ref);
    }
    await deleteDoc(courseDoc.ref);
  }

  // 2. Delete known user subcollections (dna, vault, plus any legacy subcollections)
  const knownSubcollections = ['dna', 'vault', 'handwritingDNA', 'studyMastery', 'personalMemory', 'meta'];
  for (const subCol of knownSubcollections) {
    try {
      const subSnap = await getDocs(
        query(collection(db, 'users', uid, subCol), where('ownerId', '==', uid)),
      );
      for (const d of subSnap.docs) {
        await deleteDoc(d.ref);
      }
    } catch {
      // Ignore if subcollection does not exist or rules restrict listing
    }
  }

  // 3. Delete root user workspace document
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch {
    // Ignore if root doc does not exist
  }

  // 4. Delete Firebase Auth account (attempt Google popup reauth on requires-recent-login)
  try {
    await deleteUser(targetUser);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/requires-recent-login') {
      const usesGoogle = targetUser.providerData.some((p) => p.providerId === 'google.com');
      if (usesGoogle) {
        await reauthenticateWithPopup(targetUser, googleProvider);
        await deleteUser(targetUser);
      } else {
        throw new Error(
          translateBilingual(
            'לאבטחת החשבון, יש להתנתק ולהתחבר מחדש לפני מחיקת החשבון לצמיתות.',
            'For account security, please sign out and sign in again before permanently deleting your account.',
          ),
        );
      }
    } else {
      throw err;
    }
  }

  // 5. Wipe local browser storage & IndexedDB on this device
  await clearAllLocalKetavLiData();
}

export async function ensureUserWorkspaceDoc(
  uid: string,
  payload: {
    userName: string;
    activeCourseId: string;
    profile: HandwritingProfile;
    documentContent: ConvertedDocContent;
    solvedQuestionIds: string[];
  },
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const sanitizedDoc = {
    fileName: clampStr(payload.documentContent.fileName, 160),
    title: clampStr(payload.documentContent.title, 200),
    introParagraph: clampStr(payload.documentContent.introParagraph, 4000),
    equation: clampStr(payload.documentContent.equation, 500),
    detailParagraph: clampStr(payload.documentContent.detailParagraph, 4000),
    hasRefractionDiagram: Boolean(payload.documentContent.hasRefractionDiagram),
    diagramCaption: clampStr(payload.documentContent.diagramCaption, 400),
    isBlank: Boolean(payload.documentContent.isBlank),
  };

  const fields = stripUndefinedDeep({
    displayName: clampStr(payload.userName, 120),
    activeCourseId: sanitizeId(payload.activeCourseId, 'starter-nb'),
    profile: { ...payload.profile },
    documentContent: sanitizedDoc,
    solvedQuestionIds: payload.solvedQuestionIds.slice(0, 200).map((s) => clampStr(s, 80)),
    updatedAt: serverTimestamp(),
  });

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, fields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncDnaToCloud(uid: string, dna: HandwritingDNAStore): Promise<void> {
  const path = `users/${uid}/dna/primary`;
  const ref = doc(db, 'users', uid, 'dna', 'primary');

  // Persist ONLY user-learned glyphs (default stroke templates rebuild cleanly locally)
  const learnedGlyphs: Record<string, { char: string; score: number; status: string; isUserLearned: boolean; variants: CloudGlyphVariant[] }> = {};
  for (const [ch, g] of Object.entries(dna.glyphs)) {
    if (!g.isUserLearned) continue;
    learnedGlyphs[ch] = {
      char: g.char,
      score: g.score,
      status: g.status,
      isUserLearned: true,
      variants: g.variants.slice(0, 6).map(encodeVariant),
    };
  }

  const encodedPairs: Record<string, { pair: string; score: number; createdAt: number; variants: CloudGlyphVariant[] }> = {};
  for (const [k, p] of Object.entries(dna.pairUnits)) {
    encodedPairs[k] = {
      pair: p.pair,
      score: p.score,
      createdAt: p.createdAt,
      variants: p.variants.slice(0, 4).map(encodeVariant),
    };
  }

  const encodedWords: Record<string, { word: string; score: number; createdAt: number; variants: CloudGlyphVariant[] }> = {};
  for (const [k, w] of Object.entries(dna.wordUnits)) {
    encodedWords[k] = {
      word: w.word,
      score: w.score,
      createdAt: w.createdAt,
      variants: w.variants.slice(0, 4).map(encodeVariant),
    };
  }

  const encodedFormulas: Record<string, { key: string; label: string; createdAt: number; variants: CloudGlyphVariant[] }> = {};
  for (const [k, f] of Object.entries(dna.formulaUnits || {})) {
    encodedFormulas[k] = {
      key: f.key,
      label: f.label,
      createdAt: f.createdAt,
      variants: f.variants.slice(0, 4).map(encodeVariant),
    };
  }

  const fields = stripUndefinedDeep({
    glyphs: learnedGlyphs,
    pairUnits: encodedPairs,
    wordUnits: encodedWords,
    formulaUnits: encodedFormulas,
    styleDNA: { ...dna.styleDNA },
    spacingMetrics: { ...dna.spacingMetrics },
    overallKnowledge: dna.overallKnowledge,
    fidelityScore: dna.fidelityScore,
    learnedCount: dna.learnedCount,
    totalTrackedCount: dna.totalTrackedCount,
    wordCount: dna.wordCount,
    referencePagesCount: dna.referencePagesCount,
    taughtReferenceCharsCount: dna.taughtReferenceCharsCount,
    updatedAt: serverTimestamp(),
  });

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, fields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export const INLINE_PAGE_STROKE_LIMIT = 300;
export const STROKE_CHUNK_SIZE = 300;
export const MAX_STROKE_CHUNKS_PER_PAGE = 40;
export const MAX_CLOUD_STROKES_PER_PAGE =
  INLINE_PAGE_STROKE_LIMIT + STROKE_CHUNK_SIZE * MAX_STROKE_CHUNKS_PER_PAGE;

export interface PageStrokeSplitResult {
  inlineStrokes: NotebookPage['strokes'];
  overflowChunks: Array<{ chunkIndex: number; chunkId: string; strokes: NotebookPage['strokes'] }>;
  totalStrokeCount: number;
}

/**
 * Splits a page's strokes into an inline slice (up to 300 strokes on the page doc)
 * plus ordered 300-stroke subcollection chunks (`strokeChunks/chunk-N`) so dense
 * handwritten pages never lose ink beyond Firestore's single-document limits.
 */
export function splitPageStrokesForCloud(
  strokes: NotebookPage['strokes'] | undefined,
): PageStrokeSplitResult {
  const all = Array.isArray(strokes) ? strokes.slice(0, MAX_CLOUD_STROKES_PER_PAGE) : [];
  const inlineStrokes = all.slice(0, INLINE_PAGE_STROKE_LIMIT);
  const overflowChunks: PageStrokeSplitResult['overflowChunks'] = [];
  for (
    let offset = INLINE_PAGE_STROKE_LIMIT, idx = 0;
    offset < all.length && idx < MAX_STROKE_CHUNKS_PER_PAGE;
    offset += STROKE_CHUNK_SIZE, idx++
  ) {
    overflowChunks.push({
      chunkIndex: idx,
      chunkId: `chunk-${idx}`,
      strokes: all.slice(offset, offset + STROKE_CHUNK_SIZE),
    });
  }
  return {
    inlineStrokes,
    overflowChunks,
    totalStrokeCount: all.length,
  };
}

/**
 * Reassembles a page's full stroke array from its inline strokes + ordered subcollection chunks.
 */
export function reassemblePageStrokesFromCloud(
  inlineStrokes: NotebookPage['strokes'] | undefined,
  chunks: Array<{ chunkIndex: number; strokes: NotebookPage['strokes'] }>,
): NotebookPage['strokes'] {
  const base = Array.isArray(inlineStrokes) ? [...inlineStrokes] : [];
  const sorted = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
  for (const ch of sorted) {
    if (Array.isArray(ch.strokes)) {
      base.push(...ch.strokes);
    }
  }
  return base;
}

export interface PageCloudBackupStatus {
  isComplete: boolean;
  omittedPdfBackground: boolean;
  omittedImageCount: number;
  localOnlyAudioCount: number;
  strokeChunkCount: number;
  totalStrokeCount: number;
}

/**
 * Evaluates whether a page can be backed up completely to Firestore or has heavy
 * local-only media (large PDF background >420KB, image >180KB, or local audio blobs).
 */
export function assessPageCloudBackupStatus(page: NotebookPage): PageCloudBackupStatus {
  const omittedPdfBackground = Boolean(
    page.pdfBackgroundDataUrl && page.pdfBackgroundDataUrl.length > 420_000,
  );
  const omittedImageCount = (page.objects || []).filter(
    (obj) => Boolean(obj.imageDataUrl && obj.imageDataUrl.length > 180_000),
  ).length;
  const localOnlyAudioCount = Array.isArray(page.audioRecordings) ? page.audioRecordings.length : 0;
  const split = splitPageStrokesForCloud(page.strokes);
  const isComplete = !omittedPdfBackground && omittedImageCount === 0 && localOnlyAudioCount === 0;
  return {
    isComplete,
    omittedPdfBackground,
    omittedImageCount,
    localOnlyAudioCount,
    strokeChunkCount: split.overflowChunks.length,
    totalStrokeCount: split.totalStrokeCount,
  };
}

export async function syncCourseToCloud(uid: string, course: CourseNotebook): Promise<void> {
  const courseId = sanitizeId(course.id, 'course');
  const path = `users/${uid}/courses/${courseId}`;
  const ref = doc(db, 'users', uid, 'courses', courseId);
  const todayLabel = getTodayHebrewLabel();

  const collectedPages = new Map<string, NotebookPage>();
  const registerPage = (p: NotebookPage): NotebookPage => {
    const safePageId = sanitizeId(p.id, 'page');
    const normalized: NotebookPage = {
      ...p,
      id: safePageId,
      title: clampStr(p.title, 180),
      bullets: (p.bullets || []).slice(0, 40).map((b) => clampStr(b, 500)),
      formula: clampStr(p.formula, 500),
      afterBullets: (p.afterBullets || []).slice(0, 40).map((b) => clampStr(b, 500)),
      insertedNotes: (p.insertedNotes || []).slice(0, 60).map((n) => clampStr(n, 800)),
      strokes: (p.strokes || []).slice(0, MAX_CLOUD_STROKES_PER_PAGE).map((s) => ({
        points: thinStrokePoints(s.points),
        color: clampStr(s.color || '#112A20', 24),
        width: Number(s.width || 2.4),
        ...(typeof s.opacity === 'number' ? { opacity: Number(s.opacity) } : {}),
        ...(typeof s.audioRecordingId === 'string' && s.audioRecordingId.trim()
          ? { audioRecordingId: clampStr(s.audioRecordingId.trim(), 64) }
          : {}),
        ...(typeof s.audioOffsetMs === 'number' && Number.isFinite(s.audioOffsetMs) && s.audioOffsetMs >= 0
          ? { audioOffsetMs: Math.round(s.audioOffsetMs) }
          : {}),
      })),
      cleanedShapes: (p.cleanedShapes || []).slice(0, 120),
      objects: (p.objects || []).slice(0, 60).map((obj) => {
        if (obj.imageDataUrl && obj.imageDataUrl.length > 180_000) {
          const { imageDataUrl: _omit, ...rest } = obj;
          return rest;
        }
        return obj;
      }),
      hasSimulation: Boolean(p.hasSimulation),
      isBlankReady: Boolean(p.isBlankReady),
      paperStyle: p.paperStyle || 'lined',
      ...(p.pdfSourceTitle ? { pdfSourceTitle: clampStr(p.pdfSourceTitle, 180) } : {}),
      ...(typeof p.pdfPageNumber === 'number' && p.pdfPageNumber >= 1
        ? { pdfPageNumber: Math.min(1000, Math.round(p.pdfPageNumber)) }
        : {}),
      ...(p.pdfExtractedText ? { pdfExtractedText: clampStr(p.pdfExtractedText, 3400) } : {}),
      ...(p.recognizedInkText ? { recognizedInkText: clampStr(p.recognizedInkText, 3400) } : {}),
      ...(Array.isArray(p.audioRecordings) && p.audioRecordings.length > 0
        ? {
            audioRecordings: p.audioRecordings.slice(0, 20).map((rec) => ({
              id: sanitizeId(rec.id, 'rec'),
              title: clampStr(rec.title, 120),
              createdAt: Number(rec.createdAt || Date.now()),
              durationMs: Math.max(0, Math.round(Number(rec.durationMs || 0))),
              mimeType: clampStr(rec.mimeType || 'audio/webm', 64),
              ...(typeof rec.strokeCount === 'number'
                ? { strokeCount: Math.max(0, Math.round(rec.strokeCount)) }
                : {}),
            })),
          }
        : {}),
      ...(p.pdfBackgroundDataUrl && p.pdfBackgroundDataUrl.length <= 420_000
        ? { pdfBackgroundDataUrl: p.pdfBackgroundDataUrl }
        : { pdfBackgroundDataUrl: undefined }),
      updatedAt: Number(p.updatedAt || Date.now()),
    };
    const prev = collectedPages.get(safePageId);
    if (!prev || normalized.strokes.length >= prev.strokes.length) {
      collectedPages.set(safePageId, normalized);
    }
    return normalized;
  };

  // Store lightweight summaries inside parent course doc; heavy ink & PDF backgrounds live in /pages/{pageId}
  const clampSummaryPage = (p: NonNullable<CourseNotebook['pages']>[number]) => {
    const norm = registerPage(p);
    return {
      id: norm.id,
      title: norm.title,
      bullets: norm.bullets.slice(0, 8),
      formula: norm.formula,
      afterBullets: norm.afterBullets.slice(0, 8),
      insertedNotes: norm.insertedNotes.slice(0, 10),
      strokes: [],
      cleanedShapes: [],
      hasSimulation: norm.hasSimulation,
      isBlankReady: norm.isBlankReady,
      paperStyle: norm.paperStyle,
      ...(norm.paperSettings ? { paperSettings: norm.paperSettings } : {}),
      ...(norm.visualTheme ? { visualTheme: norm.visualTheme } : {}),
      ...(norm.visualIntensity ? { visualIntensity: norm.visualIntensity } : {}),
      ...(norm.pdfSourceTitle ? { pdfSourceTitle: norm.pdfSourceTitle } : {}),
      ...(typeof norm.pdfPageNumber === 'number' ? { pdfPageNumber: norm.pdfPageNumber } : {}),
      updatedAt: norm.updatedAt,
    };
  };

  const clampedNotebooks = (course.notebooks || []).slice(0, 20).map((nb) => ({
    id: sanitizeId(nb.id, 'nb'),
    title: clampStr(nb.title, 120) || 'מחברת',
    coverKind: nb.coverKind || 'lectures',
    spineColor: clampStr(nb.spineColor, 24) || '#A8BA90',
    updatedDateLabel: clampStr(nb.updatedDateLabel, 60) || todayLabel,
    ...(nb.defaultPaperSettings ? { defaultPaperSettings: nb.defaultPaperSettings } : {}),
    activeTopicId: sanitizeId(nb.activeTopicId || nb.topics?.[0]?.id || 'topic', 'topic'),
    topics: (nb.topics || []).slice(0, 40).map((t) => ({
      id: sanitizeId(t.id, 'topic'),
      title: clampStr(t.title, 160) || 'נושא',
      tag: t.tag || 'בסיסי',
      pinned: Boolean(t.pinned),
      updatedDateLabel: clampStr(t.updatedDateLabel, 60) || todayLabel,
      activePageIndex: Number(t.activePageIndex || 0),
      pages: (t.pages || []).slice(0, 40).map(clampSummaryPage),
    })),
  }));

  const clampedMaterials = (course.materials || []).slice(0, 30).map((m) => ({
    id: sanitizeId(m.id, 'mat'),
    title: clampStr(m.title, 200),
    kind: m.kind || 'slides',
    summary: clampStr(m.summary, 1000),
    uploadedDateLabel: clampStr(m.uploadedDateLabel, 60),
  }));

  const safeCoverType: CourseNotebook['coverType'] =
    course.coverType === 'ml' ||
    course.coverType === 'os' ||
    course.coverType === 'opto' ||
    course.coverType === 'prob' ||
    course.coverType === 'custom'
      ? course.coverType
      : 'custom';

  const fields = stripUndefinedDeep({
    title: clampStr(course.title, 160) || 'מחברת',
    subtitle: clampStr(course.subtitle, 240),
    code: clampStr(course.code, 40),
    semester: clampStr(course.semester, 40),
    spineColor: clampStr(course.spineColor, 24),
    lastOpenedLabel: clampStr(course.lastOpenedLabel, 60),
    noteCount: Number(course.noteCount || 0),
    coverType: safeCoverType,
    lastLectureTitle: clampStr(course.lastLectureTitle, 240),
    progressPct: Number(course.progressPct || 0),
    currentPage: Number(course.currentPage || 1),
    totalPages: Number(course.totalPages || 1),
    audioDuration: clampStr(course.audioDuration, 32),
    slideTitle: clampStr(course.slideTitle, 200),
    slideBullets: (course.slideBullets || []).slice(0, 50).map((s) => clampStr(s, 400)),
    transcriptSnippet: clampStr(course.transcriptSnippet, 12000),
    handwrittenTitle: clampStr(course.handwrittenTitle, 200),
    handwrittenBullets: (course.handwrittenBullets || []).slice(0, 50).map((s) => clampStr(s, 400)),
    featuredFormula: clampStr(course.featuredFormula, 500),
    afterFormulaBullets: (course.afterFormulaBullets || []).slice(0, 50).map((s) => clampStr(s, 400)),
    hasRefractionSim: Boolean(course.hasRefractionSim),
    activePageIndex: Number(course.activePageIndex || 0),
    activeNotebookId: sanitizeId(course.activeNotebookId || clampedNotebooks[0]?.id || 'nb', 'nb'),
    pages: (course.pages || []).slice(0, 60).map(clampSummaryPage),
    notebooks: clampedNotebooks,
    materials: clampedMaterials,
    updatedAt: serverTimestamp(),
  });

  // Parent course document MUST be created/updated before writing /pages subcollection docs
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: courseId,
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, fields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return;
  }

  // Sync each distinct page into /users/{uid}/courses/{courseId}/pages/{pageId} when changed
  for (const [safePageId, pageData] of collectedPages.entries()) {
    const sigKey = `${uid}:${courseId}:${safePageId}`;
    const sig = computePageSignature(pageData);
    if (syncedPageSignatures.get(sigKey) === sig) continue;

    const pagePath = `users/${uid}/courses/${courseId}/pages/${safePageId}`;
    const pageRef = doc(db, 'users', uid, 'courses', courseId, 'pages', safePageId);
    const strokeSplit = splitPageStrokesForCloud(pageData.strokes);
    const pageFields = stripUndefinedDeep({
      title: pageData.title,
      bullets: pageData.bullets,
      formula: pageData.formula,
      afterBullets: pageData.afterBullets,
      insertedNotes: pageData.insertedNotes,
      strokes: strokeSplit.inlineStrokes,
      strokeChunkCount: strokeSplit.overflowChunks.length,
      totalStrokeCount: strokeSplit.totalStrokeCount,
      cleanedShapes: pageData.cleanedShapes,
      objects: Array.isArray(pageData.objects) ? pageData.objects : [],
      hasSimulation: Boolean(pageData.hasSimulation),
      isBlankReady: Boolean(pageData.isBlankReady),
      paperStyle: pageData.paperStyle || 'lined',
      ...(pageData.paperSettings ? { paperSettings: pageData.paperSettings } : {}),
      ...(pageData.visualTheme ? { visualTheme: pageData.visualTheme } : {}),
      ...(pageData.visualIntensity ? { visualIntensity: pageData.visualIntensity } : {}),
      blocks: Array.isArray(pageData.blocks) ? pageData.blocks.slice(0, 80) : [],
      cornellCue: clampStr(pageData.cornellCue || '', 2000),
      cornellSummary: clampStr(pageData.cornellSummary || '', 2000),
      ...(pageData.pdfSourceTitle ? { pdfSourceTitle: clampStr(pageData.pdfSourceTitle, 180) } : {}),
      ...(typeof pageData.pdfPageNumber === 'number' && pageData.pdfPageNumber >= 1
        ? { pdfPageNumber: Math.min(1000, Math.round(pageData.pdfPageNumber)) }
        : {}),
      ...(pageData.pdfExtractedText
        ? { pdfExtractedText: clampStr(pageData.pdfExtractedText, 3400) }
        : {}),
      ...(pageData.recognizedInkText
        ? { recognizedInkText: clampStr(pageData.recognizedInkText, 3400) }
        : {}),
      ...(Array.isArray(pageData.audioRecordings) && pageData.audioRecordings.length > 0
        ? { audioRecordings: pageData.audioRecordings.slice(0, 20) }
        : {}),
      ...(pageData.pdfBackgroundDataUrl && pageData.pdfBackgroundDataUrl.length <= 420_000
        ? { pdfBackgroundDataUrl: pageData.pdfBackgroundDataUrl }
        : {}),
      pageUpdatedAt: Number(pageData.updatedAt || Date.now()),
      updatedAt: serverTimestamp(),
    });

    try {
      const pageSnap = await getDoc(pageRef);
      const prevChunkCount = pageSnap.exists()
        ? Number((pageSnap.data() as { strokeChunkCount?: number }).strokeChunkCount || 0)
        : 0;
      if (!pageSnap.exists()) {
        await setDoc(pageRef, {
          id: safePageId,
          ownerId: uid,
          courseId,
          ...pageFields,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(pageRef, pageFields);
      }

      // Write overflow stroke chunks into /pages/{pageId}/strokeChunks/chunk-{idx}
      for (const chunk of strokeSplit.overflowChunks) {
        const chunkRef = doc(
          db,
          'users',
          uid,
          'courses',
          courseId,
          'pages',
          safePageId,
          'strokeChunks',
          chunk.chunkId,
        );
        const chunkSnap = await getDoc(chunkRef);
        const chunkPayload = stripUndefinedDeep({
          chunkIndex: chunk.chunkIndex,
          strokes: chunk.strokes,
          updatedAt: serverTimestamp(),
        });
        if (!chunkSnap.exists()) {
          await setDoc(chunkRef, {
            id: chunk.chunkId,
            ownerId: uid,
            courseId,
            pageId: safePageId,
            ...chunkPayload,
            createdAt: serverTimestamp(),
          });
        } else {
          await updateDoc(chunkRef, chunkPayload);
        }
      }

      // Prune stale overflow chunks if strokes were erased
      if (prevChunkCount > strokeSplit.overflowChunks.length) {
        for (let idx = strokeSplit.overflowChunks.length; idx < prevChunkCount; idx++) {
          try {
            await deleteDoc(
              doc(
                db,
                'users',
                uid,
                'courses',
                courseId,
                'pages',
                safePageId,
                'strokeChunks',
                `chunk-${idx}`,
              ),
            );
          } catch {
            // Ignore missing stale chunk
          }
        }
      }

      syncedPageSignatures.set(sigKey, sig);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pagePath);
    }
  }
}

export async function deleteCourseFromCloud(uid: string, courseId: string): Promise<void> {
  const safeId = sanitizeId(courseId, 'course');
  const path = `users/${uid}/courses/${safeId}`;
  try {
    // Cascade delete /pages and their /strokeChunks subcollections first
    try {
      const pagesQ = query(
        collection(db, 'users', uid, 'courses', safeId, 'pages'),
        where('ownerId', '==', uid),
      );
      const pagesSnap = await getDocs(pagesQ);
      for (const pDoc of pagesSnap.docs) {
        try {
          const chunksQ = query(
            collection(db, 'users', uid, 'courses', safeId, 'pages', pDoc.id, 'strokeChunks'),
            where('ownerId', '==', uid),
          );
          const chunksSnap = await getDocs(chunksQ);
          await Promise.all(chunksSnap.docs.map((c) => deleteDoc(c.ref)));
        } catch {
          // Proceed even if strokeChunks does not exist
        }
        await deleteDoc(pDoc.ref);
      }
    } catch {
      // Proceed with parent course deletion even if subcollection query fails
    }
    await deleteDoc(doc(db, 'users', uid, 'courses', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function decodeCloudDnaStore(
  data: Record<string, unknown>,
  prevVault: HandwritingDNAStore['dnaVault'] = [],
): HandwritingDNAStore {
  const fresh = createInitialDNAStore();
  const nextGlyphs: Record<string, GlyphDNA> = { ...fresh.glyphs };

  const rawGlyphs = (data.glyphs || {}) as Record<
    string,
    { char?: string; score?: number; status?: GlyphDNA['status']; isUserLearned?: boolean; variants?: CloudGlyphVariant[] }
  >;
  for (const [ch, g] of Object.entries(rawGlyphs)) {
    if (!g) continue;
    nextGlyphs[ch] = {
      char: g.char || ch,
      score: Number(g.score || 0),
      status: g.status || 'חזקה',
      isUserLearned: Boolean(g.isUserLearned),
      variants: Array.isArray(g.variants) ? g.variants.map(decodeVariant) : [],
    };
  }

  const nextPairs: Record<string, PairUnitDNA> = {};
  const rawPairs = (data.pairUnits || {}) as Record<
    string,
    { pair?: string; score?: number; createdAt?: number; variants?: CloudGlyphVariant[] }
  >;
  for (const [k, p] of Object.entries(rawPairs)) {
    if (!p) continue;
    nextPairs[k] = {
      pair: p.pair || k,
      score: Number(p.score || 85),
      createdAt: Number(p.createdAt || Date.now()),
      variants: Array.isArray(p.variants) ? p.variants.map(decodeVariant) : [],
    };
  }

  const nextWords: Record<string, WordUnitDNA> = {};
  const rawWords = (data.wordUnits || {}) as Record<
    string,
    { word?: string; score?: number; createdAt?: number; variants?: CloudGlyphVariant[] }
  >;
  for (const [k, w] of Object.entries(rawWords)) {
    if (!w) continue;
    nextWords[k] = {
      word: w.word || k,
      score: Number(w.score || 90),
      createdAt: Number(w.createdAt || Date.now()),
      variants: Array.isArray(w.variants) ? w.variants.map(decodeVariant) : [],
    };
  }

  const nextFormulas: NonNullable<HandwritingDNAStore['formulaUnits']> = {};
  const rawFormulas = (data.formulaUnits || {}) as Record<
    string,
    { key?: string; label?: string; createdAt?: number; variants?: CloudGlyphVariant[] }
  >;
  for (const [k, f] of Object.entries(rawFormulas)) {
    if (!f) continue;
    nextFormulas[k] = {
      key: f.key || k,
      label: f.label || k,
      createdAt: Number(f.createdAt || Date.now()),
      variants: Array.isArray(f.variants) ? f.variants.map(decodeVariant) : [],
    };
  }

  const rawUpdatedAt = data.updatedAt as { toMillis?: () => number } | number | undefined;
  const cloudUpdatedAtMs =
    typeof rawUpdatedAt === 'number'
      ? rawUpdatedAt
      : typeof rawUpdatedAt?.toMillis === 'function'
        ? rawUpdatedAt.toMillis()
        : 0;

  const nextStore = recomputeAdaptiveMetrics({
    glyphs: nextGlyphs,
    pairUnits: nextPairs,
    wordUnits: nextWords,
    formulaUnits: nextFormulas,
    styleDNA: (data.styleDNA as HandwritingDNAStore['styleDNA']) || { ...DEFAULT_STYLE_DNA },
    spacingMetrics:
      (data.spacingMetrics as HandwritingDNAStore['spacingMetrics']) || {
        ...DEFAULT_SPACING_METRICS,
      },
    referencePagesCount: Number(data.referencePagesCount || 0),
    taughtReferenceCharsCount: Number(data.taughtReferenceCharsCount || 0),
    lastDelta: null,
    dnaVault: prevVault,
  });
  return {
    ...nextStore,
    updatedAt: cloudUpdatedAtMs > 0 ? cloudUpdatedAtMs : nextStore.updatedAt,
  };
}

export function subscribeCloudWorkspace(
  uid: string,
  callbacks: {
    onWorkspaceData: (data: {
      exists: boolean;
      userName?: string;
      activeCourseId?: string;
      profile?: HandwritingProfile;
      documentContent?: ConvertedDocContent;
      solvedQuestionIds?: string[];
    }) => void;
    onDnaData: (exists: boolean, store?: HandwritingDNAStore) => void;
    onCoursesData: (courses: CourseNotebook[]) => void;
    onError?: (error: unknown) => void;
  },
  getVault: () => HandwritingDNAStore['dnaVault'],
): Unsubscribe {
  const userPath = `users/${uid}`;
  const dnaPath = `users/${uid}/dna/primary`;
  const coursesPath = `users/${uid}/courses`;
  const reportSnapshotError = (error: unknown, op: OperationType, path: string) => {
    console.warn(`Firestore snapshot warning (${op} ${path}):`, error);
    callbacks.onError?.(error);
  };

  const unsubUser = onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (!snap.exists()) {
        callbacks.onWorkspaceData({ exists: false });
        return;
      }
      const d = snap.data();
      callbacks.onWorkspaceData({
        exists: true,
        userName: typeof d.displayName === 'string' ? d.displayName : undefined,
        activeCourseId: typeof d.activeCourseId === 'string' ? d.activeCourseId : undefined,
        profile: d.profile as HandwritingProfile | undefined,
        documentContent: d.documentContent as ConvertedDocContent | undefined,
        solvedQuestionIds: Array.isArray(d.solvedQuestionIds) ? d.solvedQuestionIds : undefined,
      });
    },
    (error) => reportSnapshotError(error, OperationType.GET, userPath),
  );

  const unsubDna = onSnapshot(
    doc(db, 'users', uid, 'dna', 'primary'),
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (!snap.exists()) {
        callbacks.onDnaData(false);
        return;
      }
      callbacks.onDnaData(true, decodeCloudDnaStore(snap.data(), getVault()));
    },
    (error) => reportSnapshotError(error, OperationType.GET, dnaPath),
  );

  let latestCourses: CourseNotebook[] = [];
  let hasReceivedCoursesSnapshot = false;
  const pageUnsubs = new Map<string, Unsubscribe>();
  const coursePagesMap = new Map<string, Map<string, NotebookPage>>();

  const emitMergedCourses = () => {
    if (!hasReceivedCoursesSnapshot) return;
    if (latestCourses.length === 0) {
      callbacks.onCoursesData([]);
      return;
    }

    const merged = latestCourses.map((course) => {
      const courseId = sanitizeId(course.id, 'course');
      const subPages = coursePagesMap.get(courseId);

      const mergePage = (p: NotebookPage): NotebookPage => {
        const safePid = sanitizeId(p.id, 'page');
        const subDoc = subPages?.get(safePid);
        if (!subDoc) return p;
        return {
          ...p,
          ...subDoc,
          id: p.id,
          strokes:
            subDoc.strokes && subDoc.strokes.length > 0
              ? subDoc.strokes
              : p.strokes || [],
          cleanedShapes:
            subDoc.cleanedShapes && subDoc.cleanedShapes.length > 0
              ? subDoc.cleanedShapes
              : p.cleanedShapes || [],
          objects:
            Array.isArray(subDoc.objects)
              ? subDoc.objects
              : p.objects || [],
          pdfBackgroundDataUrl: subDoc.pdfBackgroundDataUrl || p.pdfBackgroundDataUrl,
          pdfSourceTitle: subDoc.pdfSourceTitle || p.pdfSourceTitle,
          pdfPageNumber: subDoc.pdfPageNumber ?? p.pdfPageNumber,
          pdfExtractedText: subDoc.pdfExtractedText || p.pdfExtractedText,
          recognizedInkText: subDoc.recognizedInkText || p.recognizedInkText,
          audioRecordings:
            Array.isArray(subDoc.audioRecordings) && subDoc.audioRecordings.length > 0
              ? subDoc.audioRecordings
              : p.audioRecordings,
        };
      };

      return {
        ...course,
        pages: (course.pages || []).map(mergePage),
        notebooks: (course.notebooks || []).map((nb) => ({
          ...nb,
          topics: (nb.topics || []).map((t) => ({
            ...t,
            pages: (t.pages || []).map(mergePage),
          })),
        })),
      };
    });

    callbacks.onCoursesData(merged);
  };

  const coursesQ = query(
    collection(db, 'users', uid, 'courses'),
    where('ownerId', '==', uid),
  );

  const unsubCourses = onSnapshot(
    coursesQ,
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      hasReceivedCoursesSnapshot = true;

      if (snap.empty) {
        for (const unsub of pageUnsubs.values()) unsub();
        pageUnsubs.clear();
        coursePagesMap.clear();
        latestCourses = [];
        callbacks.onCoursesData([]);
        return;
      }

      latestCourses = snap.docs.map((docSnap) => docSnap.data() as CourseNotebook);
      const activeCourseIds = new Set(latestCourses.map((c) => sanitizeId(c.id, 'course')));

      // Clean up page listeners for removed courses
      for (const [cid, unsub] of pageUnsubs.entries()) {
        if (!activeCourseIds.has(cid)) {
          unsub();
          pageUnsubs.delete(cid);
          coursePagesMap.delete(cid);
        }
      }

      // Subscribe to /pages subcollection for each active course
      for (const courseId of activeCourseIds) {
        if (pageUnsubs.has(courseId)) continue;
        const pagesPath = `users/${uid}/courses/${courseId}/pages`;
        const pagesQ = query(
          collection(db, 'users', uid, 'courses', courseId, 'pages'),
          where('ownerId', '==', uid),
        );
        const unsubPages = onSnapshot(
          pagesQ,
          (pagesSnap) => {
            if (pagesSnap.metadata.hasPendingWrites) return;
            const nextMap = new Map<string, NotebookPage>();
            const chunkedPagesToHydrate: Array<{ pageId: string; inlineStrokes: NotebookPage['strokes'] }> = [];
            pagesSnap.docs.forEach((pDoc) => {
              const d = pDoc.data();
              const pageId = sanitizeId(String(d.id || pDoc.id), 'page');
              const inlineStrokes: NotebookPage['strokes'] = Array.isArray(d.strokes) ? d.strokes : [];
              const hydrated: NotebookPage = {
                id: pageId,
                title: typeof d.title === 'string' ? d.title : '',
                bullets: Array.isArray(d.bullets) ? d.bullets : [],
                formula: typeof d.formula === 'string' ? d.formula : '',
                afterBullets: Array.isArray(d.afterBullets) ? d.afterBullets : [],
                insertedNotes: Array.isArray(d.insertedNotes) ? d.insertedNotes : [],
                strokes: inlineStrokes,
                cleanedShapes: Array.isArray(d.cleanedShapes) ? d.cleanedShapes : [],
                ...(Array.isArray(d.objects)
                  ? { objects: d.objects as NotebookPage['objects'] }
                  : {}),
                hasSimulation: Boolean(d.hasSimulation),
                isBlankReady: Boolean(d.isBlankReady),
                paperStyle:
                  d.paperStyle === 'grid' ||
                  d.paperStyle === 'dotted' ||
                  d.paperStyle === 'cornell' ||
                  d.paperStyle === 'millimeter' ||
                  d.paperStyle === 'blank'
                    ? d.paperStyle
                    : 'lined',
                ...(d.paperSettings && typeof d.paperSettings === 'object'
                  ? { paperSettings: d.paperSettings as NotebookPage['paperSettings'] }
                  : {}),
                ...(d.visualTheme === 'warm-editorial' ||
                d.visualTheme === 'pastel-calm' ||
                d.visualTheme === 'classic-ink'
                  ? { visualTheme: d.visualTheme }
                  : {}),
                ...(d.visualIntensity === 'minimal' ||
                d.visualIntensity === 'balanced' ||
                d.visualIntensity === 'rich'
                  ? { visualIntensity: d.visualIntensity }
                  : {}),
                ...(Array.isArray(d.blocks)
                  ? { blocks: d.blocks as NotebookPage['blocks'] }
                  : {}),
                ...(typeof d.cornellCue === 'string' ? { cornellCue: d.cornellCue } : {}),
                ...(typeof d.cornellSummary === 'string' ? { cornellSummary: d.cornellSummary } : {}),
                ...(typeof d.pdfBackgroundDataUrl === 'string' && d.pdfBackgroundDataUrl
                  ? { pdfBackgroundDataUrl: d.pdfBackgroundDataUrl }
                  : {}),
                ...(typeof d.pdfSourceTitle === 'string' && d.pdfSourceTitle
                  ? { pdfSourceTitle: d.pdfSourceTitle }
                  : {}),
                ...(typeof d.pdfPageNumber === 'number' ? { pdfPageNumber: d.pdfPageNumber } : {}),
                ...(typeof d.pdfExtractedText === 'string' && d.pdfExtractedText
                  ? { pdfExtractedText: d.pdfExtractedText }
                  : {}),
                updatedAt: Number(d.pageUpdatedAt || Date.now()),
              };
              nextMap.set(pageId, hydrated);
              syncedPageSignatures.set(`${uid}:${courseId}:${pageId}`, computePageSignature(hydrated));
              if (typeof d.strokeChunkCount === 'number' && d.strokeChunkCount > 0) {
                chunkedPagesToHydrate.push({ pageId, inlineStrokes });
              }
            });
            coursePagesMap.set(courseId, nextMap);
            emitMergedCourses();

            // Hydrate overflow stroke chunks asynchronously so pages with >300 strokes restore 100% of their ink
            if (chunkedPagesToHydrate.length > 0) {
              void Promise.all(
                chunkedPagesToHydrate.map(async ({ pageId, inlineStrokes }) => {
                  try {
                    const chunksQ = query(
                      collection(db, 'users', uid, 'courses', courseId, 'pages', pageId, 'strokeChunks'),
                      where('ownerId', '==', uid),
                    );
                    const chunksSnap = await getDocs(chunksQ);
                    const chunks = chunksSnap.docs.map((cDoc) => {
                      const cd = cDoc.data();
                      return {
                        chunkIndex: Number(cd.chunkIndex || 0),
                        strokes: Array.isArray(cd.strokes) ? (cd.strokes as NotebookPage['strokes']) : [],
                      };
                    });
                    const fullStrokes = reassemblePageStrokesFromCloud(inlineStrokes, chunks);
                    const currentCourseMap = coursePagesMap.get(courseId);
                    const currentPage = currentCourseMap?.get(pageId);
                    if (currentCourseMap && currentPage) {
                      const updatedPage: NotebookPage = { ...currentPage, strokes: fullStrokes };
                      currentCourseMap.set(pageId, updatedPage);
                      syncedPageSignatures.set(
                        `${uid}:${courseId}:${pageId}`,
                        computePageSignature(updatedPage),
                      );
                    }
                  } catch {
                    // Keep inline strokes if chunk read fails transiently
                  }
                }),
              ).then(() => {
                emitMergedCourses();
              });
            }
          },
          (error) => reportSnapshotError(error, OperationType.LIST, pagesPath),
        );
        pageUnsubs.set(courseId, unsubPages);
      }

      emitMergedCourses();
    },
    (error) => reportSnapshotError(error, OperationType.LIST, coursesPath),
  );

  return () => {
    unsubUser();
    unsubDna();
    unsubCourses();
    for (const unsub of pageUnsubs.values()) {
      unsub();
    }
    pageUnsubs.clear();
  };
}

export async function syncEncryptedVaultToCloud(
  uid: string,
  envelope: EncryptedVaultEnvelope,
): Promise<void> {
  const path = `users/${uid}/vault/private_agent`;
  const ref = doc(db, 'users', uid, 'vault', 'private_agent');

  const fields = {
    version: 1,
    alg: clampStr(envelope.alg || 'AES-GCM-256', 24),
    kdf: clampStr(envelope.kdf || 'PBKDF2-SHA256', 24),
    iterations: Math.min(1_000_000, Math.max(100_000, Number(envelope.iterations || 210_000))),
    saltB64: clampStr(envelope.saltB64, 128),
    ivB64: clampStr(envelope.ivB64, 64),
    ciphertextB64: clampStr(envelope.ciphertextB64, 200_000),
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, fields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeEncryptedVault(
  uid: string,
  onVaultEnvelope: (envelope: EncryptedVaultEnvelope | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const path = `users/${uid}/vault/private_agent`;
  return onSnapshot(
    doc(db, 'users', uid, 'vault', 'private_agent'),
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (!snap.exists()) {
        onVaultEnvelope(null);
        return;
      }
      const d = snap.data();
      if (
        typeof d.saltB64 === 'string' &&
        typeof d.ivB64 === 'string' &&
        typeof d.ciphertextB64 === 'string'
      ) {
        onVaultEnvelope({
          version: 1,
          alg: 'AES-GCM-256',
          kdf: 'PBKDF2-SHA256',
          iterations: Number(d.iterations || 210_000),
          saltB64: d.saltB64,
          ivB64: d.ivB64,
          ciphertextB64: d.ciphertextB64,
        });
      }
    },
    (error) => {
      console.warn(`Firestore vault snapshot warning (${path}):`, error);
      onError?.(error);
    },
  );
}
