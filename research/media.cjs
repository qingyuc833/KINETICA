'use strict';

// Emit only the required chunks. No palette, timestamps, tags or project data.
const { crc32, deflateSync } = require('node:zlib');

function chunk(type, payload) {
  const block = Buffer.alloc(payload.length + 12);
  block.writeUInt32BE(payload.length, 0);
  block.write(type, 4, 'ascii');
  block.set(payload, 8);
  block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4);
  return block;
}

function png(pixels, width, height) {
  const stride = width * 3;
  if (pixels.length !== stride * height) throw Error('RGB 图像尺寸不匹配。');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8); // 8-bit RGB
  const rows = Buffer.alloc((stride + 1) * height);
  for (let i = 0; i < height; i++)
    rows.set(pixels.subarray(i * stride, (i + 1) * stride), i * (stride + 1) + 1);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const { pcm } = require('./wav.cjs');
function wav(audio, rate) {
  return Buffer.from(pcm(audio, rate).buffer);
}

module.exports = { png, wav };
