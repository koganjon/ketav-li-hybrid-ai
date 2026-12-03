import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InMemoryStateStore,
  UpstashRestRedisStore,
  createDistributedStateStoreFromEnv,
  isSafePublicHttpsUrl,
  type DistributedStateStore,
} from '../src/engine/distributedStore';
import { DailyAiQuotaGuard } from '../src/engine/aiQuotaGuard';
import {
  buildSanitizedClientErrorReport,
  resetClientErrorMonitorState,
  shouldSendClientErrorReport,
} from '../src/engine/errorMonitor';

test('isSafePublicHttpsUrl blocks HTTP, loopback, RFC1918 private IPs, and cloud metadata endpoints', () => {
  assert.equal(isSafePublicHttpsUrl('https://ketavli-redis.upstash.io'), true);
  assert.equal(isSafePublicHttpsUrl('https://hooks.slack.com/services/T00/B00/XXX'), true);

  // Reject non-HTTPS & SSRF targets
  assert.equal(isSafePublicHttpsUrl('http://ketavli-redis.upstash.io'), false);
  assert.equal(isSafePublicHttpsUrl('https://localhost:8080'), false);
  assert.equal(isSafePublicHttpsUrl('https://127.0.0.1/pipeline'), false);
  assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicHttpsUrl('https://10.0.0.5/redis'), false);
  assert.equal(isSafePublicHttpsUrl('https://192.168.1.10/redis'), false);
  assert.equal(isSafePublicHttpsUrl('https://172.16.0.1/redis'), false);
  assert.equal(isSafePublicHttpsUrl('not-a-url'), false);
});

