import type { PCM } from '../music';
import type { Frame, Kick, Params } from './physics';

type Bob = 1 | 2;
type Gesture = 'release' | 'pass' | 'turn' | 'kick' | 'bass';
export type Note = {
  time: number;
  bob: Bob;
  level: number;
  midi: number;
  kind?: Gesture;
  pan?: number;
};

const hz = 240,
  seconds = 16;
const tau = 2 * Math.PI;
const sides = [1, 2] as const;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

// An online score: neither the motifs nor the mix depend on the future.
// Frame i is sampled *after* any impulses at i. The endpoint has no audio sample.
export function compose(p: Params, frames: Frame[], kicks: Kick[] = []): Note[] {
  const twins = p.rig === 'twins';
  const scale = twins ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10];
  const pitch = (degree: number) => 38 + Math.floor(degree / 5) * 12 + scale[degree % 5];
  const events = new Map<number, { jx: number; jy: number }>();
  for (const { frame, bob, jx, jy } of kicks) {
    const k = frame * 2 + bob,
      old = events.get(k);
    events.set(k, { jx: jx + (old?.jx ?? 0), jy: jy + (old?.jy ?? 0) });
  }
  const notes: Note[] = [];
  const last = [0, -100, -100],
    previous = [-1, -1, -1];
  let bassFrame = -1000,
    bassDegree = 0,
    owner = 0,
    lead = 0;
  const fall1 = p.l1 / Math.max(1, p.g),
    fall2 = p.l2 / Math.max(1, p.g);
  for (let i = 0; i < Math.min(hz * seconds, frames.length); i++) {
    const f = frames[i],
      before = frames[i - 1] ?? f;
    // The local angular swing of each rod sets prominence, even when the
    // second hinge itself is moving. This is not a measurement of total energy.
    const s1 = Math.sqrt(2 - 2 * Math.cos(f.q1) + fall1 * f.w1 ** 2);
    const s2 = Math.sqrt(2 - 2 * Math.cos(f.q2) + fall2 * f.w2 ** 2);
    if (!lead || s1 > 1.15 * s2 || s2 > 1.15 * s1) lead = s1 >= s2 ? 1 : 2;
    for (const bob of sides) {
      const q = bob === 1 ? f.q1 : f.q2,
        w = bob === 1 ? f.w1 : f.w2;
      const q0 = bob === 1 ? before.q1 : before.q2,
        w0 = bob === 1 ? before.w1 : before.w2;
      const impulse = events.get(i * 2 + bob);
      const impact = impulse ? Math.hypot(impulse.jx, impulse.jy) : 0;
      let kind: Gesture;
      if (impact > 0) kind = 'kick';
      else if (i - last[bob] < 42) continue;
      else if (i === 1 && w0 === 0 && Math.abs(w) > 1e-7) kind = 'release';
      else if (w0 !== 0 && w0 * w <= 0) kind = 'turn';
      else if (Math.floor(q0 / tau) !== Math.floor(q / tau)) kind = 'pass';
      else continue;
      const activity = bob === 1 ? s1 : s2;
      const drive = 1 - Math.exp(-activity / (twins ? 0.47 : 1.45));
      if (drive < 0.035 && !impact) continue;
      const time = i / hz;
      const positive = (kind === 'pass' || kind === 'kick' ? w : Math.sin(q)) >= 0;
      // The backing voice changes with transfers of prominence. Hysteresis
      // above and a minimum note spacing suppress chatter near equality.
      if (bob === lead && drive > 0.23 && i - bassFrame >= (owner === lead ? 816 : 396)) {
        const root = !owner ? 0 : lead === 1 ? (positive ? 1 : 0) : positive ? 3 : 4;
        bassDegree = root;
        owner = lead;
        bassFrame = i;
        notes.push({ time, bob, kind: 'bass', midi: pitch(root), level: 0.42 * drive, pan: 0 });
      }
      const weight =
        kind === 'kick' ? 0.52 + 0.47 * Math.tanh(impact * 2) : drive * (kind === 'pass' ? 0.67 : 1);
      const accent = kind === 'kick' ? 3 : kind === 'pass' ? -1 : 1;
      const center = bob === 1 ? 8 : 11;
      let degree =
        center +
        (positive ? 1 : -1) +
        accent +
        Math.round(3 * drive) -
        2 +
        [0, 1, 0, -2, -1][bassDegree];
      if (previous[bob] === degree) degree += positive ? 1 : -1;
      degree = clamp(degree, center - 4, center + 5);
      previous[bob] = degree;
      last[bob] = i;
      const pan = (bob === 1 ? -0.57 : 0.57) + 0.17 * Math.sin(q);
      notes.push({ time, bob, kind, midi: pitch(degree), level: weight, pan });
    }
  }
  return notes;
}

