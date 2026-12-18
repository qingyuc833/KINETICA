import { useMemo, type RefObject } from 'react';
import { Icon } from '../icons';
import { useText } from '../language';
import { HZ, type Trial } from './session';
import { distanceLabel, percent, rightShare, peak } from './metrics';

type Props = {
  trial?: Trial;
  twins: boolean;
  frame: number;
  playing: boolean;
  moments: RefObject<HTMLDivElement | null>;
  go: (time: number, compare: boolean) => void;
};
export function Observation({ trial: r, twins, frame, playing, moments, go }: Props) {
  const tr = useText();
  const best = useMemo(() => r && peak(r), [r]);
  const format = twins ? percent : distanceLabel;
  const view = twins
    ? tr('看右摆的能量占比，试试在 4 秒和 15 秒之间切换。')
    : tr('看两个末端离得多远。先点 0 秒，再点 12 秒。');
  function explain() {
    if (!r || playing) return view;
    if (!twins) {
      const start = r.distance[0],
        now = r.distance[frame];
      return (
        tr('起初相距') +
        ' ' +
        distanceLabel(start) +
        tr('，此刻相距') +
        ' ' +
        distanceLabel(now) +
        tr('。')
      );
    }
    const a = r.a[frame],
      b = r.b[frame];
    if (!a.total) return tr('两个摆球都停着。试试向右拨一下，让它们动起来。');
    if (!r.s.params.k) return tr('弹簧已断开。两组条件相同，摆球之间不传递能量。');
    return (
      tr('右摆的能量占比') +
      '　' +
      tr('有弹簧') +
      ' ' +
      percent(rightShare(a)) +
      tr('，无弹簧') +
      ' ' +
      (b.total ? percent(rightShare(b)) : '—') +
      tr('。')
    );
  }
  return (
    <div className="rn-observe">
      <p aria-live="polite">{explain()}</p>
      <div className="rn-moments" ref={moments} role="group" aria-label={tr('定位到观察时刻')}>
        <span>{tr('跳至')}</span>
        {(twins ? [0, 4, 8, 15] : [0, 4, 7, 12]).map((n) => (
          <button
            key={n}
            data-at={n}
            onClick={() => go(n, false)}
            title={tr('定位到第 ') + n + tr(' 秒')}
          >
            {n} s
          </button>
        ))}
      </div>
      <button
        className="rn-peak"
        disabled={!best?.changed}
        onClick={() => best && go(best.index / HZ, true)}
      >
        <Icon id="compare" />
        <span>{tr(twins ? '看右摆占比最高时' : '看相距最远时')}</span>
        <b>{best ? format(best.value) : '…'}</b>
        <Icon id="arrow" />
      </button>
    </div>
  );
}
