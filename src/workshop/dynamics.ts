import { HZ, N, RAD, type DynamicPart } from './model';
import type { Step, V } from './solver';

// Each simulated axis has a generalized coordinate and its first derivative.
// Pendulum coordinates are radians, spring coordinates are elongation in mm.
export const DYNAMIC_HZ = HZ * 4;
const COUNT = N * 4;
export function initialPhase(drivers: DynamicPart[]) {
  const y = new Float64Array(2 * drivers.length);
  drivers.forEach((p, i) => {
    y[2 * i] = p.kind === 'spring' ? p.extension : p.angle * RAD;
    y[2 * i + 1] = p.kind === 'spring' ? p.velocity : p.velocity * RAD;
  });
  return y;
}

// The upstream V includes instantaneous acceleration at this RK stage.
// Dependencies are evaluated in graph order, including nested dynamic axes.
export function dynamicStep(
  p: DynamicPart,
  base: V,
  y: Float64Array,
  i: number,
  dy: Float64Array | undefined,
  fail: (message: string) => never,
): Step {
  const q = y[i],
    v = y[i + 1];
  const earth = 1000 * p.gravity + base.ay;
  let a: number;
  let out: Step;
  if (p.kind === 'pendulum') {
    const u = Math.sin(q),
      w = Math.cos(q),
      l = p.length;
    a = -(base.ax * w + earth * u) / l - p.damping * v;
    if (Math.abs(v) > 180 || Math.abs(a) > 45000)
      fail('摆的转速或加速度超出积分范围。请减缓支座运动或加长摆杆。');
    const tip = {
      x: base.x + l * u,
      y: base.y - l * w,
      vx: base.vx + l * w * v,
      vy: base.vy + l * u * v,
      ax: base.ax + l * (w * a - u * v * v),
      ay: base.ay + l * (u * a + w * v * v),
    };
    const energy = 0.5 * (l * 0.001 * v) ** 2 + 2 * p.gravity * l * 0.001 * Math.sin(q / 2) ** 2;
    out = { base, tip, angle: q, rate: v, energy };
  } else {
    const angle = p.angle * RAD,
      u = Math.cos(angle),
      w = Math.sin(angle),
      l = p.rest + q;
    if (l <= 0.5) fail('弹簧压缩至 0.5 mm 以内。请增大原长、减小压缩量或减弱驱动。');
    a = -(p.stiffness * q + p.damping * v) / p.mass - (base.ax * u + earth * w);
    if (Math.abs(v) > 50000 || Math.abs(a) > 5e6) fail('弹簧运动超出积分范围。请减缓支座运动。');
    const tip = {
      x: base.x + l * u,
      y: base.y + l * w,
      vx: base.vx + v * u,
      vy: base.vy + v * w,
      ax: base.ax + a * u,
      ay: base.ay + a * w,
    };
    // Potential referenced to the static equilibrium, including axial gravity.
    const energy =
      0.5 * p.mass * (0.001 * v) ** 2 +
      0.5 * p.stiffness * (0.001 * q + (p.mass * p.gravity * w) / p.stiffness) ** 2;
    out = { base, tip, angle, rate: 0, energy, slide: true };
  }
  if (dy) {
    dy[i] = v;
    dy[i + 1] = a;
  }
  return out;
}

type Evaluate = (t: number, y: Float64Array, dy: Float64Array) => void;

// Integrate on fixed 1/960 s boundaries. Intermediate animation queries take
// one partial RK4 step from the left endpoint and NEVER advance the grid.
// Scrubbing or adaptive drawing therefore cannot change later samples.
export function timeline(initial: Float64Array, evaluate: Evaluate) {
  const n = initial.length,
    grid = new Float64Array(n * (COUNT + 1));
  grid.set(initial);
  const array = () => new Float64Array(n);
  const a = array(),
    b = array(),
    c = array(),
    d = array(),
    tmp = array(),
    out = array();
  let reached = 0;
  function advance(k: number, h: number) {
    const t = k / DYNAMIC_HZ,
      from = grid.subarray(n * k, n * (k + 1));
    evaluate(t, from, a);
    for (let i = 0; i < n; i++) tmp[i] = from[i] + 0.5 * h * a[i];
    evaluate(t + 0.5 * h, tmp, b);
    for (let i = 0; i < n; i++) tmp[i] = from[i] + 0.5 * h * b[i];
    evaluate(t + 0.5 * h, tmp, c);
    for (let i = 0; i < n; i++) tmp[i] = from[i] + h * c[i];
    evaluate(t + h, tmp, d);
    for (let i = 0; i < n; i++) out[i] = from[i] + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]);
  }
  return (time: number) => {
    const t = time * DYNAMIC_HZ;
    const k = Math.abs(t - Math.round(t)) < 1e-10 ? Math.round(t) : Math.floor(t);
    while (reached < k) {
      advance(reached, 1 / DYNAMIC_HZ);
      grid.set(out, n * ++reached);
    }
    if (t - k > 1e-10) {
      advance(k, (t - k) / DYNAMIC_HZ);
      return out;
    }
    return grid.subarray(n * k, n * (k + 1));
  };
}
