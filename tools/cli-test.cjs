'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { KWork, KArt, KMusic, KMotion } = require('../core.cjs');
const root = path.resolve(__dirname, '..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetica-cli-'));
const inside = 'examples/inside.json';
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const dir = path.join(temporary, 'output', 'inside');
const exported = (name) => path.join(dir, name);

function call(success, ...args) {
  const result = spawnSync(process.execPath, ['cli.cjs', ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30000,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, success ? 0 : 1, result.stderr || result.stdout);
  if (success) {
    assert.equal(result.stderr, '');
    return JSON.parse(result.stdout);
  }
  assert.equal(result.stdout, '');
  const failure = JSON.parse(result.stderr);
  assert.ok(failure.error && failure.code);
  return failure;
}

try {
  for (const kind of ['inside', 'outside', 'linkage']) {
    const work = call(true, 'init', kind);
    assert.deepEqual(work, KWork.defaults(kind));
    assert.deepEqual(work, read(path.join(root, 'examples', kind + '.json')));
  }
  const work = KWork.defaults('inside');
  const run = KWork.run(work);
  const facts = call(true, 'inspect', inside);
  assert.deepEqual(facts.stats, run.analysis.stats);
  assert.deepEqual(facts.events, run.analysis.events);
  assert.equal(facts.midpointErrorMm, KMotion.midpointError(work.motion, run.recording));
  assert.equal(facts.samples, 3841);
  const inverse = KWork.run(call(true, 'rhythm', inside, '9', 'minor'));
  assert.equal(inverse.analysis.events.length, 9);
  assert.equal(inverse.score.mode, 'minor');
  for (const [file, section, key, value] of [
    ['reverse', 'motion', 'reach', '1.18'],
    ['direct', 'music', 'method', 'direct'],
    ['scale', 'music', 'method', 'scale'],
  ]) {
    const edited = call(true, 'edit', inside, section, key, value);
    assert.deepEqual(edited, read(path.join(root, 'examples', file + '.json')));
  }
  const output = call(true, 'render', inside, dir);
  assert.equal(output.files.length, 7);
  assert.equal(call(false, 'render', inside, dir).code, 'EEXIST');
  assert.deepEqual(read(exported('work.json')), work);
  for (const [file, value] of [
    ['raw', run.recording],
    ['analysis', run.analysis],
    ['score', run.score],
  ]) {
    assert.deepEqual(read(exported(file + '.json')), JSON.parse(JSON.stringify(value)));
  }
  assert.equal(fs.readFileSync(exported('art.svg'), 'utf8'), KArt.svg(KArt.plate(run)));
  assert.equal(fs.readFileSync(exported('signature.svg'), 'utf8'), KArt.signature(run));
  assert.ok(fs.readFileSync(exported('music.wav')).equals(KMusic.wav(KMusic.render(run.score))));
  for (const args of [
    ['init', 'unknown'],
    ['rhythm', inside, '25', 'minor'],
    ['rhythm', inside, '7', 'other'],
    ['edit', inside, '__proto__', 'x', '1'],
    ['edit', inside, 'motion', 'reach', '1+1'],
    ['edit', inside, 'music', 'transpose', '3.5'],
    ['edit', inside, 'motion', 'wheel', '42.5'],
    ['edit', inside, 'art', 'palette', '<html>'],
  ]) {
    call(false, ...args);
  }
  const fixture = path.join(temporary, 'fixture.json');
  for (const bad of [
    Buffer.alloc(32769, 32),
    Buffer.from([255]),
    '{}',
    JSON.stringify({ ...work, raw: [] }),
  ]) {
    fs.writeFileSync(fixture, bad);
    call(false, 'inspect', fixture);
  }
  fs.writeFileSync(fixture, ('\uFEFF' + JSON.stringify(work)).padEnd(32766, ' '));
  assert.equal(fs.statSync(fixture).size, 32768);
  assert.deepEqual(call(true, 'inspect', fixture).recipe, work);
  console.log('CLI PASS: six recipes, full export parity, existing-directory protection, input limits');
} finally {
  // This process owns exactly the unique test directory created above.
  const resolved = path.resolve(temporary);
  if (
    path.dirname(resolved) === path.resolve(os.tmpdir()) &&
    /^kinetica-cli-[a-z0-9]{6}$/i.test(path.basename(resolved))
  ) {
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}
