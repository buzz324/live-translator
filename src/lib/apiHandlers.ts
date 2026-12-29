import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import {
  ACCESS_COOKIE,
  CLIENT_SECRET_TTL_SECONDS,
  REALTIME_COOKIE,
  cookieOptions,
  createAccessToken,
  getAccessConfig,
  isAuthenticatedRequest,
  openRealtimeSecret,
  passwordsMatch,
  readCookie,
  sealRealtimeSecret,
} from './access';
import { enforceRateLimit, requireAuthenticated, requireConfiguredAccess, type GuardDeps, type GuardEnv } from './guard';
import { jsonError } from './http';
import {
  buildRealtimeSessionConfig,
  parseSessionBody,
  type SessionRequestBody,
} from './session';

const MAX_SDP_CHARS = 64_000;

export interface SessionMintResult {
  value: string;
}

export interface ApiDeps extends GuardDeps {
  env?: GuardEnv;
  createClientSecret?: (params: {
    expiresAfterSeconds: number;
    session: ReturnType<typeof buildRealtimeSessionConfig>;
  }) => Promise<SessionMintResult>;
  fetchImpl?: typeof fetch;
}

async function defaultCreateClientSecret(
  apiKey: string,
  params: { expiresAfterSeconds: number; session: ReturnType<typeof buildRealtimeSessionConfig> },
): Promise<SessionMintResult> {
  const client = new OpenAI({ apiKey });
  const tokenRes = await client.realtime.clientSecrets.create({
    expires_after: { anchor: 'created_at', seconds: params.expiresAfterSeconds },
    session: params.session,
  });
  return { value: tokenRes.value };
}

export async function handleAccessGet(request: Request, deps: ApiDeps = {}) {
  const env = deps.env ?? process.env;
  const config = getAccessConfig(env);
  if (!config.ok) {
    return NextResponse.json({
      authenticated: false,
      configured: false,
      error: config.error,
    }, { status: 503 });
  }

  return NextResponse.json({
    authenticated: isAuthenticatedRequest(request, env, deps.now),
    configured: true,
  });
}

export async function handleAccessPost(request: Request, deps: ApiDeps = {}) {
  const env = deps.env ?? process.env;
  const configured = await requireConfiguredAccess(env);
  if (!configured.ok) return configured.response;

  const limited = await enforceRateLimit(request, 'login', { ...deps, env });
  if (!limited.ok) return limited.response;

  const body = await request.json().catch(() => ({})) as { password?: string };
  const password = typeof body.password === 'string' ? body.password : '';
  if (!passwordsMatch(password, configured.config.password)) {
    return jsonError(401, 'Incorrect password.');
  }

  const maxAge = configured.config.cookieHours * 60 * 60;
  const token = createAccessToken(configured.config.secret, deps.now ?? Date.now(), maxAge * 1000);
  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(ACCESS_COOKIE, token, cookieOptions(maxAge, configured.config.production));
  return response;
}

export async function handleAccessDelete(_request: Request, deps: ApiDeps = {}) {
  const env = deps.env ?? process.env;
  const config = getAccessConfig(env);
  const production = config.ok ? config.production : env.NODE_ENV === 'production';
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(ACCESS_COOKIE, '', cookieOptions(0, production));
  response.cookies.set(REALTIME_COOKIE, '', cookieOptions(0, production));
  return response;
}

export async function handleSessionPost(request: Request, deps: ApiDeps = {}) {
  const env = deps.env ?? process.env;
  const auth = await requireAuthenticated(request, { ...deps, env });
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => ({})) as SessionRequestBody;
  const parsed = parseSessionBody(body);
  if (!parsed.ok) {
    return jsonError(400, parsed.error);
  }

  const limited = await enforceRateLimit(request, 'session', { ...deps, env });
  if (!limited.ok) return limited.response;

  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey && !deps.createClientSecret) {
    return jsonError(500, 'OPENAI_API_KEY not configured');
  }

  const session = buildRealtimeSessionConfig(parsed.config);
  const createClientSecret = deps.createClientSecret
    ?? ((params) => defaultCreateClientSecret(apiKey!, params));

  let minted: SessionMintResult;
  try {
    minted = await createClientSecret({
      expiresAfterSeconds: CLIENT_SECRET_TTL_SECONDS,
      session,
    });
  } catch (error) {
    console.error('[/api/session] OpenAI error:', error);
    return jsonError(502, 'Could not start a translation session.');
  }

  const response = NextResponse.json({
    ok: true,
    mode: parsed.config.mode,
    language: parsed.config.languageB,
    languageA: parsed.config.languageA,
    languageB: parsed.config.languageB,
  });
  response.cookies.set(
    REALTIME_COOKIE,
    sealRealtimeSecret(minted.value, auth.config.secret, deps.now ?? Date.now()),
    cookieOptions(CLIENT_SECRET_TTL_SECONDS, auth.config.production),
  );
  return response;
}

export async function handleConnectPost(request: Request, deps: ApiDeps = {}) {
  const env = deps.env ?? process.env;
  const auth = await requireAuthenticated(request, { ...deps, env });
  if (!auth.ok) return auth.response;

  const limited = await enforceRateLimit(request, 'connect', { ...deps, env });
  if (!limited.ok) return limited.response;

  const clientSecret = openRealtimeSecret(
    readCookie(request.headers.get('cookie'), REALTIME_COOKIE),
    auth.config.secret,
    deps.now ?? Date.now(),
  );
  if (!clientSecret) {
    return jsonError(401, 'Start a new session before connecting.');
  }

  const body = await request.json().catch(() => ({})) as { sdp?: string };
  const sdp = typeof body.sdp === 'string' ? body.sdp : '';
  if (!sdp) {
    return jsonError(400, 'Missing sdp');
  }
  if (sdp.length > MAX_SDP_CHARS) {
    return jsonError(400, 'SDP is too large');
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const openaiRes = await fetchImpl(
    'https://api.openai.com/v1/realtime/calls?model=gpt-realtime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clientSecret}`,
        'Content-Type': 'application/sdp',
      },
      body: sdp,
    },
  );

  if (!openaiRes.ok) {
    const text = await openaiRes.text().catch(() => '');
    console.error('[/api/connect] OpenAI error:', openaiRes.status, text);
    return jsonError(openaiRes.status, `OpenAI connect failed (${openaiRes.status})`);
  }

  const sdpAnswer = await openaiRes.text();
  const response = new NextResponse(sdpAnswer, {
    status: 200,
    headers: { 'Content-Type': 'application/sdp' },
  });
  response.cookies.set(REALTIME_COOKIE, '', cookieOptions(0, auth.config.production));
  return response;
}
