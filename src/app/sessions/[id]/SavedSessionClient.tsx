'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SessionHistory } from '@/components/SessionHistory';
import {
  deleteSavedSession,
  getSavedSession,
  historyContextFromSaved,
  historyTurnsFromSaved,
  sessionTitle,
  type SavedSession,
} from '@/lib/savedSessions';

interface Props {
  sessionId: string;
}

export function SavedSessionClient({ sessionId }: Props) {
  const router = useRouter();
  const [session, setSession] = useState<SavedSession | null | undefined>(undefined);

  useEffect(() => {
    setSession(getSavedSession(sessionId));
  }, [sessionId]);

  function handleDelete() {
    if (!window.confirm('Delete this saved session from this device?')) return;
    deleteSavedSession(sessionId);
    router.push('/');
  }

  if (session === undefined) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400">Loading…</p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-start p-4 sm:p-6 pt-8 sm:pt-10">
        <div className="w-full max-w-sm space-y-4">
          <h1 className="text-2xl font-bold text-gray-900 text-center">Saved session</h1>
          <div className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl">
            <p className="text-sm text-gray-500 text-center">
              This session is no longer saved on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push('/')}
            className="w-full py-4 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-lg font-bold rounded-2xl transition-all shadow-md"
          >
            Back to home
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-start p-4 sm:p-6 pt-8 sm:pt-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Saved session</h1>
          <p className="text-gray-400 mt-1 text-sm">
            {session.mode === 'two-way' ? 'Conversation' : 'One-way'}
            {' · '}
            <span className="font-semibold text-blue-600">{sessionTitle(session)}</span>
          </p>
        </div>

        <SessionHistory
          turns={historyTurnsFromSaved(session.turns)}
          context={historyContextFromSaved(session)}
          ended
          followLatest={false}
        />

        <button
          type="button"
          onClick={() => router.push('/')}
          className="w-full py-4 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-lg font-bold rounded-2xl transition-all shadow-md"
        >
          Back to home
        </button>
        <button
          type="button"
          onClick={handleDelete}
          className="w-full mt-3 py-3 bg-white border-2 border-gray-200 hover:border-red-300 text-sm font-bold text-gray-700 rounded-2xl transition-all"
        >
          Delete session
        </button>
      </div>
    </main>
  );
}
