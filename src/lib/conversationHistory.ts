import { resolveTurnLanguages } from './detectLanguage';
import type { TranslationMode } from './session';

export interface HistoryTurn {
  id: string;
  inputItemId: string | null;
  responseId: string | null;
  outputItemId: string | null;
  transcript: string;
  translation: string;
  heardLanguage: string | null;
  outputLanguage: string | null;
  speaking: boolean;
  transcriptComplete: boolean;
  translationComplete: boolean;
}

export interface HistoryState {
  turns: HistoryTurn[];
  nextLocalId: number;
}

export interface HistoryContext {
  mode: TranslationMode;
  languageA: string;
  languageB: string;
}

const INPUT_TRANSCRIPT_DELTA = 'conversation.item.input_audio_transcription.delta';
const INPUT_TRANSCRIPT_DONE = 'conversation.item.input_audio_transcription.completed';

const OUTPUT_TRANSCRIPT_DELTA_TYPES = new Set([
  'response.output_audio_transcript.delta',
  'response.output_text.delta',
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

const ITEM_EVENT_TYPES = new Set([
  'conversation.item.created',
  'conversation.item.added',
  'conversation.item.done',
]);

export function createHistoryState(): HistoryState {
  return { turns: [], nextLocalId: 1 };
}

export function visibleHistoryTurns(state: HistoryState): HistoryTurn[] {
  return state.turns.filter((turn) => turn.transcript.trim() || turn.translation.trim());
}

export function latestHistoryTurn(state: HistoryState): HistoryTurn | null {
  const visible = visibleHistoryTurns(state);
  return visible[visible.length - 1] ?? null;
}

export function historyIsSpeaking(state: HistoryState): boolean {
  return state.turns.some((turn) => turn.speaking);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asText(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function eventItemId(event: Record<string, unknown>): string | null {
  return asString(event.item_id);
}

function eventResponseId(event: Record<string, unknown>): string | null {
  const direct = asString(event.response_id);
  if (direct) return direct;
  const response = asRecord(event.response);
  return response ? asString(response.id) : null;
}

function emptyTurn(id: string, context: HistoryContext): HistoryTurn {
  return {
    id,
    inputItemId: null,
    responseId: null,
    outputItemId: null,
    transcript: '',
    translation: '',
    heardLanguage: context.mode === 'one-way' ? context.languageA : null,
    outputLanguage: context.mode === 'one-way' ? context.languageB : null,
    speaking: false,
    transcriptComplete: false,
    translationComplete: false,
  };
}

function withResolvedLanguages(turn: HistoryTurn, context: HistoryContext): HistoryTurn {
  const resolved = resolveTurnLanguages({
    mode: context.mode,
    languageA: context.languageA,
    languageB: context.languageB,
    transcript: turn.transcript,
    translation: turn.translation,
    heardLanguage: turn.heardLanguage,
  });
  return { ...turn, ...resolved };
}

function replaceTurn(state: HistoryState, index: number, turn: HistoryTurn): HistoryState {
  const turns = state.turns.slice();
  turns[index] = turn;
  return { ...state, turns };
}

function appendTurn(state: HistoryState, turn: HistoryTurn): HistoryState {
  return {
    turns: [...state.turns, turn],
    nextLocalId: state.nextLocalId + 1,
  };
}

function findTurnIndex(
  state: HistoryState,
  predicate: (turn: HistoryTurn) => boolean,
): number {
  return state.turns.findIndex(predicate);
}

function ensureTurnForInputItem(
  state: HistoryState,
  inputItemId: string,
  context: HistoryContext,
): { state: HistoryState; index: number } {
  const existing = findTurnIndex(state, (turn) => turn.inputItemId === inputItemId);
  if (existing >= 0) return { state, index: existing };

  const unbound = findTurnIndex(state, (turn) => !turn.inputItemId);
  if (unbound >= 0) {
    return {
      state: replaceTurn(state, unbound, { ...state.turns[unbound], inputItemId }),
      index: unbound,
    };
  }

  const turn = { ...emptyTurn(`turn-${state.nextLocalId}`, context), inputItemId };
  const next = appendTurn(state, turn);
  return { state: next, index: next.turns.length - 1 };
}

function ensureTurnForResponse(
  state: HistoryState,
  responseId: string | null,
  outputItemId: string | null,
  previousItemId: string | null,
  context: HistoryContext,
): { state: HistoryState; index: number } {
  if (responseId) {
    const byResponse = findTurnIndex(state, (turn) => turn.responseId === responseId);
    if (byResponse >= 0) return { state, index: byResponse };
  }

  if (outputItemId) {
    const byOutput = findTurnIndex(state, (turn) => turn.outputItemId === outputItemId);
    if (byOutput >= 0) return { state, index: byOutput };
  }

  if (previousItemId) {
    const byPrevious = findTurnIndex(state, (turn) => turn.inputItemId === previousItemId);
    if (byPrevious >= 0) {
      const turn = state.turns[byPrevious];
      return {
        state: replaceTurn(state, byPrevious, {
          ...turn,
          responseId: turn.responseId ?? responseId,
          outputItemId: turn.outputItemId ?? outputItemId,
        }),
        index: byPrevious,
      };
    }
  }

  const unpairedWithInput = findTurnIndex(state, (turn) => !turn.responseId && Boolean(turn.inputItemId));
  const unpaired = unpairedWithInput >= 0
    ? unpairedWithInput
    : findTurnIndex(state, (turn) => !turn.responseId);
  if (unpaired >= 0) {
    const turn = state.turns[unpaired];
    return {
      state: replaceTurn(state, unpaired, {
        ...turn,
        responseId: responseId ?? turn.responseId,
        outputItemId: outputItemId ?? turn.outputItemId,
      }),
      index: unpaired,
    };
  }

  const turn = {
    ...emptyTurn(`turn-${state.nextLocalId}`, context),
    responseId,
    outputItemId,
  };
  const next = appendTurn(state, turn);
  return { state: next, index: next.turns.length - 1 };
}

function startSpeechTurn(
  state: HistoryState,
  inputItemId: string | null,
  context: HistoryContext,
): HistoryState {
  if (inputItemId) {
    return ensureTurnForInputItem(state, inputItemId, context).state;
  }

  const last = state.turns[state.turns.length - 1];
  if (last && !last.transcript && !last.translation && !last.responseId) {
    return state;
  }

  return appendTurn(state, emptyTurn(`turn-${state.nextLocalId}`, context));
}

function transcriptFromContent(content: unknown): string {
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const entry of content) {
    const part = asRecord(entry);
    if (!part) continue;
    const transcript = asString(part.transcript) ?? asString(part.text);
    if (transcript) parts.push(transcript);
  }
  return parts.join(' ').trim();
}

function applyConversationItem(
  state: HistoryState,
  event: Record<string, unknown>,
  context: HistoryContext,
): HistoryState {
  const item = asRecord(event.item);
  if (!item) return state;

  const itemId = asString(item.id);
  const role = asString(item.role);
  const previousItemId = asString(event.previous_item_id);
  const responseId = eventResponseId(event);
  const contentText = transcriptFromContent(item.content);

  if (role === 'user' && itemId) {
    const ensured = ensureTurnForInputItem(state, itemId, context);
    let turn = ensured.state.turns[ensured.index];
    if (contentText && !turn.transcriptComplete) {
      turn = withResolvedLanguages({ ...turn, transcript: contentText }, context);
    }
    return replaceTurn(ensured.state, ensured.index, turn);
  }

  if (role === 'assistant' && itemId) {
    const ensured = ensureTurnForResponse(
      state,
      responseId,
      itemId,
      previousItemId,
      context,
    );
    let turn: HistoryTurn = {
      ...ensured.state.turns[ensured.index],
      outputItemId: itemId,
      responseId: ensured.state.turns[ensured.index].responseId ?? responseId,
    };
    if (contentText && !turn.translationComplete) {
      turn = withResolvedLanguages(
        {
          ...turn,
          translation: contentText,
          translationComplete: asString(item.status) === 'completed',
        },
        context,
      );
    }
    return replaceTurn(ensured.state, ensured.index, turn);
  }

  return state;
}

function applyInputTranscript(
  state: HistoryState,
  event: Record<string, unknown>,
  context: HistoryContext,
  complete: boolean,
): HistoryState {
  const itemId = eventItemId(event);
  let next = state;
  let index = itemId
    ? findTurnIndex(state, (turn) => turn.inputItemId === itemId)
    : state.turns.length - 1;

  if (itemId && index < 0) {
    const ensured = ensureTurnForInputItem(state, itemId, context);
    next = ensured.state;
    index = ensured.index;
  }

  if (index < 0) {
    next = startSpeechTurn(state, itemId, context);
    index = next.turns.length - 1;
  }

  const turn = next.turns[index];
  if (!turn) return next;
  if (turn.transcriptComplete && !complete) return next;

  const delta = asText(event.delta);
  const completedText = asText(event.transcript);
  const transcript = complete
    ? (completedText ?? turn.transcript)
    : (delta ? turn.transcript + delta : turn.transcript);

  return replaceTurn(
    next,
    index,
    withResolvedLanguages(
      {
        ...turn,
        inputItemId: turn.inputItemId ?? itemId,
        transcript,
        transcriptComplete: complete || turn.transcriptComplete,
      },
      context,
    ),
  );
}

function applyOutputTranscript(
  state: HistoryState,
  event: Record<string, unknown>,
  context: HistoryContext,
  complete: boolean,
): HistoryState {
  const responseId = eventResponseId(event);
  const outputItemId = eventItemId(event);
  const ensured = ensureTurnForResponse(state, responseId, outputItemId, null, context);
  const turn = ensured.state.turns[ensured.index];
  if (turn.translationComplete && !complete) return ensured.state;

  const delta = asText(event.delta);
  const finished = asText(event.transcript) ?? asText(event.text);
  const translation = complete
    ? (finished || turn.translation)
    : (delta ? turn.translation + delta : turn.translation);

  return replaceTurn(
    ensured.state,
    ensured.index,
    withResolvedLanguages(
      {
        ...turn,
        responseId: turn.responseId ?? responseId,
        outputItemId: turn.outputItemId ?? outputItemId,
        translation,
        speaking: true,
        translationComplete: complete || turn.translationComplete,
      },
      context,
    ),
  );
}

function applyResponseDone(
  state: HistoryState,
  event: Record<string, unknown>,
  context: HistoryContext,
): HistoryState {
  const responseId = eventResponseId(event);
  const outputItemId = eventItemId(event);
  let next = state;
  let index = -1;

  if (responseId) {
    index = findTurnIndex(next, (turn) => turn.responseId === responseId);
  }
  if (index < 0 && outputItemId) {
    index = findTurnIndex(next, (turn) => turn.outputItemId === outputItemId);
  }

  const response = asRecord(event.response);
  if (index < 0 && response) {
    const output = Array.isArray(response.output) ? response.output : [];
    for (const entry of output) {
      const item = asRecord(entry);
      const itemId = item ? asString(item.id) : null;
      if (itemId) {
        index = findTurnIndex(next, (turn) => turn.outputItemId === itemId);
        if (index >= 0) break;
      }
    }
  }

  if (index < 0) {
    index = findTurnIndex(next, (turn) => turn.speaking);
  }
  if (index < 0) return next;

  let turn = { ...next.turns[index], speaking: false };

  if (response && !turn.translation) {
    const output = Array.isArray(response.output) ? response.output : [];
    for (const entry of output) {
      const item = asRecord(entry);
      if (!item || asString(item.role) === 'user') continue;
      const text = transcriptFromContent(item.content);
      if (text) {
        turn = withResolvedLanguages(
          {
            ...turn,
            translation: text,
            outputItemId: turn.outputItemId ?? asString(item.id),
            translationComplete: true,
          },
          context,
        );
        break;
      }
    }
  }

  return replaceTurn(next, index, turn);
}

export function reduceHistoryEvent(
  state: HistoryState,
  event: Record<string, unknown>,
  context: HistoryContext,
): HistoryState {
  const type = typeof event.type === 'string' ? event.type : '';

  if (type === 'input_audio_buffer.speech_started' || type === 'input_audio_buffer.speech_stopped' || type === 'input_audio_buffer.committed') {
    return startSpeechTurn(state, eventItemId(event), context);
  }

  if (ITEM_EVENT_TYPES.has(type)) {
    return applyConversationItem(state, event, context);
  }

  if (type === INPUT_TRANSCRIPT_DELTA) {
    return applyInputTranscript(state, event, context, false);
  }

  if (type === INPUT_TRANSCRIPT_DONE) {
    return applyInputTranscript(state, event, context, true);
  }

  if (type === 'response.created') {
    const responseId = eventResponseId(event);
    if (!responseId) return state;
    return ensureTurnForResponse(state, responseId, null, null, context).state;
  }

  if (OUTPUT_TRANSCRIPT_DELTA_TYPES.has(type)) {
    return applyOutputTranscript(state, event, context, false);
  }

  if (OUTPUT_TRANSCRIPT_DONE_TYPES.has(type)) {
    return applyOutputTranscript(state, event, context, true);
  }

  if (RESPONSE_DONE_TYPES.has(type)) {
    return applyResponseDone(state, event, context);
  }

  return state;
}

function languageLabel(language: string | null, fallback: string): string {
  return language?.trim() || fallback;
}

export function formatHistoryText(
  turns: Array<Pick<HistoryTurn, 'transcript' | 'translation' | 'heardLanguage' | 'outputLanguage'>>,
  context: HistoryContext,
  generatedAt = new Date(),
): string {
  const visible = turns.filter((turn) => turn.transcript.trim() || turn.translation.trim());
  const header = context.mode === 'two-way'
    ? `Conversation: ${context.languageA} ↔ ${context.languageB}`
    : `One-way: ${context.languageA} → ${context.languageB}`;

  const lines = [
    'Live Translator session',
    header,
    `Exported: ${generatedAt.toISOString()}`,
    `Turns: ${visible.length}`,
    '',
  ];

  visible.forEach((turn, index) => {
    const heard = languageLabel(
      turn.heardLanguage,
      context.mode === 'one-way' ? context.languageA : 'Heard',
    );
    const output = languageLabel(
      turn.outputLanguage,
      context.mode === 'one-way' ? context.languageB : 'Translation',
    );
    lines.push(`${index + 1}. ${heard}`);
    lines.push(turn.transcript.trim() || '(no transcript)');
    lines.push(output);
    lines.push(turn.translation.trim() || '(no translation)');
    lines.push('');
  });

  return lines.join('\n').trimEnd() + '\n';
}

export function historyExportFilename(generatedAt = new Date()): string {
  const stamp = generatedAt.toISOString().replace(/[:.]/g, '-');
  return `live-translator-history-${stamp}.txt`;
}
