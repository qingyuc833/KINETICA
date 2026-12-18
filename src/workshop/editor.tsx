import { useLanguage, useText } from '../language';
import { useMemo, useRef, useLayoutEffect, useState } from 'react';
import { Field } from './Field';
import { Icon } from '../icons';
import { partsGuide, type PartKind } from './partNotes';
import { compile } from './solver';
import {
  type Item,
  type Action,
  type Scene,
  type Style,
  type Settings,
  type Pen,
  names,
  voices,
  styles,
  partsOf,
  lookup,
  deps,
  HZ,
  wheelRates,
} from './model';
import { tools, type Tool } from './canvas';
import { hues, darks } from './print';
import type { Study } from './ensemble';
import { FlowerControl } from './Flowers';

const glyphs = {
  pendulum: 'M5 3h14M8 3l8 12M20 18a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM3 13q1 6 7 7',
  spring: 'M6 2h12M12 2v3l-6 2 12 3-12 3 12 3-6 2v1M8 19h8v3H8z',
  box: 'M8 3H3v5m0 8v5h5m8 0h5v-5m0-8V3h-5M8 8h8v8H8z',
  archive: 'M3 4h18v4H3zM5 8v12h14V8m-9 4h4',
  magnet: 'M5 4v9a7 7 0 0 0 14 0V4h-4v9a3 3 0 0 1-6 0V4ZM5 8h4m6 0h4',
  checkpoint: 'M6 21V3m0 1q4-2 7 0t7 0v10q-3 2-7 0t-7 0',
  pick: 'M5 3 21 14l-8 .5L9 21Z',
  fixed: 'M2 21h20M5 20l5-10m9 10-5-10M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 7v.1',
  motor: 'M14 14a6 6 0 1 1-4.5-4.5M8 15 19 4m-5 0h5v5M9 15a.4.4 0 1 1-1 0 .4.4 0 1 1 1 0Z',
  gear: 'M9 2h6l.6 3 2 1.2 2.7-.8 2.2 4-2.2 1.9v2.1l2.2 1.7-2.2 3.8-2.7-.9-2 1.2L15 22H9l-.6-2.8-2-1.2-2.7.9L1.5 15l2.2-1.7v-2.2L1.5 9.4l2.2-4 2.7.8 2-1.2ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  joint:
    'M5 15 10 7m4 0 5 8M6 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM14.5 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM22 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  rail: 'M2 14h6m8 0h6M2 20h20M8 11h8v6H8ZM12 11 5 4',
  socket: 'M3 18 9 14M15 10l6-4M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM12 12v.1',
  pen: 'M3 21 6 9l9-5 5 5-5 9-12 3Zm0 0 6-6M13 13a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM15 4l2-2 5 5-2 2',
  plus: 'M12 4v16M4 12h16',
  copy: 'M9 9h11v12H9zM15 6V3H4v12h2',
  del: 'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
  fit: 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  grid: 'M3 7h18M3 17h18M7 3v18M17 3v18',
  down: 'M6 9l6 6 6-6',
  minus: 'M4 12h16',
  list: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4zM14 15h6v5h-6z',
};
export function Mark({ name }: { name: keyof typeof glyphs }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={glyphs[name]} />
    </svg>
  );
}
export const sections = ['结构', '绘制', '合奏', '分析'];
export const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
const nice = (x: number) => Number(x.toFixed(3));
type Props = {
  explain: (kind: PartKind) => void;
  toggleGroup: () => void;
  selectAssembly: () => void;
  attachPen: (id: string) => void;
  addArm: (kind: 'motor' | 'pendulum' | 'spring', id?: string, movePen?: string) => void;
  preview: (action?: Action) => void;
  s: Scene;
  r?: Study;
  selected: string;
  tab: number;
  choose: (s: string, extra?: boolean) => void;
  group: string[];
  original?: Study;
  contrast: (id: string) => void;
  send: (a: Action) => boolean;
  remove: () => void;
  copy: () => void;
  seek: (t: number) => void;
  pick: (t: Tool) => void;
  join: (a: string, b: string) => void;
};
function List({
  s,
  selected,
  choose,
  pick,
  group,
  toggleGroup,
  pens = false,
}: Props & { pens?: boolean }) {
  const tr = useText();

  const { language } = useLanguage();
  const all = pens ? s.pens : partsOf(s);
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = strip.current;
    const item = grid?.querySelector<HTMLButtonElement>('.chosen');
    if (grid && item) {
      if (item.offsetTop < grid.scrollTop) grid.scrollTop = item.offsetTop;
      else if (item.offsetTop + item.offsetHeight > grid.scrollTop + grid.clientHeight)
        grid.scrollTop = item.offsetTop + item.offsetHeight - grid.clientHeight;
    }
  }, [selected, pens, all.length]);
  return (
    <>
      <div className="caption wk-pick-title">
        {pens ? tr('选择画笔') : tr('选择部件')} <i>{all.length.toString().padStart(2, '0')}</i>
        {!pens && all.length > 1 && selected && (
          <button className="link wk-multi" aria-pressed={!!group.length} onClick={toggleGroup}>
            <Mark name="box" />
            {tr(group.length ? '退出多选' : '多选')}
          </button>
        )}
        {pens && (
          <button className="link" onClick={() => pick('pen')}>
            {tr('＋ 添加画笔')}
          </button>
        )}
      </div>
      <div ref={strip} className={'items wk-strip ' + (pens ? 'pens' : '')}>
        {all.map((n) => (
          <button
            key={n.id}
            data-item={n.id}
            aria-pressed={group.length ? group.includes(n.id) : n.id === selected}
            title={
              tr(names[n.kind]) +
              ' ' +
              n.id +
              (deps(n).length ? ' · ' + tr('连接至') + ' ' + deps(n).join(' + ') : '')
            }
            className={
              group.length ? (group.includes(n.id) ? 'chosen' : '') : n.id === selected ? 'chosen' : ''
            }
            onClick={(e) => choose(n.id, !!group.length || e.ctrlKey || e.metaKey || e.shiftKey)}
          >
            <b
              style={
                n.kind === 'pen'
                  ? { background: hues[n.color] + '88', color: darks[n.color] }
                  : undefined
              }
            >
              <Mark name={n.kind} />
            </b>
            <span>
              <strong>{n.id}</strong>
              {!pens && tr(n.kind === 'fixed' && language === 'en' ? tools.fixed : names[n.kind])}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
const descriptions = {
  silk: '相邻时刻的轨迹交织成丝，慢处收紧，转折处落金。',
  ink: '运笔速度改变笔锋与墨色，方向决定飞白。',
  aurora: '用光束连接同一时刻的两支笔，单笔时连接自己的残影。',
};
// The plotted values are samples of the solved mechanical state, not a fitted envelope.
function EnergyGraph({ r, original, n, seek, contrast }: Props & { n: Item }) {
  const tr = useText();

  const energy = (study?: Study) => {
    const info = study?.diagnostics.dynamics?.parts.find((p) => p.id === n.id);
    if (!info || !study || lookup(study.scene, n.id)?.kind !== n.kind) return;
    const at = compile(study.scene);
    return { ...info, points: Array.from({ length: 481 }, (_, i) => at(i / 30)[n.id].energy!) };
  };
  const before = useMemo(() => energy(original), [original, n.id, n.kind]);
  const now = useMemo(() => energy(r), [r, n.id, n.kind]);
  if (n.kind !== 'pendulum' && n.kind !== 'spring') return null;
  if (!now) return null;
  const peak = Math.max(1e-12, now.peak, before?.peak ?? 0);
  const path = (points: number[]) =>
    points.map((e, i) => (i ? 'L' : 'M') + i * 0.625 + ',' + (49 - (e / peak) * 44).toFixed(2)).join('');
  return (
    <div className="power">
      <div>
        <b>{n.kind === 'pendulum' ? tr('相对比机械能') : tr('相对机械能')}</b>
        <output id="joules" data-part={n.id}>
          {now.start.toPrecision(3)}
        </output>
        <i>{now.unit}</i>
      </div>
      <svg
        aria-label={tr('机械能曲线')}
        viewBox="0 0 300 52"
        preserveAspectRatio="none"
        onClick={(e) =>
          seek(
            (16 * (e.clientX - e.currentTarget.getBoundingClientRect().left)) /
              e.currentTarget.clientWidth,
          )
        }
      >
        <path fill="#c2e1d680" d={path(now.points) + ' L300 52 L0 52 Z'} />
        {before && (
          <path
            d={path(before.points)}
            stroke="#9f693d"
            strokeWidth="1.2"
            strokeDasharray="4 3"
            fill="none"
          />
        )}
        <path d={path(now.points)} stroke="#117169" strokeWidth="1.4" fill="none" />
        <line id="power-line" x1="0" x2="0" y1="0" y2="52" stroke="#ba5b37" strokeWidth="1.5" />
      </svg>
      <div className="power-scale">
        <i>0 s</i>
        {before && <span>{tr('虚线为原稿')}</span>}
        <i>16 s</i>
      </div>
      <button onClick={() => contrast(n.id)}>
        {before
          ? tr('回到对照原稿')
          : n.damping > 0
            ? tr('对照实验 · 去掉阻尼')
            : tr('对照实验 · 加入阻尼')}
      </button>
    </div>
  );
}
function Connections({ n, s, choose, send }: Pick<Props, 's' | 'choose' | 'send'> & { n: Item }) {
  const tr = useText();
  const [open, expand] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const refs = deps(n);
  if (!refs.length) return null;
  // The document stores the rig in dependency order. A part can only
  // connect to an earlier support. Pens are evaluated after all parts.
  const before =
    n.kind === 'pen'
      ? s.parts
      : s.parts.slice(
          0,
          s.parts.findIndex((x) => x.id === n.id),
        );
  const connections = refs
    .map((current, i) => {
      const key =
        n.kind === 'gear'
          ? 'drive'
          : n.kind === 'pen' || n.kind === 'socket'
            ? 'on'
            : n.kind === 'joint' || n.kind === 'rail'
              ? i
                ? 'b'
                : 'a'
              : 'at';
      const choices = before.filter((x) => {
        if (refs.includes(x.id)) return false;
        if (key === 'drive') return x.kind === 'gear' || x.kind === 'motor';
        if (key === 'on') return x.kind !== 'fixed' && x.kind !== 'socket';
        return true;
      });
      return { key, current, choices };
    })
    .filter((c) => c.choices.length);
  return (
    <>
      <div className="wk-wiring">
        <div className="wk-parent">
          {tr(n.kind === 'pen' ? '笔装在' : '连接至')}
          {refs.map((id) => {
            const type = lookup(s, id)!.kind;
            return (
              <button key={id} onClick={() => choose(id)}>
                <Mark name={type} />
                {tr(names[type])} {id}
              </button>
            );
          })}
        </div>
        {!!connections.length && (
          <button className="wk-rewire" ref={trigger} aria-expanded={open} onClick={() => expand(!open)}>
            {tr(open ? '收起' : '改接')}
          </button>
        )}
      </div>
      {open &&
        connections.map(({ current, key, choices }) => (
          <div key={key} className="wk-targets" role="group" aria-label={tr('可连接的部件')}>
            <strong>
              {refs.length > 1 && tr(key === 'a' ? '第一杆' : '第二杆') + ' · '}
              {current} → {tr('选择新的连接点')}
            </strong>
            {choices.map((x) => (
              <button
                key={x.id}
                data-attach={x.id}
                onClick={() => {
                  if (
                    send({
                      op: 'set',
                      id: n.id,
                      patch: { [key]: x.id, ...(key === 'on' ? { arm: 0 } : {}) },
                    })
                  ) {
                    expand(false);
                    trigger.current?.focus({ preventScroll: true });
                  }
                }}
              >
                <Mark name={x.kind} />
                {tr(names[x.kind])} {x.id}
              </button>
            ))}
          </div>
        ))}
    </>
  );
}
function Controls(props: Props & { n: Item }) {
  const tr = useText();

  const { n, s, send, copy, remove } = props;
  const patch = (key: string, v: unknown) => send({ op: 'set', id: n.id, patch: { [key]: v } });
  const field = (key: string, label: string, lo: number, hi: number, step = 1, unit = 'mm') => (
    <Field
      key={key}
      integer={key === 'teeth'}
      {...{ label, lo, hi, step, unit }}
      value={Number(n[key as keyof Item])}
      change={(v) => patch(key, v)}
      preview={(v) =>
        props.preview(v === undefined ? undefined : { op: 'set', id: n.id, patch: { [key]: v } })
      }
    />
  );
  const angle = (key: string, label: string) => field(key, label, -360, 360, 1, '°');
  const flip = (key: string, labels: string[], values: number[], active: number) => (
    <div className="switch">
      {labels.map((l, i) => (
        <button
          className={active === values[i] ? 'chosen' : ''}
          key={l}
          onClick={() => patch(key, values[i])}
        >
          {l}
        </button>
      ))}
    </div>
  );
  const tuning = ['motor', 'gear', 'spring', 'pendulum'].includes(n.kind);
  const attached = s.pens.find((p) => p.on === n.id);
  const carry =
    attached?.along === 1 && attached.offset === 0 && s.pens.filter((p) => p.on === n.id).length === 1
      ? attached.id
      : undefined;
  return (
    <section className="params" tabIndex={-1} aria-label={tr(names[n.kind]) + ' ' + n.id}>
      <h2 className="wk-part-title">
        <Mark name={n.kind} />
        <span>
          {tr(names[n.kind])} <i>{n.id}</i>
        </span>
        <button title={tr('复制部件')} onClick={copy}>
          <Mark name="copy" />
          {tr('复制')}
        </button>
        <button title={tr('删除部件')} onClick={remove}>
          <Mark name="del" />
          {tr('删除')}
        </button>
      </h2>
      <div className="wk-job">
        <p>{tr(partsGuide[n.kind].role)}</p>
        <button className="wk-see" onClick={() => props.explain(n.kind)}>
          <Icon id="play" />
          {tr('看演示')}
        </button>
      </div>
      <Connections n={n} s={s} choose={props.choose} send={send} />
      {n.kind !== 'pen' && !props.group.length && (
        <div className="wk-extend">
          <button data-extend="motor" onClick={() => props.addArm('motor', n.id, carry)}>
            <Mark name="motor" />
            {tr(
              carry ? '接臂并移笔' : n.kind === 'fixed' || n.kind === 'socket' ? '接上旋臂' : '再接旋臂',
            )}
          </button>
          {n.kind === 'fixed' || n.kind === 'socket' ? (
            <button data-extend="pendulum" onClick={() => props.addArm('pendulum', n.id)}>
              <Mark name="pendulum" />
              {tr('挂上摆锤')}
            </button>
          ) : attached ? (
            <button data-pen={attached.id} onClick={() => props.choose(attached.id)}>
              <Mark name="pen" />
              {tr('编辑画笔')} {attached.id}
            </button>
          ) : (
            <button
              className="wk-first-pen"
              onClick={() => props.attachPen(n.id)}
              disabled={s.pens.length >= 5}
            >
              <Mark name="pen" />
              {tr('末端装笔')}
            </button>
          )}
        </div>
      )}
      {(n.kind === 'fixed' || n.kind === 'rail') && (
        <>
          {field('x', tr('横坐标'), -1000, 1000)}
          {field('y', tr('纵坐标'), -1000, 1000)}
        </>
      )}
      {n.kind === 'pendulum' && (
        <>
          {field('length', tr('摆长'), 10, 600)}
          {angle('angle', tr('初始摆角'))}
          {field('damping', tr('角阻尼'), 0, 8, 0.005, 's⁻¹')}
        </>
      )}
      {n.kind === 'spring' && (
        <>
          {field('rest', tr('自然长度'), 5, 600)}
          {field('extension', tr('初始伸长'), -350, 350)}
          {field('stiffness', tr('刚度'), 1, 100, 0.01, 'N/m')}
          {field('damping', tr('阻尼'), 0, 10, 0.001, 'N·s/m')}
        </>
      )}
      {n.kind === 'motor' && (
        <>
          <FlowerControl scene={s} item={n} set={(v) => patch('turns', v)} />
          <div className="wk-direction" role="group" aria-label={tr('旋转方向')}>
            <button
              aria-pressed={n.turns > 0}
              onClick={() => {
                if (n.turns < 0) patch('turns', -n.turns);
              }}
            >
              ↺ {tr('逆时针')}
            </button>
            <button
              aria-pressed={n.turns < 0}
              onClick={() => {
                if (n.turns > 0) patch('turns', -n.turns);
              }}
            >
              ↻ {tr('顺时针')}
            </button>
          </div>
          <Field
            turns
            label={tr('每16秒')}
            lo={1}
            hi={64}
            value={Math.abs(n.turns)}
            unit={tr('圈')}
            change={(v) => patch('turns', Math.sign(n.turns) * v)}
            preview={(v) =>
              props.preview(
                v === undefined
                  ? undefined
                  : { op: 'set', id: n.id, patch: { turns: Math.sign(n.turns) * v } },
              )
            }
          />
        </>
      )}
      {(n.kind === 'motor' || n.kind === 'gear') && (
        <>
          {field('r', tr('旋臂长度'), 1, 350)}
          {n.kind === 'gear' && (
            <>
              {field('teeth', tr('齿数'), 10, 144, 1, tr('齿'))}
              {angle('azimuth', tr('安装方向'))}
              <p>
                {tr('每周期')} {wheelRates(s.parts).get(n.id)} {tr('圈，齿比决定转速。')}
              </p>
            </>
          )}
        </>
      )}
      {n.kind === 'joint' && (
        <>
          {field('ra', tr('第一杆'), 1, 600)}
          {field('rb', tr('第二杆'), 1, 600)}
        </>
      )}
      {n.kind === 'rail' && (
        <>
          {angle('angle', tr('导轨角度'))}
          {field('length', tr('连杆长度'), 1, 600)}
        </>
      )}
      {(n.kind === 'joint' || n.kind === 'rail') &&
        flip('side', [tr('正向装配'), tr('反向装配')], [1, -1], n.side)}
      {n.kind === 'pen' && (
        <div className="colors">
          {hues.map((v, i) => (
            <button
              key={v}
              style={{ background: v }}
              className={n.color === i ? 'chosen' : ''}
              title={tr('颜色 ') + (i + 1)}
              aria-pressed={n.color === i}
              onClick={() => patch('color', i)}
            />
          ))}
        </div>
      )}
      {(n.kind === 'pen' || n.kind === 'socket') && (
        <>
          <div className="wk-positions" role="group" aria-label={tr('沿杆位置')}>
            {[0.5, 1, 1.25].map((along, i) => (
              <button
                key={along}
                data-along={along}
                aria-pressed={n.along === along && !n.offset}
                onClick={() => send({ op: 'set', id: n.id, patch: { along, offset: 0 } })}
              >
                <svg aria-hidden="true" viewBox="0 0 62 16">
                  <path d="M6 8H46" stroke="currentColor" strokeWidth="3" />
                  <circle cx="6" cy="8" r="3.5" fill="currentColor" />
                  {i === 2 && <path d="M46 8H56" stroke="currentColor" strokeDasharray="2 2" />}
                  <circle
                    cx={6 + along * 40}
                    cy="8"
                    r="5"
                    fill="#ffbf63"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
                {[tr('中点'), tr('末端'), tr('向外延伸')][i]}
              </button>
            ))}
          </div>
          {lookup(s, n.on)?.kind === 'joint' && flip('arm', [tr('第一杆'), tr('第二杆')], [0, 1], n.arm)}
          {field('along', tr('沿杆比例'), -2, 3, 0.01, '×')}
          {field('offset', tr('侧向偏移'), -350, 350)}
          <p>{tr('0 在起点，1 在末端，超出后沿杆延伸。')}</p>
        </>
      )}
      {tuning && (
        <details className="wk-advanced">
          <summary>{tr('精细调整')}</summary>
          {n.kind === 'pendulum' && (
            <>
              {field('velocity', tr('初角速度'), -1080, 1080, 1, '°/s')}
              {field('gravity', tr('重力'), 0, 20, 0.01, 'm/s²')}
              <p>
                {tr('竖直向下为 0°。小角度、无阻尼、固定支点时，')}
                {n.gravity > 0
                  ? tr('周期约 ') +
                    (2 * Math.PI * Math.sqrt(n.length / 1000 / n.gravity)).toFixed(3) +
                    tr(' s。')
                  : tr('零重力下没有回复力。')}
              </p>
            </>
          )}
          {n.kind === 'spring' && (
            <>
              {angle('angle', tr('导向角度'))}
              {field('velocity', tr('初速度'), -2500, 2500, 1, 'mm/s')}
              {field('mass', tr('质量'), 0.05, 5, 0.01, 'kg')}
              {field('gravity', tr('重力'), 0, 20, 0.01, 'm/s²')}
              <p>
                {tr('无阻尼固有频率')} {(Math.sqrt(n.stiffness / n.mass) / (2 * Math.PI)).toFixed(3)}{' '}
                {tr('Hz。导向水平向右为 0°，伸长允许负值。')}
              </p>
            </>
          )}
          {(n.kind === 'motor' || n.kind === 'gear') && angle('phase', tr('初始相位'))}
          {n.kind === 'motor' && field('teeth', tr('齿数'), 10, 144, 1, tr('齿'))}
        </details>
      )}
      {(n.kind === 'pendulum' || n.kind === 'spring') && <EnergyGraph {...props} />}
    </section>
  );
}
export function Editor(props: Props) {
  const tr = useText();

  const { s, r, selected, tab, choose, send, seek, pick } = props;
  const n = lookup(s, selected);
  const setting = (patch: Partial<Settings>) => send({ op: 'style', patch });
  const field = (key: 'spread' | 'density' | 'tone' | 'transpose', label: string) =>
    key === 'transpose' ? (
      <Field
        label={label}
        integer
        value={s.settings.transpose}
        lo={-12}
        hi={12}
        unit={tr('半音')}
        change={(v) => setting({ transpose: v })}
      />
    ) : (
      <Field
        label={label}
        value={Math.round(s.settings[key] * 100)}
        lo={0}
        hi={100}
        unit="%"
        change={(v) => setting({ [key]: v / 100 })}
      />
    );
  const penHint = (
    <>
      {tr('还没安装画笔。')}
      <button className="link" onClick={() => pick('pen')}>
        {tr('选择画笔')}
      </button>
      {tr('，点一下曲柄或连杆。')}
    </>
  );
  if (!s.parts.length)
    return (
      <section className="wk-build">
        <h2>{tr('从一根旋臂开始')}</h2>
        <p>{tr('先放好旋臂，再在末端装笔。想画得更复杂，可以多接一根。')}</p>
        <button className="primary" onClick={() => props.addArm('motor')}>
          <Mark name="plus" />
          {tr('放入旋臂')}
        </button>
        <button className="wk-custom" onClick={() => pick('motor')}>
          <Mark name="motor" />
          {tr('自己画')}
        </button>
      </section>
    );
  if (tab === 0)
    return (
      <>
        <List {...props} />
        {props.group.length ? (
          <section className="wk-group-actions">
            <div className="wk-group-head">
              <strong>
                {tr('已选')} · {props.group.length}
              </strong>
              <button className="link" onClick={props.selectAssembly}>
                {tr('选中整组')}
              </button>
            </div>
            <div>
              <button onClick={props.copy}>
                <Mark name="copy" />
                {tr('复制所选')}
              </button>
              <button onClick={props.remove}>
                <Mark name="del" />
                {tr('删除所选')}
              </button>
            </div>
            <p>{tr('点部件增减选择，退出多选后可以单独调参数。')}</p>
          </section>
        ) : (
          n && <Controls {...props} n={n} key={n.id} />
        )}
      </>
    );
  if (tab === 1)
    return (
      <>
        <List {...props} pens />
        {!s.pens.length ? (
          <p>{penHint}</p>
        ) : n?.kind === 'pen' ? (
          <Controls {...props} key={n.id} n={n} />
        ) : (
          <p>{tr('选择一个记录点编辑画笔。')}</p>
        )}
        <div className="caption">{tr('渲染方式')}</div>
        <div className="switch">
          {keys(styles).map((k) => (
            <button
              key={k}
              className={s.settings.style === k ? 'chosen' : ''}
              onClick={() => setting({ style: k })}
            >
              {tr(styles[k])}
            </button>
          ))}
        </div>
        <p>{tr(descriptions[s.settings.style])}</p>
        {field('spread', tr('笔幅'))}
        {field('density', tr('密度'))}
      </>
    );
  if (tab === 2)
    return (
      <>
        <div className="caption">
          {tr('运动合奏')}{' '}
          <i>
            {r?.score.notes.length ?? '–'} {tr('音符')}
          </i>
        </div>
        {field('tone', tr('明亮度'))}
        {field('transpose', tr('整体移调'))}
        <label className="check">
          <input
            type="checkbox"
            checked={s.settings.meet}
            onChange={(e) => setting({ meet: e.target.checked })}
          />
          {tr('相遇和音')}
        </label>
        <p>{tr('主笔与其他笔靠近时，局部距离极小值可触发玻璃泛音。音量设为 0 可静音。')}</p>
        {s.pens.length > 1 && (
          <section className="design">
            <b>{tr('定时相遇')}</b>
            <p>{tr('点时间轴挑一刻，反算另一支笔的安装位置。整条轨迹会一起改变。')}</p>
            {s.pens.slice(1).map((p) => (
              <button key={p.id} disabled={!r} onClick={() => props.join(s.pens[0].id, p.id)}>
                {tr('让')} {p.id} {tr('在此刻与')} {s.pens[0].id} {tr('相遇')}
              </button>
            ))}
          </section>
        )}
        {!s.pens.length && <p>{penHint}</p>}
        {s.pens.map((p) => (
          <section key={p.id} className="voice">
            <div className="ref">
              <i style={{ color: darks[p.color] }}>● {p.id}</i>{' '}
              {r?.score.notes.filter((x) => x.pen === p.id).length ?? '–'} {tr('音符')}
              <select
                aria-label={p.id + tr('音色')}
                value={p.voice}
                onChange={(e) => send({ op: 'set', id: p.id, patch: { voice: e.target.value } })}
              >
                {keys(voices).map((v) => (
                  <option key={v} value={v}>
                    {tr(voices[v])}
                  </option>
                ))}
              </select>
            </div>
            <Field
              label={tr('音量')}
              lo={0}
              hi={100}
              value={Math.round(p.level * 100)}
              unit="%"
              change={(v) => send({ op: 'set', id: p.id, patch: { level: v / 100 } })}
            />
          </section>
        ))}
      </>
    );
  const i = Math.max(
      0,
      s.pens.findIndex((p) => p.id === selected),
    ),
    a = r?.readings[i];
  return (
    <>
      {r?.diagnostics.dynamics && (
        <section className="energy">
          <div className="caption">
            {tr('相对机械能')} <i>0 → 16 s</i>
          </div>
          {r.diagnostics.dynamics.parts.map((d) => (
            <div key={d.id}>
              <b>{d.id}</b> {d.start.toPrecision(4)} → {d.end.toPrecision(4)} {d.unit}
            </div>
          ))}
          <p>{tr('摆锤按单位质量计，弹簧以静平衡位置为基准。支点运动时可能向系统输入能量。')}</p>
        </section>
      )}
      <List {...props} pens />
      {!s.pens.length ? (
        <p>{penHint}</p>
      ) : (
        r &&
        a && (
          <>
            <div className="caption">
              {r.tracks[i].id} {tr('· 速度')} <i>mm/s</i>
            </div>
            <svg
              className="graph"
              viewBox="0 0 300 76"
              preserveAspectRatio="none"
              onClick={(e) =>
                seek(
                  (16 * (e.clientX - e.currentTarget.getBoundingClientRect().left)) /
                    e.currentTarget.clientWidth,
                )
              }
            >
              <path
                d={
                  'M0 76 ' +
                  a.frames
                    .filter((_, i) => !(i % 8))
                    .map((f, j) => j * 0.625 + ',' + (73 - f.v * 70).toFixed(2))
                    .join(' ') +
                  ' L300 76Z'
                }
                stroke="#26635f"
                fill="#bcdbcc"
              />
              <line id="position" y1="0" y2="76" x1="0" x2="0" stroke="#c14c2e" strokeWidth="1.4" />
            </svg>
            <div className="stats">
              {[
                [tr('全程 · mm'), a.stats.length],
                [tr('峰速 · mm/s'), a.stats.peak],
                [tr('峰加速度 · mm/s²'), a.peakAccel],
                [tr('最大 |曲率| · mm⁻¹'), a.maxCurve],
                [tr('停止采样数'), a.stops],
                [tr('转折事件'), a.fallback ? 0 : a.events.length],
              ].map(([k, v]) => (
                <div key={k}>
                  {k}
                  <b>{nice(Number(v))}</b>
                </div>
              ))}
            </div>
            {!!r.pairs.length && (
              <>
                <div className="caption">{tr('画笔关系')}</div>
                {r.pairs.map((b) => (
                  <button className="pair" key={b.a + ' ' + b.b} onClick={() => seek(b.index / HZ)}>
                    <b>
                      {b.a} × {b.b}
                    </b>
                    　{tr('速度相关')} {b.sync?.toFixed(3) ?? tr('无定义')}
                    <br />
                    {tr('最近')} {nice(b.near)} mm　
                    <i>
                      {tr('跳至')} {(b.index / HZ).toFixed(3)} s ↗
                    </i>
                  </button>
                ))}
              </>
            )}
            <p>
              {tr('240 Hz · 每笔 3,841 帧，含终点。绘图线段中点最大偏差')}{' '}
              {r.diagnostics.residual.toFixed(5)} {tr('mm。点速度图定位。')}
            </p>
          </>
        )
      )}
    </>
  );
}
