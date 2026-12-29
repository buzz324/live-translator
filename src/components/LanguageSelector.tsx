'use client';

import { LANGUAGES, type Language } from '@/lib/languages';

interface Props {
  value: string;
  onChange: (value: string) => void;
  languages?: Language[];
  exclude?: string;
}

export function LanguageSelector({ value, onChange, languages = LANGUAGES, exclude }: Props) {
  const options = exclude ? languages.filter((lang) => lang.code !== exclude) : languages;

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-4 py-3 text-lg border-2 border-gray-200 rounded-xl
                 focus:outline-none focus:border-blue-500 bg-white
                 cursor-pointer transition-colors appearance-none"
    >
      {options.map((lang) => (
        <option key={lang.code} value={lang.code}>
          {lang.label}
        </option>
      ))}
    </select>
  );
}
