#!/usr/bin/env node
'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const k = require('./workshop-core.cjs');
const [op, file, ...args] = process.argv.slice(2);
function read(file, limit = 262144) {
  const s = fs.statSync(file);
  if (!s.isFile() || s.size > limit) throw Error('Expected a file of at most ' + limit + ' bytes.');
  return new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file));
}
function build(r, out) {
  if (!r.tracks.length) throw Error('Add a pen before rendering.');
  const products = {
    'scene.json': r.scene,
    'raw.json': k.raw(r),
    'analysis.json': k.reports(r),
    'score.json': r.score,
    'art.svg': k.print(r),
    'signature.svg': k.monogram(r),
    'music.wav': k.KMusic.wav(k.KMusic.render(r.score)),
  };
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.mkdirSync(out);
  for (const [name, data] of Object.entries(products)) {
    fs.writeFileSync(
      path.join(out, name),
      typeof data === 'string' || ArrayBuffer.isView(data) ? data : JSON.stringify(data),
      { flag: 'wx' },
    );
  }
  return { out, files: Object.keys(products) };
}
function main() {
  if (!file || !['inspect', 'render', 'replay', 'meet', 'measure', 'example'].includes(op))
    throw Error(
      'Usage: node workshop-cli.cjs <inspect|render|replay|meet|measure|example> <file or example> [arguments]',
    );
  if (op === 'example') return k.example(file);
  if (op === 'measure') {
    const v = JSON.parse(read(file, 32 * 1024 * 1024));
    return k.measureTrace(
      Array.isArray(v) ? v : (v.points ?? v.tracks?.find((p) => p.id === args[0])?.raw),
      v.boundary === 'finite',
    );
  }
  const input = read(file),
    s = k.parse(input);
  if (op === 'replay') {
    if (args.length === 0) return s;
    const a = JSON.parse(input),
      count = Number(args[0]);
    if (!Array.isArray(a.actions) || !Number.isInteger(count) || count < 0 || count > a.actions.length)
      throw Error('Choose a valid history and step count.');
    return k.replay({ ...a, actions: a.actions.slice(0, count) });
  }
  if (op === 'meet') {
    const next = k.apply(s, k.rendezvous(s, args[0], args[1], Number(args[2])).action);
    k.run(next);
    return next;
  }
  const r = k.run(s);
  if (op === 'render' && args.length === 1) return build(r, args[0]);
  if (op !== 'inspect') throw Error('Choose a new output directory.');
  return {
    scene: s,
    diagnostics: r.diagnostics,
    tracks: r.tracks.map((t, i) => ({
      id: t.id,
      frames: t.raw.length,
      vertices: t.path.length,
      length: r.readings[i].stats.length,
      peak: r.readings[i].stats.peak,
    })),
    pairs: r.pairs,
    notes: r.score.notes.length,
  };
}
try {
  process.stdout.write(JSON.stringify(main()) + '\n');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
