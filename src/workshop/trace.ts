import { N, HZ } from './model';
import { dist, measures, type XY } from './solver';
// Periodic, fourth-order estimates for a clean recording with no mechanism graph.
// Do not consume velocities that may accompany the coordinates.
export function measureTrace(trace: (XY & { t: number })[], finite = false) {
  if (
    !Array.isArray(trace) ||
    trace.length !== N + 1 ||
    trace.some(
      (p, i) =>
        !p ||
        ![p.x, p.y, p.t].every(Number.isFinite) ||
        Math.max(Math.abs(p.x), Math.abs(p.y)) > 1e6 ||
        Math.abs(p.t - i / HZ) > 1e-8,
    ) ||
    (!finite && dist(trace[0], trace[N]) > 1e-6)
  )
    throw Error(finite ? '需要 16 秒有效记录，含 3841 帧。' : '需要闭合的 16 秒坐标序列，含 3841 帧。');
  return trace.map(({ x, y, t }, i) => {
    const derive = (key: 'x' | 'y') => {
      if (finite && (i < 2 || i > N - 2)) {
        const sign = i < 2 ? 1 : -1;
        const sample = (k: number) => trace[i + sign * k][key] - trace[i][key];
        const u = sample(1),
          v = sample(2),
          w = sample(3),
          z = sample(4);
        return [
          (sign * (48 * u - 36 * v + 16 * w - 3 * z) * HZ) / 12,
          ((-104 * u + 114 * v - 56 * w + 11 * z) * HZ * HZ) / 12,
        ];
      }
      const delta = (j: number) =>
        trace[finite ? i + j : (N + j + i) % N][key] - trace[finite ? i : i % N][key];
      const a = delta(-2),
        b = delta(-1),
        c = delta(1),
        d = delta(2);
      return [((a - 8 * b + 8 * c - d) * HZ) / 12, ((-a + 16 * b + 16 * c - d) * HZ * HZ) / 12];
    };
    const [vx, ax] = derive('x'),
      [vy, ay] = derive('y');
    return { t, vx, vy, ax, ay, ...measures({ x, y, vx, vy, ax, ay }) };
  });
}
