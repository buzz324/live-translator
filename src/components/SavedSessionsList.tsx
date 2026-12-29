'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  clearSavedSessions,
  deleteSavedSession,
  getBrowserSessionStorage,
  listSavedSessions,
  sessionTitle,
  type SavedSession,
} from '@/lib/savedSessions';

function formatSessionTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SavedSessionsList() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [storageAvailable, setStorageAvailable] = useState(true);

  const refresh = useCallback(() => {
    const storage = getBrowserSessionStorage();
    if (!storage) {
      setSessions([]);
      setStorageAvailable(false);
      return;
    }
    setSessions(listSavedSessions(storage));
    setStorageAvailable(true);
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [refresh]);

  function handleDelete(id: string) {
    if (!window.confirm('Delete this saved session from this device?')) return;
    deleteSavedSession(id);
    refresh();
  }

  function handleClearAll() {
    if (!window.confirm('Clear all saved sessions from this device?')) return;
    clearSavedSessions();
    refresh();
  }

  return (
    <section className="w-full space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wide">
          Saved sessions
        </h2>
        {sessions.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="text-xs font-semibold text-gray-500 hover:text-gray-700 underline"
          >
            Clear all
          </button>
        )}
      </div>

      {!storageAvailable ? (
        <div className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl">
          <p className="text-sm text-gray-500 text-center">
            Saved sessions are unavailable in this browser.
          </p>
        </div>
      ) : sessions.length === 0 ? (
        <div className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl">
          <p className="text-sm text-gray-500 text-center">
            Finished conversations stay on this device and will show up here.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="w-full p-3 bg-white border border-gray-200 rounded-xl"
            >
              <button
                type="button"
                onClick={() => router.push(`/sessions/${encodeURIComponent(session.id)}`)}
                className="w-full text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-gray-900">
                      {session.mode === 'two-way' ? 'Conversation' : 'One-way'}
                    </p>
                    <p className="text-sm text-blue-600 font-semibold">
                      {sessionTitle(session)}
                    </p>
                  </div>
                  <p className="text-xs text-gray-400 whitespace-nowrap">
                    {formatSessionTime(session.updatedAt)}
                  </p>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {session.turns.length} {session.turns.length === 1 ? 'phrase' : 'phrases'}
                </p>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(session.id)}
                className="mt-2 text-xs font-semibold text-gray-500 hover:text-red-600 underline"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
