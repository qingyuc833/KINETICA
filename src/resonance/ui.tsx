import { useText, useLanguage, useMessage } from '../language';
import { useState, useLayoutEffect, useEffect, useRef, type PointerEvent as PE } from 'react';
import { Icon } from '../icons';
import { WorkspaceBar, type Inbox } from '../shell';
import { KMusic } from '../music';
import { type Rig, type Params, type Kick } from './physics';
import { type Session, start, sampleCSV, other, HZ, END, check } from './session';
import { machine, fit, chart, engraving, type Aim, mount } from './paint';
import { useTrial } from './useTrial';
import { readDrafts, useDraft } from './drafts';
import { useAudio } from '../workshop/player';
import { Blind } from './Blind';

const titles = { twins: '双生', butterfly: '蝴蝶' };
const rounded = (v: number) => +v.toFixed(5);
const timeline = (project: Session) => ({ project, prior: [] as Session[], future: [] as Session[] });
function save(name: string, blob: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const units = (v: number) =>
  v >= 1 ? v.toFixed(3) + ' m' : (v * 1000).toFixed(v < 0.001 ? 4 : 2) + ' mm';
function Share() {
  const tr = useText();
  return (
    <div className="rn-share" aria-label={tr('能量占比')}>
      <div>
        <span>
          {tr('左摆')} <b />
        </span>
        <span>
          {tr('弹簧')} <b />
        </span>
        <span>
          {tr('右摆')} <b />
        </span>
      </div>
      <div>
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
function distribute(
  node: Element | null,
  f: { e1: number; e2: number; spring: number; total: number; y1: number; y2: number },
) {
  if (!(node instanceof HTMLElement)) return;
  const share = [f.e1, f.spring, f.e2].map((e) => (f.total ? (100 * e) / f.total : 0));
  node.style.visibility = Math.max(f.y1, f.y2) > 0 ? 'hidden' : 'visible';
  node
    .querySelectorAll('b')
    .forEach((b, j) => (b.textContent = f.total ? share[j].toFixed(1) + '%' : '—'));
  node.querySelectorAll('i').forEach((bar, j) => (bar.style.width = share[j] + '%'));
}
function Knob({
  label,
  unit,
  value,
  min,
  max,
  step,
  commit,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  commit: (v: number) => void;
}) {
  const [local, update] = useState<number>();
  const val = local ?? value;
  const finish = (v: number) => {
    update(undefined);
    if (v !== value) commit(v);
  };
  return (
    <div className="rn-knob">
      <label>
        {label}{' '}
        <span>
          {+val.toFixed(5)} <small>{unit}</small>
        </span>
      </label>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={val + ' ' + unit}
        disabled={min >= max}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        min={min}
        max={max}
        step={step}
        value={val}
        style={{
          backgroundImage:
            'linear-gradient(90deg,#18766d ' + ((val - min) * 100) / (max - min || 1) + '%, #d4d9d0 0)',
        }}
        onChange={(e) => update(+e.target.value)}
        onPointerUp={(e) => finish(+e.currentTarget.value)}
        onPointerCancel={() => update(undefined)}
        onKeyUp={(e) => finish(+e.currentTarget.value)}
        onBlur={(e) => {
          if (local !== undefined) finish(+e.currentTarget.value);
        }}
      />
    </div>
  );
}

export function Resonance({ incoming, deliver }: Inbox) {
  const tr = useText();

  const { language } = useLanguage();
  const describe = useMessage();
  const [rig, choose] = useState<Rig>('twins');
  const [origin] = useState(readDrafts);
  const [files, store] = useState(() => ({
    twins: timeline(origin.twins.project),
    butterfly: timeline(origin.butterfly.project),
  }));
  const book = files[rig],
    s = book.project,
    p = s.params,
    twins = rig === 'twins';
  const [parallel, compare] = useState(false),
    [voice, listen] = useState<'A' | 'B'>('A');
  const {
    clock,
    ready,
    result: r,
    pcm,
    error,
    refresh,
    count,
    begin,
    setPlaying,
    stop,
  } = useTrial(s, voice);
  useAudio(clock, refresh);
  const [dialog, open] = useState<'about' | 'export' | ''>('');
  const [blind, testing] = useState(false);
  const [note, tell] = useState('');
  const stored = useDraft(origin, s, !!r, !!error);
  const [expand, full] = useState(false);
  const left = useRef<HTMLCanvasElement>(null),
    right = useRef<HTMLCanvasElement>(null);
  const graph = useRef<HTMLCanvasElement>(null);
  const moments = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null),
    mark = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLElement>(null),
    readout = useRef<HTMLDivElement>(null),
    metric = useRef<HTMLSpanElement>(null);
  const aim = useRef<(Aim & { index: number; pointer: number; playing: boolean }) | undefined>(
    undefined,
  );
  const panel = useRef<HTMLDialogElement>(null);
  const [drawing] = useState(() => engraving());
  const [grab, setGrab] = useState(false);
  function release() {
    aim.current = undefined;
    setGrab(false);
    refresh();
  }
  function replace(
    next: Session,
    at = clock.time(),
    play = clock.playing,
    way: 'undo' | 'redo' | 'new' = 'new',
  ) {
    try {
      check(next);
    } catch (e) {
      tell(describe(msg(e)));
      return;
    }
    const which = next.params.rig,
      prev = files[which];
    if (which !== rig) selectRig(which);
    begin(at, play);
    store({
      ...files,
      [which]: {
        project: next,
        prior: way === 'undo' ? prev.prior.slice(0, -1) : [...prev.prior.slice(-79), prev.project],
        future:
          way === 'undo'
            ? [...prev.future, prev.project]
            : way === 'redo'
              ? prev.future.slice(0, -1)
              : [],
      },
    });
    tell('');
    release();
  }
  function history(redo = false) {
    const v = (redo ? book.future : book.prior).at(-1);
    if (v) replace(v, clock.time(), clock.playing, redo ? 'redo' : 'undo');
  }
  function selectRig(id: Rig) {
    if (rig === id) return;
    begin(0, !matchMedia('(prefers-reduced-motion: reduce)').matches);
    release();
    choose(id);
    listen('A');
    compare(id === 'butterfly');
    tell('');
  }
  function tune(key: keyof Params, v: number) {
    const patch = { ...p, [key]: v };
    replace(
      { ...s, params: patch },
      clock.time() >= 16 ? 0 : clock.time(),
      clock.playing || clock.time() >= 16,
    );
  }
  function seek(n: number, play = false) {
    clock.seek(Math.min(16, Math.max(n, 0)));
    setPlaying(play);
    refresh();
  }
  function toggle() {
    if (ready) setPlaying(!clock.playing);
  }
  function sound() {
    if (!ready) return;
    try {
      clock.mute();
      refresh();
    } catch {
      tell(tr('当前浏览器未允许播放声音。'));
    }
  }
  function changeVoice(ch: 'A' | 'B') {
    if (!ready) return;
    if (!clock.sound) sound();
    if (!clock.sound && !clock.waitingForAudio) return;
    if (ch === voice) {
      if (!clock.playing) setPlaying(true);
      return;
    }
    begin(clock.time() >= 16 ? 0 : clock.time(), true);
    listen(ch);
  }
  function down(e: PE<HTMLCanvasElement>) {
    if (!ready || !r || e.button !== 0 || aim.current) return;
    const box = e.currentTarget.getBoundingClientRect(),
      index = Math.round(clock.time() * HZ);
    if (index >= END) {
      tell(tr('本次演奏已结束。请按 R 重播，或将时间轴往回拖。'));
      return;
    }
    const from = { x: e.clientX - box.x, y: e.clientY - box.y };
    const { one, two } = mount(p, r.a[index], box.width, box.height);
    const a = Math.hypot(one.x - from.x, one.y - from.y),
      b = Math.hypot(two.x - from.x, two.y - from.y);
    if (Math.min(a, b) > Math.max(27, Math.min(box.width, box.height) * 0.092)) {
      tell(tr('按住青色或琥珀色摆球，向想拨动的方向拖出箭头。'));
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    aim.current = {
      index,
      from,
      to: from,
      bob: a < b ? 1 : 2,
      pointer: e.pointerId,
      playing: clock.playing,
    };
    setGrab(true);
    seek(index / HZ);
    tell('');
  }
  function move(e: PE<HTMLCanvasElement>) {
    const a = aim.current;
    if (a?.pointer !== e.pointerId) return;
    const b = e.currentTarget.getBoundingClientRect();
    a.to = { x: e.clientX - b.x, y: e.clientY - b.y };
  }
  function up(e: PE<HTMLCanvasElement>, cancel = false) {
    const a = aim.current;
    if (a?.pointer !== e.pointerId) return;
    move(e);
    release();
    const dx = a.to.x - a.from.x,
      dy = a.from.y - a.to.y,
      len = Math.hypot(dx, dy);
    if (cancel || len < 4) {
      setPlaying(a.playing);
      return;
    }
    const scale = 1.999 / Math.max(140, len);
    const k: Kick = { frame: a.index, bob: a.bob, jx: rounded(dx * scale), jy: rounded(dy * scale) };
    replace({ ...s, kicks: [...s.kicks, k] }, a.index / HZ, true);
  }
  function pulse() {
    const i = Math.round(clock.time() * HZ);
    const k: Kick = { frame: i >= END ? 0 : i, bob: 2, jx: 0.72, jy: 0 };
    replace({ ...s, kicks: [...s.kicks, k] }, k.frame / HZ, true);
  }
  useLayoutEffect(() => {
    if (incoming?.space !== 'resonance') return;
    open('');
    testing(false);
    full(false);
    replace(incoming.project, 0, false);
    listen('A');
    tell(tr('已导入《') + tr(titles[incoming.project.params.rig]) + tr('》，点击播放即可重现。'));
    deliver();
  }, [incoming]);
  function exportTo(format: string) {
    if (!r || !pcm) return;
    const name = 'KINETICA-' + tr(titles[rig]);
    if (format === 'project')
      save(name + '.json', new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' }));
    if (format === 'data') save(name + '.csv', new Blob([sampleCSV(r)], { type: 'text/csv' }));
    if (format === 'audio')
      save(name + '-' + voice + '.wav', new Blob([KMusic.wav(pcm)], { type: 'audio/wav' }));
    if (format === 'art') {
      const c = document.createElement('canvas');
      c.width = c.height = 2400;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#081824';
      ctx.fillRect(0, 0, 2400, 2400);
      engraving()(ctx, r.a, END, 2400, 2400, 1);
      c.toBlob((b) => {
        if (b) save(name + tr('-合绘.png'), b);
        else tell(tr('图版导出失败。'));
      });
    }
    open('');
  }
  useEffect(() => {
    if (note) {
      const t = setTimeout(() => tell(''), 4200);
      return () => clearTimeout(t);
    }
  }, [note]);
  useEffect(() => {
    const el = panel.current;
    if (dialog) el?.showModal();
    return () => el?.close();
  }, [dialog]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog || blind) return;
      if (aim.current) {
        if (e.key === 'Escape') {
          setPlaying(aim.current.playing);
          release();
        }
        return;
      }
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === 's') {
          e.preventDefault();
          open('export');
        }
        if (k === 'z' || k === 'y') {
          e.preventDefault();
          history(k === 'y' || e.shiftKey);
        }
        return;
      }
      if (k === 'escape') full(false);
      if (k === 'r') seek(0, true);
      if (k === 'f') full(!expand);
      if (k === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useLayoutEffect(() => {
    if (!r) return;
    const b = other(s),
      a = left.current!,
      d = right.current!,
      g = graph.current!;
    const firstBar = a.parentElement!.querySelector('.rn-share'),
      secondBar = d.parentElement!.querySelector('.rn-share');
    let frame = -1,
      clearMoment = true,
      request = 0;
    function resize() {
      const { c, w, h } = fit(g);
      chart(c, r!, w, h);
      frame = -1;
    }
    const observer = new ResizeObserver(resize);
    [a, d, g].forEach((v) => observer.observe(v));
    resize();
    function paint() {
      const t = clock.time(),
        i = Math.round(t * HZ);
      if (t >= 16 && clock.playing) stop();
      if (i !== frame || aim.current) {
        frame = i;
        const first = fit(a),
          second = fit(d);
        if (first.w && first.h) {
          const points = machine(first.c, p, r!.a, i, first.w, first.h, aim.current);
          a.dataset.balls = JSON.stringify(points);
        }
        if (second.w && second.h) {
          if (parallel) machine(second.c, b, r!.b, i, second.w, second.h);
          else drawing(second.c, r!.a, i, second.w, second.h, second.dpr);
        }
        if (mark.current) mark.current.style.left = (100 * i) / END + '%';
        if (range.current) {
          range.current.value = String(i);
          range.current.setAttribute('aria-valuetext', (i / HZ).toFixed(2) + tr(' 秒'));
        }
        if (!clock.playing || clearMoment) {
          clearMoment = false;
          moments.current?.querySelectorAll('button').forEach((el) => {
            el.setAttribute('aria-pressed', String(!clock.playing && Number(el.dataset.at) * HZ === i));
          });
        }
        if (time.current) time.current.textContent = (i / HZ).toFixed(2).padStart(5, '0');
        const f = r!.a[i];
        const e = readout.current?.querySelectorAll('strong');
        if (twins) {
          distribute(firstBar, f);
          distribute(secondBar, r!.b[i]);
        }
        if (e) {
          const values = twins
            ? [f.e1, f.e2, f.spring, f.total]
            : [(f.q1 * 180) / Math.PI, (f.q2 * 180) / Math.PI, f.total];
          values.forEach((v, j) => {
            if (e[j]) e[j].textContent = twins || j === 2 ? v.toFixed(3) : v.toFixed(1) + '°';
          });
        }
        if (metric.current) metric.current.textContent = units(r!.distance[i]);
      }
      request = requestAnimationFrame(paint);
    }
    paint();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(request);
    };
  }, [r, parallel, count, expand, grab, tr]);
  const knob = (
    key: Exclude<keyof Params, 'rig'>,
    name: string,
    unit: string,
    min: number,
    max: number,
    step: number,
  ) => (
    <Knob
      key={rig + key}
      label={name}
      value={p[key]}
      unit={unit}
      min={min}
      max={max}
      step={step}
      commit={(v) => tune(key, v)}
    />
  );
  const ended = !clock.playing && clock.time() >= 16;
  const last = s.kicks.at(-1);
  const condition = twins ? tr('移除弹簧') : tr('第二杆初角 +') + s.delta + '°';
  const caption = twins
    ? tr('弹簧在两只摆球之间传递能量。点下方的 4 秒和 15 秒，观察能量集中在哪一侧。')
    : tr('两组双摆只差一个初角。点下方的 0 秒和 12 秒，比较两组末端的距离。');
  const label = twins
    ? [tr('左摆'), tr('右摆'), tr('弹簧'), tr('总能量 / J')]
    : [tr('第一杆'), tr('第二杆'), tr('总能量 / J')];
  return (
    <div
      className={'rn' + (expand ? ' rn-full' : '')}
      data-status={error ? 'failed' : ready ? 'ready' : 'working'}
      data-rig={rig}
    >
      <WorkspaceBar
        space="resonance"
        deliver={deliver}
        notify={tell}
        help={() => open('about')}
        save={() => open('export')}
      >
        <button
          className="rn-abx"
          title={tr('四题盲听')}
          onClick={() => {
            setPlaying(false);
            testing(true);
          }}
        >
          <Icon id="headphones" />
          {tr('盲听')}
        </button>
      </WorkspaceBar>
      <div className="rn-space">
        <div className="rn-shelf">
          <div className="rn-select" role="group" aria-label={tr('实验')}>
            <button aria-pressed={twins} onClick={() => selectRig('twins')}>
              <i>01</i>
              {tr('双生')}
            </button>
            <button aria-pressed={!twins} onClick={() => selectRig('butterfly')}>
              <i>02</i>
              {tr('蝴蝶')}
            </button>
          </div>
          <div className="rn-select rn-mode">
            <button aria-pressed={!parallel} onClick={() => compare(false)}>
              <Icon id="spark" />
              {tr('合绘')}
            </button>
            <button aria-pressed={parallel} onClick={() => compare(true)}>
              <Icon id="compare" />
              {tr('平行对照')}
            </button>
          </div>
          <button title={tr('专注模式 F')} onClick={() => full(!expand)}>
            <Icon id={expand ? 'shrink' : 'expand'} />
          </button>
        </div>
        <div className="rn-pair">
          <div className="rn-screen">
            <div className="rn-id">
              <b>A</b>
              {twins ? tr('弹簧耦合摆') : tr('串联双摆')}
            </div>
            {twins && <Share />}
            <canvas
              ref={left}
              aria-label={tr('实验组 A，拖动摆球施加冲量')}
              className="rn-machine"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={(e) => up(e, true)}
              onLostPointerCapture={(e) => up(e, true)}
            />
            <div className="rn-sub">
              {grab
                ? tr('松开施加冲量 · Esc 取消')
                : ended
                  ? tr('演奏结束 · 重播或拖回时间轴')
                  : tr('按住摆球，拖出箭头再松开')}
            </div>
          </div>
          <div className="rn-screen">
            <div className="rn-id">
              {parallel ? (
                <>
                  <b>B</b>
                  {condition}
                </>
              ) : (
                <>
                  <Icon id="spark" />
                  {tr('旋转画盘')}
                </>
              )}
            </div>
            {twins && parallel && <Share />}
            <canvas ref={right} aria-label={parallel ? tr('对照组 B') : tr('实验组 A 的旋转合绘')} />
            <div className="rn-sub">
              {parallel ? (
                <>
                  {tr('末端间距')}　
                  <span ref={metric} />
                </>
              ) : (
                tr('两根杆的水平偏移 · A 组')
              )}
            </div>
          </div>
        </div>
        <div className="rn-data">
          <div className="rn-overline">
            {twins ? tr('A 组能量') : tr('两组末端间距')}
            <span ref={readout}>
              {label.map((t) => (
                <span key={t}>
                  {t} <strong />
                </span>
              ))}
            </span>
          </div>
          <div className="rn-plot">
            <canvas ref={graph} aria-label={twins ? tr('能量交换曲线') : tr('末端间距曲线')} />
            {s.kicks.map((k, i) => (
              <div className="rn-pin" key={i} style={{ left: (k.frame * 100) / END + '%' }} />
            ))}
            <div className="rn-now" ref={mark} />
            <input
              type="range"
              aria-label={tr('定位时间')}
              min="0"
              max={END}
              defaultValue="0"
              step="1"
              ref={range}
              onInput={(e) => seek(+e.currentTarget.value / HZ)}
            />
          </div>
          <div className="rn-ruler">
            {[0, 4, 8, 12, 16].map((n) => (
              <button key={n} onClick={() => seek(n)}>
                {String(n).padStart(2, '0')} s
              </button>
            ))}
          </div>
        </div>
        <div className="rn-transport">
          <button title={tr('从头演奏 R')} onClick={() => seek(0, true)} disabled={!ready}>
            <Icon id="back" />
          </button>
          <button
            title={clock.playing ? tr('暂停') : ended ? tr('重播') : tr('播放')}
            className="rn-play"
            onClick={toggle}
            disabled={!ready}
          >
            <Icon id={clock.playing ? 'pause' : ended ? 'reset' : 'play'} />
            <span>{clock.playing ? tr('暂停') : ended ? tr('重播') : tr('播放')}</span>
          </button>
          <button
            title={clock.sound ? tr('静音') : tr('打开声音')}
            className="ks-sound"
            aria-pressed={clock.sound}
            data-audio-state={clock.sound ? 'on' : clock.waitingForAudio ? 'waiting' : 'muted'}
            onClick={sound}
            disabled={!ready}
          >
            <Icon id={clock.sound ? 'on' : 'off'} />
            <span>
              {clock.sound ? tr('声音已开') : clock.waitingForAudio ? tr('点击开启声音') : tr('已静音')}
            </span>
          </button>
          <div className="rn-clock">
            <strong ref={time} /> / 16 s
          </div>
          <button
            title={tr('播放速度与音高')}
            onClick={() => {
              clock.rate();
              refresh();
            }}
          >
            {clock.speed}×
          </button>
          <div className="rn-listen">
            <span>{tr('试听')}</span>
            {(['A', 'B'] as const).map((ch) => (
              <button
                key={ch}
                title={tr('试听 ') + ch + tr(' 组')}
                aria-pressed={voice === ch}
                disabled={!ready}
                onClick={() => changeVoice(ch)}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>
        {(error || note) && (
          <div role="status" className="rn-notice">
            {error ? describe(error) : note}
            {error &&
              (book.prior.length ? (
                <button onClick={() => history()}>{tr('撤销上一步')}</button>
              ) : (
                <button onClick={() => replace(start(rig), 0, false)}>{tr('重置实验')}</button>
              ))}
          </div>
        )}
      </div>
      <div className="rn-side" key={rig}>
        <div className="rn-inspector">
          <div className="rn-title">
            <div>
              <small>{twins ? tr('01　／　能量交换') : tr('02　／　初值敏感性')}</small>
              <h1>
                {tr(titles[rig])}
                {language === 'zh-CN' && <em>{twins ? 'Twins' : 'Butterfly'}</em>}
              </h1>
            </div>
            <div className="rn-history">
              <button disabled={!book.prior.length} title={tr('撤销')} onClick={() => history()}>
                <Icon id="undo" />
              </button>
              <button
                disabled={!book.future.length}
                className="redo"
                title={tr('重做')}
                onClick={() => history(true)}
              >
                <Icon id="undo" />
              </button>
              <button title={tr('重置当前实验')} onClick={() => replace(start(rig), 0, true)}>
                <Icon id="reset" />
              </button>
            </div>
          </div>
          <p>{caption}</p>
          <div className="rn-moments" ref={moments} role="group" aria-label={tr('定位到观察时刻')}>
            <span>{tr('跳至')}</span>
            {(twins ? [0, 4, 8, 15] : [0, 4, 7, 12]).map((n) => (
              <button
                key={n}
                data-at={n}
                onClick={() => seek(n)}
                title={tr('定位到第 ') + n + tr(' 秒')}
              >
                {n} s
              </button>
            ))}
          </div>
          <div className="rn-block">
            <div className="rn-line">
              <b>{tr('平行对照')}</b>
              <button className="rn-link" onClick={() => compare(!parallel)}>
                {parallel ? tr('回到合绘') : tr('并排查看')} <Icon id="arrow" />
              </button>
            </div>
            <p>
              {twins ? tr('B 组移除弹簧，其他条件与 A 组相同。') : tr('设置 B 组第二杆的初角增量。')}
            </p>
            {twins ? (
              knob('k', tr('弹簧刚度'), 'N/m', 0, 50, 0.1)
            ) : (
              <div className="rn-steps">
                {[0.001, 0.01, 0.1, 1, 5].map((v) => (
                  <button
                    key={v}
                    aria-pressed={s.delta === v}
                    onClick={() => {
                      compare(true);
                      replace({ ...s, delta: v });
                    }}
                  >
                    +{v}°
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="rn-block">
            <div className="rn-line">
              <b>{tr('释放条件')}</b>
              <small>{tr('从静止开始')}</small>
            </div>
            {knob('a1', twins ? tr('左摆初角') : tr('第一杆初角'), '°', -180, 180, 1)}
            {knob('a2', twins ? tr('右摆初角') : tr('第二杆初角'), '°', -180, 180, 1)}
            {knob('damping', tr('阻尼率'), 's⁻¹', 0, 2, 0.01)}
            <details>
              <summary>{tr('杆长、质量与重力')}</summary>
              {twins && knob('gap', tr('轴距'), 'm', rounded(p.l1 + p.l2 + 0.02), 4, 0.01)}
              {knob(
                'l1',
                twins ? tr('左杆长') : tr('第一杆长'),
                'm',
                0.25,
                twins ? Math.min(1.5, rounded(p.gap - p.l2 - 0.02)) : 1.5,
                0.01,
              )}
              {knob(
                'l2',
                twins ? tr('右杆长') : tr('第二杆长'),
                'm',
                0.25,
                twins ? Math.min(1.5, rounded(p.gap - p.l1 - 0.02)) : 1.5,
                0.01,
              )}
              {knob('m1', twins ? tr('左球质量') : tr('第一球质量'), 'kg', 0.25, 3, 0.05)}
              {knob('m2', twins ? tr('右球质量') : tr('第二球质量'), 'kg', 0.25, 3, 0.05)}
              {knob('g', tr('重力加速度'), 'm/s²', 0, 20, 0.01)}
            </details>
          </div>
          <div className="rn-block rn-kicks">
            <div className="rn-line">
              <b>
                {tr('拨动记录')} <small>{s.kicks.length} / 64</small>
              </b>
              <button className="rn-link" disabled={!ready || s.kicks.length >= 64} onClick={pulse}>
                {tr('向右拨一下')}
              </button>
            </div>
            {last ? (
              <>
                <p>
                  {tr('上次在')} {(last.frame / HZ).toFixed(3)} {tr('s 拨动第')} {last.bob}{' '}
                  {tr('球，冲量')} {Math.hypot(last.jx, last.jy).toFixed(2)} {tr('N·s。')}
                </p>
                <div className="rn-line">
                  <button className="rn-link" onClick={() => seek(last.frame / HZ - 0.35, true)}>
                    {tr('重听上次拨动')}
                  </button>
                  <button className="rn-link" onClick={() => replace({ ...s, kicks: [] })}>
                    {tr('清空拨动')}
                  </button>
                </div>
              </>
            ) : (
              <p>{tr('在 A 组拖动摆球。重播会重现每次拨动。')}</p>
            )}
          </div>
        </div>
        <div className="rn-end" role="status" data-warning={!!error || stored.includes('请导出')}>
          <span>{error ? tr('未完成求解') : ready ? tr(stored) : tr('正在计算…')}</span>
          <span>240 Hz · 16 s</span>
        </div>
      </div>
      {blind && <Blind close={() => testing(false)} />}
      <dialog
        className="rn-dialog"
        ref={panel}
        onCancel={() => open('')}
        onClick={(e) => {
          if (e.target === e.currentTarget) open('');
        }}
      >
        <div>
          <div className="rn-line">
            <h2>{dialog === 'export' ? tr('导出实验') : tr('操作指南')}</h2>
            <button title={tr('关闭')} onClick={() => open('')}>
              <Icon id="close" />
            </button>
          </div>
          {dialog === 'export' ? (
            <>
              <p>{tr('工程包含两组条件与全部拨动。在任一工作区点「导入」即可重放。')}</p>
              {Object.entries({
                project: tr('实验工程 · JSON'),
                art: tr('完整合绘 · 2400 px PNG'),
                audio: voice + tr(' 组立体声 · WAV'),
                data: tr('双组原始采样 · CSV'),
              }).map(([id, name]) => (
                <button className="rn-output" key={id} onClick={() => exportTo(id)} disabled={!ready}>
                  <Icon id="save" />
                  {name}
                </button>
              ))}
            </>
          ) : (
            <>
              <p>
                {tr(
                  '先用「双生」观察能量交换，点 4 s，再点「平行对照」。B 组去掉了弹簧。切到「蝴蝶」，观察 0.01° 的微小角度差怎样改变摆球的路径。',
                )}
              </p>
              <p>
                {tr(
                  '按住 A 组的彩色摆球，沿箭头方向拖动并松开。箭头越长，冲量越大。两组同时受到相同冲量。修改参数时，所有拨动会从起点重新计算。',
                )}
              </p>
              <p>
                {tr(
                  '合绘把两根杆的水平方向分量当作横纵坐标，再旋转画盘，逐帧织出一张图。图上的光丝是艺术加工。平行对照与曲线读取物理采样。',
                )}
              </p>
              <p>
                {tr(
                  '点底部 A、B 分别试听。切换速度会改变音高。按 R 重播，F 切换专注模式，Ctrl + Z 撤销。自动草稿按作品分别保存在本机，重要作品请导出。',
                )}
              </p>
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}
