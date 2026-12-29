import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACCESS_COOKIE,
  REALTIME_COOKIE,
  createAccessToken,
  sealRealtimeSecret,
} from './access';
import {
  handleAccessGet,
  handleAccessPost,
  handleConnectPost,
  handleSessionPost,
} from './apiHandlers';
import { MemoryRateLimitStore } from './rateLimit';

const env = {
  NODE_ENV: 'production',
  ACCESS_PASSWORD: 'correct-horse',
  ACCESS_SECRET: 'signing-secret-value',
  OPENAI_API_KEY: 'sk-test',
};

function cookieHeader(token: string, realtime?: string): string {
  return realtime
    ? `${ACCESS_COOKIE}=${token}; ${REALTIME_COOKIE}=${realtime}`
    : `${ACCESS_COOKIE}=${token}`;
}

function authedRequest(url: string, body: unknown, extraEnv = env): Request {
  const token = createAccessToken(extraEnv.ACCESS_SECRET, Date.now(), 60_000);
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      cookie: cookieHeader(token),
      'x-forwarded-for': '203.0.113.10',
    },
    body: JSON.stringify(body),
  });
}

describe('access endpoints', () => {
  it('fails closed in production when access is not configured', async () => {
    const response = await handleAccessGet(new Request('http://localhost/api/access'), {
      env: { NODE_ENV: 'production' },
    });
    assert.equal(response.status, 503);
    const json = await response.json() as { configured: boolean };
    assert.equal(json.configured, false);
  });

  it('rejects a wrong password and accepts the configured password', async () => {
    const store = new MemoryRateLimitStore();
    const denied = await handleAccessPost(new Request('http://localhost/api/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.8' },
      body: JSON.stringify({ password: 'nope' }),
    }), { env, store });
    assert.equal(denied.status, 401);

    const allowed = await handleAccessPost(new Request('http://localhost/api/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.8' },
      body: JSON.stringify({ password: 'correct-horse' }),
    }), { env, store });
    assert.equal(allowed.status, 200);
    assert.match(allowed.headers.get('set-cookie') ?? '', /lt_access=/);
    assert.match(allowed.headers.get('set-cookie') ?? '', /HttpOnly/i);
  });

  it('rate limits sign-in attempts', async () => {
    const store = new MemoryRateLimitStore();
    const limitedEnv = { ...env, LOGIN_RATE_LIMIT: '2' };
    for (let i = 0; i < 2; i += 1) {
      const response = await handleAccessPost(new Request('http://localhost/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.4' },
        body: JSON.stringify({ password: 'nope' }),
      }), { env: limitedEnv, store });
      assert.equal(response.status, 401);
    }

    const blocked = await handleAccessPost(new Request('http://localhost/api/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.4' },
      body: JSON.stringify({ password: 'correct-horse' }),
    }), { env: limitedEnv, store });
    assert.equal(blocked.status, 429);
    const json = await blocked.json() as { error: string };
    assert.match(json.error, /Too many sign-in attempts/);
  });
});

