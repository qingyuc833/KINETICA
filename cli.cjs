#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { KWork, KArt, KMusic, KMotion, findRhythm } = require('./core.cjs');
const maxBytes = 32768;
const json = (value) => JSON.stringify(value, null, 2) + '\n';

function readWork(file) {
  if (!fs.statSync(file).isFile()) throw Error('Expected a JSON file.');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(maxBytes + 1);
    let size = 0;
    while (size <= maxBytes) {
      const count = fs.readSync(fd, buffer, size, buffer.length - size, null);
      if (!count) break;
      size += count;
    }
    if (size > maxBytes) throw Error('Project files must be 32 KiB or smaller.');
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      buffer.subarray(0, size),
    );
    return KWork.parse(text);
  } finally {
    fs.closeSync(fd);
  }
}

function edit(work, section, key, input) {
  if (!['motion', 'art', 'music'].includes(section) || !Object.hasOwn(work[section], key)) {
    throw Error('Choose an existing field under motion, art or music.');
  }
  let value = input;
  if (typeof work[section][key] === 'number') {
    if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(input)) {
      throw Error('Expected a decimal JSON number.');
    }
    value = Number(input);
  }
  return KWork.edit(work, section, { [key]: value });
}

function inspect({ recipe, recording, analysis, score }) {
  const { duration, hz, turns, points } = recording;
  const midpointErrorMm = KMotion.midpointError(recipe.motion, recording);
  return {
    recipe,
    duration,
    hz,
    turns,
    samples: points.length,
    midpointErrorMm,
    stats: analysis.stats,
    fallback: analysis.fallback,
    events: analysis.events,
    music: { method: score.method, mode: score.mode, notes: score.notes.length },
  };
}

function render(run, target) {
  const directory = path.resolve(target);
  fs.mkdirSync(path.dirname(directory), { recursive: true });
  // mkdir without recursive guarantees the final directory did not exist.
  fs.mkdirSync(directory);
  const files = [];
  function write(name, data) {
    fs.writeFileSync(path.join(directory, name), data, { flag: 'wx' });
    files.push(name);
  }
  write('work.json', json(run.recipe));
  write('raw.json', json(run.recording));
  write('analysis.json', json(run.analysis));
  write('score.json', json(run.score));
  write('music.wav', KMusic.wav(KMusic.render(run.score)));
  write('art.svg', KArt.svg(KArt.plate(run)));
  write('signature.svg', KArt.signature(run));
  return { directory, files, ...inspect(run) };
}

function main([command, ...args]) {
  if (args.some((arg) => !arg.trim() || Buffer.byteLength(arg) > maxBytes))
    throw Error('An argument is empty or too long.');
  if (command === 'init' && args.length === 1) return KWork.validate(KWork.defaults(args[0]));
  if (command === 'edit' && args.length === 4) return edit(readWork(args[0]), ...args.slice(1));
  if (command === 'rhythm' && args.length === 3) {
    if (!/^[1-9]\d?$/.test(args[1]))
      throw Error('Use an integer between 3 and 24 for the accent count.');
    const hit = findRhythm(readWork(args[0]), Number(args[1]), args[2]);
    if (!hit) throw Error('No matching gear combination found.');
    return hit.recipe;
  }
  if (command === 'inspect' && args.length === 1) return inspect(KWork.run(readWork(args[0])));
  if (command === 'render' && args.length === 2) return render(KWork.run(readWork(args[0])), args[1]);
  throw Error('Usage: node cli.cjs <init|inspect|edit|rhythm|render> [arguments]');
}

try {
  process.stdout.write(json(main(process.argv.slice(2))));
} catch (error) {
  process.stderr.write(JSON.stringify({ error: error.message, code: error.code || 'INVALID' }) + '\n');
  process.exitCode = 1;
}
