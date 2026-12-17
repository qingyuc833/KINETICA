// Run in the project root. Report goes to stdout, never to an input file.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');
const { performance } = require('node:perf_hooks');
const { KMusic, KWork } = require('../core.cjs');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const modules = {};
for (const name of ['motion', 'analysis', 'music', 'work']) {
  const path = join(__dirname, '..', 'src', name + '.ts');
  modules[name] = hash(fs.readFileSync(path));
}

function amplitude({ left, right, rate }) {
  assert.equal(rate, 32000);
  assert.equal(left.length, 16 * rate);
  assert.equal(left.length, right.length);
  let power = 0,
    peak = 0,
    maxStep = 0,
    seam = 0,
    derivativePower = 0;
  for (const channel of [left, right]) {
    seam = Math.max(seam, Math.abs(channel[0] - channel.at(-1)));
    for (let i = 0; i < channel.length; i++) {
      const v = channel[i];
      power += v * v;
      peak = Math.max(peak, Math.abs(v));
      if (i) {
        const delta = v - channel[i - 1];
        derivativePower += delta * delta;
        maxStep = Math.max(maxStep, Math.abs(delta));
      }
    }
  }
  const rms = Math.sqrt(power / (left.length * 2));
  assert.ok(Number.isFinite(rms) && rms > 0.005 && peak <= 1);
  // Diagnostic only. A finite difference at wraparound need not equal zero.
  return { rms, peak, seam, maxStep, relativeDerivative: Math.sqrt(derivativePower / power) };
}

function checkRecipe(recipe) {
  const { score, analysis } = KWork.run(recipe);
  const start = performance.now();
  const pcm = KMusic.render(score);
  const renderMs = performance.now() - start;
  const stats = amplitude(pcm);
  const bytes = Buffer.from(KMusic.wav(pcm));
  assert.equal(bytes.length, 2048044);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
  assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), 2);
  assert.equal(bytes.readUInt32LE(24), pcm.rate);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
  for (const k of [0, 4096, 204802, pcm.left.length - 1]) {
    assert.equal(bytes.readInt16LE(44 + k * 4), Math.round(pcm.left[k] * 32767) || 0);
    assert.equal(bytes.readInt16LE(46 + k * 4), Math.round(pcm.right[k] * 32767) || 0);
  }
  let onsetErrorFrames = null;
  const sha256 = hash(bytes);
  if (score.method === 'phrase') {
    const calls = score.notes.filter((a) => a.role === 'call');
    assert.equal(calls.length, analysis.events.length);
    onsetErrorFrames = Math.max(
      ...calls.map((note, i) => {
        assert.equal(note.eventIndex, i);
        assert.equal(note.sourceIndex, analysis.events[i].i);
        return Math.abs(note.t - analysis.events[i].t) * analysis.hz;
      }),
    );
    assert.ok(onsetErrorFrames <= 1);
    const repeated = KWork.run(JSON.parse(JSON.stringify(recipe)));
    assert.equal(hash(KMusic.wav(KMusic.render(repeated.score))), sha256);
  } else {
    assert.equal(score.notes.length, 32);
    if (score.method === 'scale') assert.ok(score.notes.every((a) => Number.isInteger(a.midi)));
  }
  return {
    motion: recipe.motion,
    music: recipe.music,
    mode: score.mode,
    turnMean: score.turnMean,
    eventCount: analysis.events.length,
    noteCount: score.notes.length,
    onsetErrorFrames,
    renderMs,
    ...stats,
    sha256,
  };
}

const rows = [];
for (const kind of ['inside', 'outside', 'linkage']) {
  const work = KWork.defaults(kind);
  for (const method of ['phrase', 'direct', 'scale']) {
    rows.push(checkRecipe(KWork.edit(work, 'music', { method })));
  }
}
const base = KWork.defaults('inside');
const alternate = KWork.edit(base, 'motion', { reach: 1.18 });
const alt = checkRecipe(alternate);
assert.notEqual(alt.sha256, rows[0].sha256);
rows.push(alt);
const muted = checkRecipe(KWork.edit(base, 'music', { tone: 0 }));
const bright = checkRecipe(KWork.edit(base, 'music', { tone: 1 }));
assert.ok(bright.relativeDerivative > muted.relativeDerivative);
rows.push(muted, bright);
for (const transpose of [-12, 12]) {
  const edited = KWork.edit(base, 'music', { transpose });
  const original = KWork.run(base).score,
    modified = KWork.run(edited).score;
  for (const [i, note] of original.notes.entries()) {
    assert.equal(modified.notes[i].midi - note.midi, transpose);
    assert.equal(modified.notes[i].t, note.t);
  }
  rows.push(checkRecipe(edited));
}
const { analysis, score } = KWork.run(base);
for (const options of [{ method: 'bogus' }, { tone: NaN }, { transpose: 1.5 }, { transpose: 13 }]) {
  assert.throws(() => KMusic.score(analysis, options));
}
assert.throws(() => KMusic.render(score, 96000));
assert.throws(() => KMusic.render({ ...score, notes: Array(513).fill(score.notes[0]) }));
assert.throws(() => KMusic.render({ ...score, notes: [{ ...score.notes[0], midi: Infinity }] }));
assert.throws(() => KMusic.score({ ...analysis, events: [{ ...analysis.events[0], span: Infinity }] }));
process.stdout.write(JSON.stringify({ node: process.version, modules, rows }, null, 2) + '\n');
