'use client';

import { useEffect, useRef, useState } from 'react';
import {
  formatHistoryText,
  historyExportFilename,
  type HistoryContext,
  type HistoryTurn,
} from '@/lib/conversationHistory';

export type HistoryTurnView = Pick<
  HistoryTurn,
  'id' | 'transcript' | 'translation' | 'heardLanguage' | 'outputLanguage'
>;

interface Props {
  turns: HistoryTurnView[];
  context: HistoryContext;
  ended: boolean;
  followLatest?: boolean;
}

function heardLabel(turn: HistoryTurnView, context: HistoryContext): string {
  if (context.mode === 'two-way') {
    return turn.heardLanguage ? `Heard (${turn.heardLanguage})` : 'Heard';
  }
  return 'You said (English)';
}

function outputLabel(turn: HistoryTurnView, context: HistoryContext): string {
  return turn.outputLanguage ?? (context.mode === 'two-way' ? 'Translation' : context.languageB);
}

export function SessionHistory({ turns, context, ended, followLatest = true }: Props) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const canUseHistory = turns.length > 0;

  useEffect(() => {
    const list = listRef.current;
    if (!list || !followLatest) return;
    list.scrollTop = list.scrollHeight;
  }, [turns, followLatest]);

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  async function handleCopy() {
    if (!canUseHistory) return;
    const text = formatHistoryText(turns, context);
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  function handleExport() {
    if (!canUseHistory) return;
    const text = formatHistoryText(turns, context);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = historyExportFilename();
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="w-full mb-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wide">
          Session history
        </h3>
        <span className="text-xs text-gray-400">
          {turns.length === 0 ? 'No phrases yet' : `${turns.length} ${turns.length === 1 ? 'phrase' : 'phrases'}`}
        </span>
      </div>

      <div
        ref={listRef}
        className="w-full max-h-64 overflow-y-auto space-y-3 pr-1"
      >
        {turns.length === 0 ? (
          <div className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl">
            <p className="text-sm text-gray-500 text-center">
              {ended
                ? 'No phrases were captured in this session.'
                : 'Each phrase and its translation will stay here.'}
            </p>
          </div>
        ) : (
          turns.map((turn, index) => (
            <article
              key={turn.id}
              className="w-full p-3 bg-white border border-gray-200 rounded-xl"
            >
              <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wide mb-2">
                Turn {index + 1}
              </div>
              {turn.transcript && (
                <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl mb-2">
                  <div className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-1">
                    {heardLabel(turn, context)}
                  </div>
                  <p className="text-sm italic text-gray-600">{turn.transcript}</p>
                </div>
              )}
              {turn.translation && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl">
                  <div className="text-xs font-bold text-blue-400 uppercase tracking-wide mb-1">
                    {outputLabel(turn, context)}
                  </div>
                  <p className="text-lg font-semibold text-gray-900 leading-relaxed">{turn.translation}</p>
                </div>
              )}
            </article>
          ))
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 mt-3">
        <button
          type="button"
          onClick={handleCopy}
          disabled={!canUseHistory}
          className="py-3 bg-white border-2 border-gray-200 hover:border-blue-400 disabled:opacity-40 disabled:hover:border-gray-200 text-sm font-bold text-gray-700 rounded-2xl transition-all"
        >
          {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy history'}
        </button>
        <button
          type="button"
          onClick={handleExport}
          disabled={!canUseHistory}
          className="py-3 bg-white border-2 border-gray-200 hover:border-blue-400 disabled:opacity-40 disabled:hover:border-gray-200 text-sm font-bold text-gray-700 rounded-2xl transition-all"
        >
          Export file
        </button>
      </div>
    </div>
  );
}
