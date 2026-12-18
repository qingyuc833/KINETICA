import { bar, near, hint, projection, round, type Tool, type View } from './canvas';
import { type Scene, type Fixed, fresh, TAU } from './model';
import { armBase, dist, type State, type XY } from './solver';

export type BaseAction = { op: 'add'; item: Fixed & { id: string } };
export type Placement = { ids: string[]; base?: BaseAction };
export type Point = { raw: XY; p: XY; radius: number };
export type Aim = {
  tip: XY;
  anchor?: string;
  mount?: { on: string; arm: number; u: number };
  note?: string;
  invalid?: boolean;
};
export function baseAt(scene: Scene, p: XY): BaseAction {
  return { op: 'add', item: { kind: 'fixed', x: p.x, y: p.y, id: fresh(scene) } };
}
export const canDraw = (tool: Tool) => tool === 'motor' || tool === 'pendulum' || tool === 'spring';
export const mounting = (tool: Tool) => tool === 'pen' || tool === 'socket';
export const needsAnchor = (tool: Tool, ids: string[]) => ids.length < hint[tool].length - 1;
export function missingSupport(s: Scene, tool: Tool, ids: string[]) {
  return (
    !canDraw(tool) && (needsAnchor(tool, ids) || mounting(tool)) && !candidates(s, tool, ids).length
  );
}
export function candidates(s: Scene, tool: Tool, ids: string[]) {
  return s.parts.filter(
    (n) =>
      !ids.includes(n.id) &&
      (mounting(tool)
        ? n.kind !== 'fixed' && n.kind !== 'socket'
        : needsAnchor(tool, ids) && (tool !== 'gear' || n.kind === 'motor' || n.kind === 'gear')),
  );
}

// Resolve a single target for both the hover preview and the actual click.
// Keeping the arm index is important where two rods cross at a snap point.
export function aim(
  s: Scene,
  state: State,
  tool: Tool,
  ids: string[],
  { raw, p, radius }: Point,
  snap: boolean,
): Aim {
  if (mounting(tool)) {
    const hit = bar(s, state, raw, radius);
    if (!hit) return { tip: raw, invalid: true };
    const { on, arm } = hit,
      part = state[on],
      a = armBase(part, arm),
      b = part.tip;
    const quarter = Math.round(hit.u * 4) / 4;
    const u = round(snap && Math.abs(quarter - hit.u) * dist(a, b) < radius * 0.53 ? quarter : hit.u);
    const tip = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
    return { tip, mount: { on, arm, u }, note: on + ' · ' + Math.round(u * 100) + '%' };
  }
  if (needsAnchor(tool, ids)) {
    const n = near(s, state, raw, radius, tool, '', ids);
    if (n) return { tip: state[n.id].tip, anchor: n.id, note: n.id };
    return { tip: p, invalid: !canDraw(tool) };
  }
  if (tool === 'gear' && state[ids[0]]) {
    const b = state[ids[0]].base;
    const angle = Math.atan2(p.y - b.y, p.x - b.x);
    return { tip: p, note: Math.round((angle * 180) / Math.PI) + '°' };
  }
  const lengths = ids.flatMap((id) => (state[id] ? [round(dist(state[id].tip, p))] : []));
  const min = tool === 'pendulum' ? 10 : tool === 'spring' ? 6 : 1;
  const max = tool === 'motor' ? 350 : 600;
  const invalid = lengths.some((x) => x < min || x > max);
  const note = invalid
    ? min + '–' + max + ' mm'
    : lengths.length
      ? lengths.map((x) => +x.toFixed(1)).join(' + ') + ' mm'
      : undefined;
  return { tip: p, note, invalid };
}

