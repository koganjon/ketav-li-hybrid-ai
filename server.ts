import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  ScopedPrivacyCache,
  classifyAcademicQuery,
  redactPersonalIdentifiers,
  sanitizePayloadForExternalModel,
  selectOptimalModelTier,
} from './src/engine/inkReasoningPipeline';
import {
  DailyAiQuotaGuard,
  loadAiDailyQuotaConfigFromEnv,
  type AiQuotaTier,
} from './src/engine/aiQuotaGuard';
import {
  createDistributedStateStoreFromEnv,
  isSafePublicHttpsUrl,
} from './src/engine/distributedStore';

dotenv.config();

const distributedStore = createDistributedStateStoreFromEnv(process.env);
const notebookChatScopedCache = new ScopedPrivacyCache<Record<string, unknown>>(200);
const dailyQuotaGuard = new DailyAiQuotaGuard(loadAiDailyQuotaConfigFromEnv(process.env));
const REDIS_CHAT_CACHE_TTL_SEC = 30 * 60;
const telemetryRateBuckets = new Map<string, number[]>();

function buildScopedRedisCacheKey(userScopeId: string, queryKey: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${userScopeId}::${queryKey}`)
    .digest('hex')
    .slice(0, 40);
  return `ketavli:chatcache:v1:${hash}`;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_MEDIA_B64_CHARS = 19 * 1024 * 1024; // ~14MB binary payload ceiling

let cachedAdminAuth: ReturnType<typeof getAuth> | null = null;

function getFirebaseAdminAuth(): ReturnType<typeof getAuth> | null {
  if (cachedAdminAuth) return cachedAdminAuth;
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
    };
    if (!firebaseConfig.projectId) return null;
    const adminApp = getApps().length
      ? getApp()
      : initializeApp({ projectId: firebaseConfig.projectId });
    cachedAdminAuth = getAuth(adminApp);
    return cachedAdminAuth;
  } catch {
    return null;
  }
}

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();
const VERIFIED_WINDOW_MS = 15 * 60 * 1000;
const VERIFIED_MAX_REQ = 45;
const UNVERIFIED_WINDOW_MS = 15 * 60 * 1000;
const UNVERIFIED_MAX_REQ = 20;
const GUEST_WINDOW_MS = 30 * 60 * 1000;
const GUEST_MAX_REQ = 8;

const MAX_RATE_BUCKETS = 5000;

function pruneBuckets(now: number) {
  if (rateBuckets.size < 1500) return;
  for (const [key, bucket] of rateBuckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < GUEST_WINDOW_MS);
    if (bucket.timestamps.length === 0) {
      rateBuckets.delete(key);
    }
  }
  // Hard cap to prevent memory exhaustion under distributed IP flood
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    const excess = rateBuckets.size - MAX_RATE_BUCKETS;
    let removed = 0;
    for (const key of rateBuckets.keys()) {
      rateBuckets.delete(key);
      if (++removed >= excess) break;
    }
  }
}

function getClientIp(req: Request): string {
  // Rely on Express's req.ip (governed by `trust proxy: 1`) instead of trusting spoofable X-Forwarded-For headers
  return String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
}

function getRequestLang(req: Request): 'he' | 'en' {
  const bodyLang = (req.body as { language?: unknown } | undefined)?.language;
  if (bodyLang === 'en') return 'en';
  if (bodyLang === 'he') return 'he';
  const accept = String(req.headers['accept-language'] || '').toLowerCase();
  return accept.startsWith('en') ? 'en' : 'he';
}

interface ResolvedAiIdentity {
  verifiedUid: string | null;
  emailVerified: boolean;
  tier: AiQuotaTier;
  bucketKey: string;
}

async function resolveRequestAiIdentity(req: Request): Promise<ResolvedAiIdentity> {
  let verifiedUid: string | null = null;
  let emailVerified = false;
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const adminAuth = getFirebaseAdminAuth();
      if (adminAuth) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          verifiedUid = decoded.uid;
          emailVerified = Boolean(decoded.email_verified);
        } catch {
          // Treat invalid/expired token strictly as guest quota tier rather than trusting unverified claims
          verifiedUid = null;
        }
      }
    }
  }
  const tier: AiQuotaTier = verifiedUid ? (emailVerified ? 'verified' : 'unverified') : 'guest';
  const bucketKey = verifiedUid ? `uid:${verifiedUid}` : `ip:${getClientIp(req)}`;
  return { verifiedUid, emailVerified, tier, bucketKey };
}

async function refundDailyQuotaIfCharged(res: Response): Promise<void> {
  const locals = res.locals as {
    aiIdentity?: ResolvedAiIdentity;
    dailyQuotaCharged?: boolean;
  };
  if (locals.dailyQuotaCharged && locals.aiIdentity) {
    locals.dailyQuotaCharged = false;
    await dailyQuotaGuard.refundDistributed(distributedStore, locals.aiIdentity.bucketKey);
    const updated = await dailyQuotaGuard.peekDistributed(
      distributedStore,
      locals.aiIdentity.bucketKey,
      locals.aiIdentity.tier,
    );
    if (!res.headersSent) {
      res.setHeader('X-AI-Daily-Remaining', String(updated.remaining));
    }
  }
}

async function aiGuardMiddleware(req: Request, res: Response, next: NextFunction) {
  const lang = getRequestLang(req);
  const isEn = lang === 'en';

  // Zero-Server-AI-Cost Guarantee: server-side Gemini is OFF by default so the app owner never pays for user AI usage.
  // Users connect their own free/personal AI directly from the browser (Groq Free, OpenRouter Free, Claude, OpenAI, or Local Ollama/Chrome AI).
  if (process.env.ENABLE_SERVER_GEMINI !== 'true') {
    return res.status(403).json({
      code: 'SERVER_AI_DISABLED',
      fallbackToLocal: true,
      error: isEn
        ? 'Server-hosted AI is disabled (0 cost mode). Connect your free Groq / OpenRouter key, your personal Claude / OpenAI key, or Local Offline AI directly in Ink.'
        : 'מנוע השרת כבוי (מצב 0 עלות לבעל האפליקציה). חברו ישירות ב-Ink מפתח Groq / OpenRouter חינמי, את ה-Claude / OpenAI האישי שלכם, או עבדו עם AI מקומי.',
    });
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({
      error: isEn ? 'Invalid request payload.' : 'מבנה הבקשה אינו תקין.',
    });
  }

  // Enforce ceiling on uploaded base64 media payloads
  const mediaFields = [
    'sampleImageBase64',
    'fileBase64',
    'imageBase64',
    'canvasImageBase64',
    'lassoImageBase64',
    'attachmentImageBase64',
  ] as const;
  for (const field of mediaFields) {
    const val = (req.body as Record<string, unknown>)[field];
    if (typeof val === 'string' && val.length > MAX_MEDIA_B64_CHARS) {
      return res.status(413).json({
        error: isEn
          ? 'File is too large to process. Please select a file or image up to 12MB.'
          : 'הקובץ גדול מדי לעיבוד. יש לבחור קובץ או תמונה עד 12MB.',
      });
    }
  }

  const identity = await resolveRequestAiIdentity(req);
  const { tier, bucketKey } = identity;
  const locals = res.locals as {
    aiIdentity?: ResolvedAiIdentity;
    dailyQuotaCharged?: boolean;
  };
  locals.aiIdentity = identity;

  const now = Date.now();
  pruneBuckets(now);

  const windowMs =
    tier === 'verified'
      ? VERIFIED_WINDOW_MS
      : tier === 'unverified'
        ? UNVERIFIED_WINDOW_MS
        : GUEST_WINDOW_MS;
  const maxRequests =
    tier === 'verified'
      ? VERIFIED_MAX_REQ
      : tier === 'unverified'
        ? UNVERIFIED_MAX_REQ
        : GUEST_MAX_REQ;

  const existing = rateBuckets.get(bucketKey) ?? { timestamps: [] };
  existing.timestamps = existing.timestamps.filter((ts) => now - ts < windowMs);

  const remaining = Math.max(0, maxRequests - existing.timestamps.length);
  res.setHeader('X-RateLimit-Tier', tier);
  res.setHeader('X-RateLimit-Limit', String(maxRequests));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining - 1)));

  if (existing.timestamps.length >= maxRequests) {
    const retrySec = Math.max(
      15,
      Math.ceil((windowMs - (now - existing.timestamps[0])) / 1000),
    );
    res.setHeader('Retry-After', String(retrySec));
    return res.status(429).json({
      code: 'RATE_LIMIT_BURST',
      fallbackToLocal: true,
      error: isEn
        ? tier === 'verified'
          ? 'Too many AI requests in a short period. Please wait a few minutes or switch to your Local AI engine.'
          : 'Temporary guest AI quota reached. Sign in with a verified account or enable a Local AI engine to continue.'
        : tier === 'verified'
          ? 'בוצעו יותר מדי בקשות AI בפרק זמן קצר. המתינו מספר דקות או עברו למנוע ה-AI המקומי.'
          : 'הגעתם למכסת הניסיון הזמנית לאורחים. התחברו עם חשבון מאומת או הפעילו מנוע AI מקומי להמשך רציף.',
    });
  }

  // Smart Daily Per-Tier Quota + Global Daily Budget Circuit Breaker (Memory or Redis)
  const dailyCheck = await dailyQuotaGuard.checkAndConsumeDistributed(
    distributedStore,
    bucketKey,
    tier,
    now,
  );
  res.setHeader('X-AI-Quota-Tier', dailyCheck.tier);
  res.setHeader('X-AI-Daily-Limit', String(dailyCheck.limit));
  res.setHeader('X-AI-Daily-Remaining', String(dailyCheck.remaining));
  res.setHeader('X-AI-Quota-Reset', dailyCheck.resetAtIso);

  if (!dailyCheck.allowed) {
    if (dailyCheck.retryAfterSeconds) {
      res.setHeader('Retry-After', String(dailyCheck.retryAfterSeconds));
    }
    const isGlobalCap = dailyCheck.reason === 'GLOBAL_DAILY_BUDGET_REACHED';
    return res.status(429).json({
      code: dailyCheck.reason,
      fallbackToLocal: true,
      quota: {
        tier: dailyCheck.tier,
        limit: dailyCheck.limit,
        used: dailyCheck.used,
        remaining: 0,
        resetAtIso: dailyCheck.resetAtIso,
        globalCapReached: dailyCheck.globalCapReached,
      },
      error: isGlobalCap
        ? isEn
          ? 'Daily shared cloud AI budget reached. Switching seamlessly to Local AI — or connect a free personal Groq/OpenRouter key anytime.'
          : 'תקרת ה-AI המשותפת להיום התמלאה. ניתן להמשיך בחינם במצב מקומי או לחבר מפתח Groq/OpenRouter אישי.'
        : tier === 'guest'
          ? isEn
            ? `Guest daily AI limit reached (${dailyCheck.limit}/day). Sign in with a verified account for higher daily quota, or continue with Local AI.`
            : `ניצלת את מכסת האורח היומית (${dailyCheck.limit} בקשות). התחבר עם חשבון מאומת למכסה יומית מוגדלת, או המשך במצב מקומי.`
          : isEn
            ? `You reached your daily free cloud AI quota (${dailyCheck.limit}/day). Continue seamlessly with Local AI or connect a personal BYOK key.`
            : `ניצלת את מכסת ה-AI היומית החינמית (${dailyCheck.limit} בקשות). ניתן להמשיך במנוע המקומי או לחבר מפתח אישי (BYOK).`,
    });
  }

  locals.dailyQuotaCharged = true;
  existing.timestamps.push(now);
  rateBuckets.set(bucketKey, existing);
  next();
}

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY_MISSING');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /\b(429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    msg,
  );
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  maxRetries = 2,
) {
  let lastError: unknown;
  let activeParams = params;
  let triedLiteFallback = false;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await ai.models.generateContent(activeParams);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err || '');
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 0;

      // If thinkingConfig (e.g. XHIGH) isn't supported by a model, retry cleanly without thinkingConfig
      if (
        (status === 400 || /\b400\b|INVALID_ARGUMENT|thinking/i.test(msg)) &&
        activeParams.config &&
        'thinkingConfig' in activeParams.config
      ) {
        const { thinkingConfig: _omit, ...restConfig } = activeParams.config;
        activeParams = { ...activeParams, config: restConfig };
        continue;
      }

      // If a custom GEMINI_MODEL env override is stale/404, fall back to supported gemini-4-hydrogen
      if (
        attempt === 0 &&
        (status === 404 || /\b404\b|NOT_FOUND/i.test(msg)) &&
        activeParams.model !== 'gemini-4-hydrogen'
      ) {
        activeParams = { ...activeParams, model: 'gemini-4-hydrogen' };
        continue;
      }

      // If gemini-4-hydrogen hits 429 quota or 404 in this environment, automatically fall back to gemini-3.1-flash-lite
      if (
        !triedLiteFallback &&
        activeParams.model !== 'gemini-3.1-flash-lite' &&
        (status === 429 ||
          status === 404 ||
          /\b(429|404)\b|RESOURCE_EXHAUSTED|quota|NOT_FOUND/i.test(msg))
      ) {
        triedLiteFallback = true;
        const nextConfig =
          activeParams.config && 'thinkingConfig' in activeParams.config
            ? (() => {
                const { thinkingConfig: _omit, ...rest } = activeParams.config!;
                return rest;
              })()
            : activeParams.config;
        activeParams = {
          ...activeParams,
          model: 'gemini-3.1-flash-lite',
          config: nextConfig,
        };
        continue;
      }

      if (attempt < maxRetries && isTransientAiError(err)) {
        const delayMs = 650 * (attempt + 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function parseJsonSafely<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

const ALLOWED_INLINE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

function extractInlinePart(dataUrl?: string): { inlineData: { mimeType: string; data: string } } | null {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.includes(',')) return null;
  const commaIdx = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, commaIdx);
  const data = dataUrl.slice(commaIdx + 1);
  if (!data) return null;
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase().trim() : 'image/png';
  if (!ALLOWED_INLINE_MIMES.has(mime)) return null;
  return {
    inlineData: {
      mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
      data,
    },
  };
}

function sendSafeAiError(
  req: Request,
  res: Response,
  error: unknown,
  fallbackHebrew: string,
  fallbackEnglish = 'An error occurred while processing the AI request. Please try again.',
) {
  // Never burn a user's daily quota slot when upstream AI fails or is misconfigured
  void refundDailyQuotaIfCharged(res);
  const reqId = Math.random().toString(36).slice(2, 8).toUpperCase();
  const isEn = getRequestLang(req) === 'en';
  const rawMsg = error instanceof Error ? error.message : String(error || '');
  const errStatus =
    typeof (error as { status?: unknown })?.status === 'number'
      ? (error as { status: number }).status
      : 0;
  console.error(`[AI Error ${reqId}]`, error);

  if (rawMsg === 'GEMINI_API_KEY_MISSING') {
    return res.status(503).json({
      code: 'KEY_MISSING',
      error: isEn
        ? 'Server AI key is not configured yet (check Settings > Secrets), or connect your personal Claude / OpenAI / Local model directly in Ink.'
        : 'מפתח השרת של ה-AI עדיין אינו מוגדר (בדקו ב-Settings > Secrets), או חברו ישירות את ה-Claude / OpenAI האישי שלכם בתפריט המודל של Ink.',
    });
  }

  if (
    errStatus === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|API key not valid|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(
      rawMsg,
    )
  ) {
    return res.status(403).json({
      code: 'AUTH_ERROR',
      error: isEn
        ? 'The server Gemini API key is invalid or lacks permission. Check Settings > Secrets, or switch Ink to your personal Claude / OpenAI model.'
        : 'מפתח ה-Gemini API בשרת אינו תקף או חסר הרשאה. בדקו ב-Settings > Secrets, או החליפו ב-Ink למודל האישי שלכם (Claude / OpenAI).',
    });
  }

  if (errStatus === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(rawMsg)) {
    return res.status(429).json({
      code: 'QUOTA_EXCEEDED',
      error: isEn
        ? 'Cloud AI quota is temporarily full. Wait a moment, or switch Ink to your personal Claude / OpenAI / Local model.'
        : 'מכסת ה-AI בענן התמלאה זמנית. המתינו רגע או עברו ב-Ink למודל האישי שלכם (Claude / OpenAI / Ollama).',
    });
  }

  if (errStatus === 404 || /NOT_FOUND|is not found for API version/i.test(rawMsg)) {
    return res.status(404).json({
      code: 'MODEL_NOT_FOUND',
      error: isEn
        ? `The configured AI model is unavailable right now (Error ID: ${reqId}).`
        : `מודל ה-AI המוגדר אינו זמין כרגע (קוד תקלה: ${reqId}).`,
    });
  }

  if (errStatus === 503 || /UNAVAILABLE|overloaded|ETIMEDOUT|ECONNRESET|fetch failed/i.test(rawMsg)) {
    return res.status(503).json({
      code: 'UPSTREAM_UNAVAILABLE',
      error: isEn
        ? `Cloud AI is temporarily busy — please retry in a few seconds or switch to your personal Claude / Local model (Error ID: ${reqId}).`
        : `שרת ה-AI בענן עמוס זמנית — נסו שוב בעוד רגע או עברו למודל האישי שלכם (קוד תקלה: ${reqId}).`,
    });
  }

  res.status(500).json({
    code: 'AI_ERROR',
    error: isEn ? `${fallbackEnglish} (Error ID: ${reqId})` : `${fallbackHebrew} (קוד תקלה: ${reqId})`,
  });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.google.com https://www.gstatic.com https://apis.google.com https://www.googletagmanager.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://www.google.com https://www.gstatic.com",
    "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.cloudfunctions.net wss://*.firebaseio.com https://api.groq.com https://openrouter.ai https://api.anthropic.com https://api.openai.com https://www.google-analytics.com http://localhost:* http://127.0.0.1:*",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    res.setHeader('Content-Security-Policy', cspDirectives);
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (isHttps || process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storageMode: distributedStore.mode });
  });

  // Privacy-safe, rate-limited client crash/error & reliability metric sink for Cloud Run Error Reporting & optional webhook
  app.post('/api/telemetry/client-error', (req, res) => {
    const now = Date.now();
    const ip = getClientIp(req);
    const windowMs = 15 * 60 * 1000;
    const prev = (telemetryRateBuckets.get(ip) ?? []).filter((ts) => now - ts < windowMs);
    if (prev.length >= 15) {
      return res.status(429).json({ ok: false });
    }
    prev.push(now);
    telemetryRateBuckets.set(ip, prev);
    if (telemetryRateBuckets.size > 2000) {
      const oldest = telemetryRateBuckets.keys().next().value;
      if (oldest) telemetryRateBuckets.delete(oldest);
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const allowedSources = new Set([
      'error-boundary',
      'window-error',
      'unhandled-rejection',
      'manual',
      'ai-parse-failure',
      'sync-failure',
    ]);
    const source =
      typeof body.source === 'string' && allowedSources.has(body.source) ? body.source : 'manual';
    const message = redactPersonalIdentifiers(clampText(body.message, 480)).trim();
    const stack = redactPersonalIdentifiers(clampText(body.stack, 1400)).trim();
    const route = clampText(body.route, 120).trim() || '/';
    const appVersion = clampText(body.appVersion, 40).trim() || '1.0.0';

    if (!message) {
      return res.status(400).json({ ok: false });
    }

    const entry = {
      severity: source === 'ai-parse-failure' || source === 'sync-failure' ? 'WARNING' : 'ERROR',
      event: 'ketavli_client_error',
      appVersion,
      source,
      route,
      message,
      ...(stack ? { stack } : {}),
      ts: new Date(now).toISOString(),
    };
    console.error(JSON.stringify(entry));

    const webhookUrl = (process.env.ERROR_WEBHOOK_URL || '').trim();
    if (webhookUrl && isSafePublicHttpsUrl(webhookUrl)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      void fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
        signal: ctrl.signal,
      })
        .catch(() => {})
        .finally(() => clearTimeout(timer));
    }

    return res.status(202).json({ ok: true });
  });

  // Lightweight read-only quota status for the active caller (never exposes global traffic counts)
  app.get('/api/ai/quota-status', async (req, res) => {
    const serverEnabled = process.env.ENABLE_SERVER_GEMINI === 'true';
    const hasApiKey = Boolean((process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim());
    const identity = await resolveRequestAiIdentity(req);
    const snapshot = await dailyQuotaGuard.peekDistributed(
      distributedStore,
      identity.bucketKey,
      identity.tier,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      serverEnabled,
      hasApiKey,
      ...snapshot,
    });
  });

  app.use('/api/ai', aiGuardMiddleware);

  // 1. Train / Analyze Personal Handwriting Profile
  app.post('/api/ai/train-handwriting', async (req, res) => {
    try {
      const lang = getRequestLang(req);
      const isEn = lang === 'en';
      const body = req.body as {
        category?: string;
        previewText?: string;
        sampleImageBase64?: string;
        completedCount?: number;
      };
      const category = clampText(body.category, 60) || (isEn ? 'English' : 'עברית');
      const previewText =
        clampText(body.previewText, 300) || (isEn ? 'This is my handwriting.' : 'זהו כתב היד שלי.');
      const completedCount = Number.isFinite(Number(body.completedCount))
        ? Math.max(1, Math.min(1000, Number(body.completedCount)))
        : 1;

      const ai = getAiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      const inlinePart = extractInlinePart(body.sampleImageBase64);
      if (inlinePart) parts.push(inlinePart);

      parts.push({
        text: isEn
          ? `You are a personal handwriting analysis system for Ketav-Li.
Analyze the handwriting sample in category "${category}" (sample text: "${previewText}", learned glyph count: ${completedCount}).
Return JSON in English describing the detected handwriting profile:
- styleLabel: a short style label (e.g., "Natural & Flowing", "Neat Calligraphic", "Fast & Sharp")
- slantDeg: number between -6 and 6 representing slight letter slant
- letterSpacingEm: number between -0.02 and 0.06
- summary: one concise sentence in English describing the unique traits of the handwriting.`
          : `אתה מערכת לניתוח כתב יד אישי עבור אפליקציית כתב-לי (Ketav-Li).
נתח את דגימת כתב היד מהקטגוריה "${category}" (טקסט לדוגמה: "${previewText}", מספר אותיות שנלמדו: ${completedCount}).
החזר JSON בעברית המתאר את פרופיל כתב היד שזוהה:
- styleLabel: תווית קצרה לסגנון (למשל "טבעי וזורם", "קליגרפי מוקפד", "מהיר וחד")
- slantDeg: מספר בין -6 ל-6 המייצג זווית נטייה קלה
- letterSpacingEm: מספר בין -0.02 ל-0.06
- summary: משפט אחד קצר בעברית המתאר את המאפיינים הייחודיים של הכתב.`,
      });

      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              styleLabel: { type: Type.STRING },
              slantDeg: { type: Type.NUMBER },
              letterSpacingEm: { type: Type.NUMBER },
              summary: { type: Type.STRING },
            },
            required: ['styleLabel', 'slantDeg', 'letterSpacingEm', 'summary'],
          },
        },
      });

      const parsed = parseJsonSafely(
        response.text,
        isEn
          ? {
              styleLabel: 'Natural & Flowing',
              slantDeg: -1.5,
              letterSpacingEm: 0.01,
              summary: 'Balanced handwriting with natural stroke connections and slight slant.',
            }
          : {
              styleLabel: 'טבעי וזורם',
              slantDeg: -1.5,
              letterSpacingEm: 0.01,
              summary: 'כתב יד מאוזן עם חיבורי אותיות טבעיים ונטייה קלה.',
            },
      );

      res.json(parsed);
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  // 1b. Scan Uploaded Handwritten Page (Gemini Vision / PDF OCR -> Character & Style Learning)
  app.post('/api/ai/scan-handwriting', async (req, res) => {
    try {
      const isEn = getRequestLang(req) === 'en';
      const body = req.body as {
        fileBase64?: string;
        fileName?: string;
      };

      const inlinePart = extractInlinePart(body.fileBase64);
      if (!inlinePart) {
        return res.status(400).json({
          error: isEn ? 'No valid scan file was received.' : 'לא התקבל קובץ סריקה תקין.',
        });
      }
      const fileName = clampText(body.fileName, 160) || (isEn ? 'scan' : 'סריקה');

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: {
          parts: [
            inlinePart,
            {
              text: isEn
                ? `You are Ketav-Li's vision engine learning characters and personal writing style from a scanned handwritten page (${fileName}).
Recognize the handwritten text on the page, extract all handwritten letters (English and Hebrew), digits, and math symbols, identify accurate detection regions (words/lines, numbers, formulas) with normalized 0..1000 coordinates, and analyze graphical stroke properties.
Return JSON in English:
- detectedText: short transcription of the handwritten page (up to 160 chars)
- detectedChars: array of single characters (letters, digits, or math symbols) observed in handwriting
- detectedRegions: up to 6 key regions detected on the page, each with text, kind ("text" | "number" | "formula"), and box_2d [ymin, xmin, ymax, xmax] scaled 0..1000
- styleLabel: short handwriting style label in English
- slantDeg: number between -6 and 6
- strokeWeight: number between 0.75 and 1.45 (thin=0.8, medium=1.0, bold=1.3)
- widthScale: number between 0.8 and 1.25 (narrow=0.85, normal=1.0, wide=1.2)
- summary: short English sentence summarizing the handwriting style in the scan.`
                : `אתה מנוע ראייה של "כתב-לי" הלומד אותיות וסגנון אישי מתוך דף כתב יד סרוק (${fileName}).
זהה את הטקסט הכתוב בדף, חלץ את כל האותיות (עברית ואנגלית), הספרות וסימני המתמטיקה שמופיעים בכתב יד, ציין אזורי זיהוי מדויקים (מילים/שורות, מספרים, נוסחאות) עם קואורדינטות יחסיות 0..1000, ונתח את מאפייני הסגנון הגרפיים.
החזר JSON בעברית:
- detectedText: התמלול הקצר של מה שכתוב בדף (עד 160 תווים)
- detectedChars: מערך תווים בודדים (אותיות עברית, אנגלית, ספרות או סימנים) שנצפו בכתב יד בדף
- detectedRegions: עד 6 אזורים מרכזיים שזוהו בדף, כל אחד עם text (הטקסט/מספר/נוסחה שזוהו), kind ("text" | "number" | "formula"), ו-box_2d מערך [ymin, xmin, ymax, xmax] בסקאלה 0..1000
- styleLabel: תווית קצרה לסגנון הכתב
- slantDeg: מספר בין -6 ל-6 (זווית הטיית האותיות)
- strokeWeight: מספר בין 0.75 ל-1.45 (עובי הקו: דק=0.8, בינוני=1.0, עבה=1.3)
- widthScale: מספר בין 0.8 ל-1.25 (רוחב האותיות: צר=0.85, רגיל=1.0, רחב=1.2)
- summary: משפט קצר המסכם את מאפייני הכתב בדף הסרוק.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedText: { type: Type.STRING },
              detectedChars: { type: Type.ARRAY, items: { type: Type.STRING } },
              detectedRegions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    kind: { type: Type.STRING },
                    box_2d: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                  },
                  required: ['text', 'kind', 'box_2d'],
                },
              },
              styleLabel: { type: Type.STRING },
              slantDeg: { type: Type.NUMBER },
              strokeWeight: { type: Type.NUMBER },
              widthScale: { type: Type.NUMBER },
              summary: { type: Type.STRING },
            },
            required: ['detectedText', 'detectedChars', 'detectedRegions', 'styleLabel', 'slantDeg', 'strokeWeight', 'widthScale', 'summary'],
          },
        },
      });

      const parsed = parseJsonSafely(
        response.text,
        isEn
          ? {
              detectedText: 'Scanned handwritten page',
              detectedChars: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', '1'],
              detectedRegions: [],
              styleLabel: 'Natural Scanned Style',
              slantDeg: -1.5,
              strokeWeight: 1.0,
              widthScale: 1.0,
              summary: 'Handwriting traits were extracted from the scan and applied to your profile.',
            }
          : {
              detectedText: 'דף כתב יד סרוק',
              detectedChars: ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש', 'ת', 'ם'],
              detectedRegions: [],
              styleLabel: 'סגנון סרוק טבעי',
              slantDeg: -1.5,
              strokeWeight: 1.0,
              widthScale: 1.0,
              summary: 'מאפייני הכתב חולצו מדף הסריקה והותאמו לפרופיל האישי.',
            },
      );

      res.json(parsed);
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  // 1c. Read & Solve Live Canvas Ink (Apple Pencil / S Pen on Notebook -> Transcription + Math Solve)
  app.post('/api/ai/read-ink', async (req, res) => {
    try {
      const isEn = getRequestLang(req) === 'en';
      const body = req.body as {
        canvasImageBase64?: string;
        courseTitle?: string;
        pageTitle?: string;
        handwritingDnaContext?: string;
        handwritingDnaSpecimenImage?: string;
      };

      const inlinePart = extractInlinePart(body.canvasImageBase64);
      if (!inlinePart) {
        return res.status(400).json({
          error: isEn ? 'No handwriting detected on the page.' : 'לא זוהה כתב על הדף.',
        });
      }
      const specimenPart = extractInlinePart(body.handwritingDnaSpecimenImage);
      const handwritingDnaContext = redactPersonalIdentifiers(clampText(body.handwritingDnaContext, 2600));
      const courseTitle = clampText(body.courseTitle, 160) || (isEn ? 'General' : 'כללי');
      const pageTitle = clampText(body.pageTitle, 180) || (isEn ? 'Page' : 'דף');

      const readInkParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        inlinePart,
      ];
      if (specimenPart) readInkParts.push(specimenPart);
      readInkParts.push({
        text: isEn
          ? `You are Ketav-Li's personal handwriting recognition and math solver engine.
Context: Course "${courseTitle}", Page "${pageTitle}".
${handwritingDnaContext ? `Student Handwriting DNA & Spatial Ink Map:\n${handwritingDnaContext}\n` : ''}Carefully read what the user handwrote in the image (English, Hebrew, digits, or math/physics equation).
If it is an exercise, equation, or formula — solve it step by step.
If it is text or summary — transcribe it accurately and offer a brief explanation.

Return JSON in English:
- transcribedText: exact text or equation read from the handwriting (or "" if unclear)
- isMath: true if it is a calculation, equation, or math formula; false otherwise
- headline: short title for the result (e.g. "Solution from your handwriting" or "Handwritten note recognized")
- formula: equation and final answer if relevant (e.g. "3x + 5 = 20 → x = 5"), else ""
- explanation: clear, concise explanation in English (1-3 sentences).`
          : `אתה מנוע זיהוי כתב יד אישי ופתרון מתמטי של "כתב-לי".
הקשר: קורס "${courseTitle}", דף "${pageTitle}".
${handwritingDnaContext ? `טביעת כתב היד האישית של הסטודנט ומיפוי הדיו בדף:\n${handwritingDnaContext}\n` : ''}קרא בדיוק רב את מה שכתב המשתמש בכתב יד בתמונה (עברית, אנגלית, ספרות או משוואה מתמטית/פיזיקלית).
אם מדובר בתרגיל, משוואה או נוסחה — פתור אותם שלב אחר שלב.
אם מדובר בטקסט או סיכום — תמלל אותם בצורה מדויקת ונקייה והצע הסבר קצר.

החזר JSON בעברית:
- transcribedText: הטקסט או המשוואה המדויקים שזוהו מכתב היד (אם אין כתב ברור, החזר מחרוזת ריקה "")
- isMath: true אם מדובר בחישוב, משוואה או נוסחה מתמטית; אחרת false
- headline: כותרת קצרה לתוצאה (למשל "פתרון מהכתב שלך" או "זיהיתי הערה בכתב ידך")
- formula: המשוואה והתוצאה הסופית אם רלוונטי (למשל "3x + 5 = 20 → x = 5"), אחרת ""
- explanation: הסבר בהיר ותמציתי בעברית (1-3 משפטים).`,
      });

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: {
          parts: readInkParts,
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.XHIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              transcribedText: { type: Type.STRING },
              isMath: { type: Type.BOOLEAN },
              headline: { type: Type.STRING },
              formula: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
            required: ['transcribedText', 'isMath', 'headline', 'formula', 'explanation'],
          },
        },
      });

      const parsed = parseJsonSafely(
        response.text,
        isEn
          ? {
              transcribedText: '',
              isMath: false,
              headline: 'Handwriting Recognition',
              formula: '',
              explanation: 'No clear text was detected. Try writing with slightly clearer strokes.',
            }
          : {
              transcribedText: '',
              isMath: false,
              headline: 'קריאת כתב יד',
              formula: '',
              explanation: 'לא זוהה טקסט ברור מספיק. נסו לכתוב בקווים ברורים מעט יותר.',
            },
      );

      res.json(parsed);
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  // 2. Document Conversion (Typed / Uploaded PDF, Image, or Text -> Structured Handwritten Page with Diagrams)
  app.post('/api/ai/convert-document', async (req, res) => {
    try {
      const isEn = getRequestLang(req) === 'en';
      const body = req.body as {
        documentText?: string;
        fileName?: string;
        imageBase64?: string;
        pageNumber?: number;
        totalPages?: number;
        deepMode?: boolean;
      };
      const fileName = clampText(body.fileName, 160) || (isEn ? 'document' : 'מסמך');
      const documentText = clampText(body.documentText, 18000);
      const inlinePart = extractInlinePart(body.imageBase64);
      const pageNum = Number.isFinite(Number(body.pageNumber)) ? Number(body.pageNumber) : 1;
      const totalPages = Number.isFinite(Number(body.totalPages)) ? Number(body.totalPages) : 1;
      const useDeepThinking = body.deepMode !== false;

      if (!documentText.trim() && !inlinePart) {
        return res.status(400).json({
          error: isEn
            ? 'No text or file was provided for conversion.'
            : 'לא סופק טקסט או קובץ להמרה.',
        });
      }

      const ai = getAiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (inlinePart) parts.push(inlinePart);

      parts.push({
        text: isEn
          ? `You are Ketav-Li's smart conversion engine transforming a page from an academic document or slide deck (file: ${fileName}, page ${pageNum} of ${totalPages}) into a handwritten notebook page faithful to the original PDF structure.
${documentText ? `Extracted document text:\n${documentText}\n` : ''}
Exact conversion guidelines:
1. Preserve the full structure and original ordering of the page using the "blocks" array (write headings, paragraphs, lists, callouts, tables, and diagram titles/labels in crisp academic English unless quoting original formulas/terms):
   - "heading": main page or section title.
   - "subheading": subsection heading.
   - "paragraph": complete, accurate academic English paragraph. Insert "\\n" line breaks where natural sentences/ideas transition onto a new notebook line.
   - "bullets" / "numbered": bulleted or numbered lists from the source (in items array).
   - "formula": equation or math expression (readable format like "n_1 * sin(θ_1) = n_2 * sin(θ_2)" or "x^2 + y^2 = r^2") in formula, and optional formulaLabel.
   - "table": if a table appears, represent it with headers and rows.
   - "callout": definition box, theorem, warning, or example (calloutTitle + text).
   - "diagram": if any figure, axes graph, flowchart, circuit, geometric shape, or physics/biology diagram appears, convert it into a detailed diagram object in 0..100 coordinates:
     * Shapes: "axes", "line", "arrow", "rect", "circle"/"ellipse", "curve", "polyline".
     * Semantic tones: "ink", "accent", "secondary", "highlight".
     * Add clear non-overlapping labels (x, y between 8 and 92).
2. Do not omit or shorten sections appearing on the page — preserve the content faithfully and verify every formula.
3. Also populate summary fields title, introParagraph, equation, detailParagraph, hasRefractionDiagram, diagramCaption for full compatibility.`
          : `אתה מנוע ההמרה החכם של "כתב-לי" שהופך עמוד ממסמך אקדמי או מצגת (קובץ: ${fileName}, עמוד ${pageNum} מתוך ${totalPages}) לדף מחברת בכתב יד שנראה נאמן לחלוטין למבנה ה-PDF המקורי ומרשים לקריאה ולמידה.
${documentText ? `טקסט המסמך שחולץ:\n${documentText}\n` : ''}
הנחיות מדויקות להמרה:
1. שמור על המבנה המלא והסדר המקורי של העמוד ב-PDF באמצעות המערך "blocks":
   - "heading": כותרת ראשית של העמוד או הפרק.
   - "subheading": כותרת משנה או סעיף.
   - "paragraph": פסקה מלאה בעברית מדויקת. סמן ירידות שורה טבעיות בתוך הטקסט בעזרת "\\n" בדיוק במקום שבו משפט נגמר או רעיון עובר שורה כדי שיישב חלק בין קווי המחברת.
   - "bullets" / "numbered": רשימות תבליטים או שלבים ממוספרים מה-PDF (במערך items).
   - "formula": משוואה או ביטוי מתמטי (בפורמט קריא כגון "n_1 * sin(θ_1) = n_2 * sin(θ_2)" או "x^2 + y^2 = r^2") בשדה formula, ואם יש מספר משוואה/שם ציין ב-formulaLabel.
   - "table": אם מופיעה טבלה במסמך — חובה לייצג אותה עם headers ו-rows.
   - "callout": תיבת הגדרה, משפט מתמטי, אזהרה או דוגמה (calloutTitle + text).
   - "diagram": אם מופיע בתמונה או בטקסט כל שרטוט, גרף צירים, תרשים זרימה, מעגל חשמלי, צורה גאומטרית או איור פיזיקלי/ביולוגי — חובה להמיר אותו לאובייקט diagram מפורט בקואורדינטות 0..100:
     * השתמש בצורות: "axes" (למערכת צירים x1,y1 מוצא -> x2,y2 קצוות), "line", "arrow" (לוקטורים/זרימה/כוחות/קרניים), "rect" (תיבות/בלוקים), "circle"/"ellipse", "curve" (גרף/עקומה עם x1,y1,cx,cy,x2,y2), "polyline" (מערך points).
     * צבע סמנטי בצורה: "ink" (עיקרי), "accent" (תוצאה/זווית/גרף מרכזי), "secondary" (קו עזר/גל), "highlight" (נקודת שיא/כוח).
     * הוסף תוויות קצרות וברורות במערך labels עם מיקום (x, y) בין 8 ל-92 כך שהן לא עולות אחת על השנייה ובלי חפיפה עם הקווים.
2. אל תקצר או תדלג על סעיפים שמופיעים בעמוד — העבר את כל תוכן העמוד ברצף נאמן, ואמת שכל נוסחה וסימן קריאים ומדויקים.
3. בנוסף ל-blocks, מלא גם את שדות הסיכום title, introParagraph, equation, detailParagraph, hasRefractionDiagram, diagramCaption לתאימות מלאה.`,
      });

      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: {
            thinkingLevel: useDeepThinking ? ThinkingLevel.XHIGH : ThinkingLevel.HIGH,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              introParagraph: { type: Type.STRING },
              equation: { type: Type.STRING },
              detailParagraph: { type: Type.STRING },
              hasRefractionDiagram: { type: Type.BOOLEAN },
              diagramCaption: { type: Type.STRING },
              blocks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    type: {
                      type: Type.STRING,
                      description:
                        'One of: heading, subheading, paragraph, bullets, numbered, formula, table, callout, diagram',
                    },
                    text: { type: Type.STRING },
                    formula: { type: Type.STRING },
                    formulaLabel: { type: Type.STRING },
                    items: { type: Type.ARRAY, items: { type: Type.STRING } },
                    headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                    rows: {
                      type: Type.ARRAY,
                      items: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    calloutTitle: { type: Type.STRING },
                    calloutKind: { type: Type.STRING },
                    inkTone: { type: Type.STRING },
                    highlightColor: { type: Type.STRING },
                    marginTag: { type: Type.STRING },
                    diagram: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        caption: { type: Type.STRING },
                        aspectRatio: { type: Type.STRING },
                        shapes: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              kind: { type: Type.STRING },
                              x1: { type: Type.NUMBER },
                              y1: { type: Type.NUMBER },
                              x2: { type: Type.NUMBER },
                              y2: { type: Type.NUMBER },
                              cx: { type: Type.NUMBER },
                              cy: { type: Type.NUMBER },
                              r: { type: Type.NUMBER },
                              rx: { type: Type.NUMBER },
                              ry: { type: Type.NUMBER },
                              points: {
                                type: Type.ARRAY,
                                items: {
                                  type: Type.OBJECT,
                                  properties: {
                                    x: { type: Type.NUMBER },
                                    y: { type: Type.NUMBER },
                                  },
                                  required: ['x', 'y'],
                                },
                              },
                              dashed: { type: Type.BOOLEAN },
                              tone: { type: Type.STRING },
                            },
                            required: ['kind'],
                          },
                        },
                        labels: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              text: { type: Type.STRING },
                              x: { type: Type.NUMBER },
                              y: { type: Type.NUMBER },
                              align: { type: Type.STRING },
                              tone: { type: Type.STRING },
                            },
                            required: ['text', 'x', 'y'],
                          },
                        },
                      },
                      required: ['title', 'shapes', 'labels'],
                    },
                  },
                  required: ['id', 'type'],
                },
              },
            },
            required: [
              'title',
              'introParagraph',
              'equation',
              'detailParagraph',
              'hasRefractionDiagram',
              'diagramCaption',
              'blocks',
            ],
          },
        },
      });

      const parsed = parseJsonSafely(response.text, null);
      if (!parsed) {
        return res.status(502).json({
          error: isEn
            ? 'Received an invalid response from the AI model.'
            : 'התקבלה תשובה לא תקינה מהמודל.',
        });
      }
      res.json(parsed);
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  // 3. Notebook Learning Companion Chat (Course-Aware Ink Agent: Multi-Source Citations, Lasso & Safe Insert)
  app.post('/api/ai/notebook-chat', async (req, res) => {
    try {
      const isEn = getRequestLang(req) === 'en';
      const body = req.body as {
        message?: string;
        courseTitle?: string;
        lectureTitle?: string;
        pageNotes?: string;
        slideSummary?: string;
        transcriptSnippet?: string;
        actionType?: 'chat' | 'explain' | 'check' | 'visualize' | 'summarize';
        aiScope?: 'page' | 'notebook' | 'materials' | 'selected';
        chatHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
        studyMasterySummary?: string;
        authorizedSources?: Array<{
          id?: string;
          kind?: string;
          title?: string;
          locationLabel?: string;
          content?: string;
        }>;
        lassoImageBase64?: string;
        attachmentImageBase64?: string;
        attachmentName?: string;
        attachmentText?: string;
        reasoningDepth?: 'balanced' | 'deep';
        handwritingDnaContext?: string;
        handwritingDnaSpecimenImage?: string;
      };

      const message = clampText(body.message, 3500);
      const lassoPart = extractInlinePart(body.lassoImageBase64);
      const attachmentImgPart = extractInlinePart(body.attachmentImageBase64);
      const specimenImgPart = extractInlinePart(body.handwritingDnaSpecimenImage);
      const handwritingDnaContext = redactPersonalIdentifiers(
        clampText(body.handwritingDnaContext, 2600),
      );
      const attachmentText = clampText(body.attachmentText, 8000);
      const attachmentName = clampText(body.attachmentName, 140);
      const reasoningDepth = body.reasoningDepth === 'deep' ? 'deep' : 'balanced';

      if (!message.trim() && !lassoPart && !attachmentImgPart && !attachmentText.trim()) {
        return res.status(400).json({
          error: isEn
            ? 'Please enter a question, lasso selection, or attachment.'
            : 'יש להזין שאלה, סימון לאסו או קובץ מצורף.',
        });
      }
      const courseTitle = clampText(body.courseTitle, 160) || (isEn ? 'Course' : 'קורס');
      const lectureTitle = clampText(body.lectureTitle, 200) || (isEn ? 'Page' : 'דף');
      const pageNotes = clampText(body.pageNotes, 12000);
      const slideSummary = clampText(body.slideSummary, 8000);
      const transcriptSnippet = clampText(body.transcriptSnippet, 8000);
      const studyMasterySummary = clampText(body.studyMasterySummary, 1800);
      const actionType = body.actionType || 'chat';
      const aiScope = body.aiScope || 'page';

      const authorizedSources = Array.isArray(body.authorizedSources)
        ? body.authorizedSources.slice(0, 12).map((s, idx) => ({
            id: clampText(s.id, 80) || `src-${idx + 1}`,
            kind: clampText(s.kind, 40) || 'material',
            title: clampText(s.title, 160) || (isEn ? `Source ${idx + 1}` : `מקור ${idx + 1}`),
            locationLabel:
              clampText(s.locationLabel, 100) || (isEn ? 'Connected source' : 'מקור מחובר'),
            content: redactPersonalIdentifiers(clampText(s.content, 2800)),
          }))
        : [];

      // Privacy Authorization Firewall: scrub personal identifiers before building external model prompt
      const safePayload = sanitizePayloadForExternalModel({
        message,
        pageNotes,
        slideSummary,
        transcriptSnippet,
        authorizedSources,
        allowUnlistedContext: true,
      });

      const sourcesBlock = authorizedSources.length > 0
        ? authorizedSources
            .map(
              (s) =>
                `[${s.id}] (${s.title} · ${s.locationLabel}):\n${s.content || (isEn ? '(summary unavailable)' : '(תקציר אינו זמין)')}`,
            )
            .join('\n\n')
        : '';

      const historyText = Array.isArray(body.chatHistory) && body.chatHistory.length > 0
        ? body.chatHistory
            .slice(-10)
            .map(
              (t) =>
                `${t.role === 'user' ? (isEn ? 'Student' : 'סטודנט') : 'Ink'}: ${redactPersonalIdentifiers(clampText(t.text, 800))}`,
            )
            .join('\n')
        : '';

      // Strictly scope cache to server-verified identity (never trust client-supplied scope headers)
      const aiIdentity = (res.locals as { aiIdentity?: ResolvedAiIdentity }).aiIdentity;
      const userScopeId = aiIdentity?.bucketKey || `ip:${getClientIp(req)}`;
      const queryClass = classifyAcademicQuery(
        safePayload.sanitizedMessage,
        safePayload.sanitizedPageNotes,
        isEn ? 'en' : 'he',
      );
      const hasMultimodalImage = Boolean(lassoPart || attachmentImgPart);
      const hashSegment = (val: string) =>
        val ? crypto.createHash('sha256').update(val).digest('hex').slice(0, 16) : '-';
      const sanitizedAttachmentText = attachmentText ? redactPersonalIdentifiers(attachmentText) : '';
      const cacheQueryKey = [
        isEn ? 'en' : 'he',
        courseTitle,
        lectureTitle,
        actionType,
        aiScope,
        reasoningDepth,
        safePayload.sanitizedMessage,
        `notes:${hashSegment(safePayload.sanitizedPageNotes)}`,
        `src:${hashSegment(sourcesBlock)}`,
        `hist:${hashSegment(historyText)}`,
        `att:${hashSegment(sanitizedAttachmentText)}`,
        `dna:${hashSegment(handwritingDnaContext)}`,
      ].join('|');

      if (!hasMultimodalImage) {
        let cachedReply = notebookChatScopedCache.get(userScopeId, cacheQueryKey);
        let cacheSource = 'HIT-SCOPED';
        if (!cachedReply && distributedStore.mode === 'redis') {
          const redisKey = buildScopedRedisCacheKey(userScopeId, cacheQueryKey);
          const remoteCached = await distributedStore.getJson<Record<string, unknown>>(redisKey);
          if (remoteCached) {
            cachedReply = remoteCached;
            notebookChatScopedCache.set(userScopeId, cacheQueryKey, remoteCached);
            cacheSource = 'HIT-SCOPED-REDIS';
          }
        }
        if (cachedReply) {
          // Cache hits cost $0 — refund the user's daily quota slot immediately
          await refundDailyQuotaIfCharged(res);
          const cachedTelemetry = selectOptimalModelTier({
            classification: queryClass,
            hasDeterministicSolution: false,
            hasMultimodalImage: false,
            cacheHit: true,
            inputChars: cacheQueryKey.length,
            outputChars: 420,
          });
          res.setHeader('X-AI-Cache', cacheSource);
          res.setHeader('X-AI-Model-Tier', cachedTelemetry.modelTier);
          res.setHeader('X-AI-Estimated-Cost-USD', String(cachedTelemetry.estimatedCostUsd));
          return res.json({ ...cachedReply, usageCost: cachedTelemetry });
        }
      }

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (lassoPart) parts.push(lassoPart);
      if (attachmentImgPart) parts.push(attachmentImgPart);
      if (hasMultimodalImage && specimenImgPart) parts.push(specimenImgPart);

      const promptText = isEn
        ? `You are "Ink" — an elite personal university tutor and problem-solving companion inside Ketav-Li.
Think deeply like a top professor + senior engineer: sharp, structured, mathematically rigorous, and genuinely helpful (never generic, never robotic, never evasive).

Active course: ${courseTitle}
Current lesson/page: ${lectureTitle}
Selected scope: ${aiScope}
${studyMasterySummary ? `Student mastery profile & preferences: ${redactPersonalIdentifiers(studyMasterySummary)}\n` : ''}
${handwritingDnaContext ? `Student Handwriting DNA & Spatial Ink Map:\n${handwritingDnaContext}\n` : ''}
${sourcesBlock ? `Connected notebook/course sources (cite using exact [src] IDs whenever you use them):\n${sourcesBlock}\n` : ''}
${safePayload.sanitizedPageNotes ? `Active notebook page notes & handwritten content:\n${safePayload.sanitizedPageNotes}\n` : ''}
${safePayload.sanitizedSlideSummary ? `Course materials & slides:\n${safePayload.sanitizedSlideSummary}\n` : ''}
${safePayload.sanitizedTranscriptSnippet ? `Lecture transcript:\n${safePayload.sanitizedTranscriptSnippet}\n` : ''}
${lassoPart ? `Attached is a high-resolution image crop of what the student circled or wrote on the page (handwriting, sketch, and/or PDF slide). Read every symbol, subscript, and number carefully before answering and put the exact transcribed handwriting in recognizedHandwriting.\n` : ''}
${attachmentName || attachmentText ? `Student attachment (${attachmentName || 'file'}):\n${redactPersonalIdentifiers(attachmentText) || '(attached image)'}\n` : ''}
${historyText ? `Recent conversation:\n${historyText}\n` : ''}
Requested action: ${actionType}
Classified intent: ${queryClass.intent} (domain: ${queryClass.domain}, complexity: ${queryClass.complexity}/5)
Student request: ${safePayload.sanitizedMessage || 'Analyze, explain, and solve the circled selection.'}

Excellence rules:
1. Grounding + Complete Problem Solving:
   - Always anchor your answer in the student's notebook sources, PDF slides, and circled handwriting first, citing exact sourceId / sourceTitle / locationLabel / 1-sentence excerpt in citations.
   - NEVER refuse to solve or give a shallow reply just because the page has sparse notes. If the student asks for a derivation, solution, intuition, or exam example, solve it thoroughly using exact university-level knowledge, and simply note briefly in missingSourceNotice if part of the explanation comes from general theory beyond the uploaded notes (otherwise "").
2. Precision, Proof vs. Numerical Check & Step-by-Step Verification:
   - explanation: clear, step-by-step, high-signal answer in natural English. For math/physics/STEM problems, show explicit numbered steps, verify units/signs/edge cases, and give a crisp numerical or intuitive takeaway.
   - Explicitly distinguish between a formal mathematical proof (valid for all x) and a numerical sanity check (testing specific values).
   - Never assume a student's claim or formula correction is automatically right — verify it mathematically first.
   - formula: clean canonical equation/result if relevant (using clean Unicode math symbols like θ, √, ∑, ∫, ∇, π, →), otherwise "".
   - keyTakeaway: 1 sharp exam rule or common trap to avoid (up to 16 words).
   - followUpPrompts: 3 genuinely smart, specific next questions tailored to what the student just asked.
   - suggestSimulation: true only when an interactive optics/physics simulation fits.
   - recognizedHandwriting: exact text/equation you read from the student's handwritten image if one was attached (otherwise "").
3. Notebook-Ready Insert (insertSuggestion):
   - Produce a clean, structured, handwriting-ready summary (short title, crisp multi-line text with no markdown asterisks, optional formula) that looks great written directly on ruled notebook lines.
   - If actionType is 'visualize' or the student requested a diagram/sketch, populate insertSuggestion.diagram in 0..100 coordinates with clean non-overlapping shapes & labels; otherwise omit diagram.`
        : `אתה "Ink (אינק)" — מורה פרטי אקדמי ברמה הגבוהה ביותר ושותף חשיבה חכם בתוך מחברת "כתב-לי".
חשוב לעומק כמו מרצה מעולה ומהנדס בכיר: חד, מדויק מתמטית ומדעית, מובנה, ברור ומועיל באמת (לעולם לא תשובות כלליות, ריקות או מתחמקות).

קורס פעיל: ${courseTitle}
שיעור/דף נוכחי: ${lectureTitle}
היקף הקשר נבחר: ${aiScope}
${studyMasterySummary ? `פרופיל שליטה והעדפות אישיות של הסטודנט: ${redactPersonalIdentifiers(studyMasterySummary)}\n` : ''}
${handwritingDnaContext ? `טביעת כתב היד האישית של הסטודנט ומיפוי הדיו בדף:\n${handwritingDnaContext}\n` : ''}
${sourcesBlock ? `מקורות מחברת וחומרי קורס מחוברים (צטט עם מזהה [src] מדויק בכל שימוש):\n${sourcesBlock}\n` : ''}
${safePayload.sanitizedPageNotes ? `תוכן הדף הפעיל וכתב היד במחברת:\n${safePayload.sanitizedPageNotes}\n` : ''}
${safePayload.sanitizedSlideSummary ? `חומרי עזר ומצגות:\n${safePayload.sanitizedSlideSummary}\n` : ''}
${safePayload.sanitizedTranscriptSnippet ? `תמלול הרצאה:\n${safePayload.sanitizedTranscriptSnippet}\n` : ''}
${lassoPart ? `מצורף צילום ישיר של האזור שהסטודנט הקיף או כתב בדף (כתב יד, שרטוט ו/או שקף PDF). קרא בעיון כל סימן, אינדקס, חזקה ומספר לפני המענה ורשום את תמלול כתב היד המדויק בשדה recognizedHandwriting.\n` : ''}
${attachmentName || attachmentText ? `קובץ מצורף מהסטודנט (${attachmentName || 'צרופה'}):\n${redactPersonalIdentifiers(attachmentText) || '(תמונה מצורפת)'}\n` : ''}
${historyText ? `היסטוריית שיחה אחרונה:\n${historyText}\n` : ''}
סוג פעולה מבוקשת: ${actionType}
סיווג שאלה אקדמי: ${queryClass.intent} (תחום: ${queryClass.domain}, מורכבות: ${queryClass.complexity}/5)
בקשת הסטודנט כעת: ${safePayload.sanitizedMessage || 'נתח, הסבר ופתור במדויק את האזור שסומן בהקפה.'}

כללי איכות מחייבים:
1. עיגון במחברת + פתרון מלא באמת:
   - תמיד התבסס קודם כל על המחברת, שקפי ה-PDF וכתב היד המסומן, והחזר ב-citations את המקורות הרלוונטיים מתוך הרשימה למעלה (sourceId מדויק, sourceTitle, locationLabel קצר, excerpt של משפט).
   - לעולם אל תסרב לעזור ואל תיתן תשובה שטחית רק כי הדף ריק או חלקי! אם הסטודנט שואל שאלת הבנה, הוכחה, פתרון תרגיל או דוגמה למבחן — פתור והסבר לעומק ובשלמות מדעית, ורק ציין במשפט קצר ב-missingSourceNotice אם נוספה תיאוריה כללית מעבר לשקפים שהועלו (אחרת "").
2. עומק, הבחנה בין הוכחה לבדיקה מספרית ואימות שלב-אחר-שלב:
   - explanation: תשובה ברורה, חכמה ומדויקת בעברית טבעית. בבעיות מתמטיקה/פיזיקה/מדמ"ח הצג שלבים ממוספרים וברורים, בדוק סימנים/יחידות/מקרי קצה, ותן אינטואיציה אמיתית למה זה עובד.
   - הבחן תמיד במפורש בין הוכחה מתמטית פורמלית (שמוכיחה טענה לכל x) לבין בדיקת שפיות מספרית (הצבת ערכים פרטיים).
   - אל תניח שתיקון או טענה של הסטודנט נכונים אוטומטית — אמת כל נוסחה מתמטית לפני אישורה.
   - formula: נוסחה או תוצאה מרכזית נקייה עם סימנים מתמטיים תקניים (θ, √, ∑, ∫, ∇, π, →), או "" אם לא רלוונטי.
   - keyTakeaway: תובנה חדה אחת למבחן או מלכודת נפוצה שחייבים להימנע ממנה (עד 16 מילים).
   - followUpPrompts: 3 שאלות המשך חכמות וממוקדות בדיוק לשלב הבא בהבנה.
   - suggestSimulation: true רק אם הדמיה אופטית/פיזיקלית פעילה מתאימה.
   - recognizedHandwriting: הטקסט או המשוואה המדויקים שזיהית מתוך כתב היד המצורף בתמונה (אם לא צורפה תמונת כתב יד, החזר "").
3. הצעת הכנסה נקייה למחברת (insertSuggestion):
   - צור סיכום מובנה שמוכן לכתיבה ישירה בכתב היד של הסטודנט על שורות המחברת (title קצר, text נקי בשורות קצרות וללא כוכביות Markdown, ו-formula אופציונלית).
   - אם actionType הוא 'visualize' או שהסטודנט ביקש שרטוט/תרשים, מלא גם insertSuggestion.diagram עם קואורדינטות 0..100 ותוויות ברורות ללא חפיפה; אחרת השמט diagram.`;

      parts.push({ text: promptText });

      const tierTelemetry = selectOptimalModelTier({
        classification: queryClass,
        hasDeterministicSolution: false,
        hasMultimodalImage,
        cacheHit: false,
        inputChars: promptText.length,
        outputChars: 620,
      });

      const useDeepReasoning =
        reasoningDepth === 'deep' ||
        tierTelemetry.modelTier === 'tier2-deep' ||
        actionType === 'check' ||
        actionType === 'visualize' ||
        hasMultimodalImage;

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: {
            thinkingLevel: useDeepReasoning ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              formula: { type: Type.STRING },
              explanation: { type: Type.STRING },
              keyTakeaway: { type: Type.STRING },
              missingSourceNotice: { type: Type.STRING },
              recognizedHandwriting: { type: Type.STRING },
              citations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sourceId: { type: Type.STRING },
                    sourceTitle: { type: Type.STRING },
                    locationLabel: { type: Type.STRING },
                    excerpt: { type: Type.STRING },
                  },
                  required: ['sourceId', 'sourceTitle', 'locationLabel', 'excerpt'],
                },
              },
              followUpPrompts: { type: Type.ARRAY, items: { type: Type.STRING } },
              suggestSimulation: { type: Type.BOOLEAN },
              insertSuggestion: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  text: { type: Type.STRING },
                  formula: { type: Type.STRING },
                  diagram: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      caption: { type: Type.STRING },
                      aspectRatio: { type: Type.STRING },
                      shapes: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            kind: { type: Type.STRING },
                            x1: { type: Type.NUMBER },
                            y1: { type: Type.NUMBER },
                            x2: { type: Type.NUMBER },
                            y2: { type: Type.NUMBER },
                            cx: { type: Type.NUMBER },
                            cy: { type: Type.NUMBER },
                            r: { type: Type.NUMBER },
                            rx: { type: Type.NUMBER },
                            ry: { type: Type.NUMBER },
                            dashed: { type: Type.BOOLEAN },
                            tone: { type: Type.STRING },
                            points: {
                              type: Type.ARRAY,
                              items: {
                                type: Type.OBJECT,
                                properties: {
                                  x: { type: Type.NUMBER },
                                  y: { type: Type.NUMBER },
                                },
                              },
                            },
                          },
                        },
                      },
                      labels: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            text: { type: Type.STRING },
                            x: { type: Type.NUMBER },
                            y: { type: Type.NUMBER },
                            align: { type: Type.STRING },
                            tone: { type: Type.STRING },
                          },
                        },
                      },
                    },
                  },
                },
                required: ['title', 'text'],
              },
            },
            required: [
              'headline',
              'formula',
              'explanation',
              'keyTakeaway',
              'missingSourceNotice',
              'citations',
              'followUpPrompts',
              'suggestSimulation',
            ],
          },
        },
      });

      const rawReplyText = (response.text || '').trim();
      let strictParsedReply: Record<string, unknown> | null = null;
      if (rawReplyText) {
        try {
          const obj = JSON.parse(rawReplyText);
          if (obj && typeof obj === 'object' && typeof (obj as { explanation?: unknown }).explanation === 'string' && String((obj as { explanation: string }).explanation).trim().length > 0) {
            strictParsedReply = obj as Record<string, unknown>;
          }
        } catch {
          strictParsedReply = null;
        }
      }

      const parsed =
        strictParsedReply ||
        parseJsonSafely(
          response.text,
          isEn
            ? {
                headline: 'Focused Explanation from Notebook',
                formula: '',
                explanation: response.text || 'Here is a short explanation of the selected topic.',
                keyTakeaway: 'Always check boundary conditions and assumptions before substituting values.',
                missingSourceNotice: '',
                citations: [],
                followUpPrompts: [
                  'Give me a short numerical example from the notes',
                  'What is the most common exam mistake on this topic?',
                ],
                suggestSimulation: false,
              }
            : {
                headline: 'הסבר ממוקד מתוך המחברת',
                formula: '',
                explanation: response.text || 'הנה הסבר קצר על החומר שנבחר.',
                keyTakeaway: 'בדקו תמיד את תנאי השפה וההנחות לפני הצבת מספרים.',
                missingSourceNotice: '',
                citations: [],
                followUpPrompts: [
                  'תן לי דוגמה מספרית קצרה מתוך החומר',
                  'מה הטעות הנפוצה ביותר בנושא הזה במבחנים?',
                ],
                suggestSimulation: false,
              },
        );

      // Only cache genuinely parsed structured replies — never cache empty or fallback responses
      if (!hasMultimodalImage && strictParsedReply) {
        notebookChatScopedCache.set(userScopeId, cacheQueryKey, strictParsedReply);
        if (distributedStore.mode === 'redis') {
          const redisKey = buildScopedRedisCacheKey(userScopeId, cacheQueryKey);
          void distributedStore.setJson(
            redisKey,
            strictParsedReply,
            REDIS_CHAT_CACHE_TTL_SEC,
          );
        }
      }

      const geminiUsage = (
        response as {
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
            totalTokenCount?: number;
          };
        }
      ).usageMetadata;
      const effectiveTelemetry =
        geminiUsage &&
        (typeof geminiUsage.promptTokenCount === 'number' ||
          typeof geminiUsage.candidatesTokenCount === 'number')
          ? {
              ...tierTelemetry,
              inputTokensEst:
                typeof geminiUsage.promptTokenCount === 'number'
                  ? geminiUsage.promptTokenCount
                  : tierTelemetry.inputTokensEst,
              outputTokensEst:
                typeof geminiUsage.candidatesTokenCount === 'number'
                  ? geminiUsage.candidatesTokenCount
                  : tierTelemetry.outputTokensEst,
              usageSource: 'provider' as const,
            }
          : { ...tierTelemetry, usageSource: 'estimated' as const };

      res.setHeader('X-AI-Cache', 'MISS');
      res.setHeader('X-AI-Model-Tier', effectiveTelemetry.modelTier);
      res.setHeader('X-AI-Estimated-Cost-USD', String(effectiveTelemetry.estimatedCostUsd));
      res.json({ ...parsed, usageCost: effectiveTelemetry });
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  // 3b. Active Recall Study Pack (Flashcards + Quick Diagnostic Quiz from Notebook/Materials)
  app.post('/api/ai/study-pack', async (req, res) => {
    try {
      const isEn = getRequestLang(req) === 'en';
      const body = req.body as {
        courseTitle?: string;
        topicTitle?: string;
        scopeLabel?: string;
        contentText?: string;
        weakConcepts?: string[];
      };

      const courseTitle = clampText(body.courseTitle, 160) || (isEn ? 'Course' : 'קורס');
      const topicTitle = clampText(body.topicTitle, 180) || (isEn ? 'Topic' : 'נושא');
      const scopeLabel = clampText(body.scopeLabel, 80) || (isEn ? 'Active page' : 'הדף הפעיל');
      const contentText = clampText(body.contentText, 12000) || topicTitle;
      const weakConcepts = Array.isArray(body.weakConcepts)
        ? body.weakConcepts.slice(0, 8).map((w) => clampText(w, 80)).filter(Boolean)
        : [];

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: isEn
          ? `You are Ketav-Li's Active Recall engine.
Course: "${courseTitle}"
Topic: "${topicTitle}"
Source scope: "${scopeLabel}"
${weakConcepts.length > 0 ? `Weak concepts the student recently struggled with (prioritize them): ${weakConcepts.join(', ')}\n` : ''}
Study material:
${contentText}

Generate an Active Recall study pack in JSON in English:
- flashcards: array of 3-4 high-quality active recall flashcards (no shallow trivia):
  Each card has:
  - id: short id
  - front: sharp conceptual question or prompt in English (1-2 sentences)
  - back: precise, clear answer in English (1-3 sentences)
  - formula: key formula/expression (or "" if none)
  - conceptTag: short concept tag in English (2-4 words, e.g. "Snell's Law", "Conditional Probability")
- quickCheck: one multiple-choice diagnostic question (4 options) targeting a classic exam trap:
  - question: question text in English
  - options: array of exactly 4 short, clear options
  - correctIndex: 0..3
  - explanation: brief explanation of why the answer is right and distractors are wrong
  - conceptTag: short concept tag.`
          : `אתה מנוע שליפה פעילה (Active Recall) של "כתב-לי".
קורס: "${courseTitle}"
נושא: "${topicTitle}"
מקור התוכן: "${scopeLabel}"
${weakConcepts.length > 0 ? `נושאים שבהם הסטודנט התקשה לאחרונה (תעדף אותם): ${weakConcepts.join(', ')}\n` : ''}
תוכן הלימוד:
${contentText}

צור חבילת שליפה פעילה ב-JSON בעברית:
- flashcards: מערך של 3-4 כרטיסיות איכותיות לבדיקת הבנה פעילה (לא שאלות שטחיות!):
  כל כרטיסייה כוללת:
  - id: מזהה קצר
  - front: שאלה חדה או אתגר מחשבתי בעברית (1-2 משפטים)
  - back: תשובה מדויקת וברורה (1-3 משפטים)
  - formula: נוסחה או ביטוי מפתח (או "" אם לא נדרש)
  - conceptTag: תג מושג קצר (2-4 מילים, לדוגמה "חוק סנל", "הסתברות מותנית")
- quickCheck: שאלת אבחון אמריקאית אחת (4 אפשרויות) המבוססת על מלכודת מבחנים קלאסית בנושא:
  - question: נוסח השאלה
  - options: מערך של בדיוק 4 תשובות קצרות וברורות
  - correctIndex: אינדקס 0..3 של התשובה הנכונה
  - explanation: הסבר קצר מדוע זו התשובה הנכונה ומדוע המסיחים שגויים
  - conceptTag: תג מושג קצר.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              flashcards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    front: { type: Type.STRING },
                    back: { type: Type.STRING },
                    formula: { type: Type.STRING },
                    conceptTag: { type: Type.STRING },
                  },
                  required: ['id', 'front', 'back', 'formula', 'conceptTag'],
                },
              },
              quickCheck: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                  conceptTag: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation', 'conceptTag'],
              },
            },
            required: ['flashcards', 'quickCheck'],
          },
        },
      });

      const parsed = parseJsonSafely(response.text, null);
      if (!parsed) {
        return res.status(502).json({
          error: isEn
            ? 'Could not generate an Active Recall study pack right now.'
            : 'לא ניתן היה להפיק חבילת שליפה פעילה כרגע.',
        });
      }
      res.json(parsed);
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  // 4. Generate Adaptive Practice Question with 3-Step Socratic Hint Ladder
  app.post('/api/ai/generate-practice', async (req, res) => {
    try {
      const isEn = getRequestLang(req) === 'en';
      const body = req.body as {
        courseTitle?: string;
        topic?: string;
        previousQuestion?: string;
        pageNotes?: string;
        difficulty?: 'foundation' | 'application' | 'exam';
        weakConcepts?: string[];
        targetWeakConcept?: string;
      };

      const courseTitle = clampText(body.courseTitle, 160) || (isEn ? 'Course' : 'קורס');
      const topic = clampText(body.topic, 180) || (isEn ? 'Practice' : 'תרגול');
      const previousQuestion = clampText(body.previousQuestion, 1000);
      const pageNotes = clampText(body.pageNotes, 8000);
      const targetWeakConcept = clampText(body.targetWeakConcept, 120);
      const weakConcepts = Array.isArray(body.weakConcepts)
        ? body.weakConcepts.slice(0, 8).map((w) => clampText(w, 80)).filter(Boolean)
        : [];

      const diffLevel =
        body.difficulty === 'foundation' || body.difficulty === 'exam'
          ? body.difficulty
          : 'application';
      const diffGuidance = isEn
        ? diffLevel === 'foundation'
          ? 'Difficulty: Foundation — reinforce intuition, identify the right formula, and solve directly in 1-2 steps.'
          : diffLevel === 'exam'
            ? 'Difficulty: Exam Level — two-step problem, inverted parameters, or edge-case reasoning combining principles.'
            : 'Difficulty: Application — balanced academic problem applying page principles with clean numerical substitution.'
        : diffLevel === 'foundation'
          ? 'רמת קושי: בסיסי — חיזוק אינטואיציה, זיהוי נוסחה נכונה וחישוב ישיר בשלב-שניים.'
          : diffLevel === 'exam'
            ? 'רמת קושי: רמת מבחן — בעיה דו-שלבית או היפוך נתונים/תנאי קצה המצריך שילוב עקרונות.'
            : 'רמת קושי: יישום — בעיה אקדמית מאוזנת המיישמת את העקרונות מהדף עם הצבה מספרית ברורה.';

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: isEn
          ? `You are "My Coach" in Ketav-Li. Create a new adaptive practice question in English directly grounded in course "${courseTitle}" and topic "${topic}".
${diffGuidance}
${targetWeakConcept ? `Primary goal: target weakness in concept "${targetWeakConcept}".` : ''}
${weakConcepts.length > 0 && !targetWeakConcept ? `Concepts the student recently struggled with: ${weakConcepts.join(', ')}.` : ''}
${pageNotes ? `Student's notebook page content:\n${pageNotes}\n` : ''}
${previousQuestion ? `Generate a new question distinct from: "${previousQuestion}".` : ''}
Set hasOpticsDiagram=true only if the course/topic deals with optics, refraction, or Snell's Law; otherwise false.
Return accurate JSON in English:
- questionText: question prompt (1-3 sentences)
- givenText: exact given parameters line (e.g. "Given: ...")
- conceptTag: short concept tag (2-4 words in English, e.g. "Snell's Law", "Bayes' Rule")
- difficulty: "${diffLevel}"
- expectedSteps: array of 3-4 clear short solution steps (strings)
- finalAnswer: concise exact final answer
- n1: number (default 1)
- n2: number (default 1.5)
- angleDeg: number (default 45)
- hasOpticsDiagram: boolean
- hint: short opening hint in English
- hintSteps: array of exactly 3 graduated Socratic hints without revealing the final answer:
  [0] initial direction ("Which principle applies here?"),
  [1] exact formula or relation to pick,
  [2] initial substitution step right before final calculation.`
          : `אתה "המאמן שלי" באפליקציית כתב-לי. צור שאלת תרגול אדפטיבית חדשה בעברית המבוססת ישירות על הקורס "${courseTitle}" והנושא "${topic}".
${diffGuidance}
${targetWeakConcept ? `מוקד התרגול המרכזי חייב לתקן חולשה במושג: "${targetWeakConcept}".` : ''}
${weakConcepts.length > 0 && !targetWeakConcept ? `מושגים שבהם הסטודנט התקשה לאחרונה: ${weakConcepts.join(', ')}.` : ''}
${pageNotes ? `תוכן הדף שכתב הסטודנט במחברת:\n${pageNotes}\n` : ''}
${previousQuestion ? `צור שאלה חדשה ושונה מזו: "${previousQuestion}".` : ''}
קבע hasOpticsDiagram=true רק אם הקורס/הנושא עוסק באופטיקה, שבירת אור או חוק סנל; אחרת false.
החזר JSON מדויק עם:
- questionText: נוסח השאלה בעברית (1-3 משפטים)
- givenText: שורת הנתונים המדויקים
- conceptTag: שם קצר של המושג הנבדק (2-4 מילים בעברית, לדוגמה "חוק סנל", "נוסחת בייס")
- difficulty: "${diffLevel}"
- expectedSteps: מערך של 3-4 שלבי פתרון קצרים וברורים (מחרוזות)
- finalAnswer: התשובה הסופית הקצרה והמדויקת
- n1: מספר (ברירת מחדל 1)
- n2: מספר (ברירת מחדל 1.5)
- angleDeg: מספר (ברירת מחדל 45)
- hasOpticsDiagram: בוליאני
- hint: רמז פתיחה קצר בעברית
- hintSteps: מערך של בדיוק 3 רמזים סוקרטיים מדורגים בלי לחשוף את התשובה הסופית:
  [0] כיוון מחשבה ראשוני ("איזה עיקרון פיזיקלי/מתמטי מתאים כאן?"),
  [1] הנוסחה או הקשר המדויק שיש לבחור,
  [2] שלב הצבת הנתונים הראשוני לפני החישוב הסופי.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questionText: { type: Type.STRING },
              givenText: { type: Type.STRING },
              conceptTag: { type: Type.STRING },
              difficulty: { type: Type.STRING },
              expectedSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
              finalAnswer: { type: Type.STRING },
              n1: { type: Type.NUMBER },
              n2: { type: Type.NUMBER },
              angleDeg: { type: Type.NUMBER },
              hasOpticsDiagram: { type: Type.BOOLEAN },
              hint: { type: Type.STRING },
              hintSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'questionText',
              'givenText',
              'conceptTag',
              'difficulty',
              'expectedSteps',
              'finalAnswer',
              'n1',
              'n2',
              'angleDeg',
              'hasOpticsDiagram',
              'hint',
              'hintSteps',
            ],
          },
        },
      });

      const parsed = parseJsonSafely(response.text, null);
      if (!parsed) {
        return res.status(502).json({
          error: isEn
            ? 'Could not generate a new practice question right now.'
            : 'לא הצלחנו ליצור שאלה חדשה כרגע.',
        });
      }
      res.json(parsed);
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  // 5. Diagnostic Practice Grading (Step-by-Step Error Classification & Correction)
  app.post('/api/ai/check-practice', async (req, res) => {
    try {
      const isEn = getRequestLang(req) === 'en';
      const body = req.body as {
        questionText?: string;
        givenText?: string;
        topic?: string;
        expectedAnswer?: string;
        expectedSteps?: string[];
        studentWorkText?: string;
        canvasImageBase64?: string;
        followUpQuestion?: string;
        hintLevelUsed?: number;
      };

      const questionText = clampText(body.questionText, 1200);
      if (!questionText.trim()) {
        return res.status(400).json({
          error: isEn ? 'Missing practice question to check.' : 'חסרה שאלה לבדיקה.',
        });
      }
      const givenText = clampText(body.givenText, 600);
      const topic = clampText(body.topic, 140) || (isEn ? 'General practice' : 'תרגול כללי');
      const expectedAnswer = clampText(body.expectedAnswer, 400);
      const expectedSteps = Array.isArray(body.expectedSteps)
        ? body.expectedSteps.slice(0, 8).map((s) => clampText(s, 300))
        : [];
      const studentWorkText = clampText(body.studentWorkText, 4000);
      const followUpQuestion = clampText(body.followUpQuestion, 1000);
      const hintLevelUsed = Number(body.hintLevelUsed || 0);

      const ai = getAiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      const inlinePart = extractInlinePart(body.canvasImageBase64);
      if (inlinePart) parts.push(inlinePart);

      parts.push({
        text: isEn
          ? `You are "My Coach" in Ketav-Li — a diagnostic grader reviewing students' handwritten step-by-step solutions.
Topic: ${topic}
Question: ${questionText}
Given: ${givenText}
${expectedSteps.length > 0 ? `Internal reference steps: ${expectedSteps.join(' -> ')}` : ''}
${expectedAnswer ? `Expected answer (internal reference only): ${expectedAnswer}` : ''}
${studentWorkText ? `Student written steps:\n${studentWorkText}` : ''}
${followUpQuestion ? `Student follow-up question: "${followUpQuestion}"` : ''}
${hintLevelUsed > 0 ? `Hint level opened: ${hintLevelUsed}/3` : ''}

Analyze the solution (including handwritten work from the image if attached) and respond in JSON in English:
- isCorrect: true only if the student reached a valid path/answer or asked a valid follow-up; false if there is an error, missing step, or blank sheet
- headline: short accurate headline in English
- feedback: clear, constructive, concise explanation in English (1-3 sentences) addressing the exact step where the student succeeded or erred
- highlightedResult: main final expression worth highlighting
- errorType: exact enum value: "none", "concept", "algebra", "substitution", "units", or "incomplete"
- weakConcept: short concept needing reinforcement (2-4 words in English, e.g. "${topic}"), or "" if correct
- stepByStepCorrection: targeted correction of the faulty step (or short reinforcement if isCorrect=true)
- masteryDelta: integer from -8 to +12 reflecting mastery change
- transcribedStudentWork: raw transcription of handwritten text/formulas from the image (or "" if no image)`
          : `אתה "המאמן שלי" באפליקציית כתב-לי — בודק דיאגנוסטי של פתרונות בכתב יד של סטודנטים שלב אחר שלב.
נושא השאלה: ${topic}
השאלה: ${questionText}
נתונים: ${givenText}
${expectedSteps.length > 0 ? `שלבי ייחוס פנימיים: ${expectedSteps.join(' -> ')}` : ''}
${expectedAnswer ? `תשובה נכונה מצופה לעיון פנימי בלבד: ${expectedAnswer}` : ''}
${studentWorkText ? `שלבי הפתרון שכתב הסטודנט:\n${studentWorkText}` : ''}
${followUpQuestion ? `שאלת המשך מהסטודנט על הפתרון: "${followUpQuestion}"` : ''}
${hintLevelUsed > 0 ? `רמת רמזים שהסטודנט פתח: ${hintLevelUsed}/3` : ''}

נתח את הפתרון (כולל כתב יד מתוך התמונה אם צורפה) וענה ב-JSON בעברית:
- isCorrect: true רק אם הסטודנט הגיע לתשובה/דרך נכונה או שזו שאלת המשך תקינה; false אם יש שגיאה, חישוב חסר או דף ריק
- headline: כותרת קצרה ומדויקת
- feedback: הסבר ברור, בונה ותמציתי בעברית (1-3 משפטים) המתייחס לשלב שבו הסטודנט הצליח או טעה (או עונה סוקרטית לשאלת ההמשך)
- highlightedResult: הביטוי הסופי המרכזי שכדאי להדגיש
- errorType: אחד מהערכים המדויקים: "none" (אם תקין), "concept" (בחירת נוסחה/עיקרון שגוי), "algebra" (שגיאת בידוד/מעבר אגפים/טריגונומטריה), "substitution" (הצבת מספרים הפוכה/לא נכונה), "units" (רדיאנים במקום מעלות או יחידות שגויות), "incomplete" (התחיל נכון אך טרם סיים / לא הוגש פתרון)
- weakConcept: שם המושג הקצר שדורש חיזוק (2-4 מילים, למשל "${topic}"), או "" אם אין טעות
- stepByStepCorrection: שורת תיקון נקודתית של השלב הבעייתי (או חיזוק קצר של הדרך הנכונה אם isCorrect=true)
- masteryDelta: מספר שלם בין -8 ל-+12 המשקף את התקדמות השליטה
- transcribedStudentWork: התעתיק הגולמי הקצר של הטקסט והנוסחאות שזיהית מכתב היד שבתמונה (אם צורפה תמונה; אחרת "")`,
      });

      const response = await generateWithRetry(ai, {
        model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.XHIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isCorrect: { type: Type.BOOLEAN },
              headline: { type: Type.STRING },
              feedback: { type: Type.STRING },
              highlightedResult: { type: Type.STRING },
              errorType: { type: Type.STRING },
              weakConcept: { type: Type.STRING },
              stepByStepCorrection: { type: Type.STRING },
              masteryDelta: { type: Type.INTEGER },
              transcribedStudentWork: { type: Type.STRING },
            },
            required: [
              'isCorrect',
              'headline',
              'feedback',
              'highlightedResult',
              'errorType',
              'weakConcept',
              'stepByStepCorrection',
              'masteryDelta',
              'transcribedStudentWork',
            ],
          },
        },
      });

      const parsed = parseJsonSafely(
        response.text,
        isEn
          ? {
              isCorrect: false,
              headline: 'Reviewed by Coach',
              feedback: 'Double-check your parameter substitution and try again.',
              highlightedResult: expectedAnswer || '',
              errorType: 'incomplete',
              weakConcept: topic || 'Step check',
              stepByStepCorrection: 'Make sure you include the formula, substitution, and final answer.',
              masteryDelta: 0,
              transcribedStudentWork: '',
            }
          : {
              isCorrect: false,
              headline: 'נבדק על ידי המאמן',
              feedback: 'בדקו את הצבת הנתונים ונסו שוב.',
              highlightedResult: expectedAnswer || '',
              errorType: 'incomplete',
              weakConcept: topic || 'בדיקת שלבים',
              stepByStepCorrection: 'ודאו שכתבתם את הנוסחה, ההצבה והתוצאה הסופית.',
              masteryDelta: 0,
              transcribedStudentWork: '',
            },
      );

      res.json(parsed);
    } catch (error) {
      sendSafeAiError(req, res, error, 'אירעה שגיאה בעיבוד בקשת ה-AI. נסו שוב.');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      }),
    );
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Ketav-Li server running on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Ketav-Li server gracefully...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