// [frequency ratio, initial amplitude, e-fold decay in seconds, detune in Hz]
type Mode = [number, number, number, number?];
const wood: Mode[] = [
  [1, 1, 0.31],
  [2.001, 0.46, 0.18],
  [3.012, 0.23, 0.108],
  [4.038, 0.16, 0.082],
  [5.51, 0.13, 0.024],
  [8.17, 0.11, 0.014],
];
const crystal: Mode[] = [
  [1, 0.78, 0.46],
  [1, 0.25, 0.36, 1.26],
  [2.004, 0.29, 0.205],
  [3.019, 0.15, 0.155],
  [4.014, 0.1, 0.09],
  [5.32, 0.055, 0.04],
];
const bowed: Mode[] = [
  [1, 0.93, 1.1],
  [1, 0.32, 0.92, -0.37],
  [2, 0.64, 0.71],
  [2, 0.25, 0.68, 0.75],
  [3.003, 0.33, 0.5],
  [4, 0.15, 0.45],
];

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

// Four damped delay lines, mixed by an orthogonal Hadamard transform.
// Empty memory at sample 0, short terminal fade, no loop or peak scan.
function room(left: Float32Array, right: Float32Array, rate: number) {
  const delay = (n: number) => new Float32Array(n * (rate / 24000));
  const a = delay(1061),
    b = delay(1289),
    c = delay(1423),
    d = delay(1613);
  let ia = 0,
    ib = 0,
    ic = 0,
    id = 0;
  let u = 0,
    v = 0,
    w = 0,
    z = 0;
  const fade = rate * 0.11;
  const lp = rate === 24000 ? 0.59 : 0.36;
  for (let i = 0; i < left.length; i++) {
    const x = left[i],
      y = right[i];
    u += lp * (a[ia] - u);
    v += lp * (b[ib] - v);
    w += lp * (c[ic] - w);
    z += lp * (d[id] - z);
    a[ia] = x + 0.35 * (u + v + w + z);
    b[ib] = y + 0.35 * (u - v + w - z);
    c[ic] = x + 0.35 * (u + v - w - z);
    d[id] = -y + 0.35 * (u - v - w + z);
    if (++ia >= a.length) ia = 0;
    if (++ib >= b.length) ib = 0;
    if (++ic >= c.length) ic = 0;
    if (++id >= d.length) id = 0;
    const l = x + 0.105 * (u + v - z),
      r = y + 0.105 * (v + w - u);
    const remaining = left.length - 1 - i;
    const gain = remaining < fade ? 0.89 * smooth(remaining / fade) : 0.89;
    left[i] = (gain * l) / Math.sqrt(1 + l * l);
    right[i] = (gain * r) / Math.sqrt(1 + r * r);
  }
}

export function render(notes: Note[], rate = 24000): PCM {
  if ((rate !== 24000 && rate !== 48000) || notes.length > 384)
    throw Error('不支持的采样率或过多音符。');
  const n = rate * seconds;
  const left = new Float32Array(n),
    right = new Float32Array(n);
  const mono = new Float32Array(rate * 3);
  for (const note of notes) {
    const { time, midi, level, bob, kind, pan = bob === 1 ? -0.57 : 0.57 } = note;
    if (!(
      time >= 0 &&
      time < seconds &&
      midi >= 24 &&
      midi <= 108 &&
      level >= 0 &&
      level <= 1 &&
      pan >= -1 &&
      pan <= 1 &&
      (bob === 1 || bob === 2)
    ))
      throw Error('音符参数越界。');
    const offset = Math.round(time * rate);
    const bass = kind === 'bass',
      bell = bob === 2;
    const modes = bass ? bowed : bell ? crystal : wood;
    const hz0 = 440 * 2 ** ((midi - 69) / 12);
    const life = kind === 'pass' ? 0.62 : kind === 'kick' ? 0.89 : 1;
    const attack = rate * (bass ? 0.2 : kind === 'kick' ? 0.0015 : bell ? 0.004 : 0.002);
    const end = Math.round(rate * life * (bass ? 3 : bell ? 1.85 : 1.28));
    const count = Math.min(end, n - offset);
    const tail = rate * (bass ? 0.65 : 0.098);
    mono.fill(0, 0, count);
    for (const [ratio, amp, decay, detune = 0] of modes) {
      const frequency = hz0 * ratio + detune;
      if (frequency > rate * 0.45) continue;
      const angle = (frequency * tau) / rate;
      const damp = Math.exp(-1 / (rate * life * decay));
      const cs = damp * Math.cos(angle),
        sn = damp * Math.sin(angle);
      let re = amp * (ratio > 2 ? 0.37 + 0.75 * level : 1),
        im = 0;
      const stop = Math.min(count, Math.ceil(9 * rate * life * decay));
      for (let j = 0; j < stop; j++) {
        mono[j] += im;
        const r = re * cs - im * sn;
        im = re * sn + im * cs;
        re = r;
      }
    }
    const volume = level * (bass ? 0.34 : bell ? 0.39 : 0.41);
    const l = volume * Math.sqrt((1 - pan) / 2),
      r = volume * Math.sqrt((1 + pan) / 2);
    for (let j = 0; j < count; j++) {
      const gain = j < attack ? smooth(j / attack) : end - j < tail ? smooth((end - j) / tail) : 1;
      const sample = mono[j] * gain;
      left[offset + j] += sample * l;
      right[offset + j] += sample * r;
    }
  }
  room(left, right, rate);
  return { left, right, rate };
}
