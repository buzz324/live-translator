export interface Language {
  code: string;  // plain English name used in system prompt and URLs
  label: string; // display name in dropdown
  iso: string;   // ISO-639-1 code for transcription hints
}

export const ENGLISH: Language = { code: 'English', label: 'English', iso: 'en' };

export const LANGUAGES: Language[] = [
  { code: 'Spanish', label: 'Spanish', iso: 'es' },
  { code: 'French', label: 'French', iso: 'fr' },
  { code: 'German', label: 'German', iso: 'de' },
  { code: 'Italian', label: 'Italian', iso: 'it' },
  { code: 'Portuguese', label: 'Portuguese', iso: 'pt' },
  { code: 'Japanese', label: 'Japanese', iso: 'ja' },
  { code: 'Korean', label: 'Korean', iso: 'ko' },
  { code: 'Chinese (Mandarin)', label: 'Chinese (Mandarin)', iso: 'zh' },
  { code: 'Arabic', label: 'Arabic', iso: 'ar' },
  { code: 'Turkish', label: 'Turkish', iso: 'tr' },
  { code: 'Hindi', label: 'Hindi', iso: 'hi' },
];

export const CONVERSATION_LANGUAGES: Language[] = [ENGLISH, ...LANGUAGES];

export const DEFAULT_TARGET_LANGUAGE = LANGUAGES[0].code;
export const DEFAULT_CONVERSATION_LANGUAGE_A = ENGLISH.code;
export const DEFAULT_CONVERSATION_LANGUAGE_B = LANGUAGES[0].code;

export function findLanguage(code: string | null | undefined): Language | undefined {
  if (!code) return undefined;
  return CONVERSATION_LANGUAGES.find((language) => language.code === code);
}

export function isLanguageCode(code: string | null | undefined): code is string {
  return Boolean(findLanguage(code));
}

export function isTargetLanguageCode(code: string | null | undefined): code is string {
  return Boolean(code && LANGUAGES.some((language) => language.code === code));
}

export function otherLanguage(language: string, languageA: string, languageB: string): string {
  return language === languageA ? languageB : languageA;
}
