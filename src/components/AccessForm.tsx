'use client';

import { FormEvent, useState } from 'react';
import { readJsonError } from '@/lib/apiError';

interface Props {
  configured: boolean;
  message?: string;
  onSignedIn: () => void;
}

export function AccessForm({ configured, message, onSignedIn }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(message ?? '');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!configured || submitting) return;
    setSubmitting(true);
    setError('');

    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        setError(await readJsonError(response));
        return;
      }
      setPassword('');
      onSignedIn();
    } catch {
      setError('Could not reach the translator. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-8">
        <div className="text-center">
          <div className="text-6xl mb-4">🌐</div>
          <h1 className="text-4xl font-bold text-gray-900">Live Translator</h1>
          <p className="mt-2 text-gray-500 text-base">
            This translator is private. Sign in to start a session.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="access-password" className="block text-sm font-semibold text-gray-700">
              Access password
            </label>
            <input
              id="access-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={!configured || submitting}
              className="w-full px-4 py-3 text-lg border-2 border-gray-200 rounded-xl
                         focus:outline-none focus:border-blue-500 bg-white"
            />
          </div>

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={!configured || submitting || password.length === 0}
            className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50
                       text-white text-xl font-bold rounded-2xl transition-all shadow-lg"
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  );
}
