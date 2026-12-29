'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  createTurnState,
  isRealtimeErrorEvent,
  reduceRealtimeEvent,
  type LiveTurnState,
} from '@/lib/realtimeEvents';
import { buildSessionUpdate, type TranslationMode } from '@/lib/session';

type SessionState = 'requesting-mic' | 'connecting' | 'listening' | 'speaking' | 'error';

interface Props {
  mode: TranslationMode;
  languageA: string;
  languageB: string;
}

export function TranslationSession({ mode, languageA, languageB }: Props) {
  const router = useRouter();
  const turnContext = { mode, languageA, languageB };

  const [sessionState, setSessionState] = useState<SessionState>('requesting-mic');
  const [turn, setTurn]                 = useState<LiveTurnState>(() => createTurnState(turnContext));
  const [errorMsg, setErrorMsg]         = useState('');
  const [volume, setVolume]             = useState(0);

  const pcRef          = useRef<RTCPeerConnection | null>(null);
  const dcRef          = useRef<RTCDataChannel | null>(null);
  const micStreamRef   = useRef<MediaStream | null>(null);
  const audioElRef     = useRef<HTMLAudioElement | null>(null);
  const analyserRef    = useRef<AnalyserNode | null>(null);
  const audioCtxRef    = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stoppedRef     = useRef(false);
  const turnRef        = useRef(turn);
  turnRef.current = turn;

  const cleanup = useCallback(() => {
    stoppedRef.current = true;
    if (vadIntervalRef.current) { clearInterval(vadIntervalRef.current); vadIntervalRef.current = null; }
    dcRef.current?.close();
    dcRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    if (audioElRef.current) audioElRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    stoppedRef.current = false;
    setTurn(createTurnState({ mode, languageA, languageB }));

    async function start() {
      // Step 1: mic
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch (err) {
        setSessionState('error');
        setErrorMsg(`Microphone error: ${err instanceof Error ? err.message : 'access denied'}`);
        return;
      }
      if (stoppedRef.current) { stream.getTracks().forEach(t => t.stop()); return; }
      micStreamRef.current = stream;

      // Volume meter via AnalyserNode
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      analyserRef.current = analyser;
      const vadBuf = new Uint8Array(analyser.frequencyBinCount);
      vadIntervalRef.current = setInterval(() => {
        analyser.getByteTimeDomainData(vadBuf);
        let sum = 0;
        for (let i = 0; i < vadBuf.length; i++) { const n = (vadBuf[i] - 128) / 128; sum += n * n; }
        setVolume(Math.sqrt(sum / vadBuf.length));
      }, 50);

      setSessionState('connecting');

      // Step 2: get ephemeral token + session config from backend
      let clientSecret: string, systemPrompt: string;
      try {
        const res = await fetch('/api/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            mode === 'two-way'
              ? { mode, languageA, languageB }
              : { mode, language: languageB },
          ),
        });
        if (!res.ok) throw new Error(`Session API error ${res.status}`);
        const json = await res.json() as { clientSecret: string; systemPrompt: string };
        clientSecret = json.clientSecret;
        systemPrompt = json.systemPrompt;
      } catch (err) {
        if (stoppedRef.current) return;
        cleanup();
        setSessionState('error');
        setErrorMsg(`Connection error: ${err instanceof Error ? err.message : 'failed'}`);
        return;
      }
      if (stoppedRef.current) { cleanup(); return; }

      // Step 3: WebRTC peer connection
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;

      // Remote audio → hidden <audio> element
      pc.ontrack = (e) => {
        if (audioElRef.current && e.streams[0]) {
          audioElRef.current.srcObject = e.streams[0];
          audioElRef.current.play().catch(() => {});
        }
      };

      // Add mic track
      stream.getAudioTracks().forEach(track => pc.addTrack(track, stream));

      // Step 4: data channel for events
      const dc = pc.createDataChannel('oai-events');
      dcRef.current = dc;

      dc.onopen = () => {
        if (stoppedRef.current) return;

        // Configure the session: model, instructions, and input transcription
        dc.send(JSON.stringify(buildSessionUpdate({ mode, languageA, languageB }, systemPrompt)));

        setSessionState('listening');
      };

      dc.onmessage = (e: MessageEvent) => {
        let event: Record<string, unknown>;
        try { event = JSON.parse(e.data as string); } catch { return; }

        console.log('[dc]', event.type, event);

        if (isRealtimeErrorEvent(event)) {
          const err = (event.error as { message?: string } | undefined);
          if (!stoppedRef.current) {
            const msg = err?.message ?? 'Realtime session error';
            console.error('[dc] error event:', msg, event);
            cleanup();
            setSessionState('error');
            setErrorMsg(msg);
          }
          return;
        }

        const nextTurn = reduceRealtimeEvent(turnRef.current, event, { mode, languageA, languageB });
        turnRef.current = nextTurn;
        setTurn(nextTurn);

        if (nextTurn.speaking) {
          setSessionState('speaking');
        } else if (
          event.type === 'response.done' ||
          event.type === 'response.output_audio.done' ||
          event.type === 'response.audio.done' ||
          event.type === 'output_audio_buffer.stopped'
        ) {
          setSessionState(s => s === 'speaking' ? 'listening' : s);
        }
      };

      dc.onerror = () => {
        if (stoppedRef.current) return;
        cleanup();
        setSessionState('error');
        setErrorMsg('Data channel error.');
      };

      pc.onconnectionstatechange = () => {
        console.log('[pc] connectionState:', pc.connectionState);
        if (stoppedRef.current) return;
        if (pc.connectionState === 'failed') {
          cleanup();
          setSessionState(s => s === 'error' ? s : 'error');
          setErrorMsg(m => m || 'WebRTC connection lost.');
        }
      };

      // Step 5: SDP offer → gather ICE → POST to OpenAI via backend
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      // Wait for ICE gathering
      await new Promise<void>(resolve => {
        if (pc.iceGatheringState === 'complete') { resolve(); return; }
        const check = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', check); resolve(); } };
        pc.addEventListener('icegatheringstatechange', check);
        setTimeout(resolve, 4000); // safety timeout
      });

      if (stoppedRef.current) { cleanup(); return; }

      // Exchange SDP via backend proxy (/api/connect) — keeps ephemeral key server-side
      let sdpAnswer: string;
      try {
        const res = await fetch('/api/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sdp: pc.localDescription?.sdp, clientSecret }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          let msg = text;
          try { const p = JSON.parse(text) as { error?: string; detail?: string }; msg = p.detail ?? p.error ?? text; } catch { /* plain text */ }
          throw new Error(msg);
        }
        sdpAnswer = await res.text();
      } catch (err) {
        if (stoppedRef.current) return;
        cleanup();
        setSessionState('error');
        setErrorMsg(`Connect error: ${err instanceof Error ? err.message : 'failed'}`);
        return;
      }

      if (stoppedRef.current) { cleanup(); return; }

      // Step 6: set remote description — WebRTC handshake complete
      await pc.setRemoteDescription({ type: 'answer', sdp: sdpAnswer });
    }

    start();
    return cleanup;
  }, [mode, languageA, languageB, cleanup]);

  function handleStop() {
    cleanup();
    router.push('/');
  }

  const outputLabel = turn.outputLanguage
    ?? (mode === 'two-way' ? 'Translation' : languageB);
  const speakingLanguage = turn.outputLanguage ?? languageB;
  const listeningLabel = mode === 'two-way'
    ? `Listening — speak ${languageA} or ${languageB}`
    : 'Listening — speak English';

  const stateConfig: Record<SessionState, { emoji: string; label: string; ring: string; bg: string }> = {
    'requesting-mic': { emoji: '⏳', label: 'Requesting microphone…',         ring: '',                bg: 'bg-gray-200 animate-pulse' },
    'connecting':     { emoji: '⏳', label: 'Connecting to OpenAI…',          ring: '',                bg: 'bg-gray-200 animate-pulse' },
    'listening':      { emoji: '🎙', label: listeningLabel,                   ring: 'border-blue-400', bg: 'bg-blue-600 shadow-xl shadow-blue-200' },
    'speaking':       { emoji: '🔊', label: `Speaking in ${speakingLanguage}…`, ring: 'border-green-400',bg: 'bg-green-600 shadow-xl shadow-green-200' },
    'error':          { emoji: '⚠️', label: 'Something went wrong',            ring: '',                bg: 'bg-red-100' },
  };
  const cfg = stateConfig[sessionState];

  return (
    <div className="flex flex-col items-center">
      <audio ref={audioElRef} autoPlay hidden />

      {/* Mic/status orb */}
      <div className="relative flex items-center justify-center mb-4">
        {cfg.ring && (
          <div className={`absolute w-36 h-36 rounded-full border-4 ${cfg.ring} animate-pulse-ring`} />
        )}
        <div className={`w-28 h-28 rounded-full flex items-center justify-center text-5xl transition-all duration-300 ${cfg.bg}`}>
          {cfg.emoji}
        </div>
      </div>

      {/* Volume meter */}
      {(sessionState === 'listening' || sessionState === 'speaking') && (
        <div className="w-48 h-2 bg-gray-200 rounded-full overflow-hidden mb-4">
          <div
            className={`h-full rounded-full transition-all duration-75 ${sessionState === 'speaking' ? 'bg-green-500' : 'bg-blue-500'}`}
            style={{ width: `${Math.min(volume * 800, 100)}%` }}
          />
        </div>
      )}

      <p className="text-sm font-semibold text-gray-500 text-center mb-4">{cfg.label}</p>

      {sessionState === 'error' && (
        <div className="w-full p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 text-center mb-4">
          {errorMsg}
        </div>
      )}

      {turn.transcript && (
        <div className="w-full p-4 bg-gray-50 border border-gray-200 rounded-xl mb-3">
          <div className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-1">
            {mode === 'two-way'
              ? (turn.heardLanguage ? `Heard (${turn.heardLanguage})` : 'Heard')
              : 'You said (English)'}
          </div>
          <p className="text-sm italic text-gray-600">{turn.transcript}</p>
        </div>
      )}

      {turn.translation && (
        <div className="w-full p-4 bg-blue-50 border border-blue-200 rounded-xl mb-6">
          <div className="text-xs font-bold text-blue-400 uppercase tracking-wide mb-1">{outputLabel}</div>
          <p className="text-xl font-semibold text-gray-900 leading-relaxed">{turn.translation}</p>
        </div>
      )}

      <button
        onClick={handleStop}
        className="w-full py-4 bg-red-600 hover:bg-red-700 active:scale-95 text-white text-lg font-bold rounded-2xl transition-all shadow-md"
      >
        {mode === 'two-way' ? 'Stop Conversation' : 'Stop Listening'}
      </button>

      {sessionState === 'error' && (
        <button onClick={() => router.push('/')} className="mt-3 text-sm text-gray-500 hover:text-gray-700 underline">
          Back to home
        </button>
      )}
    </div>
  );
}
