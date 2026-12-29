import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_SAVED_SESSIONS,
  SAVED_SESSIONS_STORAGE_KEY,
  clearSavedSessions,
  deleteSavedSession,
  getSavedSession,
  isEmptySavedSession,
  listSavedSessions,
  parseSavedSessions,
  savedTurnsFromHistory,
  upsertSavedSession,
  type SavedSession,
  type SessionStorageLike,
} from './savedSessions';
import type { HistoryTurn } from './conversationHistory';

function memoryStorage(initial: Record<string, string> = {}): SessionStorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = value;
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

function throwingStorage(): SessionStorageLike {
  return {
    getItem() {
      throw new Error('storage unavailable');
    },
    setItem() {
      throw new Error('storage unavailable');
    },
    removeItem() {
      throw new Error('storage unavailable');
    },
  };
}

function quotaStorage(limit: number): SessionStorageLike {
  const inner = memoryStorage();
  return {
    getItem: (key) => inner.getItem(key),
    removeItem: (key) => inner.removeItem(key),
    setItem(key, value) {
      if (value.length > limit) {
        throw new Error('quota exceeded');
      }
      inner.setItem(key, value);
    },
  };
}

function sampleSession(overrides: Partial<SavedSession> = {}): SavedSession {
  return {
    id: 'session-1',
    startedAt: '2026-12-29T06:00:00.000Z',
    updatedAt: '2026-12-29T06:05:00.000Z',
    mode: 'one-way',
    languageA: 'English',
    languageB: 'Spanish',
    turns: [
      {
        id: 'turn-1',
        transcript: 'Hello',
        translation: 'Hola',
        heardLanguage: 'English',
        outputLanguage: 'Spanish',
      },
    ],
    ...overrides,
  };
}

describe('savedTurnsFromHistory', () => {
  it('keeps labelled visible turns and drops empty ones', () => {
    const turns: HistoryTurn[] = [
      {
        id: 'turn-1',
        inputItemId: 'user_1',
        responseId: 'resp_1',
        outputItemId: 'asst_1',
        transcript: 'Hello',
        translation: 'Hola',
        heardLanguage: 'English',
        outputLanguage: 'Spanish',
        speaking: false,
        transcriptComplete: true,
        translationComplete: true,
      },
      {
        id: 'turn-2',
        inputItemId: 'user_2',
        responseId: null,
        outputItemId: null,
        transcript: '   ',
        translation: '',
        heardLanguage: 'English',
        outputLanguage: 'Spanish',
        speaking: false,
        transcriptComplete: false,
        translationComplete: false,
      },
    ];

    assert.deepEqual(savedTurnsFromHistory(turns), [
      {
        id: 'turn-1',
        transcript: 'Hello',
        translation: 'Hola',
        heardLanguage: 'English',
        outputLanguage: 'Spanish',
      },
    ]);
  });
});

describe('parseSavedSessions', () => {
  it('returns an empty list for missing, invalid, or corrupted payloads', () => {
    assert.deepEqual(parseSavedSessions(null), []);
    assert.deepEqual(parseSavedSessions(''), []);
    assert.deepEqual(parseSavedSessions('{not json'), []);
    assert.deepEqual(parseSavedSessions('"oops"'), []);
    assert.deepEqual(parseSavedSessions(JSON.stringify({ version: 1 })), []);
  });

  it('keeps valid sessions and skips empty or malformed records', () => {
    const raw = JSON.stringify({
      version: 1,
      sessions: [
        sampleSession({ id: 'good' }),
        sampleSession({ id: 'empty', turns: [] }),
        { id: 'broken' },
        sampleSession({
          id: 'conversation',
          mode: 'two-way',
          languageA: 'English',
          languageB: 'Japanese',
          updatedAt: '2026-12-29T07:00:00.000Z',
        }),
      ],
    });

    const sessions = parseSavedSessions(raw);
    assert.equal(sessions.length, 2);
    assert.equal(sessions[0].id, 'conversation');
    assert.equal(sessions[1].id, 'good');
  });
});

