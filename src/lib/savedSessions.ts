import type { HistoryContext, HistoryTurn } from './conversationHistory';
import type { TranslationMode } from './session';

export const SAVED_SESSIONS_STORAGE_KEY = 'live-translator.savedSessions.v1';
export const MAX_SAVED_SESSIONS = 30;

export interface SessionStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SavedTurn {
  id: string;
  transcript: string;
  translation: string;
  heardLanguage: string | null;
  outputLanguage: string | null;
}

export interface SavedSession {
  id: string;
  startedAt: string;
  updatedAt: string;
  mode: TranslationMode;
  languageA: string;
  languageB: string;
  turns: SavedTurn[];
}

export interface SavedSessionsWriteResult {
  ok: boolean;
  sessions: SavedSession[];
}

interface SavedSessionsPayload {
  version: 1;
  sessions: SavedSession[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function asNullableString(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === 'string') return value;
  return undefined;
}

function isIsoDate(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

function parseMode(value: unknown): TranslationMode | null {
  return value === 'one-way' || value === 'two-way' ? value : null;
}

export function visibleSavedTurns(turns: SavedTurn[]): SavedTurn[] {
  return turns.filter((turn) => turn.transcript.trim() || turn.translation.trim());
}

export function isEmptySavedSession(session: Pick<SavedSession, 'turns'>): boolean {
  return visibleSavedTurns(session.turns).length === 0;
}

export function savedTurnsFromHistory(turns: HistoryTurn[]): SavedTurn[] {
  return turns
    .filter((turn) => turn.transcript.trim() || turn.translation.trim())
    .map((turn) => ({
      id: turn.id,
      transcript: turn.transcript,
      translation: turn.translation,
      heardLanguage: turn.heardLanguage,
      outputLanguage: turn.outputLanguage,
    }));
}

export function historyTurnsFromSaved(turns: SavedTurn[]): HistoryTurn[] {
  return turns.map((turn) => ({
    id: turn.id,
    inputItemId: null,
    responseId: null,
    outputItemId: null,
    transcript: turn.transcript,
    translation: turn.translation,
    heardLanguage: turn.heardLanguage,
    outputLanguage: turn.outputLanguage,
    speaking: false,
    transcriptComplete: true,
    translationComplete: true,
  }));
}

export function historyContextFromSaved(session: SavedSession): HistoryContext {
  return {
    mode: session.mode,
    languageA: session.languageA,
    languageB: session.languageB,
  };
}

export function createSavedSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function sessionTitle(session: Pick<SavedSession, 'mode' | 'languageA' | 'languageB'>): string {
  return session.mode === 'two-way'
    ? `${session.languageA} ↔ ${session.languageB}`
    : `${session.languageA} → ${session.languageB}`;
}

function parseTurn(value: unknown): SavedTurn | null {
  if (!isRecord(value)) return null;
  const id = asNonEmptyString(value.id);
  const transcript = asString(value.transcript);
  const translation = asString(value.translation);
  const heardLanguage = asNullableString(value.heardLanguage);
  const outputLanguage = asNullableString(value.outputLanguage);
  if (!id || transcript === null || translation === null) return null;
  if (heardLanguage === undefined || outputLanguage === undefined) return null;
  return { id, transcript, translation, heardLanguage, outputLanguage };
}

function parseSession(value: unknown): SavedSession | null {
  if (!isRecord(value)) return null;
  const id = asNonEmptyString(value.id);
  const startedAt = asNonEmptyString(value.startedAt);
  const updatedAt = asNonEmptyString(value.updatedAt) ?? startedAt;
  const mode = parseMode(value.mode);
  const languageA = asNonEmptyString(value.languageA);
  const languageB = asNonEmptyString(value.languageB);
  if (!id || !startedAt || !updatedAt || !mode || !languageA || !languageB) return null;
  if (!isIsoDate(startedAt) || !isIsoDate(updatedAt)) return null;
  if (!Array.isArray(value.turns)) return null;

  const turns: SavedTurn[] = [];
  for (const entry of value.turns) {
    const turn = parseTurn(entry);
    if (turn) turns.push(turn);
  }

  const session: SavedSession = {
    id,
    startedAt,
    updatedAt,
    mode,
    languageA,
    languageB,
    turns: visibleSavedTurns(turns),
  };
  return isEmptySavedSession(session) ? null : session;
}

function sortNewestFirst(sessions: SavedSession[]): SavedSession[] {
  return sessions.slice().sort((left, right) => {
    const delta = Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
    if (delta !== 0) return delta;
    return right.id.localeCompare(left.id);
  });
}

export function parseSavedSessions(raw: string | null): SavedSession[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && Array.isArray(parsed.sessions)
        ? parsed.sessions
        : null;
    if (!list) return [];

    const seen = new Set<string>();
    const sessions: SavedSession[] = [];
    for (const entry of list) {
      const session = parseSession(entry);
      if (!session || seen.has(session.id)) continue;
      seen.add(session.id);
      sessions.push(session);
    }
    return sortNewestFirst(sessions).slice(0, MAX_SAVED_SESSIONS);
  } catch {
    return [];
  }
}

function serializeSavedSessions(sessions: SavedSession[]): string {
  const payload: SavedSessionsPayload = {
    version: 1,
    sessions: sortNewestFirst(sessions).slice(0, MAX_SAVED_SESSIONS),
  };
  return JSON.stringify(payload);
}

export function getBrowserSessionStorage(): SessionStorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window.localStorage;
    const probeKey = `${SAVED_SESSIONS_STORAGE_KEY}.probe`;
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
}

