import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { crossingFrames, type Case } from '../challenge/engine';
import { Icon } from '../icons';
import { useText } from '../language';
import { machine, honey, teal } from '../resonance/paint';
import { preset, simulate } from '../resonance/physics';
import { HZ } from '../resonance/session';

type Trace = { points: number[]; color: string; dashed?: boolean };
const seconds = (frame: number) => (frame / HZ).toFixed(2) + ' s';
const cm = (meters: number) => (meters * 100).toFixed(2) + ' cm';
export function traceFor(q: Case) {
  return simulate(q.params, q.kick ? [q.kick] : [])
    .slice(0, 9.5 * HZ + 1)
    .map((f) => (q.target === 1 ? f.x1 + q.params.gap / 2 : f.x2 - q.params.gap / 2));
}
function useClock(end: number, initial: number, auto = false) {
  const [frame, set] = useState(initial);
  const [playing, play] = useState(auto);
  const pos = useRef(initial);
  function seek(f: number) {
    pos.current = f;
    set(f);
    play(false);
  }
  useEffect(() => {
    if (!playing) return;
    const at = performance.now(),
      from = pos.current;
    let id = 0;
    const tick = (now: number) => {
      const f = Math.min(end, from + Math.round((Math.max(0, now - at) * HZ) / 1000));
      pos.current = f;
      set(f);
      if (f === end) play(false);
      else id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, end]);
  function toggle() {
    if (!playing && frame === end) {
      pos.current = 0;
      set(0);
    }
    play(!playing);
  }
  return { frame, end, playing, seek, toggle };
}
type Clock = ReturnType<typeof useClock>;
function Timeline({ time }: { time: Clock }) {
  const tr = useText();
  return (
    <div className="timeline">
      <button className="quiet" onClick={time.toggle} aria-label={tr(time.playing ? '暂停' : '播放')}>
        <Icon id={time.playing ? 'pause' : time.frame === time.end ? 'reset' : 'play'} />
      </button>
      <input
        type="range"
        min={0}
        max={time.end}
        step={1}
        value={time.frame}
        aria-label={tr('观察时刻')}
        aria-valuetext={seconds(time.frame)}
        onChange={(e) => time.seek(e.target.valueAsNumber)}
      />
      <code>{seconds(time.frame)}</code>
    </div>
  );
}
function Plot({
  traces,
  time,
  mark = false,
  label,
}: {
  traces: Trace[];
  time: Clock;
  mark?: boolean;
  label: string;
}) {
  const { end, frame } = time;
  const { paths, scale } = useMemo(() => {
    const scale = 43 / Math.max(0.00001, ...traces.flatMap((t) => t.points.map(Math.abs)));
    return {
      scale,
      paths: traces.map(({ points }) =>
        points
          .map((v, i) =>
            i % 6 !== 0
              ? ''
              : (i ? ' L' : 'M') + ((i * 600) / end).toFixed(2) + ' ' + (50 - v * scale).toFixed(2),
          )
          .join(''),
      ),
    };
  }, [traces, end]);
  const x = (600 * frame) / end;
  const split = (600 * 8 * HZ) / end;
  return (
    <div className="plot">
      <svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label={label}>
        {mark && <rect x={split} width={600 - split} height="100" fill="#ffbc7617" />}
        {Array.from({ length: Math.ceil(end / HZ) }, (_, i) => (
          <path
            key={i}
            d={'M' + (i * HZ * 600) / end + ' 0v100'}
            stroke={i === 8 && mark ? '#ffcb92' : '#a7cad425'}
            strokeDasharray="3 4"
          />
        ))}
        <path d="M0 50h600" stroke="#a7cad457" />
        {traces.map(({ color, dashed }, i) => (
          <path
            key={i}
            d={paths[i]}
            vectorEffect="non-scaling-stroke"
            stroke={color}
            strokeWidth={dashed ? 2.2 : 1.7}
            strokeDasharray={dashed ? '5 4' : undefined}
            fill="none"
          />
        ))}
        <path d={'M' + x + ' 0v100'} stroke="#f3fff6" strokeWidth="1.25" />
        {traces.map(({ points, color }, i) => (
          <circle key={i} cx={x} cy={50 - points[frame] * scale} r={3.8} fill={color} stroke="#0f2430" />
        ))}
      </svg>
      <div className="scale">
        {(mark ? [0, 2, 4, 6, 8, 9.5] : [0, 4, 8, 12, 16]).map((s) => (
          <span key={s} style={{ left: (100 * s * HZ) / end + '%' }}>
            {s}
            {s * HZ === end ? ' s' : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
function Legend({ color, children }: { color: string; children: string }) {
  return (
    <span className="legend">
      <i style={{ background: color }} />
      {children}
    </span>
  );
}

export function Demo() {
  const tr = useText();
  const canvas = useRef<HTMLCanvasElement>(null);
  // Keep the demonstration visually and physically distinct from the four trials.
  const { params, frames, traces } = useMemo(() => {
    const params = { ...preset('twins'), a1: -52, a2: 15, k: 2, damping: 0.018 };
    const frames = simulate(params);
    const traces = [
      { points: frames.map((f) => f.x1 + params.gap / 2), color: teal },
      { points: frames.map((f) => f.x2 - params.gap / 2), color: honey },
    ];
    return { params, frames, traces };
  }, []);
  const time = useClock(
    frames.length - 1,
    Math.round(3.35 * HZ),
    !matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useLayoutEffect(() => {
    const c = canvas.current!.getContext('2d')!;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, 620, 238);
    c.translate(0, -78);
    machine(c, params, frames, time.frame, 620, 350);
  }, [time.frame, params, frames]);
  return (
    <section className="scope demo">
      <div className="line">
        <h2>{tr('耦合摆演示')}</h2>
        <small>{tr('独立示例，不计分')}</small>
      </div>
      <canvas width={1240} height={476} ref={canvas} role="img" aria-label={tr('弹簧连接的两个摆球')} />
      <div className="plot-label">
        <span>{tr('水平位移')}</span>
        <Legend color={teal}>{tr('左球')}</Legend>
        <Legend color={honey}>{tr('右球')}</Legend>
      </div>
      <Plot traces={traces} time={time} label={tr('两个摆球的水平位移')} />
      <Timeline time={time} />
    </section>
  );
}

export function Control({ cases }: { cases: Case[] }) {
  const tr = useText();
  const { traces, delta } = useMemo(() => {
    const [a, b] = cases.filter((q) => q.kind === 'control').map(traceFor);
    return {
      traces: [
        { points: a, color: teal },
        { points: b, color: honey, dashed: true },
      ],
      delta: [{ points: a.map((x, i) => Math.abs(x - b[i])), color: '#bfb3ff' }],
    };
  }, [cases]);
  const time = useClock(9.5 * HZ, 9.5 * HZ);
  return (
    <>
      <div className="intro">
        <div>
          <div className="kicker">
            <span>R0</span>
            {tr('同相对照')} · {tr('不计分')}
          </div>
          <h1>{tr('推一下左球，右球会怎样？')}</h1>
          <p>
            {tr(
              '两组都从 −40° 松手，只有一组连着弹簧。第 8 秒，同时把两组的左球向右推一下（冲量 0.5 N·s）。',
            )}
          </p>
        </div>
      </div>
      <div className="columns control">
        <section className="scope">
          <div className="plot-label">
            <span>{tr('右球水平位移')}</span>
            <Legend color={teal}>{tr('无弹簧')}</Legend>
            <Legend color={honey}>{tr('有弹簧')}</Legend>
          </div>
          <Plot traces={traces} time={time} mark label={tr('右球水平位移')} />
          <div className="plot-label">
            <span>{tr('两条轨迹的距离')}</span>
            <code>{cm(delta[0].points[time.frame])}</code>
          </div>
          <Plot traces={delta} time={time} mark label={tr('两条轨迹的距离')} />
          <Timeline time={time} />
        </section>
        <section className="paper explanation">
          <h2>{tr('右球位置差')}</h2>
          <strong className="big">{cm(delta[0].points[time.frame])}</strong>
          {traces.map(({ points }, i) => (
            <div key={i} className="line reading">
              <span>
                {tr(i ? '有弹簧' : '无弹簧')} · k = {i ? 3.5 : 0} N/m
              </span>
              <code>{cm(points[time.frame])}</code>
            </div>
          ))}
          <div className="actions">
            <button className="outline" onClick={() => time.seek(8 * HZ)}>
              {tr('推一下')} · 8 s
            </button>
            <button className="outline" onClick={() => time.seek(time.end)}>
              {tr('看结果')} · 9.5 s
            </button>
          </div>
          <p>
            {tr('前 8 秒，两球同步摆动，弹簧没有被拉长或压缩。有无弹簧，看到的起点和听到的节奏都一样。')}
          </p>
          <p>
            {tr('推一下之后，弹簧把左球的运动传给右球。拖动时间轴看浅色区，两条轨迹就从这里开始分开。')}
          </p>
        </section>
      </div>
    </>
  );
}
export function ReviewPlot({ q }: { q: Case }) {
  const tr = useText();
  const traces = useMemo(() => [{ points: traceFor(q), color: honey }], [q]);
  const next = useMemo(() => crossingFrames(traces[0].points).find((f) => f >= 8 * HZ)!, [traces]);
  const time = useClock(9.5 * HZ, q.time * HZ);
  return (
    <section className="scope review">
      <div className="line">
        <h2>{tr('橙球真实轨迹')}</h2>
        <code>
          {traces[0].points[time.frame] === 0
            ? tr('正下方')
            : tr(traces[0].points[time.frame] < 0 ? '左侧' : '右侧')}{' '}
          · {cm(Math.abs(traces[0].points[time.frame]))}
        </code>
      </div>
      <div className="review-axis">
        <div>
          <span>{tr('右侧')}</span>
          <span>{tr('左侧')}</span>
        </div>
        <Plot traces={traces} time={time} mark label={tr('橙球真实轨迹')} />
      </div>
      <Timeline time={time} />
      <div className="actions">
        <button onClick={() => time.seek(8 * HZ)}>{tr('观测结束')} · 8 s</button>
        <button onClick={() => time.seek(q.time * HZ)}>{tr('判定时刻')} · 8.5 s</button>
        <button onClick={() => time.seek(next)}>
          {tr('再过竖线')} · {(next / HZ).toFixed(3)} s
        </button>
      </div>
    </section>
  );
}
