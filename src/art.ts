// The graphic score is a bundle of displaced pen traces. Coordinates here are
// on a 1000 x 1000 plate, y down. Only the centre line is the measured path.
import { KMotion } from './motion';
import type { Run } from './work';
type XY = { x: number; y: number };
type Plate = ReturnType<typeof plate>;
const palettes = {
  lagoon: ['#081719', '#0a555e', '#26d4cd', '#c1fff1', '#c66c2c', '#ffdc97'],
  ember: ['#1b1115', '#952137', '#ff6044', '#ffddbc', '#f3974b', '#ffe38a'],
  iris: ['#121124', '#443a9b', '#939aff', '#f3dfff', '#de779f', '#ffe3c4'],
  porcelain: ['#eeebdf', '#adb5b6', '#326691', '#12314a', '#a64a22', '#c98153'],
};
const PI = Math.PI,
  TAU = 2 * PI;
function mix(a: string, b: string, t: number) {
  let s = '#';
  for (let i = 1; i <= 5; i += 2)
    s += Math.round((1 - t) * parseInt(a.slice(i, i + 2), 16) + t * parseInt(b.slice(i, i + 2), 16))
      .toString(16)
      .padStart(2, '0');
  return s;
}
function plate({ recipe, recording, analysis }: Run, draft = false) {
  const p = recipe.motion,
    o = recipe.art,
    colors = palettes[o.palette];
  const { events, stats, frames } = analysis,
    { cx, cy, radius } = stats;
  const unit = radius * 0.43 * o.width;
  const lines: { a: Float32Array; color: string; width: number; alpha: number }[] = [],
    dots: { x: number; y: number; r: number; color: string }[] = [],
    n = recording.points.length - 1;
  const stop = p.kind === 'linkage' ? n / 4 : n;
  const skip = draft ? (stop === n ? 8 : 3) : stop === n && events.length <= 24 ? 3 : 1;
  // Local direction of a second, rigidly mounted recording point. The artistic
  // brush opens and twists on that basis as a function of speed and articulation.
  const basis: { x: number; y: number; ux: number; uy: number; spread: number; twist: number }[] = [];
  let j = 0;
  for (let i = 0; i < stop; i += skip) {
    while (j + 1 < events.length && events[j + 1].i <= i) j++;
    const last = events[j === 0 && events[0].i > i ? events.length - 1 : j];
    const f = frames[i],
      e = recording.points[i],
      g = KMotion.nib(p, e, 1);
    const phase = ((i - last.i + n) % n) / (last.span * analysis.hz);
    const lift = (1 - Math.cos(TAU * phase)) * 0.5;
    const edge = last.weight * (1 - lift);
    basis.push({
      x: e.x - cx,
      y: cy - e.y,
      ux: g.x - e.x,
      uy: e.y - g.y,
      spread: 0.66 + 0.34 * f.v + 0.28 * edge,
      twist: o.twist * (0.42 + lift * 1.08 + 0.34 * last.turn),
    });
  }
  let max = radius * radius;
  function strand(q: number, mode: number, color: string, width: number, alpha: number) {
    const a = new Float32Array(2 * basis.length);
    let i = 0;
    for (const b of basis) {
      const dr = unit * q * b.spread;
      const tangent = mode * unit * (1.04 - Math.abs(q) * 0.7) * b.twist;
      const x = b.x + b.ux * dr - b.uy * tangent,
        y = b.y + b.uy * dr + b.ux * tangent;
      a[i++] = x;
      a[i++] = y;
      max = Math.max(max, x * x + y * y);
    }
    lines.push({ a, color, width, alpha });
  }
  const count = draft ? 23 : 62;
  const fog = Math.min(1, Math.sqrt(16 / events.length));
  if (unit > 0) {
    for (let i = 0; i <= count; i++) {
      const u = i / count,
        q = u * 1.67 - 1.07;
      const color =
        u < 0.68 ? mix(colors[1], colors[2], u / 0.68) : mix(colors[2], colors[3], (u - 0.68) / 0.32);
      strand(q, 1 - u * 0.86, color, i % 8 === 0 ? 1.22 : 0.83, (0.43 + 0.4 * u) * fog);
    }
    for (let i = 0; i <= count / 2; i++) {
      const u = (i * 2) / count,
        q = u * 1.18 - 0.55;
      strand(
        q,
        -0.93 + 0.67 * u,
        mix(colors[4], colors[5], u),
        i % 7 === 0 ? 1.24 : 0.77,
        (0.31 + 0.4 * u) * fog,
      );
    }
    for (const q of [-1.21, -1.16, 0.72, 0.78]) strand(q, 0.25, colors[4], 1.05, 0.78 * fog);
  }
  strand(0, 0, colors[5], 1.7, 0.94);
  const scale = 453 / Math.sqrt(max);
  for (const { a } of lines) for (let k = 0; k < a.length; k++) a[k] = 500 + a[k] * scale;
  const at = ({ x, y }: XY): [number, number] => [500 + (x - cx) * scale, 500 - (y - cy) * scale];
  if (!analysis.fallback)
    for (const e of events) {
      const [x, y] = at(e);
      dots.push({ x, y, r: 2 + 3.6 * e.weight, color: colors[5] });
    }
  return { lines, dots, colors, scale, at };
}
const f = (x: number) => Number(x.toFixed(2));
const head = (size = 2400) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 1000 1000">';
function path(a: Float32Array) {
  let d = 'M';
  for (let i = 0; i < a.length; i += 2) d += f(a[i]) + ',' + f(a[i + 1]) + ' ';
  return d + 'Z';
}
function svg(art: Plate) {
  const data = [
    head(),
    '<rect width="1000" height="1000" fill="' + art.colors[0] + '"/>',
    '<g fill="none" stroke-linejoin="round">',
  ];
  for (const l of art.lines)
    data.push(
      '<path stroke="' +
        l.color +
        '" stroke-width="' +
        l.width +
        '" opacity="' +
        f(l.alpha) +
        '" d="' +
        path(l.a) +
        '"/>',
    );
  data.push('</g>');
  for (const d of art.dots)
    data.push(
      '<circle cx="' + f(d.x) + '" cy="' + f(d.y) + '" r="' + f(d.r) + '" fill="' + d.color + '"/>',
    );
  return data.join('\n') + '</svg>';
}

