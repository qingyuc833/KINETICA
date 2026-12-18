import type { Trial } from './session';
import type { Frame } from './physics';

export const distanceLabel = (v: number) =>
  v >= 1 ? v.toFixed(3) + ' m' : (v * 1000).toFixed(v < 0.001 ? 4 : 2) + ' mm';
export const rightShare = (f: Frame) => (f.total > 0 ? f.e2 / f.total : 0);
export const percent = (v: number) => (v * 100).toFixed(1) + '%';

export function peak(r: Trial) {
  const twins = r.s.params.rig === 'twins';
  const value = (i: number) => (twins ? rightShare(r.a[i]) : r.distance[i]);
  let index = 0,
    low = value(0);
  for (let i = 1; i < r.a.length; i++) {
    const reading = value(i);
    if (reading > value(index)) index = i;
    low = Math.min(low, reading);
  }
  return { index, value: value(index), changed: value(index) > low + 1e-9 };
}
