const { KWork, findRhythm } = require('../core.cjs');
const assert = require('node:assert/strict');
const results = [];
for (const kind of ['inside', 'outside', 'linkage'])
  for (const mode of ['minor', 'major'])
    for (let count = 3; count <= 24; count++) {
      const base = KWork.defaults(kind);
      const hit = findRhythm(base, count, mode);
      assert(hit && hit.tried <= 24);
      const r = KWork.run(KWork.parse(JSON.stringify(hit.recipe)));
      assert.equal(r.analysis.fallback, false);
      assert.equal(r.score.mode, mode);
      assert.equal(r.score.notes.filter((note) => note.role === 'call').length, count);
      assert.equal(r.analysis.events.length, count);
      assert.deepEqual(base, KWork.defaults(kind));
      const delta = Math.max(...r.analysis.events.map((e) => Math.abs(e.span - 16 / count)));
      assert(delta <= 1 / 240 + 1e-12);
      results.push({ kind, mode, count, tried: hit.tried, delta, motion: hit.recipe.motion });
    }
for (const n of [2, 25, NaN, 8.1]) assert.throws(() => findRhythm(KWork.defaults(), n, 'major'));
console.log(
  JSON.stringify(
    { maxTried: Math.max(...results.map((x) => x.tried)), passed: results.length, results },
    null,
    2,
  ),
);
