import type { Frame, Params } from './physics';
import type { Trial } from './session';
type Ctx = CanvasRenderingContext2D;
export type Point = { x: number; y: number };
export type Aim = { bob: 1 | 2; from: Point; to: Point };
const tau = 2 * Math.PI;
export const teal = '#58efd7',
  honey = '#ffb768';
function path(c: Ctx, pts: Point[], color: string | CanvasGradient, width = 1) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  for (const v of pts) c.lineTo(v.x, v.y);
  c.stroke();
}
function disc(c: Ctx, p: Point, r: number, color: string | CanvasGradient, stroke?: string, width = 1) {
  c.beginPath();
  c.arc(p.x, p.y, r, 0, tau);
  c.fillStyle = color;
  c.fill();
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke();
  }
}
function halo(c: Ctx, p: Point, r: number, color: string, strength: string) {
  const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  g.addColorStop(0, color + strength);
  g.addColorStop(1, color + '00');
  disc(c, p, r, g);
}
function ring(c: Ctx, o: Point, r: number, lo: number, hi: number, bright: string) {
  c.save();
  c.translate(o.x, o.y);
  c.strokeStyle = bright + '25';
  c.lineWidth = 1;
  c.beginPath();
  c.arc(0, 0, r, lo, hi);
  c.stroke();
  const steps = Math.round((180 * (hi - lo)) / tau);
  c.strokeStyle = bright + '59';
  c.beginPath();
  for (let i = 0; i < steps; i++) {
    const a = lo + (i * (hi - lo)) / steps,
      b = r + (i % 15 === 0 ? 10 : i % 5 === 0 ? 6 : 2);
    c.moveTo(r * Math.cos(a), r * Math.sin(a));
    c.lineTo(b * Math.cos(a), b * Math.sin(a));
  }
  c.stroke();
  c.restore();
}
function bar(c: Ctx, p: Point, q: Point, width: number) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(Math.atan2(q.y - p.y, q.x - p.x));
  const L = Math.hypot(q.y - p.y, q.x - p.x);
  const b = c.createLinearGradient(0, -width / 2, 0, width / 2);
  ['#d5e1e2', '#91a9b3', '#4a6a79', '#182f40', '#7f9eab'].forEach((v, i) => b.addColorStop(i / 4, v));
  c.fillStyle = b;
  c.fillRect(0, -width / 2, L, width);
  c.fillStyle = '#172938aa';
  c.fillRect(0, -0.6, L, 1.2);
  c.restore();
}
function anchor(c: Ctx, p: Point, r: number) {
  disc(c, p, r, '#142835', '#9ab8c5', 1.2);
  disc(c, p, r * 0.68, '#3a505d', '#667d85');
  disc(c, p, r * 0.37, '#121d27', '#bed6dd');
  disc(c, p, 1.5, '#c7dee3');
}
function jewel(c: Ctx, p: Point, r: number, color: string, lit: number) {
  halo(c, p, r * (3.5 + lit), color, lit > 0.4 ? '5b' : '32');
  disc(c, p, r + 3, '#10202b', color + '89', 1);
  const g = c.createRadialGradient(p.x - 0.34 * r, p.y - 0.43 * r, r * 0.04, p.x, p.y, r);
  g.addColorStop(0, '#fffce8');
  g.addColorStop(0.26, color);
  g.addColorStop(0.75, color + '7a');
  g.addColorStop(0.92, color + '33');
  g.addColorStop(1, color);
  disc(c, p, r, g, color, 1.1);
  disc(c, p, r * 0.7, 'transparent', '#f6f7e959', 0.7);
  disc(c, p, r + 6, 'transparent', color + '43');
}
function coil(c: Ctx, u: Point, v: Point) {
  c.save();
  c.translate(u.x, u.y);
  c.rotate(Math.atan2(v.y - u.y, v.x - u.x));
  const length = Math.hypot(v.y - u.y, v.x - u.x);
  const end = Math.min(length * 0.22, 27),
    h = Math.min(length / 19, 8);
  const pts = [
    { x: 0, y: 0 },
    { x: end, y: 0 },
  ];
  for (let i = 1; i < 300; i++) {
    const theta = (tau * i) / 20;
    pts.push({
      x: end + ((length - end * 2) * i) / 300 + Math.sin(theta) * h * 0.56,
      y: -h * Math.cos(theta),
    });
  }
  pts.push({ x: length - end, y: 0 }, { x: length, y: 0 });
  const grad = c.createLinearGradient(0, 0, length, 0);
  grad.addColorStop(0, teal);
  grad.addColorStop(0.47, '#eff4dd');
  grad.addColorStop(1, honey);
  path(c, pts, grad, 1.25);
  c.restore();
}
export function mount(p: Params, f: Frame, w: number, h: number) {
  const twins = p.rig === 'twins',
    L = twins ? Math.max(p.l1, p.l2) : p.l1 + p.l2;
  const pad = Math.min(33, Math.min(w, h) * 0.106);
  const scale = twins
    ? Math.min((w - 2 * pad) / (p.gap + 2 * L), (h - 2 * pad) / (2 * L))
    : Math.min(w - 2 * pad, h - 2 * pad) / (2 * L);
  const offset = twins ? Math.min(L * 0.41, Math.max(0, L - Math.max(f.y1, f.y2)) * 0.52) : 0;
  const project = (x: number, y: number) => ({
    x: w * 0.5 + x * scale,
    y: h * 0.5 - (offset + y) * scale,
  });
  return {
    project,
    scale,
    one: project(f.x1, f.y1),
    two: project(f.x2, f.y2),
    o: project(twins ? -p.gap * 0.5 : 0, 0),
    b: project(p.gap * 0.5, 0),
  };
}
export function machine(c: Ctx, p: Params, list: Frame[], i: number, w: number, h: number, aim?: Aim) {
  const f = list[i],
    { project, scale, one, two, o, b } = mount(p, f, w, h);
  const twins = p.rig === 'twins',
    r = Math.max(8, Math.min(18, Math.min(w, h) * 0.043));
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (twins) {
    for (const [v, len, col] of [
      [o, p.l1, teal],
      [b, p.l2, honey],
    ] as const) {
      ring(c, v, scale * len, 0.52, Math.PI - 0.52, col);
      c.setLineDash([2, 5]);
      path(c, [v, { x: v.x, y: v.y + scale * len + 20 }], '#a5ccdb61');
      c.setLineDash([]);
      path(
        c,
        [
          { x: v.x - 33, y: v.y },
          { x: v.x + 33, y: v.y },
        ],
        '#94adbc9c',
        2,
      );
      for (let x = -28; x < 30; x += 8)
        path(
          c,
          [
            { x: v.x + x, y: v.y - 1 },
            { x: v.x + x + 5, y: v.y - 7 },
          ],
          '#94adbc7d',
        );
    }
    if (p.k > 0) coil(c, one, two);
  } else {
    ring(c, o, scale * (p.l1 + p.l2), 0, tau, '#a1cbde');
    c.setLineDash([2, 6]);
    disc(c, o, p.l1 * scale, 'transparent', teal + '65');
    c.setLineDash([]);
  }
  for (const id of [1, 2]) {
    const col = id === 1 ? teal : honey;
    const n = twins ? 150 : 900;
    for (let j = 0; j < 30; j++) {
      const pts = [];
      for (let t = Math.max(0, i - ((30 - j) * n) / 30); t <= i - ((29 - j) * n) / 30; t++) {
        const a = list[t];
        pts.push(id === 1 ? project(a.x1, a.y1) : project(a.x2, a.y2));
      }
      if (!pts.length) continue;
      c.globalAlpha = Math.pow((j + 1) / 30, 1.5);
      path(c, pts, col + '1d', 10);
      path(c, pts, col, 1 + j * 0.047);
      c.globalAlpha = 1;
    }
  }
  bar(c, o, one, r * 0.48);
  bar(c, twins ? b : one, two, r * 0.48);
  anchor(c, o, r * 0.62);
  if (twins) anchor(c, b, r * 0.62);
  jewel(c, one, r * Math.pow(p.m1, 0.18), teal, f.e1 / (f.total || 1));
  jewel(c, two, r * Math.pow(p.m2, 0.18), honey, f.e2 / (f.total || 1));
  if (aim) {
    const a = aim.bob === 1 ? one : two,
      dx = aim.to.x - aim.from.x,
      dy = aim.to.y - aim.from.y,
      l = Math.min(140, Math.hypot(dx, dy));
    c.save();
    c.translate(a.x, a.y);
    c.rotate(Math.atan2(dy, dx));
    c.strokeStyle = '#fff8de';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(l, 0);
    c.lineTo(l - 9, -5);
    c.moveTo(l, 0);
    c.lineTo(l - 9, 5);
    c.stroke();
    c.restore();
    disc(c, a, r + 10, 'transparent', '#fff8de');
  }
  c.restore();
  return { one, two };
}

