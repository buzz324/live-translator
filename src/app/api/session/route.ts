import { handleSessionPost } from '@/lib/apiHandlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/session
// Body: { language: string } for one-way, or
//       { mode: 'two-way', languageA: string, languageB: string }
// Requires a signed access cookie. Mints a short-lived OpenAI client secret
// with the session configured server-side, then stores that secret in an
// HttpOnly cookie for /api/connect.
export async function POST(request: Request) {
  return handleSessionPost(request);
}
