/* KINETICA · Tidal Loom
 * Deterministic score and circular stereo synthesis shared by the browser and CLI.
 */
import type { Analysis } from './analysis';

export type MusicOptions = {
  method: 'phrase' | 'direct' | 'scale';
  tone: number;
  transpose: number;
};

export type Note = {
  t: number;
  duration: number;
  midi: number;
  velocity: number;
  pan: number;
  voice: 'glass' | 'wood' | 'reed';
  role: 'sample' | 'call' | 'pedal' | 'bloom' | 'pluck' | 'answer';
  sourceIndex: number;
  eventIndex?: number | undefined;
  phrase?: number | undefined;
};

export type Score = MusicOptions & {
  finite?: boolean;
  version: 1;
  duration: number;
  mode: 'continuous' | 'major' | 'minor' | 'suspended';
  turnMean: number;
  notes: Note[];
};

export type PCM = {
  left: Float32Array<ArrayBuffer>;
  right: Float32Array<ArrayBuffer>;
  rate: number;
};

const tau = 2 * Math.PI;
const clip = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const mod = (x: number, n: number) => ((x % n) + n) % n;
const palettes = {
  major: [0, 2, 4, 7, 9],
  suspended: [0, 2, 5, 7, 10],
  minor: [0, 3, 5, 7, 10],
};
const closest = (steps: readonly number[], target: number) =>
  steps.reduce((best, d) => (Math.abs(d - target) < Math.abs(best - target) ? d : best));

