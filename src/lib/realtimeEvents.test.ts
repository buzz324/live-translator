import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createTurnState, reduceRealtimeEvent } from './realtimeEvents';

const oneWay = { mode: 'one-way' as const, languageA: 'English', languageB: 'Spanish' };
const twoWay = { mode: 'two-way' as const, languageA: 'English', languageB: 'Spanish' };

describe('reduceRealtimeEvent', () => {
  it('shows GA output transcript deltas', () => {
    let state = createTurnState(oneWay);
    state = reduceRealtimeEvent(state, { type: 'response.output_audio_transcript.delta', delta: 'Hola' }, oneWay);
    assert.equal(state.translation, 'Hola');
    assert.equal(state.speaking, true);
    assert.equal(state.outputLanguage, 'Spanish');
  });

  it('still accepts preview output transcript event names', () => {
    let state = createTurnState(oneWay);
    state = reduceRealtimeEvent(state, { type: 'response.audio_transcript.delta', delta: 'Hola' }, oneWay);
    state = reduceRealtimeEvent(state, { type: 'response.text.delta', delta: ' mundo' }, oneWay);
    assert.equal(state.translation, 'Hola mundo');
  });

  it('collects input transcription and flips two-way labels', () => {
    let state = createTurnState(twoWay);
    state = reduceRealtimeEvent(state, { type: 'input_audio_buffer.speech_started' }, twoWay);
    state = reduceRealtimeEvent(
      state,
      { type: 'conversation.item.input_audio_transcription.delta', delta: 'Hola, ¿cómo estás?' },
      twoWay,
    );
    assert.equal(state.transcript, 'Hola, ¿cómo estás?');
    assert.equal(state.heardLanguage, 'Spanish');
    assert.equal(state.outputLanguage, 'English');

    state = reduceRealtimeEvent(
      state,
      { type: 'response.output_audio_transcript.delta', delta: 'Hello, how are you?' },
      twoWay,
    );
    assert.equal(state.translation, 'Hello, how are you?');
    assert.equal(state.heardLanguage, 'Spanish');
    assert.equal(state.outputLanguage, 'English');
  });

  it('replaces partial text with the completed transcript', () => {
    let state = createTurnState(twoWay);
    state = reduceRealtimeEvent(
      state,
      { type: 'conversation.item.input_audio_transcription.delta', delta: 'Bon' },
      twoWay,
    );
    state = reduceRealtimeEvent(
      state,
      { type: 'conversation.item.input_audio_transcription.completed', transcript: 'Bonjour' },
      twoWay,
    );
    assert.equal(state.transcript, 'Bonjour');
  });
});
