# Live Translator

Real-time voice translation with the OpenAI Realtime API over WebRTC.

## Modes

- **One-way** (default): speak English and hear the selected target language.
- **Conversation**: pick two languages. Either person can speak, and the app translates into the other language without switching direction by hand.

Each session keeps a scrollable history of every phrase and its translation, with the languages labelled for that turn. You can copy the history or export it as a text file during the session and after you stop. Stopping ends the microphone session and stays on the session screen so the history is still available.

Sessions with at least one phrase are also saved in this browser on the device (`localStorage`). They survive leaving or reloading the page, including when a session ends without pressing Stop. Empty sessions are not saved. The home page lists past sessions for a signed-in user so you can open, copy, export, delete one, or clear all. The app keeps the 20 most recent saved sessions. If browser storage is unavailable or the saved data is corrupted, the live translator still works and the saved-session list stays empty.

## Getting Started

Copy `.env.local.example` to `.env.local` and set the required values:

```bash
OPENAI_API_KEY=sk-...
ACCESS_PASSWORD=choose-a-private-password
ACCESS_SECRET=replace-with-a-long-random-string
```

Generate a secret with `openssl rand -hex 32`. Do not commit `.env.local`.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with `ACCESS_PASSWORD`.

## Access control

This is a personal app. Anyone who can open the site must sign in with the shared `ACCESS_PASSWORD` before a translation session can start.

- The server sets an HttpOnly signed cookie after a successful sign-in.
- `/api/session` and `/api/connect` refuse unauthenticated requests and do not call OpenAI.
- Saved sessions are stored only on the device and are shown in the UI only after sign-in.
- In production, the app fails closed if `ACCESS_PASSWORD` or `ACCESS_SECRET` is missing, or if the password is shorter than 8 characters.
- The unused `/api/translate` Whisper/GPT/TTS route has been removed. The live UI uses the Realtime endpoints only.

The OpenAI client secret is minted on the server, bound to a short-lived HttpOnly cookie, and is not returned to browser JavaScript. Language inputs are validated against the supported list. The minted Realtime session is configured on the server with the translation instructions, `gpt-realtime`, no tools, and a 1024 token output cap. OpenAI still allows a connected client to send later `session.update` events, so these settings constrain the default session rather than making the browser unable to change it.

## Rate limits

Defaults:

| Limit | Default |
| --- | --- |
| Sign-in attempts | 5 per 15 minutes per client IP |
| Session creation | 10 per 15 minutes per client IP |
| Connection setup | 20 per 15 minutes per client IP |
| Sessions overall | 30 per hour |

The UI shows the server error when a limit is hit, including sign-in lockouts.

### Where the counters live

The default limiter keeps counts **in memory**. That is honest only for a single Node process, such as `next start` on one server. It does **not** hold across serverless instances, redeploys, or multiple replicas. A determined client could get a fresh allowance on another instance.

You can share counts without adding a paid service:

- `RATE_LIMIT_STORE=file` writes a JSON file on the local disk. Use this on one machine with a writable filesystem. It still does not work across serverless instances.

If you later host on serverless or more than one instance, set both:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

When those are present, the app uses that Redis REST API as the shared store. If the shared store is unreachable, session, connect, and sign-in requests fail closed with HTTP 503.

Client IPs are read from `X-Forwarded-For` or `X-Real-IP`. Only trust those headers if the host overwrites them.

## Scripts

- `npm run dev` — start the development server
- `npm run build` — production build
- `npm run lint` — lint the app
- `npm test` — run unit tests