function score(analysis: Analysis, options: Partial<MusicOptions> = {}): Score {
  const { frames, events, duration, hz } = analysis;
  const { method = 'phrase', transpose = 0, tone = 0.5 } = options;
  if (
    !['direct', 'scale', 'phrase'].includes(method) ||
    !Number.isInteger(transpose) ||
    Math.abs(transpose) > 12 ||
    !Number.isFinite(tone) ||
    tone < 0 ||
    tone > 1
  )
    throw Error('音乐配置超出范围');
  if (
    !(duration >= 1 && duration <= 32 && hz > 0) ||
    frames.length !== Math.round(duration * hz) + 1 ||
    frames.length > 20000 ||
    events.length > 160
  )
    throw Error('音乐输入规模或时基异常');
  const notes: Note[] = [],
    n = frames.length - 1;
  let weight = 0,
    sum = 0,
    spans = 0;
  for (const e of events) {
    if (
      !Number.isInteger(e.i) ||
      e.i < 0 ||
      e.i >= n ||
      !(e.t >= 0 && e.t < duration) ||
      !(e.span > 0 && e.span <= duration) ||
      !(e.weight >= 0 && e.weight <= 1) ||
      !(Math.abs(e.turn) <= 1) ||
      !Number.isFinite(e.angle)
    )
      throw Error('无效的转折事件');
    weight += e.weight;
    sum += e.weight * e.turn;
    spans += e.span;
  }
  if (events.length && Math.abs(spans - duration) > 1e-5) throw Error('乐句时间不闭合');
  const turnMean = weight > 0 ? sum / weight : 0;
  const mode =
    method === 'direct'
      ? 'continuous'
      : method === 'scale'
        ? 'major'
        : turnMean < -0.18
          ? 'minor'
          : turnMean > 0.18
            ? 'major'
            : 'suspended';
  const offsets = mode === 'continuous' ? palettes.major : palettes[mode];
  const scale = (k: number) => 62 + 12 * Math.floor(k / 5) + offsets[mod(k, 5)];
  const put = (
    t: number,
    len: number,
    pitch: number,
    vel: number,
    pan: number,
    voice: Note['voice'],
    role: Note['role'],
    sourceIndex: number,
    eventIndex?: number,
    phrase?: number,
  ): void => {
    notes.push({
      t: t >= duration ? mod(t, duration) : t,
      duration: len,
      midi: pitch + transpose,
      velocity: clip(vel),
      pan: clip(pan, -1, 1),
      voice,
      role,
      sourceIndex,
      eventIndex,
      phrase,
    });
  };

  if (method !== 'phrase') {
    // Same instrument, dynamics, onset times and pitch range in both controls.
    for (let j = 0; j < 32; j++) {
      const i = Math.round((j * n) / 32),
        s = frames[i];
      const pitch = 62 + 24 * s.h;
      const quantized = closest(
        Array.from({ length: 11 }, (_, k) => scale(k)),
        pitch,
      );
      put(s.t, 0.49, method === 'direct' ? pitch : quantized, 0.43 + 0.4 * s.v, 0, 'glass', 'sample', i);
    }
  } else if (events.length) {
    // Use the measured polyline to place off-beat answers. Duplicate its cumulative
    // length so the last event can continue seamlessly into the first.
    const arc = new Float64Array(2 * n + 1);
    for (let i = 0; i < 2 * n; i++) {
      const a = frames[i % n],
        b = frames[(i % n) + 1];
      arc[i + 1] = arc[i] + Math.hypot(b.x - a.x, b.y - a.y);
    }
    const m = events.length,
      groups = Math.min(4, m);
    const opening: number[] = [];
    let last = 3;
    for (let j = 0; j < m; j++) {
      const e = events[j],
        s = frames[e.i],
        gap = e.span;
      const p = Math.floor((j * groups) / m),
        start = Math.ceil((p * m) / groups);
      const stop = Math.ceil(((p + 1) * m) / groups),
        local = j - start;
      const begin = j === start,
        close = j === stop - 1;
      const next = events[(j + 1) % m].i + (j === m - 1 ? n : 0);
      const distance = arc[next] - arc[e.i];
      const drift = Math.cos(e.angle);
      const direction = e.turn < 0 ? -1 : 1;
      const stillness = 1 - s.v;
      const gesture = Math.round(1 + 4 * s.h + 1.5 * e.turn + 1.2 * drift);
      // Mutate the opening motif: a reply in contrary motion, a higher return,
      // then narrowing intervals and a cadence. Smoothing bounds melodic leaps.
      const seed = p ? opening[local % opening.length] : gesture;
      const reply = [gesture, 6 - seed, seed + 1, seed - 1][p];
      const target = Math.round(gesture * 0.47 + reply * 0.53);
      let degree = clip(target, Math.max(0, last - 3), Math.min(8, last + 3));
      if (degree === last && j) degree = clip(last + direction, 0, 8);
      if (!j) degree = closest([0, 3, 5], target);
      if (j === m - 1 && m > 1) degree = closest([0, 3, 5], target - 1);
      if (!p) opening.push(degree);
      last = degree;
      const spread = 0.51 * drift;
      const putHere = (
        at: number,
        len: number,
        midi: number,
        vel: number,
        pan: number,
        instrument: Note['voice'],
        role: Note['role'],
        index: number,
      ) => put(at, len, midi, vel, pan, instrument, role, index, j, p);
      putHere(
        e.t,
        clip(0.21 + gap * 0.72, 0.23, 1.62),
        scale(degree),
        0.49 + 0.25 * e.weight + 0.1 * stillness + (begin ? 0.11 : 0),
        spread,
        'glass',
        'call',
        e.i,
      );

      // Choose a pedal from the direction and height of this phrase.
      if (begin) {
        const pedal = !p
          ? 38
          : p === groups - 1
            ? direction > 0
              ? 45
              : 38
            : direction > 0
              ? scale((s.h > 0.5 ? 4 : 1) - 10)
              : s.h > 0.5
                ? 43
                : scale(4 - 10);
        let length = 0;
        for (let k = start; k < stop; k++) length += events[k].span;
        putHere(
          e.t,
          clip(length * 0.88, 0.27, 5.6),
          pedal,
          0.61 + 0.19 * e.weight,
          0,
          'reed',
          'pedal',
          e.i,
        );
        putHere(
          e.t + 0.018,
          clip(length * 0.62, 0.25, 4),
          pedal + 12,
          0.26 + 0.18 * stillness,
          -0.16,
          'reed',
          'bloom',
          e.i,
        );
      }
      if (begin || e.weight > 0.6 || gap > 1.2) {
        putHere(
          e.t,
          Math.min(0.95, gap * 0.68),
          scale(degree - 5),
          0.32 + 0.32 * stillness,
          -spread * 0.65,
          'wood',
          'pluck',
          e.i,
        );
      }
      // Each reply is placed between an equal-time subdivision and the
      // corresponding equal-distance sample. Reversals give asymmetric swing.
      const lift = j === stop - 2 && gap > 0.85 && Math.abs(e.turn) > 0.3;
      const divisions = Math.max(1, Math.round(gap / (0.47 - 0.1 * Math.abs(e.turn)))) + (lift ? 1 : 0);
      let k = e.i;
      for (let q = 1; q < divisions; q++) {
        const f = q / divisions;
        // A symmetric arc can land exactly on a sample boundary. Do not let
        // libm rounding move the response one index forward on another engine.
        const targetArc = arc[e.i] + f * distance;
        while (k < next && arc[k] < targetArc - 1e-9) k++;
        const clock = f * (next - e.i);
        const offset = distance > 1e-9 ? 0.55 * clock + 0.45 * (k - e.i) : clock;
        const i = Math.round(e.i + offset) % n,
          a = frames[i];
        if (close && q === divisions - 1 && (divisions > 2 || stop - start >= 3)) continue;
        const answer = Math.round(0.55 * degree + 3.3 * a.h + direction * (q % 2 === 1 ? 1 : -1) - 0.8);
        const ring = q % 4 === 2 && (p !== 0 || gap > 1.75);
        // Displace a repeated answer two scale degrees from its own call.
        const answerDegree = ring && answer === degree ? degree + (degree > 5 ? -2 : 2) : answer;
        putHere(
          e.t + offset / hz,
          Math.min(0.83, (gap / divisions) * (ring ? 1.6 : 1.15)),
          scale(clip(answerDegree, 0, 8) - (ring ? 0 : 5)),
          (ring ? 0.2 : 0.28) + a.v * 0.29,
          -0.42 * drift + 0.18 * direction,
          ring ? 'glass' : 'wood',
          'answer',
          i,
        );
      }
    }
  }
  notes.sort((a, b) => a.t - b.t);
  return { version: 1, duration, method, tone, transpose, mode, turnMean, notes };
}

