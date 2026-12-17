'use strict';
// Product defaults, not just the solver's examples. Output is JSON on stdout.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { KWork, KMotion, KArt, KMusic, KAnalysis } = require('../core.cjs');
// Frozen AFTER the distance-tie correction. The earlier TS migration parity
// and the original hashes remain in evidence/migration.json and audio-before.
const baseline = {
  node: 'v24.24.0',
  inside: 'a95e1dd3893bcf5ba5cecaddcf3d39f3c018ca6385bfe76fd808ed3168369cd1',
  outside: 'f85d2a443f1aaa40abd423c7e0018a328214d49520c1ed584cb70e96b9938f66',
  linkage: '4e940149223960c9144767a66c0e8db1fd305f8e1cb8856b539d3bf062c071e3',
};
const oldRuns = {
  inside: 'de613cdea9b2719b529b3b2c56f044a7a5c50d9defeb09ca830a97b30abcb35e',
  outside: '06931cd6702148c23f9ee63e05dc0f9ce77729bc4dab6984ce27d5528b90d5cd',
  linkage: '330bbeccf6a3014a970cadb58845df28dc464a26abcfa5a5e831b503744e22e3',
};
const hash = (value) => createHash('sha256').update(value).digest('hex');
const hashJSON = (obj) => hash(JSON.stringify(obj));
const tau = Math.PI * 2,
  hz = 240,
  T = 16,
  N = T * hz;
const { hypot, abs, max, min, sin, cos, PI } = Math;
const limits = {
  geometryMm: 1e-7,
  repeatMm: 1e-9,
  relativePeak: 0.002,
  valleyTicks: 2,
  warnMidpointMm: 0.2,
  bytes: 32768,
  maxEvents: 48,
  onsetTicks: 1,
  minRms: 0.005,
  maxPeak: 1,
};
const dist = (a, b) => hypot(a.x - b.x, a.y - b.y);
const jointDelta = (a, b) =>
  max(dist(a, b), hypot(a.ax - b.ax, a.ay - b.ay), hypot(a.bx - b.bx, a.by - b.by));
const within = (value, tolerance, name) => assert(value <= tolerance, name + ' = ' + value);

