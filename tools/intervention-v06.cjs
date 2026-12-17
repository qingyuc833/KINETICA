'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const core = require('../workshop-core.cjs');
process.chdir(path.resolve(__dirname, '..'));
const stats = {},
  dir = 'output/v06/';
const mean = (a) => a.reduce((m, n) => m + n, 0) / a.length;
const h = (b) => crypto.createHash('sha256').update(b).digest('hex');
const read = (n) => JSON.parse(fs.readFileSync('examples/v06/' + n + '.json', 'utf8'));
for (const key of ['iris', 'meeting', 'relay', 'tide', 'bench', 'manual', 'crane']) {
  const s = read(key),
    r = core.run(s);
  const off = core.run(core.apply(s, { op: 'style', patch: { meet: false } }));
  assert.deepEqual(r.tracks, off.tracks);
  assert.deepEqual(
    r.score.notes.filter((n) => !n.partner),
    off.score.notes,
  );
  const notes = r.score.notes.filter((n) => n.partner),
    matches = [],
    control = [];
  for (const n of notes) {
    const p = r.pairs.find((p) => p.a === n.pen && p.b === n.partner);
    const [a, b] = [n.pen, n.partner].map((id) => r.tracks.find((t) => t.id === id).raw);
    const distance = (i) => (core.dist(a[i], b[i]) - p.near) / (p.far - p.near);
    matches.push(distance(n.sourceIndex));
    for (let j = 1; j <= 31; j++)
      control.push(distance((n.sourceIndex + Math.round((j * core.N) / 32)) % core.N));
  }
  const products = {
    'scene.json': s,
    'score.json': r.score,
    'art.svg': core.print(r),
    'signature.svg': core.monogram(r),
    'analysis.json': core.reports(r),
    'raw.json': core.raw(r),
    'music.wav': core.KMusic.wav(core.KMusic.render(r.score)),
  };
  for (const [name, data] of Object.entries(products)) {
    assert.equal(
      require('./reference-hashes.json')[dir + key + '/' + name],
      h(typeof data === 'string' || ArrayBuffer.isView(data) ? data : JSON.stringify(data)),
      key + '/' + name,
    );
  }
  stats[key] = {
    events: matches.length,
    meanRelativeDistance: matches.length ? mean(matches) : null,
    meanShiftedDistance: matches.length ? mean(control) : null,
    sameAllSevenFiles: true,
    at4s: {
      d: core.dist(r.tracks[0].raw[960], r.tracks[1].raw[960]),
      bloom: notes.some((n) => n.sourceIndex === 960),
    },
  };
}
assert.ok(stats.meeting.at4s.bloom && !stats.iris.at4s.bloom);
const five = core.example('iris');
five.pens.push(
  core.pen('P3', 'B', 2, 0.65),
  core.pen('P4', 'C', 3, 1, 3),
  core.pen('P5', 'D', 4, 0.55, 12),
);
const r = core.run(five);
assert.equal(r.pairs.length, 10);
assert.equal(new Set(r.score.notes.map((n) => n.pen)).size, 5);
assert.throws(() => core.apply(five, { op: 'add', item: core.pen('P6', 'B') }), /上限/);
const result = {
  purpose: 'Structural control only. No listener ratings.',
  works: stats,
  largestEnsemble: {
    pens: 5,
    pairs: r.pairs.length,
    notes: r.score.notes.length,
    samples: core.KMusic.render(r.score).left.length,
  },
};
fs.mkdirSync('evidence/v06', { recursive: true });
fs.writeFileSync('evidence/v06/intervention.json', JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