const table = Float32Array.from({ length: 8192 }, (_, i) => Math.sin((tau * i) / 8192));
// Each mode: harmonic ratio, level, amplitude decay time relative to note,
// brightness sensitivity, optional beat offset in Hz. Original synthetic timbres.
type PartialTone = [ratio: number, amplitude: number, decay: number, edge: number, detune?: number];
const modes: Record<Note['voice'], PartialTone[]> = {
  glass: [
    [1, 0.71, 0.68, 0],
    [1, 0.24, 0.56, 0, 1.55],
    [2.002, 0.27, 0.37, 0.7],
    [3.013, 0.22, 0.19, 0.95],
    [4.012, 0.11, 0.11, 1],
    [5.38, 0.15, 0.063, 1],
    [6.68, 0.074, 0.048, 1],
    [8.96, 0.062, 0.03, 1],
  ],
  wood: [
    [1, 0.87, 0.4, 0],
    [2, 0.49, 0.36, 0.45],
    [3.004, 0.33, 0.22, 0.84],
    [4.013, 0.22, 0.12, 1],
    [5.02, 0.093, 0.1, 1],
    [6.05, 0.13, 0.071, 1],
    [7.07, 0.095, 0.038, 1],
    [9.8, 0.088, 0.029, 1],
    [11.16, 0.061, 0.022, 1],
  ],
  reed: [
    [1, 0.69, 1.08, 0],
    [1, 0.27, 0.83, 0, 0.38],
    [2, 0.43, 0.75, 0.12],
    [2, 0.23, 0.89, 0.25, -0.83],
    [3, 0.29, 0.72, 0.25],
    [3, 0.14, 0.84, 0.38, 1.31],
    [4, 0.22, 0.63, 0.45],
    [5, 0.12, 0.44, 0.73],
    [6, 0.095, 0.62, 0.75],
    [7, 0.045, 0.44, 1],
    [8, 0.055, 0.35, 1],
  ],
};