function readRaw(storage: SessionStorageLike | null): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(SAVED_SESSIONS_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function listSavedSessions(storage: SessionStorageLike | null = getBrowserSessionStorage()): SavedSession[] {
  return parseSavedSessions(readRaw(storage));
}

export function getSavedSession(
  id: string,
  storage: SessionStorageLike | null = getBrowserSessionStorage(),
): SavedSession | null {
  return listSavedSessions(storage).find((session) => session.id === id) ?? null;
}

function writeSessions(
  storage: SessionStorageLike,
  sessions: SavedSession[],
): SavedSessionsWriteResult {
  let current = sortNewestFirst(sessions).slice(0, MAX_SAVED_SESSIONS);
  while (true) {
    try {
      if (current.length === 0) {
        storage.removeItem(SAVED_SESSIONS_STORAGE_KEY);
      } else {
        storage.setItem(SAVED_SESSIONS_STORAGE_KEY, serializeSavedSessions(current));
      }
      return { ok: true, sessions: current };
    } catch {
      if (current.length <= 1) {
        return { ok: false, sessions: listSavedSessions(storage) };
      }
      current = current.slice(0, -1);
    }
  }
}

export function upsertSavedSession(
  session: SavedSession,
  storage: SessionStorageLike | null = getBrowserSessionStorage(),
): SavedSessionsWriteResult {
  const normalized = parseSession(session);
  if (!storage) {
    return { ok: false, sessions: [] };
  }
  if (!normalized) {
    return { ok: true, sessions: listSavedSessions(storage) };
  }

  const existing = listSavedSessions(storage).filter((entry) => entry.id !== normalized.id);
  return writeSessions(storage, [normalized, ...existing]);
}

export function deleteSavedSession(
  id: string,
  storage: SessionStorageLike | null = getBrowserSessionStorage(),
): SavedSessionsWriteResult {
  if (!storage) return { ok: false, sessions: [] };
  const remaining = listSavedSessions(storage).filter((session) => session.id !== id);
  return writeSessions(storage, remaining);
}

export function clearSavedSessions(
  storage: SessionStorageLike | null = getBrowserSessionStorage(),
): SavedSessionsWriteResult {
  if (!storage) return { ok: false, sessions: [] };
  return writeSessions(storage, []);
}
