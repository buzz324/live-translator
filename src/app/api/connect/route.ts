import { handleConnectPost } from '@/lib/apiHandlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/connect
// Body: { sdp: string }
// Requires a signed access cookie and the HttpOnly realtime cookie set by
// /api/session. Forwards the browser SDP offer to OpenAI and returns the answer.
export async function POST(request: Request) {
  return handleConnectPost(request);
}
