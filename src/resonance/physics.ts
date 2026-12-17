// SI units. Angles start at the downward vertical and increase counterclockwise.
// The two double-pendulum angles are absolute, not relative to each other.
export type Rig = 'twins' | 'butterfly';
export type Params = {
  rig: Rig;
  l1: number;
  l2: number;
  m1: number;
  m2: number;
  a1: number;
  a2: number;
  gap: number;
  k: number;
  damping: number;
  g: number;
};
export type Kick = { frame: number; bob: 1 | 2; jx: number; jy: number };
export type Frame = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  vx1: number;
  vy1: number;
  vx2: number;
  vy2: number;
  q1: number;
  q2: number;
  w1: number;
  w2: number;
  e1: number;
  e2: number;
  spring: number;
  total: number;
};

const hz = 240,
  lastFrame = 16 * hz;
export function preset(rig: Rig): Params {
  const twins = rig === 'twins';
  return {
    rig,
    l1: 0.75,
    l2: 0.75,
    m1: 1,
    m2: 1,
    a1: twins ? -40 : 120,
    a2: twins ? 0 : -20,
    gap: 1.7,
    k: twins ? 3.5 : 0,
    damping: 0,
    g: 9.81,
  };
}

function check(value: number, lower: number, upper: number, label: string) {
  if (!Number.isFinite(value) || value < lower || value > upper)
    throw Error(label + '应在 ' + lower + ' 至 ' + upper + ' 之间。');
}

export function validateParams(p: Params, kicks: Kick[] = []) {
  if (!p || (p.rig !== 'twins' && p.rig !== 'butterfly') || Object.keys(p).length !== 11)
    throw Error('未知的实验结构或参数。');
  for (const l of [p.l1, p.l2]) check(l, 0.25, 1.5, '杆长 (m)');
  for (const m of [p.m1, p.m2]) check(m, 0.25, 3, '质量 (kg)');
  for (const a of [p.a1, p.a2]) check(a, -361, 361, '释放角 (°)');
  check(p.gap, 0.5, 4, '支点间距 (m)');
  // No direction exists for a spring compressed to zero length. Rule out that
  // geometry for all possible angles, including future kicks during playback.
  if (p.rig === 'twins' && p.gap + 1e-12 < p.l1 + p.l2 + 0.02)
    throw Error('支点间距须比两根杆的总长至少多 0.02 m。');
  check(p.k, 0, 50, '弹簧刚度 (N/m)');
  check(p.damping, 0, 2, '阻尼率 (s⁻¹)');
  check(p.g, 0, 20, '重力加速度 (m/s²)');
  if (!Array.isArray(kicks) || kicks.length > 64) throw Error('每组实验最多记录 64 次拨动。');
  for (const j of kicks) {
    if (
      !j ||
      Object.keys(j).length !== 4 ||
      !Number.isInteger(j.frame) ||
      j.frame < 0 ||
      j.frame > lastFrame ||
      (j.bob !== 1 && j.bob !== 2) ||
      !Number.isFinite(j.jx) ||
      !Number.isFinite(j.jy) ||
      Math.hypot(j.jx, j.jy) > 2 + 1e-12
    )
      throw Error('拨动须落在 0 至 3840 帧，选中一个摆球，冲量不超过 2 N·s。');
  }
}

