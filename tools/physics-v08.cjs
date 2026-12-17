// Keep references outside the implementation. Run after building resonance-core.cjs.
const { preset, simulate, validateParams } = require('../resonance-core.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const hz = 240,
  end = 16 * hz;
const maxAbs = (a) => Math.max(...a.map(Math.abs));
const dist = (x, y) => Math.hypot(x.x2 - y.x2, x.y2 - y.y2);
const report = {
  hz,
  duration: 16,
  baseIntegratorHz: 1920,
  normalModes: [],
  residuals: [],
  impulses: [],
  conservative: {},
};
const twins = preset('twins'),
  butterfly = preset('butterfly');
const shifted = { ...butterfly, a2: butterfly.a2 + 0.01 };

// Linearized eigenmodes are computed without sampling the simulated frequencies.
for (const rig of ['twins', 'butterfly']) {
  const chain = rig === 'butterfly';
  for (const sign of [1, -1]) {
    const p = {
      ...preset(rig),
      l1: 0.6,
      l2: 0.6,
      m1: 1.2,
      m2: 1.2,
      g: 9.8,
      k: chain ? 0 : 4.2,
      damping: 0,
      a1: 0.001,
      a2: sign * 0.001 * (chain ? Math.SQRT2 : 1),
    };
    const omega = Math.sqrt(
      chain ? ((2 - sign * Math.SQRT2) * p.g) / p.l1 : p.g / p.l1 + ((1 - sign) * p.k) / p.m1,
    );
    const frames = simulate(p);
    const errors = ['q1', 'q2'].map((q) =>
      maxAbs(frames.map((f, i) => f[q] / frames[0][q] - Math.cos((omega * i) / hz))),
    );
    assert.ok(Math.max(...errors) < 2e-7);
    report.normalModes.push({ p, omega, maxNormalizedAngleError: errors });
  }
}

// Check unequal masses and lengths. Compare the velocity derivative on the
// exported grid against force-angle or closed Newtonian formulae. The actual
// integrator uses neither this time stencil nor this algebraic arrangement.
for (const rig of ['twins', 'butterfly']) {
  const p = {
    ...preset(rig),
    l1: 0.61,
    l2: 0.94,
    m1: 1.45,
    m2: 0.68,
    a1: 34,
    a2: -24,
    k: rig === 'twins' ? 4.2 : 0,
    damping: 0.07,
  };
  const { m1, m2, l1, l2, g, k, gap, damping } = p;
  const ts = simulate(p);
  let maxAngularResidual = 0;
  for (let i = 3; i < ts.length - 3; i++) {
    const { q1: u, q2: v, w1: x, w2: y, x1, y1, x2, y2 } = ts[i];
    let a, b;
    if (rig === 'butterfly') {
      const D = 2 * m1 + m2 - m2 * Math.cos(2 * u - 2 * v);
      const t = 2 * Math.sin(u - v),
        c = Math.cos(u - v);
      a =
        (-g * (2 * m1 + m2) * Math.sin(u) -
          m2 * g * Math.sin(u - 2 * v) -
          t * m2 * (y * y * l2 + x * x * l1 * c)) /
        (l1 * D);
      b = (t * (x * x * l1 * (m1 + m2) + g * (m1 + m2) * Math.cos(u) + y * y * l2 * m2 * c)) / (l2 * D);
    } else {
      const force = k * (Math.hypot(x2 - x1, y2 - y1) - gap),
        angle = Math.atan2(y2 - y1, x2 - x1);
      a = ((force * Math.cos(u - angle)) / m1 - g * Math.sin(u)) / l1;
      b = ((-force * Math.cos(v - angle)) / m2 - g * Math.sin(v)) / l2;
    }
    const d = (f) =>
      ((-ts[i - 3][f] +
        9 * ts[i - 2][f] -
        45 * ts[i - 1][f] +
        45 * ts[i + 1][f] -
        9 * ts[i + 2][f] +
        ts[i + 3][f]) *
        hz) /
      60;
    maxAngularResidual = Math.max(
      maxAngularResidual,
      Math.abs(a - damping * x - d('w1')),
      Math.abs(b - damping * y - d('w2')),
    );
  }
  const maxDampedEnergyRise = Math.max(0, ...ts.slice(1).map((r, i) => r.total - ts[i].total));
  assert.ok(maxAngularResidual < 1e-6 && maxDampedEnergyRise < 1e-12 && ts[end].total < ts[0].total);
  report.residuals.push({
    p,
    maxAngularResidual,
    maxDampedEnergyRise,
    energyRatio: ts[end].total / ts[0].total,
  });

  // Impulse angular momentum about the support and kinetic energy jump.
  // Use Cartesian positions/velocities, independent of generalized coordinates.
  const support = rig === 'twins' ? gap / 2 : 0;
  const angularMomentum = (f) =>
    m1 * ((f.x1 + support) * f.vy1 - f.y1 * f.vx1) + m2 * ((f.x2 - support) * f.vy2 - f.y2 * f.vx2);
  for (const bob of [1, 2]) {
    const frame = 523,
      jx = -0.71,
      jy = 0.43;
    const perturbed = simulate(p, [{ frame, bob, jx, jy }]);
    assert.deepEqual(perturbed.slice(0, frame), ts.slice(0, frame));
    const a = ts[frame],
      b = perturbed[frame];
    for (const f of ['x1', 'x2', 'y1', 'y2']) assert.equal(a[f], b[f]);
    const dL = (a['x' + bob] + (bob === 1 ? support : -support)) * jy - a['y' + bob] * jx;
    const work = 0.5 * ((a['vx' + bob] + b['vx' + bob]) * jx + (a['vy' + bob] + b['vy' + bob]) * jy);
    const errorL = Math.abs(angularMomentum(b) - angularMomentum(a) - dL);
    const errorJ = Math.abs(b.total - a.total - work);
    const peerResponse = bob === 1 ? b.w2 - a.w2 : b.w1 - a.w1;
    assert.ok(errorL < 1e-12 && errorJ < 1e-12);
    if (rig === 'twins') assert.equal(peerResponse, 0);
    else assert.ok(Math.abs(peerResponse) > 1e-4);
    report.impulses.push({ rig, frame, bob, jx, jy, errorL, errorJ, peerResponse });
  }
}

function converged(name, p) {
  const f = simulate(p);
  assert.equal(f.length, end + 1);
  const drift = maxAbs(f.map((x) => x.total / f[0].total - 1));
  const rods = maxAbs(
    f.map((t) => {
      const twin = p.rig === 'twins',
        h = twin ? p.gap / 2 : 0;
      return Math.max(
        Math.abs(Math.hypot(t.x1 + h, t.y1) - p.l1),
        Math.abs(Math.hypot(t.x2 - (twin ? h : t.x1), t.y2 - (twin ? 0 : t.y1)) - p.l2),
      );
    }),
  );
  // Compare endpoint paths after halving steps, including the uncropped tail.
  const d = (a, b, t = 16) => maxAbs(a.slice(0, t * hz + 1).map((x, i) => dist(x, b[i])));
  const coarse = simulate(p, [], 4),
    fine = simulate(p, [], 16),
    finer = simulate(p, [], 32);
  const deltaM = [d(coarse, f), d(f, fine), d(fine, finer)];
  const first12sM = d(f, fine, 12);
  assert.ok(drift < 1e-8 && rods < 1e-13 && deltaM[0] > deltaM[1] && deltaM[1] > deltaM[2]);
  assert.ok(first12sM < 5e-6 && deltaM[1] < 0.001);
  report.conservative[name] = {
    p,
    energyJ: f[0].total,
    maxRelativeDrift: drift,
    maxRodErrorM: rods,
    deltaM,
    first12sM,
  };
  return f;
}
const t = converged('twins', twins);
const ref = simulate({ ...twins, k: 0 });
assert.ok(ref.every((f) => f.e2 === 0 && f.spring === 0));
const ratio = (s, bob) => t[s * hz]['e' + bob] / t[s * hz].total;
assert.ok(ratio(4, 2) > 0.95 && ratio(15, 1) > 0.95);
report.exchange = {
  rightShareAt4: ratio(4, 2),
  leftShareAt15: ratio(15, 1),
  unlinkedMaxRightJ: maxAbs(ref.map((f) => f.e2)),
};
const a = converged('butterfly', butterfly),
  b = converged('shifted', shifted);
const s = a.map((x, i) => dist(x, b[i]));
const peakM = Math.max(...s);
report.divergence = {
  initialM: s[0],
  first100mmS: s.findIndex((d) => d >= 0.1) / hz,
  distanceAt12sM: s[12 * hz],
  peakM,
  peakS: s.indexOf(peakM) / hz,
};
assert.ok(Math.abs(s[0] - 2 * butterfly.l2 * Math.sin((0.005 * Math.PI) / 180)) < 1e-14 && peakM > 2);

// Kicks arriving out of order or coincidently have deterministic replay.
const start = { frame: 0, bob: 1, jx: -0.5, jy: 0 },
  stop = { frame: end, bob: 2, jx: 0.2, jy: 0.3 };
const log = [stop, start, { ...start, bob: 2, jy: 0.3 }];
const replay = simulate(butterfly, log);
assert.deepEqual(replay, simulate(butterfly, [log[1], log[2], log[0]]));
assert.equal(log[0].frame, end);
const partial = simulate(butterfly, log.slice(1));
assert.deepEqual(replay.slice(0, end), partial.slice(0, end));
assert.notEqual(replay[end].w2, partial[end].w2);
assert.notEqual(replay[0].w1, 0);
assert.deepEqual(
  simulate({ ...twins, a1: 0 }, [{ ...start, jx: 0, jy: 1 }]),
  simulate({ ...twins, a1: 0 }),
);

const invalid = [
  [{ ...twins, m1: 0 }],
  [{ ...twins, l1: NaN }],
  [{ ...twins, gap: 1.5 }],
  [{ ...twins, k: -1 }],
  [{ ...twins, damping: Infinity }],
  [{ ...twins, a1: 362 }],
  [{ ...twins, rig: 'unknown' }],
  [{ ...twins, extra: null }],
  [twins, [{ ...start, bob: 3 }]],
  [twins, [{ ...start, jy: NaN }]],
  [twins, [{ ...start, jx: 2, jy: 0.1 }]],
  [twins, [{ ...start, frame: 1.2 }]],
  [twins, [{ ...start, frame: -1 }]],
  [twins, [{ ...stop, frame: end + 1 }]],
  [twins, Array(65).fill(start)],
];
for (const args of invalid) assert.throws(() => validateParams(...args));
report.replay = {
  prefix: true,
  ordered: true,
  edgeFrames: true,
  radialProjection: true,
  invalidRejected: invalid.length,
};
fs.mkdirSync('evidence/v08', { recursive: true });
fs.writeFileSync('evidence/v08/physics.json', JSON.stringify(report, null, 2) + '\n');
console.log('Physics · V0.8', report.exchange, report.divergence);