// Close by counting tooth coincidences, then solve the bar from the opposite
// ground pivot or the gear from its two independent angular frequencies.
function geometry({ recipe, recording, analysis }, repeat) {
  const p = recipe.motion,
    bar = p.kind === 'linkage',
    points = recording.points;
  let turns = 4;
  if (!bar) for (turns = 1; turns <= p.wheel; turns++) if ((turns * p.fixed) % p.wheel === 0) break;
  assert.equal(recording.turns, turns);
  assert.equal(points.length, N + 1);
  assert.equal(analysis.frames.length, N + 1);
  assert.equal(recording.duration, T);
  assert.equal(recording.hz, hz);
  assert(!analysis.fallback && analysis.events.length > 0 && analysis.events.length <= limits.maxEvents);
  const sign = p.kind === 'inside' ? -1 : 1;
  const omega = (tau * turns) / T;
  function reference(t) {
    const theta = omega * t;
    if (bar) {
      const ax = p.crank * cos(theta),
        ay = p.crank * sin(theta),
        d = hypot(ax - p.base, ay);
      const beta =
        Math.atan2(ay, ax - p.base) -
        Math.acos((p.rocker ** 2 + d * d - p.rod ** 2) / (2 * d * p.rocker));
      const bx = p.base + p.rocker * cos(beta),
        by = p.rocker * sin(beta),
        q = Math.atan2(by - ay, bx - ax);
      return {
        ax,
        ay,
        bx,
        by,
        x: ax + p.along * p.rod * cos(q) - p.offset * sin(q),
        y: ay + p.along * p.rod * sin(q) + p.offset * cos(q),
      };
    }
    const bx = p.fixed * cos(theta),
      by = p.fixed * sin(theta);
    const ax = bx + sign * p.wheel * cos(theta),
      ay = by + sign * p.wheel * sin(theta);
    const q = theta + ((sign * p.fixed) / p.wheel) * theta + (p.phase * PI) / 180;
    return { ax, ay, bx, by, x: ax + p.wheel * p.reach * cos(q), y: ay + p.wheel * p.reach * sin(q) };
  }
  let referenceMm = 0,
    geometryMm = 0,
    repeatMm = 0,
    segmentMm = 0,
    midpointMm = 0;
  for (let i = 0; i <= N; i++) {
    const a = points[i],
      b = points[i + 1],
      f = analysis.frames[i];
    assert(Object.values(a).every(Number.isFinite) && Object.values(f).every(Number.isFinite));
    within(abs(i / hz - a.t), 1e-12, 'time');
    assert.equal(a.t, f.t);
    assert.equal(a.x, f.x);
    assert.equal(a.y, f.y);
    referenceMm = max(referenceMm, jointDelta(a, reference(i / hz)));
    repeatMm = max(repeatMm, jointDelta(a, repeat.recording.points[i]));
    const ab = hypot(a.bx - a.ax, a.by - a.ay);
    if (bar) {
      geometryMm = max(
        geometryMm,
        abs(hypot(a.ax, a.ay) - p.crank),
        abs(ab - p.rod),
        abs(hypot(a.bx - p.base, a.by) - p.rocker),
      );
      segmentMm = max(segmentMm, jointDelta(a, points[i % (N / 4)]));
    } else {
      geometryMm = max(
        geometryMm,
        abs(hypot(a.bx, a.by) - p.fixed),
        abs(ab - p.wheel),
        abs(hypot(a.x - a.ax, a.y - a.ay) - p.reach * p.wheel),
      );
    }
    if (i < N)
      midpointMm = max(
        midpointMm,
        dist(reference((i + 0.5) / hz), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
      );
  }
  const closureMm = jointDelta(points[0], points[N]);
  within(max(geometryMm, referenceMm, closureMm), limits.geometryMm, 'geometry');
  within(max(repeatMm, segmentMm), limits.repeatMm, 'repeat');
  within(
    abs(midpointMm - KMotion.midpointError(p, recording)),
    limits.geometryMm,
    'midpoint diagnostic',
  );
  const result = {
    turns,
    samples: points.length,
    events: analysis.events.length,
    geometryMm,
    referenceMm,
    closureMm,
    repeatMm,
    midpointMm,
    peakMmPerSec: analysis.stats.peak,
  };
  if (bar) {
    assert(midpointMm < limits.warnMidpointMm);
    return { ...result, segmentMm };
  }
  // |v|^2/(omega*r)^2 = 1 + reach^2 + 2 sign reach cos(phase + sign*fixed/wheel*theta).
  const analyticPeak = (p.fixed + sign * p.wheel) * omega * (1 + p.reach);
  const relativePeak = abs(analysis.stats.peak / analyticPeak - 1);
  const valleys = (turns * p.fixed) / p.wheel;
  assert.equal(analysis.events.length, valleys);
  const shift = (sign < 0 ? 0 : 0.5) - (sign * p.phase) / 360;
  let valleyTicks = 0;
  for (let j = 0; j < valleys; j++) {
    const target = (((j + shift + valleys) % valleys) * N) / valleys;
    const nearest = min(...analysis.events.map((e) => min(abs(e.i - target), N - abs(e.i - target))));
    valleyTicks = max(valleyTicks, nearest);
  }
  within(relativePeak, limits.relativePeak, 'peak');
  within(valleyTicks, limits.valleyTicks, 'valley');
  return { ...result, analyticPeak, relativePeak, valleys, valleyTicks };
}

function svgStats(svg) {
  assert(/^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svg) && svg.endsWith('</svg>'));
  assert(!/NaN|Infinity|undefined|null|<script|onload=|javascript:/i.test(svg));
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map((m) => m[1]);
  assert(paths.length > 0 && paths.every((d) => /^M[-+\d.]/.test(d) && d.endsWith('Z')));
  return {
    bytes: Buffer.byteLength(svg),
    paths: paths.length,
    circles: (svg.match(/<circle\b/g) || []).length,
    shapeSha256: hashJSON(paths),
    sha256: hash(svg),
  };
}
function visual(run, repeat) {
  const w = run.recipe,
    k = w.motion.kind,
    plate = KArt.plate(run);
  let vertices = 0;
  for (const line of plate.lines) {
    assert(line.a.length % 2 === 0 && line.a.length > 2 && line.a.every(Number.isFinite));
    assert(line.width > 0 && line.alpha >= 0 && line.alpha <= 1);
    vertices += line.a.length / 2;
  }
  const textile = svgStats(KArt.svg(plate)),
    signature = svgStats(KArt.signature(run));
  assert.equal(textile.paths, plate.lines.length);
  assert.equal(textile.circles, plate.dots.length);
  assert.equal(hash(KArt.svg(KArt.plate(repeat))), textile.sha256);
  assert.equal(hash(KArt.signature(repeat)), signature.sha256);
  const patch = k === 'linkage' ? { offset: -34 } : { reach: k === 'inside' ? 1.24 : 0.7 };
  const changed = KWork.run(KWork.edit(w, 'motion', patch));
  const changedTextile = svgStats(KArt.svg(KArt.plate(changed)));
  const changedSignature = svgStats(KArt.signature(changed));
  assert.notEqual(changedTextile.shapeSha256, textile.shapeSha256);
  assert.notEqual(changedSignature.shapeSha256, signature.shapeSha256);
  const ink = KWork.run(KWork.edit(w, 'art', { ink: 0.1 }));
  const width = KWork.run(KWork.edit(w, 'art', { width: 0.25 }));
  assert.notEqual(svgStats(KArt.signature(ink)).shapeSha256, signature.shapeSha256);
  assert.notEqual(svgStats(KArt.svg(KArt.plate(width))).shapeSha256, textile.shapeSha256);
  assert.equal(hashJSON(ink.recording), hashJSON(run.recording));
  assert.equal(hashJSON(width.score), hashJSON(run.score));
  return {
    vertices,
    textile,
    signature,
    patch,
    changedTextile,
    changedSignature,
    reproducible: true,
    inkAndWidthRespond: true,
  };
}

