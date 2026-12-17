// KINETICA P0 • ideal planar constraints. World mm, seconds, CCW radians.
// Shared by local HTML and Node. There is no mutable solver or renderer state.

export type Kind = 'inside' | 'outside' | 'linkage';
export type Gear = {
  kind: 'inside' | 'outside';
  fixed: number;
  wheel: number;
  reach: number;
  phase: number;
};
export type Linkage = {
  kind: 'linkage';
  base: number;
  crank: number;
  rod: number;
  rocker: number;
  along: number;
  offset: number;
};
export type Motion = Gear | Linkage;
export type Pose = {
  x: number;
  y: number;
  t: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  theta: number;
  spin: number;
};
export type Recording = {
  duration: number;
  hz: number;
  turns: number;
  points: Pose[];
};

const TAU = 2 * Math.PI;
const duration = 16,
  hz = 240,
  intervals = duration * hz;
const margin = 0.5; // mm, minimum clearance to either four-bar tangency

function fail(code: string, message: string): never {
  throw Object.assign(new RangeError(message), { code });
}

function defaults(kind?: Gear['kind']): Gear;
function defaults(kind: 'linkage'): Linkage;
function defaults(kind: Kind): Motion;
function defaults(kind: Kind = 'inside'): Motion {
  switch (kind) {
    case 'inside':
      return { kind, fixed: 84, wheel: 36, reach: 1.12, phase: 0 };
    case 'outside':
      return { kind, fixed: 72, wheel: 30, reach: 1.24, phase: 0 };
    case 'linkage':
      return { kind, base: 90, crank: 26, rod: 92, rocker: 66, along: 0.62, offset: 52 };
    default:
      fail('KIND', '机构类型须为 inside、outside 或 linkage。');
  }
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

function range<K extends string>(
  p: Record<K, number>,
  key: K,
  low: number,
  high: number,
  integer = false,
): void {
  const n = p[key];
  if (!Number.isFinite(n) || n < low || n > high || (integer && !Number.isInteger(n))) {
    fail(
      'RANGE',
      key + ' 须为 ' + low + ' 到 ' + high + ' 之间的' + (integer ? '整数。' : '有限数值。'),
    );
  }
}

function validate(value: unknown): Motion {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, 'kind')) {
    fail('PARAMETERS', '需要含 kind 的机构参数对象。');
  }
  // Check every key and value below before returning this object as Motion.
  const p = value as Motion;
  const spec = defaults(p.kind);
  if (typeof p.kind !== 'string') fail('KIND', '缺少有效的机构类型。');
  for (const k of Object.keys(spec)) {
    if (!Object.hasOwn(p, k)) fail('MISSING', '缺少参数 ' + k + '。');
  }
  for (const k of Object.keys(p)) {
    if (!Object.hasOwn(spec, k)) fail('UNKNOWN', '未知机构参数 ' + k.slice(0, 40) + '。');
  }
  if (p.kind === 'linkage') {
    range(p, 'base', 40, 160);
    range(p, 'crank', 5, 65);
    range(p, 'rod', 20, 180);
    range(p, 'rocker', 20, 180);
    range(p, 'along', -0.5, 1.5);
    range(p, 'offset', -120, 120);
    // For a crank-rocker, joint separation spans [base-crank,base+crank].
    // Require two distinct circle intersections for the entire revolution.
    if (p.base - p.crank - Math.abs(p.rod - p.rocker) < margin) {
      fail(
        'INNER_TOGGLE',
        '内侧无法安全整转。增大机架、缩短曲柄或减小连杆与摇杆的长度差，留出 0.5 mm 余量。',
      );
    }
    if (p.rod + p.rocker - p.base - p.crank < margin) {
      fail('OUTER_TOGGLE', '外侧无法安全整转。增大连杆与摇杆的长度和或缩短曲柄，留出 0.5 mm 余量。');
    }
  } else {
    range(p, 'fixed', 36, 144, true);
    range(p, 'wheel', 12, 84, true);
    range(p, 'reach', 0.05, 1.6);
    range(p, 'phase', -180, 180);
    if (p.kind === 'inside' && p.fixed - p.wheel < 6) {
      fail('FIT', '内滚时定轮须比动轮至少多 6 齿。');
    }
    const g = gcd(p.fixed, p.wheel);
    if (p.wheel / g > 16 || p.fixed / g > 48) {
      fail('CYCLE', '闭合周期过密。将定轮与动轮齿数之比约分后，分子须 ≤ 48，分母须 ≤ 16。');
    }
  }
  return p;
}

