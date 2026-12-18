import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useText } from '../language';
import { Icon } from '../icons';
import { Mark, keys } from './editor';
import { live, projection, resize } from './canvas';
import { compile, position } from './solver';
import { lookup, names } from './model';
import { demoScene, partsGuide, type PartKind } from './partNotes';
import { WorkshopDialog } from './WorkshopDialog';

function trajectory(kind: PartKind, alternate: boolean) {
  const { scene, selected, size } = demoScene(kind, alternate);
  const solve = compile(scene);
  const target = lookup(scene, kind === 'fixed' ? 'B' : selected)!;
  let duration = 4;
  // Loop at the return to the release point of the two undamped examples.
  if (kind === 'pendulum' || kind === 'spring') {
    let a = 0.1;
    while (solve(a)[selected].tip.vx < 0 && a < 3) a += 0.02;
    while (solve(a)[selected].tip.vx > 0 && a < 3) a += 0.02;
    let lo = a - 0.02,
      hi = a;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (solve(mid)[selected].tip.vx > 0) lo = mid;
      else hi = mid;
    }
    duration = (lo + hi) / 2;
  }
  const path = Array.from({ length: 361 }, (_, i) => position(solve((duration * i) / 360), target));
  return { scene, solve, selected, duration, path, view: { cx: 0, cy: 0, zoom: 1, size } };
}
function Motion({
  kind,
  alternate,
  running,
  play,
}: {
  kind: PartKind;
  alternate: boolean;
  running: boolean;
  play: (play: boolean) => void;
}) {
  const tr = useText();
  const diagram = useMemo(() => trajectory(kind, alternate), [kind, alternate]);
  const bed = useRef<HTMLCanvasElement>(null),
    rig = useRef<HTMLCanvasElement>(null);
  const phase = useRef(0);
  useLayoutEffect(() => {
    const { scene, solve, selected, duration, path, view } = diagram;
    let id = 0,
      last = performance.now();
    const paint = () => {
      const state = solve(duration * phase.current);
      live(rig.current!, scene, state, 'both', undefined, 0, view, selected, []);
    };
    const trace = () => {
      const { c, w, h } = resize(bed.current!);
      if (!w || !h) return;
      const { to } = projection(w, h, view);
      c.beginPath();
      for (const q of path) {
        const p = to(q);
        c.lineTo(p.x, p.y);
      }
      c.lineWidth = kind === 'pen' ? 2.5 : 1.8;
      c.strokeStyle = kind === 'pen' ? '#69efda' : '#70dccbd9';
      if (kind !== 'pen') c.setLineDash([3, 4]);
      c.stroke();
      paint();
    };
    function tick(now: number) {
      phase.current =
        (phase.current + Math.min(75, Math.max(0, now - last)) / (1000 * Math.max(2.8, duration))) % 1;
      last = now;
      paint();
      id = requestAnimationFrame(tick);
    }
    const observer = new ResizeObserver(trace);
    observer.observe(bed.current!);
    trace();
    if (running) id = requestAnimationFrame(tick);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(id);
    };
  }, [diagram, running, kind]);
  return (
    <div className="wk-demo" data-motion={kind}>
      <canvas ref={bed} aria-hidden="true" />
      <canvas
        ref={rig}
        aria-label={tr(names[kind]) + ' · ' + tr(partsGuide[kind].choices[Number(alternate)])}
      />
      <button data-demo-play aria-pressed={running} onClick={() => play(!running)}>
        <Icon id={running ? 'pause' : 'play'} />
        {tr(running ? '暂停' : '播放')}
      </button>
    </div>
  );
}
export function PartGuide({
  initial,
  building,
  pending,
  close,
  start,
}: {
  initial: PartKind;
  building: boolean;
  pending: boolean;
  close: () => void;
  start: (kind: PartKind) => void;
}) {
  const tr = useText();
  const [kind, setKind] = useState(initial),
    [alternate, change] = useState(false);
  const [running, play] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const info = partsGuide[kind];
  return (
    <WorkshopDialog
      className="wk-manual"
      title={tr('认识部件')}
      note={tr('演示不影响作品')}
      close={close}
    >
      <div className="wk-guide-body">
        <div className="wk-kinds" role="group" aria-label={tr('选择部件')}>
          {keys(partsGuide).map((k) => (
            <button
              key={k}
              data-guide-part={k}
              aria-pressed={k === kind}
              onClick={() => {
                setKind(k);
                change(false);
              }}
            >
              <Mark name={k} />
              <span>
                {tr(names[k])}
                <small>{tr(partsGuide[k].job)}</small>
              </span>
            </button>
          ))}
        </div>
        <section className="wk-demo-info">
          <h3>
            <Mark name={kind} />
            {tr(names[kind])}
            <span>{tr(info.job)}</span>
          </h3>
          <p>{tr(info.role)}</p>
          <Motion key={kind} kind={kind} alternate={alternate} running={running} play={play} />
          <div className="wk-demo-options" role="group" aria-label={tr('切换演示条件')}>
            {info.choices.map((name, i) => (
              <button key={i} aria-pressed={Boolean(i) === alternate} onClick={() => change(!!i)}>
                {tr(name)}
              </button>
            ))}
          </div>
          <p className="wk-watch">{tr(info.watch)}</p>
          <div className="wk-demo-actions">
            <button onClick={close}>{tr(building ? '回到搭建' : '回到作品')}</button>
            {!pending && (!building || kind !== initial) && (
              <button className="primary" data-guide-use onClick={() => start(kind)}>
                <Mark name="plus" />
                {tr('选用此工具')}
              </button>
            )}
          </div>
        </section>
      </div>
    </WorkshopDialog>
  );
}
