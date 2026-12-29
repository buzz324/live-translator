import { resolveTurnLanguages } from './detectLanguage';
import type { TranslationMode } from './session';

export interface LiveTurnState {
  transcript: string;
  translation: string;
  heardLanguage: string | null;
  outputLanguage: string | null;
  speaking: boolean;
}

export interface TurnContext {
  mode: TranslationMode;
  languageA: string;
  languageB: string;
}

const INPUT_TRANSCRIPT_DELTA = 'conversation.item.input_audio_transcription.delta';
const INPUT_TRANSCRIPT_DONE = 'conversation.item.input_audio_transcription.completed';

const OUTPUT_TRANSCRIPT_DELTA_TYPES = new Set([
  'response.output_audio_transcript.delta',
  'response.output_text.delta',
  // Preview/beta names kept so a mixed event stream still updates the UI.
  'response.audio_transcript.delta',
  'response.text.delta',
]);

const OUTPUT_TRANSCRIPT_DONE_TYPES = new Set([
  'response.output_audio_transcript.done',
  'response.output_text.done',
  'response.audio_transcript.done',
  'response.text.done',
]);

const RESPONSE_DONE_TYPES = new Set([
  'response.done',
  'response.output_audio.done',
  'response.audio.done',
  'output_audio_buffer.stopped',
]);

export function createTurnState(context: TurnContext): LiveTurnState {
  return {
    transcript: '',
    translation: '',
    heardLanguage: context.mode === 'one-way' ? context.languageA : null,
    outputLanguage: context.mode === 'one-way' ? context.languageB : null,
    speaking: false,
  };
}

function withResolvedLanguages(state: LiveTurnState, context: TurnContext): LiveTurnState {
  const resolved = resolveTurnLanguages({
    mode: context.mode,
    languageA: context.languageA,
    languageB: context.languageB,
    transcript: state.transcript,
    translation: state.translation,
    heardLanguage: state.heardLanguage,
  });
  return { ...state, ...resolved };
}

export function reduceRealtimeEvent(
  state: LiveTurnState,
  event: Record<string, unknown>,
  context: TurnContext,
): LiveTurnState {
  const type = typeof event.type === 'string' ? event.type : '';

  if (type === 'input_audio_buffer.speech_started') {
    return createTurnState(context);
  }

  if (type === INPUT_TRANSCRIPT_DELTA && typeof event.delta === 'string') {
    return withResolvedLanguages(
      { ...state, transcript: state.transcript + event.delta },
      context,
    );
  }

  if (type === INPUT_TRANSCRIPT_DONE && typeof event.transcript === 'string') {
    return withResolvedLanguages(
      { ...state, transcript: event.transcript },
      context,
    );
  }

  if (OUTPUT_TRANSCRIPT_DELTA_TYPES.has(type) && typeof event.delta === 'string') {
    return withResolvedLanguages(
      {
        ...state,
        speaking: true,
        translation: state.translation + event.delta,
      },
      context,
    );
  }

  if (OUTPUT_TRANSCRIPT_DONE_TYPES.has(type) && typeof event.transcript === 'string') {
    return withResolvedLanguages(
      {
        ...state,
        speaking: true,
        translation: event.transcript || state.translation,
      },
      context,
    );
  }

  if (OUTPUT_TRANSCRIPT_DONE_TYPES.has(type) && typeof event.text === 'string') {
    return withResolvedLanguages(
      {
        ...state,
        speaking: true,
        translation: event.text || state.translation,
      },
      context,
    );
  }

  if (RESPONSE_DONE_TYPES.has(type)) {
    return { ...state, speaking: false };
  }

  return state;
}

export function isRealtimeErrorEvent(event: Record<string, unknown>): boolean {
  return event.type === 'error';
}
