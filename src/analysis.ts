// A periodic trace in millimetres and seconds. No mechanism-specific parameters.
export type TimedPoint = { x: number; y: number; t: number };
export type AnalysisInput = {
  duration: number;
  hz: number;
  points: readonly TimedPoint[];
};
export type Frame = TimedPoint & {
  speed: number; // mm/s, central difference
  bend: number; // rad/s, signed turn between adjacent chords per time step
  v: number; // speed divided by peak speed
  h: number; // height scaled from the vertical extent
};
export type Articulation = TimedPoint & {
  i: number;
  turn: number; // signed 150 ms turn in units of pi
  weight: number;
  angle: number; // radians about the time-averaged centre
  span: number; // seconds to the next event, including wrap-around
};
export type AnalysisStats = {
  cx: number;
  cy: number;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  peak: number;
  floor: number;
  mean: number;
  length: number;
  radius: number;
  closure: number;
};
export type Analysis = {
  duration: number;
  hz: number;
  frames: Frame[];
  events: Articulation[];
  fallback: boolean;
  stats: AnalysisStats;
};

function analyze({ duration, hz, points }: AnalysisInput): Analysis {
  const n = duration * hz;
  if (hz !== 240 || duration !== 16 || !Array.isArray(points) || points.length !== n + 1)
    throw Error('需要 16 秒、240 Hz 的闭合记录，含末点。');
  let xmin = Infinity,
    xmax = -Infinity,
    ymin = Infinity,
    ymax = -Infinity,
    cx = 0,
    cy = 0;
  for (let i = 0; i <= n; i++) {
    const { x, y, t } = points[i]!;
    if (
      ![x, y, t].every(Number.isFinite) ||
      Math.abs(t - i / hz) > 1e-8 ||
      Math.max(Math.abs(x), Math.abs(y)) > 1e6
    )
      throw Error('轨迹数值或时间基准异常。');
    if (i === n) break;
    xmin = Math.min(xmin, x);
    xmax = Math.max(xmax, x);
    ymin = Math.min(ymin, y);
    ymax = Math.max(ymax, y);
    cx += x / n;
    cy += y / n;
  }
  const dist = (a: TimedPoint, b: TimedPoint) => Math.hypot(a.x - b.x, a.y - b.y);
  const closure = dist(points[0]!, points[n]!);
  if (closure > 1e-6) throw Error('轨迹首尾不闭合。');
  const get = (i: number): TimedPoint => points[(i + n) % n]!;
  // Signed turning angle of a chord pair. At a stopped reversal the side is ambiguous.
  function angle(i: number, k: number): number {
    const a = get(i - k),
      b = get(i),
      c = get(i + k);
    const x = b.x - a.x,
      y = b.y - a.y,
      X = c.x - b.x,
      Y = c.y - b.y;
    const s = Math.hypot(x, y) * Math.hypot(X, Y);
    if (s < 1e-18) return 0;
    const det = x * Y - y * X,
      dot = x * X + y * Y;
    return Math.abs(det) < 1e-8 * s && dot < 0 ? Math.PI : Math.atan2(det, dot);
  }
  let peak = 0,
    floor = Infinity,
    length = 0,
    radius = 0;
  const frames: Frame[] = [];
  for (let i = 0; i < n; i++) {
    const { x, y, t } = get(i),
      speed = (dist(get(i + 1), get(i - 1)) * hz) / 2;
    const bend = angle(i, 1) * hz;
    length += dist(get(i), get(i + 1));
    peak = Math.max(peak, speed);
    floor = Math.min(floor, speed);
    radius = Math.max(radius, Math.hypot(x - cx, y - cy));
    frames.push({ x, y, t, speed, bend, v: 0, h: 0 });
  }
  if (peak < 1e-6) throw Error('静止轨迹无法产生乐句。');
  const candidates: Articulation[] = [];
  for (let i = 0; i < n; i++) {
    const f = frames[i]!;
    f.v = f.speed / peak;
    f.h = ymax - ymin > 1e-9 ? (f.y - ymin) / (ymax - ymin) : 0.5;
    // Integrate over a 150 ms neighborhood. Use both cues so a slow bend
    // and a quick, tight reversal can each become an articulation.
    const turn = angle(i, 18) / Math.PI;
    const slow = 1 - f.v;
    candidates.push({
      i,
      t: f.t,
      x: f.x,
      y: f.y,
      turn,
      weight: 0.54 * slow + 0.46 * Math.abs(turn),
      angle: Math.atan2(f.y - cy, f.x - cx),
      span: 0,
    });
  }
  frames.push({ ...frames[0]!, t: duration });
  const strength = (i: number) => candidates[(i + n) % n]!.weight;
  const sorted = candidates
    .filter(
      (e) =>
        e.weight >= strength(e.i - 1) &&
        e.weight > strength(e.i + 1) &&
        e.weight > 0.075 &&
        [38, 152, 608, 1536].some(
          (k) => e.weight - Math.min(strength(e.i - k), strength(e.i + k)) > 0.004,
        ),
    )
    .sort((a, b) => b.weight - a.weight || a.i - b.i);
  const events: Articulation[] = [];
  for (const e of sorted) {
    if (events.every((b) => Math.min(Math.abs(b.i - e.i), n - Math.abs(b.i - e.i)) >= 62))
      events.push(e);
    if (events.length >= 48) break;
  }
  const fallback = !events.length;
  if (fallback) events.push(candidates[0]!); // explicit clock anchor, no claimed accent
  events.sort((a, b) => a.i - b.i);
  events.forEach((e, j) => (e.span = ((events[j + 1]?.i ?? events[0]!.i + n) - e.i) / hz));
  return {
    duration,
    hz,
    frames,
    events,
    fallback,
    stats: {
      cx,
      cy,
      xmin,
      xmax,
      ymin,
      ymax,
      peak,
      floor,
      mean: length / duration,
      length,
      radius,
      closure,
    },
  };
}

export const KAnalysis = Object.freeze({ analyze });
