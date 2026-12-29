import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectLanguage, resolveTurnLanguages } from './detectLanguage';

describe('detectLanguage', () => {
  it('distinguishes English and Spanish', () => {
    assert.equal(detectLanguage('Hello, how are you today?', ['English', 'Spanish']), 'English');
    assert.equal(detectLanguage('Hola, ¿cómo estás hoy?', ['English', 'Spanish']), 'Spanish');
  });

  it('uses script for Japanese, Korean, Chinese, Arabic, and Hindi', () => {
    assert.equal(detectLanguage('こんにちは、元気ですか', ['English', 'Japanese']), 'Japanese');
    assert.equal(detectLanguage('안녕하세요', ['English', 'Korean']), 'Korean');
    assert.equal(detectLanguage('你好吗', ['English', 'Chinese (Mandarin)']), 'Chinese (Mandarin)');
    assert.equal(detectLanguage('مرحبا كيف حالك', ['English', 'Arabic']), 'Arabic');
    assert.equal(detectLanguage('नमस्ते आप कैसे हैं', ['English', 'Hindi']), 'Hindi');
  });
});

describe('resolveTurnLanguages', () => {
  it('keeps one-way labels fixed', () => {
    assert.deepEqual(
      resolveTurnLanguages({
        mode: 'one-way',
        languageA: 'English',
        languageB: 'French',
        transcript: 'Hello',
        translation: 'Bonjour',
        heardLanguage: null,
      }),
      { heardLanguage: 'English', outputLanguage: 'French' },
    );
  });

  it('flips conversation labels from the spoken language', () => {
    assert.deepEqual(
      resolveTurnLanguages({
        mode: 'two-way',
        languageA: 'English',
        languageB: 'Spanish',
        transcript: '¿Dónde está la estación?',
        translation: '',
        heardLanguage: null,
      }),
      { heardLanguage: 'Spanish', outputLanguage: 'English' },
    );
  });

  it('infers the heard language from the translation when needed', () => {
    assert.deepEqual(
      resolveTurnLanguages({
        mode: 'two-way',
        languageA: 'English',
        languageB: 'Spanish',
        transcript: '',
        translation: 'Where is the station?',
        heardLanguage: null,
      }),
      { heardLanguage: 'Spanish', outputLanguage: 'English' },
    );
  });
});
