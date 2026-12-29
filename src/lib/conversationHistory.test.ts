import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createHistoryState,
  formatHistoryText,
  historyExportFilename,
  latestHistoryTurn,
  reduceHistoryEvent,
  visibleHistoryTurns,
  type HistoryContext,
  type HistoryState,
} from './conversationHistory';

const oneWay: HistoryContext = { mode: 'one-way', languageA: 'English', languageB: 'Spanish' };
const twoWay: HistoryContext = { mode: 'two-way', languageA: 'English', languageB: 'Spanish' };

function apply(state: HistoryState, events: Record<string, unknown>[], context: HistoryContext): HistoryState {
  return events.reduce((current, event) => reduceHistoryEvent(current, event, context), state);
}

describe('reduceHistoryEvent', () => {
  it('keeps earlier one-way turns when a new phrase starts', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello' },
      { type: 'response.created', response: { id: 'resp_1' } },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_1', item_id: 'asst_1', transcript: 'Hola' },
      { type: 'response.done', response: { id: 'resp_1' } },
      { type: 'input_audio_buffer.speech_started', item_id: 'user_2' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_2', transcript: 'Thank you' },
      { type: 'response.created', response: { id: 'resp_2' } },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_2', item_id: 'asst_2', transcript: 'Gracias' },
    ], oneWay);

    const turns = visibleHistoryTurns(state);
    assert.equal(turns.length, 2);
    assert.equal(turns[0].transcript, 'Hello');
    assert.equal(turns[0].translation, 'Hola');
    assert.equal(turns[0].heardLanguage, 'English');
    assert.equal(turns[0].outputLanguage, 'Spanish');
    assert.equal(turns[1].transcript, 'Thank you');
    assert.equal(turns[1].translation, 'Gracias');
  });

  it('labels each conversation turn from the spoken language', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello, how are you?' },
      { type: 'response.created', response: { id: 'resp_1' } },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_1', item_id: 'asst_1', transcript: 'Hola, ¿cómo estás?' },
      { type: 'input_audio_buffer.speech_started', item_id: 'user_2' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_2', transcript: 'Estoy bien, gracias' },
      { type: 'response.created', response: { id: 'resp_2' } },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_2', item_id: 'asst_2', transcript: 'I am fine, thank you' },
    ], twoWay);

    const turns = visibleHistoryTurns(state);
    assert.equal(turns[0].heardLanguage, 'English');
    assert.equal(turns[0].outputLanguage, 'Spanish');
    assert.equal(turns[1].heardLanguage, 'Spanish');
    assert.equal(turns[1].outputLanguage, 'English');
  });

  it('applies a late transcript to the original turn after the next phrase starts', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'response.created', response: { id: 'resp_1' } },
      { type: 'response.output_audio_transcript.delta', response_id: 'resp_1', item_id: 'asst_1', delta: 'Hola' },
      { type: 'input_audio_buffer.speech_started', item_id: 'user_2' },
      { type: 'conversation.item.input_audio_transcription.delta', item_id: 'user_2', delta: 'Good morning' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello' },
    ], oneWay);

    const turns = visibleHistoryTurns(state);
    assert.equal(turns.length, 2);
    assert.equal(turns[0].transcript, 'Hello');
    assert.equal(turns[0].translation, 'Hola');
    assert.equal(turns[1].transcript, 'Good morning');
    assert.equal(turns[1].translation, '');
  });

  it('pairs a late translation with its own response after a newer turn has started', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello' },
      { type: 'response.created', response: { id: 'resp_1' } },
      { type: 'input_audio_buffer.speech_started', item_id: 'user_2' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_2', transcript: 'Goodbye' },
      { type: 'response.created', response: { id: 'resp_2' } },
      { type: 'response.output_audio_transcript.delta', response_id: 'resp_2', item_id: 'asst_2', delta: 'Adiós' },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_1', item_id: 'asst_1', transcript: 'Hola' },
    ], oneWay);

    const turns = visibleHistoryTurns(state);
    assert.equal(turns[0].transcript, 'Hello');
    assert.equal(turns[0].translation, 'Hola');
    assert.equal(turns[1].transcript, 'Goodbye');
    assert.equal(turns[1].translation, 'Adiós');
  });

  it('pairs assistant items using previous_item_id when events arrive out of order', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'conversation.item.created', previous_item_id: 'user_1', item: { id: 'asst_1', role: 'assistant', status: 'in_progress', content: [] } },
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'response.output_audio_transcript.delta', response_id: 'resp_1', item_id: 'asst_1', delta: 'Bonjour' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello' },
    ], { mode: 'one-way', languageA: 'English', languageB: 'French' });

    const turns = visibleHistoryTurns(state);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].transcript, 'Hello');
    assert.equal(turns[0].translation, 'Bonjour');
    assert.equal(turns[0].outputLanguage, 'French');
  });

  it('does not attach a later response to an earlier empty false-start turn', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello' },
      { type: 'response.created', response: { id: 'resp_1' } },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_1', item_id: 'asst_1', transcript: 'Hola' },
      { type: 'input_audio_buffer.speech_started' },
      { type: 'input_audio_buffer.speech_started', item_id: 'user_2' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_2', transcript: 'Goodbye' },
      { type: 'response.created', response: { id: 'resp_2' } },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_2', item_id: 'asst_2', transcript: 'Adiós' },
    ], oneWay);

    const turns = visibleHistoryTurns(state);
    assert.equal(turns.length, 2);
    assert.equal(turns[1].transcript, 'Goodbye');
    assert.equal(turns[1].translation, 'Adiós');
  });

  it('binds a later input item to a translation that arrived first', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'response.created', response: { id: 'resp_1' } },
      { type: 'response.output_audio_transcript.delta', response_id: 'resp_1', item_id: 'asst_1', delta: 'Hola' },
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello' },
    ], oneWay);

    const turns = visibleHistoryTurns(state);
    assert.equal(turns.length, 1);
    assert.equal(turns[0].transcript, 'Hello');
    assert.equal(turns[0].translation, 'Hola');
  });

  it('replaces partial text with the completed transcript on the matching item', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'conversation.item.input_audio_transcription.delta', item_id: 'user_1', delta: 'Bon' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Bonjour' },
      { type: 'conversation.item.input_audio_transcription.delta', item_id: 'user_1', delta: ' extra' },
    ], twoWay);

    assert.equal(latestHistoryTurn(state)?.transcript, 'Bonjour');
  });
});

describe('formatHistoryText', () => {
  it('exports labelled phrases and translations as plain text', () => {
    let state = createHistoryState();
    state = apply(state, [
      { type: 'input_audio_buffer.speech_started', item_id: 'user_1' },
      { type: 'conversation.item.input_audio_transcription.completed', item_id: 'user_1', transcript: 'Hello' },
      { type: 'response.created', response: { id: 'resp_1' } },
      { type: 'response.output_audio_transcript.done', response_id: 'resp_1', item_id: 'asst_1', transcript: 'Hola' },
    ], oneWay);

    const text = formatHistoryText(state.turns, oneWay, new Date('2026-12-29T06:49:00.000Z'));
    assert.match(text, /Live Translator session/);
    assert.match(text, /One-way: English → Spanish/);
    assert.match(text, /1\. English\nHello\nSpanish\nHola/);
    assert.equal(historyExportFilename(new Date('2026-12-29T06:49:00.000Z')), 'live-translator-history-2026-12-29T06-49-00-000Z.txt');
  });
});
