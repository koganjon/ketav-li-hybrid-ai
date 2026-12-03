/**
 * Phase B — INK-LM Privacy-Safe, Opt-In Academic Dataset Infrastructure
 *
 * Strictly enforces:
 *  1. Explicit Informed Consent: defaults to `optInAcademicDatasetConsent: false`.
 *     Private notebooks and handwriting profiles are NEVER exported or used for model
 *     training without explicit, revocable user consent.
 *  2. Automatic PII Redaction: scrubs emails, phone numbers, national IDs, and UIDs
 *     before any example enters the JSONL pipeline.
 *  3. Skeptical Mathematical Verification Gate: blocks unverified or false mathematical
 *     claims (e.g. d/dx sin(x) = -cos(x), inverted Snell's law) from entering SFT training data.
 *  4. Handwriting DNA Protection: strictly forbids raw stroke arrays / GlyphVariants
 *     from entering LLM training datasets — Handwriting DNA remains independent & private.
 *  5. Cloud-Agnostic JSONL output compatible with Unsloth, Axolotl, LLaMA-Factory, and TRL.
 */

import {
  redactPersonalIdentifiers,
  verifyUserCorrectionClaim,
} from './inkReasoningPipeline';

export type DatasetLicenseTag =
  | 'CC-BY-4.0'
  | 'MIT'
  | 'Apache-2.0'
  | 'KetavLi-Synthetic-Verified'
  | 'KetavLi-OptIn-Anonymized';

export interface DatasetConsentRecord {
  optInAcademicDatasetConsent: boolean;
  consentVersion: string;
  grantedAtIso?: string;
}

export const DEFAULT_DATASET_CONSENT: DatasetConsentRecord = {
  optInAcademicDatasetConsent: false,
  consentVersion: 'v1.0',
};

export interface RawAcademicTrainingExample {
  id: string;
  domain: 'math' | 'physics' | 'ee' | 'linear-algebra' | 'handwriting-recovery' | 'rag-citation';
  language: 'he' | 'en';
  license: DatasetLicenseTag;
  sourceOrigin: 'public-open-license' | 'synthetic-verified' | 'user-opt-in';
  systemPrompt?: string;
  userPrompt: string;
  assistantAnswer: string;
  rejectedAnswer?: string; // Optional for DPO preference pairs
  rawStrokes?: unknown; // Explicitly forbidden — must never be exported!
}

export interface SftJsonlRecord {
  id: string;
  domain: string;
  language: 'he' | 'en';
  license: DatasetLicenseTag;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
}

export interface DpoJsonlRecord {
  id: string;
  domain: string;
  language: 'he' | 'en';
  license: DatasetLicenseTag;
  prompt: string;
  chosen: string;
  rejected: string;
}

export interface DatasetExportResult {
  exportedSftCount: number;
  exportedDpoCount: number;
  blockedForMissingConsent: number;
  blockedForMathMisconception: number;
  blockedForForbiddenRawDNA: number;
  piiScrubbedCount: number;
  sftJsonl: string;
  dpoJsonl: string;
  manifest: {
    schemaVersion: string;
    generatedAt: string;
    totalAccepted: number;
    licenseBreakdown: Record<string, number>;
    cloudAgnosticFormat: 'openai-messages-jsonl + trl-dpo-jsonl';
  };
}

const DEFAULT_INK_LM_SYSTEM_PROMPT_HE =
  'אתה INK-LM, מורה פרטי אקדמי דו-לשוני (עברית ואנגלית) בכתב-לי. פתור בעיות שלב-אחר-שלב, הבחן במפורש בין הוכחה מתמטית פורמלית לבדיקה מספרית, ואמת כל טענה לפני אישורה.';
const DEFAULT_INK_LM_SYSTEM_PROMPT_EN =
  'You are INK-LM, a rigorous bilingual academic tutor inside Ketav-Li. Solve problems step-by-step, distinguish formal mathematical proofs from numerical sanity checks, and verify all mathematical claims.';

/**
 * Checks whether a string still contains residual personal identifiers after scrubbing.
 */
export function containsResidualPii(text: string): boolean {
  return (
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text) ||
    /\b(?:\+?972|0)[-\s]?(?:5\d|[23489])[-\s]?\d{3}[-\s]?\d{4}\b/.test(text) ||
    /\b\d{9}\b/.test(text)
  );
}

