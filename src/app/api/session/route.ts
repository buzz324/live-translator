import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import { buildSystemPrompt, parseSessionBody, type SessionRequestBody } from '@/lib/session';

export const runtime = 'nodejs';

// POST /api/session
// Body: { language: string } for one-way, or
//       { mode: 'two-way', languageA: string, languageB: string }
// Returns: { clientSecret: string } — ephemeral token for WebRTC connection
export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'OPENAI_API_KEY not configured' }, { status: 500 });
  }

  const body = await request.json().catch(() => ({})) as SessionRequestBody;
  const parsed = parseSessionBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const client = new OpenAI({ apiKey });

  // GA Realtime API: create ephemeral client secret (no params — model/instructions
  // are configured via session.update on the data channel after connecting)
  const tokenRes = await client.realtime.clientSecrets.create({});

  // Build the system prompt server-side so it never touches the browser
  const systemPrompt = buildSystemPrompt(parsed.config);

  return NextResponse.json({
    clientSecret: tokenRes.value,
    mode: parsed.config.mode,
    language: parsed.config.languageB,
    languageA: parsed.config.languageA,
    languageB: parsed.config.languageB,
    systemPrompt,
  });
}
