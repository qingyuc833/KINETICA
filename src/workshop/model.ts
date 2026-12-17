import { KWork } from '../work';
export type Fixed = { kind: 'fixed'; x: number; y: number };
export type Motor = {
  kind: 'motor';
  at: string;
  r: number;
  turns: number;
  phase: number;
  teeth: number;
};
export type Gear = {
  kind: 'gear';
  drive: string;
  azimuth: number;
  r: number;
  phase: number;
  teeth: number;
};
export type Bridge = { kind: 'joint'; a: string; b: string; ra: number; rb: number; side: number };
export type Rail = {
  kind: 'rail';
  a: string;
  x: number;
  y: number;
  angle: number;
  length: number;
  side: number;
};
export type Mount = { on: string; arm: number; along: number; offset: number };
export type Socket = { kind: 'socket' } & Mount;
// Input units: mm and s, kg for spring mass, m/s² for gravity, degrees for angles.
// A pendulum starts from the downward vertical. Spring guides use the +x axis.
export type Pendulum = {
  kind: 'pendulum';
  at: string;
  length: number;
  angle: number;
  velocity: number;
  gravity: number;
  damping: number;
};
export type Spring = {
  kind: 'spring';
  at: string;
  angle: number;
  rest: number;
  extension: number;
  velocity: number;
  mass: number;
  stiffness: number;
  damping: number;
  gravity: number;
};
export type DynamicPart = { id: string } & (Pendulum | Spring);
export type Part = { id: string } & (Fixed | Motor | Gear | Bridge | Rail | Socket | Pendulum | Spring);
export type Pen = Mount & {
  id: string;
  kind: 'pen';
  voice: 'glass' | 'wood' | 'reed';
  level: number;
  color: number;
};
export type Item = Part | Pen;
export type Style = 'silk' | 'ink' | 'aurora';
export type Settings = {
  style: Style;
  spread: number;
  density: number;
  tone: number;
  transpose: number;
  meet: boolean;
};
export type Scene = {
  version: 'kinetica/2' | 'kinetica/3';
  title: string;
  clock: typeof CLOCK;
  parts: Part[];
  pens: Pen[];
  settings: Settings;
};
export type Action =
  | { op: 'add'; item: Item }
  | { op: 'set'; id: string; patch: Record<string, unknown> }
  | { op: 'delete'; id: string }
  | { op: 'style'; patch: Partial<Settings> }
  | { op: 'title'; title: string }
  | { op: 'load'; scene: Scene };
export type Log = { version: 'kinetica/history/1'; initial: Scene; actions: Action[] };
export const CLOCK = {
  units: 'mm,s',
  axes: 'x-right,y-up',
  hz: 240,
  seconds: 16,
  model: 'planar-graph/1',
  start: 0,
} as const;
export const HZ = 240,
  N = 3840,
  TAU = 2 * Math.PI,
  RAD = Math.PI / 180;
