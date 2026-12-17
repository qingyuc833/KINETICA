import { type Mode, type View, projection, resize, endThrough } from './canvas';
import type { Study } from './ensemble';
import { HZ, TAU } from './model';
import { hues, darks, fit } from './print';
import type { XY } from './solver';

export type GrowthEffect = 'grow' | 'trail';
type C = CanvasRenderingContext2D;
type Stroke = { path: Path2D; width: number; alpha: number; color: string };
type Layer = {
  study: Study;
  simplified: boolean;
  page: Map<number, Stroke[]>;
  bitmap: HTMLCanvasElement;
  fingerprint: string;
  through: number;
};

// Cache only full 100 ms spans. The last incomplete span is disposable and
// never painted into history. Scrubbing or a missed render cannot leave ghosts.
const STEP = HZ / 10;
const TRAIL = HZ * 2.8;
const layers = new WeakMap<HTMLCanvasElement, Layer>();

// Fixed function of sample, thread and pen. Paused ink never jitters.
function grain(i: number, j: number, k: number) {
  let x = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(j + 80, 0x85ebca6b) ^ Math.imul(k + 3, 0x27d4eb2d);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// Geometry is cached in world coordinates. Widths are CSS pixels. Use the
// solver's refined record for the centreline, regular samples only for texture.
function strokes(layer: Layer, start: number, end: number) {
  const saved = layer.page.get(start);
  if (end - start === STEP && saved) return saved;
  const result: Stroke[] = [];
  const add = (path: Path2D, width: number, alpha: number, color: string) =>
    result.push({ path, width, alpha, color });
  const { study: r, simplified } = layer,
    { scene, tracks } = r;
  const { density, style, spread } = scene.settings;
  const span = fit(r.ink).size;
  const count = tracks.length;
  const threads = 4 + Math.round(12 * density),
    saturate = Math.min(1, Math.sqrt(2 / count));
  for (let k = count - 1; k >= 0; k--) {
    const { raw, path } = tracks[k],
      reading = r.readings[k];
    if (reading.stationary) continue;
    const index = scene.pens[k].color;
    const color = style === 'ink' && !simplified ? (k ? darks[index] : '#172932') : hues[index];
    const centre = new Path2D();
    const first = Math.max(0, endThrough(path, start / HZ) - 1),
      stop = endThrough(path, end / HZ);
    centre.moveTo(path[first].x, path[first].y);
    for (let j = first + 1; j < stop; j++) centre.lineTo(path[j].x, path[j].y);
    if (simplified) {
      add(centre, 1.45, 0.82, color);
      continue;
    }
    const mate = tracks[(k + 1) % count].raw;
    // In a single-pen piece the second endpoint is an older sample of the
    // same pen. In particular it is never a future or wrapped sample.
    const lag = count === 1 ? Math.round(HZ * (0.32 + 1.1 * spread)) : 0;
    const rays = new Path2D(),
      fibres = new Path2D(),
      flares = new Path2D();
    const rayStep = style === 'aurora' ? Math.max(2, Math.round(8 - 6 * density)) : 12;
    if (style === 'aurora' || (style === 'silk' && count > 1 && (k === 0 || count > 2) && spread > 0)) {
      for (let i = start + 1; i <= end; i++) {
        if (i % rayStep || i < lag) continue;
        const a = raw[i],
          b = mate[i - lag];
        rays.moveTo(a.x, a.y);
        rays.lineTo(b.x, b.y);
      }
      add(rays, 0.75, (style === 'aurora' ? 0.115 : 0.045) * saturate, color);
    }
    if (style === 'silk' && spread > 0) {
      // A soft speed floor collapses the width at a true stop, preventing a
      // normal-vector flip from creating an unwanted edge across a reversal.
      const curves = Array.from({ length: 2 * threads + 1 }, () => new Path2D());
      for (let i = start; i <= end; i += i === end ? 1 : Math.min(2, end - i)) {
        const p = raw[i],
          f = reading.frames[i];
        const amount =
          (span * 0.094 * spread * (0.27 + 0.73 * f.v)) /
          Math.hypot(f.speed, reading.stats.peak * 0.075);
        const x = -p.vy * amount,
          y = p.vx * amount;
        const arc = Math.tanh(f.bend * 0.025) * 0.48;
        for (let j = -threads; j <= threads; j++) {
          if (!j) continue;
          const u = j / threads,
            w = arc * u * (1 - u * u);
          const line = curves[j + threads];
          const a = p.x + x * u - y * w,
            b = p.y + y * u + x * w;
          if (i === start) line.moveTo(a, b);
          else line.lineTo(a, b);
        }
      }
      for (let j = -threads; j <= threads; j++)
        if (j) (Math.abs(j) === threads || j % 6 === 0 ? flares : fibres).addPath(curves[j + threads]);
      add(fibres, 0.78, 0.39 * saturate, color);
      add(flares, 0.82, 0.34 * saturate, '#fff0bf');
    }
    if (style === 'aurora') {
      for (let j = 1; j <= threads * 2; j++) {
        const u = j / (2 * threads + 1),
          side = Math.sin(Math.PI * u) * spread;
        const line = j % 7 === 0 ? flares : fibres;
        let has = false;
        for (let i = start; i <= end; i += i === end ? 1 : Math.min(2, end - i)) {
          if (i < lag) continue;
          const a = raw[i],
            b = mate[i - lag],
            dx = b.x - a.x,
            dy = b.y - a.y;
          const w = side * (0.1 + 0.28 * (1 - reading.frames[i].v));
          const x = a.x + u * dx - dy * w,
            y = a.y + u * dy + dx * w;
          if (!has) line.moveTo(x, y);
          else line.lineTo(x, y);
          has = true;
        }
      }
      add(fibres, 0.81, 0.21 * saturate, color);
      add(flares, 0.96, 0.32 * saturate, color);
      add(centre, 8, 0.1, color);
      add(centre, 3.8, 0.22, color);
    }
    if (style === 'ink') {
      // A dry calligraphy nib. The tip lifts in fast sections. A slow turn
      // lays several irregular, very thin lines of increasing width.
      for (let j = -threads; j <= threads; j++) {
        const u = j / threads;
        let down = false;
        for (let i = start; i <= end; i++) {
          const a = raw[i],
            v = reading.frames[i].v;
          if (grain(i, j, k) < v * v * (0.028 + 0.21 * Math.abs(u))) {
            down = false;
            continue;
          }
          const angle = 0.55 + 0.53 * k + (0.34 * a.vy) / (reading.frames[i].speed + 1e-7);
          const w =
            span *
            (0.001 + spread * (0.007 + 0.041 * (1 - v) ** 1.4)) *
            (u + 0.054 * (grain(i, j + 42, k) - 0.5));
          const x = a.x + Math.cos(angle) * w,
            y = a.y + Math.sin(angle) * w;
          if (down) fibres.lineTo(x, y);
          else fibres.moveTo(x, y);
          down = true;
        }
      }
      for (let i = start + 1; i <= end; i += 3) {
        const amount = grain(i, -24, k) ** 2 * span * spread * 0.085 * (1 - reading.frames[i].v);
        const x = raw[i].x + amount * Math.cos(i),
          y = raw[i].y + amount * Math.sin(i);
        const rad = span * (0.00055 + 0.0044 * grain(i, -25, k) ** 4) * spread;
        if (rad > 0) {
          flares.moveTo(x + rad, y);
          flares.arc(x, y, rad, 0, TAU);
        }
      }
      add(fibres, 0.98, 0.45, color);
      add(flares, 0, 0.42, color);
    }
    add(centre, style === 'ink' ? 0.97 : 1.6, 0.94, color);
    if (style !== 'ink' && !reading.fallback) {
      const dots = new Path2D();
      for (const e of reading.events) {
        if (e.i <= start || e.i > end) continue;
        const rad = span * (0.0023 + 0.003 * e.weight);
        dots.moveTo(e.x + rad, e.y);
        dots.arc(e.x, e.y, rad, 0, TAU);
      }
      add(dots, 0, 0.95, '#fff3c8');
    }
  }
  if (end - start === STEP) layer.page.set(start, result);
  return result;
}

function paint(c: C, commands: Stroke[], scale: number, fade: number) {
  for (const { path, width, alpha, color } of commands) {
    c.globalAlpha = alpha * fade;
    if (width) {
      c.strokeStyle = color;
      c.lineWidth = width / scale;
      c.stroke(path);
    } else {
      c.fillStyle = color;
      c.fill(path);
    }
  }
  c.globalAlpha = 1;
}

function motes(c: C, r: Study, to: (p: XY) => XY, i: number) {
  const { scene, tracks, score } = r;
  const ink = scene.settings.style === 'ink';
  const spread = scene.settings.spread;
  const dot = (p: XY, radius: number, color: string, opacity: number) => {
    c.globalAlpha = opacity;
    c.beginPath();
    c.arc(p.x, p.y, radius, 0, TAU);
    c.fillStyle = color;
    c.fill();
  };
  for (const [k, tr] of tracks.entries()) {
    const reading = r.readings[k];
    if (reading.stationary) continue;
    const color = (ink ? darks : hues)[scene.pens[k].color];
    const step = 3 + Math.round((1 - scene.settings.density) * 6);
    for (let j = i - (i % step); j >= Math.max(0, i - 160); j -= step) {
      const a = tr.raw[j],
        p = to(a),
        age = (i - j) / 160;
      const phi = grain(j, 0, k) * TAU;
      const radius = spread * (8 + 31 * grain(j, 1, k)) * age;
      const grit = grain(j, 4, k) ** 3;
      p.x += radius * Math.cos(phi);
      p.y += radius * Math.sin(phi);
      const alpha = (1 - age) ** 1.7;
      if (!ink) dot(p, 2 + grit * 4, color, 0.14 * alpha);
      dot(p, 0.64 + 1.64 * grit, ink || grit < 0.47 ? color : '#ffefbd', 0.86 * alpha);
    }
  }
  // The halo is tied to a real meeting note and vanishes when the voice is muted.
  for (const note of score.notes) {
    if (!note.partner || note.sourceIndex > i || note.sourceIndex < i - 128) continue;
    const age = (i - note.sourceIndex) / 128;
    const first = tracks.find((tr) => tr.id === note.pen)?.raw[note.sourceIndex];
    const second = tracks.find((tr) => tr.id === note.partner)?.raw[note.sourceIndex];
    if (!first || !second) continue;
    const p = to({ x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 });
    const color = ink ? '#a33e20' : '#ffdd9d';
    dot(p, 3.4, color, (1 - age) ** 2);
    c.globalAlpha = 0.68 * (1 - age) ** 2;
    c.beginPath();
    c.arc(p.x, p.y, 3 + 29 * Math.sqrt(age), 0, TAU);
    c.lineWidth = 1.2;
    c.strokeStyle = color;
    c.stroke();
  }
  c.globalAlpha = 1;
}

/** Draw on a dedicated transparent canvas beneath the mechanical overlay.
 * Time is absolute. Rewinding clears future marks, including for open paths.
 */
export function drawGrowth(
  canvas: HTMLCanvasElement,
  study: Study | undefined,
  view: View,
  t: number,
  effect: GrowthEffect,
  mode: Mode,
) {
  const { c, w, h } = resize(canvas);
  if (!w || !h || !study?.tracks.length || mode === 'seal' || !Number.isFinite(t)) {
    layers.delete(canvas);
    return;
  }
  const simplified = mode === 'parts';
  let layer = layers.get(canvas);
  if (!layer || layer.study !== study || layer.simplified !== simplified) {
    layer = {
      study,
      simplified,
      page: new Map(),
      bitmap: document.createElement('canvas'),
      fingerprint: '',
      through: 0,
    };
    layers.set(canvas, layer);
  }
  const { scale, to } = projection(w, h, view);
  if (scale <= 0 || !Number.isFinite(scale)) return;
  const i = Math.max(0, endThrough(study.tracks[0].raw, t) - 1);
  const end = i - (i % STEP);
  const { x, y } = to({ x: 0, y: 0 });
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const transform = (ctx: C) => {
    ctx.setTransform(dpr * scale, 0, 0, -dpr * scale, x * dpr, y * dpr);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  };
  c.save();
  if (effect === 'grow') {
    const cache = layer.bitmap;
    const key = [w, h, dpr, scale, x, y].join(':');
    const off = cache.getContext('2d')!;
    if (layer.fingerprint !== key || layer.through > end) {
      if (cache.width !== canvas.width || cache.height !== canvas.height) {
        cache.width = canvas.width;
        cache.height = canvas.height;
      } else {
        off.resetTransform();
        off.clearRect(0, 0, cache.width, cache.height);
      }
      transform(off);
      layer.fingerprint = key;
      layer.through = 0;
    }
    while (layer.through < end) {
      const first = layer.through;
      paint(off, strokes(layer, first, first + STEP), scale, 1);
      layer.through += STEP;
    }
    c.resetTransform();
    if (end) c.drawImage(cache, 0, 0);
    transform(c);
  } else {
    transform(c);
    for (let first = Math.max(0, end - TRAIL); first < end; first += STEP) {
      const fade = Math.max(0, 1 - (i - first - STEP) / TRAIL);
      paint(c, strokes(layer, first, first + STEP), scale, fade ** 1.55);
    }
  }
  if (end < i) paint(c, strokes(layer, end, i), scale, 1);
  c.restore();
  if (!simplified && i > 0) {
    c.save();
    motes(c, study, to, i);
    c.restore();
  }
}
