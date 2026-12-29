import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildRealtimeSessionConfig,
  buildSessionQuery,
  buildSessionUpdate,
  buildSystemPrompt,
  parseSessionBody,
  parseSessionSearchParams,
} from './session';

describe('parseSessionSearchParams', () => {
  it('keeps one-way English to the selected language as the default', () => {
    const params = new URLSearchParams('lang=French');
    assert.deepEqual(parseSessionSearchParams(params), {
      mode: 'one-way',
      languageA: 'English',
      languageB: 'French',
    });
  });

  it('reads a two-way language pair from the session URL', () => {
    const params = new URLSearchParams('mode=two-way&langA=Japanese&langB=Korean');
    assert.deepEqual(parseSessionSearchParams(params), {
      mode: 'two-way',
      languageA: 'Japanese',
      languageB: 'Korean',
    });
  });

  it('falls back when the pair is missing or identical', () => {
    const identical = new URLSearchParams('mode=two-way&langA=Spanish&langB=Spanish');
    assert.deepEqual(parseSessionSearchParams(identical), {
      mode: 'two-way',
      languageA: 'Spanish',
      languageB: 'English',
    });
  });
});

describe('buildSessionQuery', () => {
  it('keeps the existing one-way lang query', () => {
    assert.equal(
      buildSessionQuery({ mode: 'one-way', languageA: 'English', languageB: 'German' }),
      'lang=German',
    );
  });

  it('encodes both conversation languages', () => {
    assert.equal(
      buildSessionQuery({ mode: 'two-way', languageA: 'English', languageB: 'Spanish' }),
      'mode=two-way&langA=English&langB=Spanish',
    );
  });
});

describe('parseSessionBody', () => {
  it('accepts the original one-way payload', () => {
    const parsed = parseSessionBody({ language: 'Italian' });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.deepEqual(parsed.config, {
        mode: 'one-way',
        languageA: 'English',
        languageB: 'Italian',
      });
    }
  });

  it('rejects an unknown or identical two-way pair', () => {
    assert.equal(parseSessionBody({ mode: 'two-way', languageA: 'English', languageB: 'Klingon' }).ok, false);
    assert.equal(parseSessionBody({ mode: 'two-way', languageA: 'French', languageB: 'French' }).ok, false);
  });
});

describe('buildSystemPrompt', () => {
  it('asks the model to translate both directions in conversation mode', () => {
    const prompt = buildSystemPrompt({
      mode: 'two-way',
      languageA: 'English',
      languageB: 'Spanish',
    });
    assert.match(prompt, /English/);
    assert.match(prompt, /Spanish/);
    assert.match(prompt, /Detect which of those two languages/);
  });
});

describe('buildSessionUpdate', () => {
  it('enables GA input transcription without sending instructions from the browser', () => {
    const update = buildSessionUpdate(
      { mode: 'two-way', languageA: 'English', languageB: 'Spanish' },
    );
    assert.equal(update.session.audio.input.transcription.model, 'gpt-realtime-whisper');
    assert.equal(update.session.audio.input.transcription.language, undefined);
    assert.equal('instructions' in update.session, false);
    assert.equal('model' in update.session, false);
  });

  it('hints English transcription in one-way mode', () => {
    const update = buildSessionUpdate(
      { mode: 'one-way', languageA: 'English', languageB: 'Spanish' },
    );
    assert.equal(update.session.audio.input.transcription.language, 'en');
  });
});

describe('buildRealtimeSessionConfig', () => {
  it('locks model, instructions, tools, and output size on the server', () => {
    const session = buildRealtimeSessionConfig({
      mode: 'one-way',
      languageA: 'English',
      languageB: 'French',
    });
    assert.equal(session.model, 'gpt-realtime');
    assert.match(session.instructions, /French/);
    assert.deepEqual(session.tools, []);
    assert.equal(session.tool_choice, 'none');
    assert.equal(session.max_output_tokens, 1024);
    assert.equal(session.audio.input.transcription.language, 'en');
  });
});
