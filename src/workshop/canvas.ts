import { armBase, dist, position, compile, local, type XY, type State, type Box } from './solver';
import {
  partsOf,
  TAU,
  type Scene,
  type Item,
  type Part,
  type Action,
  pen,
  fresh,
  RAD,
  HZ,
} from './model';
import type { Study } from './ensemble';
import { hues, darks, fit } from './print';
export type Tool = 'pick' | Item['kind'];
export type Mode = 'parts' | 'both' | 'art' | 'seal';
export type View = { cx: number; cy: number; zoom: number; size: number };
type C = CanvasRenderingContext2D;
export const initial = (): View => ({ cx: 0, cy: 0, size: 310, zoom: 1 });
export const modes = { parts: '机构', both: '叠印', art: '作品', seal: '签名' };
export const tools: Record<Tool, string> = {
  pick: '选择',
  fixed: '定轴',
  motor: '电机',
  gear: '齿轮',
  joint: '双杆',
  rail: '滑轨',
  pendulum: '摆锤',
  spring: '弹簧',
  socket: '杆轴',
  pen: '画笔',
};
export const hint: Record<Tool, string[]> = {
  pick: ['拖动轴或笔尖调整位置，拖空白处平移'],
  fixed: ['点一下，放置固定轴'],
  motor: ['拖出旋臂，或点一下定轴心', '点一下，定旋臂的长度和方向'],
  gear: ['选亮起的电机或齿轮末端', '点一下，定齿轮的安装方向'],
  joint: ['选第一根轴', '选另一根亮起的轴', '点一下，两根杆在这里相接'],
  rail: ['选一根轴带动滑块', '点一下，放置水平滑块'],
  pendulum: ['拖出摆杆，或点一下定支点', '点偏离正下方的位置放摆球'],
  spring: ['拖出弹簧，或点一下定支点', '点一下，定弹簧的长度和方向'],
  socket: ['点亮起的杆，在这里加轴'],
  pen: ['点亮起的杆，笔尖会跟着它画'],
};
export const round = (x: number) => Math.round(x * 1000) / 1000;
export const norm = (a: number) => (((a % 360) + 540) % 360) - 180;
// Reading the stored timestamp is more robust than floor(t * Hz) when the
// user seeks to exactly k / Hz, e.g. 123 / 240 in binary floating point.
export function endThrough(points: { t: number }[], t: number) {
  let lo = 0,
    hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
// Initial-state geometry for both the construction gesture and tip editing.
function release(kind: 'pendulum' | 'spring', base: XY, p: XY) {
  const length = round(dist(base, p));
  if (length < (kind === 'pendulum' ? 10 : 6) || length > 600)
    throw Error(
      kind === 'pendulum' ? '摆长应在 10 至 600 mm 之间。' : '请在支点 6 至 600 mm 内放置滑块。',
    );
  const direction = Math.atan2(p.y - base.y, p.x - base.x) / RAD;
  return { length, angle: round(norm(direction + (kind === 'pendulum' ? 90 : 0))) };
}
export function projection(w: number, h: number, view: View) {
  const scale = (Math.min(w, h) * view.zoom) / view.size;
  const to = (p: XY): XY => ({ x: w / 2 + (p.x - view.cx) * scale, y: h / 2 - (p.y - view.cy) * scale });
  const from = (p: XY): XY => ({
    x: view.cx + (p.x - w / 2) / scale,
    y: view.cy - (p.y - h / 2) / scale,
  });
  return { scale, to, from };
}
export function frame(b: Box, w: number, h: number, k = 1.21): View {
  const { cx, cy } = fit(b);
  return {
    cx,
    cy,
    zoom: 1,
    size: k * Math.max(62, (b.x1 - b.x0) * Math.min(1, h / w), (b.y1 - b.y0) * Math.min(1, w / h)),
  };
}
export function partial(s: Scene, t: number) {
  const at = compile(s);
  try {
    return at(t);
  } catch {
    for (let n = s.parts.length - 1; n >= 0; n--) {
      try {
        return at(t, n);
      } catch {}
    }
    return {} as State;
  }
}
export function near(
  s: Scene,
  state: State,
  p: XY,
  r: number,
  tool: Tool,
  preferred = '',
  exclude: string[] = [],
) {
  const hits = partsOf(s).filter(
    (n) =>
      !exclude.includes(n.id) &&
      (n.kind === 'pen'
        ? state[n.on] && tool === 'pick'
        : state[n.id] && (tool !== 'gear' || n.kind === 'motor' || n.kind === 'gear')),
  );
  return hits
    .map((n) => ({ n, d: dist(position(state, n), p) }))
    .filter((h) => h.d < r)
    .sort(
      (a, b) =>
        (Math.abs(a.d - b.d) > 1e-8 ? a.d - b.d : 0) ||
        Number(b.n.id === preferred) - Number(a.n.id === preferred) ||
        Number(b.n.kind === 'pen') - Number(a.n.kind === 'pen'),
    )[0]?.n;
}
export function bar(s: Scene, state: State, p: XY, r: number) {
  const all: { on: string; arm: number; d: number; u: number }[] = [];
  for (const n of s.parts) {
    const step = state[n.id];
    if (!step || n.kind === 'fixed' || n.kind === 'socket') continue;
    for (const arm of step.other ? [0, 1] : [0]) {
      const b = armBase(step, arm),
        m = local(state, n.id, arm, p);
      const u = Math.min(1, Math.max(0, m.along));
      const d = dist(p, { x: b.x + (step.tip.x - b.x) * u, y: b.y + (step.tip.y - b.y) * u });
      if (d <= r) all.push({ on: n.id, arm, d, u });
    }
  }
  return all.sort((a, b) => a.d - b.d)[0];
}
export function dragEdit(n: Item, p: XY, state: State, t: number): Action {
  const q = n.kind === 'pen' ? undefined : state[n.id];
  let patch: Record<string, unknown>;
  switch (n.kind) {
    case 'fixed':
      patch = { x: round(p.x), y: round(p.y) };
      break;
    case 'motor':
    case 'gear': {
      const b = q!.base;
      patch = {
        r: Math.max(1, round(dist(b, p))),
        phase: round(norm((Math.atan2(p.y - b.y, p.x - b.x) - q!.rate! * t) / RAD)),
      };
      break;
    }
    case 'pendulum':
    case 'spring': {
      if (t > 1e-8) throw Error('请先回到起点，再拖动初始位置。');
      const { length, angle } = release(n.kind, q!.base, p);
      patch = n.kind === 'pendulum' ? { length, angle } : { angle, extension: round(length - n.rest) };
      break;
    }
    case 'socket':
    case 'pen': {
      const m = local(state, n.on, n.arm, p);
      patch = { along: round(m.along), offset: round(m.offset) };
      break;
    }
    case 'joint': {
      const a = q!.base,
        b = q!.other!;
      patch = {
        ra: round(dist(a, p)),
        rb: round(dist(b, p)),
        side: Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) || 1,
      };
      break;
    }
    case 'rail': {
      const a = q!.base;
      patch = {
        x: round(p.x),
        y: round(p.y),
        length: round(dist(a, p)),
        side:
          Math.sign((p.x - a.x) * Math.cos(n.angle * RAD) + (p.y - a.y) * Math.sin(n.angle * RAD)) || 1,
      };
      break;
    }
  }
  return { op: 'set', id: n.id, patch };
}
export function buildPart(
  s: Scene,
  state: State,
  tool: Tool,
  ids: string[],
  p: XY,
  t: number,
  r: number,
  mount?: Pick<ReturnType<typeof bar>, 'on' | 'arm' | 'u'>,
) {
  const id = fresh(s),
    tip = state[ids[0]]?.tip;
  const make = (item: Item): Action => ({ op: 'add', item });
  switch (tool) {
    case 'fixed':
      return make({ id, kind: 'fixed', x: p.x, y: p.y });
    case 'pen':
    case 'socket': {
      const hit = mount ?? bar(s, state, p, r);
      if (!hit) throw Error('在杆身或末端点一下才能安装。');
      const u = round(hit.u);
      return make(
        tool === 'pen'
          ? pen(fresh(s, 'P'), hit.on, s.pens.length, u, 0, hit.arm)
          : { id, kind: 'socket', on: hit.on, arm: hit.arm, along: u, offset: 0 },
      );
    }
    case 'motor': {
      const turns = s.parts.find((n) => n.kind === 'motor') ? -5 : 3;
      return make({
        kind: 'motor',
        at: ids[0],
        id,
        r: round(dist(tip, p)),
        turns,
        phase: round(norm(Math.atan2(p.y - tip.y, p.x - tip.x) / RAD - turns * t * 22.5)),
        teeth: 40,
      });
    }
    case 'pendulum':
    case 'spring': {
      if (t > 1e-8) throw Error('请先回到起点，设定释放位置。');
      const { length, angle } = release(tool, tip, p);
      if (tool === 'pendulum')
        return make({
          id,
          kind: tool,
          at: ids[0],
          length,
          angle,
          velocity: 0,
          damping: 0.085,
          gravity: 9.81,
        });
      // Default to a horizontal table. A positive initial extension starts the
      // oscillator even when the chosen guide points straight up on screen.
      const rest = Math.max(5, round(length * 0.8));
      return make({
        id,
        kind: tool,
        at: ids[0],
        rest,
        extension: round(length - rest),
        angle,
        velocity: 0,
        mass: 0.2,
        stiffness: 30,
        damping: 0.035,
        gravity: 0,
      });
    }
    case 'gear': {
      const d = s.parts.find((n) => n.id === ids[0])!;
      if (d.kind !== 'gear' && d.kind !== 'motor') throw Error('请选择齿轮或电机。');
      const b = state[d.id].base;
      return make({
        kind: 'gear',
        id,
        drive: d.id,
        phase: 0,
        r: round(0.62 * d.teeth),
        teeth: d.teeth,
        azimuth: round(Math.atan2(p.y - b.y, p.x - b.x) / RAD),
      });
    }
    case 'joint': {
      const b = state[ids[1]].tip;
      return make({
        id,
        kind: 'joint',
        a: ids[0],
        b: ids[1],
        ra: round(dist(tip, p)),
        rb: round(dist(b, p)),
        side: Math.sign((b.x - tip.x) * (p.y - tip.y) - (b.y - tip.y) * (p.x - tip.x)) || 1,
      });
    }
    case 'rail':
      return make({
        id,
        kind: 'rail',
        a: ids[0],
        x: p.x,
        y: p.y,
        length: round(dist(p, tip)),
        angle: 0,
        side: Math.sign(p.x - tip.x) || 1,
      });
    default:
      throw Error('请先选择工具。');
  }
}
function circle(c: C, p: XY, r: number, fill: string | CanvasGradient | null, edge?: string, w = 1) {
  c.beginPath();
  c.arc(p.x, p.y, r, 0, TAU);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (edge) {
    c.lineWidth = w;
    c.strokeStyle = edge;
    c.stroke();
  }
}
function line(c: C, p: XY, q: XY, col: string | CanvasGradient, w = 1) {
  c.beginPath();
  c.moveTo(p.x, p.y);
  c.lineTo(q.x, q.y);
  c.strokeStyle = col;
  c.lineWidth = w;
  c.stroke();
}
function metal(c: C, r: number, gold: boolean) {
  const g = c.createLinearGradient(0, -r, 0, r);
  const colors = gold
    ? ['#ffe3a5', '#c99151', '#875337', '#cb9552', '#efbf78', '#684328']
    : ['#d5e5dd', '#7facae', '#476875', '#304c57', '#8daba8', '#31414a'];
  colors.forEach((s, i) => g.addColorStop(i / 5, s));
  return g;
}
function rod(c: C, a: XY, b: XY, w: number, gold = true) {
  c.save();
  c.translate(a.x, a.y);
  c.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  const end = { x: dist(a, b), y: 0 },
    o = { x: 0, y: 0 };
  c.lineCap = 'round';
  line(c, { x: 0, y: 3 }, { x: end.x, y: 3 }, '#0009', w + 2);
  line(c, o, end, '#203037', w + 2);
  line(c, o, end, metal(c, w / 2, gold), w);
  if (end.x > 3 * w) {
    line(c, { x: w, y: 0 }, { x: end.x - w, y: 0 }, gold ? '#724627' : '#1d3440', w * 0.32);
    line(c, { x: w, y: 1.2 }, { x: end.x - w, y: 1.2 }, gold ? '#deb477' : '#a0babb', 0.85);
  }
  c.restore();
}
function bolt(c: C, p: XY, r: number, selected: boolean) {
  c.save();
  c.translate(p.x, p.y);
  const z = { x: 0, y: 0 };
  circle(c, z, r + 1.4, '#13202c', '#b28146');
  circle(c, z, r, metal(c, r, true), '#ffdeb0');
  circle(c, z, r * 0.63, '#202d34', '#55381b');
  circle(c, z, r * 0.37, metal(c, 6, false));
  line(c, { x: -r * 0.23, y: r * 0.15 }, { x: r * 0.23, y: -r * 0.15 }, '#202e35', 1.3);
  if (selected) circle(c, z, r + 6, null, '#ffdc92', 1.4);
  c.restore();
}
function pendulum(c: C, a: XY, b: XY, selected: boolean) {
  const r = Math.min(19, Math.max(10, dist(a, b) * 0.24));
  rod(c, a, b, 6.5, false);
  c.save();
  c.translate(b.x, b.y);
  const zero = { x: 0, y: 0 };
  circle(c, { x: 0, y: 2 }, r + 2, '#03132180');
  circle(c, zero, r + 1, '#1c2a38', '#784624');
  circle(c, zero, r, metal(c, r, true), '#ffdaa1');
  const enamel = c.createRadialGradient(-0.28 * r, -0.5 * r, 0.02 * r, 0, 0, r);
  enamel.addColorStop(0, '#b8e5d7');
  enamel.addColorStop(0.28, '#469691');
  enamel.addColorStop(0.63, '#174c55');
  enamel.addColorStop(0.85, '#0c2634');
  enamel.addColorStop(1, '#0f3c47');
  circle(c, zero, r * 0.79, enamel, '#583918');
  circle(c, zero, r * 0.66, null, '#e9ca8933');
  if (r >= 15)
    for (let i = 0; i < 12; i++) {
      c.rotate(TAU / 12);
      line(c, { x: r * 0.69, y: 0 }, { x: r * 0.78, y: 0 }, '#e2c08a', 0.9);
    }
  if (selected) circle(c, zero, r + 4, null, '#fada9d', 1.4);
  c.restore();
}
function spring(c: C, a: XY, b: XY, restPx: number, selected: boolean) {
  const d = dist(a, b);
  c.save();
  c.translate(a.x, a.y);
  c.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  const r = Math.min(9, Math.max(3, restPx * 0.08)),
    edge = Math.min(15, d * 0.22);
  // The guide has a witness mark at the spring's unloaded length.
  c.lineCap = 'round';
  line(c, { x: 0, y: 0 }, { x: Math.max(d, restPx) + 4, y: 0 }, '#344d54', 4.5);
  line(c, { x: 0, y: -1 }, { x: Math.max(d, restPx) + 4, y: -1 }, '#dce7e5b8', 1.4);
  line(c, { x: restPx, y: -r - 5 }, { x: restPx, y: r + 5 }, '#f3ca7eac', 1.8);
  const pitch = (d - 2 * edge) / 10;
  // Project a helical wire in two passes around its guide. The number
  // of turns is fixed as the released mass compresses the spring.
  const back = new Path2D(),
    front = new Path2D();
  for (let i = 0; i < 10; i++) {
    const x = edge + pitch * i;
    back.moveTo(x, -r);
    back.bezierCurveTo(x + 0.25 * pitch, -r, x + 0.25 * pitch, r, x + 0.5 * pitch, r);
    front.moveTo(x + 0.5 * pitch, r);
    front.bezierCurveTo(x + 0.75 * pitch, r, x + 0.75 * pitch, -r, x + pitch, -r);
  }
  front.moveTo(0, 0);
  front.lineTo(edge * 0.52, 0);
  front.lineTo(edge, -r);
  front.moveTo(d - edge, -r);
  front.lineTo(d - edge * 0.5, 0);
  front.lineTo(d, 0);
  c.strokeStyle = '#6b4529';
  c.lineWidth = 2.2;
  c.stroke(back);
  c.strokeStyle = '#1f242c';
  c.lineWidth = 4;
  c.stroke(front);
  c.strokeStyle = metal(c, r, true);
  c.lineWidth = 2.7;
  c.stroke(front);
  c.strokeStyle = '#ffeac5a0';
  c.lineWidth = 0.65;
  c.stroke(front);
  c.translate(d, 0);
  c.beginPath();
  c.roundRect(-11, -15, 22, 30, 4);
  c.fillStyle = metal(c, 15, false);
  c.fill();
  c.strokeStyle = '#9ab3ad';
  c.lineWidth = 1;
  c.stroke();
  for (const y of [-12, 12]) line(c, { x: -9, y }, { x: 9, y }, '#ddae6a', 1.6);
  if (selected) {
    c.beginPath();
    c.roundRect(-15, -19, 30, 38, 6);
    c.lineWidth = 1.4;
    c.strokeStyle = '#fada9d';
    c.stroke();
  }
  c.restore();
}
function wheel(c: C, center: XY, angle: number, r: number, teeth: number, gold: boolean) {
  const o = { x: 0, y: 0 };
  c.save();
  c.translate(center.x, center.y);
  c.rotate(-angle);
  const path = new Path2D();
  for (let i = 0; i < teeth; i++)
    for (const [x, h] of [
      [-0.5, -1],
      [-0.33, -1],
      [-0.19, 1],
      [0.19, 1],
      [0.33, -1],
    ]) {
      const a = ((i + x) * TAU) / teeth,
        rad = r * (1 + (h * 0.9) / teeth);
      path.lineTo(rad * Math.cos(a), rad * Math.sin(a));
    }
  path.closePath();
  const inner = r * 0.79;
  path.moveTo(inner, 0);
  path.arc(0, 0, inner, 0, TAU);
  c.fillStyle = metal(c, r, gold);
  c.fill(path, 'evenodd');
  c.strokeStyle = gold ? '#f3cf8b' : '#afcac5';
  c.lineWidth = 0.7;
  c.stroke(path);
  circle(c, o, r * 0.85, null, '#222c3599', 1.1);
  for (let j = 0; j < 6; j++) {
    c.rotate(TAU / 6);
    line(c, o, { x: inner, y: 0 }, metal(c, r * 0.12, gold), r * 0.095);
    circle(c, { x: r * 0.88, y: 0 }, r * 0.022, '#0c1723');
  }
  circle(c, o, r * 0.21, metal(c, r / 6, gold), '#eed5a3');
  c.restore();
}
export function resize(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const c = canvas.getContext('2d')!;
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}
export function backdrop(
  canvas: HTMLCanvasElement,
  mode: Mode,
  r: Study | undefined,
  view: View,
  grid: boolean,
  image?: HTMLImageElement,
  suppressArt = false,
) {
  const { c, w, h } = resize(canvas),
    { to, scale } = projection(w, h, view);
  const light = mode === 'seal' || (r?.scene.settings.style === 'ink' && mode !== 'parts');
  if (grid && mode !== 'art' && mode !== 'seal') {
    const o = to({ x: 0, y: 0 });
    let step = 10 * scale;
    if (!step) return;
    while (step < 13) step *= 2;
    while (step > 40) step /= 2;
    c.fillStyle = light ? '#70371133' : '#96b3bc39';
    for (let x = o.x % step; x < w; x += step)
      for (let y = o.y % step; y < h; y += step) c.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
    const col = light ? '#89663928' : '#7fabb628';
    line(c, { x: o.x, y: 0 }, { x: o.x, y: h }, col);
    line(c, { x: 0, y: o.y }, { x: w, y: o.y }, col);
  }
  if (suppressArt && mode !== 'seal') return;
  if (r && image?.complete && image.naturalWidth && mode !== 'parts') {
    const { size, cx, cy } = fit(r.ink),
      l = mode === 'seal' ? Math.min(w, h) * 0.85 : (scale * size * 1200) / 935;
    const p = mode === 'seal' ? { x: w / 2, y: h / 2 } : to({ x: cx, y: cy });
    c.drawImage(image, p.x - l / 2, p.y - l / 2, l, l);
  }
  if (r && mode === 'parts') {
    for (const [i, tr] of r.tracks.entries()) {
      c.beginPath();
      for (const q of tr.path) {
        const p = to(q);
        c.lineTo(p.x, p.y);
      }
      c.strokeStyle = hues[r.scene.pens[i].color] + 'a0';
      c.lineWidth = 1.45;
      c.stroke();
    }
  }
}
export function live(
  canvas: HTMLCanvasElement,
  s: Scene,
  state: State,
  mode: Mode,
  r: Study | undefined,
  t: number,
  view: View,
  selected: string | readonly string[],
  ids: string[],
  placing = false,
  label?: string,
) {
  const { c, w, h } = resize(canvas);
  if (mode === 'seal') return;
  const { to, scale } = projection(w, h, view);
  const chosen = (id: string) =>
    typeof selected === 'string' ? selected === id : selected.includes(id);
  const mech = mode !== 'art',
    light = s.settings.style === 'ink' && mode !== 'parts';
  c.lineJoin = 'round';
  if (mech) {
    const gears = new Set(s.parts.flatMap((p) => (p.kind === 'gear' ? [p.drive, p.id] : [])));
    const wheelPhase: Record<string, number> = {};
    for (const p of s.parts) {
      const q = state[p.id];
      if (!q) continue;
      const a = to(q.base),
        b = to(q.tip);
      if (p.kind === 'motor' || p.kind === 'gear') {
        if (gears.has(p.id)) {
          // Tooth phase is independent of the eccentric pin's phase.
          let phase = q.angle! - p.phase * RAD;
          if (p.kind === 'gear') {
            const parent = s.parts.find((e) => e.id === p.drive) as Part & { teeth: number };
            const az = p.azimuth * RAD;
            phase = az + Math.PI + (Math.PI + (az - wheelPhase[p.drive]) * parent.teeth) / p.teeth;
          }
          wheelPhase[p.id] = phase;
          wheel(c, a, phase, p.teeth * 0.8 * scale, p.teeth, p.kind === 'gear');
        } else {
          c.setLineDash([3, 5]);
          circle(c, a, p.r * scale, null, light ? '#2b554654' : '#a1cbd158');
          c.setLineDash([]);
        }
      }
      if (p.kind === 'rail') {
        c.save();
        c.translate(b.x, b.y);
        c.rotate(-p.angle * RAD);
        for (const y of [-9, 9]) line(c, { x: -w * 2, y }, { x: w * 2, y }, '#779ca1ad', 2);
        c.fillStyle = metal(c, 10, false);
        c.fillRect(-18, -10, 36, 20);
        c.restore();
      }
    }
    for (const p of s.parts) {
      const q = state[p.id];
      if (!q) continue;
      const a = to(q.base),
        b = to(q.tip);
      if (p.kind === 'fixed') {
        circle(c, b, 20, '#132733', '#ab956faa', 1.5);
        for (let k = 0; k < 4; k++)
          circle(
            c,
            { x: b.x + Math.cos((k * TAU) / 4) * 16, y: b.y + Math.sin((k * TAU) / 4) * 16 },
            1.6,
            '#aabcbf',
          );
        continue;
      }
      if (p.kind === 'socket') continue;
      if (chosen(p.id)) {
        c.lineCap = 'round';
        line(c, a, b, '#fbdf9433', 19);
        if (q.other) line(c, to(q.other), b, '#fbdf9433', 19);
      }
      if (p.kind === 'pendulum') {
        pendulum(c, a, b, chosen(p.id) || ids.includes(p.id));
        continue;
      }
      if (p.kind === 'spring') {
        spring(c, a, b, p.rest * scale, chosen(p.id) || ids.includes(p.id));
        continue;
      }
      if (q.other) rod(c, to(q.other), b, 11, false);
      rod(c, a, b, 12, p.kind !== 'gear' && p.kind !== 'rail');
      if (p.kind === 'gear') bolt(c, a, 9, false);
    }
    for (const m of [...s.parts.filter((p) => p.kind === 'socket'), ...s.pens]) {
      const host = state[m.on];
      if (!host) continue;
      const a = armBase(host, m.arm),
        b = host.tip,
        q = to(position(state, m)),
        p = to({ x: a.x + (b.x - a.x) * m.along, y: a.y + (b.y - a.y) * m.along });
      if (m.along < 0 || m.along > 1) rod(c, to(m.along < 0 ? a : b), p, 8);
      if (dist(p, q) > 2) {
        rod(c, p, q, 7, false);
        bolt(c, p, 4, false);
      }
    }
    for (const p of s.parts) {
      if (!state[p.id]) continue;
      const b = to(state[p.id].tip);
      bolt(
        c,
        b,
        p.kind === 'fixed' ? 11 : 7,
        p.kind !== 'pendulum' && p.kind !== 'spring' && (chosen(p.id) || ids.includes(p.id)),
      );
      if (mode === 'parts' && !placing) {
        c.font = 'bold 12px Consolas';
        c.fillStyle = '#091924d9';
        c.fillRect(b.x + 10, b.y - 27, c.measureText(p.id).width + 7, 17);
        c.fillStyle = '#f7e4c7';
        c.fillText(p.id, b.x + 13, b.y - 14);
      }
    }
  }
  const index = r?.tracks.length ? endThrough(r.tracks[0].raw, t) - 1 : 0;
  for (const [i, p] of s.pens.entries()) {
    if (!state[p.on]) continue;
    const b = to(position(state, p)),
      col = (light ? darks : hues)[p.color];
    const path = r?.tracks[i]?.path;
    if (path) {
      let start = Math.max(0, endThrough(path, (index - 63) / HZ) - 1);
      for (let j = 0; j < 9; j++) {
        const until = j === 8 ? t : (index - 56 + j * 7) / HZ;
        if (until <= 0) continue;
        c.beginPath();
        let k = start;
        for (; k < path.length && path[k].t <= until; k++) {
          const q = to(path[k]);
          c.lineTo(q.x, q.y);
        }
        start = Math.max(0, k - 1);
        if (j === 8) c.lineTo(b.x, b.y);
        c.globalAlpha = (j + 1) / 9;
        c.lineWidth = 1 + 0.46 * j;
        c.strokeStyle = col;
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    c.save();
    c.shadowColor = col;
    c.shadowBlur = 12;
    circle(c, b, 6.5, col, '#091722', 1.5);
    circle(c, b, 3.2, '#fff9e5');
    c.restore();
    if (mech && chosen(p.id)) circle(c, b, 13, null, col, 1.5);
    if (mode === 'parts' && !placing) {
      c.font = 'bold 12px Consolas';
      c.fillStyle = col;
      c.fillText(p.id, b.x + 12, b.y + 18);
    }
  }
  if (label && mode === 'both') {
    const n = partsOf(s).find((n) => chosen(n.id));
    if (!n || !state[n.kind === 'pen' ? n.on : n.id]) return;
    const b = to(position(state, n));
    if (b.x < 0 || b.y < 0 || b.x > w || b.y > h) return;
    c.save();
    c.font = '600 12px "Segoe UI","Microsoft YaHei",sans-serif';
    const size = Math.min(w - 4, c.measureText(label).width + 18);
    const side = b.x + size + 32 < w ? 1 : -1;
    const x = Math.max(2, Math.min(w - size - 2, b.x + (side === 1 ? 26 : -26 - size)));
    const y = b.y < 54 ? b.y + 21 : b.y - 47;
    const col = light ? '#123f3b' : '#ffce83';
    line(
      c,
      { x: b.x + side * 10, y: b.y + (b.y < 54 ? 10 : -10) },
      { x: side > 0 ? x : x + size, y: y + 13 },
      col,
      1.4,
    );
    c.beginPath();
    c.roundRect(x, y, size, 26, 7);
    c.fillStyle = light ? '#fffcf3' : '#0e2631';
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = col;
    c.stroke();
    c.fillStyle = col;
    c.fillText(label, x + 9, y + 17, Math.max(1, size - 18));
    c.restore();
  }
}
