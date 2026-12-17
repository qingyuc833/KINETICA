const { trial, start, loadSession, sampleCSV, other, HZ, END } = require('../resonance-core.cjs');
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const hash = (v) => crypto.createHash('sha256').update(v).digest('hex');
const evidence = {};
const dir = 'examples/v08/';

fs.mkdirSync('evidence/v08', { recursive: true });
for (const rig of ['twins', 'butterfly']) {
  const a = start(rig);
  const b = {
    ...a,
    kicks: [
      { frame: 3 * HZ, bob: 2, jx: 0.72, jy: 0 },
      { frame: 7 * HZ, bob: 1, jx: -0.3, jy: -0.125 },
    ],
  };
  const p = trial(a),
    q = trial(b);
  assert.deepEqual(
    Object.keys(a.params).filter((k) => other(a)[k] !== a.params[k]),
    [rig === 'twins' ? 'k' : 'a2'],
  );
  for (const id of ['a', 'b']) {
    assert.equal(q[id].length, END + 1);
    assert.deepEqual(p[id].slice(0, 3 * HZ), q[id].slice(0, 3 * HZ));
    assert.notDeepEqual(q[id][3 * HZ + 1], p[id][3 * HZ + 1]);
    assert.ok(q[id].every((v) => Object.values(v).every(Number.isFinite)));
  }
  for (const [suffix, session] of [
    ['', a],
    ['-gesture', b],
  ]) {
    const name = dir + rig + suffix + '.json';
    assert.deepEqual(JSON.parse(fs.readFileSync(name, 'utf8')), session);
    const copy = trial(loadSession(fs.readFileSync(name, 'utf8')));
    const csv = sampleCSV(copy);
    assert.equal(csv.split('\r\n').length, 3842);
    assert.equal(csv, sampleCSV(suffix ? q : p));
    const notes = { A: copy.notes, B: copy.notesB };
    assert.deepEqual(notes.A, (suffix ? q : p).notes);
    assert.deepEqual(notes.B, (suffix ? q : p).notesB);
    evidence[rig + suffix] = {
      file: name,
      samples: copy.a.length,
      A: copy.notes.length,
      B: copy.notesB.length,
      csvSha256: hash(csv),
      scoreSha256: hash(JSON.stringify(notes)),
    };
  }
  for (const bad of [
    { version: 1 },
    { kicks: [{ ...b.kicks[0], frame: -1 }] },
    { delta: 0 },
    { delta: 6 },
    { extra: true },
    { params: { ...a.params, g: 21 } },
    { kicks: new Array(65).fill(b.kicks[0]) },
  ]) {
    assert.throws(() => loadSession(JSON.stringify({ ...a, ...bad })));
  }
}
console.log(evidence);
fs.writeFileSync('evidence/v08/sessions.json', JSON.stringify(evidence, null, 2) + '\n');
