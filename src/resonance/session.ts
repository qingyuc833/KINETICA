import {
  preset,
  simulate,
  validateParams,
  type Rig,
  type Params,
  type Kick,
  type Frame,
} from './physics';
import { compose } from './sound';

export const HZ = 240,
  END = 3840;
export type Session = { version: 'kinetica/resonance/1'; params: Params; delta: number; kicks: Kick[] };
export const start = (rig: Rig): Session => ({
  version: 'kinetica/resonance/1',
  params: preset(rig),
  delta: 0.01,
  kicks: [],
});
export function check(s: Session): Session {
  if (
    !s ||
    Object.keys(s).length !== 4 ||
    s.version !== 'kinetica/resonance/1' ||
    !Array.isArray(s.kicks)
  )
    throw Error('实验工程格式有误，请选择完整的实验 JSON 文件。');
  if (!Number.isFinite(s.delta) || s.delta < 0.001 || s.delta > 5)
    throw Error('对照角度差应在 0.001° 至 5° 之间。');
  validateParams(s.params, s.kicks);
  validateParams(other(s), s.kicks);
  return s;
}
export function other(s: Session): Params {
  const p = s.params;
  return p.rig === 'twins' ? { ...p, k: 0 } : { ...p, a2: p.a2 + s.delta };
}
export function loadSession(text: string): Session {
  if (text.length > 32768) throw Error('实验工程不得超过 32 KiB。');
  return check(JSON.parse(text.replace(/^\uFEFF/, '')));
}
export function trial(s: Session) {
  check(s);
  const a = simulate(s.params, s.kicks),
    b = simulate(other(s), s.kicks);
  const notes = compose(s.params, a, s.kicks);
  const notesB = compose(other(s), b, s.kicks);
  const distance = a.map((f, i) => Math.hypot(f.x2 - b[i].x2, f.y2 - b[i].y2));
  return { s, a, b, notes, notesB, distance };
}
export type Trial = ReturnType<typeof trial>;
export function sampleCSV(r: Trial) {
  const cols = Object.keys(r.a[0]) as (keyof Frame)[];
  const out = [
    'time_s,' + ['A', 'B'].flatMap((ch) => cols.map((k) => ch + '_' + k)).join(',') + ',separation_m',
  ];
  for (let i = 0; i <= END; i++) {
    out.push(
      [i / HZ, ...cols.map((k) => r.a[i][k]), ...cols.map((k) => r.b[i][k]), r.distance[i]].join(','),
    );
  }
  return out.join('\r\n');
}