function solve(p: Motion): { turns: number; at: (u: number) => Pose } {
  validate(p);
  if (p.kind === 'linkage') {
    const { base, crank, rod, rocker, along, offset } = p;
    const turns = 4;
    function at(u: number): Pose {
      const theta = TAU * turns * u;
      const angle = TAU * turns * (u % 1);
      const ax = crank * Math.cos(angle),
        ay = crank * Math.sin(angle);
      const dx = base - ax,
        dy = -ay;
      const length = Math.hypot(dx, dy);
      const alongAD = (rod * rod - rocker * rocker + length * length) / (2 * length);
      const h2 = (rod - alongAD) * (rod + alongAD);
      if (!(h2 > 0)) fail('SINGULAR', '连杆与摇杆的交点退化或不存在。');
      // Positive cross product selects one assembly branch continuously.
      const h = Math.sqrt(h2);
      const rx = (alongAD * dx - h * dy) / length;
      const ry = (alongAD * dy + h * dx) / length;
      const bx = ax + rx,
        by = ay + ry;
      const x = ax + along * rx - (offset * ry) / rod;
      const y = ay + along * ry + (offset * rx) / rod;
      return { x, y, t: duration * u, ax, ay, bx, by, theta, spin: Math.atan2(ry, rx) };
    }
    return { turns, at };
  }

  const { fixed, wheel, reach, phase } = p;
  const sign = p.kind === 'inside' ? -1 : 1;
  const radius = fixed + sign * wheel;
  const g = gcd(fixed, wheel);
  const turns = wheel / g;
  const spins = (sign * radius) / g;
  const pen = wheel * reach;
  const initial = (phase * Math.PI) / 180;
  function at(u: number): Pose {
    // Keep the reported angles unwrapped. Only reduce trigonometric inputs.
    const theta = TAU * turns * u,
      spin = TAU * spins * u;
    const f = u % 1,
      a = TAU * turns * f;
    const b = TAU * spins * f + initial;
    const c = Math.cos(a),
      s = Math.sin(a);
    const ax = radius * c,
      ay = radius * s;
    const x = ax + pen * Math.cos(b),
      y = ay + pen * Math.sin(b);
    return { x, y, t: duration * u, ax, ay, bx: fixed * c, by: fixed * s, theta, spin };
  }
  return { turns, at };
}

function pose(params: Motion, u: number): Pose {
  if (!Number.isFinite(u)) fail('TIME', '进度须为有限数值。');
  const point = solve(params).at(u);
  if (![point.x, point.y, point.t, point.theta, point.spin].every(Number.isFinite)) {
    fail('OVERFLOW', '求解超出浮点数范围。请缩小进度。');
  }
  return point;
}

// Fixed offsets in the same moving local frame. Input must be a matching pose.
function nib(p: Motion, point: Pose, delta: number): { x: number; y: number } {
  const { x, y, ax, ay, bx, by } = point;
  if (!Number.isFinite(delta)) fail('OFFSET', '附加笔距须为有限数值。');
  const extra =
    p.kind === 'linkage'
      ? { x: x - (delta * (by - ay)) / p.rod, y: y + (delta * (bx - ax)) / p.rod }
      : {
          x: x + (delta * (x - ax)) / (p.wheel * p.reach),
          y: y + (delta * (y - ay)) / (p.wheel * p.reach),
        };
  if (!Number.isFinite(extra.x) || !Number.isFinite(extra.y)) fail('OFFSET', '附加笔坐标无效。');
  return extra;
}

function sample(params: Motion): Recording {
  const { turns, at } = solve(params);
  const points = new Array<Pose>(intervals + 1);
  for (let i = 0; i <= intervals; i++) points[i] = at(i / intervals);
  return { duration, hz, turns, points };
}

// Check between samples using the exact mechanism. The largest midpoint
// discrepancy is a diagnostic, not a bound over all continuous times.
function midpointError(p: Motion, recording: Recording): number {
  const { at } = solve(p);
  const { points } = recording;
  if (points.length !== intervals + 1 || recording.hz !== hz || recording.duration !== duration) {
    fail('RECORDING', '轨迹时基或采样点数不符。');
  }
  let max = 0;
  for (let i = 0; i < intervals; i++) {
    const a = points[i]!,
      b = points[i + 1]!;
    const mid = at((i + 0.5) / intervals);
    max = Math.max(max, Math.hypot(mid.x - (a.x + b.x) / 2, mid.y - (a.y + b.y) / 2));
  }
  return max;
}

export const KMotion = Object.freeze({ defaults, validate, pose, nib, sample, midpointError });
