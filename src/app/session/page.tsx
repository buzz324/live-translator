'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { TranslationSession } from '@/components/TranslationSession';
import { parseSessionSearchParams } from '@/lib/session';

function SessionContent() {
  const searchParams = useSearchParams();
  const session = parseSessionSearchParams(searchParams);

  return (
    <main className="min-h-screen flex flex-col items-center justify-start p-4 sm:p-6 pt-8 sm:pt-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold text-gray-900">
            {session.mode === 'two-way' ? 'Live Conversation' : 'Live Translation'}
          </h2>
          <p className="text-gray-400 mt-1 text-sm">
            {session.mode === 'two-way' ? (
              <>
                <span className="font-semibold text-blue-600">{session.languageA}</span>
                {' ↔ '}
                <span className="font-semibold text-blue-600">{session.languageB}</span>
              </>
            ) : (
              <>
                English → <span className="font-semibold text-blue-600">{session.languageB}</span>
              </>
            )}
          </p>
        </div>
        <TranslationSession
          mode={session.mode}
          languageA={session.languageA}
          languageB={session.languageB}
        />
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
