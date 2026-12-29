// Supported languages for the live translator.
export interface Language {
  code: string;  // plain English name used in system prompt
  label: string; // display name in dropdown
}

export const LANGUAGES: Language[] = [
  { code: 'Spanish', label: 'Spanish' },
  { code: 'French', label: 'French' },
  { code: 'German', label: 'German' },
  { code: 'Italian', label: 'Italian' },
  { code: 'Portuguese', label: 'Portuguese' },
  { code: 'Japanese', label: 'Japanese' },
  { code: 'Korean', label: 'Korean' },
  { code: 'Chinese (Mandarin)', label: 'Chinese (Mandarin)' },
  { code: 'Arabic', label: 'Arabic' },
  { code: 'Turkish', label: 'Turkish' },
  { code: 'Hindi', label: 'Hindi' },
];
