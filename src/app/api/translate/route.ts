import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'OPENAI_API_KEY not configured' }, { status: 500 });
  }

  const formData = await request.formData();
  const audio = formData.get('audio') as Blob | null;
  const language = (formData.get('language') as string) ?? 'Spanish';

  if (!audio) {
    return NextResponse.json({ error: 'Missing audio field' }, { status: 400 });
  }

  // Step 1: Transcribe with Whisper
  const whisperForm = new FormData();
  whisperForm.append('file', audio, 'audio.webm');
  whisperForm.append('model', 'whisper-1');
  whisperForm.append('language', 'en');

  const whisperRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}` },
    body: whisperForm,
  });

  if (!whisperRes.ok) {
    const err = await whisperRes.json().catch(() => ({}));
    console.error('[/api/translate] Whisper error:', err);
    return NextResponse.json({ error: 'Transcription failed', detail: err }, { status: whisperRes.status });
  }

  const { text: transcript } = await whisperRes.json() as { text: string };

  if (!transcript?.trim()) {
    // No speech detected — return empty signal
    return NextResponse.json({ transcript: '', translation: '', audio: null });
  }

  console.log('[/api/translate] transcript:', transcript);

  // Step 2: Translate with GPT-4o
  const gptRes = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4o',
      messages: [
        {
          role: 'system',
          content: `You are a professional translator. Translate the following English text into ${language}. Output only the translation — no explanations, no quotes, no commentary.`,
        },
        { role: 'user', content: transcript },
      ],
      temperature: 0.2,
    }),
  });

  if (!gptRes.ok) {
    const err = await gptRes.json().catch(() => ({}));
    console.error('[/api/translate] GPT error:', err);
    return NextResponse.json({ error: 'Translation failed', detail: err }, { status: gptRes.status });
  }

  const gptData = await gptRes.json() as { choices: Array<{ message: { content: string } }> };
  const translation = gptData.choices[0]?.message?.content?.trim() ?? '';

  console.log('[/api/translate] translation:', translation);

  // Step 3: Synthesise speech with TTS
  const ttsRes = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'tts-1',
      input: translation,
      voice: 'alloy',
      response_format: 'mp3',
    }),
  });

  if (!ttsRes.ok) {
    const err = await ttsRes.json().catch(() => ({}));
    console.error('[/api/translate] TTS error:', err);
    // Return text without audio — still useful
    return NextResponse.json({ transcript, translation, audio: null });
  }

  // Stream TTS audio directly back to client
  const audioBuffer = await ttsRes.arrayBuffer();
  const audioBase64 = Buffer.from(audioBuffer).toString('base64');

  return NextResponse.json({ transcript, translation, audio: audioBase64 });
}