function audio({ recipe, analysis, score }) {
  const prior = { sha256: baseline[recipe.motion.kind] };
  const fixture = require('../examples/' + recipe.motion.kind + '.json');
  assert.deepEqual(fixture.motion, recipe.motion);
  assert.deepEqual(fixture.music, recipe.music);
  const calls = score.notes.filter((n) => n.role === 'call');
  assert.equal(calls.length, analysis.events.length);
  const onsetTicks = max(...analysis.events.map((e, i) => abs(e.t - calls[i].t) * hz));
  within(onsetTicks, limits.onsetTicks, 'audio alignment');
  const pcm = KMusic.render(score);
  let energy = 0,
    peak = 0;
  for (const channel of [pcm.left, pcm.right]) {
    assert.equal(channel.length, pcm.rate * T);
    for (const v of channel) {
      energy += v * v;
      peak = max(peak, abs(v));
    }
  }
  const rms = Math.sqrt(energy / (2 * pcm.left.length));
  assert(Number.isFinite(rms) && rms > limits.minRms && peak <= limits.maxPeak);
  const wavSha256 = hash(KMusic.wav(pcm));
  return {
    notes: score.notes.length,
    calls: calls.length,
    onsetTicks,
    rate: pcm.rate,
    rms,
    peak,
    wavSha256,
    beforeSha256: prior.sha256,
    match: wavSha256 === prior.sha256,
  };
}

function check(kind) {
  const recipe = KWork.defaults(kind),
    txt = JSON.stringify(recipe);
  const parsed = KWork.parse('\uFEFF' + txt);
  assert.deepEqual(parsed, recipe);
  const run = KWork.run(recipe),
    repeat = KWork.run(parsed),
    runSha256 = hashJSON(run);
  assert.equal(hashJSON(repeat), runSha256);
  const physical = geometry(run, repeat),
    sound = audio(run),
    graphics = visual(run, repeat);
  assert.equal(hashJSON(run), runSha256, 'render mutated the run');
  return {
    kind,
    runSha256,
    beforeSha256: oldRuns[kind],
    match: runSha256 === oldRuns[kind],
    physical,
    sound,
    graphics,
  };
}

