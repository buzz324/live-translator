'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LanguageSelector } from '@/components/LanguageSelector';
import {
  CONVERSATION_LANGUAGES,
  DEFAULT_CONVERSATION_LANGUAGE_A,
  DEFAULT_CONVERSATION_LANGUAGE_B,
  LANGUAGES,
} from '@/lib/languages';
import { buildSessionQuery, type TranslationMode } from '@/lib/session';

export default function HomePage() {
  const router = useRouter();
  const [mode, setMode] = useState<TranslationMode>('one-way');
  const [selectedLanguage, setSelectedLanguage] = useState(LANGUAGES[0].code);
  const [languageA, setLanguageA] = useState(DEFAULT_CONVERSATION_LANGUAGE_A);
  const [languageB, setLanguageB] = useState(DEFAULT_CONVERSATION_LANGUAGE_B);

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

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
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
      </div>
    </main>
  );
}
