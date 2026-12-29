'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AccessForm } from '@/components/AccessForm';
import { LanguageSelector } from '@/components/LanguageSelector';
import { SavedSessionsList } from '@/components/SavedSessionsList';
import {
  CONVERSATION_LANGUAGES,
  DEFAULT_CONVERSATION_LANGUAGE_A,
  DEFAULT_CONVERSATION_LANGUAGE_B,
  LANGUAGES,
} from '@/lib/languages';
import { buildSessionQuery, type TranslationMode } from '@/lib/session';

export default function HomePage() {
  const router = useRouter();
  const [authState, setAuthState] = useState<'loading' | 'signed-out' | 'signed-in'>('loading');
  const [configured, setConfigured] = useState(true);
  const [accessMessage, setAccessMessage] = useState('');
  const [mode, setMode] = useState<TranslationMode>('one-way');
  const [selectedLanguage, setSelectedLanguage] = useState(LANGUAGES[0].code);
  const [languageA, setLanguageA] = useState(DEFAULT_CONVERSATION_LANGUAGE_A);
  const [languageB, setLanguageB] = useState(DEFAULT_CONVERSATION_LANGUAGE_B);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/access')
      .then(async (response) => {
        const json = await response.json().catch(() => ({})) as {
          authenticated?: boolean;
          configured?: boolean;
          error?: string;
        };
        if (cancelled) return;
        setConfigured(json.configured !== false && response.status !== 503);
        setAccessMessage(json.error ?? '');
        setAuthState(json.authenticated ? 'signed-in' : 'signed-out');
      })
      .catch(() => {
        if (cancelled) return;
        setConfigured(false);
        setAccessMessage('Could not check access. Try again.');
        setAuthState('signed-out');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleLanguageA(next: string) {
    setLanguageA(next);
    if (next === languageB) {
      setLanguageB(next === DEFAULT_CONVERSATION_LANGUAGE_B
        ? DEFAULT_CONVERSATION_LANGUAGE_A
        : DEFAULT_CONVERSATION_LANGUAGE_B);
    }
  }

  function handleLanguageB(next: string) {
    setLanguageB(next);
    if (next === languageA) {
      setLanguageA(next === DEFAULT_CONVERSATION_LANGUAGE_A
        ? DEFAULT_CONVERSATION_LANGUAGE_B
        : DEFAULT_CONVERSATION_LANGUAGE_A);
    }
  }

  function handleStart() {
    const query = mode === 'two-way'
      ? buildSessionQuery({ mode, languageA, languageB })
      : buildSessionQuery({ mode: 'one-way', languageA: 'English', languageB: selectedLanguage });
    router.push(`/session?${query}`);
  }

  async function handleSignOut() {
    await fetch('/api/access', { method: 'DELETE' }).catch(() => undefined);
    setAuthState('signed-out');
  }

  if (authState === 'loading') {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400">Loading…</p>
      </main>
    );
  }

  if (authState !== 'signed-in') {
    return (
      <AccessForm
        configured={configured}
        message={accessMessage}
        onSignedIn={() => setAuthState('signed-in')}
      />
    );
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-start p-6 pt-10">
      <div className="w-full max-w-sm space-y-8">
        {/* Header */}
        <div className="text-center">
          <div className="text-6xl mb-4">🌐</div>
          <h1 className="text-4xl font-bold text-gray-900">Live Translator</h1>
          <p className="mt-2 text-gray-500 text-base">
            {mode === 'two-way'
              ? 'Two people, one device, both languages.'
              : 'Speak English. Hear it in any language.'}
          </p>
        </div>

        {/* Mode picker */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-2xl">
          <button
            type="button"
            onClick={() => setMode('one-way')}
            className={`py-3 rounded-xl text-sm font-bold transition-all ${
              mode === 'one-way' ? 'bg-white text-gray-900 shadow' : 'text-gray-500'
            }`}
          >
            One-way
          </button>
          <button
            type="button"
            onClick={() => setMode('two-way')}
            className={`py-3 rounded-xl text-sm font-bold transition-all ${
              mode === 'two-way' ? 'bg-white text-gray-900 shadow' : 'text-gray-500'
            }`}
          >
            Conversation
          </button>
        </div>

        {mode === 'one-way' ? (
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-gray-700">
              Translate English to:
            </label>
            <div className="relative">
              <LanguageSelector value={selectedLanguage} onChange={setSelectedLanguage} />
              <div className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-gray-400">
                ▼
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-gray-700">
                Language 1
              </label>
              <div className="relative">
                <LanguageSelector
                  value={languageA}
                  onChange={handleLanguageA}
                  languages={CONVERSATION_LANGUAGES}
                  exclude={languageB}
                />
                <div className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-gray-400">
                  ▼
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-gray-700">
                Language 2
              </label>
              <div className="relative">
                <LanguageSelector
                  value={languageB}
                  onChange={handleLanguageB}
                  languages={CONVERSATION_LANGUAGES}
                  exclude={languageA}
                />
                <div className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-gray-400">
                  ▼
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Start button */}
        <button
          onClick={handleStart}
          className="w-full py-4 bg-blue-600 hover:bg-blue-700 active:scale-95
                     text-white text-xl font-bold rounded-2xl transition-all shadow-lg"
        >
          {mode === 'two-way' ? 'Start Conversation' : 'Start Listening'}
        </button>

        <p className="text-xs text-center text-gray-400">
          Your microphone will be used during an active session only.
        </p>

        <SavedSessionsList />

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full text-sm text-gray-500 hover:text-gray-700 underline"
        >
          Sign out
        </button>
      </div>
    </main>
  );
}
