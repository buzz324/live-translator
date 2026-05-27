/**
 * AudioWorkletProcessor — captures mic audio, resamples to 24kHz PCM16,
 * sends binary chunks to the main thread every 100ms.
 *
 * OpenAI Realtime API requires: PCM16, 24kHz, mono, little-endian.
 */
class PcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = [];
    this._CHUNK = 2400; // 100ms @ 24kHz
  }

  process(inputs) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;

    // sampleRate is a global in AudioWorkletGlobalScope
    const ratio = sampleRate / 24000;

    if (ratio === 1) {
      // Already at 24kHz — fast path
      for (let i = 0; i < ch.length; i++) this._buf.push(ch[i]);
    } else {
      // Linear interpolation downsample
      const outLen = Math.floor(ch.length / ratio);
      for (let i = 0; i < outLen; i++) {
        const src = i * ratio;
        const lo = src | 0;
        const hi = Math.min(lo + 1, ch.length - 1);
        this._buf.push(ch[lo] + (ch[hi] - ch[lo]) * (src - lo));
      }
    }

    while (this._buf.length >= this._CHUNK) {
      const slice = this._buf.splice(0, this._CHUNK);
      const int16 = new Int16Array(this._CHUNK);
      for (let i = 0; i < this._CHUNK; i++) {
        int16[i] = Math.max(-32768, Math.min(32767, slice[i] * 32767 + 0.5 | 0));
      }
      this.port.postMessage(int16.buffer, [int16.buffer]);
    }

    return true;
  }
}

registerProcessor('pcm-processor', PcmProcessor);
