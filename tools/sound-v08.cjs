'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const crypto = require('node:crypto');
const { compose, render, simulate, preset, start, other } = require('../resonance-core.cjs');
const report = { works: {}, causality: [], negatives: {} };
const channels = ['left', 'right'];
const signature = (pcm) => crypto.createHash('sha256').update(pcm.left).update(pcm.right).digest('hex');
const combine = (p, k = []) => compose(p, simulate(p, k), k);

function audit(p, frames, notes) {
  let t = 0;
  const counts = { bass: 0, pass: 0, release: 0, turn: 0 };
  const last = [-100, -100, -100];
  for (const n of notes) {
    assert.ok(n.time >= t && n.time < 16 && n.level > 0 && n.level <= 1);
    t = n.time;
    const frame = Math.round(n.time * 240);
    assert.equal(n.time, frame / 240);
    const prev = frames[frame - 1],
      cur = frames[frame],
      w = 'w' + n.bob,
      q = 'q' + n.bob;
    counts[n.kind]++;
    if (n.kind === 'bass') {
      assert.ok(notes.some((m) => m.time === t && m.bob === n.bob && m.kind !== 'bass'));
      continue;
    }
    assert.ok(frame - last[n.bob] >= 42);
    last[n.bob] = frame;
    assert.ok(n.bob === 1 ? n.pan < 0 : n.pan > 0);
    if (n.kind === 'turn') assert.ok(prev[w] * cur[w] <= 0 && prev[w] !== 0);
    else if (n.kind === 'release') assert.ok(frame === 1 && Math.abs(cur[w]) > 1e-7);
    else if (n.kind === 'pass') {
      assert.ok(Math.abs(cur[q] - prev[q]) < Math.PI);
      assert.ok(Math.sin(cur[q]) * Math.sin(prev[q]) <= 0 && Math.cos(cur[q]) > 0);
    } else assert.fail('unsupported trigger');
  }
  const pcm = render(notes),
    bytes = signature(pcm);
  assert.equal(bytes, signature(render(combine(p))));
  let sum = 0,
    peak = 0;
  for (const c of channels) {
    assert.equal(pcm[c].length, pcm.rate * 16);
    assert.ok(pcm[c][0] === 0 && pcm[c].at(-1) === 0);
    for (const x of pcm[c]) {
      sum += x * x;
      peak = Math.max(peak, Math.abs(x));
    }
  }
  const rms = Math.sqrt(sum / (2 * pcm.left.length));
  assert.ok(rms > 0.01 && peak < 0.9);
  return { count: notes.length, counts, rms, peak, pcmFloat32SHA256: bytes };
}

for (const rig of ['twins', 'butterfly']) {
  const p = preset(rig),
    ctrl = other(start(rig)),
    f = simulate(p),
    g = simulate(ctrl);
  const na = compose(p, f),
    nb = compose(ctrl, g);
  const a = audit(p, f, na),
    b = audit(ctrl, g, nb);
  const original = render(na),
    alt = render(nb);
  assert.notEqual(a.pcmFloat32SHA256, b.pcmFloat32SHA256);
  const firstChange = na.findIndex((n, i) =>
    ['kind', 'midi', 'bob', 'time'].some((key) => n[key] !== nb[i]?.[key]),
  );
  assert.ok(firstChange >= 0);
  const result = { a, b, firstDiscreteScoreDifference: { a: na[firstChange], b: nb[firstChange] } };
  if (rig === 'twins') {
    assert.ok(nb.every((n) => n.bob === 1));
    // One-second windows around the energy handoffs of this preset.
    result.balance = [0, 3.2, 6.9, 10.4, 14.1].map((from, index) => {
      let l = 0,
        r = 0;
      const begin = Math.round(from * original.rate),
        end = begin + original.rate;
      for (let i = begin; i < end; i++) {
        l += original.left[i] ** 2;
        r += original.right[i] ** 2;
      }
      const leftOverRightDb = 10 * Math.log10(l / r);
      assert.ok((index % 2 ? -1 : 1) * leftOverRightDb > 1);
      return { from, to: from + 1, leftOverRightDb };
    });
  } else {
    const diff = (from, to) => {
      let power = 0,
        error = 0;
      for (const c of channels)
        for (let i = from * original.rate; i < to * original.rate; i++) {
          power += original[c][i] ** 2;
          error += (original[c][i] - alt[c][i]) ** 2;
        }
      return Math.sqrt(error / power);
    };
    result.relativeWaveformDifference = { firstSecond: diff(0, 1), lastSecond: diff(15, 16) };
    assert.ok(diff(0, 1) < 0.01 && diff(15, 16) > 0.1);
  }
  report.works[rig] = result;
  // Put a late impulse exactly at a pre-existing note. Looking one frame
  // ahead to classify turns, or a global re-normalization, can spoil this.
  const frame = Math.round(240 * na.find((n) => n.kind === 'turn' && n.time > 10).time);
  const kicks = [{ frame, bob: 2, jx: 0.45, jy: -0.12 }],
    changed = combine(p, kicks);
  const earlier = (n) => n.time < frame / 240;
  assert.deepEqual(na.filter(earlier), changed.filter(earlier));
  assert.ok(changed.some((n) => n.kind === 'kick' && n.time === frame / 240 && n.bob === 2));
  for (const rate of [24000, 48000]) {
    const before = rate === 24000 ? original : render(na, rate);
    const after = render(changed, rate);
    const cutoff = frame * (rate / 240);
    assert.notEqual(signature(before), signature(after));
    for (const c of channels)
      assert.ok(
        Buffer.from(before[c].buffer, 0, 4 * cutoff).equals(Buffer.from(after[c].buffer, 0, 4 * cutoff)),
      );
    report.causality.push({
      rig,
      rate,
      frame,
      identicalPrefixSamplesPerChannel: cutoff,
      changedAfter: true,
    });
  }
}
const idle = { ...preset('twins'), a1: 0, a2: 0 };
assert.deepEqual(combine(idle), []);
assert.deepEqual(combine(idle, [{ bob: 1, frame: 3840, jx: 0.35, jy: 0 }]), []);
const late = render(combine(idle, [{ bob: 1, frame: 3600, jx: 0.35, jy: 0 }]));
for (const c of channels) {
  assert.ok(late[c].subarray(0, 15 * late.rate).every((x) => x === 0));
  assert.ok(late[c].subarray(15 * late.rate).some((x) => Math.abs(x) > 0.001));
}
assert.throws(() => render([{ time: 16, bob: 1, level: 1, midi: 50 }]));
assert.throws(() => render([{ time: 1, bob: 1, level: 1, midi: NaN }]));
report.negatives = {
  idleNoteCount: 0,
  terminalKickNoteCount: 0,
  earlySilenceSeconds: 15,
  invalidNotesRejected: 2,
};
const output = path.resolve(__dirname, '../evidence/v08');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'sound.json'), JSON.stringify(report, null, 2) + '\n');
console.log(
  'Sound passed: 4 scores, 4 exact PCM prefix checks, stereo exchange, late kick and silence.',
);