describe('protected OpenAI endpoints', () => {
  it('refuses unauthenticated session and connect requests without calling OpenAI', async () => {
    let minted = 0;
    let connected = 0;

    const session = await handleSessionPost(new Request('http://localhost/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'Spanish' }),
    }), {
      env,
      store: new MemoryRateLimitStore(),
      createClientSecret: async () => {
        minted += 1;
        return { value: 'ek_should_not_mint' };
      },
    });
    assert.equal(session.status, 401);

    const connect = await handleConnectPost(new Request('http://localhost/api/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sdp: 'v=0' }),
    }), {
      env,
      store: new MemoryRateLimitStore(),
      fetchImpl: async () => {
        connected += 1;
        return new Response('answer', { status: 200 });
      },
    });
    assert.equal(connect.status, 401);
    assert.equal(minted, 0);
    assert.equal(connected, 0);
  });

  it('fails closed in production on protected routes when access is missing', async () => {
    let minted = 0;
    const response = await handleSessionPost(new Request('http://localhost/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'Spanish' }),
    }), {
      env: { NODE_ENV: 'production', OPENAI_API_KEY: 'sk-test' },
      createClientSecret: async () => {
        minted += 1;
        return { value: 'ek_should_not_mint' };
      },
    });
    assert.equal(response.status, 503);
    assert.equal(minted, 0);
  });

  it('mints a constrained session for an authorised user and keeps the secret off the JSON body', async () => {
    let captured: { expiresAfterSeconds: number; session: { instructions: string; tool_choice: string; max_output_tokens: number } } | undefined;
    const response = await handleSessionPost(authedRequest('http://localhost/api/session', { language: 'French' }), {
      env,
      store: new MemoryRateLimitStore(),
      createClientSecret: async (params) => {
        captured = params;
        return { value: 'ek_live_secret' };
      },
    });

    assert.equal(response.status, 200);
    const json = await response.json() as Record<string, unknown>;
    assert.equal(json.clientSecret, undefined);
    assert.equal(json.systemPrompt, undefined);
    assert.equal(json.languageB, 'French');
    assert.match(response.headers.get('set-cookie') ?? '', /lt_realtime=/);
    assert.equal(captured?.expiresAfterSeconds, 120);
    assert.match(captured?.session.instructions ?? '', /French/);
    assert.equal(captured?.session.tool_choice, 'none');
    assert.equal(captured?.session.max_output_tokens, 1024);
  });

  it('rejects unknown languages before minting a session', async () => {
    let minted = 0;
    const response = await handleSessionPost(authedRequest('http://localhost/api/session', { language: 'Klingon' }), {
      env,
      store: new MemoryRateLimitStore(),
      createClientSecret: async () => {
        minted += 1;
        return { value: 'ek_should_not_mint' };
      },
    });
    assert.equal(response.status, 400);
    assert.equal(minted, 0);
  });

  it('rate limits session creation per client and globally', async () => {
    const store = new MemoryRateLimitStore();
    const createClientSecret = async () => ({ value: 'ek_live_secret' });

    const perClientEnv = { ...env, SESSION_RATE_LIMIT: '1', GLOBAL_SESSION_LIMIT: '10' };
    const first = await handleSessionPost(authedRequest('http://localhost/api/session', { language: 'Spanish' }), {
      env: perClientEnv,
      store,
      createClientSecret,
    });
    assert.equal(first.status, 200);

    const second = await handleSessionPost(authedRequest('http://localhost/api/session', { language: 'Spanish' }), {
      env: perClientEnv,
      store,
      createClientSecret,
    });
    assert.equal(second.status, 429);
    const perClientJson = await second.json() as { error: string };
    assert.match(perClientJson.error, /Too many sessions/);

    const globalStore = new MemoryRateLimitStore();
    const globalEnv = { ...env, SESSION_RATE_LIMIT: '10', GLOBAL_SESSION_LIMIT: '1' };
    const token = createAccessToken(env.ACCESS_SECRET, Date.now(), 60_000);
    const firstGlobal = await handleSessionPost(new Request('http://localhost/api/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookieHeader(token),
        'x-forwarded-for': '203.0.113.21',
      },
      body: JSON.stringify({ language: 'Spanish' }),
    }), { env: globalEnv, store: globalStore, createClientSecret });
    assert.equal(firstGlobal.status, 200);

    const secondGlobal = await handleSessionPost(new Request('http://localhost/api/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookieHeader(token),
        'x-forwarded-for': '203.0.113.22',
      },
      body: JSON.stringify({ language: 'Spanish' }),
    }), { env: globalEnv, store: globalStore, createClientSecret });
    assert.equal(secondGlobal.status, 429);
    const globalJson = await secondGlobal.json() as { error: string };
    assert.match(globalJson.error, /session limit/);
  });

  it('connects only with the HttpOnly realtime cookie and rate limits setup', async () => {
    const store = new MemoryRateLimitStore();
    const token = createAccessToken(env.ACCESS_SECRET, Date.now(), 60_000);
    const realtime = sealRealtimeSecret('ek_live_secret', env.ACCESS_SECRET);
    let seenAuth = '';

    const missingSecret = await handleConnectPost(new Request('http://localhost/api/connect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookieHeader(token),
      },
      body: JSON.stringify({ sdp: 'v=0' }),
    }), {
      env,
      store,
      fetchImpl: async () => new Response('should-not-run', { status: 200 }),
    });
    assert.equal(missingSecret.status, 401);

    const connected = await handleConnectPost(new Request('http://localhost/api/connect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookieHeader(token, realtime),
        'x-forwarded-for': '203.0.113.10',
      },
      body: JSON.stringify({ sdp: 'v=0' }),
    }), {
      env: { ...env, CONNECT_RATE_LIMIT: '1' },
      store,
      fetchImpl: async (_url, init) => {
        seenAuth = String((init?.headers as Record<string, string>).Authorization);
        return new Response('sdp-answer', { status: 200 });
      },
    });
    assert.equal(connected.status, 200);
    assert.equal(await connected.text(), 'sdp-answer');
    assert.equal(seenAuth, 'Bearer ek_live_secret');

    const blocked = await handleConnectPost(new Request('http://localhost/api/connect', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: cookieHeader(token, sealRealtimeSecret('ek_live_secret', env.ACCESS_SECRET)),
        'x-forwarded-for': '203.0.113.10',
      },
      body: JSON.stringify({ sdp: 'v=0' }),
    }), {
      env: { ...env, CONNECT_RATE_LIMIT: '1' },
      store,
      fetchImpl: async () => new Response('should-not-run', { status: 200 }),
    });
    assert.equal(blocked.status, 429);
  });
});
