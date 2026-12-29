# Live Translator

Real-time voice translation with the OpenAI Realtime API over WebRTC.

## Modes

- **One-way** (default): speak English and hear the selected target language.
- **Conversation**: pick two languages. Either person can speak, and the app translates into the other language without switching direction by hand.

## Getting Started

Copy `.env.local.example` to `.env.local` and set `OPENAI_API_KEY`.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run dev` — start the development server
- `npm run build` — production build
- `npm run lint` — lint the app
- `npm test` — run unit tests
