import { blank, pen, type Scene, type Item, type Part } from './model';

export type PartKind = Item['kind'];
type Entry = { job: string; role: string; choices: [string, string]; watch: string };
export const partsGuide: Record<PartKind, Entry> = {
  fixed: {
    job: '定住支点',
    role: '它把支点固定在画布上。拖动它，接在上面的机构会一起移动。',
    choices: ['居中', '移到右边'],
    watch: '留意转圈的中心。移动固定轴时，圆的大小保持不变。',
  },
  motor: {
    job: '带动旋转',
    role: '电机让旋臂绕支点转圈。加长旋臂，末端扫过的圆就更大。',
    choices: ['短臂 38 mm', '长臂 72 mm'],
    watch: '两次都转一圈。换成长臂，末端在同样时间里走得更远。',
  },
  gear: {
    job: '传递转动',
    role: '这只齿轮由另一只轮带动，转向相反。减少它的齿数，它会转得更快。',
    choices: ['右轮 40 齿', '右轮 20 齿'],
    watch: '看右边的轮子。齿数减半时，左轮转一圈，右轮反向转两圈。',
  },
  joint: {
    job: '连接两根轴',
    role: '两根杆在一个活动关节相接。改两边的杆长，交点的路径也会变。',
    choices: ['接在上方', '接在下方'],
    watch: '两根杆长度不变。翻转装配方向，交点就换到两轴连线的另一侧。',
  },
  rail: {
    job: '引导直线运动',
    role: '杆推着滑块沿直线往返。改变导轨角度，就能改变它往返的方向。',
    choices: ['水平滑动', '斜向滑动'],
    watch: '左端在转圈，右端只能沿轨道滑动。试试把轨道倾斜。',
  },
  pendulum: {
    job: '来回摆动',
    role: '摆球绕支点来回摆。初始摆角决定从哪里松手，角阻尼越大，摆动减弱得越快。',
    choices: ['小角度 24°', '大角度 61°'],
    watch: '对比两条摆动弧线。这里的支点固定，摆球从静止松开。',
  },
  spring: {
    job: '伸缩往返',
    role: '弹簧推拉滑块来回运动。自然长度是放松时的长度，初始伸长为负表示压缩。',
    choices: ['拉长 18 mm', '拉长 51 mm'],
    watch: '试着把弹簧拉得更长。松手后，滑块左右移动的范围也会变大。',
  },
  socket: {
    job: '从杆上分支',
    role: '在杆上加一个会跟着动的支点。把另一根旋臂接在这里，就能从中途分支。',
    choices: ['靠近根部', '靠近末端'],
    watch: '小旋臂跟着杆上轴走。把支点向外移，小旋臂绕行的范围也会变大。',
  },
  pen: {
    job: '留下轨迹',
    role: '笔尖把经过的路线画出来。移动笔尖就能换图案，杆的运动保持不变。',
    choices: ['装在中点', '装在末端'],
    watch: '两根旋臂的长度和转速都没变。切换笔的位置，比较花瓣的形状。',
  },
};

// Both settings use the workshop’s normal solver. They share the same
// camera scale so a change of radius remains visible between settings.
export function demoScene(kind: PartKind, alternate: boolean) {
  const scene: Scene = { ...blank(), version: 'kinetica/3' };
  const base: Part = { kind: 'fixed', id: 'A', x: 0, y: 0 };
  const drive: Part = { kind: 'motor', id: 'B', at: 'A', turns: 4, r: 47, phase: 38, teeth: 40 };
  const parts = scene.parts;
  parts.push(base, drive);
  let selected = 'C',
    size = 206;
  switch (kind) {
    case 'fixed':
      base.x = alternate ? 39 : 0;
      selected = base.id;
      size = 224;
      break;
    case 'motor':
      drive.r = alternate ? 72 : 38;
      selected = drive.id;
      break;
    case 'gear':
      base.x = -34;
      drive.r = 22;
      parts.push({
        kind: 'gear',
        id: selected,
        drive: drive.id,
        r: alternate ? 11 : 22,
        phase: 0,
        azimuth: 0,
        teeth: alternate ? 20 : 40,
      });
      size = 135;
      break;
    case 'joint':
      base.x = -62;
      drive.r = 25;
      parts.push(
        { kind: 'fixed', id: 'D', x: 62, y: 0 },
        { kind: 'joint', id: selected, a: 'B', b: 'D', ra: 94, rb: 87, side: alternate ? -1 : 1 },
      );
      size = 236;
      break;
    case 'rail':
      drive.r = 29;
      base.x = -62;
      parts.push({
        kind: 'rail',
        id: selected,
        a: 'B',
        x: 50,
        y: 0,
        length: 112,
        angle: alternate ? 28 : 0,
        side: 1,
      });
      size = 185;
      break;
    case 'pendulum':
      parts.pop();
      base.y = 55;
      parts.push({
        kind,
        at: 'A',
        id: selected,
        length: 106,
        angle: alternate ? 61 : 24,
        velocity: 0,
        damping: 0,
        gravity: 9.81,
      });
      size = 235;
      break;
    case 'spring':
      parts.pop();
      base.x = -64;
      parts.push({
        kind,
        at: 'A',
        id: selected,
        rest: 90,
        extension: alternate ? 51 : 18,
        angle: 0,
        velocity: 0,
        mass: 0.5,
        stiffness: 10,
        damping: 0,
        gravity: 0,
      });
      size = 178;
      break;
    case 'socket':
      drive.r = 68;
      parts.push(
        { kind, id: selected, on: 'B', arm: 0, along: alternate ? 0.83 : 0.38, offset: 0 },
        { ...drive, id: 'D', at: selected, r: 23, turns: -8, phase: -60 },
      );
      break;
    case 'pen':
      drive.r = 44;
      parts.push({ ...drive, id: 'D', at: 'B', r: 38, turns: -12, phase: -19 });
      scene.pens.push(pen(selected, 'D', 1, alternate ? 1 : 0.5));
      break;
  }
  return { scene, selected, size };
}
