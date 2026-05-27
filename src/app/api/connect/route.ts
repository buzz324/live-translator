import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

// POST /api/connect
// Body: { sdp: string; clientSecret: string }
// Forwards the browser's SDP offer to OpenAI using the ephemeral client secret,
// returns the SDP answer. API key never touches the browser.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { sdp?: string; clientSecret?: string };
  const { sdp, clientSecret } = body;

  if (!sdp || !clientSecret) {
    return NextResponse.json({ error: 'Missing sdp or clientSecret' }, { status: 400 });
  }

  const openaiRes = await fetch(
    'https://api.openai.com/v1/realtime/calls?model=gpt-realtime',
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${clientSecret}`,
        'Content-Type': 'application/sdp',
      },
      body: sdp,
    }
  );

  if (!openaiRes.ok) {
    const text = await openaiRes.text().catch(() => '');
    console.error('[/api/connect] OpenAI error:', openaiRes.status, text);
    return NextResponse.json(
      { error: `OpenAI connect failed (${openaiRes.status})`, detail: text },
      { status: openaiRes.status }
    );
  }

  const sdpAnswer = await openaiRes.text();
  console.log('[/api/connect] SDP exchange success');
  return new Response(sdpAnswer, {
    status: 200,
    headers: { 'Content-Type': 'application/sdp' },
  });
}
