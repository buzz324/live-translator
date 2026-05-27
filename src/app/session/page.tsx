'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { TranslationSession } from '@/components/TranslationSession';
import { LANGUAGES } from '@/lib/languages';

function SessionContent() {
  const searchParams = useSearchParams();
  const rawLang = searchParams.get('lang') ?? '';
  const language = LANGUAGES.find((l) => l.code === rawLang)?.code ?? LANGUAGES[0].code;

  return (
    <main className="min-h-screen flex flex-col items-center justify-start p-6 pt-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold text-gray-900">Live Translation</h2>
          <p className="text-gray-400 mt-1 text-sm">
            English → <span className="font-semibold text-blue-600">{language}</span>
          </p>
        </div>
        <TranslationSession targetLanguage={language} />
      </div>
    </main>
  );
}

export default function SessionPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center">
          <p className="text-gray-400">Loading…</p>
        </main>
      }
    >
      <SessionContent />
    </Suspense>
  );
}