test('UpstashRestRedisStore executes pipeline commands and falls back safely on network outage', async () => {
  const backing = new Map<string, string>();
  const mockFetch: typeof fetch = async (_url, init) => {
    const cmds = JSON.parse(String(init?.body || '[]')) as Array<Array<string | number>>;
    const results = cmds.map((cmd) => {
      const op = String(cmd[0]).toUpperCase();
      const key = String(cmd[1]);
      if (op === 'INCR') {
        const next = Number(backing.get(key) || '0') + 1;
        backing.set(key, String(next));
        return { result: next };
      }
      if (op === 'DECR') {
        const next = Number(backing.get(key) || '0') - 1;
        backing.set(key, String(next));
        return { result: next };
      }
      if (op === 'GET') {
        return { result: backing.get(key) ?? null };
      }
      if (op === 'SET') {
        backing.set(key, String(cmd[2]));
        return { result: 'OK' };
      }
      return { result: 1 };
    });
    return new Response(JSON.stringify(results), { status: 200 });
  };

  const redis = new UpstashRestRedisStore({
    restUrl: 'https://demo-instance.upstash.io',
    restToken: 'test-token',
    fetchImpl: mockFetch,
  });

  assert.equal(redis.mode, 'redis');
  assert.equal(await redis.incrementCounter('k1', 60), 1);
  assert.equal(await redis.incrementCounter('k1', 60), 2);
  assert.equal(await redis.decrementCounter('k1'), 1);
  assert.equal(await redis.getCounter('k1'), 1);

  await redis.setJson('chat:1', { headline: 'חוק סנל', score: 99 }, 120);
  const loaded = await redis.getJson<{ headline: string; score: number }>('chat:1');
  assert.deepEqual(loaded, { headline: 'חוק סנל', score: 99 });

  // Verify graceful in-memory fallback when Redis is unreachable
  const failingRedis = new UpstashRestRedisStore({
    restUrl: 'https://demo-instance.upstash.io',
    restToken: 'test-token',
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  assert.equal(await failingRedis.incrementCounter('fallback-k', 60), 1);
  assert.equal(await failingRedis.getCounter('fallback-k'), 1);
});

test('Multi-instance DailyAiQuotaGuard enforces shared per-user & global caps across separate server instances', async () => {
  // Simulate a shared Redis-mode store accessed by two independent Cloud Run instances
  const mem = new InMemoryStateStore();
  const sharedRedisSim: DistributedStateStore = {
    mode: 'redis',
    incrementCounter: (k, ttl) => mem.incrementCounter(k, ttl),
    decrementCounter: (k) => mem.decrementCounter(k),
    getCounter: (k) => mem.getCounter(k),
    getJson: (k) => mem.getJson(k),
    setJson: (k, v, ttl) => mem.setJson(k, v, ttl),
  };

  const now = Date.UTC(2026, 10, 22, 16, 0, 0);
  const instanceA = new DailyAiQuotaGuard(
    { verifiedDailyLimit: 2, globalDailyLimit: 3 },
    now,
  );
  const instanceB = new DailyAiQuotaGuard(
    { verifiedDailyLimit: 2, globalDailyLimit: 3 },
    now,
  );

  // User 1 hits Instance A then Instance B -> shared daily quota = 2
  const r1 = await instanceA.checkAndConsumeDistributed(sharedRedisSim, 'uid:u1', 'verified', now);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = await instanceB.checkAndConsumeDistributed(sharedRedisSim, 'uid:u1', 'verified', now);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  // 3rd call from User 1 on Instance A is rejected
  const r3 = await instanceA.checkAndConsumeDistributed(sharedRedisSim, 'uid:u1', 'verified', now);
  assert.equal(r3.allowed, false);
  assert.equal(r3.reason, 'DAILY_QUOTA_EXCEEDED');

  // Cache hit refund on Instance B frees slot for User 1
  await instanceB.refundDistributed(sharedRedisSim, 'uid:u1', now);
  const afterRefund = await instanceA.peekDistributed(sharedRedisSim, 'uid:u1', 'verified', now);
  assert.equal(afterRefund.remaining, 1);

  // User 2 + User 3 exhaust global daily cap (3) across instances
  assert.equal(
    (await instanceA.checkAndConsumeDistributed(sharedRedisSim, 'uid:u2', 'verified', now)).allowed,
    true,
  );
  assert.equal(
    (await instanceB.checkAndConsumeDistributed(sharedRedisSim, 'uid:u3', 'verified', now)).allowed,
    true,
  );
  const globalBlocked = await instanceA.checkAndConsumeDistributed(
    sharedRedisSim,
    'uid:u4',
    'verified',
    now,
  );
  assert.equal(globalBlocked.allowed, false);
  assert.equal(globalBlocked.reason, 'GLOBAL_DAILY_BUDGET_REACHED');
});

test('createDistributedStateStoreFromEnv defaults to memory when Redis env vars are empty or unsafe', () => {
  assert.equal(createDistributedStateStoreFromEnv({}).mode, 'memory');
  assert.equal(
    createDistributedStateStoreFromEnv({
      UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:6379',
      UPSTASH_REDIS_REST_TOKEN: 'secret',
    }).mode,
    'memory',
  );
  assert.equal(
    createDistributedStateStoreFromEnv({
      UPSTASH_REDIS_REST_URL: 'https://valid-redis.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
    }).mode,
    'redis',
  );
});

test('errorMonitor redacts PII and deduplicates/rate-limits repeated crash reports', () => {
  resetClientErrorMonitorState();
  const report = buildSanitizedClientErrorReport({
    source: 'error-boundary',
    error: new Error('Sync failed for student@uni.ac.il phone 054-9876543 id 312456789'),
    route: '/notebook',
    nowMs: 1_700_000_000_000,
  });

  assert.equal(report.message.includes('student@uni.ac.il'), false);
  assert.equal(report.message.includes('054-9876543'), false);
  assert.equal(report.message.includes('312456789'), false);

  // First report allowed; immediate duplicate suppressed
  assert.equal(shouldSendClientErrorReport(report, 1_700_000_000_000), true);
  assert.equal(shouldSendClientErrorReport(report, 1_700_000_005_000), false);

  // Noisy browser ResizeObserver / HMR messages are ignored
  const noisy = buildSanitizedClientErrorReport({
    source: 'window-error',
    error: new Error('ResizeObserver loop completed with undelivered notifications'),
    route: '/',
  });
  assert.equal(shouldSendClientErrorReport(noisy, 1_700_000_010_000), false);
});
