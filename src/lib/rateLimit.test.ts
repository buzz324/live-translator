import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  FileRateLimitStore,
  MemoryRateLimitStore,
  UpstashRateLimitStore,
  describeRateLimitStore,
  getRateLimitConfig,
} from './rateLimit';

describe('getRateLimitConfig', () => {
  it('uses conservative defaults for a personal app', () => {
    const config = getRateLimitConfig({});
    assert.equal(config.loginLimit, 5);
    assert.equal(config.sessionLimit, 10);
    assert.equal(config.connectLimit, 20);
    assert.equal(config.globalSessionLimit, 30);
    assert.equal(config.windowSeconds, 900);
    assert.equal(config.globalWindowSeconds, 3600);
  });
});

describe('MemoryRateLimitStore', () => {
  it('allows requests up to the limit and then blocks until the window resets', async () => {
    const store = new MemoryRateLimitStore();
    const now = 1_000_000;
    assert.equal((await store.hit('session:1.1.1.1', 2, 60, now)).allowed, true);
    assert.equal((await store.hit('session:1.1.1.1', 2, 60, now + 10)).allowed, true);
    const blocked = await store.hit('session:1.1.1.1', 2, 60, now + 20);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds > 0);
    assert.equal((await store.hit('session:1.1.1.1', 2, 60, now + 60_000)).allowed, true);
  });
});

describe('FileRateLimitStore', () => {
  it('shares counts through a local file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lt-rl-'));
    const store = new FileRateLimitStore(join(dir, 'limits.json'));
    const now = 2_000_000;
    assert.equal((await store.hit('login:ip', 1, 30, now)).allowed, true);
    assert.equal((await store.hit('login:ip', 1, 30, now + 5)).allowed, false);
  });
});

describe('UpstashRateLimitStore', () => {
  it('increments a shared Redis key through the REST API', async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/pipeline')) {
        return new Response(JSON.stringify([{ result: 1 }, { result: -1 }]), { status: 200 });
      }
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    };

    const store = new UpstashRateLimitStore('https://example.upstash.io', 'token', fetchImpl);
    const result = await store.hit('session:ip', 10, 60, 3_000_000);
    assert.equal(result.allowed, true);
    assert.equal(calls[0], 'https://example.upstash.io/pipeline');
    assert.match(calls[1] ?? '', /\/expire\//);
  });
});

describe('describeRateLimitStore', () => {
  it('prefers Upstash when both REST credentials are present', () => {
    assert.equal(describeRateLimitStore({}), 'memory');
    assert.equal(describeRateLimitStore({ RATE_LIMIT_STORE: 'file' }), 'file');
    assert.equal(describeRateLimitStore({
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'token',
    }), 'upstash');
  });
});
