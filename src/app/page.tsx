'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LanguageSelector } from '@/components/LanguageSelector';
import { LANGUAGES } from '@/lib/languages';

export default function HomePage() {
  const router = useRouter();
  const [selectedLanguage, setSelectedLanguage] = useState(LANGUAGES[0].code);

  function handleStart() {
    router.push(`/session?lang=${encodeURIComponent(selectedLanguage)}`);
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-8">
        {/* Header */}
        <div className="text-center">
          <div className="text-6xl mb-4">🌐</div>
          <h1 className="text-4xl font-bold text-gray-900">Live Translator</h1>
          <p className="mt-2 text-gray-500 text-base">
            Speak English. Hear it in any language.
          </p>
        </div>

        {/* Language picker */}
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

        {/* Start button */}
        <button
          onClick={handleStart}
          className="w-full py-4 bg-blue-600 hover:bg-blue-700 active:scale-95
                     text-white text-xl font-bold rounded-2xl transition-all shadow-lg"
        >
          Start Listening
        </button>

        <p className="text-xs text-center text-gray-400">
          Your microphone will be used during an active session only.
        </p>
      </div>
    </main>
  );
}
