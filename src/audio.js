// @ts-check
// Every sound is synthesised with Web Audio. Nothing is created before the first click or key.

/** @type {AudioContext | null} */
let ctx = null;
/** @type {GainNode | null} */
let master = null;
let muted = false;

export function setMuted(value) {
  muted = value;
  if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.02);
}
export const isMuted = () => muted;
/** True once a click has created the audio context. */
export const isUnlocked = () => ctx !== null;

/** Call from a user gesture. */
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
}

/**
 * @param {number} freq @param {number} at seconds from now @param {number} dur
 * @param {OscillatorType} type @param {number} vol @param {number} [slideTo]
 */
function tone(freq, at, dur, type, vol, slideTo) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** @param {number} dur @param {number} freq @param {number} vol */
function noise(dur, freq, vol) {
  if (!ctx || !master || muted) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start();
}

export const sfx = {
  step: () => tone(220, 0, 0.06, "triangle", 0.12),
  scrub: () => { noise(0.12, 2400, 0.35); tone(520, 0, 0.05, "sine", 0.06); },
  slide: (/** @type {number} */ tiles) => { noise(Math.min(0.5, 0.06 * tiles + 0.08), 900, 0.25); tone(330, 0, 0.05 * tiles + 0.08, "sine", 0.05, 500); },
  bump: () => tone(110, 0, 0.09, "square", 0.08, 70),
  coin: () => { tone(988, 0, 0.08, "square", 0.08); tone(1319, 0.07, 0.16, "square", 0.08); },
  doorOpen: () => { tone(392, 0, 0.12, "triangle", 0.15); tone(587, 0.1, 0.2, "triangle", 0.15); },
  clear: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, "triangle", 0.16)),
  fail: () => { tone(330, 0, 0.25, "sawtooth", 0.08, 160); tone(196, 0.2, 0.35, "sawtooth", 0.08, 98); },
  win: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.25, "triangle", 0.16)),
  click: () => tone(660, 0, 0.04, "sine", 0.06),
};
