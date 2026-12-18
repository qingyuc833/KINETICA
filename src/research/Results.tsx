import { useState } from 'react';
import { Icon } from '../icons';
import { useText } from '../language';
import { conditions, report, type Run } from './experiment';
import { saveJSON } from './files';
import { ReviewPlot } from './Motion';

const sources = { participant: '手动作答', rule: '节拍基线', import: '导入答卷' };
const labels = { correct: '正确', wrong: '答错', missing: '漏答', invalid: '无效' };
type Props = { runs: Run[]; again: () => void; compare: () => void; ready: boolean };
export function Results({ runs, again, compare, ready }: Props) {
  const tr = useText();
  const [current, select] = useState(0);
  const [row, inspect] = useState(0);
  const run = runs[current];
  if (!run)
    return (
      <section className="paper empty">
        <div className="kicker">
          <span>R0</span>
          {tr('结果分析')}
        </div>
        <h1>{tr('还没有实验记录')}</h1>
        <p>{tr('完成一次答题，或让节拍规则分别处理原录音和错配录音。')}</p>
        <div className="actions">
          <button className="primary" onClick={again}>
            {tr('设置实验')}
            <Icon id="arrow" />
          </button>
          <button className="outline" disabled={!ready} onClick={compare} data-baseline="">
            {tr('看自动解题演示')}
          </button>
        </div>
      </section>
    );
  const { pack, answers, condition, score, source } = run;
  const item = pack.quiz[row];
  const side = (value: unknown) => tr(value === 'left' ? '左侧' : '右侧');
  return (
    <>
      <div className="intro">
        <div>
          <div className="kicker">
            <span>R0</span>
            {tr('结果分析')}
          </div>
          <h1>
            {tr(sources[source])} · {tr(conditions[condition])}
          </h1>
          <p>{tr('点选一题，拖动时间轴，看看橙球在 8.5 秒前有没有再次越过竖线。')}</p>
        </div>
        <div className="actions">
          <button
            className="outline"
            data-report=""
            onClick={() => saveJSON('kinetica-r0-report.json', report(runs))}
          >
            <Icon id="save" />
            {tr('导出全部记录')}
          </button>
          <button className="primary" onClick={again}>
            {tr('再做实验')}
            <Icon id="arrow" />
          </button>
        </div>
      </div>
      <div className="records" role="group" aria-label={tr('本页记录')}>
        {runs.map(({ condition, source, score }, index) => (
          <button
            key={index}
            data-run={index}
            aria-pressed={current === index}
            onClick={() => {
              select(index);
              inspect(0);
            }}
          >
            <span>#{runs.length - index}</span>
            {tr(sources[source])} · {tr(conditions[condition])}
            <b>
              {score.correct} / {score.total}
            </b>
          </button>
        ))}
      </div>
      <div className="columns results">
        <section className="paper table">
          <div className="line">
            <strong className="big" data-score="">
              {score.correct} / {score.total}
            </strong>
            <button
              className="quiet"
              data-answers=""
              onClick={() => saveJSON('answers-' + condition + '.json', answers)}
            >
              <Icon id="save" />
              {tr('导出答卷')}
            </button>
          </div>
          <div className="counts">
            {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
              <span key={key}>
                {tr(labels[key])} <b>{score[key]}</b>
              </span>
            ))}
          </div>
          <div className="row headings" aria-hidden="true">
            <span>{tr('题目')}</span>
            <span>{tr('回答')}</span>
            <span>{tr('正确方向')}</span>
            <span>{tr('结果')}</span>
          </div>
          {pack.quiz.map(({ token, direction }, i) => {
            const status = score.results[token];
            const answer = answers[token] as { direction?: string } | null;
            return (
              <button
                className="row"
                data-row={i}
                aria-pressed={row === i}
                key={token}
                onClick={() => inspect(i)}
              >
                <code>0{i + 1}</code>
                <span>
                  {status === 'invalid' || status === 'missing' ? '—' : side(answer?.direction)}
                </span>
                <span>{side(direction)}</span>
                <b data-status={status}>{tr(labels[status])}</b>
              </button>
            );
          })}
        </section>
        <div className="detail">
          <ReviewPlot key={item.token} q={item} />
          <div className="reading line">
            <b>0{row + 1}　·　8.5 s</b>
            <span>
              {side(item.direction)}　{(Math.abs(item.x) * 100).toFixed(2)} cm
            </span>
          </div>
          <p>
            {source === 'rule'
              ? tr(
                  condition === 'swap'
                    ? '图和正确答案都没变。交换录音后，规则推算的换边时间错了，所以选了相反方向。'
                    : '规则先看绿球在哪边，再用最后两响的间隔估计下一响。切换到错配声音，看看分数怎么变。',
                )
              : tr(
                  {
                    V: '同一张起点图配上不同的弹簧，8.5 秒时橙球可能落在相反两侧。只看图，没法唯一确定方向。',
                    A: '两组动作像照镜子一样左右相反，声音却完全一样。只听节拍，分不清起步的方向。',
                    VA: '每响一声，橙球就换一次边。曲线上方代表右侧，下方代表左侧。浅色区是录音结束后的运动。',
                    swap: '本组交换了录音。图中显示原系统的真实轨迹，按原答案评分。',
                  }[condition],
                )}
          </p>
        </div>
      </div>
      <div className="footnote">
        <span>{tr('记录只保留在本页。全部记录含种子和答案，请勿发给答题者。')}</span>
        <span>{tr('四题结果仅用于检查流程，不能据此判定物理理解能力。')}</span>
      </div>
    </>
  );
}