// The optional step count is used by the convergence suite. Sampling, impulses
// and playback stay on exactly the same 240 Hz grid at every refinement.
export function simulate(p: Params, kicks: Kick[] = [], substeps = 8): Frame[] {
  validateParams(p, kicks);
  if (!Number.isInteger(substeps) || substeps < 1 || substeps > 64) throw Error('每帧积分步数无效。');
  const { l1, l2, m1, m2, g, k, gap, damping } = p;
  const chain = p.rig === 'butterfly';
  const pivot = chain ? 0 : gap / 2;
  const a = (chain ? m1 + m2 : m1) * l1 * l1,
    c = m2 * l2 * l2;
  const cross = chain ? m2 * l1 * l2 : 0;
  const events = kicks.slice().sort((u, v) => u.frame - v.frame);
  let cursor = 0;
  const rad = Math.PI / 180;
  const y = new Float64Array([p.a1 * rad, p.a2 * rad, 0, 0]);
  const h = 1 / (hz * substeps);
  const vector = () => new Float64Array(4);
  const r1 = vector(),
    r2 = vector(),
    r3 = vector(),
    r4 = vector(),
    temp = vector();
  const frames: Frame[] = [];

  // M(q) = [[a,b],[b,c]]. Use the same inverse mass matrix for accelerations
  // and for discontinuous velocity changes from a world-space impulse.
  function derivative(z: Float64Array, out: Float64Array) {
    const q1 = z[0],
      q2 = z[1],
      w1 = z[2],
      w2 = z[3];
    const s1 = Math.sin(q1),
      s2 = Math.sin(q2);
    out[0] = w1;
    out[1] = w2;
    if (chain) {
      const b = cross * Math.cos(q1 - q2),
        f = cross * Math.sin(q1 - q2);
      const t1 = -(m1 + m2) * g * l1 * s1 - f * w2 * w2;
      const t2 = -m2 * g * l2 * s2 + f * w1 * w1;
      const det = a * c - b * b;
      out[2] = (c * t1 - b * t2) / det - damping * w1;
      out[3] = (a * t2 - b * t1) / det - damping * w2;
    } else {
      const c1 = Math.cos(q1),
        c2 = Math.cos(q2);
      const dx = gap + l2 * s2 - l1 * s1,
        dy = l1 * c1 - l2 * c2;
      const scale = k * (1 - gap / Math.sqrt(dx * dx + dy * dy));
      // The spring force on the other bob is exactly opposite in world space.
      out[2] = ((scale * (dx * c1 + dy * s1)) / m1 - g * s1) / l1 - damping * w1;
      out[3] = ((-scale * (dx * c2 + dy * s2)) / m2 - g * s2) / l2 - damping * w2;
    }
  }
  function step() {
    derivative(y, r1);
    for (let i = 0; i < 4; i++) temp[i] = y[i] + h * 0.5 * r1[i];
    derivative(temp, r2);
    for (let i = 0; i < 4; i++) temp[i] = y[i] + h * 0.5 * r2[i];
    derivative(temp, r3);
    for (let i = 0; i < 4; i++) temp[i] = y[i] + h * r3[i];
    derivative(temp, r4);
    for (let i = 0; i < 4; i++) y[i] += (h / 6) * (r1[i] + 2 * r2[i] + 2 * r3[i] + r4[i]);
  }
  for (let frame = 0; frame <= lastFrame; frame++) {
    if (frame) for (let j = 0; j < substeps; j++) step();
    const q1 = y[0],
      q2 = y[1];
    const s1 = Math.sin(q1),
      s2 = Math.sin(q2),
      c1 = Math.cos(q1),
      c2 = Math.cos(q2);
    // Right-continuous velocity. Apply each logged event once before sampling.
    while (events[cursor]?.frame === frame) {
      const { bob, jx, jy } = events[cursor++];
      const j1 = chain || bob === 1 ? l1 * (jx * c1 + jy * s1) : 0;
      const j2 = bob === 2 ? l2 * (jx * c2 + jy * s2) : 0;
      const b = cross * Math.cos(q1 - q2),
        det = a * c - b * b;
      y[2] += (c * j1 - b * j2) / det;
      y[3] += (a * j2 - b * j1) / det;
    }
    const w1 = y[2],
      w2 = y[3];
    if (!(Math.abs(w1) <= 120 && Math.abs(w2) <= 120))
      throw Error('角速度超出积分范围，请降低冲量或增大质量和杆长。');
    const x1 = -pivot + l1 * s1,
      y1 = -l1 * c1;
    const x2 = (chain ? x1 : pivot) + l2 * s2,
      y2 = (chain ? y1 : 0) - l2 * c2;
    const vx1 = l1 * c1 * w1,
      vy1 = l1 * s1 * w1;
    const vx2 = (chain ? vx1 : 0) + l2 * c2 * w2,
      vy2 = (chain ? vy1 : 0) + l2 * s2 * w2;
    const rise1 = 2 * l1 * Math.sin(q1 / 2) ** 2,
      rise2 = 2 * l2 * Math.sin(q2 / 2) ** 2;
    const e1 = m1 * (0.5 * (vx1 * vx1 + vy1 * vy1) + g * rise1);
    const e2 = m2 * (0.5 * (vx2 * vx2 + vy2 * vy2) + g * (rise2 + (chain ? rise1 : 0)));
    const spring = chain ? 0 : 0.5 * k * (Math.hypot(x2 - x1, y2 - y1) - gap) ** 2;
    frames.push({
      x1,
      y1,
      x2,
      y2,
      vx1,
      vy1,
      vx2,
      vy2,
      q1,
      q2,
      w1,
      w2,
      e1,
      e2,
      spring,
      total: e1 + e2 + spring,
    });
  }
  return frames;
}
