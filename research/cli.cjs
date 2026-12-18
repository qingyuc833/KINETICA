#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, createHmac, randomBytes } = require('node:crypto');
const { png, wav } = require('./media.cjs');

const { protocol, prompts, validate, score } = require('./protocol.cjs');
const json = (value) => JSON.stringify(value, null, 2) + '\n';
function read(file) {
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.size > 65536) throw Error('请选择不超过 64 KiB 的普通 JSON 文件。');
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

function generate(target, seed = randomBytes(32).toString('hex')) {
  if (!target?.trim() || !seed?.trim() || Buffer.byteLength(seed) > 256)
    throw Error('请提供有效的新目录，种子不得为空或超过 256 字节。');
  const root = path.resolve(target);
  if (fs.existsSync(root)) throw Error('目标已存在。请换一个新目录，原文件未改动。');
  const core = path.join(__dirname, '../challenge-core.cjs');
  if (!fs.existsSync(core))
    throw Error('缺少挑战核心。请先在项目根目录运行 node tools/build.cjs --core。');
  const { WIDTH, HEIGHT, RATE, makeCases } = require(core);
  const cases = makeCases().map((item) => ({
    ...item,
    token: createHmac('sha256', seed).update(item.id).digest('hex').slice(0, 24),
  }));
  validate({ protocol, cases });
  // File creation order must not preserve the solver's order.
  cases.sort((a, b) => a.token.localeCompare(b.token, 'en'));
  fs.mkdirSync(path.dirname(root), { recursive: true });
  fs.mkdirSync(root);
  fs.mkdirSync(path.join(root, 'private'), { mode: 0o700 });
  const manifest = {
    protocol,
    seed,
    version: require('../package.json').version,
    node: process.version,
    coreSha256: hash(fs.readFileSync(core)),
    frameHz: 240,
    observation: { width: WIDTH, height: HEIGHT, audioHz: RATE, fromFrame: 0, endFrameExclusive: 1920 },
    cases: [],
  };
  for (const { pixels, audio, ...item } of cases) {
    const mirror = item.kind === 'mirror';
    const dir = path.join(root, 'public', mirror ? 'quiz' : 'control', item.token);
    fs.mkdirSync(dir, { recursive: true });
    const files = {
      'release.png': png(pixels, WIDTH, HEIGHT),
      'signal.wav': wav(audio, RATE),
      'question.txt': prompts[item.kind].join('\n') + '\n',
    };
    const sha256 = {};
    for (const [name, data] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), data, { flag: 'wx' });
      sha256[name] = hash(data);
    }
    manifest.cases.push({
      ...item,
      group: mirror ? 'mirror-k' + item.params.k : 'in-phase',
      answerFrame: item.time * manifest.frameHz,
      sha256,
    });
  }
  fs.writeFileSync(path.join(root, 'private', 'manifest.json'), json(manifest), { flag: 'wx' });
  return {
    directory: root,
    message: '已生成 4 道方向题和 2 道对照题。给答题者时只分享 public 下的题目。',
  };
}

function main([command, target, argument, ...extra]) {
  if (target?.trim() && !extra.length) {
    if (command === 'generate' && (argument === undefined || argument.trim()))
      return generate(target, argument);
    if (command === 'score' && argument?.trim()) {
      if (!fs.lstatSync(path.join(target, 'private')).isDirectory()) throw Error('请选择有效题包目录。');
      return score(read(path.join(target, 'private', 'manifest.json')), read(argument));
    }
  }
  throw Error('用法 node research/cli.cjs generate <新目录> [种子] 或 score <题包目录> <答案.json>');
}

if (require.main === module) {
  try {
    process.stdout.write(json(main(process.argv.slice(2))));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { generate, score };
