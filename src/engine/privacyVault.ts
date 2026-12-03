import { getCurrentLanguage, translateBilingual, type AppLanguage } from '../i18n/LanguageContext';
import { isConceptDueForSpacedReview, type StudyMasteryStore } from './studyMastery';
import type { PersonalAiMemoryStore } from './personalAiMemory';

export type ExplanationStylePref = 'step-by-step' | 'visual-intuition' | 'concise-math' | 'socratic';
export type StudyPacePref = 'relaxed' | 'balanced' | 'intensive';

export interface AgentLearningProfile {
  explanationStyle: ExplanationStylePref;
  studyPace: StudyPacePref;
  customTutorNote: string;
  updatedAt: number;
}

export interface EncryptedVaultEnvelope {
  version: 1;
  alg: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export interface PrivateAgentVaultSecretPayload {
  schema: 'ketavli-private-agent-v1';
  savedAt: number;
  agentProfile: AgentLearningProfile;
  studyMastery: StudyMasteryStore;
  personalMemory?: PersonalAiMemoryStore;
}

const AGENT_PROFILE_KEY = 'ketavli_agent_learning_profile_v1';
const LOCAL_VAULT_ENVELOPE_KEY = 'ketavli_e2ee_vault_envelope_v1';
const PBKDF2_ITERATIONS = 210_000;

export const DEFAULT_AGENT_LEARNING_PROFILE: AgentLearningProfile = {
  explanationStyle: 'step-by-step',
  studyPace: 'balanced',
  customTutorNote: '',
  updatedAt: Date.now(),
};

export function loadAgentLearningProfile(): AgentLearningProfile {
  if (typeof window === 'undefined') return { ...DEFAULT_AGENT_LEARNING_PROFILE };
  try {
    const raw = window.localStorage.getItem(AGENT_PROFILE_KEY);
    if (!raw) return { ...DEFAULT_AGENT_LEARNING_PROFILE };
    const parsed = JSON.parse(raw) as Partial<AgentLearningProfile>;
    return {
      explanationStyle: parsed.explanationStyle || 'step-by-step',
      studyPace: parsed.studyPace || 'balanced',
      customTutorNote: typeof parsed.customTutorNote === 'string' ? parsed.customTutorNote.slice(0, 240) : '',
      updatedAt: Number(parsed.updatedAt || Date.now()),
    };
  } catch {
    return { ...DEFAULT_AGENT_LEARNING_PROFILE };
  }
}

export function saveAgentLearningProfile(profile: AgentLearningProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AGENT_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage issues
  }
}

export function loadLocalVaultEnvelope(): EncryptedVaultEnvelope | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_VAULT_ENVELOPE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EncryptedVaultEnvelope>;
    if (
      parsed.version === 1 &&
      typeof parsed.saltB64 === 'string' &&
      typeof parsed.ivB64 === 'string' &&
      typeof parsed.ciphertextB64 === 'string'
    ) {
      return parsed as EncryptedVaultEnvelope;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLocalVaultEnvelope(envelope: EncryptedVaultEnvelope | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!envelope) {
      window.localStorage.removeItem(LOCAL_VAULT_ENVELOPE_KEY);
    } else {
      window.localStorage.setItem(LOCAL_VAULT_ENVELOPE_KEY, JSON.stringify(envelope));
    }
  } catch {
    // Ignore storage issues
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(passphrase: string, saltBytes: Uint8Array, iterations: number): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      translateBilingual(
        'הדפדפן אינו תומך בהצפנת Web Crypto מקומית.',
        'Your browser does not support local Web Crypto encryption.',
      ),
    );
  }
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const saltBuffer = saltBytes.buffer.slice(
    saltBytes.byteOffset,
    saltBytes.byteOffset + saltBytes.byteLength,
  ) as ArrayBuffer;
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function clearPlaintextVaultMirror(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AGENT_PROFILE_KEY);
    window.localStorage.removeItem('ketavli_study_mastery_v1');
  } catch {
    // Ignore storage issues
  }
}

/**
 * Zero-Knowledge client-side encryption (AES-256-GCM + PBKDF2-SHA256).
 * Neither passphrase nor plaintext payload ever leaves the browser unencrypted.
 */
export async function encryptVaultPayload(
  passphrase: string,
  payload: PrivateAgentVaultSecretPayload,
): Promise<EncryptedVaultEnvelope> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 8) {
    throw new Error(
      translateBilingual(
        'קוד הפרטיות חייב להכיל לפחות 8 תווים.',
        'The privacy passphrase must contain at least 8 characters.',
      ),
    );
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPass, salt, PBKDF2_ITERATIONS);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encryptedBuf = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return {
    version: 1,
    alg: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(encryptedBuf)),
  };
}

