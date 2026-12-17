'use strict';
const path = require('node:path'),
  fs = require('node:fs'),
  os = require('node:os'),
  assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
function source() {
  const entry = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kinetica-grid-')), 'probe.cjs');
  require('esbuild').buildSync({
    stdin: {
      contents: "export * from './src/workshop/model';export * from './src/workshop/solver'",
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'es2022',
    outfile: entry,
  });
  return require(entry);
}
const k = process.argv.includes('--source') ? source() : require('../workshop-core.cjs');
const fixed = { id: 'A', kind: 'fixed', x: 0, y: 0 };
const pend = {
  id: 'B',
  kind: 'pendulum',
  at: 'A',
  length: 100,
  angle: 52,
  velocity: 0,
  damping: 0.085,
  gravity: 9.81,
};
const spring = {
  id: 'C',
  kind: 'spring',
  at: 'A',
  angle: 0,
  rest: 95,
  extension: 18,
  velocity: 0,
  mass: 0.2,
  stiffness: 30,
  damping: 0.035,
  gravity: 9.81,
};
const motor = { id: 'D', kind: 'motor', at: 'A', r: 43, teeth: 32, turns: 7, phase: 27 };
const make = (...list) => ({
  ...k.blank(),
  version: 'kinetica/3',
  parts: [fixed, ...list],
  pens: list
    .filter((p) => p.kind !== 'socket')
    .slice(0, 5)
    .map((p) => k.pen('P' + p.id, p.id)),
});
const hz = 240,
  n = 3840,
  sec = 16,
  rad = Math.PI / 180;
const limited = (v, max, description) =>
  assert.ok(Number.isFinite(v) && Math.abs(v) < max, description + '  ' + v + ' / ' + max);
const same = (v, w, tolerance = 1e-8) => limited(v - w, tolerance, 'comparison');
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const result = {
  node: process.version,
  clock: { seconds: sec, hz },
  mode: process.argv.includes('--source') ? 'source' : 'compiled',
};

// The AGM gives a nonlinear pendulum period without integrating the simulated ODE.
function oscillation(angle) {
  const part = { ...pend, angle, damping: 0 },
    at = k.compile(make(part));
  const linear = 2 * Math.PI * Math.sqrt((0.001 * part.length) / part.gravity);
  let a = 1,
    b = Math.cos(0.5 * rad * angle);
  for (let j = 0; j < 8; j++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  const exact = linear / a;
  const crossings = [];
  let prev = at(0).B.angle,
    drift = 0,
    maxLength = 0;
  const h0 = 0.001 * part.length * part.gravity * (1 - Math.cos(angle * rad));
  for (let i = 0; i <= n; i++) {
    const q = at(i / hz).B;
    const h = 0.5e-6 * (q.tip.vx ** 2 + q.tip.vy ** 2) + 0.001 * part.gravity * (q.tip.y + part.length);
    drift = Math.max(drift, Math.abs(h - h0) / h0);
    maxLength = Math.max(maxLength, Math.abs(distance(q.base, q.tip) - part.length));
    if (prev > 0 && q.angle <= 0) {
      let lo = (i - 1) / hz,
        hi = i / hz;
      for (let j = 0; j < 30; j++) {
        const mid = (lo + hi) / 2;
        if (at(mid).B.angle > 0) lo = mid;
        else hi = mid;
      }
      crossings.push((lo + hi) / 2);
    }
    prev = q.angle;
  }
  const observed = (crossings.at(-1) - crossings[0]) / (crossings.length - 1);
  const error = Math.abs(observed / exact - 1),
    linearError = Math.abs(observed / linear - 1);
  limited(error, 1e-7, 'AGM period');
  limited(drift, 1e-7, 'pendulum energy drift');
  limited(maxLength, 1e-9, 'length variation');
  if (angle === 0.1) limited(linearError, 1e-6, 'linear period');
  return {
    angle,
    cycles: crossings.length - 1,
    linear,
    exact,
    observed,
    error,
    linearError,
    drift,
    maxLength,
  };
}
result.small = oscillation(0.1);
result.nonlinear = oscillation(52);
{
  const at = k.compile(make(pend)),
    start = at(0).B.energy;
  let prev = start,
    rise = 0;
  for (let i = 1; i <= n; i++) {
    const q = at(i / hz).B;
    const h = 0.5e-6 * (q.tip.vx ** 2 + q.tip.vy ** 2) + 0.001 * pend.gravity * (q.tip.y + pend.length);
    same(h, q.energy, 1e-12);
    rise = Math.max(rise, h - prev);
    prev = h;
  }
  limited(rise, 1e-9, 'positive energy increment');
  assert.ok(prev < start);
  result.damped = { start, end: prev, rise };
}
// With gravity off, an outward arm turning at the same speed as its support
// follows a prescribed circular path. A second case checks both gravity and a_y.
{
  const p = {
    ...pend,
    angle: motor.phase + 90,
    velocity: (motor.turns * 360) / sec,
    at: 'D',
    gravity: 0,
    damping: 0,
  };
  const at = k.compile(make(motor, p));
  let max = 0;
  for (let i = 0; i <= n; i++) {
    const a = rad * (motor.phase + (i / hz) * p.velocity),
      d = motor.r + p.length;
    max = Math.max(max, distance(at(i / hz).B.tip, { x: d * Math.cos(a), y: d * Math.sin(a) }));
  }
  limited(max, 1e-5, 'rotating suspension');
  const q = k.compile(make(motor, { ...pend, at: 'D' }))(0).B;
  const angle = pend.angle * rad,
    omega = (2 * Math.PI * motor.turns) / sec;
  const alpha =
    (motor.r * omega ** 2 * Math.cos(motor.phase * rad - angle) - 9810 * Math.sin(angle)) / pend.length;
  const diff = Math.abs(
    (q.tip.ax - q.base.ax) * Math.cos(angle) +
      (q.tip.ay - q.base.ay) * Math.sin(angle) -
      pend.length * alpha,
  );
  limited(diff, 1e-8, 'pivot angular acceleration');
  result.rotatingPendulum = { max, initialTangentError: diff };
}
// Solve x'' + 2γx' + ω²(x − equilibrium) = 0 or use the particular
// solution to excitation by a rotating driver with matched initial data.
function oscillator(p, driven = false) {
  const alpha = p.angle * rad,
    u = Math.cos(alpha),
    w = Math.sin(alpha);
  const om = (2 * Math.PI * motor.turns) / sec,
    wn2 = p.stiffness / p.mass,
    gamma = (0.5 * p.damping) / p.mass;
  const eq = (-1000 * p.gravity * w) / wn2;
  const A = driven ? (motor.r * om * om) / (wn2 - om * om) : p.extension - eq;
  if (driven) p = { ...p, at: 'D', extension: eq + A, velocity: 0, damping: 0 };
  const omega = driven ? om : Math.sqrt(wn2 - gamma ** 2),
    B = driven ? 0 : (p.velocity + gamma * A) / omega;
  const scene = driven ? make(motor, p) : make(p);
  const pen = k.pen('Offset', p.id, 1, 0.63, 47);
  scene.pens = [pen];
  const at = k.compile(scene);
  const max = {
    position: 0,
    velocity: 0,
    acceleration: 0,
    penPosition: 0,
    penVelocity: 0,
    penAccel: 0,
    energy: 0,
  };
  for (let i = 0; i <= n; i++) {
    const t = i / hz,
      phi = omega * t,
      c = Math.cos(phi),
      s = Math.sin(phi),
      scale = Math.exp(-gamma * t);
    const x = scale * (A * c + B * s),
      v = -gamma * x + scale * omega * (B * c - A * s);
    const a = -2 * gamma * v - (gamma * gamma + omega * omega) * x;
    const R = driven ? motor.r : 0,
      bx = R * Math.cos(om * t + alpha),
      by = R * Math.sin(om * t + alpha);
    const l = p.rest + eq + x;
    const state = at(t),
      step = state.C,
      q = step.tip,
      z = k.position(state, pen);
    max.position = Math.max(max.position, Math.hypot(q.x - bx - u * l, q.y - by - w * l));
    max.velocity = Math.max(max.velocity, Math.hypot(q.vx + om * by - u * v, q.vy - om * bx - w * v));
    max.acceleration = Math.max(
      max.acceleration,
      Math.hypot(q.ax + om ** 2 * bx - u * a, q.ay + om ** 2 * by - w * a),
    );
    max.penPosition = Math.max(
      max.penPosition,
      Math.hypot(z.x - bx - u * l * 0.63 + w * 47, z.y - by - w * l * 0.63 - u * 47),
    );
    max.penVelocity = Math.max(
      max.penVelocity,
      Math.hypot(z.vx + om * by - u * v * 0.63, z.vy - om * bx - w * v * 0.63),
    );
    max.penAccel = Math.max(
      max.penAccel,
      Math.hypot(z.ax + om ** 2 * bx - u * a * 0.63, z.ay + om ** 2 * by - w * a * 0.63),
    );
    max.energy = Math.max(
      max.energy,
      Math.abs(step.energy - 0.5e-6 * (p.mass * v ** 2 + p.stiffness * x ** 2)),
    );
  }
  limited(Math.max(max.position, max.penPosition), 0.0001, 'spring position');
  limited(Math.max(max.velocity, max.penVelocity), 0.002, 'spring velocity');
  limited(Math.max(max.acceleration, max.penAccel), 0.05, 'spring acceleration');
  limited(max.energy, 1e-6, 'spring energy');
  return max;
}
result.spring = oscillator({ ...spring, angle: -90, velocity: 32 });
result.horizontal = oscillator({ ...spring, damping: 0, velocity: 19 });
result.baseExcitation = oscillator({ ...spring, angle: motor.phase, damping: 0 }, true);
{
  const scene = make(spring, { ...pend, at: 'C' });
  const a = k.compile(scene),
    b = k.compile(make(spring));
  const end = a(16).B.tip,
    closure = distance(end, a(0).B.tip);
  assert.ok(closure > 1);
  const times = [16, 0.1111, 3.98, 0, 8, 11.575, 1.001, 12.71, 15.9, 12.002, 13 / 17];
  const reverse = times.map((t) => a(t));
  const at = k.compile(scene);
  for (const t of [...times].sort((x, y) => x - y)) {
    const s = at(t);
    assert.deepEqual(s, reverse[times.indexOf(t)]);
    assert.deepEqual(s.B.base, s.C.tip);
    assert.deepEqual(s.C, b(t).C);
  }
  const sample = k.sample(scene);
  const d = sample.diagnostics;
  assert.deepEqual(
    d.dynamics.parts.map((x) => x.unit),
    ['J', 'J/kg'],
  );
  assert.equal(d.dynamics.hz, 960);
  for (const track of sample.tracks) {
    assert.equal(track.raw.length, 3841);
    assert.equal(track.path.at(-1).t, 16);
  }
  assert.ok(d.residual <= 0.02);
  const meet = k.rendezvous(scene, 'PB', 'PC', 16);
  assert.equal(meet.index, n);
  const joined = k.apply(scene, meet.action),
    state = k.compile(joined)(16);
  limited(distance(...joined.pens.map((p) => k.position(state, p))), 1e-7, 'endpoint inverse');
  result.cascade = {
    closure,
    checks: d.checks,
    worst: d.worst,
    residual: d.residual,
    vertices: sample.tracks[0].path.length,
    randomAccess: times.length,
  };
  // Rebuilding after a direct edit may not reuse a stale cached table.
  scene.parts[1] = { ...scene.parts[1], extension: 7 };
  assert.notEqual(k.compile(scene)(0).C.tip.x, a(0).C.tip.x);
}
{
  const socket = { kind: 'socket', id: 'S', on: 'C', arm: 0, along: 0.5, offset: 17 };
  const scene = make(spring, socket, { ...motor, at: 'S' }, { ...pend, at: 'D', length: 140 });
  const at = k.compile(scene);
  for (const t of [0, 0.35, 3, 7, 12, 15.99, 16]) {
    const q = at(t);
    same(q.S.tip.x, 0.5 * q.C.tip.x);
    same(q.S.tip.y, 17);
    same(q.S.tip.vx, 0.5 * q.C.tip.vx);
    same(q.S.tip.vy, 0);
    same(q.S.tip.ax, 0.5 * q.C.tip.ax);
    same(q.S.tip.ay, 0);
    same(distance(q.D.base, q.D.tip), motor.r);
    same(distance(q.B.base, q.B.tip), 140);
  }
  const s = k.apply(scene, { op: 'delete', id: 'C' });
  assert.equal(s.parts.length, 1);
  assert.equal(s.pens.length, 0);
  result.socketChain = true;
}
{
  const s = k.blank();
  const actions = [fixed, pend, k.pen('P', 'B')].map((item) => ({ op: 'add', item }));
  const log = { version: 'kinetica/history/1', initial: s, actions };
  assert.equal(s.version, 'kinetica/2');
  assert.equal(k.parse(JSON.stringify(log)).version, 'kinetica/3');
  assert.deepEqual(k.replay(log), k.parse(JSON.stringify(log)));
  let max = 0;
  const legacy = ['iris', 'crane', 'relay', 'tide', 'meeting', 'bench', 'manual'];
  for (const key of legacy) {
    const old = k.parse(fs.readFileSync('examples/v06/' + key + '.json', 'utf8'));
    const file = 'output/v06/' + key + '/raw.json';
    const run = k.run(old);
    assert.ok(!k.hasDynamics(old) && !run.diagnostics.dynamics);
    const digest = require('node:crypto')
      .createHash('sha256')
      .update(JSON.stringify(k.raw(run)))
      .digest('hex');
    assert.equal(digest, require('./reference-hashes.json')[file], file);
    if (!fs.existsSync(file)) continue;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const sample = k.sample(old);
    assert.ok(!k.hasDynamics(old) && !sample.diagnostics.dynamics);
    assert.equal(sample.tracks.length, raw.tracks.length);
    for (const [j, t] of sample.tracks.entries()) {
      const other = raw.tracks[j];
      assert.equal(t.path.length, other.refined.length);
      for (let i = 0; i < t.path.length; i++) max = Math.max(max, distance(t.path[i], other.refined[i]));
      for (let i = 0; i <= n; i++) max = Math.max(max, distance(t.raw[i], other.raw[i]));
    }
  }
  limited(max, 1e-7, 'v0.6 regression');
  result.legacyFiles = legacy;
  result.legacyHashesMatched = legacy.length;
  if (legacy.every((key) => fs.existsSync('output/v06/' + key + '/raw.json')))
    result.legacyMaxError = max;
}
{
  const invalid = [];
  function reject(name, fn, exp) {
    assert.throws(fn, exp);
    invalid.push(name);
  }
  reject('mass', () => k.validate(make({ ...spring, mass: 0 })), /数值/);
  reject('negative-gravity', () => k.validate(make({ ...pend, gravity: -1 })), /数值/);
  reject('impulse', () => k.validate(make({ ...pend, velocity: 1081 })), /数值/);
  reject('NaN', () => k.validate(make({ ...spring, damping: NaN })), /数值/);
  reject('compression-at-start', () => k.validate(make({ ...spring, extension: -95 })), /初始/);
  reject('missing-axis', () => k.validate(make({ ...pend, at: 'Q' })), /前置/);
  reject(
    'unsupported-dynamic-format',
    () => k.validate({ ...make(pend), version: 'kinetica/2' }),
    /kinetica/,
  );
  reject('time', () => k.compile(make(pend))(-1), /时刻/);
  reject(
    'integrator-bounds',
    () =>
      k.compile(
        make({ ...motor, r: 350, turns: 64, phase: 0 }, { ...pend, length: 10, at: 'D', angle: 0 }),
      )(0.1),
    /积分范围/,
  );
  const invalidAtTime = k.compile(make(pend, { ...spring, extension: 0, velocity: -2300 }));
  reject('compression-later', () => invalidAtTime(16), /C · 0\..*弹簧/);
  assert.equal(Object.keys(invalidAtTime(0.5, 2)).length, 2);
  assert.equal(invalidAtTime(0).C.tip.x, spring.rest);
  result.rejected = invalid;
}
{
  const timings = [];
  for (let i = 0; i < 10; i++) {
    const scene = make({ ...spring, extension: 18 + i * 0.01 }, { ...pend, at: 'C' });
    const start = performance.now();
    const out = k.sample(scene);
    timings.push(performance.now() - start);
    assert.ok(out.diagnostics.residual <= 0.02);
  }
  const full = make(
    ...Array.from({ length: 23 }, (_, i) => ({ ...spring, id: 'F' + i, angle: -i * 5 })),
  );
  const start = performance.now(),
    fullData = k.sample(full);
  const elapsed = performance.now() - start;
  const at = k.compile(full),
    start2 = performance.now();
  for (let i = 0; i < 512; i++) at((16 * ((i * 71) % 511)) / 511);
  const avgUs = ((performance.now() - start2) * 1000) / 512;
  result.performance = {
    sampleMs: timings,
    full24Ms: elapsed,
    full24Checks: fullData.diagnostics.checks,
    random24AvgUs: avgUs,
  };
}
console.log(JSON.stringify(result, null, 2));
