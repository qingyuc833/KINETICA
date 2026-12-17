'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { KMotion } = require('../core.cjs');
const { defaults, validate, pose, nib, sample, midpointError } = KMotion;
const tau = 2 * Math.PI;
const frames = 16 * 240;

// P0 gate, frozen before the measurements. Time budget covers sampling only.
const thresholds = Object.freeze({
  geometryMm: 1e-9,
  referenceMm: 1e-9,
  closureMm: 1e-9,
  clockSec: 1e-12,
  contactVelocityMmPerSec: 2e-4,
  gearAngleRad: 1e-10,
  repeatMm: 1e-12,
  sampleP95Ms: 30,
});

const inside = defaults('inside'),
  outside = defaults('outside'),
  linkage = defaults('linkage');
const cases = {
  inside,
  outside,
  linkage,
  tusi: { ...inside, fixed: 72, reach: 1 },
  cardioid: { ...outside, fixed: 48, wheel: 48, phase: 180, reach: 1 },
  innerClearance: { ...inside, fixed: 90, wheel: 84, phase: -180, reach: 0.05 },
  fastOuter: { ...outside, fixed: 144, wheel: 45, phase: 73, reach: 1.6 },
  longClosure: { ...inside, fixed: 141, wheel: 48, phase: -103, reach: 1.6 },
  innerNearToggle: {
    ...linkage,
    base: 65.5,
    crank: 65,
    rod: 100,
    rocker: 100,
    along: -0.5,
    offset: -120,
  },
  outerNearToggle: { ...linkage, base: 130, crank: 49.5, rod: 90, rocker: 90, along: 1.5, offset: 120 },
};

// Tooth congruence by integer search, independent of the solver's Euclidean gcd.
function closure(p) {
  for (let n = 1; n <= p.wheel; n++) {
    if ((n * p.fixed) % p.wheel === 0) return n;
  }
  throw new Error('No tooth congruence');
}

// Reference construction from the opposite fixed pivot via the law of cosines.
function linkageReference(p, t, delta) {
  const angle = (t * Math.PI) / 2;
  const ax = p.crank * Math.cos(angle),
    ay = p.crank * Math.sin(angle);
  const d = Math.hypot(ax - p.base, ay);
  const beta =
    Math.atan2(ay, ax - p.base) - Math.acos((d ** 2 + p.rocker ** 2 - p.rod ** 2) / (2 * d * p.rocker));
  const bx = p.base + p.rocker * Math.cos(beta),
    by = p.rocker * Math.sin(beta);
  const alpha = Math.atan2(by - ay, bx - ax);
  return {
    x: ax + p.along * p.rod * Math.cos(alpha) - (p.offset + delta) * Math.sin(alpha),
    y: ay + p.along * p.rod * Math.sin(alpha) + (p.offset + delta) * Math.cos(alpha),
    ax,
    ay,
    bx,
    by,
  };
}