function diagnostics() {
  const w = KWork.defaults(),
    bar = KWork.defaults('linkage'),
    txt = JSON.stringify(w);
  const atLimit = txt.padEnd(limits.bytes);
  assert.deepEqual(KWork.parse(atLimit), w);
  const rejected = [];
  function reject(label, fn, pattern) {
    assert.throws(fn, pattern, label);
    rejected.push(label);
  }
  const parse = (obj) => () => KWork.parse(JSON.stringify(obj));
  reject('oversize', () => KWork.parse(atLimit + ' '), /32 KiB/);
  reject('utf8 byte limit', () => KWork.parse(atLimit.slice(0, -1) + '潮'), /32 KiB/);
  reject('invalid syntax', () => KWork.parse(txt.slice(0, -1)), /JSON/);
  reject('wrong root', parse([]), /作品/);
  reject('unknown version', parse({ ...w, version: 'future' }), /版本/);
  reject('forged recording', parse({ ...w, recording: { points: [] } }), /作品/);
  reject('extra key', () => KWork.parse(txt.replace('{', '{"__proto__":{},')), /作品/);
  reject('missing keys', parse({ ...w, art: {} }), /织纹/);
  reject('clock override', parse({ ...w, clock: { ...w.clock, hz: 480 } }), /时基/);
  reject('bad mechanism', parse({ ...w, motion: { kind: 'invalid' } }), { code: 'KIND' });
  reject('gear fit', () => KWork.edit(w, 'motion', { fixed: 60, wheel: 58 }), { code: 'FIT' });
  reject('fractional teeth', () => KWork.edit(w, 'motion', { wheel: 27.1 }), { code: 'RANGE' });
  reject('cycle budget', () => KWork.edit(w, 'motion', { wheel: 29 }), { code: 'CYCLE' });
  reject('inner toggle', () => KWork.edit(bar, 'motion', { rod: 130 }), { code: 'INNER_TOGGLE' });
  reject('outer toggle', () => KWork.edit(bar, 'motion', { rod: 50.49 }), { code: 'OUTER_TOGGLE' });
  reject('extra parameter', () => KWork.edit(w, 'motion', { speed: 50 }), { code: 'UNKNOWN' });
  reject('clock edit', () => KWork.edit(w, 'clock', { hz: 120 }), /未知操作/);
  reject('array patch', () => KWork.edit(w, 'art', []), /未知操作/);
  reject('invalid palette', () => KWork.edit(w, 'art', { palette: 'bogus' }), /色版/);
  reject('nonfinite ink', () => KWork.edit(w, 'art', { ink: NaN }), /越界/);
  reject('invalid method', () => KWork.edit(w, 'music', { method: 'bogus' }), /作曲/);
  reject('noninteger transpose', () => KWork.edit(w, 'music', { transpose: 0.1 }), /越界/);
  assert.equal(JSON.stringify(w), txt);
  assert.deepEqual(bar, KWork.defaults('linkage'));
  const rec = KMotion.sample(w.motion),
    analyze = () => KAnalysis.analyze(rec);
  rec.points[N].x += 1;
  reject('open trajectory', analyze, /不闭合/);
  rec.points[1].t = 0;
  reject('time mismatch', analyze, /时间/);
  rec.points.pop();
  reject('missing endpoint', analyze, /末点/);
  const stress = KWork.edit(bar, 'motion', {
    base: 65.5,
    crank: 65,
    rod: 100,
    rocker: 100,
    along: -0.5,
    offset: -120,
  });
  const midpointMm = KMotion.midpointError(stress.motion, KWork.run(stress).recording);
  assert(midpointMm > limits.warnMidpointMm);
  return {
    rejected,
    rejectedCount: rejected.length,
    acceptedBytes: Buffer.byteLength(atLimit),
    stress: { motion: stress.motion, midpointMm, warningExpected: true },
  };
}

const rows = Object.keys(oldRuns).map(check);
const referenceMatch = rows.every((r) => r.match && r.sound.match);
// Only freeze exact bytes on the original local runtime. The geometric and
// audio tolerances above remain mandatory on other platforms.
const compareBytes =
  process.version === baseline.node && process.platform === 'win32' && process.arch === 'x64';
if (compareBytes)
  assert(referenceMatch, 'Default run or WAV differs from the corrected reference build');
assert.equal(new Set(rows.map((r) => r.graphics.signature.shapeSha256)).size, rows.length);
assert.equal(new Set(rows.map((r) => r.graphics.textile.shapeSha256)).size, rows.length);
const result = {
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  coreSha256: hash(readFileSync(require.resolve('../core.cjs'))),
  limits,
  compareBytes,
  referenceMatch,
  diagnostics: diagnostics(),
  rows,
};
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