export const names = {
  fixed: '固定轴',
  motor: '电机',
  gear: '齿轮',
  joint: '双连杆',
  rail: '滑轨',
  socket: '杆上轴',
  pendulum: '重力摆',
  spring: '弹簧',
  pen: '画笔',
};
export const voices = { glass: '玻璃琴', wood: '木拨弦', reed: '簧管' };
export const styles = { silk: '织锦', ink: '水墨', aurora: '极光' };
export const defaultSettings: Settings = {
  style: 'silk',
  spread: 0.62,
  density: 0.7,
  tone: 0.48,
  transpose: 0,
  meet: true,
};
export const blank = (title = '未命名作品'): Scene => ({
  version: 'kinetica/2',
  title,
  clock: { ...CLOCK },
  parts: [],
  pens: [],
  settings: { ...defaultSettings },
});
export const partsOf = (s: Scene): Item[] => [...s.parts, ...s.pens];
export const isDynamic = (p: Item): p is DynamicPart => p.kind === 'pendulum' || p.kind === 'spring';
export const hasDynamics = (s: Scene) => s.parts.some(isDynamic);
export const lookup = (s: Scene, id: string) => partsOf(s).find((p) => p.id === id);
export function fresh(s: Scene, prefix = 'N') {
  let i = 1;
  while (lookup(s, prefix + i)) i++;
  return prefix + i;
}
export function pen(id: string, on: string, i = 0, along = 1, offset = 0, arm = 0): Pen {
  return {
    id,
    kind: 'pen',
    on,
    arm,
    along,
    offset,
    color: i % 6,
    voice: (['glass', 'wood', 'reed'] as const)[i % 3],
    level: 0.85,
  };
}
export function deps(n: Item): string[] {
  switch (n.kind) {
    case 'fixed':
      return [];
    case 'motor':
    case 'pendulum':
    case 'spring':
      return [n.at];
    case 'gear':
      return [n.drive];
    case 'joint':
      return [n.a, n.b];
    case 'rail':
      return [n.a];
    default:
      return [n.on];
  }
}
export function descendants(s: Scene, id: string) {
  const gone = new Set([id]);
  for (const n of partsOf(s)) if (deps(n).some((x) => gone.has(x))) gone.add(n.id);
  return gone;
}
export function wheelRates(parts: Part[]) {
  const rates = new Map<string, number>();
  for (const p of parts) {
    if (p.kind === 'motor') rates.set(p.id, p.turns);
    if (p.kind === 'gear') {
      const d = parts.find((e) => e.id === p.drive);
      if (!d || (d.kind !== 'motor' && d.kind !== 'gear'))
        throw Error(p.id + ' 的主动轮必须是电机或齿轮。');
      const f = (-rates.get(d.id)! * d.teeth) / p.teeth;
      if (!Number.isInteger(f) || Math.abs(f) > 64)
        throw Error(p.id + ' 在 16 秒内无法整圈闭合，或超过 64 圈。请调整传动齿数或电机圈数。');
      rates.set(p.id, f);
    }
  }
  return rates;
}
function exact(obj: unknown, fields: string) {
  const keys = fields.split(' ');
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.keys(obj).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(obj, k))
  )
    throw Error('字段不完整或含有未定义内容。');
}
function range(x: number, a: number, b: number, integer = false) {
  if (!Number.isFinite(x) || x < a || x > b || (integer && !Number.isInteger(x)))
    throw Error('数值应在 ' + a + ' 至 ' + b + ' 之间' + (integer ? '，且须为整数。' : '。'));
}
export function validate(s: Scene) {
  exact(s, 'version title clock parts pens settings');
  if (s.version !== 'kinetica/2' && s.version !== 'kinetica/3') throw Error('未知作品版本。');
  if (
    typeof s.title !== 'string' ||
    s.title.length > 36 ||
    !s.title.trim() ||
    /[\x00-\x1f<>]/.test(s.title)
  )
    throw Error('标题应为 1 至 36 个普通字符。');
  exact(s.clock, Object.keys(CLOCK).join(' '));
  for (const k of Object.keys(CLOCK) as (keyof typeof CLOCK)[])
    if (s.clock[k] !== CLOCK[k]) throw Error('不支持的时钟或单位。');
  const q = s.settings;
  exact(q, 'style spread density transpose tone meet');
  if (typeof q.style !== 'string' || !Object.hasOwn(styles, q.style) || typeof q.meet !== 'boolean')
    throw Error('未知媒介设置。');
  range(q.spread, 0, 1);
  range(q.density, 0, 1);
  range(q.tone, 0, 1);
  range(q.transpose, -12, 12, true);
  if (!Array.isArray(s.parts) || !Array.isArray(s.pens) || s.parts.length > 24 || s.pens.length > 5)
    throw Error('每件作品上限为 24 个部件和 5 支画笔。');
  const known = new Map<string, Item>();
  for (const [i, p] of partsOf(s).entries()) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      !/^[A-Za-z][a-zA-Z0-9_-]{0,15}$/.test(p.id) ||
      known.has(p.id) ||
      Object.hasOwn(Object.prototype, p.id)
    )
      throw Error('编号无效或重复。');
    if ((p.kind === 'pen') !== i >= s.parts.length) throw Error('画笔与机构必须分别存放。');
    const shape = (keys: string) => exact(p, 'kind id ' + keys);
    switch (p.kind) {
      case 'fixed':
        shape('x y');
        range(p.x, -1000, 1000);
        range(p.y, -1000, 1000);
        break;
      case 'motor':
      case 'gear':
        if (p.kind === 'motor') {
          shape('at turns r phase teeth');
          range(p.turns, -64, 64, true);
          if (!p.turns) throw Error('电机圈数不能为零。');
        } else {
          shape('drive azimuth r phase teeth');
          range(p.azimuth, -360, 360);
        }
        range(p.r, 1, 350);
        range(p.phase, -360, 360);
        range(p.teeth, 10, 144, true);
        break;
      case 'joint':
        shape('a b ra rb side');
        range(p.ra, 1, 600);
        range(p.rb, 1, 600);
        if (p.a === p.b) throw Error('两根杆需要不同的轴。');
        if (![1, -1].includes(p.side)) throw Error('请选择铰点所在的一侧。');
        break;
      case 'rail':
        shape('a x y angle length side');
        range(p.x, -1000, 1000);
        range(p.y, -1000, 1000);
        range(p.angle, -360, 360);
        range(p.length, 1, 600);
        if (![1, -1].includes(p.side)) throw Error('滑块方向无效。');
        break;
      case 'pendulum':
      case 'spring': {
        if (s.version !== 'kinetica/3') throw Error(p.id + ' 含动力学部件，请使用 kinetica/3 格式。');
        range(p.angle, -360, 360);
        range(p.gravity, 0, 20);
        if (p.kind === 'pendulum') {
          shape('at length angle velocity gravity damping');
          range(p.length, 10, 600);
          range(p.velocity, -1080, 1080);
          range(p.damping, 0, 8);
        } else {
          shape('at angle rest extension velocity mass stiffness damping gravity');
          range(p.rest, 5, 600);
          range(p.extension, -350, 350);
          range(p.velocity, -2500, 2500);
          range(p.mass, 0.05, 5);
          range(p.stiffness, 1, 100);
          range(p.damping, 0, 10);
          if (p.rest + p.extension <= 0.5) throw Error(p.id + ' 的初始弹簧长度须大于 0.5 mm。');
        }
        break;
      }
      case 'socket':
      case 'pen': {
        shape('on arm along offset' + (p.kind === 'pen' ? ' color voice level' : ''));
        const host = known.get(p.on);
        if (!host || host.kind === 'fixed' || host.kind === 'pen' || host.kind === 'socket')
          throw Error(p.id + ' 需要挂在一根可用的杆上。');
        range(p.arm, 0, host.kind === 'joint' ? 1 : 0, true);
        range(p.along, -2, 3);
        range(p.offset, -350, 350);
        if (p.kind === 'pen') {
          range(p.color, 0, 5, true);
          range(p.level, 0, 1);
          if (typeof p.voice !== 'string' || !Object.hasOwn(voices, p.voice)) throw Error('音色无效。');
        }
        break;
      }
      default:
        throw Error('未知部件。');
    }
    if (deps(p).some((id) => !known.has(id) || known.get(id)?.kind === 'pen'))
      throw Error(p.id + ' 引用不存在或尚未建立的前置轴。');
    known.set(p.id, p);
  }
  wheelRates(s.parts);
  return s;
}
function patchOK(obj: object) {
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.keys(obj).some((k) => ['id', 'kind', '__proto__', 'constructor', 'prototype'].includes(k))
  )
    throw Error('不允许重写部件类型或编号。');
}
export function apply(s: Scene, a: Action): Scene {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw Error('无效操作。');
  let next: Scene = { ...s };
  switch (a.op) {
    case 'load':
      exact(a, 'op scene');
      return validate(a.scene);
    case 'title':
      exact(a, 'op title');
      next.title = a.title;
      break;
    case 'style':
      exact(a, 'op patch');
      patchOK(a.patch);
      next.settings = { ...s.settings, ...a.patch };
      break;
    case 'add':
      exact(a, 'op item');
      if (isDynamic(a.item)) next.version = 'kinetica/3';
      if (a.item.kind === 'pen') next.pens = [...s.pens, a.item];
      else next.parts = [...s.parts, a.item];
      break;
    case 'set': {
      exact(a, 'op id patch');
      patchOK(a.patch);
      const n = lookup(s, a.id);
      if (!n) throw Error('没有该编号。');
      next.parts = s.parts.map((p) => (p.id === a.id ? { ...p, ...a.patch } : p));
      next.pens = s.pens.map((p) => (p.id === a.id ? { ...p, ...a.patch } : p));
      break;
    }
    case 'delete': {
      exact(a, 'op id');
      if (!lookup(s, a.id)) throw Error('没有该编号。');
      const gone = descendants(s, a.id);
      next.parts = s.parts.filter((p) => !gone.has(p.id));
      next.pens = s.pens.filter((p) => !gone.has(p.id));
      break;
    }
    default:
      throw Error('未知操作。');
  }
  return validate(next);
}
export function replay(log: Log) {
  exact(log, 'version initial actions');
  if (log.version !== 'kinetica/history/1' || !Array.isArray(log.actions) || log.actions.length > 80)
    throw Error('只接受不超过 80 步的历史。');
  return log.actions.reduce(apply, validate(log.initial));
}
export function migrate(obj: unknown): Scene {
  const { motion: p, music: m, art } = KWork.parse(JSON.stringify(obj));
  const s = blank('潮汐织机 · 转入');
  s.settings = { ...s.settings, spread: art.width, tone: m.tone, transpose: m.transpose };
  s.parts.push({ id: 'A', kind: 'fixed', x: 0, y: 0 });
  if (p.kind === 'linkage') {
    s.parts.push(
      { id: 'B', kind: 'fixed', x: p.base, y: 0 },
      { id: 'C', kind: 'motor', at: 'A', r: p.crank, phase: 0, turns: 4, teeth: 30 },
      { id: 'D', kind: 'joint', a: 'C', b: 'B', ra: p.rod, rb: p.rocker, side: 1 },
    );
    s.pens.push(pen('P1', 'D', 0, p.along, p.offset));
  } else {
    const sign = p.kind === 'inside' ? -1 : 1;
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const g = gcd(p.fixed, p.wheel),
      r = p.fixed + sign * p.wheel;
    s.parts.push(
      { id: 'B', kind: 'motor', at: 'A', r, phase: 0, turns: p.wheel / g, teeth: p.fixed },
      {
        id: 'C',
        kind: 'motor',
        at: 'B',
        r: p.wheel,
        phase: p.phase,
        turns: (sign * r) / g,
        teeth: p.wheel,
      },
    );
    s.pens.push(pen('P1', 'C', 0, p.reach));
  }
  return validate(s);
}
export function parse(txt: string): Scene {
  const size = new TextEncoder().encode(txt).length;
  if (size > 262144) throw Error('文件超过 256 KiB。');
  const v = JSON.parse(txt.replace(/^\uFEFF/, ''));
  if (v?.version === 'kinetica/history/1') return replay(v);
  if (size > 32768) throw Error('单件作品超过 32 KiB。');
  if (v?.version === 'kinetica/1') return migrate(v);
  return validate(v);
}
