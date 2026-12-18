import { useText } from '../language';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import type { PCM } from '../music';
import type { Rig } from '../resonance/physics';
import { start, trial } from '../resonance/session';
import { render } from '../resonance/sound';

const refs = ['A', 'B'] as const,
  names = ['A', 'B', 'X'] as const;
type Ref = (typeof refs)[number];
type Key = (typeof names)[number];
type Answer = Ref | '?';
const seconds = 3,
  minimum = 0.6;
const ranges: [Rig, number][] = [
  ['twins', 2],
  ['twins', 9],
  ['butterfly', 0],
  ['butterfly', 11],
];
type Question = { rig: Rig; from: number; original: Ref; correct: Ref };
type Stats = { starts: number; playedMs: number; longestMs: number };
type RecordRow = Question & { choice: Answer; matched: boolean | null; playback: Record<Key, Stats> };
const stats = (): Stats => ({ starts: 0, playedMs: 0, longestMs: 0 });
const blank = () => ({ A: stats(), B: stats(), X: stats() });

function draw() {
  const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  const flip = () => (random() < 0.5 ? ('A' as const) : ('B' as const));
  const rounds = ranges.map(([rig, from]) => ({ rig, from, original: flip(), correct: flip() }));
  for (let i = rounds.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rounds[i], rounds[j]] = [rounds[j], rounds[i]];
  }
  return rounds;
}

// Work on a private copy of a complete take to keep its preceding reverberation.
// One gain for both channels preserves the lateral balance of each stimulus.
function clip(pcm: PCM, from: number) {
  const rate = pcm.rate,
    n = rate * seconds;
  const out = new AudioBuffer({ length: n, sampleRate: rate, numberOfChannels: 2 });
  let power = 0;
  for (const [channel, samples] of [pcm.left, pcm.right].entries()) {
    const y = out.getChannelData(channel);
    for (let i = 0; i < n; i++) {
      const ramp = Math.min(1, i / (rate * 0.03), (n - 1 - i) / (rate * 0.03));
      y[i] = samples[from * rate + i] * (0.5 - 0.5 * Math.cos(ramp * Math.PI));
      power += y[i] * y[i];
    }
  }
  if (!(power > 0)) throw Error('Silent reference clip');
  const gain = 0.085 / Math.sqrt(power / (2 * n));
  for (const ch of [0, 1]) {
    const y = out.getChannelData(ch);
    for (let i = 0; i < n; i++) y[i] *= gain;
  }
  return out;
}

function prepare() {
  const bank = new Map<number, [AudioBuffer, AudioBuffer]>();
  for (const rig of ['twins', 'butterfly'] as const) {
    const { notes, notesB } = trial(start(rig));
    const a = render(notes),
      b = render(notesB);
    for (const [id, from] of ranges) if (id === rig) bank.set(from, [clip(a, from), clip(b, from)]);
  }
  return bank;
}

