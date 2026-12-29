import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type RateLimitEnv = {
  LOGIN_RATE_LIMIT?: string;
  SESSION_RATE_LIMIT?: string;
  CONNECT_RATE_LIMIT?: string;
  GLOBAL_SESSION_LIMIT?: string;
  RATE_LIMIT_WINDOW_SECONDS?: string;
  GLOBAL_SESSION_WINDOW_SECONDS?: string;
  RATE_LIMIT_STORE?: string;
  RATE_LIMIT_FILE?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
} & Record<string, string | undefined>;

export interface RateLimitConfig {
  loginLimit: number;
  sessionLimit: number;
  connectLimit: number;
  globalSessionLimit: number;
  windowSeconds: number;
  globalWindowSeconds: number;
}

export const DEFAULT_RATE_LIMITS: RateLimitConfig = {
  loginLimit: 5,
  sessionLimit: 10,
  connectLimit: 20,
  globalSessionLimit: 30,
  windowSeconds: 15 * 60,
  globalWindowSeconds: 60 * 60,
};

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  limit: number;
}

export interface RateLimitStore {
  hit(key: string, limit: number, windowSeconds: number, now?: number): Promise<RateLimitResult>;
}

interface WindowState {
  count: number;
  resetAt: number;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getRateLimitConfig(env: RateLimitEnv = process.env): RateLimitConfig {
  return {
    loginLimit: parsePositiveInt(env.LOGIN_RATE_LIMIT, DEFAULT_RATE_LIMITS.loginLimit),
    sessionLimit: parsePositiveInt(env.SESSION_RATE_LIMIT, DEFAULT_RATE_LIMITS.sessionLimit),
    connectLimit: parsePositiveInt(env.CONNECT_RATE_LIMIT, DEFAULT_RATE_LIMITS.connectLimit),
    globalSessionLimit: parsePositiveInt(env.GLOBAL_SESSION_LIMIT, DEFAULT_RATE_LIMITS.globalSessionLimit),
    windowSeconds: parsePositiveInt(env.RATE_LIMIT_WINDOW_SECONDS, DEFAULT_RATE_LIMITS.windowSeconds),
    globalWindowSeconds: parsePositiveInt(env.GLOBAL_SESSION_WINDOW_SECONDS, DEFAULT_RATE_LIMITS.globalWindowSeconds),
  };
}

function resultFor(state: WindowState, limit: number, now: number): RateLimitResult {
  const retryAfterSeconds = Math.max(1, Math.ceil((state.resetAt - now) / 1000));
  if (state.count > limit) {
    return { allowed: false, remaining: 0, retryAfterSeconds, limit };
  }
  return {
    allowed: true,
    remaining: Math.max(0, limit - state.count),
    retryAfterSeconds,
    limit,
  };
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly windows = new Map<string, WindowState>();

  async hit(key: string, limit: number, windowSeconds: number, now = Date.now()): Promise<RateLimitResult> {
    const current = this.windows.get(key);
    const state = !current || current.resetAt <= now
      ? { count: 1, resetAt: now + windowSeconds * 1000 }
      : { count: current.count + 1, resetAt: current.resetAt };
    this.windows.set(key, state);
    return resultFor(state, limit, now);
  }

  reset(): void {
    this.windows.clear();
  }
}

export class FileRateLimitStore implements RateLimitStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async hit(key: string, limit: number, windowSeconds: number, now = Date.now()): Promise<RateLimitResult> {
    const run = this.queue.then(() => this.hitExclusive(key, limit, windowSeconds, now));
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }

  private async hitExclusive(key: string, limit: number, windowSeconds: number, now: number): Promise<RateLimitResult> {
    const windows = await this.read();
    const current = windows[key];
    const state = !current || current.resetAt <= now
      ? { count: 1, resetAt: now + windowSeconds * 1000 }
      : { count: current.count + 1, resetAt: current.resetAt };
    windows[key] = state;
    await this.write(windows);
    return resultFor(state, limit, now);
  }

  private async read(): Promise<Record<string, WindowState>> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, WindowState>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private async write(windows: Record<string, WindowState>): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(windows), 'utf8');
  }
}

export class UpstashRateLimitStore implements RateLimitStore {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async hit(key: string, limit: number, windowSeconds: number, now = Date.now()): Promise<RateLimitResult> {
    const redisKey = `lt:rl:${key}`;
    const response = await this.fetchImpl(`${this.url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['PTTL', redisKey],
      ]),
    });

    if (!response.ok) {
      throw new Error(`Shared rate-limit store failed (${response.status})`);
    }

    const payload = await response.json() as Array<{ result?: number }>;
    const count = Number(payload[0]?.result ?? 0);
    let ttlMs = Number(payload[1]?.result ?? -1);

    if (count === 1 || ttlMs < 0) {
      const expire = await this.fetchImpl(`${this.url.replace(/\/$/, '')}/expire/${encodeURIComponent(redisKey)}/${windowSeconds}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}` },
      });
      if (!expire.ok) {
        throw new Error(`Shared rate-limit store failed (${expire.status})`);
      }
      ttlMs = windowSeconds * 1000;
    }

    const resetAt = now + Math.max(ttlMs, 1000);
    return resultFor({ count, resetAt }, limit, now);
  }
}

export class FailingRateLimitStore implements RateLimitStore {
  async hit(): Promise<RateLimitResult> {
    throw new Error('Shared rate-limit store is unavailable');
  }
}

let cachedStore: RateLimitStore | null = null;
let cachedKey = '';

export function createRateLimitStore(env: RateLimitEnv = process.env, fetchImpl: typeof fetch = fetch): RateLimitStore {
  const upstashUrl = env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    return new UpstashRateLimitStore(upstashUrl, upstashToken, fetchImpl);
  }

  if ((env.RATE_LIMIT_STORE ?? 'memory').trim() === 'file') {
    const filePath = env.RATE_LIMIT_FILE?.trim() || join(tmpdir(), 'live-translator-rate-limit.json');
    return new FileRateLimitStore(filePath);
  }

  return new MemoryRateLimitStore();
}

export function getRateLimitStore(env: RateLimitEnv = process.env): RateLimitStore {
  const key = JSON.stringify({
    store: env.RATE_LIMIT_STORE ?? 'memory',
    file: env.RATE_LIMIT_FILE ?? '',
    url: env.UPSTASH_REDIS_REST_URL ?? '',
    token: env.UPSTASH_REDIS_REST_TOKEN ? 'set' : '',
  });
  if (!cachedStore || cachedKey !== key) {
    cachedStore = createRateLimitStore(env);
    cachedKey = key;
  }
  return cachedStore;
}

export function resetRateLimitStoreForTests(): void {
  cachedStore = null;
  cachedKey = '';
}

export function describeRateLimitStore(env: RateLimitEnv = process.env): 'upstash' | 'file' | 'memory' {
  if (env.UPSTASH_REDIS_REST_URL?.trim() && env.UPSTASH_REDIS_REST_TOKEN?.trim()) return 'upstash';
  if ((env.RATE_LIMIT_STORE ?? 'memory').trim() === 'file') return 'file';
  return 'memory';
}
