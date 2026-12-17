import {
  type Item,
  type Part,
  type Scene,
  type Mount,
  type Action,
  HZ,
  N,
  TAU,
  RAD,
  deps,
  isDynamic,
  hasDynamics,
  validate,
  wheelRates,
} from './model';
import { DYNAMIC_HZ, initialPhase, dynamicStep, timeline } from './dynamics';
export type XY = { x: number; y: number };
export type V = XY & { vx: number; vy: number; ax: number; ay: number };
export type Step = {
  tip: V;
  base: V;
  other?: V;
  angle?: number;
  rate?: number;
  cut?: number;
  slide?: boolean;
  energy?: number;
};
export type State = Record<string, Step>;
export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
export const origin = (x: number, y: number): V => ({ x, y, vx: 0, vy: 0, ax: 0, ay: 0 });
export const armBase = (step: Step, arm: number) => (arm ? step.other! : step.base);
export function attach(state: State, m: Mount) {
  const s = state[m.on],
    b = armBase(s, m.arm),
    q = s.tip;
  const d = dist(b, q);
  if (d < 1e-9) throw Error('附着杆长度不足。');
  const k = m.along,
    h = m.offset / d;
  // For a spring the direction is fixed but length varies. The normal offset
  // stays constant, so it contributes no velocity or acceleration.
  const move = (x: number, y: number, u: number, v: number) => x + k * (u - x) - h * (v - y);
  const rate = s.slide ? (x: number, _y: number, u: number, _v: number) => x + k * (u - x) : move;
  return {
    x: move(b.x, b.y, q.x, q.y),
    y: move(b.y, -b.x, q.y, -q.x),
    vx: rate(b.vx, b.vy, q.vx, q.vy),
    vy: rate(b.vy, -b.vx, q.vy, -q.vx),
    ax: rate(b.ax, b.ay, q.ax, q.ay),
    ay: rate(b.ay, -b.ax, q.ay, -q.ax),
  };
}
export function local(state: State, on: string, arm: number, p: XY) {
  const s = state[on],
    b = armBase(s, arm),
    q = s.tip,
    l = dist(b, q);
  const x = (q.x - b.x) / l,
    y = (q.y - b.y) / l;
  return { along: ((p.x - b.x) * x + (p.y - b.y) * y) / l, offset: (p.y - b.y) * x - (p.x - b.x) * y };
}
export function measures(p: V) {
  const speed = Math.hypot(p.vx, p.vy),
    cross = p.vx * p.ay - p.vy * p.ax;
  return {
    speed,
    acceleration: Math.hypot(p.ax, p.ay),
    bend: speed > 1e-7 ? cross / speed ** 2 : null,
    curvature: speed > 1e-7 ? cross / speed ** 3 : null,
  };
}
type Solver = (t: number, limit?: number) => State;
// Retain just the latest dynamic trajectory. The key includes numeric
// parameters, so editing objects in place cannot retrieve stale motion.
let last: { key: string; solve: Solver } | undefined;
export function compile(s: Scene): Solver {
  validate(s);
  if (!hasDynamics(s)) return makeSolver(s);
  const key = JSON.stringify(s.parts);
  if (last?.key === key) return last.solve;
  const solve = makeSolver({ ...s, parts: s.parts.map((p) => ({ ...p })) });
  last = { key, solve };
  return solve;
}
function makeSolver(s: Scene): Solver {
  const rate = wheelRates(s.parts),
    byId = new Map(s.parts.map((p) => [p.id, p])),
    drivers = s.parts.filter(isDynamic),
    slots = new Map(drivers.map((p, i) => [p.id, i * 2]));
  function assemble(
    t: number,
    limit: number,
    y?: Float64Array,
    dy?: Float64Array,
    needed?: Set<string>,
  ): State {
    const state: State = Object.create(null);
    for (let i = 0; i < limit; i++) {
      const p = s.parts[i];
      if (needed && !needed.has(p.id)) continue;
      const fail = (message: string): never => {
        throw Error(p.id + ' · ' + t.toFixed(5) + ' s　' + message);
      };
      let out: Step;
      switch (p.kind) {
        case 'spring':
        case 'pendulum':
          out = dynamicStep(p, state[p.at].tip, y!, slots.get(p.id)!, dy, fail);
          break;
        case 'fixed': {
          const tip = origin(p.x, p.y);
          out = { tip, base: tip };
          break;
        }
        case 'motor':
        case 'gear': {
          let base: V;
          if (p.kind === 'motor') base = state[p.at].tip;
          else {
            const d = byId.get(p.drive)! as Part & { teeth: number };
            const gap = (d.teeth + p.teeth) * 0.8,
              a = p.azimuth * RAD,
              c = state[p.drive].base;
            base = { ...c, x: c.x + gap * Math.cos(a), y: c.y + gap * Math.sin(a) };
          }
          const w = (TAU * rate.get(p.id)!) / 16,
            angle = w * (t % 16) + p.phase * RAD;
          const dx = p.r * Math.cos(angle),
            dy = p.r * Math.sin(angle);
          out = {
            base,
            angle,
            rate: w,
            tip: {
              x: base.x + dx,
              y: base.y + dy,
              vx: base.vx - w * dy,
              vy: base.vy + w * dx,
              ax: base.ax - w * w * dx,
              ay: base.ay - w * w * dy,
            },
          };
          break;
        }
        case 'joint': {
          const a = state[p.a].tip,
            b = state[p.b].tip,
            d = dist(a, b);
          if (d < 1e-6) fail('两轴重合。请拉开轴距。');
          if (d >= p.ra + p.rb - 1e-8) fail('两杆够不到或伸直锁死。增加杆长或缩短轴距。');
          if (d <= Math.abs(p.ra - p.rb) + 1e-8) fail('长短杆无法合拢。请减小两杆长度差。');
          const u = (d * d + (p.ra - p.rb) * (p.ra + p.rb)) / (2 * d);
          const h = p.side * Math.sqrt((p.ra - u) * (p.ra + u)),
            dx = (b.x - a.x) / d,
            dy = (b.y - a.y) / d;
          const tip = origin(a.x + dx * u - dy * h, a.y + dy * u + dx * h);
          // Differentiate the two distance constraints twice. Same 2x2 Jacobian.
          const x = tip.x - a.x,
            y = tip.y - a.y,
            X = tip.x - b.x,
            Y = tip.y - b.y,
            D = x * Y - y * X;
          if (Math.abs(D) < 1e-8 * p.ra * p.rb) fail('接近共线奇异位形，请调整杆长。');
          let g = x * a.vx + y * a.vy,
            j = X * b.vx + Y * b.vy;
          tip.vx = (g * Y - j * y) / D;
          tip.vy = (j * x - g * X) / D;
          g = x * a.ax + y * a.ay - ((tip.vx - a.vx) ** 2 + (tip.vy - a.vy) ** 2);
          j = X * b.ax + Y * b.ay - ((tip.vx - b.vx) ** 2 + (tip.vy - b.vy) ** 2);
          tip.ax = (g * Y - j * y) / D;
          tip.ay = (j * x - g * X) / D;
          out = { tip, base: a, other: b, cut: Math.abs(D) / (p.ra * p.rb) };
          break;
        }
        case 'rail': {
          const a = state[p.a].tip,
            u = Math.cos(p.angle * RAD),
            v = Math.sin(p.angle * RAD);
          const d = (a.x - p.x) * u + (a.y - p.y) * v,
            h = (a.y - p.y) * u - (a.x - p.x) * v;
          if (Math.abs(h) >= p.length - 1e-8) fail('滑块超出杆长或在切点锁死。请延长连杆或移动导轨。');
          const l = p.side * Math.sqrt((p.length - h) * (p.length + h));
          const q = origin(p.x + (d + l) * u, p.y + (d + l) * v),
            x = q.x - a.x,
            y = q.y - a.y;
          const speed = (x * a.vx + y * a.vy) / l;
          q.vx = speed * u;
          q.vy = speed * v;
          const accel = (x * a.ax + y * a.ay - (q.vx - a.vx) ** 2 - (q.vy - a.vy) ** 2) / l;
          q.ax = accel * u;
          q.ay = accel * v;
          out = { base: a, tip: q, cut: Math.abs(l) / p.length };
          break;
        }
        case 'socket':
          out = { base: armBase(state[p.on], p.arm), tip: attach(state, p) };
          break;
      }
      const q = out.tip;
      if (
        ![q.x, q.y, q.vx, q.vy, q.ax, q.ay].every(Number.isFinite) ||
        Math.max(Math.abs(q.x), Math.abs(q.y)) > 10000
      )
        fail('数值异常，检查奇异位置和尺寸。');
      state[p.id] = out;
    }
    return state;
  }
  function integrate(limit: number) {
    const prefix = s.parts.slice(0, limit),
      sources = prefix.filter(isDynamic);
    if (!sources.length) return () => undefined;
    const needed = new Set(sources.map((p) => p.id));
    for (let i = prefix.length - 1; i >= 0; i--) {
      const p = prefix[i];
      if (needed.has(p.id)) for (const id of deps(p)) needed.add(id);
    }
    const initial = initialPhase(sources);
    let grid: ReturnType<typeof timeline> | undefined;
    return (t: number) => {
      if (t === 0) return initial;
      grid ??= timeline(initial, (time, y, dy) => assemble(time, limit, y, dy, needed));
      return grid(t);
    };
  }
  const n = s.parts.length,
    phase = integrate(n);
  // A shorter prefix lets the editor draw upstream axes after a downstream
  // failure, without integrating the failed component.
  let prefix: { limit: number; phase: ReturnType<typeof integrate> } | undefined;
  return (t: number, limit = n) => {
    if (!Number.isFinite(t) || t < 0 || t > 16) throw Error('时刻超出 0 至 16 秒。');
    if (!Number.isInteger(limit) || limit < 0 || limit > n) throw Error('无效的机构前缀。');
    if (!drivers.length) return assemble(t, limit);
    if (limit === n) return assemble(t, limit, phase(t));
    if (prefix?.limit !== limit) prefix = { limit, phase: integrate(limit) };
    return assemble(t, limit, prefix.phase(t));
  };
}
export function position(state: State, p: Item): V {
  return p.kind === 'pen' ? attach(state, p) : state[p.id].tip;
}
// Inverse attachment on a moving rigid arm. Quantize to the same clock as the score.
export function rendezvous(s: Scene, first: string, second: string, t: number) {
  if (!Number.isFinite(t) || t < 0 || t > 16) throw Error('请选取周期内的时刻。');
  const index = Math.round(t * HZ) % (hasDynamics(s) ? N + 1 : N);
  const p = s.pens.find((n) => n.id === first),
    q = s.pens.find((n) => n.id === second);
  if (!p || !q || first === second) throw Error('请选择两支不同的笔。');
  const state = compile(s)(index / HZ),
    target = position(state, p);
  const m = local(state, q.on, q.arm, target);
  if (m.along < -2 - 1e-10 || m.along > 3 + 1e-10 || Math.abs(m.offset) > 350 + 1e-10)
    throw Error('此刻超出画笔安装范围，请换个时刻或一根更长的杆。');
  const patch = {
    along: Math.min(3, Math.max(-2, m.along)),
    offset: Math.min(350, Math.max(-350, m.offset)),
  };
  const action: Action = { op: 'set', id: second, patch };
  return { index, action };
}

