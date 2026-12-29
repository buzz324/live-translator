export async function readJsonError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  if (!text) {
    if (response.status === 401) return 'Sign in to use the translator.';
    if (response.status === 429) return 'Too many requests. Try again later.';
    if (response.status === 503) return 'The translator is unavailable right now.';
    return `Request failed (${response.status})`;
  }

  try {
    const parsed = JSON.parse(text) as { error?: string; detail?: string; retryAfterSeconds?: number };
    const message = parsed.error ?? parsed.detail ?? text;
    if (parsed.retryAfterSeconds && !message.toLowerCase().includes('try again')) {
      return `${message} Try again in ${formatRetry(parsed.retryAfterSeconds)}.`;
    }
    return message;
  } catch {
    return text;
  }
}

export function formatRetry(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}
