import type { Study } from './ensemble';
import { type Box, type XY, dist } from './solver';
import { type Style, N, TAU, HZ } from './model';
export const hues = ['#f9bd70', '#61d4cb', '#b7a0ff', '#ff8172', '#abe47e', '#7abfff'];
export const darks = ['#91501e', '#176f68', '#5b458c', '#b33224', '#486a2d', '#22508c'];
export const paper = { ink: '#f3ecdb', silk: '#0b1721', aurora: '#081322' };
export const fit = (b: Box) => ({
  cx: (b.x0 + b.x1) / 2,
  cy: (b.y0 + b.y1) / 2,
  size: Math.max(1, b.x1 - b.x0, b.y1 - b.y0),
});
const f = (x: number) => Math.round(x * 10) / 10;
const xy = (x: number, y: number) => f(x) + ',' + f(y) + ' ';
function start() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="2400" height="2400">';
}
function stroke(d: string, w: number, c: string, a: number, fill = 'none') {
  return (
    '<path d="' +
    d +
    '" stroke="' +
    c +
    '" stroke-width="' +
    w +
    '" fill="' +
    fill +
    '" opacity="' +
    Math.min(1, a).toFixed(3) +
    '"/>'
  );
}
function dot(x: number, y: number, r: number, c: string, a: number) {
  return (
    '<circle cx="' +
    f(x) +
    '" cy="' +
    f(y) +
    '" r="' +
    f(r) +
    '" fill="' +
    c +
    '" opacity="' +
    a.toFixed(3) +
    '"/>'
  );
}
export function print(study: Study, style: Style = study.scene.settings.style, background = true) {
  const finite = study.score.finite,
    close = finite ? '' : 'Z',
    idx = (i: number) => (finite ? Math.min(N, Math.max(0, i)) : (i + N) % N);
  const { scene, tracks, readings } = study,
    { spread, density } = scene.settings;
  const { cx, cy, size } = fit(study.ink);
  const units = 935 / size;
  const x = (p: XY) => 600 + (p.x - cx) * units,
    y = (p: XY) => 600 - (p.y - cy) * units;
  const shapes = [start()];
  if (background) shapes.push('<rect width="1200" height="1200" fill="' + paper[style] + '"/>');
  shapes.push('<g stroke-linecap="round" stroke-linejoin="round">');
  let seed = 54613;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  for (let k = tracks.length - 1; k >= 0; k--) {
    const { raw, path } = tracks[k],
      r = readings[k],
      color = scene.pens[k].color,
      c = hues[color];
    if (r.stationary) {
      shapes.push(dot(x(raw[0]), y(raw[0]), 4, style === 'ink' ? darks[color] : c, 1));
      continue;
    }
    const count = 14 + Math.round(45 * density);
    const stride = r.events.length > 24 ? 2 : 4;
    if (style === 'silk') {
      // Moving chords join nearby times. Interpolating toward them bends the
      // outer threads with the motion, even when the pen reverses direction.
      const lag = Math.max(12, Math.round((0.29 * N) / Math.max(8, r.events.length)));
      const section = [];
      for (let i = 0; i < N; i += stride) {
        const q = raw[i],
          a = raw[idx(i - lag)],
          b = raw[idx(i + lag)],
          v = r.frames[i].v;
        const dx = x(b) - x(a),
          dy = y(b) - y(a);
        const l = Math.max(Math.hypot(dx, dy), 0.5);
        const bx = (x(b) + x(a)) / 2 - x(q),
          by = (y(b) + y(a)) / 2 - y(q),
          h = Math.max(0.2, Math.hypot(bx, by));
        const w = (0.3 + 0.64 * v) * spread * 122;
        section.push([
          x(q),
          y(q),
          (dy / l) * w,
          (-dx / l) * w,
          (bx / h) * w * 0.55,
          (by / h) * w * 0.55,
        ]);
      }
      for (let j = 0; j <= count; j++) {
        const v = (2 * j) / count - 1;
        let d = 'M';
        for (const [u, t, a, b, g, h] of section) {
          const m = v * (1 - v * v);
          d += xy(u + a * v + g * m, t + b * v + h * m);
        }
        if (spread)
          shapes.push(
            stroke(
              d + close,
              j % 9 === 0 ? 1.55 : 0.91,
              j % 13 === 0 ? '#fff2cc' : c,
              (0.26 + 0.44 * (1 - Math.abs(v))) * Math.min(1, 2.4 / tracks.length),
            ),
          );
      }
    }
    if (style === 'ink') {
      // A flat-edged brush tilted in world space. Pressure varies with speed.
      // The broken filaments and bleeds are repeatable embellishments.
      const ink = k === 0 ? '#202c30' : darks[color];
      for (let j = 0; j < count; j++) {
        let d = '',
          inGap = true;
        const w = (2 * j) / (count - 1) - 1,
          tilt = 0.46 + k * 0.6;
        for (let i = 0; i < N; i += stride) {
          const q = raw[i],
            v = r.frames[i].v;
          const pressure = 3 + spread * (5 + 53 * Math.pow(1 - v, 1.25));
          const width = w * pressure + random() * 0.64;
          const a = tilt + Math.sin(Math.atan2(q.vy, q.vx)) * 0.42;
          if (random() < v * v * (0.048 + 0.15 * Math.abs(w))) {
            inGap = true;
            continue;
          }
          d += (inGap ? 'M' : 'L') + xy(x(q) + Math.cos(a) * width, y(q) + Math.sin(a) * width);
          inGap = false;
        }
        shapes.push(stroke(d, 0.7 + random() * 2.7, ink, 0.08 + random() * 0.25));
      }
      for (let j = 0; j < N; j += 7) {
        const q = raw[j],
          s = (1 - r.frames[j].v) * spread;
        const a = random() * TAU,
          radius = random() ** 2 * 115 * s;
        shapes.push(
          dot(
            x(q) + Math.cos(a) * radius,
            y(q) + Math.sin(a) * radius,
            0.6 + random() ** 4 * 8 * s,
            ink,
            0.06 + random() * 0.24,
          ),
        );
      }
      for (const e of r.fallback ? [] : r.events) {
        for (let j = 0; j < 5; j++)
          shapes.push(
            dot(
              x(e) + random() * 8 - 4,
              y(e) + random() * 8 - 4,
              (j + 1) * 9 * e.weight * spread,
              ink,
              0.048,
            ),
          );
      }
    }
    if (style === 'aurora') {
      const mate = tracks[(k + 1) % tracks.length].raw;
      const delay = tracks.length === 1 ? Math.round(N * (0.03 + 0.22 * spread)) : 0;
      // Isochronous ruled surface. Every ray has one endpoint on each recording.
      for (let j = 0; j < count; j++) {
        const u = j / count;
        let d = 'M';
        for (let i = 0; i < N; i += stride) {
          const a = raw[i],
            b = mate[idx(i + delay)];
          const dx = x(b) - x(a),
            dy = y(b) - y(a);
          const w = spread * Math.sin(Math.PI * u) * (0.13 + 0.4 * (1 - r.frames[i].v));
          d += xy(x(a) + dx * u - dy * w, y(a) + dy * u + dx * w);
        }
        shapes.push(stroke(d + close, j % 6 === 0 ? 1.5 : 0.86, c, 0.08 + 0.29 * Math.pow(1 - u, 2)));
      }
      const size = 1 + Math.round(7 * (1 - density));
      for (let i = 0; i < N; i += size) {
        const a = raw[i],
          b = mate[idx(i + delay)];
        shapes.push(
          stroke('M' + xy(x(a), y(a)) + xy(x(b), y(b)), 0.8, c, 0.045 + 0.14 * (1 - r.frames[i].v)),
        );
        shapes.push(dot(x(a), y(a), 0.4 + 2.1 * (1 - r.frames[i].v), c, 0.72));
      }
    }
    const base =
      'M' +
      path
        .slice(0, finite ? undefined : -1)
        .map((u) => xy(x(u), y(u)))
        .join('') +
      close;
    if (style === 'aurora') for (const w of [11, 6, 3]) shapes.push(stroke(base, w, c, 0.13));
    shapes.push(stroke(base, style === 'ink' ? 0.94 : 1.65, style === 'ink' ? darks[color] : c, 0.94));
    if (style !== 'ink' && !r.fallback)
      for (const e of r.events) {
        shapes.push(
          dot(x(e), y(e), 6 + 7 * e.weight, c, 0.2),
          dot(x(e), y(e), 2 + 3 * e.weight, '#fff2da', 1),
        );
      }
  }
  shapes.push('</g></svg>');
  return shapes.join('');
}
export function monogram(study: Study, background = true) {
  const { scene, readings, tracks } = study;
  const data = [start()];
  if (background) data.push('<rect width="1200" height="1200" fill="#f3ecdb"/>');
  for (let j = 0; j < tracks.length; j++) {
    const r = readings[j],
      raw = tracks[j].raw;
    if (r.stationary) continue;
    const tone = j === 0 ? '#192e33' : darks[scene.pens[j].color];
    const k = (454 - j * 54) / Math.max(r.stats.radius, 0.000001);
    const project = (p: XY) => [600 + (p.x - r.stats.cx) * k, 600 - (p.y - r.stats.cy) * k];
    const turns = r.fallback
      ? Math.max(
          1,
          Math.round(Math.abs(r.frames.slice(0, N).reduce((sum, x) => sum + x.bend, 0) / HZ / TAU)),
        )
      : 1;
    const source =
      r.fallback && !study.score.finite
        ? Array.from({ length: 6 }, (_, i) => ({
            i: Math.round((i * N) / (6 * turns)),
            span: 16 / (6 * turns),
            turn: Math.sign(r.frames[0].bend || 1) * 0.3,
            weight: 0.4,
          }))
        : r.events;
    const used = new Set<string>();
    for (const e of source) {
      const bound = (i: number) => (study.score.finite ? Math.min(N, Math.round(i)) : Math.round(i) % N);
      const end = bound(e.i + e.span * HZ),
        mid = bound(e.i + e.span * HZ * 0.5);
      const [x, y] = project(raw[e.i]),
        [u, v] = project(raw[end]),
        [a, b] = project(raw[mid]);
      const key = [x, y, u, v, a, b].map(Math.round).join(':');
      if (used.has(key)) continue;
      used.add(key);
      const pen = Math.sign(e.turn || 1) * (0.13 + 0.42 * scene.settings.spread);
      const ctl = (x: number, y: number, t: number) =>
        xy(0.55 * x + 0.45 * a + (y - 600) * t, 0.55 * y + 0.45 * b - (x - 600) * t);
      const w = (0.13 + 0.34 * e.weight) * Math.min(1, 14 / source.length);
      const d =
        'M' +
        xy(x, y) +
        'C' +
        ctl(x, y, pen) +
        ctl(u, v, -pen) +
        xy(u, v) +
        'C' +
        ctl(u, v, -pen + 0.08) +
        ctl(x, y, pen + w) +
        xy(x, y) +
        'Z';
      data.push(stroke(d, 1, tone, 0.95, tone));
    }
    const [x, y] = project(raw[source[0].i]);
    data.push(dot(x, y, 13, '#bb472e', 1));
  }
  return data.join('') + '</svg>';
}
