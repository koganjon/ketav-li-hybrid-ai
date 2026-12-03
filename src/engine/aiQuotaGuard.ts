import type { DistributedStateStore } from './distributedStore';

/**
 * Smart Daily AI Quota & Global Budget Circuit Breaker
 *
 * Enforces predictable, low-cost centralized AI usage on the server:
 * - Per-tier daily limits (guest / unverified / verified)
 * - Global daily circuit breaker so total server spend stays strictly capped
 * - Zero-charge refund support for ScopedPrivacyCache hits & transient 5xx failures
 * - Automatic UTC midnight rollover & bounded memory map to resist IP floods
 * - Optional Redis/Upstash distributed backend for multi-instance Cloud Run scaling
 */

export type AiQuotaTier = 'guest' | 'unverified' | 'verified';

export interface AiDailyQuotaConfig {
  guestDailyLimit: number;
  unverifiedDailyLimit: number;
  verifiedDailyLimit: number;
  globalDailyLimit: number;
  maxTrackedBuckets: number;
}

export interface AiDailyQuotaSnapshot {
  tier: AiQuotaTier;
  limit: number;
  used: number;
  remaining: number;
  resetAtIso: string;
  globalCapReached: boolean;
}

export interface AiQuotaCheckResult extends AiDailyQuotaSnapshot {
  allowed: boolean;
  reason?: 'DAILY_QUOTA_EXCEEDED' | 'GLOBAL_DAILY_BUDGET_REACHED';
  retryAfterSeconds?: number;
}

export const DEFAULT_AI_DAILY_QUOTA_CONFIG: AiDailyQuotaConfig = {
  guestDailyLimit: 5,
  unverifiedDailyLimit: 10,
  verifiedDailyLimit: 25,
  globalDailyLimit: 1500,
  maxTrackedBuckets: 10_000,
};

export function parsePositiveIntEnv(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function loadAiDailyQuotaConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): AiDailyQuotaConfig {
  return {
    guestDailyLimit: parsePositiveIntEnv(
      env.AI_DAILY_LIMIT_GUEST,
      DEFAULT_AI_DAILY_QUOTA_CONFIG.guestDailyLimit,
      0,
      500,
    ),
    unverifiedDailyLimit: parsePositiveIntEnv(
      env.AI_DAILY_LIMIT_UNVERIFIED,
      DEFAULT_AI_DAILY_QUOTA_CONFIG.unverifiedDailyLimit,
      0,
      1000,
    ),
    verifiedDailyLimit: parsePositiveIntEnv(
      env.AI_DAILY_LIMIT_VERIFIED,
      DEFAULT_AI_DAILY_QUOTA_CONFIG.verifiedDailyLimit,
      1,
      5000,
    ),
    globalDailyLimit: parsePositiveIntEnv(
      env.AI_GLOBAL_DAILY_LIMIT,
      DEFAULT_AI_DAILY_QUOTA_CONFIG.globalDailyLimit,
      1,
      500_000,
    ),
    maxTrackedBuckets: DEFAULT_AI_DAILY_QUOTA_CONFIG.maxTrackedBuckets,
  };
}

export function getUtcDayKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function resolveDailyResetAtIso(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const nextMidnightUtc = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  );
  return new Date(nextMidnightUtc).toISOString();
}

export function secondsUntilDailyReset(nowMs: number = Date.now()): number {
  const d = new Date(nowMs);
  const nextMidnightUtc = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  );
  return Math.max(60, Math.ceil((nextMidnightUtc - nowMs) / 1000));
}

export class DailyAiQuotaGuard {
  private readonly config: AiDailyQuotaConfig;
  private activeDayKey: string;
  private globalUsed = 0;
  private readonly userCounts = new Map<string, number>();

  constructor(config?: Partial<AiDailyQuotaConfig>, initialNowMs: number = Date.now()) {
    this.config = {
      ...DEFAULT_AI_DAILY_QUOTA_CONFIG,
      ...(config ?? {}),
    };
    this.activeDayKey = getUtcDayKey(initialNowMs);
  }

  private ensureCurrentDay(nowMs: number): void {
    const dayKey = getUtcDayKey(nowMs);
    if (dayKey !== this.activeDayKey) {
      this.activeDayKey = dayKey;
      this.globalUsed = 0;
      this.userCounts.clear();
    }
  }

