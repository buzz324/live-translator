import { otherLanguage } from './languages';

const SCRIPT_MATCHERS: Array<{ language: string; pattern: RegExp }> = [
  { language: 'Korean', pattern: /[\uac00-\ud7af]/ },
  { language: 'Japanese', pattern: /[\u3040-\u30ff]/ },
  { language: 'Chinese (Mandarin)', pattern: /[\u4e00-\u9fff]/ },
  { language: 'Arabic', pattern: /[\u0600-\u06ff]/ },
  { language: 'Hindi', pattern: /[\u0900-\u097f]/ },
];

const LATIN_HINTS: Record<string, { chars?: RegExp; words: string[] }> = {
  English: {
    words: ['the', 'and', 'you', 'what', 'this', 'that', 'have', 'hello', 'please', 'thanks', 'thank', 'with', 'for', 'are', 'is'],
  },
  Spanish: {
    chars: /[ñ¿¡]/i,
    words: ['hola', 'gracias', 'qué', 'que', 'cómo', 'como', 'está', 'esta', 'por', 'favor', 'buenos', 'días', 'usted', 'porque'],
  },
  French: {
    chars: /[àâçéèêëîïôùûüÿœ]/i,
    words: ['bonjour', 'merci', 'vous', 'avec', 'pour', 'comment', 'allez', 'oui', 'je', 'suis', 'pas', 'une', 'les', 'des'],
  },
  German: {
    chars: /[äöüß]/i,
    words: ['hallo', 'danke', 'bitte', 'und', 'ich', 'nicht', 'sie', 'wie', 'geht', 'guten', 'morgen', 'ist', 'das', 'ein'],
  },
  Italian: {
    chars: /[àèéìòù]/i,
    words: ['ciao', 'grazie', 'prego', 'come', 'stai', 'buongiorno', 'sono', 'per', 'che', 'non', 'una', 'gli', 'della'],
  },
  Portuguese: {
    chars: /[ãõáâêôç]/i,
    words: ['olá', 'ola', 'obrigado', 'obrigada', 'você', 'voce', 'como', 'está', 'bom', 'dia', 'por', 'favor', 'não', 'nao', 'uma'],
  },
  Turkish: {
    chars: /[ğüşıöç]/i,
    words: ['merhaba', 'teşekkür', 'tesekkur', 'lütfen', 'lutfen', 'nasıl', 'nasil', 'evet', 'hayır', 'hayir', 'bir', 'için', 'icin'],
  },
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFC')
    .split(/[^a-z0-9\u00c0-\u024f\u0400-\u04ff]+/i)
    .filter(Boolean);
}

function scoreLatin(language: string, text: string, tokens: string[]): number {
  const hints = LATIN_HINTS[language];
  if (!hints) return 0;
  let score = 0;
  if (hints.chars?.test(text)) score += 3;
  for (const token of tokens) {
    if (hints.words.includes(token)) score += 1;
  }
  return score;
}

export function detectLanguage(text: string, candidates: [string, string]): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const [languageA, languageB] = candidates;
  const candidateSet = new Set(candidates);

  for (const matcher of SCRIPT_MATCHERS) {
    if (matcher.pattern.test(trimmed) && candidateSet.has(matcher.language)) {
      const other = otherLanguage(matcher.language, languageA, languageB);
      const otherMatcher = SCRIPT_MATCHERS.find((entry) => entry.language === other);
      if (!otherMatcher || !otherMatcher.pattern.test(trimmed)) {
        return matcher.language;
      }
    }
  }

  // Japanese often includes kanji; prefer Japanese when kana is present.
  if (candidateSet.has('Japanese') && /[\u3040-\u30ff]/.test(trimmed)) {
    return 'Japanese';
  }

  const tokens = tokenize(trimmed);
  const scoreA = scoreLatin(languageA, trimmed, tokens);
  const scoreB = scoreLatin(languageB, trimmed, tokens);

  if (scoreA === 0 && scoreB === 0) return null;
  if (scoreA === scoreB) return null;
  return scoreA > scoreB ? languageA : languageB;
}

export function resolveTurnLanguages(options: {
  mode: 'one-way' | 'two-way';
  languageA: string;
  languageB: string;
  transcript: string;
  translation: string;
  heardLanguage: string | null;
}): { heardLanguage: string | null; outputLanguage: string | null } {
  const { mode, languageA, languageB, transcript, translation } = options;

  if (mode === 'one-way') {
    return { heardLanguage: languageA, outputLanguage: languageB };
  }

  let heardLanguage = detectLanguage(transcript, [languageA, languageB])
    ?? options.heardLanguage;

  if (!heardLanguage && translation) {
    const translationLanguage = detectLanguage(translation, [languageA, languageB]);
    if (translationLanguage) {
      heardLanguage = otherLanguage(translationLanguage, languageA, languageB);
    }
  }

  return {
    heardLanguage,
    outputLanguage: heardLanguage ? otherLanguage(heardLanguage, languageA, languageB) : null,
  };
}
