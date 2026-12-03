/**
 * Multi-Instance Distributed State Store (Redis / Upstash REST Ready)
 *
 * - Default mode: Zero-config bounded InMemoryStateStore (ideal for single-instance pilot).
 * - Multi-instance Cloud Run mode: Activates UpstashRestRedisStore automatically when
 *   UPSTASH_REDIS_REST_URL (HTTPS public host) and UPSTASH_REDIS_REST_TOKEN are set.
 * - Resilience: Every remote Redis operation uses a tight timeout (1.5s) and falls back
 *   transparently to the local in-memory store on transient network hiccups.
 */

export interface DistributedStateStore {
  readonly mode: 'memory' | 'redis';
  incrementCounter(key: string, ttlSeconds: number): Promise<number>;
  decrementCounter(key: string): Promise<number>;
  getCounter(key: string): Promise<number>;
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds: number): Promise<void>;
}

/**
 * Validates that an outbound URL is strictly HTTPS and does not target loopback,
 * RFC1918 private networks, or cloud link-local metadata endpoints.
 */
export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    // Block IPv4 loopback, private, and link-local / metadata ranges
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const a = Number(ipv4Match[1]);
      const b = Number(ipv4Match[2]);
      if (
        a === 127 ||
        a === 10 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

interface MemoryEntry {
  value: unknown;
  expiresAt: number;
}

export class InMemoryStateStore implements DistributedStateStore {
  public readonly mode = 'memory' as const;
  private readonly entries = new Map<string, MemoryEntry>();
  private readonly maxEntries: number;

  constructor(maxEntries = 12_000) {
    this.maxEntries = maxEntries;
  }

  private pruneIfNeeded(now: number): void {
    if (this.entries.size < this.maxEntries) return;
    for (const [k, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now) {
        this.entries.delete(k);
      }
    }
    if (this.entries.size >= this.maxEntries) {
      const evictCount = Math.max(1, Math.floor(this.maxEntries * 0.1));
      let removed = 0;
      for (const k of this.entries.keys()) {
        this.entries.delete(k);
        if (++removed >= evictCount) break;
      }
    }
  }

  private getValid(key: string, now: number): MemoryEntry | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.entries.delete(key);
      return null;
    }
    return entry;
  }

  public async incrementCounter(key: string, ttlSeconds: number): Promise<number> {
    const now = Date.now();
    this.pruneIfNeeded(now);
    const existing = this.getValid(key, now);
    const nextVal = (typeof existing?.value === 'number' ? existing.value : 0) + 1;
    const expiresAt = existing ? existing.expiresAt : now + Math.max(1, ttlSeconds) * 1000;
    this.entries.set(key, { value: nextVal, expiresAt });
    return nextVal;
  }

  public async decrementCounter(key: string): Promise<number> {
    const now = Date.now();
    const existing = this.getValid(key, now);
    if (!existing || typeof existing.value !== 'number') return 0;
    const nextVal = Math.max(0, existing.value - 1);
    this.entries.set(key, { value: nextVal, expiresAt: existing.expiresAt });
    return nextVal;
  }

  public async getCounter(key: string): Promise<number> {
    const existing = this.getValid(key, Date.now());
    return existing && typeof existing.value === 'number' ? existing.value : 0;
  }

  public async getJson<T>(key: string): Promise<T | null> {
    const existing = this.getValid(key, Date.now());
    if (!existing || existing.value === undefined) return null;
    return existing.value as T;
  }

  public async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const now = Date.now();
    this.pruneIfNeeded(now);
    this.entries.set(key, {
      value,
      expiresAt: now + Math.max(1, ttlSeconds) * 1000,
    });
  }
}

export class UpstashRestRedisStore implements DistributedStateStore {
  public readonly mode = 'redis' as const;
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fallback: InMemoryStateStore;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: {
    restUrl: string;
    restToken: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }) {
    if (!isSafePublicHttpsUrl(opts.restUrl)) {
      throw new Error('UPSTASH_REDIS_REST_URL must be a valid public HTTPS URL');
    }
    this.baseUrl = opts.restUrl.trim().replace(/\/+$/, '');
    this.token = opts.restToken.trim();
    this.fallback = new InMemoryStateStore();
    this.fetchImpl = opts.fetchImpl || fetch;
    this.timeoutMs = opts.timeoutMs ?? 1500;
  }

  private async runPipeline(commands: Array<Array<string | number>>): Promise<unknown[] | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const resp = await this.fetchImpl(`${this.baseUrl}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(commands),
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const body = (await resp.json()) as Array<{ result?: unknown; error?: string }>;
      if (!Array.isArray(body)) return null;
      return body.map((item) => (item && !item.error ? item.result : null));
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  public async incrementCounter(key: string, ttlSeconds: number): Promise<number> {
    const ttl = Math.max(1, Math.round(ttlSeconds));
    const res = await this.runPipeline([
      ['INCR', key],
      ['EXPIRE', key, ttl, 'NX'],
    ]);
    if (res && typeof res[0] === 'number') {
      return res[0];
    }
    return this.fallback.incrementCounter(key, ttl);
  }

  public async decrementCounter(key: string): Promise<number> {
    const res = await this.runPipeline([['DECR', key]]);
    if (res && typeof res[0] === 'number') {
      if (res[0] < 0) {
        void this.runPipeline([['SET', key, '0', 'KEEPTTL']]);
        return 0;
      }
      return res[0];
    }
    return this.fallback.decrementCounter(key);
  }

  public async getCounter(key: string): Promise<number> {
    const res = await this.runPipeline([['GET', key]]);
    if (res) {
      const raw = res[0];
      if (raw === null || raw === undefined) return 0;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return this.fallback.getCounter(key);
  }

  public async getJson<T>(key: string): Promise<T | null> {
    const res = await this.runPipeline([['GET', key]]);
    if (res) {
      const raw = res[0];
      if (typeof raw !== 'string' || !raw) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    }
    return this.fallback.getJson<T>(key);
  }

  public async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const ttl = Math.max(1, Math.round(ttlSeconds));
    const serialized = JSON.stringify(value);
    const res = await this.runPipeline([['SET', key, serialized, 'EX', ttl]]);
    if (!res) {
      await this.fallback.setJson(key, value, ttl);
    }
  }
}

export function createDistributedStateStoreFromEnv(
  env: Record<string, string | undefined> = process.env,
): DistributedStateStore {
  const restUrl = (env.UPSTASH_REDIS_REST_URL || '').trim();
  const restToken = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (restUrl && restToken && isSafePublicHttpsUrl(restUrl)) {
    return new UpstashRestRedisStore({ restUrl, restToken });
  }
  return new InMemoryStateStore();
}