  private getLimitForTier(tier: AiQuotaTier): number {
    switch (tier) {
      case 'verified':
        return this.config.verifiedDailyLimit;
      case 'unverified':
        return this.config.unverifiedDailyLimit;
      case 'guest':
      default:
        return this.config.guestDailyLimit;
    }
  }

  private enforceBucketCap(): void {
    if (this.userCounts.size < this.config.maxTrackedBuckets) return;
    // Evict oldest 10% of entries to stay bounded under distributed IP floods
    const toRemove = Math.max(1, Math.floor(this.config.maxTrackedBuckets * 0.1));
    let removed = 0;
    for (const key of this.userCounts.keys()) {
      this.userCounts.delete(key);
      if (++removed >= toRemove) break;
    }
  }

  public peek(bucketKey: string, tier: AiQuotaTier, nowMs: number = Date.now()): AiDailyQuotaSnapshot {
    this.ensureCurrentDay(nowMs);
    const limit = this.getLimitForTier(tier);
    const used = this.userCounts.get(bucketKey) ?? 0;
    const globalCapReached = this.globalUsed >= this.config.globalDailyLimit;
    const remaining = globalCapReached ? 0 : Math.max(0, limit - used);
    return {
      tier,
      limit,
      used,
      remaining,
      resetAtIso: resolveDailyResetAtIso(nowMs),
      globalCapReached,
    };
  }

  public checkAndConsume(
    bucketKey: string,
    tier: AiQuotaTier,
    nowMs: number = Date.now(),
  ): AiQuotaCheckResult {
    this.ensureCurrentDay(nowMs);
    const limit = this.getLimitForTier(tier);
    const used = this.userCounts.get(bucketKey) ?? 0;
    const resetAtIso = resolveDailyResetAtIso(nowMs);

    if (this.globalUsed >= this.config.globalDailyLimit) {
      return {
        allowed: false,
        reason: 'GLOBAL_DAILY_BUDGET_REACHED',
        tier,
        limit,
        used,
        remaining: 0,
        resetAtIso,
        globalCapReached: true,
        retryAfterSeconds: secondsUntilDailyReset(nowMs),
      };
    }

    if (used >= limit) {
      return {
        allowed: false,
        reason: 'DAILY_QUOTA_EXCEEDED',
        tier,
        limit,
        used,
        remaining: 0,
        resetAtIso,
        globalCapReached: false,
        retryAfterSeconds: secondsUntilDailyReset(nowMs),
      };
    }

    if (!this.userCounts.has(bucketKey)) {
      this.enforceBucketCap();
    }
    const nextUsed = used + 1;
    this.userCounts.set(bucketKey, nextUsed);
    this.globalUsed += 1;

    const globalCapReachedAfter = this.globalUsed >= this.config.globalDailyLimit;
    return {
      allowed: true,
      tier,
      limit,
      used: nextUsed,
      remaining: globalCapReachedAfter ? 0 : Math.max(0, limit - nextUsed),
      resetAtIso,
      globalCapReached: globalCapReachedAfter,
    };
  }

  /**
   * Refunds one quota slot for the same UTC day (used for cache hits and
   * transient 5xx upstream failures so users never pay for non-LLM responses).
   */
  public refund(bucketKey: string, nowMs: number = Date.now()): void {
    this.ensureCurrentDay(nowMs);
    const used = this.userCounts.get(bucketKey) ?? 0;
    if (used > 0) {
      this.userCounts.set(bucketKey, used - 1);
      this.globalUsed = Math.max(0, this.globalUsed - 1);
    }
  }

  public getGlobalUsageCount(nowMs: number = Date.now()): number {
    this.ensureCurrentDay(nowMs);
    return this.globalUsed;
  }

  private getDistributedKeys(bucketKey: string, nowMs: number): {
    userKey: string;
    globalKey: string;
    ttlSec: number;
  } {
    const dayKey = getUtcDayKey(nowMs);
    return {
      userKey: `ketavli:quota:u:${dayKey}:${bucketKey}`,
      globalKey: `ketavli:quota:g:${dayKey}`,
      ttlSec: secondsUntilDailyReset(nowMs) + 300,
    };
  }

