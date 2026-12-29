import { NextResponse } from 'next/server';

export function jsonError(
  status: number,
  error: string,
  extra?: Record<string, unknown>,
  headers?: HeadersInit,
): NextResponse {
  return NextResponse.json({ error, ...extra }, { status, headers });
}

export function rateLimitResponse(error: string, retryAfterSeconds: number): NextResponse {
  return jsonError(
    429,
    error,
    { retryAfterSeconds },
    { 'Retry-After': String(retryAfterSeconds) },
  );
}
