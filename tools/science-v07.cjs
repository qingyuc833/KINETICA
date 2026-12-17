'use strict';
const fs = require('node:fs'),
  crypto = require('node:crypto'),
  path = require('node:path'),
  assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
const k = require('../workshop-core.cjs'),
  read = (p) => JSON.parse(fs.readFileSync(p, 'utf8')),
  h = (data) => crypto.createHash('sha256').update(data).digest('hex');
const baseline = require('./reference-hashes.json');
const report = { works: {}, damping: [] };
function health(r) {
  const m = k.KMusic.render(r.score);
  let peak = 0,
    square = 0;
  assert.equal(m.left.length, 512000);
  for (let i = 0; i < m.left.length; i++) {
    const l = m.left[i],
      a = m.right[i];
    square += l * l + a * a;
    peak = Math.max(peak, Math.abs(l), Math.abs(a));
  }
  const rms = Math.sqrt(square / (m.left.length * 2));
  assert.ok(peak <= 1 && rms > 0.005);
  assert.ok(Math.abs(m.left.at(-1)) < 1e-9 && Math.abs(m.right.at(-1)) < 1e-9);
  for (const note of r.score.notes) {
    const i = r.tracks.findIndex((t) => t.id === note.pen);
    assert.ok(i >= 0 && note.sourceIndex >= 0 && note.sourceIndex < 3840);
    assert.ok(Math.abs(note.t - r.tracks[i].raw[note.sourceIndex].t) < 1e-10);
    if (note.role === 'call' && note.eventIndex !== undefined)
      assert.equal(r.readings[i].events[note.eventIndex].i, note.sourceIndex);
  }
  return { peak, rms, notes: r.score.notes.length };
}
for (const key of ['bloom', 'halo', 'lyra', 'petal', 'clock']) {
  const s = read('examples/v07/' + key + '.json'),
    r = k.run(s);
  assert.equal(r.score.finite, true);
  assert.ok(r.diagnostics.residual <= 0.02);
  assert.ok(r.tracks.every((t) => t.raw.length === 3841 && t.raw.at(-1).t === 16));
  const d = health(r);
  for (const style of Object.keys(k.styles)) {
    const art = k.print(r, style);
    assert.ok(!art.includes('Z"') && !art.includes('NaN') && !art.includes('Infinity'));
  }
  const files = {
    'scene.json': s,
    'art.svg': k.print(r),
    'signature.svg': k.monogram(r),
    'music.wav': k.KMusic.wav(k.KMusic.render(r.score)),
    'score.json': r.score,
    'analysis.json': k.reports(r),
    'raw.json': k.raw(r),
  };
  for (const [name, data] of Object.entries(files)) {
    assert.equal(
      baseline['output/v07/' + key + '/' + name],
      h(typeof data === 'string' || ArrayBuffer.isView(data) ? data : JSON.stringify(data)),
      key + ' / ' + name,
    );
  }
  const perPen = r.tracks.map((t) => {
    const measured = k.measureTrace(t.raw, true);
    const maxV = Math.max(...measured.map((q, i) => Math.hypot(q.vx - t.raw[i].vx, q.vy - t.raw[i].vy)));
    assert.ok(maxV < 0.008);
    return { id: t.id, endpointGap: k.dist(t.raw[0], t.raw.at(-1)), maxVelocityDiff: maxV };
  });
  report.works[key] = { ...d, perPen, allSevenOutputsReproduced: true };
  for (const p of s.parts.filter(k.isDynamic)) {
    const ctrl = k.apply(s, { op: 'set', id: p.id, patch: { damping: 0 } }),
      b = k.run(ctrl);
    assert.deepEqual(
      b.tracks.map((t) => t.raw[0].x),
      r.tracks.map((t) => t.raw[0].x),
    );
    assert.deepEqual(
      b.tracks.map((t) => t.raw[0].y),
      r.tracks.map((t) => t.raw[0].y),
    );
    assert.notEqual(h(k.print(r)), h(k.print(b)));
    const first = r.diagnostics.dynamics.parts.find((q) => q.id === p.id),
      second = b.diagnostics.dynamics.parts.find((q) => q.id === p.id);
    assert.equal(first.start, second.start);
    report.damping.push({
      key,
      part: p.id,
      damping: p.damping,
      unit: first.unit,
      initial: first.start,
      withDamping: first.end,
      undamped: second.end,
      before: r.score.notes.length,
      after: b.score.notes.length,
    });
  }
}
const ref = k.run(k.example('halo')).score;
const note = { ...ref.notes[0], t: 15.65, duration: 1 };
const sound = k.KMusic.render({ ...ref, notes: [note] });
assert.equal(
  sound.left.slice(0, 15.65 * 32000).some((x) => x !== 0),
  false,
);
assert.equal(
  sound.right.slice(0, 15.65 * 32000).some((x) => x !== 0),
  false,
);
assert.equal(
  sound.left.slice(15.65 * 32000).some((x) => x !== 0),
  true,
);
report.noWrap = true;
const cycle = k.run(k.example('iris'));
assert.equal(cycle.score.finite, undefined);
assert.equal(h(k.print(cycle)), baseline['output/v06/iris/art.svg']);
let i = 0;
function pass() {
  const s = k.example('halo');
  s.parts[0].x = (i++ % 2) * 0.001;
  const a = performance.now();
  const r = k.run(s),
    b = performance.now();
  k.print(r);
  const c = performance.now();
  return { solve: b - a, svg: c - b };
}
for (let j = 0; j < 5; j++) pass();
const trials = Array.from({ length: 20 }, pass),
  p95 = (k) => trials.map((t) => t[k]).sort((a, b) => a - b)[18];
report.perf = {
  trials,
  method: 'Node, alternating 0.001 mm base translation, 5 warmups, 20 runs',
  solveP95: p95('solve'),
  svgP95: p95('svg'),
};
fs.mkdirSync('evidence/v07', { recursive: true });
fs.writeFileSync('evidence/v07/science.json', JSON.stringify(report, null, 2) + '\n');
console.log({
  works: Object.keys(report.works),
  dampingCases: report.damping.length,
  solveP95: report.perf.solveP95,
  svg: report.perf.svgP95,
  noWrap: report.noWrap,
});
