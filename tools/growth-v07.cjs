'use strict';
// Run directly from the project root. No files are generated or overwritten.
// Builds the same TypeScript modules in memory for an isolated Chrome canvas.
const es = require('esbuild'),
  { chromium } = require('playwright'),
  path = require('node:path');
async function main() {
  const code = es.buildSync({
    stdin: {
      contents:
        "export * from './src/workshop/core'; export * from './src/workshop/canvas'; export * from './src/workshop/growth'",
      resolveDir: path.resolve(__dirname, '..'),
    },
    minify: true,
    bundle: true,
    format: 'iife',
    globalName: 'K',
    write: false,
    target: 'es2022',
  }).outputFiles[0].text;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

    const issues = [];
    p.on('pageerror', (e) => issues.push(e.message));
    await p.setContent(
      '<style>body{margin:0;background:#0b1721}canvas{position:absolute;left:0;top:0;width:720px;height:480px}</style>',
    );
    await p.addScriptTag({ content: code });
    const result = await p.evaluate(async () => {
      const check = (ok, message) => {
        if (!ok) throw Error(message);
      };
      const canvas = () => {
        const box = document.createElement('canvas');
        document.body.appendChild(box);
        return box;
      };
      const summary = { deviceScale: window.devicePixelRatio, byWork: {}, componentControls: [] };
      const out = canvas();
      const pixels = () => {
        const buffer = out
          .getContext('2d', { willReadFrequently: true })
          .getImageData(0, 0, out.width, out.height).data;
        const pix = new Uint32Array(buffer.buffer);
        let count = 0;
        for (const pixel of pix) if (pixel) count++;
        return { pix, count };
      };
      const same = (a, b) =>
        a.pix.length === b.pix.length && a.pix.every((pixel, i) => pixel === b.pix[i]);
      for (const kind of ['pendulum', 'spring']) {
        const base = K.blank();
        base.parts = [{ kind: 'fixed', id: 'A', x: -20, y: 16 }];
        const release = { x: 40, y: -64 },
          change = { x: 60, y: -44 };
        const start = K.apply(base, K.buildPart(base, K.compile(base)(0), kind, ['A'], release, 0, 10));
        const id = start.parts[1].id;
        const at = K.compile(start)(0);
        check(K.dist(at[id].tip, release) < 0.002, 'release alignment ' + kind);
        const changed = K.apply(start, K.dragEdit(start.parts[1], change, at, 0));
        const state = K.compile(changed)(0);
        check(K.dist(state[id].tip, change) < 0.002, 'drag alignment ' + kind);
        const withPen = K.apply(changed, K.buildPart(changed, state, 'pen', [], change, 0, 6));
        const study = K.run(withPen);
        check(study.tracks[0].raw.length === 3841, 'record size');
        const view = K.frame(study.box, 720, 480);
        K.live(out, withPen, state, 'both', study, 0, view, [], []);
        const unselected = pixels();
        K.live(out, withPen, state, 'both', study, 0, view, ['A', id], []);
        check(!same(pixels(), unselected), 'multi-selection ' + kind);
        summary.componentControls.push(kind);
      }
      for (const key of ['iris', 'lyra', 'bloom', 'petal']) {
        const s = K.example(key),
          r = K.run(s),
          v = K.frame(r.box, 720, 480);
        const draw = (t, effect = 'grow', view = v) => {
          K.drawGrowth(out, r, view, t, effect, 'both');
          return pixels();
        };
        check(draw(0).count === 0, key + ' initial frame');
        const first = draw(4.123),
          later = draw(12.43),
          back = draw(4.123),
          paused = draw(4.123);
        check(first.count > 0 && later.count > first.count, key + ' coverage');
        check(same(first, back) && same(back, paused), key + ' replay after rewind');
        check(!same(draw(4.123, 'grow', { ...v, zoom: 1.3 }), first), key + ' camera zoom');
        check(same(draw(4.123), first), key + ' camera reset');
        const tail = draw(12.43, 'trail');
        check(tail.count > 0 && !same(tail, later), key + ' separate trail');
        draw(0.17, 'trail');
        check(same(draw(12.43, 'trail'), tail), key + ' trail seek');
        check(draw(0).count === 0, key + ' history clear');
        check(draw(16).count > 0, key + ' final');
        K.drawGrowth(out, undefined, v, 15, 'grow', 'both');
        check(pixels().count === 0, key + ' no stale scene');
        K.backdrop(out, 'parts', r, v, false, undefined, true);
        check(pixels().count === 0, key + ' no prematurely completed lines');
        // Poison future coordinates after analysis. Searching a path by its
        // timestamps is fine. Reading any unreached position throws.
        const end = 123 / K.HZ;
        check(K.endThrough(r.tracks[0].raw, end) === 124, key + ' exact timestamp');
        for (const track of r.tracks) {
          for (const a of [...track.raw, ...track.path])
            if (a.t > end)
              Object.defineProperty(a, 'x', {
                get() {
                  throw Error(key + ' used a future position at ' + a.t);
                },
              });
        }
        check(draw(end).count > 0 && draw(end, 'trail').count > 0, key + ' no future read');
        K.live(out, s, K.compile(s)(0.01), 'both', r, 0.01, v, '', []);
        summary.byWork[key] = {
          earlyPixels: first.count,
          latePixels: later.count,
          trailPixels: tail.count,
          replayExact: true,
          noFutureCoordinates: true,
        };
      }
      out.remove();
      // Fresh canvases keep the readback checks above out of the frame timing.
      const s = K.example('bloom'),
        r = K.run(s),
        at = K.compile(s);
      const v = K.frame(r.box, 1000, 680),
        base = canvas(),
        overlay = canvas();
      for (const layer of [base, overlay]) {
        layer.style.width = '1000px';
        layer.style.height = '680px';
      }
      summary.frames = {};
      for (const effect of ['grow', 'trail']) {
        const render = (t) => {
          K.drawGrowth(base, r, v, t, effect, 'both');
          K.live(overlay, s, at(t), 'both', r, t, v, '', []);
        };
        render(4);
        const sample = await new Promise((resolve) => {
          const costs = [];
          const begin = performance.now();
          function step(now) {
            const t = performance.now();
            render(4 + Math.max(0, now - begin) / 1000);
            costs.push(performance.now() - t);
            if (now - begin < 1500) requestAnimationFrame(step);
            else
              resolve({
                count: costs.length,
                elapsed: now - begin,
                callbacksPerSecond: (costs.length * 1000) / (now - begin),
                p95SubmitMs: costs.sort((a, b) => a - b)[Math.ceil(costs.length * 0.95) - 1],
              });
          }
          requestAnimationFrame(step);
        });
        summary.frames[effect] = sample;
      }
      return summary;
    });
    if (issues.length) throw Error(issues.join('\n'));
    console.log(JSON.stringify({ chrome: browser.version(), ...result }, null, 2));
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