describe('saved session storage', () => {
  it('saves, lists, and reads a non-empty session', () => {
    const storage = memoryStorage();
    const result = upsertSavedSession(sampleSession(), storage);

    assert.equal(result.ok, true);
    assert.equal(listSavedSessions(storage).length, 1);
    assert.equal(getSavedSession('session-1', storage)?.turns[0].translation, 'Hola');
  });

  it('does not save empty sessions', () => {
    const storage = memoryStorage();
    const empty = sampleSession({
      turns: [{ id: 'turn-1', transcript: '  ', translation: '', heardLanguage: null, outputLanguage: null }],
    });

    assert.equal(isEmptySavedSession(empty), true);
    const result = upsertSavedSession(empty, storage);
    assert.equal(result.ok, true);
    assert.deepEqual(listSavedSessions(storage), []);
    assert.equal(storage.getItem(SAVED_SESSIONS_STORAGE_KEY), null);
  });

  it('updates an existing session in place as more phrases arrive', () => {
    const storage = memoryStorage();
    upsertSavedSession(sampleSession(), storage);
    upsertSavedSession(sampleSession({
      updatedAt: '2026-12-29T06:10:00.000Z',
      turns: [
        ...sampleSession().turns,
        {
          id: 'turn-2',
          transcript: 'Thank you',
          translation: 'Gracias',
          heardLanguage: 'English',
          outputLanguage: 'Spanish',
        },
      ],
    }), storage);

    const sessions = listSavedSessions(storage);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].turns.length, 2);
    assert.equal(sessions[0].updatedAt, '2026-12-29T06:10:00.000Z');
  });

  it('keeps only the 30 newest sessions when the retention limit is reached', () => {
    const storage = memoryStorage();
    assert.equal(MAX_SAVED_SESSIONS, 30);
    for (let index = 0; index < MAX_SAVED_SESSIONS + 3; index += 1) {
      const stamp = new Date(Date.UTC(2026, 11, 29, 6, index)).toISOString();
      upsertSavedSession(sampleSession({
        id: `session-${index}`,
        startedAt: stamp,
        updatedAt: stamp,
      }), storage);
    }

    const sessions = listSavedSessions(storage);
    assert.equal(sessions.length, MAX_SAVED_SESSIONS);
    assert.equal(sessions[0].id, `session-${MAX_SAVED_SESSIONS + 2}`);
    assert.equal(sessions[sessions.length - 1].id, 'session-3');
    assert.equal(getSavedSession('session-0', storage), null);
  });

  it('deletes one session or clears all of them', () => {
    const storage = memoryStorage();
    upsertSavedSession(sampleSession({ id: 'keep' }), storage);
    upsertSavedSession(sampleSession({
      id: 'drop',
      updatedAt: '2026-12-29T06:06:00.000Z',
    }), storage);

    deleteSavedSession('drop', storage);
    assert.deepEqual(listSavedSessions(storage).map((session) => session.id), ['keep']);

    clearSavedSessions(storage);
    assert.deepEqual(listSavedSessions(storage), []);
    assert.equal(storage.getItem(SAVED_SESSIONS_STORAGE_KEY), null);
  });

  it('treats unavailable storage as empty and does not throw', () => {
    const storage = throwingStorage();
    assert.deepEqual(listSavedSessions(storage), []);
    assert.equal(getSavedSession('session-1', storage), null);
    assert.equal(upsertSavedSession(sampleSession(), storage).ok, false);
    assert.equal(deleteSavedSession('session-1', storage).ok, false);
    assert.equal(clearSavedSessions(storage).ok, false);
    assert.deepEqual(listSavedSessions(null), []);
  });

  it('drops older sessions when a write exceeds the storage quota', () => {
    const first = sampleSession({
      id: 'older',
      startedAt: '2026-12-29T06:00:00.000Z',
      updatedAt: '2026-12-29T06:00:00.000Z',
    });
    const second = sampleSession({
      id: 'newer',
      startedAt: '2026-12-29T07:00:00.000Z',
      updatedAt: '2026-12-29T07:00:00.000Z',
      turns: [
        {
          id: 'turn-1',
          transcript: 'Hello there, this is a longer phrase',
          translation: 'Hola, esta es una frase más larga',
          heardLanguage: 'English',
          outputLanguage: 'Spanish',
        },
      ],
    });

    const unlimited = memoryStorage();
    upsertSavedSession(first, unlimited);
    upsertSavedSession(second, unlimited);
    const fullPayload = unlimited.getItem(SAVED_SESSIONS_STORAGE_KEY) ?? '';
    const storage = quotaStorage(fullPayload.length - 10);
    storage.setItem(SAVED_SESSIONS_STORAGE_KEY, JSON.stringify({ version: 1, sessions: [first] }));

    const result = upsertSavedSession(second, storage);
    assert.equal(result.ok, true);
    assert.deepEqual(result.sessions.map((session) => session.id), ['newer']);
  });
});