export type RecordPoint = V & { t: number };
export type Track = { id: string; raw: RecordPoint[]; path: (XY & { t: number })[] };
export type Box = { x0: number; x1: number; y0: number; y1: number };
export const emptyBox = (): Box => ({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
export function enclose(b: Box, p: XY, r = 0) {
  b.x0 = Math.min(b.x0, p.x - r);
  b.x1 = Math.max(b.x1, p.x + r);
  b.y0 = Math.min(b.y0, p.y - r);
  b.y1 = Math.max(b.y1, p.y + r);
}
export function sample(scene: Scene) {
  const solve = compile(scene);
  const tracks: Track[] = scene.pens.map((p) => ({ id: p.id, raw: [], path: [] }));
  const box = emptyBox(),
    ink = emptyBox();
  let worst = 0,
    residual = 0,
    cut = 1,
    checks = 0;
  const gears = new Set(scene.parts.flatMap((p) => (p.kind === 'gear' ? [p.id, p.drive] : [])));
  const extensions = [...scene.parts.filter((p) => p.kind === 'socket'), ...scene.pens].filter(
    (p) => p.along < 0 || p.along > 1,
  );
  const summaries = scene.parts.filter(isDynamic).map((p) => ({
    id: p.id,
    unit: p.kind === 'spring' ? ('J' as const) : ('J/kg' as const),
    start: 0,
    end: 0,
    peak: 0,
  }));
  function record(t: number) {
    if (++checks > 32769) throw Error('达到细分预算。请减少转速或放大轴距。');
    const state = solve(t);
    for (const item of summaries) {
      const energy = state[item.id].energy!;
      if (t === 0) item.start = energy;
      if (t === 16) item.end = energy;
      item.peak = Math.max(item.peak, energy);
    }
    for (const p of extensions) {
      const host = state[p.on],
        b = armBase(host, p.arm);
      enclose(box, { x: b.x + p.along * (host.tip.x - b.x), y: b.y + p.along * (host.tip.y - b.y) });
    }
    for (const p of scene.parts) {
      const q = state[p.id];
      if (q.cut !== undefined) cut = Math.min(cut, q.cut);
      enclose(box, q.tip);
      if (p.kind === 'motor' || p.kind === 'gear')
        enclose(box, q.base, gears.has(p.id) ? p.teeth * 0.8 + 2 : 0);
    }
    return scene.pens.map((p) => {
      const q = attach(state, p);
      enclose(ink, q);
      enclose(box, q);
      return { ...q, t };
    });
  }
  function refine(a: RecordPoint[], b: RecordPoint[], t0: number, t1: number, depth: number) {
    const t = (t0 + t1) / 2,
      m = record(t);
    let err = 0;
    for (let j = 0; j < m.length; j++)
      err = Math.max(err, Math.hypot(m[j].x - (a[j].x + b[j].x) / 2, m[j].y - (a[j].y + b[j].y) / 2));
    worst = Math.max(worst, err);
    if (err > 0.02) {
      if (depth >= 12) throw Error('局部运动过快，无法保证绘制精度，请放大轴距。');
      refine(a, m, t0, t, depth + 1);
      refine(m, b, t, t1, depth + 1);
    } else {
      residual = Math.max(residual, err);
      b.forEach((q, j) => tracks[j].path.push({ x: q.x, y: q.y, t: t1 }));
    }
  }
  let last = record(0);
  last.forEach((q, i) => {
    tracks[i].raw.push(q);
    tracks[i].path.push({ x: q.x, y: q.y, t: 0 });
  });
  for (let i = 1; i <= N; i++) {
    const next = record(i / HZ);
    next.forEach((q, j) => tracks[j].raw.push(q));
    refine(last, next, (i - 1) / HZ, i / HZ, 0);
    last = next;
  }
  if (!scene.parts.length) {
    enclose(box, { x: 0, y: 0 }, 120);
  }
  if (!tracks.length) Object.assign(ink, box);
  const dynamics = summaries.length ? { dynamics: { hz: DYNAMIC_HZ, parts: summaries } } : {};
  return { box, ink, tracks, diagnostics: { checks, worst, residual, cut, ...dynamics } };
}
