import {
  DEFAULT_CONVERSATION_LANGUAGE_A,
  DEFAULT_CONVERSATION_LANGUAGE_B,
  DEFAULT_TARGET_LANGUAGE,
  ENGLISH,
  findLanguage,
  isLanguageCode,
  isTargetLanguageCode,
} from './languages';

export type TranslationMode = 'one-way' | 'two-way';

export interface SessionConfig {
  mode: TranslationMode;
  languageA: string;
  languageB: string;
}

export interface SessionRequestBody {
  mode?: string;
  language?: string;
  languageA?: string;
  languageB?: string;
}

export const DEFAULT_SESSION: SessionConfig = {
  mode: 'one-way',
  languageA: ENGLISH.code,
  languageB: DEFAULT_TARGET_LANGUAGE,
};

export function parseMode(value: string | null | undefined): TranslationMode {
  return value === 'two-way' ? 'two-way' : 'one-way';
}

export function parseSessionSearchParams(params: {
  get(name: string): string | null;
}): SessionConfig {
  const mode = parseMode(params.get('mode'));

  if (mode === 'two-way') {
    const languageA = isLanguageCode(params.get('langA'))
      ? params.get('langA')!
      : DEFAULT_CONVERSATION_LANGUAGE_A;
    let languageB = isLanguageCode(params.get('langB'))
      ? params.get('langB')!
      : DEFAULT_CONVERSATION_LANGUAGE_B;
    if (languageA === languageB) {
      languageB = languageA === DEFAULT_CONVERSATION_LANGUAGE_B
        ? DEFAULT_CONVERSATION_LANGUAGE_A
        : DEFAULT_CONVERSATION_LANGUAGE_B;
    }
    return { mode, languageA, languageB };
  }

  const target = isTargetLanguageCode(params.get('lang'))
    ? params.get('lang')!
    : DEFAULT_TARGET_LANGUAGE;
  return { mode: 'one-way', languageA: ENGLISH.code, languageB: target };
}

export function buildSessionQuery(config: SessionConfig): string {
  const params = new URLSearchParams();
  if (config.mode === 'two-way') {
    params.set('mode', 'two-way');
    params.set('langA', config.languageA);
    params.set('langB', config.languageB);
  } else {
    params.set('lang', config.languageB);
  }
  return params.toString();
}

export function parseSessionBody(body: SessionRequestBody | null | undefined):
  | { ok: true; config: SessionConfig }
  | { ok: false; error: string } {
  const mode = parseMode(body?.mode);

  if (mode === 'two-way') {
    const languageA = body?.languageA ?? DEFAULT_CONVERSATION_LANGUAGE_A;
    const languageB = body?.languageB ?? DEFAULT_CONVERSATION_LANGUAGE_B;
    if (!isLanguageCode(languageA) || !isLanguageCode(languageB)) {
      return { ok: false, error: 'Unknown language in conversation pair' };
    }
    if (languageA === languageB) {
      return { ok: false, error: 'Conversation languages must be different' };
    }
    return { ok: true, config: { mode, languageA, languageB } };
  }

  const target = body?.language ?? DEFAULT_TARGET_LANGUAGE;
  if (!isTargetLanguageCode(target)) {
    return { ok: false, error: 'Unknown target language' };
  }
  return {
    ok: true,
    config: { mode: 'one-way', languageA: ENGLISH.code, languageB: target },
  };
}

export const REALTIME_MODEL = 'gpt-realtime';
export const REALTIME_MAX_OUTPUT_TOKENS = 1024;

export function buildSystemPrompt(config: SessionConfig): string {
  if (config.mode === 'two-way') {
    return (
      `You are a real-time interpreter for two people sharing one device. ` +
      `The conversation languages are ${config.languageA} and ${config.languageB}. ` +
      `Detect which of those two languages is being spoken. ` +
      `If the speaker uses ${config.languageA}, translate everything into ${config.languageB} and speak only that translation. ` +
      `If the speaker uses ${config.languageB}, translate everything into ${config.languageA} and speak only that translation. ` +
      `Do not add commentary, explanations, or the original language. Speak only the translation in the other language.`
    );
  }

  return (
    `You are a real-time interpreter. The user will speak in English. ` +
    `Translate everything they say into ${config.languageB} and speak the translation immediately. ` +
    `Do not add any commentary or explanations. Simply speak the translated text in ${config.languageB}.`
  );
}

export function buildTranscriptionConfig(config: SessionConfig) {
  const transcription: { model: string; delay: 'low'; language?: string } = {
    model: 'gpt-realtime-whisper',
    delay: 'low',
  };

  if (config.mode === 'one-way') {
    transcription.language = findLanguage(ENGLISH.code)?.iso ?? 'en';
  }

  return transcription;
}

export function buildRealtimeSessionConfig(config: SessionConfig) {
  return {
    type: 'realtime' as const,
    model: REALTIME_MODEL,
    instructions: buildSystemPrompt(config),
    tools: [],
    tool_choice: 'none' as const,
    max_output_tokens: REALTIME_MAX_OUTPUT_TOKENS,
    audio: {
      input: {
        transcription: buildTranscriptionConfig(config),
      },
    },
  };
}

export function buildSessionUpdate(config: SessionConfig) {
  return {
    type: 'session.update' as const,
    session: {
      type: 'realtime' as const,
      audio: {
        input: {
          transcription: buildTranscriptionConfig(config),
        },
      },
    },
  };
}
