// audio.js — every sound in Sunset Coast GP is synthesised with WebAudio:
// a two-oscillator engine whose pitch follows speed, filtered noise for tyre
// skids, and short beeps for the countdown, boost and finish. No audio files,
// so the game ships no assets and loads nothing over the network.

let ctx = null;
let engineOsc = null;
let engineOsc2 = null;
let engineGain = null;
let skidSrc = null;
let skidGain = null;
let muted = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
  } catch {
    ctx = null;
    return;
  }
  // Engine: a sawtooth plus a detuned square an octave up, through a lowpass.
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc2 = ctx.createOscillator();
  engineOsc2.type = 'square';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(filter);
  engineOsc2.connect(filter);
  filter.connect(engineGain);
  engineGain.connect(ctx.destination);
  engineOsc.start();
  engineOsc2.start();

  // Skid: looped white noise through a bandpass, gain driven by drifting.
  const len = ctx.sampleRate * 1;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  skidSrc = ctx.createBufferSource();
  skidSrc.buffer = buf;
  skidSrc.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1100;
  bp.Q.value = 0.8;
  skidGain = ctx.createGain();
  skidGain.gain.value = 0;
  skidSrc.connect(bp);
  bp.connect(skidGain);
  skidGain.connect(ctx.destination);
  skidSrc.start();
}

function beep(freq, dur, type = 'sine', vol = 0.22, when = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export function beepCount(final = false) {
  beep(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.16);
}

export function beepBoost() {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(300, t0);
  o.frequency.exponentialRampToValueAtTime(1400, t0 + 0.35);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.05);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.4);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + 0.45);
}

export function beepFinish() {
  beep(523, 0.16, 'triangle', 0.22, 0);
  beep(659, 0.16, 'triangle', 0.22, 0.16);
  beep(784, 0.16, 'triangle', 0.22, 0.32);
  beep(1047, 0.4, 'triangle', 0.24, 0.48);
}

/** Called every frame: engine pitch from speed, skid gain from drifting. */
export function updateAudio(speed, drifting, racing) {
  if (!ctx || muted) return;
  const norm = Math.min(1, Math.abs(speed) / 700);
  const f = 55 + norm * 165;
  engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
  engineOsc2.frequency.setTargetAtTime(f * 2.02, ctx.currentTime, 0.05);
  engineGain.gain.setTargetAtTime(racing ? 0.045 + norm * 0.05 : 0, ctx.currentTime, 0.08);
  skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0, ctx.currentTime, 0.05);
}

export function toggleMute() {
  muted = !muted;
  if (ctx) {
    if (engineGain) engineGain.gain.value = 0;
    if (skidGain) skidGain.gain.value = 0;
  }
  return muted;
}