/**
 * Sanitizes, verifies, and exports academic training examples into Cloud-Agnostic
 * SFT JSONL and DPO JSONL formats while enforcing informed consent, PII scrubbing,
 * mathematical soundness, and Handwriting DNA isolation.
 */
export function buildPrivacySafeInkLmDataset(
  examples: RawAcademicTrainingExample[],
  consent: DatasetConsentRecord = DEFAULT_DATASET_CONSENT,
): DatasetExportResult {
  const sftRecords: SftJsonlRecord[] = [];
  const dpoRecords: DpoJsonlRecord[] = [];
  const licenseBreakdown: Record<string, number> = {};

  let blockedForMissingConsent = 0;
  let blockedForMathMisconception = 0;
  let blockedForForbiddenRawDNA = 0;
  let piiScrubbedCount = 0;

  for (const ex of examples) {
    // 1. Strict Handwriting DNA Isolation: NEVER allow raw stroke data into LLM training files
    if (ex.rawStrokes !== undefined && ex.rawStrokes !== null) {
      blockedForForbiddenRawDNA++;
      continue;
    }

    // 2. Strict Informed Consent Gate for any user-contributed example
    if (ex.sourceOrigin === 'user-opt-in' && !consent.optInAcademicDatasetConsent) {
      blockedForMissingConsent++;
      continue;
    }

    // 3. Scrub PII from prompt, chosen answer, and rejected answer
    const safeUser = redactPersonalIdentifiers(ex.userPrompt).trim();
    const safeAssistant = redactPersonalIdentifiers(ex.assistantAnswer).trim();
    const safeRejected = ex.rejectedAnswer
      ? redactPersonalIdentifiers(ex.rejectedAnswer).trim()
      : undefined;

    if (
      safeUser !== ex.userPrompt.trim() ||
      safeAssistant !== ex.assistantAnswer.trim() ||
      (ex.rejectedAnswer && safeRejected !== ex.rejectedAnswer.trim())
    ) {
      piiScrubbedCount++;
    }

    if (!safeUser || !safeAssistant) continue;
    if (containsResidualPii(safeUser) || containsResidualPii(safeAssistant)) {
      continue;
    }

    // 4. Skeptical Mathematical Verification Gate on the assistant's chosen answer
    // Never train INK-LM on false mathematical formulas!
    const mathCheck = verifyUserCorrectionClaim(safeAssistant);
    if (!mathCheck.accepted) {
      blockedForMathMisconception++;
      continue;
    }

    const systemContent =
      ex.systemPrompt?.trim() ||
      (ex.language === 'en' ? DEFAULT_INK_LM_SYSTEM_PROMPT_EN : DEFAULT_INK_LM_SYSTEM_PROMPT_HE);

    sftRecords.push({
      id: ex.id,
      domain: ex.domain,
      language: ex.language,
      license: ex.license,
      messages: [
        { role: 'system', content: systemContent },
        { role: 'user', content: safeUser },
        { role: 'assistant', content: safeAssistant },
      ],
    });

    if (safeRejected && safeRejected !== safeAssistant) {
      dpoRecords.push({
        id: `${ex.id}-dpo`,
        domain: ex.domain,
        language: ex.language,
        license: ex.license,
        prompt: safeUser,
        chosen: safeAssistant,
        rejected: safeRejected,
      });
    }

    licenseBreakdown[ex.license] = (licenseBreakdown[ex.license] || 0) + 1;
  }

  return {
    exportedSftCount: sftRecords.length,
    exportedDpoCount: dpoRecords.length,
    blockedForMissingConsent,
    blockedForMathMisconception,
    blockedForForbiddenRawDNA,
    piiScrubbedCount,
    sftJsonl: sftRecords.map((r) => JSON.stringify(r)).join('\n'),
    dpoJsonl: dpoRecords.map((r) => JSON.stringify(r)).join('\n'),
    manifest: {
      schemaVersion: 'ink-lm-dataset-v1',
      generatedAt: new Date().toISOString(),
      totalAccepted: sftRecords.length,
      licenseBreakdown,
      cloudAgnosticFormat: 'openai-messages-jsonl + trl-dpo-jsonl',
    },
  };
}