// An independent monogram. Fold each interval between articulations into
// an ink stroke, using the observed midswing direction as the control vector.
function signature(
  { analysis, recipe }: Run,
  color = recipe.art.palette === 'porcelain' ? palettes.porcelain[3] : '#d6ab70',
) {
  const { events, frames, stats, hz } = analysis,
    ink = recipe.art.ink;
  const point = (e: { angle: number }, r: number) => [
    500 + Math.cos(e.angle) * r,
    500 - Math.sin(e.angle) * r,
  ];
  const fmt = (p: number[]) => p.map(f).join(' ');
  const out = [head(1000), '<g fill="' + color + '">'];
  const m = events.length;
  const tips = events.map((e) => point(e, 285 + 120 * e.weight + 35 * e.turn));
  for (let j = 0; j < m; j++) {
    const e = events[j],
      a = tips[j],
      b = tips[(j + 1) % m];
    const mid = frames[(e.i + Math.round(e.span * hz * 0.5)) % (frames.length - 1)];
    const h = 180 + 130 * ink;
    const z = [
      500 + ((mid.x - stats.cx) / stats.radius) * h,
      500 - ((mid.y - stats.cy) / stats.radius) * h,
    ];
    const w = (20 + ink * 84) * Math.min(1, 10 / m) * (0.42 + e.weight);
    const hand = e.turn < 0 ? -1 : 1;
    const ctrl = (p: number[], k: number) => [
      p[0] * 0.32 + z[0] * 0.68 - (p[1] - 500) * k,
      p[1] * 0.32 + z[1] * 0.68 + (p[0] - 500) * k,
    ];
    const k = hand * (0.32 + 0.64 * ink);
    const c = ctrl(a, k),
      d = ctrl(b, -k),
      g = ctrl(b, -k + (hand * w) / 760),
      l = ctrl(a, k + (hand * w) / 215);
    out.push(
      '<path d="M' +
        fmt(a) +
        ' C' +
        fmt(c) +
        ' ' +
        fmt(d) +
        ' ' +
        fmt(b) +
        ' C' +
        fmt(g) +
        ' ' +
        fmt(l) +
        ' ' +
        fmt(a) +
        'Z"/>',
    );
  }
  const first = point(events[0], 444);
  out.push('<circle cx="' + f(first[0]) + '" cy="' + f(first[1]) + '" r="21"/></g></svg>');
  return out.join('');
}
export const KArt = Object.freeze({ plate, palettes, svg, signature });
