# Live Translator

Real-time voice translation with the OpenAI Realtime API over WebRTC.

## Modes

- **One-way** (default): speak English and hear the selected target language.
- **Conversation**: pick two languages. Either person can speak, and the app translates into the other language without switching direction by hand.

Each session keeps a scrollable history of every phrase and its translation, with the languages labelled for that turn. You can copy the history or export it as a text file during the session and after you stop. Stopping ends the microphone session and stays on the session screen so the history is still available.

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
