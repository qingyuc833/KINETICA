'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { generate, score } = require('./cli.cjs');
const { onsets, releaseSide, predict, solve } = require('./baseline.cjs');
const { png, wav } = require('./media.cjs');
const { crossingFrames, observe } = require('../challenge-core.cjs');

function test(directory) {
  const root = path.join(directory, 'first');
  const copy = path.join(directory, 'copy');
  const other = path.join(directory, 'other');
  const key = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'private/manifest.json'), 'utf8'));
  assert.throws(() => generate(root, ''), /不得为空/);
  assert.throws(() => generate(root, null), /不得为空/);
  generate(root, 'fixture');
  assert.throws(() => generate(root, 'another'), /已存在/);
  generate(copy, 'fixture');
  generate(other, 'another');
  const manifest = key(root);
  assert.equal(manifest.seed, 'fixture');
  assert.equal(manifest.cases.length, 6);
  assert.deepEqual(key(copy), manifest);
  assert.deepEqual(fs.readdirSync(path.join(root, 'public')).sort(), ['control', 'quiz']);
  const media = (item, file) => {
    const group = item.kind === 'mirror' ? 'quiz' : 'control';
    return fs.readFileSync(path.join(root, 'public', group, item.token, file));
  };
  const files = ['question.txt', 'release.png', 'signal.wav'];
  const alternate = key(other);
  const quiz = manifest.cases.filter((item) => item.kind === 'mirror');
  const controls = manifest.cases.filter((item) => item.kind === 'control');
  assert.equal(quiz.length, 4);
  assert.equal(controls.length, 2);
  for (const item of manifest.cases) {
    const group = item.kind === 'mirror' ? 'quiz' : 'control';
    const relative = path.join('public', group, item.token);
    const dir = path.join(root, relative);
    assert.match(item.token, /^[a-f0-9]{24}$/);
    assert.deepEqual(fs.readdirSync(dir).sort(), files);
    const changed = alternate.cases.find((x) => x.id === item.id);
    assert.notEqual(changed.token, item.token);
    assert.deepEqual(changed.sha256, item.sha256);
    for (const file of files) {
      const data = media(item, file);
      assert.equal(createHash('sha256').update(data).digest('hex'), item.sha256[file]);
      assert.ok(data.equals(fs.readFileSync(path.join(copy, relative, file))));
    }
    // Change only the unseen action. Compare the encoded files, not just coordinates.
    const after = observe(item.params, item.target, [{ frame: 1920, bob: 2, jx: -0.6, jy: 0 }]);
    assert.deepEqual(after.events, item.events);
    assert.ok(png(after.pixels, 640, 320).equals(media(item, 'release.png')));
    assert.ok(wav(after.audio, 24000).equals(media(item, 'signal.wav')));
  }
  assert.deepEqual(controls[0].sha256, controls[1].sha256);
  assert.ok(Math.abs(Math.abs(controls[0].x - controls[1].x) - 0.048686) < 1e-6);
  assert.deepEqual(crossingFrames([0, 0, 1, 0, -1, 0, 0, 1, 0, 1]), [3, 5]);
  assert.deepEqual(crossingFrames([0, 0, 0]), []);
  assert.deepEqual(crossingFrames([1, -1, 0]), [1]);

  assert.equal(new Set(quiz.map((item) => item.sha256['question.txt'])).size, 1);
  for (const file of ['release.png', 'signal.wav']) {
    const groups = Object.values(Object.groupBy(quiz, (item) => item.sha256[file]));
    assert.equal(groups.length, 2);
    for (const pair of groups)
      assert.deepEqual(pair.map((item) => item.direction).sort(), ['left', 'right']);
  }
  const answers = solve(path.join(root, 'public/quiz'));
  assert.equal(score(manifest, answers).correct, 4);
  let error = 0;
  for (const item of quiz) {
    const image = media(item, 'release.png');
    const sound = media(item, 'signal.wav');
    assert.equal(releaseSide(image), item.target === 2 ? -1 : 1);
    const frames = onsets(sound);
    assert.equal(item.events.length, 9);
    frames.forEach((f, i) => {
      error = Math.max(error, Math.abs(f - item.events[i]));
    });
    const swap = quiz.find((other) => other.target === item.target && other.token !== item.token);
    assert.notEqual(predict(image, media(swap, 'signal.wav')).direction, item.direction);
    const expected = (item.target === 2 ? 1 : -1) * (item.params.k === 1 ? 0.1714 : -0.1716);
    assert.ok(Math.abs(item.x - expected) < 0.00005);
  }
  assert.ok(error <= 1);

  const [first, second, third] = quiz;
  const signal = media(first, 'signal.wav');
  const start = 44 + first.events[0] * 200;
  assert.throws(() => onsets(Buffer.from(signal).fill(0, start, start + 4800)), /8 响/);
  assert.throws(() => onsets(Buffer.from(signal).fill(0, 44)), /0 响/);
  assert.throws(() => onsets(signal.subarray(0, -2)), /8 秒/);
  const stereo = Buffer.from(signal);
  stereo.writeUInt16LE(2, 22);
  assert.throws(() => onsets(stereo), /单声道/);
  assert.throws(() => releaseSide(media(first, 'release.png').subarray(0, -1)), /PNG/);
  assert.throws(() => releaseSide(png(Buffer.alloc(640 * 320 * 3), 640, 320)), /绿色摆球/);
  assert.throws(() => score(null, answers), /清单/);
  assert.throws(() => score(manifest, null), /JSON/);
  const damaged = structuredClone(manifest);
  for (const x of [null, 0, NaN, Infinity, -manifest.cases[0].x]) {
    damaged.cases[0].x = x;
    assert.throws(() => score(damaged, answers), /无效题目/);
  }
  for (const value of [null, 0, {}, '', [], { direction: null }, { direction: 0 }])
    assert.equal(score(manifest, { ...answers, [first.token]: value }).invalid, 1);
  assert.equal(score(manifest, {}).missing, 4);
  assert.throws(() => score(manifest, { unexpected: 'x' }), /未知题号/);
  delete answers[first.token];
  answers[second.token].extra = 1;
  answers[third.token].direction = third.direction === 'left' ? 'right' : 'left';
  const result = score(manifest, answers);
  assert.deepEqual(
    [result.total, result.correct, result.missing, result.invalid, result.wrong],
    [4, 1, 1, 1, 1],
  );
  answers[second.token] = { direction: 'maybe' };
  assert.equal(score(manifest, answers).invalid, 1);
  console.log('R0 通过。公开媒体解码 4/4，交换节奏后 0/4，起音最大误差 ' + error.toFixed(2) + ' 帧。');
  console.log('同相对照、干预前缀、种子复现、拒绝覆盖、媒体异常与评分检查均通过。');
}

const temporary = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'kinetica-r0-'));
try {
  test(temporary.path);
} finally {
  temporary.remove();
}
