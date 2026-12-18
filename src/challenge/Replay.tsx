import { useLayoutEffect, useState } from 'react';
import { useText } from '../language';
import { Icon } from '../icons';
import type { Frame } from '../resonance/physics';
import { HZ } from '../resonance/session';
import { drawPose, type Case } from './engine';
import { Diagram } from './PoseCanvas';

// This view is available only after a practice answer. Use the same sampled
// coordinates as the answer, including the short interval after the last note.
export function Replay({ q, frames }: { q: Case; frames: Frame[] }) {
  const tr = useText();
  const end = q.time * HZ,
    start = end - HZ;
  const [index, seek] = useState(end);
  const [running, play] = useState(false);
  useLayoutEffect(() => {
    if (!running) return;
    const from = index;
    const at = performance.now();
    let id = 0;
    const tick = (now: number) => {
      const i = Math.min(end, from + Math.round((Math.max(0, now - at) * HZ) / 3000));
      seek(i);
      if (i < end) id = requestAnimationFrame(tick);
      else play(false);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [running, end]);
  const f = frames[index];
  const x = q.target === 1 ? f.x1 + q.params.gap / 2 : f.x2 - q.params.gap / 2;
  const position = (x < 0 ? tr('偏左') : tr('偏右')) + ' ' + (Math.abs(x) * 100).toFixed(1) + ' cm';
  return (
    <div className="ch-pose ch-replay">
      <Diagram pixels={drawPose(q.params, q.target, f)} label={position} />
      <span>{(index / HZ).toFixed(2)} s</span>
      <div>
        <button
          aria-pressed={running}
          onClick={() => {
            if (index === end) seek(start);
            play(!running);
          }}
        >
          <Icon id={running ? 'pause' : 'play'} />
          {tr(running ? '暂停' : '慢放最后一秒')}
        </button>
        <input
          type="range"
          min={start}
          max={end}
          value={index}
          aria-label={tr('回看摆球')}
          onPointerDown={() => play(false)}
          onKeyDown={(e) => {
            if (
              [
                'Home',
                'End',
                'ArrowLeft',
                'ArrowRight',
                'ArrowUp',
                'ArrowDown',
                'PageUp',
                'PageDown',
              ].includes(e.key)
            )
              play(false);
          }}
          aria-valuetext={(index / HZ).toFixed(3) + ' s · ' + position}
          onChange={(e) => {
            play(false);
            seek(e.target.valueAsNumber);
          }}
        />
      </div>
    </div>
  );
}

export function Hint({ q }: { q: Case }) {
  const tr = useText();
  const a = q.events.at(-2)! / HZ,
    b = q.events.at(-1)! / HZ;
  return (
    <details className="ch-hint">
      <summary>{tr('听不出方向？看看提示')}</summary>
      <p>
        {tr(q.target === 2 ? '橙球先向左摆，每响一声就换边。' : '橙球先向右摆，每响一声就换边。')}
        {tr('最后两声在')} {a.toFixed(2)} s {tr('和')} {b.toFixed(2)} s
        {tr('。照这个间隔再推一声，会赶在 8.5 秒前吗？')}
      </p>
    </details>
  );
}
