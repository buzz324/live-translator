import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const ACCESS_COOKIE = 'lt_access';
export const REALTIME_COOKIE = 'lt_realtime';

export const DEFAULT_ACCESS_COOKIE_HOURS = 12;
export const REALTIME_COOKIE_SECONDS = 120;
export const CLIENT_SECRET_TTL_SECONDS = 120;

const TOKEN_VERSION = 'v1';

export type AccessEnv = {
  NODE_ENV?: string;
  ACCESS_PASSWORD?: string;
  ACCESS_SECRET?: string;
  ACCESS_COOKIE_HOURS?: string;
} & Record<string, string | undefined>;

export type AccessConfig =
  | {
      ok: true;
      password: string;
      secret: string;
      cookieHours: number;
      production: boolean;
    }
  | {
      ok: false;
      production: boolean;
      error: string;
    };

export interface AccessCookiePayload {
  iat: number;
  exp: number;
}

export interface RealtimeCookiePayload {
  exp: number;
  secret: string;
}

function readEnv(env: AccessEnv = process.env): AccessEnv {
  return env;
}

export function isProduction(env: AccessEnv = process.env): boolean {
  return readEnv(env).NODE_ENV === 'production';
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getAccessConfig(env: AccessEnv = process.env): AccessConfig {
  const production = isProduction(env);
  const password = env.ACCESS_PASSWORD?.trim() ?? '';
  const configuredSecret = env.ACCESS_SECRET?.trim() ?? '';
  const cookieHours = parsePositiveInt(env.ACCESS_COOKIE_HOURS, DEFAULT_ACCESS_COOKIE_HOURS);

  if (!password) {
    return {
      ok: false,
      production,
      error: production
        ? 'Access is not configured on the server.'
        : 'ACCESS_PASSWORD is not set. Add it to .env.local before using the app.',
    };
  }

  if (production && password.length < 8) {
    return {
      ok: false,
      production,
      error: 'Access is not configured on the server.',
    };
  }

  if (production && !configuredSecret) {
    return {
      ok: false,
      production,
      error: 'Access is not configured on the server.',
    };
  }

  const secret = configuredSecret || createHash('sha256').update(`live-translator-dev:${password}`).digest('hex');

  return { ok: true, password, secret, cookieHours, production };
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function passwordsMatch(provided: string, expected: string): boolean {
  const left = sha256(provided);
  const right = sha256(expected);
  return timingSafeEqual(left, right);
}

function base64UrlEncode(value: Buffer | string): string {
  const buffer = typeof value === 'string' ? Buffer.from(value) : value;
  return buffer.toString('base64url');
}

function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value, 'base64url');
}

function sign(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function signaturesMatch(actual: string, expected: string): boolean {
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function createAccessToken(secret: string, now = Date.now(), ttlMs: number): string {
  const payload: AccessCookiePayload = {
    iat: Math.floor(now / 1000),
    exp: Math.floor((now + ttlMs) / 1000),
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const body = `${TOKEN_VERSION}.${encoded}`;
  return `${body}.${sign(secret, body)}`;
}

export function readAccessToken(token: string | undefined, secret: string, now = Date.now()): AccessCookiePayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return null;
  const [, encoded, signature] = parts;
  const body = `${TOKEN_VERSION}.${encoded}`;
  if (!signaturesMatch(signature, sign(secret, body))) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(encoded).toString('utf8')) as AccessCookiePayload;
    if (typeof payload.exp !== 'number' || typeof payload.iat !== 'number') return null;
    if (payload.exp * 1000 <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

function encryptionKey(secret: string): Buffer {
  return sha256(`realtime:${secret}`);
}

export function sealRealtimeSecret(clientSecret: string, secret: string, now = Date.now(), ttlMs = REALTIME_COOKIE_SECONDS * 1000): string {
  const payload: RealtimeCookiePayload = {
    exp: Math.floor((now + ttlMs) / 1000),
    secret: clientSecret,
  };
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${base64UrlEncode(iv)}.${base64UrlEncode(encrypted)}.${base64UrlEncode(tag)}`;
}

export function openRealtimeSecret(token: string | undefined, secret: string, now = Date.now()): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const iv = base64UrlDecode(parts[0]);
    const encrypted = base64UrlDecode(parts[1]);
    const tag = base64UrlDecode(parts[2]);
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(secret), iv);
    decipher.setAuthTag(tag);
    const decoded = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const payload = JSON.parse(decoded) as RealtimeCookiePayload;
    if (typeof payload.secret !== 'string' || typeof payload.exp !== 'number') return null;
    if (payload.exp * 1000 <= now) return null;
    return payload.secret;
  } catch {
    return null;
  }
}

export function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName === name) {
      return rest.join('=');
    }
  }
  return undefined;
}

export function cookieOptions(maxAgeSeconds: number, production: boolean) {
  return {
    httpOnly: true,
    secure: production,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

export function isAuthenticatedRequest(request: Request, env: AccessEnv = process.env, now = Date.now()): boolean {
  const config = getAccessConfig(env);
  if (!config.ok) return false;
  const token = readCookie(request.headers.get('cookie'), ACCESS_COOKIE);
  return readAccessToken(token, config.secret, now) !== null;
}
