import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { version } from '../../package.json';
import { makeCases } from '../challenge/engine';
import { Icon, Logo } from '../icons';
import { useLanguage, useText } from '../language';
import {
  baseline,
  conditions,
  prepare,
  randomSeed,
  type Condition,
  type Pack,
  type Run,
} from './experiment';
import { PackDialog } from './PackDialog';
import { Trial } from './Trial';
import { Demo, Control } from './Motion';
import { Results } from './Results';

const tabs = { design: '方向预测', control: '同相对照', results: '结果分析' };
type Tab = keyof typeof tabs;
const notes = {
  VA: '看释放图，听前 8 秒的录音。橙球每经过一次最低点就响一声。',
  V: '只看释放瞬间的图像。四道题均不提供录音。',
  A: '只听前 8 秒的录音。四道题均不显示释放图。',
  swap: '保留释放图和原答案，换成另一种弹簧刚度下的录音。',
};
const tags = { VA: 'VA', V: 'V', A: 'A', swap: 'V×A' };

export function Research() {
  const tr = useText();
  const { language, toggle } = useLanguage();
  const fixtures = useMemo(() => makeCases(), []);
  const [tab, setTab] = useState<Tab>('design');
  const [pack, setPack] = useState<Pack>();
  const [condition, choose] = useState<Condition>('VA');
  const [running, start] = useState(false);
  const [files, showFiles] = useState(false);
  const [runs, record] = useState<Run[]>([]);
  const [error, fail] = useState('');
  useEffect(() => {
    document.title = 'KINETICA　' + tr('研究工作台') + ' · ' + version;
  }, [tr]);
  useEffect(() => {
    prepare(fixtures, randomSeed())
      .then(setPack)
      .catch((e) => fail(e.message));
  }, [fixtures]);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector('main h1')?.setAttribute('tabindex', '-1');
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [tab, running]);
  const finish = (...next: Run[]) => {
    record((prev) => [...next, ...prev]);
    showFiles(false);
    start(false);
    setTab('results');
  };
  const compare = () => {
    if (!pack) return;
    try {
      finish(baseline(pack, 'VA'), baseline(pack, 'swap'));
    } catch {
      fail('无法读取样例的图像或节拍。');
    }
  };
  return (
    <>
      <header>
        <div className="bar">
          <div className="brand">
            <Logo />
            <b>KINETICA</b>
            <span>{tr('研究工作台')}</span>
          </div>
          {!running && (
            <nav aria-label={tr('研究工作台')}>
              {(Object.keys(tabs) as Tab[]).map((key) => (
                <button
                  key={key}
                  data-tab={key}
                  aria-current={tab === key ? 'page' : undefined}
                  onClick={() => setTab(key)}
                >
                  {tr(tabs[key])}
                  {key === 'results' && runs.length > 0 && <span>{runs.length}</span>}
                </button>
              ))}
            </nav>
          )}
          <div className="utility">
            <button className="language quiet" onClick={toggle}>
              <Icon id="globe" />
              {language === 'en' ? '中文' : 'EN'}
            </button>
            {!running && (
              <a href="#resonance" target="_blank" rel="noopener">
                {tr('共振实验')} <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </div>
      </header>
      <main>
        {error && <p role="alert">{tr(error)}</p>}
        {running && pack ? (
          <Trial pack={pack} condition={condition} finish={finish} exit={() => start(false)} />
        ) : tab === 'control' ? (
          <Control cases={fixtures} />
        ) : tab === 'results' ? (
          <Results runs={runs} again={() => setTab('design')} compare={compare} ready={!!pack} />
        ) : (
          <>
            <div className="intro">
              <div>
                <div className="kicker">
                  <span>R0</span>
                  {tr('跨模态物理实验')}
                </div>
                <h1>{tr('听摆猜位置')}</h1>
                <p>{tr('只看起点或只听节拍，能判断 8.5 秒时橙球在哪一侧吗？')}</p>
              </div>
              <button className="outline" data-files="" disabled={!pack} onClick={() => showFiles(true)}>
                <Icon id="open" />
                {tr('题包与评分')}
              </button>
            </div>
            <div className="columns design">
              <Demo />
              <section className="paper setup">
                <div className="line">
                  <h2>{tr('实验条件')}</h2>
                  <small>{tr('每组 4 题')}</small>
                </div>
                <div className="choices" role="group" aria-label={tr('实验条件')}>
                  {(Object.keys(conditions) as Condition[]).map((key) => (
                    <button
                      key={key}
                      data-condition={key}
                      aria-pressed={condition === key}
                      onClick={() => choose(key)}
                    >
                      <span title={tags[key]}>
                        {key === 'VA' ? (
                          <>
                            <Icon id="eye" />
                            <Icon id="headphones" />
                          </>
                        ) : (
                          <Icon id={key === 'A' ? 'headphones' : key === 'V' ? 'eye' : 'shuffle'} />
                        )}
                      </span>
                      {tr(conditions[key])}
                    </button>
                  ))}
                </div>
                <p className="note" aria-live="polite">
                  {tr(notes[condition])}
                </p>
                <button
                  className="primary wide"
                  data-start=""
                  disabled={!pack}
                  onClick={() => start(true)}
                >
                  {tr('开始答题')} <Icon id="arrow" />
                </button>
                <div className="rule">
                  <button className="quiet" disabled={!pack} data-baseline="" onClick={compare}>
                    <Icon id="wave" />
                    {tr('看自动解题演示')}
                    <Icon id="arrow" />
                  </button>
                  <p>{tr('先用原录音，再调换录音。比较同一条节拍规则两次能答对几题。')}</p>
                </div>
              </section>
            </div>
            <div className="footnote">
              <span>{tr('四道固定样例仅用于校准。换种子只改变题号和顺序。')}</span>
              <span>{tr('仅在本机运行，关闭或刷新前请导出记录。')}</span>
            </div>
            {files && pack && (
              <PackDialog
                fixtures={fixtures}
                pack={pack}
                change={setPack}
                finish={finish}
                close={() => showFiles(false)}
              />
            )}
          </>
        )}
      </main>
    </>
  );
}
