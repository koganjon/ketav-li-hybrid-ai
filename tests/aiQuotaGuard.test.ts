import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DailyAiQuotaGuard,
  loadAiDailyQuotaConfigFromEnv,
  getUtcDayKey,
} from '../src/engine/aiQuotaGuard';

test('DailyAiQuotaGuard enforces per-tier daily quotas accurately (guest < unverified < verified)', () => {
  const now = Date.UTC(2026, 10, 22, 12, 0, 0);
  const guard = new DailyAiQuotaGuard(
    {
      guestDailyLimit: 2,
      unverifiedDailyLimit: 3,
      verifiedDailyLimit: 5,
      globalDailyLimit: 100,
    },
    now,
  );

  // Guest gets 2 calls then blocked
  const g1 = guard.checkAndConsume('ip:1.2.3.4', 'guest', now);
  assert.equal(g1.allowed, true);
  assert.equal(g1.remaining, 1);

  const g2 = guard.checkAndConsume('ip:1.2.3.4', 'guest', now);
  assert.equal(g2.allowed, true);
  assert.equal(g2.remaining, 0);

  const g3 = guard.checkAndConsume('ip:1.2.3.4', 'guest', now);
  assert.equal(g3.allowed, false);
  assert.equal(g3.reason, 'DAILY_QUOTA_EXCEEDED');
  assert.equal(g3.remaining, 0);
  assert.ok((g3.retryAfterSeconds ?? 0) >= 60);

  // Verified user gets 5 calls independently
  for (let i = 0; i < 5; i++) {
    const res = guard.checkAndConsume('uid:student-1', 'verified', now);
    assert.equal(res.allowed, true);
    assert.equal(res.remaining, 4 - i);
  }
  const vBlocked = guard.checkAndConsume('uid:student-1', 'verified', now);
  assert.equal(vBlocked.allowed, false);
  assert.equal(vBlocked.reason, 'DAILY_QUOTA_EXCEEDED');
});

test('DailyAiQuotaGuard enforces global daily budget circuit breaker across all users', () => {
  const now = Date.UTC(2026, 10, 22, 14, 30, 0);
  const guard = new DailyAiQuotaGuard(
    {
      guestDailyLimit: 5,
      unverifiedDailyLimit: 10,
      verifiedDailyLimit: 25,
      globalDailyLimit: 3,
    },
    now,
  );

  assert.equal(guard.checkAndConsume('uid:a', 'verified', now).allowed, true);
  assert.equal(guard.checkAndConsume('uid:b', 'verified', now).allowed, true);
  assert.equal(guard.checkAndConsume('uid:c', 'verified', now).allowed, true);

  const blocked = guard.checkAndConsume('uid:d', 'verified', now);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'GLOBAL_DAILY_BUDGET_REACHED');
  assert.equal(blocked.globalCapReached, true);

  const peeked = guard.peek('uid:d', 'verified', now);
  assert.equal(peeked.globalCapReached, true);
  assert.equal(peeked.remaining, 0);
});

test('DailyAiQuotaGuard refunds quota slot on cache hit or upstream 5xx failure', () => {
  const now = Date.UTC(2026, 10, 22, 10, 0, 0);
  const guard = new DailyAiQuotaGuard(
    { verifiedDailyLimit: 2, globalDailyLimit: 10 },
    now,
  );

  const r1 = guard.checkAndConsume('uid:cache-user', 'verified', now);
  assert.equal(r1.allowed, true);
  assert.equal(r1.used, 1);

  // Cache hit refunds the slot -> zero cost to user & global budget
  guard.refund('uid:cache-user', now);
  const afterRefund = guard.peek('uid:cache-user', 'verified', now);
  assert.equal(afterRefund.used, 0);
  assert.equal(afterRefund.remaining, 2);
  assert.equal(guard.getGlobalUsageCount(now), 0);
});

test('DailyAiQuotaGuard resets automatically at UTC midnight rollover', () => {
  const day1 = Date.UTC(2026, 10, 22, 23, 59, 0);
  const day2 = Date.UTC(2026, 10, 23, 0, 1, 0);
  assert.notEqual(getUtcDayKey(day1), getUtcDayKey(day2));

  const guard = new DailyAiQuotaGuard(
    { verifiedDailyLimit: 1, globalDailyLimit: 1 },
    day1,
  );

  assert.equal(guard.checkAndConsume('uid:midnight', 'verified', day1).allowed, true);
  assert.equal(guard.checkAndConsume('uid:midnight', 'verified', day1).allowed, false);

  // Next UTC day resets both user & global counters
  const nextDayRes = guard.checkAndConsume('uid:midnight', 'verified', day2);
  assert.equal(nextDayRes.allowed, true);
  assert.equal(nextDayRes.used, 1);
  assert.equal(guard.getGlobalUsageCount(day2), 1);
});

test('loadAiDailyQuotaConfigFromEnv clamps and falls back safely on invalid values', () => {
  const cfg = loadAiDailyQuotaConfigFromEnv({
    AI_DAILY_LIMIT_GUEST: '3',
    AI_DAILY_LIMIT_UNVERIFIED: 'not-a-number',
    AI_DAILY_LIMIT_VERIFIED: '40',
    AI_GLOBAL_DAILY_LIMIT: '2500',
  });

  assert.equal(cfg.guestDailyLimit, 3);
  assert.equal(cfg.unverifiedDailyLimit, 10); // fallback
  assert.equal(cfg.verifiedDailyLimit, 40);
  assert.equal(cfg.globalDailyLimit, 2500);
});
