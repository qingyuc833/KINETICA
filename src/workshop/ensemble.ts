import { type Analysis, type Articulation, KAnalysis } from '../analysis';
import { type Note, type Score, KMusic } from '../music';
import { openTrace, transientVoices } from './transient';
import { type Scene, N, HZ, TAU, hasDynamics } from './model';
import { type Track, measures, sample, dist } from './solver';

export type Reading = Analysis & {
  stationary: boolean;
  peakAccel: number;
  maxCurve: number;
  stops: number;
};
function read(tr: Track, finite: boolean): Reading {
  const points = tr.raw,
    stats = points.map(measures);
  const peak = Math.max(...stats.map((p) => p.speed)),
    stationary = peak < 1e-6;
  const peakAccel = Math.max(...stats.map((p) => p.acceleration)),
    maxCurve = Math.max(...stats.map((p) => Math.abs(p.curvature ?? 0)));
  const stops = stats.slice(0, -1).filter((p) => p.bend === null).length;
  if (stationary) {
    const { x, y } = points[0];
    return {
      stationary,
      peakAccel,
      maxCurve,
      stops,
      hz: HZ,
      duration: 16,
      events: [],
      fallback: true,
      frames: points.map((p) => ({ ...p, speed: 0, bend: 0, v: 0, h: 0.5 })),
      stats: {
        peak: 0,
        floor: 0,
        mean: 0,
        length: 0,
        cx: x,
        cy: y,
        radius: 0,
        xmin: x,
        xmax: x,
        ymin: y,
        ymax: y,
        closure: dist(points[0], points[N]),
      },
    };
  }
  // Retain the P0 event detector's observation window. Use exact derivatives
  // of the constrained motion for scientific readings and musical dynamics.
  const a = finite ? openTrace(tr) : KAnalysis.analyze({ duration: 16, hz: HZ, points });
  a.stats.peak = peak;
  a.stats.floor = Math.min(...stats.map((p) => p.speed));
  let length = 0;
  for (let i = 1; i < tr.path.length; i++) length += dist(tr.path[i - 1], tr.path[i]);
  a.stats.length = length;
  a.stats.mean = length / 16;
  a.frames.forEach((f, i) => {
    f.speed = stats[i].speed;
    f.v = f.speed / peak;
    f.bend = stats[i].bend ?? 0;
  });
  return { ...a, stationary, peakAccel, maxCurve, stops };
}
export function relate(a: Track, b: Track, finite = false) {
  const n = finite ? N + 1 : N;
  const d = a.raw.slice(0, n).map((q, i) => dist(q, b.raw[i]));
  const near = Math.min(...d),
    far = Math.max(...d),
    index = d.indexOf(near);
  const speed = (t: Track) => {
    const v = t.raw.slice(0, n).map((p) => Math.hypot(p.vx, p.vy)),
      m = v.reduce((x, y) => x + y, 0) / n;
    // Pearson's r is undefined for a uniform-speed circle. A variance computed
    // after summation alone can be nonzero solely because of mean roundoff.
    if (Math.max(...v) - Math.min(...v) <= 1e-10 * Math.max(1, Math.abs(m))) return v.map(() => 0);
    return v.map((x) => x - m);
  };
  const x = speed(a),
    y = speed(b);
  const dot = (x: number[], y: number[]) => x.reduce((v, k, i) => v + k * y[i], 0);
  const scale = Math.sqrt(dot(x, x) * dot(y, y));
  const sync = scale > 1e-7 ? Math.min(1, Math.max(-1, dot(x, y) / scale)) : null;
  const meetings: number[] = [],
    candidates: number[] = [];
  if (far - near > 0.001)
    for (let i = 0; i < N; i++) {
      if (
        d[i] <= d[(i + 1) % n] &&
        ((finite && i === 0) || d[i] < d[(i + n - 1) % n]) &&
        d[i] < near + 0.32 * (far - near)
      )
        candidates.push(i);
    }
  for (const i of candidates.sort((a, b) => d[a] - d[b])) {
    if (
      meetings.every(
        (j) => (finite ? Math.abs(i - j) : Math.min(Math.abs(i - j), N - Math.abs(i - j))) > 90,
      )
    )
      meetings.push(i);
    if (meetings.length >= 24) break;
  }
  meetings.sort((a, b) => a - b);
  return { a: a.id, b: b.id, near, far, index, sync, meetings };
}
type Pair = ReturnType<typeof relate>;
export type Played = Note & { pen: string; partner?: string };
export type Ensemble = Omit<Score, 'notes'> & { notes: Played[] };
const pitch = (v: number, mode: Score['mode'], transpose: number) => {
  const tones =
    mode === 'major' ? [0, 2, 4, 7, 9] : mode === 'minor' ? [0, 3, 5, 7, 10] : [0, 2, 5, 7, 10];
  let note = 62;
  for (let i = -3; i <= 3; i++)
    for (const d of tones) {
      const k = 62 + 12 * i + d;
      if (Math.abs(k - v) < Math.abs(note - v)) note = k;
    }
  return Math.max(22, Math.min(108, note + transpose));
};
function voices(scene: Scene, readings: Reading[], pairs: Pair[]): Ensemble {
  const { transpose, tone, meet } = scene.settings;
  const notes: Played[] = [];
  const enabled = scene.pens
    .map((p, i) => (p.level > 0 && !readings[i].stationary ? i : -1))
    .filter((i) => i >= 0);
  const first = enabled[0];
  const mode = enabled.length ? KMusic.score(readings[first]).mode : 'suspended';
  enabled.forEach((i, j) => {
    const p = scene.pens[i],
      r = readings[i];
    // A uniform circle has no salient bend. Use measured quarter-turn crossings
    // instead of inventing turning events. Preserve provenance in the score.
    let basis: Analysis = r;
    if (r.fallback) {
      const events: Articulation[] = [];
      for (let k = 0; k < N; k++) {
        const f = r.frames[k],
          g = r.frames[(k + N - 1) % N],
          { cx, cy } = r.stats;
        const slice = (x: number, y: number) => Math.floor((Math.atan2(y - cy, x - cx) * 4) / TAU);
        if (
          slice(f.x, f.y) !== slice(g.x, g.y) &&
          events.length < 40 &&
          events.every((e) => Math.min(k - e.i, N + e.i - k) > 66)
        )
          events.push({
            i: k,
            t: k / HZ,
            x: f.x,
            y: f.y,
            weight: 0.28,
            angle: Math.atan2(f.y - cy, f.x - cx),
            turn: 0,
            span: 0,
          });
      }
      events.forEach((e, m) => (e.span = ((events[m + 1]?.i ?? events[0].i + N) - e.i) / HZ));
      if (events.length) basis = { ...r, events };
    }
    const score = KMusic.score(basis);
    for (const n of score.notes) {
      if (n.role !== 'call' && n.role !== 'answer' && !(j === 0 && n.role === 'pedal')) continue;
      if (j && n.role === 'answer' && (j > 1 || n.sourceIndex % 3 === 0)) continue;
      const bass = n.role === 'pedal',
        response = n.role === 'answer';
      const voice = bass ? 'reed' : response && j === 0 && enabled.length === 1 ? 'wood' : p.voice;
      const shift = bass ? 0 : [0, -12, 7, -5, 12][j];
      const midi = pitch(n.midi + shift + (response && j ? 12 : 0), mode, transpose);
      notes.push({
        ...n,
        voice,
        midi,
        pen: p.id,
        pan: Math.min(
          0.89,
          Math.max(
            -0.89,
            n.pan * 0.7 + (enabled.length > 1 ? (j / (enabled.length - 1) - 0.5) * 0.74 : 0),
          ),
        ),
        duration: Math.min(n.duration, voice === 'reed' ? 4.8 : 1.7),
        velocity: n.velocity * p.level * (j ? 0.8 : 1),
        eventIndex: r.fallback ? undefined : n.eventIndex,
      });
    }
  });
  if (meet)
    for (const pair of pairs) {
      const i = scene.pens.findIndex((p) => p.id === pair.a),
        j = scene.pens.findIndex((p) => p.id === pair.b);
      if (i !== first || !enabled.includes(j) || pair.far - pair.near < 0.01) continue;
      for (const k of pair.meetings) {
        const a = readings[i].frames[k],
          b = readings[j].frames[k];
        notes.push({
          pen: pair.a,
          partner: pair.b,
          role: 'bloom',
          voice: 'glass',
          sourceIndex: k,
          t: k / HZ,
          velocity: 0.48 * Math.sqrt(scene.pens[i].level * scene.pens[j].level),
          duration: 0.4 + 0.55 * Math.abs(a.v - b.v),
          midi: pitch(74 + 5 * (a.h + b.h), mode, transpose),
          pan: 0,
        });
      }
    }
  if (notes.length > 512) throw Error('音符超过 512 个，请减少画笔或降低转速。');
  // Stable score resolution across JS math libraries. Do not round event times.
  for (const n of notes) {
    n.pan = Number(n.pan.toFixed(11));
    n.velocity = Number(n.velocity.toFixed(11));
    n.duration = Number(n.duration.toFixed(11));
  }
  notes.sort((a, b) => a.t - b.t);
  return {
    version: 1,
    duration: 16,
    method: 'phrase',
    tone,
    transpose,
    mode,
    turnMean: enabled.length ? KMusic.score(readings[first]).turnMean : 0,
    notes,
  };
}
export function run(scene: Scene) {
  const sampled = sample(scene);
  const finite = hasDynamics(scene);
  const readings = sampled.tracks.map((tr) => read(tr, finite));
  const pairs = sampled.tracks.flatMap((a, i) =>
    sampled.tracks.slice(i + 1).map((b) => relate(a, b, finite)),
  );
  const score = finite ? transientVoices(scene, readings, pairs) : voices(scene, readings, pairs);
  return { scene, ...sampled, readings, pairs, score };
}
export type Study = ReturnType<typeof run>;
export function reports(r: Study) {
  return {
    clock: r.scene.clock,
    ...(r.score.finite ? { boundary: 'finite' } : {}),
    diagnostics: r.diagnostics,
    pairs: r.pairs,
    pens: r.readings.map((a, i) => ({
      id: r.tracks[i].id,
      stats: a.stats,
      peakAccel: a.peakAccel,
      maxCurve: a.maxCurve,
      stops: a.stops,
      stationary: a.stationary,
      events: a.fallback ? [] : a.events,
      frames: r.tracks[i].raw.map((p) => ({ t: p.t, ...measures(p) })),
    })),
  };
}
export function raw(r: Study) {
  return {
    clock: r.scene.clock,
    ...(r.score.finite ? { boundary: 'finite' } : {}),
    tracks: r.tracks.map((t) => ({ id: t.id, raw: t.raw, refined: t.path })),
  };
}
