import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons';
import { useText } from '../language';
import { simulate } from '../resonance/physics';
import { HZ } from '../resonance/session';
import { crossingFrames, makeMirrorCases, RATE, type Case } from './engine';
import { Diagram } from './PoseCanvas';
import { Hint, Replay } from './Replay';

type Side = Case['direction'];

function drawRound() {
  const rows = makeMirrorCases();
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return rows;
}

function explain(q: Case) {
  const frames = simulate(q.params);
  const times = crossingFrames(frames.map((f) => (q.target === 1 ? f.q1 : f.q2)));
  return {
    frames,
    next: times[q.events.length] / HZ,
  };
}

// The timeline offers the same timing cues when audio is unavailable.
function Rhythm({ q }: { q: Case }) {
  const tr = useText();
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const line = useRef<HTMLDivElement>(null);
  const ctx = useRef<AudioContext>(null);
  const current = useRef<AudioBufferSourceNode>(null);
  const raf = useRef(0);
  const duration = q.audio.length / RATE;
  function stop() {
    cancelAnimationFrame(raf.current);
    const node = current.current;
    if (node) {
      node.onended = null;
      node.stop();
      node.disconnect();
      current.current = null;
    }
    line.current?.style.setProperty('--heard', '0%');
    setPlaying(false);
  }
  useLayoutEffect(
    () => () => {
      stop();
      void ctx.current?.close();
      ctx.current = null;
    },
    [],
  );
  function play() {
    if (current.current) return stop();
    try {
      const audio = (ctx.current ??= new AudioContext());
      const buffer = audio.createBuffer(1, q.audio.length, RATE);
      const out = buffer.getChannelData(0);
      for (let i = 0; i < out.length; i++) out[i] = q.audio[i] / 32768;
      const node = audio.createBufferSource();
      node.buffer = buffer;
      node.connect(audio.destination);
      const at = audio.currentTime;
      node.onended = stop;
      node.start(at);
      current.current = node;
      setFailed(false);
      setPlaying(true);
      void audio.resume().catch(() => {
        if (current.current === node) {
          stop();
          setFailed(true);
        }
      });
      const tick = () => {
        const percent = Math.min(100, ((audio.currentTime - at) * 100) / duration);
        line.current?.style.setProperty('--heard', percent + '%');
        raf.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      stop();
      setFailed(true);
    }
  }
  return (
    <>
      <div className="ch-sound">
        <button onClick={play} aria-pressed={playing}>
          <Icon id={playing ? 'pause' : 'play'} />
          {playing ? tr('停止') : tr('播放节奏')}
        </button>
        <div
          className="ch-track"
          ref={line}
          role="img"
          aria-label={tr('响声时刻（秒）') + ' ' + q.events.map((i) => (i / HZ).toFixed(3)).join(', ')}
        >
          {q.events.map((i) => (
            <i key={i} style={{ left: (100 * i) / HZ / duration + '%' }} />
          ))}
        </div>
        <span>{duration} s</span>
      </div>
      {failed && <p role="alert">{tr('无法播放。每条短线代表一声，也可以看节奏作答。')}</p>}
    </>
  );
}

export function Prediction({ close }: { close: () => void }) {
  const tr = useText();
  const [round, setRound] = useState(drawRound);
  const [index, setIndex] = useState(0);
  const [choices, answer] = useState<Side[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const q = round[index],
    choice = choices[index],
    last = index === round.length - 1;
  const reveal = useMemo(() => (choice ? explain(q) : null), [choice, q]);
  const missed = round.filter((item, i) => choices[i] && choices[i] !== item.direction);
  const score = choices.length - missed.length;
  const result =
    (q.direction === 'left' ? tr('偏左') : tr('偏右')) + ' ' + (Math.abs(q.x) * 100).toFixed(1) + ' cm';
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [index, choice]);
  function next() {
    if (last) {
      setIndex(0);
      answer([]);
      setRound(missed.length ? missed : drawRound());
    } else setIndex(index + 1);
  }
  return (
    <div className="ch-quiz">
      <div className="rn-line ch-number">
        <b>{tr('听摆猜位置')}</b>
        <span>
          {index + 1} / {round.length}
        </span>
      </div>
      <h2 id="challenge-title" tabIndex={-1} ref={heading}>
        {reveal
          ? (choice === q.direction ? tr('猜对了') : tr('再看一看')) + ' · ' + result
          : tr('8.5 秒时，橙球在哪边？')}
      </h2>
      {reveal ? (
        <p>
          {tr(q.target === 2 ? '第九响后，橙球在右侧。' : '第九响后，橙球在左侧。')}
          {tr('第十次经过最低点是在')} {reveal.next.toFixed(3)} s{tr('。')}
          {reveal.next < q.time
            ? tr('到 8.5 秒时，橙球已经越过虚线。')
            : tr('到 8.5 秒时，橙球还没再次越过虚线。')}
        </p>
      ) : (
        <p>{tr('两球由弹簧相连。松手后，橙球每经过一次最低点就响一声。')}</p>
      )}
      {reveal ? (
        <Replay q={q} frames={reveal.frames} />
      ) : (
        <div className="ch-pose">
          <Diagram
            pixels={q.pixels}
            label={
              q.target === 2
                ? tr('左球向左拉开，橙球在右侧竖直悬挂。')
                : tr('右球向右拉开，橙球在左侧竖直悬挂。')
            }
          />
          <span>{tr('起点')}</span>
        </div>
      )}
      {reveal ? (
        <>
          <div className="rn-line ch-result" role="status">
            <span>
              {tr('你的选择')}　{choice === 'left' ? tr('左侧') : tr('右侧')}
            </span>
            <b>
              {tr('答对')} {score} / {choices.length}
            </b>
          </div>
          <div className="ch-controls">
            {last && (
              <button onClick={next}>
                <Icon id="reset" />
                {tr(missed.length ? '再练错题' : '再玩一轮')}
              </button>
            )}
            <button className="rn-primary" onClick={last ? close : next}>
              {last ? tr('回到实验') : tr('下一题')}
              <Icon id="arrow" />
            </button>
          </div>
        </>
      ) : (
        <>
          <Rhythm q={q} />
          <Hint q={q} />
          <div className="ch-controls">
            <button className="ch-left" onClick={() => answer([...choices, 'left'])}>
              <Icon id="arrow" />
              {tr('虚线左侧')}
            </button>
            <button onClick={() => answer([...choices, 'right'])}>
              {tr('虚线右侧')}
              <Icon id="arrow" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
