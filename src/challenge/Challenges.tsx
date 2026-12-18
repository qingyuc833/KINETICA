import { useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { useText } from '../language';
import { Blind } from './Blind';
import { Prediction } from './Prediction';
import { Catch } from './Catch';

export function Challenges({ close }: { close: () => void }) {
  const tr = useText();
  const [mode, choose] = useState<'list' | 'predict' | 'listen' | 'catch'>('list');
  const panel = useRef<HTMLDialogElement>(null);
  const back = () => choose('list');
  const listening = mode === 'listen';
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, [listening]);

  if (listening) return <Blind close={close} back={back} />;
  return (
    <dialog
      ref={panel}
      className="rn-dialog ch-dialog"
      aria-labelledby="challenge-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div>
        <div className="rn-line ch-top">
          {mode === 'list' ? (
            <h2 id="challenge-title">{tr('小挑战')}</h2>
          ) : (
            <button className="ch-back" onClick={back}>
              <Icon id="arrow" />
              {tr('小挑战')}
            </button>
          )}
          <button aria-label={tr('关闭')} onClick={close}>
            <Icon id="close" />
          </button>
        </div>
        {mode === 'list' ? (
          <div className="ch-options">
            <button onClick={() => choose('catch')} data-challenge="catch">
              <span className="ch-icon">
                <Icon id="pause" />
              </span>
              <span>
                <b>{tr('接住能量')}</b>
                <small>{tr('橙球能量到 90% 时，按下定格。')}</small>
              </span>
              <Icon id="arrow" />
            </button>
            <button onClick={() => choose('predict')} data-challenge="predict">
              <span className="ch-icon">
                <Icon id="linkage" />
              </span>
              <span>
                <b>{tr('听摆猜位置')}</b>
                <small>{tr('看起点，听节拍，猜橙球在哪边。')}</small>
              </span>
              <Icon id="arrow" />
            </button>
            <button onClick={() => choose('listen')} data-challenge="listen" title={tr('四题盲听')}>
              <span className="ch-icon">
                <Icon id="headphones" />
              </span>
              <span>
                <b>{tr('四题盲听')}</b>
                <small>{tr('比较三段声音，找出相同的两段。')}</small>
              </span>
              <Icon id="arrow" />
            </button>
            <small>{tr('挑战独立运行，退出后可从原时刻继续实验。')}</small>
            <a className="ch-research" href="#research" target="_blank" rel="noopener">
              <Icon id="wave" />
              {tr('研究工作台')}
              <span>{tr('出题、评分与分析')} ↗</span>
            </a>
          </div>
        ) : mode === 'catch' ? (
          <Catch close={close} />
        ) : (
          <Prediction close={close} />
        )}
      </div>
    </dialog>
  );
}
