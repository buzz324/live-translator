import { NextResponse } from 'next/server';
import OpenAI from 'openai';

export const runtime = 'nodejs';

// POST /api/session
// Body: { language: string }
// Returns: { clientSecret: string } — ephemeral token for WebRTC connection
export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'OPENAI_API_KEY not configured' }, { status: 500 });
  }

  const body = await request.json().catch(() => ({})) as { language?: string };
  const targetLanguage = body.language ?? 'Spanish';

  const client = new OpenAI({ apiKey });

  // GA Realtime API: create ephemeral client secret (no params — model/instructions
  // are configured via session.update on the data channel after connecting)
  const tokenRes = await client.realtime.clientSecrets.create({});

  // Build the system prompt server-side so it never touches the browser
  const systemPrompt =
    `You are a real-time interpreter. The user will speak in English. ` +
    `Translate everything they say into ${targetLanguage} and speak the translation immediately. ` +
    `Do not add any commentary or explanations. Simply speak the translated text in ${targetLanguage}.`;

  return NextResponse.json({
    clientSecret: tokenRes.value,
    language: targetLanguage,
    systemPrompt,
  });
}