// A rotating sheet records the horizontal displacements of the two rods in
// perpendicular directions. Each stroke has a family of offset, twisted fibres.
// Commit fixed, complete stroke blocks only. This makes backward seeks reproducible.
export function engraving() {
  let plate: HTMLCanvasElement | undefined,
    last = 0,
    source: Frame[] | undefined;
  return (c: Ctx, frames: Frame[], index: number, w: number, h: number, dpr: number) => {
    const span = Math.min(w, h),
      size = Math.round(span * dpr);
    if (size < 1) return;
    if (!plate || plate.width !== size || frames !== source || index < last) {
      plate = document.createElement('canvas');
      plate.width = plate.height = size;
      source = frames;
      last = 0;
    }
    const brush = plate.getContext('2d')!;
    const center = { x: w / 2, y: h / 2 };
    const radius = span * 0.42;
    ring(c, center, radius * 1.055, 0, tau, '#92afbd');
    const point = (t: number, u: number) => {
      const f = frames[t];
      const x = Math.sin(f.q1),
        y = Math.sin(f.q2),
        r = Math.hypot(x, y);
      const a = ((t * tau) / 3840) * 0.625 + u * (0.19 + 0.14 * Math.cos(f.q1 - f.q2));
      const s = (0.962 + 0.098 * u) / Math.sqrt(0.36 + r * r);
      return { x: s * (x * Math.cos(a) - y * Math.sin(a)), y: s * (y * Math.cos(a) + x * Math.sin(a)) };
    };
    const block = (b: Ctx, from: number, to: number) => {
      b.globalCompositeOperation = 'lighter';
      b.lineCap = 'round';
      for (let n = -10; n <= 10; n++) {
        const u = n / 10;
        const col =
          n < 0 ? (n < -6 ? '#55aaff' : teal) : n > 0 ? (n > 6 ? '#ff884f' : honey) : '#e8fff7';
        const pts = [];
        for (let j = from; j <= to; j += 2) pts.push(point(j, u));
        if ((to - from) % 2) pts.push(point(to, u));
        const width = n === 0 || Math.abs(n) === 10 ? 1.12 : 0.66;
        path(b, pts, col + (width > 1 ? '89' : '3d'), width / radius);
        if (n % 5 === 0) path(b, pts, col + '06', 6 / radius);
      }
    };
    brush.setTransform(radius * dpr, 0, 0, radius * dpr, size / 2, size / 2);
    for (; last + 48 <= index; last += 48) block(brush, last, last + 48);
    c.save();
    c.translate(center.x, center.y);
    c.globalCompositeOperation = 'lighter';
    c.drawImage(plate, -span / 2, -span / 2, span, span);
    c.scale(radius, radius);
    if (index > last) block(c, last, index);
    const head = point(index, 0);
    halo(c, head, 16 / radius, '#feedd4', '87');
    disc(c, head, 2.3 / radius, '#fdf9e0');
    c.restore();
  };
}
export function fit(canvas: HTMLCanvasElement, dpr = Math.min(2, devicePixelRatio)) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const c = canvas.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h, dpr };
}
export function chart(c: Ctx, r: Trial, w: number, h: number) {
  const twins = r.s.params.rig === 'twins';
  const series = twins
    ? [r.a.map((f) => f.e1), r.a.map((f) => f.e2), r.a.map((f) => f.spring)]
    : [r.distance];
  const peak = Math.max(...series.flat(), 1e-8);
  c.save();
  for (let j = 0; j <= 16; j++) {
    const x = (w * j) / 16;
    path(
      c,
      [
        { x, y: 0 },
        { x, y: h },
      ],
      j % 4 === 0 ? '#85b4c244' : '#85b4c218',
    );
  }
  for (const [i, line] of series.entries()) {
    const col = twins ? [teal, honey, '#c5c0fb'][i] : honey;
    const pts = line.map((v, j) => ({ x: (w * j) / 3840, y: h - 3 - (v / peak) * (h - 8) }));
    path(c, pts, col, i === 2 ? 1 : 1.6);
    c.lineTo(w, h);
    c.lineTo(0, h);
    const fill = c.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, col + '35');
    fill.addColorStop(1, col + '02');
    c.fillStyle = fill;
    c.fill();
  }
  c.restore();
}
