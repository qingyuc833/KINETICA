import { useLayoutEffect, useRef, useState } from 'react';
import { pcm } from '../../research/wav.cjs';
import { Diagram } from '../challenge/PoseCanvas';
import { RATE } from '../challenge/engine';
import { Icon } from '../icons';
import { useText } from '../language';
import {
  conditions,
  grade,
  stimulus,
  type Answers,
  type Condition,
  type Pack,
  type Run,
} from './experiment';

// The player gets samples only. No waveform, onset list or answer metadata.
function Recording({ samples }: { samples: Int16Array }) {
  const tr = useText();
  const player = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [error, fail] = useState(false);
  const [elapsed, seek] = useState(0);
  useLayoutEffect(() => {
    const audio = player.current!;
    const url = URL.createObjectURL(new Blob([pcm(samples, RATE)], { type: 'audio/wav' }));
    audio.src = url;
    return () => {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
    };
  }, [samples]);
  function play() {
    const audio = player.current!;
    if (!audio.paused) {
      audio.pause();
      audio.currentTime = 0;
      return;
    }
    fail(false);
    void audio.play().catch(() => fail(true));
  }
  return (
    <div className="sound">
      <audio
        ref={player}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
        onError={() => fail(true)}
      />
      <button className="quiet" onClick={play} aria-pressed={playing}>
        <Icon id={playing ? 'pause' : 'play'} />
        {tr(playing ? '停止' : '播放录音')}
      </button>
      <progress max={8} value={elapsed} aria-label={tr('录音进度')} />
      <code>{elapsed.toFixed(1)} / 8 s</code>
      {error && <p role="alert">{tr('播放失败，请检查声音设备后重试。')}</p>}
    </div>
  );
}
type Props = {
  pack: Pack;
  condition: Condition;
  finish: (run: Run) => void;
  exit: () => void;
};
export function Trial({ pack, condition, finish, exit }: Props) {
  const tr = useText();
  const [i, move] = useState(0);
  const [answers, answer] = useState<Answers>({});
  const q = pack.quiz[i];
  const { image, audio } = stimulus(pack, q, condition);
  const heading = useRef<HTMLHeadingElement>(null);
  const last = i === pack.quiz.length - 1;
  const missing = pack.quiz.length - Object.keys(answers).length;
  const value = answers[q.token]?.direction;
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [i]);
  function select(direction?: 'left' | 'right') {
    const next = { ...answers };
    if (direction) next[q.token] = { direction };
    else delete next[q.token];
    answer(next);
  }
  function advance() {
    if (!last) return move(i + 1);
    if (missing && !window.confirm(tr('还有未答题，仍按四题评分。确认交卷吗？'))) return;
    finish(grade(pack, condition, 'participant', answers));
  }
  return (
    <div className="trial">
      <div className="line">
        <div className="kicker">
          <span>R0</span>
          {tr(conditions[condition])}
        </div>
        <button
          className="quiet"
          onClick={() => {
            if (
              !Object.keys(answers).length ||
              window.confirm(tr('退出会丢弃本组未提交的答案，确认退出吗？'))
            )
              exit();
          }}
        >
          {tr('退出答题')} <Icon id="close" />
        </button>
      </div>
      <section className="paper">
        <div className="line">
          <b aria-live="polite">
            {tr('进度')}　{i + 1} / {pack.quiz.length}
          </b>
          <small>{tr('交卷后统一评分')}</small>
        </div>
        <h1 ref={heading} tabIndex={-1}>
          {tr('8.5 秒时，橙球在哪边？')}
        </h1>
        <p>
          {tr('两球从静止释放。请判断橙球相对自己支点竖线的方向。')}
          {audio &&
            (condition === 'swap'
              ? tr('本组使用另一种刚度下的录音，请按原系统作答。')
              : tr('前 8 秒内，橙球每次经过最低点都会响一声。'))}
        </p>
        <div className="observation" key={i}>
          {image && (
            <Diagram
              pixels={image.pixels}
              label={
                image.target === 2
                  ? tr('左球向左拉开，橙球在右侧竖直悬挂。')
                  : tr('右球向右拉开，橙球在左侧竖直悬挂。')
              }
            />
          )}
          {audio && <Recording samples={audio} />}
        </div>
        <div className="directions">
          {(['left', 'right'] as const).map((dir) => (
            <button key={dir} aria-pressed={value === dir} data-answer={dir} onClick={() => select(dir)}>
              <Icon id="arrow" />
              {tr(dir === 'left' ? '支点左侧' : '支点右侧')}
            </button>
          ))}
        </div>
        <div className="line trial-nav">
          <button className="quiet" disabled={!i} onClick={() => move(i - 1)}>
            {tr('上一题')}
          </button>
          <button className="quiet" disabled={!value} onClick={() => select()}>
            {tr('清除选择')}
          </button>
          <button className="primary" data-next="" onClick={advance}>
            {tr(last ? '交卷评分' : value ? '下一题' : '跳过')}
            <Icon id="arrow" />
          </button>
        </div>
      </section>
    </div>
  );
}