function download(rows: RecordRow[]) {
  const report = {
    version: 'kinetica/abx/1',
    release: '0.8',
    clipSeconds: seconds,
    minSeconds: minimum,
    rms: 0.085,
    fadeMs: 30,
    sampleRate: 24000,
    trials: rows,
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  );
  a.download = 'KINETICA-ABX.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

type Playing = { key: Key; source: AudioBufferSourceNode; volume: GainNode; at: number; raf: number };
export function Blind({ close, back }: { close: () => void; back: () => void }) {
  const tr = useText();

  const modal = useRef<HTMLDialogElement>(null),
    ctx = useRef<AudioContext>(null);
  const progress = useRef<HTMLDivElement>(null);
  const playing = useRef<Playing>(null),
    generation = useRef(0);
  const record = useRef(blank());
  const [bank, ready] = useState<ReturnType<typeof prepare>>();
  const [rounds, shuffle] = useState(draw);
  const [answers, save] = useState<RecordRow[]>([]);
  const [heard, mark] = useState<Key[]>([]);
  const [live, show] = useState<Key>();
  const [series, chain] = useState(false);
  const [choice, pick] = useState<Answer>();
  const [error, fail] = useState('');
  const q = rounds[answers.length];
  const correct = answers.filter((row) => row.matched).length;
  const considered = answers.filter((row) => row.choice !== '?').length;

  function stop() {
    ++generation.current;
    const src = playing.current;
    if (src) {
      const now = src.source.context.currentTime;
      const ms = Math.round(Math.min(seconds, Math.max(0, now - src.at)) * 1000);
      const counter = record.current[src.key];
      counter.playedMs += ms;
      counter.longestMs = Math.max(counter.longestMs, ms);
      cancelAnimationFrame(src.raf);
      src.source.onended = null;
      src.volume.gain.setValueAtTime(1, now);
      src.volume.gain.linearRampToValueAtTime(0, now + 0.008);
      src.source.stop(now + 0.009);
      playing.current = null;
    }
    progress.current?.style.setProperty('--progress', '0%');
    show(undefined);
    chain(false);
  }
  useLayoutEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => {
      stop();
      void ctx.current?.close();
      ctx.current = null;
      el.close();
    };
  }, []);
  useEffect(() => {
    const task = setTimeout(() => {
      try {
        ready(prepare());
      } catch {
        fail(tr('音频生成失败，请在支持 Web Audio 的浏览器中重试。'));
      }
    }, 0);
    return () => clearTimeout(task);
  }, []);

  async function play(key: Key, sequence = false) {
    if (!bank || !q) return;
    stop();
    if (key === live && !sequence) return;
    chain(sequence);
    const token = generation.current;
    try {
      const audio = (ctx.current ??= new AudioContext());
      await audio.resume();
      if (generation.current !== token) return;
      const node = audio.createBufferSource(),
        volume = audio.createGain();
      const ref = key === 'X' ? q.correct : key;
      node.buffer = bank.get(q.from)![ref === q.original ? 0 : 1];
      node.connect(volume).connect(audio.destination);
      const at = audio.currentTime + (sequence && key !== 'A' ? 0.26 : 0.012);
      const source: Playing = { key, source: node, volume, at, raf: 0 };
      let counted = false;
      const update = () => {
        const elapsed = Math.max(0, audio.currentTime - at);
        if (!counted && elapsed >= minimum) {
          counted = true;
          mark((h) => (h.includes(key) ? h : [...h, key]));
        }
        progress.current?.style.setProperty(
          '--progress',
          Math.min(100, (100 * elapsed) / seconds) + '%',
        );
      };
      const tick = () => {
        if (source === playing.current) {
          update();
          source.raf = requestAnimationFrame(tick);
        }
      };
      node.onended = () => {
        if (playing.current === source) {
          update();
          if (sequence && key !== 'X') void play(key === 'A' ? 'B' : 'X', true);
          else stop();
        }
      };
      node.start(at);
      playing.current = source;
      record.current[key].starts++;
      fail('');
      show(key);
      tick();
    } catch {
      if (generation.current === token) {
        stop();
        fail(tr('未能播放，请检查浏览器的声音权限。'));
      }
    }
  }
  function next() {
    if (!choice) return;
    stop();
    save([
      ...answers,
      { ...q, choice, matched: choice === '?' ? null : choice === q.correct, playback: record.current },
    ]);
    record.current = blank();
    mark([]);
    pick(undefined);
  }
  return (
    <dialog
      ref={modal}
      className="rn-dialog rn-blind"
      aria-labelledby="rn-abx-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div>
        <div className="rn-line">
          <button className="ch-back" onClick={back}>
            <Icon id="arrow" />
            {tr('小挑战')}
          </button>
          <small>ABX　/　{q ? '0' + (answers.length + 1) + tr('　共 4 题') : tr('04　已完成')}</small>
          <button aria-label={tr('关闭盲听')} onClick={close}>
            <Icon id="close" />
          </button>
        </div>
        <h2 id="rn-abx-title" aria-live="polite">
          {q ? tr('X 和哪段声音相同？') : tr('盲听结果')}
        </h2>
        {q ? (
          <>
            <p>{tr('听 A、B 的节奏和左右声道，再听 X 像哪一段。每段 3 秒，建议从低音量开始。')}</p>
            <div className="abx-deck">
              <button
                className="abx-series"
                aria-pressed={series}
                disabled={!bank}
                onClick={() => (series ? stop() : void play('A', true))}
              >
                <Icon id={series ? 'pause' : 'play'} />
                {tr(series ? '停止连听' : '连听 A → B → X')}
              </button>
              {names.map((key) => (
                <button
                  key={key}
                  aria-label={(live === key ? tr('停止 ') : tr('播放 ')) + key}
                  disabled={!bank}
                  onClick={() => void play(key)}
                  aria-pressed={live === key}
                >
                  <Icon id={live === key ? 'pause' : 'play'} />
                  <strong>{key}</strong>
                  <i>{heard.includes(key) ? <Icon id="check" /> : null}</i>
                </button>
              ))}
              <div ref={progress} className="abx-progress" aria-hidden="true" />
              <span role="status">
                {error ||
                  (bank
                    ? live
                      ? tr('正在播放 ') + live
                      : heard.length === 3
                        ? tr('已试听全部片段')
                        : tr('每段至少听 0.6 秒再判断')
                    : tr('正在本机生成声音…'))}
              </span>
            </div>
            <div className="abx-choices" role="group" aria-label={tr('选择匹配的片段')}>
              {([...refs, '?'] as const).map((label) => (
                <button
                  key={label}
                  aria-pressed={choice === label}
                  onClick={() => pick(label)}
                  disabled={label !== '?' && heard.length < 3}
                >
                  {label === '?' ? tr('无法判断') : tr('X 是 ') + label}
                </button>
              ))}
            </div>
            <div className="abx-foot">
              <small>{tr('答案只在本页保留')}</small>
              <button className="rn-primary" disabled={!choice || !bank} onClick={next}>
                {answers.length === 3 ? tr('查看结果') : tr('下一题')}
                <Icon id="arrow" />
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              {tr('明确判断')} {considered} {tr('题，匹配正确')} {correct} {tr('题，无法判断')}{' '}
              {answers.length - considered} {tr('题。')}
            </p>
            <div className="abx-list">
              {answers.map((r, i) => (
                <div key={i}>
                  <span>
                    {r.rig === 'twins' ? tr('双生') : tr('蝴蝶')}　{r.from}–{r.from + seconds} s
                  </span>
                  <span>X = {r.correct}</span>
                  <b>
                    {r.choice === '?' ? tr('未判断') : r.matched ? tr('正确') : tr('选了 ') + r.choice}
                  </b>
                </div>
              ))}
            </div>
            <p>{tr('每题的 A、B 顺序独立随机。四题只能反映这次听辨，无法评定作品好坏。')}</p>
            <p>{tr('记录含片段来源、答案、播放次数和时长。关闭后清空，无需填写个人信息。')}</p>
            <div className="abx-foot">
              <button
                onClick={() => {
                  shuffle(draw());
                  save([]);
                }}
              >
                <Icon id="reset" />
                {tr('再听一轮')}
              </button>
              <button className="rn-primary" onClick={() => download(answers)}>
                <Icon id="save" />
                {tr('下载记录')}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