export async function decryptVaultPayload(
  passphrase: string,
  envelope: EncryptedVaultEnvelope,
): Promise<PrivateAgentVaultSecretPayload> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error(
      translateBilingual('הזינו את קוד הכספת האישי.', 'Enter your personal vault passphrase.'),
    );
  }

  try {
    const salt = base64ToBytes(envelope.saltB64);
    const iv = base64ToBytes(envelope.ivB64);
    const ciphertext = base64ToBytes(envelope.ciphertextB64);
    const key = await deriveAesKey(cleanPass, salt, envelope.iterations || PBKDF2_ITERATIONS);
    const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
    const cipherBuf = ciphertext.buffer.slice(
      ciphertext.byteOffset,
      ciphertext.byteOffset + ciphertext.byteLength,
    ) as ArrayBuffer;
    const decryptedBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(ivBuf) },
      key,
      cipherBuf,
    );
    const parsed = JSON.parse(new TextDecoder().decode(decryptedBuf)) as PrivateAgentVaultSecretPayload;
    if (!parsed || parsed.schema !== 'ketavli-private-agent-v1') {
      throw new Error(
        translateBilingual('מבנה כספת לא מזוהה.', 'Unrecognized vault structure.'),
      );
    }
    return parsed;
  } catch {
    throw new Error(
      translateBilingual(
        'קוד הפרטיות שגוי או שהכספת אינה תואמת לקוד שהוזן.',
        'Incorrect passphrase or vault does not match the entered passphrase.',
      ),
    );
  }
}

export function getExplanationStyleLabel(
  style: ExplanationStylePref,
  langOverride?: AppLanguage,
): string {
  const isEn = (langOverride ?? getCurrentLanguage()) === 'en';
  switch (style) {
    case 'step-by-step':
      return isEn ? 'Structured step-by-step' : 'צעד אחר צעד מסודר';
    case 'visual-intuition':
      return isEn ? 'Intuition & concrete example' : 'אינטואיציה ודוגמה מוחשית';
    case 'concise-math':
      return isEn ? 'Concise & mathematically rigorous' : 'תמציתי ומדויק מתמטית';
    case 'socratic':
      return isEn ? 'Socratic — guided questions' : 'סוקרטי — הנחיה בשאלות';
    default:
      return isEn ? 'Step-by-step' : 'צעד אחר צעד';
  }
}

export function getStudyPaceLabel(pace: StudyPacePref, langOverride?: AppLanguage): string {
  const isEn = (langOverride ?? getCurrentLanguage()) === 'en';
  switch (pace) {
    case 'relaxed':
      return isEn ? 'Calm & deep' : 'רגוע ומעמיק';
    case 'intensive':
      return isEn ? 'Intensive exam prep' : 'מרוכז לקראת מבחן';
    default:
      return isEn ? 'Balanced' : 'מאוזן';
  }
}

/**
 * Derives human-readable insights from the student's practice error history and mastery score,
 * forming the adaptive personal memory of their tutor agent.
 */
export function summarizeAgentMemoryInsights(
  studyMastery: StudyMasteryStore,
  langOverride?: AppLanguage,
): {
  weakConcepts: string[];
  topErrorPatterns: string[];
  masteryOverview: string;
} {
  const activeLang = langOverride ?? getCurrentLanguage();
  const isEn = activeLang === 'en';
  const now = Date.now();
  const weakList = (studyMastery.weakConcepts || [])
    .filter((w) => isConceptDueForSpacedReview(w, now))
    .sort((a, b) => {
      if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
      return b.mistakeCount - a.mistakeCount;
    })
    .slice(0, 4)
    .map((w) => w.concept);

  const errorCounts = {
    units: 0,
    algebra: 0,
    substitution: 0,
    concept: 0,
    incomplete: 0,
  };
  for (const w of studyMastery.weakConcepts || []) {
    if (w.errorType in errorCounts) {
      errorCounts[w.errorType as keyof typeof errorCounts] += w.mistakeCount;
    }
  }

  const patternLabels: Record<keyof typeof errorCounts, string> = isEn
    ? {
        units: 'Units / radians vs. degrees confusion',
        algebra: 'Algebraic manipulation & isolating variables',
        substitution: 'Incorrect value substitution in formulas',
        concept: 'Choosing the right theorem or formula',
        incomplete: 'Stopping before the final calculation',
      }
    : {
        units: 'בלבול יחידות / רדיאנים ומעלות',
        algebra: 'מעברי אלגברה ובידוד נעלם',
        substitution: 'הצבת נתונים שגויה בנוסחה',
        concept: 'בחירת משפט או נוסחה מתאימה',
        incomplete: 'עצירה לפני השלמת החישוב הסופי',
      };

  const topErrorPatterns = (Object.entries(errorCounts) as Array<[keyof typeof errorCounts, number]>)
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([key]) => patternLabels[key]);

  const courseEntries = Object.values(studyMastery.courses || {});
  const totalAttempts = courseEntries.reduce((sum, c) => sum + (c.attempts || 0), 0);
  const masteryOverview =
    courseEntries.length > 0
      ? translateBilingual(
          `מעקב פעיל ב-${courseEntries.length} קורסים · ${totalAttempts} ניסיונות תרגול ו-${studyMastery.totalFlashcardsReviewed || 0} כרטיסיות`,
          `Active tracking in ${courseEntries.length} courses · ${totalAttempts} practice attempts & ${studyMastery.totalFlashcardsReviewed || 0} flashcards`,
          activeLang,
        )
      : translateBilingual(
          'הסוכן מתחיל ללמוד את הרגלי החשיבה שלך מהשאלה הראשונה',
          'The agent starts learning your reasoning habits from the very first question',
          activeLang,
        );

  return {
    weakConcepts: weakList,
    topErrorPatterns,
    masteryOverview,
  };
}
