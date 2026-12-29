import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_COOKIE, getAccessConfig, readAccessToken } from '@/lib/access';
import { SavedSessionClient } from './SavedSessionClient';

export default function SavedSessionPage({ params }: { params: { id: string } }) {
  const config = getAccessConfig();
  const token = cookies().get(ACCESS_COOKIE)?.value;
  if (!config.ok || !readAccessToken(token, config.secret)) {
    redirect('/');
  }

  return <SavedSessionClient sessionId={decodeURIComponent(params.id)} />;
}