export function drawPlacement(
  canvas: HTMLCanvasElement,
  view: View,
  s: Scene,
  state: State,
  tool: Tool,
  ids: string[],
  target: Aim | undefined,
  light: boolean,
) {
  const c = canvas.getContext('2d')!,
    w = canvas.clientWidth,
    h = canvas.clientHeight;
  const { to, scale } = projection(w, h, view);
  const teal = light ? '#07675b' : '#5be9d1',
    amber = light ? '#9c510b' : '#ffca79',
    red = light ? '#b82319' : '#ffa083';
  const ink = target?.invalid ? red : amber;
  c.save();
  c.lineCap = 'round';
  function segment(a: XY, b: XY, col: string, width: number) {
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.strokeStyle = col;
    c.lineWidth = width;
    c.stroke();
  }
  function ring(p: XY, r: number, col: string, width = 2) {
    c.beginPath();
    c.arc(p.x, p.y, r, 0, TAU);
    c.strokeStyle = col;
    c.lineWidth = width;
    c.stroke();
  }
  const labels: { x: number; y: number; size: number }[] = [];
  function badge(p: XY, text: string, accent: string, priority = false) {
    c.font = '600 13px "Segoe UI",sans-serif';
    const size = c.measureText(text).width + 16;
    if (p.x < 0 || p.x > w || p.y < 0 || p.y > h) return;
    const x = Math.max(2, Math.min(w - size - 2, p.x + 15)),
      y = Math.max(2, Math.min(h - 26, p.y < 39 ? p.y + 14 : p.y - 38));
    if (
      !priority &&
      (labels.some((q) => Math.abs(q.y - y) < 28 && x < q.x + q.size + 4 && q.x < x + size + 4) ||
        Object.values(state).some((q) => {
          const b = to(q.tip);
          return b.x > x - 14 && b.x < x + size + 14 && b.y > y - 14 && b.y < y + 38;
        }))
    )
      return;
    labels.push({ x, y, size });
    c.beginPath();
    c.roundRect(x, y, size, 24, 6);
    c.fillStyle = light ? '#fffff6' : '#0d2331';
    c.fill();
    c.strokeStyle = accent + 'a0';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = accent;
    c.fillText(text, x + 8, y + 17);
  }
  for (const part of candidates(s, tool, ids)) {
    const q = state[part.id];
    if (!q) continue;
    const active = target?.anchor === part.id || target?.mount?.on === part.id;
    const col = active ? amber : teal;
    const b = to(q.tip);
    if (mounting(tool)) {
      for (const a of q.other ? [q.base, q.other] : [q.base]) {
        segment(to(a), b, col + '55', 19);
        segment(to(a), b, col, 2);
      }
    }
    ring(b, 15, '#0a1c2c80', 5);
    ring(b, 15, col);
    if (!active && s.parts.length <= 10) badge(b, part.id, col);
  }
  for (const id of ids) {
    if (!state[id]) continue;
    const a = to(state[id].tip);
    ring(a, 15, amber);
    if (!target || needsAnchor(tool, ids)) continue;
    const b = to(target.tip);
    if (tool === 'gear') {
      const center = to(state[id].base);
      const part = s.parts.find((p) => p.id === id);
      if (part?.kind !== 'gear' && part?.kind !== 'motor') continue;
      const r = part.teeth * 0.8 * scale,
        angle = Math.atan2(b.y - center.y, b.x - center.x);
      const next = { x: center.x + 2 * r * Math.cos(angle), y: center.y + 2 * r * Math.sin(angle) };
      ring(center, r, teal, 1.5);
      ring(next, r, ink);
      ring(next, 5, ink);
      segment(center, next, ink, 1);
    } else {
      if (tool === 'motor') {
        c.setLineDash([4, 5]);
        ring(a, dist(a, b), ink + '99', 1.3);
        c.setLineDash([]);
      }
      if (tool === 'rail') segment({ x: 0, y: b.y }, { x: w, y: b.y }, ink + 'aa', 3);
      segment(a, b, ink + '52', 13);
      segment(a, b, ink, 2);
    }
  }
  if (target) {
    const p = to(target.tip);
    if (target.invalid && !target.note) {
      segment({ x: p.x - 5, y: p.y - 5 }, { x: p.x + 5, y: p.y + 5 }, red, 2);
      segment({ x: p.x + 5, y: p.y - 5 }, { x: p.x - 5, y: p.y + 5 }, red, 2);
    } else {
      ring(p, tool === 'pendulum' && ids.length ? 13 : 8, ink);
      ring(p, 2.5, ink, 4);
      if (target.note) badge(p, target.note, ink, true);
    }
  }
  c.restore();
}
