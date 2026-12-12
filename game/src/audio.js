// All sound is synthesised with WebAudio — no audio files, nothing fetched.
// A soft plucked-string palette (sine + triangle partials through a low-pass filter)
// gives footsteps, gems, the gate and the portal their own little motifs.

let ctx = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 5200;
  master.connect(filter).connect(ctx.destination);
  return ctx;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

function tone(freq, { at = 0, dur = 0.25, type = "sine", gain = 0.18, slideTo = null } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst({ at = 0, dur = 0.12, gain = 0.08, freq = 900 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + at;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = freq;
  const env = ctx.createGain();
  env.gain.value = gain;
  src.connect(band).connect(env).connect(master);
  src.start(t0);
}

export const sfx = {
  step() { noiseBurst({ dur: 0.05, gain: 0.025, freq: 420 + Math.random() * 160 }); },
  bump() { tone(92, { dur: 0.1, type: "triangle", gain: 0.1 }); },
  gem(combo = 0) {
    const base = 880 * Math.pow(2, Math.min(combo, 8) / 12);
    tone(base, { dur: 0.22, gain: 0.16 });
    tone(base * 1.5, { at: 0.05, dur: 0.28, gain: 0.12 });
  },
  oil() { tone(392, { dur: 0.3, type: "triangle", gain: 0.14, slideTo: 587 }); },
  key() { [659, 880, 1318].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.35, gain: 0.16 })); },
  gate() {
    noiseBurst({ dur: 0.5, gain: 0.12, freq: 240 });
    tone(130, { dur: 0.55, type: "triangle", gain: 0.16, slideTo: 98 });
    tone(523, { at: 0.32, dur: 0.4, gain: 0.13 });
  },
  locked() { tone(196, { dur: 0.14, type: "square", gain: 0.05 }); tone(185, { at: 0.12, dur: 0.18, type: "square", gain: 0.05 }); },
  hurt() { tone(330, { dur: 0.3, type: "sawtooth", gain: 0.1, slideTo: 110 }); noiseBurst({ dur: 0.2, gain: 0.1, freq: 700 }); },
  portal() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, { at: i * 0.11, dur: 0.6, gain: 0.15 })); },
  lose() { [440, 349, 262, 196].forEach((f, i) => tone(f, { at: i * 0.22, dur: 0.55, type: "triangle", gain: 0.15 })); },
  click() { tone(740, { dur: 0.08, gain: 0.08 }); },
  lowOil() { tone(1175, { dur: 0.16, gain: 0.07 }); tone(1175, { at: 0.2, dur: 0.16, gain: 0.07 }); },
};