// Classic trochoid parameterization. The exterior reference subtracts the arm
// and offsets its phase by pi, so the zero-angle stylus always points right.
function rollingReference(p, t, delta) {
  const a = p.fixed,
    b = p.wheel,
    h = p.reach * b + delta;
  const theta = t * (tau / 16) * closure(p),
    phi = (p.phase / 180) * Math.PI;
  const bx = a * Math.cos(theta),
    by = a * Math.sin(theta);
  if (p.kind === 'inside') {
    const ax = (a - b) * Math.cos(theta),
      ay = (a - b) * Math.sin(theta);
    const beta = (a / b - 1) * theta - phi;
    return { x: ax + h * Math.cos(beta), y: ay - h * Math.sin(beta), ax, ay, bx, by };
  }
  const ax = (a + b) * Math.cos(theta),
    ay = (a + b) * Math.sin(theta);
  const beta = (1 + a / b) * theta + phi + Math.PI;
  return { x: ax - h * Math.cos(beta), y: ay - h * Math.sin(beta), ax, ay, bx, by };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const maxJointDistance = (a, b) =>
  Math.max(dist(a, b), Math.hypot(a.ax - b.ax, a.ay - b.ay), Math.hypot(a.bx - b.bx, a.by - b.by));

// Velocity of the material point currently at the pitch contact. Comparing B
// itself across time would measure a moving contact locus, not slip velocity.
function estimateSlip(p, point) {
  const dt = 2e-6;
  const before = pose(p, (point.t - dt) / 16),
    after = pose(p, (point.t + dt) / 16);
  const vx = (after.ax - before.ax) / (2 * dt),
    vy = (after.ay - before.ay) / (2 * dt);
  const omega = (after.spin - before.spin) / (2 * dt);
  return Math.hypot(vx - omega * (point.by - point.ay), vy + omega * (point.bx - point.ax));
}

// Independent continuous speed from differentiating the rigid constraints.
function referenceSpeed(p, t) {
  if (p.kind !== 'linkage') {
    const sign = p.kind === 'inside' ? -1 : 1;
    const omega = (tau * closure(p)) / 16;
    const beta = (p.phase * Math.PI) / 180 + ((sign * p.fixed) / p.wheel) * omega * t;
    const ratio2 = 1 + p.reach ** 2 + 2 * sign * p.reach * Math.cos(beta);
    return (p.fixed + sign * p.wheel) * omega * Math.sqrt(Math.max(0, ratio2));
  }
  const { ax, ay, bx, by, x, y } = linkageReference(p, t, 0);
  const vx = (-ay * Math.PI) / 2,
    vy = (ax * Math.PI) / 2;
  const spinRate = -((bx - p.base) * vx + by * vy) / (by * (bx - ax) - (bx - p.base) * (by - ay));
  return Math.hypot(vx - spinRate * (y - ay), vy + spinRate * (x - ax));
}

// Tests the drawing's piecewise-linear approximation separately from constraint
// accuracy. The 960 Hz polygon is a convergence check, not exact arc length.
function chordStudy(p, points) {
  let length240Mm = 0,
    length960Mm = 0,
    maxMidpointErrorMm = 0;
  let maxCentralSpeedErrorMmPerSec = 0,
    peakReferenceMmPerSec = 0;
  for (let i = 0; i < frames; i++) {
    const a = points[i],
      b = points[i + 1];
    const v = referenceSpeed(p, i / 240);
    const dv = Math.abs(v - 120 * dist(points[(i + frames - 1) % frames], b));
    peakReferenceMmPerSec = Math.max(peakReferenceMmPerSec, v);
    maxCentralSpeedErrorMmPerSec = Math.max(maxCentralSpeedErrorMmPerSec, dv);
    let prev = a;
    length240Mm += dist(a, b);
    for (let j = 1; j <= 4; j++) {
      const point = j === 4 ? b : pose(p, (i + j / 4) / frames);
      length960Mm += dist(prev, point);
      prev = point;
      if (j === 2) {
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        maxMidpointErrorMm = Math.max(maxMidpointErrorMm, dist(point, mid));
      }
    }
  }
  return {
    length240Mm,
    length960Mm,
    maxMidpointErrorMm,
    peakReferenceMmPerSec,
    maxCentralSpeedErrorMmPerSec,
    relativeLengthDifference: Math.abs(length960Mm - length240Mm) / length960Mm,
  };
}

function measure(name, p) {
  const bar = p.kind === 'linkage';
  const reference = bar ? linkageReference : rollingReference;
  const trace = sample(p),
    second = sample({ ...p });
  assert.equal(trace.turns, bar ? 4 : closure(p));
  assert.equal(trace.duration, 16);
  assert.equal(trace.hz, 240);
  assert.equal(trace.points.length, frames + 1);
  const max = {
    geometryMm: 0,
    referenceMm: 0,
    clockSec: 0,
    repeatMm: 0,
    closureMm: maxJointDistance(trace.points[0], trace.points[frames]),
  };
  if (!bar) Object.assign(max, { contactVelocityMmPerSec: 0, gearAngleRad: 0 });
  for (let i = 0; i <= frames; i++) {
    const a = trace.points[i],
      t = i / 240;
    assert.ok(Object.values(a).every(Number.isFinite));
    max.clockSec = Math.max(max.clockSec, Math.abs(t - a.t));
    max.repeatMm = Math.max(max.repeatMm, maxJointDistance(a, second.points[i]));
    const delta = i % 2 ? 7.25 : -8.75;
    max.referenceMm = Math.max(
      max.referenceMm,
      maxJointDistance(a, reference(p, t, 0)),
      dist(nib(p, a, delta), reference(p, t, delta)),
    );
    if (bar) {
      assert.ok((p.base - a.ax) * (a.by - a.ay) + a.ay * (a.bx - a.ax) > 0, 'branch flip');
      max.geometryMm = Math.max(
        max.geometryMm,
        Math.abs(Math.hypot(a.ax, a.ay) - p.crank),
        Math.abs(Math.hypot(a.bx - a.ax, a.by - a.ay) - p.rod),
        Math.abs(Math.hypot(a.bx - p.base, a.by) - p.rocker),
        Math.hypot(a.ax + p.rod * Math.cos(a.spin) - a.bx, a.ay + p.rod * Math.sin(a.spin) - a.by),
      );
    } else {
      const contactSign = p.kind === 'inside' ? 1 : -1;
      max.geometryMm = Math.max(
        max.geometryMm,
        Math.abs(Math.hypot(a.bx, a.by) - p.fixed),
        Math.abs(Math.hypot(a.bx - a.ax, a.by - a.ay) - p.wheel),
        Math.abs(Math.hypot(a.x - a.ax, a.y - a.ay) - p.wheel * p.reach),
      );
      max.gearAngleRad = Math.max(
        max.gearAngleRad,
        Math.abs(a.spin - a.theta + ((contactSign * p.fixed) / p.wheel) * a.theta),
      );
      if (i % 16 === 0)
        max.contactVelocityMmPerSec = Math.max(max.contactVelocityMmPerSec, estimateSlip(p, a));
      if (name === 'tusi')
        max.referenceMm = Math.max(
          max.referenceMm,
          Math.hypot(a.x - 72 * Math.cos((tau * t) / 16), a.y),
        );
    }
  }
  for (const [metric, value] of Object.entries(max)) {
    assert.ok(value <= thresholds[metric], name + ' ' + metric + ' = ' + value);
  }
  // Rewinding or jumping beyond the first loop must preserve the local frame.
  assert.ok(maxJointDistance(pose(p, -0.25), pose(p, 2.75)) < thresholds.closureMm);
  const interpolation = chordStudy(p, trace.points);
  assert.ok(
    Math.abs(midpointError(p, trace) - interpolation.maxMidpointErrorMm) < thresholds.referenceMm,
  );
  return { params: p, turns: trace.turns, max, interpolation };
}

function grid() {
  let accepted = 0,
    rejected = 0;
  for (const kind of ['inside', 'outside']) {
    for (let fixed = 36; fixed <= 144; fixed++) {
      for (let wheel = 12; wheel <= 84; wheel++) {
        const p = { kind, fixed, wheel, reach: 1, phase: 0 };
        const n = closure(p);
        const valid = (kind === 'outside' || fixed - wheel >= 6) && n <= 16 && (n * fixed) / wheel <= 48;
        if (valid) {
          assert.equal(validate(p), p);
          const edge = pose(p, 1);
          assert.ok(Math.abs(edge.theta - n * tau) < thresholds.gearAngleRad);
          assert.ok(Math.abs(edge.spin / tau - Math.round(edge.spin / tau)) < thresholds.gearAngleRad);
          accepted++;
        } else {
          assert.throws(() => validate(p), RangeError);
          rejected++;
        }
      }
    }
  }
  return { accepted, rejected };
}

function diagnostics() {
  const errors = [
    [null, 'PARAMETERS'],
    [[], 'PARAMETERS'],
    [{ kind: 'other' }, 'KIND'],
    [{ kind: 'inside' }, 'MISSING'],
    [{ ...inside, points: [] }, 'UNKNOWN'],
    [JSON.parse('{"kind":"inside","fixed":84,"wheel":36,"reach":1,"phase":0,"__proto__":1}'), 'UNKNOWN'],
    [{ ...inside, wheel: 79 }, 'FIT'],
    [{ ...inside, fixed: 83 }, 'CYCLE'],
    [{ ...outside, wheel: '30' }, 'RANGE'],
    [{ ...inside, wheel: 25.5 }, 'RANGE'],
    [{ ...inside, reach: 0 }, 'RANGE'],
    [{ ...inside, phase: 181 }, 'RANGE'],
    [{ ...inside, fixed: 145 }, 'RANGE'],
    [{ ...linkage, crank: NaN }, 'RANGE'],
    [{ ...linkage, offset: Infinity }, 'RANGE'],
    [{ ...linkage, along: 2 }, 'RANGE'],
    [{ ...linkage, rod: 130 }, 'INNER_TOGGLE'],
    [{ ...linkage, rod: 50 }, 'OUTER_TOGGLE'],
    [{ ...linkage, rod: 50.49 }, 'OUTER_TOGGLE'],
    [{ ...linkage, rod: 49 }, 'OUTER_TOGGLE'],
  ];
  for (const [p, code] of errors) assert.throws(() => sample(p), { code });
  assert.throws(() => pose(inside, NaN), { code: 'TIME' });
  assert.throws(() => pose(inside, Number.MAX_VALUE), { code: 'OVERFLOW' });
  assert.throws(() => nib(linkage, pose(linkage, 0), Infinity), { code: 'OFFSET' });
  return {
    rejected: errors.length + 3,
    codes: [...new Set(errors.map((item) => item[1])), 'TIME', 'OVERFLOW', 'OFFSET'],
  };
}

function benchmark(params) {
  for (let i = 0; i < 10; i++) sample(params);
  const timings = [];
  for (let i = 0; i < 100; i++) {
    const t = performance.now();
    const trace = sample(params);
    timings.push(performance.now() - t);
    assert.equal(trace.points.length, frames + 1);
  }
  timings.sort((a, b) => a - b);
  assert.ok(timings[94] <= thresholds.sampleP95Ms, 'sampling p95 ' + timings[94]);
  return { sampleP50Ms: timings[49], sampleP95Ms: timings[94], slowestMs: timings[99] };
}

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const evidence = {
  measuredUtc: new Date().toISOString(),
  runtime: { node: process.version, platform: os.platform(), arch: os.arch(), cpu: os.cpus()[0].model },
  sha256: { solver: sha256(require.resolve('../src/motion.ts')), test: sha256(__filename) },
  thresholds,
  pointsPerTrace: frames + 1,
  grid: grid(),
  diagnostics: diagnostics(),
  tests: Object.fromEntries(Object.entries(cases).map(([name, p]) => [name, measure(name, p)])),
  sampling: {
    warmup: 10,
    repetitions: 100,
    inside: benchmark(inside),
    outside: benchmark(outside),
    linkage: benchmark(linkage),
  },
};
if (process.argv.includes('--write')) {
  const file = path.resolve(__dirname, '../evidence/motion-test.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(evidence, null, 2) + '\n');
}
console.log(
  'Motion PASS',
  Object.keys(cases).length,
  'traces;',
  evidence.grid,
  evidence.diagnostics.rejected,
  'diagnostics;',
  evidence.sampling,
);
