import { type Scene, blank, pen, validate } from './model';
export function example(key = 'iris'): Scene {
  const s = blank();
  switch (key) {
    case 'halo': {
      const next = example('petal');
      next.title = '夜航星环';
      Object.assign(next.parts[1], { turns: 4 });
      Object.assign(next.parts[2], { angle: 14, damping: 0.11 });
      Object.assign(next.parts[3], { r: 37, turns: -7 });
      next.settings = { ...next.settings, style: 'aurora', density: 0.55 };
      return validate(next);
    }
    case 'lyra':
      s.version = 'kinetica/3';
      s.title = '弦月谐振仪';
      s.parts = [
        { kind: 'fixed', id: 'A', x: -125, y: -109 },
        {
          kind: 'spring',
          id: 'B',
          at: 'A',
          mass: 0.2,
          stiffness: 10.5,
          damping: 0.025,
          angle: 0,
          rest: 125,
          extension: 88,
          velocity: 0,
          gravity: 0,
        },
        {
          kind: 'spring',
          id: 'C',
          at: 'B',
          mass: 0.2,
          stiffness: 18.67,
          damping: 0.028,
          angle: 90,
          rest: 109,
          extension: 25,
          velocity: 750,
          gravity: 0,
        },
      ];
      s.pens = [pen('P1', 'C', 1), pen('P2', 'C', 0, 0.68, 9)];
      s.settings = { ...s.settings, style: 'silk', spread: 0.07, density: 0.2 };
      break;
    case 'bloom':
      s.version = 'kinetica/3';
      s.title = '风铃花';
      s.parts = [
        { kind: 'fixed', id: 'A', x: 0, y: 0 },
        {
          kind: 'pendulum',
          id: 'B',
          at: 'A',
          length: 108,
          angle: 71,
          velocity: 0,
          gravity: 3.1,
          damping: 0.12,
        },
        { kind: 'motor', id: 'C', at: 'B', r: 54, turns: 4, phase: 33, teeth: 36 },
      ];
      s.pens = [pen('P1', 'C', 0), pen('P2', 'C', 1, 0.72, -14)];
      s.settings = { ...s.settings, style: 'aurora', spread: 0.54, density: 0.58 };
      break;
    case 'petal':
      s.version = 'kinetica/3';
      s.title = '晚潮回声';
      s.parts = [
        { kind: 'fixed', id: 'A', x: 0, y: 0 },
        { kind: 'motor', id: 'B', at: 'A', r: 77, turns: 5, phase: 90, teeth: 42 },
        {
          kind: 'pendulum',
          id: 'C',
          at: 'B',
          length: 69,
          angle: 32,
          velocity: 80,
          gravity: 9.81,
          damping: 0.18,
        },
        { kind: 'motor', id: 'D', at: 'C', r: 29, turns: -8, phase: 54, teeth: 28 },
      ];
      s.pens = [pen('P1', 'D', 2), pen('P2', 'C', 1, 0.82, 13)];
      s.settings = { ...s.settings, style: 'ink', spread: 0.65, density: 0.6 };
      break;
    case 'blank':
      return s;
    case 'iris':
      s.title = '鸢尾星盘';
      s.parts = [
        { kind: 'fixed', id: 'A', x: 0, y: 0 },
        { kind: 'motor', id: 'B', at: 'A', r: 78, turns: 3, phase: 90, teeth: 42 },
        { kind: 'motor', id: 'C', at: 'B', r: 38, turns: -8, phase: 90, teeth: 26 },
        { kind: 'motor', id: 'D', at: 'C', r: 19, turns: 14, phase: 120, teeth: 18 },
      ];
      s.pens = [pen('P1', 'D', 0), pen('P2', 'C', 1, 0.87, -12)];
      break;
    case 'crane':
      s.title = '鹤影';
      s.parts = [
        { id: 'A', kind: 'fixed', x: -70, y: -55 },
        { id: 'B', kind: 'fixed', x: 60, y: -47 },
        { id: 'C', kind: 'motor', at: 'A', r: 38, turns: 3, phase: 23, teeth: 36 },
        { id: 'D', kind: 'joint', a: 'C', b: 'B', ra: 135, rb: 97, side: 1 },
        { id: 'E', kind: 'socket', on: 'D', arm: 0, along: 0.31, offset: 40 },
        { id: 'F', kind: 'motor', at: 'E', r: 33, turns: -5, phase: 60, teeth: 26 },
      ];
      s.pens = [pen('P1', 'F', 0), pen('P2', 'D', 1, 0.76, 65), pen('P3', 'F', 2, 0.6, 47)];
      s.settings.style = 'ink';
      s.settings.spread = 0.75;
      break;
    case 'relay':
      s.title = '行星协奏';
      s.parts = [
        { id: 'A', kind: 'fixed', x: -64, y: -32 },
        { id: 'B', kind: 'motor', at: 'A', r: 42, turns: 4, phase: 36, teeth: 60 },
        { id: 'C', kind: 'gear', drive: 'B', r: 27, teeth: 40, phase: -23, azimuth: 20 },
        { id: 'D', kind: 'joint', a: 'B', b: 'C', ra: 92, rb: 94, side: 1 },
        { id: 'E', kind: 'rail', a: 'C', x: 0, y: -50, angle: 12, length: 108, side: 1 },
      ];
      s.pens = [pen('P1', 'D', 2), pen('P2', 'D', 0, 0.63, -25, 1), pen('P3', 'E', 1, 0.7, 10)];
      s.settings.style = 'aurora';
      break;
    case 'tide':
      s.title = '对潮';
      s.parts = [
        { id: 'A', kind: 'fixed', x: -76, y: 0 },
        { id: 'B', kind: 'fixed', x: 76, y: 0 },
        { id: 'C', kind: 'motor', at: 'A', r: 42, turns: 5, phase: 0, teeth: 38 },
        { id: 'D', kind: 'motor', at: 'B', r: 54, turns: -3, phase: 120, teeth: 44 },
        { id: 'E', kind: 'joint', a: 'C', b: 'D', ra: 145, rb: 137, side: 1 },
        { id: 'F', kind: 'joint', a: 'C', b: 'D', ra: 145, rb: 137, side: -1 },
      ];
      s.pens = [pen('P1', 'E', 3, 0.76, 12), pen('P2', 'F', 1, 0.78, -12, 1)];
      s.settings.style = 'aurora';
      break;
    default:
      throw Error('未知样例。');
  }
  return validate(s);
}
export const labCatalog = [
  ['halo', '夜航星环', '运动支点 · 极光'],
  ['bloom', '风铃花', '重力摆 · 旋臂'],
  ['lyra', '弦月谐振仪', '双弹簧 · 正交振动'],
  ['petal', '晚潮回声', '运动支点 · 水墨'],
] as const;
export const catalog = [
  ['iris', '鸢尾星盘', '三级旋臂 · 双笔'],
  ['crane', '鹤影', '四杆与杆上轴 · 三笔'],
  ['relay', '行星协奏', '外啮合与滑轨 · 三笔'],
  ['tide', '对潮', '双电机与镜像铰链 · 双笔'],
] as const;