// Mix several all-pass stages in series on a wet branch. Each stage starts
// warmed with the last 18 delay lengths of the same loop, suppressing clicks.
function room(
  dst: Float32Array,
  src: Float32Array,
  rate: number,
  ms: readonly number[],
  finite = false,
): void {
  const n = dst.length;
  const wet = src.slice();
  for (const delay of ms) {
    const size = Math.round((rate * delay) / 1000);
    const buf = new Float32Array(size);
    const g = 0.52;
    let k = 0;
    for (let i = finite ? 0 : -size * 18; i < n; i++) {
      const x = wet[i < 0 ? mod(i, n) : i],
        y = buf[k] - g * x;
      buf[k] = x + g * y;
      if (i >= 0) wet[i] = y;
      if (++k === size) k = 0;
    }
  }
  let y = finite ? 0 : wet[n - 1];
  for (let i = finite ? 0 : -64; i < n; i++) {
    y += 0.38 * (wet[i < 0 ? n + i : i] - y);
    if (i >= 0) dst[i] += 0.26 * y;
  }
}
function render(song: Score, rate = 32000): PCM {
  const { duration, tone, notes, finite = false } = song;
  if (
    !Number.isInteger(rate) ||
    rate < 8000 ||
    rate > 48000 ||
    !(duration >= 1 && duration <= 32) ||
    !(tone >= 0 && tone <= 1) ||
    notes.length > 512
  )
    throw Error('音频渲染超出范围');
  const size = Math.round(rate * duration);
  const left = new Float32Array(size),
    right = new Float32Array(size);
  const mono = new Float32Array(Math.ceil(7 * rate));
  for (const a of notes) {
    const { t, duration: d, midi, voice, pan, velocity } = a;
    if (
      !Object.hasOwn(modes, voice) ||
      !(midi >= 12 && midi <= 110) ||
      !(t >= 0 && t < duration) ||
      !(d > 0 && d <= 6) ||
      !(pan >= -1 && pan <= 1) ||
      !(velocity >= 0 && velocity <= 1)
    )
      throw Error('非法音符');
    const reed = voice === 'reed',
      glass = voice === 'glass';
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const attack = rate * (reed ? 0.215 : glass ? 0.0035 : 0.0016);
    const release = rate * (reed ? 0.95 : glass ? 0.63 : 0.23);
    const len = Math.floor(d * rate + release),
      offset = Math.round(t * rate);
    const volume = velocity * (reed ? 0.68 : glass ? 0.74 : 0.79);
    const gainL = volume * Math.sqrt(0.5 - 0.5 * pan);
    const gainR = volume * Math.sqrt(0.5 + 0.5 * pan);
    mono.fill(0, 0, len);
    for (const [multiple, level, life, edge, detune = 0] of modes[voice]) {
      const freq = multiple * f + detune;
      if (freq >= rate * 0.455) continue;
      const step = (8192 * freq) / rate;
      const decay = Math.exp(-1 / (rate * (d + 0.19) * life));
      let amp = level * (1 + (tone - 0.5) * 1.67 * edge) * (1 + (velocity - 0.65) * edge);
      let phase = (multiple * multiple * 847) % 8192;
      for (let i = 0; i < len && amp > 0.00001; i++) {
        mono[i] += amp * table[(phase | 0) & 8191];
        amp *= decay;
        phase += step;
      }
    }
    // Short, deterministic exciter, separate from the instrument's resonance.
    // Fixed inharmonic strike modes simulate the tine and the plucking nail.
    if (!reed) {
      const drop = Math.exp(-1 / (rate * (glass ? 0.008 : 0.005)));
      let amp = (glass ? 0.045 : 0.073) * (0.55 + tone);
      for (let i = 0; i < Math.min(len, 0.055 * rate); i++) {
        const u = (i * 8192) / rate;
        mono[i] +=
          amp *
          (table[((u * 1283) | 0) & 8191] +
            table[((u * 1822) | 0) & 8191] +
            table[((u * 2247) | 0) & 8191] +
            table[((u * 2641) | 0) & 8191] +
            table[((u * 3119) | 0) & 8191]);
        amp *= drop;
      }
    }
    for (let i = 0, k = offset % size; i < len; i++) {
      if (finite && i + offset >= size) break;
      const attackGain = i < attack ? i / attack : 1;
      const releaseGain = i > len - release ? (len - i) / release : 1;
      const y = mono[i] * attackGain * releaseGain * releaseGain;
      left[k] += y * gainL;
      right[k] += y * gainR;
      if (++k === size) k = 0;
    }
  }
  // Periodic pieces warm up the room. Finite pieces start with empty delays.
  const l = left.slice(),
    r = right.slice();
  room(left, r, rate, [13, 29, 41, 67, 97, 149], finite);
  room(right, l, rate, [17, 23, 47, 61, 101, 139], finite);
  for (const [ms, gain] of [
    [37, 0.09],
    [61, 0.07],
    [103, 0.087],
    [179, -0.063],
    [267, 0.066],
    [397, 0.055],
    [542, -0.045],
    [751, 0.032],
    [933, 0.023],
    [1223, -0.016],
  ]) {
    let j = mod(-Math.round((ms * rate) / 1000), size);
    let k = mod(-Math.round(((ms + 13) * rate) / 1000), size);
    let a = r[mod(j - 1, size)],
      b = l[mod(k - 1, size)];
    for (let i = 0; i < size; i++) {
      const j0 = Math.round((ms * rate) / 1000),
        k0 = Math.round(((ms + 13) * rate) / 1000);
      if (!finite || i >= j0) left[i] += gain * 0.5 * (r[j] + (finite && i === j0 ? 0 : a));
      if (!finite || i >= k0) right[i] += gain * 0.5 * (l[k] + (finite && i === k0 ? 0 : b));
      a = r[j];
      b = l[k];
      if (++j === size) j = 0;
      if (++k === size) k = 0;
    }
  }
  let energy = 0,
    peak = 0;
  for (let i = 0; i < size; i++) {
    if (finite && i > size - rate * 0.12) {
      const fade = Math.sin((Math.max(0, (size - 1 - i) / (0.12 * rate)) * Math.PI) / 2) ** 2;
      left[i] *= fade;
      right[i] *= fade;
    }
    energy += left[i] * left[i] + right[i] * right[i];
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const gain = Math.min(0.85 / peak, 0.135 / Math.sqrt(energy / (2 * size)), 6);
  for (let i = 0; i < size; i++) {
    left[i] *= gain;
    right[i] *= gain;
  }
  return { left, right, rate };
}

function wav({ left, right, rate }: PCM): Uint8Array<ArrayBuffer> {
  if (left.length !== right.length || left.length > 48000 * 32) throw Error('无效的 PCM 长度');
  const size = 4 * left.length,
    bytes = new Uint8Array(44 + size),
    view = new DataView(bytes.buffer);
  const tag = (i: number, s: string) => {
    for (const c of s) bytes[i++] = c.charCodeAt(0);
  };
  const u16 = (i: number, x: number) => view.setUint16(i, x, true);
  const u32 = (i: number, x: number) => view.setUint32(i, x, true);
  tag(0, 'RIFF');
  u32(4, size + 36);
  tag(8, 'WAVEfmt ');
  u32(16, 16);
  u16(20, 1);
  u16(22, 2);
  u32(24, rate);
  u32(28, rate * 4);
  u16(32, 4);
  u16(34, 16);
  tag(36, 'data');
  u32(40, size);
  for (let i = 0; i < left.length; i++) {
    view.setInt16(44 + 4 * i, Math.round(clip(left[i], -1, 1) * 32767), true);
    view.setInt16(46 + 4 * i, Math.round(clip(right[i], -1, 1) * 32767), true);
  }
  return bytes;
}

export const KMusic = Object.freeze({ score, render, wav });
