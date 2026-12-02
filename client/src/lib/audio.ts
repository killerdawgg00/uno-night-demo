/**
 * All sounds are synthesised at runtime with the Web Audio API (original, no samples).
 */
export type SoundName = 'shuffle' | 'deal' | 'play' | 'draw' | 'uno' | 'win' | 'turn' | 'error';

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

/** Must be called from a user gesture at least once (mobile autoplay rules). */
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.15, endFreq?: number) {
  const c = ctx!;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(c.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
function noise(start: number, dur: number, gain = 0.2, filter: { type: BiquadFilterType; from: number; to?: number } = { type: 'highpass', from: 2000 }) {
  const c = ctx!;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = filter.type;
  f.frequency.setValueAtTime(filter.from, start);
  if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, start + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(start, Math.random() * 0.5);
  src.stop(start + dur + 0.02);
}

export function playSound(name: SoundName) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.005;
  switch (name) {
    case 'shuffle':
      for (let i = 0; i < 9; i++) noise(t + i * 0.045, 0.04, 0.12, { type: 'bandpass', from: 2500 + Math.random() * 1500 });
      break;
    case 'deal':
      noise(t, 0.05, 0.12, { type: 'highpass', from: 3000 });
      break;
    case 'play':
      tone(190, t, 0.09, 'sine', 0.25, 90);
      noise(t, 0.04, 0.1, { type: 'highpass', from: 4000 });
      break;
    case 'draw':
      noise(t, 0.16, 0.14, { type: 'bandpass', from: 800, to: 3500 });
      break;
    case 'uno':
      tone(660, t, 0.12, 'square', 0.07);
      tone(990, t + 0.12, 0.2, 'square', 0.07);
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.11, 0.28, 'triangle', 0.15));
      break;
    case 'turn':
      tone(880, t, 0.08, 'sine', 0.08);
      tone(1320, t + 0.07, 0.1, 'sine', 0.06);
      break;
    case 'error':
      tone(140, t, 0.15, 'sawtooth', 0.06);
      break;
  }
}
