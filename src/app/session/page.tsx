import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ACCESS_COOKIE, getAccessConfig, readAccessToken } from '@/lib/access';
import { SessionClient } from './SessionClient';

export default function SessionPage() {
  const config = getAccessConfig();
  const token = cookies().get(ACCESS_COOKIE)?.value;
  if (!config.ok || !readAccessToken(token, config.secret)) {
    redirect('/');
  }

  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center">
          <p className="text-gray-400">Loading…</p>
        </main>
      }
    >
      <SessionClient />
    </Suspense>
  );
}
