import { getAccessConfig, isAuthenticatedRequest, type AccessEnv } from './access';
import { getClientIp } from './clientIp';
import { jsonError, rateLimitResponse } from './http';
import {
  getRateLimitConfig,
  getRateLimitStore,
  type RateLimitEnv,
  type RateLimitStore,
} from './rateLimit';

export type GuardEnv = AccessEnv & RateLimitEnv & {
  OPENAI_API_KEY?: string;
};

export interface GuardDeps {
  env?: GuardEnv;
  store?: RateLimitStore;
  now?: number;
}

export async function requireConfiguredAccess(env: GuardEnv = process.env) {
  const config = getAccessConfig(env);
  if (!config.ok) {
    return { ok: false as const, response: jsonError(503, config.error) };
  }
  return { ok: true as const, config };
}

export async function requireAuthenticated(request: Request, deps: GuardDeps = {}) {
  const env = deps.env ?? process.env;
  const configured = await requireConfiguredAccess(env);
  if (!configured.ok) return configured;

  if (!isAuthenticatedRequest(request, env, deps.now)) {
    return { ok: false as const, response: jsonError(401, 'Sign in to use the translator.') };
  }

  return configured;
}

export async function enforceRateLimit(
  request: Request,
  kind: 'login' | 'session' | 'connect',
  deps: GuardDeps = {},
) {
  const env = deps.env ?? process.env;
  const store = deps.store ?? getRateLimitStore(env);
  const limits = getRateLimitConfig(env);
  const ip = getClientIp(request);
  const now = deps.now ?? Date.now();

  try {
    const limit = kind === 'login'
      ? limits.loginLimit
      : kind === 'session'
        ? limits.sessionLimit
        : limits.connectLimit;
    const hit = await store.hit(`${kind}:${ip}`, limit, limits.windowSeconds, now);
    if (!hit.allowed) {
      const message = kind === 'login'
        ? 'Too many sign-in attempts. Try again later.'
        : kind === 'session'
          ? 'Too many sessions started. Try again later.'
          : 'Too many connection attempts. Try again later.';
      return { ok: false as const, response: rateLimitResponse(message, hit.retryAfterSeconds) };
    }

    if (kind === 'session') {
      const globalHit = await store.hit('global:session', limits.globalSessionLimit, limits.globalWindowSeconds, now);
      if (!globalHit.allowed) {
        return {
          ok: false as const,
          response: rateLimitResponse(
            'The translator has reached its session limit. Try again later.',
            globalHit.retryAfterSeconds,
          ),
        };
      }
    }

    return { ok: true as const };
  } catch {
    return {
      ok: false as const,
      response: jsonError(503, 'Rate limiting is unavailable. Try again later.'),
    };
  }
}
