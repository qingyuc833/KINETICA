import { type Analysis, type Articulation } from '../analysis';
import { type Track, dist, measures } from './solver';
import { HZ, N, type Scene } from './model';
import type { Reading, Played, Ensemble } from './ensemble';

// The endpoints are two distinct physical states. Never extend the data periodically.
export function openTrace(tr: Track): Analysis {
  const p = tr.raw,
    n = p.length;
  let xmin = Infinity,
    xmax = -Infinity,
    ymin = Infinity,
    ymax = -Infinity,
    cx = 0,
    cy = 0;
  for (const q of p) {
    xmin = Math.min(xmin, q.x);
    xmax = Math.max(xmax, q.x);
    ymin = Math.min(ymin, q.y);
    ymax = Math.max(ymax, q.y);
    cx += q.x / n;
    cy += q.y / n;
  }
  const speed = p.map((q) => Math.hypot(q.vx, q.vy)),
    peak = Math.max(...speed),
    floor = Math.min(...speed);
  const frames = p.map((q, i) => ({
    t: q.t,
    x: q.x,
    y: q.y,
    speed: speed[i],
    bend: measures(q).bend ?? 0,
    v: speed[i] / peak,
    h: ymax - ymin > 1e-7 ? (q.y - ymin) / (ymax - ymin) : 0.5,
  }));
  const radius = Math.max(...p.map((q) => dist(q, { x: cx, y: cy })));
  const candidates: Articulation[] = [];
  const push = (i: number, turn: number, weight: number) => {
    const { x, y, t } = p[i];
    candidates.push({ x, y, t, i, turn, weight, angle: Math.atan2(y - cy, x - cx), span: 0 });
  };
  // Transient reversals, with local excitation derived from the actual two
  // adjacent arcs of travel. Reject the quiet tail of a damped oscillator.
  for (let i = 1; i < N - 1; i++) {
    if (speed[i] > speed[i + 1] || speed[i] >= speed[i - 1]) continue;
    const a = p[Math.max(0, i - 18)],
      b = p[Math.min(N, i + 18)];
    const turn = Math.atan2(a.vx * b.vy - a.vy * b.vx, a.vx * b.vx + a.vy * b.vy) / Math.PI;
    const before = Math.max(0, i - 36),
      after = Math.min(N, i + 36);
    const drive = Math.max(...speed.slice(before, after + 1)) / peak;
    const drop = Math.max(0, drive - speed[i] / peak);
    const weight = 0.52 * Math.abs(turn) * Math.sqrt(drive) + 0.48 * Math.sqrt(drop);
    if (drive > 0.028 && weight > 0.12) push(i, turn, weight);
  }
  const events: Articulation[] = [];
  for (const e of candidates.sort((a, b) => b.weight - a.weight || a.i - b.i)) {
    if (events.every((f) => Math.abs(f.i - e.i) >= 58)) events.push(e);
    if (events.length === 46) break;
  }
  const fallback = !events.length;
  if (fallback) {
    // For monotone decays and slow drift, use observed distances along the trace.
    const distance = [0];
    for (let i = 1; i <= N; i++) distance.push(distance[i - 1] + dist(p[i], p[i - 1]));
    for (let j = 0; j < 6; j++) {
      const i = distance.findIndex((d) => d >= (distance[N] * j) / 6);
      if (i >= N - 1 || i < 0 || events.some((e) => i - e.i < 45)) continue;
      const { x, y, t } = p[i];
      events.push({
        x,
        y,
        t,
        i,
        turn: 0,
        weight: 0.25 * frames[i].v,
        span: 0,
        angle: Math.atan2(y - cy, x - cx),
      });
    }
  }
  events.sort((a, b) => a.i - b.i);
  events.forEach((e, j) => (e.span = ((events[j + 1]?.i ?? N) - e.i) / HZ));
  return {
    hz: HZ,
    duration: 16,
    events,
    frames,
    fallback,
    stats: {
      xmin,
      xmax,
      ymin,
      ymax,
      cx,
      cy,
      peak,
      floor,
      mean: 0,
      length: 0,
      radius,
      closure: dist(p[0], p[N]),
    },
  };
}
export function transientVoices(
  scene: Scene,
  readings: Reading[],
  pairs: { a: string; b: string; meetings: number[]; far: number; near: number }[],
): Ensemble {
  const notes: Played[] = [];
  const enabled = scene.pens
    .map((p, i) => (!readings[i].stationary && p.level > 0 ? i : -1))
    .filter((i) => i >= 0);
  const first = enabled[0],
    { transpose, tone, meet } = scene.settings;
  const turns = readings[first]?.events ?? [];
  const turnMean =
    turns.reduce((w, e) => w + e.turn * e.weight, 0) /
    Math.max(
      1e-8,
      turns.reduce((w, e) => w + e.weight, 0),
    );
  const mode = turnMean < -0.2 ? 'minor' : turnMean > 0.2 ? 'major' : 'suspended';
  const scale =
    mode === 'major' ? [0, 2, 4, 7, 9] : mode === 'minor' ? [0, 3, 5, 7, 10] : [0, 2, 5, 7, 10];
  const pitch = (oct: number, step: number) =>
    Math.min(106, Math.max(26, oct + transpose + 12 * Math.floor(step / 5) + scale[step % 5]));
  enabled.forEach((i, part) => {
    const r = readings[i],
      p = scene.pens[i],
      { cx, radius } = r.stats;
    for (const [j, e] of r.events.entries()) {
      const f = r.frames[e.i],
        side = (e.x - cx) / Math.max(radius, 0.001);
      const pan = Math.max(-0.89, Math.min(0.89, 0.64 * side + 0.18 * ((part % 3) - 1)));
      const v = Math.min(1, Math.sqrt(e.weight) * 0.84 + 0.11);
      const step = Math.round(4 * f.h + 2.1 * (1 + side) + 0.85 * e.turn);
      const midi = pitch([57, 45, 62, 50, 69][part], Math.max(0, step));
      const voice = p.voice;
      const velocity = p.level * v * (part === 0 ? 0.93 : 0.72);
      const base = { voice, sourceIndex: e.i, pen: p.id, pan, t: e.t, velocity, midi };
      notes.push({
        ...base,
        role: 'call',
        duration: Math.min(1.6, 0.18 + 1.25 * e.span),
        eventIndex: r.fallback ? undefined : j,
      });
      if (!part && j % 5 === 0)
        notes.push({
          ...base,
          role: 'pedal',
          voice: 'reed',
          midi: pitch(33, Math.round(3 * f.h)),
          duration: Math.min(3.3, 1.25 + e.span * 2),
          velocity: velocity * 0.43,
          pan: pan * 0.35,
        });
      if (part < 2 && e.span > 0.44) {
        // Let the swing answer at its fastest frame, never in a different swing.
        const end = r.events[j + 1]?.i ?? N;
        let k = e.i + 1;
        for (let i = k; i < end; i++) if (r.frames[i].speed > r.frames[k].speed) k = i;
        if (k < end - 12 && k > e.i + 18)
          notes.push({
            ...base,
            role: 'answer',
            voice: part ? 'wood' : 'glass',
            midi: pitch(69, Math.round(5 * r.frames[k].h)),
            t: k / HZ,
            sourceIndex: k,
            duration: Math.min(0.86, e.span * 0.62),
            velocity: velocity * 0.52,
            pan: -pan,
          });
      }
    }
  });
  if (meet)
    for (const pair of pairs) {
      const j = scene.pens.findIndex((p) => p.id === pair.b);
      if (pair.a !== scene.pens[first]?.id || !enabled.includes(j) || pair.far - pair.near < 0.01)
        continue;
      for (const k of pair.meetings) {
        const a = readings[first].frames[k],
          b = readings[j].frames[k];
        notes.push({
          pen: pair.a,
          partner: pair.b,
          role: 'bloom',
          voice: 'glass',
          sourceIndex: k,
          t: k / HZ,
          velocity: 0.44 * Math.sqrt(scene.pens[first].level * scene.pens[j].level),
          duration: 0.48 + 0.5 * Math.abs(a.v - b.v),
          midi: pitch(74, Math.round(3 * (a.h + b.h))),
          pan: 0,
        });
      }
    }
  notes.sort((a, b) => a.t - b.t);
  for (const n of notes)
    for (const k of ['duration', 'pan', 'velocity'] as const) n[k] = Number(n[k].toFixed(10));
  return {
    version: 1,
    finite: true,
    duration: 16,
    method: 'phrase',
    tone,
    transpose,
    mode,
    turnMean: Number(turnMean.toFixed(10)),
    notes,
  };
}