  public async peekDistributed(
    store: DistributedStateStore,
    bucketKey: string,
    tier: AiQuotaTier,
    nowMs: number = Date.now(),
  ): Promise<AiDailyQuotaSnapshot> {
    if (store.mode === 'memory') {
      return this.peek(bucketKey, tier, nowMs);
    }
    const { userKey, globalKey } = this.getDistributedKeys(bucketKey, nowMs);
    const [used, globalUsed] = await Promise.all([
      store.getCounter(userKey),
      store.getCounter(globalKey),
    ]);
    const limit = this.getLimitForTier(tier);
    const globalCapReached = globalUsed >= this.config.globalDailyLimit;
    return {
      tier,
      limit,
      used,
      remaining: globalCapReached ? 0 : Math.max(0, limit - used),
      resetAtIso: resolveDailyResetAtIso(nowMs),
      globalCapReached,
    };
  }

  public async checkAndConsumeDistributed(
    store: DistributedStateStore,
    bucketKey: string,
    tier: AiQuotaTier,
    nowMs: number = Date.now(),
  ): Promise<AiQuotaCheckResult> {
    if (store.mode === 'memory') {
      return this.checkAndConsume(bucketKey, tier, nowMs);
    }
    const { userKey, globalKey, ttlSec } = this.getDistributedKeys(bucketKey, nowMs);
    const limit = this.getLimitForTier(tier);
    const resetAtIso = resolveDailyResetAtIso(nowMs);

    const [currentGlobal, currentUser] = await Promise.all([
      store.getCounter(globalKey),
      store.getCounter(userKey),
    ]);

    if (currentGlobal >= this.config.globalDailyLimit) {
      return {
        allowed: false,
        reason: 'GLOBAL_DAILY_BUDGET_REACHED',
        tier,
        limit,
        used: currentUser,
        remaining: 0,
        resetAtIso,
        globalCapReached: true,
        retryAfterSeconds: secondsUntilDailyReset(nowMs),
      };
    }

    if (currentUser >= limit) {
      return {
        allowed: false,
        reason: 'DAILY_QUOTA_EXCEEDED',
        tier,
        limit,
        used: currentUser,
        remaining: 0,
        resetAtIso,
        globalCapReached: false,
        retryAfterSeconds: secondsUntilDailyReset(nowMs),
      };
    }

    const [nextGlobal, nextUser] = await Promise.all([
      store.incrementCounter(globalKey, ttlSec),
      store.incrementCounter(userKey, ttlSec),
    ]);

    // Guard against concurrent burst racing past the cap across instances
    if (nextGlobal > this.config.globalDailyLimit) {
      await Promise.all([
        store.decrementCounter(globalKey),
        store.decrementCounter(userKey),
      ]);
      return {
        allowed: false,
        reason: 'GLOBAL_DAILY_BUDGET_REACHED',
        tier,
        limit,
        used: Math.max(0, nextUser - 1),
        remaining: 0,
        resetAtIso,
        globalCapReached: true,
        retryAfterSeconds: secondsUntilDailyReset(nowMs),
      };
    }

    if (nextUser > limit) {
      await Promise.all([
        store.decrementCounter(globalKey),
        store.decrementCounter(userKey),
      ]);
      return {
        allowed: false,
        reason: 'DAILY_QUOTA_EXCEEDED',
        tier,
        limit,
        used: limit,
        remaining: 0,
        resetAtIso,
        globalCapReached: false,
        retryAfterSeconds: secondsUntilDailyReset(nowMs),
      };
    }

    const globalCapReachedAfter = nextGlobal >= this.config.globalDailyLimit;
    return {
      allowed: true,
      tier,
      limit,
      used: nextUser,
      remaining: globalCapReachedAfter ? 0 : Math.max(0, limit - nextUser),
      resetAtIso,
      globalCapReached: globalCapReachedAfter,
    };
  }

  public async refundDistributed(
    store: DistributedStateStore,
    bucketKey: string,
    nowMs: number = Date.now(),
  ): Promise<void> {
    if (store.mode === 'memory') {
      this.refund(bucketKey, nowMs);
      return;
    }
    const { userKey, globalKey } = this.getDistributedKeys(bucketKey, nowMs);
    await Promise.all([
      store.decrementCounter(userKey),
      store.decrementCounter(globalKey),
    ]);
  }
}
