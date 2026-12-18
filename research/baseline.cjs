#!/usr/bin/env node
'use strict';

// A reader for the R0 public files only. No solver, event logs or answer key.
const fs = require('node:fs');
const path = require('node:path');
const { crc32, inflateSync } = require('node:zlib');
const { side, detect, extrapolate } = require('./rhythm.cjs');

function releaseSide(png) {
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw Error('无效的 PNG 文件。');
  let offset = 8;
  function chunk(name) {
    const length = png.readUInt32BE(offset);
    const start = offset + 4,
      end = start + 4 + length;
    if (
      end + 4 > png.length ||
      png.toString('ascii', start, start + 4) !== name ||
      png.readUInt32BE(end) !== crc32(png.subarray(start, end))
    )
      throw Error('PNG 数据块无效。');
    offset = end + 4;
    return png.subarray(start + 4, end);
  }
  const header = chunk('IHDR');
  if (
    header.length !== 13 ||
    header.readUInt32BE(0) !== 640 ||
    header.readUInt32BE(4) !== 320 ||
    !header.subarray(8).equals(Buffer.from([8, 2, 0, 0, 0]))
  )
    throw Error('需要 640 × 320 的 8 位 RGB 图像。');
  const stride = 1 + 640 * 3;
  const rows = inflateSync(chunk('IDAT'), { maxOutputLength: 320 * stride });
  if (chunk('IEND').length || offset !== png.length || rows.length !== 320 * stride)
    throw Error('图像大小不符或包含多余数据。');
  return side(rows, 1);
}

function onsets(wav) {
  const length = 8 * 24000;
  if (
    wav.length !== 44 + 2 * length ||
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.readUInt32LE(4) !== wav.length - 8 ||
    wav.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
    wav.readUInt32LE(16) !== 16 ||
    wav.readUInt16LE(20) !== 1 ||
    wav.readUInt16LE(22) !== 1 ||
    wav.readUInt32LE(24) !== 24000 ||
    wav.readUInt32LE(28) !== 48000 ||
    wav.readUInt16LE(32) !== 2 ||
    wav.readUInt16LE(34) !== 16 ||
    wav.toString('ascii', 36, 40) !== 'data' ||
    wav.readUInt32LE(40) !== 2 * length
  )
    throw Error('需要 8 秒、24 kHz、单声道、16 位 PCM WAV。');
  const samples = new Int16Array(length);
  for (let i = 0; i < length; i++) samples[i] = wav.readInt16LE(44 + 2 * i);
  return detect(samples);
}

function predict(png, wav) {
  const sign = releaseSide(png);
  const frames = onsets(wav);
  return extrapolate(sign, frames);
}

function solve(directory) {
  const tokens = fs.readdirSync(directory);
  if (tokens.length !== 4 || tokens.some((id) => !/^[a-f0-9]{24}$/.test(id)))
    throw Error('请选择题包的 public/quiz 目录，内含四道方向题。');
  const answers = {};
  for (const token of tokens) {
    const dir = path.join(directory, token);
    if (!fs.lstatSync(dir).isDirectory()) throw Error('请选择原始题目目录。');
    function file(name) {
      const filename = path.join(dir, name);
      const info = fs.lstatSync(filename);
      if (!info.isFile() || info.size > 1024 * 1024) throw Error('题目文件无效或过大。');
      return fs.readFileSync(filename);
    }
    answers[token] = predict(file('release.png'), file('signal.wav'));
  }
  return answers;
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw Error('用法 node research/baseline.cjs <题包目录>/public/quiz');
    console.log(JSON.stringify(solve(process.argv[2]), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { releaseSide, onsets, predict, solve };
