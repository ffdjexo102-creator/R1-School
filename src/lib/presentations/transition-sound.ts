// ─── R1 Presentation Studio: transition sounds (M11, DeckCraft parity) ──────
// DeckCraft ships built-in transition sounds (chime, click, camera, whoosh,
// drumRoll, laser) that play as a slide comes in. R1 synthesizes the same six
// with the Web Audio API — zero shipped audio assets, browser-native, and
// safe to call from any user-gesture handler or keystroke.
//
// Everything is best-effort: if AudioContext is unavailable or blocked, the
// call fails silently (a missing sound never breaks a show).

import type { TransitionSound } from './deckcraft';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function tone(ac: AudioContext, { type, from, to, at, dur, peak = 0.22 }: {
  type: OscillatorType; from: number; to?: number; at: number; dur: number; peak?: number;
}): void {
  const t0 = ac.currentTime + at;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(ac: AudioContext, { at, dur, peak = 0.18, from = 400, to = 4000, type = 'bandpass' }: {
  at: number; dur: number; peak?: number; from?: number; to?: number; type?: BiquadFilterType;
}): void {
  const t0 = ac.currentTime + at;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.Q.value = 1.1;
  filter.frequency.setValueAtTime(from, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(peak, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

/**
 * Play a built-in transition sound. `loop` repeats it for ~4 bars (DeckCraft's
 * "Loop Until Next Sound" is honored by callers stopping at the next transition;
 * here we cap the loop to keep shows bounded).
 */
export function playTransitionSound(sound: TransitionSound | undefined, loop = false): void {
  if (!sound || sound === 'none') return;
  const ac = audio();
  if (!ac) return;
  const pass = () => {
    switch (sound) {
      case 'chime':
        // E major arpeggio, soft attack — announces a slide.
        tone(ac, { type: 'sine', from: 659.25, at: 0, dur: 0.9, peak: 0.2 });
        tone(ac, { type: 'sine', from: 987.77, at: 0.09, dur: 0.9, peak: 0.16 });
        tone(ac, { type: 'sine', from: 1318.5, at: 0.18, dur: 1.1, peak: 0.12 });
        break;
      case 'click':
        tone(ac, { type: 'square', from: 1400, to: 900, at: 0, dur: 0.05, peak: 0.12 });
        noise(ac, { at: 0, dur: 0.03, peak: 0.08, from: 2500, to: 2500, type: 'highpass' });
        break;
      case 'camera':
        // Shutter: mirror clack then curtain.
        noise(ac, { at: 0, dur: 0.04, peak: 0.3, from: 1800, to: 700, type: 'bandpass' });
        noise(ac, { at: 0.07, dur: 0.09, peak: 0.22, from: 900, to: 250, type: 'bandpass' });
        break;
      case 'whoosh':
        noise(ac, { at: 0, dur: 0.55, peak: 0.28, from: 220, to: 2400, type: 'bandpass' });
        break;
      case 'drumRoll':
        for (let i = 0; i < 16; i++) {
          tone(ac, { type: 'triangle', from: 95, at: i * 0.055, dur: 0.09, peak: 0.18 });
        }
        noise(ac, { at: 0, dur: 0.9, peak: 0.06, from: 300, to: 1200, type: 'lowpass' });
        break;
      case 'laser':
        tone(ac, { type: 'sawtooth', from: 1900, to: 120, at: 0, dur: 0.45, peak: 0.22 });
        tone(ac, { type: 'square', from: 950, to: 60, at: 0.02, dur: 0.4, peak: 0.07 });
        break;
    }
  };
  pass();
  if (loop) {
    window.setTimeout(pass, 1300);
    window.setTimeout(pass, 2600);
  }
}
