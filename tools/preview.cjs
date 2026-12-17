'use strict';
// Render the README from the same solver and canvas layers that power the app.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { buildSync } = require('esbuild');

function u24(value) {
  const bytes = Buffer.alloc(3);
  bytes.writeUIntLE(value, 0, 3);
  return bytes;
}
function chunk(id, data) {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(data.length);
  return Buffer.concat([Buffer.from(id), size, data, Buffer.alloc(data.length % 2)]);
}
// Each frame is opaque and fills the canvas. Preserve Chrome's encoded VP8 data.
function animate(frames, w, h, ms) {
  const size = [u24(w - 1), u24(h - 1)];
  return chunk(
    'RIFF',
    Buffer.concat([
      Buffer.from('WEBP'),
      chunk('VP8X', Buffer.concat([Buffer.from([2, 0, 0, 0]), ...size])),
      chunk('ANIM', Buffer.alloc(6)),
      ...frames.map((frame) => {
        // Some platforms wrap VP8 in VP8X and attach a color profile.
        for (let offset = 12; offset + 8 <= frame.length;) {
          const length = frame.readUInt32LE(offset + 4);
          const end = offset + 8 + length + (length % 2);
          if (frame.toString('ascii', offset, offset + 4) === 'VP8 ') {
            return chunk(
              'ANMF',
              Buffer.concat([
                Buffer.alloc(6),
                ...size,
                u24(ms),
                Buffer.from([2]),
                frame.subarray(offset, end),
              ]),
            );
          }
          offset = end;
        }
        throw Error('Expected an opaque VP8 layer.');
      }),
    ]),
  );
}
async function run() {
  const code = buildSync({
    stdin: {
      contents: "export * from './src/resonance/core';export * from './src/resonance/paint'",
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'iife',
    globalName: 'K',
    write: false,
    minify: true,
  }).outputFiles[0].text;
  fs.mkdirSync('media', { recursive: true });
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    await page.addScriptTag({ content: code });
    const w = 1024,
      h = 430,
      ms = 64;
    await page.evaluate(
      ({ w, h, ms }) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const c = canvas.getContext('2d', { alpha: false });
        const s = K.start('twins'),
          r = K.trial(s),
          engrave = K.engraving();
        const bg = c.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#0a202b');
        bg.addColorStop(0.52, '#081420');
        bg.addColorStop(1, '#102535');
        const label = (str, x, y, color, font = 'bold 14px monospace') => {
          c.font = font;
          c.fillStyle = color;
          c.fillText(str, x, y);
        };
        const layer = (x, y, paint) => {
          c.save();
          c.translate(x, y);
          paint();
          c.restore();
        };
        window.frame = (n) => {
          const t = 8 + (n * ms) / 1000,
            i = Math.round(t * K.HZ);
          c.fillStyle = bg;
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#82bcce33';
          for (let x = 35; x < 502; x += 20)
            for (let y = 70; y < 290; y += 20) c.fillRect(x, y, 1.2, 1.2);
          c.fillStyle = '#aacde22b';
          c.fillRect(517, 28, 1, h - 56);
          label('T W I N S', 34, 43, '#dffefa', 'bold 18px Arial');
          label(' /   ENERGY TRANSFER', 149, 42, '#97afbc');
          label(t.toFixed(2) + ' s', 416, 43, '#d3e0e6', '16px monospace');
          layer(7, -20, () => K.machine(c, s.params, r.a, i, 500, 355));
          layer(519, 0, () => engrave(c, r.a, i, 500, h, 1.5));
          const f = r.a[i],
            pct = (e) => ((100 * e) / f.total).toFixed(1) + '%';
          label('LEFT ' + pct(f.e1), 35, 311, K.teal);
          label('SPRING ' + pct(f.spring), 185, 311, '#c5c0fb');
          label('RIGHT ' + pct(f.e2), 372, 311, K.honey);
          layer(35, 326, () => {
            K.chart(c, r, 448, 70);
            c.fillStyle = '#fff7e1';
            c.fillRect((448 * t) / 16 - 1, 1, 2, 69);
          });
          return canvas.toDataURL('image/webp', 0.69).split(',')[1];
        };
      },
      { w, h, ms },
    );
    const frames = [];
    for (let n = 0; n < 8000 / ms; n++)
      frames.push(Buffer.from(await page.evaluate((n) => window.frame(n), n), 'base64'));
    const animation = animate(frames, w, h, ms);
    const dimensions = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = 'data:image/webp;base64,' + data;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, animation.toString('base64'));
    assert.deepEqual(dimensions, [w, h]);
    fs.writeFileSync('media/twins.webp', animation);
    console.log(frames.length, 'frames,', animation.length, 'bytes');
    await page.goto(pathToFileURL(path.resolve('workshop.html')).href);
    await page.locator('main[data-status="ready"] .ks-sound[data-audio-state=on]').waitFor();
    await page.screenshot({ path: 'media/workshop.png' });
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
