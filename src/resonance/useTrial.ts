import { useLayoutEffect, useRef, useState } from 'react';
import type { PCM } from '../music';
import type { Trial, Session } from './session';
import { Transport } from '../workshop/player';
declare const RESONANCE_WORKER: string;
type Reply = { seq: number; result?: Trial; pcm?: PCM; error?: string; audio?: boolean };
export function useTrial(project: Session, voice: 'A' | 'B') {
  const [clock] = useState(() => {
    const c = new Transport();
    c.finite = true;
    if (c.playing) c.toggle();
    c.seek(5.25);
    return c;
  });
  const [result, setResult] = useState<Trial>();
  const [track, setTrack] = useState<{ pcm: PCM; result: Trial; voice: string }>();
  const [error, warn] = useState('');
  const [count, redraw] = useState(0);
  const refresh = () => redraw((n) => n + 1);
  const lab = useRef<Worker>(null),
    seq = useRef(0);
  const resume = useRef(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const pending = useRef(true);
  function stop() {
    if (clock.playing) clock.toggle();
    refresh();
  }
  function begin(t: number, play: boolean) {
    stop();
    clock.seek(t);
    resume.current = play;
  }
  function setPlaying(play: boolean) {
    resume.current = play;
    if (!pending.current && play !== clock.playing) {
      clock.toggle();
      refresh();
    }
  }
  useLayoutEffect(() => {
    const url = URL.createObjectURL(new Blob([RESONANCE_WORKER], { type: 'text/javascript' }));
    const w = (lab.current = new Worker(url));
    w.onerror = () => warn('无法启动后台计算，请用新版 Chrome 或 Edge 打开。');
    return () => {
      resume.current = false;
      if (clock.playing) clock.toggle();
      w.terminate();
      lab.current = null;
      URL.revokeObjectURL(url);
    };
  }, []);
  // Only the newest request can publish either frames or audio. Both start
  // at the same sampled instant, including after a replay or a live impulse.
  useLayoutEffect(() => {
    const w = lab.current!,
      id = ++seq.current;
    if (clock.playing) {
      resume.current = true;
      stop();
    }
    clock.use(undefined);
    pending.current = true;
    warn('');
    let valid = true,
      output: Trial | undefined;
    function accept(r: Trial) {
      output = r;
      setResult(r);
      w.postMessage({ seq: id, notes: voice === 'B' ? r.notesB : r.notes });
    }
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (!valid || data.seq !== id) return;
      if (data.error) {
        warn(data.error);
        pending.current = false;
        resume.current = false;
        refresh();
        return;
      }
      if (data.result) accept({ ...data.result, s: project });
      else if (data.pcm && output) {
        clock.use(data.pcm);
        setTrack({ result: output, pcm: data.pcm, voice });
        pending.current = false;
        setPlaying(resume.current && clock.time() < 16);
        refresh();
      }
    };
    const t = window.setTimeout(() => {
      if (result?.s === project) accept(result);
      else w.postMessage({ seq: id, project });
    }, 8);
    return () => {
      valid = false;
      clearTimeout(t);
    };
  }, [project, voice]);
  const ready =
    !!track && track.result === result && track.result.s === project && track.voice === voice;
  return {
    clock,
    ready,
    pcm: ready ? track.pcm : undefined,
    result: result?.s === project ? result : undefined,
    error,
    refresh,
    count,
    begin,
    setPlaying,
    stop,
  };
}
