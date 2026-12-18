import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons';
import { useText } from '../language';
import { preset, simulate } from '../resonance/physics';
import { machine } from '../resonance/paint';
import { HZ } from '../resonance/session';
import { rightShare } from '../resonance/metrics';

// Every round has an attainable 90% window. The timing comes from the
// integrator, not a scripted speed curve or a target time in the UI.
const stiffness = [2.5, 3.5, 4.2];
const end = HZ * 6;
const target = 90;
function level(index: number) {
  const params = { ...preset('twins'), k: stiffness[index] };
  const frames = simulate(params).slice(0, end + 1);
  const shares = frames.map((f) => rightShare(f) * 100);
  const peak = shares.indexOf(Math.max(...shares));
  return { params, frames, shares, peak };
}
const pct = (n: number) => (Math.floor(n * 10) / 10).toFixed(1) + '%';

export function Catch({ close }: { close: () => void }) {
  const tr = useText();
  const [scores, save] = useState<number[]>([]);
  const index = scores.length,
    last = index === stiffness.length - 1;
  const round = useMemo(() => level(index), [index]);
  const [speed, setSpeed] = useState(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.5 : 1,
  );
  const [phase, setPhase] = useState<'ready' | 'moving' | 'frozen'>('ready');
  const [frame, setFrame] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const moving = phase === 'moving',
    done = phase === 'frozen';
  const share = round.shares[frame],
    hit = share >= target;
  const passed = scores.filter((x) => x >= target).length;
  const atEnd = frame === end;
  useLayoutEffect(() => {
    button.current?.focus({ preventScroll: true });
  }, [index, phase]);
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 548, 222);
    ctx.translate(0, -65);
    machine(ctx, round.params, round.frames, frame, 548, 320);
  }, [frame, round]);
  useEffect(() => {
    if (!moving) return;
    const start = performance.now();
    let id = 0;
    const play = (now: number) => {
      const f = Math.max(0, Math.min(end, Math.round(((now - start) * speed * HZ) / 1000)));
      setFrame(f);
      if (f === end) setPhase('frozen');
      else id = requestAnimationFrame(play);
    };
    const hide = () => {
      if (document.hidden) {
        setPhase('ready');
        setFrame(0);
      }
    };
    document.addEventListener('visibilitychange', hide);
    id = requestAnimationFrame(play);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [moving, speed]);
  function action() {
    // Score the very frame the player saw when pressing Freeze.
    if (moving) {
      setPhase('frozen');
      return;
    }
    setFrame(0);
    setPhase('moving');
  }
  function next() {
    save(last ? [] : [...scores, share]);
    setFrame(0);
    setPhase('ready');
  }
  return (
    <div className="ch-quiz ch-catch">
      <div className="rn-line ch-number">
        <b>{tr('接住能量')}</b>
        <span>
          {index + 1} / {stiffness.length}
        </span>
      </div>
      <h2 id="challenge-title" aria-live="polite">
        {done
          ? (hit ? tr('接住了！') : atEnd ? tr('时间到了') : tr('再靠近一点')) + ' · ' + pct(share)
          : tr('橙球拿到 90% 能量时定格')}
      </h2>
      <p>
        {done ? (
          <>
            {tr('这一关的最高占比是')} {pct(round.shares[round.peak])} · {(round.peak / HZ).toFixed(2)} s
            {tr('。')}{' '}
            {hit
              ? tr('成功抓住了能量转移的瞬间。')
              : frame < round.peak
                ? tr('这次早了，下次多等一下。')
                : tr('这次晚了，试试提前一点。')}
          </>
        ) : (
          tr(
            index === 0
              ? '按开始，看橙色进度条。它进入右侧亮区时，再按同一个按钮。'
              : '这一关弹簧更硬了，能量传得更快。橙色条进入亮区时就定格。',
          )
        )}
      </p>
      <div className="catch-stage" data-hit={hit}>
        <div className="rn-line">
          <span>{tr('橙球能量占比')}</span>
          <b>{pct(share)}</b>
        </div>
        <canvas ref={canvas} width={1096} height={444} aria-label={tr('两只摆球通过弹簧交换能量')} />
        <div className="catch-track">
          <div style={{ width: share + '%' }} />
        </div>
        <div className="rn-line">
          <span>{(frame / HZ).toFixed(2)} / 6 s</span>
          <span>90% – 100%</span>
        </div>
      </div>
      <div className="rn-line catch-status">
        <span>
          {tr('达标')} {passed + (hit && done ? 1 : 0)} / 3
        </span>
        <button
          aria-pressed={speed === 0.5}
          disabled={moving}
          onClick={() => setSpeed(speed === 1 ? 0.5 : 1)}
        >
          {tr('慢速')} · 0.5×
        </button>
      </div>
      <div className="ch-controls">
        <button ref={button} data-freeze="" className={done ? '' : 'rn-primary'} onClick={action}>
          <Icon id={done ? 'reset' : moving ? 'pause' : 'play'} />
          {tr(done ? '再试一次' : moving ? '定格' : '开始')}
        </button>
        {done && (
          <button className="rn-primary" data-advance="" onClick={next}>
            {tr(last ? '再玩一轮' : '下一关')}
            <Icon id={last ? 'reset' : 'arrow'} />
          </button>
        )}
      </div>
      {last && done && (
        <button className="catch-close" onClick={close}>
          {tr('回到实验')}
        </button>
      )}
    </div>
  );
}
