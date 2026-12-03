import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';
import { getAnalytics, isSupported as isAnalyticsSupported, logEvent, type Analytics } from 'firebase/analytics';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfigJson from '../firebase-applet-config.json';

const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env || {};

const resolvedFirebaseConfig = {
  ...firebaseConfigJson,
  apiKey: metaEnv.VITE_FIREBASE_API_KEY || firebaseConfigJson.apiKey,
  authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigJson.authDomain,
  projectId: metaEnv.VITE_FIREBASE_PROJECT_ID || firebaseConfigJson.projectId,
  storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigJson.storageBucket,
  messagingSenderId:
    metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfigJson.messagingSenderId,
  appId: metaEnv.VITE_FIREBASE_APP_ID || firebaseConfigJson.appId,
};

export const firebaseApp: FirebaseApp = initializeApp(resolvedFirebaseConfig);
const app = firebaseApp;

export const db = getFirestore(
  app,
  metaEnv.VITE_FIREBASE_DATABASE_ID || firebaseConfigJson.firestoreDatabaseId,
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Optional Firebase App Check (Fraud Defense / reCAPTCHA Enterprise) + Debug Token support
let appCheckInstance: AppCheck | null = null;
const configuredRecaptchaKey = (
  metaEnv.VITE_FIREBASE_APPCHECK_SITE_KEY ||
  firebaseConfigJson.recaptchaSiteKey ||
  ''
).trim();
const configuredDebugToken = (metaEnv.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN || '').trim();

const isProdBuild = Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD);

if (typeof window !== 'undefined') {
  if (configuredDebugToken) {
    (
      self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }
    ).FIREBASE_APPCHECK_DEBUG_TOKEN =
      configuredDebugToken === 'true' ? true : configuredDebugToken;
  } else if (
    !isProdBuild &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    configuredRecaptchaKey
  ) {
    (
      self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }
    ).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }

  if (configuredRecaptchaKey) {
    try {
      appCheckInstance = initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(configuredRecaptchaKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch {
      // Keep app functional if App Check fails to bootstrap in restricted browser environments
      appCheckInstance = null;
    }
  } else if (isProdBuild) {
    console.warn(
      '[Ketav-Li Security] Firebase App Check is not configured in production (VITE_FIREBASE_APPCHECK_SITE_KEY missing).',
    );
  }
}

export function isAppCheckActive(): boolean {
  return appCheckInstance !== null;
}

// Lazy singleton for Firebase AI Logic Hybrid Inference SDK (`firebase/ai`)
let firebaseAiInstance: AI | null = null;

export function getFirebaseAiInstance(): AI | null {
  if (firebaseAiInstance) return firebaseAiInstance;
  try {
    firebaseAiInstance = getAI(firebaseApp, {
      backend: new GoogleAIBackend(),
    });
    return firebaseAiInstance;
  } catch {
    return null;
  }
}

// Privacy-First Analytics Consent Gate: NEVER activate Analytics without explicit user opt-in
const ANALYTICS_CONSENT_KEY = 'ketavli_analytics_consent_v1';
export type AnalyticsConsentStatus = 'granted' | 'denied' | 'unset';

let analyticsInstance: Analytics | null = null;
const configuredMeasurementId = (
  metaEnv.VITE_FIREBASE_MEASUREMENT_ID ||
  firebaseConfigJson.measurementId ||
  ''
).trim();

export function getAnalyticsConsent(): AnalyticsConsentStatus {
  if (typeof window === 'undefined') return 'unset';
  try {
    const val = window.localStorage.getItem(ANALYTICS_CONSENT_KEY);
    if (val === 'granted' || val === 'denied') return val;
    return 'unset';
  } catch {
    return 'unset';
  }
}

function bootstrapAnalyticsIfConsented(): void {
  if (
    typeof window === 'undefined' ||
    !configuredMeasurementId ||
    analyticsInstance ||
    getAnalyticsConsent() !== 'granted'
  ) {
    return;
  }
  void isAnalyticsSupported()
    .then((supported) => {
      if (supported && getAnalyticsConsent() === 'granted') {
        analyticsInstance = getAnalytics(app);
      }
    })
    .catch(() => {
      analyticsInstance = null;
    });
}

export function setAnalyticsConsent(granted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ANALYTICS_CONSENT_KEY, granted ? 'granted' : 'denied');
  } catch {
    // Ignore storage errors
  }
  if (granted) {
    bootstrapAnalyticsIfConsented();
  } else {
    analyticsInstance = null;
  }
}

// Only bootstrap on startup if the user has previously granted explicit consent
bootstrapAnalyticsIfConsented();

export function trackAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>,
): void {
  if (!analyticsInstance || getAnalyticsConsent() !== 'granted') return;
  try {
    logEvent(analyticsInstance, eventName, params);
  } catch {
    // Ignore analytics errors (e.g., ad blockers)
  }
}

// Note: Avoid unauthenticated Firestore probes on startup (firestore.rules locks all paths to verified owners).

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
